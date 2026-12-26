const fs = require('node:fs/promises');
const path = require('node:path');
const zlib = require('node:zlib');
const { promisify } = require('node:util');
const crypto = require('node:crypto');
const inflate = promisify(zlib.inflate);
const crcTable = Array.from({ length: 256 }, (_, value) => {
  for (let bit = 0; bit < 8; bit++) value = (value >>> 1) ^ ((value & 1) ? 0xedb88320 : 0);
  return value >>> 0;
});
function crc32(bytes) {
  if (zlib.crc32) return zlib.crc32(bytes);
  let crc = 0xffffffff;
  for (const byte of bytes) crc = crcTable[(crc ^ byte) & 255] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

async function pngBytesValid(bytes) {
  const data = [];
  let offset = 8;
  let ended = false;
  while (offset + 12 <= bytes.length) {
    const length = bytes.readUInt32BE(offset);
    if (length > bytes.length - offset - 12) return false;
    const kind = bytes.toString('ascii', offset + 4, offset + 8);
    // Browsers ignore broken ancillary metadata (e.g. iCCP), not usable pixels.
    if (kind[0] === kind[0].toUpperCase()
      && crc32(bytes.subarray(offset + 4, offset + 8 + length)) !== bytes.readUInt32BE(offset + 8 + length)) return false;
    if (kind === 'IDAT') data.push(bytes.subarray(offset + 8, offset + 8 + length));
    if (kind === 'IEND') { ended = length === 0; break; }
    offset += length + 12;
  }
  if (!ended || !data.length) return false;
  try {
    const decoded = await inflate(Buffer.concat(data), { maxOutputLength: 64 * 1024 * 1024 });
    const samples = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 }[bytes[25]];
    if (!samples) return false;
    if (bytes[28] === 0) {
      const rowBytes = Math.ceil(bytes.readUInt32BE(16) * samples * bytes[24] / 8);
      if (decoded.length !== (rowBytes + 1) * bytes.readUInt32BE(20)) return false;
      for (let row = 0; row < decoded.length; row += rowBytes + 1) if (decoded[row] > 4) return false;
    }
    return decoded.length > 0;
  } catch { return false; }
}

function imageHeaderValid(bytes, size) {
  if (bytes.length >= 24 && bytes.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex'))) {
    return size >= 45 && bytes.toString('ascii', 12, 16) === 'IHDR'
      && bytes.readUInt32BE(16) > 0 && bytes.readUInt32BE(20) > 0;
  }
  if (bytes.length >= 12 && bytes.toString('ascii', 0, 4) === 'RIFF'
    && bytes.toString('ascii', 8, 12) === 'WEBP') return size >= 20;
  if (bytes.length >= 4 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return size >= 20 && bytes[3] !== 0 && bytes[3] !== 0xff;
  }
  if (bytes.length >= 10 && /^GIF8[79]a$/.test(bytes.toString('ascii', 0, 6))) {
    return size >= 14 && bytes.readUInt16LE(6) > 0 && bytes.readUInt16LE(8) > 0;
  }
  if (bytes.length >= 26 && bytes.toString('ascii', 0, 2) === 'BM') return size >= 30;
  return false;
}

