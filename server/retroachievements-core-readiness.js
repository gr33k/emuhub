const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const CORE_ID = 'snes9x-ra-casual';
const DATA_FILENAME = `${CORE_ID}-wasm.data`;
const JS_FILENAME = `${CORE_ID}_libretro.js`;
const WASM_FILENAME = `${CORE_ID}_libretro.wasm`;
const MAX_ARCHIVE_BYTES = 192 * 1024 * 1024;
const MAX_CENTRAL_DIRECTORY_BYTES = 256 * 1024;
const MAX_MEMBER_COUNT = 8;
const MAX_TOTAL_UNCOMPRESSED_BYTES = 192 * 1024 * 1024;
const READ_CHUNK_BYTES = 256 * 1024;
const EXPECTED_MEMBERS = new Set([
  JS_FILENAME,
  WASM_FILENAME,
  'core.json',
  'build.json',
  'license.txt',
]);
const MAX_MEMBER_BYTES = Object.freeze({
  [JS_FILENAME]: 64 * 1024 * 1024,
  [WASM_FILENAME]: 160 * 1024 * 1024,
  'core.json': 128 * 1024,
  'build.json': 256 * 1024,
  'license.txt': 2 * 1024 * 1024,
});
const PINNED_COMMITS = Object.freeze({
  snes9x: 'af870e0e46e02c64818d02db221040cc06d4aafc',
  retroarch: 'd907a125ee76e02a21d89003c140fd0b72886e90',
  rcheevos: 'e9ca3694c862b61235595176dac4b22677848c93',
});

const readinessCache = new Map();
const MAX_CACHE_ENTRIES = 16;
let crcTable = null;

class ReadinessError extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'ReadinessError';
    this.code = code;
  }
}

function fail(code, message) {
  throw new ReadinessError(code, message);
}

function readExact(fileDescriptor, length, position) {
  const buffer = Buffer.allocUnsafe(length);
  let offset = 0;
  while (offset < length) {
    const count = fs.readSync(fileDescriptor, buffer, offset, length - offset, position + offset);
    if (count <= 0) fail('RA_CORE_TRUNCATED', 'Canary archive ended unexpectedly');
    offset += count;
  }
  return buffer;
}

function getCrcTable() {
  if (crcTable) return crcTable;
  crcTable = Array.from({ length: 256 }, (_, index) => {
    let value = index;
    for (let bit = 0; bit < 8; bit += 1) {
      value = (value & 1) ? (0xedb88320 ^ (value >>> 1)) : (value >>> 1);
    }
    return value >>> 0;
  });
  return crcTable;
}

function updateCrc32(state, buffer) {
  const table = getCrcTable();
  let crc = state;
  for (const byte of buffer) crc = table[(crc ^ byte) & 0xff] ^ (crc >>> 8);
  return crc >>> 0;
}

