import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';

const playerSource = fs.readFileSync(new URL('../public/quake-player.html', import.meta.url), 'utf8');
const wrapperSource = fs.readFileSync(new URL('../src/pages/EmulatorPlayer.tsx', import.meta.url), 'utf8');
const serverSource = fs.readFileSync(new URL('./server.js', import.meta.url), 'utf8');

test('Quake direct-keyboard mode bypasses the RetroPad interception table', () => {
  assert.match(
    playerSource,
    /systemId === 'quake' && !DIRECT_KEYBOARD_SYSTEMS\.has\(systemId\)/,
  );
  assert.match(playerSource, /if \(DIRECT_KEYBOARD_SYSTEMS\.has\(systemId\)\) \{\s*return KEYBOARD_PASSTHROUGH_CONTROLS;/);
  assert.match(playerSource, /9:\s*\{\s*'value': 'x',[^\n]*Look up/);
});

test('Quake wrapper captures every native vertical-look key without changing other systems', () => {
  for (const key of ['PageUp', 'PageDown', 'Home', 'x', 'X', 'z', 'Z', 'c', 'C']) {
    assert.match(wrapperSource, new RegExp(`'${key}',`));
  }
  assert.match(wrapperSource, /systemId === 'quake' && \(QUAKE_RAW_KEYBOARD_KEYS\.has/);
  assert.match(wrapperSource, /\? 'v405-quake-shader-sublanes'/);
  assert.match(wrapperSource, /\? 'v436-wolf3d-ecwolf-input-latch'/);
  assert.match(playerSource, /quake-launch\/\$\{encodeURIComponent\(gameKey\)\}\.zip\?bundle=v11-native-c-fire/);
});

test('prepared Quake bundles contain native vertical-look bindings before core boot', () => {
  assert.match(serverSource, /quake-launch-v11-native-c-fire-autoexec/);
  assert.match(serverSource, /const quakeKeyboardDirs = new Set\(\['id1', variantDir\]\)/);
  assert.match(serverSource, /'bind "x" "\+lookup"'/);
  assert.match(serverSource, /'bind "z" "\+lookdown"'/);
  assert.match(serverSource, /'bind "LCTRL" "\+attack"'/);
  assert.match(serverSource, /'bind "RCTRL" "\+attack"'/);
  assert.match(serverSource, /'bind "c" "\+movedown"'/);
  assert.doesNotMatch(serverSource, /'bind "(?:c|HOME)" "(?:wait; )*centerview"'/);
  assert.doesNotMatch(serverSource, /'bind "CTRL" "\+attack"'/);
  assert.match(serverSource, /"bind \\\"'\\\" \\\"toggleconsole\\\""/);
  assert.match(serverSource, /stagedEntries\.push\(\{ abs: autoexecTarget, rel: autoexecRel \}\)/);
});
