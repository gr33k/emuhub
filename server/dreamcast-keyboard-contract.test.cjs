const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const player = fs.readFileSync(path.join(__dirname, '..', 'public', 'dreamcast-player.html'), 'utf8');
const bindings = player.match(/const DREAMCAST_KEYBOARD_BINDINGS = new Map\(\[([\s\S]*?)\]\);/)?.[1];

test('Dreamcast keyboard bridge is on by default but can be disabled', () => {
  assert.match(player, /enableDreamcastKeyboardBridge = params\.get\('dreamcastKeyboardBridge'\) !== '0'/);
  assert.match(player, /enableDreamcastGamepadShim = params\.get\('dreamcastGamepadShim'\) === '1'/);
});

test('Dreamcast face keys match the displayed A/B/X/Y map', () => {
  assert.ok(bindings, 'Dreamcast keyboard bindings exist');
  for (const [key, button] of [['X', 0], ['Z', 1], ['S', 2], ['A', 3]]) {
    assert.match(bindings, new RegExp(`\\['Key${key}', \\{ button: ${button}, value: 1, release: 0 \\}\\]`));
    assert.match(bindings, new RegExp(`\\['${key.toLowerCase()}', \\{ button: ${button}, value: 1, release: 0 \\}\\]`));
  }
  assert.match(player, /if \(targetButtons\.includes\(0\)\) return 650;/);
});
