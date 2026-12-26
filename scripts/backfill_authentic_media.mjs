#!/usr/bin/env node

/**
 * Additive, resumable ScreenScraper media backfill for curated EmuHub libraries.
 *
 * This maintenance tool intentionally does not overwrite existing media. It stages
 * every download, validates/normalizes images to PNG, records provenance, then
 * promotes only into an empty destination. Run it inside the EmuHub admin
 * container so saved credentials and mounted /config, /data, and /roms paths are
 * available without exposing secrets on the command line.
 */

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const {
  getCompiledScreenScraperDeveloperCredentials,
} = require('../server/screenscraper-developer-credentials');

const SYSTEM_IDS = {
  nes: 3, snes: 4, gb: 9, gbc: 10, gba: 12, n64: 14, nds: 15,
  vb: 11, pokemini: 211, gamecube: 13, wii: 16,
  segaMD: 1, segaMS: 2, segaGG: 21, segaCD: 20, sega32x: 19,
  segaSaturn: 22, dreamcast: 23, segaSG: 109,
  psx: 57, psp: 61, xbox: 32,
  atari2600: 26, atari5200: 40, atari7800: 41, jaguar: 27, lynx: 28,
  pce: 31, pcecd: 114, pcfx: 72,
  ngp: 82,
  arcade: 75,
  '3do': 29, colecovision: 48, odyssey2: 104, vectrex: 102, ws: 46, intv: 115,
  doom: 290, dos: 135, msx: 113, msx2: 116,
  c128: 66,
  c64: 66,
  pet: 240,
  plus4: 99,
  p2000: 287,
  x1: 220,
  vic20: 73,
  amiga: 64,
  zxspectrum: 76,
  zx81: 77,
  scummvm: 123, quake: 135, wolf3d: 135, neocd: 70,
  channelf: 80, pc88: 221, quake2: 324, arduboy: 263, gw: 52,
  lowresnx: 244, retro8: 234, tamagotchi: 293, tic80: 222,
  cdi: 133, amstradcpc: 65,
};

const DEFAULT_SYSTEMS = ['c128', 'c64', 'pet', 'plus4', 'p2000', 'x1', 'vic20', 'amiga', 'zxspectrum', 'zx81'];
const REGION_ORDER = ['us', 'wor', 'eu', 'ss', 'uk', 'jp', 'de', 'fr'];
const MEDIA_TYPES = {
  logos: ['wheel-hd', 'wheel', 'wheel-steel', 'wheel-carbon'],
  backgrounds: ['screenshot', 'ss', 'sstitle', 'titlescreen', 'fanart'],
  corners2d: ['box-2D', 'box-2D-side'],
  corners3d: ['box-3D'],
  videos: ['video-normalized', 'video'],
};

