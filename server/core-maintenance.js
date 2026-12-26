'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const KNOWN_EXTRA_CORE_COMPATIBILITY = Object.freeze({
  coreId: 'dolphin',
  compatibilityId: 'dolphin-stable-v238-pre-wasmjit-20260712',
  shimVersion: 238,
  files: Object.freeze({
    base: Object.freeze({ name: 'dolphin-wasm.data', size: 3927165, sha256: '80062a1f68ed4257d6485954c68be675b9e9ff74a663202128eb484ad7b7d469', md5: '026dc9e4ba8c304ff8299ccf0cb70f08' }),
    legacy: Object.freeze({ name: 'dolphin-legacy-wasm.data', size: 3927165, sha256: '80062a1f68ed4257d6485954c68be675b9e9ff74a663202128eb484ad7b7d469' }),
    thread: Object.freeze({ name: 'dolphin-thread-wasm.data', size: 4055058, sha256: 'f1aa24f38b453242787e50257e84f1346eb2eb384e71b996096f83fbad71fa3e' }),
    manifest: Object.freeze({ name: 'dolphin-manifest.json', size: 1320, sha256: '9c000b1f3584dd70c6db22c9def2ab7751c00da1712b7b0f57a0e72f6a1574db' }),
    report: Object.freeze({ name: path.join('reports', 'dolphin.json'), size: 133, sha256: '8ff1bcd77e7ad9b4572ba8737d6e01a9bb2da4f874c3a3d488ab830be75bb7e5' }),
  }),
  forbiddenFiles: Object.freeze(['dolphin-thread-legacy-wasm.data']),
  manifest: Object.freeze({
    shimVersion: 238,
    branch: 'es-module-factory',
    archiveFormat: 'standard-zip-v1',
    hash: '026dc9e4ba8c',
  }),
});

const compatibilityStatusCache = new Map();

function isSafeCoreId(coreId) {
  return typeof coreId === 'string' && /^[A-Za-z0-9][A-Za-z0-9_-]*$/.test(coreId);
}

function hasRecognizedRetroArchAssetLayout(dirPath) {
  if (typeof dirPath !== 'string' || !dirPath) return false;
  const hasDirectory = (name) => {
    try {
      return fs.statSync(path.join(dirPath, name)).isDirectory();
    } catch {
      return false;
    }
  };
  return hasDirectory('rgui')
    && hasDirectory('xmb')
    && ['fonts', 'ozone', 'glui'].some(hasDirectory);
}

function moveDirectoryWithCopyFallback(sourcePath, destinationPath, fsOps = fs) {
  try {
    fsOps.renameSync(sourcePath, destinationPath);
    return 'renamed';
  } catch (error) {
    if (error?.code !== 'EXDEV') throw error;
  }
  fsOps.cpSync(sourcePath, destinationPath, { recursive: true, errorOnExist: true });
  fsOps.rmSync(sourcePath, { recursive: true, force: true });
  return 'copied';
}

function getInstalledExtraCoreShimVersion(coreId, coresDir) {
  if (!isSafeCoreId(coreId) || typeof coresDir !== 'string' || !coresDir) return null;
  const root = path.resolve(coresDir);
  const manifestPath = path.resolve(root, `${coreId}-manifest.json`);
  if (path.dirname(manifestPath) !== root) return null;
  try {
    const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
    return Number.isInteger(manifest?.shimVersion) && manifest.shimVersion >= 0
      ? manifest.shimVersion
      : null;
  } catch {
    return null;
  }
}

function getFileFingerprint(filePath) {
  try {
    const stat = fs.statSync(filePath);
    if (!stat.isFile()) return 'non-file';
    return `${stat.dev}:${stat.ino}:${stat.size}:${stat.mtimeMs}:${stat.ctimeMs}`;
  } catch {
    return 'missing';
  }
}

