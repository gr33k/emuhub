'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');

const { createMediaStorageIndex, scanMediaInventory, scanMediaStorage } = require('./media-storage-index');

function makeTemporaryData() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'emuhub-media-storage-'));
}

test('scans only supported media folders and totals nested files', async (t) => {
  const dataDir = makeTemporaryData();
  t.after(() => fs.rmSync(dataDir, { recursive: true, force: true }));

  fs.mkdirSync(path.join(dataDir, 'snes', 'logos'), { recursive: true });
  fs.mkdirSync(path.join(dataDir, 'snes', 'videos', 'nested'), { recursive: true });
  fs.mkdirSync(path.join(dataDir, 'cache', 'logos'), { recursive: true });
  fs.writeFileSync(path.join(dataDir, 'snes', 'logos', 'one.png'), Buffer.alloc(11));
  fs.writeFileSync(path.join(dataDir, 'snes', 'videos', 'nested', 'one.mp4'), Buffer.alloc(29));
  fs.writeFileSync(path.join(dataDir, 'snes', 'ignored.txt'), Buffer.alloc(100));
  fs.writeFileSync(path.join(dataDir, 'cache', 'logos', 'cache.png'), Buffer.alloc(200));

  const systems = await scanMediaStorage({ dataDir, statConcurrency: 2 });
  assert.deepEqual(systems, { snes: 40 });

  const inventory = await scanMediaInventory({ dataDir, statConcurrency: 2 });
  assert.deepEqual(inventory.mediaFiles, {
    snes: { logos: 1, backgrounds: 0, corners: 0, videos: 1 },
  });
});

test('serves a persisted snapshot immediately while one refresh runs in the background', async (t) => {
  const dataDir = makeTemporaryData();
  t.after(() => fs.rmSync(dataDir, { recursive: true, force: true }));

  const cachePath = path.join(dataDir, 'cache', 'media-storage.json');
  fs.mkdirSync(path.dirname(cachePath), { recursive: true });
  fs.writeFileSync(cachePath, JSON.stringify({
    version: 1,
    refreshedAt: '2020-01-01T00:00:00.000Z',
    systems: { snes: 1234 },
  }));

  let releaseScan;
  const scanGate = new Promise((resolve) => { releaseScan = resolve; });
  const delayedFs = {
    ...fs,
    promises: {
      ...fs.promises,
      readdir: async (...args) => {
        if (args[0] === dataDir) await scanGate;
        return fs.promises.readdir(...args);
      },
    },
  };
  const index = createMediaStorageIndex({ dataDir, cachePath, fsModule: delayedFs, ttlMs: 60_000 });
  await index.ready();

  const startedAt = Date.now();
  const snapshot = index.getSnapshot();
  assert.ok(Date.now() - startedAt < 50);
  assert.deepEqual(snapshot.systems, { snes: 1234 });
  assert.deepEqual(snapshot.mediaFiles, {});
  assert.equal(snapshot.refreshing, true);

  releaseScan();
  await index.scheduleRefresh();
  assert.equal(index.getSnapshot().refreshing, false);
});

test('deduplicates concurrent refresh requests', async (t) => {
  const dataDir = makeTemporaryData();
  t.after(() => fs.rmSync(dataDir, { recursive: true, force: true }));

  let rootReads = 0;
  const countedFs = {
    ...fs,
    promises: {
      ...fs.promises,
      readdir: async (...args) => {
        if (args[0] === dataDir) rootReads += 1;
        return fs.promises.readdir(...args);
      },
    },
  };
  const index = createMediaStorageIndex({ dataDir, fsModule: countedFs, ttlMs: 1 });
  await Promise.all([index.scheduleRefresh(), index.scheduleRefresh(), index.scheduleRefresh()]);
  assert.equal(rootReads, 1);
});
