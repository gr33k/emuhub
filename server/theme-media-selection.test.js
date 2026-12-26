const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { isDestinationAtLeastAsNew, copyThemeAssetIfChanged } = require('./theme-media-selection');

test('boot restoration preserves unchanged media mtimes and replaces changed bytes', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'emuhub-theme-copy-'));
  const source = path.join(root, 'selected.mp4');
  const destination = path.join(root, 'active.mp4');
  try {
    const media = Buffer.alloc(128 * 1024 + 3, 7);
    fs.writeFileSync(source, media);
    assert.equal(copyThemeAssetIfChanged(source, destination), true);
    const before = fs.statSync(destination).mtimeMs;
    assert.equal(copyThemeAssetIfChanged(source, destination), false);
    assert.equal(fs.statSync(destination).mtimeMs, before);

    media[128 * 1024 + 2] = 8;
    fs.writeFileSync(source, media);
    assert.equal(copyThemeAssetIfChanged(source, destination), true);
    assert.deepEqual(fs.readFileSync(destination), media);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('selected theme media is reapplied only when its upload is newer', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'emuhub-theme-selection-'));
  const source = path.join(root, 'uploaded.mp4');
  const destination = path.join(root, 'active.mp4');
  try {
    fs.writeFileSync(source, Buffer.alloc(300));
    fs.writeFileSync(destination, Buffer.alloc(300));
    const now = Date.now();
    fs.utimesSync(source, now / 1000, now / 1000);
    fs.utimesSync(destination, (now + 1000) / 1000, (now + 1000) / 1000);
    assert.equal(isDestinationAtLeastAsNew(source, destination), true);

    fs.utimesSync(source, (now + 2000) / 1000, (now + 2000) / 1000);
    assert.equal(isDestinationAtLeastAsNew(source, destination), false);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('missing and empty active media are never considered current', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'emuhub-theme-selection-'));
  const source = path.join(root, 'uploaded.mp4');
  const destination = path.join(root, 'active.mp4');
  try {
    fs.writeFileSync(source, Buffer.alloc(300));
    assert.equal(isDestinationAtLeastAsNew(source, destination), false);
    fs.writeFileSync(destination, Buffer.alloc(0));
    assert.equal(isDestinationAtLeastAsNew(source, destination), false);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('boot restore skips current selected assets and never creates PNG aliases for videos', () => {
  const serverSource = fs.readFileSync(path.join(__dirname, 'server.js'), 'utf8');
  assert.match(serverSource, /const mainDestCurrent = isNonEmptyFile\(mainDest, minBytes\)/);
  assert.match(serverSource, /if \(!mainDestCurrent\) \{[\s\S]{0,220}optimizeMediaAssetInPlace\(mainDest, folder\)/);
  assert.match(serverSource, /const sysDestCurrent = isNonEmptyFile\(selectedSysDest, minBytes\)/);
  assert.match(serverSource, /const needsPngAlias = folder !== 'videos' && uploadedExt !== '\.png'/);
});
