'use strict';

const crypto = require('node:crypto');
const fs = require('node:fs/promises');
const path = require('node:path');
const { isTrustedHouseholdRequest } = require('./household-security');
const { preparedDiscName, MAX_CHD_BYTES } = require('./ps5-prepared-disc');

const sha = value => crypto.createHash('sha256').update(value).digest('hex');
const digest = value => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
const safe = value => typeof value === 'string' && value && value === value.trim()
  && !value.startsWith('.') && !/[\\/\x00-\x1f\x7f]/.test(value) && Buffer.byteLength(value) <= 512;

function valid(body) {
  return body?.version === 1 && Object.keys(body).length === 5 &&
    typeof body.systemId === 'string' && /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,63}$/.test(body.systemId) &&
    safe(body.gameKey) && typeof body.extension === 'string' && /^[a-z0-9]{1,12}$/.test(body.extension) &&
    Number.isSafeInteger(body.bytes) && body.bytes > 0;
}

function receiptName({ systemId, gameKey, extension, bytes }) {
  return sha(JSON.stringify([1, systemId, gameKey, extension, bytes])) + '.json';
}

// Only a trusted catalog can select the file. Offline receipts stay authoritative.
function fingerprint(s) {
  if (!s.isFile()) throw Error('unsafe file');
  return [s.dev, s.ino, s.size, s.mtimeNs, s.ctimeNs].map(String).join(':');
}
async function identity(file) {
  const s = await fs.lstat(file, { bigint: true });
  if (await fs.realpath(file) !== file) throw Error('unsafe file');
  return fingerprint(s);
}

function location(roots, { root, relative }) {
  if (!['romsDir', 'dataDir', 'configDir'].includes(root) ||
      !relative.split('/').every(safe)) throw Error('unsafe binding');
  return path.join(roots[root], relative);
}

async function readJson(file, max) {
  const handle = await fs.open(file, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK);
  try {
    const st = await handle.stat();
    if (!st.isFile() || st.size > max) throw Error('invalid metadata');
    return JSON.parse(await handle.readFile('utf8'));
  } finally { await handle.close(); }
}

const { fromScannerState } = require('./ps5-xbox360-scanner-catalog');
const { MAX_ARCHIVE_BYTES, MAX_ROM_BYTES, parseNdsListing } = require('./ps5-ds-rom');
const { spawn } = require('node:child_process');
const { setTimeout: pause } = require('node:timers/promises');
const directTypes = {
  nes: 'nes', snes: 'sfc smc', gb: 'gb', gbc: 'gbc', gba: 'gba', n64: 'z64 n64 v64',
  amiga: 'adf', atari2600: 'a26', atari7800: 'a78', jaguar: 'j64', lynx: 'lnx',
  ngp: 'ngc ngp', pce: 'pce', sega32x: '32x', segaGG: 'gg', segaMD: 'md gen',
  segaMS: 'sms', segaSG: 'sg', vb: 'vb', ws: 'wsc ws', nds: 'nds',
  dos: 'zip', scummvm: 'zip', dreamcast: 'chd', neocd: 'chd', segaCD: 'chd',
  psx: 'chd', ps2: 'iso chd', psp: 'iso cso', xbox: 'iso', wiiu: 'wua',
  switch: 'nsp xci', switch2: 'nup', '3do': 'iso', pcfx: 'chd', pcecd: 'chd',
  segaSaturn: 'chd', cdi: 'chd',
};

