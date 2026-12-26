const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const test = require('node:test');

const source = fs.readFileSync(path.join(__dirname, 'server.js'), 'utf8');
const functions = source.slice(source.indexOf('function buildFrontendSearchIndex()'),
  source.indexOf('async function handleGetConfig(req, res)'));

function fixture() {
  let release;
  let reads = 0;
  const pending = new Promise(resolve => { release = resolve; });
  const config = { title: 'NES', items: {
    zelda: { title: 'Zelda' }, mario: { title: 'Mario' },
    hidden: { title: 'Hidden' }, broken: { title: 'Broken' },
    menu: { type: 'menu' }, clone: { cloneof: 'mario' }, orphan: { cloneof: 'missing' },
  } };
  const context = vm.createContext({
    fs: { promises: { readFile: async file => {
      reads += 1;
      if (file.endsWith('hidden.json')) return '["hidden"]';
      await pending;
      return JSON.stringify(config);
    } }, existsSync: () => true },
    getConfigPath: () => '/nes.json', getHiddenGamesPath: () => '/hidden.json',
    getPrettySystemTitle: (id, title) => title,
    listConfigEntries: () => [{ id: 'nes' }],
    getConfigSummary: () => ({ id: 'nes', name: 'NES', gameCount: 7 }),
    readJson: () => config, loadHiddenGames: () => new Set(['hidden', 'broken']),
    getSystemKnownCompatibility: () => ({ broken: { autoHidden: true } }),
    serverLog: () => {}, _configEntriesCache: [{ id: 'nes' }],
    _configEntriesCacheGeneration: 0, _searchIndexCache: null,
    _searchIndexCacheTime: 0, SEARCH_INDEX_CACHE_TTL: 30000,
    _searchIndexRefreshPromise: null,
  });
  vm.runInContext(functions, context);
  return { context, release, reads: () => reads };
}

test('async cold search preserves synchronous names, ordering, hidden games and clones', async () => {
  const { context, release } = fixture();
  const expected = JSON.stringify(vm.runInContext('buildFrontendSearchIndex()', context));
  context._searchIndexCache = null;
  const next = vm.runInContext('getFrontendSearchIndexAsync()', context);
  release();
  assert.equal(JSON.stringify(await next), expected);
});

test('slow search refresh never blocks an existing index and has one in-flight read', async () => {
  const { context, release, reads } = fixture();
  const cached = [{ title: 'Cached' }];
  context._searchIndexCache = cached;
  assert.equal(vm.runInContext('buildFrontendSearchIndex()', context), cached);
  assert.equal(await vm.runInContext('getFrontendSearchIndexAsync()', context), cached);
  assert.equal(reads(), 1);
  release();
  await context._searchIndexRefreshPromise;
  assert.notEqual(context._searchIndexCache, cached);
});

test('explicit config changes prevent an old search refresh from overwriting new data', async () => {
  const { context, release } = fixture();
  const next = vm.runInContext('refreshFrontendSearchIndex()', context);
  const newer = [{ title: 'New data' }];
  context._configEntriesCacheGeneration += 1;
  context._searchIndexCache = newer;
  release();
  assert.equal(await next, newer);
  assert.equal(context._searchIndexCache, newer);
});

test('cold search retries an invalidated refresh instead of returning an empty library', async () => {
  const { context, release } = fixture();
  const next = vm.runInContext('getFrontendSearchIndexAsync()', context);
  context._configEntriesCacheGeneration += 1;
  release();
  const entries = await next;
  assert.equal(entries.length, 3);
  assert.equal(entries[0].title, 'Mario');
});
