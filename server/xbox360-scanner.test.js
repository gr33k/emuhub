'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { countXbox360Archives, scanXbox360LaunchEntries } = require('./xbox360-scanner');

test('counts compressed Xbox 360 dumps without presenting them as launch-ready', () => {
  const files = ['Halo Reach.7z', 'A.zip', 'B.RAR', 'Playable.iso', 'readme.txt'];
  assert.equal(countXbox360Archives(files), 3);
  assert.equal(scanXbox360LaunchEntries(files).length, 1);
});

test('indexes only launch-ready Xbox 360 ISOs', () => {
  const entries = scanXbox360LaunchEntries([
    'Halo Reach.7z',
    'Halo Reach.iso',
    'Gears of War/default.xex',
    'Gears of War/alternate.xex',
    'Gears of War.zip',
  ]);
  assert.deepEqual(entries.map(({ title, rom_extension }) => [title, rom_extension]), [['Halo Reach', '.iso']]);
  assert.equal(entries[0].source_file, 'Halo Reach.iso');
});

test('keeps separately named releases rather than overwriting a game key', () => {
  const entries = scanXbox360LaunchEntries(['A/Game.iso', 'B/Game.iso']);
  assert.equal(entries.length, 2);
  assert.notEqual(entries[0].key, entries[1].key);
});
