'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const {
  CACHE_VERSION,
  buildRetroAchievementsRuntimeStatus,
  createRetroAchievementsRuntimeStatusCache,
  readPersistedSnapshot,
} = require('./retroachievements-runtime-status-cache');
const { SUPPORT_ENTRIES } = require('./retroachievements-support-matrix');

test('Neo Geo checks the same companion as the player, not the stock Arcade probe', (t) => {
  const coresDir = fs.mkdtempSync(path.join(os.tmpdir(), 'emuhub-ra-neogeo-'));
  t.after(() => fs.rmSync(coresDir, { recursive: true, force: true }));
  const { runtimeLanes } = buildRetroAchievementsRuntimeStatus({ coresDir });
  assert.deepEqual(runtimeLanes.neogeoaes, {
    coreId: 'fbneo_neogeo-ra-casual', ready: false, status: 'RA_CORE_MISSING',
  });
  assert.equal(SUPPORT_ENTRIES.find(entry => entry.systemId === 'neogeoaes').coreId, runtimeLanes.neogeoaes.coreId);
  assert.equal(runtimeLanes.arcade.coreId, 'fbneo');
  assert.equal(runtimeLanes.arcade.status, 'RA_STOCK_CORE_UNPROBED');
});

test('runtime status is built in a worker and reused from the persistent cache', async (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'emuhub-ra-status-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const coresDir = path.join(root, 'cores');
  const cachePath = path.join(root, 'cache', 'retroachievements-runtime-status.json');
  fs.mkdirSync(coresDir, { recursive: true });

  const firstCache = createRetroAchievementsRuntimeStatusCache({
    coresDir,
    cachePath,
    diskCheckIntervalMs: 0,
  });
  const first = await firstCache.getSnapshot();
  assert.equal(first.runtimeCoreReady, false);
  assert.ok(Object.keys(first.runtimeLanes).length > 0);

  for (let attempt = 0; attempt < 50 && !readPersistedSnapshot(cachePath); attempt += 1) {
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
  const persisted = readPersistedSnapshot(cachePath);
  assert.deepEqual(persisted, first);

  const secondCache = createRetroAchievementsRuntimeStatusCache({
    coresDir,
    cachePath,
    diskCheckIntervalMs: 0,
  });
  assert.deepEqual(secondCache.getCachedSnapshot(), first);
  assert.deepEqual(await secondCache.getSnapshot(), first);
});

test('runtime status rejects a snapshot from an older qualification version', (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'emuhub-ra-status-stale-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const cachePath = path.join(root, 'retroachievements-runtime-status.json');
  fs.writeFileSync(cachePath, JSON.stringify({
    version: 1,
    updatedAt: '2026-08-27T00:00:00.000Z',
    runtimeCoreReady: true,
    runtimeLanes: { psx: { ready: false, status: 'RA_CORE_UNAVAILABLE' } },
    supportMatrix: { summary: { ready: 40 } },
  }));

  assert.equal(readPersistedSnapshot(cachePath), null);
});

test('runtime status rejects a current-version snapshot from an older support matrix', async (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'emuhub-ra-status-matrix-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const coresDir = path.join(root, 'cores');
  const cachePath = path.join(root, 'retroachievements-runtime-status.json');
  fs.mkdirSync(coresDir);
  fs.writeFileSync(cachePath, JSON.stringify({
    version: CACHE_VERSION,
    supportMatrixSignature: 'outdated',
    updatedAt: '2026-10-30T09:09:42.800Z',
    runtimeCoreReady: true,
    runtimeLanes: { snes: { ready: true, status: 'RA_CORE_READY' } },
    supportMatrix: { summary: { providerSupported: 44, ready: 42 }, systems: [] },
  }));

  assert.equal(readPersistedSnapshot(cachePath), null);
  const cache = createRetroAchievementsRuntimeStatusCache({ coresDir, cachePath });
  const refreshed = await cache.getSnapshot();
  assert.equal(refreshed.supportMatrix.summary.providerSupported, SUPPORT_ENTRIES.length);
  assert.equal(refreshed.supportMatrix.systems.length, SUPPORT_ENTRIES.length);
});