function parseStoreZip(fileDescriptor, archiveBytes) {
  const tailLength = Math.min(archiveBytes, 65_557);
  const tailPosition = archiveBytes - tailLength;
  const tail = readExact(fileDescriptor, tailLength, tailPosition);
  let endOffset = -1;
  for (let index = tail.length - 22; index >= 0; index -= 1) {
    if (tail.readUInt32LE(index) === 0x06054b50) {
      endOffset = index;
      break;
    }
  }
  if (endOffset < 0) fail('RA_CORE_ZIP_EOCD', 'Canary archive is missing its ZIP directory');

  const disk = tail.readUInt16LE(endOffset + 4);
  const centralDisk = tail.readUInt16LE(endOffset + 6);
  const diskEntries = tail.readUInt16LE(endOffset + 8);
  const totalEntries = tail.readUInt16LE(endOffset + 10);
  const centralBytes = tail.readUInt32LE(endOffset + 12);
  const centralOffset = tail.readUInt32LE(endOffset + 16);
  const commentBytes = tail.readUInt16LE(endOffset + 20);
  const absoluteEndOffset = tailPosition + endOffset;
  if (
    disk !== 0
    || centralDisk !== 0
    || diskEntries !== totalEntries
    || totalEntries < 1
    || totalEntries > MAX_MEMBER_COUNT
    || centralBytes > MAX_CENTRAL_DIRECTORY_BYTES
    || absoluteEndOffset + 22 + commentBytes !== archiveBytes
    || centralOffset + centralBytes !== absoluteEndOffset
  ) {
    fail('RA_CORE_ZIP_LAYOUT', 'Canary archive has an unsupported ZIP layout');
  }

  const entries = new Map();
  let cursor = centralOffset;
  let totalUncompressed = 0;
  for (let index = 0; index < totalEntries; index += 1) {
    const header = readExact(fileDescriptor, 46, cursor);
    if (header.readUInt32LE(0) !== 0x02014b50) {
      fail('RA_CORE_ZIP_CENTRAL', 'Canary archive has a malformed ZIP member');
    }
    const flags = header.readUInt16LE(8);
    const method = header.readUInt16LE(10);
    const checksum = header.readUInt32LE(16);
    const compressedBytes = header.readUInt32LE(20);
    const uncompressedBytes = header.readUInt32LE(24);
    const nameBytes = header.readUInt16LE(28);
    const extraBytes = header.readUInt16LE(30);
    const memberCommentBytes = header.readUInt16LE(32);
    const localOffset = header.readUInt32LE(42);
    if (
      flags !== 0
      || method !== 0
      || !nameBytes
      || nameBytes > 160
      || compressedBytes !== uncompressedBytes
    ) {
      fail('RA_CORE_ZIP_MEMBER', 'Canary archive must use unencrypted store-mode members');
    }
    const nameBuffer = readExact(fileDescriptor, nameBytes, cursor + 46);
    const name = nameBuffer.toString('utf8');
    if (
      Buffer.from(name, 'utf8').compare(nameBuffer) !== 0
      || !EXPECTED_MEMBERS.has(name)
      || entries.has(name)
      || name.includes('/')
      || name.includes('\\')
      || name.includes('..')
      || uncompressedBytes <= 0
      || uncompressedBytes > MAX_MEMBER_BYTES[name]
    ) {
      fail('RA_CORE_ZIP_MEMBER', 'Canary archive contains an unexpected or unsafe member');
    }

    const localHeader = readExact(fileDescriptor, 30, localOffset);
    const localNameBytes = localHeader.readUInt16LE(26);
    const localExtraBytes = localHeader.readUInt16LE(28);
    if (
      localHeader.readUInt32LE(0) !== 0x04034b50
      || localHeader.readUInt16LE(6) !== 0
      || localHeader.readUInt16LE(8) !== 0
      || localHeader.readUInt32LE(14) !== checksum
      || localHeader.readUInt32LE(18) !== compressedBytes
      || localHeader.readUInt32LE(22) !== uncompressedBytes
      || localNameBytes !== nameBytes
    ) {
      fail('RA_CORE_ZIP_LOCAL', 'Canary archive local member metadata does not match');
    }
    const localName = readExact(fileDescriptor, localNameBytes, localOffset + 30);
    if (localName.compare(nameBuffer) !== 0) {
      fail('RA_CORE_ZIP_LOCAL', 'Canary archive local member name does not match');
    }
    const dataOffset = localOffset + 30 + localNameBytes + localExtraBytes;
    if (dataOffset + compressedBytes > centralOffset) {
      fail('RA_CORE_ZIP_RANGE', 'Canary archive member exceeds its data region');
    }
    entries.set(name, {
      name,
      checksum,
      bytes: uncompressedBytes,
      dataOffset,
      localOffset,
    });
    totalUncompressed += uncompressedBytes;
    if (totalUncompressed > MAX_TOTAL_UNCOMPRESSED_BYTES) {
      fail('RA_CORE_ZIP_SIZE', 'Canary archive expands beyond the safe limit');
    }
    cursor += 46 + nameBytes + extraBytes + memberCommentBytes;
  }
  if (cursor !== centralOffset + centralBytes || entries.size !== EXPECTED_MEMBERS.size) {
    fail('RA_CORE_ZIP_MEMBERS', 'Canary archive does not contain the exact required member set');
  }
  for (const expected of EXPECTED_MEMBERS) {
    if (!entries.has(expected)) fail('RA_CORE_ZIP_MEMBERS', `Canary archive is missing ${expected}`);
  }
  const ranges = Array.from(entries.values())
    .map((entry) => ({ start: entry.localOffset, end: entry.dataOffset + entry.bytes }))
    .sort((left, right) => left.start - right.start);
  let expectedOffset = 0;
  for (const range of ranges) {
    if (range.start !== expectedOffset || range.end <= range.start) {
      fail('RA_CORE_ZIP_RANGE', 'Canary archive members overlap or contain hidden data');
    }
    expectedOffset = range.end;
  }
  if (expectedOffset !== centralOffset) {
    fail('RA_CORE_ZIP_RANGE', 'Canary archive contains unaccounted data before its directory');
  }
  return entries;
}

