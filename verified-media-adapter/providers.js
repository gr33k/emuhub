'use strict';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { fold } = require('./adapter');

function boundedJson(response, max = 1024 * 1024) {
  if (!response.ok) throw new Error('PROVIDER_HTTP_' + response.status);
  const len = Number(response.headers.get('content-length') || 0);
  if (len > max) throw new Error('PROVIDER_RESPONSE_TOO_LARGE');
  return response.arrayBuffer().then(bytes => {
    if (bytes.byteLength > max) throw new Error('PROVIDER_RESPONSE_TOO_LARGE');
    try { return JSON.parse(Buffer.from(bytes).toString('utf8')); }
    catch { throw new Error('PROVIDER_RESPONSE_NOT_JSON'); }
  });
}
function ssUrl(endpoint, credentials, extra) {
  const url = new URL('https://api.screenscraper.fr/api2/' + endpoint);
  const fields = { devid: credentials.devId, devpassword: credentials.devPass,
    softname: credentials.softname || 'EmuHub',
    ssid: credentials.user, sspassword: credentials.pass,
    output: 'json', ...extra };
  for (const [key, value] of Object.entries(fields))
    if (value !== undefined && value !== null && value !== '')
      url.searchParams.set(key, String(value));
  return url;
}
function leafMedia(raw, hinted = '', out = []) {
  if (Array.isArray(raw)) { for (const x of raw) leafMedia(x, hinted, out); return out; }
  if (!raw || typeof raw !== 'object') return out;
  if (typeof raw.url === 'string') {
    out.push({ type: String(raw.type || raw.media || raw.name || hinted).toLowerCase(),
      region: String(raw.region || '').toLowerCase(), url: raw.url });
    return out;
  }
  for (const [key, value] of Object.entries(raw))
    leafMedia(value, typeof raw.type === 'string' ? raw.type : hinted || key, out);
  return out;
}
function chooseMedia(entries, types) {
  const regions = ['us', 'wor', 'eu', 'jp', 'ss', 'ame'];
  return entries.filter(e => types.includes(e.type))
    .sort((a, b) => types.indexOf(a.type) - types.indexOf(b.type) ||
      (regions.indexOf(a.region) < 0 ? 99 : regions.indexOf(a.region)) -
      (regions.indexOf(b.region) < 0 ? 99 : regions.indexOf(b.region)))[0] || null;
}
function namesFor(game) {
  return [game?.nom, ...(Array.isArray(game?.noms) ? game.noms.map(n => n.text) : [])];
}
function createScreenScraper({ credentials, fetchImpl = fetch }) {
  if (typeof credentials !== 'function') throw new Error('SS_CREDENTIAL_PROVIDER_REQUIRED');
  async function api(endpoint, extra) {
    const c = await credentials();
    if (!c?.devId || !c?.devPass || !c?.user || !c?.pass)
      throw new Error('SCREENSCRAPER_AUTH_UNAVAILABLE');
    const response = await fetchImpl(ssUrl(endpoint, c, extra), {
      signal: AbortSignal.timeout(10000),
      headers: { 'User-Agent': 'EmuHub/1.0' }, redirect: 'error'
    });
    return boundedJson(response);
  }
  return {
    async search(title, systemId) {
      if (systemId !== 296 || !title || title.length > 160)
        throw new Error('SS_QUERY_INVALID');
      const search = await api('jeuRecherche.php', { systemeid: 296, recherche: title });
      const games = Array.isArray(search?.response?.jeux) ? search.response.jeux : [];
      return games.filter(g => Number.isSafeInteger(Number(g.id)) && Number(g.id) > 0)
        .slice(0, 10).map(g => ({
          gameId: Number(g.id),
          title: namesFor(g).find(n => typeof n === 'string' && n.trim()) || '',
          systemId: 296
        })).filter(g => g.title);
    },
    async lookup(title, systemId) {
    if (systemId !== 296 || !title || title.length > 160)
      throw new Error('SS_QUERY_INVALID');
    const search = await api('jeuRecherche.php', { systemeid: 296, recherche: title });
    const found = Array.isArray(search?.response?.jeux) ? search.response.jeux : [];
    const exact = found.filter(g => namesFor(g).some(n => fold(n) === fold(title)) &&
      Number.isSafeInteger(Number(g.id)) && Number(g.id) > 0);
    if (exact.length !== 1) return null;
    const gameId = Number(exact[0].id);
    const info = await api('jeuInfos.php', { systemeid: 296, gameid: gameId });
    const game = info?.response?.jeu;
    if (!game || String(game.id) !== String(gameId) ||
        !namesFor(game).some(n => fold(n) === fold(title))) return null;
    const media = leafMedia(game.medias || game.media || {});
    const roles = {
      logo: chooseMedia(media, ['wheel-hd', 'wheel']),
      background: chooseMedia(media, ['fanart', 'ss']),
      corner: chooseMedia(media, ['box-3d', 'box-2d']),
      corner2d: chooseMedia(media, ['box-2d']),
      screenshot: chooseMedia(media, ['ss', 'sstitle']),
      gameVideo: chooseMedia(media, ['video-normalized', 'video'])
    };
    const assets = {};
    for (const [role, entry] of Object.entries(roles))
      if (entry) assets[role] = { url: entry.url,
        imageId: String(gameId) + ':' + entry.type + ':' + (entry.region || 'unknown') };
    return { gameId, title, systemId: 296, assets };
  } };
}

