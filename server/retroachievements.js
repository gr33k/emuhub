const crypto = require('crypto');
const { buildRetroAchievementsMediaUrl } = require('./retroachievements-media');

const DEFAULT_CONNECT_HOST = 'https://retroachievements.org';
const DEFAULT_TICKET_TTL_MS = 8 * 60 * 60 * 1000;
const MAX_ACTIVE_TICKETS = 2000;
const MAX_ACTIVE_TICKETS_PER_USER = 8;
const MAX_CONNECT_BODY_BYTES = 64 * 1024;
const MAX_CONNECT_RESPONSE_BYTES = 2 * 1024 * 1024;
const MAX_LOGIN_RESPONSE_BYTES = 1024 * 1024;
const REQUEST_TIMEOUT_MS = 12_000;
const MAX_RESOLVED_GAMES = 4000;
const MAX_RESOLVED_GAMES_PER_USER = 64;
const MAX_AUTHORIZED_IDS = 20_000;
const MAX_AUTHORIZED_IDS_PER_TICKET = 5000;
const MAX_TOTAL_AUTHORIZED_IDS = 50_000;
const MAX_RESPONSE_CHUNKS = 4096;
const MAX_RUNTIME_EVENTS_PER_TICKET = 64;
const MAX_RUNTIME_EVENT_TEXT_BYTES = 240;
const EMUHUB_RCHEEVOS_USER_AGENT = 'EmuHub/1.0.0 (Web) rcheevos/12.3.0';
const RCHEEVOS_WIRE_VERSION = '12.3';
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const TICKET_PATTERN = /^[A-Za-z0-9_-]{22}$/;
const IDENTIFIER_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._-]{0,79}$/;
const GAME_HASH_PATTERN = /^[0-9a-f]{32}$/i;
const MD5_PATTERN = /^[0-9a-f]{32}$/i;
const CONTROL_PATTERN = /[\u0000-\u001f\u007f]/;
const UNSAFE_CONFIG_USERNAME_PATTERN = /[\u0000-\u001f\u007f"\\]/;

// Field names are taken from the request builders in rcheevos v12.3.0.
// Hash-bearing fields that are conditional in the generic library API are
// required here because EmuHub only issues tickets for an already-hashed game.
const OPERATION_SCHEMAS = Object.freeze({
  achievementsets: { required: ['r', 'u', 't'], oneOf: ['g', 'm'], auth: 'ticket', kind: 'definitions' },
  awardachievement: { required: ['r', 'u', 't', 'a', 'h', 'm', 'v'], optional: ['o'], auth: 'ticket', kind: 'achievement' },
  gameid: { required: ['r', 'm'], auth: 'emuhub', kind: 'resolve' },
  lbinfo: { required: ['r', 'i', 'c'], optional: ['u', 'o'], auth: 'emuhub-resource', kind: 'leaderboard-info' },
  login2: { required: ['r', 'u', 't'], auth: 'ticket', kind: 'login' },
  patch: { required: ['r', 'u', 't'], oneOf: ['g', 'm'], auth: 'ticket', kind: 'definitions' },
  ping: { required: ['r', 'u', 't', 'g', 'h', 'x'], optional: ['m'], auth: 'ticket', kind: 'game' },
  startsession: { required: ['r', 'u', 't', 'g', 'h', 'm', 'l'], auth: 'ticket', kind: 'game' },
  submitlbentry: { required: ['r', 'u', 't', 'i', 's', 'm', 'v'], optional: ['o'], auth: 'ticket', kind: 'leaderboard-submit' },
  unlocks: { required: ['r', 'u', 't', 'g', 'h'], auth: 'ticket', kind: 'game' },
});
const CONNECT_OPERATIONS = new Set(Object.keys(OPERATION_SCHEMAS));

class RetroAchievementsError extends Error {
  constructor(message, code, statusCode = 400) {
    super(message);
    this.name = 'RetroAchievementsError';
    this.code = code;
    this.statusCode = statusCode;
  }
}

function normalizeUserId(value) {
  const userId = String(value || '').trim();
  if (!UUID_PATTERN.test(userId)) {
    throw new RetroAchievementsError('Invalid account owner', 'RA_INVALID_OWNER', 400);
  }
  return userId.toLowerCase();
}

function normalizeIdentifier(value, label, maxLength = 80) {
  const normalized = String(value || '').trim();
  if (!normalized || normalized.length > maxLength || !IDENTIFIER_PATTERN.test(normalized) || normalized.includes('..')) {
    throw new RetroAchievementsError(`Invalid ${label}`, 'RA_INVALID_LAUNCH', 400);
  }
  return normalized;
}

function normalizeOpaqueText(value, label, maxLength = 200) {
  const normalized = String(value || '').normalize('NFC').trim();
  if (!normalized || normalized.length > maxLength || /[\u0000-\u001f\u007f]/.test(normalized)) {
    throw new RetroAchievementsError(`Invalid ${label}`, 'RA_INVALID_LAUNCH', 400);
  }
  return normalized;
}

function normalizeLoginUsername(value) {
  const username = String(value || '').normalize('NFC').trim();
  if (!isConfigSafeUsername(username)) {
    throw new RetroAchievementsError('Enter a valid RetroAchievements username', 'RA_LOGIN_INVALID', 400);
  }
  return username;
}

function isConfigSafeUsername(value) {
  const username = String(value || '');
  return Boolean(username)
    && username === username.trim()
    && Buffer.byteLength(username, 'utf8') <= 31
    && !UNSAFE_CONFIG_USERNAME_PATTERN.test(username);
}

function normalizeLoginPassword(value) {
  const password = String(value || '');
  if (!password || password.length > 1024 || /[\u0000\r\n]/.test(password)) {
    throw new RetroAchievementsError('Enter a valid RetroAchievements password', 'RA_LOGIN_INVALID', 400);
  }
  return password;
}

function hashTicket(value) {
  return crypto.createHash('sha256').update(String(value), 'utf8').digest('hex');
}

function responseSucceeded(payload) {
  return payload?.Success === true || payload?.Success === 1 || payload?.Success === 'true';
}

function safeProviderError(payload) {
  const message = String(payload?.Error || payload?.error || payload?.Message || '').replace(/[\r\n]+/g, ' ').trim();
  if (!message) return 'RetroAchievements rejected the connection';
  return message.slice(0, 300);
}

function invalidProxyBody() {
  return new RetroAchievementsError('Invalid RetroAchievements runtime request', 'RA_PROXY_INVALID_BODY', 400);
}

function normalizePositiveUint(value) {
  const text = String(value || '');
  if (!/^[1-9][0-9]{0,9}$/.test(text)) return null;
  const number = Number(text);
  return Number.isSafeInteger(number) && number <= 0xffffffff ? number : null;
}

function normalizeUint(value) {
  const text = String(value ?? '');
  if (!/^(?:0|[1-9][0-9]{0,9})$/.test(text)) return null;
  const number = Number(text);
  return Number.isSafeInteger(number) && number <= 0xffffffff ? number : null;
}

function normalizeInt32(value) {
  const text = String(value ?? '');
  if (!/^(?:0|-[1-9][0-9]{0,9}|[1-9][0-9]{0,9})$/.test(text)) return null;
  const number = Number(text);
  return Number.isInteger(number) && number >= -0x80000000 && number <= 0x7fffffff ? number : null;
}

function normalizeGameHash(value) {
  const hash = String(value || '');
  return GAME_HASH_PATTERN.test(hash) ? hash.toLowerCase() : null;
}

function officialRequestSignature(operation, form) {
  const parts = operation === 'awardachievement'
    ? [form.get('a'), form.get('u'), form.get('h')]
    : [form.get('i'), form.get('u'), form.get('s')];
  if (form.has('o')) {
    if (operation === 'awardachievement') parts.push(form.get('a'));
    parts.push(form.get('o'));
  }
  return crypto.createHash('md5').update(parts.join(''), 'utf8').digest('hex');
}

function validateOperationValues(operation, form, ps5) {
  const username = form.get('u');
  if (username !== null && !isConfigSafeUsername(username)) throw invalidProxyBody();

  for (const name of ['g', 'a', 'i']) {
    if (form.has(name) && normalizePositiveUint(form.get(name)) === null) throw invalidProxyBody();
  }
  if (form.has('c') && normalizeUint(form.get('c')) === null) throw invalidProxyBody();
  if (form.has('o') && normalizePositiveUint(form.get('o')) === null) throw invalidProxyBody();
  if (form.has('s') && normalizeInt32(form.get('s')) === null) throw invalidProxyBody();
  if (form.has('v') && !MD5_PATTERN.test(form.get('v'))) throw invalidProxyBody();

  if (form.has('h') && form.get('h') !== '0' && form.get('h') !== '1') {
    throw invalidProxyBody();
  }
  if (form.has('l') && form.get('l') !== RCHEEVOS_WIRE_VERSION
      && !(ps5 && operation === 'startsession' && form.get('l') === '12.1')) {
    throw invalidProxyBody();
  }

  if (operation === 'gameid' || operation === 'patch' || operation === 'achievementsets'
      || operation === 'startsession' || operation === 'awardachievement' || operation === 'submitlbentry') {
    if (form.has('m') && !normalizeGameHash(form.get('m'))) throw invalidProxyBody();
  }
  if (form.has('x') && !normalizeGameHash(form.get('x'))) throw invalidProxyBody();
  if (operation === 'ping' && form.has('m')) {
    const richPresence = form.get('m');
    if (!richPresence || richPresence.length > 4096 || CONTROL_PATTERN.test(richPresence)) throw invalidProxyBody();
  }
  if (operation === 'lbinfo' && form.has('u') && form.has('o')) throw invalidProxyBody();
  if ((operation === 'awardachievement' || operation === 'submitlbentry')
      && form.get('v').toLowerCase() !== officialRequestSignature(operation, form)) {
    throw invalidProxyBody();
  }
}

function parseRuntimeForm(buffer, ps5) {
  const form = new URLSearchParams(buffer.toString('utf8'));
  const seen = new Set();
  for (const [name] of form) {
    if (seen.has(name)) throw invalidProxyBody();
    seen.add(name);
  }
  if (seen.has('p')) {
    throw new RetroAchievementsError('Passwords are not accepted by the runtime proxy', 'RA_PROXY_PASSWORD_REJECTED', 400);
  }
  const operation = String(form.get('r') || '');
  const schema = Object.hasOwn(OPERATION_SCHEMAS, operation) ? OPERATION_SCHEMAS[operation] : null;
  if (!schema) {
    throw new RetroAchievementsError('RetroAchievements operation is not allowed', 'RA_PROXY_OPERATION_REJECTED', 403);
  }
  const allowed = new Set([...schema.required, ...(schema.optional || []), ...(schema.oneOf || [])]);
  for (const name of seen) {
    if (!allowed.has(name)) throw invalidProxyBody();
  }
  for (const name of schema.required) {
    if (!seen.has(name)) throw invalidProxyBody();
  }
  if (schema.oneOf) {
    const count = schema.oneOf.reduce((total, name) => total + (seen.has(name) ? 1 : 0), 0);
    if (count !== 1) throw invalidProxyBody();
  }
  validateOperationValues(operation, form, ps5);
  return { form, operation, schema };
}

function parseUpstreamJson(buffer, message = 'RetroAchievements returned an invalid runtime response') {
  try {
    const payload = JSON.parse(buffer.toString('utf8'));
    if (!payload || typeof payload !== 'object' || Array.isArray(payload)) throw new Error('not an object');
    return payload;
  } catch {
    throw new RetroAchievementsError(message, 'RA_UPSTREAM_INVALID', 502);
  }
}

function redactJsonSecret(value, secret, replacement) {
  if (typeof value === 'string') return value.split(secret).join(replacement);
  if (Array.isArray(value)) return value.map((item) => redactJsonSecret(item, secret, replacement));
  if (!value || typeof value !== 'object') return value;
  const redacted = Object.create(null);
  for (const [name, item] of Object.entries(value)) {
    const safeName = name.split(secret).join(replacement);
    Object.defineProperty(redacted, safeName, {
      value: redactJsonSecret(item, secret, replacement),
      enumerable: true,
      configurable: true,
      writable: true,
    });
  }
  return redacted;
}

function redactUpstreamSecret(buffer, secret, replacement) {
  const text = buffer.toString('utf8');
  try {
    const payload = JSON.parse(text);
    return {
      payload: redactJsonSecret(payload, secret, replacement),
      body: '',
    };
  } catch {
    let body = text.split(secret).join(replacement);
    const escapedSecret = JSON.stringify(secret).slice(1, -1);
    if (escapedSecret && escapedSecret !== secret) body = body.split(escapedSecret).join(replacement);
    return { payload: null, body };
  }
}

function extractIdSet(items, label) {
  if (!Array.isArray(items)) {
    throw new RetroAchievementsError(`RetroAchievements returned invalid ${label}`, 'RA_UPSTREAM_INVALID', 502);
  }
  if (items.length > MAX_AUTHORIZED_IDS) {
    throw new RetroAchievementsError(`RetroAchievements returned too many ${label}`, 'RA_UPSTREAM_INVALID', 502);
  }
  const ids = new Set();
  for (const item of items) {
    const id = normalizePositiveUint(item?.ID);
    if (id === null) {
      throw new RetroAchievementsError(`RetroAchievements returned invalid ${label}`, 'RA_UPSTREAM_INVALID', 502);
    }
    ids.add(id);
  }
  return ids;
}

function normalizeRuntimeEventText(value, maximumBytes = MAX_RUNTIME_EVENT_TEXT_BYTES) {
  const text = String(value ?? '')
    .normalize('NFC')
    .replace(/[\u0000-\u001f\u007f]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!text) return '';
  let output = text;
  while (Buffer.byteLength(output, 'utf8') > maximumBytes) output = output.slice(0, -1);
  return output;
}

function extractResourceMetadata(items, ids, label, { achievement = false } = {}) {
  const metadata = new Map();
  for (const item of items) {
    const id = normalizePositiveUint(item?.ID);
    if (id === null || !ids.has(id)) {
      throw new RetroAchievementsError(`RetroAchievements returned invalid ${label}`, 'RA_UPSTREAM_INVALID', 502);
    }
    const title = normalizeRuntimeEventText(item?.Title, 160);
    const description = normalizeRuntimeEventText(item?.Description, MAX_RUNTIME_EVENT_TEXT_BYTES);
    const points = achievement ? normalizeUint(item?.Points ?? 0) : 0;
    const badge = String(item?.BadgeName ?? '');
    metadata.set(id, Object.freeze({
      ...(achievement && /^[0-9]{1,12}$/.test(badge) ? { badgeUrl: buildRetroAchievementsMediaUrl(badge) } : {}),
      title,
      description,
      points: achievement && points !== null ? Math.min(points, 100_000) : 0,
    }));
  }
  return metadata;
}

function extractDefinitions(operation, payload) {
  if (operation === 'patch') {
    const patch = payload.PatchData;
    if (!patch || typeof patch !== 'object' || Array.isArray(patch)) {
      throw new RetroAchievementsError('RetroAchievements returned invalid game data', 'RA_UPSTREAM_INVALID', 502);
    }
    const gameId = normalizePositiveUint(patch.ID);
    if (gameId === null) {
      throw new RetroAchievementsError('RetroAchievements returned invalid game data', 'RA_UPSTREAM_INVALID', 502);
    }
    const achievementIds = extractIdSet(patch.Achievements, 'achievement data');
    const leaderboardIds = extractIdSet(patch.Leaderboards, 'leaderboard data');
    return {
      gameId,
      gameTitle: normalizeRuntimeEventText(patch.Title, 160),
      achievementIds,
      leaderboardIds,
      achievementMetadata: extractResourceMetadata(
        patch.Achievements,
        achievementIds,
        'achievement data',
        { achievement: true },
      ),
      leaderboardMetadata: extractResourceMetadata(
        patch.Leaderboards,
        leaderboardIds,
        'leaderboard data',
      ),
    };
  }

  const gameId = normalizePositiveUint(payload.GameId);
  const sets = payload.Sets === undefined ? [] : payload.Sets;
  if (gameId === null || !Array.isArray(sets) || sets.length > MAX_AUTHORIZED_IDS) {
    throw new RetroAchievementsError('RetroAchievements returned invalid game sets', 'RA_UPSTREAM_INVALID', 502);
  }
  const achievementIds = new Set();
  const leaderboardIds = new Set();
  const achievementMetadata = new Map();
  const leaderboardMetadata = new Map();
  for (const set of sets) {
    const achievements = extractIdSet(set?.Achievements, 'achievement set data');
    const leaderboards = extractIdSet(set?.Leaderboards, 'leaderboard set data');
    if (achievementIds.size + achievements.size > MAX_AUTHORIZED_IDS
        || leaderboardIds.size + leaderboards.size > MAX_AUTHORIZED_IDS) {
      throw new RetroAchievementsError('RetroAchievements returned too many game definitions', 'RA_UPSTREAM_INVALID', 502);
    }
    for (const id of achievements) achievementIds.add(id);
    for (const id of leaderboards) leaderboardIds.add(id);
    for (const [id, value] of extractResourceMetadata(
      set?.Achievements,
      achievements,
      'achievement set data',
      { achievement: true },
    )) achievementMetadata.set(id, value);
    for (const [id, value] of extractResourceMetadata(
      set?.Leaderboards,
      leaderboards,
      'leaderboard set data',
    )) leaderboardMetadata.set(id, value);
  }
  return {
    gameId,
    gameTitle: normalizeRuntimeEventText(payload.Title || payload.GameTitle, 160),
    achievementIds,
    leaderboardIds,
    achievementMetadata,
    leaderboardMetadata,
  };
}

async function readBoundedResponse(response, maximumBytes, controller) {
  const rawDeclaredLength = Number(response.headers?.get?.('content-length') || 0);
  const declaredLength = Number.isSafeInteger(rawDeclaredLength) && rawDeclaredLength >= 0 ? rawDeclaredLength : 0;
  if (Number.isFinite(declaredLength) && declaredLength > maximumBytes) {
    controller.abort();
    throw new RetroAchievementsError('RetroAchievements returned an oversized response', 'RA_UPSTREAM_INVALID', 502);
  }
  if (!response.body || typeof response.body.getReader !== 'function') return Buffer.alloc(0);

  const reader = response.body.getReader();
  const cancelOnAbort = () => void reader.cancel().catch(() => {});
  controller.signal.addEventListener('abort', cancelOnAbort, { once: true });
  let storage = Buffer.allocUnsafe(Math.min(maximumBytes, Math.max(1024, declaredLength || 64 * 1024)));
  let total = 0;
  let chunkCount = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      const chunk = Buffer.from(value);
      if (total + chunk.length > maximumBytes) {
        controller.abort();
        throw new RetroAchievementsError('RetroAchievements returned an oversized response', 'RA_UPSTREAM_INVALID', 502);
      }
      chunkCount += 1;
      if (chunkCount > MAX_RESPONSE_CHUNKS) {
        controller.abort();
        throw new RetroAchievementsError('RetroAchievements returned an excessively fragmented response', 'RA_UPSTREAM_INVALID', 502);
      }
      if (total + chunk.length > storage.length) {
        let nextLength = storage.length;
        while (nextLength < total + chunk.length) nextLength = Math.min(maximumBytes, nextLength * 2);
        const expanded = Buffer.allocUnsafe(nextLength);
        storage.copy(expanded, 0, 0, total);
        storage = expanded;
      }
      chunk.copy(storage, total);
      total += chunk.length;
    }
  } finally {
    controller.signal.removeEventListener('abort', cancelOnAbort);
    try {
      reader.releaseLock();
    } catch {
      // Abort/cancel may have released the stream while a custom fetch body unwinds.
    }
  }
  return total ? storage.subarray(0, total) : Buffer.alloc(0);
}

