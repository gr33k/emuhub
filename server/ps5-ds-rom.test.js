'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { parseNdsListing, resolvePS5DSRom } = require('./ps5-ds-rom');

const entry = { XADFileName: '007 - GoldenEye.nds', XADFileSize: 65569340, XADIndex: 0 };
const listing = (entries) => JSON.stringify({ lsarFormatVersion: 2, lsarContents: entries });

test('select one bounded NDS entry by archive index', () => {
  assert.deepEqual(parseNdsListing(listing([entry])), {
    entryName: '007 - GoldenEye.nds', size: 65569340, index: 0,
  });
  assert.equal(parseNdsListing(listing([entry, { ...entry, XADIndex: 1 }])), null);
  assert.equal(parseNdsListing(listing([{ ...entry, XADFileName: '../bad.nds' }])), null);
  assert.equal(parseNdsListing(listing([{ ...entry, XADFileSize: 999999999999 }])), null);
  assert.equal(parseNdsListing(listing([{ ...entry, XADSolidObject: [{ Encrypted: 1 }] }])), null);
  assert.equal(parseNdsListing(listing([{ ...entry, XADIndex: -1 }])), null);
  assert.equal(parseNdsListing(listing([entry, { XADFileName: 'readme.txt', XADIndex: 0 }])), null);
  assert.equal(parseNdsListing('not json'), null);
  assert.equal(resolvePS5DSRom('/roms', '../bad.rar'), null);
  assert.equal(parseNdsListing(listing([{ ...entry, XADFileName: 'Love Is... in Bloom.nds' }]))?.entryName,
    'Love Is... in Bloom.nds');
});
