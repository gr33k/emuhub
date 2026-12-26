const crypto = require('crypto');
const fs = require('fs');
const https = require('https');
const path = require('path');

const INDEX_VERSION = 1;
const LIBRETRO_CHT_ROOT_API = 'https://api.github.com/repos/libretro/libretro-database/contents/cht';
const LIBRETRO_CHT_RAW_ROOT = 'https://raw.githubusercontent.com/libretro/libretro-database/master/cht';
const LIBRETRO_CHT_HTML_ROOT = 'https://github.com/libretro/libretro-database/tree/master/cht';
const GAMEHACKING_MIRROR_ROOT = 'https://r.jina.ai/http://gamehacking.org';
const REMOTE_CHEAT_DIR = 'remote-cheats';
const STATUS_FILE = 'status.json';
const INDEX_FILE = 'index.json';
const CUSTOM_FILE = 'custom-cheats.json';
const FILE_CACHE_DIR = 'files';
const CURATED_CHEAT_CATALOG_PATH = path.join(__dirname, 'curated-remote-cheats.json');
const EXTERNAL_SEARCH_PAGE_LIMIT = 10;

const SYSTEM_FOLDER_ALIASES = {
  '3do': ['Panasonic - 3DO'],
  'arcade': ['FBNeo - Arcade Games'],
  'atari2600': ['Atari - 2600'],
  'atari5200': ['Atari - 5200'],
  'atari7800': ['Atari - 7800'],
  'atarijaguar': ['Atari - Jaguar'],
  'atarilynx': ['Atari - Lynx'],
  'cdi': ['Philips - CD-i'],
  'colecovision': ['Coleco - ColecoVision'],
  'dos': ['DOS'],
  'dreamcast': ['Sega - Dreamcast'],
  'fds': ['Nintendo - Family Computer Disk System'],
  'gamecube': ['Nintendo - GameCube'],
  'gb': ['Nintendo - Game Boy'],
  'gba': ['Nintendo - Game Boy Advance'],
  'gbc': ['Nintendo - Game Boy Color'],
  'gw': ['Nintendo - Game & Watch'],
  'intv': ['Mattel - Intellivision'],
  'jaguar': ['Atari - Jaguar'],
  'lynx': ['Atari - Lynx'],
  'megaduck': ['Nintendo - Game Boy'],
  'msx': ['Microsoft - MSX'],
  'msx2': ['Microsoft - MSX2'],
  'n64': ['Nintendo - Nintendo 64'],
  'nds': ['Nintendo - Nintendo DS'],
  'nes': ['Nintendo - Nintendo Entertainment System'],
  'ngp': ['SNK - Neo Geo Pocket'],
  'ngpc': ['SNK - Neo Geo Pocket Color'],
  'odyssey2': ['Magnavox - Odyssey2'],
  'pc88': ['NEC - PC-8801'],
  'pc98': ['NEC - PC-9801'],
  'pcfx': ['NEC - PC-FX'],
  'pce': ['NEC - PC Engine - TurboGrafx 16'],
  'pcecd': ['NEC - PC Engine CD - TurboGrafx-CD'],
  'pokemini': ['Nintendo - Pokemon Mini'],
  'psp': ['Sony - PlayStation Portable'],
  'psx': ['Sony - PlayStation'],
  'saturn': ['Sega - Saturn'],
  'segacd': ['Sega - Mega-CD - Sega CD'],
  'segagg': ['Sega - Game Gear'],
  'segamd': ['Sega - Mega Drive - Genesis'],
  'segams': ['Sega - Master System - Mark III'],
  'segasg': ['Sega - SG-1000'],
  'sega32x': ['Sega - 32X'],
  'snes': ['Nintendo - Super Nintendo Entertainment System'],
  'supergrafx': ['NEC - PC Engine SuperGrafx'],
  'tg16': ['NEC - PC Engine - TurboGrafx 16'],
  'turbografx16': ['NEC - PC Engine - TurboGrafx 16'],
  'turbografxcd': ['NEC - PC Engine - TurboGrafx 16'],
  'vb': ['Nintendo - Virtual Boy'],
  'vectrex': ['GCE - Vectrex'],
  'wii': ['Nintendo - Wii'],
  'wonderswan': ['Bandai - WonderSwan'],
  'wonderswancolor': ['Bandai - WonderSwan Color'],
  'ws': ['Bandai - WonderSwan'],
  'wsc': ['Bandai - WonderSwan Color'],
  'tic80': ['TIC-80'],
  'wolf3d': ['Wolfenstein 3D'],
  'zxspectrum': ['Sinclair - ZX Spectrum +3'],
};

const GAMEHACKING_SYSTEM_CODES = {
  '3do': '3do',
  'atari2600': 'a26',
  'atarijaguar': 'jag',
  'atarilynx': 'lnx',
  'atarijaguar': 'jag',
  'atarilynx': 'lnx',
  'cdi': 'cdi',
  'dreamcast': 'dc',
  'fds': 'fds',
  'gamecube': 'ngc',
  'gb': 'gb',
  'gba': 'gba',
  'gbc': 'gbc',
  'n64': 'n64',
  'nds': 'nds',
  'nes': 'nes',
  'ngp': 'ngp',
  'ngpc': 'ngpc',
  'pcfx': 'pcfx',
  'pce': 'pce',
  'pcecd': 'pcd',
  'psp': 'psp',
  'psx': 'psx',
  'saturn': 'sat',
  'segacd': 'scd',
  'segagg': 'gg',
  'segamd': 'gen',
  'segams': 'sms',
  'sega32x': '32x',
  'snes': 'snes',
  'vb': 'nvb',
  'wii': 'wii',
  'wonderswan': 'ws',
  'wonderswancolor': 'wsc',
  'ws': 'ws',
  'wsc': 'wsc',
};

