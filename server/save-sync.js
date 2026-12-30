const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { DatabaseSync } = require('node:sqlite');

const DATABASE_FILENAME = 'emuhub-save-sync.sqlite';
const DEFAULT_QUOTA_BYTES = 1024 * 1024 * 1024;
// Retention counts the current save as well as the two recovery copies.
const DEFAULT_RETENTION_PER_GAME = 3;
const DEFAULT_TICKET_TTL_MS = 30 * 60 * 1000;
const MAX_ACTIVE_TICKETS = 5000;
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._-]{0,199}$/;
const SCUMMVM_SAVE_BUNDLE_FORMAT = 'emuhub-scummvm-native-saves-v1';
const SCUMMVM_SAVE_BUNDLE_MAX_FILES = 200;
const SCUMMVM_SAVE_FILE_MAX_BYTES = 1024 * 1024;
const SCUMMVM_SAVE_RAW_MAX_BYTES = 1350 * 1024;
const STRICT_BASE64_PATTERN = /^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/;
const CAP32_WEB_PLUS_FORMAT = 'cap32-web-plus-v1';

// The first id owns new slots. Each row is one system and one battery
// format, not every emulator that happens to write a .srm file.
const BATTERY_FAMILIES = {
  snes: [['snes9x', 'snes', 'snes9x-ra-casual']],
  gb: [['gambatte', 'gb', 'gambatte-ra-casual', 'gambatte-ra-ios']],
  gbc: [['gambatte', 'gb', 'gbc', 'gambatte-ra-casual', 'gambatte-ra-ios']],
  gba: [['mgba', 'gba', 'mgba-ra-casual']],
  nes: [['fceumm', 'nes', 'fceumm-ra-casual']],
  fds: [['mesen', 'fds', 'mesen-ra-casual']],
  segaMD: [['genesis_plus_gx', 'segaMD', 'genesis-plus-gx-ra-casual']],
  segaGG: [['genesis_plus_gx', 'segaGG', 'genesis-plus-gx-ra-casual']],
  segaMS: [['genesis_plus_gx', 'genesis-plus-gx-ra-casual'], ['smsplus', 'segaMS']],
  segaSG: [['genesis_plus_gx', 'genesis-plus-gx-ra-casual']],
  segaCD: [['picodrive', 'picodrive-ra-casual']],
  sega32x: [['picodrive', 'sega32x', 'picodrive-ra-casual']],
  neocd: [['neocd', 'neocd-ra-casual']],
  '3do': [['opera', '3do', 'opera-ra-casual']],
  arduboy: [['arduous', 'arduous-ra-casual']],
  jaguar: [['virtualjaguar', 'jaguar', 'virtualjaguar-ra-casual']],
  pokemini: [['pokemini', 'pokemini-ra-casual']],
  pce: [['mednafen_pce', 'pce'], ['mednafen_pce_fast', 'mednafen_pce_fast-ra-casual']],
  pcecd: [['mednafen_pce', 'pce'], ['mednafen_pce_fast', 'mednafen_pce_fast-ra-casual']],
  supergrafx: [['mednafen_pce', 'pce']],
  pcfx: [['mednafen_pcfx', 'pcfx', 'mednafen_pcfx-ra-casual']],
  // The n64 wrapper can choose different engines on mobile.
  n64: [['mupen64plus_next', 'mupen64plus_next-ra-casual'], ['parallel_n64', 'parallel_n64-ra-casual']],
  nds: [['melonds', 'nds']],
  psx: [['mednafen_psx_hw', 'beetle-psx-ra-casual']],
  segaSaturn: [['mednafen_saturn', 'mednafen_saturn-ra-casual'], ['yabause', 'segaSaturn']],
  dreamcast: [['flycast', 'dreamcast']],
  atari2600: [['stella2014', 'stella2014-ra-casual']],
  atari7800: [['prosystem', 'prosystem-ra-casual']],
  channelf: [['freechaf', 'freechaf-ra-casual']],
  intv: [['freeintv', 'freeintv-ra-casual']],
  lynx: [['handy', 'handy-ra-casual']],
  ngp: [['mednafen_ngp', 'mednafen_ngp-ra-casual']],
  odyssey2: [['o2em', 'o2em-ra-casual']],
  vectrex: [['vecx', 'vecx-ra-casual']],
  vb: [['mednafen_vb', 'vb', 'beetle_vb', 'beetle_vb-ra-casual']],
  ws: [['mednafen_wswan', 'ws', 'mednafen_wswan-ra-casual']],
};

