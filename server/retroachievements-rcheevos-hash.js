const childProcess = require('child_process');
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const util = require('util');
const zlib = require('zlib');

const execFile = util.promisify(childProcess.execFile);
const DEFAULT_HASH_BINARY = '/usr/local/bin/emuhub-rcheevos-hash';
const DEFAULT_CHDMAN_BINARY = 'chdman';
const DEFAULT_MAX_CONTENT_BYTES = 192 * 1024 * 1024;
const HARD_MAX_CONTENT_BYTES = 2 * 1024 * 1024 * 1024;
const MAX_CHD_TRACK_INPUT_BYTES = 128 * 1024 * 1024;
const MAX_CSO_HEADER_BYTES = 4096;
const MAX_CSO_BLOCK_BYTES = 64 * 1024;
const DEFAULT_CACHE_LIMIT = 2048;
const MAX_PERSISTENT_CACHE_BYTES = 512 * 1024;
const ARCHIVE_EXTENSIONS = new Set(['.zip', '.7z', '.rar']);
const DISC_DESCRIPTOR_EXTENSIONS = new Set(['.cue', '.ccd', '.toc', '.m3u']);
const DISC_TRACK_EXTENSIONS = new Set(['.bin', '.img', '.iso', '.wav', '.ogg', '.ape', '.flac', '.mp3']);
const HASH_PATTERN = /^[0-9a-f]{32}$/;

class RetroAchievementsRcheevosHashError extends Error {
  constructor(message = 'This game cannot be hashed safely for RetroAchievements') {
    super(message);
    this.name = 'RetroAchievementsRcheevosHashError';
    this.code = 'RA_GAME_HASH_UNAVAILABLE';
  }
}

function parseArchiveListing(stdout) {
  const entries = [];
  let current = {};
  const flush = () => {
    if (current.Path && current.Folder === '-' && Number.isSafeInteger(current.Size) && current.Size > 0) {
      entries.push(current);
    }
    current = {};
  };
  for (const line of String(stdout || '').split(/\r?\n/)) {
    if (!line.trim()) {
      flush();
      continue;
    }
    const match = /^([^=]+?) = (.*)$/.exec(line);
    if (!match) continue;
    const key = match[1].trim();
    const value = match[2];
    if (key === 'Path') current.Path = value;
    else if (key === 'Folder') current.Folder = value;
    else if (key === 'Size') {
      const parsed = Number(value);
      current.Size = Number.isSafeInteger(parsed) ? parsed : -1;
    }
  }
  flush();
  return entries;
}

function normalizeExtensions(values) {
  return new Set((Array.isArray(values) ? values : [])
    .map((value) => `.${String(value || '').trim().replace(/^\./, '').toLowerCase()}`)
    .filter((value) => value.length > 1));
}

function naturalArchiveMemberCompare(left, right) {
  return String(left?.Path || '').localeCompare(String(right?.Path || ''), undefined, {
    numeric: true,
    sensitivity: 'base',
  });
}

class RetroAchievementsRcheevosHashResolver {
  constructor({
    romsDir,
    binaryPath = process.env.EMUHUB_RCHEEVOS_HASH_BIN || DEFAULT_HASH_BINARY,
    sevenZipPath = process.env.SEVEN_ZIP_BIN || '7z',
    unarPath = process.env.UNAR_BIN || 'unar',
    chdmanPath = process.env.CHDMAN_BIN || DEFAULT_CHDMAN_BINARY,
    maxContentBytes = DEFAULT_MAX_CONTENT_BYTES,
    cacheLimit = DEFAULT_CACHE_LIMIT,
    dreamcastCacheFile = '',
    psxCacheFile = '',
  } = {}) {
    if (typeof romsDir !== 'string' || !romsDir.trim()) throw new TypeError('romsDir is required');
    this.romsDir = path.resolve(romsDir);
    this.binaryPath = binaryPath;
    this.sevenZipPath = sevenZipPath;
    this.unarPath = unarPath;
    this.chdmanPath = chdmanPath;
    this.maxContentBytes = maxContentBytes;
    this.cacheLimit = cacheLimit;
    this.cache = new Map();
    this.dreamcastCacheFile = dreamcastCacheFile ? path.resolve(dreamcastCacheFile) : '';
    this.psxCacheFile = psxCacheFile ? path.resolve(psxCacheFile) : '';
    try {
      const hashBinaryFingerprint = this.dreamcastCacheFile || this.psxCacheFile
        ? crypto.createHash('sha256').update(fs.readFileSync(this.binaryPath)).digest('hex')
        : '';
      this.dreamcastHashBinaryFingerprint = this.dreamcastCacheFile ? hashBinaryFingerprint : '';
      this.psxHashBinaryFingerprint = this.psxCacheFile ? hashBinaryFingerprint : '';
    } catch {
      this.dreamcastHashBinaryFingerprint = '';
      this.psxHashBinaryFingerprint = '';
    }
    this.dreamcastCache = this.loadDreamcastCache();
    this.dreamcastCacheWrite = Promise.resolve();
    this.psxCache = this.loadPSXCache();
    this.psxCacheWrite = Promise.resolve();
  }

