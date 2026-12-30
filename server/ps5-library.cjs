'use strict';

const fs = require('node:fs/promises');
const path = require('node:path');
const { paired, readJson, safe } = require('./ps5-game-digest.cjs');
const { fileEtag, isSafeCatalogKey } = require('./ps5-ps3-manifest');
const systems = new Set(['ps3', 'xbox', 'vita', 'wiiu']);
const prefix = '/api/remote/ps5/library/';
const limit = 4096;
const fold = s => s.normalize('NFC').toLowerCase();
const object = v => v && typeof v === 'object' && !Array.isArray(v);
const clean = s => safe(s) && !['__proto__', 'constructor', 'prototype'].includes(fold(s));
// A few scanner keys are exact ISO stems ending in a space. Never trim the binding.
const validKey = (id, key) => clean(key) || (id === 'xbox' && typeof key === 'string'
  && clean(key.trimEnd()) && /^ +$/.test(key.slice(key.trimEnd().length)) && Buffer.byteLength(key) <= 512);
const missing = e => e.code === 'ENOENT';

async function metadata(file, fallback) {
  try { return await readJson(file, 8 * 1024 * 1024); }
  catch (e) { if (missing(e)) return fallback; throw e; }
}

async function directory(dir) {
  try { return (await fs.lstat(dir)).isDirectory() && await fs.realpath(dir) === dir; }
  catch (e) { if (missing(e)) return false; throw e; }
}

function supported(id, source, row) {
  if (typeof source !== 'string') return false;
  const parts = source.split('/');
  if (parts.length > (id === 'ps3' ? 5 : 2) || !parts.every(clean)) return false;
  switch (id) {
    case 'ps3':
      return parts.length === 5 && parts[0] === 'GAMES' && parts.slice(2).join('/') === 'PS3_GAME/USRDIR/EBOOT.BIN'
        && row.ps3_content_root === 'GAMES/' + parts[1] && row.ps3_content_type === 'folder'
        && row.rom_extension === '.ps3dir' && row.preferred_core === 'rpcs3';
    case 'xbox': return parts.length === 1 && /\.iso$/i.test(source);
    case 'wiiu': return /\.wua$/i.test(source) && !/\((dlc|update)\)/i.test(source);
    case 'vita':
      if (parts.length !== 2) return false;
      return parts[0] === 'Vita3K-Ready' && /^[A-Z]{4}\d{5}\.zip$/i.test(parts[1])
        && row.vita_package_format === 'prepared-nonvitamin-zip'
        && parts[1].slice(0, -4).toUpperCase() === row.vita_title_id;
    default: return false;
  }
}

// Validate metadata only. Never read the game, create a mount, or run a scanner.
async function present(root, source) {
  const file = path.join(root, source);
  try {
    let dir = root;
    for (const part of source.split('/').slice(0,-1)) {
      dir = path.join(dir,part);
      if (!(await fs.lstat(dir)).isDirectory()) return false;
    }
    const st = await fs.lstat(file);
    return st.isFile() && st.size > 0 && await fs.realpath(file) === file;
  } catch (e) { if (missing(e)) return false; throw e; }
}

function project(id, row, key) {
  const title = typeof row.title === 'string' && row.title.trim()
    && !/[\x00-\x1f\x7f]/.test(row.title) && Buffer.byteLength(row.title) <= 512 ? row.title : key;
  const result = {type:'game', title, source_file:row.source_file, rom_extension:path.extname(row.source_file)};
  if (id === 'ps3' && row.source_file.startsWith('GAMES/')) {
    result.rom_extension = '.ps3dir';
    result.ps3_content_root = row.ps3_content_root;
    result.ps3_content_type = 'folder';
    if (typeof row.ps3_title_id === 'string' && /^[A-Z]{4}\d{5}$/.test(row.ps3_title_id)) result.ps3_title_id = row.ps3_title_id;
  }
  if (result.ps3_title_id) result.serial = result.ps3_title_id;
  if (id === 'vita' && typeof row.vita_title_id === 'string' && /^[A-Z]{4}\d{5}$/.test(row.vita_title_id)) {
    result.vita_title_id = row.vita_title_id;
  }
  for (const flag of ['has_logo','has_corner','has_back','has_video']) {
    if (typeof row[flag] === 'boolean') result[flag] = row[flag];
  }
  if (typeof row.preferred_core === 'string' && /^[a-zA-Z0-9_-]{1,64}$/.test(row.preferred_core)) {
    result.preferred_core = row.preferred_core;
  }
  return result;
}

