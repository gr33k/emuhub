'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { run, identity, validateGame, transfer, probe, Failure } = require('./ps5_disc_media_worker');
const wanted = { system: 'ps3', discId: 'BCUS98127', title: 'Ratchet and Clank Future: Tools of Destruction' };
const auth = { devid: 'SENTINEL-DEVELOPER', devpassword: 'SENTINEL-PASSWORD', ssid: 'SENTINEL-USER', sspassword: 'SENTINEL-USERPASS', softname: 'fixture' };
const item = (type, format = 'png', region = 'us') => ({ type, format, region, url: 'https://attacker.invalid/?secret=DO-NOT-FOLLOW' });
const game = () => ({ response: { jeu: { id: '123', systeme: { id: '59' }, rom: { romserial: 'BCUS-98127' },
  noms: [{ text: wanted.title }], medias: [item('wheel'), item('box-2D'), item('box-3D'), item('video', 'mp4')] } } });
function fixture(t, changes = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'disc-media-test-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const calls = [];
  const options = { root, auth, probe: () => ({ width: 32, height: 32 }), fetcher: async (url, settings) => {
    calls.push(url); assert.equal(url.hostname, 'api.screenscraper.fr'); assert.equal(settings.redirect, 'error');
    if (url.pathname.endsWith('jeuInfos.php')) return new Response(JSON.stringify(game()), { headers: { 'content-type': 'application/json' } });
    const video = url.pathname.endsWith('mediaVideoJeu.php');
    return new Response(Buffer.from(video ? 'fixture-mp4' : 'fixture-png'), { headers: { 'content-type': video ? 'video/mp4' : 'image/png' } });
  }, ...changes };
  return { root, options, calls };
}
test('reject invalid system, path-like serial, title controls before credentials/network', async () => {
  for (const input of [{ ...wanted, system: 'psx' }, { ...wanted, discId: '../BCUS98127' }, { ...wanted, title: 'abc\nsecret' }]) {
    assert.throws(() => identity(input), /invalid-input/);
    await assert.rejects(run(input), /invalid-input/);
  }
  assert.equal(identity({ system: 'ps2', discId: 'SLUS-20946', title: 'Grand Theft Auto: San Andreas' }).system, 'ps2');
});
test('reject wrong/missing exact serial, system, and title including same-title wrong disc', () => {
  for (const mutate of [g => g.rom.romserial = 'BCUS98128', g => delete g.rom,
    g => g.systeme.id = '58', g => g.noms = [{ text: 'Ratchet Trilogy' }], g => g.notgame = 'true']) {
    const data = game(); mutate(data.response.jeu); assert.throws(() => validateGame(data, wanted), /identity-unverified/);
  }
  assert.equal(validateGame(game(), wanted).id, '123');
});
test('ready job uses serial lookup, 3D preference, fixed origins, immutable hashes, no secrets in cache', async t => {
  const { root, options, calls } = fixture(t);
  const result = await run(wanted, options);
  assert.equal(result.status, 'ready'); assert.equal(result.artifacts.cover.type, 'box-3D');
  assert.equal(calls[0].searchParams.get('serialnum'), wanted.discId);
  assert.equal(calls.length, 4);
  const again = await run(wanted, options); assert.equal(again.manifest, result.manifest);
  assert.equal(fs.statSync(path.join(root, result.manifest)).mode & 0o777, 0o400);
  const persisted = fs.readFileSync(path.join(root, result.manifest), 'utf8');
  assert.doesNotMatch(persisted + JSON.stringify(result), /SENTINEL|attacker|https:|ssid|password/);
  assert.deepEqual(fs.readdirSync(root).sort(), ['manifests', 'objects']);
});
test('invalid 3D response falls back to validated 2D', async t => {
  const f = fixture(t); const fetcher = f.options.fetcher;
  f.options.fetcher = (url, opts) => url.searchParams.get('media') === 'box-3D(us)' ?
    Promise.resolve(new Response('NOMEDIA', { headers: { 'content-type': 'text/plain' } })) : fetcher(url, opts);
  const result = await run(wanted, f.options); assert.equal(result.artifacts.cover.type, 'box-2D');
});
test('missing video yields partial without inventing generic or unrelated footage', async t => {
  const f = fixture(t); const fetcher = f.options.fetcher;
  f.options.fetcher = (url, opts) => url.pathname.endsWith('jeuInfos.php') ?
    Promise.resolve(new Response(JSON.stringify({ response: { jeu: { ...game().response.jeu, medias: [item('wheel')] } } }),
      { headers: { 'content-type': 'application/json' } })) : fetcher(url, opts);
  const result = await run(wanted, f.options); assert.equal(result.status, 'partial');
  assert.equal(result.missing.video, 'unavailable'); assert.equal(result.artifacts.video, undefined);
});
test('global lock refuses overlapping jobs and preserves existing lock', async t => {
  const f = fixture(t); fs.mkdirSync(path.join(f.root, 'worker.lock'));
  await assert.rejects(run(wanted, f.options), /worker-busy/); assert.equal(f.calls.length, 0);
  assert.ok(fs.existsSync(path.join(f.root, 'worker.lock')));
});
test('corrupt existing object is never replaced', async t => {
  const f = fixture(t); const first = await run(wanted, f.options);
  const file = path.join(f.root, first.artifacts.logo.path); fs.chmodSync(file, 0o600); fs.writeFileSync(file, 'tampered');
  await assert.rejects(run(wanted, f.options), /cache-corrupt/); assert.equal(fs.readFileSync(file, 'utf8'), 'tampered');
});
test('symlink cache root fails closed', async t => {
  const f = fixture(t); const link = path.join(f.root, 'link'); fs.symlinkSync(f.root, link);
  await assert.rejects(run(wanted, { ...f.options, root: link }), /unsafe-cache-root/);
});
test('request failures are sanitized and partial files cleaned', async t => {
  const f = fixture(t, { fetcher: async () => { throw new Error('https://secret.invalid/?password=SENTINEL'); } });
  await assert.rejects(run(wanted, f.options), e => e instanceof Failure && e.message === 'transport-failed');
  assert.deepEqual(fs.readdirSync(f.root).sort(), ['manifests', 'objects']);
});
test('rate limiting aborts without retries or publishing a manifest', async t => {
  const f = fixture(t, { fetcher: async () => new Response('secret', { status: 429 }) });
  await assert.rejects(run(wanted, f.options), /provider-access-or-rate-limit/);
  assert.deepEqual(fs.readdirSync(path.join(f.root, 'manifests')), []);
});
test('stream bound is enforced without trusting Content-Length', async t => {
  const f = fixture(t); const dest = path.join(f.root, 'part');
  await assert.rejects(transfer('mediaJeu.php', {}, auth, dest, 3, ['image/png'],
    async () => new Response(Buffer.from('1234'), { headers: { 'content-type': 'image/png' } })), /body-size/);
});
test('truncated response length fails validation', async t => {
  const f = fixture(t);
  await assert.rejects(transfer('mediaJeu.php', {}, auth, path.join(f.root, 'part'), 20, ['image/png'],
    async () => new Response('123', { headers: { 'content-type': 'image/png', 'content-length': '5' } })), /body-size/);
});
test('real media probe rejects fake PNG and MP4 without leaking tool stderr', t => {
  const f = fixture(t); const file = path.join(f.root, 'fake'); fs.writeFileSync(file, 'not media');
  for (const format of ['png', 'mp4']) assert.throws(() => probe(file, format), /^Error: invalid-media$/);
});
test('real ffprobe accepts a generated PNG and H264 MP4; rejects corrupt media with matching magic',
  { skip: !fs.existsSync('/usr/bin/ffmpeg') || !fs.existsSync('/usr/bin/ffprobe') }, t => {
    const f = fixture(t); const { execFileSync } = require('node:child_process');
    for (const format of ['png', 'mp4']) {
      const file = path.join(f.root, `valid.${format}`);
      execFileSync('/usr/bin/ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'color=black:s=32x32:r=1',
        '-frames:v', '1', '-threads', '1', ...(format === 'mp4' ? ['-c:v', 'libx264', '-pix_fmt', 'yuv420p'] : []), file],
        { timeout: 10000, maxBuffer: 32768, stdio: ['ignore', 'pipe', 'pipe'] });
      assert.deepEqual(probe(file, format), { width: 32, height: 32 });
      fs.writeFileSync(file, fs.readFileSync(file).subarray(0, 12));
      assert.throws(() => probe(file, format), /^Error: invalid-media$/);
    }
  });
