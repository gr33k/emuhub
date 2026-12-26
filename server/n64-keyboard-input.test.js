const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { resolve } = require('node:path');
const test = require('node:test');

const playerDocuments = ['emulator-player.html', 'pcfx-player.html'];

function n64Bindings(documentName) {
  const playerSource = readFileSync(resolve(__dirname, '..', 'public', documentName), 'utf8');
  const start = playerSource.indexOf('const N64_KEYBOARD_BINDINGS');
  return playerSource.slice(start, playerSource.indexOf('const ', start + 6));
}

test('maps the N64 keyboard fire key to Mupen64Plus Z-trigger in every mirrored player', () => {
  for (const documentName of playerDocuments) {
    const bindings = n64Bindings(documentName);
  assert.match(bindings, /\['KeyC', \{ button: 12, value: 1, release: 0 \}\]/);
  assert.doesNotMatch(bindings, /\['KeyC', \{ button: 1,/);
  }
});

test('maps N64 C-buttons to the right analog axes', () => {
  const bindings = n64Bindings('emulator-player.html');
  assert.match(bindings, /\['KeyW', \{ button: 23, value: 32767, release: 0 \}\]/);
  assert.match(bindings, /\['KeyS', \{ button: 22, value: 32767, release: 0 \}\]/);
  assert.match(bindings, /\['KeyA', \{ button: 21, value: 32767, release: 0 \}\]/);
  assert.match(bindings, /\['KeyD', \{ button: 20, value: 32767, release: 0 \}\]/);
});

test('retains N64 analog movement and menu fallback on arrow keys', () => {
  const bindings = n64Bindings('emulator-player.html');
  assert.match(bindings, /\['ArrowUp', \{ buttons: \[4, 19\], value: 32767, release: 0 \}\]/);
  assert.match(bindings, /\['ArrowRight', \{ buttons: \[7, 16\], value: 32767, release: 0 \}\]/);
});