const SAVE_TARGETS = Object.freeze({
  cdi: Object.freeze({
    cores: Object.freeze(['same_cdi']),
    extension: '.srm',
    maxBytes: 8192,
    kind: 'battery',
  }),
  snes: Object.freeze({
    cores: Object.freeze(['snes', 'snes9x', 'snes9x-ra-casual']),
    extension: '.srm',
    maxBytes: 2 * 1024 * 1024,
    kind: 'battery',
  }),
  gb: Object.freeze({
    cores: Object.freeze(['gb', 'gambatte', 'gambatte-ra-casual', 'gambatte-ra-ios']),
    extension: '.srm',
    maxBytes: 512 * 1024,
    kind: 'battery',
  }),
  gbc: Object.freeze({
    cores: Object.freeze(['gb', 'gbc', 'gambatte', 'gambatte-ra-casual', 'gambatte-ra-ios']),
    extension: '.srm',
    maxBytes: 512 * 1024,
    kind: 'battery',
  }),
  gba: Object.freeze({
    cores: Object.freeze(['gba', 'mgba', 'mgba-ra-casual']),
    extension: '.srm',
    maxBytes: 2 * 1024 * 1024,
    kind: 'battery',
  }),
  nes: Object.freeze({
    cores: Object.freeze(['nes', 'fceumm', 'nestopia', 'fceumm-ra-casual']),
    extension: '.srm',
    maxBytes: 512 * 1024,
    kind: 'battery',
  }),
  fds: Object.freeze({
    cores: Object.freeze(['fds', 'mesen', 'mesen-ra-casual']),
    extension: '.srm',
    maxBytes: 512 * 1024,
    kind: 'battery',
  }),
  segaMD: Object.freeze({
    cores: Object.freeze(['segaMD', 'genesis_plus_gx', 'genesis-plus-gx-ra-casual']),
    extension: '.srm',
    maxBytes: 1024 * 1024,
    kind: 'battery',
  }),
  segaCD: Object.freeze({
    cores: Object.freeze(['picodrive', 'picodrive-ra-casual', 'genesis-plus-gx-ra-casual']),
    extension: '.srm',
    maxBytes: 2 * 1024 * 1024,
    kind: 'battery',
  }),
  neocd: Object.freeze({
    cores: Object.freeze(['neocd', 'neocd-ra-casual']),
    extension: '.srm',
    maxBytes: 2 * 1024 * 1024,
    kind: 'battery',
  }),
  segaMS: Object.freeze({
    cores: Object.freeze(['segaMS', 'smsplus', 'genesis_plus_gx', 'genesis-plus-gx-ra-casual']),
    extension: '.srm',
    maxBytes: 1024 * 1024,
    kind: 'battery',
  }),
  segaGG: Object.freeze({
    cores: Object.freeze(['segaGG', 'genesis_plus_gx', 'genesis-plus-gx-ra-casual']),
    extension: '.srm',
    maxBytes: 1024 * 1024,
    kind: 'battery',
  }),
  segaSG: Object.freeze({
    cores: Object.freeze(['segaSG', 'segaMS', 'genesis_plus_gx', 'genesis-plus-gx-ra-casual']),
    extension: '.srm',
    maxBytes: 1024 * 1024,
    kind: 'battery',
  }),
  sega32x: Object.freeze({
    cores: Object.freeze(['sega32x', 'picodrive', 'picodrive-ra-casual']),
    extension: '.srm',
    maxBytes: 1024 * 1024,
    kind: 'battery',
  }),
  '3do': Object.freeze({
    cores: Object.freeze(['3do', 'opera', 'opera-ra-casual']),
    extension: '.srm',
    maxBytes: 2 * 1024 * 1024,
    kind: 'battery',
  }),
  amstradcpc: Object.freeze({
    cores: Object.freeze(['amstradcpc', 'cap32', 'cap32-ra-casual']),
    extension: '.state',
    maxBytes: 8 * 1024 * 1024,
    kind: 'state',
  }),
  arduboy: Object.freeze({
    cores: Object.freeze(['arduboy', 'ardens', 'arduous', 'arduous-ra-casual']),
    extension: '.srm',
    maxBytes: 512 * 1024,
    kind: 'battery',
  }),
  jaguar: Object.freeze({
    cores: Object.freeze(['jaguar', 'virtualjaguar', 'virtualjaguar-ra-casual']),
    extension: '.srm',
    maxBytes: 2 * 1024 * 1024,
    kind: 'battery',
  }),
  colecovision: Object.freeze({
    cores: Object.freeze(['colecovision', 'coleco', 'gearcoleco', 'bluemsx', 'bluemsx-ra-casual']),
    extension: '.state',
    maxBytes: 8 * 1024 * 1024,
    kind: 'state',
  }),
  msx: Object.freeze({
    cores: Object.freeze(['msx', 'bluemsx', 'fmsx', 'bluemsx-ra-casual']),
    extension: '.state',
    maxBytes: 8 * 1024 * 1024,
    kind: 'state',
  }),
  msx2: Object.freeze({
    cores: Object.freeze(['msx2', 'bluemsx', 'fmsx', 'bluemsx-ra-casual']),
    extension: '.state',
    maxBytes: 8 * 1024 * 1024,
    kind: 'state',
  }),
  pokemini: Object.freeze({
    cores: Object.freeze(['pokemini', 'pokemini-ra-casual']),
    extension: '.srm',
    maxBytes: 512 * 1024,
    kind: 'battery',
  }),
  pc88: Object.freeze({
    cores: Object.freeze(['quasi88', 'quasi88-ra-casual']),
    extension: '.state',
    maxBytes: 8 * 1024 * 1024,
    kind: 'state',
  }),
  pce: Object.freeze({
    cores: Object.freeze(['pce', 'mednafen_pce', 'mednafen_pce_fast', 'mednafen_pce_fast-ra-casual']),
    extension: '.srm',
    maxBytes: 2 * 1024 * 1024,
    kind: 'battery',
  }),
  supergrafx: Object.freeze({
    cores: Object.freeze(['pce', 'mednafen_pce', 'geargrafx']),
    extension: '.srm',
    maxBytes: 2 * 1024 * 1024,
    kind: 'battery',
  }),
  pcecd: Object.freeze({
    cores: Object.freeze(['pcecd', 'pce', 'mednafen_pce', 'mednafen_pce_fast', 'mednafen_pce_fast-ra-casual']),
    extension: '.srm',
    maxBytes: 2 * 1024 * 1024,
    kind: 'battery',
  }),
  pcfx: Object.freeze({
    cores: Object.freeze(['pcfx', 'mednafen_pcfx', 'mednafen_pcfx-ra-casual']),
    extension: '.srm',
    maxBytes: 2 * 1024 * 1024,
    kind: 'battery',
  }),
  p2000: Object.freeze({
    cores: Object.freeze(['m2000']),
    extension: '.state',
    maxBytes: 8 * 1024 * 1024,
    kind: 'state',
  }),
  c64: Object.freeze({
    cores: Object.freeze(['vice_x64sc']),
    extension: '.state',
    maxBytes: 8 * 1024 * 1024,
    kind: 'state',
  }),
  c128: Object.freeze({
    cores: Object.freeze(['vice_x128']),
    extension: '.state',
    maxBytes: 8 * 1024 * 1024,
    kind: 'state',
  }),
  vic20: Object.freeze({
    cores: Object.freeze(['vice_xvic']),
    extension: '.state',
    maxBytes: 8 * 1024 * 1024,
    kind: 'state',
  }),
  pet: Object.freeze({
    cores: Object.freeze(['vice_xpet']),
    extension: '.state',
    maxBytes: 8 * 1024 * 1024,
    kind: 'state',
  }),
  plus4: Object.freeze({
    cores: Object.freeze(['vice_xplus4']),
    extension: '.state',
    maxBytes: 8 * 1024 * 1024,
    kind: 'state',
  }),
  zx81: Object.freeze({
    cores: Object.freeze(['81']),
    extension: '.state',
    maxBytes: 8 * 1024 * 1024,
    kind: 'state',
  }),
  zxspectrum: Object.freeze({
    cores: Object.freeze(['fuse']),
    extension: '.state',
    maxBytes: 8 * 1024 * 1024,
    kind: 'state',
  }),
  arcade: Object.freeze({
    cores: Object.freeze([
      'mame2003_plus',
      'mame2003',
      'fbneo',
      'fbalpha2012',
      'fbalpha2012_neogeo',
      'fbalpha2012_cps1',
      'fbalpha2012_cps2',
      'mame2000',
    ]),
    extension: '.state',
    maxBytes: 16 * 1024 * 1024,
    kind: 'state',
  }),
  neogeoaes: Object.freeze({
    cores: Object.freeze(['fbneo', 'fbalpha2012_neogeo']),
    extension: '.state',
    maxBytes: 16 * 1024 * 1024,
    kind: 'state',
  }),
  n64: Object.freeze({
    cores: Object.freeze(['n64', 'mupen64plus_next', 'mupen64plus_next-ra-casual', 'parallel_n64', 'parallel_n64-ra-casual']),
    extension: '.srm',
    maxBytes: 4 * 1024 * 1024,
    kind: 'battery',
  }),
  nds: Object.freeze({
    cores: Object.freeze(['nds', 'melonds']),
    extension: '.sav',
    maxBytes: 16 * 1024 * 1024,
    kind: 'battery',
  }),
  psx: Object.freeze({
    cores: Object.freeze(['psx', 'mednafen_psx_hw', 'beetle-psx-ra-casual']),
    extension: '.srm',
    maxBytes: 4 * 1024 * 1024,
    kind: 'battery',
  }),
  ps2: Object.freeze({
    cores: Object.freeze(['play', 'armsx2', 'pcsx2']),
    extension: '.ps2',
    maxBytes: 16 * 1024 * 1024,
    kind: 'memory-card',
  }),
  ps3: Object.freeze({
    cores: Object.freeze(['rpcs3']),
    extension: '.ps3save',
    maxBytes: 64 * 1024 * 1024,
    kind: 'native-bundle',
  }),
  '3ds': Object.freeze({
    cores: Object.freeze(['azahar']),
    extension: '.3dssave',
    maxBytes: 64 * 1024 * 1024,
    kind: 'native-bundle',
  }),
  wiiu: Object.freeze({
    cores: Object.freeze(['cemu']),
    extension: '.wiisave',
    maxBytes: 64 * 1024 * 1024,
    kind: 'native-bundle',
  }),
  vita: Object.freeze({
    cores: Object.freeze(['vita3k']),
    extension: '.vitasave',
    maxBytes: 64 * 1024 * 1024,
    kind: 'native-bundle',
  }),
  psp: Object.freeze({
    cores: Object.freeze(['psp', 'ppsspp']),
    extension: '.state',
    maxBytes: 64 * 1024 * 1024,
    kind: 'state',
  }),
  segaSaturn: Object.freeze({
    cores: Object.freeze(['segaSaturn', 'yabause', 'mednafen_saturn', 'mednafen_saturn-ra-casual']),
    extension: '.srm',
    maxBytes: 4 * 1024 * 1024,
    kind: 'battery',
  }),
  dreamcast: Object.freeze({
    cores: Object.freeze(['dreamcast', 'flycast']),
    extension: '.srm',
    maxBytes: 4 * 1024 * 1024,
    kind: 'battery',
  }),
  atari2600: Object.freeze({
    cores: Object.freeze(['stella2014', 'stella2014-ra-casual']),
    extension: '.srm',
    maxBytes: 512 * 1024,
    kind: 'battery',
  }),
  atari7800: Object.freeze({
    cores: Object.freeze(['prosystem', 'prosystem-ra-casual']),
    extension: '.srm',
    maxBytes: 512 * 1024,
    kind: 'battery',
  }),
  channelf: Object.freeze({
    cores: Object.freeze(['freechaf', 'freechaf-ra-casual']),
    extension: '.srm',
    maxBytes: 512 * 1024,
    kind: 'battery',
  }),
  intv: Object.freeze({
    cores: Object.freeze(['freeintv', 'freeintv-ra-casual']),
    extension: '.srm',
    maxBytes: 512 * 1024,
    kind: 'battery',
  }),
  lynx: Object.freeze({
    cores: Object.freeze(['handy', 'mednafen_lynx', 'handy-ra-casual']),
    extension: '.srm',
    maxBytes: 512 * 1024,
    kind: 'battery',
  }),
  ngp: Object.freeze({
    cores: Object.freeze(['mednafen_ngp', 'mednafen_ngp-ra-casual']),
    extension: '.srm',
    maxBytes: 512 * 1024,
    kind: 'battery',
  }),
  odyssey2: Object.freeze({
    cores: Object.freeze(['o2em', 'o2em-ra-casual']),
    extension: '.srm',
    maxBytes: 512 * 1024,
    kind: 'battery',
  }),
  vectrex: Object.freeze({
    cores: Object.freeze(['vecx', 'vecx-ra-casual']),
    extension: '.srm',
    maxBytes: 512 * 1024,
    kind: 'battery',
  }),
  vb: Object.freeze({
    cores: Object.freeze(['vb', 'beetle_vb', 'mednafen_vb', 'beetle_vb-ra-casual']),
    extension: '.srm',
    maxBytes: 512 * 1024,
    kind: 'battery',
  }),
  ws: Object.freeze({
    cores: Object.freeze(['ws', 'mednafen_wswan', 'mednafen_wswan-ra-casual']),
    extension: '.srm',
    maxBytes: 512 * 1024,
    kind: 'battery',
  }),
  scummvm: Object.freeze({
    cores: Object.freeze(['scummvm']),
    extension: '.scummvmsaves',
    maxBytes: 1900 * 1024,
    kind: 'native-bundle',
  }),
});