function hashFile(filePath, includeMd5 = false) {
  const sha256 = crypto.createHash('sha256');
  const md5 = includeMd5 ? crypto.createHash('md5') : null;
  const buffer = Buffer.allocUnsafe(256 * 1024);
  const fd = fs.openSync(filePath, 'r');
  try {
    while (true) {
      const bytesRead = fs.readSync(fd, buffer, 0, buffer.length, null);
      if (bytesRead === 0) break;
      const chunk = buffer.subarray(0, bytesRead);
      sha256.update(chunk);
      if (md5) md5.update(chunk);
    }
  } finally {
    fs.closeSync(fd);
  }
  return {
    sha256: sha256.digest('hex'),
    md5: md5 ? md5.digest('hex') : null,
  };
}

function getKnownExtraCoreCompatibilityStatus(coreId, coresDir, descriptorOverride = null) {
  const descriptor = descriptorOverride || KNOWN_EXTRA_CORE_COMPATIBILITY;
  const empty = {
    recognized: false,
    complete: false,
    compatibilityId: null,
    shimVersion: null,
    reasons: [],
  };
  if (coreId !== descriptor.coreId || !isSafeCoreId(coreId) || typeof coresDir !== 'string' || !coresDir) {
    return empty;
  }

  const root = path.resolve(coresDir);
  const resolvedFiles = Object.fromEntries(Object.entries(descriptor.files).map(([role, expected]) => {
    const filePath = path.resolve(root, expected.name);
    if (filePath !== root && !filePath.startsWith(`${root}${path.sep}`)) {
      throw new Error(`Compatibility descriptor escaped the core directory: ${expected.name}`);
    }
    return [role, { ...expected, filePath }];
  }));
  const forbidden = descriptor.forbiddenFiles.map((name) => path.resolve(root, name));
  const fingerprint = [
    ...Object.values(resolvedFiles).map(({ filePath }) => `${filePath}:${getFileFingerprint(filePath)}`),
    ...forbidden.map((filePath) => `${filePath}:${getFileFingerprint(filePath)}`),
  ].join('|');
  const cacheKey = `${root}\0${descriptor.compatibilityId}`;
  if (!descriptorOverride) {
    const cached = compatibilityStatusCache.get(cacheKey);
    if (cached?.fingerprint === fingerprint) return { ...cached.status, reasons: [...cached.status.reasons] };
  }

  const reasons = [];
  const matches = {};
  for (const [role, expected] of Object.entries(resolvedFiles)) {
    try {
      const stat = fs.statSync(expected.filePath);
      if (!stat.isFile()) throw new Error('not a regular file');
      if (stat.size !== expected.size) {
        reasons.push(`${role} size mismatch`);
        matches[role] = false;
        continue;
      }
      const hashes = hashFile(expected.filePath, role === 'base' && !!expected.md5);
      if (hashes.sha256 !== expected.sha256 || (expected.md5 && hashes.md5 !== expected.md5)) {
        reasons.push(`${role} hash mismatch`);
        matches[role] = false;
        continue;
      }
      matches[role] = true;
    } catch (error) {
      reasons.push(`${role} ${String(error?.code || error?.message || 'missing').toLowerCase()}`);
      matches[role] = false;
    }
  }

  for (const forbiddenPath of forbidden) {
    if (fs.existsSync(forbiddenPath)) reasons.push(`${path.basename(forbiddenPath)} must be absent`);
  }

  if (matches.manifest) {
    try {
      const manifest = JSON.parse(fs.readFileSync(resolvedFiles.manifest.filePath, 'utf8'));
      for (const [key, expected] of Object.entries(descriptor.manifest)) {
        if (manifest?.[key] !== expected) reasons.push(`manifest ${key} mismatch`);
      }
    } catch (error) {
      reasons.push(`manifest parse failed: ${error.message}`);
    }
  }

  const recognized = matches.base === true;
  const status = {
    recognized,
    complete: recognized && reasons.length === 0,
    compatibilityId: recognized ? descriptor.compatibilityId : null,
    shimVersion: recognized ? descriptor.shimVersion : null,
    reasons,
  };
  if (!descriptorOverride) compatibilityStatusCache.set(cacheKey, { fingerprint, status });
  return { ...status, reasons: [...status.reasons] };
}

