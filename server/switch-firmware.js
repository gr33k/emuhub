'use strict';

const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const FIRMWARE_NAME = 'switch-firmware.zip';
const MIN_FIRMWARE_BYTES = 1024 * 1024;
const MAX_FIRMWARE_BYTES = 1024 * 1024 * 1024;
const MAX_CENTRAL_DIRECTORY_BYTES = 32 * 1024 * 1024;
const statusCache = new Map();
const md5Cache = new Map();
const VERSION_PATTERN = /^(?:0|[1-9]\d{0,3})\.(?:0|[1-9]\d{0,3})\.(?:0|[1-9]\d{0,3})$/;

function legacyFirmwarePath(configDir) {
  return path.join(configDir, 'desktop-native', 'switch', FIRMWARE_NAME);
}

function parseFirmwareVersion(version) {
  if (!VERSION_PATTERN.test(String(version || ''))) return null;
  return String(version).split('.').map(Number);
}

function firmwareCandidates(configDir) {
  const directory = path.join(configDir, 'desktop-native', 'switch', 'firmware-versions');
  let names = [];
  try {
    names = fs.readdirSync(directory);
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
  const versions = names
    .filter((name) => name.endsWith('.zip') && parseFirmwareVersion(name.slice(0, -4)))
    .map((name) => ({ file: path.join(directory, name), version: name.slice(0, -4) }))
    .sort((a, b) => {
      const left = parseFirmwareVersion(a.version);
      const right = parseFirmwareVersion(b.version);
      for (let i = 0; i < 3; i += 1) {
        if (left[i] !== right[i]) return right[i] - left[i];
      }
      return 0;
    });
  return [...versions, { file: legacyFirmwarePath(configDir), version: null }];
}

function inspectFirmwareArchive(filePath, size, { handle, visit } = {}) {
  if (size < MIN_FIRMWARE_BYTES || size > MAX_FIRMWARE_BYTES) return false;
  const fd = handle ? handle.fd : fs.openSync(filePath, 'r');
  try {
    const tailSize = Math.min(size, 65557);
    const tail = Buffer.alloc(tailSize);
    fs.readSync(fd, tail, 0, tailSize, size - tailSize);
    let end = -1;
    for (let offset = tailSize - 22; offset >= 0; offset -= 1) {
      if (tail.readUInt32LE(offset) === 0x06054b50 && offset + 22 + tail.readUInt16LE(offset + 20) === tailSize) {
        end = offset;
        break;
      }
    }
    if (end < 0) return false;
    const count = tail.readUInt16LE(end + 10);
    const directorySize = tail.readUInt32LE(end + 12);
    const directoryOffset = tail.readUInt32LE(end + 16);
    if (!count || count > 4096 || directorySize > MAX_CENTRAL_DIRECTORY_BYTES
      || directoryOffset + directorySize > size - tailSize + end) return false;
    const directory = Buffer.alloc(directorySize);
    fs.readSync(fd, directory, 0, directorySize, directoryOffset);
    let offset = 0;
    let ncaCount = 0;
    let totalUncompressed = 0;
    for (let index = 0; index < count; index += 1) {
      if (offset + 46 > directorySize || directory.readUInt32LE(offset) !== 0x02014b50) return false;
      const compressed = directory.readUInt32LE(offset + 20);
      const uncompressed = directory.readUInt32LE(offset + 24);
      const nameLength = directory.readUInt16LE(offset + 28);
      const extraLength = directory.readUInt16LE(offset + 30);
      const commentLength = directory.readUInt16LE(offset + 32);
      const localOffset = directory.readUInt32LE(offset + 42);
      const next = offset + 46 + nameLength + extraLength + commentLength;
      if (next > directorySize || compressed === 0xffffffff || uncompressed === 0xffffffff
        || localOffset >= directoryOffset || uncompressed > MAX_FIRMWARE_BYTES) return false;
      const localSignature = Buffer.alloc(4);
      fs.readSync(fd, localSignature, 0, 4, localOffset);
      if (localSignature.readUInt32LE(0) !== 0x04034b50) return false;
      const name = directory.toString('utf8', offset + 46, offset + 46 + nameLength);
      if (!name || name.startsWith('/') || name.includes('\\') || name.split('/').includes('..')) return false;
      totalUncompressed += uncompressed;
      if (totalUncompressed > 4 * MAX_FIRMWARE_BYTES) return false;
      if (name.toLowerCase().endsWith('.nca')) ncaCount += 1;
      if (visit) visit({ name, compressed, uncompressed, localOffset, directoryOffset,
        flags: directory.readUInt16LE(offset + 8), method: directory.readUInt16LE(offset + 10),
        crc: directory.readUInt32LE(offset + 16), mode: directory.readUInt16LE(offset + 40) });
      offset = next;
    }
    return offset === directorySize && ncaCount > 0;
  } finally {
    if (!handle) fs.closeSync(fd);
  }
}

function inspectCandidate(file) {
  try {
    const stat = fs.lstatSync(file);
    if (!stat.isFile()) return { present: false, valid: false, bytes: 0 };
    const cacheKey = `${file}:${stat.size}:${stat.mtimeMs}:${stat.ctimeMs}`;
    if (statusCache.has(cacheKey)) return statusCache.get(cacheKey);
    const status = { present: true, valid: inspectFirmwareArchive(file, stat.size), bytes: stat.size };
    if (statusCache.size >= 64) statusCache.clear();
    statusCache.set(cacheKey, status);
    return status;
  } catch (error) {
    if (error.code === 'ENOENT') return { present: false, valid: null, bytes: 0 };
    throw error;
  }
}

function selectFirmware(configDir) {
  const candidates = firmwareCandidates(configDir)
    .map((candidate) => ({ ...candidate, status: inspectCandidate(candidate.file) }))
    .filter((candidate) => candidate.status.present);
  return {
    preferred: candidates.find((candidate) => candidate.status.valid) || candidates[0] || null,
    versions: candidates.filter((candidate) => candidate.status.valid && candidate.version)
      .map((candidate) => candidate.version),
  };
}

function firmwarePath(configDir) {
  return selectFirmware(configDir).preferred?.file || legacyFirmwarePath(configDir);
}

function firmwareStatus(configDir) {
  const selection = selectFirmware(configDir);
  const preferred = selection.preferred;
  return {
    present: Boolean(preferred),
    valid: preferred?.status.valid ?? null,
    bytes: preferred?.status.bytes || 0,
    version: preferred?.version || null,
    versions: selection.versions,
  };
}

async function firmwareVersionChecksums(configDir, version) {
  if (!parseFirmwareVersion(version)) throw new RangeError('Invalid Switch firmware version');
  const candidate = firmwareCandidates(configDir).find((item) => item.version === version);
  if (!candidate || !inspectCandidate(candidate.file).valid) {
    const error = new Error('Switch firmware version not found or invalid');
    error.code = 'FIRMWARE_VERSION_NOT_FOUND';
    throw error;
  }
  const stat = await fs.promises.stat(candidate.file);
  const cacheKey = `${candidate.file}:${stat.size}:${stat.mtimeMs}:${stat.ctimeMs}`;
  let currentMd5 = md5Cache.get(cacheKey);
  if (!currentMd5) {
    const hash = crypto.createHash('md5');
    for await (const chunk of fs.createReadStream(candidate.file)) hash.update(chunk);
    currentMd5 = hash.digest('hex');
    if (md5Cache.size >= 64) md5Cache.clear();
    md5Cache.set(cacheKey, currentMd5);
  }
  let expectedMd5 = null;
  try {
    const referencePath = path.join(configDir, 'desktop-native', 'switch', 'firmware-expected-md5.json');
    const references = JSON.parse(await fs.promises.readFile(referencePath, 'utf8'));
    const reference = references?.[version];
    if (typeof reference === 'string' && /^[0-9a-f]{32}$/i.test(reference)) {
      expectedMd5 = reference.toLowerCase();
    }
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
  return { version, currentMd5, expectedMd5,
    matchesExpected: expectedMd5 ? currentMd5 === expectedMd5 : null };
}

async function firmwareSha256(configDir, selectedPath = firmwarePath(configDir)) {
  const hash = crypto.createHash('sha256');
  for await (const chunk of fs.createReadStream(selectedPath)) hash.update(chunk);
  return hash.digest('hex');
}

async function storeFirmware(request, configDir, expectedBytes, version = null) {
  if (version != null && !parseFirmwareVersion(version)) {
    throw new RangeError('Switch firmware version must use major.minor.patch numbers');
  }
  if (expectedBytes != null && (!Number.isSafeInteger(expectedBytes)
    || expectedBytes < MIN_FIRMWARE_BYTES || expectedBytes > MAX_FIRMWARE_BYTES)) {
    throw new RangeError('Switch firmware ZIP must be between 1 MiB and 1 GiB');
  }
  const destination = version == null
    ? legacyFirmwarePath(configDir)
    : path.join(configDir, 'desktop-native', 'switch', 'firmware-versions', `${version}.zip`);
  const directory = path.dirname(destination);
  await fs.promises.mkdir(directory, { recursive: true, mode: 0o700 });
  await fs.promises.chmod(directory, 0o700);
  const temporary = `${destination}.${crypto.randomBytes(8).toString('hex')}.tmp`;
  const file = await fs.promises.open(temporary, 'wx', 0o600);
  const hash = crypto.createHash('sha256');
  let bytes = 0;
  try {
    for await (const chunk of request) {
      bytes += chunk.length;
      if (bytes > MAX_FIRMWARE_BYTES || (expectedBytes != null && bytes > expectedBytes)) {
        throw new RangeError('Switch firmware upload is too large');
      }
      hash.update(chunk);
      let offset = 0;
      while (offset < chunk.length) {
        const result = await file.write(chunk, offset, chunk.length - offset);
        offset += result.bytesWritten;
      }
    }
    await file.sync();
    await file.close();
    if ((expectedBytes != null && bytes !== expectedBytes) || request.complete === false
      || !inspectFirmwareArchive(temporary, bytes)) {
      throw new Error('Switch firmware upload is incomplete or not a firmware ZIP with NCA files');
    }
    const sha256 = hash.digest('hex');
    if (version != null) {
      try {
        await fs.promises.link(temporary, destination);
      } catch (error) {
        if (error.code !== 'EEXIST') throw error;
        const existingSha256 = await firmwareSha256(configDir, destination);
        if (existingSha256 !== sha256) {
          const conflict = new Error('This Switch firmware version already has different content');
          conflict.code = 'FIRMWARE_VERSION_CONFLICT';
          throw conflict;
        }
      }
      await fs.promises.unlink(temporary);
    } else {
      await fs.promises.rename(temporary, destination);
      await fs.promises.chmod(destination, 0o600);
    }
    statusCache.clear();
    md5Cache.clear();
    return { bytes, sha256, version, preferredVersion: firmwareStatus(configDir).version };
  } catch (error) {
    await file.close().catch(() => {});
    await fs.promises.unlink(temporary).catch(() => {});
    throw error;
  }
}

module.exports = {
  selectFirmware,
  FIRMWARE_NAME, MIN_FIRMWARE_BYTES, MAX_FIRMWARE_BYTES,
  firmwarePath, firmwareSha256, firmwareStatus, firmwareVersionChecksums,
  inspectFirmwareArchive, storeFirmware,
};
