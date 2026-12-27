const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const REMOTE_STATE_FILENAME = 'remote-access-state.json';
const REMOTE_STATE_LOCK_FILENAME = 'remote-access-state.lock';
const REMOTE_STATE_FILE_MODE = 0o600;
const REMOTE_STATE_LOCK_TIMEOUT_MS = 5000;
const REMOTE_STATE_LOCK_STALE_MS = 30000;
const REMOTE_STATE_LOCK_RETRY_MS = 12;
const REMOTE_STATE_READ_RETRIES = 3;
const REMOTE_STATE_READ_RETRY_MS = 12;
const REMOTE_STATE_WAIT_ARRAY = new Int32Array(new SharedArrayBuffer(4));

const DEFAULT_REMOTE_ACCESS_SETTINGS = {
  policy: 'anonymous_play',
  ownerUsername: '',
  ownerPassword: '',
  accessTokenTtlMinutes: 30,
  refreshTokenTtlDays: 30,
  launchTokenTtlMinutes: 15,
  ps5RequireLogin: false,
  allowedClients: {
    ios: true,
    android: true,
    web: true,
    webos: false,
    firetv: false,
    'desktop-windows': true,
    'desktop-macos': true,
    'ps5-native': true,
  },
};

function timingSafeStringEqual(left, right) {
  const leftBuffer = Buffer.from(String(left || ''), 'utf8');
  const rightBuffer = Buffer.from(String(right || ''), 'utf8');
  if (leftBuffer.length !== rightBuffer.length) return false;
  return crypto.timingSafeEqual(leftBuffer, rightBuffer);
}

function isRemoteOwnerPasswordHash(value) {
  return /^scrypt\$[^$]+\$[^$]+$/i.test(String(value || ''));
}

function hashRemoteOwnerPassword(password) {
  const normalized = String(password || '');
  if (!normalized) return '';
  if (isRemoteOwnerPasswordHash(normalized)) return normalized;
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(normalized, salt, 64).toString('hex');
  return `scrypt$${salt}$${derived}`;
}

function verifyRemoteOwnerPassword(storedPassword, candidatePassword) {
  const stored = String(storedPassword || '');
  const candidate = String(candidatePassword || '');
  if (!stored || !candidate) return false;
  if (!isRemoteOwnerPasswordHash(stored)) {
    return timingSafeStringEqual(stored, candidate);
  }
  const [, salt, expected] = stored.split('$');
  if (!salt || !expected) return false;
  const derived = crypto.scryptSync(candidate, salt, 64).toString('hex');
  return timingSafeStringEqual(expected, derived);
}

function normalizeBoolean(value, fallback) {
  if (value === undefined || value === null) return fallback;
  if (typeof value === 'boolean') return value;
  const normalized = String(value).trim().toLowerCase();
  if (['1', 'true', 'yes', 'on'].includes(normalized)) return true;
  if (['0', 'false', 'no', 'off'].includes(normalized)) return false;
  return fallback;
}

function normalizeInteger(value, fallback, min, max) {
  const parsed = Number.parseInt(String(value ?? ''), 10);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.max(min, Math.min(max, parsed));
}

function normalizeRemotePolicy(value, fallback = DEFAULT_REMOTE_ACCESS_SETTINGS.policy) {
  const normalized = String(value || '').trim().toLowerCase();
  if (normalized === 'anonymous_play') return normalized;
  if (normalized === 'public_browse_auth_to_play') return normalized;
  if (normalized === 'auth_required') return normalized;
  return fallback;
}

function normalizeClientId(value) {
  return String(value || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '')
    .slice(0, 32);
}

function normalizeAllowedClients(value = {}, fallback = DEFAULT_REMOTE_ACCESS_SETTINGS.allowedClients) {
  const raw = value && typeof value === 'object' ? value : {};
  const result = {};
  for (const key of Object.keys(DEFAULT_REMOTE_ACCESS_SETTINGS.allowedClients)) {
    result[key] = normalizeBoolean(raw[key], fallback[key] !== false);
  }
  return result;
}

function isRemoteClientAllowed(remoteSettings, clientId) {
  const normalizedClientId = normalizeClientId(clientId) || 'web';
  // The management console is an administrative surface, not a player client.
  // Keeping it outside allowedClients prevents disabling player web access from
  // locking administrators out of the control panel.
  if (normalizedClientId === 'management') return true;
  const normalizedSettings = normalizeRemoteAccessSettings(remoteSettings);
  return normalizedSettings.allowedClients[normalizedClientId] === true;
}

function normalizeRemoteAccessSettings(raw = {}, existing = DEFAULT_REMOTE_ACCESS_SETTINGS) {
  const source = raw && typeof raw === 'object' ? raw : {};
  const previous = existing && typeof existing === 'object' ? existing : DEFAULT_REMOTE_ACCESS_SETTINGS;
  const requestedOwnerPassword = String(source.ownerPassword || '');
  const previousOwnerPassword = String(previous.ownerPassword || '');
  return {
    policy: normalizeRemotePolicy(source.policy, previous.policy || DEFAULT_REMOTE_ACCESS_SETTINGS.policy),
    ownerUsername: String(source.ownerUsername || previous.ownerUsername || '').trim().slice(0, 80),
    ownerPassword: requestedOwnerPassword
      ? hashRemoteOwnerPassword(requestedOwnerPassword).slice(0, 256)
      : previousOwnerPassword.slice(0, 256),
    accessTokenTtlMinutes: normalizeInteger(
      source.accessTokenTtlMinutes,
      previous.accessTokenTtlMinutes || DEFAULT_REMOTE_ACCESS_SETTINGS.accessTokenTtlMinutes,
      5,
      24 * 60,
    ),
    refreshTokenTtlDays: normalizeInteger(
      source.refreshTokenTtlDays,
      previous.refreshTokenTtlDays || DEFAULT_REMOTE_ACCESS_SETTINGS.refreshTokenTtlDays,
      1,
      365,
    ),
    launchTokenTtlMinutes: normalizeInteger(
      source.launchTokenTtlMinutes,
      previous.launchTokenTtlMinutes || DEFAULT_REMOTE_ACCESS_SETTINGS.launchTokenTtlMinutes,
      5,
      24 * 60,
    ),
    ps5RequireLogin: normalizeBoolean(source.ps5RequireLogin, previous.ps5RequireLogin === true),
    allowedClients: normalizeAllowedClients(source.allowedClients, previous.allowedClients || DEFAULT_REMOTE_ACCESS_SETTINGS.allowedClients),
  };
}