function inspectEntry(fileDescriptor, entry, { collect = false, markers = [] } = {}) {
  const hash = crypto.createHash('sha256');
  const collected = collect ? [] : null;
  const found = new Set();
  const markerBuffers = markers.map((marker) => Buffer.from(marker));
  const maximumMarkerBytes = Math.max(1, ...markerBuffers.map((marker) => marker.length));
  let carry = Buffer.alloc(0);
  let remaining = entry.bytes;
  let position = entry.dataOffset;
  let crc = 0xffffffff;
  while (remaining > 0) {
    const length = Math.min(READ_CHUNK_BYTES, remaining);
    const chunk = readExact(fileDescriptor, length, position);
    hash.update(chunk);
    crc = updateCrc32(crc, chunk);
    if (collected) collected.push(chunk);
    if (markerBuffers.length) {
      const searchable = carry.length ? Buffer.concat([carry, chunk]) : chunk;
      for (const marker of markerBuffers) {
        if (searchable.indexOf(marker) >= 0) found.add(marker.toString());
      }
      carry = searchable.subarray(Math.max(0, searchable.length - maximumMarkerBytes + 1));
    }
    position += length;
    remaining -= length;
  }
  const finalizedCrc = (crc ^ 0xffffffff) >>> 0;
  if (finalizedCrc !== entry.checksum) {
    fail('RA_CORE_ZIP_CRC', `Canary archive member ${entry.name} failed its CRC check`);
  }
  return {
    buffer: collected ? Buffer.concat(collected) : null,
    found,
    sha256: hash.digest('hex'),
  };
}

function parseJsonMember(fileDescriptor, entry) {
  const inspection = inspectEntry(fileDescriptor, entry, { collect: true });
  try {
    return JSON.parse(inspection.buffer.toString('utf8'));
  } catch {
    fail('RA_CORE_METADATA_JSON', `Canary archive member ${entry.name} is not valid JSON`);
  }
}

function validateMetadata(core, build, inspections, entries, previousRelease) {
  if (
    core?.name !== CORE_ID
    || core?.threaded !== false
    || !Array.isArray(core?.systems)
    || core.systems.length !== 1
    || core.systems[0] !== 'snes'
    || core?.achievements?.provider !== 'retroachievements'
    || core?.achievements?.runtime !== 'rcheevos-rc-client'
    || core?.achievements?.mode !== 'softcore'
    || core?.achievements?.hardcore !== false
    || core?.achievements?.unofficial !== false
  ) {
    fail('RA_CORE_METADATA_CORE', 'Canary core metadata does not describe the isolated casual SNES lane');
  }
  if (
    build?.coreId !== CORE_ID
    || build?.minimumEJSVersion !== '4.2.2'
    || build?.version !== '1.22.2-emuhub-snes9x-ra-casual-canary.1'
    || build?.toolchain !== 'emscripten/emsdk:4.0.15'
    || build?.flags?.HAVE_CHEEVOS !== 1
    || build?.flags?.HAVE_NETWORKING !== 1
    || build?.flags?.HAVE_THREADS !== 0
    || build?.flags?.HAVE_OPENGLES3 !== 1
    || build?.flags?.INITIAL_HEAP !== 134217728
  ) {
    fail('RA_CORE_METADATA_BUILD', 'Canary build metadata does not enforce the required runtime flags');
  }
  for (const [source, commit] of Object.entries(PINNED_COMMITS)) {
    if (source === 'snes9x' && previousRelease) continue;
    if (build?.sources?.[source]?.commit !== commit) {
      fail('RA_CORE_METADATA_PIN', `Canary ${source} source does not match the audited commit`);
    }
  }
  for (const filename of [JS_FILENAME, WASM_FILENAME]) {
    const declared = build?.artifacts?.[filename];
    if (
      declared?.bytes !== entries.get(filename).bytes
      || !/^[a-f0-9]{64}$/.test(String(declared?.sha256 || ''))
      || declared.sha256 !== inspections[filename].sha256
    ) {
      fail('RA_CORE_METADATA_HASH', `Canary ${filename} does not match its build manifest`);
    }
  }
}