function duplicateNames(values) {
  const seen = new Set(), duplicates = new Set();
  for (const value of values) {
    if (typeof value !== 'string') continue;
    const name = fold(value);
    if (seen.has(name)) duplicates.add(name);
    seen.add(name);
  }
  return duplicates;
}

async function catalog(id, options, player, onlySource) {
  const {configDir, romsDir} = options;
  const root = path.join(romsDir, id);
  if (!await directory(root) || !await directory(configDir)) throw Error('missing mount');
  const file = path.join(configDir, id + '.json');
  const snapshot = async () => {
    try {
      const st = await fs.lstat(file, {bigint:true});
      return [st.dev,st.ino,st.ctimeNs,st.size].join(':');
    } catch (e) { if (missing(e)) return null; throw e; }
  };
  const before = await snapshot();
  const config = await metadata(file, {root:id, items:{}});
  if (config?.root !== id || !object(config.items) || Object.keys(config.items).length > limit) {
    throw Error('invalid catalog');
  }
  if (config.hidden || config.enabled === false) return null;
  const rows = Object.entries(config.items);
  const duplicates = duplicateNames(rows.map(([key]) => key));
  const aliases = duplicateNames(rows.map(([,row]) => row?.source_file));
  const items = Object.create(null);
  for (const [key,row] of rows) {
    if (onlySource !== undefined && onlySource !== row?.source_file) continue;
    if (!validKey(id,key) || duplicates.has(fold(key)) || row?.type !== 'game' || row.hidden ||
        row.enabled === false || !supported(id,row.source_file,row) || aliases.has(fold(row.source_file))) continue;
    if (id === 'vita' && key !== 'vita:' + row.vita_title_id) continue;
    if (await present(root,row.source_file)) items[key] = project(id,row,key);
  }
  // Recheck the visibility inputs after asynchronous directory work. Invalid
  // hidden metadata must not be interpreted as an empty deny list.
  const hidden = await metadata(path.join(configDir, id+'-hidden.json'), []);
  if (!Array.isArray(hidden) || hidden.some(v => typeof v !== 'string')) throw Error('invalid hidden list');
  if (before !== await snapshot()) throw Error('catalog changed');
  const denied = new Set([...hidden, ...options.hidden(id)].map(fold));
  for (const [key,row] of Object.entries(items)) {
    const basename = path.basename(row.source_file);
    const names = [key, key.trimEnd(), row.source_file, basename, path.parse(basename).name];
    if (row.ps3_content_root) names.push(row.ps3_content_root, path.basename(row.ps3_content_root));
    if (row.ps3_title_id) names.push(row.ps3_title_id);
    if (row.vita_title_id) names.push(row.vita_title_id);
    if (id === 'wiiu' && row.source_file.includes('/')) names.push(path.dirname(row.source_file));

    if (names.some(name => denied.has(fold(name))) || options.visible(player,id,key,row.source_file) !== true) {
      delete items[key];
    }
  }
  return {root:id,items};
}

async function resolveLaunch(req, id, boundSource, options) {
  if (!systems.has(id) || typeof boundSource !== 'string') return null;
  const player = paired(req,options.authenticate);
  if (!player || options.allowed(player,id) !== true) return null;
  const body = await catalog(id,options,player,boundSource);
  const keys = Object.keys(body?.items || {});
  if (keys.length !== 1 || paired(req,options.authenticate) !== player || options.allowed(player,id) !== true) return null;
  return {systemId:id, gameKey:keys[0], item:body.items[keys[0]]};
}