async function deliveredArtifact(roots, request) {
  const { systemId: id, gameKey, extension: ext, bytes } = request;
  const scanner = id === 'xbox360' && ext === 'iso';
  const managed = id === '3ds' && ext === 'cci';
  if (!valid(request) || bytes > 64 * 1024 ** 3 ||
      !(scanner || managed || (Object.hasOwn(directTypes, id) && directTypes[id].split(' ').includes(ext)))) return null;

  // Resolve the same catalog entry as the delivery route, never a client-supplied path.
  const bindings = new Map();
  async function bind(root, relative) {
    const file = location(roots, { root, relative });
    bindings.set(file, await identity(file));
    return file;
  }
  const config = await bind('configDir', id + '.json');
  const catalog = await readJson(config, scanner ? 1500000 : 8 * 1024 * 1024);
  const { items } = catalog;
  if (catalog.root !== id || !items || Array.isArray(items) || typeof items !== 'object') return null;
  let key = gameKey;
  if (scanner) {
    const scan = await bind('configDir', 'scan-results.json');
    const state = await readJson(scan, 1500000);
    if (state.results?.filter(r => r?.systemId === id).length !== 1) return null;
    const matches = fromScannerState(catalog, state).trimEnd().split('\n').slice(1)
      .map(line => line.split('\t').map(decodeURIComponent))
      .filter(([k, , file]) => k === gameKey || path.basename(file) === gameKey + '.iso');
    if (matches.length !== 1) return null;
    key = matches[0][0];
  }
  const item = Object.hasOwn(items, key) && items[key];
  const source = item?.source_file;
  if (!safe(key) || item?.type !== 'game' || item.hidden || typeof source !== 'string' ||
      !source.split('/').every(safe) || (!scanner && !safe(source)) ||
      Object.keys(items).filter(k => k.toLowerCase() === key.toLowerCase()).length !== 1 ||
      Object.values(items).filter(row => row?.source_file === source).length !== 1 ||
      !roots.visible(id, key, source, item)) return null;
  const hidden = await readJson(path.join(roots.configDir, id + '-hidden.json'), 4194304)
    .catch(error => { if (error.code === 'ENOENT') return []; throw error; });
  if (!Array.isArray(hidden) || hidden.includes(key) || hidden.includes(gameKey)) return null;

  const original = await bind('romsDir', id + '/' + source);
  let file = original, expected, member = false;
  const ending = path.extname(source).toLowerCase();
  if (managed) {
    await bind('configDir', 'managed/3ds/manifest/' + sha(source) + '.json');
    const image = await roots.managed(key);
    if (image?.key !== key || image.format !== 'cci' || image.bytes !== bytes || !digest(image.revision)) return null;
    const output = path.basename(image.sourcePath);
    if (!/^[a-f0-9]{64}\.cci$/.test(output)) return null;
    file = await bind('configDir', 'managed/3ds/output/' + output);
    if (file !== image.sourcePath) return null;
    expected = image.revision;
  } else if (id === 'nds' && ending === '.rar') {
    if (source.length > 200 || bytes > MAX_ROM_BYTES || Number(bindings.get(file).split(':')[2]) > MAX_ARCHIVE_BYTES) return null;
    member = true;
  } else if (id === 'cdi' && ending !== '.chd') {
    const stem = 'ps5-prepared/cdi/' + sha(source).slice(0, 24);
    const record = await bind('dataDir', stem + '.json');
    if (Number(bindings.get(record).split(':')[2]) > 65536) return null;
    file = await bind('dataDir', stem + '.chd');
    const prepared = require('./ps5-cdi-prepared').resolve(source, roots.romsDir, roots.dataDir);
    if (prepared?.filePath !== file || prepared.bytes !== bytes) return null;
  } else if (ext === 'chd' && preparedDiscName(id, source)) {
    const name = preparedDiscName(id, source);
    if (bytes < 8 || bytes > MAX_CHD_BYTES || Object.values(items).filter(row =>
      preparedDiscName(id, row?.source_file)?.toLowerCase() === name.toLowerCase()).length !== 1) return null;
    file = await bind('dataDir', 'ps5-prepared/' + id + '/' + name);
    const handle = await openBound(file, bindings.get(file));
    try {
      const header = Buffer.alloc(8);
      if ((await handle.read(header, 0, 8, 0)).bytesRead !== 8 || !header.equals(Buffer.from('MComprHD'))) return null;
    } finally { await handle.close(); }
  } else if (id === '3do' && source === key + '.cue') {
    file = await bind('romsDir', id + '/' + key + '.iso');
  } else if (ending !== '.' + ext && !(id === 'psx' && source === key + '.disk1')) return null;

  const fileId = bindings.get(file);
  if (!member && Number(fileId.split(':')[2]) !== bytes) return null;
  for (const [bound, stamp] of bindings) if (await identity(bound) !== stamp) return null;
  if (!roots.visible(id, key, source, item)) return null;
  return { file, fileId, member, expected, version: sha(JSON.stringify([...bindings])) };
}

async function openBound(file, stamp) {
  const handle = await fs.open(file, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK);
  try {
    if (fingerprint(await handle.stat({ bigint: true })) !== stamp) throw Error('changed file');
    return handle;
  } catch (error) { await handle.close(); throw error; }
}

