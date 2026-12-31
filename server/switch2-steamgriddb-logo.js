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

function rankedLogos(logos) {
  return logos.filter(logo => Number.isSafeInteger(logo?.id) && logo.id > 0 &&
    logo.mime === 'image/png' && logo.language === 'en' &&
    Number.isSafeInteger(logo.width) && Number.isSafeInteger(logo.height) &&
    logo.width >= 256 && logo.height >= 80 && logo.width <= 8192 && logo.height <= 8192 &&
    logo.style === 'official' && typeof logo.url === 'string' &&
    /^https:\/\/cdn\d*\.steamgriddb\.com\/[^?#]+$/i.test(logo.url))
    .sort((a, b) => (b.score || 0) - (a.score || 0) || b.width - a.width);
}

function selectLogo(logos) {
  return rankedLogos(logos)[0] || null;
}

const KEY_FILE = 'steamgriddb-api-key.txt';
const validKey = value => typeof value === 'string' && /^[A-Za-z0-9_-]{20,128}$/.test(value);
function readKey(configDir) {
  if (!path.isAbsolute(configDir)) throw new Error('SGDB_CONFIG_PATH_INVALID');
  const file = path.join(configDir, KEY_FILE);
  let stat;
  try { stat = fs.lstatSync(file); } catch (error) {
    if (error.code === 'ENOENT') return null;
    throw error;
  }
  if (!stat.isFile() || stat.nlink !== 1 || stat.size < 20 || stat.size > 256 ||
      (stat.mode & 0o077) !== 0) throw new Error('SGDB_KEY_FILE_UNSAFE');
  const fd = fs.openSync(file, fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW || 0));
  try {
    const current = fs.fstatSync(fd);
    if (current.dev !== stat.dev || current.ino !== stat.ino || current.nlink !== 1 ||
        current.size !== stat.size || current.mode !== stat.mode) throw new Error('SGDB_KEY_FILE_UNSAFE');
    const key = fs.readFileSync(fd, 'utf8').trim();
    if (!validKey(key)) throw new Error('SGDB_KEY_INVALID');
    return key;
  } finally { fs.closeSync(fd); }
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
    async testConnection(key) {
      if (!validKey(key)) throw new Error('SGDB_KEY_INVALID');
      await api('search/autocomplete/EmuHub', key);
    },
    available: () => Boolean(readKey(configDir)),
    async exactLogo(title, sourceTitleId = null, alternates = false, platformYear = null) {
      if (typeof title !== 'string' || !title.trim() || title.length > 160 ||
          /[\x00-\x1f]/.test(title)) throw new Error('SGDB_TITLE_INVALID');
      const key = readKey(configDir);
      if (!key) return { status: 'auth-unavailable' };
      const releaseYear = sourceTitleId && REVIEWED_RELEASE_YEAR[sourceTitleId] || null;
      const games = await api('search/autocomplete/' + encodeURIComponent(title), key);
      let game = exactGame(games, title, releaseYear);
      // A single same-name result can still be a different generation's remake.
      if (alternates && !sourceTitleId && Number.isInteger(platformYear))
        game = exactGame(games, title, platformYear);
      if (!game) return { status: 'no-unique-exact-title' };
      let choices = rankedLogos(await api('logos/game/' + game.id, key));
      if (alternates) {
        // If the gallery explicitly mixes editions, don't fall back to a
        // one-off layout. Prefer unannotated variants corroborated by a
        // second export of the same proportions, not the widest upload.
        const edition = /\b(?:edition|dlc|expansion|season|pass|director'?s cut|designer'?s cut)\b/i;
        if (choices.some(c => edition.test(c.notes || '')) && !edition.test(title)) {
          const generic = choices.filter(c => !edition.test(c.notes || ''));
          const peers = generic.filter(c => generic.some(peer => peer.url !== c.url &&
            c.width * peer.height === peer.width * c.height));
          choices = peers.filter(c => !String(c.notes || '').trim());
        }
        // Unlabelled wordmarks before annotated variants. Allow a large original
        // through to the bounded normalizer rather than preferring a tiny badge.
        const variant = c => Number(!!String(c.notes || '').trim());
        const small = c => Number(c.width < 900);
        choices.sort((a,b) => variant(a)-variant(b) || small(a)-small(b));
      }
      const logo = choices[0];
      if (!logo) return { status: 'no-official-english-logo', gameId: game.id };
      const checked = address => {
        const url = new URL(address);
        if (url.protocol !== 'https:' || !/^cdn\d*\.steamgriddb\.com$/i.test(url.hostname) ||
            url.username || url.password) throw new Error('SGDB_LOGO_HOST_REJECTED');
        return () => request(address, null, MAX_LOGO);
      };
      const fetchLogo = checked(logo.url);
      return { status: 'logo-candidate', gameId: game.id, gameTitle: game.name,
        logoId: logo.id, url: logo.url, width: logo.width, height: logo.height,
        ...(alternates ? { alternates: [...new Set(choices.map(c => c.url))].slice(1, 3).map(checked) } : {}),
        fetchLogo };
    },
  };
}

module.exports = { createSteamGridDBLogo, exactGame, selectLogo, foldTitle, readKey, validKey, KEY_FILE,
  REVIEWED_RELEASE_YEAR };
