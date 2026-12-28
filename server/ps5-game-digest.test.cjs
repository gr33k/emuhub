'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { setTimeout: delay } = require('node:timers/promises');
const { mountGameDigest, sha, lookup, valid } = require('./ps5-game-digest.cjs');
const { issue, writeReceipts } = require('./ps5-game-receipts.cjs');

process.env.NATIVE_GUEST_LAN_CIDR = '127.0.0.0/8';

async function fixture(t, id = 'nes', extension = 'nes', source = 'Orbit.nes') {
  const root = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'game-digest-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const roots = { configDir: root, romsDir: path.join(root, 'roms'), dataDir: path.join(root, 'data'),
    visible: (system, key, file) => system === id && key === 'Orbit' && file === source };
  const request = { version: 1, systemId: id, gameKey: 'Orbit', extension, bytes: 7 };
  const directory = path.join(root, 'managed', 'ps5-game-digests');
  const config = path.join(root, id + '.json');
  const file = path.join(roots.romsDir, id, source);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.mkdirSync(path.dirname(directory));
  fs.writeFileSync(file, 'fixture');
  const item = { type: 'game', title: 'Orbit', source_file: source, rom_extension: '.' + extension };
  fs.writeFileSync(config, JSON.stringify({ root: id, items: { Orbit: item } }));
  const evidence = { request, member: null, serverHash: sha('fixture'), clientHash: sha('fixture'), delivered: file };
  const cutoff = async () => { await delay(12); return BigInt(Date.now()) * 1000000n; };
  const seed = async () => writeReceipts(roots, [evidence], await cutoff(), directory);
  return { request, evidence, roots, directory, config, file, item, cutoff, seed };
}

test('receipt is private, exact and invalidated by same-size replacement', async t => {
  const { seed, roots, request, file, directory } = await fixture(t);
  await seed();
  assert.equal(fs.statSync(directory).mode & 0o777, 0o700);
  assert.equal(await lookup(roots, request), sha('fixture'));
  await assert.rejects(lookup(roots, { ...request, bytes: 8 }));
  fs.renameSync(file, file + '.old');
  fs.writeFileSync(file, 'changed');
  assert.equal(await lookup(roots, request), null);
  fs.unlinkSync(file);
  fs.symlinkSync(file + '.old', file);
  await assert.rejects(lookup(roots, request));
});

test('untrusted paths, wrong sizes and invalid protocol never qualify', () => {
  const req = { version: 1, systemId: 'segaMS', gameKey: 'Orbit', extension: 'sms', bytes: 42 };
  assert.ok(valid(req));
  for (const patch of [{ path: '/roms' }, { version: 0 }, { gameKey: '../test' }, { gameKey: 'a\\b' },
    { extension: '.sms' }, { bytes: '42' }, { bytes: 1.2 }, { bytes: -1 }, { bytes: 2 ** 54 }]) {
    assert.ok(!valid({ ...req, ...patch }));
  }
});

test('issuer rejects older evidence, mismatched digests, substituted targets and duplicate bindings', async t => {
  const { evidence, roots, directory, cutoff } = await fixture(t);
  const when = await cutoff();
  await assert.rejects(issue(roots, evidence, 1n));
  await assert.rejects(issue(roots, { ...evidence, clientHash: sha('changed') }, when));
  await assert.rejects(issue(roots, { ...evidence, delivered: '/other' }, when));
  await assert.rejects(writeReceipts(roots, [evidence, evidence], when, directory));
  assert.equal(fs.existsSync(directory), false);
});

test('scanner alias binds one visible catalog key; ambiguity fails closed', async t => {
  const { seed, config, roots, item, request, cutoff, evidence } = await fixture(t, 'xbox360', 'iso', 'disc/USB.iso');
  const scan = path.join(roots.configDir, 'scan-results.json');
  const count = romCount => fs.writeFileSync(scan, JSON.stringify({ results: [{ systemId: 'xbox360', romCount }] }));
  count(1);
  request.gameKey = 'USB';
  await seed();
  assert.equal(await lookup(roots, request), sha('fixture'));
  count(2);
  fs.writeFileSync(config, JSON.stringify({ root: 'xbox360', items: { Orbit: item, Other: { ...item, source_file: 'two/USB.iso' } } }));
  assert.equal(await lookup(roots, request), null);
  await assert.rejects(issue(roots, evidence, await cutoff()));
});