// Read only the member selected by the DS download parser. Both tools inherit
// the same open archive, so a renamed source cannot substitute another file.
async function dsHash(handle, bytes) {
  async function run(command, args, limit, consume) {
    const child = spawn(command, args, { stdio: ['ignore', 'pipe', 'ignore', handle.fd],
      timeout: 90000, killSignal: 'SIGKILL' });
    const done = new Promise(resolve => {
      child.once('error', () => resolve(false));
      child.once('close', code => resolve(code === 0));
    });
    let total = 0;
    try {
      for await (const chunk of child.stdout) {
        total += chunk.length;
        if (total > limit) throw Error('archive limit');
        consume(chunk);
      }
      if (!await done) throw Error('archive unavailable');
      return total;
    } finally {
      if (child.exitCode === null && child.signalCode === null) child.kill('SIGKILL');
    }
  }
  const archive = '/proc/self/fd/3';
  const listing = [];
  await run('lsar', ['-j', '-nr', archive], 256 * 1024, chunk => listing.push(chunk));
  const selected = parseNdsListing(Buffer.concat(listing).toString('utf8'));
  if (!selected || selected.size !== bytes) throw Error('member mismatch');
  const hash = crypto.createHash('sha256');
  const length = await run('unar', ['-q', '-nr', '-o', '-', '-i', archive, String(selected.index)],
    bytes, chunk => hash.update(chunk));
  if (length !== bytes) throw Error('incomplete member');
  return hash.digest('hex');
}

async function ioBusy() {
  try {
    const pressure = await fs.readFile('/proc/pressure/io', 'utf8');
    return Number(pressure.match(/^full avg10=([0-9.]+)/m)?.[1]) > 25;
  } catch { return false; }
}

async function fileHash(handle, bytes, busy) {
  const hash = crypto.createHash('sha256');
  const buffer = Buffer.allocUnsafe(256 * 1024);
  for (let offset = 0, nextCheck = 0; offset < bytes;) {
    if (offset >= nextCheck) {
      for (let tries = 0; await busy(); tries++) {
        if (tries >= 30) throw Error('busy');
        await pause(1000);
      }
      nextCheck = offset + 32 * 1024 * 1024;
    }
    const { bytesRead } = await handle.read(buffer, 0, Math.min(buffer.length, bytes - offset), offset);
    if (!bytesRead) throw Error('short read');
    hash.update(buffer.subarray(0, bytesRead));
    offset += bytesRead;
    await pause(8);
  }
  return hash.digest('hex');
}

// A small private cache is separate from manually verified receipts. Never
// persist a filename, user, path or client-provided digest in automatic entries.
function directQueue(roots) {
  const pending = new Set(), cache = new Map();
  const directory = path.join(roots.configDir, 'managed', 'ps5-auto-digests');
  const busy = roots.ioBusy || ioBusy;
  let serial = Promise.resolve();
  function remember(name, value) {
    if (cache.size >= 1024) cache.delete(cache.keys().next().value);
    cache.set(name, value);
  }
  async function persist(name, row) {
    await fs.mkdir(directory, { recursive: true, mode: 0o700 });
    if (await fs.realpath(directory) !== directory) return;
    const temp = path.join(directory, crypto.randomUUID() + '.tmp');
    try {
      await fs.writeFile(temp, JSON.stringify(row), { mode: 0o600, flag: 'wx' });
      await fs.rename(temp, path.join(directory, name));
    } finally { await fs.unlink(temp).catch(() => {}); }
  }
  async function compute(request, target, name) {
    if (await busy() || (await deliveredArtifact(roots, request))?.version !== target.version) return;
    const handle = await openBound(target.file, target.fileId);
    try {
      const hash = target.member ? await dsHash(handle, request.bytes) : await fileHash(handle, request.bytes, busy);
      if (target.expected && target.expected !== hash) throw Error('output mismatch');
      if (fingerprint(await handle.stat({ bigint: true })) !== target.fileId ||
          (await deliveredArtifact(roots, request))?.version !== target.version) return;
      const row = { version: target.version, hash };
      remember(name, row);
      await persist(name, row).catch(() => {}); // Read-only installations still use the memory cache.
    } finally { await handle.close(); }
  }
  return async request => {
    const target = await deliveredArtifact(roots, request);
    if (!target) return null;
    const name = receiptName(request);
    let old = cache.get(name);
    if (!old) {
      try {
        if (await fs.realpath(directory) === directory) old = await readJson(path.join(directory, name), 512);
      } catch { /* No reusable entry. */ }
    }
    if (old?.version === target.version) {
      if (digest(old.hash) && (!target.expected || old.hash === target.expected)) return old.hash;
      if (old.retryAt > Date.now()) return null;
    }
    if (pending.has(name) || pending.size >= 4) return undefined;
    pending.add(name);
    serial = serial.then(() => compute(request, target, name))
      .catch(() => remember(name, { version: target.version, retryAt: Date.now() + 30000 }))
      .finally(() => pending.delete(name));
    return undefined;
  };
}

