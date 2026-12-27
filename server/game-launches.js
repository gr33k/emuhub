'use strict';

const { createHash } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const nativePlatformNames = new Map([
  ['ps5-native', 'PS5'], ['desktop-windows', 'Windows'], ['desktop-macos', 'macOS'],
  ['android', 'Android'], ['ios', 'iOS'], ['firetv', 'Fire TV'], ['webos', 'LG webOS'],
]);
const windowMs = 30 * 86400000;
const filename = dir => path.join(dir, 'game-starts.sqlite');
const digest = parts => createHash('sha256').update(JSON.stringify(parts)).digest('hex');

function record(dir, row, now) {
  const { DatabaseSync } = require('node:sqlite');
  const db = new DatabaseSync(filename(dir));
  try {
    db.exec(`PRAGMA busy_timeout=250;
      CREATE TABLE IF NOT EXISTS starts (
        receipt TEXT PRIMARY KEY, started INTEGER NOT NULL, client TEXT NOT NULL,
        systemId TEXT NOT NULL, gameKey TEXT NOT NULL, title TEXT NOT NULL);
      CREATE INDEX IF NOT EXISTS starts_time ON starts(started);`);
    db.prepare('DELETE FROM starts WHERE started < ?').run(now - windowMs);
    db.prepare('INSERT INTO starts VALUES (?,?,?,?,?,?) ON CONFLICT(receipt) DO NOTHING')
      .run(row.receipt, now, row.client, row.systemId, row.gameKey, row.title);
  } finally {
    db.close();
  }
}

// Reuse the playable client's canonical catalog. Never trust client-supplied titles.
function scannerGame(gameKey) {
  const moduleName = './switch2-native-beta-catalog.cjs';
  if (!fs.existsSync(path.join(__dirname, moduleName))) return null;
  const { createNativeBetaCatalog } = require(moduleName);
  const catalog = createNativeBetaCatalog({ romsDir: process.env.ROMS_DIR || '/roms' });
  const matches = catalog.project().rows.filter(row => row.key === gameKey);
  if (matches.length !== 1 || !matches[0].title) return null;
  return { systemId: 'switch2', gameKey, title: matches[0].title };
}

// PS5 also launches ISO entries outside the folder-only PS3 catalog.
// Resolve these for statistics alone. The request never supplies a path or title.
async function ps3Image(romsDir, gameKey) {
  if (!gameKey || gameKey !== gameKey.trim() || gameKey.startsWith('.') ||
      gameKey.includes('..') || /[\\/\x00-\x1f\x7f]/.test(gameKey)) return null;
  const root = path.join(romsDir, 'ps3');
  const images = path.join(root, 'PS3ISO');
  try {
    for (const dir of [root, images]) {
      if (!(await fs.promises.lstat(dir)).isDirectory()) return null;
    }
    const folded = gameKey.toLowerCase();
    let match, inspected = 0;
    // Stream directory metadata only, off the HTTP event loop.
    const entries = await fs.promises.opendir(images);
    for await (const entry of entries) {
      if (++inspected > 4096) return null;
      if (!entry.isFile() || !/\.iso$/i.test(entry.name)) continue;
      const name = entry.name.slice(0, -4);
      if (name.toLowerCase() !== folded) continue;
      if (match || name !== gameKey) return null;
      match = entry.name;
    }
    if (!match) return null;
    const stat = await fs.promises.lstat(path.join(images, match));
    if (!stat.isFile() || !stat.size) return null;
    const title = match.slice(0, -4);
    return { systemId: 'ps3', gameKey: title, title };
  } catch (error) {
    if (error.code === 'ENOENT' || error.code === 'ENOTDIR') return null;
    throw error; // retryable storage failure, not a catalog miss
  }
}

