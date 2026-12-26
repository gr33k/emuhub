'use strict';

const fs = require('fs');
const path = require('path');
const { execFileSync } = require('node:child_process');
const { PS2DiscIntegrityError, readPS2DiscIdentity } = require('./ps2-disc-integrity');
const { readWuaBaseTitleId } = require('./wiiu-wua-metadata');

const wiiuTitleIdCache = new Map();
const MAX_WIIU_TITLE_ID_CACHE = 128;

function getWiiuTitleId(filePath, stat) {
  const signature = `${stat.size}-${Math.floor(stat.mtimeMs)}`;
  const cached = wiiuTitleIdCache.get(filePath);
  if (cached?.signature === signature) return cached.titleId;
  let titleId = '';
  try {
    titleId = readWuaBaseTitleId(filePath);
  } catch {
    // Keep a playable archive on its existing local-save path if its metadata
    // cannot establish a unique base title. Never infer cloud identity.
  }
  wiiuTitleIdCache.delete(filePath);
  wiiuTitleIdCache.set(filePath, { signature, titleId });
  if (wiiuTitleIdCache.size > MAX_WIIU_TITLE_ID_CACHE) {
    wiiuTitleIdCache.delete(wiiuTitleIdCache.keys().next().value);
  }
  return titleId;
}

function resolveWiiuSaveSlot(content, claimedTitleId, claimedRevision) {
  const titleId = String(content?.titleId || '');
  if (content?.systemId !== 'wiiu' || !/^00050000[0-9a-f]{8}$/.test(titleId)
      || String(claimedTitleId || '') !== titleId
      || String(claimedRevision || '') !== String(content.revision || '')) {
    throw new DesktopNativeSessionError(
      'The Wii U save identity no longer matches this game file. Relaunch the game before syncing saves.',
      'DESKTOP_NATIVE_WIIU_SAVE_IDENTITY_MISMATCH',
      409,
    );
  }
  return `wiiu:${titleId}`;
}

function resolve3dsSaveSlot(content, claimedTitleId, claimedRevision) {
  const titleId = String(content?.titleId || '');
  if (content?.systemId !== '3ds' || !/^00040000[0-9a-f]{8}$/.test(titleId)
      || String(claimedTitleId || '') !== titleId
      || String(claimedRevision || '') !== String(content.revision || '')) {
    throw new DesktopNativeSessionError(
      'The 3DS save identity no longer matches this game file. Relaunch the game before syncing saves.',
      'DESKTOP_NATIVE_3DS_SAVE_IDENTITY_MISMATCH',
      409,
    );
  }
  return `3ds:${titleId}`;
}

const DESKTOP_NATIVE_PROVIDERS = Object.freeze({
  nes: Object.freeze({
    provider: 'retroarch',
    extensions: new Set(['.nes']),
    contentType: 'file',
  }),
  '3ds': Object.freeze({
    provider: 'azahar',
    extensions: new Set(['.3ds', '.cci']),
    contentType: 'file',
  }),
  psp: Object.freeze({
    provider: 'ppsspp',
    extensions: new Set(['.iso', '.cso', '.pbp', '.elf']),
    contentType: 'file',
  }),
  ps2: Object.freeze({
    provider: 'pcsx2',
    extensions: new Set(['.iso', '.chd', '.cso', '.bin', '.img', '.mdf', '.nrg', '.elf']),
    contentType: 'file',
  }),
  gamecube: Object.freeze({
    provider: 'dolphin',
    extensions: new Set(['.iso', '.gcm', '.rvz', '.gcz', '.ciso']),
    contentType: 'file',
  }),
  wii: Object.freeze({
    provider: 'dolphin',
    extensions: new Set(['.iso', '.wbfs', '.rvz', '.gcz', '.ciso']),
    contentType: 'file',
  }),
  wiiu: Object.freeze({
    provider: 'cemu',
    extensions: new Set(['.wua']),
    contentType: 'file',
  }),
  switch: Object.freeze({
    provider: 'ryujinx',
    extensions: new Set(['.nsp', '.xci']),
    contentType: 'file',
  }),
  vita: Object.freeze({
    provider: 'vita3k',
    extensions: new Set(['.vpk']),
    contentType: 'file',
  }),
  ps3: Object.freeze({
    provider: 'rpcs3',
    extensions: new Set(['.bin', '.iso']),
    contentType: 'directory',
  }),
  xbox: Object.freeze({
    provider: 'xemu',
    extensions: new Set(['.iso']),
    contentType: 'file',
  }),
  xbox360: Object.freeze({
    provider: 'xenia-canary',
    extensions: new Set(['.iso']),
    contentType: 'file',
  }),
});

class DesktopNativeSessionError extends Error {
  constructor(message, code, statusCode = 400) {
    super(message);
    this.name = 'DesktopNativeSessionError';
    this.code = code;
    this.statusCode = statusCode;
  }
}

function normalizeDesktopSystemId(value) {
  return String(value || '').trim().toLowerCase();
}