function getGameHackingSystemCode(systemId) {
  return GAMEHACKING_SYSTEM_CODES[String(systemId || '').trim().toLowerCase()] || null;
}

let activeIndexUpdate = null;

function getCheatRoot(configDir) {
  return path.join(configDir, REMOTE_CHEAT_DIR);
}

function getStatusPath(configDir) {
  return path.join(getCheatRoot(configDir), STATUS_FILE);
}

function getIndexPath(configDir) {
  return path.join(getCheatRoot(configDir), INDEX_FILE);
}

function getFilesCacheDir(configDir) {
  return path.join(getCheatRoot(configDir), FILE_CACHE_DIR);
}

function getCustomCheatsPath(configDir) {
  return path.join(getCheatRoot(configDir), CUSTOM_FILE);
}

function ensureCheatDirectories(configDir) {
  fs.mkdirSync(getFilesCacheDir(configDir), { recursive: true });
}

function readJsonSafe(filePath, fallback) {
  try {
    if (!fs.existsSync(filePath)) return fallback;
    return JSON.parse(fs.readFileSync(filePath, 'utf8'));
  } catch {
    return fallback;
  }
}

function writeJson(filePath, value) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, JSON.stringify(value, null, 2));
}

function dedupeStrings(values = []) {
  const seen = new Set();
  const next = [];
  for (const value of values) {
    const trimmed = String(value || '').trim();
    if (!trimmed || seen.has(trimmed)) continue;
    seen.add(trimmed);
    next.push(trimmed);
  }
  return next;
}

function safeDecodeURIComponent(value = '') {
  try {
    return decodeURIComponent(String(value || ''));
  } catch {
    return String(value || '');
  }
}

function moveLeadingArticle(value = '') {
  return String(value || '')
    .replace(/,\s*the$/i, ' the')
    .replace(/,\s*a$/i, ' a')
    .replace(/,\s*an$/i, ' an')
    .replace(/^(.+)\s+(the|a|an)$/i, '$2 $1');
}

function normalizeMatchText(value = '', { stripDecorations = false } = {}) {
  let next = safeDecodeURIComponent(String(value || ''))
    .replace(/\.cht$/i, '')
    .replace(/_/g, ' ')
    .replace(/&/g, ' and ');
  next = moveLeadingArticle(next);
  if (stripDecorations) {
    next = next
      .replace(/\([^)]*\)/g, ' ')
      .replace(/\[[^\]]*]/g, ' ')
      .replace(/\{[^}]*}/g, ' ');
  }
  return next
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function createFileEntry(name) {
  const displayName = safeDecodeURIComponent(String(name || '').replace(/\.cht$/i, ''));
  return {
    name,
    displayName,
    key: normalizeMatchText(displayName),
    baseKey: normalizeMatchText(displayName, { stripDecorations: true }),
  };
}

function loadCuratedCheatCatalog() {
  const parsed = readJsonSafe(CURATED_CHEAT_CATALOG_PATH, null);
  if (!parsed || typeof parsed !== 'object') {
    return {
      version: 1,
      games: [],
    };
  }
  return {
    version: Number.isFinite(Number(parsed.version)) ? Number(parsed.version) : 1,
    games: Array.isArray(parsed.games) ? parsed.games : [],
  };
}

function getDefaultStatus() {
  return {
    ready: false,
    source: 'libretro',
    sourceRepo: 'libretro/libretro-database',
    lastUpdatedAt: '',
    folderCount: 0,
    fileCount: 0,
    cachedFileCount: 0,
    error: '',
  };
}

function loadCustomCheatStore(configDir) {
  const parsed = readJsonSafe(getCustomCheatsPath(configDir), null);
  if (!parsed || typeof parsed !== 'object') {
    return {
      version: 2,
      games: {},
      hiddenCheatIds: {},
    };
  }
  return {
    ...parsed,
    version: 2,
    games: parsed.games && typeof parsed.games === 'object' ? parsed.games : {},
    hiddenCheatIds: parsed.hiddenCheatIds && typeof parsed.hiddenCheatIds === 'object'
      ? parsed.hiddenCheatIds
      : {},
  };
}

function saveCustomCheatStore(configDir, value) {
  writeJson(getCustomCheatsPath(configDir), value);
}

function getRemoteCheatCatalogStatus(configDir) {
  const status = readJsonSafe(getStatusPath(configDir), null);
  if (!status) return getDefaultStatus();
  const cacheDir = getFilesCacheDir(configDir);
  const cachedFileCount = fs.existsSync(cacheDir)
    ? fs.readdirSync(cacheDir).filter((entry) => entry.endsWith('.json')).length
    : 0;
  return {
    ...getDefaultStatus(),
    ...status,
    cachedFileCount,
  };
}

