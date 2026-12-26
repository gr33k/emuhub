const crypto = require('crypto');
const express = require('express');
const fs = require('fs');
const path = require('path');

const STORE_VERSION = 1;
const PAIRING_TTL_MS = 10 * 60 * 1000;
const COMMAND_TTL_MS = 2 * 60 * 1000;
const COMMAND_REDELIVERY_MS = 12 * 1000;
const REQUEST_TTL_MS = 24 * 60 * 60 * 1000;

const SYSTEM_ALIASES = Object.freeze({
  nes: [
    'nes',
    'nintendo',
    'original nintendo',
    'nintendo 8 bit',
    '8 bit nintendo',
    'nintendo entertainment system',
    'family computer',
    'famicom',
    'fc',
  ],
  snes: [
    'snes',
    'super nes',
    'super nintendo',
    'super nintendo entertainment system',
    'super famicom',
    'sfc',
  ],
  n64: ['n64', 'nintendo 64', 'nintendo sixty four'],
  gb: ['gb', 'game boy', 'original game boy', 'dmg'],
  gbc: ['gbc', 'game boy color', 'gameboy color', 'game boy colour', 'gameboy colour'],
  gba: ['gba', 'game boy advance', 'gameboy advance'],
  nds: ['nds', 'ds', 'nintendo ds'],
  vb: ['vb', 'virtual boy', 'nintendo virtual boy'],
  pokemini: ['pokemon mini', 'poke mini'],
  gamecube: ['gamecube', 'game cube', 'nintendo gamecube', 'nintendo game cube', 'gcn'],
  wii: ['wii', 'nintendo wii'],
  segaMD: ['genesis', 'sega genesis', 'mega drive', 'megadrive', 'sega mega drive', 'md'],
  segaMS: ['master system', 'sega master system', 'sms'],
  segaGG: ['game gear', 'sega game gear', 'gg'],
  segaCD: ['sega cd', 'mega cd', 'megacd', 'sega mega cd'],
  sega32x: ['32x', 'sega 32x', 'sega thirty two x'],
  segaSaturn: ['saturn', 'sega saturn'],
  dreamcast: ['dreamcast', 'sega dreamcast', 'dc'],
  segaSG: ['sg 1000', 'sg1000', 'sega sg 1000'],
  psx: ['playstation', 'play station', 'playstation 1', 'play station 1', 'ps1', 'ps one', 'psx'],
  psp: ['psp', 'playstation portable', 'play station portable'],
  atari2600: ['atari', 'atari 2600', 'atari twenty six hundred', 'vcs', 'atari vcs'],
  atari5200: ['atari 5200', 'atari fifty two hundred'],
  atari7800: ['atari 7800', 'atari seventy eight hundred'],
  lynx: ['lynx', 'atari lynx'],
  jaguar: ['jaguar', 'atari jaguar'],
  pce: ['pc engine', 'pcengine', 'turbografx', 'turbografx 16', 'turbo grafx', 'turbo grafx 16'],
  pcecd: ['pc engine cd', 'turbografx cd', 'turbo grafx cd', 'turbo duo'],
  pcfx: ['pc fx', 'pc-fx'],
  neogeoaes: ['neo geo', 'neogeo', 'aes', 'neo geo aes'],
  neocd: ['neo geo cd', 'neogeo cd'],
  ngp: ['neo geo pocket', 'neogeo pocket', 'ngp', 'neo geo pocket color', 'ngpc'],
  arcade: ['arcade', 'mame', 'coin op', 'coin operated'],
  dos: ['dos', 'ms dos', 'ms-dos', 'dos pc', 'ibm pc', 'pc dos'],
  scummvm: ['scummvm', 'scumm vm', 'adventure games', 'point and click'],
  c64: ['c64', 'commodore 64', 'commodore sixty four'],
  amiga: ['amiga', 'commodore amiga'],
  msx: ['msx', 'msx 1', 'msx one'],
  msx2: ['msx 2', 'msx two'],
  zxspectrum: ['zx spectrum', 'spectrum', 'sinclair spectrum'],
  zx81: ['zx81', 'zx 81', 'sinclair zx81'],
  amstradcpc: ['amstrad', 'amstrad cpc', 'cpc'],
  colecovision: ['colecovision', 'coleco vision', 'coleco'],
  intv: ['intellivision', 'intelli vision'],
  vectrex: ['vectrex'],
  '3do': ['3do', '3 d o', 'three d o', 'panasonic 3do'],
  cdi: ['cd i', 'cdi', 'philips cd i', 'philips cdi'],
  odyssey2: ['odyssey 2', 'odyssey two', 'magnavox odyssey 2', 'videopac'],
  ws: ['wonder swan', 'wonderswan', 'wonder swan color', 'wonderswan color'],
  pc88: ['pc 88', 'pc eighty eight', 'nec pc 88'],
  pc98: ['pc 98', 'pc ninety eight', 'nec pc 98'],
  quake: ['quake'],
  quake2: ['quake 2', 'quake two'],
  doom: ['doom'],
  wolf3d: ['wolfenstein 3d', 'wolfenstein three d', 'wolf 3d'],
});