function parseArgs(argv) {
  const options = {
    systems: [...DEFAULT_SYSTEMS],
    types: ['logos', 'backgrounds', 'corners'],
    titles: [],
    limit: 0,
    workers: 0,
    dryRun: false,
    debug: false,
    boxStyle: '3d',
    configDir: process.env.CONFIG_DIR || '/config',
    dataDir: process.env.DATA_DIR || '/data',
    romsDir: process.env.ROMS_DIR || '/roms',
    backupRoot: process.env.MEDIA_RESTORATION_BACKUP_ROOT || '/config/__media-restoration',
  };

  for (const arg of argv) {
    if (arg === '--dry-run') options.dryRun = true;
    else if (arg === '--debug') options.debug = true;
    else if (arg.startsWith('--systems=')) options.systems = arg.slice(10).split(',').map((v) => v.trim()).filter(Boolean);
    else if (arg.startsWith('--types=')) options.types = arg.slice(8).split(',').map((v) => v.trim()).filter(Boolean);
    else if (arg.startsWith('--title=')) options.titles.push(arg.slice(8).trim());
    else if (arg.startsWith('--limit=')) options.limit = Math.max(0, Number.parseInt(arg.slice(8), 10) || 0);
    else if (arg.startsWith('--workers=')) options.workers = Math.max(0, Number.parseInt(arg.slice(10), 10) || 0);
    else if (arg.startsWith('--box-style=')) options.boxStyle = arg.slice(12) === '2d' ? '2d' : '3d';
    else if (arg.startsWith('--config-dir=')) options.configDir = arg.slice(13);
    else if (arg.startsWith('--data-dir=')) options.dataDir = arg.slice(11);
    else if (arg.startsWith('--roms-dir=')) options.romsDir = arg.slice(11);
    else if (arg.startsWith('--backup-root=')) options.backupRoot = arg.slice(14);
    else if (arg === '--help' || arg === '-h') options.help = true;
    else throw new Error(`Unknown argument: ${arg}`);
  }

  if (options.systems.length === 1 && options.systems[0].toLowerCase() === 'all') {
    options.systems = Object.keys(SYSTEM_IDS);
  }
  const unsupportedSystems = options.systems.filter((system) => !SYSTEM_IDS[system]);
  if (unsupportedSystems.length) throw new Error(`Unsupported systems: ${unsupportedSystems.join(', ')}`);
  const unsupportedTypes = options.types.filter((type) => !['logos', 'backgrounds', 'corners', 'videos'].includes(type));
  if (unsupportedTypes.length) throw new Error(`Unsupported media types: ${unsupportedTypes.join(', ')}`);
  return options;
}

function printHelp() {
  console.log(`Usage: node scripts/backfill_authentic_media.mjs [options]

Options:
  --systems=c64,amiga|all   Target systems (default: legacy restoration set)
  --types=logos,backgrounds,corners,videos
  --title="Target - Renegade"  Exact config key/title filter (repeatable)
  --limit=25                Maximum games considered per system (0 = all)
  --workers=4               Requested workers; ScreenScraper account limit wins
  --box-style=3d|2d         Preferred promoted corner art (both are retained)
  --dry-run                 Query and report matches without downloading
  --debug                   Print candidate titles and scores (never credentials)
  --backup-root=/path       Journal and config snapshot root

The script never replaces an existing media file.`);
}

function readJson(filePath) {
  return JSON.parse(fs.readFileSync(filePath, 'utf8'));
}

function ensureDir(dirPath) {
  fs.mkdirSync(dirPath, { recursive: true });
}

function existsNonEmpty(filePath, minBytes = 64) {
  try {
    return fs.statSync(filePath).size >= minBytes;
  } catch {
    return false;
  }
}

