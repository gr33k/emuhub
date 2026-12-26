const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const player = fs.readFileSync(path.join(__dirname, '..', 'public', 'emulator-player.html'), 'utf8');
const matrix = fs.readFileSync(path.join(__dirname, 'retroachievements-support-matrix.js'), 'utf8');

test('only the failing Atari Web multicart skips the automatic achievement core', () => {
  assert.match(player, /clientCoreLane === 'web' && systemId === 'atari2600' && gameKey === '2005 Minigame Multicart'/);
  assert.match(player, /clientCoreLane === 'web' && systemId === 'colecovision'/);
  assert.match(matrix, /entry\('colecovision',[^\n]+'qualifying'/);
  assert.match(matrix, /entry\('atari2600',[^\n]+'qualified'/);
  assert.doesNotMatch(player, /gameKey === 'Asteroids'/);
});
