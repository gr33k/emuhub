'use strict';

const crypto = require('crypto');
const childProcess = require('child_process');
const express = require('express');
const fs = require('fs');
const path = require('path');

const DEFAULT_MAX_CONTENT_BYTES = 16 * 1024 * 1024 * 1024;
const DEFAULT_MAX_SYSTEM_BYTES = 512 * 1024 * 1024;
const DEFAULT_MAX_SAVE_RAM_BYTES = 64 * 1024 * 1024;
const DEFAULT_MAX_STATE_BYTES = 256 * 1024 * 1024;
const DEFAULT_SESSION_TTL_MS = 8 * 60 * 60 * 1000;
const DEFAULT_SYSTEM_BUNDLE_MINIMUM_FILES = 64;
const SESSION_ID_PATTERN = /^[A-Za-z0-9_-]{43}$/;
const SAFE_SYSTEM_ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/;
const SAFE_CORE_ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._+-]{0,127}$/;
const SHA256_PATTERN = /^[a-f0-9]{64}$/;
const STATE_SLOT_PATTERN = /^(?:[0-9]|10)$/;
const CONTENT_BUNDLE_SUFFIX = '.emuhub-content.tar.gz';
const SYSTEM_BUNDLE_FORMAT = 'emuhub-system-tar-gzip-v1';
const CONTENT_HASH_CACHE_SCHEMA_VERSION = 1;
const CONTENT_HASH_CACHE_MAX_ENTRIES = 64;

class IOSNativeSessionError extends Error {
  constructor(message, code, status = 400) {
    super(message);
    this.name = 'IOSNativeSessionError';
    this.code = code;
    this.status = status;
  }
}

function ensureDirectory(directoryPath) {
  fs.mkdirSync(directoryPath, { recursive: true, mode: 0o700 });
}

function loadContentHashCache(cachePath, logger) {
  const cache = new Map();
  try {
    const parsed = JSON.parse(fs.readFileSync(cachePath, 'utf8'));
    if (
      parsed?.schemaVersion !== CONTENT_HASH_CACHE_SCHEMA_VERSION
      || !Array.isArray(parsed.entries)
    ) {
      return cache;
    }
    for (const entry of parsed.entries.slice(-CONTENT_HASH_CACHE_MAX_ENTRIES)) {
      const signature = typeof entry?.signature === 'string' ? entry.signature : '';
      const sha256 = SHA256_PATTERN.test(String(entry?.hashes?.sha256 || ''))
        ? String(entry.hashes.sha256)
        : '';
      const md5 = /^[a-f0-9]{32}$/.test(String(entry?.hashes?.md5 || ''))
        ? String(entry.hashes.md5)
        : '';
      if (!signature || (!sha256 && !md5)) continue;
      cache.set(signature, {
        ...(sha256 ? { sha256 } : {}),
        ...(md5 ? { md5 } : {}),
      });
    }
  } catch (error) {
    if (error?.code !== 'ENOENT') {
      logger?.warn?.('[iOS native] Ignoring invalid persistent content hash cache', error);
    }
  }
  return cache;
}

function persistContentHashCache(cachePath, cache, logger) {
  const temporaryPath = `${cachePath}.tmp-${process.pid}-${crypto.randomBytes(6).toString('hex')}`;
  try {
    const entries = [...cache.entries()]
      .slice(-CONTENT_HASH_CACHE_MAX_ENTRIES)
      .map(([signature, hashes]) => ({ signature, hashes }));
    fs.writeFileSync(temporaryPath, `${JSON.stringify({
      schemaVersion: CONTENT_HASH_CACHE_SCHEMA_VERSION,
      entries,
    })}\n`, { mode: 0o600 });
    fs.renameSync(temporaryPath, cachePath);
  } catch (error) {
    try {
      fs.rmSync(temporaryPath, { force: true });
    } catch {
      // Best-effort cleanup must not hide the verified session response.
    }
    logger?.warn?.('[iOS native] Could not persist content hash cache', error);
  }
}

function isPathInside(rootPath, candidatePath) {
  const relative = path.relative(rootPath, candidatePath);
  return relative === '' || (!relative.startsWith('..') && !path.isAbsolute(relative));
}

