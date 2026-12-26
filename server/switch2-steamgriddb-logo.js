'use strict';

const fs = require('node:fs');
const path = require('node:path');

const API = 'https://www.steamgriddb.com/api/v2/';
const MAX_RESPONSE = 256 * 1024;
const MAX_LOGO = 12 * 1024 * 1024;

function foldTitle(value) {
  return String(value || '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

function exactGame(games, title, releaseYear = null) {
  const matches = games.filter(game => Number.isSafeInteger(game?.id) && game.id > 0 &&
    foldTitle(game.name) === foldTitle(title));
  const scoped = releaseYear == null ? matches : matches.filter(game =>
    Number.isSafeInteger(game.release_date) &&
    new Date(game.release_date * 1000).getUTCFullYear() === releaseYear);
  return scoped.length === 1 ? scoped[0] : null;
}

// These source IDs have independently identified 2026 Switch 2 releases;
// the same names also refer to older games, so year is mandatory for preview.
const REVIEWED_RELEASE_YEAR = Object.freeze({
  '0400486024DEC000': 2026,
  '0400E88025B1A000': 2026,
});

function selectLogo(logos) {
  return logos.filter(logo => Number.isSafeInteger(logo?.id) && logo.id > 0 &&
    logo.mime === 'image/png' && logo.language === 'en' &&
    Number.isSafeInteger(logo.width) && Number.isSafeInteger(logo.height) &&
    logo.width >= 256 && logo.height >= 80 && logo.width <= 8192 && logo.height <= 8192 &&
    logo.style === 'official' && typeof logo.url === 'string' &&
    /^https:\/\/cdn\d*\.steamgriddb\.com\/[^?#]+$/i.test(logo.url))
    .sort((a, b) => (b.score || 0) - (a.score || 0) || b.width - a.width)[0] || null;
}

function readKey(configDir) {
  if (!path.isAbsolute(configDir)) throw new Error('SGDB_CONFIG_PATH_INVALID');
  const file = path.join(configDir, 'steamgriddb-api-key.txt');
  let stat;
  try { stat = fs.lstatSync(file); } catch { return null; }
  if (!stat.isFile() || stat.isSymbolicLink() || stat.size < 20 || stat.size > 256 ||
      (stat.mode & 0o077) !== 0) throw new Error('SGDB_KEY_FILE_UNSAFE');
  const key = fs.readFileSync(file, 'utf8').trim();
  if (!/^[A-Za-z0-9_-]{20,128}$/.test(key)) throw new Error('SGDB_KEY_INVALID');
  return key;
}

function createSteamGridDBLogo({ configDir, fetchImpl = fetch }) {
  async function request(url, key, maxBytes) {
    const response = await fetchImpl(url, {
      headers: { ...(key ? { Authorization: `Bearer ${key}` } : {}),
        'User-Agent': 'EmuHub/1.0' },
      redirect: 'error', signal: AbortSignal.timeout(10000),
    });
    if (!response.ok) throw new Error(`SGDB_HTTP_${response.status}`);
    if (Number(response.headers.get('content-length') || 0) > maxBytes)
      throw new Error('SGDB_RESPONSE_TOO_LARGE');
    const bytes = Buffer.from(await response.arrayBuffer());
    if (bytes.length > maxBytes) throw new Error('SGDB_RESPONSE_TOO_LARGE');
    return bytes;
  }

  async function api(endpoint, key) {
    const data = JSON.parse((await request(API + endpoint, key, MAX_RESPONSE)).toString('utf8'));
    if (data.success !== true || !Array.isArray(data.data)) throw new Error('SGDB_RESPONSE_INVALID');
    return data.data;
  }

  return {
    available: () => Boolean(readKey(configDir)),
    async exactLogo(title, sourceTitleId = null) {
      if (typeof title !== 'string' || !title.trim() || title.length > 160 ||
          /[\x00-\x1f]/.test(title)) throw new Error('SGDB_TITLE_INVALID');
      const key = readKey(configDir);
      if (!key) return { status: 'auth-unavailable' };
      const releaseYear = sourceTitleId && REVIEWED_RELEASE_YEAR[sourceTitleId] || null;
      const game = exactGame(await api('search/autocomplete/' + encodeURIComponent(title), key),
        title, releaseYear);
      if (!game) return { status: 'no-unique-exact-title' };
      const logo = selectLogo(await api('logos/game/' + game.id, key));
      if (!logo) return { status: 'no-official-english-logo', gameId: game.id };
      const url = new URL(logo.url);
      if (url.protocol !== 'https:' || !/^cdn\d*\.steamgriddb\.com$/i.test(url.hostname) ||
          url.username || url.password) throw new Error('SGDB_LOGO_HOST_REJECTED');
      return { status: 'logo-candidate', gameId: game.id, gameTitle: game.name,
        logoId: logo.id, url: logo.url, width: logo.width, height: logo.height,
        fetchLogo: () => request(logo.url, null, MAX_LOGO) };
    },
  };
}

module.exports = { createSteamGridDBLogo, exactGame, selectLogo, foldTitle,
  REVIEWED_RELEASE_YEAR };
