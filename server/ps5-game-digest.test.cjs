'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { setTimeout: delay } = require('node:timers/promises');
const { mountGameDigest, directQueue, sha, lookup, valid } = require('./ps5-game-digest.cjs');
const { issue, writeReceipts } = require('./ps5-game-receipts.cjs');

process.env.NATIVE_GUEST_LAN_CIDR = '127.0.0.0/8';

async function fixture(t, id = 'nes', extension = 'nes', source = 'Orbit.nes') {
  const root = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'game-digest-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const roots = { configDir: root, romsDir: path.join(root, 'roms'), dataDir: path.join(root, 'data'), ioBusy: async () => false,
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

test('an exact cartridge without a receipt returns pending, coalesces and rechecks visibility and changes', async t => {
  const { roots, request, directory, file, item, config } = await fixture(t);
  const queue = directQueue(roots);
  const read = () => lookup(roots, request, queue);
  assert.equal(await read(), undefined);
  const waitForHash = async () => {
    for (let n = 0; n < 40; n++) {
      await delay(25);
      const value = await read();
      if (value) return value;
    }
    assert.fail('no hash');
  };
  assert.equal(await waitForHash(), sha('fixture'));
  assert.equal(fs.existsSync(directory), false);
  fs.writeFileSync(path.join(roots.configDir, 'nes-hidden.json'), '["Orbit"]');
  assert.equal(await read(), null);
  fs.writeFileSync(path.join(roots.configDir, 'nes-hidden.json'), '[]');
  fs.writeFileSync(file, 'changed');
  assert.equal(await read(), undefined);
  assert.equal(await waitForHash(), sha('changed'));
  fs.writeFileSync(config, JSON.stringify({ items: { Orbit: item, orbit: item } }));
  assert.equal(await read(), null);
});

test('no hashing for transformed content or hidden games, and stale receipts do not fall through', async t => {
  const { roots, request, item, file, seed } = await fixture(t);
  const queue = directQueue(roots);
  assert.equal(await queue({ ...request, extension: 'zip' }), null);
  assert.equal(await queue({ ...request, bytes: 70 }), null);
  assert.equal(await queue({ ...request, bytes: 1024 ** 3 }), null);
  await seed();
  fs.writeFileSync(file, 'changed');
  assert.equal(await lookup(roots, request, queue), null);
  roots.visible = () => false;
  assert.equal(await queue(request), null);
});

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

test('a remounted direct ROM needs a matching fresh digest, without rewriting the receipt', async t => {
  const { request, directory, roots, seed, config } = await fixture(t, 'xbox', 'iso', 'Orbit.iso');
  await seed();
  const file = path.join(directory, fs.readdirSync(directory)[0]);
  const row = JSON.parse(fs.readFileSync(file));
  const rom = row.files.find(binding => binding.root === 'romsDir');
  const stamp = rom.identity.split(':');
  stamp[1] = String(BigInt(stamp[1]) + 1n);
  rom.identity = stamp.join(':');
  fs.writeFileSync(file, JSON.stringify(row));
  assert.equal(await lookup(roots, request), null);
  const { handle } = pairedRoute(roots, request);
  const hidden = path.join(roots.configDir, 'xbox-hidden.json');
  fs.writeFileSync(hidden, '["Orbit"]');
  assert.equal((await handle()).code, 404);
  fs.writeFileSync(hidden, '[]');
  let result = await handle();
  assert.equal(result.code, 202);
  for (let i = 0; i < 40 && result.code === 202; i++) {
    await delay(25);
    result = await handle();
  }
  assert.equal(result.code, 200);
  assert.equal(result.body, sha('fixture') + '\n');
  assert.equal(fs.readFileSync(file, 'utf8'), JSON.stringify(row));
  row.sha256 = sha('another');
  fs.writeFileSync(file, JSON.stringify(row));
  assert.equal((await handle()).code, 404);
  fs.appendFileSync(config, ' ');
  assert.equal(await lookup(roots, request, () => assert.fail('changed catalog')), null);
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

function pairedRoute(roots, request) {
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
  return { handle, revokeAfterFirstCheck() {
    let calls = 0;
    auth = () => ++calls === 1 ? session : null;
  } };
}

for (const [id, source] of [['nes', 'Orbit.nes'], ['pcecd', 'Orbit.cue'],
  ['pcfx', 'Orbit.rar'], ['segaSaturn', 'Orbit.zip']]) {
  test('empty cache: paired request hashes exact delivered bytes for ' + id, async t => {
    const disc = id !== 'nes';
    const { roots, request, file, config, item, directory } = await fixture(t, id, disc ? 'chd' : 'nes', source);
    const { handle } = pairedRoute(roots, request);
    const payload = disc ? 'MComprHDtest' : 'fixture';
    const delivered = disc ? path.join(roots.dataDir, 'ps5-prepared', id, 'Orbit.chd') : file;
    request.bytes = payload.length;
    if (disc) {
      assert.equal((await handle()).code, 404);
      assert.equal(fs.existsSync(delivered), false);
      fs.mkdirSync(path.dirname(delivered), { recursive: true });
      fs.writeFileSync(delivered, Buffer.alloc(payload.length));
      assert.equal((await handle()).code, 404);
      fs.writeFileSync(delivered, payload);
      assert.equal(require('./ps5-prepared-disc').resolvePS5PreparedDisc(roots.dataDir, id, source).filePath, delivered);
    }
    const pending = await handle();
    assert.equal(pending.code, 202);
    assert.equal(pending['Retry-After'], '3');
    async function verify(expected) {
      for (let n = 0; n < 40; n++) {
        await delay(25);
        const res = await handle();
        if (res.code === 202) continue;
        assert.equal(res.code, 200);
        assert.equal(res.body, sha(expected) + '\n');
        assert.equal(res['Content-Length'], '65');
        assert.equal(res['Content-Type'], 'text/plain; charset=utf-8');
        return;
      }
      assert.fail('digest did not become ready');
    }
    await verify(payload);
    assert.equal(fs.existsSync(directory), false);
    assert.equal((await handle({}, true, { ...request, bytes: request.bytes + 1 })).code, 404);
    const hidden = path.join(roots.configDir, id + '-hidden.json');
    fs.writeFileSync(hidden, '["Orbit"]');
    assert.equal((await handle()).code, 404);
    fs.writeFileSync(hidden, '[]');
    if (disc) {
      fs.writeFileSync(file, 'changed');
      assert.equal((await handle()).code, 202);
      await verify(payload);
      fs.writeFileSync(delivered, 'MComprHDnext');
      assert.equal((await handle()).code, 202);
      await verify('MComprHDnext');
      fs.writeFileSync(config, JSON.stringify({ items: { Orbit: item, Other: item } }));
      assert.equal((await handle()).code, 404);
      fs.writeFileSync(config, JSON.stringify({ items: { Orbit: item } }));
      fs.renameSync(delivered, delivered + '.original');
      fs.symlinkSync(delivered + '.original', delivered);
      assert.equal((await handle()).code, 404);
    }
  });
}

async function ready(handle, hash) {
  assert.equal((await handle()).code, 202);
  for (let i = 0; i < 100; i++) {
    await delay(25);
    const response = await handle();
    if (response.code === 202) continue;
    assert.equal(response.code, 200);
    assert.equal(response.body, hash + '\n');
    return;
  }
  assert.fail('delivery checksum timed out');
}

test('scanner alias requires a unique visible ISO and current scan count', async t => {
  const f = await fixture(t, 'xbox360', 'iso', 'sub/USB.iso');
  const scan = path.join(f.roots.configDir, 'scan-results.json');
  f.request.gameKey = 'USB';
  const { handle } = pairedRoute(f.roots, f.request);
  assert.equal((await handle()).code, 404);
  const count = romCount => fs.writeFileSync(scan, JSON.stringify({ results: [{ systemId: 'xbox360', romCount }] }));
  count(1);
  await ready(handle, sha('fixture'));
  count(2);
  assert.equal((await handle()).code, 404);
  fs.writeFileSync(f.config, JSON.stringify({ root: 'xbox360', items: {
    Orbit: f.item, Second: { ...f.item, source_file: 'other/USB.iso' },
  } }));
  assert.equal((await handle()).code, 404);
});

test('managed CCI verifies the delivered file, not just its recorded revision', async t => {
  const f = await fixture(t, '3ds', 'cci', 'Orbit.3ds');
  const base = path.join(f.roots.configDir, 'managed/3ds');
  for (const name of ['manifest','output']) fs.mkdirSync(path.join(base, name), { recursive: true });
  const sourcePath = path.join(base, 'output', sha('fixture') + '.cci');
  fs.writeFileSync(path.join(base, 'manifest', sha('Orbit.3ds') + '.json'), '{}');
  fs.writeFileSync(sourcePath, 'managed');
  f.roots.managed = async key => ({ key, sourcePath, bytes: 7, format: 'cci', revision: sha('managed') });
  const { handle } = pairedRoute(f.roots, f.request);
  await ready(handle, sha('managed'));
  fs.writeFileSync(sourcePath, 'changed');
  assert.equal((await handle()).code, 202);
  for (let i = 0; i < 50; i++) {
    await delay(25);
    const response = await handle();
    if (response.code === 202) continue;
    assert.equal(response.code, 404);
    return;
  }
  assert.fail('changed managed output must not be accepted');
});

test('CD-i uses only a current, eligible prepared image without starting a job', async t => {
  const f = await fixture(t, 'cdi', 'chd', 'Orbit.zip');
  const cdi = require('./ps5-cdi-prepared');
  const source = f.item.source_file;
  cdi.rows.set(source, { source, eligible: true });
  t.after(() => cdi.rows.delete(source));
  const { handle } = pairedRoute(f.roots, f.request);
  const dir = path.join(f.roots.dataDir, 'ps5-prepared/cdi');
  const stem = path.join(dir, sha(source).slice(0, 24));
  const stamp = file => {
    const { dev, ino, size, mtimeNs, ctimeNs } = fs.statSync(file, { bigint: true });
    return { dev: Number(dev), ino: Number(ino), size: Number(size), mtimeNs: String(mtimeNs), ctimeNs: String(ctimeNs) };
  };
  const payload = 'MComprHD12345678';
  f.request.bytes = payload.length;
  assert.equal((await handle()).code, 404);
  assert.equal(fs.existsSync(dir), false);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(stem + '.chd', payload);
  fs.writeFileSync(stem + '.json', JSON.stringify({ version: 1, source, sourceStat: stamp(f.file),
    chdStat: stamp(stem + '.chd'), chdBytes: payload.length }));
  await ready(handle, sha(payload));
  fs.writeFileSync(f.file, 'changed');
  assert.equal((await handle()).code, 404);
});

test('cache survives a new queue; identity change and hidden flag still win', async t => {
  const f = await fixture(t, '3do', 'iso', 'Orbit.cue');
  const target = path.join(f.roots.romsDir, '3do/Orbit.iso');
  fs.writeFileSync(target, 'content');
  await ready(pairedRoute(f.roots, f.request).handle, sha('content'));
  const cold = () => pairedRoute(f.roots, f.request).handle();
  for (let i = 0; i < 50; i++) {
    await delay(10);
    if ((await cold()).code === 200) break;
  }
  assert.equal((await cold()).body, sha('content') + '\n');
  fs.writeFileSync(target, 'updated');
  f.roots.ioBusy = async () => true;
  assert.equal((await cold()).code, 202);
  fs.writeFileSync(f.config, JSON.stringify({ root: '3do', items: { Orbit: { ...f.item, hidden: true } } }));
  assert.equal((await cold()).code, 404);
});

test('paired PS5 only; no redirect, paths, forwarded headers or stale authorization', async t => {
  const { roots, seed, request } = await fixture(t);
  await seed();
  const { handle, revokeAfterFirstCheck } = pairedRoute(roots, request);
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
  revokeAfterFirstCheck();
  assert.equal((await handle()).code, 403);
});