function mountPs5Library(server, options) {
  let active = 0;
  server.get(prefix+':systemId', async (req,res) => {
    res.set('Cache-Control','private, no-store');
    res.set('X-Content-Type-Options','nosniff');
    const id = req.params.systemId;
    if (req.method !== 'GET' || !systems.has(id) || req.originalUrl !== prefix+id) return res.status(404).end();
    if (active >= 2) return res.set('Retry-After','3').status(503).end();
    active++;
    try {
      const player = paired(req,options.authenticate);
      if (!player) return res.status(403).end();
      if (options.allowed(player,id) !== true) return res.status(404).end();
      const body = await catalog(id,options,player);
      if (paired(req,options.authenticate) !== player) return res.status(403).end();
      if (!body || options.allowed(player,id) !== true) return res.status(404).end();
      const bytes = Buffer.from(JSON.stringify(body));
      if (bytes.length > 4 * 1024 * 1024) return res.status(503).end();
      res.set('Content-Type','application/json; charset=utf-8');
      res.set('Content-Length',String(bytes.length));
      return res.status(200).end(bytes);
    } catch { return res.status(503).end(); }
    finally { active--; }
  });
}
// Only frontend traffic from a paired PS5 uses this gate. The existing static
// handler still owns Range, conditional requests and streaming; never redirect to Admin.
function mountPs5Delivery(server, options) {
  const entry = leaf => 'GAMES/' + leaf + '/PS3_GAME/USRDIR/EBOOT.BIN';
  let scans = 0;
  server.get('/api/remote/ps5/ps3-manifest/:leaf', async (req,res) => {
    res.set('Cache-Control','private, no-store');
    const {leaf} = req.params;
    const player = paired(req,options.authenticate);
    if (!player) return res.status(403).end();
    if (!clean(leaf) || !isSafeCatalogKey(leaf)) return res.status(404).end();
    if (scans >= 2) return res.set('Retry-After','3').status(503).end();
    scans++;
    try {
      const grant = await resolveLaunch(req,'ps3',entry(leaf),options);
      if (!grant) return res.status(404).end();
      const manifest = await options.manifests.get(leaf);
      const fresh = await resolveLaunch(req,'ps3',entry(leaf),options);
      if (fresh?.gameKey !== grant.gameKey || paired(req,options.authenticate) !== player) return res.status(404).end();
      const bytes = Buffer.from(JSON.stringify(manifest));
      if (bytes.length > 8 * 1024 * 1024) return res.status(413).end();
      return res.set('ETag','"ps3-tree-'+manifest.revision+'"').type('application/json').send(bytes);
    } catch (error) {
      return res.status([400,404,409,413].includes(error.statusCode) ? error.statusCode : 503).end();
    } finally { scans--; }
  });
  server.use('/roms', async (req,res,next) => {
    if (req.accountAuth?.payload?.clientId !== 'ps5-native' && req.get('X-EmuHub-Client') !== 'ps5-native') return next();
    try {
      const decoded = decodeURIComponent(req.path);
      if (decoded.includes('\\') || decoded.includes('//') || /\/\.{1,2}(\/|$)/.test(decoded)) return res.status(404).end();
      const [id,...parts] = decoded.slice(1).split('/');
      if (!systems.has(id)) return next();
      res.set('Cache-Control','private, no-store');
      const player = paired(req,options.authenticate);
      if (!player) return res.status(403).end();
      if (!['GET','HEAD'].includes(req.method) || !parts.length || !parts.every(clean)) return res.status(404).end();
      const file = parts.join('/');
      const source = id === 'ps3' ? entry(parts[1]) : file;
      const grant = await resolveLaunch(req,id,source,options);
      if (!grant) return res.status(404).end();
      if (id === 'ps3') {
        if (parts[0] !== 'GAMES' || parts.length < 3 || !isSafeCatalogKey(parts[1])) return res.status(404).end();
        const manifest = await options.manifests.get(parts[1]);
        const member = parts.slice(2).join('/');
        const row = manifest.files.find(f=>f.path===member);
        const root = path.join(options.romsDir,id);
        if (!row || !await present(root,file) || fileEtag(await fs.lstat(path.join(root,file))) !== row.etag)
          return res.status(404).end();
        const fresh = await resolveLaunch(req,id,source,options);
        if (fresh?.gameKey !== grant.gameKey) return res.status(404).end();
      }
      if (paired(req,options.authenticate) !== player) return res.status(403).end();
      res.locals.ps5LibraryFile = true;
      return next();
    } catch { return res.status(404).end(); }
  });
}

module.exports = { mountPs5Library, mountPs5Delivery, resolveLaunch };