// Session tokens bind the entire launch. Standalone players have a device
// credential instead, so resolve their game locally and scope retries to that device.
function startHandler({ dir, authenticate, verify, sameOrigin, resolve, scanner = scannerGame, romsDir = process.env.ROMS_DIR || '/roms', now = Date.now }) {
  const recent = new Map();
  return async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const end = code => res.status(code).end();
    try {
      const { systemId, gameKey, launchId, event } = req.body || {};
      if (event !== 'game-started' || typeof systemId !== 'string' || !/^[a-z0-9_-]{1,64}$/i.test(systemId)
        || typeof gameKey !== 'string' || !gameKey.trim() || gameKey.length > 512
        || typeof launchId !== 'string' || !/^[0-9a-f]{32}$/i.test(launchId)) return end(400);
      const sid = req.get('X-EmuHub-Remote-Session');
      const token = req.get('X-EmuHub-Launch-Token');
      let client, device, receipt;
      if (sid || token) {
        const session = sid && token && verify(token, sid)?.session;
        if (!session || session.id !== sid || !session.userId) return end(401);
        if (session.systemId !== systemId || session.gameKey !== gameKey) return end(403);
        client = session.clientId;
        device = session.deviceId;
        receipt = digest(['session', sid]);
      } else {
        const auth = authenticate(req);
        if (!auth?.device || auth.user?.mustChangePassword) return end(401);
        if (auth.authSource === 'cookie' && !sameOrigin(req)) return end(403);
        client = auth.device.clientId;
        device = auth.device.id;
        receipt = digest(['device', device, launchId.toLowerCase()]);
      }
      if (!device || (client !== 'web' && !nativePlatformNames.has(client))) return end(403);
      const time = now();
      const bucket = recent.get(device);
      if (bucket && time < bucket.until) {
        if (++bucket.count > 20) return end(429);
      } else {
        if (recent.size >= 2048) recent.delete(recent.keys().next().value);
        recent.set(device, { until: time + 60000, count: 1 });
      }
      let game = resolve(systemId, gameKey);
      if (!game && client === 'ps5-native' && !sid && !token) {
        if (systemId === 'switch2' && /^nup:[0-9A-F]{16}$/.test(gameKey)) game = scanner(gameKey);
        if (systemId === 'ps3') game = await ps3Image(romsDir, gameKey);
      }
      if (!game || game.gameKey !== gameKey || game.systemId !== systemId) return end(404);
      record(dir, { receipt, client, systemId, gameKey, title: String(game.title || gameKey).slice(0, 256) }, time);
      return end(204);
    } catch {
      return end(503);
    }
  };
}

function rankings(dir, systemTitle, now = Date.now()) {
  const groups = new Map([['all', 'All clients'], ['web', 'Web Player'], ['native', 'All native clients'], ...nativePlatformNames]);
  const totals = new Map([...groups.keys()].map(key => [key, new Map()]));
  if (fs.existsSync(filename(dir))) {
    const { DatabaseSync } = require('node:sqlite');
    const db = new DatabaseSync(filename(dir), { readOnly: true });
    try {
      const rows = db.prepare(`SELECT client, systemId, gameKey, title, COUNT(*) AS launches, MAX(started) AS latest
        FROM starts WHERE started >= ? GROUP BY client, systemId, gameKey`).iterate(now - windowMs);
      for (const row of rows) {
        if (row.client !== 'web' && !nativePlatformNames.has(row.client)) continue;
        const key = JSON.stringify([row.systemId, row.gameKey]);
        for (const scope of row.client === 'web' ? ['all', 'web'] : ['all', 'native', row.client]) {
          const games = totals.get(scope);
          const old = games.get(key);
          games.set(key, { ...(old && old.latest > row.latest ? old : row), launches: (old?.launches || 0) + row.launches });
        }
      }
    } finally {
      db.close();
    }
  }
  const top = rows => [...rows].sort((a,b) => b.launches - a.launches || b.latest - a.latest
    || a.systemId.localeCompare(b.systemId) || (a.gameKey || '').localeCompare(b.gameKey || '')).slice(0, 7);
  return [...groups].map(([id, label]) => {
    const games = totals.get(id);
    const systems = new Map();
    let count = 0;
    for (const game of games.values()) {
      count += game.launches;
      const old = systems.get(game.systemId);
      systems.set(game.systemId, { systemId: game.systemId, launches: (old?.launches || 0) + game.launches,
        latest: Math.max(old?.latest || 0, game.latest) });
    }
    return { id, label, count,
      topGames: top(games.values()).map(({ systemId, gameKey, title, launches }) =>
        ({ systemId, systemName: systemTitle(systemId), gameKey, title, launches })),
      topSystems: top(systems.values()).map(({ systemId, launches }) => ({ systemId, name: systemTitle(systemId), launches })),
    };
  });
}

module.exports = { nativePlatformNames, startHandler, rankings };