function loadRemoteCheatIndex(configDir) {
  return readJsonSafe(getIndexPath(configDir), null);
}

function httpsRequest(url, { headers = {}, responseType = 'text' } = {}) {
  return new Promise((resolve, reject) => {
    const request = https.get(url, {
      headers: {
        'User-Agent': 'EmuHubRemoteCheats/1.0',
        Accept: responseType === 'json' ? 'application/vnd.github+json' : 'text/plain',
        ...headers,
      },
    }, (response) => {
      const chunks = [];
      response.on('data', (chunk) => chunks.push(chunk));
      response.on('end', () => {
        const body = Buffer.concat(chunks).toString('utf8');
        if ((response.statusCode || 500) < 200 || (response.statusCode || 500) >= 300) {
          reject(new Error(`Request failed (${response.statusCode || 500}) for ${url}`));
          return;
        }
        if (responseType === 'json') {
          try {
            resolve(JSON.parse(body));
          } catch (error) {
            reject(error);
          }
          return;
        }
        resolve(body);
      });
    });
    request.on('error', reject);
  });
}

async function fetchJson(url) {
  return httpsRequest(url, { responseType: 'json' });
}

async function fetchText(url) {
  return httpsRequest(url, { responseType: 'text' });
}

function parseGitHubTreeItemsFromHtml(html = '') {
  const raw = String(html || '');
  const embeddedMatch = raw.match(/<script type="application\/json" data-target="react-app\.embeddedData">([\s\S]*?)<\/script>/i);
  if (!embeddedMatch) return [];
  const payload = JSON.parse(embeddedMatch[1]);
  const items = payload?.payload?.codeViewTreeRoute?.tree?.items;
  return Array.isArray(items)
    ? items
      .map((entry) => ({
        name: String(entry?.name || '').trim(),
        path: String(entry?.path || '').trim(),
        type: entry?.contentType === 'directory' ? 'dir' : entry?.contentType === 'file' ? 'file' : '',
      }))
      .filter((entry) => entry.name && entry.type)
    : [];
}

async function fetchLibretroTreeItems(pathSuffix = '') {
  const trimmedSuffix = String(pathSuffix || '').trim().replace(/^\/+|\/+$/g, '');
  const apiUrl = trimmedSuffix
    ? `${LIBRETRO_CHT_ROOT_API}/${trimmedSuffix.split('/').map(encodeURIComponent).join('/')}`
    : LIBRETRO_CHT_ROOT_API;
  try {
    const apiItems = await fetchJson(apiUrl);
    if (Array.isArray(apiItems) && apiItems.length > 0) {
      return apiItems.map((entry) => ({
        name: String(entry?.name || '').trim(),
        path: String(entry?.path || '').trim(),
        type: entry?.type === 'dir' ? 'dir' : entry?.type === 'file' ? 'file' : '',
        url: String(entry?.url || '').trim(),
      })).filter((entry) => entry.name && entry.type);
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error || '');
    if (!/Request failed \(403\)/i.test(message)) {
      throw error;
    }
  }
  const htmlUrl = trimmedSuffix
    ? `${LIBRETRO_CHT_HTML_ROOT}/${trimmedSuffix.split('/').map(encodeURIComponent).join('/')}`
    : LIBRETRO_CHT_HTML_ROOT;
  const html = await fetchText(htmlUrl);
  return parseGitHubTreeItemsFromHtml(html);
}

async function updateRemoteCheatCatalog(configDir) {
  if (activeIndexUpdate) return activeIndexUpdate;
  activeIndexUpdate = (async () => {
    ensureCheatDirectories(configDir);
    const startedAt = new Date().toISOString();
    writeJson(getStatusPath(configDir), {
      ...getRemoteCheatCatalogStatus(configDir),
      error: '',
    });
    const rootItems = await fetchLibretroTreeItems();
    const folders = Array.isArray(rootItems) ? rootItems.filter((entry) => entry?.type === 'dir') : [];
    const index = {
      version: INDEX_VERSION,
      source: 'libretro',
      sourceRepo: 'libretro/libretro-database',
      generatedAt: startedAt,
      folders: {},
    };
    let fileCount = 0;
    for (const folder of folders) {
      const children = await fetchLibretroTreeItems(folder.name);
      const files = Array.isArray(children)
        ? children
          .filter((entry) => entry?.type === 'file' && /\.cht$/i.test(String(entry.name || '')))
          .map((entry) => createFileEntry(entry.name))
          .sort((left, right) => left.displayName.localeCompare(right.displayName))
        : [];
      fileCount += files.length;
      index.folders[folder.name] = { files };
    }
    writeJson(getIndexPath(configDir), index);
    const status = {
      ready: true,
      source: index.source,
      sourceRepo: index.sourceRepo,
      lastUpdatedAt: startedAt,
      folderCount: Object.keys(index.folders).length,
      fileCount,
      cachedFileCount: getRemoteCheatCatalogStatus(configDir).cachedFileCount,
      error: '',
    };
    writeJson(getStatusPath(configDir), status);
    return status;
  })();
  try {
    return await activeIndexUpdate;
  } catch (error) {
    const status = {
      ...getRemoteCheatCatalogStatus(configDir),
      ready: false,
      error: error instanceof Error ? error.message : String(error || 'Failed to update cheat catalog'),
    };
    writeJson(getStatusPath(configDir), status);
    throw error;
  } finally {
    activeIndexUpdate = null;
  }
}

