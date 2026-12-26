'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const source = fs.readFileSync(path.join(__dirname, 'server.js'), 'utf8');

function block(start, end) {
  const first = source.indexOf(start);
  const last = source.indexOf(end, first);
  assert.ok(first >= 0 && last > first, `Missing ${start} block`);
  return source.slice(first, last);
}

test('native console mounts are offered once in the right Compose groups', () => {
  const categories = block('const SYSTEM_CATEGORIES = {', '// Human-friendly names');
  const expected = {
    nintendo: ['fds', '3ds', 'wiiu', 'switch', 'switch2'],
    sony: ['ps2', 'ps3', 'vita'],
    microsoft: ['xbox', 'xbox360'],
    snk: ['neogeoaes'],
  };
  const seen = new Map();
  for (const [, group, rawIds] of categories.matchAll(/(\w+): \{ label: '[^']+', ids: \[([^\]]+)\] \}/g)) {
    for (const [, id] of rawIds.matchAll(/'([^']+)'/g)) {
      assert.ok(!seen.has(id), `${id} appears in more than one Compose group`);
      seen.set(id, group);
    }
  }
  for (const [group, ids] of Object.entries(expected)) {
    for (const id of ids) assert.equal(seen.get(id), group, `${id} is missing from ${group}`);
  }
});

test('Wii U and Vita Compose paths are editable and existing mounts win', () => {
  const metadata = block('const COMPOSE_SYSTEM_META = {', 'function hasRomsOnDisk');
  assert.match(metadata, /wiiu: \{ name: 'WiiU', host: '\/path\/to\/roms\/WiiU' \}/);
  assert.match(metadata, /vita: \{ name: 'PSVita', host: '\/path\/to\/roms\/PSVita' \}/);
  assert.match(source, /existing\.volumes\[id\] \|\| existing\.volumesCommented\[id\] \|\| meta\.host/);
  assert.match(source, /for \(const cat of Object\.values\(SYSTEM_CATEGORIES\)\) \{\s*yaml \+= .*cat\.label.*;\s*for \(const id of cat\.ids\) yaml \+= emitVolumeLine\(id\);/s);
});

test('generator reads the live Compose paths rather than stale config placeholders', () => {
  const compose = fs.readFileSync(path.join(__dirname, '..', 'docker-compose.yml'), 'utf8');
  assert.match(compose, /^  - \.\/docker-compose\.yml:\/app\/docker-compose\.yml:ro$/m);
  const parserSource = block('function parseComposeVolumeSpec(', 'function scoreComposeCandidate(');
  const parse = new Function('KNOWN_ENV_KEYS', 'DEPRECATED_ENV_KEYS', `${parserSource}\nreturn parseComposeContent;`)(new Set(), new Set());
  const parsed = parse(compose);
  const expected = {
    fds: './roms/fds',
    neogeoaes: './roms/neogeoaes',
    xbox: './roms/xbox',
    xbox360: './roms/xbox360',
    ps2: './roms/ps2',
    ps3: './roms/ps3',
    vita: './roms/vita',
    wiiu: './roms/wiiu',
    switch: './roms/switch',
    switch2: './roms/switch2',
  };
  for (const [id, host] of Object.entries(expected)) {
    assert.equal(parsed.volumes[id], host, `${id} must retain its configured host path`);
    assert.ok(parsed.activeIds.has(id), `${id} must remain active`);
  }
});