  loadDreamcastCache() {
    if (!this.dreamcastCacheFile) return new Map();
    try {
      const stats = fs.lstatSync(this.dreamcastCacheFile);
      if (!stats.isFile() || stats.isSymbolicLink() || stats.size > MAX_PERSISTENT_CACHE_BYTES) {
        return new Map();
      }
      const data = JSON.parse(fs.readFileSync(this.dreamcastCacheFile, 'utf8'));
      if (data?.version !== 1 || !Array.isArray(data.entries)) return new Map();
      return new Map(data.entries.slice(-this.cacheLimit).filter((entry) =>
        Array.isArray(entry) && entry.length === 2
        && /^[0-9a-f]{64}$/.test(entry[0]) && HASH_PATTERN.test(entry[1])
      ));
    } catch {
      return new Map();
    }
  }

  async persistDreamcastCache() {
    if (!this.dreamcastCacheFile) return;
    this.dreamcastCacheWrite = this.dreamcastCacheWrite.catch(() => {}).then(async () => {
      const temporary = `${this.dreamcastCacheFile}.${process.pid}.${crypto.randomUUID()}.tmp`;
      try {
        const data = JSON.stringify({ version: 1, entries: [...this.dreamcastCache] });
        await fs.promises.writeFile(temporary, data, { flag: 'wx', mode: 0o600 });
        await fs.promises.rename(temporary, this.dreamcastCacheFile);
      } catch {
        await fs.promises.rm(temporary, { force: true }).catch(() => {});
      }
    });
    await this.dreamcastCacheWrite;
  }

  loadPSXCache() {
    if (!this.psxCacheFile) return new Map();
    try {
      const stats = fs.lstatSync(this.psxCacheFile);
      if (!stats.isFile() || stats.isSymbolicLink() || stats.size > MAX_PERSISTENT_CACHE_BYTES) {
        return new Map();
      }
      const data = JSON.parse(fs.readFileSync(this.psxCacheFile, 'utf8'));
      if (data?.version !== 1 || !Array.isArray(data.entries)) return new Map();
      return new Map(data.entries.slice(-this.cacheLimit).filter((entry) =>
        Array.isArray(entry) && entry.length === 2
        && /^[0-9a-f]{64}$/.test(entry[0]) && HASH_PATTERN.test(entry[1])
      ));
    } catch {
      return new Map();
    }
  }

  async persistPSXCache() {
    if (!this.psxCacheFile) return;
    this.psxCacheWrite = this.psxCacheWrite.catch(() => {}).then(async () => {
      const temporary = `${this.psxCacheFile}.${process.pid}.${crypto.randomUUID()}.tmp`;
      try {
        const data = JSON.stringify({ version: 1, entries: [...this.psxCache] });
        await fs.promises.writeFile(temporary, data, { flag: 'wx', mode: 0o600 });
        await fs.promises.rename(temporary, this.psxCacheFile);
      } catch {
        await fs.promises.rm(temporary, { force: true }).catch(() => {});
      }
    });
    await this.psxCacheWrite;
  }