// Validate cached PNG integrity off the request event loop; unchanged files are not decoded again.
function createGameLogoIndex({ io = fs, concurrency = 4, maxEntries = 100000, cacheDir = '', refreshMs = 300000 } = {}) {
  const cache = new Map();
  const snapshots = new Map();
  const refreshing = new Map();
  const refreshQueue = [];
  let refreshActive = false;
  function runNextRefresh() {
    if (refreshActive || !refreshQueue.length) return;
    refreshActive = true;
    const { identity, directory, names, options } = refreshQueue.shift();
    setImmediate(() => {
      scan(directory, names, { ...options, fresh: true })
        .catch(() => null)
        .finally(() => {
          refreshing.delete(identity.key);
          refreshActive = false;
          runNextRefresh();
        });
    });
  }
  function queueRefresh(identity, directory, names, options) {
    if (refreshing.has(identity.key) || refreshQueue.length >= 16) return;
    refreshing.set(identity.key, true);
    refreshQueue.push({ identity, directory, names, options });
    runNextRefresh();
  }
  async function snapshotIdentity(directory, names, options) {
    const stat = await io.stat(directory);
    const mode = `v2:${options.fullPng !== false}:${!!options.video}`;
    const key = crypto.createHash('sha256').update(`${directory}:${mode}`).digest('hex');
    const signature = crypto.createHash('sha256').update(`${stat.mtimeMs}:${stat.ctimeMs}:${names.join('\0')}`).digest('hex');
    return { key, signature };
  }
  async function saveSnapshot(identity, result) {
    const record = { version: 1, signature: identity.signature, checkedAt: Date.now(),
      valid: [...result.valid], invalid: result.invalid };
    snapshots.set(identity.key, record);
    if (cacheDir) {
      try {
        await io.mkdir(cacheDir, { recursive: true });
        const dest = path.join(cacheDir, `${identity.key}.json`);
        const temp = `${dest}.${process.pid}.tmp`;
        await io.writeFile(temp, JSON.stringify(record));
        await io.rename(temp, dest);
      } catch { /* A read-only cache must not stop media validation. */ }
    }
    return result;
  }
  async function inspect(filePath, { fullPng = true, video = false } = {}) {
    let handle;
    try {
      const stat = await io.stat(filePath);
      if (!stat.isFile()) return { valid: false, reason: 'not-file' };
      const fingerprint = `${stat.size}:${stat.mtimeMs}:${stat.ctimeMs}:${fullPng}:${video}`;
      const cached = cache.get(filePath);
      if (cached?.fingerprint === fingerprint) return cached;
      handle = await io.open(filePath, 'r');
      const bytes = Buffer.alloc(32);
      const { bytesRead } = await handle.read(bytes, 0, bytes.length, 0);
      const header = bytes.subarray(0, bytesRead);
      let valid = video
        ? bytesRead >= 12 && header.toString('ascii', 4, 8) === 'ftyp' && stat.size >= 32
        : imageHeaderValid(header, stat.size);
      if (valid && !video && header[0] === 0x89 && fullPng) {
        valid = stat.size <= 32 * 1024 * 1024 && await pngBytesValid(await io.readFile(filePath));
      }
      const result = { fingerprint, size: stat.size, valid,
        reason: valid ? '' : header.toString('ascii').trim() === 'NOMEDIA' ? 'NOMEDIA' : 'invalid-image-header' };
      if (cache.size >= maxEntries) cache.delete(cache.keys().next().value);
      cache.set(filePath, result);
      return result;
    } catch (error) {
      return { valid: false, reason: error.code || 'unreadable' };
    } finally {
      if (handle) await handle.close();
    }
  }
  async function scan(directory, names, options = {}) {
    const identity = cacheDir ? await snapshotIdentity(directory, names, options) : null;
    let saved = identity ? snapshots.get(identity.key) : null;
    if (identity) {
      if (!saved) {
        try {
          saved = JSON.parse(await io.readFile(path.join(cacheDir, `${identity.key}.json`), 'utf8'));
          if (saved.version === 1 && Array.isArray(saved.valid) && Array.isArray(saved.invalid)) snapshots.set(identity.key, saved);
          else saved = null;
        } catch {}
      }
      if (saved?.signature === identity.signature && !options.fresh) {
        if (Date.now() - saved.checkedAt > refreshMs) queueRefresh(identity, directory, names, options);
        return { valid: new Set(saved.valid), invalid: saved.invalid };
      }
    }
    const priorValid = new Set(saved?.valid || []);
    const priorInvalid = new Map((saved?.invalid || []).map(entry => [entry.name, entry]));
    const canReuse = Number.isFinite(saved?.checkedAt) && saved.checkedAt > 0;
    const valid = new Set();
    const invalid = [];
    let cursor = 0;
    await Promise.all(Array.from({ length: concurrency }, async () => {
      while (cursor < names.length) {
        const name = names[cursor++];
        if (!(options.video ? /\.mp4$/i : /\.png$/i).test(name)) continue;
        if (canReuse && (priorValid.has(name.toLowerCase()) || priorInvalid.has(name))) {
          try {
            const stat = await io.stat(path.join(directory, name));
            if (stat.isFile() && stat.mtimeMs < saved.checkedAt && stat.ctimeMs < saved.checkedAt) {
              if (priorValid.has(name.toLowerCase())) valid.add(name.toLowerCase());
              else invalid.push(priorInvalid.get(name));
              continue;
            }
          } catch { /* Missing or unreadable files must be re-inspected. */ }
        }
        const result = await inspect(path.join(directory, name), options);
        if (result.valid) valid.add(name.toLowerCase());
        else invalid.push({ name, reason: result.reason, size: result.size });
      }
    }));
    const result = { valid, invalid };
    if (identity && (await snapshotIdentity(directory, names, options)).signature === identity.signature) {
      await saveSnapshot(identity, result);
    }
    return result;
  }
  async function seed(directory, names, result, options = {}) {
    return saveSnapshot(await snapshotIdentity(directory, names, options), result);
  }
  return { inspect, scan, seed };
}

module.exports = { createGameLogoIndex, imageHeaderValid, pngBytesValid };
