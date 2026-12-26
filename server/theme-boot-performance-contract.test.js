const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const source = fs.readFileSync(path.join(__dirname, 'server.js'), 'utf8');

test('boot theme restore avoids rereading content for existing preserved assets', () => {
  assert.match(source, /const mainDestPresent = isNonEmptyFile\(mainDest, minBytes\)/);
  assert.match(source, /const sysDestPresent = isNonEmptyFile\(sysDest, minBytes\)/);
  assert.match(source, /if \(mainDestPresent && sysDestPresent\) continue/);
  assert.match(source, /if \(mainDestPresent && isValidAssetFile\(mainDest, ext\)\)/);
});

test('boot corner sync uses metadata while mutation paths retain validation', () => {
  assert.match(source, /function hasActivePlatformCornerAsset\(systemId, \{ validateAsset = true \} = \{\}\)/);
  assert.match(source, /return !validateAsset \|\| isValidAssetFile\(activePath, '\.png'\)/);
  assert.match(source, /syncAllMainMenuCornerFlags\(\{ validateAssets: false \}\)/);
});

test('theme restore reports its startup duration', () => {
  assert.match(source, /const startedAt = Date\.now\(\)/);
  assert.match(source, /Theme init: restored \$\{restored\} bundled \+ applied \$\{applied\} user-selected assets in \$\{durationMs\}ms/);
});
