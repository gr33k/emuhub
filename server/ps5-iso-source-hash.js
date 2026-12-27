'use strict';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { createPs2SourceReceipt } = require('./ps5-ps2-source-receipt');
const { setTimeout: delay } = require('node:timers/promises');

const MAX_BYTES = 32 * 1024 ** 3;
// Match the PS1 client/Helper signed-offset ceiling while retaining the
// existing 32 GiB admission for every other system.
const PSX_MAX_BYTES = (1n << 63n) - 1n - 4n * 1024n ** 3n;
const CHUNK_BYTES = 1024 * 1024;
const ALLOWED = Object.freeze({ xbox: ['.iso'], xbox360: ['.iso'], psx: ['.chd'], ps2: ['.iso'], segaCD: ['.chd', '.iso'], wii: ['.rvz'] });
function identity(s) {
  return [s.dev, s.ino, s.size, s.mtimeNs, s.ctimeNs].map(String).join(':');
}
function parseRoute(raw) {
  if (typeof raw !== 'string' || raw.length > 360 || !raw.startsWith('/roms/')) return null;
  let decoded;
  try { decoded = decodeURIComponent(raw); } catch { return null; }
  const system = decoded.split('/')[2];
  if (raw.includes('?') || raw.includes('#') || decoded.includes('\\') ||
      decoded.includes('\0') || decoded.includes('//') ||
      (system !== 'xbox360' &&
       (decoded.includes('?') ||
        (decoded.includes('#') && system !== 'psx') ||
        decoded.includes('%')))) return null;
  const parts = decoded.split('/');
  if (parts[0] !== '' || parts[1] !== 'roms' || parts.length < 4 ||
      parts.slice(2).some(p => !p || p === '.' || p === '..')) return null;
  const ext = ALLOWED[parts[2]];
  const leaf = parts.at(-1);
  const format = parts[2] === 'xbox360' ? leaf.toLowerCase() : leaf;
  if (!ext || !ext.some(suffix => format.endsWith(suffix) && leaf.length > suffix.length))
    return null;
  return parts.slice(2);
}
// Pace one selected full-file hash while avoiding minutes of artificial launch latency.
function createPs5IsoSourceHash({ romsDir, chunkDelayMs = 2, maxMillis = 20 * 60 * 1000, idleMillis = 15000, ps2ReceiptDir = null }) {
  const mount = path.resolve(romsDir);
  const root = fs.realpathSync(romsDir);
  // PS2 is an optional mount. A missing receipt cache is never a reason
  // to fail a download, and must not affect unrelated libraries.
  function ps2Receipt(route) {
    if (!ps2ReceiptDir) return null;
    try {
      return createPs2SourceReceipt({ romsDir, receiptDir: ps2ReceiptDir }).lookup(route);
    } catch {
      return null;
    }
  }
  const ready = new Map();
  const failures = new Map();
  let active = null;
  function validStat(file) {
    const real = fs.realpathSync(file);
    if (!real.startsWith(root + path.sep)) throw new Error('outside_rom_root');
    const link = fs.lstatSync(file, { bigint: true });
    const stat = fs.statSync(file, { bigint: true });
    const system = path.relative(root, real).split(path.sep)[0];
    const limit = system === 'psx' ? PSX_MAX_BYTES : BigInt(MAX_BYTES);
    if (!link.isFile() || !stat.isFile() || stat.size < 1n ||
        stat.size > limit) throw new Error('invalid_source');
    return { real, stat, id: identity(stat) };
  }
  function resolveRoute(raw) {
    const parts = parseRoute(raw);
    if (!parts) throw new Error('invalid_route');
    const file = path.join(root, ...parts);
    const source = validStat(file);
    if (parts[0] === 'xbox360') {
      for (let i = 1; i < parts.length; i += 1) {
        const folder = fs.lstatSync(path.join(root, ...parts.slice(0, i)));
        if (!folder.isDirectory() || folder.isSymbolicLink())
          throw new Error('invalid_xbox360_parent');
      }
      if (source.stat.nlink !== 1n) throw new Error('invalid_xbox360_source');
    }
    return { file, ...source };
  }
  const validToken = token => typeof token === 'string' && /^[0-9a-f]{16}$/.test(token);
  async function calculate(file, expected, work) {
    const handle = await fs.promises.open(file, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW);
    try {
      const before = await handle.stat({ bigint: true });
      if (!before.isFile() || identity(before) !== expected) throw new Error('source_changed');
      const digest = crypto.createHash('sha256');
      let bytes = 0n;
      const started = Date.now();
      for await (const chunk of handle.createReadStream({ autoClose: false, highWaterMark: CHUNK_BYTES })) {
        if (work.cancelled) throw new Error('hash_cancelled');
        if (Date.now() - started > maxMillis) throw new Error('hash_timeout');
        if (Date.now() - work.lastPoll > idleMillis) throw new Error('hash_abandoned');
        digest.update(chunk);
        bytes += BigInt(chunk.length);
        if (work.token) work.done = Number(bytes); // Xbox 360 remains <= 32 GiB.
        if (chunkDelayMs) await delay(chunkDelayMs);
        if (work.cancelled) throw new Error('hash_cancelled');
      }
      if (work.cancelled) throw new Error('hash_cancelled');
      const after = await handle.stat({ bigint: true });
      if (identity(after) !== expected || bytes !== after.size) throw new Error('source_changed');
      return digest.digest('hex');
    } finally { await handle.close(); }
  }
  function request(raw, token) {
    const parts = parseRoute(raw);
    if (!parts || (parts[0] === 'xbox360' && !validToken(token)))
      return { status: 'invalid' };
    let source;
    try { source = resolveRoute(raw); } catch { return { status: 'invalid' }; }
    const { real: file, id, stat } = source;
    if (parts[0] === 'ps2') {
      const sealed = ps2Receipt(raw);
      if (sealed && sealed.identity === id && sealed.real === file &&
          sealed.bytes === String(stat.size))
        return { status: 'ready', sha256: sealed.sha256, bytes: sealed.bytes };
    }
    const cached = ready.get(file);
    if (cached && cached.id === id) return { status: 'ready', sha256: cached.sha256, bytes: String(stat.size) };
    if (cached) ready.delete(file);
    const failure = failures.get(file);
    if (failure && failure.id === id && Date.now() < failure.until) return { status: 'error' };
    if (active?.file === file) {
      if (parts[0] === 'xbox360' && active.token !== token) return { status: 'busy' };
      active.lastPoll = Date.now();
      return parts[0] === 'xbox360'
        ? { status: 'pending', done: active.done, total: Number(stat.size) }
        : { status: 'pending' };
    }
    if (active) return { status: 'busy' };
    const work = { file, route: raw, token: parts[0] === 'xbox360' ? token : null,
      cancelled: false, lastPoll: Date.now(), done: 0 };
    active = work;
    // The first request starts one bounded, streaming selected-image hash and
    // returns immediately. The PS5 polls this endpoint before a ranged GET.
    calculate(file, id, work).then(sha256 => {
      if (work.cancelled) return;
      const current = validStat(file);
      if (current.id !== id) throw new Error('source_changed');
      ready.set(file, { id, sha256 });
      failures.delete(file);
    }).catch(() => {
      if (!work.cancelled) failures.set(file, { id, until: Date.now() + 10000 });
    }).finally(() => { if (active === work) active = null; });
    return parts[0] === 'xbox360'
      ? { status: 'pending', done: 0, total: Number(stat.size) }
      : { status: 'pending' };
  }
  function cancel(raw, token) {
    const parts = parseRoute(raw);
    if (!parts || parts[0] !== 'xbox360' || !validToken(token) ||
        !active || active.route !== raw || active.token !== token)
      return { status: 'invalid' };
    active.cancelled = true;
    return { status: 'cancelled' };
  }
  function headerFor(file) {
    if (!ready.size && !ps2ReceiptDir) return null;
    const relative = path.relative(mount, file);
    if (!relative || relative === '..' || relative.startsWith('..' + path.sep) ||
        path.isAbsolute(relative)) return null;
    const key = path.join(root, relative);
    if (ps2ReceiptDir && relative.startsWith('ps2' + path.sep)) {
      const route = '/roms/' + relative.split(path.sep).map(encodeURIComponent).join('/');
      const sealed = ps2Receipt(route);
      try { if (sealed && sealed.real === fs.realpathSync(file)) return sealed.sha256; }
      catch {}
    }
    const cached = ready.get(key);
    if (!cached) return null; // No stat or hash on unrelated /roms traffic.
    try {
      const current = validStat(file);
      if (current.real === key && current.id === cached.id) return cached.sha256;
    } catch {}
    ready.delete(key);
    return null;
  }
  return { request, cancel, headerFor };
}
module.exports = { createPs5IsoSourceHash, parseRoute };
