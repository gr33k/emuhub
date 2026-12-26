const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const DEFAULT_MAX_SNES_ROM_BYTES = 64 * 1024 * 1024;
const DEFAULT_HASH_CACHE_LIMIT = 2048;
const SNES_ROM_EXTENSIONS = new Set(['.sfc', '.smc', '.fig', '.swc', '.bs', '.bin']);
const MEGA_DRIVE_ROM_EXTENSIONS = new Set(['.md', '.gen', '.bin', '.smd']);
const NES_ROM_EXTENSIONS = new Set(['.nes', '.unif', '.unf']);

class RetroAchievementsGameHashError extends Error {
  constructor(message = 'This SNES file cannot be hashed safely for RetroAchievements') {
    super(message);
    this.name = 'RetroAchievementsGameHashError';
    this.code = 'RA_GAME_HASH_UNAVAILABLE';
  }
}

class RetroAchievementsGameHashResolver {
  constructor({
    romRoot,
    maxSnesRomBytes = DEFAULT_MAX_SNES_ROM_BYTES,
    cacheLimit = DEFAULT_HASH_CACHE_LIMIT,
  } = {}) {
    if (typeof romRoot !== 'string' || !romRoot.trim()) throw new TypeError('romRoot is required');
    this.romRoot = path.resolve(romRoot);
    this.maxSnesRomBytes = Number.isSafeInteger(maxSnesRomBytes) && maxSnesRomBytes > 0
      ? maxSnesRomBytes
      : DEFAULT_MAX_SNES_ROM_BYTES;
    this.cacheLimit = Number.isSafeInteger(cacheLimit) && cacheLimit > 0
      ? cacheLimit
      : DEFAULT_HASH_CACHE_LIMIT;
    this.cache = new Map();
  }

