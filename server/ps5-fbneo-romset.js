'use strict';

// Exact, bounded ROM-set admission for the PS5 FBNeo lane. A source is
// eligible only if its archive hash and every decompressed game member agree
// with the pinned driver manifest. The returned Buffer is the verified body;
// serving it avoids reopening a path after validation.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const zlib = require('node:zlib');

const MAX_ARCHIVE = 16 * 1024 * 1024;
const MAX_MEMBER = 8 * 1024 * 1024;
const MAX_ENTRIES = 128;
const crcTable = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let i = 0; i < 8; i++) c = c & 1 ? (c >>> 1) ^ 0xedb88320 : c >>> 1;
  return c >>> 0;
});

function crc32(bytes) {
  let c = 0xffffffff;
  for (const byte of bytes) c = crcTable[(c ^ byte) & 255] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function inspectZip(bytes, members, { allowExtra = false } = {}) {
  if (!Buffer.isBuffer(bytes) || bytes.length < 22 || bytes.length > MAX_ARCHIVE) throw Error('archive_size');
  const expected = new Map(members.map((m) => [m.name.toLowerCase(), m]));
  if (!expected.size || expected.size !== members.length || expected.size > MAX_ENTRIES) throw Error('manifest_members');
  let eocd = -1;
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 65557); i--) {
    if (bytes.readUInt32LE(i) === 0x06054b50 && i + 22 + bytes.readUInt16LE(i + 20) === bytes.length) { eocd = i; break; }
  }
  if (eocd < 0 || bytes.readUInt16LE(eocd + 4) !== 0 || bytes.readUInt16LE(eocd + 6) !== 0) throw Error('zip_directory');
  const count = bytes.readUInt16LE(eocd + 10);
  const directorySize = bytes.readUInt32LE(eocd + 12);
  const directoryOffset = bytes.readUInt32LE(eocd + 16);
  if (count < expected.size || (!allowExtra && count !== expected.size) || count > MAX_ENTRIES || bytes.readUInt16LE(eocd + 8) !== count ||
      directoryOffset + directorySize !== eocd) throw Error('zip_entries');
  let at = directoryOffset;
  const seen = new Set();
  for (let i = 0; i < count; i++) {
    if (at + 46 > eocd || bytes.readUInt32LE(at) !== 0x02014b50) throw Error('zip_central');
    const flags = bytes.readUInt16LE(at + 8);
    const method = bytes.readUInt16LE(at + 10);
    const crc = bytes.readUInt32LE(at + 16);
    const packed = bytes.readUInt32LE(at + 20);
    const size = bytes.readUInt32LE(at + 24);
    const nameLength = bytes.readUInt16LE(at + 28);
    const extraLength = bytes.readUInt16LE(at + 30);
    const commentLength = bytes.readUInt16LE(at + 32);
    const localOffset = bytes.readUInt32LE(at + 42);
    const next = at + 46 + nameLength + extraLength + commentLength;
    if (next > eocd || !nameLength || size > MAX_MEMBER || packed > MAX_ARCHIVE ||
        flags & 1 || flags & 0x40 || ![0, 8].includes(method)) throw Error('zip_member_header');
    const nameBytes = bytes.subarray(at + 46, at + 46 + nameLength);
    const name = nameBytes.toString('ascii');
    if (!/^[A-Za-z0-9][A-Za-z0-9_.-]*$/.test(name) || !nameBytes.equals(Buffer.from(name, 'ascii'))) throw Error('zip_member_name');
    const key = name.toLowerCase();
    const want = expected.get(key);
    if (seen.has(key) || (!want && !allowExtra) ||
        (want && (size !== want.size || crc !== parseInt(want.crc32, 16)))) throw Error('zip_member_mismatch');
    seen.add(key);
    if (localOffset + 30 > directoryOffset || bytes.readUInt32LE(localOffset) !== 0x04034b50 ||
        bytes.readUInt16LE(localOffset + 6) !== flags || bytes.readUInt16LE(localOffset + 8) !== method) throw Error('zip_local');
    const localNameLength = bytes.readUInt16LE(localOffset + 26);
    const localExtraLength = bytes.readUInt16LE(localOffset + 28);
    const start = localOffset + 30 + localNameLength + localExtraLength;
    if (start + packed > directoryOffset || localNameLength !== nameLength ||
        !bytes.subarray(localOffset + 30, localOffset + 30 + localNameLength).equals(nameBytes)) throw Error('zip_local_name');
    const packedBytes = bytes.subarray(start, start + packed);
    const plain = method === 0 ? packedBytes : zlib.inflateRawSync(packedBytes, { maxOutputLength: size + 1 });
    if (plain.length !== size || crc32(plain) !== crc) throw Error('zip_crc');
    at = next;
  }
  if (at !== eocd || [...expected.keys()].some((key) => !seen.has(key))) throw Error('zip_directory_end');
}

