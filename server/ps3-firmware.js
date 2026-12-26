const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const FIRMWARE_NAME = 'PS3UPDAT.PUP';
const MIN_FIRMWARE_BYTES = 64 * 1024 * 1024;
const MAX_FIRMWARE_BYTES = 512 * 1024 * 1024;
const PUP_MAGIC = Buffer.from('SCEUF');
const hashCache = new Map();

function firmwarePath(configDir) {
  return path.join(configDir, 'firmware', 'ps3', FIRMWARE_NAME);
}

function firmwareStatus(configDir) {
  const filePath = firmwarePath(configDir);
  try {
    const stat = fs.statSync(filePath);
    if (!stat.isFile()) return { present: false, valid: false, bytes: 0 };
    const fd = fs.openSync(filePath, 'r');
    const header = Buffer.alloc(PUP_MAGIC.length);
    try { fs.readSync(fd, header, 0, header.length, 0); } finally { fs.closeSync(fd); }
    return {
      present: true,
      valid: stat.size >= MIN_FIRMWARE_BYTES
        && stat.size <= MAX_FIRMWARE_BYTES
        && header.equals(PUP_MAGIC),
      bytes: stat.size,
    };
  } catch (error) {
    if (error.code === 'ENOENT') return { present: false, valid: null, bytes: 0 };
    throw error;
  }
}

async function firmwareSha256(configDir) {
  const filePath = firmwarePath(configDir);
  const stat = await fs.promises.stat(filePath);
  const key = `${filePath}:${stat.size}:${stat.mtimeMs}:${stat.ctimeMs}`;
  if (hashCache.has(key)) return hashCache.get(key);
  const digest = crypto.createHash('sha256');
  for await (const chunk of fs.createReadStream(filePath)) digest.update(chunk);
  const value = digest.digest('hex');
  hashCache.clear();
  hashCache.set(key, value);
  return value;
}

async function storeFirmware(request, configDir, expectedBytes, limits = {}) {
  const minBytes = limits.minBytes ?? MIN_FIRMWARE_BYTES;
  const maxBytes = limits.maxBytes ?? MAX_FIRMWARE_BYTES;
  if (expectedBytes != null && (!Number.isSafeInteger(expectedBytes)
    || expectedBytes < minBytes || expectedBytes > maxBytes)) {
    throw new RangeError('Firmware file size is outside the supported range');
  }
  const destination = firmwarePath(configDir);
  await fs.promises.mkdir(path.dirname(destination), { recursive: true, mode: 0o700 });
  const temporary = `${destination}.${crypto.randomBytes(8).toString('hex')}.tmp`;
  const file = await fs.promises.open(temporary, 'wx', 0o600);
  const digest = crypto.createHash('sha256');
  let bytes = 0;
  let header = Buffer.alloc(0);
  try {
    for await (const chunk of request) {
      bytes += chunk.length;
      if (bytes > maxBytes || (expectedBytes != null && bytes > expectedBytes)) {
        throw new RangeError('Firmware upload is too large');
      }
      if (header.length < PUP_MAGIC.length) {
        header = Buffer.concat([header, chunk.subarray(0, PUP_MAGIC.length - header.length)]);
      }
      digest.update(chunk);
      let offset = 0;
      while (offset < chunk.length) {
        const result = await file.write(chunk, offset, chunk.length - offset);
        offset += result.bytesWritten;
      }
    }
    if ((expectedBytes != null && bytes !== expectedBytes)
      || bytes < minBytes || !header.equals(PUP_MAGIC) || request.complete === false) {
      throw new Error('Firmware upload is incomplete or is not a PS3 update package');
    }
    await file.sync();
    await file.close();
    await fs.promises.rename(temporary, destination);
    hashCache.clear();
    return { bytes, sha256: digest.digest('hex') };
  } catch (error) {
    await file.close().catch(() => {});
    await fs.promises.unlink(temporary).catch(() => {});
    throw error;
  }
}

module.exports = {
  FIRMWARE_NAME,
  MAX_FIRMWARE_BYTES,
  MIN_FIRMWARE_BYTES,
  firmwarePath,
  firmwareSha256,
  firmwareStatus,
  storeFirmware,
};
