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

const utcDay = time => new Date(time).toISOString().slice(0, 10);
const scopes = client => client === 'web' ? ['all', 'web'] : ['all', 'native', client];

function networkOf({ ip, proxyOnly }, isLocal) {
  if (proxyOnly || !ip || ip === 'unknown') return 'unknown';
  return isLocal(ip) ? 'lan' : 'wan';
}

// Keep the original six-column ledger usable by older releases.
function write(dir, callback) {
  const { DatabaseSync } = require('node:sqlite');
  const db = new DatabaseSync(filename(dir));
  try {
    db.exec(`PRAGMA busy_timeout=100;
      BEGIN IMMEDIATE;
      CREATE TABLE IF NOT EXISTS starts (
        receipt TEXT PRIMARY KEY, started INTEGER NOT NULL, client TEXT NOT NULL,
        systemId TEXT NOT NULL, gameKey TEXT NOT NULL, title TEXT NOT NULL);
      CREATE INDEX IF NOT EXISTS starts_time ON starts(started);
      CREATE TABLE IF NOT EXISTS start_network (
        receipt TEXT PRIMARY KEY, network TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS device_activity (
        day TEXT, client TEXT, network TEXT, device TEXT,
        PRIMARY KEY(day,client,network,device)) WITHOUT ROWID;`);
    callback(db);
    db.exec('COMMIT');
  } finally {
    db.close();
  }
}

function record(dir, row, now) {
  write(dir, db => {
    db.prepare('DELETE FROM start_network WHERE receipt IN (SELECT receipt FROM starts WHERE started < ?)').run(now - windowMs);
    db.prepare('DELETE FROM starts WHERE started < ?').run(now - windowMs);
    const inserted = db.prepare('INSERT INTO starts VALUES (?,?,?,?,?,?) ON CONFLICT(receipt) DO NOTHING')
      .run(row.receipt, now, row.client, row.systemId, row.gameKey, row.title);
    if (inserted.changes) db.prepare('INSERT OR REPLACE INTO start_network VALUES (?,?)').run(row.receipt, row.network);
  });
}

function activityTracker(dir, network, now = Date.now) {
  const seen = new Set();
  let lastCleanup;
  return (req, res, device) => {
    const client = device?.clientId;
    if (!device?.id || !nativePlatformNames.has(client)) return;
    const time = now();
    const day = utcDay(time);
    const source = network(req);
    const key = digest([day, client, device.id]);
    const hit = key + source;
    if (seen.has(hit)) return;
    res.once('finish', () => {
      if (res.statusCode < 200 || res.statusCode >= 300 || seen.has(hit)) return;
      try {
        write(dir, db => {
          if (lastCleanup !== day) db.prepare('DELETE FROM device_activity WHERE day < ?').run(utcDay(time - 29 * 86400000));
          db.prepare('INSERT OR IGNORE INTO device_activity VALUES (?,?,?,?)').run(day, client, source, key);
        });
        lastCleanup = day;
        if (seen.size >= 2048) seen.delete(seen.values().next().value);
        seen.add(hit);
      } catch {
        // A busy analytics file must never fail a player request. Retry on next access.
      }
    });
  };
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
function startHandler({ dir, authenticate, verify, sameOrigin, resolve, scanner = scannerGame, network = () => 'unknown', track, romsDir = process.env.ROMS_DIR || '/roms', now = Date.now }) {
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
        const session = sid && token && verify(token, sid, req)?.session;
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
      if (sid) track?.(req, res, { id: device, clientId: client });
      record(dir, { receipt, client, systemId, gameKey, network: network(req), title: String(game.title || gameKey).slice(0, 256) }, time);
      return end(204);
    } catch {
      return end(503);
    }
  };
}

function rankings(dir, systemTitle, now = Date.now()) {
  const groups = new Map([['all', 'All clients'], ['web', 'Web Player'], ['native', 'All native clients'], ...nativePlatformNames]);
  const totals = new Map([...groups.keys()].map(key => [key, new Map()]));
  const trends = new Map([...groups.keys()].map(key => [key, {
    network: { lan: 0, wan: 0, unknown: 0 },
    timeline: Array.from({ length: 14 }, (_, i) => ({
      date: utcDay(now - (13 - i) * 86400000), launches: 0,
      active: 0, lan: 0, wan: 0, unknown: 0,
    })),
  }]));
  if (fs.existsSync(filename(dir))) {
    const { DatabaseSync } = require('node:sqlite');
    const db = new DatabaseSync(filename(dir), { readOnly: true });
    try {
      db.exec('PRAGMA busy_timeout=250; BEGIN');
      const exists = name => db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(name);
      const hasNetwork = exists('start_network');
      const launches = db.prepare(`SELECT client, date(started/1000,'unixepoch') AS day,
        ${hasNetwork ? "coalesce(n.network,'unknown')" : "'unknown'"} AS source, COUNT(*) AS count
        FROM starts ${hasNetwork ? 'LEFT JOIN start_network n USING(receipt)' : ''}
        WHERE started >= ? GROUP BY client, day, source`).iterate(now - windowMs);
      for (const row of launches) {
        if (row.client !== 'web' && !nativePlatformNames.has(row.client)) continue;
        for (const scope of scopes(row.client)) {
          const trend = trends.get(scope);
          trend.network[row.source] += row.count;
          const day = trend.timeline.find(d => d.date === row.day);
          if (day) day.launches += row.count;
        }
      }
      if (exists('device_activity')) {
        // A registration seen on both networks is still one active registration.
        const active = db.prepare(`SELECT client, day, COUNT(DISTINCT device) AS active,
          SUM(network='lan') AS lan, SUM(network='wan') AS wan, SUM(network='unknown') AS unknown
          FROM device_activity WHERE day >= ? GROUP BY client, day`).iterate(trends.get('native').timeline[0].date);
        for (const row of active) {
          if (!nativePlatformNames.has(row.client)) continue;
          for (const scope of ['native', row.client]) {
            const day = trends.get(scope).timeline.find(d => d.date === row.day);
            if (day) for (const field of ['active', 'lan', 'wan', 'unknown']) day[field] += row[field];
          }
        }
      }
      const rows = db.prepare(`SELECT client, systemId, gameKey, title, COUNT(*) AS launches, MAX(started) AS latest
        FROM starts WHERE started >= ? GROUP BY client, systemId, gameKey`).iterate(now - windowMs);
      for (const row of rows) {
        if (row.client !== 'web' && !nativePlatformNames.has(row.client)) continue;
        const key = JSON.stringify([row.systemId, row.gameKey]);
        for (const scope of scopes(row.client)) {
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
    return { id, label, count, ...trends.get(id),
      topGames: top(games.values()).map(({ systemId, gameKey, title, launches }) =>
        ({ systemId, systemName: systemTitle(systemId), gameKey, title, launches })),
      topSystems: top(systems.values()).map(({ systemId, launches }) => ({ systemId, name: systemTitle(systemId), launches })),
    };
  });
}

module.exports = { nativePlatformNames, startHandler, rankings, activityTracker, networkOf };
