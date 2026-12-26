'use strict';

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const {
  Worker,
  isMainThread,
  parentPort,
  threadId,
  workerData,
} = require('node:worker_threads');
const {
  checkRetroAchievementsCoreReadiness,
} = require('./retroachievements-core-readiness');
const {
  STOCK_RA_LANES,
  checkStockRetroAchievementsCoreReadiness,
} = require('./retroachievements-stock-core-readiness');
const {
  ADDITIONAL_RA_LANES,
  HANDHELD_RA_LANES,
  NES_RA_LANES,
  SEGA_RA_LANES,
  SUPERGRAFX_CANARY_LANE,
  checkAdditionalRetroAchievementsCoreReadiness,
  checkHandheldRetroAchievementsCoreReadiness,
  checkNesRetroAchievementsCoreReadiness,
  checkSegaRetroAchievementsCoreReadiness,
  checkSuperGrafxCanaryCoreReadiness,
} = require('./retroachievements-sega-core-readiness');
const {
  buildRetroAchievementsSupportMatrix,
  SUPPORT_MATRIX_SIGNATURE,
} = require('./retroachievements-support-matrix');
const { hasPinnedFile } = require('./retroachievements-supergrafx-canary');

const COLECO_CORE_ID = 'gearcoleco-ra-casual';
const COLECO_CORE_SHA256 = '09bf82692546d21ea4faf27f1292e11f52e3b14619d05d8f86c1e3200723d699';

// Bump whenever a qualification change alters the meaning of a persisted lane.
// This keeps the fast admin bootstrap while preventing an older readiness
// snapshot from masking newly qualified (or newly withdrawn) systems.
const CACHE_VERSION = 4;
const DEFAULT_DISK_CHECK_INTERVAL_MS = 2000;

function getCoreReadiness(coresDir, systemId) {
  if (systemId === 'colecovision') {
    const ready = hasPinnedFile(path.join(coresDir, `${COLECO_CORE_ID}-wasm.data`), 3166296, COLECO_CORE_SHA256);
    return { ready, code: ready ? 'RA_CORE_READY' : 'RA_CORE_MISSING' };
  }
  if (systemId === 'supergrafx') {
    return checkSuperGrafxCanaryCoreReadiness({ coresDir });
  }
  if (systemId === 'neogeoaes' && ADDITIONAL_RA_LANES.neogeoaes) {
    return checkAdditionalRetroAchievementsCoreReadiness({ coresDir, systemId });
  }
  if (STOCK_RA_LANES[systemId]) {
    return checkStockRetroAchievementsCoreReadiness({ coresDir, systemId });
  }
  if (ADDITIONAL_RA_LANES[systemId]) {
    return checkAdditionalRetroAchievementsCoreReadiness({ coresDir, systemId });
  }
  if (NES_RA_LANES[systemId]) {
    return checkNesRetroAchievementsCoreReadiness({ coresDir, systemId });
  }
  if (HANDHELD_RA_LANES[systemId]) {
    return checkHandheldRetroAchievementsCoreReadiness({ coresDir, systemId });
  }
  if (SEGA_RA_LANES[systemId]) {
    return checkSegaRetroAchievementsCoreReadiness({ coresDir, systemId });
  }
  return checkRetroAchievementsCoreReadiness({ coresDir });
}

function getCoreId(systemId) {
  if (systemId === 'snes') return 'snes9x-ra-casual';
  if (systemId === 'colecovision') return COLECO_CORE_ID;
  if (systemId === 'supergrafx') return SUPERGRAFX_CANARY_LANE.coreId;
  return SEGA_RA_LANES[systemId]?.coreId
    || HANDHELD_RA_LANES[systemId]?.coreId
    || NES_RA_LANES[systemId]?.coreId
    || ADDITIONAL_RA_LANES[systemId]?.coreId
    || STOCK_RA_LANES[systemId]?.coreId
    || '';
}

function buildRetroAchievementsRuntimeStatus({ coresDir }) {
  const systemIds = [
    'snes',
    'colecovision',
    'supergrafx',
    ...Object.keys(SEGA_RA_LANES),
    ...Object.keys(HANDHELD_RA_LANES),
    ...Object.keys(NES_RA_LANES),
    ...Object.keys(ADDITIONAL_RA_LANES),
    ...Object.keys(STOCK_RA_LANES),
  ];
  const runtimeLanes = Object.fromEntries(systemIds.map((systemId) => {
    const readiness = getCoreReadiness(coresDir, systemId);
    return [systemId, {
      coreId: getCoreId(systemId),
      ready: readiness.ready === true,
      status: readiness.code || '',
    }];
  }));
  return {
    version: CACHE_VERSION,
    supportMatrixSignature: SUPPORT_MATRIX_SIGNATURE,
    updatedAt: new Date().toISOString(),
    runtimeCoreReady: Object.values(runtimeLanes).some((lane) => lane.ready),
    runtimeLanes,
    supportMatrix: buildRetroAchievementsSupportMatrix(runtimeLanes),
  };
}