async function fetchBoundedWithTimeout(fetchImpl, url, init, maximumBytes, timeoutMs) {
  const controller = new AbortController();
  let timer;
  const work = (async () => {
    const response = await fetchImpl(url, { ...init, signal: controller.signal, redirect: 'error' });
    const body = await readBoundedResponse(response, maximumBytes, controller);
    return { response, body };
  })();
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => {
      controller.abort();
      reject(new RetroAchievementsError('RetroAchievements is temporarily unavailable', 'RA_UPSTREAM_UNAVAILABLE', 502));
    }, timeoutMs);
  });
  try {
    return await Promise.race([work, timeout]);
  } catch (error) {
    if (error instanceof RetroAchievementsError) throw error;
    throw new RetroAchievementsError('RetroAchievements is temporarily unavailable', 'RA_UPSTREAM_UNAVAILABLE', 502);
  } finally {
    clearTimeout(timer);
  }
}

class RetroAchievementsBroker {
  constructor({
    accountStore,
    fetchImpl = globalThis.fetch,
    connectHost = DEFAULT_CONNECT_HOST,
    ticketTtlMs = DEFAULT_TICKET_TTL_MS,
    requestTimeoutMs = REQUEST_TIMEOUT_MS,
    now = () => Date.now(),
  } = {}) {
    if (!accountStore) throw new TypeError('accountStore is required');
    if (typeof fetchImpl !== 'function') throw new TypeError('fetch implementation is required');
    const host = new URL(connectHost);
    if (host.protocol !== 'https:' || host.username || host.password || host.pathname !== '/') {
      throw new TypeError('connectHost must be an HTTPS origin');
    }
    this.accountStore = accountStore;
    this.fetchImpl = fetchImpl;
    this.connectHost = host.origin;
    this.ticketTtlMs = Math.max(5 * 60 * 1000, Math.min(24 * 60 * 60 * 1000, Number(ticketTtlMs) || DEFAULT_TICKET_TTL_MS));
    this.requestTimeoutMs = Math.max(1, Math.min(60_000, Number(requestTimeoutMs) || REQUEST_TIMEOUT_MS));
    this.now = now;
    this.tickets = new Map();
    this.resolvedGames = new Map();
  }

