'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, 'server.js'), 'utf8');

function loadFunction(name, nextName, context) {
  const start = source.indexOf(`function ${name}(`);
  const end = source.indexOf(`\nfunction ${nextName}(`, start);
  assert.ok(start >= 0 && end > start, `${name} source must be found`);
  return vm.runInNewContext(`(${source.slice(start, end)})`, context);
}

function loadAsyncFunction(name, nextName, context) {
  const start = source.indexOf(`async function ${name}(`);
  const end = source.indexOf(`\nasync function ${nextName}(`, start) >= 0
    ? source.indexOf(`\nasync function ${nextName}(`, start)
    : source.indexOf(`\nfunction ${nextName}(`, start);
  assert.ok(start >= 0 && end > start, `${name} source must be found`);
  return vm.runInNewContext(`(${source.slice(start, end)})`, context);
}

test('cross-process catalog changes refresh native counts without re-reading unchanged games', () => {
  const section = source.slice(source.indexOf('function getConfigSummary('), source.indexOf('async function getCoreStatusSnapshot('));
  let version = 1;
  let reads = 0;
  const summary = vm.runInNewContext('(' + section.trim() + ')', {
    fs: { statSync: () => ({ size: 100, mtimeMs: version }) },
    _configSummaryCache: new Map(), loadConfigSummaryDiskCache() {}, scheduleConfigSummaryDiskCachePersist() {},
    getPrettySystemTitle: id => id,
    readJson() { reads++; return { items: Array(version) }; },
  });
  for (const id of ['vita', 'switch2']) {
    const entry = { id, filePath: id + '.json' };
    version = 1;
    assert.equal(summary(entry).gameCount, 1);
    assert.equal(summary(entry).gameCount, 1);
    version = 2;
    assert.equal(summary(entry).gameCount, 2);
  }
  assert.equal(reads, 4);
});

test('Switch 2 participates in the mounted-config inventory', () => {
  const getDefinedSystemIds = loadFunction('getDefinedSystemIds', 'isSystemMounted', {
    CORE_MAP: {},
    EJS_SYSTEM_IDS: {},
    UNSUPPORTED_EJS_SYSTEMS: new Set(),
    EXTRA_CORE_SYSTEM_MAP: {},
    SYSTEM_CATEGORIES: {},
    REMOVED_SYSTEM_IDS: new Set(),
  });
  assert.equal(getDefinedSystemIds().has('switch2'), true);
});

test('native preview names are readable even without the optional registry', () => {
  const getPrettySystemTitle = loadFunction('getPrettySystemTitle', 'normalizeAmigaScrapeTitle', {
    getOptionalSystemRegistry: () => ({}),
    normalizeGameTitle: (value) => String(value),
  });
  for (const [id, name] of Object.entries({
    switch2: 'Nintendo Switch 2',
    wiiu: 'Nintendo Wii U',
    vita: 'PlayStation Vita',
    xbox360: 'Xbox 360',
  })) {
    assert.equal(getPrettySystemTitle(id, id), name, id);
  }
});

test('Switch 2 source-only preview is Web-only and never claims playable games', () => {
  let mounted = true;
  let hasConfig = false;
  const getPreview = loadFunction('getWebSourceOnlySystemPreview', 'refreshConfigEntriesInBackground', {
    shouldBrowseWebNativePreview: (req, id) => req?.query?.webPreview === '1' && id === 'switch2',
    getDefinedSystemIds: () => new Set(['switch2']),
    isSystemMounted: () => mounted,
    fs: { existsSync: () => hasConfig },
    switch2WebItems: () => ({}),
    getConfigPath: () => '/config/switch2.json',
    getPrettySystemTitle: () => 'Nintendo Switch 2',
  });
  const preview = getPreview({ query: { webPreview: '1' } }, 'switch2');
  assert.equal(preview.id, 'switch2');
  assert.equal(preview.gameCount, 0);
  assert.equal(preview.webNativeOnly, true);
  assert.equal(preview.sourceOnly, true);
  assert.equal(getPreview({ query: {} }, 'switch2'), null);
  assert.equal(getPreview({ query: { webPreview: '1' } }, 'switch'), null);
  mounted = false;
  assert.equal(getPreview({ query: { webPreview: '1' } }, 'switch2'), null);
  mounted = true;
  hasConfig = true;
  assert.equal(getPreview({ query: { webPreview: '1' } }, 'switch2'), null);
});

test('Web systems route lists missing Switch 2 profile as a zero-game preview', async () => {
  let response;
  const route = loadAsyncFunction('handleGetSystems', 'buildFrontendSearchIndex', {
    listConfigEntries: () => [],
    getWebSourceOnlySystemPreview: () => ({ id: 'switch2', name: 'Nintendo Switch 2', gameCount: 0, webNativeOnly: true, sourceOnly: true }),
    decorateSystems: (systems) => systems,
  });
  await route({ query: { webPreview: '1' } }, { json: (value) => { response = value; } });
  assert.equal(response.length, 1);
  assert.equal(response[0].gameCount, 0);
  assert.equal(response[0].sourceOnly, true);
});

test('Web config route returns no playable Switch 2 items without a shared profile', async () => {
  let response;
  const route = loadAsyncFunction('handleGetConfig', 'handleGetLaunchConfig', {
    canonicalSystemId: (value) => value,
    shouldBrowsePendingWindowsNativeSystem: () => true,
    shouldBrowseWebNativePreview: (req) => req.query.webPreview === '1',
    getConfigPath: () => '/config/switch2.json',
    getWebSourceOnlySystemPreview: () => ({ name: 'Nintendo Switch 2', gameCount: 0 }),
    switch2WebItems: () => ({}),
  });
  await route({ params: { system: 'switch2' }, query: { webPreview: '1' } }, {
    json: (value) => { response = value; },
  });
  assert.equal(response.title, 'Nintendo Switch 2');
  assert.equal(Object.keys(response.items).length, 0);
  assert.equal(response.webNativeOnly, true);
  assert.equal(response.sourceOnly, true);
});
