'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { DEFAULT_LIMITS, createPs3ManifestService, fileEtag, isDirectLanRequest } = require('./ps5-ps3-manifest');

function fixture(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'emuhub-ps3-manifest-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const romsDir = path.join(root, 'roms');
  const configDir = path.join(root, 'config');
  const key = 'BCES00065-[Uncharted]';
  const gameRoot = path.join(romsDir, 'ps3', 'GAMES', key);
  fs.mkdirSync(path.join(gameRoot, 'PS3_GAME', 'USRDIR'), { recursive: true });
  fs.mkdirSync(configDir);
  fs.writeFileSync(path.join(configDir, 'ps3.json'), JSON.stringify({
    items: { Uncharted: { source_file: `GAMES/${key}/PS3_GAME/USRDIR/EBOOT.BIN` } },
  }));
  fs.writeFileSync(path.join(gameRoot, 'PS3_DISC.SFB'), 'disc');
  fs.writeFileSync(path.join(gameRoot, 'PS3_GAME', 'USRDIR', 'EBOOT.BIN'), 'boot');
  fs.writeFileSync(path.join(gameRoot, 'PS3_GAME', 'USRDIR', 'EBOOT.BIN_EMUHUB_BACKUP_20260830'), 'old');
  fs.writeFileSync(path.join(gameRoot, 'PS3_GAME', 'Thumbs.db'), 'ignore');
  return { romsDir, configDir, key, gameRoot };
}

test('allowlisted game has deterministic relative paths and static-file ETags', async (t) => {
  const f = fixture(t);
  const service = createPs3ManifestService(f);
  const first = await service.get(f.key);
  assert.equal(first.version, 1);
  assert.equal(first.key, f.key);
  assert.equal(first.entrypoint, 'PS3_GAME/USRDIR/EBOOT.BIN');
  assert.deepEqual(first.files.map((file) => file.path), [
    'PS3_DISC.SFB', 'PS3_GAME/USRDIR/EBOOT.BIN',
  ]);
  const boot = first.files[1];
  assert.equal(boot.size, 4);
  assert.equal(boot.etag, fileEtag(fs.statSync(path.join(f.gameRoot, boot.path))));
  assert.match(first.revision, /^[a-f0-9]{64}$/);
  assert.deepEqual(await service.get(f.key), first);
});

test('rejects uncataloged keys and traversal before reading a game tree', async (t) => {
  const f = fixture(t);
  const service = createPs3ManifestService(f);
  await assert.rejects(service.get('../secrets'), { code: 'PS3_KEY_INVALID', statusCode: 400 });
  await assert.rejects(service.get('BCES99999-[Missing]'), { code: 'PS3_GAME_NOT_FOUND', statusCode: 404 });
  fs.writeFileSync(path.join(f.configDir, 'ps3.json'), JSON.stringify({ items: {} }));
  await assert.rejects(service.get(f.key), { code: 'PS3_GAME_NOT_FOUND', statusCode: 404 });
});

test('rejects symlinks inside a cataloged game', async (t) => {
  const f = fixture(t);
  fs.symlinkSync(path.join(f.configDir, 'ps3.json'), path.join(f.gameRoot, 'PS3_GAME', 'USRDIR', 'linked.bin'));
  const service = createPs3ManifestService(f);
  await assert.rejects(service.get(f.key), { code: 'PS3_SYMLINK_UNSUPPORTED', statusCode: 409 });
});

test('enforces a file count limit instead of truncating the manifest', async (t) => {
  const f = fixture(t);
  const service = createPs3ManifestService({ ...f, limits: { maxFiles: 1 } });
  await assert.rejects(service.get(f.key), { code: 'PS3_MANIFEST_LIMIT', statusCode: 413 });
});

test('allows the measured Twisted Metal file count within the bounded default', () => {
  assert.equal(DEFAULT_LIMITS.maxFiles, 26000);
  assert.ok(DEFAULT_LIMITS.maxFiles >= 24188);
  assert.ok(DEFAULT_LIMITS.maxFiles < 30000);
});

test('matches Express static ETag rounding for a fractional mtime', () => {
  const stat = {
    size: 14811984,
    mtimeMs: 1284108159093.75,
    mtime: new Date(1284108159094),
  };
  assert.equal(fileEtag(stat), 'W/"e20350-12afacf8876"');
});

test('refreshes file identity after the bounded cache expires', async (t) => {
  const f = fixture(t);
  const service = createPs3ManifestService({ ...f, limits: { cacheTtlMs: 0 } });
  const original = await service.get(f.key);
  fs.appendFileSync(path.join(f.gameRoot, 'PS3_GAME', 'USRDIR', 'EBOOT.BIN'), 'more');
  const updated = await service.get(f.key);
  assert.notEqual(updated.revision, original.revision);
  assert.equal(updated.files.find((file) => file.path.endsWith('EBOOT.BIN')).size, 8);
});

test('LAN guard rejects proxy headers, outside peers, and wrong hosts', () => {
  const cidr = '192.168.10.0/24';
  const host = '192.168.10.44:3002';
  const req = { socket: { remoteAddress: '::ffff:192.168.10.55' }, headers: { host } };
  assert.equal(isDirectLanRequest(req, cidr, host), true);
  assert.equal(isDirectLanRequest({ ...req, headers: {} }, cidr, host), true);
  assert.equal(isDirectLanRequest({ ...req, headers: { host, 'x-forwarded-for': '192.168.10.55' } }, cidr, host), false);
  assert.equal(isDirectLanRequest({ ...req, headers: { host: 'emuhub.tv' } }, cidr, host), false);
  assert.equal(isDirectLanRequest({ ...req, socket: { remoteAddress: '8.8.8.8' } }, cidr, host), false);
  assert.equal(isDirectLanRequest(req, '', host), false);
});
