'use strict';

const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const FIRMWARE_NAME = 'PSVUPDAT.PUP';
const FONT_NAME = 'PSP2UPDAT.PUP';
const FONT_BYTES = 56_768_512;
const FONT_SHA256 = 'f372d306a7f2711125bea29aa75cbcb1eb19724e9648478fba07b8d655b37344';
const MIN_FIRMWARE_BYTES = 64 * 1024 * 1024;
const MAX_FIRMWARE_BYTES = 512 * 1024 * 1024;
const MAGIC = Buffer.from('SCEUF');
const hashCache = new Map();

function firmwarePath(configDir) {
  return path.join(configDir, 'firmware', 'vita', FIRMWARE_NAME);
}

function fontPath(configDir) {
  return path.join(configDir, 'firmware', 'vita', FONT_NAME);
}

function fontStatus(configDir) {
  const filePath = fontPath(configDir);
  try {
    const stat = fs.statSync(filePath);
    if (!stat.isFile()) return { present: false, valid: false, bytes: 0 };
    if (stat.size !== FONT_BYTES) return { present: true, valid: false, bytes: stat.size };
    const header = Buffer.alloc(MAGIC.length);
    const fd = fs.openSync(filePath, 'r');
    try { fs.readSync(fd, header, 0, header.length, 0); } finally { fs.closeSync(fd); }
    return { present: true, valid: header.equals(MAGIC), bytes: stat.size };
  } catch (error) {
    if (error.code === 'ENOENT') return { present: false, valid: null, bytes: 0 };
    throw error;
  }
}

function firmwareStatus(configDir) {
  const filePath = firmwarePath(configDir);
  try {
    const stat = fs.statSync(filePath);
    if (!stat.isFile()) return { present: false, valid: false, bytes: 0 };
    const header = Buffer.alloc(MAGIC.length);
    const fd = fs.openSync(filePath, 'r');
    try { fs.readSync(fd, header, 0, header.length, 0); } finally { fs.closeSync(fd); }
    return {
      present: true,
      valid: stat.size >= MIN_FIRMWARE_BYTES && stat.size <= MAX_FIRMWARE_BYTES && header.equals(MAGIC),
      bytes: stat.size,
    };
  } catch (error) {
    if (error.code === 'ENOENT') return { present: false, valid: null, bytes: 0 };
    throw error;
  }
}

async function sha256File(filePath) {
  const stat = await fs.promises.stat(filePath);
  const key = `${filePath}:${stat.size}:${stat.mtimeMs}:${stat.ctimeMs}`;
  if (hashCache.has(key)) return hashCache.get(key);
  const hash = crypto.createHash('sha256');
  for await (const chunk of fs.createReadStream(filePath)) hash.update(chunk);
  const value = hash.digest('hex');
  hashCache.clear();
  hashCache.set(key, value);
  return value;
}

async function firmwareSha256(configDir) { return sha256File(firmwarePath(configDir)); }
async function fontSha256(configDir) { return sha256File(fontPath(configDir)); }

async function storeFirmware(request, configDir, expectedBytes) {
  if (expectedBytes != null && (!Number.isSafeInteger(expectedBytes)
    || expectedBytes < MIN_FIRMWARE_BYTES || expectedBytes > MAX_FIRMWARE_BYTES)) {
    throw new RangeError('Vita firmware size must be between 64 and 512 MiB');
  }
  const destination = firmwarePath(configDir);
  await fs.promises.mkdir(path.dirname(destination), { recursive: true, mode: 0o700 });
  const temporary = `${destination}.${crypto.randomBytes(8).toString('hex')}.tmp`;
  const file = await fs.promises.open(temporary, 'wx', 0o600);
  const hash = crypto.createHash('sha256');
  let bytes = 0;
  let header = Buffer.alloc(0);
  try {
    for await (const chunk of request) {
      bytes += chunk.length;
      if (bytes > MAX_FIRMWARE_BYTES || (expectedBytes != null && bytes > expectedBytes)) {
        throw new RangeError('Vita firmware upload is too large');
      }
      if (header.length < MAGIC.length) {
        header = Buffer.concat([header, chunk.subarray(0, MAGIC.length - header.length)]);
      }
      hash.update(chunk);
      let offset = 0;
      while (offset < chunk.length) {
        const written = await file.write(chunk, offset, chunk.length - offset);
        offset += written.bytesWritten;
      }
    }
    if ((expectedBytes != null && bytes !== expectedBytes) || bytes < MIN_FIRMWARE_BYTES
      || !header.equals(MAGIC) || request.complete === false) {
      throw new Error('Vita firmware upload is incomplete or is not a Vita update package');
    }
    await file.sync();
    await file.close();
    await fs.promises.rename(temporary, destination);
    hashCache.clear();
    return { bytes, sha256: hash.digest('hex') };
  } catch (error) {
    await file.close().catch(() => {});
    await fs.promises.unlink(temporary).catch(() => {});
    throw error;
  }
}

module.exports = {
  FIRMWARE_NAME, MIN_FIRMWARE_BYTES, MAX_FIRMWARE_BYTES,
  firmwarePath, firmwareSha256, firmwareStatus, storeFirmware,
  FONT_NAME, FONT_BYTES, FONT_SHA256, fontPath, fontSha256, fontStatus,
};
