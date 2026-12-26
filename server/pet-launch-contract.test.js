const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const root = path.resolve(__dirname, '..');
const serverSource = fs.readFileSync(path.join(root, 'server/server.js'), 'utf8');
const playerSource = fs.readFileSync(path.join(root, 'public/emulator-player.html'), 'utf8');

test('PET launch validates curated ZIPs and unwraps single programs', () => {
  assert.match(serverSource, /PET_CURATED_LAUNCH_VERSION = 'vice-xpet-m3u-zip-v1'/);
  assert.match(serverSource, /\/api\/pet-launch\/:gameKey\.zip/);
  assert.match(serverSource, /Multi-media PET archive must contain one first-entry M3U playlist/);
  assert.match(serverSource, /X-EmuHub-PET-Media-Count/);
  assert.match(playerSource, /let petCuratedArchiveLaunch = false/);
  assert.match(playerSource, /PET curated single-media archive validated; selecting direct inner content/);
  assert.match(playerSource, /pet: \['d64', 'prg', 'p00', 't64', 'tap'\]/);
  assert.match(
    playerSource,
    /!c128CuratedArchiveLaunch && !petCuratedArchiveLaunch && !plus4CuratedArchiveLaunch && !pc88NormalizedArchiveLaunch/,
  );
});

test('PET controls stay isolated and Bomber uses its real 40-column keys', () => {
  assert.match(playerSource, /vice_pet_model: '4032'/);
  assert.match(playerSource, /vice_mapper_up: 'RETROK_LEFTBRACKET'/);
  assert.match(playerSource, /vice_mapper_down: 'RETROK_RIGHTBRACKET'/);
  assert.match(playerSource, /vice_mapper_b: 'RETROK_SPACE'/);
  assert.match(playerSource, /vice_physical_keyboard_pass_through: requestedKeyboardMode === 'raw' \? 'enabled' : 'disabled'/);
});
