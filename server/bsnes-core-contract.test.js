const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const serverSource = fs.readFileSync(path.resolve(__dirname, 'server.js'), 'utf8');
const coreDir = path.resolve(__dirname, 'bundled-core-archives/bsnes');
const provenance = JSON.parse(fs.readFileSync(path.join(coreDir, 'provenance.json'), 'utf8'));

function sha256(filename) {
  return crypto.createHash('sha256').update(fs.readFileSync(path.join(coreDir, filename))).digest('hex');
}

test('bsnes uses integrity-checked bundled standard and threaded fallbacks', () => {
  assert.match(serverSource, /BUNDLED_CDN_CORE_ARCHIVES/);
  assert.match(serverSource, /installBundledCdnCoreArchive\(coreFile, dest, log\)/);
  assert.match(serverSource, /installBundledCdnCoreArchive\(candidate\.filename, destPath\)/);
  assert.equal((serverSource.match(/serveBundledCdnCoreReport\(res, coreId\)/g) || []).length, 3);
  for (const [filename, expectedHash] of Object.entries(provenance.bundledArchives)) {
    const archivePath = path.join(coreDir, filename);
    assert.ok(fs.statSync(archivePath).size > 1000, `${filename} must not be empty`);
    assert.deepEqual(fs.readFileSync(archivePath).subarray(0, 6), Buffer.from([0x37, 0x7a, 0xbc, 0xaf, 0x27, 0x1c]));
    assert.equal(sha256(filename), expectedHash);
    assert.match(serverSource, new RegExp(expectedHash));
  }
});

test('bsnes bundled report, provenance, and license are complete', () => {
  assert.equal(sha256('bsnes.json'), provenance.reportSha256);
  assert.equal(JSON.parse(fs.readFileSync(path.join(coreDir, 'bsnes.json'), 'utf8')).core, 'bsnes');
  assert.match(provenance.compatibilityAdjustment, /minimumEJSVersion changed from 4\.3\.0 to 4\.2\.3/);
  assert.ok(fs.statSync(path.join(coreDir, provenance.license)).size > 1000);
});
