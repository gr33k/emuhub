'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const catalog = require('./native-media-catalog.cjs');

test('operator catalogs only use local JSON leaves', () => {
  assert.equal(catalog.file('test.json'), '/opt/emuhub-library/test.json');
  for (const name of ['../test.json', '/tmp/a.json', 'file.js']) assert.throws(() => catalog.file(name));
  assert.deepEqual(catalog.load('missing-test-fixture.json'), []);
});

test('one malformed or ambiguous row rejects the whole catalog', t => {
  const good = {source: 'Disk 1.zip'};
  let rows = [good];
  t.mock.method(fs, 'openSync', () => 19);
  t.mock.method(fs, 'fstatSync', () => ({isFile: () => true, size: 128}));
  t.mock.method(fs, 'closeSync', () => {});
  t.mock.method(fs, 'readFileSync', () => JSON.stringify({rows}));
  const load = () => catalog.load('example.json', 'rows');
  assert.deepEqual(load(), [good]);
  for (const source of [good.source, '../x', 'x\\y', '', '..', '\0', null]) {
    rows = [good, {source}];
    assert.deepEqual(load(), []);
  }
});
