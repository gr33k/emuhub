'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { formatDreamcastTitle } = require('./dreamcast-title');

test('removes dump revisions and verification tags without changing a title', () => {
  assert.equal(formatDreamcastTitle('Crazy Taxi v1.004[!]', 'Crazy Taxi v1.004 (1999)(Sega)(NTSC)(US)[!].gdi'), 'Crazy Taxi');
  assert.equal(formatDreamcastTitle('Aero Wings 2 v1.001[!]', 'AeroWings 2 v1.001.gdi'), 'Aero Wings 2');
});

test('keeps multi-disc games distinguishable', () => {
  const source = 'Alone in the Dark - The New Nightmare v1.000 (2001)(US)(Disc 2 of 2)[!].gdi';
  assert.equal(formatDreamcastTitle('Alone in the Dark The New Nightmare v1.000[!]', source), 'Alone in the Dark The New Nightmare (Disc 2 of 2)');
  assert.equal(formatDreamcastTitle('D2 (Disc 1 of 4)', 'D2 (Disc 1 of 4).gdi'), 'D2 (Disc 1 of 4)');
});

test('does not strip meaningful editions or game numbers', () => {
  assert.equal(formatDreamcastTitle('Sonic Adventure 2 - Battle', 'sonic.gdi'), 'Sonic Adventure 2 - Battle');
  assert.equal(formatDreamcastTitle('Version 2', 'version2.gdi'), 'Version 2');
});