function sanitizeRemoteAccessForAdmin(settings = {}) {
  const normalized = normalizeRemoteAccessSettings(settings);
  return {
    ...normalized,
    ownerPassword: '',
  };
}

function sanitizeRemoteAccessForPublic(settings = {}) {
  const normalized = normalizeRemoteAccessSettings(settings);
  return {
    policy: normalized.policy,
    allowedClients: normalized.allowedClients,
    accessTokenTtlMinutes: normalized.accessTokenTtlMinutes,
    launchTokenTtlMinutes: normalized.launchTokenTtlMinutes,
  };
}

function getRemoteStatePath(configDir) {
  return path.join(configDir, REMOTE_STATE_FILENAME);
}

function getRemoteStateLockPath(configDir) {
  return path.join(configDir, REMOTE_STATE_LOCK_FILENAME);
}

function createDefaultState() {
  return {
    version: 1,
    secret: crypto.randomBytes(32).toString('hex'),
    devices: {},
    refreshTokens: {},
    sessions: {},
    favorites: {},
    recents: {},
  };
}

function remoteStateError(message, code = 'REMOTE_STATE_INVALID') {
  const error = new Error(message);
  error.code = code;
  return error;
}

function waitSynchronously(milliseconds) {
  const bounded = Math.max(1, Math.floor(Number(milliseconds) || 1));
  try {
    Atomics.wait(REMOTE_STATE_WAIT_ARRAY, 0, 0, bounded);
  } catch {
    const deadline = Date.now() + bounded;
    while (Date.now() < deadline) {
      // Atomics.wait is available in supported Node runtimes. This bounded
      // fallback only protects startup on an unusual runtime.
    }
  }
}

function isRemoteStateMap(value) {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function normalizeRemoteStateMap(parsed, key) {
  const value = parsed[key];
  if (value === undefined || value === null) return {};
  if (!isRemoteStateMap(value)) {
    throw remoteStateError(`Remote access state field ${key} must be a JSON object`);
  }
  return value;
}

function normalizeLoadedRemoteState(parsed) {
  if (!isRemoteStateMap(parsed)) {
    throw remoteStateError('Remote access state must be a JSON object');
  }
  const secret = String(parsed.secret || '');
  if (!/^[a-f0-9]{64}$/i.test(secret)) {
    throw remoteStateError('Remote access state has an invalid signing secret');
  }
  return {
    ...parsed,
    version: Number.isSafeInteger(Number(parsed.version)) ? Number(parsed.version) : 1,
    secret,
    devices: normalizeRemoteStateMap(parsed, 'devices'),
    refreshTokens: normalizeRemoteStateMap(parsed, 'refreshTokens'),
    sessions: normalizeRemoteStateMap(parsed, 'sessions'),
    favorites: normalizeRemoteStateMap(parsed, 'favorites'),
    recents: normalizeRemoteStateMap(parsed, 'recents'),
  };
}

function readRemoteStateFile(statePath) {
  let descriptor;
  try {
    descriptor = fs.openSync(
      statePath,
      fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW || 0),
    );
  } catch (error) {
    if (error.code === 'ENOENT') return null;
    throw error;
  }
  try {
    const stat = fs.fstatSync(descriptor);
    if (!stat.isFile()) {
      throw remoteStateError('Remote access state is not a regular file');
    }
    if ((stat.mode & 0o777) !== REMOTE_STATE_FILE_MODE) {
      fs.fchmodSync(descriptor, REMOTE_STATE_FILE_MODE);
    }
    const raw = fs.readFileSync(descriptor, 'utf8');
    try {
      return normalizeLoadedRemoteState(JSON.parse(raw));
    } catch (error) {
      if (error?.code === 'REMOTE_STATE_INVALID') throw error;
      throw remoteStateError('Remote access state contains invalid JSON');
    }
  } finally {
    fs.closeSync(descriptor);
  }
}

function loadRemoteState(configDir) {
  const statePath = getRemoteStatePath(configDir);
  let lastError = null;
  for (let attempt = 0; attempt < REMOTE_STATE_READ_RETRIES; attempt += 1) {
    try {
      return readRemoteStateFile(statePath) || createDefaultState();
    } catch (error) {
      lastError = error;
      if (error?.code !== 'REMOTE_STATE_INVALID' || attempt === REMOTE_STATE_READ_RETRIES - 1) {
        throw error;
      }
      waitSynchronously(REMOTE_STATE_READ_RETRY_MS);
    }
  }
  throw lastError || remoteStateError('Remote access state could not be read');
}

function fsyncDirectory(directoryPath) {
  let descriptor;
  try {
    descriptor = fs.openSync(directoryPath, fs.constants.O_RDONLY);
    fs.fsyncSync(descriptor);
  } catch {
    // Some filesystems do not support directory fsync. The file itself was
    // already fsynced before its same-directory atomic rename.
  } finally {
    if (descriptor !== undefined) fs.closeSync(descriptor);
  }
}

function writeRemoteStateAtomic(configDir, state) {
  fs.mkdirSync(configDir, { recursive: true });
  const statePath = getRemoteStatePath(configDir);
  const tempPath = path.join(
    configDir,
    `.${REMOTE_STATE_FILENAME}.${process.pid}.${crypto.randomBytes(12).toString('hex')}.tmp`,
  );
  const serialized = `${JSON.stringify(state, null, 2)}\n`;
  let descriptor;
  try {
    descriptor = fs.openSync(
      tempPath,
      fs.constants.O_WRONLY | fs.constants.O_CREAT | fs.constants.O_EXCL,
      REMOTE_STATE_FILE_MODE,
    );
    fs.writeFileSync(descriptor, serialized, 'utf8');
    fs.fchmodSync(descriptor, REMOTE_STATE_FILE_MODE);
    fs.fsyncSync(descriptor);
    fs.closeSync(descriptor);
    descriptor = undefined;
    fs.renameSync(tempPath, statePath);
    fs.chmodSync(statePath, REMOTE_STATE_FILE_MODE);
    fsyncDirectory(configDir);
  } finally {
    if (descriptor !== undefined) {
      try { fs.closeSync(descriptor); } catch {}
    }
    try { fs.unlinkSync(tempPath); } catch {}
  }
}