  hashSnesFile(sourceFile) {
    const relativePath = String(sourceFile || '').trim();
    if (!relativePath || !SNES_ROM_EXTENSIONS.has(path.extname(relativePath).toLowerCase())) {
      throw new RetroAchievementsGameHashError();
    }
    const sourcePath = path.resolve(path.join(this.romRoot, relativePath));
    if (!sourcePath.startsWith(`${this.romRoot}${path.sep}`)) {
      throw new RetroAchievementsGameHashError();
    }

    let descriptor;
    try {
      const rootRealPath = fs.realpathSync(this.romRoot);
      const sourceLstat = fs.lstatSync(sourcePath);
      const sourceRealPath = fs.realpathSync(sourcePath);
      if (!sourceLstat.isFile() || sourceLstat.isSymbolicLink()
          || !sourceRealPath.startsWith(`${rootRealPath}${path.sep}`)) {
        throw new RetroAchievementsGameHashError();
      }
      descriptor = fs.openSync(sourcePath, fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW || 0));
      const stats = fs.fstatSync(descriptor);
      if (!stats.isFile() || stats.size < 1 || stats.size > this.maxSnesRomBytes) {
        throw new RetroAchievementsGameHashError();
      }
      const fingerprint = `${sourceRealPath}:${stats.dev}:${stats.ino}:${stats.size}:${stats.mtimeMs}`;
      const cached = this.cache.get(fingerprint);
      if (cached) return cached;

      // Pinned rcheevos rc_hash_snes behavior: hash the whole file, except for
      // a 512-byte copier header when the remaining data aligns to 0x2000.
      const digest = crypto.createHash('md5');
      const chunk = Buffer.allocUnsafe(1024 * 1024);
      let position = stats.size % 0x2000 === 512 ? 512 : 0;
      while (position < stats.size) {
        const bytesRead = fs.readSync(
          descriptor,
          chunk,
          0,
          Math.min(chunk.length, stats.size - position),
          position,
        );
        if (bytesRead < 1) throw new RetroAchievementsGameHashError();
        digest.update(chunk.subarray(0, bytesRead));
        position += bytesRead;
      }
      const gameHash = digest.digest('hex');
      while (this.cache.size >= this.cacheLimit) {
        this.cache.delete(this.cache.keys().next().value);
      }
      this.cache.set(fingerprint, gameHash);
      return gameHash;
    } catch (error) {
      if (error instanceof RetroAchievementsGameHashError) throw error;
      throw new RetroAchievementsGameHashError();
    } finally {
      if (descriptor !== undefined) fs.closeSync(descriptor);
    }
  }

  hashMegaDriveFile(sourceFile) {
    return this.hashWholeFile(sourceFile, {
      extensions: MEGA_DRIVE_ROM_EXTENSIONS,
      cachePrefix: 'md',
      label: 'Genesis',
    });
  }

  hashNesFile(sourceFile) {
    const relativePath = String(sourceFile || '').trim();
    if (!relativePath || !NES_ROM_EXTENSIONS.has(path.extname(relativePath).toLowerCase())) {
      throw new RetroAchievementsGameHashError('This NES cartridge cannot be hashed safely for RetroAchievements');
    }
    const sourcePath = path.resolve(path.join(this.romRoot, relativePath));
    if (!sourcePath.startsWith(`${this.romRoot}${path.sep}`)) {
      throw new RetroAchievementsGameHashError('This NES cartridge cannot be hashed safely for RetroAchievements');
    }

    let descriptor;
    try {
      const rootRealPath = fs.realpathSync(this.romRoot);
      const sourceLstat = fs.lstatSync(sourcePath);
      const sourceRealPath = fs.realpathSync(sourcePath);
      if (!sourceLstat.isFile() || sourceLstat.isSymbolicLink()
          || !sourceRealPath.startsWith(`${rootRealPath}${path.sep}`)) {
        throw new RetroAchievementsGameHashError('This NES cartridge cannot be hashed safely for RetroAchievements');
      }
      descriptor = fs.openSync(sourcePath, fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW || 0));
      const stats = fs.fstatSync(descriptor);
      if (!stats.isFile() || stats.size < 1 || stats.size > this.maxSnesRomBytes) {
        throw new RetroAchievementsGameHashError('This NES cartridge cannot be hashed safely for RetroAchievements');
      }
      const fingerprint = `nes:${sourceRealPath}:${stats.dev}:${stats.ino}:${stats.size}:${stats.mtimeMs}`;
      const cached = this.cache.get(fingerprint);
      if (cached) return cached;

      // Pinned rcheevos rc_hash_nes behavior: remove the 16-byte iNES/FDS
      // header when its magic is present; otherwise hash the complete file.
      const header = Buffer.alloc(4);
      const headerBytes = fs.readSync(descriptor, header, 0, header.length, 0);
      const hasContainerHeader = headerBytes === 4
        && ((header[0] === 0x4e && header[1] === 0x45 && header[2] === 0x53 && header[3] === 0x1a)
          || (header[0] === 0x46 && header[1] === 0x44 && header[2] === 0x53 && header[3] === 0x1a));
      let position = hasContainerHeader ? 16 : 0;
      if (position >= stats.size) {
        throw new RetroAchievementsGameHashError('This NES cartridge cannot be hashed safely for RetroAchievements');
      }
      const digest = crypto.createHash('md5');
      const chunk = Buffer.allocUnsafe(1024 * 1024);
      while (position < stats.size) {
        const bytesRead = fs.readSync(descriptor, chunk, 0, Math.min(chunk.length, stats.size - position), position);
        if (bytesRead < 1) throw new RetroAchievementsGameHashError();
        digest.update(chunk.subarray(0, bytesRead));
        position += bytesRead;
      }
      const gameHash = digest.digest('hex');
      while (this.cache.size >= this.cacheLimit) this.cache.delete(this.cache.keys().next().value);
      this.cache.set(fingerprint, gameHash);
      return gameHash;
    } catch (error) {
      if (error instanceof RetroAchievementsGameHashError) throw error;
      throw new RetroAchievementsGameHashError('This NES cartridge cannot be hashed safely for RetroAchievements');
    } finally {
      if (descriptor !== undefined) fs.closeSync(descriptor);
    }
  }

  hashWholeFile(sourceFile, {
    extensions,
    cachePrefix = 'whole',
    label = 'game',
  } = {}) {
    const relativePath = String(sourceFile || '').trim();
    if (!(extensions instanceof Set) || !relativePath || !extensions.has(path.extname(relativePath).toLowerCase())) {
      throw new RetroAchievementsGameHashError(`This ${label} file cannot be hashed safely for RetroAchievements`);
    }
    const sourcePath = path.resolve(path.join(this.romRoot, relativePath));
    if (!sourcePath.startsWith(`${this.romRoot}${path.sep}`)) throw new RetroAchievementsGameHashError();

    let descriptor;
    try {
      const rootRealPath = fs.realpathSync(this.romRoot);
      const sourceLstat = fs.lstatSync(sourcePath);
      const sourceRealPath = fs.realpathSync(sourcePath);
      if (!sourceLstat.isFile() || sourceLstat.isSymbolicLink() || !sourceRealPath.startsWith(`${rootRealPath}${path.sep}`)) {
        throw new RetroAchievementsGameHashError();
      }
      descriptor = fs.openSync(sourcePath, fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW || 0));
      const stats = fs.fstatSync(descriptor);
      if (!stats.isFile() || stats.size < 1 || stats.size > this.maxSnesRomBytes) throw new RetroAchievementsGameHashError();
      const fingerprint = `${cachePrefix}:${sourceRealPath}:${stats.dev}:${stats.ino}:${stats.size}:${stats.mtimeMs}`;
      const cached = this.cache.get(fingerprint);
      if (cached) return cached;
      const digest = crypto.createHash('md5');
      const chunk = Buffer.allocUnsafe(1024 * 1024);
      let position = 0;
      while (position < stats.size) {
        const bytesRead = fs.readSync(descriptor, chunk, 0, Math.min(chunk.length, stats.size - position), position);
        if (bytesRead < 1) throw new RetroAchievementsGameHashError();
        digest.update(chunk.subarray(0, bytesRead));
        position += bytesRead;
      }
      const gameHash = digest.digest('hex');
      while (this.cache.size >= this.cacheLimit) this.cache.delete(this.cache.keys().next().value);
      this.cache.set(fingerprint, gameHash);
      return gameHash;
    } catch (error) {
      if (error instanceof RetroAchievementsGameHashError) throw error;
      throw new RetroAchievementsGameHashError();
    } finally {
      if (descriptor !== undefined) fs.closeSync(descriptor);
    }
  }
}

module.exports = {
  DEFAULT_HASH_CACHE_LIMIT,
  DEFAULT_MAX_SNES_ROM_BYTES,
  MEGA_DRIVE_ROM_EXTENSIONS,
  NES_ROM_EXTENSIONS,
  RetroAchievementsGameHashError,
  RetroAchievementsGameHashResolver,
  SNES_ROM_EXTENSIONS,
};
