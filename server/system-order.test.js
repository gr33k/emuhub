'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { DEFAULT_MODE, MODES, metadata, normalizeMode, compareSystems, decorateSystems } = require('./system-order');

test('metadata covers the registry and catalog-only aliases', () => {
  const registry = fs.readFileSync(path.join(__dirname, '../src/config/systems.ts'), 'utf8');
  const ids = [...registry.matchAll(/^  ([a-zA-Z0-9_]+): \{/gm)].map((match) => match[1]);
  const catalogOnly = ['3do', '3ds', 'neogeoaes'];
  const missing = [...new Set([...ids, ...catalogOnly])].filter((id) => !metadata[id]);
  assert.deepEqual(missing, []);
  for (const entry of Object.values(metadata)) {
    assert.ok(entry.manufacturer);
    assert.ok(entry.releaseYear === null || Number.isInteger(entry.releaseYear));
  }
});

test('favorites and Arcade are pinned for every sort mode', () => {
  const systems = [
    { id: 'snes', name: 'SNES' },
    { id: 'arcade', name: 'Arcade' },
    { id: 'favorites', name: 'Favorites' },
    { id: 'nes', name: 'NES' },
  ];
  for (const mode of MODES) {
    assert.deepEqual([...systems].sort((a, b) => compareSystems(a, b, mode)).slice(0, 2).map((system) => system.id), ['favorites', 'arcade']);
  }
  assert.equal(DEFAULT_MODE, 'manufacturer_year');
  assert.equal(normalizeMode('alpha'), 'alphabetical');
  assert.equal(normalizeMode('manufacturer'), 'manufacturer_alpha');
  assert.equal(normalizeMode('not-a-mode'), DEFAULT_MODE);
});

test('default keeps makers alphabetical and each maker chronological', () => {
  const systems = [
    { id: 'segaMD', name: 'Mega Drive' },
    { id: 'snes', name: 'SNES' },
    { id: 'segaMS', name: 'Master System' },
    { id: 'nes', name: 'NES' },
    { id: 'segaSG', name: 'SG-1000' },
  ];
  assert.deepEqual([...systems].sort(compareSystems).map((system) => system.id), ['nes', 'snes', 'segaSG', 'segaMS', 'segaMD']);
  assert.deepEqual([...systems].sort((a, b) => compareSystems(a, b, 'manufacturer_alpha')).map((system) => system.id), ['nes', 'snes', 'segaMS', 'segaMD', 'segaSG']);
});

test('unknown years and unsupported IDs have deterministic fallback', () => {
  const systems = [
    { id: 'tic80', name: 'TIC-80' },
    { id: 'lowresnx', name: 'LowRes NX' },
    { id: 'newcore', name: 'A future core' },
    { id: 'retro8', name: 'Retro8' },
  ];
  const sorted = [...systems].sort(compareSystems).map((system) => system.id);
  assert.deepEqual(sorted, ['lowresnx', 'retro8', 'tic80', 'newcore']);
  const decorated = decorateSystems(systems);
  assert.equal(decorated.find((system) => system.id === 'newcore').firstReleaseYear, null);
  assert.equal(decorated.find((system) => system.id === 'newcore').manufacturer, 'Other');
});

test('rank fields preserve order when clients filter unsupported systems', () => {
  const systems = [
    { id: 'nes', name: 'NES' },
    { id: 'segaSG', name: 'SG-1000' },
    { id: 'snes', name: 'SNES' },
    { id: 'arcade', name: 'Arcade' },
  ];
  const decorated = decorateSystems(systems);
  const filtered = decorated.filter((system) => system.id !== 'nes');
  filtered.sort((a, b) => a.orderIndex.manufacturer_year - b.orderIndex.manufacturer_year);
  assert.deepEqual(filtered.map((system) => system.id), ['arcade', 'snes', 'segaSG']);
  assert.equal(decorated[0].systemOrderVersion, 1);
});
