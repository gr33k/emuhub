const test = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const { DatabaseSync } = require('node:sqlite');
const fs = require('node:fs');
const path = require('node:path');
const { tmpdir } = require('node:os');
const { rankings, startHandler, activityTracker, networkOf, nativePlatformNames } = require('./game-launches');

function fixture(t) {
  const dir = fs.mkdtempSync(path.join(tmpdir(), 'access-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return { dir, filename: path.join(dir, 'game-starts.sqlite') };
}

test('daily activity counts successful authenticated native registrations, not calls, plays or IPs', t => {
  const { dir, filename } = fixture(t);
  let now = Date.UTC(2026,11,29) - 1;
  const make = () => activityTracker(dir, req => req.source, () => now);
  let track = make();
  const hit = (source, statusCode = 200, clientId = 'desktop-windows') => {
    const res = Object.assign(new EventEmitter(), { statusCode });
    track({ source }, res, { clientId, id: 'private-registration' });
    res.emit('finish');
  };
  const native = () => rankings(dir, s => s, now).find(g => g.id === 'native');
  hit('lan', 403);
  hit('lan', 200, 'web');
  assert.equal(fs.existsSync(filename), false);
  hit('lan');
  hit('lan', 204);
  track = make();
  hit('lan');
  hit('wan');
  hit('unknown', 204, 'ios');
  assert.equal(native().count, 0);
  assert.deepEqual(native().timeline.at(-1), { date: '2026-12-28', active: 2, lan: 1, wan: 1, unknown: 1, launches: 0 });
  now++;
  hit('lan');
  assert.equal(native().timeline.at(-1).active, 1);
  assert.equal(native().timeline.at(-2).active, 2);
  assert.ok(!fs.readFileSync(filename).includes('private-registration'));
  now += 30 * 86400000;
  hit('wan');
  const db = new DatabaseSync(filename);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM device_activity').get().n, 1);
  db.close();
});

test('original six-column ledger, retries across networks, all platforms and UTC chart totals', async t => {
  const { dir, filename } = fixture(t);
  const now = Date.UTC(2026,11,29);
  const db = new DatabaseSync(filename);
  db.exec('CREATE TABLE starts(receipt TEXT PRIMARY KEY, started INTEGER, client TEXT, systemId TEXT, gameKey TEXT, title TEXT)');
  db.prepare('INSERT INTO starts VALUES(?,?,?,?,?,?)').run('old',now-1,'web','gba','test','Test');
  db.close();
  const read = id => rankings(dir, s => s, now).find(g => g.id === id);
  assert.equal(read('all').network.unknown, 1);
  const handler = startHandler({
    dir, now: () => now, network: req => req.source,
    authenticate: req => ({ device: { id: req.client, clientId: req.client } }),
    resolve: (systemId, gameKey) => ({ systemId, gameKey }),
  });
  for (const client of ['web', ...nativePlatformNames.keys()]) {
    for (const source of client === 'web' ? ['wan','lan'] : ['lan','wan']) {
      await handler({ client, source, get() {}, body: { systemId: 'gba', gameKey: 'test', launchId: 'a'.repeat(32),
        event: 'game-started', network: 'unknown' } }, {
        setHeader() {}, status(code) { assert.equal(code, 204); return this; }, end() {},
      });
    }
    assert.equal(read(client).timeline.at(-1).launches, 1);
  }
  const all = read('all');
  assert.equal(all.timeline.length, 14);
  assert.equal(all.timeline.at(-2).launches, 1);
  assert.equal(all.timeline.reduce((n, d) => n + d.launches, 0), all.count);
  assert.deepEqual(all.network, { lan: nativePlatformNames.size, wan: 1, unknown: 1 });
  assert.equal(read('native').count, nativePlatformNames.size);
});

test('a session report needs approval for this request before resolving or counting a launch', async t => {
  const { dir, filename } = fixture(t);
  const request = { get: name => name.endsWith('Session') ? 'session' : 'signed',
    body: { systemId: 'gba', gameKey: 'test', launchId: 'a'.repeat(32), event: 'game-started' } };
  let checked, status;
  const handler = startHandler({ dir, verify(token, sid, req) { checked = req; return null; } });
  await handler(request, { setHeader() {}, status(code) { status = code; return this; }, end() {} });
  assert.equal(status, 401);
  assert.equal(checked, request);
  assert.equal(fs.existsSync(filename), false);
});

test('network classification never guesses for an unknown client or proxy-only peer', () => {
  const local = ip => ip.startsWith('10.');
  assert.equal(networkOf({ip:'unknown'},local),'unknown');
  assert.equal(networkOf({ip:'10.0.0.1',proxyOnly:true},local),'unknown');
  assert.equal(networkOf({ip:'10.0.0.4'},local),'lan');
  assert.equal(networkOf({ip:'203.0.113.1'},local),'wan');
});
