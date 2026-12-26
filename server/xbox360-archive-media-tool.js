'use strict';

// Run on the NAS inside emuhub-admin. This inventories archive media without
// adding compressed files to the playable Xbox 360 catalog.
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const ROM_DIR = process.env.XBOX360_ROM_DIR || '/roms/xbox360';
const DATA_DIR = process.env.XBOX360_DATA_DIR || '/data';
const CONFIG_DIR = process.env.XBOX360_CONFIG_DIR || '/config';
const MANIFEST = path.join(CONFIG_DIR, 'xbox360-archive-media.json');
const LOCK = path.join(CONFIG_DIR, '.jobs', 'xbox360-archive-media.lock');
const SYSTEM_ID = 33;
const MEDIA_TYPES = {
  logos: ['wheel-hd', 'wheel', 'wheel-steel', 'wheel-carbon'],
  backgrounds: ['screenshot', 'sstitle', 'fanart', 'titlescreen'],
  corners: ['box-3D', 'box-2D', 'box-2D-side'],
  videos: ['video', 'video-normalized'],
};
const REGIONS = ['us', 'wor', 'eu', 'jp', 'ss', 'ame'];

function mediaKey(archive) {
  if (!/\.7z$/i.test(archive) || /[\\/\0-\x1f\x7f]/.test(archive)) return '';
  const key = archive.slice(0, -3);
  return Buffer.byteLength(key) <= 230 && key !== '.' && key !== '..' ? key : '';
}

function searchTitle(archive) {
  let title = mediaKey(archive)
    .replace(/\([^)]*\)/g, ' ')
    .replace(/\[[^\]]*\]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const article = title.match(/^(.+),\s*(The|A)$/i);
  if (article) title = `${article[2]} ${article[1]}`;
  return title;
}

function normalizedTitle(value) {
  const raw = String(value || '').trim().replace(/^(.+),\s*(The|A)$/i, '$2 $1');
  return raw.toLowerCase().replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, ' ').replace(/\s+/g, ' ').trim();
}

function gameTitle(game) {
  const names = Array.isArray(game?.noms) ? game.noms : [];
  const name = REGIONS.map((region) => names.find((entry) => String(entry?.region || '').toLowerCase() === region))
    .find(Boolean) || names[0];
  return String(name?.text || game?.nom || '').trim();
}

function flattenMedia(value, inheritedType = '') {
  if (Array.isArray(value)) return value.flatMap((entry) => flattenMedia(entry, inheritedType));
  if (!value || typeof value !== 'object') return [];
  if (typeof value.url === 'string') {
    return [{ ...value, type: value.type || value.media || value.name || inheritedType }];
  }
  return Object.entries(value).flatMap(([key, child]) => flattenMedia(child, value.type || inheritedType || key));
}

function selectMedia(medias, type) {
  const preferences = MEDIA_TYPES[type];
  if (!preferences) return null;
  const candidates = medias.filter((entry) => entry?.url && preferences.includes(entry.type));
  candidates.sort((left, right) => {
    const typeOrder = preferences.indexOf(left.type) - preferences.indexOf(right.type);
    if (typeOrder) return typeOrder;
    const leftRegion = REGIONS.indexOf(String(left.region || '').toLowerCase());
    const rightRegion = REGIONS.indexOf(String(right.region || '').toLowerCase());
    return (leftRegion < 0 ? REGIONS.length : leftRegion) - (rightRegion < 0 ? REGIONS.length : rightRegion);
  });
  return candidates[0] || null;
}

function isPrepared(archive) {
  const stem = mediaKey(archive);
  if (!stem) return false;
  try {
    const dir = path.join(DATA_DIR, 'ps5-prepared', 'xbox360');
    const iso = path.join(dir, `${stem}.iso`);
    const marker = JSON.parse(fs.readFileSync(path.join(dir, `${stem}.ready.json`), 'utf8'));
    const stat = fs.statSync(iso);
    return stat.isFile() && stat.size > 1024 * 1024 && marker.archive === archive
      && marker.iso === `${stem}.iso` && marker.bytes === stat.size
      && /^[0-9a-f]{64}$/.test(marker.sha256 || '');
  } catch { return false; }
}