// Use the same bounded, no-follow archive read for the required parent set.
// The parent stays in its original location; admission never serves or rewrites it.
function readPinnedParent(root, parent) {
  if (!root || parent.root !== 'parent_bios' || parent.file !== 'neogeo.zip' ||
      !validSha(parent.sha256) || !Array.isArray(parent.members) || !parent.members.length)
    throw Error('parent_manifest');
  const rootReal = fs.realpathSync(root);
  const file = path.join(rootReal, parent.file);
  const stat = fs.lstatSync(file);
  if (!stat.isFile() || stat.isSymbolicLink() || stat.size < 22 || stat.size > MAX_ARCHIVE ||
      path.dirname(fs.realpathSync(file)) !== rootReal) throw Error('unsafe_file');
  const fd = fs.openSync(file, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW);
  let bytes;
  try {
    const opened = fs.fstatSync(fd);
    if (!opened.isFile() || opened.ino !== stat.ino || opened.dev !== stat.dev || opened.size !== stat.size)
      throw Error('source_changed');
    bytes = Buffer.allocUnsafe(opened.size);
    let read = 0;
    while (read < bytes.length) {
      const n = fs.readSync(fd, bytes, read, bytes.length - read, read);
      if (!n) throw Error('short_read');
      read += n;
    }
  } finally { fs.closeSync(fd); }
  const sha256 = crypto.createHash('sha256').update(bytes).digest('hex');
  if (sha256 !== parent.sha256) throw Error('source_hash_drift');
  inspectZip(bytes, parent.members, { allowExtra: true });
  return { sha256, size: bytes.length };
}

function validKey(value) { return typeof value === 'string' && /^[a-z0-9][a-z0-9_-]{0,79}$/.test(value); }
function validSha(value) { return typeof value === 'string' && /^[a-f0-9]{64}$/.test(value); }

function preflight({ manifest, roots, systemId, gameKey, sourceFile, coreSha256, includeBody = false }) {
  if (!['neogeoaes', 'arcade'].includes(systemId) || !validKey(gameKey) || sourceFile !== gameKey + '.zip') return { ok: false, reason: 'invalid_request' };
  if (!validSha(coreSha256) || coreSha256 !== manifest.core.sha256) return { ok: false, reason: 'core_drift' };
  const game = manifest.games[gameKey];
  if (!game || !Array.isArray(game.systems) || !game.systems.includes(systemId) ||
      game.sourceFile !== sourceFile || !Array.isArray(game.members) ||
      !Array.isArray(game.sources) || game.sources.length < 1 || game.sources.length > 8)
    return { ok: false, reason: 'unmanifested_game' };
  const parent = manifest.parents?.[game.parent];
  if (!parent) return { ok: false, reason: 'parent_manifest' };
  let parentReceipt;
  try { parentReceipt = readPinnedParent(roots.parent_bios, parent); }
  catch (error) { return { ok: false, reason: 'parent_' + (error.code === 'ENOENT' ? 'missing' : error.message) }; }
  const options = [];
  for (const source of game.sources) {
    if (!['neogeoaes', 'fbneo_candidates'].includes(source.root) ||
        source.file !== sourceFile || !validSha(source.sha256)) { options.push({ root: source.root, reason: 'invalid_manifest' }); continue; }
    const root = roots[source.root];
    if (!root) { options.push({ root: source.root, reason: 'root_unavailable' }); continue; }
    try {
      const rootReal = fs.realpathSync(root);
      const file = path.join(rootReal, source.file);
      const stat = fs.lstatSync(file);
      if (!stat.isFile() || stat.isSymbolicLink() || stat.size < 22 || stat.size > MAX_ARCHIVE ||
          path.dirname(fs.realpathSync(file)) !== rootReal) throw Error('unsafe_file');
      const fd = fs.openSync(file, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW);
      let bytes;
      try {
        const opened = fs.fstatSync(fd);
        if (!opened.isFile() || opened.ino !== stat.ino || opened.dev !== stat.dev || opened.size !== stat.size) throw Error('source_changed');
        bytes = Buffer.allocUnsafe(opened.size);
        let read = 0;
        while (read < bytes.length) {
          const n = fs.readSync(fd, bytes, read, bytes.length - read, read);
          if (!n) throw Error('short_read');
          read += n;
        }
      } finally { fs.closeSync(fd); }
      const sha256 = crypto.createHash('sha256').update(bytes).digest('hex');
      if (sha256 !== source.sha256) throw Error('source_hash_drift');
      inspectZip(bytes, game.members);
      const choice = { root: source.root, sha256, size: bytes.length, reason: 'compatible' };
      options.push(choice);
      return { ok: true, selected: choice, parent: parentReceipt, options, body: includeBody ? bytes : undefined };
    } catch (error) { options.push({ root: source.root, reason: error.code === 'ENOENT' ? 'missing' : error.message }); }
  }
  return { ok: false, reason: 'no_compatible_source', options };
}

module.exports = { preflight, inspectZip };