function tryRecoverStaleRemoteStateLock(lockPath) {
  let stat;
  try {
    stat = fs.lstatSync(lockPath);
  } catch (error) {
    if (error.code === 'ENOENT') return true;
    throw error;
  }
  if (!stat.isFile() || stat.isSymbolicLink()) {
    throw remoteStateError('Remote access state lock is not a regular file', 'REMOTE_STATE_LOCK_INVALID');
  }
  if (Date.now() - stat.mtimeMs < REMOTE_STATE_LOCK_STALE_MS) return false;
  try {
    fs.unlinkSync(lockPath);
    return true;
  } catch (error) {
    if (error.code === 'ENOENT') return true;
    throw error;
  }
}

function acquireRemoteStateLock(configDir) {
  fs.mkdirSync(configDir, { recursive: true });
  const lockPath = getRemoteStateLockPath(configDir);
  const deadline = Date.now() + REMOTE_STATE_LOCK_TIMEOUT_MS;
  const nonce = crypto.randomBytes(16).toString('hex');
  while (true) {
    let descriptor;
    try {
      descriptor = fs.openSync(
        lockPath,
        fs.constants.O_WRONLY | fs.constants.O_CREAT | fs.constants.O_EXCL,
        REMOTE_STATE_FILE_MODE,
      );
      const record = `${JSON.stringify({ pid: process.pid, nonce, createdAt: new Date().toISOString() })}\n`;
      fs.writeFileSync(descriptor, record, 'utf8');
      fs.fchmodSync(descriptor, REMOTE_STATE_FILE_MODE);
      fs.fsyncSync(descriptor);
      return { descriptor, lockPath, nonce };
    } catch (error) {
      if (descriptor !== undefined) {
        try { fs.closeSync(descriptor); } catch {}
        try { fs.unlinkSync(lockPath); } catch {}
      }
      if (error.code !== 'EEXIST') throw error;
      if (tryRecoverStaleRemoteStateLock(lockPath)) continue;
      if (Date.now() >= deadline) {
        throw remoteStateError(
          `Timed out waiting for remote access state lock after ${REMOTE_STATE_LOCK_TIMEOUT_MS}ms`,
          'REMOTE_STATE_LOCK_TIMEOUT',
        );
      }
      waitSynchronously(Math.min(REMOTE_STATE_LOCK_RETRY_MS, Math.max(1, deadline - Date.now())));
    }
  }
}

function releaseRemoteStateLock(lock) {
  if (!lock) return;
  try { fs.closeSync(lock.descriptor); } catch {}
  let descriptor;
  try {
    descriptor = fs.openSync(
      lock.lockPath,
      fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW || 0),
    );
    const raw = fs.readFileSync(descriptor, 'utf8');
    const record = JSON.parse(raw);
    if (record?.nonce === lock.nonce) fs.unlinkSync(lock.lockPath);
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  } finally {
    if (descriptor !== undefined) {
      try { fs.closeSync(descriptor); } catch {}
    }
  }
}

function mutateRemoteState(configDir, callback) {
  // Security invariant: acquire the cross-process lock before loading state.
  // Loading first and locking only the final write would still allow two
  // containers to persist different stale snapshots and lose a revocation.
  const lock = acquireRemoteStateLock(configDir);
  try {
    const state = loadRemoteState(configDir);
    let changed = false;
    const result = callback(state, () => { changed = true; });
    if (changed) writeRemoteStateAtomic(configDir, state);
    return result;
  } finally {
    releaseRemoteStateLock(lock);
  }
}

function compactRemoteState(configDir, { now = Date.now(), retentionDays = 30 } = {}) {
  if (!Number.isFinite(now) || !Number.isInteger(retentionDays) || retentionDays < 1) {
    throw new TypeError('A valid time and positive retention period are required');
  }
  const cutoff = now - retentionDays * 24 * 60 * 60 * 1000;
  return mutateRemoteState(configDir, (state, markChanged) => {
    const removed = { refreshTokens: 0, sessions: 0 };
    const prune = (records, terminalField, activityField, kind) => {
      for (const [id, record] of Object.entries(records)) {
        if (!record || typeof record !== 'object') continue;
        const expires = Date.parse(record.expiresAt || '');
        const terminal = record[terminalField];
        if (!Number.isFinite(expires) || (!terminal && expires > now)) continue;
        const timestamps = [record.expiresAt, terminal, record[activityField]].filter(Boolean);
        const parsed = timestamps.map((value) => Date.parse(value));
        if (parsed.some((value) => !Number.isFinite(value))) continue;
        if (Math.max(...parsed) >= cutoff) continue;
        delete records[id];
        removed[kind] += 1;
      }
    };
    prune(state.refreshTokens, 'revokedAt', 'lastUsedAt', 'refreshTokens');
    prune(state.sessions, 'endedAt', 'lastSeenAt', 'sessions');
    if (removed.refreshTokens || removed.sessions) markChanged();
    return removed;
  });
}

function hashToken(secret, token) {
  return crypto.createHmac('sha256', secret).update(String(token || '')).digest('hex');
}

function base64urlEncode(value) {
  return Buffer.from(value).toString('base64url');
}

function base64urlDecode(value) {
  return Buffer.from(value, 'base64url').toString('utf8');
}

function signToken(secret, payload) {
  const body = base64urlEncode(JSON.stringify(payload));
  const signature = crypto.createHmac('sha256', secret).update(body).digest('base64url');
  return `${body}.${signature}`;
}