const SPOKEN_NUMBER_REPLACEMENTS = Object.freeze({
  one: '1',
  first: '1',
  two: '2',
  second: '2',
  ii: '2',
  three: '3',
  third: '3',
  iii: '3',
  four: '4',
  fourth: '4',
  iv: '4',
  five: '5',
  fifth: '5',
  v: '5',
  six: '6',
  sixth: '6',
  vi: '6',
  seven: '7',
  seventh: '7',
  vii: '7',
  eight: '8',
  eighth: '8',
  viii: '8',
  nine: '9',
  ninth: '9',
  ix: '9',
  ten: '10',
  tenth: '10',
  x: '10',
});

function normalizeVoiceText(value, { numbers = true } = {}) {
  let normalized = String(value || '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[&+]/g, ' and ')
    .replace(/[\u2018\u2019'`]/g, '')
    .replace(/\b(?:bros\.?|bro)\b/gi, ' brothers ')
    .replace(/\b(?:versus|vs\.?|v\.)\b/gi, ' versus ')
    .replace(/\bthe\s+original\b/gi, ' original ')
    .replace(/[^a-zA-Z0-9]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
  if (!numbers || !normalized) return normalized;
  normalized = normalized
    .split(' ')
    .map((token) => SPOKEN_NUMBER_REPLACEMENTS[token] || token)
    .join(' ');
  return normalized;
}

function parseVoiceLaunchQuery(value) {
  const normalized = normalizeVoiceText(value)
    .replace(/^(?:i\s+want\s+to\s+)?(?:play|start|launch|load)\s+/, '')
    .trim();
  if (!normalized) return { title: '', system: '' };

  const aliases = Object.values(SYSTEM_ALIASES)
    .flat()
    .map((alias) => normalizeVoiceText(alias))
    .filter(Boolean)
    .sort((left, right) => right.length - left.length);
  const separators = [' for ', ' on ', ' using ', ' from ', ' with '];

  for (const alias of aliases) {
    for (const separator of separators) {
      for (const article of ['', 'the ']) {
        const suffix = `${separator}${article}${alias}`;
        if (!normalized.endsWith(suffix)) continue;
        const title = normalized.slice(0, -suffix.length).trim();
        if (title) return { title, system: alias };
      }
    }
  }

  for (const alias of aliases) {
    const suffix = ` ${alias}`;
    if (!normalized.endsWith(suffix)) continue;
    const title = normalized.slice(0, -suffix.length).trim();
    if (title) return { title, system: alias };
  }
  return { title: normalized, system: '' };
}

function withoutLeadingArticle(value) {
  return String(value || '').replace(/^(?:the|a|an)\s+/, '');
}

function titleVariants(title, gameKey = '') {
  const rawTitle = String(title || '').trim();
  const withoutMetadata = rawTitle
    .replace(/\s*[\[(](?:usa|europe|japan|world|rev(?:ision)?[^\])]*|proto(?:type)?|beta|demo|unl|en|fr|de|es|it|ja)[^\])]*[\])]/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const variants = new Set([
    normalizeVoiceText(rawTitle),
    normalizeVoiceText(withoutMetadata),
    normalizeVoiceText(gameKey),
  ]);
  for (const variant of [...variants]) {
    if (variant) variants.add(withoutLeadingArticle(variant));
  }
  return [...variants].filter(Boolean);
}

function tokenSet(value) {
  return new Set(String(value || '').split(' ').filter(Boolean));
}

function diceCoefficient(left, right) {
  if (left === right) return 1;
  if (!left || !right) return 0;
  if (left.length < 2 || right.length < 2) return left === right ? 1 : 0;
  const pairs = new Map();
  for (let index = 0; index < left.length - 1; index += 1) {
    const pair = left.slice(index, index + 2);
    pairs.set(pair, (pairs.get(pair) || 0) + 1);
  }
  let overlap = 0;
  for (let index = 0; index < right.length - 1; index += 1) {
    const pair = right.slice(index, index + 2);
    const count = pairs.get(pair) || 0;
    if (count > 0) {
      overlap += 1;
      pairs.set(pair, count - 1);
    }
  }
  return (2 * overlap) / (left.length + right.length - 2);
}

function levenshteinDistance(left, right) {
  if (left === right) return 0;
  if (!left) return right.length;
  if (!right) return left.length;
  let previous = Array.from({ length: right.length + 1 }, (_, index) => index);
  for (let leftIndex = 1; leftIndex <= left.length; leftIndex += 1) {
    const current = [leftIndex];
    for (let rightIndex = 1; rightIndex <= right.length; rightIndex += 1) {
      const cost = left[leftIndex - 1] === right[rightIndex - 1] ? 0 : 1;
      current[rightIndex] = Math.min(
        current[rightIndex - 1] + 1,
        previous[rightIndex] + 1,
        previous[rightIndex - 1] + cost,
      );
    }
    previous = current;
  }
  return previous[right.length];
}

function similarity(left, right) {
  const longest = Math.max(left.length, right.length);
  return longest === 0 ? 1 : 1 - (levenshteinDistance(left, right) / longest);
}

function scoreTitleVariant(query, candidate) {
  if (query === candidate) return 1;
  if (!query || !candidate) return 0;

  const queryTokens = tokenSet(query);
  const candidateTokens = tokenSet(candidate);
  let overlap = 0;
  for (const token of queryTokens) {
    if (candidateTokens.has(token)) overlap += 1;
  }
  const queryCoverage = queryTokens.size ? overlap / queryTokens.size : 0;
  const candidateCoverage = candidateTokens.size ? overlap / candidateTokens.size : 0;
  const dice = diceCoefficient(query, candidate);
  const edit = similarity(query, candidate);
  let score = Math.max(
    (queryCoverage * 0.62) + (candidateCoverage * 0.23) + (dice * 0.15),
    (dice * 0.56) + (edit * 0.44),
  );

  if (candidate.startsWith(`${query} `)) score = Math.max(score, 0.9 - Math.min(0.12, (candidate.length - query.length) / 160));
  if (candidate.endsWith(` ${query}`)) score = Math.max(score, 0.89 - Math.min(0.12, (candidate.length - query.length) / 160));
  if (candidate.includes(` ${query} `)) score = Math.max(score, 0.86 - Math.min(0.12, (candidate.length - query.length) / 180));
  if (query.startsWith(`${candidate} `)) score = Math.max(score, 0.84 - Math.min(0.14, (query.length - candidate.length) / 160));
  return Math.max(0, Math.min(1, score));
}

function scoreVoiceTitle(query, entry) {
  const queryVariants = titleVariants(query);
  const candidateVariants = titleVariants(entry?.title, entry?.gameKey);
  let score = 0;
  let exact = false;
  for (const queryVariant of queryVariants) {
    for (const candidateVariant of candidateVariants) {
      if (queryVariant === candidateVariant) exact = true;
      score = Math.max(score, scoreTitleVariant(queryVariant, candidateVariant));
    }
  }
  const primaryQuery = queryVariants[0] || '';
  const primaryTitle = normalizeVoiceText(entry?.title);
  if (
    primaryQuery
    && !/\b\d+\b/.test(primaryQuery)
    && !/\b\d+\b/.test(primaryTitle)
    && primaryQuery.split(' ').every((token) => tokenSet(primaryTitle).has(token))
  ) {
    // Spoken franchise shorthand usually means the unnumbered original when
    // the same system also contains explicitly numbered sequels.
    score = Math.min(0.97, score + 0.055);
  }
  return { score, exact };
}

function buildSystemAliasIndex(searchIndex) {
  const systems = new Map();
  for (const entry of searchIndex || []) {
    const systemId = String(entry?.systemId || '').trim();
    if (!systemId) continue;
    if (!systems.has(systemId)) systems.set(systemId, new Set());
    const aliases = systems.get(systemId);
    aliases.add(normalizeVoiceText(systemId, { numbers: false }));
    aliases.add(normalizeVoiceText(entry.systemName, { numbers: false }));
    for (const alias of SYSTEM_ALIASES[systemId] || []) {
      aliases.add(normalizeVoiceText(alias, { numbers: false }));
    }
  }
  return systems;
}

function resolveSystemIds(searchIndex, spokenSystem) {
  const query = normalizeVoiceText(spokenSystem, { numbers: false });
  if (!query) return { status: 'all', ids: [] };
  const systems = buildSystemAliasIndex(searchIndex);
  const exact = [];
  for (const [systemId, aliases] of systems) {
    if (aliases.has(query)) exact.push(systemId);
  }
  if (exact.length) return { status: exact.length === 1 ? 'matched' : 'ambiguous', ids: exact };

  const ranked = [];
  for (const [systemId, aliases] of systems) {
    let score = 0;
    for (const alias of aliases) {
      score = Math.max(score, similarity(query, alias), diceCoefficient(query, alias));
    }
    ranked.push({ systemId, score });
  }
  ranked.sort((left, right) => right.score - left.score || left.systemId.localeCompare(right.systemId));
  if (!ranked.length || ranked[0].score < 0.76) return { status: 'not_found', ids: [] };
  const ids = ranked.filter((item) => item.score >= ranked[0].score - 0.035).map((item) => item.systemId);
  return { status: ids.length === 1 ? 'matched' : 'ambiguous', ids };
}

function summarizeCandidate(entry, score) {
  return {
    systemId: String(entry.systemId || ''),
    systemName: String(entry.systemName || entry.systemId || ''),
    gameKey: String(entry.gameKey || ''),
    title: String(entry.title || entry.gameKey || ''),
    score: Number(score.toFixed(4)),
  };
}

function resolveVoiceLaunch(searchIndex, { title = '', system = '' } = {}) {
  const query = normalizeVoiceText(title);
  if (!query) return { status: 'invalid', error: 'A game title is required', candidates: [] };

  const systemResolution = resolveSystemIds(searchIndex, system);
  if (systemResolution.status === 'not_found') {
    return { status: 'system_not_found', error: `System "${String(system).trim()}" was not found`, candidates: [] };
  }
  if (systemResolution.status === 'ambiguous') {
    return { status: 'system_ambiguous', systemIds: systemResolution.ids, candidates: [] };
  }

  const allowedSystems = new Set(systemResolution.ids);
  const ranked = (searchIndex || [])
    .filter((entry) => !allowedSystems.size || allowedSystems.has(String(entry?.systemId || '')))
    .map((entry) => ({ entry, ...scoreVoiceTitle(query, entry) }))
    .filter((item) => item.score >= 0.42)
    .sort((left, right) => {
      if (left.exact !== right.exact) return left.exact ? -1 : 1;
      if (right.score !== left.score) return right.score - left.score;
      const titleLength = String(left.entry.title || '').length - String(right.entry.title || '').length;
      if (titleLength !== 0) return titleLength;
      return String(left.entry.gameKey || '').localeCompare(String(right.entry.gameKey || ''));
    });

  if (!ranked.length || ranked[0].score < 0.54) {
    return { status: 'not_found', error: `Game "${String(title).trim()}" was not found`, candidates: [] };
  }

  const top = ranked[0];
  const closeMatches = ranked.filter((item, index) => (
    index < 5
    && item.entry.gameKey !== top.entry.gameKey
    && item.score >= top.score - (top.exact ? 0.01 : 0.055)
  ));
  if (closeMatches.length) {
    return {
      status: 'ambiguous',
      candidates: [top, ...closeMatches].slice(0, 4).map((item) => summarizeCandidate(item.entry, item.score)),
    };
  }

  return {
    status: 'matched',
    match: summarizeCandidate(top.entry, top.score),
    candidates: ranked.slice(0, 4).map((item) => summarizeCandidate(item.entry, item.score)),
  };
}

function hashValue(value) {
  return crypto.createHash('sha256').update(String(value || '')).digest('hex');
}

function hmacValue(secret, value) {
  return crypto.createHmac('sha256', secret).update(String(value || '')).digest('hex');
}

function safeEqual(left, right) {
  const leftBuffer = Buffer.from(String(left || ''), 'utf8');
  const rightBuffer = Buffer.from(String(right || ''), 'utf8');
  return leftBuffer.length === rightBuffer.length && crypto.timingSafeEqual(leftBuffer, rightBuffer);
}

function createEmptyStore() {
  return { version: STORE_VERSION, devices: {}, pairings: {}, requests: {} };
}

class VoiceLaunchStore {
  constructor({ configDir, now = () => Date.now() } = {}) {
    if (!configDir) throw new Error('VoiceLaunchStore requires configDir');
    this.filePath = path.join(configDir, 'alexa-voice.json');
    this.now = now;
  }

  read() {
    try {
      if (!fs.existsSync(this.filePath)) return createEmptyStore();
      const parsed = JSON.parse(fs.readFileSync(this.filePath, 'utf8'));
      return {
        version: STORE_VERSION,
        devices: parsed?.devices && typeof parsed.devices === 'object' ? parsed.devices : {},
        pairings: parsed?.pairings && typeof parsed.pairings === 'object' ? parsed.pairings : {},
        requests: parsed?.requests && typeof parsed.requests === 'object' ? parsed.requests : {},
      };
    } catch {
      return createEmptyStore();
    }
  }

  write(data) {
    fs.mkdirSync(path.dirname(this.filePath), { recursive: true });
    const temporaryPath = `${this.filePath}.${process.pid}.${crypto.randomBytes(4).toString('hex')}.tmp`;
    fs.writeFileSync(temporaryPath, `${JSON.stringify(data, null, 2)}\n`, { mode: 0o600 });
    fs.renameSync(temporaryPath, this.filePath);
    try {
      fs.chmodSync(this.filePath, 0o600);
    } catch {}
  }

  clean(data) {
    const now = this.now();
    for (const [pairingHash, pairing] of Object.entries(data.pairings)) {
      if (!pairing || Number(pairing.expiresAt || 0) <= now) delete data.pairings[pairingHash];
    }
    for (const [requestHash, request] of Object.entries(data.requests)) {
      if (!request || Number(request.createdAt || 0) + REQUEST_TTL_MS <= now) delete data.requests[requestHash];
    }
    for (const device of Object.values(data.devices)) {
      if (!device || !Array.isArray(device.commands)) continue;
      device.commands = device.commands.filter((command) => (
        command
        && !command.acknowledgedAt
        && Number(command.expiresAt || 0) > now
      )).slice(-12);
    }
  }

  createPairing({ userId, deviceId, name = 'Fire TV' }) {
    const normalizedUserId = String(userId || '').trim();
    const normalizedDeviceId = String(deviceId || '').trim();
    if (!normalizedUserId || !normalizedDeviceId) throw new Error('A user and device are required');
    const data = this.read();
    this.clean(data);
    const now = this.now();
    const token = crypto.randomBytes(32).toString('base64url');
    let code = '';
    let codeHash = '';
    do {
      code = String(crypto.randomInt(0, 1000000)).padStart(6, '0');
      codeHash = hashValue(`pair:${code}`);
    } while (data.pairings[codeHash]);

    const existing = data.devices[normalizedDeviceId] || {};
    data.devices[normalizedDeviceId] = {
      id: normalizedDeviceId,
      userId: normalizedUserId,
      name: String(name || existing.name || 'Fire TV').trim().slice(0, 80) || 'Fire TV',
      tokenHash: hashValue(token),
      alexaUserHash: String(existing.alexaUserHash || ''),
      default: existing.default === true,
      createdAt: Number(existing.createdAt || now),
      updatedAt: now,
      lastSeenAt: Number(existing.lastSeenAt || 0),
      commands: Array.isArray(existing.commands) ? existing.commands : [],
    };
    data.pairings[codeHash] = {
      deviceId: normalizedDeviceId,
      userId: normalizedUserId,
      createdAt: now,
      expiresAt: now + PAIRING_TTL_MS,
    };
    this.write(data);
    return {
      deviceId: normalizedDeviceId,
      deviceToken: token,
      pairingCode: code,
      expiresAt: now + PAIRING_TTL_MS,
      alreadyLinked: Boolean(existing.alexaUserHash),
    };
  }

  completePairing({ alexaUserId, pairingCode, skillSecret }) {
    const codeHash = hashValue(`pair:${String(pairingCode || '').trim()}`);
    const data = this.read();
    this.clean(data);
    const pairing = data.pairings[codeHash];
    if (!pairing) return null;
    const device = data.devices[pairing.deviceId];
    if (!device || device.userId !== pairing.userId) return null;
    const alexaUserHash = hmacValue(skillSecret, alexaUserId);
    for (const candidate of Object.values(data.devices)) {
      if (candidate?.alexaUserHash === alexaUserHash) candidate.default = false;
    }
    device.alexaUserHash = alexaUserHash;
    device.default = true;
    device.updatedAt = this.now();
    delete data.pairings[codeHash];
    this.write(data);
    return { deviceId: device.id, name: device.name };
  }

  status({ userId, deviceId }) {
    const data = this.read();
    this.clean(data);
    const device = data.devices[String(deviceId || '')];
    if (!device || device.userId !== String(userId || '')) return { configured: false, paired: false };
    return {
      configured: true,
      paired: Boolean(device.alexaUserHash),
      deviceId: device.id,
      name: device.name,
      lastSeenAt: Number(device.lastSeenAt || 0),
    };
  }

  remove({ userId, deviceId }) {
    const data = this.read();
    const device = data.devices[String(deviceId || '')];
    if (!device || device.userId !== String(userId || '')) return false;
    delete data.devices[device.id];
    for (const [pairingHash, pairing] of Object.entries(data.pairings)) {
      if (pairing?.deviceId === device.id) delete data.pairings[pairingHash];
    }
    this.write(data);
    return true;
  }

  authenticateDevice(deviceId, token) {
    const data = this.read();
    this.clean(data);
    const device = data.devices[String(deviceId || '')];
    if (!device || !safeEqual(device.tokenHash, hashValue(token))) return null;
    return { data, device };
  }

  nextCommand({ deviceId, token }) {
    const authenticated = this.authenticateDevice(deviceId, token);
    if (!authenticated) return { authenticated: false, command: null };
    const { data, device } = authenticated;
    const now = this.now();
    device.lastSeenAt = now;
    const command = (device.commands || []).find((candidate) => (
      !candidate.acknowledgedAt
      && Number(candidate.expiresAt || 0) > now
      && (!candidate.deliveredAt || Number(candidate.deliveredAt) + COMMAND_REDELIVERY_MS <= now)
    ));
    if (command) {
      command.deliveredAt = now;
      command.deliveryCount = Number(command.deliveryCount || 0) + 1;
    }
    this.write(data);
    return { authenticated: true, command: command || null };
  }

  acknowledge({ deviceId, token, commandId }) {
    const authenticated = this.authenticateDevice(deviceId, token);
    if (!authenticated) return false;
    const { data, device } = authenticated;
    const command = (device.commands || []).find((candidate) => candidate.id === String(commandId || ''));
    if (!command) return false;
    command.acknowledgedAt = this.now();
    device.lastSeenAt = this.now();
    this.clean(data);
    this.write(data);
    return true;
  }

  queueLaunch({ alexaUserId, skillSecret, requestId, launch }) {
    const data = this.read();
    this.clean(data);
    const alexaUserHash = hmacValue(skillSecret, alexaUserId);
    const requestHash = hashValue(`${alexaUserHash}:${String(requestId || '')}`);
    const previous = data.requests[requestHash];
    if (requestId && previous?.response) return previous.response;

    const candidates = Object.values(data.devices)
      .filter((device) => device?.alexaUserHash === alexaUserHash)
      .sort((left, right) => {
        if (left.default !== right.default) return left.default ? -1 : 1;
        return Number(right.lastSeenAt || right.updatedAt || 0) - Number(left.lastSeenAt || left.updatedAt || 0);
      });
    if (!candidates.length) return { status: 'not_paired' };

    const device = candidates[0];
    const now = this.now();
    const command = {
      id: crypto.randomUUID(),
      type: 'launch',
      path: `/play/${encodeURIComponent(launch.systemId)}/${encodeURIComponent(launch.gameKey)}`,
      title: launch.title,
      systemId: launch.systemId,
      systemName: launch.systemName,
      createdAt: now,
      expiresAt: now + COMMAND_TTL_MS,
      deliveredAt: 0,
      deliveryCount: 0,
      acknowledgedAt: 0,
    };
    device.commands = [...(device.commands || []), command].slice(-12);
    device.updatedAt = now;
    const response = {
      status: 'queued',
      device: { id: device.id, name: device.name },
      command: { id: command.id, path: command.path },
    };
    if (requestId) data.requests[requestHash] = { createdAt: now, response };
    this.write(data);
    return response;
  }
}

function readVoiceDeviceCredentials(req) {
  const authorization = String(req.headers.authorization || '');
  const match = authorization.match(/^EmuHubVoice\s+(.+)$/i);
  return {
    deviceId: String(req.headers['x-emuhub-voice-device'] || '').trim(),
    token: match ? match[1].trim() : '',
  };
}

function readBearerToken(req) {
  const match = String(req.headers.authorization || '').match(/^Bearer\s+(.+)$/i);
  return match ? match[1].trim() : '';
}

function registerAlexaVoiceRoutes(server, {
  authenticateRemoteRequest,
  buildRemoteAuthError,
  buildFrontendSearchIndex,
  configDir,
  isSameOriginCookieMutation,
  skillSecret = process.env.EMUHUB_ALEXA_SKILL_SECRET || '',
  log = () => {},
} = {}) {
  if (!server || typeof server.get !== 'function') throw new Error('Alexa voice routes require an Express server');
  if (typeof authenticateRemoteRequest !== 'function') throw new Error('Alexa voice routes require remote authentication');
  if (typeof buildFrontendSearchIndex !== 'function') throw new Error('Alexa voice routes require the frontend search index');
  const store = new VoiceLaunchStore({ configDir });
  const json = express.json({ limit: '32kb' });

  const requireAccount = (req, res) => {
    const auth = authenticateRemoteRequest(req, { allowFrontendCookie: true });
    if (!auth) {
      buildRemoteAuthError(res, 401, 'Sign in to EmuHub before configuring Alexa');
      return null;
    }
    if (auth.authSource === 'cookie' && typeof isSameOriginCookieMutation === 'function' && !isSameOriginCookieMutation(req)) {
      res.status(403).json({ error: 'Same-origin account request required', code: 'ACCOUNT_ORIGIN_REQUIRED' });
      return null;
    }
    return auth;
  };

  server.get('/api/remote/voice/devices/current', (req, res) => {
    const auth = authenticateRemoteRequest(req, { allowFrontendCookie: true });
    if (!auth) return buildRemoteAuthError(res, 401, 'Sign in to EmuHub before configuring Alexa');
    res.setHeader('Cache-Control', 'no-store');
    return res.json({
      integrationConfigured: Boolean(skillSecret),
      ...store.status({ userId: auth.user.id, deviceId: auth.device.id }),
    });
  });

  server.post('/api/remote/voice/devices/pair', json, (req, res) => {
    const auth = requireAccount(req, res);
    if (!auth) return undefined;
    if (!skillSecret) {
      return res.status(503).json({
        error: 'Alexa integration is not configured on this EmuHub server',
        code: 'ALEXA_NOT_CONFIGURED',
      });
    }
    const pairing = store.createPairing({
      userId: auth.user.id,
      deviceId: auth.device.id,
      name: String(req.body?.deviceName || auth.device.name || 'Fire TV'),
    });
    log('info', 'alexa-voice', `Created Alexa pairing code for device ${auth.device.id}`);
    res.setHeader('Cache-Control', 'no-store');
    return res.json(pairing);
  });

  server.delete('/api/remote/voice/devices/current', (req, res) => {
    const auth = requireAccount(req, res);
    if (!auth) return undefined;
    const removed = store.remove({ userId: auth.user.id, deviceId: auth.device.id });
    return res.json({ success: removed });
  });

  server.get('/api/remote/voice/commands/next', (req, res) => {
    const credentials = readVoiceDeviceCredentials(req);
    const result = store.nextCommand(credentials);
    res.setHeader('Cache-Control', 'no-store');
    if (!result.authenticated) return res.status(401).json({ error: 'Voice device credentials are invalid' });
    return res.json({ command: result.command });
  });

  server.post('/api/remote/voice/commands/:commandId/ack', json, (req, res) => {
    const credentials = readVoiceDeviceCredentials(req);
    const acknowledged = store.acknowledge({ ...credentials, commandId: req.params.commandId });
    if (!acknowledged) return res.status(401).json({ error: 'Voice command or device credentials are invalid' });
    return res.json({ success: true });
  });

  server.post('/api/integrations/alexa', json, (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    if (!skillSecret) return res.status(503).json({ status: 'not_configured' });
    if (!safeEqual(readBearerToken(req), skillSecret)) return res.status(401).json({ status: 'unauthorized' });

    const type = String(req.body?.type || '').trim();
    const alexaUserId = String(req.body?.alexaUserId || '').trim().slice(0, 512);
    if (!alexaUserId) return res.status(400).json({ status: 'invalid', error: 'alexaUserId is required' });
    if (type === 'pair') {
      const pairingCode = String(req.body?.pairingCode || '').replace(/\D/g, '').slice(0, 6);
      if (!/^\d{6}$/.test(pairingCode)) return res.status(400).json({ status: 'invalid_pairing_code' });
      const paired = store.completePairing({ alexaUserId, pairingCode, skillSecret });
      if (!paired) return res.status(404).json({ status: 'pairing_code_not_found' });
      log('info', 'alexa-voice', `Paired Alexa user with device ${paired.deviceId}`);
      return res.json({ status: 'paired', device: paired });
    }
    if (type !== 'launch') return res.status(400).json({ status: 'invalid', error: 'Unsupported Alexa request type' });

    const query = String(req.body?.query || '').trim().slice(0, 280);
    const parsed = query ? parseVoiceLaunchQuery(query) : null;
    const title = String(parsed?.title || req.body?.title || '').trim().slice(0, 180);
    const system = String(parsed?.system || req.body?.system || '').trim().slice(0, 100);
    const resolution = resolveVoiceLaunch(buildFrontendSearchIndex(), { title, system });
    if (resolution.status !== 'matched') return res.json(resolution);
    const queued = store.queueLaunch({
      alexaUserId,
      skillSecret,
      requestId: String(req.body?.requestId || '').trim().slice(0, 160),
      launch: resolution.match,
    });
    return res.json({ ...queued, match: resolution.match, candidates: resolution.candidates });
  });

  return store;
}

module.exports = {
  SYSTEM_ALIASES,
  VoiceLaunchStore,
  normalizeVoiceText,
  parseVoiceLaunchQuery,
  registerAlexaVoiceRoutes,
  resolveSystemIds,
  resolveVoiceLaunch,
  scoreVoiceTitle,
};