class SaveSyncError extends Error {
  constructor(message, code, statusCode = 400, details = {}) {
    super(message);
    this.name = 'SaveSyncError';
    this.code = code;
    this.statusCode = statusCode;
    this.details = details;
  }
}

function isCap32WebPlusSnapshot(buffer) {
  // RASTATE v1: MEM (SNA v3, 128 KiB, CPC+ and C32+ chunks), then END.
  const sna = 16;
  const plus = sna + 256 + 128 * 1024;
  const continuation = plus + 8 + 0x8f8;
  const end = continuation + 8 + 16;
  return buffer.length === end + 8
    && buffer.toString('latin1', 0, 7) === 'RASTATE' && buffer[7] === 1
    && buffer.toString('latin1', 8, 12) === 'MEM ' && buffer.readUInt32LE(12) === end - sna
    && buffer.toString('latin1', sna, sna + 8) === 'MV - SNA' && buffer[sna + 0x10] === 3
    && buffer.readUInt16LE(sna + 0x6b) === 128 && buffer[sna + 0x6d] === 4
    && buffer.toString('latin1', plus, plus + 4) === 'CPC+' && buffer.readUInt32LE(plus + 4) === 0x8f8
    && buffer.toString('latin1', continuation, continuation + 4) === 'C32+'
    && buffer.readUInt32LE(continuation + 4) === 16
    && buffer[continuation + 8] === 1 && buffer[continuation + 9] <= 15
    && buffer.toString('latin1', end, end + 4) === 'END ' && buffer.readUInt32LE(end + 4) === 0;
}

function normalizeText(value, label, maxLength = 200) {
  const normalized = String(value || '').normalize('NFC').trim();
  if (!normalized || normalized.length > maxLength || /[\u0000-\u001f\u007f]/.test(normalized)) {
    throw new SaveSyncError(`Invalid ${label}`, 'SAVE_SYNC_INVALID_TARGET', 400);
  }
  return normalized;
}

function normalizeIdentifier(value, label, maxLength = 80) {
  const normalized = normalizeText(value, label, maxLength);
  if (!ID_PATTERN.test(normalized) || normalized.includes('..')) {
    throw new SaveSyncError(`Invalid ${label}`, 'SAVE_SYNC_INVALID_TARGET', 400);
  }
  return normalized;
}

function normalizeUserId(value) {
  const userId = String(value || '').trim();
  if (!UUID_PATTERN.test(userId)) {
    throw new SaveSyncError('Invalid save owner', 'SAVE_SYNC_INVALID_OWNER', 400);
  }
  return userId.toLowerCase();
}

function normalizePositiveInteger(value, fallback, minimum = 1, maximum = Number.MAX_SAFE_INTEGER) {
  const parsed = Number(value);
  if (!Number.isSafeInteger(parsed) || parsed < minimum || parsed > maximum) return fallback;
  return parsed;
}

function normalizeBaseRevision(value) {
  if (value === undefined || value === null || value === '') return null;
  const parsed = Number(value);
  if (!Number.isSafeInteger(parsed) || parsed < 0) {
    throw new SaveSyncError('Invalid base save revision', 'SAVE_SYNC_INVALID_REVISION', 400);
  }
  return parsed;
}

function targetFor(systemId, coreId) {
  const system = normalizeIdentifier(systemId, 'system id', 64);
  const core = normalizeIdentifier(coreId, 'core id', 80);
  const target = SAVE_TARGETS[system];
  if (!target || !target.cores.includes(core)) {
    throw new SaveSyncError(
      'Automatic saves are not enabled for this system/core combination',
      'SAVE_SYNC_UNSUPPORTED_TARGET',
      409,
    );
  }
  return { systemId: system, coreId: core, ...target };
}

