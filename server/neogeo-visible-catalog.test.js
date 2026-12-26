'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');

function visibleSystemPredicate(source) {
  const start = source.indexOf('function isVisibleSystemId(');
  const end = source.indexOf('// Systems NOT supported by EmulatorJS CDN', start);
  assert.ok(start >= 0 && end > start);
  return vm.runInNewContext(`${source.slice(start, end)}; isVisibleSystemId`);
}

test('one Neo Geo cartridge entry is in the generated wheel, with Neo Geo CD untouched', () => {
  const source = fs.readFileSync(path.join(root, 'server/server.js'), 'utf8');
  const start = source.indexOf('function writeMainMenuConfigFromResults');
  const end = source.indexOf('function updateMainMenuConfigForSystem', start);
  assert.ok(start >= 0 && end > start);
  let written = '';
  const writeMenu = vm.runInNewContext(`${source.slice(start, end)}; writeMainMenuConfigFromResults`, {
    fs: {
      existsSync: () => false,
      writeFileSync: (_file, data) => { written = data; },
    },
    path,
    CONFIG_DIR: '/config',
    DATA_DIR: '/data',
    isVisibleSystemId: visibleSystemPredicate(source),
  });
  writeMenu([
    { systemId: 'neogeo', romCount: 140 },
    { systemId: 'neogeoaes', romCount: 141 },
    { systemId: 'neocd', romCount: 3 },
  ]);
  const menu = JSON.parse(written);
  assert.deepEqual(Object.keys(menu.items), ['neogeoaes', 'neocd']);
  assert.equal(menu.display_items, 2);
});

test('public system catalog has one cartridge Neo Geo and keeps Neo Geo CD', async () => {
  const source = fs.readFileSync(path.join(root, 'server/server.js'), 'utf8');
  const start = source.indexOf('async function handleGetSystems(');
  const end = source.indexOf('function buildFrontendSearchIndex(', start);
  assert.ok(start >= 0 && end > start);
  const names = new Map([
    ['neogeo', 'Neo Geo MVS'],
    ['neogeoaes', 'Neo Geo'],
    ['neocd', 'Neo Geo CD'],
  ]);
  let response;
  const handle = vm.runInNewContext(`${source.slice(start, end)}; handleGetSystems`, {
    listConfigEntries: () => [...names.keys()].map(id => ({ id })),
    isVisibleSystemId: visibleSystemPredicate(source),
    shouldBrowsePendingWindowsNativeSystem: () => true,
    getConfigSummary: ({ id }) => ({ id, name: names.get(id), gameCount: 2 }),
    decorateSystems: systems => systems,
  });
  await handle({}, { json: value => { response = value; } });
  assert.deepEqual(JSON.parse(JSON.stringify(response.map(({ id, name }) => ({ id, name })))), [
    { id: 'neogeoaes', name: 'Neo Geo' },
    { id: 'neocd', name: 'Neo Geo CD' },
  ]);
});

test('registered-system menu rebuild cannot reintroduce the MVS wheel item', () => {
  const source = fs.readFileSync(path.join(root, 'server/server.js'), 'utf8');
  const start = source.indexOf('function rebuildMainConfigFromRegisteredSystems(');
  const end = source.indexOf('async function registerExtraCoreSystems(', start);
  assert.ok(start >= 0 && end > start);
  let written;
  const rebuild = vm.runInNewContext(`${source.slice(start, end)}; rebuildMainConfigFromRegisteredSystems`, {
    listConfigEntries: () => ['neogeo', 'neogeoaes', 'neocd'].map(id => ({ id })),
    isVisibleSystemId: visibleSystemPredicate(source),
    fs: { existsSync: () => false, writeFileSync: (_file, data) => { written = data; } },
    path,
    CONFIG_DIR: '/config',
    DATA_DIR: '/data',
  });
  rebuild();
  assert.deepEqual(Object.keys(JSON.parse(written).items), ['neogeoaes', 'neocd']);
});

test('MVS is retired from the registry while AES and CD remain', () => {
  const registry = fs.readFileSync(path.join(root, 'src/config/systems.ts'), 'utf8');
  const server = fs.readFileSync(path.join(root, 'server/server.js'), 'utf8');
  assert.doesNotMatch(registry, /\bneogeo:\s*\{/);
  assert.match(registry, /neogeoaes:\s*\{/);
  assert.match(registry, /neocd:\s*\{/);
  assert.match(registry, /neogeoaes:\s*\{[\s\S]{0,100}name: 'Neo Geo'/);
  assert.match(server, /'neogeoaes': 'Neo Geo'/);
  assert.match(server, /REMOVED_SYSTEM_IDS = new Set\([^\n]*'neogeo'/);
  assert.match(server, /neogeo: 'neogeoaes'/);
  assert.match(server, /function buildFrontendSearchIndex\([\s\S]*?!isVisibleSystemId\(entry\.id\)/);
  assert.match(server, /function refreshFrontendSearchIndex\([\s\S]*?!isVisibleSystemId\(entry\.id\)/);
});
