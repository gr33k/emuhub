'use strict';

const assert = require('assert/strict');
const fs = require('fs');
const path = require('path');
const test = require('node:test');

const root = path.resolve(__dirname, '..');
const iosSourceDir = process.env.EMUHUB_IOS_SOURCE_DIR;

test('the server authorizes the native achievement hash', () => {
  const serverSource = fs.readFileSync(path.join(root, 'server', 'server.js'), 'utf8');
  assert.match(serverSource, /launchTicket: launch\.ticket,\s+gameHash,\s+apiHost,/);
});

test('iOS native achievements use the server-authorized hash', { skip: !iosSourceDir }, () => {
  const bridgeSource = fs.readFileSync(
    path.join(
      iosSourceDir,
      'EmuHubRemote',
      'Sources',
      'NativeRuntime',
      'EmuHubAchievementsBridge.m',
    ),
    'utf8',
  );
  assert.match(bridgeSource, /rc_client_begin_load_game\(\s*client,\s*achievements->game_hash,/);
  assert.match(bridgeSource, /rc_client_begin_identify_and_load_game\(/);
});

test('iOS PS1 and Saturn achievements retain stock native cores and provider console IDs', { skip: !iosSourceDir }, () => {
  const manifest = JSON.parse(fs.readFileSync(
    path.join(
      iosSourceDir,
      'EmuHubRemote',
      'Resources',
      'NativeCores',
      'ios-native-core-manifest.json',
    ),
    'utf8',
  ));
  const bridgeSource = fs.readFileSync(
    path.join(
      iosSourceDir,
      'EmuHubRemote',
      'Sources',
      'NativeRuntime',
      'EmuHubAchievementsBridge.m',
    ),
    'utf8',
  );
  const systems = new Map(manifest.systems.map((system) => [system.id, system]));

  assert.equal(systems.get('psx')?.selectedCore, 'pcsx_rearmed');
  assert.equal(systems.get('segaSaturn')?.selectedCore, 'yabause');
  assert.match(bridgeSource, /\{"psx", RC_CONSOLE_PLAYSTATION\}/);
  assert.match(bridgeSource, /\{"segasaturn", RC_CONSOLE_SATURN\}/);
  assert.match(bridgeSource, /strcasecmp\(system_id, g_console_mappings\[index\]\.system_id\)/);
});