  async linkAccount(userId, { username, password } = {}, audit = {}) {
    const ownerId = normalizeUserId(userId);
    const raUsername = normalizeLoginUsername(username);
    const raPassword = normalizeLoginPassword(password);
    const form = new URLSearchParams({ r: 'login2', u: raUsername, p: raPassword });
    const { response, body: responseBuffer } = await fetchBoundedWithTimeout(this.fetchImpl, `${this.connectHost}/dorequest.php`, {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/x-www-form-urlencoded',
        'User-Agent': EMUHUB_RCHEEVOS_USER_AGENT,
      },
      body: form.toString(),
    }, MAX_LOGIN_RESPONSE_BYTES, this.requestTimeoutMs);
    let payload;
    try {
      payload = JSON.parse(responseBuffer.toString('utf8'));
    } catch {
      throw new RetroAchievementsError('RetroAchievements returned an invalid login response', 'RA_UPSTREAM_INVALID', 502);
    }
    if (!response.ok || !responseSucceeded(payload)) {
      throw new RetroAchievementsError(safeProviderError(payload), 'RA_LOGIN_REJECTED', 401);
    }
    const token = String(payload.Token || '').trim();
    const returnedUsername = normalizeLoginUsername(payload.User || raUsername);
    if (!token || token.length > 4096 || /[\u0000\r\n]/.test(token)) {
      throw new RetroAchievementsError('RetroAchievements did not return a usable runtime token', 'RA_UPSTREAM_INVALID', 502);
    }
    this.revokeUserTickets(ownerId);
    return this.accountStore.setRetroAchievementsConnection(ownerId, {
      username: returnedUsername,
      externalId: '',
      token,
    }, audit);
  }

  issueLaunchTicket(userId, {
    systemId,
    gameKey,
    coreId,
    sessionId = '',
    gameHash,
    mode = 'softcore',
  } = {}) {
    const ownerId = normalizeUserId(userId);
    const normalizedMode = String(mode || 'softcore').trim().toLowerCase();
    if (normalizedMode !== 'softcore' && normalizedMode !== 'hardcore') {
      throw new RetroAchievementsError('Invalid achievement mode', 'RA_INVALID_LAUNCH', 400);
    }
    const connection = this.accountStore.getRetroAchievementsConnection(ownerId);
    if (!connection || !isConfigSafeUsername(connection.username) || !this.accountStore.getRetroAchievementsToken(ownerId)) {
      throw new RetroAchievementsError('Link a RetroAchievements account before enabling achievements', 'RA_NOT_LINKED', 409);
    }
    const launch = {
      userId: ownerId,
      username: connection.username,
      systemId: normalizeIdentifier(systemId, 'system id', 64),
      gameKey: normalizeOpaqueText(gameKey, 'game key'),
      coreId: normalizeIdentifier(coreId, 'core id', 80),
      mode: normalizedMode,
      sessionId: sessionId ? normalizeOpaqueText(sessionId, 'session id', 160) : '',
      issuedAt: this.now(),
      expiresAt: this.now() + this.ticketTtlMs,
      gameHash: normalizeGameHash(gameHash),
      gameId: 0,
      gameTitle: '',
      achievementIds: new Set(),
      leaderboardIds: new Set(),
      achievementMetadata: new Map(),
      leaderboardMetadata: new Map(),
      nextEventSequence: 0,
      runtimeEvents: [],
    };
    if (!launch.gameHash) {
      throw new RetroAchievementsError('A trusted RetroAchievements game hash is required', 'RA_INVALID_LAUNCH', 400);
    }
    this._pruneTickets();
    const ownerTickets = [];
    for (const [key, existing] of this.tickets) {
      if (existing.userId === ownerId) ownerTickets.push(key);
    }
    while (ownerTickets.length >= MAX_ACTIVE_TICKETS_PER_USER) {
      this.tickets.delete(ownerTickets.shift());
    }
    while (this.tickets.size >= MAX_ACTIVE_TICKETS) {
      this.tickets.delete(this.tickets.keys().next().value);
    }
    const ticket = crypto.randomBytes(16).toString('base64url');
    this.tickets.set(hashTicket(ticket), launch);
    return {
      ticket,
      expiresAt: new Date(launch.expiresAt).toISOString(),
      username: connection.username,
      systemId: launch.systemId,
      gameKey: launch.gameKey,
      coreId: launch.coreId,
      mode: launch.mode,
    };
  }

  verifyLaunchTicket(ticket, expectedUserId = '') {
    this._pruneTickets();
    const token = String(ticket || '').trim();
    if (!TICKET_PATTERN.test(token)) return null;
    const launch = this.tickets.get(hashTicket(token));
    if (!launch || launch.expiresAt <= this.now()) return null;
    if (expectedUserId && launch.userId !== normalizeUserId(expectedUserId)) return null;
    return {
      ...launch,
      achievementIds: [...launch.achievementIds],
      leaderboardIds: [...launch.leaderboardIds],
      achievementMetadata: undefined,
      leaderboardMetadata: undefined,
      runtimeEvents: undefined,
    };
  }

  getRuntimeEvents(userId, ticket, afterSequence = 0, achievement) {
    const ownerId = normalizeUserId(userId);
    const record = this._getTicketRecord(ticket, ownerId);
    if (!record) {
      throw new RetroAchievementsError(
        'RetroAchievements launch ticket is invalid or expired',
        'RA_TICKET_INVALID',
        401,
      );
    }
    const after = Number(afterSequence);
    if (!Number.isSafeInteger(after) || after < 0) throw invalidProxyBody();
    // Native callbacks can arrive before the award response. Resolve artwork
    // only against this ticket's definitions, never a client-supplied URL.
    if (achievement) {
      const id = normalizePositiveUint(achievement.achievementId);
      const title = normalizeRuntimeEventText(achievement.title, 160);
      const definitions = record.launch.achievementMetadata;
      const matches = id ? [[id, definitions.get(id)]]
        : [...definitions].filter(([, item]) => title && item.title === title);
      const [achievementId, item] = matches.length === 1 ? matches[0] : [];
      return {
        cursor: after, events: [],
        achievement: item ? { achievementId, badgeUrl: item.badgeUrl, title: item.title,
          message: item.description, value: item.points } : null,
      };
    }
    const events = record.launch.runtimeEvents
      .filter((event) => event.sequence > after)
      .map((event) => ({ ...event }));
    return {
      cursor: record.launch.nextEventSequence,
      events,
    };
  }

  revokeUserTickets(userId) {
    const ownerId = normalizeUserId(userId);
    for (const [key, launch] of this.tickets) {
      if (launch.userId === ownerId) this.tickets.delete(key);
    }
    for (const [key, resolved] of this.resolvedGames) {
      if (resolved.userId === ownerId) this.resolvedGames.delete(key);
    }
  }

  async proxyConnectRequest(userId, body, runtimeAuth = null) {
    const ownerId = normalizeUserId(userId);
    const buffer = Buffer.isBuffer(body) ? body : Buffer.from(body || []);
    if (!buffer.length || buffer.length > MAX_CONNECT_BODY_BYTES) {
      throw invalidProxyBody();
    }
    // Only trust the server-authenticated paired player, never a submitted platform field.
    const ps5 = runtimeAuth?.authSource === 'bearer'
      && runtimeAuth.payload?.clientId === 'ps5-native'
      && runtimeAuth.payload.authOrigin === 'lan_pair'
      && runtimeAuth.user?.role === 'player'
      && runtimeAuth.user.id === ownerId;
    const { form, operation, schema } = parseRuntimeForm(buffer, ps5);
    let ticket = '';
    let ticketKey = '';
    let launch = null;
    let durableToken = '';
    let definitionBinding = null;

    if (schema.auth === 'ticket') {
      ticket = form.get('t');
      const record = this._getTicketRecord(ticket, ownerId);
      if (!record) {
        throw new RetroAchievementsError('RetroAchievements launch ticket is invalid or expired', 'RA_TICKET_INVALID', 401);
      }
      ({ key: ticketKey, launch } = record);
      if (form.get('u') !== launch.username) {
        throw new RetroAchievementsError('RetroAchievements account does not match this launch', 'RA_PROXY_ACCOUNT_MISMATCH', 403);
      }
      if (form.has('h') && form.get('h') !== (launch.mode === 'hardcore' ? '1' : '0')) {
        throw new RetroAchievementsError(
          'RetroAchievements mode does not match this launch',
          'RA_PROXY_MODE_MISMATCH',
          403,
        );
      }
      const linked = this._getLinkedConnection(ownerId, launch.username);
      durableToken = linked.token;
      form.set('u', linked.connection.username);
      form.set('t', durableToken);

      if (schema.kind === 'definitions') {
        definitionBinding = this._prepareDefinitionBinding(ownerId, launch, form);
      } else if (schema.kind === 'game') {
        this._validateBoundGameRequest(launch, operation, form);
      } else if (schema.kind === 'achievement') {
        this._validateBoundGameRequest(launch, operation, form);
        if (!launch.achievementIds.has(normalizePositiveUint(form.get('a')))) {
          throw new RetroAchievementsError('Achievement is not part of this launch', 'RA_PROXY_RESOURCE_REJECTED', 403);
        }
      } else if (schema.kind === 'leaderboard-submit') {
        this._validateBoundGameRequest(launch, operation, form);
        if (!launch.leaderboardIds.has(normalizePositiveUint(form.get('i')))) {
          throw new RetroAchievementsError('Leaderboard is not part of this launch', 'RA_PROXY_RESOURCE_REJECTED', 403);
        }
      }
    } else if (schema.auth === 'emuhub-resource') {
      const linked = this._getLinkedConnection(ownerId);
      durableToken = linked.token;
      if (form.has('u') && form.get('u') !== linked.connection.username) {
        throw new RetroAchievementsError('RetroAchievements account does not match this launch', 'RA_PROXY_ACCOUNT_MISMATCH', 403);
      }
      launch = this._findLeaderboardLaunch(ownerId, normalizePositiveUint(form.get('i')));
      if (!launch) {
        throw new RetroAchievementsError('Leaderboard is not part of an active launch', 'RA_PROXY_RESOURCE_REJECTED', 403);
      }
    } else if (schema.kind === 'resolve') {
      const gameHash = normalizeGameHash(form.get('m'));
      if (!this._findLaunchByHash(ownerId, gameHash)) {
        throw new RetroAchievementsError('RetroAchievements game does not match an active launch', 'RA_PROXY_GAME_MISMATCH', 403);
      }
    }

    const { response, body: upstream } = await fetchBoundedWithTimeout(this.fetchImpl, `${this.connectHost}/dorequest.php`, {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/x-www-form-urlencoded',
        'User-Agent': EMUHUB_RCHEEVOS_USER_AGENT,
      },
      body: form.toString(),
    }, MAX_CONNECT_RESPONSE_BYTES, this.requestTimeoutMs);

    let parsedSuccessfulPayload = null;
    if (response.ok && (
      schema.kind === 'resolve'
      || schema.kind === 'definitions'
      || operation === 'startsession'
      || operation === 'awardachievement'
      || operation === 'submitlbentry'
    )) {
      const payload = parseUpstreamJson(upstream);
      if (responseSucceeded(payload)) {
        parsedSuccessfulPayload = payload;
        if (schema.kind === 'resolve') {
          const gameId = normalizeUint(payload.GameID);
          if (gameId === null) {
            throw new RetroAchievementsError('RetroAchievements returned an invalid game id response', 'RA_UPSTREAM_INVALID', 502);
          }
          if (gameId > 0) this._recordResolvedGame(ownerId, normalizeGameHash(form.get('m')), gameId);
        } else if (schema.kind === 'definitions') {
          const definitions = extractDefinitions(operation, payload);
          this._applyDefinitions(ticketKey, launch, definitionBinding, definitions);
        }
      }
    }

    if (parsedSuccessfulPayload && launch) {
      if (operation === 'startsession') {
        this._queueRuntimeEvent(launch, {
          type: 'game-loaded',
          title: launch.gameTitle || launch.gameKey,
          total: launch.achievementIds.size,
        });
      } else if (operation === 'awardachievement') {
        const achievementId = normalizePositiveUint(form.get('a'));
        const metadata = launch.achievementMetadata.get(achievementId) || {};
        this._queueRuntimeEvent(launch, {
          type: 'achievement-triggered',
          achievementId,
          badgeUrl: metadata.badgeUrl,
          title: metadata.title || `Achievement ${achievementId}`,
          message: metadata.description || '',
          value: metadata.points || 0,
        });
      } else if (operation === 'submitlbentry') {
        const leaderboardId = normalizePositiveUint(form.get('i'));
        const metadata = launch.leaderboardMetadata.get(leaderboardId) || {};
        this._queueRuntimeEvent(launch, {
          type: 'leaderboard-scoreboard',
          title: metadata.title || `Leaderboard ${leaderboardId}`,
          message: metadata.description || 'Score accepted',
        });
      }
    }

    let safePayload = null;
    let safeBody = upstream.toString('utf8');
    if (durableToken) {
      const redacted = redactUpstreamSecret(upstream, durableToken, ticket || '[redacted]');
      safePayload = redacted.payload;
      safeBody = safePayload === null ? redacted.body : JSON.stringify(safePayload);
    }
    if (operation === 'login2') {
      const payload = safePayload === null
        ? parseUpstreamJson(Buffer.from(safeBody, 'utf8'))
        : safePayload;
      if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
        throw new RetroAchievementsError('RetroAchievements returned an invalid runtime response', 'RA_UPSTREAM_INVALID', 502);
      }
      if (responseSucceeded(payload)) payload.Token = ticket;
      safeBody = JSON.stringify(payload);
    }
    return {
      statusCode: response.status,
      contentType: 'application/json; charset=utf-8',
      body: Buffer.from(safeBody, 'utf8'),
    };
  }

  _getTicketRecord(ticket, expectedUserId) {
    this._pruneTickets();
    const token = String(ticket || '');
    if (!TICKET_PATTERN.test(token)) return null;
    const key = hashTicket(token);
    const launch = this.tickets.get(key);
    if (!launch || launch.expiresAt <= this.now() || launch.userId !== expectedUserId) return null;
    return { key, launch };
  }

  _getLinkedConnection(ownerId, expectedUsername = '') {
    const token = this.accountStore.getRetroAchievementsToken(ownerId);
    const connection = this.accountStore.getRetroAchievementsConnection(ownerId);
    if (!token || !connection || !isConfigSafeUsername(connection.username)
        || (expectedUsername && connection.username !== expectedUsername)) {
      this.revokeUserTickets(ownerId);
      throw new RetroAchievementsError('RetroAchievements account is no longer linked', 'RA_NOT_LINKED', 409);
    }
    return { connection, token };
  }

  _prepareDefinitionBinding(ownerId, launch, form) {
    const requestedHash = form.has('m') ? normalizeGameHash(form.get('m')) : '';
    const requestedId = form.has('g') ? normalizePositiveUint(form.get('g')) : 0;
    if (requestedHash && requestedHash !== launch.gameHash) {
      throw new RetroAchievementsError('RetroAchievements game does not match this launch', 'RA_PROXY_GAME_MISMATCH', 403);
    }
    if (launch.gameId) {
      if ((requestedHash && requestedHash !== launch.gameHash) || (requestedId && requestedId !== launch.gameId)) {
        throw new RetroAchievementsError('RetroAchievements game does not match this launch', 'RA_PROXY_GAME_MISMATCH', 403);
      }
      return { gameHash: launch.gameHash, gameId: launch.gameId };
    }

    const resolved = this._getResolvedGameByHash(ownerId, launch.gameHash);
    if (resolved && requestedId && resolved.gameId !== requestedId) {
      throw new RetroAchievementsError('RetroAchievements game does not match this launch', 'RA_PROXY_GAME_MISMATCH', 403);
    }
    if (!resolved && requestedId) {
      throw new RetroAchievementsError('Resolve the game hash before loading achievements', 'RA_PROXY_GAME_UNRESOLVED', 409);
    }
    return resolved
      ? { gameHash: resolved.gameHash, gameId: resolved.gameId }
      : { gameHash: launch.gameHash, gameId: 0 };
  }

  _validateBoundGameRequest(launch, operation, form) {
    if (!launch.gameId || !launch.gameHash) {
      throw new RetroAchievementsError('Load game definitions before using this operation', 'RA_PROXY_GAME_UNRESOLVED', 409);
    }
    if (form.has('g') && normalizePositiveUint(form.get('g')) !== launch.gameId) {
      throw new RetroAchievementsError('RetroAchievements game does not match this launch', 'RA_PROXY_GAME_MISMATCH', 403);
    }
    const hashField = operation === 'ping' ? 'x' : 'm';
    if (form.has(hashField) && normalizeGameHash(form.get(hashField)) !== launch.gameHash) {
      throw new RetroAchievementsError('RetroAchievements game does not match this launch', 'RA_PROXY_GAME_MISMATCH', 403);
    }
  }

  _applyDefinitions(ticketKey, launch, binding, definitions) {
    if (!launch || this.tickets.get(ticketKey) !== launch || launch.expiresAt <= this.now()) {
      throw new RetroAchievementsError('RetroAchievements launch ticket is invalid or expired', 'RA_TICKET_INVALID', 401);
    }
    if ((binding.gameId && definitions.gameId !== binding.gameId)
        || (launch.gameId && (launch.gameId !== definitions.gameId || launch.gameHash !== binding.gameHash))) {
      throw new RetroAchievementsError('RetroAchievements game data did not match the resolved game', 'RA_PROXY_GAME_MISMATCH', 502);
    }
    let totalAuthorizedIds = 0;
    for (const existing of this.tickets.values()) {
      totalAuthorizedIds += existing.achievementIds.size + existing.leaderboardIds.size;
    }
    totalAuthorizedIds -= launch.achievementIds.size + launch.leaderboardIds.size;
    totalAuthorizedIds += definitions.achievementIds.size + definitions.leaderboardIds.size;
    if (definitions.achievementIds.size + definitions.leaderboardIds.size > MAX_AUTHORIZED_IDS_PER_TICKET) {
      throw new RetroAchievementsError('RetroAchievements returned too many game definitions', 'RA_UPSTREAM_INVALID', 502);
    }
    if (totalAuthorizedIds > MAX_TOTAL_AUTHORIZED_IDS) {
      throw new RetroAchievementsError('RetroAchievements runtime authorization capacity is full', 'RA_PROXY_CAPACITY', 503);
    }
    launch.gameId = definitions.gameId;
    launch.gameHash = binding.gameHash;
    launch.gameTitle = definitions.gameTitle || launch.gameKey;
    launch.achievementIds = definitions.achievementIds;
    launch.leaderboardIds = definitions.leaderboardIds;
    launch.achievementMetadata = definitions.achievementMetadata;
    launch.leaderboardMetadata = definitions.leaderboardMetadata;
    this._recordResolvedGame(launch.userId, launch.gameHash, launch.gameId);
  }

  _queueRuntimeEvent(launch, event) {
    if (!launch || launch.expiresAt <= this.now()) return;
    const type = normalizeRuntimeEventText(event?.type, 64);
    if (!type) return;
    const sequence = launch.nextEventSequence + 1;
    launch.nextEventSequence = sequence;
    launch.runtimeEvents.push(Object.freeze({
      sequence,
      type,
      ...(type === 'achievement-triggered' ? { achievementId: event.achievementId, badgeUrl: event.badgeUrl } : {}),
      title: normalizeRuntimeEventText(event?.title, 160),
      message: normalizeRuntimeEventText(event?.message, MAX_RUNTIME_EVENT_TEXT_BYTES),
      value: Math.max(0, Math.min(1_000_000_000, Number(event?.value) || 0)),
      total: Math.max(0, Math.min(1_000_000_000, Number(event?.total) || 0)),
      at: new Date(this.now()).toISOString(),
    }));
    while (launch.runtimeEvents.length > MAX_RUNTIME_EVENTS_PER_TICKET) {
      launch.runtimeEvents.shift();
    }
  }

  _findLeaderboardLaunch(ownerId, leaderboardId) {
    this._pruneTickets();
    for (const launch of this.tickets.values()) {
      if (launch.userId === ownerId && launch.leaderboardIds.has(leaderboardId)) return launch;
    }
    return null;
  }

  _findLaunchByHash(ownerId, gameHash) {
    this._pruneTickets();
    for (const launch of this.tickets.values()) {
      if (launch.userId === ownerId && launch.gameHash === gameHash) return launch;
    }
    return null;
  }

  _recordResolvedGame(ownerId, gameHash, gameId) {
    const key = `${ownerId}:${gameHash}`;
    this._pruneTickets();
    this.resolvedGames.delete(key);
    const ownerResolutions = [];
    for (const [resolvedKey, resolved] of this.resolvedGames) {
      if (resolved.userId === ownerId) ownerResolutions.push(resolvedKey);
    }
    while (ownerResolutions.length >= MAX_RESOLVED_GAMES_PER_USER) {
      this.resolvedGames.delete(ownerResolutions.shift());
    }
    while (this.resolvedGames.size >= MAX_RESOLVED_GAMES) {
      this.resolvedGames.delete(this.resolvedGames.keys().next().value);
    }
    this.resolvedGames.set(key, {
      userId: ownerId,
      gameHash,
      gameId,
      resolvedAt: this.now(),
      expiresAt: this.now() + this.ticketTtlMs,
    });
  }

  _getResolvedGameByHash(ownerId, gameHash) {
    this._pruneTickets();
    return this.resolvedGames.get(`${ownerId}:${gameHash}`) || null;
  }

  _getResolvedGameById(ownerId, gameId) {
    this._pruneTickets();
    let match = null;
    for (const resolved of this.resolvedGames.values()) {
      if (resolved.userId === ownerId && resolved.gameId === gameId
          && (!match || resolved.resolvedAt > match.resolvedAt)) match = resolved;
    }
    return match;
  }

  _pruneTickets() {
    const now = this.now();
    for (const [key, launch] of this.tickets) {
      if (launch.expiresAt <= now) this.tickets.delete(key);
    }
    for (const [key, resolved] of this.resolvedGames) {
      if (resolved.expiresAt <= now) this.resolvedGames.delete(key);
    }
  }
}

module.exports = {
  CONNECT_OPERATIONS,
  DEFAULT_CONNECT_HOST,
  DEFAULT_TICKET_TTL_MS,
  EMUHUB_RCHEEVOS_USER_AGENT,
  MAX_CONNECT_BODY_BYTES,
  MAX_CONNECT_RESPONSE_BYTES,
  RCHEEVOS_WIRE_VERSION,
  RetroAchievementsBroker,
  RetroAchievementsError,
};