function buildFolderCandidates(index, systemId) {
  const folders = index?.folders && typeof index.folders === 'object' ? index.folders : {};
  const folderNames = Object.keys(folders);
  const aliases = SYSTEM_FOLDER_ALIASES[String(systemId || '').trim().toLowerCase()] || [];
  const exactMatches = aliases.filter((entry) => folders[entry]);
  if (exactMatches.length > 0) return exactMatches;
  const normalizedSystem = normalizeMatchText(systemId, { stripDecorations: true });
  return folderNames.filter((folderName) => {
    const folderKey = normalizeMatchText(folderName, { stripDecorations: true });
    return folderKey.includes(normalizedSystem) || normalizedSystem.includes(folderKey);
  });
}

function scoreCandidate(variant, fileEntry) {
  if (!variant?.baseKey || !fileEntry?.baseKey) return 0;
  if (variant.baseKey === fileEntry.baseKey) return 100;
  if (variant.fullKey && variant.fullKey === fileEntry.key) return 96;
  if (fileEntry.baseKey.startsWith(`${variant.baseKey} `)) return 92;
  if (variant.baseKey.startsWith(`${fileEntry.baseKey} `)) return 88;
  if (variant.fullKey && fileEntry.key.includes(variant.fullKey) && variant.fullKey.length >= 5) return 76;
  if (fileEntry.baseKey.includes(variant.baseKey) && variant.baseKey.length >= 5) return 72;
  if (variant.baseKey.includes(fileEntry.baseKey) && fileEntry.baseKey.length >= 5) return 68;
  return 0;
}

function scoreCuratedCandidate(variant, candidateKey) {
  if (!variant?.baseKey || !candidateKey?.baseKey) return 0;
  if (variant.baseKey === candidateKey.baseKey) return 100;
  if (variant.fullKey && variant.fullKey === candidateKey.fullKey) return 96;
  if (candidateKey.baseKey.startsWith(`${variant.baseKey} `)) return 92;
  if (variant.baseKey.startsWith(`${candidateKey.baseKey} `)) return 88;
  if (variant.fullKey && candidateKey.fullKey.includes(variant.fullKey) && variant.fullKey.length >= 5) return 76;
  if (candidateKey.baseKey.includes(variant.baseKey) && variant.baseKey.length >= 5) return 72;
  if (variant.baseKey.includes(candidateKey.baseKey) && candidateKey.baseKey.length >= 5) return 68;
  return 0;
}

function normalizeCuratedCheatEntry(entry = {}, index = 0, game = {}) {
  const title = String(entry.title || '').trim().slice(0, 160);
  const code = String(entry.code || '').trim().slice(0, 4096);
  const detail = String(entry.detail || entry.notes || code).trim().slice(0, 4096);
  if (!title || !code) return null;
  const source = String(entry.source || game.source || 'curated').trim() || 'curated';
  return {
    id: String(entry.id || `curated-${String(game.id || game.slug || game.title || 'game').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'game'}-${index + 1}`),
    title,
    detail,
    code,
    enabled: false,
    source,
    deletable: game.administratorDeletable === true,
  };
}

function isUsableCheatEntry(entry) {
  const title = String(entry?.title || '').trim();
  const code = String(entry?.code || '').trim();
  if (!title || !code) return false;
  if (title.includes('??') || code.includes('??')) return false;
  return true;
}

function findCuratedCheatMatch(game) {
  const curated = loadCuratedCheatCatalog();
  const requestedSystem = String(game?.systemId || '').trim().toLowerCase();
  const rawVariants = dedupeStrings([game?.title, game?.slug, game?.gameKey]);
  const variants = rawVariants.map((entry) => ({
    label: entry,
    fullKey: normalizeMatchText(entry),
    baseKey: normalizeMatchText(entry, { stripDecorations: true }),
  }));
  let best = null;
  for (const entry of curated.games) {
    if (!entry || typeof entry !== 'object') continue;
    const entrySystem = String(entry.systemId || '').trim().toLowerCase();
    if (!entrySystem || entrySystem !== requestedSystem) continue;
    const candidateLabels = dedupeStrings([
      entry.title,
      entry.slug,
      ...(Array.isArray(entry.variants) ? entry.variants : []),
    ]);
    const candidateKeys = candidateLabels.map((label) => ({
      label,
      fullKey: normalizeMatchText(label),
      baseKey: normalizeMatchText(label, { stripDecorations: true }),
    }));
    for (const variant of variants) {
      for (const candidateKey of candidateKeys) {
        const score = scoreCuratedCandidate(variant, candidateKey);
        if (!best || score > best.score) {
          best = {
            entry,
            score,
            matchedVariant: variant.label,
          };
        }
      }
    }
  }
  if (!best || best.score < 68) return null;
  const cheats = (Array.isArray(best.entry.cheats) ? best.entry.cheats : [])
    .map((entry, index) => normalizeCuratedCheatEntry(entry, index, best.entry))
    .filter((entry) => isUsableCheatEntry(entry));
  return {
    match: {
      folderName: 'EmuHub Curated',
      fileName: String(best.entry.slug || best.entry.id || best.entry.title || 'curated').trim() || 'curated',
      title: String(best.entry.title || '').trim() || String(best.entry.slug || 'Curated Cheats'),
      matchedVariant: best.matchedVariant,
    },
    cheats,
  };
}

