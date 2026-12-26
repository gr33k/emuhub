const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const {
  SUPERGRAFX_CANARY_ARTIFACT_BYTES,
  SUPERGRAFX_CANARY_ARTIFACT_SHA256,
  SUPERGRAFX_CANARY_CORE_ID,
  hasPinnedFile,
} = require('./retroachievements-supergrafx-canary');

const RETROARCH_COMMIT = 'd907a125ee76e02a21d89003c140fd0b72886e90';
const RCHEEVOS_COMMIT = 'e9ca3694c862b61235595176dac4b22677848c93';
const SEGA_RA_METADATA_SYSTEMS = Object.freeze(['segaMD', 'segaCD', 'segaGG', 'segaMS', 'segaSG']);
const SUPERGRAFX_CANARY_LANE = Object.freeze({
  systemId: 'supergrafx',
  coreId: SUPERGRAFX_CANARY_CORE_ID,
  coreCommit: '9c11dcd213a79d57d2c86313971631af801f2cdc',
  initialHeap: 268435456,
  metadataSystems: Object.freeze(['supergrafx']),
  consoleId: 8,
  contentExtensions: Object.freeze(['pce']),
  maxContentBytes: 16 * 1024 * 1024,
});
const GENESIS_PLUS_GX_COMMIT = '51348f65738b0c75f4b8b4488fbc67645e3769af';
const SEGA_RA_LANES = Object.freeze({
  segaMD: Object.freeze({
    systemId: 'segaMD',
    coreId: 'genesis-plus-gx-ra-casual',
    coreCommit: GENESIS_PLUS_GX_COMMIT,
    initialHeap: 134217728,
    metadataSystems: SEGA_RA_METADATA_SYSTEMS,
  }),
  segaCD: Object.freeze({
    systemId: 'segaCD',
    coreId: 'genesis-plus-gx-ra-casual',
    coreCommit: GENESIS_PLUS_GX_COMMIT,
    initialHeap: 134217728,
    metadataSystems: SEGA_RA_METADATA_SYSTEMS,
  }),
  segaGG: Object.freeze({
    systemId: 'segaGG',
    coreId: 'genesis-plus-gx-ra-casual',
    coreCommit: GENESIS_PLUS_GX_COMMIT,
    initialHeap: 134217728,
    metadataSystems: SEGA_RA_METADATA_SYSTEMS,
  }),
  segaMS: Object.freeze({
    systemId: 'segaMS',
    coreId: 'genesis-plus-gx-ra-casual',
    coreCommit: GENESIS_PLUS_GX_COMMIT,
    initialHeap: 134217728,
    metadataSystems: SEGA_RA_METADATA_SYSTEMS,
  }),
  segaSG: Object.freeze({
    systemId: 'segaSG',
    coreId: 'genesis-plus-gx-ra-casual',
    coreCommit: GENESIS_PLUS_GX_COMMIT,
    initialHeap: 134217728,
    metadataSystems: SEGA_RA_METADATA_SYSTEMS,
  }),
});
const HANDHELD_RA_LANES = Object.freeze({
  gb: Object.freeze({
    systemId: 'gb',
    coreId: 'gambatte-ra-casual',
    coreCommit: 'c8c8bb71e0abeec34c753eab0e754e4cab61445a',
    initialHeap: 134217728,
    metadataSystems: Object.freeze(['gb', 'gbc']),
  }),
  gbc: Object.freeze({
    systemId: 'gbc',
    coreId: 'gambatte-ra-casual',
    coreCommit: 'c8c8bb71e0abeec34c753eab0e754e4cab61445a',
    initialHeap: 134217728,
    metadataSystems: Object.freeze(['gb', 'gbc']),
  }),
  gba: Object.freeze({
    systemId: 'gba',
    coreId: 'mgba-ra-casual',
    coreCommit: 'db6592a591523ef9c45d129ed1ec792c71566d18',
    initialHeap: 134217728,
    metadataSystems: Object.freeze(['gba']),
  }),
});
const NES_RA_LANES = Object.freeze({
  nes: Object.freeze({
    systemId: 'nes',
    coreId: 'fceumm-ra-casual',
    coreCommit: 'e1630de02074801eb96f3bc4ff33f69df9554c69',
    initialHeap: 134217728,
    metadataSystems: Object.freeze(['nes']),
  }),
});
const ADDITIONAL_RA_LANES = Object.freeze({
  fds: Object.freeze({
    systemId: 'fds',
    coreId: 'mesen-ra-casual',
    coreCommit: '0102910c39ad1a62bc3f784466f3f67ca9eae335',
    initialHeap: 134217728,
    metadataSystems: Object.freeze(['fds']),
    consoleId: 81,
    contentExtensions: Object.freeze(['fds']),
    standardCoreIds: Object.freeze(['fds', 'mesen']),
  }),
  atari2600: Object.freeze({
    systemId: 'atari2600',
    coreId: 'stella2014-ra-casual',
    coreCommit: '1f578c36382bb5a86a0fe245973fa557f369738b',
    initialHeap: 134217728,
    metadataSystems: Object.freeze(['atari2600']),
    consoleId: 25,
    contentExtensions: Object.freeze(['a26', 'bin']),
    standardCoreIds: Object.freeze(['atari2600', 'stella', 'stella2014']),
  }),
  atari7800: Object.freeze({
    systemId: 'atari7800',
    coreId: 'prosystem-ra-casual',
    coreCommit: 'f73c953c02e104b384ae842344e4a3f25e5e5067',
    initialHeap: 134217728,
    metadataSystems: Object.freeze(['atari7800']),
    consoleId: 51,
    contentExtensions: Object.freeze(['a78', 'bin']),
    standardCoreIds: Object.freeze(['atari7800', 'prosystem']),
  }),
  channelf: Object.freeze({
    systemId: 'channelf',
    coreId: 'freechaf-ra-casual',
    coreCommit: '76c7a84f1f7e80f3e6f2bba96fe100cb24e99124',
    initialHeap: 134217728,
    metadataSystems: Object.freeze(['channelf']),
    consoleId: 57,
    contentExtensions: Object.freeze(['chf', 'bin', 'rom']),
    standardCoreIds: Object.freeze(['channelf', 'freechaf']),
  }),
  vectrex: Object.freeze({
    systemId: 'vectrex',
    coreId: 'vecx-ra-casual',
    coreCommit: '8f671cc9d737f2890c3ce19e177e2984dcae121f',
    initialHeap: 134217728,
    metadataSystems: Object.freeze(['vectrex']),
    consoleId: 46,
    contentExtensions: Object.freeze(['vec', 'bin', 'rom']),
    standardCoreIds: Object.freeze(['vectrex', 'vecx']),
  }),
  vb: Object.freeze({
    systemId: 'vb',
    coreId: 'beetle_vb-ra-casual',
    coreCommit: 'f94d3e8f285a5ba1d011b224655f113c96a55235',
    initialHeap: 134217728,
    metadataSystems: Object.freeze(['vb']),
    consoleId: 28,
    contentExtensions: Object.freeze(['vb', 'bin']),
    standardCoreIds: Object.freeze(['vb', 'beetle_vb', 'mednafen_vb']),
  }),
  ws: Object.freeze({
    systemId: 'ws',
    coreId: 'mednafen_wswan-ra-casual',
    coreCommit: 'fbc945dc10f2ff730c739509fe414dfb2eb5c6ce',
    initialHeap: 134217728,
    metadataSystems: Object.freeze(['ws']),
    consoleId: 53,
    contentExtensions: Object.freeze(['ws', 'wsc']),
    standardCoreIds: Object.freeze(['ws', 'mednafen_wswan']),
  }),
  ngp: Object.freeze({
    systemId: 'ngp',
    coreId: 'mednafen_ngp-ra-casual',
    coreCommit: '10f91c135bb27ce23407fbb1fa2f072794da2fd7',
    initialHeap: 134217728,
    metadataSystems: Object.freeze(['ngp']),
    consoleId: 14,
    contentExtensions: Object.freeze(['ngp', 'ngc']),
    standardCoreIds: Object.freeze(['ngp', 'mednafen_ngp']),
  }),
  odyssey2: Object.freeze({
    systemId: 'odyssey2',
    coreId: 'o2em-ra-casual',
    coreCommit: '679d6fec04963f6e70a7ec217e3d0ebb1fe472fc',
    initialHeap: 134217728,
    metadataSystems: Object.freeze(['odyssey2']),
    consoleId: 23,
    // This library's curated Odyssey 2 cartridges use the historical `.iso`
    // suffix even though each file is a tiny raw cartridge image, not optical
    // media. The generic player already accepts that exact suffix.
    contentExtensions: Object.freeze(['bin', 'rom', 'iso']),
    standardCoreIds: Object.freeze(['odyssey2', 'o2em']),
  }),
  intv: Object.freeze({
    systemId: 'intv',
    coreId: 'freeintv-ra-casual',
    coreCommit: '428915baf2bfc032fc03e645f4f8f9c6c3144979',
    initialHeap: 134217728,
    metadataSystems: Object.freeze(['intv']),
    consoleId: 45,
    contentExtensions: Object.freeze(['int', 'bin', 'rom']),
    standardCoreIds: Object.freeze(['intv', 'freeintv']),
  }),
  lynx: Object.freeze({
    systemId: 'lynx',
    coreId: 'handy-ra-casual',
    coreCommit: '3559612a695cf54e0ba39f39327b643b0670b322',
    initialHeap: 134217728,
    metadataSystems: Object.freeze(['lynx']),
    consoleId: 13,
    contentExtensions: Object.freeze(['lnx']),
    standardCoreIds: Object.freeze(['lynx', 'handy', 'mednafen_lynx']),
  }),
  sega32x: Object.freeze({
    systemId: 'sega32x',
    coreId: 'picodrive-ra-casual',
    coreCommit: 'c38cb8a0d9099d9c5a120af17d20f5e762209bfd',
    initialHeap: 134217728,
    metadataSystems: Object.freeze(['segaCD', 'sega32x']),
    consoleId: 10,
    contentExtensions: Object.freeze(['32x', 'bin', 'md']),
    standardCoreIds: Object.freeze(['sega32x', 'picodrive']),
  }),
  '3do': Object.freeze({
    systemId: '3do',
    coreId: 'opera-ra-casual',
    coreCommit: 'e96e6292659b266bb6dbca69835aad069e83906e',
    initialHeap: 268435456,
    metadataSystems: Object.freeze(['3do']),
    consoleId: 43,
    contentExtensions: Object.freeze(['chd', 'cue', 'iso', 'bin']),
    standardCoreIds: Object.freeze(['3do', 'opera']),
  }),
  amstradcpc: Object.freeze({
    systemId: 'amstradcpc',
    coreId: 'cap32-ra-casual',
    coreCommit: '4abfb8be233bec630f369379fb6c1d92d31f1c7d',
    initialHeap: 134217728,
    metadataSystems: Object.freeze(['amstradcpc']),
    consoleId: 37,
    contentExtensions: Object.freeze(['cpr', 'dsk', 'sna', 'tap', 'cdt']),
    standardCoreIds: Object.freeze(['amstradcpc', 'cap32']),
  }),
  jaguar: Object.freeze({
    systemId: 'jaguar',
    coreId: 'virtualjaguar-ra-casual',
    coreCommit: '2279c72953b1ebdc6b2473be0abf48fe09a0f2a4',
    initialHeap: 134217728,
    metadataSystems: Object.freeze(['jaguar']),
    consoleId: 17,
    contentExtensions: Object.freeze(['j64', 'jag', 'rom', 'abs', 'cof', 'bin', 'prg']),
    standardCoreIds: Object.freeze(['jaguar', 'virtualjaguar']),
  }),
  colecovision: Object.freeze({
    systemId: 'colecovision',
    coreId: 'bluemsx-ra-casual',
    coreCommit: 'f1715c8bf6443c4de7cad254ea14037704f8058e',
    initialHeap: 134217728,
    metadataSystems: Object.freeze(['colecovision', 'msx', 'msx2']),
    consoleId: 44,
    contentExtensions: Object.freeze(['col', 'rom', 'bin']),
    standardCoreIds: Object.freeze(['colecovision', 'coleco', 'gearcoleco', 'bluemsx']),
  }),
  msx: Object.freeze({
    systemId: 'msx',
    coreId: 'bluemsx-ra-casual',
    coreCommit: 'f1715c8bf6443c4de7cad254ea14037704f8058e',
    initialHeap: 134217728,
    metadataSystems: Object.freeze(['colecovision', 'msx', 'msx2']),
    consoleId: 29,
    contentExtensions: Object.freeze(['rom', 'ri', 'mx1', 'mx2', 'dsk', 'cas']),
    standardCoreIds: Object.freeze(['msx', 'bluemsx', 'fmsx']),
  }),
  msx2: Object.freeze({
    systemId: 'msx2',
    coreId: 'bluemsx-ra-casual',
    coreCommit: 'f1715c8bf6443c4de7cad254ea14037704f8058e',
    initialHeap: 134217728,
    metadataSystems: Object.freeze(['colecovision', 'msx', 'msx2']),
    consoleId: 29,
    contentExtensions: Object.freeze(['rom', 'ri', 'mx1', 'mx2', 'dsk', 'cas']),
    standardCoreIds: Object.freeze(['msx2', 'bluemsx', 'fmsx']),
  }),
  pokemini: Object.freeze({
    systemId: 'pokemini',
    coreId: 'pokemini-ra-casual',
    coreCommit: 'bb009b1379ad15f1514f20ca7cbf710b4af42b3e',
    initialHeap: 134217728,
    metadataSystems: Object.freeze(['pokemini']),
    consoleId: 24,
    contentExtensions: Object.freeze(['min']),
    standardCoreIds: Object.freeze(['pokemini']),
  }),
  neocd: Object.freeze({
    systemId: 'neocd',
    coreId: 'neocd-ra-casual',
    coreCommit: '9e9ad181bed60f84f9cff02c03617b41e8a31cfe',
    initialHeap: 268435456,
    metadataSystems: Object.freeze(['neocd']),
    consoleId: 56,
    contentExtensions: Object.freeze(['chd', 'cue']),
    standardCoreIds: Object.freeze(['neocd']),
    maxContentBytes: 512 * 1024 * 1024,
    contentTransform: 'neocd-chd-track1',
  }),
  n64: Object.freeze({
    systemId: 'n64',
    coreId: 'mupen64plus_next-ra-casual',
    coreCommit: '4a3925d2861f17719586dffb178c1dd5339d3a68',
    initialHeap: 536870912,
    metadataSystems: Object.freeze(['n64']),
    consoleId: 2,
    contentExtensions: Object.freeze(['n64', 'v64', 'z64', 'bin']),
    standardCoreIds: Object.freeze(['n64', 'mupen64plus_next']),
    artifactFlavors: Object.freeze(['wasm', 'thread-wasm']),
    maxContentBytes: 512 * 1024 * 1024,
    eventTransport: 'broker-poll',
    threadMode: 'preserve',
    requiresAsyncify: true,
    canaryRevision: 5,
  }),
  pc88: Object.freeze({
    systemId: 'pc88',
    coreId: 'quasi88-ra-casual',
    coreCommit: '520e0a37ac0e9cf8b0536fe83fda3aacc9ba73bb',
    initialHeap: 134217728,
    metadataSystems: Object.freeze(['pc88']),
    consoleId: 47,
    contentExtensions: Object.freeze(['d88', 't88', 'u88']),
    standardCoreIds: Object.freeze(['pc88', 'quasi88']),
    archiveMemberStrategy: 'first-natural',
  }),
  pce: Object.freeze({
    systemId: 'pce',
    coreId: 'mednafen_pce_fast-ra-casual',
    coreCommit: '9e6510023545007e235117753329946cbc5f311a',
    initialHeap: 268435456,
    metadataSystems: Object.freeze(['pce', 'pcecd']),
    consoleId: 8,
    contentExtensions: Object.freeze(['pce']),
    standardCoreIds: Object.freeze(['pce', 'mednafen_pce', 'mednafen_pce_fast']),
  }),
  supergrafx: Object.freeze({
    systemId: 'supergrafx',
    coreId: 'mednafen_supergrafx-ra-casual',
    coreCommit: '9c11dcd213a79d57d2c86313971631af801f2cdc',
    initialHeap: 268435456,
    metadataSystems: Object.freeze(['supergrafx']),
    consoleId: 8,
    contentExtensions: Object.freeze(['pce']),
    standardCoreIds: Object.freeze(['supergrafx', 'mednafen_pce', 'geargrafx']),
    artifactFlavors: Object.freeze(['wasm', 'legacy-wasm']),
  }),
  neogeoaes: Object.freeze({
    systemId: 'neogeoaes',
    coreId: 'fbneo_neogeo-ra-casual',
    coreCommit: 'd5f072e147cfd01cb7c095470fd9c5c2697753d8',
    initialHeap: 268435456,
    metadataSystems: Object.freeze(['neogeoaes']),
    consoleId: 27,
    contentExtensions: Object.freeze(['zip']),
    contentTransform: 'arcade-filename',
    standardCoreIds: Object.freeze(['neogeoaes', 'fbneo', 'fbalpha2012_neogeo']),
    artifactFlavors: Object.freeze(['wasm', 'legacy-wasm']),
    legacyGl: true,
    maxContentBytes: 512 * 1024 * 1024,
  }),
  pcecd: Object.freeze({
    systemId: 'pcecd',
    coreId: 'mednafen_pce_fast-ra-casual',
    coreCommit: '9e6510023545007e235117753329946cbc5f311a',
    initialHeap: 268435456,
    metadataSystems: Object.freeze(['pce', 'pcecd']),
    consoleId: 76,
    contentExtensions: Object.freeze(['chd', 'cue', 'ccd', 'toc', 'm3u']),
    standardCoreIds: Object.freeze(['pcecd', 'pce', 'mednafen_pce', 'mednafen_pce_fast']),
    maxContentBytes: 1024 * 1024 * 1024,
    archiveMemberStrategy: 'disc-set',
  }),
  pcfx: Object.freeze({
    systemId: 'pcfx',
    coreId: 'mednafen_pcfx-ra-casual',
    coreCommit: 'b5170235dd6c93a3ad3827f142036f2c27e354bd',
    initialHeap: 268435456,
    metadataSystems: Object.freeze(['pcfx']),
    consoleId: 49,
    contentExtensions: Object.freeze(['chd', 'cue', 'ccd', 'toc', 'm3u']),
    standardCoreIds: Object.freeze(['pcfx', 'mednafen_pcfx']),
    maxContentBytes: 1024 * 1024 * 1024,
    archiveMemberStrategy: 'disc-set',
  }),
  psx: Object.freeze({
    systemId: 'psx',
    coreId: 'beetle-psx-ra-casual',
    coreCommit: '779b8942761ae6a1d5857e480325ddaf80ed06d7',
    initialHeap: 536870912,
    metadataSystems: Object.freeze(['psx']),
    consoleId: 12,
    contentExtensions: Object.freeze(['chd', 'cue', 'toc', 'm3u', 'ccd', 'pbp']),
    standardCoreIds: Object.freeze(['psx', 'pcsx_rearmed', 'mednafen_psx_hw']),
    artifactFlavors: Object.freeze(['wasm', 'thread-wasm']),
    maxContentBytes: 1536 * 1024 * 1024,
    archiveMemberStrategy: 'disc-set',
    contentTransform: 'optical-chd',
    eventTransport: 'broker-poll',
    threadMode: 'preserve',
  }),
});
const N64_PARALLEL_RA_LANE = Object.freeze({
  systemId: 'n64',
  coreId: 'parallel_n64-ra-casual',
  coreCommit: '917b47be676d1b34e2a8dd6409188a52e2fb7265',
  initialHeap: 536870912,
  metadataSystems: Object.freeze(['n64']),
  consoleId: 2,
  contentExtensions: Object.freeze(['n64', 'v64', 'z64', 'bin']),
  standardCoreIds: Object.freeze(['parallel_n64']),
  artifactFlavors: Object.freeze(['wasm']),
  maxContentBytes: 512 * 1024 * 1024,
  eventTransport: 'broker-poll',
  threadMode: 'disabled',
  requiresAsyncify: true,
  canaryRevision: 5,
});
const N64_PARALLEL_RA_LANES = Object.freeze({ n64: N64_PARALLEL_RA_LANE });
const MAX_ARCHIVE_BYTES = 192 * 1024 * 1024;
const MAX_MEMBER_BYTES = 160 * 1024 * 1024;
const REQUIRED_METADATA = new Set(['core.json', 'build.json', 'license.txt']);
const cache = new Map();
let crcTable;

