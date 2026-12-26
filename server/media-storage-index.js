'use strict';

const fs = require('fs');
const path = require('path');
const { Worker, isMainThread, parentPort, workerData } = require('worker_threads');

const DEFAULT_MEDIA_FOLDERS = Object.freeze(['logos', 'backgrounds', 'corners', 'videos']);
const DEFAULT_IGNORED_DIRECTORIES = Object.freeze(['cache', 'emulatorjs', 'logs', 'main', 'themes', 'uploaded']);

function immediate() {
  return new Promise((resolve) => setImmediate(resolve));
}

function normalizeSystems(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const systems = {};
  for (const [systemId, rawBytes] of Object.entries(value)) {
    const bytes = Number(rawBytes);
    if (!systemId || !Number.isFinite(bytes) || bytes < 0) continue;
    systems[systemId] = bytes;
  }
  return systems;
}

function normalizeMediaFiles(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const mediaFiles = {};
  for (const [systemId, rawCounts] of Object.entries(value)) {
    if (!systemId || !rawCounts || typeof rawCounts !== 'object' || Array.isArray(rawCounts)) continue;
    const counts = {};
    for (const folder of DEFAULT_MEDIA_FOLDERS) {
      const count = Number(rawCounts[folder]);
      counts[folder] = Number.isFinite(count) && count >= 0 ? Math.floor(count) : 0;
    }
    mediaFiles[systemId] = counts;
  }
  return mediaFiles;
}

async function scanDirectoryMetrics(fsModule, directoryPath, statConcurrency) {
  let entries;
  try {
    entries = await fsModule.promises.readdir(directoryPath, { withFileTypes: true });
  } catch {
    return { bytes: 0, files: 0 };
  }

  let bytes = 0;
  let files = 0;
  for (let offset = 0; offset < entries.length; offset += statConcurrency) {
    const batch = entries.slice(offset, offset + statConcurrency);
    const metrics = await Promise.all(batch.map(async (entry) => {
      const fullPath = path.join(directoryPath, entry.name);
      if (entry.isDirectory()) {
        return scanDirectoryMetrics(fsModule, fullPath, statConcurrency);
      }
      if (!entry.isFile()) return { bytes: 0, files: 0 };
      try {
        return { bytes: (await fsModule.promises.stat(fullPath)).size, files: 1 };
      } catch {
        return { bytes: 0, files: 0 };
      }
    }));
    bytes += metrics.reduce((sum, item) => sum + item.bytes, 0);
    files += metrics.reduce((sum, item) => sum + item.files, 0);
    await immediate();
  }
  return { bytes, files };
}

async function scanMediaInventory({
  dataDir,
  fsModule = fs,
  mediaFolders = DEFAULT_MEDIA_FOLDERS,
  ignoredDirectories = DEFAULT_IGNORED_DIRECTORIES,
  statConcurrency = 24,
}) {
  const ignored = new Set(ignoredDirectories);
  const systems = {};
  const mediaFiles = {};
  let directories;
  try {
    directories = await fsModule.promises.readdir(dataDir, { withFileTypes: true });
  } catch {
    return { systems, mediaFiles };
  }

  for (const directory of directories) {
    if (!directory.isDirectory() || ignored.has(directory.name)) continue;
    let totalBytes = 0;
    const fileCounts = {};
    for (const mediaFolder of mediaFolders) {
      const metrics = await scanDirectoryMetrics(
        fsModule,
        path.join(dataDir, directory.name, mediaFolder),
        Math.max(1, statConcurrency),
      );
      totalBytes += metrics.bytes;
      fileCounts[mediaFolder] = metrics.files;
    }
    if (totalBytes > 0) systems[directory.name] = totalBytes;
    if (Object.values(fileCounts).some((count) => count > 0)) mediaFiles[directory.name] = fileCounts;
    await immediate();
  }
  return { systems, mediaFiles };
}

async function scanMediaStorage(options) {
  return (await scanMediaInventory(options)).systems;
}

function scanMediaInventoryInWorker(options) {
  return new Promise((resolve, reject) => {
    const worker = new Worker(__filename, {
      workerData: {
        task: 'scan-media-inventory',
        options: {
          dataDir: options.dataDir,
          mediaFolders: options.mediaFolders,
          ignoredDirectories: options.ignoredDirectories,
          statConcurrency: options.statConcurrency,
        },
      },
    });
    worker.once('message', (message) => {
      if (message?.ok) resolve(message.inventory);
      else reject(new Error(message?.error || 'Media inventory worker failed'));
    });
    worker.once('error', reject);
    worker.once('exit', (code) => {
      if (code !== 0) reject(new Error(`Media inventory worker exited with code ${code}`));
    });
  });
}