function findBestCheatFile(index, { systemId, title, slug, gameKey }) {
  const folders = index?.folders && typeof index.folders === 'object' ? index.folders : {};
  const folderCandidates = buildFolderCandidates(index, systemId);
  if (folderCandidates.length === 0) return null;
  const rawVariants = [title, slug, gameKey].map((entry) => String(entry || '').trim()).filter(Boolean);
  const variants = rawVariants.map((entry) => ({
    label: entry,
    fullKey: normalizeMatchText(entry),
    baseKey: normalizeMatchText(entry, { stripDecorations: true }),
  }));
  let best = null;
  for (const folderName of folderCandidates) {
    const files = Array.isArray(folders[folderName]?.files) ? folders[folderName].files : [];
    for (const fileEntry of files) {
      for (const variant of variants) {
        const score = scoreCandidate(variant, fileEntry);
        if (!best || score > best.score) {
          best = {
            folderName,
            fileEntry,
            score,
            matchedVariant: variant.label,
          };
        }
      }
    }
  }
  if (!best || best.score < 68) return null;
  return best;
}

function getCachedCheatFilePath(configDir, folderName, fileName) {
  const key = crypto.createHash('sha1').update(`${folderName}/${fileName}`).digest('hex');
  return path.join(getFilesCacheDir(configDir), `${key}.json`);
}

function parseQuotedValue(value = '') {
  const trimmed = String(value || '').trim();
  if (trimmed.startsWith('"') && trimmed.endsWith('"')) {
    return trimmed.slice(1, -1);
  }
  return trimmed;
}

function firstMeaningfulLetter(value = '') {
  const normalized = safeDecodeURIComponent(String(value || ''))
    .replace(/,\s*(the|a|an)$/i, '')
    .replace(/^(the|a|an)\s+/i, '')
    .trim();
  const match = normalized.match(/[a-z0-9]/i);
  if (!match) return '#';
  return /[0-9]/.test(match[0]) ? '#' : match[0].toLowerCase();
}

function titleCaseToken(value = '') {
  return String(value || '')
    .replace(/\s+/g, ' ')
    .trim();
}

function normalizeLooseArticleKey(value = '') {
  return normalizeMatchText(value, { stripDecorations: true })
    .replace(/^(the|a|an)\s+/i, '')
    .trim();
}

function scoreGameHackingResult(variant, title, version = '') {
  const titleKey = {
    fullKey: normalizeMatchText(title),
    baseKey: normalizeMatchText(title, { stripDecorations: true }),
    looseKey: normalizeLooseArticleKey(title),
  };
  const versionKey = {
    fullKey: normalizeMatchText(version),
    baseKey: normalizeMatchText(version, { stripDecorations: true }),
  };
  let score = scoreCuratedCandidate(variant, titleKey);
  // GameHacking and ROM libraries do not always agree on word boundaries
  // (for example, "Act Raiser" versus "ActRaiser"). Treat an otherwise
  // identical compact title as an exact match so the prefilled library title
  // still returns the provider's game entries.
  const compactVariantKey = String(variant?.baseKey || '').replace(/\s+/g, '');
  const compactTitleKey = String(titleKey.baseKey || '').replace(/\s+/g, '');
  if (!score && compactVariantKey && compactVariantKey === compactTitleKey) {
    score = 100;
  }
  const variantLooseKey = normalizeLooseArticleKey(variant.label);
  if (!score && variantLooseKey && titleKey.looseKey) {
    if (variantLooseKey === titleKey.looseKey) score = 100;
    else if (variantLooseKey.startsWith(`${titleKey.looseKey} `)) score = 88;
    else if (titleKey.looseKey.startsWith(`${variantLooseKey} `)) score = 92;
    else if (titleKey.looseKey.includes(variantLooseKey) && variantLooseKey.length >= 5) score = 76;
    else if (variantLooseKey.includes(titleKey.looseKey) && titleKey.looseKey.length >= 5) score = 72;
  }
  if (versionKey.baseKey) {
    if (variant.fullKey && versionKey.fullKey.includes(variant.fullKey)) score += 10;
    if (variant.baseKey && versionKey.baseKey.includes(variant.baseKey)) score += 8;
  }
  return score;
}

function normalizeGameHackingMarkdown(text = '') {
  return String(text || '')
    .replace(/\r/g, '')
    .replace(/\u00a0/g, ' ')
    .replace(/\t/g, '  ');
}

