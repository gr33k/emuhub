'use strict';

const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const ENTRYPOINT = 'PS3_GAME/USRDIR/EBOOT.BIN';
const DEFAULT_LIMITS = Object.freeze({
  maxEntries: 30000,
  maxFiles: 26000,
  maxDepth: 20,
  maxPathBytes: 1024,
  maxManifestBytes: 4 * 1024 * 1024,
  maxScanMs: 15000,
  cacheTtlMs: 60000,
  maxCachedGames: 8,
});

class Ps3ManifestError extends Error {
  constructor(message, code, statusCode) {
    super(message);
    this.name = 'Ps3ManifestError';
    this.code = code;
    this.statusCode = statusCode;
  }
}

function isSafeCatalogKey(key) {
  return typeof key === 'string' && key.length > 0 && Buffer.byteLength(key) <= 255
    && key !== '.' && key !== '..' && !key.startsWith('.')
    && !/[\\/\0-\x1f\x7f]/.test(key);
}

function isBackupArtifact(name) {
  return name.startsWith('.') || /^(thumbs\.db|desktop\.ini)$/i.test(name)
    || /(?:[._-]EMUHUB_BACKUP(?:[._-]|$)|\.(?:bak|tmp)$)/i.test(name);
}

function fileEtag(stat) {
  // Express static uses Date#getTime() from the file stat, which rounds a
  // fractional filesystem millisecond. Match it exactly for VFS identity.
  return `W/"${stat.size.toString(16)}-${stat.mtime.getTime().toString(16)}"`;
}

function ipv4Number(value) {
  const ip = String(value || '').replace(/^::ffff:/, '');
  const parts = ip.split('.');
  if (parts.length !== 4 || parts.some((part) => !/^\d{1,3}$/.test(part) || Number(part) > 255)) return null;
  return parts.reduce((result, part) => ((result << 8) | Number(part)) >>> 0, 0);
}

function isDirectLanRequest(req, cidr, expectedHost) {
  if (!cidr || !expectedHost) return false;
  const [network, widthText] = String(cidr).split('/');
  const networkValue = ipv4Number(network);
  const peerValue = ipv4Number(req.socket?.remoteAddress);
  const width = Number(widthText);
  if (networkValue === null || peerValue === null || !Number.isInteger(width) || width < 8 || width > 32) return false;
  const mask = width === 32 ? 0xffffffff : (0xffffffff << (32 - width)) >>> 0;
  if ((networkValue & mask) !== (peerValue & mask)) return false;
  const headers = req.headers || {};
  if (headers.forwarded || headers['x-forwarded-for'] || headers['x-real-ip'] || headers['x-forwarded-host']) return false;
  return !headers.host || headers.host === expectedHost;
}