function createMediaStorageIndex({
  dataDir,
  cachePath = path.join(dataDir, 'cache', 'media-storage.json'),
  ttlMs = 5 * 60 * 1000,
  fsModule = fs,
  logger = () => {},
  onRefresh = () => {},
  statConcurrency = 24,
}) {
  let diskCacheLoaded = false;
  let systems = null;
  let mediaFiles = null;
  let refreshedAt = 0;
  let refreshPromise = null;
  let refreshAgain = false;
  let diskLoadPromise = null;

  function loadDiskCache() {
    if (diskCacheLoaded) return Promise.resolve();
    if (diskLoadPromise) return diskLoadPromise;
    diskLoadPromise = fsModule.promises.readFile(cachePath, 'utf8')
      .then((raw) => {
        const payload = JSON.parse(raw);
        const cachedSystems = normalizeSystems(payload?.systems);
        const cachedMediaFiles = normalizeMediaFiles(payload?.mediaFiles);
        const cachedAt = Date.parse(payload?.refreshedAt || '');
        if (cachedSystems && Number.isFinite(cachedAt)) {
          systems = cachedSystems;
          mediaFiles = cachedMediaFiles || {};
          // Version 1 snapshots remain useful for storage totals, but need a
          // background refresh before media coverage is considered current.
          refreshedAt = cachedMediaFiles ? cachedAt : 0;
        }
      })
      .catch(() => {
        // A missing or invalid snapshot is rebuilt in the background.
      })
      .finally(() => {
        diskCacheLoaded = true;
        diskLoadPromise = null;
      });
    return diskLoadPromise;
  }

  async function persistSnapshot(nextInventory, completedAt) {
    const temporaryPath = `${cachePath}.${process.pid}.tmp`;
    try {
      await fsModule.promises.mkdir(path.dirname(cachePath), { recursive: true });
      await fsModule.promises.writeFile(temporaryPath, JSON.stringify({
        version: 2,
        refreshedAt: new Date(completedAt).toISOString(),
        systems: nextInventory.systems,
        mediaFiles: nextInventory.mediaFiles,
      }));
      await fsModule.promises.rename(temporaryPath, cachePath);
    } catch (error) {
      try { await fsModule.promises.rm(temporaryPath, { force: true }); } catch {}
      logger('warn', `Could not persist the media storage index: ${error.message}`);
    }
  }

  function scheduleRefresh() {
    if (refreshPromise) return refreshPromise;

    const startedAt = Date.now();
    refreshPromise = loadDiskCache()
      .then(() => (
        fsModule === fs
          ? scanMediaInventoryInWorker({ dataDir, statConcurrency })
          : scanMediaInventory({ dataDir, fsModule, statConcurrency })
      ))
      .then(async (nextInventory) => {
        const completedAt = Date.now();
        systems = nextInventory.systems;
        mediaFiles = nextInventory.mediaFiles;
        refreshedAt = completedAt;
        await persistSnapshot(nextInventory, completedAt);
        onRefresh({ ...nextInventory, refreshedAt: completedAt }, completedAt - startedAt);
        return nextInventory.systems;
      })
      .catch((error) => {
        logger('warn', `Could not refresh the media storage index: ${error.message}`);
        return systems || {};
      })
      .finally(() => {
        refreshPromise = null;
        if (refreshAgain) {
          refreshAgain = false;
          void scheduleRefresh();
        }
      });
    return refreshPromise;
  }

  function getSnapshot() {
    void loadDiskCache();
    const stale = systems === null || !refreshedAt || (Date.now() - refreshedAt) >= ttlMs;
    if (stale) void scheduleRefresh();
    return {
      systems: systems || {},
      mediaFiles: mediaFiles || {},
      refreshedAt: refreshedAt ? new Date(refreshedAt).toISOString() : null,
      refreshing: stale || !diskCacheLoaded || Boolean(refreshPromise),
    };
  }

  function invalidate() {
    refreshedAt = 0;
    if (refreshPromise) refreshAgain = true;
    else void scheduleRefresh();
  }

  void loadDiskCache();

  return {
    getSnapshot,
    invalidate,
    ready: loadDiskCache,
    scheduleRefresh,
  };
}

module.exports = {
  createMediaStorageIndex,
  scanMediaInventory,
  scanMediaStorage,
};

if (!isMainThread && workerData?.task === 'scan-media-inventory') {
  scanMediaInventory(workerData.options)
    .then((inventory) => parentPort?.postMessage({ ok: true, inventory }))
    .catch((error) => parentPort?.postMessage({ ok: false, error: error.message }));
}