function apicalypseTitle(value) {
  if (typeof value !== 'string' || !value.trim() || value.length > 160 ||
      /[\x00-\x1f]/.test(value)) throw new Error('IGDB_QUERY_INVALID');
  return '"' + value.replace(/\\/g, '\\\\').replace(/"/g, '\\"') + '"';
}
function createIgdb({ auth, available, fetchImpl = fetch }) {
  if (typeof auth !== 'function') throw new Error('IGDB_AUTH_PROVIDER_REQUIRED');
  async function api(endpoint, body) {
    const creds = await auth();
    if (!creds?.clientId || !creds?.accessToken)
      throw new Error('IGDB_AUTH_UNAVAILABLE');
    const response = await fetchImpl('https://api.igdb.com/v4/' + endpoint, {
      method: 'POST', signal: AbortSignal.timeout(10000), redirect: 'error',
      headers: { 'Client-ID': creds.clientId,
        Authorization: 'Bearer ' + creds.accessToken,
        Accept: 'application/json', 'Content-Type': 'text/plain' },
      body
    });
    return boundedJson(response);
  }
  let platformId = null;
  return {
    authenticated() {
      if (typeof available === 'function') return available() === true;
      const c = auth();
      return !!(c?.clientId && c?.accessToken);
    },
    async search(title, platform) {
      if (platform !== 'Nintendo Switch 2') throw new Error('IGDB_PLATFORM_INVALID');
      if (platformId === null) {
        const platforms = await api('platforms',
          'fields id,name; where name = "Nintendo Switch 2"; limit 5;');
        const exactPlatform = platforms.filter(p => p.name === platform);
        if (exactPlatform.length !== 1) return [];
        platformId = exactPlatform[0].id;
      }
      const games = await api('games', 'search ' + apicalypseTitle(title) +
        '; fields id,name,platforms; limit 20;');
      return games.filter(g => Array.isArray(g.platforms) &&
        g.platforms.includes(platformId) && Number.isSafeInteger(g.id) &&
        typeof g.name === 'string' && g.name.trim())
        .slice(0, 10).map(g => ({ gameId: g.id, title: g.name, platform }));
    },
    async lookup(title, platform) {
      if (platform !== 'Nintendo Switch 2') throw new Error('IGDB_PLATFORM_INVALID');
      if (platformId === null) {
        const platforms = await api('platforms',
          'fields id,name; where name = "Nintendo Switch 2"; limit 5;');
        const exactPlatform = platforms.filter(p => p.name === platform);
        if (exactPlatform.length !== 1) return null;
        platformId = exactPlatform[0].id;
      }
      const games = await api('games',
        'search ' + apicalypseTitle(title) +
        '; fields id,name,platforms,artworks.image_id,cover.image_id,screenshots.image_id,videos.video_id; limit 20;');
      const exact = games.filter(g => fold(g.name) === fold(title) &&
        Array.isArray(g.platforms) && g.platforms.includes(platformId));
      if (exact.length !== 1) return null;
      const g = exact[0];
      const image = (id, role) => id && /^[A-Za-z0-9]+$/.test(id)
        ? { imageId: id, url: 'https://images.igdb.com/igdb/image/upload/t_original/' +
            id + '.png', role } : null;
      const assets = {};
      const logoCandidates = (Array.isArray(g.artworks) ? g.artworks : [])
        .map(a => image(a.image_id, 'logo')).filter(Boolean);
      const background = image(g.artworks?.[0]?.image_id, 'background') ||
        image(g.screenshots?.[0]?.image_id, 'background');
      const corner = image(g.cover?.image_id, 'corner');
      const screenshot = image(g.screenshots?.[0]?.image_id, 'screenshot');
      if (logoCandidates[0]) assets.logo = logoCandidates[0];
      if (background) assets.background = background;
      if (corner) assets.corner = corner;
      if (screenshot) assets.screenshot = screenshot;
      const videoCandidates = (Array.isArray(g.videos) ? g.videos : [])
        .map(v => String(v.video_id || '')).filter(v => /^[A-Za-z0-9_-]{1,40}$/.test(v));
      return { gameId: g.id, title: g.name, platform, assets, logoCandidates,
        videoCandidates };
    }
  };
}

function createAssetFetcher(fetchImpl = fetch) {
  return async function fetchAsset(value, source) {
    let url;
    try { url = new URL(value); } catch { throw new Error('MEDIA_URL_INVALID'); }
    const allowed = source === 'screenscraper'
      ? url.hostname.endsWith('.screenscraper.fr')
      : source === 'igdb' && url.hostname === 'images.igdb.com';
    if (url.protocol !== 'https:' || !allowed ||
        url.username || url.password) throw new Error('MEDIA_HOST_REJECTED');
    const response = await fetchImpl(url, {
      signal: AbortSignal.timeout(15000), redirect: 'error',
      headers: { 'User-Agent': 'EmuHub/1.0' }
    });
    if (!response.ok) throw new Error('MEDIA_HTTP_' + response.status);
    const size = Number(response.headers.get('content-length') || 0);
    if (size > 8 * 1024 * 1024) throw new Error('MEDIA_TOO_LARGE');
    const bytes = Buffer.from(await response.arrayBuffer());
    if (bytes.length > 8 * 1024 * 1024) throw new Error('MEDIA_TOO_LARGE');
    return bytes;
  };
}
function createIgdbFileAuth({ configDir = '/config', fetchImpl = fetch,
  now = Date.now } = {}) {
  if (!path.isAbsolute(configDir)) throw new Error('IGDB_CONFIG_PATH_INVALID');
  let cache = null;
  function readPair() {
    const values = [];
    for (const name of ['igdb-client-id.txt', 'igdb-client-secret.txt']) {
      const file = path.join(configDir, name);
      const st = fs.lstatSync(file);
      if (!st.isFile() || st.isSymbolicLink() || st.size < 20 || st.size > 256 ||
          (st.mode & 0o077) !== 0) throw new Error('IGDB_CREDENTIAL_FILE_UNSAFE');
      const value = fs.readFileSync(file, 'utf8').trim();
      if (!/^[A-Za-z0-9_-]{20,128}$/.test(value))
        throw new Error('IGDB_CREDENTIAL_FILE_INVALID');
      values.push(value);
    }
    return values;
  }
  function available() {
    try { readPair(); return true; } catch { return false; }
  }
  async function credentials() {
    let pair;
    try { pair = readPair(); }
    catch { throw new Error('IGDB_AUTH_UNAVAILABLE'); }
    const [clientId, secret] = pair;
    const fingerprint = crypto.createHash('sha256').update(clientId + ':' + secret).digest('hex');
    if (cache && cache.fingerprint === fingerprint && cache.expiresAt > now() + 60000)
      return { clientId, accessToken: cache.token };
    const response = await fetchImpl('https://id.twitch.tv/oauth2/token', {
      method: 'POST', signal: AbortSignal.timeout(10000), redirect: 'error',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_id: clientId, client_secret: secret, grant_type: 'client_credentials'
      })
    });
    if (!response.ok) throw new Error('IGDB_TOKEN_HTTP_' + response.status);
    const data = await boundedJson(response, 4096);
    if (typeof data.access_token !== 'string' || !data.access_token ||
        !Number.isSafeInteger(data.expires_in) || data.expires_in < 120)
      throw new Error('IGDB_TOKEN_INVALID');
    cache = { fingerprint, token: data.access_token,
      expiresAt: now() + data.expires_in * 1000 };
    return { clientId, accessToken: cache.token };
  }
  return { available, credentials };
}
module.exports = { createScreenScraper, createIgdb, createAssetFetcher,
  createIgdbFileAuth, leafMedia, chooseMedia };