function inventory(previous = {}) {
  const old = new Map((previous.entries || []).map((entry) => [entry.archive, entry]));
  const entries = fs.readdirSync(ROM_DIR, { withFileTypes: true })
    .filter((entry) => entry.isFile() && mediaKey(entry.name))
    .map((entry) => {
      const archive = entry.name;
      const bytes = fs.statSync(path.join(ROM_DIR, archive)).size;
      const prior = old.get(archive);
      return {
        archive,
        mediaKey: mediaKey(archive),
        searchTitle: searchTitle(archive),
        bytes,
        prepared: isPrepared(archive),
        match: prior?.bytes === bytes ? (prior.match || null) : null,
        media: prior?.bytes === bytes ? (prior.media || {}) : {},
      };
    })
    .sort((a, b) => a.archive.localeCompare(b.archive));
  return { version: 1, system: 'xbox360', generatedAt: new Date().toISOString(), entries };
}

function readManifest() {
  try { return JSON.parse(fs.readFileSync(MANIFEST, 'utf8')); }
  catch { return {}; }
}

function saveManifest(manifest) {
  const temporary = `${MANIFEST}.${process.pid}.${crypto.randomUUID()}.tmp`;
  try {
    fs.writeFileSync(temporary, JSON.stringify(manifest, null, 2), { mode: 0o600 });
    fs.renameSync(temporary, MANIFEST);
  } finally { try { fs.unlinkSync(temporary); } catch {} }
}

function credentials() {
  const settings = JSON.parse(fs.readFileSync(path.join(CONFIG_DIR, 'settings.json'), 'utf8'));
  const user = settings?.screenscraper?.user || '';
  const pass = settings?.screenscraper?.pass || '';
  const { devId, devPass, softname } = require('./screenscraper-developer-credentials').getCompiledScreenScraperDeveloperCredentials();
  if (!user || !pass || !devId || !devPass || !softname) {
    throw new Error('ScreenScraper account or developer credentials are unavailable');
  }
  return { user, pass, devId, devPass, softname };
}

function allowedMediaUrl(raw) {
  const url = new URL(raw);
  if (url.protocol !== 'https:' || (url.hostname !== 'screenscraper.fr' && !url.hostname.endsWith('.screenscraper.fr'))) {
    throw new Error('Media source is outside ScreenScraper');
  }
  return url;
}

async function fetchAllowed(url, options = {}) {
  let current = allowedMediaUrl(url);
  for (let redirects = 0; redirects <= 3; redirects++) {
    const response = await fetch(current, { ...options, redirect: 'manual', signal: AbortSignal.timeout(45000) });
    if (![301, 302, 303, 307, 308].includes(response.status)) return response;
    const location = response.headers.get('location');
    if (!location) throw new Error('ScreenScraper redirect has no target');
    current = allowedMediaUrl(new URL(location, current).toString());
  }
  throw new Error('Too many ScreenScraper redirects');
}

async function apiRequest(endpoint, extra, auth, pacing) {
  if (!['ssuserInfos.php', 'jeuInfos.php', 'jeuRecherche.php'].includes(endpoint)) throw new Error('Unsupported API endpoint');
  await pacing.wait();
  const url = new URL(`https://api.screenscraper.fr/api2/${endpoint}`);
  for (const [key, value] of Object.entries({
    devid: auth.devId, devpassword: auth.devPass, softname: auth.softname,
    ssid: auth.user, sspassword: auth.pass, output: 'json', ...extra,
  })) url.searchParams.set(key, String(value));
  const response = await fetchAllowed(url.toString(), { headers: { 'User-Agent': 'EmuHub/1.0' } });
  if (!response.ok) throw new Error(`ScreenScraper HTTP ${response.status}`);
  const body = await response.text();
  if (body.length > 5 * 1024 * 1024) throw new Error('ScreenScraper response too large');
  try { return JSON.parse(body); }
  catch { throw new Error('ScreenScraper response was not JSON'); }
}

function pacing(minimumMs = 1200) {
  let next = 0;
  return {
    setMinimum(value) { minimumMs = Math.max(1200, value); },
    async wait() {
      const delay = Math.max(0, next - Date.now());
      if (delay) await new Promise((resolve) => setTimeout(resolve, delay));
      next = Date.now() + minimumMs;
    },
  };
}

async function getAccountLimits(auth, pace) {
  const data = await apiRequest('ssuserInfos.php', {}, auth, pace);
  const user = data?.response?.ssuser || data?.response?.user || {};
  const perMinute = Number.parseInt(user.maxrequestspermin || user.maxrequestsperdmin, 10);
  const today = Number.parseInt(user.requeststoday, 10) || 0;
  const daily = Number.parseInt(user.maxrequestsperday, 10) || 0;
  if (daily && today >= daily) throw new Error('ScreenScraper daily quota is exhausted');
  if (perMinute > 0) pace.setMinimum(Math.ceil(61000 / perMinute));
  return { today, daily, perMinute: perMinute || null };
}