function safePathPart(value, fallback = 'resource') {
  const normalized = String(value || '')
    .normalize('NFKD')
    .replace(/[^A-Za-z0-9._-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 96);
  return normalized || fallback;
}

function normalizeRelativePath(value) {
  const normalized = String(value || '').replace(/\\/g, '/').replace(/^\/+/, '');
  if (
    !normalized
    || normalized.includes('\0')
    || normalized.split('/').some((part) => !part || part === '.' || part === '..')
  ) {
    return '';
  }
  return normalized;
}

function sha256Buffer(buffer) {
  return crypto.createHash('sha256').update(buffer).digest('hex');
}

async function sha256File(filePath) {
  const hash = crypto.createHash('sha256');
  const input = fs.createReadStream(filePath);
  for await (const chunk of input) hash.update(chunk);
  return hash.digest('hex');
}

function sanitizeCoreOptionValues(values) {
  return Object.fromEntries(
    Object.entries(values && typeof values === 'object' ? values : {})
      .filter(([key, value]) => (
        /^[A-Za-z0-9_.+-]{1,128}$/.test(key)
        && ['string', 'number', 'boolean'].includes(typeof value)
      ))
      .sort(([left], [right]) => left.localeCompare(right)),
  );
}

function sanitizeCoreOptions(runtimeGame) {
  const systemDefaults = runtimeGame.systemId === 'amstradcpc'
    ? {
      cap32_autorun: 'enabled',
      cap32_gfx_colors: '16bit',
      cap32_model: '6128',
      cap32_retrojoy0: 'joystick',
    }
    : {};
  return sanitizeCoreOptionValues({
    ...systemDefaults,
    ...(runtimeGame.defaults?.core_options && typeof runtimeGame.defaults.core_options === 'object'
      ? runtimeGame.defaults.core_options
      : {}),
    ...(runtimeGame.game?.core_options && typeof runtimeGame.game.core_options === 'object'
      ? runtimeGame.game.core_options
      : {}),
    ...(runtimeGame.defaults?.client_core_options?.ios_native
      && typeof runtimeGame.defaults.client_core_options.ios_native === 'object'
      ? runtimeGame.defaults.client_core_options.ios_native
      : {}),
    ...(runtimeGame.game?.client_core_options?.ios_native
      && typeof runtimeGame.game.client_core_options.ios_native === 'object'
      ? runtimeGame.game.client_core_options.ios_native
      : {}),
  });
}

function sanitizePreferences(preferences) {
  const effective = preferences?.effective && typeof preferences.effective === 'object'
    ? preferences.effective
    : {};
  return Object.fromEntries(
    Object.entries(effective)
      .filter(([key, value]) => (
        /^[A-Za-z0-9_.+-]{1,128}$/.test(key)
        && ['string', 'number', 'boolean'].includes(typeof value)
      ))
      .sort(([left], [right]) => left.localeCompare(right)),
  );
}

function parseCoreMap(coreMapPath) {
  const parsed = JSON.parse(fs.readFileSync(coreMapPath, 'utf8'));
  if (
    parsed?.schemaVersion !== 1
    || !parsed.systems
    || typeof parsed.systems !== 'object'
    || Array.isArray(parsed.systems)
  ) {
    throw new Error(`Unsupported iOS native core map: ${coreMapPath}`);
  }
  return parsed;
}

function validateCapabilities(capabilities, mapping) {
  const osMajor = Number.parseInt(String(capabilities?.osVersion || '').split('.')[0], 10);
  if (!Number.isFinite(osMajor) || osMajor < 15) {
    throw new IOSNativeSessionError(
      'The native iOS runtime requires iOS 15 or newer',
      'IOS_NATIVE_OS_UNSUPPORTED',
      409,
    );
  }
  const installedCoreIds = Array.isArray(capabilities?.installedCoreIds)
    ? capabilities.installedCoreIds
      .map((value) => String(value || '').trim())
      .filter((value) => SAFE_CORE_ID_PATTERN.test(value))
      .slice(0, 128)
    : [];
  if (!installedCoreIds.includes(mapping.coreId)) {
    throw new IOSNativeSessionError(
      'The server-selected native core is not signed into this iOS build',
      'IOS_NATIVE_CORE_NOT_BUNDLED',
      409,
    );
  }
  const clientDistribution = String(capabilities?.distribution || 'app-store').trim();
  if (mapping.distribution === 'sideload-experimental' && clientDistribution !== 'sideload') {
    throw new IOSNativeSessionError(
      'This core is available only in the experimental sideload build',
      'IOS_NATIVE_SIDELOAD_REQUIRED',
      409,
    );
  }
}

function createNativeSessionService({
  dataDir,
  romsDir,
  coreMapPath,
  resolveGame,
  resolvePreferences = () => null,
  resolveCoreOptions = sanitizeCoreOptions,
  validateRequest = () => null,
  inspectContent = () => null,
  resolveContentFile = () => null,
  prepareContentResource = null,
  resolveSystemFiles = () => [],
  resolveCloudSavePolicy = () => ({ enabled: false }),
  saveSyncStore = null,
  logger = console,
  maxContentBytes = DEFAULT_MAX_CONTENT_BYTES,
  maxSystemBytes = DEFAULT_MAX_SYSTEM_BYTES,
  maxSaveRAMBytes = DEFAULT_MAX_SAVE_RAM_BYTES,
  maxStateBytes = DEFAULT_MAX_STATE_BYTES,
  sessionTtlMs = DEFAULT_SESSION_TTL_MS,
  systemBundleMinimumFiles = DEFAULT_SYSTEM_BUNDLE_MINIMUM_FILES,
  openContentReadStream = fs.createReadStream,
  routeBase = '/api/ios-native/session',
  clientHeader = 'ios-native',
  stateNamespace = 'ios-native',
  validateClientCapabilities = validateCapabilities,
  onSessionCreated = null,
  backgroundPreparationEnabled = false,
  reusePreparedContentHash = false,
}) {
  if (typeof resolveGame !== 'function') {
    throw new TypeError('resolveGame is required');
  }
  if (typeof resolvePreferences !== 'function') {
    throw new TypeError('resolvePreferences must be a function');
  }
  if (typeof resolveCoreOptions !== 'function') {
    throw new TypeError('resolveCoreOptions must be a function');
  }
  if (typeof validateRequest !== 'function') {
    throw new TypeError('validateRequest must be a function');
  }
  if (typeof inspectContent !== 'function') {
    throw new TypeError('inspectContent must be a function');
  }
  if (prepareContentResource !== null && typeof prepareContentResource !== 'function') {
    throw new TypeError('prepareContentResource must be a function');
  }
  if (typeof resolveSystemFiles !== 'function') {
    throw new TypeError('resolveSystemFiles must be a function');
  }
  if (typeof resolveCloudSavePolicy !== 'function') {
    throw new TypeError('resolveCloudSavePolicy must be a function');
  }
  if (saveSyncStore !== null && (
    typeof saveSyncStore.describeTarget !== 'function'
    || typeof saveSyncStore.issueTicket !== 'function'
    || typeof saveSyncStore.readCurrentForTicket !== 'function'
    || typeof saveSyncStore.syncForTicket !== 'function'
    || typeof saveSyncStore.revokeTicket !== 'function'
  )) {
    throw new TypeError('saveSyncStore must provide the save-sync store interface');
  }
  if (!Number.isSafeInteger(systemBundleMinimumFiles) || systemBundleMinimumFiles < 1) {
    throw new TypeError('systemBundleMinimumFiles must be a positive integer');
  }
  if (typeof openContentReadStream !== 'function') {
    throw new TypeError('openContentReadStream must be a function');
  }
  if (onSessionCreated !== null && typeof onSessionCreated !== 'function') {
    throw new TypeError('onSessionCreated must be a function when provided');
  }
  if (typeof backgroundPreparationEnabled !== 'boolean') {
    throw new TypeError('backgroundPreparationEnabled must be a boolean');
  }
  if (typeof reusePreparedContentHash !== 'boolean') {
    throw new TypeError('reusePreparedContentHash must be a boolean');
  }

  const coreMap = parseCoreMap(coreMapPath);
  const stateRoot = path.join(dataDir, stateNamespace);
  const sessionRoot = path.join(stateRoot, 'sessions');
  const saveRoot = path.join(stateRoot, 'saves');
  const systemBundleRoot = path.join(stateRoot, 'system-bundles');
  const contentHashCachePath = path.join(stateRoot, 'content-hashes-v1.json');
  ensureDirectory(sessionRoot);
  ensureDirectory(saveRoot);
  ensureDirectory(systemBundleRoot);
  const contentHashCache = loadContentHashCache(contentHashCachePath, logger);
  const preparationJobs = new Map();
  const completedPreparationJobTtlMs = 5 * 60 * 1000;
  const maximumPreparationJobs = 16;

  function sessionDirectory(sessionId) {
    return path.join(sessionRoot, sessionId);
  }

  function sessionMetadataPath(sessionId) {
    return path.join(sessionDirectory(sessionId), 'session.json');
  }

  function removeSession(sessionId) {
    if (!SESSION_ID_PATTERN.test(String(sessionId || ''))) return;
    fs.rmSync(sessionDirectory(sessionId), { recursive: true, force: true });
  }

  function cleanupExpiredSessions(now = Date.now()) {
    let entries = [];
    try {
      entries = fs.readdirSync(sessionRoot, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      if (!entry.isDirectory() || !SESSION_ID_PATTERN.test(entry.name)) continue;
      try {
        const metadata = JSON.parse(fs.readFileSync(sessionMetadataPath(entry.name), 'utf8'));
        if (Number(metadata.expiresAt || 0) <= now) removeSession(entry.name);
      } catch {
        removeSession(entry.name);
      }
    }
  }

  function readSession(sessionId) {
    if (!SESSION_ID_PATTERN.test(String(sessionId || ''))) {
      throw new IOSNativeSessionError(
        'Native iOS session was not found',
        'IOS_NATIVE_SESSION_NOT_FOUND',
        404,
      );
    }
    let metadata;
    try {
      metadata = JSON.parse(fs.readFileSync(sessionMetadataPath(sessionId), 'utf8'));
    } catch {
      throw new IOSNativeSessionError(
        'Native iOS session was not found',
        'IOS_NATIVE_SESSION_NOT_FOUND',
        404,
      );
    }
    if (metadata.id !== sessionId || Number(metadata.expiresAt || 0) <= Date.now()) {
      removeSession(sessionId);
      throw new IOSNativeSessionError(
        'Native iOS session expired',
        'IOS_NATIVE_SESSION_EXPIRED',
        410,
      );
    }
    return metadata;
  }

  function readOwnedSession(sessionId, userId) {
    const session = readSession(sessionId);
    if (!userId || String(session.userId) !== String(userId)) {
      throw new IOSNativeSessionError(
        'Native iOS session was not found',
        'IOS_NATIVE_SESSION_NOT_FOUND',
        404,
      );
    }
    return session;
  }

  function resolveMapping(systemId, requestedCore, runtimeGame) {
    const mapping = coreMap.systems[systemId];
    if (!mapping || !SAFE_CORE_ID_PATTERN.test(String(mapping.coreId || ''))) {
      throw new IOSNativeSessionError(
        mapping?.limitation || 'No native iOS core is mapped for this system',
        'IOS_NATIVE_CORE_UNAVAILABLE',
        409,
      );
    }
    if (mapping.distribution === 'unavailable') {
      throw new IOSNativeSessionError(
        mapping.limitation || 'No native iOS core is available for this system',
        'IOS_NATIVE_CORE_UNAVAILABLE',
        409,
      );
    }
    let selectedCoreId = mapping.coreId;
    if (mapping.launchCorePolicy === 'preferred-core') {
      const preferredCore = String(
        runtimeGame?.game?.preferred_core
        || runtimeGame?.game?.emulator
        || runtimeGame?.defaults?.preferred_core
        || runtimeGame?.defaults?.emulator
        || mapping.coreId,
      ).trim().toLowerCase();
      const allowedCoreIds = Array.isArray(mapping.allowedCoreIds)
        ? mapping.allowedCoreIds.map((coreId) => String(coreId || '').trim().toLowerCase())
        : [];
      if (!SAFE_CORE_ID_PATTERN.test(preferredCore) || !allowedCoreIds.includes(preferredCore)) {
        throw new IOSNativeSessionError(
          'The server-selected native core is not available for this iOS system',
          'IOS_NATIVE_CORE_UNAVAILABLE',
          409,
        );
      }
      selectedCoreId = preferredCore;
    }
    if (requestedCore && requestedCore !== selectedCoreId) {
      throw new IOSNativeSessionError(
        'The requested core does not match EmuHub launch policy',
        'IOS_NATIVE_CORE_NOT_ALLOWED',
        409,
      );
    }
    return { ...mapping, coreId: selectedCoreId };
  }

  function resolveContent(runtimeGame) {
    const resolvedOverride = resolveContentFile(runtimeGame);
    let sourceFile;
    let sourcePath;
    if (resolvedOverride?.sourcePath) {
      sourcePath = path.resolve(String(resolvedOverride.sourcePath));
      sourceFile = String(resolvedOverride.sourceFile || path.basename(sourcePath));
    } else {
      sourceFile = String(
        runtimeGame.game?.source_file
        || runtimeGame.game?.file
        || runtimeGame.game?.filename
        || runtimeGame.game?.path
        || `${runtimeGame.gameKey}${runtimeGame.game?.rom_extension || runtimeGame.defaults?.rom_extension || ''}`,
      ).trim();
      const systemRoot = path.resolve(romsDir, runtimeGame.systemId);
      sourcePath = path.resolve(systemRoot, sourceFile);
      if (!isPathInside(systemRoot, sourcePath)) {
        throw new IOSNativeSessionError(
          'The configured game content path is unsafe',
          'IOS_NATIVE_CONTENT_UNSAFE',
          409,
        );
      }
      const sourceExtension = path.extname(sourcePath).toLowerCase();
      if (runtimeGame.systemId === 'dreamcast' && ['.7z', '.rar', '.zip'].includes(sourceExtension)) {
        const chdPath = path.resolve(
          path.dirname(sourcePath),
          `${path.basename(sourcePath, sourceExtension)}.chd`,
        );
        if (isPathInside(systemRoot, chdPath)) {
          try {
            const chdStat = fs.lstatSync(chdPath);
            if (chdStat.isFile() && !chdStat.isSymbolicLink()) {
              sourceFile = path.relative(systemRoot, chdPath);
              sourcePath = chdPath;
            }
          } catch {}
        }
      }
    }
    if (!sourceFile || sourceFile.includes('\0')) {
      throw new IOSNativeSessionError(
        'The configured game has no native content file',
        'IOS_NATIVE_CONTENT_UNAVAILABLE',
        409,
      );
    }
    let stat;
    try {
      stat = fs.lstatSync(sourcePath);
    } catch {
      throw new IOSNativeSessionError(
        'The configured game content file was not found',
        'IOS_NATIVE_CONTENT_NOT_FOUND',
        404,
      );
    }
    if (!stat.isFile() || stat.isSymbolicLink()) {
      throw new IOSNativeSessionError(
        'The configured game content is not a regular file',
        'IOS_NATIVE_CONTENT_UNSAFE',
        409,
      );
    }
    if (stat.size <= 0 || stat.size > maxContentBytes) {
      throw new IOSNativeSessionError(
        'This title is larger than the bounded iOS content lease',
        'IOS_NATIVE_CONTENT_TOO_LARGE',
        413,
      );
    }
    return { sourceFile, sourcePath, stat };
  }

  async function hashContent(source, additionalAlgorithms = []) {
    const signature = [
      source.sourcePath,
      source.stat.dev,
      source.stat.ino,
      source.stat.size,
      source.stat.mtimeMs,
      source.stat.ctimeMs,
    ].join('\0');
    const algorithms = [...new Set(['sha256', ...additionalAlgorithms])];
    if (algorithms.some((algorithm) => !['sha256', 'md5'].includes(algorithm))) {
      throw new TypeError('Unsupported native content hash algorithm');
    }
    const cached = contentHashCache.get(signature) || {};
    const missing = algorithms.filter((algorithm) => !cached[algorithm]);
    if (missing.length > 0) {
      const hashes = Object.fromEntries(
        missing.map((algorithm) => [algorithm, crypto.createHash(algorithm)]),
      );
      const input = openContentReadStream(source.sourcePath);
      for await (const chunk of input) {
        for (const hash of Object.values(hashes)) hash.update(chunk);
      }
      for (const [algorithm, hash] of Object.entries(hashes)) {
        cached[algorithm] = hash.digest('hex');
      }
      contentHashCache.set(signature, cached);
      logger?.info?.(
        `[iOS native] Persisting verified content hashes for ${path.basename(source.sourcePath)}`,
      );
    }
    while (contentHashCache.size > CONTENT_HASH_CACHE_MAX_ENTRIES) {
      contentHashCache.delete(contentHashCache.keys().next().value);
    }
    if (missing.length > 0) {
      persistContentHashCache(contentHashCachePath, contentHashCache, logger);
    }
    return Object.fromEntries(algorithms.map((algorithm) => [algorithm, cached[algorithm]]));
  }

  async function preparedContentResource(runtimeGame, mapping, source, inspection) {
    const expectedMD5 = /^[a-f0-9]{32}$/.test(String(inspection?.expectedMD5 || ''))
      ? String(inspection.expectedMD5)
      : '';
    let sourceHashes = null;
    if (expectedMD5) {
      sourceHashes = await hashContent(source, ['md5']);
      if (sourceHashes.md5 !== expectedMD5) {
        throw new IOSNativeSessionError(
          String(inspection?.integrityErrorMessage || 'The native content checksum is invalid'),
          /^IOS_NATIVE_[A-Z0-9_]+$/.test(String(inspection?.integrityErrorCode || ''))
            ? inspection.integrityErrorCode
            : 'IOS_NATIVE_CONTENT_INTEGRITY_FAILED',
          409,
        );
      }
    }
    let prepared = null;
    if (prepareContentResource) {
      try {
        prepared = await prepareContentResource(runtimeGame, mapping, source);
      } catch (error) {
        throw new IOSNativeSessionError(
          error?.message || 'EmuHub could not prepare this native content set',
          'IOS_NATIVE_CONTENT_PREPARATION_FAILED',
          Number(error?.status) || 409,
        );
      }
    }
    if (!prepared) {
      sourceHashes ||= await hashContent(source);
      return {
        path: source.sourcePath,
        filename: `${safePathPart(runtimeGame.gameKey, 'game')}${path.extname(source.sourceFile)}`,
        size: source.stat.size,
        sha256: sourceHashes.sha256,
        format: 'single-file',
      };
    }
    const preparedPath = path.resolve(String(prepared.path || ''));
    let stat;
    try {
      stat = fs.lstatSync(preparedPath);
    } catch {
      stat = null;
    }
    if (
      !stat?.isFile()
      || stat.isSymbolicLink()
      || stat.size <= 0
      || stat.size > maxContentBytes
    ) {
      throw new IOSNativeSessionError(
        'The prepared native content resource is unsafe',
        'IOS_NATIVE_CONTENT_UNSAFE',
        409,
      );
    }
    if (prepared.size != null && prepared.size !== stat.size) {
      throw new IOSNativeSessionError(
        'The prepared native content size changed',
        'IOS_NATIVE_CONTENT_CHANGED',
        409,
      );
    }
    const filename = String(prepared.filename || path.basename(preparedPath));
    if (path.basename(filename) !== filename || filename.includes('\0')) {
      throw new IOSNativeSessionError(
        'The prepared native content filename is unsafe',
        'IOS_NATIVE_CONTENT_UNSAFE',
        409,
      );
    }
    if (prepared.sha256 && !SHA256_PATTERN.test(String(prepared.sha256))) {
      throw new IOSNativeSessionError(
        'The prepared native content checksum is invalid',
        'IOS_NATIVE_CONTENT_UNSAFE',
        409,
      );
    }
    // The trusted preparer already hashed this archive before returning it.
    // The iOS client hashes the downloaded bytes again before any core sees them.
    const sha256 = reusePreparedContentHash && prepared.sha256
      ? prepared.sha256
      : await sha256File(preparedPath);
    return {
      path: preparedPath,
      filename,
      size: stat.size,
      sha256,
      format: filename.endsWith(CONTENT_BUNDLE_SUFFIX)
        ? 'emuhub-content-tar-gzip-v1'
        : 'single-file',
    };
  }

  function resolveSystemResourceEntries(runtimeGame) {
    const candidates = resolveSystemFiles(runtimeGame);
    if (!Array.isArray(candidates)) {
      throw new IOSNativeSessionError(
        'Native system resources could not be resolved',
        'IOS_NATIVE_SYSTEM_RESOURCES_INVALID',
        500,
      );
    }
    const entries = [];
    const targets = new Set();
    let aggregateSize = 0;
    for (const candidate of candidates) {
      const sourcePath = path.resolve(String(candidate?.sourcePath || ''));
      const targetPath = normalizeRelativePath(candidate?.targetPath);
      if (!targetPath || targets.has(targetPath)) continue;
      let stat;
      try {
        stat = fs.lstatSync(sourcePath);
      } catch {
        continue;
      }
      if (!stat.isFile() || stat.isSymbolicLink() || stat.size <= 0) continue;
      aggregateSize += stat.size;
      if (aggregateSize > maxSystemBytes) {
        throw new IOSNativeSessionError(
          'Native BIOS resources exceed the bounded iOS system directory',
          'IOS_NATIVE_SYSTEM_RESOURCES_TOO_LARGE',
          413,
        );
      }
      targets.add(targetPath);
      entries.push({
        path: sourcePath,
        filename: path.posix.basename(targetPath),
        targetPath,
        size: stat.size,
        modifiedAt: Math.trunc(stat.mtimeMs),
      });
    }
    return entries;
  }

  async function prepareIndividualSystemFiles(entries) {
    return Promise.all(entries.map(async (entry) => ({
      path: entry.path,
      filename: entry.filename,
      targetPath: entry.targetPath,
      size: entry.size,
      sha256: await sha256File(entry.path),
    })));
  }

  async function prepareSystemBundle(runtimeGame, entries) {
    const signature = crypto.createHash('sha256')
      .update([
        'ios-native-system-v1',
        runtimeGame.systemId,
        ...entries
          .map((entry) => `${entry.targetPath}:${entry.path}:${entry.size}:${entry.modifiedAt}`)
          .sort(),
      ].join('\0'))
      .digest('hex');
    const bundlePath = path.join(systemBundleRoot, `${signature}.tar.gz`);
    const metadataPath = `${bundlePath}.json`;
    if (fs.existsSync(bundlePath) && fs.existsSync(metadataPath)) {
      try {
        const stat = fs.lstatSync(bundlePath);
        const cached = JSON.parse(fs.readFileSync(metadataPath, 'utf8'));
        if (
          stat.isFile()
          && !stat.isSymbolicLink()
          && stat.size > 0
          && stat.size <= maxSystemBytes
          && cached.signature === signature
          && cached.size === stat.size
          && cached.fileCount === entries.length
          && SHA256_PATTERN.test(String(cached.sha256 || ''))
        ) {
          return {
            path: bundlePath,
            filename: 'system.tar.gz',
            size: stat.size,
            sha256: cached.sha256,
            format: SYSTEM_BUNDLE_FORMAT,
          };
        }
      } catch {}
      fs.rmSync(bundlePath, { force: true });
      fs.rmSync(metadataPath, { force: true });
    }

    const buildRoot = fs.mkdtempSync(path.join(systemBundleRoot, `.${signature.slice(0, 12)}-`));
    const stagingRoot = path.join(buildRoot, 'system');
    const temporaryBundlePath = path.join(buildRoot, 'system.tar.gz');
    ensureDirectory(stagingRoot);
    try {
      for (const entry of entries) {
        const destination = path.resolve(stagingRoot, ...entry.targetPath.split('/'));
        if (!isPathInside(stagingRoot, destination)) {
          throw new IOSNativeSessionError(
            'The native system bundle target path is unsafe',
            'IOS_NATIVE_SYSTEM_BUNDLE_UNSAFE',
            500,
          );
        }
        ensureDirectory(path.dirname(destination));
        fs.copyFileSync(entry.path, destination);
        fs.chmodSync(destination, 0o600);
      }
      childProcess.execFileSync(
        'tar',
        ['-czf', temporaryBundlePath, '-C', buildRoot, 'system'],
        {
          env: { ...process.env, COPYFILE_DISABLE: '1' },
          stdio: ['ignore', 'ignore', 'pipe'],
          timeout: 10 * 60 * 1000,
        },
      );
      const stat = fs.lstatSync(temporaryBundlePath);
      if (!stat.isFile() || stat.isSymbolicLink() || stat.size <= 0 || stat.size > maxSystemBytes) {
        throw new IOSNativeSessionError(
          'The native system bundle exceeded its bounded size',
          'IOS_NATIVE_SYSTEM_BUNDLE_TOO_LARGE',
          413,
        );
      }
      const sha256 = await sha256File(temporaryBundlePath);
      fs.renameSync(temporaryBundlePath, bundlePath);
      const metadataTemporaryPath = `${metadataPath}.${process.pid}.${crypto.randomBytes(4).toString('hex')}.part`;
      fs.writeFileSync(metadataTemporaryPath, JSON.stringify({
        signature,
        size: stat.size,
        sha256,
        fileCount: entries.length,
      }), { mode: 0o600 });
      fs.renameSync(metadataTemporaryPath, metadataPath);
      return {
        path: bundlePath,
        filename: 'system.tar.gz',
        size: stat.size,
        sha256,
        format: SYSTEM_BUNDLE_FORMAT,
      };
    } catch (error) {
      if (error instanceof IOSNativeSessionError) throw error;
      throw new IOSNativeSessionError(
        'Native system resources could not be bundled safely',
        'IOS_NATIVE_SYSTEM_BUNDLE_FAILED',
        500,
      );
    } finally {
      fs.rmSync(buildRoot, { recursive: true, force: true });
    }
  }

  async function prepareSystemResources(runtimeGame) {
    const entries = resolveSystemResourceEntries(runtimeGame);
    if (entries.length >= systemBundleMinimumFiles) {
      return {
        systemBundle: await prepareSystemBundle(runtimeGame, entries),
        systemFiles: [],
      };
    }
    return {
      systemBundle: null,
      systemFiles: await prepareIndividualSystemFiles(entries),
    };
  }

  function savePaths(userId, runtimeGame) {
    const userHash = crypto.createHash('sha256').update(String(userId)).digest('hex').slice(0, 32);
    const gameHash = crypto.createHash('sha256')
      .update(`${runtimeGame.systemId}\0${runtimeGame.gameKey}`)
      .digest('hex');
    const directory = path.join(
      saveRoot,
      userHash,
      safePathPart(runtimeGame.systemId, 'system'),
      gameHash,
    );
    return {
      directory,
      saveRAM: path.join(directory, 'save.ram'),
      state: (slot) => path.join(directory, `state-${slot}.bin`),
    };
  }

  async function optionalFileResource(filePath, filename) {
    try {
      const stat = fs.lstatSync(filePath);
      if (!stat.isFile() || stat.isSymbolicLink()) return null;
      return {
        path: filePath,
        filename,
        size: stat.size,
        sha256: await sha256File(filePath),
      };
    } catch {
      return null;
    }
  }

  async function writeBufferAtomically(buffer, destinationPath, maximumBytes) {
    if (!Buffer.isBuffer(buffer) || buffer.length < 1 || buffer.length > maximumBytes) {
      throw new IOSNativeSessionError(
        'Cloud save data exceeds the native save size limit',
        'IOS_NATIVE_CLOUD_SAVE_SIZE_INVALID',
        409,
      );
    }
    ensureDirectory(path.dirname(destinationPath));
    const temporaryPath = `${destinationPath}.${process.pid}.${Date.now()}.cloud.part`;
    try {
      fs.writeFileSync(temporaryPath, buffer, { mode: 0o600, flag: 'wx' });
      fs.renameSync(temporaryPath, destinationPath);
    } catch (error) {
      fs.rmSync(temporaryPath, { force: true });
      throw error;
    }
    return optionalFileResource(destinationPath, path.basename(destinationPath));
  }

  async function prepareSaveRAM({ userId, runtimeGame, mapping, paths }) {
    let saveRAM = await optionalFileResource(paths.saveRAM, 'save.ram');
    const policy = await Promise.resolve(resolveCloudSavePolicy({ userId, runtimeGame }));
    if (!saveSyncStore || !(policy === true || policy?.enabled === true)) {
      return { saveRAM, saveSync: null };
    }

    try {
      saveSyncStore.describeTarget(runtimeGame.systemId, mapping.coreId);
    } catch (error) {
      if (error?.code === 'SAVE_SYNC_UNSUPPORTED_TARGET') {
        return { saveRAM, saveSync: null };
      }
      throw error;
    }

    let ticket = null;
    try {
      ticket = saveSyncStore.issueTicket({
        userId,
        systemId: runtimeGame.systemId,
        gameKey: runtimeGame.gameKey,
        title: runtimeGame.title || runtimeGame.gameKey,
        coreId: mapping.coreId,
      });
      const cloudSave = saveSyncStore.readCurrentForTicket(ticket.token, userId);
      if (cloudSave) {
        saveRAM = await writeBufferAtomically(cloudSave.buffer, paths.saveRAM, maxSaveRAMBytes);
        return {
          saveRAM,
          saveSync: {
            enabled: true,
            baseRevision: cloudSave.version.revision,
            restoredFrom: 'cloud',
          },
        };
      }

      if (saveRAM) {
        const migrated = saveSyncStore.syncForTicket(
          ticket.token,
          userId,
          fs.readFileSync(saveRAM.path),
          { baseRevision: null },
        );
        return {
          saveRAM,
          saveSync: {
            enabled: true,
            baseRevision: migrated.version.revision,
            restoredFrom: 'ios-native-migration',
          },
        };
      }

      return {
        saveRAM: null,
        saveSync: {
          enabled: true,
          baseRevision: null,
          restoredFrom: 'empty',
        },
      };
    } catch (error) {
      if (error instanceof IOSNativeSessionError) throw error;
      logger.error?.('[EmuHub] iOS cloud save preparation failed:', error);
      throw new IOSNativeSessionError(
        'The cloud save could not be restored safely; native launch was stopped before creating a blank save',
        'IOS_NATIVE_CLOUD_SAVE_PREPARE_FAILED',
        503,
      );
    } finally {
      if (ticket?.token) saveSyncStore.revokeTicket(ticket.token);
    }
  }

  function syncSaveRAMToCloud(session, resource) {
    if (!saveSyncStore || session.saveSync?.enabled !== true) return null;
    let ticket = null;
    try {
      ticket = saveSyncStore.issueTicket({
        userId: session.userId,
        systemId: session.systemId,
        gameKey: session.gameKey,
        title: session.title,
        coreId: session.coreId,
      });
      const result = saveSyncStore.syncForTicket(
        ticket.token,
        session.userId,
        fs.readFileSync(resource.path),
        { baseRevision: session.saveSync.baseRevision },
      );
      if (result.conflict) {
        throw new IOSNativeSessionError(
          'The cloud save changed on another client; both memory cards were preserved',
          'IOS_NATIVE_CLOUD_SAVE_CONFLICT',
          409,
        );
      }
      session.saveSync.baseRevision = result.version.revision;
      session.saveSync.restoredFrom = 'cloud';
      return result;
    } catch (error) {
      if (error instanceof IOSNativeSessionError) throw error;
      logger.error?.('[EmuHub] iOS cloud save upload failed:', error);
      throw new IOSNativeSessionError(
        'The native save was retained, but cloud sync did not complete',
        'IOS_NATIVE_CLOUD_SAVE_UPLOAD_FAILED',
        503,
      );
    } finally {
      if (ticket?.token) saveSyncStore.revokeTicket(ticket.token);
    }
  }

  function writeSession(session) {
    const metadataPath = sessionMetadataPath(session.id);
    const temporaryPath = `${metadataPath}.${process.pid}.part`;
    fs.writeFileSync(temporaryPath, JSON.stringify(session), { mode: 0o600 });
    fs.renameSync(temporaryPath, metadataPath);
  }

  function publicResource(sessionId, routeName, resource, extra = {}) {
    if (!resource) return null;
    return {
      url: `${routeBase}/${sessionId}/${routeName}`,
      filename: resource.filename,
      size: resource.size,
      sha256: resource.sha256,
      ...extra,
    };
  }

  function descriptorForSession(session) {
    return {
      version: 1,
      sessionId: session.id,
      expiresAt: new Date(session.expiresAt).toISOString(),
      systemId: session.systemId,
      gameKey: session.gameKey,
      title: session.title,
      coreId: session.coreId,
      coreDistribution: session.coreDistribution,
      retention: 'session',
      content: publicResource(session.id, 'content', session.content, {
        format: session.content.format || 'single-file',
        launchRelativePath: (session.content.format || 'single-file') === 'single-file'
          ? session.content.filename
          : null,
        revision: session.content.sha256,
      }),
      systemBundle: publicResource(session.id, 'system.tar.gz', session.systemBundle, {
        format: session.systemBundle?.format || SYSTEM_BUNDLE_FORMAT,
        revision: session.systemBundle?.sha256,
      }),
      systemFiles: (session.systemFiles || []).map((entry, index) => ({
        targetPath: entry.targetPath,
        resource: publicResource(session.id, `system-files/${index}`, entry),
      })),
      frontendConfig: publicResource(session.id, 'frontend.json', session.frontendConfig),
      saveRAM: publicResource(session.id, 'save-ram', session.saveRAM),
      saveRAMSource: session.saveSync?.restoredFrom || (session.saveRAM ? stateNamespace : 'empty'),
      saveRAMRevision: session.saveSync?.baseRevision ?? null,
      saveRAMUploadUrl: `${routeBase}/${session.id}/save-ram`,
      stateSlots: session.stateSlots.map((entry) => ({
        slot: entry.slot,
        resource: publicResource(session.id, `states/${entry.slot}`, entry.resource),
        uploadUrl: `${routeBase}/${session.id}/states/${entry.slot}`,
      })),
      completeUrl: `${routeBase}/${session.id}/complete`,
      fallbackReason: null,
    };
  }

  async function createSession({
    userId,
    systemId,
    gameKey,
    requestedCore,
    capabilities,
    settings,
    onPhase = null,
  }) {
    const preparationStartedAt = Date.now();
    const phaseMs = {};
    const measurePhase = async (name, operation) => {
      const startedAt = Date.now();
      try {
        return await operation();
      } finally {
        phaseMs[name] = Date.now() - startedAt;
      }
    };
    cleanupExpiredSessions();
    const runtimeGame = resolveGame(systemId, gameKey);
    if (!runtimeGame) {
      throw new IOSNativeSessionError(
        'The selected game is not present in the EmuHub library',
        'IOS_NATIVE_GAME_NOT_FOUND',
        404,
      );
    }
    const mapping = resolveMapping(runtimeGame.systemId, requestedCore, runtimeGame);
    if (validateClientCapabilities) validateClientCapabilities(capabilities, mapping);
    const source = resolveContent(runtimeGame);
    onPhase?.('validating-content');
    let inspection = null;
    try {
      inspection = await Promise.resolve(inspectContent({ runtimeGame, mapping, source }));
    } catch (error) {
      if (error instanceof IOSNativeSessionError) throw error;
      throw new IOSNativeSessionError(
        error?.message || 'The native content could not be inspected safely',
        /^IOS_NATIVE_[A-Z0-9_]+$/.test(String(error?.code || ''))
          ? error.code
          : 'IOS_NATIVE_CONTENT_INSPECTION_FAILED',
        Number(error?.status) || 409,
      );
    }
    onPhase?.('preparing-content');
    const [content, systemResources, preferences, coreOptions] = await Promise.all([
      measurePhase('content', () => preparedContentResource(runtimeGame, mapping, source, inspection)),
      measurePhase('system', () => prepareSystemResources(runtimeGame)),
      measurePhase('preferences', () => Promise.resolve(resolvePreferences({
        userId,
        runtimeGame,
        settings: settings && typeof settings === 'object' ? settings : {},
      }))),
      measurePhase('coreOptions', () => Promise.resolve(resolveCoreOptions(runtimeGame, mapping, source))),
    ]);
    const sessionId = crypto.randomBytes(32).toString('base64url');
    const directory = sessionDirectory(sessionId);
    ensureDirectory(directory);
    try {
      const frontend = {
        version: 1,
        systemId: runtimeGame.systemId,
        gameKey: runtimeGame.gameKey,
        coreId: mapping.coreId,
        coreOptions: sanitizeCoreOptionValues({
          ...(coreOptions && typeof coreOptions === 'object' ? coreOptions : {}),
          ...(inspection?.coreOptions && typeof inspection.coreOptions === 'object'
            ? inspection.coreOptions
            : {}),
        }),
        preferences: sanitizePreferences(preferences),
      };
      const frontendBuffer = Buffer.from(`${JSON.stringify(frontend)}\n`);
      const frontendPath = path.join(directory, 'frontend.json');
      fs.writeFileSync(frontendPath, frontendBuffer, { mode: 0o600 });
      const paths = savePaths(userId, runtimeGame);
      onPhase?.('restoring-save');
      const preparedSave = await measurePhase('save', () => (
        prepareSaveRAM({ userId, runtimeGame, mapping, paths })
      ));
      const saveRAM = preparedSave.saveRAM;
      const stateSlots = await measurePhase('states', () => Promise.all(
        Array.from({ length: 11 }, async (_, slot) => ({
          slot,
          resource: await optionalFileResource(paths.state(slot), `state-${slot}.bin`),
        })),
      ));
      const session = {
        version: 1,
        id: sessionId,
        userId: String(userId),
        createdAt: Date.now(),
        expiresAt: Date.now() + sessionTtlMs,
        systemId: runtimeGame.systemId,
        gameKey: runtimeGame.gameKey,
        title: runtimeGame.title || runtimeGame.gameKey,
        coreId: mapping.coreId,
        coreDistribution: mapping.distribution,
        content,
        systemBundle: systemResources.systemBundle,
        systemFiles: systemResources.systemFiles,
        frontendConfig: {
          path: frontendPath,
          filename: 'frontend.json',
          size: frontendBuffer.length,
          sha256: sha256Buffer(frontendBuffer),
        },
        saveRAM,
        stateSlots,
        savePaths: {
          directory: paths.directory,
          saveRAM: paths.saveRAM,
        },
        saveSync: preparedSave.saveSync,
      };
      writeSession(session);
      onPhase?.('finalizing');
      const totalMs = Date.now() - preparationStartedAt;
      if (totalMs >= 5_000) {
        logger.warn?.(
          `[iOS native] Slow session preparation system=${runtimeGame.systemId} core=${mapping.coreId} `
          + `totalMs=${totalMs} contentMs=${phaseMs.content || 0} systemMs=${phaseMs.system || 0} `
          + `saveMs=${phaseMs.save || 0} statesMs=${phaseMs.states || 0}`,
        );
      }
      return session;
    } catch (error) {
      removeSession(sessionId);
      throw error;
    }
  }

  function authenticatedUserId(req) {
    return String(req.accountAuth?.user?.id || '').trim();
  }

  function requireUser(req) {
    const userId = authenticatedUserId(req);
    if (!userId) {
      throw new IOSNativeSessionError(
        'Sign in before launching a native iOS game',
        'ACCOUNT_AUTH_REQUIRED',
        401,
      );
    }
    return userId;
  }

  function sendError(res, error) {
    const expectedError = error instanceof IOSNativeSessionError
      || (error instanceof Error && error.code === 'THREEDS_GBA_VC_UNSUPPORTED' && error.status === 409);
    const status = expectedError ? error.status : 500;
    const rawCode = expectedError
      ? error.code
      : 'IOS_NATIVE_SESSION_FAILED';
    const androidNative = routeBase === '/api/android-native/session';
    const code = androidNative ? rawCode.replace(/^IOS_NATIVE_/, 'ANDROID_NATIVE_') : rawCode;
    const message = expectedError
      ? error.message.replace(/iOS/gi, 'Android')
      : androidNative ? 'Android native session preparation failed' : 'iOS native session preparation failed';
    if (!expectedError) {
      logger.error?.('[EmuHub] iOS native session failure:', error);
    }
    res.setHeader('Cache-Control', 'private, no-store');
    return res.status(status).json({
      error: message,
      code,
    });
  }

  function sendSessionFile(res, resource) {
    if (
      !resource?.path
      || !Number.isSafeInteger(resource.size)
      || !SHA256_PATTERN.test(String(resource.sha256 || ''))
      || !fs.existsSync(resource.path)
    ) {
      throw new IOSNativeSessionError(
        'Native iOS session resource was not found',
        'IOS_NATIVE_RESOURCE_NOT_FOUND',
        404,
      );
    }
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('Content-Type', 'application/octet-stream');
    res.setHeader('Content-Length', String(resource.size));
    res.setHeader('X-Content-SHA256', resource.sha256);
    res.setHeader('Content-Disposition', `attachment; filename="${safePathPart(resource.filename)}"`);
    return res.sendFile(resource.path);
  }

  async function writeRequestAtomically(req, destinationPath, maximumBytes) {
    const encoding = String(req.headers['content-encoding'] || 'identity').trim().toLowerCase();
    if (encoding !== 'identity') {
      throw new IOSNativeSessionError(
        'Compressed native save uploads are not accepted',
        'IOS_NATIVE_SAVE_ENCODING_UNSUPPORTED',
        415,
      );
    }
    const declaredLength = Number(req.headers['content-length']);
    if (Number.isFinite(declaredLength) && (declaredLength <= 0 || declaredLength > maximumBytes)) {
      throw new IOSNativeSessionError(
        'Native save upload exceeds the bounded size limit',
        'IOS_NATIVE_SAVE_TOO_LARGE',
        413,
      );
    }
    ensureDirectory(path.dirname(destinationPath));
    const temporaryPath = `${destinationPath}.${process.pid}.${Date.now()}.part`;
    const output = fs.createWriteStream(temporaryPath, { mode: 0o600, flags: 'wx' });
    let total = 0;
    try {
      for await (const chunk of req) {
        total += chunk.length;
        if (total > maximumBytes) {
          throw new IOSNativeSessionError(
            'Native save upload exceeds the bounded size limit',
            'IOS_NATIVE_SAVE_TOO_LARGE',
            413,
          );
        }
        if (!output.write(chunk)) {
          await new Promise((resolve, reject) => {
            output.once('drain', resolve);
            output.once('error', reject);
          });
        }
      }
      await new Promise((resolve, reject) => {
        output.once('finish', resolve);
        output.once('error', reject);
        output.end();
      });
      if (total <= 0) {
        throw new IOSNativeSessionError(
          'Native save upload is empty',
          'IOS_NATIVE_SAVE_EMPTY',
          400,
        );
      }
      fs.renameSync(temporaryPath, destinationPath);
      return {
        path: destinationPath,
        filename: path.basename(destinationPath),
        size: total,
        sha256: await sha256File(destinationPath),
      };
    } catch (error) {
      output.destroy();
      fs.rmSync(temporaryPath, { force: true });
      throw error;
    }
  }

  async function validatedLaunchRequest(req) {
    if (req.get('X-EmuHub-Client') !== clientHeader) {
      throw new IOSNativeSessionError(
        'Native iOS client header required',
        'IOS_NATIVE_CLIENT_REQUIRED',
        403,
      );
    }
    const userId = requireUser(req);
    const systemId = String(req.body?.systemId || '').trim();
    const gameKey = String(req.body?.gameKey || '').trim();
    const requestedCore = String(req.body?.requestedCore || '').trim();
    if (
      !SAFE_SYSTEM_ID_PATTERN.test(systemId)
      || !gameKey
      || gameKey.length > 512
      || (requestedCore && !SAFE_CORE_ID_PATTERN.test(requestedCore))
    ) {
      throw new IOSNativeSessionError(
        'Invalid native iOS launch request',
        'IOS_NATIVE_REQUEST_INVALID',
        400,
      );
    }
    await Promise.resolve(validateRequest({
      req,
      systemId,
      gameKey,
      requestedCore,
      capabilities: req.body?.capabilities,
    }));
    return {
      userId,
      systemId,
      gameKey,
      requestedCore,
      capabilities: req.body?.capabilities,
      settings: req.body?.settings,
    };
  }

  async function runPostSessionHook(request, session) {
    if (!onSessionCreated) return;
    try {
      await onSessionCreated({
        userId: request.userId,
        runtimeGame: resolveGame(request.systemId, request.gameKey),
        session,
      });
    } catch (error) {
      logger.error?.(`[EmuHub] ${clientHeader} post-session hook failed:`, error);
    }
  }

  function cleanupPreparationJobs() {
    const cutoff = Date.now() - completedPreparationJobTtlMs;
    for (const [id, job] of preparationJobs) {
      if (job.finishedAt && job.finishedAt < cutoff) preparationJobs.delete(id);
    }
  }

  function preparationJobResponse(job) {
    return {
      version: 1,
      jobId: job.id,
      status: job.status,
      stage: job.stage,
      elapsedMs: Date.now() - job.createdAt,
      ...(job.descriptor ? { descriptor: job.descriptor } : {}),
      ...(job.error ? { error: job.error } : {}),
    };
  }

  function registerRoutes(server) {
    server.post(routeBase, express.json({ limit: '32kb' }), async (req, res) => {
      try {
        const request = await validatedLaunchRequest(req);
        const session = await createSession(request);
        await runPostSessionHook(request, session);
        res.setHeader('Cache-Control', 'private, no-store');
        return res.status(201).json(descriptorForSession(session));
      } catch (error) {
        return sendError(res, error);
      }
    });

    if (backgroundPreparationEnabled) {
      server.post(`${routeBase}/preparations`, express.json({ limit: '32kb' }), async (req, res) => {
        try {
          const request = await validatedLaunchRequest(req);
          cleanupPreparationJobs();
          const pendingJobs = [...preparationJobs.values()]
            .filter((job) => job.status === 'preparing');
          if (pendingJobs.length >= maximumPreparationJobs
            || pendingJobs.filter((job) => job.userId === request.userId).length >= 2) {
            throw new IOSNativeSessionError(
              'Too many native preparations are already in progress',
              'IOS_NATIVE_PREPARATION_BUSY',
              429,
            );
          }
          const job = {
            id: crypto.randomBytes(24).toString('base64url'),
            userId: request.userId,
            createdAt: Date.now(),
            status: 'preparing',
            stage: 'queued',
            descriptor: null,
            error: null,
          };
          preparationJobs.set(job.id, job);
          setImmediate(async () => {
            try {
              const session = await createSession({
                ...request,
                onPhase: (stage) => { job.stage = stage; },
              });
              await runPostSessionHook(request, session);
              job.descriptor = descriptorForSession(session);
              job.stage = 'ready';
              job.status = 'ready';
              job.finishedAt = Date.now();
            } catch (error) {
              if (!(error instanceof IOSNativeSessionError)) {
                logger.error?.(`[EmuHub] ${clientHeader} background preparation failed:`, error);
              }
              job.error = error instanceof IOSNativeSessionError
                ? { code: error.code, message: error.message, status: error.status }
                : { code: 'IOS_NATIVE_PREPARATION_FAILED', message: 'Native preparation failed', status: 500 };
              job.stage = 'failed';
              job.status = 'failed';
              job.finishedAt = Date.now();
            }
          });
          res.setHeader('Cache-Control', 'private, no-store');
          return res.status(202).json(preparationJobResponse(job));
        } catch (error) {
          return sendError(res, error);
        }
      });

      server.get(`${routeBase}/preparations/:jobId`, (req, res) => {
        try {
          const userId = requireUser(req);
          cleanupPreparationJobs();
          const job = preparationJobs.get(String(req.params.jobId || ''));
          if (!job || job.userId !== userId) {
            throw new IOSNativeSessionError(
              'Native preparation was not found',
              'IOS_NATIVE_PREPARATION_NOT_FOUND',
              404,
            );
          }
          res.setHeader('Cache-Control', 'private, no-store');
          return res.json(preparationJobResponse(job));
        } catch (error) {
          return sendError(res, error);
        }
      });
    }

    server.get(`${routeBase}/:sessionId`, (req, res) => {
      try {
        const session = readOwnedSession(req.params.sessionId, requireUser(req));
        res.setHeader('Cache-Control', 'private, no-store');
        return res.json(descriptorForSession(session));
      } catch (error) {
        return sendError(res, error);
      }
    });

    const resources = [
      ['content', 'content'],
      ['system.tar.gz', 'systemBundle'],
      ['frontend.json', 'frontendConfig'],
      ['save-ram', 'saveRAM'],
    ];
    for (const [routeName, resourceKey] of resources) {
      server.get(`${routeBase}/:sessionId/${routeName}`, (req, res) => {
        try {
          const session = readOwnedSession(req.params.sessionId, requireUser(req));
          return sendSessionFile(res, session[resourceKey]);
        } catch (error) {
          return sendError(res, error);
        }
      });
    }

    server.get(`${routeBase}/:sessionId/system-files/:index`, (req, res) => {
      try {
        const session = readOwnedSession(req.params.sessionId, requireUser(req));
        if (!/^(?:0|[1-9][0-9]{0,3})$/.test(req.params.index)) {
          throw new IOSNativeSessionError(
            'Native system resource was not found',
            'IOS_NATIVE_SYSTEM_RESOURCE_NOT_FOUND',
            404,
          );
        }
        return sendSessionFile(res, (session.systemFiles || [])[Number(req.params.index)]);
      } catch (error) {
        return sendError(res, error);
      }
    });

    server.put(`${routeBase}/:sessionId/save-ram`, async (req, res) => {
      try {
        const session = readOwnedSession(req.params.sessionId, requireUser(req));
        const resource = await writeRequestAtomically(
          req,
          session.savePaths.saveRAM,
          maxSaveRAMBytes,
        );
        syncSaveRAMToCloud(session, resource);
        session.saveRAM = resource;
        writeSession(session);
        res.setHeader('Cache-Control', 'private, no-store');
        return res.status(204).end();
      } catch (error) {
        return sendError(res, error);
      }
    });

    server.get(`${routeBase}/:sessionId/states/:slot`, (req, res) => {
      try {
        const session = readOwnedSession(req.params.sessionId, requireUser(req));
        if (!STATE_SLOT_PATTERN.test(req.params.slot)) {
          throw new IOSNativeSessionError(
            'Native save-state slot was not found',
            'IOS_NATIVE_STATE_SLOT_INVALID',
            404,
          );
        }
        const slot = Number(req.params.slot);
        return sendSessionFile(res, session.stateSlots[slot]?.resource);
      } catch (error) {
        return sendError(res, error);
      }
    });

    server.put(`${routeBase}/:sessionId/states/:slot`, async (req, res) => {
      try {
        const session = readOwnedSession(req.params.sessionId, requireUser(req));
        if (!STATE_SLOT_PATTERN.test(req.params.slot)) {
          throw new IOSNativeSessionError(
            'Native save-state slot was not found',
            'IOS_NATIVE_STATE_SLOT_INVALID',
            404,
          );
        }
        const slot = Number(req.params.slot);
        const statePath = path.join(session.savePaths.directory, `state-${slot}.bin`);
        const resource = await writeRequestAtomically(req, statePath, maxStateBytes);
        resource.filename = `state-${slot}.bin`;
        session.stateSlots[slot] = { slot, resource };
        writeSession(session);
        res.setHeader('Cache-Control', 'private, no-store');
        return res.status(204).end();
      } catch (error) {
        return sendError(res, error);
      }
    });

    server.post(`${routeBase}/:sessionId/complete`, (req, res) => {
      try {
        const session = readOwnedSession(req.params.sessionId, requireUser(req));
        removeSession(session.id);
        res.setHeader('Cache-Control', 'private, no-store');
        return res.status(204).end();
      } catch (error) {
        return sendError(res, error);
      }
    });
  }

  cleanupExpiredSessions();
  return Object.freeze({
    createSession,
    descriptorForSession,
    readOwnedSession,
    readSession,
    registerRoutes,
  });
}

function createIOSNativeSessionService(options) {
  return createNativeSessionService(options);
}

function createAndroidNativeSessionService(options) {
  return createNativeSessionService({
    ...options,
    routeBase: '/api/android-native/session',
    clientHeader: 'android-native',
    stateNamespace: 'android-native',
    validateClientCapabilities: () => {},
  });
}

module.exports = {
  IOSNativeSessionError,
  createAndroidNativeSessionService,
  createIOSNativeSessionService,
  parseCoreMap,
  safePathPart,
  sanitizeCoreOptions,
};
