const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const root = path.resolve(__dirname, '..');
const serverSource = fs.readFileSync(path.join(root, 'server/server.js'), 'utf8');
const playerSource = fs.readFileSync(path.join(root, 'public/emulator-player.html'), 'utf8');

test('C64 launch keeps curated ZIP and multi-disk playlist intact', () => {
  assert.match(serverSource, /C64_CURATED_LAUNCH_VERSION = 'vice-x64sc-m3u-zip-v1'/);
  assert.match(serverSource, /\/api\/c64-launch\/:gameKey\.zip/);
  assert.match(serverSource, /Multi-disk C64 archive must contain one first-entry M3U playlist/);
  assert.match(serverSource, /X-EmuHub-C64-Media-Count/);
  assert.match(playerSource, /let c64CuratedArchiveLaunch = false/);
  assert.match(playerSource, /C64 curated ZIP\/M3U launch selected/);
  assert.match(playerSource, /!c64CuratedArchiveLaunch && !c128CuratedArchiveLaunch/);
});

test('C64 launch uses explicit joystick port and isolates keyboard passthrough by input mode', () => {
  assert.match(playerSource, /const c64Joyport = params\.get\('c64Joyport'\) === '1' \? '1' : '2'/);
  assert.match(playerSource, /vice_joyport: c64Joyport/);
  assert.match(playerSource, /vice_physical_keyboard_pass_through: requestedKeyboardMode === 'raw' \? 'enabled' : 'disabled'/);
});
