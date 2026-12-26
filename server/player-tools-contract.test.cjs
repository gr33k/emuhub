const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { resolve } = require('node:path');
const test = require('node:test');

const root = resolve(__dirname, '..');
const emulatorJsPlayers = [
  'emulator-player.html',
  'segacd-player.html',
  '3do-player.html',
  'cdi-player.html',
  'pcecd-player.html',
  'pcfx-player.html',
  'quake-player.html',
  'dreamcast-player.html',
];

for (const file of emulatorJsPlayers) {
  test(`${file} exposes the safe capture toolbar`, () => {
    const source = readFileSync(resolve(root, 'public', file), 'utf8');
    const buttonBlock = source.match(/window\.EJS_Buttons\s*=\s*\{([\s\S]*?)\n\s*\};/);
    assert.ok(buttonBlock, 'missing EJS_Buttons configuration');
    assert.match(buttonBlock[1], /\bscreenRecord:\s*true\b/);
    assert.match(buttonBlock[1], /\bscreenshot:\s*true\b/);
    assert.match(buttonBlock[1], /\bvolume:\s*true\b/);
    assert.doesNotMatch(buttonBlock[1], /\bcacheManager:\s*true\b/);
    assert.doesNotMatch(buttonBlock[1], /\bquickLoad:\s*true\b/);
  });
}

test('Dolphin remains outside the EmulatorJS toolbar contract', () => {
  const source = readFileSync(resolve(root, 'public', 'dolphin-player.html'), 'utf8');
  assert.doesNotMatch(source, /window\.EJS_Buttons\s*=/);
});