function normalizeGameTitle(value) {
  return String(value || '')
    .replace(/\.[a-z0-9]{1,5}$/i, '')
    .replace(/\[[^\]]*]/g, ' ')
    .replace(/\([^)]*(?:disk|disc|side|tape|crack|hack|trainer|demo|beta|proto|rev|version|v\d)[^)]*\)/gi, ' ')
    .replace(/\s*\((?:19|20)\d{2}\)\s*$/i, ' ')
    .replace(/[_]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function normalizeAmigaTitle(value) {
  return normalizeGameTitle(value)
    .replace(/\b(?:v|ver|version|rev)\s*\d+(?:\.\d+)*(?:[a-z])?\b/gi, ' ')
    .replace(/\b\d+\s*(?:disk|disc)s?\b/gi, ' ')
    .replace(/\b(?:disk|disc)\s*\d+(?:\s*of\s*\d+)?\b/gi, ' ')
    .replace(/\b(?:aga|ocs|ecs|cd32|cdtv|fixed|fix|patched|patch|trainer|cr|h|seuck)\b/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function searchKey(value) {
  return String(value || '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[_\-:]/g, ' ')
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/\bthe\b/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function searchVariants(query) {
  const cleaned = normalizeGameTitle(query);
  const leadingArticle = cleaned.match(/^(a|an|the)\s+(.+)$/i);
  return [...new Set([
    query,
    cleaned,
    cleaned.replace(/([a-z])(\d)/gi, '$1 $2'),
    cleaned.replace(/(\d)([a-z])/gi, '$1 $2'),
    leadingArticle ? `${leadingArticle[2]}, ${leadingArticle[1]}` : '',
  ].map((value) => String(value || '').trim()).filter(Boolean))];
}

function screenScraperTitle(game) {
  const names = Array.isArray(game?.noms) ? game.noms : [];
  for (const region of REGION_ORDER) {
    const entry = names.find((name) => String(name?.region || '').toLowerCase() === region);
    if (entry?.text) return String(entry.text).trim();
  }
  return String(names[0]?.text || game?.nom || '').trim();
}

function scoreMatch(game, query) {
  const title = screenScraperTitle(game);
  const queryKey = searchKey(query);
  const titleKey = searchKey(title);
  const compactQuery = queryKey.replace(/\s+/g, '');
  const compactTitle = titleKey.replace(/\s+/g, '');
  let score = 0;
  if (title.toLowerCase() === String(query || '').trim().toLowerCase()) score += 300;
  if (titleKey && titleKey === queryKey) score += 220;
  if (compactTitle && compactTitle === compactQuery) score += 180;
  if (queryKey.length >= 5 && (titleKey.includes(queryKey) || queryKey.includes(titleKey))) score += 80;
  if (compactQuery.length >= 5 && (compactTitle.includes(compactQuery) || compactQuery.includes(compactTitle))) score += 60;
  return { game, title, score };
}

function strictBestMatch(games, query) {
  const ranked = games.map((game) => scoreMatch(game, query)).sort((a, b) => b.score - a.score);
  const best = ranked[0];
  if (!best || best.score < 180) return null;
  if (ranked[1] && ranked[1].score === best.score && String(ranked[1].game?.id) !== String(best.game?.id)) return null;
  return best;
}

function loadCredentials(configDir) {
  const settingsPath = path.join(configDir, 'settings.json');
  const settings = existsNonEmpty(settingsPath, 2) ? readJson(settingsPath) : {};
  const persisted = settings?.screenscraper || {};
  const compiled = getCompiledScreenScraperDeveloperCredentials();
  const credentials = {
    user: persisted.user || '',
    pass: persisted.pass || '',
    devId: compiled.devId,
    devPass: compiled.devPass,
    softname: compiled.softname || 'EmuHub',
  };
  if (!credentials.user || !credentials.pass) throw new Error('Saved ScreenScraper username/password are required');
  if (!credentials.devId || !credentials.devPass) throw new Error('Server-managed ScreenScraper developer credentials are required');
  return credentials;
}

function normalizeApiError(text) {
  return String(text || '').replace(/\s+/g, ' ').trim().slice(0, 180);
}

async function apiRequest(endpoint, credentials, extra = {}) {
  const url = new URL(`https://api.screenscraper.fr/api2/${endpoint}`);
  url.searchParams.set('devid', credentials.devId);
  url.searchParams.set('devpassword', credentials.devPass);
  url.searchParams.set('softname', credentials.softname);
  url.searchParams.set('output', 'json');
  url.searchParams.set('ssid', credentials.user);
  url.searchParams.set('sspassword', credentials.pass);
  for (const [key, value] of Object.entries(extra)) {
    if (value !== '' && value !== undefined && value !== null) url.searchParams.set(key, String(value));
  }
  const response = await fetch(url, { headers: { 'User-Agent': 'EmuHub/1.0 media-restoration' } });
  if (!response.ok) {
    const body = normalizeApiError(await response.text().catch(() => ''));
    const error = new Error(`ScreenScraper ${endpoint} returned ${response.status}${body ? ` (${body})` : ''}`);
    error.statusCode = response.status;
    throw error;
  }
  const text = await response.text();
  try {
    return JSON.parse(text);
  } catch {
    throw new Error(`ScreenScraper ${endpoint} returned non-JSON data`);
  }
}

async function accountWorkerLimit(credentials, requested) {
  try {
    const result = await apiRequest('ssuserInfos.php', credentials);
    const user = result?.response?.ssuser || result?.ssuser || {};
    const allowed = Number.parseInt(String(user.maxthreads || ''), 10);
    const safeAllowed = Number.isInteger(allowed) && allowed > 0 ? allowed : 1;
    const safeRequested = requested > 0 ? requested : safeAllowed;
    return Math.max(1, Math.min(safeAllowed, safeRequested, 8));
  } catch {
    return 1;
  }
}

async function sha1File(filePath) {
  return await new Promise((resolve, reject) => {
    const hash = crypto.createHash('sha1');
    const stream = fs.createReadStream(filePath);
    stream.on('error', reject);
    stream.on('data', (chunk) => hash.update(chunk));
    stream.on('end', () => resolve(hash.digest('hex')));
  });
}

function extractGameData(result) {
  const game = result?.response?.jeu || null;
  const medias = Array.isArray(game?.medias)
    ? game.medias
    : Array.isArray(game?.medias?.media) ? game.medias.media : [];
  return { game, medias };
}

async function findByTitle(credentials, systemId, query, debug = false) {
  const found = new Map();
  for (const variant of searchVariants(query)) {
    const result = await apiRequest('jeuRecherche.php', credentials, { systemeid: systemId, recherche: variant });
    const games = Array.isArray(result?.response?.jeux) ? result.response.jeux : [];
    if (debug) console.log(`  response keys: ${Object.keys(result?.response || {}).join(', ')}; jeux=${JSON.stringify(result?.response?.jeux).slice(0, 800)}`);
    if (debug) console.log(`  search ${JSON.stringify(variant)} returned ${games.length} candidate(s)`);
    if (debug && games.length) {
      console.log(`  first candidate: type=${typeof games[0]}; value=${JSON.stringify(games[0]).slice(0, 500)}`);
    }
    for (const game of games) {
      if (game?.id) found.set(String(game.id), game);
    }
    const ranked = [...found.values()].map((game) => scoreMatch(game, query)).sort((a, b) => b.score - a.score);
    if (debug && ranked.length) console.log(`  candidates: ${ranked.slice(0, 5).map((entry) => `${entry.title} [${entry.score}]`).join('; ')}`);
    const exact = strictBestMatch([...found.values()], query);
    if (exact?.score >= 220) return exact;
    if (found.size >= 25) break;
  }
  return strictBestMatch([...found.values()], query);
}

function chooseMedia(medias, types) {
  for (const type of types) {
    for (const region of REGION_ORDER) {
      const match = medias.find((media) => media?.type === type && String(media?.region || '').toLowerCase() === region);
      if (match?.url) return match;
    }
    const match = medias.find((media) => media?.type === type);
    if (match?.url) return match;
  }
  return null;
}

function pngSignature(buffer) {
  return buffer.length >= 8 && buffer.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
}

function normalizeToPng(sourcePath, destinationPath) {
  ensureDir(path.dirname(destinationPath));
  const bytes = fs.readFileSync(sourcePath);
  if (pngSignature(bytes)) {
    fs.copyFileSync(sourcePath, destinationPath);
  } else {
    const result = spawnSync('ffmpeg', ['-v', 'error', '-y', '-i', sourcePath, '-frames:v', '1', destinationPath], { encoding: 'utf8' });
    if (result.status !== 0) throw new Error(`ffmpeg image normalization failed: ${String(result.stderr || '').trim()}`);
  }
  if (!existsNonEmpty(destinationPath, 128)) throw new Error('normalized image is empty');
  const probe = spawnSync('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height', '-of', 'csv=s=x:p=0', destinationPath], { encoding: 'utf8' });
  const dimensions = String(probe.stdout || '').trim();
  if (probe.status !== 0 || !/^\d+x\d+$/.test(dimensions)) throw new Error('image dimensions could not be validated');
  return dimensions;
}

async function downloadToStage(url, stagePath) {
  const response = await fetch(url, { headers: { 'User-Agent': 'EmuHub/1.0 media-restoration' } });
  if (!response.ok) throw new Error(`media download returned ${response.status}`);
  const data = Buffer.from(await response.arrayBuffer());
  if (data.length < 128) throw new Error('downloaded media is empty');
  ensureDir(path.dirname(stagePath));
  fs.writeFileSync(stagePath, data);
}

function destinationPaths(options, system, key) {
  return {
    logos: path.join(options.dataDir, system, 'logos', `${key}.png`),
    backgrounds: path.join(options.dataDir, system, 'backgrounds', `${key}.png`),
    corners: path.join(options.dataDir, system, 'corners', `${key}.png`),
    corners2d: path.join(options.dataDir, system, 'corners-2d', `${key}.png`),
    corners3d: path.join(options.dataDir, system, 'corners-3d', `${key}.png`),
    videos: path.join(options.dataDir, system, 'videos', `${key}.mp4`),
  };
}

function missingTypes(options, system, key) {
  const destinations = destinationPaths(options, system, key);
  return options.types.filter((type) => !existsNonEmpty(destinations[type], type === 'videos' ? 1024 : 128));
}

function promoteEmptyOnly(sourcePath, destinationPath, minimum = 128) {
  if (existsNonEmpty(destinationPath, minimum)) return false;
  ensureDir(path.dirname(destinationPath));
  fs.copyFileSync(sourcePath, destinationPath, fs.constants.COPYFILE_EXCL);
  return true;
}

function appendManifest(manifestPath, entry) {
  fs.appendFileSync(manifestPath, `${JSON.stringify(entry)}\n`);
}

async function resolveGame(credentials, options, system, key, item) {
  const ssSystemId = SYSTEM_IDS[system];
  const sourceFile = String(item?.source_file || `${key}${item?.rom_extension || ''}`);
  const romPath = path.join(options.romsDir, system, sourceFile);
  let directError = null;

  // Large optical images must not be read end-to-end just to repair a logo.
  if (existsNonEmpty(romPath, 1) && fs.statSync(romPath).size <= 64 * 1024 * 1024 && system !== 'amiga') {
    const extra = { systemeid: ssSystemId, romnom: path.basename(sourceFile) };
    try {
      extra.sha1 = await sha1File(romPath);
      const result = await apiRequest('jeuInfos.php', credentials, extra);
      const resolved = extractGameData(result);
      if (resolved.game && resolved.medias.length) {
        return { ...resolved, matchMethod: 'rom', matchedTitle: screenScraperTitle(resolved.game) };
      }
    } catch (error) {
      if (error.statusCode !== 404) throw error;
      directError = error.message;
    }
  }

  const rawQuery = item?.title || key || path.basename(sourceFile, path.extname(sourceFile));
  const query = system === 'amiga' ? normalizeAmigaTitle(rawQuery) : normalizeGameTitle(rawQuery);
  const match = await findByTitle(credentials, ssSystemId, query, options.debug);
  if (!match?.game?.id) return { game: null, medias: [], matchMethod: 'none', query, directError };
  const result = await apiRequest('jeuInfos.php', credentials, { gameid: match.game.id });
  const resolved = extractGameData(result);
  return {
    ...resolved,
    matchMethod: 'strict-title',
    matchScore: match.score,
    matchedTitle: match.title,
    query,
    directError,
  };
}

async function processGame(context, system, key, item) {
  const { options, credentials, runDir, manifestPath, configsChanged } = context;
  const needed = missingTypes(options, system, key);
  if (!needed.length) return { status: 'complete' };

  const resolved = await resolveGame(credentials, options, system, key, item);
  if (!resolved.game || !resolved.medias.length) {
    appendManifest(manifestPath, { at: new Date().toISOString(), system, key, status: 'no-strict-match', query: resolved.query || item?.title || key });
    return { status: 'no-match' };
  }

  const selected = {};
  if (needed.includes('logos')) selected.logos = chooseMedia(resolved.medias, MEDIA_TYPES.logos);
  if (needed.includes('backgrounds')) selected.backgrounds = chooseMedia(resolved.medias, MEDIA_TYPES.backgrounds);
  if (needed.includes('videos')) selected.videos = chooseMedia(resolved.medias, MEDIA_TYPES.videos);
  if (needed.includes('corners')) {
    selected.corners2d = chooseMedia(resolved.medias, MEDIA_TYPES.corners2d);
    selected.corners3d = chooseMedia(resolved.medias, MEDIA_TYPES.corners3d);
  }

  if (options.dryRun) {
    appendManifest(manifestPath, {
      at: new Date().toISOString(), system, key, status: 'dry-run-match',
      gameId: resolved.game.id, matchedTitle: resolved.matchedTitle,
      method: resolved.matchMethod, score: resolved.matchScore,
      available: Object.fromEntries(Object.entries(selected).map(([name, media]) => [name, Boolean(media?.url)])),
    });
    return { status: 'dry-run', matchedTitle: resolved.matchedTitle };
  }

  const destinations = destinationPaths(options, system, key);
  const promoted = [];
  const unavailable = [];
  const dimensions = {};
  const mediaEntries = [];
  for (const [kind, media] of Object.entries(selected)) {
    if (!media?.url) {
      unavailable.push(kind);
      continue;
    }
    const stageBase = path.join(runDir, 'staging', system, kind, `${key}.source`);
    const isVideo = kind === 'videos';
    const stageOutput = path.join(runDir, 'staging', system, kind, `${key}${isVideo ? '.mp4' : '.png'}`);
    await downloadToStage(media.url, stageBase);
    if (isVideo) {
      if (!existsNonEmpty(stageBase, 1024)) throw new Error('downloaded video is empty');
      const probe = spawnSync('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=codec_type', '-of', 'default=nw=1:nk=1', stageBase], { encoding: 'utf8' });
      if (probe.status !== 0 || !String(probe.stdout || '').includes('video')) throw new Error('video stream could not be validated');
      fs.copyFileSync(stageBase, stageOutput);
    } else {
      dimensions[kind] = normalizeToPng(stageBase, stageOutput);
    }
    if (promoteEmptyOnly(stageOutput, destinations[kind], isVideo ? 1024 : 128)) promoted.push(kind);
    mediaEntries.push({ kind, screenScraperType: media.type, region: media.region || '', format: media.format || '' });
  }

  if (needed.includes('corners') && !existsNonEmpty(destinations.corners, 128)) {
    const preferred = options.boxStyle === '3d' ? ['corners3d', 'corners2d'] : ['corners2d', 'corners3d'];
    for (const kind of preferred) {
      if (existsNonEmpty(destinations[kind], 128)) {
        if (promoteEmptyOnly(destinations[kind], destinations.corners)) promoted.push('corners');
        break;
      }
    }
  }

  if (promoted.length) configsChanged.add(system);
  appendManifest(manifestPath, {
    at: new Date().toISOString(), system, key, status: promoted.length ? 'promoted' : 'no-media',
    gameId: resolved.game.id, matchedTitle: resolved.matchedTitle,
    method: resolved.matchMethod, score: resolved.matchScore,
    promoted, unavailable, dimensions, media: mediaEntries,
  });
  return { status: promoted.length ? 'promoted' : 'no-media', promoted, matchedTitle: resolved.matchedTitle };
}

async function runPool(tasks, workers, worker) {
  let cursor = 0;
  let quotaReached = false;
  const results = [];
  async function loop() {
    while (!quotaReached) {
      const index = cursor++;
      if (index >= tasks.length) return;
      try {
        results[index] = await worker(tasks[index], index);
      } catch (error) {
        if (error?.statusCode === 430 || /quota/i.test(error?.message || '')) quotaReached = true;
        results[index] = { status: quotaReached ? 'quota' : 'error', error: error.message };
      }
      await new Promise((resolve) => setTimeout(resolve, 1200));
    }
  }
  await Promise.all(Array.from({ length: workers }, () => loop()));
  return { results, quotaReached };
}

function updateConfigFlags(options, system) {
  const configPath = path.join(options.configDir, `${system}.json`);
  const config = readJson(configPath);
  for (const [key, item] of Object.entries(config.items || {})) {
    const destinations = destinationPaths(options, system, key);
    item.has_logo = existsNonEmpty(destinations.logos, 128);
    item.has_back = existsNonEmpty(destinations.backgrounds, 128);
    item.has_corner = existsNonEmpty(destinations.corners, 128);
    item.has_video = existsNonEmpty(destinations.videos, 1024);
  }
  fs.writeFileSync(configPath, `${JSON.stringify(config, null, 2)}\n`);
}

async function main() {
  const options = parseArgs(process.argv.slice(2));
  if (options.help) return printHelp();
  const credentials = loadCredentials(options.configDir);
  const runId = new Date().toISOString().replace(/[:.]/g, '-');
  const runDir = path.join(options.backupRoot, `authentic-backfill-${runId}`);
  const manifestPath = path.join(runDir, 'manifest.jsonl');
  ensureDir(runDir);
  fs.writeFileSync(path.join(runDir, 'run.json'), `${JSON.stringify({
    startedAt: new Date().toISOString(),
    systems: options.systems,
    types: options.types,
    titles: options.titles,
    limit: options.limit,
    dryRun: options.dryRun,
    boxStyle: options.boxStyle,
  }, null, 2)}\n`);

  const workers = await accountWorkerLimit(credentials, options.workers);
  console.log(`Authentic media backfill: ${options.systems.join(', ')}`);
  console.log(`Workers authorized: ${workers}; mode: ${options.dryRun ? 'dry-run' : 'additive apply'}`);
  console.log(`Journal: ${manifestPath}`);

  const tasks = [];
  for (const system of options.systems) {
    const configPath = path.join(options.configDir, `${system}.json`);
    if (!existsNonEmpty(configPath, 2)) {
      console.log(`${system}: skipped (config missing)`);
      continue;
    }
    const config = readJson(configPath);
    const requestedTitles = new Set(options.titles.map((value) => value.toLocaleLowerCase()));
    const missing = Object.entries(config.items || {}).filter(([key, item]) => {
      if (!missingTypes(options, system, key).length) return false;
      if (!requestedTitles.size) return true;
      return requestedTitles.has(key.toLocaleLowerCase())
        || requestedTitles.has(String(item?.title || '').toLocaleLowerCase());
    });
    const selected = options.limit > 0 ? missing.slice(0, options.limit) : missing;
    console.log(`${system}: ${missing.length} games need at least one requested asset; queued ${selected.length}`);
    for (const [key, item] of selected) tasks.push({ system, key, item });
  }

  const configsChanged = new Set();
  const context = { options, credentials, runDir, manifestPath, configsChanged };
  const { results, quotaReached } = await runPool(tasks, workers, async (task, index) => {
    const result = await processGame(context, task.system, task.key, task.item);
    console.log(`[${index + 1}/${tasks.length}] ${task.system} / ${task.key}: ${result.status}${result.matchedTitle ? ` -> ${result.matchedTitle}` : ''}`);
    return { ...task, ...result };
  });

  if (!options.dryRun) {
    const snapshotDir = path.join(runDir, 'config-before-update');
    ensureDir(snapshotDir);
    for (const system of configsChanged) {
      const configPath = path.join(options.configDir, `${system}.json`);
      fs.copyFileSync(configPath, path.join(snapshotDir, `${system}.json`));
      updateConfigFlags(options, system);
    }
  }

  const counts = results.reduce((summary, result) => {
    const status = result?.status || 'unknown';
    summary[status] = (summary[status] || 0) + 1;
    return summary;
  }, {});
  const final = { finishedAt: new Date().toISOString(), quotaReached, workers, queued: tasks.length, counts, configsChanged: [...configsChanged] };
  fs.writeFileSync(path.join(runDir, 'result.json'), `${JSON.stringify(final, null, 2)}\n`);
  console.log(JSON.stringify(final, null, 2));
  process.exitCode = quotaReached ? 3 : 0;
}

main().catch((error) => {
  console.error(`Authentic media backfill failed: ${error.message}`);
  process.exitCode = 1;
});