function verifyToken(secret, token, expectedType = '') {
  const raw = String(token || '').trim();
  if (!raw.includes('.')) return null;
  const [body, signature] = raw.split('.');
  if (!body || !signature) return null;
  const expected = crypto.createHmac('sha256', secret).update(body).digest('base64url');
  const signatureBuffer = Buffer.from(signature);
  const expectedBuffer = Buffer.from(expected);
  if (
    signatureBuffer.length !== expectedBuffer.length
    || !crypto.timingSafeEqual(signatureBuffer, expectedBuffer)
  ) return null;
  try {
    const payload = JSON.parse(base64urlDecode(body));
    if (!payload || typeof payload !== 'object') return null;
    if (expectedType && payload.type !== expectedType) return null;
    if (Number(payload.exp || 0) < Date.now()) return null;
    return payload;
  } catch {
    return null;
  }
}

function sanitizeDeviceLabel(value, fallback = 'Remote Device') {
  return String(value || fallback).trim().slice(0, 80) || fallback;
}

function normalizeRemoteDeviceIdentity({
  deviceName = '',
  name = '',
  platform = 'web',
  clientId = 'web',
  userAgent = '',
  userId = 'owner',
} = {}) {
  const normalizedClientId = normalizeClientId(clientId) || 'web';
  return {
    name: sanitizeDeviceLabel(deviceName || name),
    platform: String(platform || normalizedClientId).trim().slice(0, 40) || normalizedClientId,
    clientId: normalizedClientId,
    userId: String(userId || 'owner').trim().slice(0, 80) || 'owner',
    userAgent: String(userAgent || '').trim().slice(0, 240),
  };
}

function remoteDeviceEndpointKey(device = {}) {
  const identity = normalizeRemoteDeviceIdentity(device);
  return JSON.stringify([
    identity.name.toLocaleLowerCase('en-US'),
    identity.platform.toLocaleLowerCase('en-US'),
    identity.clientId,
    identity.userAgent,
  ]);
}

function normalizeRemoteOwnerIds(value) {
  const values = Array.isArray(value) ? value : [value];
  return new Set(values
    .map((entry) => String(entry || '').trim())
    .filter(Boolean));
}

function isActiveRemoteRefreshToken(record, at = Date.now()) {
  return Boolean(
    record
    && !record.revokedAt
    && Number.isFinite(Date.parse(record.expiresAt || ''))
    && Date.parse(record.expiresAt || '') > at
  );
}

function createRemoteDeviceInState(state, {
  deviceName = 'Remote Device',
  platform = 'web',
  clientId = 'web',
  userAgent = '',
  userId = 'owner',
} = {}) {
  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  const identity = normalizeRemoteDeviceIdentity({
    deviceName,
    platform,
    clientId,
    userAgent,
    userId,
  });
  state.devices[id] = {
    id,
    ...identity,
    createdAt: now,
    lastSeenAt: now,
    revokedAt: '',
  };
  return state.devices[id];
}

function createRemoteDevice(configDir, identity = {}) {
  return mutateRemoteState(configDir, (state, markChanged) => {
    const device = createRemoteDeviceInState(state, identity);
    markChanged();
    return device;
  });
}

// Household login already checked LAN, pairing grant and profile authorization.
// Keep creation + token issuance inside one existing cross-process transaction.
// No reuse: a device name/user-agent is not an authenticated device identity.
function createRemoteDeviceWithAuthTokens(configDir, remoteSettings, identity = {}, user = {}, authContext = {}) {
  return mutateRemoteState(configDir, (state, markChanged) => {
    const device = createRemoteDeviceInState(state, identity);
    const tokens = issueRemoteAuthTokensInState(state, remoteSettings, device, user, authContext);
    markChanged();
    return { device: state.devices[device.id], tokens };
  });
}

function getRemoteDevice(configDir, deviceId) {
  const state = loadRemoteState(configDir);
  return state.devices[String(deviceId || '').trim()] || null;
}

function touchRemoteDevice(configDir, deviceId, patch = {}) {
  return mutateRemoteState(configDir, (state, markChanged) => {
    const device = state.devices[String(deviceId || '').trim()];
    if (!device) return null;
    state.devices[device.id] = {
      ...device,
      ...patch,
      id: device.id,
      lastSeenAt: new Date().toISOString(),
    };
    markChanged();
    return state.devices[device.id];
  });
}

function listRemoteDevices(configDir, userId = '') {
  const state = loadRemoteState(configDir);
  return Object.values(state.devices)
    .filter((device) => !userId || String(device.userId || 'owner') === String(userId))
    .sort((a, b) => String(b.lastSeenAt || '').localeCompare(String(a.lastSeenAt || '')));
}

function findReusableRemoteDevice(configDir, identity = {}) {
  const state = loadRemoteState(configDir);
  const desired = normalizeRemoteDeviceIdentity(identity);
  const endpointKey = remoteDeviceEndpointKey(desired);
  const activeDeviceIds = new Set(Object.values(state.refreshTokens)
    .filter((record) => isActiveRemoteRefreshToken(record))
    .map((record) => String(record.deviceId || ''))
    .filter(Boolean));
  return Object.values(state.devices)
    .filter((device) => (
      device
      && !device.revokedAt
      && String(device.userId || 'owner') === desired.userId
      && remoteDeviceEndpointKey(device) === endpointKey
    ))
    .sort((left, right) => {
      const activeDifference = Number(activeDeviceIds.has(right.id)) - Number(activeDeviceIds.has(left.id));
      if (activeDifference) return activeDifference;
      return String(right.lastSeenAt || '').localeCompare(String(left.lastSeenAt || ''));
    })[0] || null;
}