function parseGameHackingIndex(text = '') {
  const lines = normalizeGameHackingMarkdown(text).split('\n');
  const entries = [];
  let currentTitle = '';
  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line.startsWith('|') || line.includes('| --- |')) continue;
    const titleMatch = line.match(/^\|\s*([^|\[][^|]*?)\s*\|$/);
    if (titleMatch) {
      const candidateTitle = titleCaseToken(titleMatch[1]);
      if (candidateTitle && candidateTitle.toLowerCase() !== 'version') {
        currentTitle = candidateTitle;
      }
      continue;
    }
    const versionMatch = line.match(/^\|\s*\[(.*?)\]\((https?:\/\/gamehacking\.org\/game\/(\d+)(?:\?[^)]*)?)\)\s*\|\s*([^|]*)\|\s*([^|]*)\|\s*([^|]*)\|\s*([^|]*)\|$/i);
    if (!versionMatch || !currentTitle) continue;
    entries.push({
      id: `gamehacking-${versionMatch[3]}`,
      provider: 'gamehacking',
      gameId: versionMatch[3],
      title: currentTitle,
      version: titleCaseToken(versionMatch[1]),
      url: versionMatch[2].trim(),
      serial: titleCaseToken(versionMatch[4]),
      size: titleCaseToken(versionMatch[5]),
      crc32: titleCaseToken(versionMatch[6]),
      codeCount: Number.parseInt(String(versionMatch[7] || '').replace(/[^0-9]/g, ''), 10) || 0,
    });
  }
  return entries;
}