function performReadinessCheck(archivePath) {
  const stat = fs.lstatSync(archivePath);
  if (!stat.isFile() || stat.isSymbolicLink()) {
    fail('RA_CORE_FILE_TYPE', 'Canary artifact must be a regular file');
  }
  if (stat.size < 1024 || stat.size > MAX_ARCHIVE_BYTES) {
    fail('RA_CORE_FILE_SIZE', 'Canary artifact size is outside the safe range');
  }

  const openFlags = fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW || 0);
  const fileDescriptor = fs.openSync(archivePath, openFlags);
  try {
    const openedStat = fs.fstatSync(fileDescriptor);
    if (
      !openedStat.isFile()
      || openedStat.dev !== stat.dev
      || openedStat.ino !== stat.ino
      || openedStat.size !== stat.size
    ) {
      fail('RA_CORE_FILE_CHANGED', 'Canary artifact changed while it was being validated');
    }
    const entries = parseStoreZip(fileDescriptor, stat.size);
    const jsInspection = inspectEntry(fileDescriptor, entries.get(JS_FILENAME), {
      markers: ['var EJS_Runtime', 'emuhub:ra-event', 'import.meta', 'export default'],
    });
    if (
      !jsInspection.found.has('var EJS_Runtime')
      || !jsInspection.found.has('emuhub:ra-event')
      || jsInspection.found.has('import.meta')
      || jsInspection.found.has('export default')
    ) {
      fail('RA_CORE_JS_CONTRACT', 'Canary JavaScript failed the EmulatorJS bridge contract');
    }
    const wasmMagic = readExact(fileDescriptor, 4, entries.get(WASM_FILENAME).dataOffset);
    if (!wasmMagic.equals(Buffer.from([0x00, 0x61, 0x73, 0x6d]))) {
      fail('RA_CORE_WASM_MAGIC', 'Canary WebAssembly has an invalid header');
    }
    const wasmInspection = inspectEntry(fileDescriptor, entries.get(WASM_FILENAME));
    inspectEntry(fileDescriptor, entries.get('license.txt'));
    const core = parseJsonMember(fileDescriptor, entries.get('core.json'));
    const build = parseJsonMember(fileDescriptor, entries.get('build.json'));
    // Existing volumes keep the previous archive. Match the whole file, not just its metadata.
    const previousRelease = build?.sources?.snes9x?.commit === '185488cd83aaf274752a742c94d45561cbecb7af'
      && stat.size === 5076873
      && crypto.createHash('sha256').update(readExact(fileDescriptor, stat.size, 0)).digest('hex')
        === 'a25188cd5020327d2cc572ed1ce74d0902b17e58a006e2e7d85c313283261598';
    validateMetadata(core, build, {
      [JS_FILENAME]: jsInspection,
      [WASM_FILENAME]: wasmInspection,
    }, entries, previousRelease);
    return {
      archiveBytes: stat.size,
      buildVersion: String(build.version || ''),
      builtAt: String(build.builtAt || ''),
      mtimeMs: stat.mtimeMs,
    };
  } finally {
    fs.closeSync(fileDescriptor);
  }
}

function statFingerprint(archivePath) {
  const stat = fs.lstatSync(archivePath);
  return [stat.dev, stat.ino, stat.size, stat.mtimeMs, stat.ctimeMs].join(':');
}

function cacheResult(cacheKey, fingerprint, result) {
  readinessCache.delete(cacheKey);
  readinessCache.set(cacheKey, { fingerprint, result });
  while (readinessCache.size > MAX_CACHE_ENTRIES) {
    readinessCache.delete(readinessCache.keys().next().value);
  }
}

function checkRetroAchievementsCoreReadiness({ coresDir = '', filePath = '', force = false } = {}) {
  const requestedPath = filePath || (coresDir ? path.join(coresDir, DATA_FILENAME) : '');
  const resolvedPath = requestedPath ? path.resolve(requestedPath) : '';
  const baseResult = {
    coreId: CORE_ID,
    filePath: resolvedPath,
    checkedAt: new Date().toISOString(),
  };
  if (!resolvedPath || path.basename(resolvedPath) !== DATA_FILENAME) {
    return Object.freeze({ ...baseResult, ready: false, code: 'RA_CORE_PATH', reason: 'Canary artifact path is invalid', cached: false });
  }
  if (coresDir) {
    const resolvedCoresDir = path.resolve(coresDir);
    if (path.dirname(resolvedPath) !== resolvedCoresDir) {
      return Object.freeze({ ...baseResult, ready: false, code: 'RA_CORE_PATH', reason: 'Canary artifact is outside the cores directory', cached: false });
    }
  }

  let fingerprint = '';
  try {
    fingerprint = statFingerprint(resolvedPath);
    const cached = readinessCache.get(resolvedPath);
    if (!force && cached?.fingerprint === fingerprint) {
      return Object.freeze({ ...cached.result, cached: true });
    }
    const details = performReadinessCheck(resolvedPath);
    const result = Object.freeze({ ...baseResult, ...details, ready: true, code: 'RA_CORE_READY', reason: '', cached: false });
    cacheResult(resolvedPath, fingerprint, result);
    return result;
  } catch (error) {
    const result = Object.freeze({
      ...baseResult,
      ready: false,
      code: error instanceof ReadinessError ? error.code : (error?.code === 'ENOENT' ? 'RA_CORE_MISSING' : 'RA_CORE_INVALID'),
      reason: error instanceof ReadinessError ? error.message : (error?.code === 'ENOENT' ? 'Canary artifact is not installed' : 'Canary artifact could not be validated'),
      cached: false,
    });
    cacheResult(resolvedPath, fingerprint, result);
    return result;
  }
}

function clearRetroAchievementsCoreReadinessCache(filePath = '') {
  if (filePath) readinessCache.delete(path.resolve(filePath));
  else readinessCache.clear();
}

module.exports = {
  CORE_ID,
  DATA_FILENAME,
  PINNED_COMMITS,
  checkRetroAchievementsCoreReadiness,
  clearRetroAchievementsCoreReadinessCache,
};