function listRemoteDeviceSessions(configDir, userIds = '', { includeDeviceIds = [] } = {}) {
  const state = loadRemoteState(configDir);
  const owners = normalizeRemoteOwnerIds(userIds);
  const included = new Set((Array.isArray(includeDeviceIds) ? includeDeviceIds : [includeDeviceIds])
    .map((entry) => String(entry || '').trim())
    .filter(Boolean));
  const activeByDevice = new Map();
  for (const record of Object.values(state.refreshTokens)) {
    if (!isActiveRemoteRefreshToken(record)) continue;
    const deviceId = String(record.deviceId || '').trim();
    const current = activeByDevice.get(deviceId) || { count: 0, lastUsedAt: '' };
    activeByDevice.set(deviceId, {
      count: current.count + 1,
      lastUsedAt: [current.lastUsedAt, record.lastUsedAt, record.createdAt]
        .filter(Boolean)
        .sort()
        .at(-1) || '',
    });
  }

  const groups = new Map();
  for (const device of Object.values(state.devices)) {
    if (!device || device.revokedAt) continue;
    if (owners.size && !owners.has(String(device.userId || 'owner'))) continue;
    const active = activeByDevice.get(device.id);
    const isIncluded = included.has(device.id);
    if (!active && !isIncluded) continue;
    const endpointKey = remoteDeviceEndpointKey(device);
    const candidateLastSeen = [device.lastSeenAt, active?.lastUsedAt].filter(Boolean).sort().at(-1) || '';
    const existing = groups.get(endpointKey);
    if (!existing) {
      groups.set(endpointKey, {
        ...device,
        createdAt: device.createdAt || '',
        lastSeenAt: candidateLastSeen,
        activeCredentialCount: active?.count || 0,
        relatedDeviceIds: [device.id],
        current: isIncluded,
      });
      continue;
    }
    const shouldSelectCandidate = (isIncluded && !existing.current)
      || (isIncluded === existing.current && candidateLastSeen > String(existing.lastSeenAt || ''));
    const selected = shouldSelectCandidate ? { ...device } : existing;
    groups.set(endpointKey, {
      ...selected,
      createdAt: [existing.createdAt, device.createdAt].filter(Boolean).sort()[0] || '',
      lastSeenAt: [existing.lastSeenAt, candidateLastSeen].filter(Boolean).sort().at(-1) || '',
      activeCredentialCount: existing.activeCredentialCount + (active?.count || 0),
      relatedDeviceIds: [...existing.relatedDeviceIds, device.id],
      current: existing.current || isIncluded,
    });
  }
  return [...groups.values()].sort((left, right) => {
    if (left.current !== right.current) return left.current ? -1 : 1;
    return String(right.lastSeenAt || '').localeCompare(String(left.lastSeenAt || ''));
  });
}

function revokeRemoteDeviceSessionGroup(configDir, deviceId, userIds = '') {
  const targetId = String(deviceId || '').trim();
  const owners = normalizeRemoteOwnerIds(userIds);
  return mutateRemoteState(configDir, (state, markChanged) => {
    const target = state.devices[targetId];
    if (!target || target.revokedAt) return [];
    if (owners.size && !owners.has(String(target.userId || 'owner'))) return [];
    const endpointKey = remoteDeviceEndpointKey(target);
    const revoked = [];
    const revokedAt = new Date().toISOString();
    for (const device of Object.values(state.devices)) {
      if (!device || device.revokedAt) continue;
      if (owners.size && !owners.has(String(device.userId || 'owner'))) continue;
      if (remoteDeviceEndpointKey(device) !== endpointKey) continue;
      revoked.push(revokeRemoteDeviceInState(state, device.id, revokedAt));
    }
    if (revoked.length) markChanged();
    return revoked;
  });
}

function revokeRemoteDevice(configDir, deviceId) {
  return mutateRemoteState(configDir, (state, markChanged) => {
    const device = state.devices[String(deviceId || '').trim()];
    if (!device) return null;
    revokeRemoteDeviceInState(state, device.id);
    markChanged();
    return state.devices[device.id];
  });
}

function revokeRemoteDeviceInState(state, deviceId, revokedAt = new Date().toISOString()) {
  const device = state.devices[String(deviceId || '').trim()];
  if (!device) return null;
  state.devices[device.id] = {
    ...device,
    revokedAt: device.revokedAt || revokedAt,
    lastSeenAt: revokedAt,
  };
  for (const record of Object.values(state.refreshTokens)) {
    if (record?.deviceId === device.id && !record.revokedAt) record.revokedAt = revokedAt;
  }
  for (const session of Object.values(state.sessions)) {
    if (session?.deviceId === device.id && !session.endedAt) {
      session.endedAt = revokedAt;
      session.lastSeenAt = revokedAt;
      session.status = 'revoked';
    }
  }
  return state.devices[device.id];
}

function revokeRemoteDevicesByClientIds(configDir, clientIds, { exceptDeviceIds = [] } = {}) {
  const clients = new Set((Array.isArray(clientIds) ? clientIds : [clientIds])
    .map(normalizeClientId)
    .filter((clientId) => clientId && clientId !== 'management'));
  const except = new Set((Array.isArray(exceptDeviceIds) ? exceptDeviceIds : [exceptDeviceIds])
    .map((value) => String(value || '').trim())
    .filter(Boolean));
  if (!clients.size) return [];
  return mutateRemoteState(configDir, (state, markChanged) => {
    const revoked = [];
    const revokedAt = new Date().toISOString();
    for (const device of Object.values(state.devices)) {
      if (!device || device.revokedAt || except.has(device.id)) continue;
      if (!clients.has(normalizeClientId(device.clientId) || 'web')) continue;
      revoked.push(revokeRemoteDeviceInState(state, device.id, revokedAt));
    }
    if (revoked.length) markChanged();
    return revoked;
  });
}