function isLikelyGameHackingCodeLine(value = '') {
  const trimmed = String(value || '').trim();
  if (!trimmed || trimmed.length < 3 || trimmed.length > 160) return false;
  if (trimmed.includes('http://') || trimmed.includes('https://')) return false;
  if (/^[\[\]*#]/.test(trimmed)) return false;
  if (/^[A-Z0-9?]{4,}(?:[ :\-][A-Z0-9?]{2,})*$/.test(trimmed)) return true;
  if (/^[A-Z0-9?]{2,}:[A-Z0-9?]{2,}(?:[ :\-][A-Z0-9?]{2,})*$/.test(trimmed)) return true;
  return false;
}

function sanitizeGameHackingCheatTitle(value = '') {
  return String(value || '')
    .replace(/^Info\/Note\s*-\s*\[x\]\s*/i, '')
    .replace(/^\[x\]\s*/i, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function parseGameHackingCheatPage(gameId, text = '') {
  const lines = normalizeGameHackingMarkdown(text).split('\n');
  const titleLine = lines.find((line) => line.startsWith('Title:')) || '';
  const pageTitle = titleLine
    .replace(/^Title:\s*/i, '')
    .replace(/^GameHacking\.org\s*\|\s*/i, '')
    .trim();
  const gameTitleLine = lines.find((line) => /^\[[^\]]+\]\(http:\/\/gamehacking\.org\/system\//i.test(line.trim()));
  const systemName = gameTitleLine
    ? gameTitleLine.replace(/^\[([^\]]+)\]\(.*$/, '$1').trim()
    : '';
  const cheats = [];
  let index = 0;
  let lineIndex = 0;

  while (lineIndex < lines.length) {
    const rawLine = lines[lineIndex];
    const line = rawLine.trim();
    const headerMatch = line.match(/^(.*?)\s+by\s+\[([^\]]+)\]\(https?:\/\/gamehacking\.org\/hackers\/[^)]+\)\s*$/i);
    if (!headerMatch) {
      lineIndex += 1;
      continue;
    }
    const baseTitle = sanitizeGameHackingCheatTitle(headerMatch[1]);
    const author = titleCaseToken(headerMatch[2]);
    lineIndex += 1;

    while (lineIndex < lines.length) {
      let device = '';
      while (lineIndex < lines.length) {
        const peek = lines[lineIndex].trim();
        if (!peek) {
          lineIndex += 1;
          continue;
        }
        if (peek.match(/^(.*?)\s+by\s+\[/i)) break;
        if (peek.startsWith('#### ') || peek.startsWith('[](')) break;
        if (isLikelyGameHackingCodeLine(peek)) {
          device = '';
          break;
        }
        device = peek;
        lineIndex += 1;
        break;
      }

      const codeLines = [];
      while (lineIndex < lines.length) {
        const peek = lines[lineIndex].trim();
        if (!peek) {
          lineIndex += 1;
          if (codeLines.length > 0) break;
          continue;
        }
        if (peek.match(/^(.*?)\s+by\s+\[/i) || peek.startsWith('#### ') || peek.startsWith('[](')) break;
        if (isLikelyGameHackingCodeLine(peek)) {
          codeLines.push(peek);
          lineIndex += 1;
          continue;
        }
        if (!codeLines.length && !device) {
          device = peek;
          lineIndex += 1;
          continue;
        }
        break;
      }

      if (codeLines.length > 0) {
        const deviceLabel = titleCaseToken(device);
        const title = deviceLabel ? `${baseTitle} [${deviceLabel}]` : baseTitle;
        const code = codeLines.join('\n').trim();
        if (title && code && !title.includes('??') && !code.includes('??')) {
          index += 1;
          const detailParts = ['GameHacking'];
          if (deviceLabel) detailParts.push(deviceLabel);
          if (author) detailParts.push(`by ${author}`);
          if (systemName) detailParts.push(systemName);
          cheats.push({
            id: `gamehacking-${gameId}-${index}`,
            title,
            detail: detailParts.join(' • '),
            code,
            enabled: false,
            source: 'gamehacking',
          });
        }
      }

      const nextLine = lines[lineIndex]?.trim() || '';
      if (!nextLine || nextLine.match(/^(.*?)\s+by\s+\[/i) || nextLine.startsWith('#### ') || nextLine.startsWith('[](')) {
        break;
      }
    }
  }

  return {
    provider: 'gamehacking',
    game: {
      id: `gamehacking-${gameId}`,
      provider: 'gamehacking',
      gameId: String(gameId || ''),
      title: pageTitle,
      version: '',
      url: `https://gamehacking.org/game/${gameId}`,
      serial: '',
      size: '',
      crc32: '',
      codeCount: cheats.length,
    },
    cheats,
  };
}

async function searchGameHackingCheatGames(game) {
  const systemId = String(game?.systemId || '').trim().toLowerCase();
  const systemCode = getGameHackingSystemCode(systemId);
  if (!systemCode) {
    return {
      provider: 'gamehacking',
      query: String(game?.title || game?.gameKey || game?.slug || '').trim(),
      supported: false,
      results: [],
    };
  }

  const rawVariants = dedupeStrings([game?.title, game?.gameKey, game?.slug]);
  const variants = rawVariants.map((entry) => ({
    label: entry,
    fullKey: normalizeMatchText(entry),
    baseKey: normalizeMatchText(entry, { stripDecorations: true }),
  }));
  const leadLetter = firstMeaningfulLetter(rawVariants[0] || '');
  const encodedLetter = leadLetter === '#' ? '%23' : encodeURIComponent(leadLetter);
  const pageBase = `${GAMEHACKING_MIRROR_ROOT}/system/${systemCode}/${encodedLetter}`;
  const resultsById = new Map();
  let emptyPageCount = 0;

  for (let pageIndex = 0; pageIndex < EXTERNAL_SEARCH_PAGE_LIMIT; pageIndex += 1) {
    const pagePath = pageIndex == 0 ? pageBase : `${pageBase}/${pageIndex}`;
    let markdown = '';
    try {
      markdown = await fetchText(pagePath);
    } catch {
      break;
    }
    const entries = parseGameHackingIndex(markdown);
    if (!entries.length) {
      emptyPageCount += 1;
      if (emptyPageCount >= 2) break;
      continue;
    }
    emptyPageCount = 0;
    for (const entry of entries) {
      const score = variants.reduce((best, variant) => Math.max(best, scoreGameHackingResult(variant, entry.title, entry.version)), 0);
      if (score < 68) continue;
      const existing = resultsById.get(entry.gameId);
      const nextEntry = {
        ...entry,
        matchedVariant: variants.find((variant) => scoreGameHackingResult(variant, entry.title, entry.version) === score)?.label || rawVariants[0] || '',
        score,
      };
      if (!existing || nextEntry.score > existing.score) {
        resultsById.set(entry.gameId, nextEntry);
      }
    }
  }

  return {
    provider: 'gamehacking',
    query: String(rawVariants[0] || '').trim(),
    supported: true,
    results: Array.from(resultsById.values())
      .sort((left, right) => right.score - left.score || right.codeCount - left.codeCount || left.title.localeCompare(right.title))
      .slice(0, 24),
  };
}

async function fetchGameHackingCheatsForGameId(gameId) {
  const normalizedGameId = String(gameId || '').replace(/[^0-9]/g, '');
  if (!normalizedGameId) {
    throw new Error('External cheat game id is required');
  }
  const markdown = await fetchText(`${GAMEHACKING_MIRROR_ROOT}/game/${normalizedGameId}`);
  return parseGameHackingCheatPage(normalizedGameId, markdown);
}

function parseLibretroCheatFile(text = '') {
  const cheatsByIndex = new Map();
  const lines = String(text || '').split(/\r?\n/);
  for (const line of lines) {
    const match = line.match(/^cheat(\d+)_(desc|code|enable)\s*=\s*(.+)$/i);
    if (!match) continue;
    const index = Number.parseInt(match[1], 10);
    const field = match[2].toLowerCase();
    const value = parseQuotedValue(match[3]);
    const current = cheatsByIndex.get(index) || {
      index,
      id: `libretro-${index}`,
      title: `Cheat ${index + 1}`,
      detail: '',
      code: '',
      enabled: false,
      source: 'libretro',
    };
    if (field === 'desc') current.title = value || current.title;
    if (field === 'code') {
      current.code = value;
      current.detail = value;
    }
    if (field === 'enable') current.enabled = /^true$/i.test(value);
    cheatsByIndex.set(index, current);
  }
  return Array.from(cheatsByIndex.values())
    .filter((entry) => isUsableCheatEntry(entry))
    .sort((left, right) => left.index - right.index);
}

async function fetchRemoteCheatsForGame(configDir, game, options = {}) {
  ensureCheatDirectories(configDir);
  let index = loadRemoteCheatIndex(configDir);
  if (!index && options.bootstrapCatalog !== false) {
    await updateRemoteCheatCatalog(configDir);
    index = loadRemoteCheatIndex(configDir);
  }
  const customStore = loadCustomCheatStore(configDir);
  const customKey = `${String(game.systemId || '').trim()}:${String(game.gameKey || '').trim()}`;
  const customCheats = (Array.isArray(customStore.games[customKey]) ? customStore.games[customKey] : [])
    .filter((entry) => isUsableCheatEntry(entry))
    .map((entry) => ({ ...entry, deletable: true }));
  const curated = findCuratedCheatMatch(game);
  const hiddenCheatIds = new Set(
    Array.isArray(customStore.hiddenCheatIds[customKey])
      ? customStore.hiddenCheatIds[customKey].map((entry) => String(entry || '').trim()).filter(Boolean)
      : [],
  );
  const visibleCuratedCheats = (curated?.cheats || [])
    .filter((entry) => !hiddenCheatIds.has(String(entry?.id || '')));
  if (!index) {
    return {
      status: getRemoteCheatCatalogStatus(configDir),
      match: curated?.match || null,
      cheats: [...visibleCuratedCheats, ...customCheats],
    };
  }
  const match = findBestCheatFile(index, game);
  if (!match) {
    return {
      status: getRemoteCheatCatalogStatus(configDir),
      match: curated?.match || null,
      cheats: [...visibleCuratedCheats, ...customCheats],
    };
  }
  const cachePath = getCachedCheatFilePath(configDir, match.folderName, match.fileEntry.name);
  const cached = readJsonSafe(cachePath, null);
  if (cached?.cheats) {
    return {
      status: getRemoteCheatCatalogStatus(configDir),
      match: {
        folderName: match.folderName,
        fileName: match.fileEntry.name,
        title: match.fileEntry.displayName,
        matchedVariant: match.matchedVariant,
      },
      cheats: [...cached.cheats, ...customCheats],
    };
  }
  const rawUrl = `${LIBRETRO_CHT_RAW_ROOT}/${encodeURIComponent(match.folderName)}/${encodeURIComponent(match.fileEntry.name)}`;
  const text = await fetchText(rawUrl);
  const cheats = parseLibretroCheatFile(text);
  writeJson(cachePath, {
    fetchedAt: new Date().toISOString(),
    folderName: match.folderName,
    fileName: match.fileEntry.name,
    cheats,
  });
  return {
    status: getRemoteCheatCatalogStatus(configDir),
    match: {
      folderName: match.folderName,
      fileName: match.fileEntry.name,
      title: match.fileEntry.displayName,
      matchedVariant: match.matchedVariant,
    },
    cheats: [...cheats, ...customCheats],
  };
}

function addRemoteCheatForGame(configDir, game, cheat) {
  ensureCheatDirectories(configDir);
  const store = loadCustomCheatStore(configDir);
  const customKey = `${String(game.systemId || '').trim()}:${String(game.gameKey || '').trim()}`;
  const existing = Array.isArray(store.games[customKey]) ? store.games[customKey] : [];
  const title = String(cheat.title || '').trim().slice(0, 160);
  const code = String(cheat.code || '').trim().slice(0, 4096);
  const detail = String(cheat.detail || '').trim().slice(0, 4096);
  const source = String(cheat.source || 'custom').trim().slice(0, 64) || 'custom';
  if (!title || !code) {
    throw new Error('Cheat title and code are required');
  }
  if (title.includes('??') || code.includes('??')) {
    throw new Error('Cheat placeholders must be resolved before import');
  }
  const nextEntry = {
    id: `custom-${crypto.randomUUID()}`,
    title,
    detail: detail || code,
    code,
    enabled: false,
    source,
    createdAt: new Date().toISOString(),
  };
  store.games[customKey] = [nextEntry, ...existing].slice(0, 200);
  saveCustomCheatStore(configDir, store);
  return nextEntry;
}

function deleteRemoteCheatForGame(configDir, game, cheatId) {
  ensureCheatDirectories(configDir);
  const id = String(cheatId || '').trim();
  if (!id.startsWith('custom-') && !id.startsWith('curated-')) {
    throw new Error('Only administrator-added or legacy GameHacking cheats can be deleted');
  }
  const store = loadCustomCheatStore(configDir);
  const customKey = `${String(game.systemId || '').trim()}:${String(game.gameKey || '').trim()}`;
  const existing = Array.isArray(store.games[customKey]) ? store.games[customKey] : [];
  const index = existing.findIndex((entry) => String(entry?.id || '') === id);
  if (index >= 0) {
    const [removed] = existing.splice(index, 1);
    if (existing.length > 0) {
      store.games[customKey] = existing;
    } else {
      delete store.games[customKey];
    }
    saveCustomCheatStore(configDir, store);
    return removed;
  }

  const curated = findCuratedCheatMatch(game);
  const legacyEntry = (curated?.cheats || []).find((entry) => entry.id === id && entry.deletable === true);
  if (!legacyEntry) return null;
  const hiddenIds = Array.isArray(store.hiddenCheatIds[customKey])
    ? store.hiddenCheatIds[customKey].map((entry) => String(entry || '').trim()).filter(Boolean)
    : [];
  if (hiddenIds.includes(id)) return null;
  store.hiddenCheatIds[customKey] = [...hiddenIds, id];
  saveCustomCheatStore(configDir, store);
  return legacyEntry;
}

module.exports = {
  getRemoteCheatCatalogStatus,
  updateRemoteCheatCatalog,
  fetchRemoteCheatsForGame,
  addRemoteCheatForGame,
  deleteRemoteCheatForGame,
  searchGameHackingCheatGames,
  fetchGameHackingCheatsForGameId,
  __test: {
    scoreGameHackingResult,
    buildFolderCandidates,
    getGameHackingSystemCode,
  },
};
