'use strict';
// Admin writes a full-FD source seal; Play reads it only for the same PS2 route and inode revision.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const O = fs.constants;
const MAX_BYTES = 32n * 1024n ** 3n;
function identity(s) {
  return [s.dev, s.ino, s.size, s.mtimeNs, s.ctimeNs].map(String).join(':');
}
function canonicalRoute(raw) {
  if (typeof raw !== 'string' || raw.length > 360 ||
      !raw.startsWith('/roms/ps2/') || /[?#]/.test(raw)) throw new Error('invalid_route');
  let name;
  try { name = decodeURIComponent(raw.slice('/roms/ps2/'.length)); }
  catch { throw new Error('invalid_route'); }
  if (!name || name.length > 200 || !name.endsWith('.iso') ||
      name === '.' || name === '..' || name.includes('..') ||
      /[\\/\x00-\x1f\x7f%?#]/.test(name)) throw new Error('invalid_route');
  return { route: '/roms/ps2/' + encodeURIComponent(name), name };
}
function createPs2SourceReceipt({ romsDir, receiptDir }) {
  const root = fs.realpathSync(path.join(romsDir, 'ps2'));
  const directory = path.resolve(receiptDir);
  const owner = typeof process.getuid === 'function' ? BigInt(process.getuid()) : null;
  const owned = st => owner === null || st.uid === owner;
  const sameNode = (a, b) => a.dev === b.dev && a.ino === b.ino;
  function stableDir(fd) {
    const held = fs.fstatSync(fd, { bigint: true });
    const named = fs.lstatSync(directory, { bigint: true });
    return held.isDirectory() && named.isDirectory() && !named.isSymbolicLink() &&
      sameNode(held, named) && owned(held) && owned(named) &&
      (held.mode & 0o077n) === 0n && (named.mode & 0o077n) === 0n;
  }
  function source(raw) {
    const { route, name } = canonicalRoute(raw);
    const named = path.join(root, name);
    const link = fs.lstatSync(named, { bigint: true });
    const real = fs.realpathSync(named);
    const stat = fs.statSync(named, { bigint: true });
    if (path.dirname(real) !== root || !link.isFile() || link.isSymbolicLink() ||
        !stat.isFile() || stat.nlink !== 1n || stat.size < 1n || stat.size > MAX_BYTES)
      throw new Error('invalid_source');
    return { route, named, real, id: identity(stat), bytes: String(stat.size), stat };
  }
  function dirFd(create = false) {
    if (create) {
      try { fs.mkdirSync(directory, { mode: 0o700 }); }
      catch (e) { if (e.code !== 'EEXIST') throw e; }
    }
    const fd = fs.openSync(directory, O.O_RDONLY | O.O_DIRECTORY | O.O_NOFOLLOW);
    if (!stableDir(fd)) {
      fs.closeSync(fd); throw new Error('unsafe_receipt_directory');
    }
    return fd;
  }
  function target(s) {
    const key = crypto.createHash('sha256').update(s.route).update('\0').update(s.id).digest('hex');
    return path.join(directory, key + '.json');
  }
  function validFile(fd, named, links) {
    const a = fs.fstatSync(fd, { bigint: true });
    const b = fs.lstatSync(named, { bigint: true });
    return a.isFile() && b.isFile() && !b.isSymbolicLink() &&
      sameNode(a, b) && a.nlink === links && b.nlink === links &&
      owned(a) && owned(b) && (a.mode & 0o077n) === 0n && (b.mode & 0o077n) === 0n &&
      a.size >= 2n && a.size <= 768n && a.size === b.size;
  }
  function read(s) {
    let d, fd;
    try {
      d = dirFd();
      const name = target(s);
      fd = fs.openSync(name, O.O_RDONLY | O.O_NOFOLLOW);
      if (!validFile(fd, name, 1n)) return null;
      const before = fs.fstatSync(fd, { bigint: true });
      const body = fs.readFileSync(fd, 'utf8');
      const record = JSON.parse(body);
      if (body !== JSON.stringify(record) + '\n' ||
          Object.keys(record).join(',') !== 'version,route,real,identity,bytes,sha256' ||
          record.version !== 1 || record.route !== s.route || record.real !== s.real ||
          record.identity !== s.id || record.bytes !== s.bytes ||
          !/^[0-9a-f]{64}$/.test(record.sha256)) return null;
      const after = fs.fstatSync(fd, { bigint: true });
      if (!sameNode(before, after) || before.size !== after.size ||
          before.mtimeNs !== after.mtimeNs || before.ctimeNs !== after.ctimeNs ||
          !validFile(fd, name, 1n) || !stableDir(d)) return null;
      return record.sha256;
    } catch { return null; }
    finally { if (fd !== undefined) fs.closeSync(fd); if (d !== undefined) fs.closeSync(d); }
  }
  function lookup(raw) {
    try {
      const s = source(raw);
      const digest = read(s);
      if (!digest || source(raw).id !== s.id) return null;
      return { sha256: digest, bytes: s.bytes, identity: s.id, real: s.real };
    } catch { return null; }
  }
  async function prepare(raw, { beforeChunk = async () => {} } = {}) {
    const s = source(raw);
    const saved = read(s);
    if (saved) return { status: 'ready', sha256: saved, bytes: s.bytes, warm: true };
    const fd = await fs.promises.open(s.named, O.O_RDONLY | O.O_NOFOLLOW);
    let digest, bytes = 0n;
    try {
      const before = await fd.stat({ bigint: true });
      if (!before.isFile() || identity(before) !== s.id) throw new Error('source_changed');
      const hash = crypto.createHash('sha256');
      for await (const chunk of fd.createReadStream({ autoClose: false, highWaterMark: 1024 * 1024 })) {
        await beforeChunk();
        hash.update(chunk); bytes += BigInt(chunk.length);
      }
      const after = await fd.stat({ bigint: true });
      if (identity(after) !== s.id || bytes !== after.size) throw new Error('source_changed');
      digest = hash.digest('hex');
    } finally { await fd.close(); }
    const current = source(raw);
    if (current.id !== s.id || current.real !== s.real) throw new Error('source_changed');
    const d = dirFd(true);
    const name = target(s);
    const temp = name + '.' + crypto.randomBytes(8).toString('hex') + '.tmp';
    let t, linked = false;
    try {
      const record = { version: 1, route: s.route, real: s.real, identity: s.id,
        bytes: s.bytes, sha256: digest };
      const body = JSON.stringify(record) + '\n';
      t = fs.openSync(temp, O.O_WRONLY | O.O_CREAT | O.O_EXCL | O.O_NOFOLLOW, 0o600);
      fs.writeFileSync(t, body); fs.fsyncSync(t);
      if (source(raw).id !== s.id || !stableDir(d)) throw new Error('source_changed');
      fs.linkSync(temp, name); linked = true; fs.fsyncSync(d);
      fs.unlinkSync(temp); fs.fsyncSync(d);
    } catch (e) {
      if (!linked) throw e;
      throw new Error('receipt_publish_incomplete');
    } finally {
      if (t !== undefined) {
        try {
          const held = fs.fstatSync(t, { bigint: true });
          const named = fs.lstatSync(temp, { bigint: true });
          if (sameNode(held, named) && named.isFile() && !named.isSymbolicLink()) {
            fs.unlinkSync(temp); fs.fsyncSync(d);
          }
        } catch {}
        fs.closeSync(t);
      }
      fs.closeSync(d);
    }
    if (lookup(raw)?.sha256 !== digest) throw new Error('receipt_verify_failed');
    return { status: 'ready', sha256: digest, bytes: s.bytes, warm: false };
  }
  return { lookup, prepare, canonicalRoute };
}
module.exports = { createPs2SourceReceipt, canonicalRoute };