function issueRemoteAuthTokensInState(state, remoteSettings, device, user = {}, authContext = {}) {
  const storedDevice = state.devices[String(device?.id || '').trim()];
  if (!storedDevice || storedDevice.revokedAt) {
    throw remoteStateError('Cannot issue tokens for an unknown or revoked device', 'REMOTE_DEVICE_INVALID');
  }
  if (!isRemoteClientAllowed(remoteSettings, storedDevice.clientId)) {
    throw remoteStateError('Remote client is not allowed by policy', 'REMOTE_CLIENT_DISABLED');
  }
  const now = Date.now();
  const normalizedSettings = normalizeRemoteAccessSettings(remoteSettings);
  const accessExp = now + (normalizedSettings.accessTokenTtlMinutes * 60 * 1000);
  const refreshExp = now + (normalizedSettings.refreshTokenTtlDays * 24 * 60 * 60 * 1000);
  const userId = String(user.id || storedDevice.userId || 'owner').trim().slice(0, 80) || 'owner';
  const username = String(user.username || '').trim().slice(0, 80);
  const role = user.role === 'admin' ? 'admin' : 'player';
  const authOrigin = authContext.authOrigin === 'lan_pair' ? 'lan_pair' : 'password';
  const pairId = authOrigin === 'lan_pair' ? String(authContext.pairId || '') : '';
  if (authOrigin === 'lan_pair' && !pairId) {
    throw remoteStateError('LAN pairing identity is required', 'REMOTE_PAIRING_INVALID');
  }
  const accessPayload = {
    type: 'access',
    sub: userId,
    deviceId: storedDevice.id,
    username,
    role,
    clientId: storedDevice.clientId,
    platform: storedDevice.platform,
    authOrigin,
    pairId,
    exp: accessExp,
  };
  const accessToken = signToken(state.secret, accessPayload);
  const refreshToken = crypto.randomBytes(32).toString('base64url');
  const refreshId = crypto.randomUUID();
  state.refreshTokens[refreshId] = {
    id: refreshId,
    tokenHash: hashToken(state.secret, refreshToken),
    deviceId: storedDevice.id,
    userId,
    username,
    role,
    clientId: storedDevice.clientId,
    authOrigin,
    pairId,
    createdAt: new Date(now).toISOString(),
    expiresAt: new Date(refreshExp).toISOString(),
    revokedAt: '',
    lastUsedAt: new Date(now).toISOString(),
  };
  state.devices[storedDevice.id] = {
    ...storedDevice,
    userId,
    lastSeenAt: new Date(now).toISOString(),
  };
  return {
    accessToken,
    accessTokenExpiresAt: new Date(accessExp).toISOString(),
    refreshToken,
    refreshTokenExpiresAt: new Date(refreshExp).toISOString(),
  };
}

function issueRemoteAuthTokens(configDir, remoteSettings, device, user = {}, {
  replaceExistingForDevice = false,
  authOrigin = 'password',
  pairId = '',
} = {}) {
  return mutateRemoteState(configDir, (state, markChanged) => {
    if (replaceExistingForDevice) {
      const revokedAt = new Date().toISOString();
      for (const record of Object.values(state.refreshTokens)) {
        if (record?.deviceId === device?.id && isActiveRemoteRefreshToken(record)) {
          record.revokedAt = revokedAt;
        }
      }
    }
    const tokens = issueRemoteAuthTokensInState(state, remoteSettings, device, user, { authOrigin, pairId });
    markChanged();
    return tokens;
  });
}

function inspectRemoteRefreshToken(configDir, refreshToken) {
  const state = loadRemoteState(configDir);
  const tokenHash = hashToken(state.secret, refreshToken);
  const record = Object.values(state.refreshTokens).find((entry) => (
    entry?.tokenHash === tokenHash
    && !entry.revokedAt
    && Date.parse(entry.expiresAt || '') > Date.now()
  ));
  if (!record || !state.devices[record.deviceId] || state.devices[record.deviceId].revokedAt) return null;
  return {
    authOrigin: record.authOrigin === 'lan_pair' ? 'lan_pair' : 'password',
    pairId: String(record.pairId || ''),
    userId: String(record.userId || ''),
    clientId: String(record.clientId || ''),
  };
}

function refreshRemoteAuthTokens(configDir, remoteSettings, refreshToken, { allowLanPair = false } = {}) {
  return mutateRemoteState(configDir, (state, markChanged) => {
    const tokenHash = hashToken(state.secret, refreshToken);
    const match = Object.values(state.refreshTokens).find((record) => (
      record?.tokenHash === tokenHash
      && !record.revokedAt
      && Date.parse(record.expiresAt || '') > Date.now()
    ));
    if (!match) return null;
    if (match.authOrigin === 'lan_pair' && !allowLanPair) return null;
    const device = state.devices[match.deviceId];
    if (!device || device.revokedAt) return null;
    if (!isRemoteClientAllowed(remoteSettings, device.clientId)) {
      revokeRemoteDeviceInState(state, device.id);
      markChanged();
      return null;
    }
    match.revokedAt = new Date().toISOString();
    const user = {
      id: String(match.userId || device.userId || 'owner'),
      username: String(match.username || ''),
      role: match.role === 'admin' ? 'admin' : 'player',
      authOrigin: match.authOrigin === 'lan_pair' ? 'lan_pair' : 'password',
      pairId: String(match.pairId || ''),
    };
    const tokens = issueRemoteAuthTokensInState(state, remoteSettings, device, user, user);
    markChanged();
    return {
      device: state.devices[device.id],
      user,
      tokens,
    };
  });
}

function revokeRemoteRefreshToken(configDir, refreshToken) {
  return mutateRemoteState(configDir, (state, markChanged) => {
    const tokenHash = hashToken(state.secret, refreshToken);
    let revoked = false;
    const revokedAt = new Date().toISOString();
    for (const record of Object.values(state.refreshTokens)) {
      if (record?.tokenHash === tokenHash && !record.revokedAt) {
        record.revokedAt = revokedAt;
        revoked = true;
      }
    }
    if (revoked) markChanged();
    return revoked;
  });
}

function verifyRemoteAccessToken(configDir, accessToken, remoteSettings = null) {
  const state = loadRemoteState(configDir);
  const payload = verifyToken(state.secret, accessToken, 'access');
  if (!payload) return null;
  const device = state.devices[payload.deviceId];
  if (!device || device.revokedAt) return null;
  if (String(device.userId || 'owner') !== String(payload.sub || 'owner')) return null;
  if (remoteSettings && !isRemoteClientAllowed(remoteSettings, device.clientId)) return null;
  return {
    payload,
    device,
  };
}

