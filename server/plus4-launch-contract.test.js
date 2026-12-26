const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const root = path.resolve(__dirname, '..');
const serverSource = fs.readFileSync(path.join(root, 'server/server.js'), 'utf8');
const playerSource = fs.readFileSync(path.join(root, 'public/emulator-player.html'), 'utf8');
const wrapperSource = fs.readFileSync(path.join(root, 'src/pages/EmulatorPlayer.tsx'), 'utf8');
const controlsSource = fs.readFileSync(path.join(root, 'src/components/player/ControllerSupportPanel.tsx'), 'utf8');

test('Plus/4 launch keeps multi-media M3U sets intact and autostarts single-media aliases', () => {
  assert.match(serverSource, /PLUS4_CURATED_LAUNCH_VERSION = 'vice-xplus4-m3u-zip-v1'/);
  assert.match(serverSource, /\/api\/plus4-launch\/:gameKey\.zip/);
  assert.match(serverSource, /Multi-media Plus\/4 archive must contain one first-entry M3U playlist/);
  assert.match(serverSource, /X-EmuHub-Plus4-Media-Count/);
  assert.match(playerSource, /let plus4CuratedArchiveLaunch = false/);
  assert.match(playerSource, /Plus\/4 curated ZIP\/M3U launch selected/);
  assert.match(playerSource, /plus4MediaCount > 1/);
  assert.match(playerSource, /Plus\/4 curated single-media archive validated; selecting direct inner content/);
  assert.match(playerSource, /!petCuratedArchiveLaunch && !plus4CuratedArchiveLaunch && !pc88NormalizedArchiveLaunch/);
});

test('Plus/4 controls default to verified joyport 1 and isolate keyboard passthrough', () => {
  assert.match(playerSource, /const plus4Joyport = params\.get\('plus4Joyport'\) === '2' \? '2' : '1'/);
  assert.match(playerSource, /systemId === 'plus4' \? \{[\s\S]*?vice_joyport: plus4Joyport/);
  assert.match(playerSource, /vice_physical_keyboard_pass_through: requestedKeyboardMode === 'raw' \? 'enabled' : 'disabled'/);
  assert.match(wrapperSource, /PLUS4_JOYPORT_STORAGE_KEY = 'emuhub_plus4_joyport'/);
  assert.match(wrapperSource, /query\.set\('plus4Joyport', plus4Joyport\)/);
  assert.match(controlsSource, /Commodore Plus\/4 controls/);
  assert.match(controlsSource, /Port 1 is the verified 007 control path/);
  assert.match(controlsSource, /VICE xPlus4 joystick mapping/);
});
