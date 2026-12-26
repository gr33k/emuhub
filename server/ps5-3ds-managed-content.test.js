'use strict';

const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { createPs5Managed3DSService } = require('./ps5-3ds-managed-content');

function fixture(t, sourceFile = 'games/test.cia') {
  const configDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ps5-3ds-managed-'));
  t.after(() => fs.rmSync(configDir, { recursive: true, force: true }));
  const root = path.join(configDir, 'managed', '3ds');
  const manifestDir = path.join(root, 'manifest');
  const outputDir = path.join(root, 'output');
  fs.mkdirSync(manifestDir, { recursive: true });
  fs.mkdirSync(outputDir, { recursive: true });
  const key = 'Test Game (USA)';
  const sourceSha256 = 'a'.repeat(64);
  const outputSha256 = 'b'.repeat(64);
  const output = path.join(outputDir, `${sourceSha256}.cci`);
  fs.writeFileSync(output, Buffer.from('managed-game'));
  fs.writeFileSync(path.join(configDir, '3ds.json'), JSON.stringify({ items: { [key]: { source_file: sourceFile } } }));
  const manifestPath = path.join(manifestDir, `${crypto.createHash('sha256').update(sourceFile).digest('hex')}.json`);
  fs.writeFileSync(manifestPath, JSON.stringify({ relative: sourceFile, sourceSha256, outputSha256, outputBytes: 12 }));
  const managed3DS = { getManagedSource: () => ({ sourcePath: output, sourceFile: 'test.cci', original: false }) };
  return { configDir, key, output, manifestPath, managed3DS };
}

test('returns only catalog identity, managed revision, size and ETag', async (t) => {
  const f = fixture(t);
  const result = await createPs5Managed3DSService(f).get(f.key);
  assert.equal(result.version, 1);
  assert.equal(result.revision, 'b'.repeat(64));
  assert.equal(result.bytes, 12);
  assert.match(result.etag, /^W\//);
  assert.equal(result.sourcePath, f.output);
});

test('rejects uncataloged and unsafe keys before resolving a file', async (t) => {
  const f = fixture(t);
  const service = createPs5Managed3DSService(f);
  await assert.rejects(service.get('../private'), { code: 'PS5_3DS_KEY_INVALID' });
  await assert.rejects(service.get('Unknown'), { code: 'PS5_3DS_GAME_NOT_FOUND' });
});

test('keeps unsupported GBA Virtual Console reason', async (t) => {
  const f = fixture(t);
  f.managed3DS.getManagedSource = () => {
    throw Object.assign(new Error('Use the original GBA ROM instead.'), { code: 'THREEDS_GBA_VC_UNSUPPORTED' });
  };
  await assert.rejects(createPs5Managed3DSService(f).get(f.key), {
    code: 'THREEDS_GBA_VC_UNSUPPORTED', statusCode: 409,
  });
});

test('rejects an unprepared or original source', async (t) => {
  const f = fixture(t);
  f.managed3DS.getManagedSource = () => null;
  await assert.rejects(createPs5Managed3DSService(f).get(f.key), { code: 'PS5_3DS_MANAGED_NOT_READY' });
  f.managed3DS.getManagedSource = () => ({ sourcePath: f.output, original: true });
  await assert.rejects(createPs5Managed3DSService(f).get(f.key), { code: 'PS5_3DS_MANAGED_NOT_READY' });
});

test('rejects a stale manifest and changed output', async (t) => {
  const f = fixture(t);
  const service = createPs5Managed3DSService(f);
  fs.writeFileSync(f.manifestPath, JSON.stringify({ relative: 'other.cia', sourceSha256: 'a'.repeat(64), outputSha256: 'b'.repeat(64), outputBytes: 12 }));
  await assert.rejects(service.get(f.key), { code: 'PS5_3DS_MANAGED_STALE' });
  fs.writeFileSync(f.manifestPath, JSON.stringify({ relative: 'games/test.cia', sourceSha256: 'a'.repeat(64), outputSha256: 'b'.repeat(64), outputBytes: 12 }));
  fs.appendFileSync(f.output, '!');
  await assert.rejects(service.get(f.key), { code: 'PS5_3DS_MANAGED_STALE' });
});

test('rejects a symlinked managed output', async (t) => {
  const f = fixture(t);
  const real = `${f.output}.real`;
  fs.renameSync(f.output, real);
  fs.symlinkSync(real, f.output);
  await assert.rejects(createPs5Managed3DSService(f).get(f.key), { code: 'PS5_3DS_MANAGED_STALE' });
});
