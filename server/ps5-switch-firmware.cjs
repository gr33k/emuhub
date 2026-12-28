'use strict';

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const zlib = require('node:zlib');
const { pipeline } = require('node:stream/promises');
const { isTrustedHouseholdRequest } = require('./household-security');
const { selectFirmware, inspectFirmwareArchive } = require('./switch-firmware');

const adminPath = '/api/admin/switch-firmware/ps5';
const base = '/api/remote/ps5/switch/firmware';
const pairId = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i;
const member = /^([a-f0-9]{32})(?:\.cnmt)?\.nca$/;
const invalid = () => { throw new Error('Invalid firmware archive'); };

function headers(res) {
  res.set('Cache-Control', 'private, no-store, no-transform');
  res.set('X-Content-Type-Options', 'nosniff');
}

// Grants belong to a household pairing, never to a display name or a player.
function approved(configDir, id) {
  if (!pairId.test(id)) return false;
  try {
    const stat = fs.lstatSync(path.join(configDir, 'ps5-firmware-' + id + '.allow'));
    return stat.isFile() && stat.size === 0;
  } catch (error) {
    if (error.code === 'ENOENT') return false;
    throw error;
  }
}

function mountFirmwareAdmin(admin, { configDir, requireAdminAccount, devices }) {
  function list() {
    return devices().filter(d => d.platform === 'ps5' && d.clientId === 'ps5-native'
      && !d.revokedAt && pairId.test(d.id));
  }
  admin.get(adminPath, (req, res) => {
    headers(res);
    if (!requireAdminAccount(req, res)) return;
    try {
      return res.json({ devices: list().map(({ id, name }) => ({ id, name, allowed: approved(configDir, id) })) });
    } catch { return res.status(503).end(); }
  });
  admin.put(adminPath + '/:id', (req, res) => {
    headers(res);
    if (!requireAdminAccount(req, res)) return;
    const { id } = req.params;
    if (typeof req.body?.allowed !== 'boolean') return res.status(400).end();
    try {
      if (!list().some(d => d.id === id)) return res.status(404).end();
      const file = path.join(configDir, 'ps5-firmware-' + id + '.allow');
      if (req.body.allowed !== approved(configDir, id)) {
        if (req.body.allowed) fs.writeFileSync(file, '', { flag: 'wx', mode: 0o600 });
        else fs.unlinkSync(file);
      }
      return res.json({ allowed: approved(configDir, id) });
    } catch { return res.status(503).end(); }
  });
}

// Never extract the archive onto the server. Index only supported regular members,
// and serve each by digest from the same generation of the Admin upload.
function entries(handle, size) {
  const files = [];
  const ids = new Set();
  const valid = inspectFirmwareArchive(null, size, { handle, visit(entry) {
    const { name, mode, flags, method, compressed, uncompressed, localOffset, directoryOffset } = entry;
    if (/[\x00-\x1f]/.test(name) || (flags & ~0x80e) || ![0, 8].includes(method)) invalid();
    const kind = mode & 0xf000;
    if (name.endsWith('/') && !uncompressed && (!kind || kind === 0x4000)) return;
    const flat = path.posix.basename(name);
    const id = member.exec(flat)?.[1];
    if (!id || ids.has(id) || !compressed || !uncompressed || (kind && kind !== 0x8000)
      || (method === 0 && compressed !== uncompressed)) invalid();
    const local = Buffer.alloc(30);
    if (fs.readSync(handle.fd, local, 0, 30, localOffset) !== 30 ||
        local.readUInt16LE(6) !== flags || local.readUInt16LE(8) !== method) invalid();
    const len = local.readUInt16LE(26);
    const start = localOffset + 30 + len + local.readUInt16LE(28);
    if (start + compressed > directoryOffset || len !== Buffer.byteLength(name)) invalid();
    const filename = Buffer.alloc(len);
    if (fs.readSync(handle.fd, filename, 0, len, localOffset + 30) !== len ||
        !filename.equals(Buffer.from(name))) invalid();
    ids.add(id);
    files.push({ name: flat, start, compressed, method, size: uncompressed, crc: entry.crc, localOffset });
  } });
  if (!valid || !files.length) invalid();
  files.sort((a,b) => a.localOffset - b.localOffset);
  for (let i = 1; i < files.length; ++i) {
    if (files[i - 1].start + files[i - 1].compressed > files[i].localOffset) invalid();
  }
  return files.sort((a,b) => a.name < b.name ? -1 : 1);
}

