'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, 'server.js'), 'utf8');
const start = source.indexOf('function hydratePlatformAssetFromBundledTheme(');
const end = source.indexOf('\nfunction flattenScreenScraperMedia(', start);
assert.ok(start >= 0 && end > start, 'platform fallback source must be found');

test('platform scrape fallback preserves a selected upload, then restores bundled art only when selected', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'emuhub-platform-preserve-'));
  const dataDir = path.join(root, 'data');
  const bundled = path.join(root, 'bundled');
  const active = path.join(dataDir, 'main', 'backgrounds', 'nes.png');
  const original = path.join(bundled, 'main', 'backgrounds', 'nes.png');
  fs.mkdirSync(path.dirname(active), { recursive: true });
  fs.mkdirSync(path.dirname(original), { recursive: true });
  fs.writeFileSync(active, 'my selected background');
  fs.writeFileSync(original, 'original bundled background');
  let selection = { nes: { backgrounds: 'uploaded:nes_1.png' } };
  const context = {
    fs, path, DATA_DIR: dataDir,
    getAssetExtForKind: () => '.png',
    getAssetFolderForKind: () => 'backgrounds',
    loadThemeSelections: () => selection,
    ensureHandheldNoneSelection: () => false,
    getBundledThemeRoots: () => [bundled],
    isNonEmptyFile: file => fs.existsSync(file) && fs.statSync(file).size > 0,
    ensureDirectory: directory => fs.mkdirSync(directory, { recursive: true }),
  };
  vm.runInNewContext(source.slice(start, end) + '\nthis.hydrate = hydratePlatformAssetFromBundledTheme;', context);
  try {
    assert.equal(context.hydrate('nes', 'background'), true);
    assert.equal(fs.readFileSync(active, 'utf8'), 'my selected background');
    selection = { nes: { backgrounds: 'bundled' } };
    assert.equal(context.hydrate('nes', 'background'), true);
    assert.equal(fs.readFileSync(active, 'utf8'), 'original bundled background');
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});