function normalizeTransferProgress(receivedBytes, totalBytes) {
  const received = Number.isFinite(Number(receivedBytes))
    ? Math.max(0, Math.trunc(Number(receivedBytes)))
    : 0;
  const total = Number.isFinite(Number(totalBytes)) && Number(totalBytes) > 0
    ? Math.trunc(Number(totalBytes))
    : null;
  const boundedReceived = total === null ? received : Math.min(received, total);
  return {
    receivedBytes: boundedReceived,
    totalBytes: total,
    percent: total === null ? null : Math.max(0, Math.min(100, Math.round((boundedReceived / total) * 100))),
  };
}

function parseExtraCoreInfoPayload(text) {
  const trimmed = String(text || '').trim();
  if (!trimmed) return {};
  try {
    const parsed = JSON.parse(trimmed);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

function snapshotArtifactFiles(filePaths, snapshotDir) {
  fs.mkdirSync(snapshotDir, { recursive: true });
  const entries = [];
  try {
    for (const [index, filePath] of [...new Set(filePaths)].entries()) {
      const existed = fs.existsSync(filePath);
      const backupPath = path.join(snapshotDir, `${String(index).padStart(3, '0')}.bak`);
      let mode = null;
      if (existed) {
        const stat = fs.statSync(filePath);
        if (!stat.isFile()) throw new Error(`Cannot snapshot non-file artifact: ${filePath}`);
        mode = stat.mode;
        // COPYFILE_FICLONE uses an APFS copy-on-write clone when available, which
        // keeps rollback snapshots independent without briefly doubling a large
        // core archive on disk. Node falls back to a regular copy elsewhere.
        fs.copyFileSync(filePath, backupPath, fs.constants.COPYFILE_FICLONE);
      }
      entries.push({ filePath, existed, backupPath, mode });
    }
    return entries;
  } catch (error) {
    fs.rmSync(snapshotDir, { recursive: true, force: true });
    throw error;
  }
}

function restoreArtifactFiles(snapshot) {
  const errors = [];
  for (const entry of snapshot || []) {
    try {
      if (!entry.existed) {
        fs.rmSync(entry.filePath, { force: true });
        continue;
      }
      fs.mkdirSync(path.dirname(entry.filePath), { recursive: true });
      const restorePath = `${entry.filePath}.restore-${process.pid}-${Date.now()}`;
      try {
        fs.copyFileSync(entry.backupPath, restorePath, fs.constants.COPYFILE_FICLONE);
        if (entry.mode !== null) fs.chmodSync(restorePath, entry.mode);
        fs.renameSync(restorePath, entry.filePath);
      } finally {
        fs.rmSync(restorePath, { force: true });
      }
    } catch (error) {
      errors.push(`${entry.filePath}: ${error.message}`);
    }
  }
  if (errors.length > 0) throw new Error(`Failed to restore core artifacts: ${errors.join('; ')}`);
}

function summarizeExtraCoreMaintenance(results = {}) {
  const count = (key) => Array.isArray(results[key]) ? results[key].length : 0;
  const summary = {
    current: count('current'),
    refreshed: count('refreshed'),
    checkFailed: count('checkFailed'),
    notAttempted: count('notAttempted'),
    refreshFailed: count('refreshFailed'),
  };
  summary.hasErrors = summary.checkFailed + summary.notAttempted + summary.refreshFailed > 0;
  return summary;
}

module.exports = {
  KNOWN_EXTRA_CORE_COMPATIBILITY,
  getInstalledExtraCoreShimVersion,
  getKnownExtraCoreCompatibilityStatus,
  hasRecognizedRetroArchAssetLayout,
  isSafeCoreId,
  moveDirectoryWithCopyFallback,
  normalizeTransferProgress,
  parseExtraCoreInfoPayload,
  restoreArtifactFiles,
  snapshotArtifactFiles,
  summarizeExtraCoreMaintenance,
};