function createRemoteLaunchSession(configDir, remoteSettings, {
  deviceId,
  userId = '',
  systemId,
  gameKey,
  title,
  policy,
  controlProfile,
  keyboardMode,
  orientationHint,
  clientId,
  effectivePreferences = null,
  authOrigin = 'password',
  pairId = '',
} = {}) {
  return mutateRemoteState(configDir, (state, markChanged) => {
    const storedDevice = state.devices[String(deviceId || '').trim()];
    if (!storedDevice || storedDevice.revokedAt) {
      throw remoteStateError('Cannot launch from an unknown or revoked device', 'REMOTE_DEVICE_INVALID');
    }
    const normalizedClientId = normalizeClientId(clientId || storedDevice.clientId) || 'web';
    if (normalizedClientId !== (normalizeClientId(storedDevice.clientId) || 'web')) {
      throw remoteStateError('Launch client does not match its device', 'REMOTE_CLIENT_MISMATCH');
    }
    if (!isRemoteClientAllowed(remoteSettings, normalizedClientId)) {
      throw remoteStateError('Remote client is not allowed by policy', 'REMOTE_CLIENT_DISABLED');
    }
    const sessionId = crypto.randomUUID();
    const now = Date.now();
    const normalizedSettings = normalizeRemoteAccessSettings(remoteSettings);
    const exp = now + normalizedSettings.launchTokenTtlMinutes * 60 * 1000;
    const token = signToken(state.secret, {
      type: 'launch',
      sessionId,
      deviceId,
      userId: String(userId || ''),
      authOrigin: authOrigin === 'lan_pair' ? 'lan_pair' : 'password',
      pairId: authOrigin === 'lan_pair' ? String(pairId || '') : '',
      systemId,
      gameKey,
      exp,
    });
    state.sessions[sessionId] = {
      id: sessionId,
      deviceId,
      userId: String(userId || ''),
      authOrigin: authOrigin === 'lan_pair' ? 'lan_pair' : 'password',
      pairId: authOrigin === 'lan_pair' ? String(pairId || '') : '',
      clientId: normalizedClientId,
      systemId: String(systemId || ''),
      gameKey: String(gameKey || ''),
      title: String(title || gameKey || ''),
      policy: String(policy || normalizedSettings.policy || ''),
      controlProfile: String(controlProfile || ''),
      keyboardMode: String(keyboardMode || ''),
      orientationHint: String(orientationHint || ''),
      effectivePreferences: sanitizeEffectivePreferences(effectivePreferences),
      startedAt: new Date(now).toISOString(),
      expiresAt: new Date(exp).toISOString(),
      lastSeenAt: new Date(now).toISOString(),
      endedAt: '',
      status: 'active',
      launchTokenHash: hashToken(state.secret, token),
    };
    markChanged();
    return {
      session: state.sessions[sessionId],
      launchToken: token,
    };
  });
}

function verifyRemoteLaunchToken(configDir, launchToken, sessionId = '', remoteSettings = null) {
  const state = loadRemoteState(configDir);
  const payload = verifyToken(state.secret, launchToken, 'launch');
  if (!payload) return null;
  const session = state.sessions[payload.sessionId];
  if (!session || session.endedAt || session.status !== 'active') return null;
  if (sessionId && session.id !== sessionId) return null;
  const suppliedHash = hashToken(state.secret, launchToken);
  const previousTokenStillValid = Number(session.previousLaunchTokenExpiresAt || 0) > Date.now()
    && suppliedHash === session.previousLaunchTokenHash;
  if (suppliedHash !== session.launchTokenHash && !previousTokenStillValid) return null;
  const device = state.devices[session.deviceId];
  if (!device || device.revokedAt) return null;
  if (remoteSettings && !isRemoteClientAllowed(remoteSettings, session.clientId || device.clientId)) return null;
  return {
    payload,
    session,
  };
}

function issueRemoteDesktopStreamToken(configDir, launchToken, sessionId, remoteSettings) {
  const verified = verifyRemoteLaunchToken(configDir, launchToken, sessionId, remoteSettings);
  if (!verified || !['desktop-windows', 'desktop-macos'].includes(verified.session.clientId)) return null;
  return mutateRemoteState(configDir, (state, markChanged) => {
    const session = state.sessions[sessionId];
    if (!session || session.endedAt || session.status !== 'active') return null;
    const exp = Date.now() + 12 * 60 * 60 * 1000;
    const token = signToken(state.secret, {
      type: 'desktop-stream',
      sessionId,
      deviceId: session.deviceId,
      exp,
    });
    state.sessions[sessionId] = {
      ...session,
      streamTokenHash: hashToken(state.secret, token),
      streamTokenExpiresAt: new Date(exp).toISOString(),
    };
    markChanged();
    return { token, expiresAt: new Date(exp).toISOString() };
  });
}

function verifyRemoteDesktopStreamToken(configDir, token, sessionId, remoteSettings) {
  const state = loadRemoteState(configDir);
  const payload = verifyToken(state.secret, token, 'desktop-stream');
  if (!payload || payload.sessionId !== sessionId) return null;
  const session = state.sessions[sessionId];
  if (!session || session.endedAt || session.status !== 'active'
    || !['desktop-windows', 'desktop-macos'].includes(session.clientId)
    || payload.deviceId !== session.deviceId
    || !timingSafeStringEqual(hashToken(state.secret, token), session.streamTokenHash)) return null;
  const device = state.devices[session.deviceId];
  if (!device || device.revokedAt || !isRemoteClientAllowed(remoteSettings, session.clientId)) return null;
  return { session, device };
}

function renewRemoteLaunchSession(configDir, remoteSettings, sessionId, expectedUserId = '') {
  return mutateRemoteState(configDir, (state, markChanged) => {
    const session = state.sessions[String(sessionId || '').trim()];
    if (!session || session.endedAt || session.status !== 'active') return null;
    if (expectedUserId && String(session.userId || '') !== String(expectedUserId)) return null;
    const device = state.devices[session.deviceId];
    if (!device || device.revokedAt) return null;
    const normalizedSettings = normalizeRemoteAccessSettings(remoteSettings);
    if (!isRemoteClientAllowed(normalizedSettings, session.clientId || device.clientId)) return null;

    const now = Date.now();
    const exp = now + normalizedSettings.launchTokenTtlMinutes * 60 * 1000;
    const token = signToken(state.secret, {
      type: 'launch',
      sessionId: session.id,
      deviceId: session.deviceId,
      userId: String(session.userId || ''),
      systemId: session.systemId,
      gameKey: session.gameKey,
      exp,
    });
    const renewedSession = {
      ...session,
      expiresAt: new Date(exp).toISOString(),
      lastSeenAt: new Date(now).toISOString(),
      previousLaunchTokenHash: session.launchTokenHash,
      previousLaunchTokenExpiresAt: now + 2 * 60 * 1000,
      launchTokenHash: hashToken(state.secret, token),
    };
    state.sessions[session.id] = renewedSession;
    markChanged();
    return {
      session: renewedSession,
      launchToken: token,
      launchTokenExpiresAt: renewedSession.expiresAt,
    };
  });
}

