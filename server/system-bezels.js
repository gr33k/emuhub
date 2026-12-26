'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { createHash, randomUUID } = require('node:crypto');
const { systems, sources } = require('./bezel-sources.json');

const busy = new Set();
const digest = bytes => createHash('sha256').update(bytes).digest('hex');
const pointer = (root, id) => path.join(root, id, 'bezels', 'native', '.selected.json');
const entry = id => Object.hasOwn(systems, id) ? systems[id] : null;

function current(root, id, geom = false) {
  const row = entry(id);
  if (!row) return null;
  try {
    const file = pointer(root, id);
    const selected = JSON.parse(fs.readFileSync(file, 'utf8'));
    for (const style of geom ? ['geom', 'flat'] : ['flat']) {
      const asset = row[style].find(a => a.sha256 === selected[style]);
      if (!asset) continue;
      const { sha256, width, height, openings, bytes, provider, generic } = asset;
      const stat = fs.lstatSync(path.join(path.dirname(file), sha256 + '.png'), { throwIfNoEntry: false });
      if (!stat?.isFile() || stat.size !== bytes) continue;
      return {
        enabled: true, scope: 'system', fit: 1, style,
        url: '/data/' + id + '/bezels/native/' + sha256 + '.png',
        sha256, width, height, openings, bytes, provider, model: asset.model, generic,
      };
    }
  } catch {}
  return null;
}

async function retrieve(asset, request) {
  const { provider, name, bytes, sha256 } = asset;
  const url = 'https://raw.githubusercontent.com/' + sources[provider] + '/' +
    name.split('/').map(encodeURIComponent).join('/') + '.png';
  const response = await request(url, { redirect: 'error', signal: AbortSignal.timeout(20000) });
  if (!response.ok || !response.body || Number(response.headers.get('content-length')) > bytes) {
    await response.body?.cancel();
    throw new Error('Unavailable frame');
  }
  const data = Buffer.alloc(bytes);
  let offset = 0;
  for await (const chunk of response.body) {
    if (offset + chunk.length > bytes) throw new Error('Unexpected frame size');
    data.set(chunk, offset);
    offset += chunk.length;
  }
  if (offset !== bytes || digest(data) !== sha256) throw new Error('Incorrect frame');
  return data;
}

async function installVariant(dir, candidates, request) {
  for (const asset of candidates) {
    const file = path.join(dir, asset.sha256 + '.png');
    const stat = fs.lstatSync(file, { throwIfNoEntry: false });
    if (stat?.isFile() && stat.size === asset.bytes && digest(fs.readFileSync(file)) === asset.sha256) {
      return asset.sha256;
    }
    let data;
    try {
      data = await retrieve(asset, request);
    } catch {
      continue;
    }
    const tmp = path.join(dir, '.' + randomUUID());
    try {
      fs.writeFileSync(tmp, data, { flag: 'wx' });
      fs.renameSync(tmp, file);
    } finally {
      fs.rmSync(tmp, { force: true });
    }
    return asset.sha256;
  }
  throw new Error('No verified frame was available. Previous selection kept.');
}

function selected(root, id) {
  return Boolean(entry(id) && fs.existsSync(pointer(root, id)));
}

function clear(root, id) {
  if (entry(id)) fs.rmSync(pointer(root, id), { force: true });
}

function options(id, geom = false) {
  const row = entry(id);
  if (!row) return [];
  return (geom ? row.geom : row.flat).map(a => ({
    provider: a.provider, model: a.model, sha256: a.sha256,
    heightPercent: a.openings.length === 1 ? Math.round(100 * a.openings[0].height / a.height) : null,
  }));
}

async function preview(root, id, hash, request = fetch) {
  const row = entry(id);
  const asset = row && [...row.flat, ...row.geom].find(a => a.sha256 === hash);
  if (!asset) return null;
  const file = path.join(path.dirname(pointer(root, id)), hash + '.png');
  const stat = fs.lstatSync(file, { throwIfNoEntry: false });
  if (stat?.isFile() && stat.size === asset.bytes) {
    const data = fs.readFileSync(file);
    if (digest(data) === hash) return data;
  }
  return retrieve(asset, request);
}

async function install(root, id, geom = false, request = fetch, provider = null, model = null) {
  const row = entry(id);
  if (!row?.flat.length || (geom && !row.geom.length)) throw new Error('No matching system frame');
  // Regional artwork is opt-in. Match both styles to the same console.
  const choices = list => list.filter(a => (provider === null || a.provider === provider) &&
    (a.model ?? null) === model);
  const flatChoices = choices(row.flat);
  const geomChoices = choices(row.geom);
  if (!flatChoices.length || (geom && !geomChoices.length)) {
    throw Object.assign(new Error('This design is unavailable for the selected style.'), { statusCode: 400 });
  }
  if (busy.has(id)) throw new Error('A download is already running for this system');
  busy.add(id);
  try {
    const file = pointer(root, id);
    const dir = path.dirname(file);
    fs.mkdirSync(dir, { recursive: true });
    // Always retain the flat choice for clients without a matching CRT shader.
    const flat = await installVariant(dir, flatChoices, request);
    const curved = geom ? await installVariant(dir, geomChoices, request) : null;
    const tmp = file + '.' + randomUUID();
    try {
      fs.writeFileSync(tmp, JSON.stringify({ flat, geom: curved }), { flag: 'wx' });
      fs.renameSync(tmp, file);
    } finally {
      fs.rmSync(tmp, { force: true });
    }
    return current(root, id, geom);
  } finally {
    busy.delete(id);
  }
}

function enabledFor(settings, query) {
  return (query.web === '1' ? settings.webEnabled ?? settings.enabled : settings.enabled) !== false;
}

function resolve(root, id, settings, query, game) {
  if (query.fit !== '1') return null;
  if (!enabledFor(settings, query) || settings.systems?.[id] === false || query.mode === 'off') {
    return { enabled: false, url: '' };
  }
  // Per-game PNGs have no measured viewport. Never pass them off as fitted.
  if (query.web === '1' && ((game && settings.gameOverrides === true) || !selected(root, id))) return null;
  return current(root, id, query.geom === '1') || { enabled: true, scope: 'none', url: '' };
}

module.exports = { enabledFor, options, preview, current, selected, clear, install, entry, resolve };