async function lookup(roots, request, missing) {
  const name = receiptName(request);
  const file = path.join(roots.configDir, 'managed', 'ps5-game-digests', name);
  let row;
  try { row = await readJson(file, 16384); }
  catch (error) {
    if (missing && error.code === 'ENOENT') return missing(request);
    throw error;
  }
  const { catalogKey, source } = row;
  const { systemId, gameKey } = request;
  if (row.version !== 1 || row.name !== name || !digest(row.sha256) ||
      !safe(catalogKey) || (systemId !== 'xbox360' && catalogKey !== gameKey) ||
      !Array.isArray(row.files) || !row.files.length || row.files.length > 5 ||
      !roots.visible(systemId, catalogKey, source)) return null;
  let recheck = false;
  for (const binding of row.files) {
    const current = await identity(location(roots, binding));
    if (current === binding.identity) continue;
    // A remount can renumber inodes. Recheck only an otherwise identical
    // direct ROM, never a changed catalog, archive member or prepared output.
    const parts = current.split(':');
    const saved = binding.identity?.split(':');
    if (!missing || recheck || row.files.length !== 2 || binding.root !== 'romsDir' ||
        binding.relative !== systemId + '/' + source || !safe(source) ||
        path.extname(source).toLowerCase() !== '.' + request.extension ||
        !saved || saved.length !== parts.length || !/^\d+$/.test(saved[1]) ||
        parts.some((value, i) => i !== 1 && saved[i] !== value)) return null;
    recheck = true;
  }
  // The shared hidden-games loader treats a corrupt list as empty. Fail closed here.
  const hidden = await readJson(path.join(roots.configDir, systemId + '-hidden.json'), 4194304)
    .catch(error => { if (error.code === 'ENOENT') return []; throw error; });
  if (!Array.isArray(hidden) || hidden.includes(catalogKey) || hidden.includes(gameKey) ||
      !roots.visible(systemId, catalogKey, source)) return null;
  if (recheck) {
    const hash = await missing(request);
    if (hash === undefined) return undefined;
    if (hash !== row.sha256) return null;
  }
  return row.sha256;
}

function paired(req, authenticate) {
  if (!isTrustedHouseholdRequest(req) || req.get('X-EmuHub-Client') !== 'ps5-native' ||
      !/^Bearer [A-Za-z0-9._~-]+$/.test(req.get('Authorization') || '') ||
      Object.keys(req.headers).some(key => key.startsWith('x-forwarded-'))) return null;
  const origin = req.get('Origin');
  if (!req.get('Host') || (origin && origin !== 'https://' + req.get('Host'))) return null;
  if (req.get('Sec-Fetch-Site') && req.get('Sec-Fetch-Site') !== 'same-origin') return null;
  const auth = authenticate(req);
  if (auth?.authSource !== 'bearer' || auth.payload?.authOrigin !== 'lan_pair' ||
      !auth.payload.pairId || auth.payload.clientId !== 'ps5-native' ||
      auth.device?.platform !== 'ps5' || auth.device.clientId !== 'ps5-native' || auth.device.revokedAt ||
      !auth.user?.id || auth.user.status !== 'active' || auth.user.role !== 'player') return null;
  return JSON.stringify([auth.user.id, auth.payload.pairId]);
}

function mountGameDigest(server, options) {
  const route = '/api/remote/ps5/game-digest';
  const parse = options.json({ limit: '2kb', inflate: false, strict: true });
  const queue = directQueue(options);
  let active = 0;
  server.post(route, (req, res, next) => {
    res.set('Cache-Control', 'private, no-store');
    res.set('X-Content-Type-Options', 'nosniff');
    req.digestPlayer = paired(req, options.authenticate);
    if (!req.digestPlayer) return res.status(403).end();
    if (req.originalUrl !== route || !req.is('application/json')) return res.status(400).end();
    parse(req, res, error => error ? res.status(400).end() : next());
  }, async (req, res) => {
    if (!valid(req.body)) return res.status(400).end();
    const pending = () => res.set('Retry-After', '3').status(202).end();
    if (active >= 4) return pending();
    active++;
    let timer;
    const work = lookup(options, req.body, body =>
      paired(req, options.authenticate) === req.digestPlayer ? queue(body) : null
    ).finally(() => { active--; });
    try {
      const hash = await Promise.race([work, new Promise(resolve => {
        timer = setTimeout(() => resolve(undefined), 2500);
      })]);
      if (hash === undefined) return pending();
      if (paired(req, options.authenticate) !== req.digestPlayer) return res.status(403).end();
      if (!hash) return res.status(404).end();
      res.set('Content-Type', 'text/plain; charset=utf-8');
      res.set('Content-Length', '65');
      return res.status(200).end(hash + '\n');
    } catch {
      return res.status(404).end();
    } finally { clearTimeout(timer); }
  });
}

module.exports = { mountGameDigest, directQueue, lookup, identity, location, receiptName, valid, digest, sha, paired, readJson, safe };