async function findMatch(entry, auth, pace) {
  let primary = null;
  try {
    const data = await apiRequest('jeuInfos.php', { systemeid: SYSTEM_ID, romnom: entry.archive }, auth, pace);
    primary = data?.response?.jeu || null;
  } catch (error) {
    if (!/HTTP 404\b/.test(error.message)) throw error;
  }
  const expected = normalizedTitle(entry.searchTitle);
  if (primary?.id && normalizedTitle(gameTitle(primary)) === expected) {
    return { status: 'verified', id: String(primary.id), title: gameTitle(primary), method: 'romnom-exact-title' };
  }
  const result = await apiRequest('jeuRecherche.php', { systemeid: SYSTEM_ID, recherche: entry.searchTitle }, auth, pace);
  const games = Array.isArray(result?.response?.jeux) ? result.response.jeux : [];
  const exact = games.filter((game) => game?.id && normalizedTitle(gameTitle(game)) === expected);
  const unique = [...new Map(exact.map((game) => [String(game.id), game])).values()];
  if (unique.length === 1) {
    return { status: 'verified', id: String(unique[0].id), title: gameTitle(unique[0]), method: 'unique-exact-title' };
  }
  return {
    status: 'review',
    reason: unique.length > 1 ? 'ambiguous exact-title matches' : 'no exact title match',
    candidate: primary?.id ? { id: String(primary.id), title: gameTitle(primary) } : null,
  };
}

async function downloadToTemporary(url, destination, maxBytes) {
  const response = await fetchAllowed(url, { headers: { 'User-Agent': 'EmuHub/1.0' } });
  if (!response.ok || !response.body) throw new Error(`ScreenScraper media HTTP ${response.status}`);
  const handle = await fs.promises.open(destination, 'wx', 0o600);
  let bytes = 0;
  try {
    for await (const chunk of response.body) {
      bytes += chunk.length;
      if (bytes > maxBytes) throw new Error('ScreenScraper media exceeds size limit');
      await handle.write(chunk);
    }
  } finally { await handle.close(); }
  if (bytes < 1024) throw new Error('ScreenScraper media is too small');
  return bytes;
}

function probeVideo(filePath) {
  const output = execFileSync('ffprobe', [
    '-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=codec_name,width,height',
    '-of', 'csv=p=0', filePath,
  ], { encoding: 'utf8', timeout: 15000, maxBuffer: 4096 }).trim();
  const [, width, height] = output.split(',');
  return Number(width) > 0 && Number(height) > 0 && Number(width) <= 3840 && Number(height) <= 2160;
}

function convertImage(source, destination) {
  const output = execFileSync('ffprobe', [
    '-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height',
    '-of', 'csv=p=0', source,
  ], { encoding: 'utf8', timeout: 15000, maxBuffer: 4096 }).trim();
  const [width, height] = output.split(',').map(Number);
  if (!(width > 0 && height > 0 && width <= 4096 && height <= 4096)) throw new Error('Image dimensions are invalid');
  execFileSync('ffmpeg', [
    '-nostdin', '-v', 'error', '-i', source, '-frames:v', '1', '-compression_level', '6', '-y', destination,
  ], { timeout: 30000, maxBuffer: 4096 });
  const signature = fs.readFileSync(destination).subarray(0, 8);
  if (!signature.equals(Buffer.from('89504e470d0a1a0a', 'hex'))) throw new Error('Converted image is not PNG');
}

async function saveMediaAsset(url, destination, type) {
  if (fs.existsSync(destination)) return 'existing';
  fs.mkdirSync(path.dirname(destination), { recursive: true });
  const temporary = `${destination}.${crypto.randomUUID()}.download`;
  const converted = `${destination}.${crypto.randomUUID()}.png`;
  try {
    await downloadToTemporary(url, temporary, type === 'videos' ? 80 * 1024 * 1024 : 25 * 1024 * 1024);
    if (type === 'videos') {
      if (!probeVideo(temporary)) throw new Error('Video has no valid picture stream');
      if (!fs.existsSync(destination)) fs.renameSync(temporary, destination);
    } else {
      convertImage(temporary, converted);
      if (!fs.existsSync(destination)) fs.renameSync(converted, destination);
    }
    return fs.existsSync(destination) ? 'ok' : 'skipped';
  } finally {
    for (const file of [temporary, converted]) try { fs.unlinkSync(file); } catch {}
  }
}