  async hashGame({
    systemId,
    sourceFile,
    consoleId,
    contentExtensions = [],
    maxContentBytes = this.maxContentBytes,
    archiveMemberStrategy = 'single',
    contentTransform = '',
  } = {}) {
    const system = String(systemId || '').trim();
    const relativePath = String(sourceFile || '').trim();
    const numericConsoleId = Number(consoleId);
    const effectiveMaxContentBytes = Number(maxContentBytes);
    if (!/^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/.test(system)
        || !relativePath || path.isAbsolute(relativePath)
        || !Number.isSafeInteger(numericConsoleId) || numericConsoleId < 1
        || !Number.isSafeInteger(effectiveMaxContentBytes)
        || effectiveMaxContentBytes < 1
        || effectiveMaxContentBytes > HARD_MAX_CONTENT_BYTES
        || !['single', 'first-natural', 'disc-set'].includes(archiveMemberStrategy)
        || !['', 'arcade-filename', 'dreamcast-chd', 'neocd-chd-track1', 'optical-chd', 'psp-cso'].includes(contentTransform)) {
      throw new RetroAchievementsRcheevosHashError();
    }

    const root = path.resolve(path.join(this.romsDir, system));
    const sourcePath = path.resolve(path.join(root, relativePath));
    if (!sourcePath.startsWith(`${root}${path.sep}`)) throw new RetroAchievementsRcheevosHashError();

    let stats;
    let rootRealPath;
    let sourceRealPath;
    try {
      rootRealPath = fs.realpathSync(root);
      const sourceLstat = fs.lstatSync(sourcePath);
      sourceRealPath = fs.realpathSync(sourcePath);
      stats = fs.statSync(sourceRealPath);
      if (!sourceLstat.isFile() || sourceLstat.isSymbolicLink() || !stats.isFile()
          || !sourceRealPath.startsWith(`${rootRealPath}${path.sep}`)
          || stats.size < 1 || stats.size > effectiveMaxContentBytes) {
        throw new RetroAchievementsRcheevosHashError();
      }
    } catch (error) {
      if (error instanceof RetroAchievementsRcheevosHashError) throw error;
      throw new RetroAchievementsRcheevosHashError();
    }

    const psxChd = system === 'psx' && contentTransform === 'optical-chd'
      && path.extname(sourceRealPath).toLowerCase() === '.chd';
    const fingerprint = `${numericConsoleId}:${archiveMemberStrategy}:${contentTransform}:${effectiveMaxContentBytes}:${sourceRealPath}:${stats.dev}:${stats.ino}:${stats.size}:${stats.mtimeMs}:${contentTransform === 'dreamcast-chd' || psxChd ? stats.ctimeMs : ''}`;
    const cached = this.cache.get(fingerprint);
    if (cached) return cached;
    const persistentCache = psxChd ? this.psxCache : this.dreamcastCache;
    const hashBinaryFingerprint = psxChd ? this.psxHashBinaryFingerprint : this.dreamcastHashBinaryFingerprint;
    const persistentKey = hashBinaryFingerprint && (psxChd || contentTransform === 'dreamcast-chd')
      ? crypto.createHash('sha256').update(`${hashBinaryFingerprint}:${fingerprint}`).digest('hex')
      : '';
    const persisted = persistentKey && persistentCache.get(persistentKey);
    if (persisted) {
      while (this.cache.size >= this.cacheLimit) this.cache.delete(this.cache.keys().next().value);
      this.cache.set(fingerprint, persisted);
      return persisted;
    }

    let hashPath = sourceRealPath;
    let tempRoot = '';
    try {
      if (contentTransform === 'arcade-filename') {
        if (!/\.zip$/i.test(sourceRealPath)) throw new RetroAchievementsRcheevosHashError();
      } else if (ARCHIVE_EXTENSIONS.has(path.extname(sourceRealPath).toLowerCase())) {
        if (contentTransform) throw new RetroAchievementsRcheevosHashError();
        const allowed = normalizeExtensions(contentExtensions);
        if (allowed.size < 1) throw new RetroAchievementsRcheevosHashError();
        const { stdout } = await execFile(this.sevenZipPath, ['l', '-slt', '-ba', sourceRealPath], {
          encoding: 'utf8',
          maxBuffer: 1024 * 1024,
          timeout: 15_000,
          windowsHide: true,
        });
        const listedEntries = parseArchiveListing(stdout);
        const candidates = listedEntries.filter((entry) => {
          const extension = path.extname(entry.Path).toLowerCase();
          return allowed.has(extension)
            && entry.Size <= effectiveMaxContentBytes
            && (archiveMemberStrategy !== 'disc-set' || DISC_DESCRIPTOR_EXTENSIONS.has(extension));
        }).sort(naturalArchiveMemberCompare);
        if (
          candidates.length < 1
          || (archiveMemberStrategy === 'single' && candidates.length !== 1)
        ) {
          throw new RetroAchievementsRcheevosHashError();
        }
        const selectedCandidate = candidates[0];

        tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'emuhub-ra-hash-'));
        if (archiveMemberStrategy === 'disc-set') {
          hashPath = await this.extractArchiveDiscSet(
            sourceRealPath,
            listedEntries,
            selectedCandidate,
            tempRoot,
            effectiveMaxContentBytes,
          );
        } else {
          const extension = path.extname(selectedCandidate.Path).toLowerCase();
          hashPath = path.join(tempRoot, `content${extension}`);
          try {
            await this.extractArchiveMember(sourceRealPath, selectedCandidate, hashPath);
          } catch (error) {
            if (path.extname(sourceRealPath).toLowerCase() !== '.rar') throw error;
            fs.rmSync(hashPath, { force: true });
            hashPath = await this.extractArchiveMemberWithUnar(
              sourceRealPath,
              selectedCandidate,
              tempRoot,
            );
          }
        }
      } else if (contentTransform === 'neocd-chd-track1'
          && path.extname(sourceRealPath).toLowerCase() === '.chd') {
        tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'emuhub-ra-hash-'));
        hashPath = await this.prepareNeoCdChdTrack(sourceRealPath, tempRoot);
      } else if (contentTransform === 'dreamcast-chd'
          && path.extname(sourceRealPath).toLowerCase() === '.chd') {
        tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'emuhub-ra-hash-'));
        hashPath = await this.prepareDreamcastChd(sourceRealPath, tempRoot, effectiveMaxContentBytes);
      } else if (contentTransform === 'optical-chd'
          && path.extname(sourceRealPath).toLowerCase() === '.chd') {
        tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'emuhub-ra-hash-'));
        hashPath = await this.prepareOpticalChd(sourceRealPath, tempRoot, effectiveMaxContentBytes);
      } else if (contentTransform === 'psp-cso'
          && path.extname(sourceRealPath).toLowerCase() === '.cso') {
        tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'emuhub-ra-hash-'));
        hashPath = this.preparePspCso(sourceRealPath, tempRoot, effectiveMaxContentBytes);
      }

      const { stdout } = await execFile(this.binaryPath, [String(numericConsoleId), hashPath], {
        encoding: 'utf8',
        maxBuffer: 16 * 1024,
        timeout: 30_000,
        windowsHide: true,
      });
      const hash = String(stdout || '').trim().toLowerCase();
      if (!HASH_PATTERN.test(hash)) throw new RetroAchievementsRcheevosHashError();
      while (this.cache.size >= this.cacheLimit) this.cache.delete(this.cache.keys().next().value);
      this.cache.set(fingerprint, hash);
      if (persistentKey) {
        persistentCache.delete(persistentKey);
        persistentCache.set(persistentKey, hash);
        while (persistentCache.size > this.cacheLimit) {
          persistentCache.delete(persistentCache.keys().next().value);
        }
        if (psxChd) await this.persistPSXCache();
        else await this.persistDreamcastCache();
      }
      return hash;
    } catch (error) {
      if (error instanceof RetroAchievementsRcheevosHashError) throw error;
      throw new RetroAchievementsRcheevosHashError();
    } finally {
      if (tempRoot) fs.rmSync(tempRoot, { recursive: true, force: true });
    }
  }

  extractArchiveMember(archivePath, entry, destinationPath) {
    return new Promise((resolve, reject) => {
      const output = fs.createWriteStream(destinationPath, { flags: 'wx', mode: 0o600 });
      const child = childProcess.spawn(this.sevenZipPath, ['x', '-so', archivePath, entry.Path], {
        stdio: ['ignore', 'pipe', 'pipe'],
        windowsHide: true,
      });
      let stderr = '';
      let settled = false;
      const finish = (error) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        if (error) reject(error);
        else resolve();
      };
      const timer = setTimeout(() => {
        child.kill('SIGKILL');
        finish(new RetroAchievementsRcheevosHashError());
      }, 30_000);
      child.stderr.on('data', (chunk) => {
        if (stderr.length < 4096) stderr += chunk.toString('utf8');
      });
      child.on('error', finish);
      output.on('error', (error) => {
        child.kill('SIGKILL');
        finish(error);
      });
      child.stdout.pipe(output);
      child.on('close', (code) => {
        output.end(() => {
          try {
            const size = fs.statSync(destinationPath).size;
            if (code !== 0 || size !== entry.Size) {
              finish(new RetroAchievementsRcheevosHashError(stderr.trim() || undefined));
            } else {
              finish();
            }
          } catch (error) {
            finish(error);
          }
        });
      });
    });
  }

  async extractArchiveMemberWithUnar(archivePath, entry, destinationRoot) {
    const memberPath = String(entry?.Path || '');
    if (
      !memberPath
      || memberPath.includes('\0')
      || memberPath.includes('\\')
      || memberPath.startsWith('/')
      || path.posix.normalize(memberPath) !== memberPath
      || memberPath === '..'
      || memberPath.startsWith('../')
      || memberPath.split('/').some((segment) => !segment || segment.startsWith('-'))
    ) {
      throw new RetroAchievementsRcheevosHashError();
    }
    await execFile(this.unarPath, [
      '-q',
      '-f',
      '-D',
      '-o',
      destinationRoot,
      archivePath,
      memberPath,
    ], {
      encoding: 'utf8',
      maxBuffer: 1024 * 1024,
      timeout: 90_000,
      windowsHide: true,
    });
    const destinationRealRoot = fs.realpathSync(destinationRoot);
    const extractedPath = path.resolve(destinationRoot, memberPath);
    const extractedLstat = fs.lstatSync(extractedPath);
    const extractedRealPath = fs.realpathSync(extractedPath);
    const extractedStats = fs.statSync(extractedRealPath);
    if (
      !extractedLstat.isFile()
      || extractedLstat.isSymbolicLink()
      || !extractedStats.isFile()
      || extractedStats.size !== entry.Size
      || !extractedRealPath.startsWith(`${destinationRealRoot}${path.sep}`)
    ) {
      throw new RetroAchievementsRcheevosHashError();
    }
    return extractedRealPath;
  }

  async extractArchiveDiscSet(archivePath, entries, descriptor, destinationRoot, maxContentBytes) {
    const normalizeArchivePath = (value) => {
      const raw = String(value || '');
      if (!raw || raw.includes('\0') || raw.includes('\\') || raw.startsWith('/')) {
        throw new RetroAchievementsRcheevosHashError();
      }
      const normalized = path.posix.normalize(raw);
      if (
        normalized === '.'
        || normalized === '..'
        || normalized.startsWith('../')
        || normalized !== raw
        || normalized.split('/').some((segment) => segment.startsWith('-'))
      ) {
        throw new RetroAchievementsRcheevosHashError();
      }
      return normalized;
    };
    const descriptorPath = normalizeArchivePath(descriptor.Path);
    const descriptorDirectory = path.posix.dirname(descriptorPath);
    const sameDirectoryPrefix = descriptorDirectory === '.' ? '' : `${descriptorDirectory}/`;
    const selectedEntries = entries.filter((entry) => {
      const memberPath = normalizeArchivePath(entry.Path);
      if (path.posix.dirname(memberPath) !== descriptorDirectory) return false;
      const extension = path.posix.extname(memberPath).toLowerCase();
      return memberPath === descriptorPath || DISC_TRACK_EXTENSIONS.has(extension);
    });
    if (!selectedEntries.some((entry) => entry.Path === descriptorPath)) {
      throw new RetroAchievementsRcheevosHashError();
    }
    const totalBytes = selectedEntries.reduce((sum, entry) => sum + entry.Size, 0);
    if (!Number.isSafeInteger(totalBytes) || totalBytes < 1 || totalBytes > maxContentBytes) {
      throw new RetroAchievementsRcheevosHashError();
    }

    const selectedPaths = selectedEntries.map((entry) => entry.Path);
    try {
      await execFile(this.sevenZipPath, [
        'x',
        '-y',
        `-o${destinationRoot}`,
        archivePath,
        ...selectedPaths,
      ], {
        encoding: 'utf8',
        maxBuffer: 1024 * 1024,
        timeout: 90_000,
        windowsHide: true,
      });
    } catch (error) {
      if (path.extname(archivePath).toLowerCase() !== '.rar') throw error;
      await execFile(this.unarPath, [
        '-q',
        '-f',
        '-D',
        '-o',
        destinationRoot,
        archivePath,
        ...selectedPaths,
      ], {
        encoding: 'utf8',
        maxBuffer: 1024 * 1024,
        timeout: 90_000,
        windowsHide: true,
      });
    }

    const destinationRealRoot = fs.realpathSync(destinationRoot);
    for (const entry of selectedEntries) {
      const memberPath = normalizeArchivePath(entry.Path);
      const extractedPath = path.resolve(destinationRoot, memberPath);
      const extractedLstat = fs.lstatSync(extractedPath);
      const extractedRealPath = fs.realpathSync(extractedPath);
      const extractedStats = fs.statSync(extractedRealPath);
      if (
        !extractedLstat.isFile()
        || extractedLstat.isSymbolicLink()
        || !extractedStats.isFile()
        || extractedStats.size !== entry.Size
        || !extractedRealPath.startsWith(`${destinationRealRoot}${path.sep}`)
      ) {
        throw new RetroAchievementsRcheevosHashError();
      }
    }
    const resolvedDescriptor = fs.realpathSync(
      path.resolve(destinationRoot, sameDirectoryPrefix, path.posix.basename(descriptorPath)),
    );
    if (!resolvedDescriptor.startsWith(`${destinationRealRoot}${path.sep}`)) {
      throw new RetroAchievementsRcheevosHashError();
    }
    if (path.extname(resolvedDescriptor).toLowerCase() === '.cue') {
      const cueText = fs.readFileSync(resolvedDescriptor, 'utf8');
      const trackNamesByCaseFold = new Map();
      for (const entry of selectedEntries) {
        const memberPath = normalizeArchivePath(entry.Path);
        if (!DISC_TRACK_EXTENSIONS.has(path.posix.extname(memberPath).toLowerCase())) continue;
        const basename = path.posix.basename(memberPath);
        const key = basename.toLowerCase();
        if (trackNamesByCaseFold.has(key)) throw new RetroAchievementsRcheevosHashError();
        trackNamesByCaseFold.set(key, basename);
      }
      let fileReferences = 0;
      const normalizedCueText = cueText.replace(
        /^(\s*FILE\s+)(?:"([^"]+)"|([^\s]+))(\s+\S+.*)$/gmi,
        (line, prefix, quotedName, plainName, suffix) => {
          fileReferences += 1;
          const reference = String(quotedName || plainName || '');
          if (
            !reference
            || reference.includes('/')
            || reference.includes('\\')
            || reference.startsWith('-')
          ) {
            throw new RetroAchievementsRcheevosHashError();
          }
          const matchedName = trackNamesByCaseFold.get(reference.toLowerCase());
          if (!matchedName) throw new RetroAchievementsRcheevosHashError();
          return `${prefix}"${matchedName}"${suffix}`;
        },
      );
      if (fileReferences < 1) throw new RetroAchievementsRcheevosHashError();
      if (normalizedCueText !== cueText) {
        const normalizedCuePath = path.join(path.dirname(resolvedDescriptor), '.emuhub-normalized.cue');
        fs.writeFileSync(normalizedCuePath, normalizedCueText, { encoding: 'utf8', flag: 'wx', mode: 0o600 });
        return normalizedCuePath;
      }
    }
    return resolvedDescriptor;
  }

  async prepareNeoCdChdTrack(chdPath, tempRoot) {
    const { stdout } = await execFile(this.chdmanPath, ['info', '-i', chdPath], {
      encoding: 'utf8',
      maxBuffer: 1024 * 1024,
      timeout: 15_000,
      windowsHide: true,
    });
    const unitMatch = /^\s*Unit Size:\s*([\d,]+)\s*bytes?\s*$/mi.exec(stdout);
    const trackMatch = /TRACK:1\s+TYPE:MODE1\b[^\r\n]*\bFRAMES:(\d+)\b/i.exec(stdout);
    const unitBytes = Number(String(unitMatch?.[1] || '').replace(/,/g, ''));
    const trackFrames = Number(trackMatch?.[1]);
    const inputBytes = unitBytes * trackFrames;
    if (!Number.isSafeInteger(unitBytes) || unitBytes < 2048 || unitBytes > 4096
        || !Number.isSafeInteger(trackFrames) || trackFrames < 17
        || !Number.isSafeInteger(inputBytes) || inputBytes > MAX_CHD_TRACK_INPUT_BYTES) {
      throw new RetroAchievementsRcheevosHashError();
    }

    const rawPath = path.join(tempRoot, 'track01.raw');
    const binPath = path.join(tempRoot, 'track01.bin');
    const cuePath = path.join(tempRoot, 'content.cue');
    await execFile(this.chdmanPath, [
      'extractraw',
      '-i', chdPath,
      '-o', rawPath,
      '-ib', String(inputBytes),
    ], {
      encoding: 'utf8',
      maxBuffer: 1024 * 1024,
      timeout: 30_000,
      windowsHide: true,
    });
    if (fs.statSync(rawPath).size !== inputBytes) throw new RetroAchievementsRcheevosHashError();

    const rawFile = fs.openSync(rawPath, 'r');
    const binFile = fs.openSync(binPath, 'wx', 0o600);
    const unit = Buffer.allocUnsafe(unitBytes);
    try {
      for (let frame = 0; frame < trackFrames; frame += 1) {
        const offset = frame * unitBytes;
        if (fs.readSync(rawFile, unit, 0, unitBytes, offset) !== unitBytes
            || fs.writeSync(binFile, unit, 0, 2048) !== 2048) {
          throw new RetroAchievementsRcheevosHashError();
        }
      }
    } finally {
      fs.closeSync(rawFile);
      fs.closeSync(binFile);
      fs.rmSync(rawPath, { force: true });
    }
    if (fs.statSync(binPath).size !== trackFrames * 2048) {
      throw new RetroAchievementsRcheevosHashError();
    }
    fs.writeFileSync(cuePath, [
      'FILE "track01.bin" BINARY',
      '  TRACK 01 MODE1/2048',
      '    INDEX 01 00:00:00',
      '',
    ].join('\n'), { mode: 0o600 });
    return cuePath;
  }

  async prepareOpticalChd(chdPath, tempRoot, maxContentBytes) {
    const { stdout } = await execFile(this.chdmanPath, ['info', '-i', chdPath], {
      encoding: 'utf8',
      maxBuffer: 1024 * 1024,
      timeout: 15_000,
      windowsHide: true,
    });
    const logicalMatch = /^\s*Logical size:\s*([\d,]+)\s*bytes?\s*$/mi.exec(stdout);
    const logicalBytes = Number(String(logicalMatch?.[1] || '').replace(/,/g, ''));
    if (
      !Number.isSafeInteger(logicalBytes)
      || logicalBytes < 2048
      || logicalBytes > maxContentBytes
    ) {
      throw new RetroAchievementsRcheevosHashError();
    }

    const cuePath = path.join(tempRoot, 'content.cue');
    const binPath = path.join(tempRoot, 'content.bin');
    await execFile(this.chdmanPath, [
      'extractcd',
      '-i', chdPath,
      '-o', cuePath,
      '-ob', binPath,
    ], {
      encoding: 'utf8',
      maxBuffer: 1024 * 1024,
      timeout: 120_000,
      windowsHide: true,
    });
    const cueLstat = fs.lstatSync(cuePath);
    const cueStats = fs.statSync(cuePath);
    const binLstat = fs.lstatSync(binPath);
    const binStats = fs.statSync(binPath);
    if (
      !cueLstat.isFile()
      || cueLstat.isSymbolicLink()
      || !binLstat.isFile()
      || binLstat.isSymbolicLink()
      || cueStats.size < 1
      || cueStats.size > 1024 * 1024
      || binStats.size < 1
      || binStats.size > maxContentBytes
    ) {
      throw new RetroAchievementsRcheevosHashError();
    }
    const cueText = fs.readFileSync(cuePath, 'utf8');
    if (!/^\s*FILE\s+"content\.bin"\s+\S+/mi.test(cueText)) {
      throw new RetroAchievementsRcheevosHashError();
    }
    return cuePath;
  }

  async prepareDreamcastChd(chdPath, tempRoot, maxContentBytes) {
    const { stdout } = await execFile(this.chdmanPath, ['info', '-i', chdPath], {
      encoding: 'utf8',
      maxBuffer: 1024 * 1024,
      timeout: 15_000,
      windowsHide: true,
    });
    const logicalMatch = /^\s*Logical size:\s*([\d,]+)\s*bytes?\s*$/mi.exec(stdout);
    const logicalBytes = Number(String(logicalMatch?.[1] || '').replace(/,/g, ''));
    if (
      !Number.isSafeInteger(logicalBytes)
      || logicalBytes < 2048
      || logicalBytes > maxContentBytes
    ) {
      throw new RetroAchievementsRcheevosHashError();
    }

    // A CUE generated from a GD-ROM loses the high-density session geometry
    // rcheevos needs to locate IP.BIN. GDI preserves that geometry.
    const gdiPath = path.join(tempRoot, 'content.gdi');
    await execFile(this.chdmanPath, [
      'extractcd',
      '-i', chdPath,
      '-o', gdiPath,
    ], {
      encoding: 'utf8',
      maxBuffer: 1024 * 1024,
      timeout: 120_000,
      windowsHide: true,
    });

    const gdiLstat = fs.lstatSync(gdiPath);
    const gdiStats = fs.statSync(gdiPath);
    if (
      !gdiLstat.isFile()
      || gdiLstat.isSymbolicLink()
      || gdiStats.size < 1
      || gdiStats.size > 1024 * 1024
    ) {
      throw new RetroAchievementsRcheevosHashError();
    }
    const lines = fs.readFileSync(gdiPath, 'utf8')
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean);
    const trackCount = Number(lines[0]);
    if (!Number.isSafeInteger(trackCount) || trackCount < 1 || trackCount > 99
        || lines.length !== trackCount + 1) {
      throw new RetroAchievementsRcheevosHashError();
    }

    let extractedBytes = 0;
    for (let index = 0; index < trackCount; index += 1) {
      const match = /^(\d+)\s+(\d+)\s+(\d+)\s+(2048|2336|2352|2448)\s+(content\d{2}\.(?:bin|raw))\s+(\d+)$/i.exec(lines[index + 1]);
      if (!match || Number(match[1]) !== index + 1) {
        throw new RetroAchievementsRcheevosHashError();
      }
      const trackPath = path.join(tempRoot, match[5]);
      const trackLstat = fs.lstatSync(trackPath);
      const trackStats = fs.statSync(trackPath);
      extractedBytes += trackStats.size;
      if (
        !trackLstat.isFile()
        || trackLstat.isSymbolicLink()
        || trackStats.size < 1
        || !Number.isSafeInteger(extractedBytes)
        || extractedBytes > maxContentBytes
      ) {
        throw new RetroAchievementsRcheevosHashError();
      }
    }
    return gdiPath;
  }

  preparePspCso(csoPath, tempRoot, maxContentBytes) {
    const source = fs.openSync(csoPath, 'r');
    const isoPath = path.join(tempRoot, 'content.iso');
    let destination = -1;
    try {
      const sourceStats = fs.fstatSync(source);
      const header = Buffer.alloc(24);
      if (
        fs.readSync(source, header, 0, header.length, 0) !== header.length
        || header.toString('ascii', 0, 4) !== 'CISO'
      ) {
        throw new RetroAchievementsRcheevosHashError();
      }
      const declaredHeaderBytes = header.readUInt32LE(4);
      const headerBytes = declaredHeaderBytes === 0 ? 24 : declaredHeaderBytes;
      const totalBytes = Number(header.readBigUInt64LE(8));
      const blockBytes = header.readUInt32LE(16);
      const version = header[20];
      const alignment = header[21];
      if (
        headerBytes < 24
        || headerBytes > MAX_CSO_HEADER_BYTES
        || !Number.isSafeInteger(totalBytes)
        || totalBytes < 1
        || totalBytes > maxContentBytes
        || blockBytes < 512
        || blockBytes > MAX_CSO_BLOCK_BYTES
        || version > 2
        || alignment > 15
      ) {
        throw new RetroAchievementsRcheevosHashError();
      }

      const blockCount = Math.ceil(totalBytes / blockBytes);
      const indexBytes = (blockCount + 1) * 4;
      if (
        !Number.isSafeInteger(indexBytes)
        || indexBytes < 8
        || headerBytes + indexBytes >= sourceStats.size
      ) {
        throw new RetroAchievementsRcheevosHashError();
      }
      const index = Buffer.allocUnsafe(indexBytes);
      if (fs.readSync(source, index, 0, indexBytes, headerBytes) !== indexBytes) {
        throw new RetroAchievementsRcheevosHashError();
      }

      destination = fs.openSync(isoPath, 'wx', 0o600);
      let written = 0;
      for (let block = 0; block < blockCount; block += 1) {
        const current = index.readUInt32LE(block * 4);
        const next = index.readUInt32LE((block + 1) * 4);
        const storedRaw = (current & 0x80000000) !== 0;
        const start = (current & 0x7fffffff) * (2 ** alignment);
        const end = (next & 0x7fffffff) * (2 ** alignment);
        const storedBytes = end - start;
        if (
          !Number.isSafeInteger(start)
          || !Number.isSafeInteger(end)
          || start < headerBytes + indexBytes
          || storedBytes < 1
          || storedBytes > blockBytes + 65536
          || end > sourceStats.size
        ) {
          throw new RetroAchievementsRcheevosHashError();
        }
        const encoded = Buffer.allocUnsafe(storedBytes);
        if (fs.readSync(source, encoded, 0, storedBytes, start) !== storedBytes) {
          throw new RetroAchievementsRcheevosHashError();
        }
        let decoded;
        try {
          decoded = storedRaw
            ? encoded
            : zlib.inflateRawSync(encoded, { maxOutputLength: blockBytes });
        } catch {
          throw new RetroAchievementsRcheevosHashError();
        }
        const expected = Math.min(blockBytes, totalBytes - written);
        if (decoded.length < expected || decoded.length > blockBytes
            || fs.writeSync(destination, decoded, 0, expected) !== expected) {
          throw new RetroAchievementsRcheevosHashError();
        }
        written += expected;
      }
      if (written !== totalBytes || fs.fstatSync(destination).size !== totalBytes) {
        throw new RetroAchievementsRcheevosHashError();
      }
      return isoPath;
    } finally {
      fs.closeSync(source);
      if (destination >= 0) fs.closeSync(destination);
    }
  }
}

module.exports = {
  ARCHIVE_EXTENSIONS,
  DEFAULT_CHDMAN_BINARY,
  DEFAULT_HASH_BINARY,
  HARD_MAX_CONTENT_BYTES,
  RetroAchievementsRcheevosHashError,
  RetroAchievementsRcheevosHashResolver,
  parseArchiveListing,
};
