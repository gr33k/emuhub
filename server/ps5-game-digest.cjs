'use strict';

const crypto = require('node:crypto');
const fs = require('node:fs/promises');
const path = require('node:path');
const { isTrustedHouseholdRequest } = require('./household-security');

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

// No client-provided filenames. Only offline verification can issue a receipt.
async function identity(file) {
  const s = await fs.lstat(file, { bigint: true });
  if (!s.isFile() || await fs.realpath(file) !== file) throw Error('unsafe file');
  return [s.dev, s.ino, s.size, s.mtimeNs, s.ctimeNs].map(String).join(':');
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

async function lookup(roots, request) {
  const name = receiptName(request);
  const file = path.join(roots.configDir, 'managed', 'ps5-game-digests', name);
  const row = await readJson(file, 16384);
  const { catalogKey, source } = row;
  const { systemId, gameKey } = request;
  if (row.version !== 1 || row.name !== name || !digest(row.sha256) ||
      !safe(catalogKey) || (systemId !== 'xbox360' && catalogKey !== gameKey) ||
      !Array.isArray(row.files) || !row.files.length || row.files.length > 5 ||
      !roots.visible(systemId, catalogKey, source)) return null;
  for (const binding of row.files) {
    if (await identity(location(roots, binding)) !== binding.identity) return null;
  }
  // The shared hidden-games loader treats a corrupt list as empty. Fail closed here.
  const hidden = await readJson(path.join(roots.configDir, systemId + '-hidden.json'), 4194304)
    .catch(error => { if (error.code === 'ENOENT') return []; throw error; });
  if (!Array.isArray(hidden) || hidden.includes(catalogKey) || hidden.includes(gameKey) ||
      !roots.visible(systemId, catalogKey, source)) return null;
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
    const work = lookup(options, req.body).finally(() => { active--; });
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

module.exports = { mountGameDigest, lookup, identity, location, receiptName, valid, digest, sha };
