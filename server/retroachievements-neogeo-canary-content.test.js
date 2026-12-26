const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { CORE_COMMIT, resolveNeoGeoCanaryContent } = require('./retroachievements-neogeo-canary-content');

const digest = (bytes) => crypto.createHash('sha256').update(bytes).digest('hex');

test('accepts only the manifest-pinned private copy of the owned set', async (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'eh-ra-neogeo-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const dataDir = path.join(root, 'data');
  const romsDir = path.join(root, 'roms');
  const cacheDir = path.join(dataDir, 'cache', 'ra-neogeo-canary');
  const ownedDir = path.join(romsDir, 'neogeoaes');
  fs.mkdirSync(cacheDir, { recursive: true });
  fs.mkdirSync(ownedDir, { recursive: true });
  const source = Buffer.from('owned-rom-fixture');
  const normalized = Buffer.from('normalized-rom-fixture');
  const sourcePath = path.join(ownedDir, 'mslug.zip');
  const cachePath = path.join(cacheDir, 'mslug.zip');
  const manifestPath = path.join(cacheDir, 'mslug.json');
  fs.writeFileSync(sourcePath, source);
  fs.writeFileSync(cachePath, normalized);
  fs.writeFileSync(manifestPath, JSON.stringify({
    schema: 1,
    gameKey: 'mslug',
    coreCommit: CORE_COMMIT,
    sourceSha256: digest(source),
    normalizedSha256: digest(normalized),
  }));
  const input = { dataDir, romsDir, gameKey: 'mslug', sourceFile: 'mslug.zip' };
  assert.equal(await resolveNeoGeoCanaryContent(input), cachePath);
  assert.equal(await resolveNeoGeoCanaryContent({ ...input, sourceFile: '../mslug.zip' }), null);

  fs.writeFileSync(cachePath, 'changed');
  assert.equal(await resolveNeoGeoCanaryContent(input), null);
  fs.writeFileSync(cachePath, normalized);
  fs.writeFileSync(sourcePath, 'changed');
  assert.equal(await resolveNeoGeoCanaryContent(input), null);
  fs.writeFileSync(sourcePath, source);
  fs.rmSync(cachePath);
  fs.symlinkSync(sourcePath, cachePath);
  assert.equal(await resolveNeoGeoCanaryContent(input), null);
});