async function* contents(handle, file) {
  const input = handle.createReadStream({ start: file.start, end: file.start + file.compressed - 1, autoClose: false });
  const data = file.method === 8 ? zlib.createInflateRaw() : input;
  if (data !== input) {
    input.on('error', error => data.destroy(error));
    input.pipe(data);
  }
  let size = 0, crc = 0;
  try {
    for await (const chunk of data) {
      size += chunk.length;
      if (size > file.size) invalid();
      crc = zlib.crc32(chunk, crc);
      yield chunk;
    }
    if (size !== file.size || crc !== file.crc) invalid();
  } finally {
    if (!input.readableEnded) input.destroy();
  }
}

async function indexArchive(handle, size, version) {
  const files = entries(handle, size);
  const byDigest = new Map();
  const manifest = { version: 1, systemId: 'switch', firmwareVersion: version, files: [] };
  for (const file of files) {
    const hash = crypto.createHash('sha256');
    for await (const chunk of contents(handle, file)) hash.update(chunk);
    const sha256 = hash.digest('hex');
    byDigest.set(sha256, file);
    manifest.files.push({ name: file.name, size: file.size, sha256 });
  }
  return { manifest, byDigest };
}

function range(req, size) {
  const query = req.originalUrl.split('?');
  if (query.length === 1) return { offset: 0, length: size };
  const parts = /^(?:offset=(0|[1-9]\d{0,9})&length=([1-9]\d{0,6})|length=([1-9]\d{0,6})&offset=(0|[1-9]\d{0,9}))$/.exec(query[1]);
  if (!parts || query.length !== 2) return null;
  const offset = Number(parts[1] ?? parts[4]);
  const length = Number(parts[2] ?? parts[3]);
  return length <= 8388608 && offset + length <= size ? { offset, length } : null;
}

async function* readSlice(handle, file, { offset, length }) {
  if (file.method === 0) {
    const start = file.start + offset;
    yield* handle.createReadStream({start, end: start + length - 1, autoClose: false});
    return;
  }
  for await (const chunk of contents(handle, file)) {
    if (offset >= chunk.length) { offset -= chunk.length; continue; }
    const part = chunk.subarray(offset, offset + length);
    yield part;
    length -= part.length;
    if (!length) return;
    offset = 0;
  }
}

function mountFirmware(server, { configDir, authenticatePaired }) {
  let generation, index, active = 0;
  function authorized(req) {
    if (!isTrustedHouseholdRequest(req) || req.get('X-EmuHub-Client') !== 'ps5-native' ||
        !/^Bearer [A-Za-z0-9._~-]+$/.test(req.get('Authorization') || '')) return false;
    const auth = authenticatePaired(req);
    return auth?.authSource === 'bearer' && auth.payload?.authOrigin === 'lan_pair'
      && auth.payload.clientId === 'ps5-native' && auth.device?.platform === 'ps5'
      && auth.device.clientId === 'ps5-native' && !auth.device.revokedAt
      && auth.user?.id && auth.user.status === 'active' && approved(configDir, auth.payload.pairId);
  }

  async function serve(req, res) {
    headers(res);
    if (active >= 3) return res.status(503).end();
    let handle;
    active++;
    try {
      if (!authorized(req)) return res.status(403).end();
      const { digest } = req.params;
      if (digest !== undefined && !/^[a-f0-9]{64}$/.test(digest)) return res.status(404).end();
      const selected = selectFirmware(configDir).preferred;
      if (!selected) return res.status(404).end();
      if (!selected.status.valid || await fs.promises.realpath(selected.file) !== selected.file) invalid();
      handle = await fs.promises.open(selected.file, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW);
      const stat = await handle.stat();
      if (!stat.isFile()) invalid();
      const key = [selected.file,stat.dev,stat.ino,stat.size,stat.ctimeMs,stat.mtimeMs].join(':');
      // Only the manifest may start indexing. Share concurrent scans for one generation.
      if (key !== generation) {
        if (digest !== undefined) return res.status(404).end();
        generation = key;
        index = indexArchive(handle, stat.size, selected.version);
      }
      const {manifest, byDigest} = await index;
      if (generation !== key || res.destroyed) return res.status(503).end();
      if (!authorized(req)) return res.status(403).end();
      if (digest === undefined) return res.json(manifest);
      const file = byDigest.get(digest);
      if (!file) return res.status(404).end();
      const slice = range(req, file.size);
      if (!slice || req.headers.range) return res.status(400).end();
      res.set('Content-Type', 'application/octet-stream');
      res.set('Content-Length', String(slice.length));
      if (req.method === 'HEAD') return res.end();
      await pipeline(readSlice(handle, file, slice), res);
    } catch {
      if (!res.headersSent && !res.destroyed) {
        res.removeHeader('Content-Length');
        return res.status(503).end();
      }
      res.destroy();
    } finally {
      active--;
      if (handle) await handle.close().catch(() => {});
    }
  }
  server.get(base + '/manifest', serve);
  server.get(base + '/file/:digest', serve);
}

module.exports = { mountFirmwareAdmin, mountFirmware };
