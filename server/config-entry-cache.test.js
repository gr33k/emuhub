const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const test = require('node:test');

const source = fs.readFileSync(path.join(__dirname, 'server.js'), 'utf8');
const functions = source.slice(source.indexOf('function refreshConfigEntriesInBackground()'),
  source.indexOf('function getConfigSummary(entry)'));

function fixture() {
  let finishRead;
  let reads = 0;
  const pendingRead = new Promise(resolve => { finishRead = resolve; });
  const cached = [{ id: 'nes', filePath: '/config/nes.json' }];
  const context = vm.createContext({
    fs: {
      readdirSync: () => { throw new Error('Warm inventory must not read synchronously'); },
      promises: {
        readdir: () => { reads += 1; return pendingRead; },
        stat: async () => ({ isDirectory: () => true }),
      },
    },
    path, CONFIG_DIR: '/config', ROMS_DIR: '/roms', CACHE_TTL: 60000,
    RESERVED_CONFIG_IDS: new Set(['settings']),
    getDefinedSystemIds: () => new Set(['nes', 'snes']),
    serverLog: () => {},
    _configEntriesCache: cached,
    _configEntriesCacheTime: 0,
    _configEntriesCacheGeneration: 0,
    _configEntriesRefreshPromise: null,
  });
  vm.runInContext(functions, context);
  return { context, cached, finishRead, reads: () => reads };
}

test('stale inventory responds immediately while only one mount refresh runs', async () => {
  const { context, cached, finishRead, reads } = fixture();
  assert.equal(vm.runInContext('listConfigEntries()', context), cached);
  assert.equal(vm.runInContext('listConfigEntries()', context), cached);
  assert.equal(reads(), 1);
  finishRead(['nes.json', 'snes.json', 'settings.json', 'unregistered.json']);
  await context._configEntriesRefreshPromise;
  assert.deepEqual(Array.from(context._configEntriesCache, entry => entry.id), ['nes', 'snes']);
});

test('invalidation prevents an older background refresh from replacing new state', async () => {
  const { context, finishRead } = fixture();
  vm.runInContext('listConfigEntries()', context);
  const newer = [{ id: 'snes', filePath: '/config/snes.json' }];
  context._configEntriesCacheGeneration += 1;
  context._configEntriesCache = newer;
  finishRead(['nes.json']);
  await context._configEntriesRefreshPromise;
  assert.equal(context._configEntriesCache, newer);
});
