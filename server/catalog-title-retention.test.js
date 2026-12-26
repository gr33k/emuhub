'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
const { formatDreamcastTitle } = require('./dreamcast-title');

const source = fs.readFileSync(path.join(__dirname, 'server.js'), 'utf8');
const start = source.indexOf('function mergeSavedItemWithFresh');
const end = source.indexOf('function mergeSavedConfigWithFresh', start);
assert.ok(start >= 0 && end > start);
const merge = vm.runInNewContext(`${source.slice(start, end)}; mergeSavedItemWithFresh`, { path, formatDreamcastTitle });

test('scraped titles survive a rescan without changing launch identity', () => {
  for (const systemId of ['arcade', 'neogeoaes', 'dreamcast']) {
    const saved = { title: 'Metal Slug', source_file: 'mslug.zip', preferred_core: 'fbneo' };
    const fresh = { title: 'mslug', source_file: 'mslug.zip', rom_extension: '.zip' };
    const merged = merge(saved, fresh, systemId);
    assert.equal(merged.title, 'Metal Slug', systemId);
    assert.equal(merged.source_file, 'mslug.zip', systemId);
    assert.equal(merged.rom_extension, '.zip', systemId);
    assert.equal(merged.preferred_core, 'fbneo', systemId);
  }
});

test('a changed ROM source does not inherit an unrelated scraped title', () => {
  const merged = merge(
    { title: 'Sonic Adventure', source_file: 'old.gdi' },
    { title: 'Crazy Taxi', source_file: 'new.gdi' },
    'dreamcast',
  );
  assert.equal(merged.title, 'Crazy Taxi');
  assert.equal(merged.source_file, 'new.gdi');
});

test('a raw short name yields to improved scanner metadata', () => {
  const merged = merge(
    { title: 'mslug', source_file: 'mslug.zip' },
    { title: 'Metal Slug', source_file: 'mslug.zip' },
    'neogeoaes',
  );
  assert.equal(merged.title, 'Metal Slug');
});

test('unrelated systems retain their existing rescan behavior', () => {
  const merged = merge(
    { title: 'Custom NES Name', source_file: 'game.nes' },
    { title: 'Game', source_file: 'game.nes' },
    'nes',
  );
  assert.equal(merged.title, 'Game');
});

test('Dreamcast rescan removes dump tags while retaining distinct discs', () => {
  const sourceFile = 'D2 v1.000 (2000)(US)(Disc 2 of 4)[!].gdi';
  const merged = merge(
    { title: 'D2 v1.000[!]', source_file: sourceFile },
    { title: 'D2 v1.000[!]', source_file: sourceFile, rom_extension: '.gdi' },
    'dreamcast',
  );
  assert.equal(merged.title, 'D2 (Disc 2 of 4)');
  assert.equal(merged.source_file, sourceFile);
});
