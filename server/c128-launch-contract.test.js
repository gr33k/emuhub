const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const root = path.resolve(__dirname, '..');
const serverSource = fs.readFileSync(path.join(root, 'server/server.js'), 'utf8');
const playerSource = fs.readFileSync(path.join(root, 'public/emulator-player.html'), 'utf8');
const curationSource = fs.readFileSync(path.join(root, 'scripts/curate_c128_collection.py'), 'utf8');

test('C128 launch keeps curated ZIP and multi-disk playlist intact', () => {
  assert.match(serverSource, /C128_CURATED_LAUNCH_VERSION = 'vice-x128-m3u-zip-v3'/);
  assert.match(serverSource, /\/api\/c128-launch\/:gameKey\.zip/);
  assert.match(serverSource, /Multi-disk C128 archive must contain one first-entry M3U playlist/);
  assert.match(serverSource, /X-EmuHub-C128-Media-Count/);
  assert.match(playerSource, /let c128CuratedArchiveLaunch = false/);
  assert.match(playerSource, /C128 curated ZIP\/M3U launch selected/);
  assert.match(playerSource, /c128v=vice-x128-m3u-zip-v3/);
  assert.match(playerSource, /!c128CuratedArchiveLaunch && !petCuratedArchiveLaunch/);
});

test('C128 launch enables direct physical keyboard passthrough without widening other VICE lanes', () => {
  assert.match(playerSource, /systemId === 'c128' \? \{[\s\S]*?vice_physical_keyboard_pass_through: 'enabled'/);
});

test('qualified Infocom titles start on the C128 80-column VDC display without changing other titles', () => {
  assert.match(playerSource, /'a-mind-forever-voyaging-1985'/);
  assert.match(playerSource, /'beyond-zork-the-coconut-of-quendor-1987'/);
  assert.match(playerSource, /useC128VdcOutput \? \{ vice_c128_video_output: 'VDC' \} : \{\}/);
  assert.match(curationSource, /C128_80_COLUMN_TITLES = \{[\s\S]*?"A Mind Forever Voyaging"[\s\S]*?"Beyond Zork - The Coconut of Quendor"/);
  assert.match(curationSource, /playlist_lines\.append\("#COMMAND:-80col"\)/);
  assert.match(serverSource, /function patchEmulatorJsC128M3uDiskLabelsMinified/);
  assert.match(serverSource, /"vice_x128"===this\.getCore\(\).*startsWith\("#"\)/);
});
