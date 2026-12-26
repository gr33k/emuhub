'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const { listSwitch2NupMediaCandidates, listSwitch2RootNups, withSwitch2RootNups } = require('./switch2-package-inventory');

test('lists only regular root NUP packages and keeps scan data immutable', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'emuhub-switch2-inventory-'));
  try {
    const dir = path.join(root, 'switch2');
    fs.mkdirSync(dir);
    fs.writeFileSync(path.join(dir, 'Wonder Edition.nup'), '');
    fs.writeFileSync(path.join(dir, 'Zelda.nUP'), '');
    fs.writeFileSync(path.join(dir, 'Broken [010015100B514000].nup'), Buffer.alloc(176));
    fs.writeFileSync(path.join(dir, 'archive.zip'), '');
    fs.mkdirSync(path.join(dir, 'subfolder'));
    fs.writeFileSync(path.join(dir, 'subfolder', 'nested.nup'), '');
    fs.symlinkSync(path.join(dir, 'Wonder Edition.nup'), path.join(dir, 'linked.nup'));
    const saved = { timestamp: 'saved', results: [
      { systemId: 'switch2', romCount: 0, archiveCount: 1 },
      { systemId: 'switch', romCount: 7 },
    ] };
    const enriched = withSwitch2RootNups(saved, root);
    assert.equal(saved.results[0].archiveCount, 1);
    assert.equal(saved.results[0].packages, undefined);
    assert.deepEqual(enriched.results[1], saved.results[1]);
    assert.equal(enriched.results[0].romCount, 0);
    assert.equal(enriched.results[0].archiveCount, 3);
    assert.deepEqual(enriched.results[0].packages.map(p => p.sourceFile), ['Broken [010015100B514000].nup', 'Wonder Edition.nup', 'Zelda.nUP']);
    assert.ok(enriched.results[0].packages.every(p => p.preparation === 'nup-only' && p.launch === 'not-launchable'));
    assert.deepEqual(enriched.results[0].packages.map(p => p.sourceValidation?.state), ['invalid', 'invalid', 'invalid']);
    assert.equal(enriched.results[0].packages[0].sourceValidation.reason, 'NUP_HEADER_INVALID');
    assert.equal(enriched.timestamp, 'saved');
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('missing Switch 2 mount returns no packages', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'emuhub-switch2-missing-'));
  try { assert.deepEqual(listSwitch2RootNups(root), []); }
  finally { fs.rmSync(root, { recursive: true, force: true }); }
});

test('per-system rescan retains Switch 2 package inventory without a Web wheel entry', async () => {
  const source = fs.readFileSync(path.join(__dirname, 'server.js'), 'utf8');
  const start = source.indexOf("mgmt.post('/api/admin/scan-roms/:systemId'");
  const end = source.indexOf('\n});', start);
  assert.ok(start >= 0 && end > start);
  let scan;
  let wheelRemoved;
  let handler;
  const configWrites = [];
  vm.runInNewContext(source.slice(start, end + 4), {
    mgmt: { post(_route, _guard, callback) { handler = callback; } },
    guardConfigCheck() {},
    getDefinedSystemIds: () => new Set(['switch2', 'xbox360', 'nes']),
    ROMS_DIR: '/roms',
    CONFIG_DIR: '/config',
    path,
    fs: { existsSync: () => true, rmSync() {}, writeFileSync: file => configWrites.push(file) },
    ensureDirectory() {},
    serverLog() {},
    buildSystemConfig: () => scan,
    yieldLoop() {},
    loadPersistedScanResults: () => ({ results: [] }),
    getPrettySystemTitle: id => id,
    updateMainMenuConfigForSystem(_results, _systemId, removed) { wheelRemoved = removed; },
    persistScanResults: results => ({ results }),
    invalidateConfigCache() {},
  });
  for (const [systemId, romCount, archiveCount, expected] of [
    ['switch2', 0, 3, { removed: false, rows: 1, wheelRemoved: true, writes: 0 }],
    ['switch2', 0, 0, { removed: true, rows: 0, wheelRemoved: true, writes: 0 }],
    ['xbox360', 0, 2, { removed: true, rows: 1, wheelRemoved: true, writes: 0 }],
    ['nes', 1, 0, { removed: false, rows: 1, wheelRemoved: false, writes: 1 }],
  ]) {
    scan = { config: {}, romCount, archiveCount, errors: [] };
    configWrites.length = 0;
    const payload = await handler({ params: { systemId } }, { json: value => value });
    assert.ok(payload.success);
    assert.deepEqual({ removed: payload.removed, rows: payload.results.length, wheelRemoved,
      writes: configWrites.length }, expected, systemId + '/' + romCount + '/' + archiveCount);
  }
});

test('only canonical Switch 2 screenshot PNGs pass the public asset gate', () => {
  const source = fs.readFileSync(path.join(__dirname, 'server.js'), 'utf8');
  const start = source.indexOf('  const isSwitch2ScrapedScreenshot =');
  const end = source.indexOf("  server.get('/data/theme-main/", start);
  assert.ok(start >= 0 && end > start);
  const { allowPublicDataAsset, themeCacheMiddleware } = vm.runInNewContext(
    source.slice(start, end) + '\n({ allowPublicDataAsset, themeCacheMiddleware });',
  );
  for (const [requestPath, expected] of [
    ['/switch2/screenshots/0400E88025B1A000.png', 200],
    ['/switch2/screenshots/0400E88025B1A000.jpg', 404],
    ['/switch2/screenshots/player-capture.png', 404],
    ['/switch2/screenshots/.private.png', 404],
    ['/switch2/screenshots/extra/0400E88025B1A000.png', 404],
    ['/switch2/screenshots/%2e%2e/0400E88025B1A000.png', 404],
    ['/ps5/screenshots/0400E88025B1A000.png', 404],
    ['/scraped/switch2/screenshots/0400E88025B1A000.png', 404],
    ['/switch2/logos/0400E88025B1A000.png', 200],
  ]) {
    let status;
    allowPublicDataAsset({ path: requestPath }, { status(code) { status = code; return { json() {} }; } },
      () => { status = 200; });
    assert.equal(status, expected, requestPath);
  }
  const headers = new Map();
  themeCacheMiddleware({ path: '/switch2/screenshots/0400E88025B1A000.png', query: { v: 'image-hash' } },
    { setHeader: (key, value) => headers.set(key, value) }, () => {});
  assert.match(headers.get('Cache-Control'), /immutable/);
});

test('media hints omit dump tags, retain edition wording, and block duplicate IDs', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'emuhub-switch2-hints-'));
  try {
    const dir = path.join(root, 'switch2');
    fs.mkdirSync(dir);
    for (const file of [
      'Wonder Switch 2 Edition [010015100B514000][v12].nup',
      'Wonder Switch 2 Edition [010015100B514000].nup',
      'Splatoon Raiders Switch 2 [0400380020056000].nup',
      'Missing ID.nup',
      'Conflicting [010015100B514000] [0400380020056000].nup',
    ]) fs.writeFileSync(path.join(dir, file), '');
    const candidates = listSwitch2NupMediaCandidates(root);
    assert.equal(candidates.length, 3);
    assert.equal(candidates.find(item => item.titleId === '0400380020056000').query, 'Splatoon Raiders');
    const wonder = candidates.filter(item => item.titleId === '010015100B514000');
    assert.ok(wonder.every(item => item.query === 'Wonder Switch 2 Edition' &&
      item.preparation === 'duplicate-title-id'));
    assert.ok(candidates.every(item => !item.mediaReady && item.associationStatus === 'inventory-only'));
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});
