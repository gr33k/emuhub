'use strict';

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const WINTERMUTE_ENTRY = 'scummvm/extra/wintermute.zip';
const VERIFIED_WINTERMUTE_GAME_IDS = new Set(['twc', 'chivalry']);
const MISSING_WINTERMUTE_SHADERS = [
  'wme_brightness_julia.fragment',
  'wme_brightness_julia.vertex',
  'wme_brightness_oknytt.fragment',
  'wme_brightness_oknytt.vertex',
];

function resolveIOSNativeScummVMAssets({
  gameId, systemZipPath, cacheRoot, listArchiveEntries, readArchiveEntry,
  fallbackShaderRoot = path.join(__dirname, 'ios-scummvm-shaders'),
}) {
  if (!VERIFIED_WINTERMUTE_GAME_IDS.has(String(gameId || '').trim().toLowerCase())) return [];

  const sourceStat = fs.lstatSync(systemZipPath);
  if (!sourceStat.isFile() || sourceStat.isSymbolicLink()) {
    throw new Error('ScummVM system archive is not a regular file');
  }
  const archiveEntries = new Set(listArchiveEntries(systemZipPath));
  const shaders = [...archiveEntries].filter((name) =>
    /^scummvm\/extra\/shaders\/wme_[a-z0-9_]+\.(?:fragment|vertex)$/i.test(name));
  if (shaders.length === 0) throw new Error('ScummVM Wintermute shaders are missing');
  const entries = [];
  const missingShaders = MISSING_WINTERMUTE_SHADERS
    .map((name) => `scummvm/extra/shaders/${name}`)
    .filter((name) => !archiveEntries.has(name));
  for (const targetPath of [WINTERMUTE_ENTRY, ...shaders, ...missingShaders]) {
    let data;
    if (missingShaders.includes(targetPath)) {
      const source = path.join(fallbackShaderRoot, path.posix.basename(targetPath));
      const stat = fs.lstatSync(source);
      if (!stat.isFile() || stat.isSymbolicLink()) {
        throw new Error(`ScummVM Wintermute fallback is not a regular file: ${targetPath}`);
      }
      data = fs.readFileSync(source);
    } else {
      data = readArchiveEntry(systemZipPath, targetPath);
    }
    if (!Buffer.isBuffer(data) || data.length === 0 || data.length > 1024 * 1024
        || (targetPath === WINTERMUTE_ENTRY
          && data.subarray(0, 4).toString('hex') !== '504b0304')) {
      throw new Error(`ScummVM Wintermute asset is invalid: ${targetPath}`);
    }
    const destination = path.join(cacheRoot, targetPath);
    fs.mkdirSync(path.dirname(destination), { recursive: true });
    const existing = (() => {
      try {
        const stat = fs.lstatSync(destination);
        return stat.isFile() && !stat.isSymbolicLink() ? fs.readFileSync(destination) : null;
      } catch (error) {
        if (error.code === 'ENOENT') return null;
        throw error;
      }
    })();
    if (!existing?.equals(data)) {
      const temporary = `${destination}.${process.pid}.${crypto.randomBytes(4).toString('hex')}.tmp`;
      try {
        fs.writeFileSync(temporary, data, { mode: 0o600 });
        fs.renameSync(temporary, destination);
      } finally {
        fs.rmSync(temporary, { force: true });
      }
    }
    entries.push({ sourcePath: destination, targetPath });
  }
  return entries;
}

module.exports = {
  resolveIOSNativeScummVMAssets,
  WINTERMUTE_ENTRY,
  MISSING_WINTERMUTE_SHADERS,
};