function getDesktopNativeProvider(systemId) {
  return DESKTOP_NATIVE_PROVIDERS[normalizeDesktopSystemId(systemId)] || null;
}

function getDesktopNativeClientId(req) {
  const userAgent = String(
    typeof req?.get === 'function'
      ? req.get('User-Agent') || ''
      : req?.headers?.['user-agent'] || '',
  );
  if (/\bEmuHubDesktopMacOS\//i.test(userAgent)) return 'desktop-macos';
  if (/\bEmuHubDesktopWindows\//i.test(userAgent)) return 'desktop-windows';
  return '';
}

function normalizeRelativeSourceFile(sourceFile) {
  const normalized = String(sourceFile || '').trim().replace(/\\/g, '/');
  if (!normalized || normalized.length > 1024 || normalized.includes('\0')) {
    throw new DesktopNativeSessionError(
      'The game does not have a valid native content path.',
      'DESKTOP_NATIVE_CONTENT_PATH_INVALID',
    );
  }
  if (normalized.startsWith('/') || /^[a-z]:\//i.test(normalized)) {
    throw new DesktopNativeSessionError(
      'Absolute native content paths are not allowed.',
      'DESKTOP_NATIVE_CONTENT_PATH_INVALID',
    );
  }
  const segments = normalized.split('/');
  if (segments.some((segment) => !segment || segment === '.' || segment === '..')) {
    throw new DesktopNativeSessionError(
      'The native content path is not safe.',
      'DESKTOP_NATIVE_CONTENT_PATH_INVALID',
    );
  }
  return normalized;
}

function getPs3TitleId(sourceFile) {
  const match = String(sourceFile || '').toUpperCase().match(/(?:^|[^A-Z0-9])([A-Z]{4}\d{5})(?:[^A-Z0-9]|$)/);
  return match?.[1] || '';
}

function isXboxXisoFile(filePath) {
  let fd;
  try {
    if (fs.statSync(filePath).size < 0x10000 + 20) return false;
    const signature = Buffer.alloc(20);
    fd = fs.openSync(filePath, 'r');
    return fs.readSync(fd, signature, 0, signature.length, 0x10000) === signature.length
      && signature.toString('ascii') === 'MICROSOFT*XBOX*MEDIA';
  } catch {
    return false;
  } finally {
    if (fd !== undefined) fs.closeSync(fd);
  }
}

function resolveDesktopNativeContent(romsDir, systemId, sourceFile) {
  const normalizedSystemId = normalizeDesktopSystemId(systemId);
  const provider = getDesktopNativeProvider(normalizedSystemId);
  if (!provider) {
    throw new DesktopNativeSessionError(
      'This system does not have a desktop-native provider.',
      'DESKTOP_NATIVE_SYSTEM_UNSUPPORTED',
      404,
    );
  }

  const normalizedSourceFile = normalizeRelativeSourceFile(sourceFile);
  const extension = path.extname(normalizedSourceFile).toLowerCase();
  if (!provider.extensions.has(extension)) {
    throw new DesktopNativeSessionError(
      `The ${provider.provider} lane does not support ${extension || 'this'} content format.`,
      'DESKTOP_NATIVE_FORMAT_UNSUPPORTED',
      409,
    );
  }
  const root = path.resolve(String(romsDir || ''), normalizedSystemId);
  const resolved = path.resolve(root, normalizedSourceFile);
  if (resolved !== root && !resolved.startsWith(`${root}${path.sep}`)) {
    throw new DesktopNativeSessionError(
      'The native content path escapes its system library.',
      'DESKTOP_NATIVE_CONTENT_PATH_INVALID',
    );
  }
  if (!fs.existsSync(resolved) || !fs.statSync(resolved).isFile()) {
    throw new DesktopNativeSessionError(
      'The native game file is missing from the server.',
      'DESKTOP_NATIVE_CONTENT_MISSING',
      404,
    );
  }

  const realRoot = fs.realpathSync(root);
  const realPath = fs.realpathSync(resolved);
  if (realPath !== realRoot && !realPath.startsWith(`${realRoot}${path.sep}`)) {
    throw new DesktopNativeSessionError(
      'The native content path resolves outside its system library.',
      'DESKTOP_NATIVE_CONTENT_PATH_INVALID',
    );
  }

  const stat = fs.statSync(realPath);
  if (normalizedSystemId === 'vita') {
    let entries;
    try {
      entries = execFileSync('unzip', ['-Z', '-1', realPath], {
        timeout: 5000,
        maxBuffer: 8 * 1024 * 1024,
        stdio: ['ignore', 'pipe', 'ignore'],
      }).toString('utf8');
    } catch {
      throw new DesktopNativeSessionError(
        'This Vita archive could not be inspected. Check the game file before launching.',
        'DESKTOP_NATIVE_VITA_ARCHIVE_INVALID',
        409,
      );
    }
    if (entries.split(/\r?\n/).some((entry) =>
      entry.replace(/^\.\/+/, '').toLowerCase() === 'sce_module/steroid.suprx')) {
      throw new DesktopNativeSessionError(
        'This game is a Vitamin Vita dump, which Vita3K cannot install. Use a compatible dump of your game.',
        'DESKTOP_NATIVE_VITA_VITAMIN_UNSUPPORTED',
        409,
      );
    }
  }
  if (normalizedSystemId === 'xbox' && !isXboxXisoFile(realPath)) {
    throw new DesktopNativeSessionError('Xbox games must be XISO disc images.', 'DESKTOP_NATIVE_XBOX_DISC_INVALID', 409);
  }
  if (normalizedSystemId === 'ps2' && extension === '.iso') {
    try {
      readPS2DiscIdentity(realPath);
    } catch (error) {
      if (error instanceof PS2DiscIntegrityError
        && /no bootable SYSTEM\.CNF/.test(error.message)) {
        throw new DesktopNativeSessionError(
          'This PS2 ISO has no bootable SYSTEM.CNF. Replace the archive image with a game disc ISO.',
          'DESKTOP_NATIVE_PS2_DISC_INVALID',
          409,
        );
      }
    }
  }
  if (provider.contentType === 'directory' && extension !== '.iso') {
    const segments = normalizedSourceFile.split('/');
    const gameIndex = segments.findIndex((segment) => segment === 'GAMES');
    if (gameIndex !== 0 || segments.length !== 5
      || segments[2] !== 'PS3_GAME' || segments[3] !== 'USRDIR'
      || segments[4].toUpperCase() !== 'EBOOT.BIN') {
      throw new DesktopNativeSessionError(
        'RPCS3 requires a game directory with PS3_GAME/USRDIR/EBOOT.BIN.',
        'DESKTOP_NATIVE_FORMAT_UNSUPPORTED',
        409,
      );
    }
    const gameRoot = path.resolve(root, segments[0], segments[1]);
    const realGameRoot = fs.realpathSync(gameRoot);
    if (!realGameRoot.startsWith(`${realRoot}${path.sep}`)
      || !realPath.startsWith(`${realGameRoot}${path.sep}`)) {
      throw new DesktopNativeSessionError(
        'The PS3 game directory resolves outside its system library.',
        'DESKTOP_NATIVE_CONTENT_PATH_INVALID',
      );
    }
    return {
      systemId: normalizedSystemId,
      provider: provider.provider,
      contentType: 'directory',
      titleId: getPs3TitleId(normalizedSourceFile),
      sourceFile: normalizedSourceFile,
      filename: segments[1],
      path: realGameRoot,
      entrypoint: 'PS3_GAME/USRDIR/EBOOT.BIN',
      bytes: stat.size,
      modifiedAt: stat.mtime.toISOString(),
      revision: `${stat.size}-${Math.floor(stat.mtimeMs)}`,
    };
  }
  return {
    systemId: normalizedSystemId,
    provider: provider.provider,
    contentType: 'file',
    titleId: normalizedSystemId === 'ps3' ? getPs3TitleId(normalizedSourceFile)
      : normalizedSystemId === 'wiiu' ? getWiiuTitleId(realPath, stat) : '',
    sourceFile: normalizedSourceFile,
    filename: path.basename(normalizedSourceFile),
    path: realPath,
    bytes: stat.size,
    modifiedAt: stat.mtime.toISOString(),
    revision: `${stat.size}-${Math.floor(stat.mtimeMs)}`,
  };
}

function resolveDesktopNativeStreamPath(content, relativePath = '') {
  const normalized = String(relativePath || '').replace(/\\/g, '/');
  if (normalized.includes('\0') || normalized.startsWith('/')
    || normalized.split('/').some((segment) => segment === '.' || segment === '..')) {
    throw new DesktopNativeSessionError('The stream path is invalid.', 'DESKTOP_NATIVE_CONTENT_PATH_INVALID');
  }
  const base = content.contentType === 'directory' ? content.path : path.dirname(content.path);
  if (content.contentType === 'file' && normalized && normalized !== content.filename) {
    throw new DesktopNativeSessionError('The stream path is outside this game.', 'DESKTOP_NATIVE_CONTENT_PATH_INVALID');
  }
  const candidate = normalized ? path.resolve(base, normalized) : base;
  const realBase = fs.realpathSync(base);
  const realCandidate = fs.realpathSync(candidate);
  if (realCandidate !== realBase && !realCandidate.startsWith(`${realBase}${path.sep}`)) {
    throw new DesktopNativeSessionError('The stream path escapes this game.', 'DESKTOP_NATIVE_CONTENT_PATH_INVALID');
  }
  return realCandidate;
}

module.exports = {
  DESKTOP_NATIVE_PROVIDERS,
  DesktopNativeSessionError,
  getDesktopNativeClientId,
  getDesktopNativeProvider,
  getPs3TitleId,
  isXboxXisoFile,
  normalizeRelativeSourceFile,
  resolveDesktopNativeContent,
  resolveDesktopNativeStreamPath,
  resolve3dsSaveSlot,
  resolveWiiuSaveSlot,
};