function createPs3ManifestService({ romsDir, configDir, gamesDir = path.join(romsDir, 'ps3', 'GAMES'), limits: overrides = {} }) {
  const limits = { ...DEFAULT_LIMITS, ...overrides };
  const cache = new Map();
  const inFlight = new Map();

  async function isCataloged(key) {
    let config;
    try {
      config = JSON.parse(await fs.promises.readFile(path.join(configDir, 'ps3.json'), 'utf8'));
    } catch {
      throw new Ps3ManifestError('PS3 catalog is unavailable', 'PS3_CATALOG_UNAVAILABLE', 503);
    }
    const source = `GAMES/${key}/${ENTRYPOINT}`;
    return Object.values(config.items || {}).some((item) => item?.source_file === source);
  }

  async function scan(key) {
    const gamesRoot = gamesDir;
    const gameRoot = path.join(gamesRoot, key);
    let rootStat;
    let resolvedGamesRoot;
    let resolvedGameRoot;
    try {
      [rootStat, resolvedGamesRoot, resolvedGameRoot] = await Promise.all([
        fs.promises.lstat(gameRoot),
        fs.promises.realpath(gamesRoot),
        fs.promises.realpath(gameRoot),
      ]);
    } catch {
      throw new Ps3ManifestError('PS3 game folder is unavailable', 'PS3_FOLDER_MISSING', 404);
    }
    if (!rootStat.isDirectory() || rootStat.isSymbolicLink()
      || path.dirname(resolvedGameRoot) !== resolvedGamesRoot) {
      throw new Ps3ManifestError('PS3 game folder is unsafe', 'PS3_FOLDER_UNSAFE', 409);
    }

    const startedAt = Date.now();
    const files = [];
    const seenPaths = new Set();
    let entries = 0;
    let manifestBytes = 0;

    async function walk(relativeDir, depth) {
      if (depth > limits.maxDepth) {
        throw new Ps3ManifestError('PS3 game tree is too deep', 'PS3_MANIFEST_TOO_DEEP', 413);
      }
      const dir = await fs.promises.opendir(path.join(gameRoot, relativeDir));
      for await (const entry of dir) {
        entries += 1;
        if (entries > limits.maxEntries || Date.now() - startedAt > limits.maxScanMs) {
          throw new Ps3ManifestError('PS3 game tree exceeds scan limits', 'PS3_MANIFEST_LIMIT', 413);
        }
        const name = entry.name;
        if (isBackupArtifact(name)) continue;
        if (!name || name === '.' || name === '..' || /[\\/\0-\x1f\x7f]/.test(name)) {
          throw new Ps3ManifestError('PS3 game tree has an unsafe name', 'PS3_FILE_UNSAFE', 409);
        }
        if (!relativeDir && name !== 'PS3_GAME' && name !== 'PS3_DISC.SFB') continue;
        const relativePath = relativeDir ? `${relativeDir}/${name}` : name;
        if (Buffer.byteLength(relativePath) > limits.maxPathBytes) {
          throw new Ps3ManifestError('PS3 game path is too long', 'PS3_PATH_TOO_LONG', 413);
        }
        const stat = await fs.promises.lstat(path.join(gameRoot, relativePath));
        if (stat.isSymbolicLink()) {
          throw new Ps3ManifestError('PS3 game tree contains a symlink', 'PS3_SYMLINK_UNSUPPORTED', 409);
        }
        if (stat.isDirectory()) {
          await walk(relativePath, depth + 1);
          continue;
        }
        if (!stat.isFile() || !Number.isSafeInteger(stat.size)) {
          throw new Ps3ManifestError('PS3 game tree contains an unsupported entry', 'PS3_FILE_UNSAFE', 409);
        }
        const identity = relativePath.normalize('NFC');
        if (seenPaths.has(identity)) {
          throw new Ps3ManifestError('PS3 game tree has duplicate paths', 'PS3_DUPLICATE_PATH', 409);
        }
        seenPaths.add(identity);
        manifestBytes += Buffer.byteLength(relativePath) + 96;
        files.push({ path: relativePath, size: stat.size, etag: fileEtag(stat) });
        if (files.length > limits.maxFiles || manifestBytes > limits.maxManifestBytes) {
          throw new Ps3ManifestError('PS3 manifest is too large', 'PS3_MANIFEST_LIMIT', 413);
        }
      }
    }

    await walk('', 0);
    if (!files.some((file) => file.path === ENTRYPOINT)) {
      throw new Ps3ManifestError('PS3 game has no boot file', 'PS3_BOOT_FILE_MISSING', 409);
    }
    files.sort((a, b) => a.path < b.path ? -1 : a.path > b.path ? 1 : 0);
    const hash = crypto.createHash('sha256');
    for (const file of files) hash.update(`${file.path}\0${file.size}\0${file.etag}\n`);
    return { version: 1, key, revision: hash.digest('hex'), entrypoint: ENTRYPOINT, files };
  }

  async function get(key) {
    if (!isSafeCatalogKey(key)) {
      throw new Ps3ManifestError('Invalid PS3 catalog key', 'PS3_KEY_INVALID', 400);
    }
    if (!(await isCataloged(key))) {
      throw new Ps3ManifestError('PS3 game is not in the catalog', 'PS3_GAME_NOT_FOUND', 404);
    }
    const cached = cache.get(key);
    if (cached && cached.expiresAt > Date.now()) return cached.manifest;
    if (inFlight.has(key)) return inFlight.get(key);
    const pending = scan(key).then((manifest) => {
      cache.delete(key);
      cache.set(key, { manifest, expiresAt: Date.now() + limits.cacheTtlMs });
      if (cache.size > limits.maxCachedGames) cache.delete(cache.keys().next().value);
      return manifest;
    }).finally(() => inFlight.delete(key));
    inFlight.set(key, pending);
    return pending;
  }

  return { get };
}

module.exports = { DEFAULT_LIMITS, createPs3ManifestService, Ps3ManifestError, fileEtag, isSafeCatalogKey, isDirectLanRequest };