function normalizeSnapshot(value) {
  if (!value || value.version !== CACHE_VERSION) return null;
  if (value.supportMatrixSignature !== SUPPORT_MATRIX_SIGNATURE) return null;
  if (!value.runtimeLanes || typeof value.runtimeLanes !== 'object') return null;
  if (!value.supportMatrix || typeof value.supportMatrix !== 'object') return null;
  return {
    version: CACHE_VERSION,
    supportMatrixSignature: SUPPORT_MATRIX_SIGNATURE,
    updatedAt: String(value.updatedAt || ''),
    runtimeCoreReady: value.runtimeCoreReady === true,
    runtimeLanes: value.runtimeLanes,
    supportMatrix: value.supportMatrix,
  };
}

function readPersistedSnapshot(cachePath) {
  try {
    return normalizeSnapshot(JSON.parse(fs.readFileSync(cachePath, 'utf8')));
  } catch {
    return null;
  }
}

function createRetroAchievementsRuntimeStatusCache({
  coresDir,
  cachePath,
  diskCheckIntervalMs = DEFAULT_DISK_CHECK_INTERVAL_MS,
} = {}) {
  if (!coresDir || !cachePath) {
    throw new Error('RetroAchievements runtime status cache requires coresDir and cachePath');
  }

  let snapshot = readPersistedSnapshot(cachePath);
  let diskMtimeMs = -1;
  let diskCheckedAt = 0;
  let generation = 0;
  let activeRefresh = null;

  try { diskMtimeMs = fs.statSync(cachePath).mtimeMs; } catch {}

  function refreshFromDisk(force = false) {
    const now = Date.now();
    if (!force && now - diskCheckedAt < diskCheckIntervalMs) return snapshot;
    diskCheckedAt = now;
    try {
      const stat = fs.statSync(cachePath);
      if (!snapshot || stat.mtimeMs !== diskMtimeMs) {
        const persisted = readPersistedSnapshot(cachePath);
        if (persisted) snapshot = persisted;
      }
      diskMtimeMs = stat.mtimeMs;
    } catch {
      snapshot = null;
      diskMtimeMs = -1;
    }
    return snapshot;
  }

  async function persist(nextSnapshot) {
    const parent = path.dirname(cachePath);
    const temporaryPath = `${cachePath}.${process.pid}.${threadId}.${crypto.randomBytes(6).toString('hex')}.tmp`;
    try {
      await fs.promises.mkdir(parent, { recursive: true });
      await fs.promises.writeFile(temporaryPath, JSON.stringify(nextSnapshot), { mode: 0o600 });
      await fs.promises.rename(temporaryPath, cachePath);
      const stat = await fs.promises.stat(cachePath);
      diskMtimeMs = stat.mtimeMs;
      diskCheckedAt = Date.now();
    } finally {
      await fs.promises.rm(temporaryPath, { force: true }).catch(() => {});
    }
  }

  function refresh() {
    const existing = activeRefresh;
    if (existing && existing.generation === generation) return existing.promise;

    const refreshGeneration = generation;
    const worker = new Worker(__filename, {
      workerData: { task: 'build-runtime-status', coresDir },
      resourceLimits: { maxOldGenerationSizeMb: 256 },
    });
    const promise = new Promise((resolve, reject) => {
      let settled = false;
      const finish = (callback, value) => {
        if (settled) return;
        settled = true;
        if (activeRefresh?.worker === worker) activeRefresh = null;
        callback(value);
      };
      worker.once('message', (message) => {
        if (!message?.ok) {
          finish(reject, new Error(message?.error || 'RetroAchievements status worker failed'));
          return;
        }
        const nextSnapshot = normalizeSnapshot(message.snapshot);
        if (!nextSnapshot) {
          finish(reject, new Error('RetroAchievements status worker returned an invalid snapshot'));
          return;
        }
        if (generation !== refreshGeneration) {
          finish(reject, new Error('RetroAchievements status refresh was superseded'));
          return;
        }
        snapshot = nextSnapshot;
        void persist(nextSnapshot).catch(() => {});
        finish(resolve, nextSnapshot);
      });
      worker.once('error', (error) => finish(reject, error));
      worker.once('exit', (code) => {
        if (code !== 0) finish(reject, new Error(`RetroAchievements status worker exited with code ${code}`));
      });
    });
    activeRefresh = { generation: refreshGeneration, promise, worker };
    return promise;
  }

  function getCachedSnapshot() {
    return refreshFromDisk(false);
  }

  function getSnapshot() {
    return Promise.resolve(refreshFromDisk(false) || refresh());
  }

  function invalidate({ refreshAfter = false } = {}) {
    generation += 1;
    snapshot = null;
    diskMtimeMs = -1;
    diskCheckedAt = Date.now();
    try { fs.rmSync(cachePath, { force: true }); } catch {}
    return refreshAfter ? refresh() : null;
  }

  return {
    getCachedSnapshot,
    getSnapshot,
    invalidate,
    refresh,
  };
}

if (!isMainThread && workerData?.task === 'build-runtime-status') {
  try {
    parentPort.postMessage({
      ok: true,
      snapshot: buildRetroAchievementsRuntimeStatus({ coresDir: workerData.coresDir }),
    });
  } catch (error) {
    parentPort.postMessage({ ok: false, error: String(error?.message || error) });
  }
}

module.exports = {
  CACHE_VERSION,
  buildRetroAchievementsRuntimeStatus,
  createRetroAchievementsRuntimeStatusCache,
  readPersistedSnapshot,
};