test('managed CCI uses output hash, binds both files and manifest', async t => {
  const { request, evidence, seed, file, roots } = await fixture(t, '3ds', 'cci', 'Orbit.3ds');
  const d = path.join(roots.configDir, 'managed', '3ds');
  for (const sub of ['manifest', 'output']) fs.mkdirSync(path.join(d, sub), { recursive: true });
  evidence.delivered = path.join(d, 'output', evidence.serverHash + '.cci');
  fs.writeFileSync(evidence.delivered, 'managed');
  evidence.clientHash = sha('managed');
  const manifest = path.join(d, 'manifest', sha('Orbit.3ds') + '.json');
  fs.writeFileSync(manifest, JSON.stringify({ relative: 'Orbit.3ds', outputSha256: evidence.clientHash,
    sourceSha256: evidence.serverHash, sourceBytes: 7, outputBytes: 7, sourceMtimeMs: fs.statSync(file).mtimeMs }));
  await seed();
  assert.equal(await lookup(roots, request), evidence.clientHash);
  fs.writeFileSync(manifest, '{}');
  assert.equal(await lookup(roots, request), null);
});

test('prepared CHD and disk alias bind delivered files without conversion', async t => {
  const f = await fixture(t, 'pcecd', 'chd', 'Orbit.cue');
  f.evidence.delivered = path.join(f.roots.dataDir, 'ps5-prepared/pcecd/Orbit.chd');
  fs.mkdirSync(path.dirname(f.evidence.delivered), { recursive: true });
  fs.writeFileSync(f.evidence.delivered, 'MComprHD');
  f.request.bytes = 8;
  f.evidence.clientHash = f.evidence.serverHash = sha('MComprHD');
  await f.seed();
  assert.equal(await lookup(f.roots, f.request), sha('MComprHD'));
  const g = await fixture(t, 'psx', 'chd', 'Orbit.disk1');
  await g.seed();
  assert.equal(await lookup(g.roots, g.request), sha('fixture'));
});

test('paired PS5 only; no redirect, paths, forwarded headers or stale authorization', async t => {
  const { roots, seed, request } = await fixture(t);
  await seed();
  const session = { authSource: 'bearer', device: { platform: 'ps5', clientId: 'ps5-native' },
    user: { id: 'test', role: 'player', status: 'active' },
    payload: { clientId: 'ps5-native', authOrigin: 'lan_pair', pairId: 'one' } };
  let auth = () => session, handle;
  mountGameDigest({ post(route, start, end) {
    handle = (headers = {}, encrypted = true, body = request) => new Promise(resolve => {
      const h = { authorization: 'Bearer session', host: 'localhost', 'x-emuhub-client': 'ps5-native', ...headers };
      const req = { originalUrl: route, headers: h, is: () => true, get: k => h[k.toLowerCase()], body,
        socket: { encrypted, remoteAddress: '127.0.0.1' } };
      const res = { set(k, v) { this[k] = v; return this; }, status(n) { this.code = n; return this; },
        end(value) { this.body = value; resolve(this); } };
      start(req, res, () => end(req, res));
    });
  } }, { ...roots, json: () => (req, res, next) => next(), authenticate: () => auth() });
  const ok = await handle();
  assert.equal(ok.code, 200);
  assert.equal(ok.body, sha('fixture') + '\n');
  assert.equal(ok['Content-Length'], '65');
  assert.equal(ok['Cache-Control'], 'private, no-store');
  assert.equal(ok['Content-Type'], 'text/plain; charset=utf-8');
  assert.equal((await handle({}, false)).code, 403);
  for (const h of [{ origin: 'https://remote' }, { forwarded: 'for=other' }, { 'x-forwarded-port': '443' },
    { authorization: '' }, { 'x-emuhub-client': 'web' }]) assert.equal((await handle(h)).code, 403);
  const burst = await Promise.all(Array.from({ length: 5 }, () => handle()));
  assert.equal(burst[4].code, 202);
  assert.equal(burst[4]['Retry-After'], '3');
  fs.writeFileSync(path.join(roots.configDir, 'nes-hidden.json'), '["Orbit"]');
  assert.equal((await handle()).code, 404);
  let calls = 0;
  auth = () => ++calls === 1 ? session : null;
  assert.equal((await handle()).code, 403);
});