class SegaRaReadinessError extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}

function fail(code, message) {
  throw new SegaRaReadinessError(code, message);
}

function crc32(buffer) {
  crcTable ||= Array.from({ length: 256 }, (_, index) => {
    let value = index;
    for (let bit = 0; bit < 8; bit += 1) value = (value & 1) ? (0xedb88320 ^ (value >>> 1)) : (value >>> 1);
    return value >>> 0;
  });
  let crc = 0xffffffff;
  for (const byte of buffer) crc = crcTable[(crc ^ byte) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

function parseStoreArchive(archive, lane) {
  if (archive.length < 22 || archive.readUInt32LE(archive.length - 22) !== 0x06054b50) {
    fail('RA_CORE_ZIP_EOCD', 'Canary archive is missing its ZIP directory');
  }
  const endOffset = archive.length - 22;
  const entries = archive.readUInt16LE(endOffset + 10);
  const centralBytes = archive.readUInt32LE(endOffset + 12);
  const centralOffset = archive.readUInt32LE(endOffset + 16);
  if (entries !== 5 || archive.readUInt16LE(endOffset + 20) !== 0 || centralOffset + centralBytes !== endOffset) {
    fail('RA_CORE_ZIP_LAYOUT', 'Canary archive has an unsupported ZIP layout');
  }

  const expected = new Set([
    `${lane.coreId}_libretro.js`,
    `${lane.coreId}_libretro.wasm`,
    ...REQUIRED_METADATA,
  ]);
  const members = new Map();
  let cursor = centralOffset;
  for (let index = 0; index < entries; index += 1) {
    if (archive.readUInt32LE(cursor) !== 0x02014b50) fail('RA_CORE_ZIP_CENTRAL', 'Canary archive directory is malformed');
    const flags = archive.readUInt16LE(cursor + 8);
    const method = archive.readUInt16LE(cursor + 10);
    const checksum = archive.readUInt32LE(cursor + 16);
    const compressedBytes = archive.readUInt32LE(cursor + 20);
    const bytes = archive.readUInt32LE(cursor + 24);
    const nameBytes = archive.readUInt16LE(cursor + 28);
    const extraBytes = archive.readUInt16LE(cursor + 30);
    const commentBytes = archive.readUInt16LE(cursor + 32);
    const localOffset = archive.readUInt32LE(cursor + 42);
    const name = archive.subarray(cursor + 46, cursor + 46 + nameBytes).toString('utf8');
    if (flags !== 0 || method !== 0 || compressedBytes !== bytes || bytes < 1 || bytes > MAX_MEMBER_BYTES
        || !expected.has(name) || members.has(name) || name.includes('/') || name.includes('\\') || name.includes('..')) {
      fail('RA_CORE_ZIP_MEMBER', 'Canary archive contains an unsafe member');
    }
    if (archive.readUInt32LE(localOffset) !== 0x04034b50 || archive.readUInt16LE(localOffset + 6) !== 0
        || archive.readUInt16LE(localOffset + 8) !== 0 || archive.readUInt32LE(localOffset + 14) !== checksum
        || archive.readUInt32LE(localOffset + 18) !== bytes || archive.readUInt32LE(localOffset + 22) !== bytes) {
      fail('RA_CORE_ZIP_LOCAL', 'Canary archive member metadata does not match');
    }
    const localNameBytes = archive.readUInt16LE(localOffset + 26);
    const localExtraBytes = archive.readUInt16LE(localOffset + 28);
    const localName = archive.subarray(localOffset + 30, localOffset + 30 + localNameBytes).toString('utf8');
    const dataOffset = localOffset + 30 + localNameBytes + localExtraBytes;
    const data = archive.subarray(dataOffset, dataOffset + bytes);
    if (localName !== name || data.length !== bytes || crc32(data) !== checksum) fail('RA_CORE_ZIP_CRC', 'Canary archive member failed validation');
    members.set(name, { data, localOffset, endOffset: dataOffset + bytes });
    cursor += 46 + nameBytes + extraBytes + commentBytes;
  }
  if (cursor !== endOffset || members.size !== expected.size) fail('RA_CORE_ZIP_MEMBERS', 'Canary archive member set is incomplete');
  const ranges = Array.from(members.values()).sort((a, b) => a.localOffset - b.localOffset);
  let expectedOffset = 0;
  for (const range of ranges) {
    if (range.localOffset !== expectedOffset || range.endOffset <= range.localOffset) fail('RA_CORE_ZIP_RANGE', 'Canary archive contains hidden or overlapping data');
    expectedOffset = range.endOffset;
  }
  if (expectedOffset !== centralOffset) fail('RA_CORE_ZIP_RANGE', 'Canary archive contains unaccounted data');
  return members;
}

function parseJson(member, label) {
  try {
    return JSON.parse(member.data.toString('utf8'));
  } catch {
    fail('RA_CORE_METADATA_JSON', `${label} is invalid`);
  }
}

function validateArchive(filePath, lane, flavor = 'wasm') {
  const threaded = flavor === 'thread-wasm';
  const stats = fs.lstatSync(filePath);
  if (!stats.isFile() || stats.isSymbolicLink() || stats.size < 1024 || stats.size > MAX_ARCHIVE_BYTES) {
    fail('RA_CORE_FILE_TYPE', 'Canary artifact must be a bounded regular file');
  }
  const archive = fs.readFileSync(filePath);
  const members = parseStoreArchive(archive, lane);
  const jsName = `${lane.coreId}_libretro.js`;
  const wasmName = `${lane.coreId}_libretro.wasm`;
  const js = members.get(jsName).data;
  const wasm = members.get(wasmName).data;
  const jsText = js.toString('utf8');
  if (!jsText.includes('var EJS_Runtime') || !jsText.includes('emuhub:ra-event') || jsText.includes('import.meta') || jsText.includes('export default')) {
    fail('RA_CORE_JS_CONTRACT', 'Canary JavaScript failed the runtime bridge contract');
  }
  if (!wasm.subarray(0, 4).equals(Buffer.from([0x00, 0x61, 0x73, 0x6d]))) fail('RA_CORE_WASM_MAGIC', 'Canary WebAssembly is invalid');
  const core = parseJson(members.get('core.json'), 'core.json');
  const build = parseJson(members.get('build.json'), 'build.json');
  // Only the exact previous bundled archive is eligible on an existing volume.
  const previousRelease = lane.coreId === 'genesis-plus-gx-ra-casual'
    && build?.sources?.core?.commit === 'fa4dca561e08d5be9077419f7b255e1da213ed21'
    && archive.length === 5621918
    && crypto.createHash('sha256').update(archive).digest('hex')
      === '3d60197d20aaa60c7e1035a1779002959b26cd9c8ce8cd537b067c0d1bc074f3';
  if (core?.name !== lane.coreId || core?.threaded !== threaded
      || JSON.stringify(core?.systems) !== JSON.stringify(lane.metadataSystems)
      || core?.options?.supportsMouse !== false || core?.save !== 'srm'
      || core?.achievements?.provider !== 'retroachievements' || core?.achievements?.runtime !== 'rcheevos-rc-client'
      || core?.achievements?.mode !== 'softcore' || core?.achievements?.hardcore !== false || core?.achievements?.unofficial !== false) {
    fail('RA_CORE_METADATA_CORE', 'Canary metadata does not match its isolated lane');
  }
  const expectedCanaryRevision = lane.canaryRevision || 4;
  if (build?.coreId !== lane.coreId || build?.minimumEJSVersion !== '4.2.2'
      || build?.version !== `1.22.2-emuhub-${lane.coreId}-canary.${expectedCanaryRevision}` || build?.toolchain !== 'emscripten/emsdk:4.0.15'
      || build?.flags?.HAVE_CHEEVOS !== 1 || build?.flags?.HAVE_NETWORKING !== 1
      || build?.flags?.HAVE_THREADS !== (threaded ? 1 : 0)
      || build?.flags?.HAVE_OPENGLES3 !== (lane.legacyGl === true && flavor === 'legacy-wasm' ? 0 : 1)
      || build?.flags?.INITIAL_HEAP !== lane.initialHeap
      || (lane.requiresAsyncify === true && build?.flags?.ASYNCIFY !== 1)
      || (!previousRelease && build?.sources?.core?.commit !== lane.coreCommit) || build?.sources?.retroarch?.commit !== RETROARCH_COMMIT
      || build?.sources?.rcheevos?.commit !== RCHEEVOS_COMMIT) {
    fail('RA_CORE_METADATA_BUILD', 'Canary build metadata does not match the audited pins and flags');
  }
  for (const [name, data] of [[jsName, js], [wasmName, wasm]]) {
    const declared = build?.artifacts?.[name];
    const digest = crypto.createHash('sha256').update(data).digest('hex');
    if (declared?.bytes !== data.length || declared?.sha256 !== digest) fail('RA_CORE_METADATA_HASH', `${name} does not match its manifest`);
  }
  return { archiveBytes: stats.size, builtAt: String(build.builtAt || ''), buildVersion: build.version, mtimeMs: stats.mtimeMs };
}

function checkPinnedRetroAchievementsCoreReadiness({ coresDir = '', systemId = '', force = false, lanes = {} } = {}) {
  const lane = lanes[String(systemId || '')];
  if (!lane) return Object.freeze({ ready: false, code: 'RA_CORE_LANE', reason: 'Unknown RetroAchievements lane', systemId, coreId: '' });
  const artifactFlavors = lane.artifactFlavors || ['wasm'];
  const filePaths = Object.fromEntries(artifactFlavors.map((flavor) => [
    flavor,
    path.resolve(path.join(coresDir, `${lane.coreId}-${flavor}.data`)),
  ]));
  const filePath = filePaths.wasm || filePaths[artifactFlavors[0]];
  const cacheKey = `${lane.systemId}\0${artifactFlavors.map((flavor) => filePaths[flavor]).join('\0')}`;
  const base = {
    systemId: lane.systemId,
    coreId: lane.coreId,
    filePath,
    filePaths: Object.freeze({ ...filePaths }),
    artifactFlavors: Object.freeze([...artifactFlavors]),
    checkedAt: new Date().toISOString(),
  };
  try {
    const statsByFlavor = Object.fromEntries(artifactFlavors.map((flavor) => [flavor, fs.lstatSync(filePaths[flavor])]));
    const fingerprint = artifactFlavors.map((flavor) => {
      const stats = statsByFlavor[flavor];
      return `${flavor}:${stats.dev}:${stats.ino}:${stats.size}:${stats.mtimeMs}:${stats.ctimeMs}`;
    }).join('|');
    const cached = cache.get(cacheKey);
    if (!force && cached?.fingerprint === fingerprint) return Object.freeze({ ...cached.result, cached: true });
    const artifacts = Object.freeze(Object.fromEntries(artifactFlavors.map((flavor) => [
      flavor,
      Object.freeze(validateArchive(filePaths[flavor], lane, flavor)),
    ])));
    const result = Object.freeze({
      ...base,
      ...artifacts[artifactFlavors[0]],
      artifacts,
      ready: true,
      code: 'RA_CORE_READY',
      reason: '',
      cached: false,
    });
    cache.set(cacheKey, { fingerprint, result });
    return result;
  } catch (error) {
    const result = Object.freeze({
      ...base,
      ready: false,
      code: error instanceof SegaRaReadinessError ? error.code : (error?.code === 'ENOENT' ? 'RA_CORE_MISSING' : 'RA_CORE_INVALID'),
      reason: error instanceof SegaRaReadinessError ? error.message : (error?.code === 'ENOENT' ? 'Canary artifact is not installed' : 'Canary artifact could not be validated'),
      cached: false,
    });
    cache.set(cacheKey, { fingerprint: '', result });
    return result;
  }
}

function checkSegaRetroAchievementsCoreReadiness(options = {}) {
  return checkPinnedRetroAchievementsCoreReadiness({ ...options, lanes: SEGA_RA_LANES });
}

function checkHandheldRetroAchievementsCoreReadiness(options = {}) {
  return checkPinnedRetroAchievementsCoreReadiness({ ...options, lanes: HANDHELD_RA_LANES });
}

function checkNesRetroAchievementsCoreReadiness(options = {}) {
  return checkPinnedRetroAchievementsCoreReadiness({ ...options, lanes: NES_RA_LANES });
}

function checkAdditionalRetroAchievementsCoreReadiness(options = {}) {
  return checkPinnedRetroAchievementsCoreReadiness({ ...options, lanes: ADDITIONAL_RA_LANES });
}

function checkSuperGrafxCanaryCoreReadiness(options = {}) {
  const result = checkPinnedRetroAchievementsCoreReadiness({
    ...options,
    systemId: 'supergrafx',
    lanes: { supergrafx: SUPERGRAFX_CANARY_LANE },
  });
  if (!result.ready) return result;
  if (!hasPinnedFile(result.filePath, SUPERGRAFX_CANARY_ARTIFACT_BYTES, SUPERGRAFX_CANARY_ARTIFACT_SHA256)) {
    return Object.freeze({ ...result, ready: false, code: 'RA_CANARY_ARTIFACT_MISMATCH', reason: 'SuperGrafx canary artifact does not match its pinned release' });
  }
  return result;
}

function checkN64ParallelRetroAchievementsCoreReadiness(options = {}) {
  return checkPinnedRetroAchievementsCoreReadiness({ ...options, lanes: N64_PARALLEL_RA_LANES });
}

module.exports = {
  ADDITIONAL_RA_LANES,
  HANDHELD_RA_LANES,
  N64_PARALLEL_RA_LANE,
  NES_RA_LANES,
  RCHEEVOS_COMMIT,
  RETROARCH_COMMIT,
  SEGA_RA_LANES,
  SEGA_RA_METADATA_SYSTEMS,
  SUPERGRAFX_CANARY_LANE,
  checkAdditionalRetroAchievementsCoreReadiness,
  checkHandheldRetroAchievementsCoreReadiness,
  checkN64ParallelRetroAchievementsCoreReadiness,
  checkNesRetroAchievementsCoreReadiness,
  checkSegaRetroAchievementsCoreReadiness,
  checkSuperGrafxCanaryCoreReadiness,
};