async function downloadMatchedMedia(entry, auth, pace, types = Object.keys(MEDIA_TYPES)) {
  const data = await apiRequest('jeuInfos.php', { gameid: entry.match.id }, auth, pace);
  const game = data?.response?.jeu;
  if (!game || String(game.id) !== entry.match.id
    || normalizedTitle(gameTitle(game)) !== normalizedTitle(entry.searchTitle)) {
    entry.match = { ...entry.match, status: 'review', reason: 'game ID no longer matches archive title' };
    return;
  }
  const medias = flattenMedia(game.medias || game.media || {});
  for (const type of types) {
    const extension = type === 'videos' ? '.mp4' : '.png';
    const destination = path.join(DATA_DIR, 'xbox360', type, `${entry.mediaKey}${extension}`);
    if (fs.existsSync(destination)) { entry.media[type] = 'existing'; continue; }
    const candidate = selectMedia(medias, type);
    if (!candidate) { entry.media[type] = 'not_found'; continue; }
    try { entry.media[type] = await saveMediaAsset(candidate.url, destination, type); }
    catch (error) { entry.media[type] = `error: ${error.message}`; }
  }
}

async function main(argv = process.argv.slice(2)) {
  const mode = argv[0] || 'inventory';
  if (!['inventory', 'match', 'download'].includes(mode)) throw new Error('Use inventory, match, or download');
  const limitArg = argv.indexOf('--limit');
  const limit = limitArg >= 0 ? Number(argv[limitArg + 1]) : Infinity;
  if (!(limit > 0)) throw new Error('Limit must be positive');
  const archiveArg = argv.indexOf('--archive');
  const archive = archiveArg >= 0 ? argv[archiveArg + 1] : null;
  if (archiveArg >= 0 && !mediaKey(archive || '')) throw new Error('Archive must be a safe .7z basename');
  const typesArg = argv.indexOf('--types');
  const types = typesArg >= 0 ? String(argv[typesArg + 1] || '').split(',') : Object.keys(MEDIA_TYPES);
  if (!types.length || types.some((type) => !Object.hasOwn(MEDIA_TYPES, type))
      || new Set(types).size !== types.length) throw new Error('Invalid media types');
  fs.mkdirSync(path.dirname(LOCK), { recursive: true });
  const lock = fs.openSync(LOCK, 'wx', 0o600);
  try {
    fs.writeFileSync(lock, String(process.pid));
    const manifest = inventory(readManifest());
    if (archive && !manifest.entries.some((entry) => entry.archive === archive)) {
      throw new Error('Archive is not in the Xbox 360 inventory');
    }
    saveManifest(manifest);
    if (mode === 'inventory') {
      console.log(`Xbox 360: ${manifest.entries.length} archives; ${manifest.entries.filter((entry) => entry.prepared).length} prepared`);
      return;
    }
    const auth = credentials();
    const pace = pacing();
    const quota = await getAccountLimits(auth, pace);
    console.log(`ScreenScraper limit: ${quota.perMinute || 'unknown'}/minute; ${quota.today}/${quota.daily || 'unknown'} today`);
    let processed = 0;
    for (const entry of manifest.entries) {
      if (processed >= limit) break;
      if (archive && entry.archive !== archive) continue;
      if (mode === 'match' && entry.match?.status === 'verified') continue;
      if (mode === 'download' && entry.match?.status !== 'verified') continue;
      if (mode === 'download' && types.every((type) => ['ok', 'existing', 'not_found'].includes(entry.media?.[type]))) continue;
      try {
        if (mode === 'match') entry.match = await findMatch(entry, auth, pace);
        else await downloadMatchedMedia(entry, auth, pace, types);
        console.log(`${mode}: ${entry.archive}: ${mode === 'match' ? `${entry.match.status} ${entry.match.title || entry.match.reason || ''}` : JSON.stringify(entry.media)}`);
      } catch (error) {
        console.log(`${mode}: ${entry.archive}: stopped (${error.message})`);
        saveManifest(manifest);
        if (/HTTP (?:429|430|431|5\d\d)|quota/i.test(error.message)) throw error;
      }
      processed++;
      saveManifest(manifest);
    }
    console.log(`${mode}: processed ${processed}; manifest ${MANIFEST}`);
  } finally {
    fs.closeSync(lock);
    fs.unlinkSync(LOCK);
  }
}

if (require.main === module) main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});

module.exports = { mediaKey, searchTitle, normalizedTitle, gameTitle, flattenMedia, selectMedia, inventory, isPrepared };
