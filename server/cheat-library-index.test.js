const assert = require('node:assert/strict');
const test = require('node:test');
const { listVisibleCheatGames } = require('./cheat-library-index');

test('Cheats lists only visible games from the selected system', () => {
  const config = { items: {
    zelda: { title: 'Zelda' },
    alpha: { title: 'Alpha' },
    hidden: { title: 'Hidden' },
    menu: { type: 'menu' },
    clone: { title: 'Clone', cloneof: 'zelda' },
    empty: { title: '  ' },
  } };
  assert.deepEqual(listVisibleCheatGames('nes', 'NES', config, new Set(['hidden'])), [
    { systemId: 'nes', systemName: 'NES', gameKey: 'alpha', title: 'Alpha' },
    { systemId: 'nes', systemName: 'NES', gameKey: 'zelda', title: 'Zelda' },
  ]);
});

test('Cheats handles a system without items', () => {
  assert.deepEqual(listVisibleCheatGames('nes', 'NES', {}), []);
});