function validateRemoteCheatSessionAccess(verified, expectedUserId = '') {
  if (!verified?.session) {
    return { statusCode: 401, error: 'A valid launch token is required', code: 'REMOTE_LAUNCH_TOKEN_REQUIRED' };
  }
  if (expectedUserId && String(verified.session.userId || '') !== String(expectedUserId)) {
    return { statusCode: 403, error: 'This launch session belongs to a different account', code: 'REMOTE_SESSION_OWNER_MISMATCH' };
  }
  if (verified.session.userId
      && verified.session.effectivePreferences?.effective?.['gameplay.cheatsEnabled'] !== true) {
    return { statusCode: 403, error: 'Cheats are disabled for this account or game', code: 'REMOTE_CHEATS_DISABLED' };
  }
  return null;
}

function sanitizeEffectivePreferences(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  try {
    const serialized = JSON.stringify(value);
    if (Buffer.byteLength(serialized, 'utf8') > 16 * 1024) return null;
    return JSON.parse(serialized);
  } catch {
    return null;
  }
}

function touchRemoteSession(configDir, sessionId, patch = {}, expectedUserId = '') {
  return mutateRemoteState(configDir, (state, markChanged) => {
    const session = state.sessions[String(sessionId || '').trim()];
    if (!session) return null;
    if (expectedUserId && String(session.userId || '') !== String(expectedUserId)) return null;
    state.sessions[session.id] = {
      ...session,
      ...patch,
      id: session.id,
      lastSeenAt: new Date().toISOString(),
    };
    markChanged();
    return state.sessions[session.id];
  });
}

function endRemoteSession(configDir, sessionId, status = 'ended', expectedUserId = '') {
  return mutateRemoteState(configDir, (state, markChanged) => {
    const session = state.sessions[String(sessionId || '').trim()];
    if (!session) return null;
    if (expectedUserId && String(session.userId || '') !== String(expectedUserId)) return null;
    state.sessions[session.id] = {
      ...session,
      status,
      endedAt: new Date().toISOString(),
      lastSeenAt: new Date().toISOString(),
    };
    markChanged();
    return state.sessions[session.id];
  });
}

function recordRemoteRecent(configDir, userId, entry) {
  return mutateRemoteState(configDir, (state, markChanged) => {
    const key = String(userId || 'owner') || 'owner';
    const nextEntry = {
      ...entry,
      playedAt: new Date().toISOString(),
    };
    const existing = Array.isArray(state.recents[key]) ? state.recents[key] : [];
    const filtered = existing.filter((item) => `${item.systemId}:${item.gameKey}` !== `${nextEntry.systemId}:${nextEntry.gameKey}`);
    state.recents[key] = [nextEntry, ...filtered].slice(0, 40);
    markChanged();
    return state.recents[key];
  });
}

function getRemoteRecents(configDir, userId) {
  const state = loadRemoteState(configDir);
  return Array.isArray(state.recents[String(userId || 'owner')]) ? state.recents[String(userId || 'owner')] : [];
}

function listRemoteFavorites(configDir, userId) {
  const state = loadRemoteState(configDir);
  return Array.isArray(state.favorites[String(userId || 'owner')]) ? state.favorites[String(userId || 'owner')] : [];
}

function setRemoteFavorite(configDir, userId, favorite, enabled) {
  return mutateRemoteState(configDir, (state, markChanged) => {
    const key = String(userId || 'owner') || 'owner';
    const existing = Array.isArray(state.favorites[key]) ? state.favorites[key] : [];
    const favoriteKey = `${favorite.systemId}:${favorite.gameKey}`;
    const filtered = existing.filter((item) => `${item.systemId}:${item.gameKey}` !== favoriteKey);
    if (enabled) {
      state.favorites[key] = [
        {
          ...favorite,
          addedAt: new Date().toISOString(),
        },
        ...filtered,
      ].slice(0, 200);
    } else {
      state.favorites[key] = filtered;
    }
    markChanged();
    return state.favorites[key];
  });
}

module.exports = {
  DEFAULT_REMOTE_ACCESS_SETTINGS,
  normalizeRemoteAccessSettings,
  normalizeRemotePolicy,
  normalizeClientId,
  isRemoteClientAllowed,
  sanitizeRemoteAccessForAdmin,
  sanitizeRemoteAccessForPublic,
  createRemoteDevice,
  createRemoteDeviceWithAuthTokens,
  getRemoteDevice,
  touchRemoteDevice,
  listRemoteDevices,
  findReusableRemoteDevice,
  listRemoteDeviceSessions,
  revokeRemoteDevice,
  revokeRemoteDeviceSessionGroup,
  revokeRemoteDevicesByClientIds,
  issueRemoteAuthTokens,
  inspectRemoteRefreshToken,
  refreshRemoteAuthTokens,
  revokeRemoteRefreshToken,
  verifyRemoteOwnerPassword,
  verifyRemoteAccessToken,
  createRemoteLaunchSession,
  verifyRemoteLaunchToken,
  issueRemoteDesktopStreamToken,
  verifyRemoteDesktopStreamToken,
  renewRemoteLaunchSession,
  validateRemoteCheatSessionAccess,
  touchRemoteSession,
  endRemoteSession,
  recordRemoteRecent,
  getRemoteRecents,
  listRemoteFavorites,
  setRemoteFavorite,
  compactRemoteState,
};