function validateNativeTitleSaveBundle(buffer, label, protocol) {
  const magic = Buffer.from(`EMUHUB-${protocol}-SAVE-1\n`);
  if (buffer.length > 64 * 1024 * 1024 || buffer.length < magic.length + 4
      || !buffer.subarray(0, magic.length).equals(magic)) {
    throw new SaveSyncError(`Invalid ${label} save bundle`, 'SAVE_SYNC_FORMAT_INVALID', 400);
  }
  let offset = magic.length;
  const count = buffer.readUInt32LE(offset);
  offset += 4;
  if (count < 1 || count > 256) {
    throw new SaveSyncError(`Invalid ${label} save file count`, 'SAVE_SYNC_FORMAT_INVALID', 400);
  }
  const seen = new Set();
  for (let i = 0; i < count; i += 1) {
    if (offset + 2 > buffer.length) throw new SaveSyncError(`Truncated ${label} save bundle`, 'SAVE_SYNC_FORMAT_INVALID', 400);
    const nameLength = buffer.readUInt16LE(offset);
    offset += 2;
    if (nameLength < 1 || nameLength > 1024 || offset + nameLength + 4 > buffer.length) {
      throw new SaveSyncError(`Invalid ${label} save path`, 'SAVE_SYNC_FORMAT_INVALID', 400);
    }
    const name = buffer.subarray(offset, offset + nameLength).toString('utf8');
    offset += nameLength;
    if (Buffer.byteLength(name, 'utf8') !== nameLength || name.startsWith('/') || /[\u0000-\u001f\u007f<>:"\\|?*]/.test(name)
        || name.split('/').some((part) => !part || part === '.' || part === '..' || /[. ]$/.test(part))
        || seen.has(name)) {
      throw new SaveSyncError(`Unsafe ${label} save path`, 'SAVE_SYNC_FORMAT_INVALID', 400);
    }
    if (protocol === 'THREEDS' && !/^(?:title|extdata)\/.+/.test(name)) {
      throw new SaveSyncError('3DS save path is outside its title data', 'SAVE_SYNC_FORMAT_INVALID', 400);
    }
    seen.add(name);
    const fileLength = buffer.readUInt32LE(offset);
    offset += 4;
    if (fileLength > buffer.length - offset) {
      throw new SaveSyncError(`Truncated ${label} save file`, 'SAVE_SYNC_FORMAT_INVALID', 400);
    }
    offset += fileLength;
  }
  if (offset !== buffer.length) {
    throw new SaveSyncError(`Trailing ${label} save data`, 'SAVE_SYNC_FORMAT_INVALID', 400);
  }
  return seen;
}

function validatePs3NativeSaveBundle(buffer) {
  const paths = validateNativeTitleSaveBundle(buffer, 'PS3', 'PS3');
  const saveIds = new Set();
  const metadataIds = new Set();
  const normalizedPaths = new Set();
  for (const name of paths) {
    const match = /^savedata\/([A-Za-z0-9][A-Za-z0-9._-]{0,79})\/(.+)$/.exec(name);
    const normalizedPath = name.toLowerCase();
    if (!match || match[1].includes('..') || name.split('/').length > 8
        || normalizedPaths.has(normalizedPath)) {
      throw new SaveSyncError('PS3 bundle must contain only title savedata files', 'SAVE_SYNC_FORMAT_INVALID', 400);
    }
    normalizedPaths.add(normalizedPath);
    saveIds.add(match[1]);
    if (match[2] === 'PARAM.SFO') metadataIds.add(match[1]);
  }
  if (saveIds.size > 32 || [...saveIds].some((saveId) => !metadataIds.has(saveId))) {
    throw new SaveSyncError('Each PS3 save directory needs PARAM.SFO', 'SAVE_SYNC_FORMAT_INVALID', 400);
  }
}

function validateVitaNativeSaveBundle(buffer) {
  validateNativeTitleSaveBundle(buffer, 'Vita', 'VITA');
}

function validateWiiuNativeSaveBundle(buffer) {
  validateNativeTitleSaveBundle(buffer, 'Wii U', 'WIIU');
}

function validate3dsNativeSaveBundle(buffer) {
  validateNativeTitleSaveBundle(buffer, '3DS', 'THREEDS');
}

function validateScummVMNativeSaveBundle(buffer) {
  let bundle;
  try {
    bundle = JSON.parse(buffer.toString('utf8'));
  } catch (_error) {
    throw new SaveSyncError('Invalid ScummVM native save bundle', 'SAVE_SYNC_FORMAT_INVALID', 400);
  }
  if (
    !bundle
    || typeof bundle !== 'object'
    || Array.isArray(bundle)
    || bundle.format !== SCUMMVM_SAVE_BUNDLE_FORMAT
    || !Array.isArray(bundle.files)
    || bundle.files.length < 1
    || bundle.files.length > SCUMMVM_SAVE_BUNDLE_MAX_FILES
  ) {
    throw new SaveSyncError('Invalid ScummVM native save bundle', 'SAVE_SYNC_FORMAT_INVALID', 400);
  }

  let totalBytes = 0;
  const paths = new Set();
  for (const entry of bundle.files) {
    const relativePath = typeof entry?.path === 'string' ? entry.path : '';
    const segments = relativePath.split('/');
    if (
      !relativePath
      || relativePath.length > 320
      || relativePath.startsWith('/')
      || relativePath.includes('\\')
      || /[\u0000-\u001f\u007f]/.test(relativePath)
      || segments.some((segment) => !segment || segment === '.' || segment === '..' || segment.length > 120)
      || paths.has(relativePath)
    ) {
      throw new SaveSyncError('Invalid ScummVM save path', 'SAVE_SYNC_FORMAT_INVALID', 400);
    }
    paths.add(relativePath);

    const encoded = typeof entry?.bytes === 'string' ? entry.bytes : '';
    if (!STRICT_BASE64_PATTERN.test(encoded)) {
      throw new SaveSyncError('Invalid ScummVM save data', 'SAVE_SYNC_FORMAT_INVALID', 400);
    }
    const decodedBytes = Buffer.from(encoded, 'base64').length;
    totalBytes += decodedBytes;
    if (decodedBytes > SCUMMVM_SAVE_FILE_MAX_BYTES || totalBytes > SCUMMVM_SAVE_RAW_MAX_BYTES) {
      throw new SaveSyncError('ScummVM native saves exceed the content limit', 'SAVE_SYNC_FORMAT_INVALID', 413);
    }
  }
  return bundle;
}

function hashBuffer(buffer) {
  return crypto.createHash('sha256').update(buffer).digest('hex');
}

function hashSegment(value) {
  return crypto.createHash('sha256').update(String(value), 'utf8').digest('hex').slice(0, 32);
}

function hardenFile(pathname) {
  try {
    fs.chmodSync(pathname, 0o600);
  } catch (error) {
    if (error?.code !== 'ENOENT') throw error;
  }
}

function fsyncDirectory(directory) {
  let descriptor;
  try {
    descriptor = fs.openSync(directory, fs.constants.O_RDONLY);
    fs.fsyncSync(descriptor);
  } finally {
    if (descriptor !== undefined) fs.closeSync(descriptor);
  }
}

function assertSafeDirectory(directory, label = 'save directory') {
  const stats = fs.lstatSync(directory);
  if (!stats.isDirectory() || stats.isSymbolicLink()) {
    throw new SaveSyncError(`Unsafe ${label}`, 'SAVE_SYNC_STORAGE_PATH', 500);
  }
}

function assertSafeStorageParents(rootPath, targetPath, { create = false } = {}) {
  const root = path.resolve(rootPath);
  const target = path.resolve(targetPath);
  if (target !== root && !target.startsWith(`${root}${path.sep}`)) {
    throw new SaveSyncError('Invalid save storage path', 'SAVE_SYNC_STORAGE_PATH', 500);
  }
  assertSafeDirectory(root, 'save storage root');
  const relativeParent = path.relative(root, path.dirname(target));
  let current = root;
  for (const segment of relativeParent.split(path.sep).filter(Boolean)) {
    current = path.join(current, segment);
    if (!fs.existsSync(current)) {
      if (!create) break;
      try {
        fs.mkdirSync(current, { mode: 0o700 });
      } catch (error) {
        if (error?.code !== 'EEXIST') throw error;
      }
    }
    assertSafeDirectory(current);
  }
}

function atomicWritePrivateFile(rootPath, finalPath, buffer) {
  const directory = path.dirname(finalPath);
  assertSafeStorageParents(rootPath, finalPath, { create: true });
  const tempPath = path.join(directory, `.${path.basename(finalPath)}.${crypto.randomUUID()}.tmp`);
  let descriptor;
  try {
    descriptor = fs.openSync(tempPath, fs.constants.O_CREAT | fs.constants.O_EXCL | fs.constants.O_WRONLY, 0o600);
    fs.writeFileSync(descriptor, buffer);
    fs.fsyncSync(descriptor);
    fs.closeSync(descriptor);
    descriptor = undefined;
    fs.renameSync(tempPath, finalPath);
    hardenFile(finalPath);
    fsyncDirectory(directory);
  } catch (error) {
    if (descriptor !== undefined) {
      try { fs.closeSync(descriptor); } catch {}
    }
    try { fs.unlinkSync(tempPath); } catch {}
    throw error;
  }
}

const SAVE_CLIENTS = new Set(['web', 'ps5-native', 'desktop-windows', 'desktop-macos', 'ios', 'android', 'firetv', 'webos']);

function publicVersion(row, extra = {}) {
  if (!row) return null;
  return {
    id: row.id,
    systemId: row.system_id,
    gameKey: row.game_key,
    title: row.title,
    coreId: row.core_id,
    kind: row.kind,
    revision: Number(row.revision),
    baseRevision: row.base_revision === null ? null : Number(row.base_revision),
    sha256: row.sha256,
    size: Number(row.size_bytes),
    sizeBytes: Number(row.size_bytes),
    status: row.status,
    sourceClient: row.source_client || 'unknown',
    createdAt: row.created_at,
    updatedAt: row.created_at,
    fileName: `${row.core_id}-${row.kind}-r${String(row.revision).padStart(6, '0')}${row.extension}`,
    ...extra,
  };
}

class SaveSyncStore {
  constructor({
    dataDir,
    configDir,
    databasePath = '',
    quotaBytes = DEFAULT_QUOTA_BYTES,
    retentionPerGame = DEFAULT_RETENTION_PER_GAME,
    ticketTtlMs = DEFAULT_TICKET_TTL_MS,
    now = () => Date.now(),
  } = {}) {
    if (typeof dataDir !== 'string' || !dataDir.trim() || typeof configDir !== 'string' || !configDir.trim()) {
      throw new TypeError('dataDir and configDir are required');
    }
    this.dataDir = path.resolve(dataDir);
    this.configDir = path.resolve(configDir);
    this.databasePath = databasePath === ':memory:'
      ? ':memory:'
      : path.resolve(databasePath || path.join(this.configDir, DATABASE_FILENAME));
    this.quotaBytes = normalizePositiveInteger(quotaBytes, DEFAULT_QUOTA_BYTES, 1024, 16 * 1024 * 1024 * 1024);
    this.retentionPerGame = normalizePositiveInteger(retentionPerGame, DEFAULT_RETENTION_PER_GAME, 1, 500);
    this.ticketTtlMs = normalizePositiveInteger(ticketTtlMs, DEFAULT_TICKET_TTL_MS, 60 * 1000, 24 * 60 * 60 * 1000);
    this.now = now;
    this.tickets = new Map();
    this.closed = false;
    fs.mkdirSync(this.dataDir, { recursive: true });
    fs.mkdirSync(this.configDir, { recursive: true });
    assertSafeDirectory(this.dataDir, 'save storage root');
    assertSafeDirectory(this.configDir, 'save configuration root');
    this.db = new DatabaseSync(this.databasePath);
    this.db.exec('PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000; PRAGMA synchronous = FULL;');
    if (this.databasePath !== ':memory:') this.db.exec('PRAGMA journal_mode = WAL;');
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS save_versions (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        system_id TEXT NOT NULL,
        game_key TEXT NOT NULL,
        title TEXT NOT NULL,
        core_id TEXT NOT NULL,
        kind TEXT NOT NULL,
        extension TEXT NOT NULL,
        revision INTEGER NOT NULL,
        base_revision INTEGER,
        sha256 TEXT NOT NULL,
        size_bytes INTEGER NOT NULL,
        relative_path TEXT NOT NULL UNIQUE,
        status TEXT NOT NULL CHECK (status IN ('current', 'history', 'conflict')),
        is_current INTEGER NOT NULL CHECK (is_current IN (0, 1)),
        created_at TEXT NOT NULL,
        UNIQUE (user_id, system_id, game_key, core_id, revision)
      ) STRICT;
      CREATE UNIQUE INDEX IF NOT EXISTS save_versions_current_idx
        ON save_versions(user_id, system_id, game_key, core_id)
        WHERE is_current = 1;
      CREATE INDEX IF NOT EXISTS save_versions_inventory_idx
        ON save_versions(user_id, created_at DESC);
      CREATE INDEX IF NOT EXISTS save_versions_slot_idx
        ON save_versions(user_id, system_id, game_key, core_id, revision DESC);
    `);
    // Admin and Web can open the same pre-upgrade database simultaneously.
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const columns = this.db.prepare('PRAGMA table_info(save_versions)').all().map(c => c.name);
      if (!columns.includes('source_client')) this.db.exec("ALTER TABLE save_versions ADD COLUMN source_client TEXT NOT NULL DEFAULT 'unknown'");
      if (!columns.includes('history_order')) this.db.exec('ALTER TABLE save_versions ADD COLUMN history_order INTEGER');
      this.db.exec('COMMIT');
    } catch (error) {
      this.db.exec('ROLLBACK');
      throw error;
    }
    if (this.databasePath !== ':memory:') {
      for (const suffix of ['', '-wal', '-shm']) hardenFile(`${this.databasePath}${suffix}`);
    }
  }

  close() {
    if (this.closed) return;
    this.tickets.clear();
    this.db.close();
    this.closed = true;
  }

  describeTarget(systemId, coreId) {
    const target = targetFor(systemId, coreId);
    return {
      systemId: target.systemId,
      coreId: target.coreId,
      kind: target.kind,
      extension: target.extension,
      maxBytes: target.maxBytes,
    };
  }

  _storageCore(ownerId, game, target) {
    const aliases = target.kind === 'battery'
      && BATTERY_FAMILIES[target.systemId]?.find(ids => ids.includes(target.coreId));
    if (!aliases) return target.coreId;

    // Reuse the original slot and all of its history, without moving files.
    const rows = this.db.prepare(`
      SELECT DISTINCT core_id FROM save_versions
      WHERE user_id = ? AND system_id = ? AND game_key = ?
    `).all(ownerId, target.systemId, game).filter(row => aliases.includes(row.core_id));
    if (!rows.length) return aliases[0];
    if (rows.length === 1) return rows[0].core_id;
    // Independent histories have unrelated revision numbers.
    if (rows.some(row => row.core_id === target.coreId)) return target.coreId;
    throw new SaveSyncError('Multiple saves exist for this game. Review them in Saves before syncing.',
      'SAVE_SYNC_AMBIGUOUS_SLOT', 409);
  }

  issueTicket({ userId, systemId, gameKey, title = '', coreId, snapshotFormat = '', sourceClient = '', pairId = '' } = {}) {
    const ownerId = normalizeUserId(userId);
    const game = normalizeText(gameKey, 'game key');
    const resolvedTitle = normalizeText(title || game, 'game title');
    const target = targetFor(systemId, coreId);
    // Only a server-qualified Web launch may opt in; never accept this from a client body.
    if (snapshotFormat && (snapshotFormat !== CAP32_WEB_PLUS_FORMAT || target.systemId !== 'amstradcpc' || target.coreId !== 'cap32')) {
      throw new SaveSyncError('Unsupported automatic snapshot format', 'SAVE_SYNC_SNAPSHOT_FORMAT', 409);
    }
    this._pruneTickets();
    while (this.tickets.size >= MAX_ACTIVE_TICKETS) {
      this.tickets.delete(this.tickets.keys().next().value);
    }
    const storageCore = this._storageCore(ownerId, game, target);
    const token = crypto.randomBytes(32).toString('base64url');
    const issuedAt = this.now();
    const ticket = {
      userId: ownerId,
      systemId: target.systemId,
      gameKey: game,
      title: resolvedTitle,
      coreId: storageCore,
      launchCoreId: target.coreId,
      sourceClient: SAVE_CLIENTS.has(sourceClient) ? sourceClient : 'unknown',
      pairId,
      kind: target.kind,
      extension: target.extension,
      maxBytes: target.maxBytes,
      ...(snapshotFormat ? { snapshotFormat } : {}),
      issuedAt,
      expiresAt: issuedAt + this.ticketTtlMs,
    };
    this.tickets.set(hashBuffer(Buffer.from(token)), ticket);
    const latest = this.getCurrent(ownerId, target.systemId, game, storageCore);
    const conflicts = this.db.prepare(`
      SELECT * FROM save_versions WHERE user_id = ? AND system_id = ? AND game_key = ?
      AND core_id = ? AND status = 'conflict' ORDER BY revision LIMIT 10
    `).all(ownerId, target.systemId, game, storageCore).map(row => publicVersion(row));
    return {
      token,
      expiresAt: new Date(ticket.expiresAt).toISOString(),
      target: this.describeTarget(target.systemId, target.coreId),
      latest,
      conflicts,
    };
  }

  verifyTicket(token, expectedUserId = '') {
    this._pruneTickets();
    const rawToken = String(token || '').trim();
    if (!/^[A-Za-z0-9_-]{43}$/.test(rawToken)) return null;
    const key = hashBuffer(Buffer.from(rawToken));
    const ticket = this.tickets.get(key);
    if (!ticket || ticket.expiresAt <= this.now()) {
      this.tickets.delete(key);
      return null;
    }
    if (expectedUserId && ticket.userId !== normalizeUserId(expectedUserId)) return null;
    return { ...ticket };
  }

  revokeTicket(token) {
    const rawToken = String(token || '').trim();
    if (!rawToken) return false;
    return this.tickets.delete(hashBuffer(Buffer.from(rawToken)));
  }

  getCurrent(userId, systemId, gameKey, coreId) {
    const ownerId = normalizeUserId(userId);
    const system = normalizeIdentifier(systemId, 'system id', 64);
    const game = normalizeText(gameKey, 'game key');
    const core = normalizeIdentifier(coreId, 'core id', 80);
    const row = this.db.prepare(`
      SELECT * FROM save_versions
      WHERE user_id = ? AND system_id = ? AND game_key = ? AND core_id = ? AND is_current = 1
    `).get(ownerId, system, game, core);
    if (!row) return null;
    return publicVersion(row, {
      downloadUrl: `/api/remote/saves/versions/${encodeURIComponent(row.id)}`,
    });
  }

  readCurrentForTicket(token, expectedUserId) {
    const ticket = this.verifyTicket(token, expectedUserId);
    if (!ticket) throw new SaveSyncError('Save session is invalid or expired', 'SAVE_SYNC_TICKET_INVALID', 401);
    this._assertTicketActive(ticket);
    const row = this.db.prepare(`
      SELECT * FROM save_versions
      WHERE user_id = ? AND system_id = ? AND game_key = ? AND core_id = ? AND is_current = 1
    `).get(ticket.userId, ticket.systemId, ticket.gameKey, ticket.coreId);
    if (!row) return null;
    const buffer = this._readVersionBuffer(row);
    this._assertCompatibleCurrentSnapshot(ticket, buffer);
    const active = this.tickets.get(hashBuffer(Buffer.from(String(token).trim())));
    if (active) active.readRevision = row.revision;
    return { version: publicVersion(row), buffer };
  }

  _assertCompatibleCurrentSnapshot(ticket, buffer) {
    if (ticket.snapshotFormat === CAP32_WEB_PLUS_FORMAT && !isCap32WebPlusSnapshot(buffer)) {
      throw new SaveSyncError(
        'This older save is not compatible with automatic restore. The existing revision is preserved.',
        'SAVE_SYNC_CAP32_LEGACY_PROTECTED',
        409,
      );
    }
  }

  syncForTicket(token, expectedUserId, body, { baseRevision = null } = {}) {
    const ticket = this.verifyTicket(token, expectedUserId);
    if (!ticket) throw new SaveSyncError('Save session is invalid or expired', 'SAVE_SYNC_TICKET_INVALID', 401);
    this._assertTicketActive(ticket);
    // Native clients validate both entries of a 409 against the launch core.
    const replyVersion = row => publicVersion(row, { coreId: ticket.launchCoreId });
    const buffer = Buffer.isBuffer(body) ? body : Buffer.from(body || []);
    if (ticket.systemId === 'cdi' && ticket.coreId === 'same_cdi' && buffer.length !== 8192) {
      throw new SaveSyncError('Expected exactly 8192 bytes of SAME CD-i NVRAM', 'SAVE_SYNC_SIZE_INVALID', 422);
    }
    if (buffer.length < 1 || buffer.length > ticket.maxBytes) {
      throw new SaveSyncError(
        `Save must be between 1 and ${ticket.maxBytes} bytes for this runtime`,
        'SAVE_SYNC_SIZE_INVALID',
        413,
      );
    }
    if (ticket.snapshotFormat === CAP32_WEB_PLUS_FORMAT && !isCap32WebPlusSnapshot(buffer)) {
      throw new SaveSyncError('Snapshot does not match the supported cap32 Plus format', 'SAVE_SYNC_CAP32_SNAPSHOT_INVALID', 422);
    }
    if (ticket.kind === 'native-bundle' && ticket.systemId === 'scummvm') {
      validateScummVMNativeSaveBundle(buffer);
    }
    if (ticket.kind === 'native-bundle' && ticket.systemId === 'vita') {
      validateVitaNativeSaveBundle(buffer);
    }
    if (ticket.kind === 'native-bundle' && ticket.systemId === 'wiiu') {
      validateWiiuNativeSaveBundle(buffer);
    }
    if (ticket.kind === 'native-bundle' && ticket.systemId === '3ds') {
      validate3dsNativeSaveBundle(buffer);
    }
    if (ticket.kind === 'native-bundle' && ticket.systemId === 'ps3') {
      validatePs3NativeSaveBundle(buffer);
    }
    const parsedBaseRevision = normalizeBaseRevision(baseRevision);
    const sha256 = hashBuffer(buffer);
    const nowIso = new Date(this.now()).toISOString();
    const id = crypto.randomUUID();
    let row;
    let current;
    let conflict = false;
    let finalPath = '';
    this.db.exec('BEGIN IMMEDIATE;');
    try {
      current = this.db.prepare(`
        SELECT * FROM save_versions
        WHERE user_id = ? AND system_id = ? AND game_key = ? AND core_id = ? AND is_current = 1
      `).get(ticket.userId, ticket.systemId, ticket.gameKey, ticket.coreId);
      // A slot may have been started by any of the mGBA runtimes, even when
      // the stored id matches this launch. Never truncate or pad SRAM.
      if (current && ticket.systemId === 'gba' && ticket.kind === 'battery'
          && current.size_bytes !== buffer.length) {
        throw new SaveSyncError('The GBA save size changed between cores. The previous save is unchanged.',
          'SAVE_SYNC_INCOMPATIBLE_SIZE', 409);
      }
      if (current && ticket.snapshotFormat === CAP32_WEB_PLUS_FORMAT) {
        this._assertCompatibleCurrentSnapshot(ticket, this._readVersionBuffer(current));
      }
      if (current && current.sha256 === sha256) {
        this.db.exec('COMMIT;');
        return { deduplicated: true, conflict: false, version: replyVersion(current) };
      }
      conflict = current
        ? parsedBaseRevision !== Number(current.revision)
        : parsedBaseRevision !== null && parsedBaseRevision !== 0;
      if (conflict && !current) {
        throw new SaveSyncError('No current save matches that revision. Keep your local copy.',
          'SAVE_SYNC_BASE_MISSING', 409);
      }
      // A retry is never a new branch. An ordinary late upload stays in History;
      // two sessions that actually loaded the same save and edited it need a choice.
      const late = current && parsedBaseRevision !== null && parsedBaseRevision < current.revision;
      if (conflict) {
        const archived = this.db.prepare(`
          SELECT * FROM save_versions
          WHERE user_id = ? AND system_id = ? AND game_key = ? AND core_id = ?
            AND sha256 = ? AND is_current = 0 AND (base_revision IS ? OR revision = ?)
          ORDER BY revision DESC LIMIT 1
        `).get(ticket.userId, ticket.systemId, ticket.gameKey, ticket.coreId, sha256, parsedBaseRevision, parsedBaseRevision);
        if (archived) {
          this._readVersionBuffer(archived);
          this.db.exec('COMMIT;');
          return { deduplicated: true, conflict: true, version: replyVersion(archived), current: replyVersion(current) };
        }
      }
      const concurrentEdit = late && ticket.readRevision === parsedBaseRevision
        && current.base_revision === parsedBaseRevision && ticket.sourceClient !== 'unknown';
      this._enforceQuota(ticket.userId, buffer.length);
      const latestRevision = Number(this.db.prepare(`
        SELECT MAX(revision) AS revision FROM save_versions
        WHERE user_id = ? AND system_id = ? AND game_key = ? AND core_id = ?
      `).get(ticket.userId, ticket.systemId, ticket.gameKey, ticket.coreId)?.revision || 0);
      const revision = latestRevision + 1;
      const relativePath = this._relativeVersionPath(ticket, revision, id);
      finalPath = this._resolveStoragePath(relativePath);
      atomicWritePrivateFile(this.dataDir, finalPath, buffer);
      if (!conflict) {
        this.db.prepare(`
          UPDATE save_versions SET status = 'history', is_current = 0
          WHERE user_id = ? AND system_id = ? AND game_key = ? AND core_id = ? AND is_current = 1
        `).run(ticket.userId, ticket.systemId, ticket.gameKey, ticket.coreId);
      }
      this.db.prepare(`
        INSERT INTO save_versions (
          id, user_id, system_id, game_key, title, core_id, kind, extension,
          revision, base_revision, sha256, size_bytes, relative_path,
          status, is_current, created_at, source_client
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        id,
        ticket.userId,
        ticket.systemId,
        ticket.gameKey,
        ticket.title,
        ticket.coreId,
        ticket.kind,
        ticket.extension,
        revision,
        parsedBaseRevision,
        sha256,
        buffer.length,
        relativePath,
        late && !concurrentEdit ? 'history' : conflict ? 'conflict' : 'current',
        conflict ? 0 : 1,
        nowIso,
        ticket.sourceClient,
      );
      row = this.db.prepare('SELECT * FROM save_versions WHERE id = ?').get(id);
      this.db.exec('COMMIT;');
    } catch (error) {
      try { this.db.exec('ROLLBACK;'); } catch {}
      if (finalPath) {
        try { fs.unlinkSync(finalPath); } catch {}
      }
      throw error;
    }
    this._pruneSlot(ticket);
    return {
      deduplicated: false,
      conflict,
      version: replyVersion(row),
      current: replyVersion(conflict ? current : row),
    };
  }

  listInventory(userId) {
    const ownerId = normalizeUserId(userId);
    return this.db.prepare(`
      SELECT current.*,
        (SELECT COUNT(*) FROM save_versions all_versions
          WHERE all_versions.user_id = current.user_id
            AND all_versions.system_id = current.system_id
            AND all_versions.game_key = current.game_key
            AND all_versions.core_id = current.core_id) AS version_count,
        (SELECT COUNT(*) FROM save_versions conflicts
          WHERE conflicts.user_id = current.user_id
            AND conflicts.system_id = current.system_id
            AND conflicts.game_key = current.game_key
            AND conflicts.core_id = current.core_id
            AND conflicts.status = 'conflict') AS conflict_count
      FROM save_versions current
      WHERE current.user_id = ? AND current.is_current = 1
      ORDER BY current.created_at DESC
      LIMIT 500
    `).all(ownerId).map((row) => publicVersion(row, {
      versionCount: Number(row.version_count || 1),
      conflictCount: Number(row.conflict_count || 0),
      downloadUrl: `/api/remote/saves/versions/${encodeURIComponent(row.id)}`,
    }));
  }

  setRetentionPerGame(value, { prune = false } = {}) {
    this.retentionPerGame = normalizePositiveInteger(value, DEFAULT_RETENTION_PER_GAME, 1, 500);
    if (prune) {
      const slots = this.db.prepare(`
        SELECT DISTINCT user_id, system_id, game_key, core_id, kind, extension, title
        FROM save_versions
      `).all();
      for (const slot of slots) this._pruneSlot({
        userId: slot.user_id,
        systemId: slot.system_id,
        gameKey: slot.game_key,
        coreId: slot.core_id,
        kind: slot.kind,
        extension: slot.extension,
        title: slot.title,
      });
    }
    return this.retentionPerGame;
  }

  listVersionsForUser(userId, versionId) {
    const ownerId = normalizeUserId(userId);
    const id = String(versionId || '').trim();
    if (!UUID_PATTERN.test(id)) return [];
    const slot = this.db.prepare('SELECT * FROM save_versions WHERE id = ? AND user_id = ?').get(id, ownerId);
    if (!slot) return [];
    return this.db.prepare(`
      SELECT * FROM save_versions
      WHERE user_id = ? AND system_id = ? AND game_key = ? AND core_id = ?
      ORDER BY is_current DESC, revision DESC
    `).all(ownerId, slot.system_id, slot.game_key, slot.core_id).map((row) => publicVersion(row, {
      downloadUrl: `/api/remote/saves/versions/${encodeURIComponent(row.id)}`,
      current: Number(row.is_current) === 1,
    }));
  }

  deleteSlotForUser(userId, versionId, slotHint = null) {
    const ownerId = normalizeUserId(userId);
    const id = String(versionId || '').trim();
    let slot = UUID_PATTERN.test(id)
      ? this.db.prepare('SELECT * FROM save_versions WHERE id = ? AND user_id = ?').get(id, ownerId)
      : null;
    // Inventory IDs identify a retained revision, not the logical save slot.
    // An actively running game can upload and prune that revision between the
    // Profile inventory read and the user's confirmed delete. Resolve that
    // race by the same owner-bound slot tuple supplied by the inventory row.
    if (!slot && slotHint && typeof slotHint === 'object') {
      const hintedSystemId = String(slotHint.systemId || '').trim().slice(0, 128);
      const hintedGameKey = String(slotHint.gameKey || '').trim().slice(0, 1024);
      const hintedCoreId = String(slotHint.coreId || '').trim().slice(0, 128);
      if (hintedSystemId && hintedGameKey && hintedCoreId) {
        slot = this.db.prepare(`
          SELECT * FROM save_versions
          WHERE user_id = ? AND system_id = ? AND game_key = ? AND core_id = ?
          ORDER BY is_current DESC, revision DESC
          LIMIT 1
        `).get(ownerId, hintedSystemId, hintedGameKey, hintedCoreId);
      }
    }
    if (!slot) return null;
    const rows = this.db.prepare(`
      SELECT * FROM save_versions
      WHERE user_id = ? AND system_id = ? AND game_key = ? AND core_id = ?
      ORDER BY revision DESC
    `).all(ownerId, slot.system_id, slot.game_key, slot.core_id);
    const storedPaths = rows.map((row) => {
      const targetPath = this._resolveStoragePath(row.relative_path);
      assertSafeStorageParents(this.dataDir, targetPath);
      return targetPath;
    });

    this.db.exec('BEGIN IMMEDIATE;');
    try {
      this.db.prepare(`
        DELETE FROM save_versions
        WHERE user_id = ? AND system_id = ? AND game_key = ? AND core_id = ?
      `).run(ownerId, slot.system_id, slot.game_key, slot.core_id);
      this.db.exec('COMMIT;');
    } catch (error) {
      try { this.db.exec('ROLLBACK;'); } catch {}
      throw error;
    }

    for (const [ticketKey, ticket] of this.tickets) {
      if (
        ticket.userId === ownerId
        && ticket.systemId === slot.system_id
        && ticket.gameKey === slot.game_key
        && ticket.coreId === slot.core_id
      ) {
        this.tickets.delete(ticketKey);
      }
    }
    for (const targetPath of storedPaths) {
      try { fs.unlinkSync(targetPath); } catch (error) {
        if (error?.code !== 'ENOENT') {
          console.warn('[EmuHub Save Sync] Deleted save metadata but could not remove storage file:', targetPath, error);
        }
      }
    }
    return {
      deletedVersions: rows.length,
      systemId: slot.system_id,
      gameKey: slot.game_key,
      coreId: slot.core_id,
    };
  }

  invalidateSystemSessions(systemId, { code = 'SAVE_SYNC_DISABLED' } = {}) {
    const system = normalizeIdentifier(systemId, 'system id', 64);
    const invalidationCode = code === 'SAVE_SYNC_RESET' ? code : 'SAVE_SYNC_DISABLED';
    let invalidatedSessions = 0;
    for (const ticket of this.tickets.values()) {
      if (ticket.systemId !== system) continue;
      ticket.invalidatedCode = invalidationCode;
      ticket.invalidatedAt = this.now();
      invalidatedSessions += 1;
    }
    return invalidatedSessions;
  }

  deleteSystemData(systemId) {
    const system = normalizeIdentifier(systemId, 'system id', 64);
    const rows = this.db.prepare(`
      SELECT * FROM save_versions
      WHERE system_id = ?
      ORDER BY user_id, game_key, core_id, revision DESC
    `).all(system);
    const storedPaths = rows.map((row) => {
      const targetPath = this._resolveStoragePath(row.relative_path);
      assertSafeStorageParents(this.dataDir, targetPath);
      return targetPath;
    });
    const deletedSlots = new Set(rows.map((row) => (
      `${row.user_id}\u0000${row.game_key}\u0000${row.core_id}`
    ))).size;

    this.db.exec('BEGIN IMMEDIATE;');
    try {
      this.db.prepare('DELETE FROM save_versions WHERE system_id = ?').run(system);
      this.db.exec('COMMIT;');
    } catch (error) {
      try { this.db.exec('ROLLBACK;'); } catch {}
      throw error;
    }

    const invalidatedSessions = this.invalidateSystemSessions(system, { code: 'SAVE_SYNC_RESET' });
    for (const targetPath of storedPaths) {
      try { fs.unlinkSync(targetPath); } catch (error) {
        if (error?.code !== 'ENOENT') {
          console.warn('[EmuHub Save Sync] Reset save metadata but could not remove storage file:', targetPath, error);
        }
      }
    }
    return {
      systemId: system,
      deletedSlots,
      deletedVersions: rows.length,
      invalidatedSessions,
    };
  }

  deleteUserData(userId) {
    const ownerId = normalizeUserId(userId);
    const rows = this.db.prepare('SELECT relative_path FROM save_versions WHERE user_id = ?').all(ownerId);
    const userRoot = path.resolve(this.dataDir, 'users', ownerId);
    const usersRoot = path.resolve(this.dataDir, 'users');
    if (!userRoot.startsWith(`${usersRoot}${path.sep}`)) {
      throw new SaveSyncError('Invalid user save root', 'SAVE_SYNC_STORAGE_PATH', 500);
    }
    for (const row of rows) {
      const targetPath = this._resolveStoragePath(row.relative_path);
      if (!targetPath.startsWith(`${userRoot}${path.sep}`)) {
        throw new SaveSyncError('Save record is outside the user storage root', 'SAVE_SYNC_STORAGE_PATH', 500);
      }
    }

    let stagedRoot = '';
    if (fs.existsSync(userRoot)) {
      if (fs.lstatSync(userRoot).isSymbolicLink()) {
        throw new SaveSyncError('User save root cannot be a symbolic link', 'SAVE_SYNC_STORAGE_PATH', 500);
      }
      stagedRoot = path.join(usersRoot, `.deleting-${ownerId}-${crypto.randomUUID()}`);
      fs.renameSync(userRoot, stagedRoot);
    }

    try {
      this.db.exec('BEGIN IMMEDIATE');
      this.db.prepare('DELETE FROM save_versions WHERE user_id = ?').run(ownerId);
      this.db.exec('COMMIT');
    } catch (error) {
      try { this.db.exec('ROLLBACK'); } catch {}
      if (stagedRoot && fs.existsSync(stagedRoot) && !fs.existsSync(userRoot)) {
        fs.renameSync(stagedRoot, userRoot);
      }
      throw error;
    }

    for (const [token, ticket] of this.tickets) {
      if (ticket.userId === ownerId) this.tickets.delete(token);
    }
    if (stagedRoot) fs.rmSync(stagedRoot, { recursive: true, force: true });
    return { deletedVersions: rows.length };
  }

  resolveConflictForUser(userId, versionId, { expectedCurrentId, keep, ticket } = {}) {
    if (!UUID_PATTERN.test(String(expectedCurrentId || '')) || !['current', 'conflict'].includes(keep)) {
      throw new SaveSyncError('Choose one of the two saves', 'SAVE_SYNC_INVALID_CHOICE', 400);
    }
    return this._restore(userId, versionId, { expectedCurrentId, keep, ticket });
  }

  restoreVersionForUser(userId, versionId) {
    return this._restore(userId, versionId);
  }

  _restore(userId, versionId, choice = null) {
    const ownerId = normalizeUserId(userId);
    const id = String(versionId || '').trim();
    if (!UUID_PATTERN.test(id)) return null;
    let selected, ticket;
    const nowIso = new Date(this.now()).toISOString();
    const restoredId = crypto.randomUUID();
    let finalPath = '';
    let restoredRow;
    this.db.exec('BEGIN IMMEDIATE;');
    try {
      selected = this.db.prepare('SELECT * FROM save_versions WHERE id = ? AND user_id = ?').get(id, ownerId);
      if (!selected) {
        this.db.exec('ROLLBACK');
        return null;
      }
      if (choice ? selected.status !== 'conflict' : selected.status === 'conflict') {
        throw new SaveSyncError('Review the current save choices again.', 'SAVE_SYNC_CHOICE_CHANGED', 409);
      }
      if (Number(selected.is_current) === 1) {
        this.db.exec('COMMIT');
        return { deduplicated: true, version: publicVersion(selected), restoredFrom: publicVersion(selected) };
      }
      if (choice?.ticket) {
        const t = this.verifyTicket(choice.ticket, ownerId);
        if (!t || t.invalidatedCode || t.systemId !== selected.system_id ||
            t.gameKey !== selected.game_key || t.coreId !== selected.core_id) {
          throw new SaveSyncError('Save session changed', 'SAVE_SYNC_SESSION_MISMATCH', 403);
        }
      }
      const current = this.db.prepare(`
        SELECT * FROM save_versions
        WHERE user_id = ? AND system_id = ? AND game_key = ? AND core_id = ? AND is_current = 1
      `).get(ownerId, selected.system_id, selected.game_key, selected.core_id);
      if (!current) throw new SaveSyncError('Current save slot was not found', 'SAVE_SYNC_NOT_FOUND', 404);
      if (choice && current.id !== choice.expectedCurrentId) {
        throw new SaveSyncError('Another device saved. Compare again.', 'SAVE_SYNC_CHOICE_CHANGED', 409);
      }
      const buffer = this._readVersionBuffer(selected);
      if (choice) this._readVersionBuffer(current);
      const latestRevision = Number(this.db.prepare(`
        SELECT MAX(revision) AS revision FROM save_versions
        WHERE user_id = ? AND system_id = ? AND game_key = ? AND core_id = ?
      `).get(ownerId, selected.system_id, selected.game_key, selected.core_id)?.revision || 0);
      const revision = latestRevision + 1;
      ticket = {
        userId: ownerId,
        systemId: selected.system_id,
        gameKey: selected.game_key,
        title: selected.title,
        coreId: selected.core_id,
        kind: selected.kind,
        extension: selected.extension,
      };
      if (choice) {
        // Give the unchosen copy the newest History position even with one backup.
        this.db.prepare("UPDATE save_versions SET status = 'history', history_order = ? WHERE id = ?")
          .run(choice.keep === 'current' ? latestRevision : null, selected.id);
        if (choice.keep === 'current') {
          this.db.exec('COMMIT');
          this._pruneSlot(ticket);
          return { deduplicated: true, version: publicVersion(current) };
        }
        this.db.prepare('UPDATE save_versions SET history_order = ? WHERE id = ?').run(revision, current.id);
      }
      this._enforceQuota(ownerId, buffer.length);
      const relativePath = this._relativeVersionPath(ticket, revision, restoredId);
      finalPath = this._resolveStoragePath(relativePath);
      atomicWritePrivateFile(this.dataDir, finalPath, buffer);
      this.db.prepare(`
        UPDATE save_versions SET status = 'history', is_current = 0
        WHERE user_id = ? AND system_id = ? AND game_key = ? AND core_id = ? AND is_current = 1
      `).run(ownerId, selected.system_id, selected.game_key, selected.core_id);
      this.db.prepare(`
        INSERT INTO save_versions (
          id, user_id, system_id, game_key, title, core_id, kind, extension,
          revision, base_revision, sha256, size_bytes, relative_path,
          status, is_current, created_at, source_client
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'current', 1, ?, ?)
      `).run(
        restoredId, ownerId, selected.system_id, selected.game_key, selected.title,
        selected.core_id, selected.kind, selected.extension, revision, Number(current.revision),
        selected.sha256, Number(selected.size_bytes), relativePath, nowIso, selected.source_client,
      );
      restoredRow = this.db.prepare('SELECT * FROM save_versions WHERE id = ?').get(restoredId);
      this.db.exec('COMMIT;');
    } catch (error) {
      try { this.db.exec('ROLLBACK;'); } catch {}
      if (finalPath) {
        try { fs.unlinkSync(finalPath); } catch {}
      }
      throw error;
    }
    this._pruneSlot(ticket);
    return {
      deduplicated: false,
      version: publicVersion(restoredRow, {
        downloadUrl: `/api/remote/saves/versions/${encodeURIComponent(restoredRow.id)}`,
      }),
      restoredFrom: publicVersion(selected),
    };
  }

  getVersionForUser(userId, versionId) {
    const ownerId = normalizeUserId(userId);
    const id = String(versionId || '').trim();
    if (!UUID_PATTERN.test(id)) return null;
    const row = this.db.prepare('SELECT * FROM save_versions WHERE id = ? AND user_id = ?').get(id, ownerId);
    if (!row) return null;
    return { version: publicVersion(row), buffer: this._readVersionBuffer(row) };
  }

  _readVersionBuffer(row) {
    const targetPath = this._resolveStoragePath(row.relative_path);
    assertSafeStorageParents(this.dataDir, targetPath);
    let descriptor;
    try {
      descriptor = fs.openSync(targetPath, fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW || 0));
      const stats = fs.fstatSync(descriptor);
      if (!stats.isFile() || stats.size !== Number(row.size_bytes)) {
        throw new SaveSyncError('Stored save failed integrity validation', 'SAVE_SYNC_INTEGRITY', 500);
      }
      const buffer = fs.readFileSync(descriptor);
      if (hashBuffer(buffer) !== row.sha256) {
        throw new SaveSyncError('Stored save failed integrity validation', 'SAVE_SYNC_INTEGRITY', 500);
      }
      return buffer;
    } finally {
      if (descriptor !== undefined) fs.closeSync(descriptor);
    }
  }

  _relativeVersionPath(ticket, revision, id) {
    return path.join(
      'users',
      ticket.userId,
      'saves',
      hashSegment(ticket.systemId),
      hashSegment(ticket.gameKey),
      '.versions',
      hashSegment(ticket.coreId),
      `${String(revision).padStart(8, '0')}-${id}${ticket.extension}`,
    );
  }

  _resolveStoragePath(relativePath) {
    const root = path.resolve(this.dataDir);
    const targetPath = path.resolve(root, String(relativePath || ''));
    if (!targetPath.startsWith(`${root}${path.sep}`)) {
      throw new SaveSyncError('Invalid save storage path', 'SAVE_SYNC_STORAGE_PATH', 500);
    }
    return targetPath;
  }

  _enforceQuota(userId, incomingBytes) {
    const used = Number(this.db.prepare('SELECT COALESCE(SUM(size_bytes), 0) AS size FROM save_versions WHERE user_id = ?')
      .get(userId)?.size || 0);
    if (used + incomingBytes > this.quotaBytes) {
      throw new SaveSyncError(
        'This account has reached its automatic save quota',
        'SAVE_SYNC_QUOTA_EXCEEDED',
        507,
        { quotaBytes: this.quotaBytes, usedBytes: used },
      );
    }
  }

  _pruneSlot(ticket) {
    const rows = this.db.prepare(`
      SELECT * FROM save_versions
      WHERE user_id = ? AND system_id = ? AND game_key = ? AND core_id = ?
        AND status = 'history' AND is_current = 0
      ORDER BY COALESCE(history_order, revision) DESC, revision DESC
      LIMIT -1 OFFSET ?
    `).all(
      ticket.userId,
      ticket.systemId,
      ticket.gameKey,
      ticket.coreId,
      this.retentionPerGame - 1,
    );
    // "Current only" still gives the player until the next save to download the other copy.
    const head = this.retentionPerGame === 1 && rows.length
      ? this.getCurrent(ticket.userId, ticket.systemId, ticket.gameKey, ticket.coreId) : null;
    for (const row of rows) {
      if (head && row.history_order >= head.revision) continue;
      if (Number(row.is_current) === 1) continue;
      const targetPath = this._resolveStoragePath(row.relative_path);
      assertSafeStorageParents(this.dataDir, targetPath);
      if (!this.db.prepare("DELETE FROM save_versions WHERE id = ? AND is_current = 0 AND status = 'history'").run(row.id).changes) continue;
      try { fs.unlinkSync(targetPath); } catch (error) {
        if (error?.code !== 'ENOENT') throw error;
      }
    }
  }

  _pruneTickets() {
    const now = this.now();
    for (const [key, ticket] of this.tickets) {
      if (ticket.expiresAt <= now) this.tickets.delete(key);
    }
  }

  _assertTicketActive(ticket) {
    if (!ticket?.invalidatedCode) return;
    const reset = ticket.invalidatedCode === 'SAVE_SYNC_RESET';
    throw new SaveSyncError(
      reset
        ? 'Stored Arcade scores were reset. Relaunch the game before saving again.'
        : 'Automatic saves were disabled. Relaunch the game after they are enabled.',
      ticket.invalidatedCode,
      410,
    );
  }
}

module.exports = {
  CAP32_WEB_PLUS_FORMAT,
  DATABASE_FILENAME,
  DEFAULT_QUOTA_BYTES,
  DEFAULT_RETENTION_PER_GAME,
  DEFAULT_TICKET_TTL_MS,
  SAVE_TARGETS,
  SaveSyncError,
  SaveSyncStore,
  validateScummVMNativeSaveBundle,
};
