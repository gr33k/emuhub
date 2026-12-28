const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { DatabaseSync } = require('node:sqlite');

const DATABASE_FILENAME = 'emuhub-users.sqlite';
const ENCRYPTION_KEY_FILENAME = 'account-store.key';
const LEGACY_MIGRATION_SOURCE = 'legacy-remote-access-v1';
const MAX_LEGACY_JSON_BYTES = 16 * 1024 * 1024;
const DEFAULT_PREFERENCE_ALLOWLIST_VERSION = 6;
const DATABASE_INIT_RETRY_ATTEMPTS = 40;
const DATABASE_INIT_RETRY_MS = 150;
const DATABASE_INIT_WAIT_ARRAY = new Int32Array(new SharedArrayBuffer(4));

function isSqliteBusyError(error) {
  return Number(error?.errcode) === 5
    || error?.code === 'SQLITE_BUSY'
    || /database is (?:locked|busy)/i.test(String(error?.message || ''));
}

function waitForDatabaseUnlock() {
  try {
    Atomics.wait(DATABASE_INIT_WAIT_ARRAY, 0, 0, DATABASE_INIT_RETRY_MS);
  } catch {
    const deadline = Date.now() + DATABASE_INIT_RETRY_MS;
    while (Date.now() < deadline) {
      // Supported Node runtimes provide Atomics.wait. This bounded fallback is
      // only for unusual runtimes and runs during process initialization.
    }
  }
}

function runDatabaseInitializationWithRetry(callback) {
  for (let attempt = 1; attempt <= DATABASE_INIT_RETRY_ATTEMPTS; attempt += 1) {
    try {
      return callback();
    } catch (error) {
      if (!isSqliteBusyError(error) || attempt === DATABASE_INIT_RETRY_ATTEMPTS) throw error;
      waitForDatabaseUnlock();
    }
  }
  return undefined;
}

function hardenDatabaseFileModes(databasePath) {
  if (!databasePath || databasePath === ':memory:') return;
  for (const suffix of ['', '-wal', '-shm']) {
    const candidate = `${databasePath}${suffix}`;
    try {
      fs.chmodSync(candidate, 0o600);
    } catch (error) {
      if (error?.code !== 'ENOENT') throw error;
    }
  }
}

const PLAYER_KEYBOARD_MODES = new Set(['raw', 'retropad']);
const PLAYER_CONTROLLER_PROFILES = new Set([
  'automatic',
  '8bitdo-standard',
  'modern-gamepad',
  'arcade-stick',
  'keyboard-only',
]);
const PLAYER_ASPECT_RATIOS = new Set(['core', '4:3', '16:9', 'pixel-perfect', 'stretch']);
const PLAYER_ACHIEVEMENT_MODES = new Set(['softcore', 'hardcore']);
const POPUP_STYLES = new Set(['detailed', 'compact', 'off']);

function resolveAchievementPopupStyle(player, server) {
  if (POPUP_STYLES.has(player)) return player;
  return POPUP_STYLES.has(server) ? server : 'detailed';
}
const PLAYER_PORTAL_THEMES = new Set(['emuhub', 'modern', 'arcade', 'sixteen-bit', 'ultraviolet', 'emerald', 'gold', 'matrix']);
const PLAYER_LOGIN_THEME_MODES = new Set(['modern', 'profile']);
const PLAYER_RUNTIME_SHADERS = new Set([
  '2xScaleHQ.glslp',
  '4xScaleHQ.glslp',
  'authentic_gbc_fast.glslp',
  'crt-easymode.glslp',
  'crt-aperture.glslp',
  'crt-beam',
  'crt-geom.glslp',
  'crt-lottes',
  'crt-mattias.glslp',
  'crt-zfast',
  'dot.glslp',
  'ds-hybrid-sabr.glslp',
  'gameboy-light.glslp',
  'gameboy-pocket.glslp',
  'gameboy.glslp',
  'gb-dot-matrix-DMG.glslp',
  'gb-dot-matrix-light.glslp',
  'gb-dot-matrix-pocket.glslp',
  'gb-dot-matrix-white.glslp',
  'gb-palette-dmg.glslp',
  'gb-palette-light.glslp',
  'gb-palette-pocket.glslp',
  'gba-color.glslp',
  'gbc-color.glslp',
  'gbc-gambatte-color.glslp',
  'lcd-shader-gba-color.glslp',
  'lcd-shader-gbc-color.glslp',
  'lcd-shader-nds-color.glslp',
  'lcd-shader-psp-color.glslp',
  'lcd-shader-vba-color.glslp',
  'lcd-shader.glslp',
  'nds-color.glslp',
  'nds.glslp',
  'psp-color.glslp',
  'vba-color.glslp',
  'zfast-lcd.glslp',
]);

const DEFAULT_EFFECTIVE_PREFERENCES = Object.freeze({
  'achievements.mode': 'softcore',
  'achievements.popupStyle': 'detailed',
  'achievements.syncEnabled': true,
  'cloudSaves.enabled': true,
  'audio.volume': 0.8,
  'controls.keyboardMode': 'raw',
  'controls.profile': 'automatic',
  'gameplay.cheatsEnabled': false,
  'gameplay.fastForwardRate': 2,
  'gameplay.rewindEnabled': false,
  'video.aspectRatio': 'core',
  'video.shader': 'crt-easymode.glslp',
  'video.shaderEnabled': false,
});

const DEFAULT_PREFERENCE_ALLOWLIST = Object.freeze({
  'achievements.mode': (value) => PLAYER_ACHIEVEMENT_MODES.has(value),
  'achievements.popupStyle': (value) => value === 'inherit' || POPUP_STYLES.has(value),
  'achievements.syncEnabled': isBoolean,
  'cloudSaves.enabled': isBoolean,
  'audio.volume': (value) => Number.isFinite(value) && value >= 0 && value <= 1,
  'controls.keyboardMode': (value) => PLAYER_KEYBOARD_MODES.has(value),
  'controls.profile': (value) => PLAYER_CONTROLLER_PROFILES.has(value),
  'gameplay.cheatsEnabled': isBoolean,
  'gameplay.fastForwardRate': (value) => (
    Number.isFinite(value)
    && value >= 1
    && value <= 10
    && Number.isInteger(value * 2)
  ),
  'gameplay.rewindEnabled': isBoolean,
  'ui.theme': (value) => PLAYER_PORTAL_THEMES.has(value),
  'ui.loginTheme': (value) => PLAYER_LOGIN_THEME_MODES.has(value),
  'video.aspectRatio': (value) => PLAYER_ASPECT_RATIOS.has(value),
  'video.shader': (value) => PLAYER_RUNTIME_SHADERS.has(value),
  'video.shaderEnabled': isBoolean,
});

const MIGRATIONS = [
  {
    version: 1,
    sql: `
      CREATE TABLE users (
        id TEXT PRIMARY KEY,
        username TEXT NOT NULL,
        username_normalized TEXT NOT NULL UNIQUE,
        password_hash TEXT NOT NULL,
        role TEXT NOT NULL CHECK (role IN ('admin', 'player')),
        status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'disabled')),
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        last_login_at TEXT
      ) STRICT;

      CREATE TABLE profiles (
        user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
        nickname TEXT NOT NULL DEFAULT '',
        avatar_path TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      ) STRICT;

      CREATE TABLE preferences (
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        preference_key TEXT NOT NULL,
        value_json TEXT NOT NULL,
        allowlist_version INTEGER NOT NULL,
        updated_at TEXT NOT NULL,
        PRIMARY KEY (user_id, preference_key)
      ) STRICT;

      CREATE TABLE migration_state (
        source TEXT PRIMARY KEY,
        completed_at TEXT NOT NULL,
        detail_json TEXT NOT NULL
      ) STRICT;

      CREATE TABLE audit_events (
        id TEXT PRIMARY KEY,
        actor_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
        subject_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
        action TEXT NOT NULL,
        target_type TEXT NOT NULL DEFAULT '',
        target_id TEXT NOT NULL DEFAULT '',
        detail_json TEXT NOT NULL,
        created_at TEXT NOT NULL
      ) STRICT;

      CREATE INDEX audit_events_created_at_idx ON audit_events(created_at DESC);
      CREATE INDEX audit_events_subject_idx ON audit_events(subject_user_id, created_at DESC);
    `,
  },
  {
    version: 2,
    sql: `
      CREATE TABLE favorites (
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        system_id TEXT NOT NULL,
        game_key TEXT NOT NULL,
        title TEXT NOT NULL DEFAULT '',
        metadata_json TEXT NOT NULL,
        added_at TEXT NOT NULL,
        PRIMARY KEY (user_id, system_id, game_key)
      ) STRICT;

      CREATE TABLE recents (
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        system_id TEXT NOT NULL,
        game_key TEXT NOT NULL,
        title TEXT NOT NULL DEFAULT '',
        metadata_json TEXT NOT NULL,
        played_at TEXT NOT NULL,
        PRIMARY KEY (user_id, system_id, game_key)
      ) STRICT;

      CREATE INDEX favorites_user_added_idx ON favorites(user_id, added_at DESC);
      CREATE INDEX recents_user_played_idx ON recents(user_id, played_at DESC);
    `,
  },
  {
    version: 3,
    sql: `
      CREATE TABLE devices (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        name TEXT NOT NULL,
        platform TEXT NOT NULL,
        client_id TEXT NOT NULL,
        user_agent TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL,
        last_seen_at TEXT NOT NULL,
        revoked_at TEXT
      ) STRICT;

      CREATE TABLE refresh_sessions (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        device_id TEXT NOT NULL REFERENCES devices(id) ON DELETE CASCADE,
        token_hash TEXT NOT NULL UNIQUE,
        client_id TEXT NOT NULL,
        created_at TEXT NOT NULL,
        expires_at TEXT NOT NULL,
        last_used_at TEXT NOT NULL,
        revoked_at TEXT,
        rotated_from_id TEXT REFERENCES refresh_sessions(id) ON DELETE SET NULL
      ) STRICT;

      CREATE INDEX devices_user_seen_idx ON devices(user_id, last_seen_at DESC);
      CREATE INDEX refresh_sessions_user_idx ON refresh_sessions(user_id, created_at DESC);
      CREATE INDEX refresh_sessions_device_idx ON refresh_sessions(device_id, created_at DESC);
    `,
  },
  {
    version: 4,
    sql: `
      CREATE TABLE retroachievements_connections (
        user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
        username TEXT NOT NULL,
        external_id TEXT NOT NULL DEFAULT '',
        token_ciphertext BLOB NOT NULL,
        token_nonce BLOB NOT NULL,
        token_auth_tag BLOB NOT NULL,
        linked_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      ) STRICT;
    `,
  },
  {
    version: 5,
    sql: `
      ALTER TABLE users
      ADD COLUMN must_change_password INTEGER NOT NULL DEFAULT 0
      CHECK (must_change_password IN (0, 1));
    `,
  },
  {
    version: 6,
    sql: `
      ALTER TABLE users ADD COLUMN lan_only INTEGER NOT NULL DEFAULT 0
      CHECK (lan_only IN (0, 1));
      ALTER TABLE users ADD COLUMN household_visible INTEGER NOT NULL DEFAULT 0
      CHECK (household_visible IN (0, 1));

      CREATE TABLE household_pairing_codes (
        id TEXT PRIMARY KEY,
        code_hash TEXT NOT NULL UNIQUE,
        allowed_user_ids_json TEXT NOT NULL,
        created_at TEXT NOT NULL,
        expires_at TEXT NOT NULL,
        consumed_at TEXT
      ) STRICT;

      CREATE TABLE household_devices (
        id TEXT PRIMARY KEY,
        secret_hash TEXT NOT NULL,
        name TEXT NOT NULL,
        platform TEXT NOT NULL,
        client_id TEXT NOT NULL,
        allowed_user_ids_json TEXT NOT NULL,
        created_at TEXT NOT NULL,
        last_seen_at TEXT NOT NULL,
        revoked_at TEXT
      ) STRICT;
    `,
  },
];

class AccountStoreValidationError extends Error {
  constructor(message, code = 'ACCOUNT_STORE_VALIDATION') {
    super(message);
    this.name = 'AccountStoreValidationError';
    this.code = code;
  }
}

class AccountStore {
  constructor({
    configDir,
    databasePath = '',
    preferenceAllowlist = DEFAULT_PREFERENCE_ALLOWLIST,
    preferenceAllowlistVersion = DEFAULT_PREFERENCE_ALLOWLIST_VERSION,
  } = {}) {
    this.configDir = path.resolve(requireNonEmptyString(configDir, 'configDir', 4096));
    this.databasePath = databasePath === ':memory:'
      ? ':memory:'
      : databasePath
        ? path.resolve(String(databasePath))
        : path.join(this.configDir, DATABASE_FILENAME);
    this.preferenceAllowlist = normalizePreferenceAllowlist(preferenceAllowlist);
    this.preferenceAllowlistVersion = requirePositiveInteger(
      preferenceAllowlistVersion,
      'preferenceAllowlistVersion',
    );
    this.closed = false;
    this.encryptionKey = null;

    fs.mkdirSync(this.configDir, { recursive: true });
    fs.mkdirSync(path.dirname(this.databasePath), { recursive: true });
    this.db = new DatabaseSync(this.databasePath);
    try {
      this.db.exec('PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000; PRAGMA synchronous = NORMAL;');
      runDatabaseInitializationWithRetry(() => {
        this.db.exec('PRAGMA journal_mode = WAL;');
        this._runMigrations();
      });
      hardenDatabaseFileModes(this.databasePath);
    } catch (error) {
      try {
        this.db.close();
      } catch {
        // Preserve the initialization error if SQLite also rejects close.
      }
      throw error;
    }
  }

  close() {
    if (this.closed) return;
    this.db.close();
    if (Buffer.isBuffer(this.encryptionKey)) this.encryptionKey.fill(0);
    this.encryptionKey = null;
    this.closed = true;
  }

  getJournalMode() {
    return String(this.db.prepare('PRAGMA journal_mode').get().journal_mode || '');
  }

  createUser({
    username,
    password = '',
    passwordHash = '',
    role = 'player',
    nickname = '',
    status = 'active',
    mustChangePassword = true,
    lanOnly = false,
  } = {}, audit = {}) {
    const normalizedUsername = normalizeUsername(username);
    const resolvedRole = normalizeRole(role);
    const resolvedStatus = normalizeStatus(status);
    const resolvedNickname = normalizeOptionalString(nickname, 'nickname', 80);
    if (lanOnly && resolvedRole !== 'player') {
      throw new AccountStoreValidationError('Only player accounts may be LAN-only');
    }
    const resolvedPasswordHash = lanOnly
      ? hashNewAccountPassword(crypto.randomBytes(32).toString('base64url'))
      : passwordHash
        ? requirePasswordHash(passwordHash)
        : hashNewAccountPassword(password);
    const id = crypto.randomUUID();
    const now = nowIso();

    this._transaction(() => {
      this._insertUser({
        id,
        username: normalizedUsername.display,
        usernameNormalized: normalizedUsername.key,
        passwordHash: resolvedPasswordHash,
        role: resolvedRole,
        status: resolvedStatus,
        nickname: resolvedNickname,
        mustChangePassword: !lanOnly && mustChangePassword !== false,
        lanOnly,
        now,
      });
      this._insertAuditEvent({
        actorUserId: audit.actorUserId || null,
        subjectUserId: id,
        action: 'account.created',
        targetType: 'user',
        targetId: id,
        details: {
          role: resolvedRole,
          status: resolvedStatus,
          mustChangePassword: !lanOnly && mustChangePassword !== false,
          lanOnly,
        },
        createdAt: now,
      });
    });
    return this.getUserById(id);
  }

  getUserById(userId) {
    const row = this.db.prepare(`
      SELECT u.*, p.nickname, p.avatar_path
      FROM users u
      JOIN profiles p ON p.user_id = u.id
      WHERE u.id = ?
    `).get(requireUuid(userId, 'userId'));
    return row ? publicUser(row) : null;
  }

  getUserByUsername(username) {
    const key = normalizeUsername(username).key;
    const row = this.db.prepare(`
      SELECT u.*, p.nickname, p.avatar_path
      FROM users u
      JOIN profiles p ON p.user_id = u.id
      WHERE u.username_normalized = ?
    `).get(key);
    return row ? publicUser(row) : null;
  }

  findUserForLogin(username) {
    const key = normalizeUsername(username).key;
    const row = this.db.prepare(`
      SELECT u.*, p.nickname, p.avatar_path
      FROM users u
      JOIN profiles p ON p.user_id = u.id
      WHERE u.username_normalized = ?
    `).get(key);
    return row ? loginUser(row) : null;
  }

  authenticateUser(username, password) {
    const user = this.findUserForLogin(username);
    if (!user || user.status !== 'active' || user.lanOnly || !verifyPassword(user.passwordHash, password)) return null;
    const lastLoginAt = nowIso();
    this.db.prepare('UPDATE users SET last_login_at = ?, updated_at = ? WHERE id = ?')
      .run(lastLoginAt, lastLoginAt, user.id);
    return this.getUserById(user.id);
  }

  listUsers() {
    return this.db.prepare(`
      SELECT u.*, p.nickname, p.avatar_path
      FROM users u
      JOIN profiles p ON p.user_id = u.id
      ORDER BY u.username_normalized ASC
    `).all().map(publicUser);
  }

  setHouseholdVisibility(userId, visible, audit = {}) {
    const id = requireUuid(userId, 'userId');
    if (typeof visible !== 'boolean') throw new AccountStoreValidationError('visible must be a boolean');
    const user = this.getUserById(id);
    if (!user) throw new AccountStoreValidationError('Unknown user', 'ACCOUNT_STORE_NOT_FOUND');
    if (visible && user.status !== 'active') {
      throw new AccountStoreValidationError('Only active accounts may appear in the household picker');
    }
    const now = nowIso();
    this._transaction(() => {
      this.db.prepare('UPDATE users SET household_visible = ?, updated_at = ? WHERE id = ?')
        .run(visible ? 1 : 0, now, id);
      this._insertAuditEvent({
        actorUserId: audit.actorUserId || null,
        subjectUserId: id,
        action: visible ? 'household.profile_visible' : 'household.profile_hidden',
        targetType: 'user',
        targetId: id,
        createdAt: now,
      });
    });
    return this.getUserById(id);
  }

  createHouseholdPairing(userIds, audit = {}) {
    if (!Array.isArray(userIds) || userIds.length < 1 || userIds.length > 16) {
      throw new AccountStoreValidationError('Choose 1 to 16 household player profiles');
    }
    const allowedUserIds = [...new Set(userIds.map((id) => requireUuid(id, 'userId')))];
    for (const id of allowedUserIds) {
      const user = this.getUserById(id);
      if (!user || user.status !== 'active' || !user.householdVisible) {
        throw new AccountStoreValidationError('Pairing profiles must be visible active accounts');
      }
    }
    const code = crypto.randomBytes(6).toString('hex').toUpperCase();
    const id = crypto.randomUUID();
    const now = nowIso();
    const expiresAt = new Date(Date.now() + 5 * 60 * 1000).toISOString();
    this._transaction(() => {
      this.db.prepare(`
        INSERT INTO household_pairing_codes
        (id, code_hash, allowed_user_ids_json, created_at, expires_at, consumed_at)
        VALUES (?, ?, ?, ?, ?, NULL)
      `).run(id, crypto.createHash('sha256').update(code).digest('hex'), JSON.stringify(allowedUserIds), now, expiresAt);
      this._insertAuditEvent({
        actorUserId: audit.actorUserId || null,
        action: 'household.pairing_created',
        targetType: 'pairing',
        targetId: id,
        details: { allowedUserIds, expiresAt },
        createdAt: now,
      });
    });
    return { id, code, expiresAt, allowedUserIds };
  }

  redeemHouseholdPairing({ code, name, platform, clientId } = {}) {
    const normalizedCode = String(code || '').trim().toUpperCase().replace(/[-\s]/g, '');
    if (!/^[0-9A-F]{12}$/.test(normalizedCode)) return null;
    const deviceName = requireNonEmptyString(name, 'device name', 80);
    const devicePlatform = requireNonEmptyString(platform, 'platform', 40);
    const deviceClientId = requireNonEmptyString(clientId, 'clientId', 32);
    const codeHash = crypto.createHash('sha256').update(normalizedCode).digest('hex');
    return this._transaction(() => {
      const now = nowIso();
      const pairing = this.db.prepare(`
        SELECT * FROM household_pairing_codes
        WHERE code_hash = ? AND consumed_at IS NULL AND expires_at > ?
      `).get(codeHash, now);
      if (!pairing) return null;
      const claimed = this.db.prepare(`
        UPDATE household_pairing_codes SET consumed_at = ?
        WHERE id = ? AND consumed_at IS NULL
      `).run(now, pairing.id);
      if (claimed.changes !== 1) return null;
      const id = crypto.randomUUID();
      const secret = crypto.randomBytes(32).toString('base64url');
      this.db.prepare(`
        INSERT INTO household_devices
        (id, secret_hash, name, platform, client_id, allowed_user_ids_json,
         created_at, last_seen_at, revoked_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, NULL)
      `).run(
        id,
        crypto.createHash('sha256').update(secret).digest('hex'),
        deviceName,
        devicePlatform,
        deviceClientId,
        pairing.allowed_user_ids_json,
        now,
        now,
      );
      this._insertAuditEvent({
        action: 'household.device_paired',
        targetType: 'household_device',
        targetId: id,
        details: { platform: devicePlatform, clientId: deviceClientId },
        createdAt: now,
      });
      return { id, secret, name: deviceName, platform: devicePlatform, clientId: deviceClientId };
    });
  }

  authorizeHouseholdDevice(deviceId, secret, clientId) {
    const id = requireUuid(deviceId, 'deviceId');
    const candidate = String(secret || '');
    if (!/^[A-Za-z0-9_-]{40,64}$/.test(candidate)) return null;
    const device = this.db.prepare('SELECT * FROM household_devices WHERE id = ? AND revoked_at IS NULL').get(id);
    if (!device || device.client_id !== clientId) return null;
    const expected = Buffer.from(device.secret_hash, 'hex');
    const actual = crypto.createHash('sha256').update(candidate).digest();
    if (!crypto.timingSafeEqual(expected, actual)) return null;
    return {
      id: device.id,
      name: device.name,
      platform: device.platform,
      clientId: device.client_id,
      allowedUserIds: JSON.parse(device.allowed_user_ids_json),
    };
  }

  listHouseholdProfiles(device) {
    if (!device || !Array.isArray(device.allowedUserIds)) return [];
    const allowed = new Set(device.allowedUserIds);
    return this.listUsers().filter((user) => allowed.has(user.id)
      && user.status === 'active' && user.householdVisible && !user.mustChangePassword);
  }

  listHouseholdDevices() {
    return this.db.prepare(`
      SELECT id, name, platform, client_id, allowed_user_ids_json,
             created_at, last_seen_at, revoked_at
      FROM household_devices ORDER BY created_at DESC
    `).all().map((row) => ({
      id: row.id,
      name: row.name,
      platform: row.platform,
      clientId: row.client_id,
      allowedUserIds: JSON.parse(row.allowed_user_ids_json),
      createdAt: row.created_at,
      lastSeenAt: row.last_seen_at,
      revokedAt: row.revoked_at,
    }));
  }

  isHouseholdDeviceActive(deviceId, userId = '', clientId = '') {
    const id = requireUuid(deviceId, 'deviceId');
    const row = this.db.prepare(`
      SELECT allowed_user_ids_json, client_id FROM household_devices
      WHERE id = ? AND revoked_at IS NULL
    `).get(id);
    return Boolean(row
      && (!clientId || row.client_id === clientId)
      && (!userId || JSON.parse(row.allowed_user_ids_json).includes(userId)));
  }

  revokeHouseholdDevice(deviceId, audit = {}) {
    const id = requireUuid(deviceId, 'deviceId');
    const now = nowIso();
    this._transaction(() => {
      requireChanged(this.db.prepare(`
        UPDATE household_devices SET revoked_at = ? WHERE id = ? AND revoked_at IS NULL
      `).run(now, id));
      this._insertAuditEvent({
        actorUserId: audit.actorUserId || null,
        action: 'household.device_revoked',
        targetType: 'household_device',
        targetId: id,
        createdAt: now,
      });
    });
    return { id, revokedAt: now };
  }

  getBootstrapState() {
    const counts = this.db.prepare(`
      SELECT
        COUNT(*) AS user_count,
        SUM(CASE WHEN role = 'admin' AND status = 'active' THEN 1 ELSE 0 END) AS active_admin_count
      FROM users
    `).get();
    const userCount = Number(counts?.user_count || 0);
    return {
      required: userCount === 0,
      userCount,
      activeAdminCount: Number(counts?.active_admin_count || 0),
    };
  }

  bootstrapFirstAdmin({ username, password, nickname = '' } = {}) {
    const normalizedUsername = normalizeUsername(username);
    const passwordHash = hashNewAccountPassword(password);
    const resolvedNickname = normalizeOptionalString(nickname, 'nickname', 80);
    const id = crypto.randomUUID();
    const now = nowIso();
    this._transaction(() => {
      const userCount = Number(this.db.prepare('SELECT COUNT(*) AS count FROM users').get()?.count || 0);
      if (userCount !== 0) {
        throw new AccountStoreValidationError(
          'First-administrator bootstrap is no longer available',
          'ACCOUNT_STORE_BOOTSTRAP_CLOSED',
        );
      }
      this._insertUser({
        id,
        username: normalizedUsername.display,
        usernameNormalized: normalizedUsername.key,
        passwordHash,
        role: 'admin',
        status: 'active',
        nickname: resolvedNickname,
        now,
      });
      this._insertAuditEvent({
        actorUserId: id,
        subjectUserId: id,
        action: 'account.bootstrap_admin_created',
        targetType: 'user',
        targetId: id,
        details: { role: 'admin', status: 'active' },
        createdAt: now,
      });
    });
    return this.getUserById(id);
  }

  setUserPassword(userId, password, audit = {}) {
    const id = requireUuid(userId, 'userId');
    const passwordHash = hashNewAccountPassword(password);
    const now = nowIso();
    this._transaction(() => {
      requireChanged(this.db.prepare(`
        UPDATE users SET password_hash = ?, must_change_password = 1, lan_only = 0, updated_at = ?
        WHERE id = ?
      `).run(passwordHash, now, id));
      this.db.prepare(`
        UPDATE refresh_sessions SET revoked_at = ?
        WHERE user_id = ? AND revoked_at IS NULL
      `).run(now, id);
      this._insertAuditEvent({
        actorUserId: audit.actorUserId || id,
        subjectUserId: id,
        action: 'account.password_reset',
        targetType: 'user',
        targetId: id,
        details: { mustChangePassword: true },
        createdAt: now,
      });
    });
    return this.getUserById(id);
  }

  changeOwnPassword(userId, currentPassword, newPassword, audit = {}) {
    const id = requireUuid(userId, 'userId');
    const current = requireSecretString(currentPassword, 'current password', 1024);
    const replacement = requireSecretString(newPassword, 'new password', 1024);
    const row = this.db.prepare('SELECT password_hash FROM users WHERE id = ?').get(id);
    if (!row) throw new AccountStoreValidationError('Unknown user', 'ACCOUNT_STORE_NOT_FOUND');
    if (!verifyPassword(row.password_hash, current)) {
      throw new AccountStoreValidationError(
        'Current password is incorrect',
        'ACCOUNT_STORE_CURRENT_PASSWORD_INVALID',
      );
    }
    if (verifyPassword(row.password_hash, replacement)) {
      throw new AccountStoreValidationError(
        'New password must be different from the current password',
        'ACCOUNT_STORE_PASSWORD_REUSED',
      );
    }
    const passwordHash = hashNewAccountPassword(replacement);
    const now = nowIso();
    this._transaction(() => {
      requireChanged(this.db.prepare(`
        UPDATE users
        SET password_hash = ?, must_change_password = 0, updated_at = ?
        WHERE id = ?
      `).run(passwordHash, now, id));
      this._insertAuditEvent({
        actorUserId: audit.actorUserId || id,
        subjectUserId: id,
        action: 'account.password_changed',
        targetType: 'user',
        targetId: id,
        details: { otherSessionsRevoked: audit.otherSessionsRevoked !== false },
        createdAt: now,
      });
    });
    return this.getUserById(id);
  }

  setUserStatus(userId, status, audit = {}) {
    const id = requireUuid(userId, 'userId');
    const resolvedStatus = normalizeStatus(status);
    const now = nowIso();
    this._transaction(() => {
      requireChanged(this.db.prepare('UPDATE users SET status = ?, updated_at = ? WHERE id = ?').run(resolvedStatus, now, id));
      if (resolvedStatus === 'disabled') {
        this.db.prepare(`
          UPDATE refresh_sessions SET revoked_at = ?
          WHERE user_id = ? AND revoked_at IS NULL
        `).run(now, id);
      }
      this._insertAuditEvent({
        actorUserId: audit.actorUserId || null,
        subjectUserId: id,
        action: resolvedStatus === 'disabled' ? 'account.disabled' : 'account.enabled',
        targetType: 'user',
        targetId: id,
        details: {},
        createdAt: now,
      });
    });
    return this.getUserById(id);
  }

  setUserRole(userId, role, audit = {}) {
    const id = requireUuid(userId, 'userId');
    const resolvedRole = normalizeRole(role);
    const current = this.getUserById(id);
    if (resolvedRole === 'admin' && current?.lanOnly) {
      throw new AccountStoreValidationError('Set an account password before granting administrator access');
    }
    const now = nowIso();
    this._transaction(() => {
      requireChanged(this.db.prepare('UPDATE users SET role = ?, updated_at = ? WHERE id = ?').run(resolvedRole, now, id));
      this._insertAuditEvent({
        actorUserId: audit.actorUserId || null,
        subjectUserId: id,
        action: 'account.role_changed',
        targetType: 'user',
        targetId: id,
        details: { role: resolvedRole },
        createdAt: now,
      });
    });
    return this.getUserById(id);
  }

  deleteUser(userId, audit = {}) {
    const id = requireUuid(userId, 'userId');
    const current = this.getUserById(id);
    if (!current) throw new AccountStoreValidationError('Unknown user', 'ACCOUNT_STORE_NOT_FOUND');
    const now = nowIso();
    this._transaction(() => {
      this._insertAuditEvent({
        actorUserId: audit.actorUserId || null,
        subjectUserId: id,
        action: 'account.deleted',
        targetType: 'user',
        targetId: id,
        details: { username: current.username, role: current.role },
        createdAt: now,
      });
      requireChanged(this.db.prepare('DELETE FROM users WHERE id = ?').run(id));
    });
    return { id, username: current.username, role: current.role };
  }

  getProfile(userId) {
    const user = this.getUserById(userId);
    if (!user) return null;
    return {
      id: user.id,
      username: user.username,
      nickname: user.nickname,
      avatarPath: user.avatarPath,
      role: user.role,
      status: user.status,
      mustChangePassword: user.mustChangePassword,
    };
  }

  updateProfile(userId, patch = {}, audit = {}) {
    const id = requireUuid(userId, 'userId');
    requirePlainObject(patch, 'profile patch');
    const allowed = new Set(['nickname', 'avatarPath']);
    rejectUnknownKeys(patch, allowed, 'profile');
    const current = this.getProfile(id);
    if (!current) throw new AccountStoreValidationError('Unknown user', 'ACCOUNT_STORE_NOT_FOUND');
    const nickname = Object.hasOwn(patch, 'nickname')
      ? normalizeOptionalString(patch.nickname, 'nickname', 80)
      : current.nickname;
    const avatarPath = Object.hasOwn(patch, 'avatarPath')
      ? normalizeAvatarPath(patch.avatarPath)
      : current.avatarPath;
    const now = nowIso();
    this._transaction(() => {
      this.db.prepare('UPDATE profiles SET nickname = ?, avatar_path = ?, updated_at = ? WHERE user_id = ?')
        .run(nickname, avatarPath, now, id);
      this.db.prepare('UPDATE users SET updated_at = ? WHERE id = ?').run(now, id);
      this._insertAuditEvent({
        actorUserId: audit.actorUserId || id,
        subjectUserId: id,
        action: 'profile.updated',
        targetType: 'profile',
        targetId: id,
        details: { nicknameChanged: nickname !== current.nickname, avatarChanged: avatarPath !== current.avatarPath },
        createdAt: now,
      });
    });
    return this.getProfile(id);
  }

  getPreferences(userId) {
    const id = requireUuid(userId, 'userId');
    this._requireUser(id);
    const values = {};
    for (const row of this.db.prepare(`
      SELECT preference_key, value_json
      FROM preferences
      WHERE user_id = ?
      ORDER BY preference_key ASC
    `).all(id)) {
      const validator = this.preferenceAllowlist[row.preference_key];
      const value = JSON.parse(row.value_json);
      if (validator && validator(value)) values[row.preference_key] = value;
    }
    return { version: this.preferenceAllowlistVersion, values };
  }

  getEffectivePreferences(userId, {
    popupDefault,
    systemOverrides = {},
    gameOverrides = {},
    safetyOverrides = {},
    supportedKeys = Object.keys(DEFAULT_EFFECTIVE_PREFERENCES),
  } = {}) {
    const requested = this.getPreferences(userId);
    return resolveEffectivePreferences({
      version: this.preferenceAllowlistVersion,
      userValues: requested.values,
      popupDefault,
      systemOverrides,
      gameOverrides,
      safetyOverrides,
      supportedKeys,
    });
  }

  setPreferences(userId, patch, audit = {}) {
    const id = requireUuid(userId, 'userId');
    requirePlainObject(patch, 'preference patch');
    this._requireUser(id);
    const prepared = [];
    for (const [key, value] of Object.entries(patch)) {
      const validator = this.preferenceAllowlist[key];
      if (!validator) {
        throw new AccountStoreValidationError(`Preference is not allowlisted: ${key}`, 'ACCOUNT_STORE_PREFERENCE_NOT_ALLOWED');
      }
      if (value !== null && !validator(value)) {
        throw new AccountStoreValidationError(`Invalid value for preference: ${key}`, 'ACCOUNT_STORE_PREFERENCE_INVALID');
      }
      prepared.push([key, value === null ? null : boundedJson(value, `preference ${key}`, 8192)]);
    }
    const now = nowIso();
    this._transaction(() => {
      const upsert = this.db.prepare(`
        INSERT INTO preferences (user_id, preference_key, value_json, allowlist_version, updated_at)
        VALUES (?, ?, ?, ?, ?)
        ON CONFLICT(user_id, preference_key) DO UPDATE SET
          value_json = excluded.value_json,
          allowlist_version = excluded.allowlist_version,
          updated_at = excluded.updated_at
      `);
      const remove = this.db.prepare('DELETE FROM preferences WHERE user_id = ? AND preference_key = ?');
      for (const [key, valueJson] of prepared) {
        if (valueJson === null) remove.run(id, key);
        else upsert.run(id, key, valueJson, this.preferenceAllowlistVersion, now);
      }
      this._insertAuditEvent({
        actorUserId: audit.actorUserId || id,
        subjectUserId: id,
        action: 'preferences.updated',
        targetType: 'preferences',
        targetId: id,
        details: { keys: prepared.map(([key]) => key) },
        createdAt: now,
      });
    });
    return this.getPreferences(id);
  }

  listFavorites(userId) {
    const id = requireUuid(userId, 'userId');
    this._requireUser(id);
    return this.db.prepare(`
      SELECT system_id, game_key, title, metadata_json, added_at
      FROM favorites
      WHERE user_id = ?
      ORDER BY added_at DESC
    `).all(id).map(favoriteRow);
  }

  setFavorite(userId, favorite, enabled = true) {
    const id = requireUuid(userId, 'userId');
    this._requireUser(id);
    const normalized = normalizeGameEntry(favorite);
    if (!enabled) {
      this.db.prepare('DELETE FROM favorites WHERE user_id = ? AND system_id = ? AND game_key = ?')
        .run(id, normalized.systemId, normalized.gameKey);
      return this.listFavorites(id);
    }
    const now = nowIso();
    this._transaction(() => {
      this.db.prepare(`
        INSERT INTO favorites (user_id, system_id, game_key, title, metadata_json, added_at)
        VALUES (?, ?, ?, ?, ?, ?)
        ON CONFLICT(user_id, system_id, game_key) DO UPDATE SET
          title = excluded.title,
          metadata_json = excluded.metadata_json,
          added_at = excluded.added_at
      `).run(id, normalized.systemId, normalized.gameKey, normalized.title, normalized.metadataJson, now);
      this.db.prepare(`
        DELETE FROM favorites
        WHERE user_id = ? AND rowid NOT IN (
          SELECT rowid FROM favorites WHERE user_id = ? ORDER BY added_at DESC LIMIT 200
        )
      `).run(id, id);
    });
    return this.listFavorites(id);
  }

  listRecents(userId) {
    const id = requireUuid(userId, 'userId');
    this._requireUser(id);
    return this.db.prepare(`
      SELECT system_id, game_key, title, metadata_json, played_at
      FROM recents
      WHERE user_id = ?
      ORDER BY played_at DESC
    `).all(id).map(recentRow);
  }

  recordRecent(userId, entry) {
    const id = requireUuid(userId, 'userId');
    this._requireUser(id);
    const normalized = normalizeGameEntry(entry);
    const now = nowIso();
    this._transaction(() => {
      this.db.prepare(`
        INSERT INTO recents (user_id, system_id, game_key, title, metadata_json, played_at)
        VALUES (?, ?, ?, ?, ?, ?)
        ON CONFLICT(user_id, system_id, game_key) DO UPDATE SET
          title = excluded.title,
          metadata_json = excluded.metadata_json,
          played_at = excluded.played_at
      `).run(id, normalized.systemId, normalized.gameKey, normalized.title, normalized.metadataJson, now);
      this.db.prepare(`
        DELETE FROM recents
        WHERE user_id = ? AND rowid NOT IN (
          SELECT rowid FROM recents WHERE user_id = ? ORDER BY played_at DESC LIMIT 40
        )
      `).run(id, id);
    });
    return this.listRecents(id);
  }

  createDevice(userId, { name = 'Remote Device', platform = 'web', clientId = 'web', userAgent = '' } = {}) {
    const id = crypto.randomUUID();
    const ownerId = requireUuid(userId, 'userId');
    this._requireUser(ownerId);
    const now = nowIso();
    this.db.prepare(`
      INSERT INTO devices (id, user_id, name, platform, client_id, user_agent, created_at, last_seen_at, revoked_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, NULL)
    `).run(
      id,
      ownerId,
      normalizeOptionalString(name, 'device name', 80) || 'Remote Device',
      normalizeOptionalString(platform, 'platform', 40) || 'web',
      normalizeClientId(clientId),
      normalizeOptionalString(userAgent, 'userAgent', 240),
      now,
      now,
    );
    return this.getDevice(ownerId, id);
  }

  getDevice(userId, deviceId) {
    const row = this.db.prepare('SELECT * FROM devices WHERE id = ? AND user_id = ?')
      .get(requireUuid(deviceId, 'deviceId'), requireUuid(userId, 'userId'));
    return row ? deviceRow(row) : null;
  }

  listDevices(userId) {
    const id = requireUuid(userId, 'userId');
    this._requireUser(id);
    return this.db.prepare('SELECT * FROM devices WHERE user_id = ? ORDER BY last_seen_at DESC')
      .all(id).map(deviceRow);
  }

  touchDevice(userId, deviceId) {
    const ownerId = requireUuid(userId, 'userId');
    const id = requireUuid(deviceId, 'deviceId');
    const now = nowIso();
    requireChanged(this.db.prepare(`
      UPDATE devices SET last_seen_at = ?
      WHERE id = ? AND user_id = ? AND revoked_at IS NULL
    `).run(now, id, ownerId));
    return this.getDevice(ownerId, id);
  }

  revokeDevice(userId, deviceId, audit = {}) {
    const ownerId = requireUuid(userId, 'userId');
    const id = requireUuid(deviceId, 'deviceId');
    const now = nowIso();
    this._transaction(() => {
      requireChanged(this.db.prepare(`
        UPDATE devices SET revoked_at = ?, last_seen_at = ?
        WHERE id = ? AND user_id = ? AND revoked_at IS NULL
      `).run(now, now, id, ownerId));
      this.db.prepare(`
        UPDATE refresh_sessions SET revoked_at = ?
        WHERE device_id = ? AND user_id = ? AND revoked_at IS NULL
      `).run(now, id, ownerId);
      this._insertAuditEvent({
        actorUserId: audit.actorUserId || ownerId,
        subjectUserId: ownerId,
        action: 'device.revoked',
        targetType: 'device',
        targetId: id,
        details: {},
        createdAt: now,
      });
    });
    return this.getDevice(ownerId, id);
  }

  createRefreshSession(userId, {
    deviceId,
    tokenHash,
    clientId = 'web',
    expiresAt,
    rotatedFromId = null,
  } = {}) {
    const id = crypto.randomUUID();
    const ownerId = requireUuid(userId, 'userId');
    const resolvedDeviceId = requireUuid(deviceId, 'deviceId');
    const device = this.getDevice(ownerId, resolvedDeviceId);
    if (!device || device.revokedAt) throw new AccountStoreValidationError('Unknown or revoked device', 'ACCOUNT_STORE_DEVICE_INVALID');
    const createdAt = nowIso();
    const resolvedExpiresAt = requireFutureIso(expiresAt, 'expiresAt');
    const resolvedRotatedFromId = rotatedFromId ? requireUuid(rotatedFromId, 'rotatedFromId') : null;
    if (resolvedRotatedFromId) {
      const prior = this.getRefreshSession(ownerId, resolvedRotatedFromId);
      if (!prior || prior.deviceId !== resolvedDeviceId) {
        throw new AccountStoreValidationError(
          'Rotated refresh session must belong to the same user and device',
          'ACCOUNT_STORE_SESSION_INVALID',
        );
      }
    }
    this.db.prepare(`
      INSERT INTO refresh_sessions (
        id, user_id, device_id, token_hash, client_id, created_at, expires_at,
        last_used_at, revoked_at, rotated_from_id
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, NULL, ?)
    `).run(
      id,
      ownerId,
      resolvedDeviceId,
      requireNonEmptyString(tokenHash, 'tokenHash', 256),
      normalizeClientId(clientId),
      createdAt,
      resolvedExpiresAt,
      createdAt,
      resolvedRotatedFromId,
    );
    return this.getRefreshSession(ownerId, id);
  }

  getRefreshSession(userId, sessionId) {
    const row = this.db.prepare('SELECT * FROM refresh_sessions WHERE id = ? AND user_id = ?')
      .get(requireUuid(sessionId, 'sessionId'), requireUuid(userId, 'userId'));
    return row ? refreshSessionRow(row) : null;
  }

  findActiveRefreshSessionByTokenHash(tokenHash, at = Date.now()) {
    const atIso = new Date(at).toISOString();
    const row = this.db.prepare(`
      SELECT r.*
      FROM refresh_sessions r
      JOIN devices d ON d.id = r.device_id AND d.user_id = r.user_id
      JOIN users u ON u.id = r.user_id
      WHERE r.token_hash = ?
        AND r.revoked_at IS NULL
        AND r.expires_at > ?
        AND d.revoked_at IS NULL
        AND u.status = 'active'
    `).get(requireNonEmptyString(tokenHash, 'tokenHash', 256), atIso);
    return row ? refreshSessionRow(row) : null;
  }

  listRefreshSessions(userId) {
    const id = requireUuid(userId, 'userId');
    this._requireUser(id);
    return this.db.prepare('SELECT * FROM refresh_sessions WHERE user_id = ? ORDER BY created_at DESC')
      .all(id).map(refreshSessionRow);
  }

  touchRefreshSession(userId, sessionId) {
    const ownerId = requireUuid(userId, 'userId');
    const id = requireUuid(sessionId, 'sessionId');
    const now = nowIso();
    requireChanged(this.db.prepare(`
      UPDATE refresh_sessions SET last_used_at = ?
      WHERE id = ? AND user_id = ? AND revoked_at IS NULL AND expires_at > ?
    `).run(now, id, ownerId, now));
    return this.getRefreshSession(ownerId, id);
  }

  revokeRefreshSession(userId, sessionId, audit = {}) {
    const ownerId = requireUuid(userId, 'userId');
    const id = requireUuid(sessionId, 'sessionId');
    const now = nowIso();
    this._transaction(() => {
      requireChanged(this.db.prepare(`
        UPDATE refresh_sessions SET revoked_at = ?
        WHERE id = ? AND user_id = ? AND revoked_at IS NULL
      `).run(now, id, ownerId));
      this._insertAuditEvent({
        actorUserId: audit.actorUserId || ownerId,
        subjectUserId: ownerId,
        action: 'session.revoked',
        targetType: 'refresh_session',
        targetId: id,
        details: {},
        createdAt: now,
      });
    });
    return this.getRefreshSession(ownerId, id);
  }

  setRetroAchievementsConnection(userId, { username, externalId = '', token } = {}, audit = {}) {
    const id = requireUuid(userId, 'userId');
    this._requireUser(id);
    const raUsername = requireNonEmptyString(username, 'RetroAchievements username', 80);
    const runtimeToken = requireSecretString(token, 'RetroAchievements token', 4096);
    const encrypted = this._encryptRetroAchievementsToken(id, runtimeToken);
    const existing = this.getRetroAchievementsConnection(id);
    const now = nowIso();
    this._transaction(() => {
      this.db.prepare(`
        INSERT INTO retroachievements_connections (
          user_id, username, external_id, token_ciphertext, token_nonce,
          token_auth_tag, linked_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(user_id) DO UPDATE SET
          username = excluded.username,
          external_id = excluded.external_id,
          token_ciphertext = excluded.token_ciphertext,
          token_nonce = excluded.token_nonce,
          token_auth_tag = excluded.token_auth_tag,
          updated_at = excluded.updated_at
      `).run(
        id,
        raUsername,
        normalizeOptionalString(externalId, 'RetroAchievements externalId', 160),
        encrypted.ciphertext,
        encrypted.nonce,
        encrypted.authTag,
        existing?.linkedAt || now,
        now,
      );
      this._insertAuditEvent({
        actorUserId: audit.actorUserId || id,
        subjectUserId: id,
        action: existing ? 'retroachievements.relinked' : 'retroachievements.linked',
        targetType: 'retroachievements_connection',
        targetId: id,
        details: { username: raUsername },
        createdAt: now,
      });
    });
    return this.getRetroAchievementsConnection(id);
  }

  getRetroAchievementsConnection(userId) {
    const row = this.db.prepare(`
      SELECT user_id, username, external_id, linked_at, updated_at
      FROM retroachievements_connections WHERE user_id = ?
    `).get(requireUuid(userId, 'userId'));
    if (!row) return null;
    return {
      userId: row.user_id,
      username: row.username,
      externalId: row.external_id,
      linkedAt: row.linked_at,
      updatedAt: row.updated_at,
    };
  }

  listRetroAchievementsLinkedUserIds() {
    return this.db.prepare('SELECT user_id FROM retroachievements_connections').all().map((row) => row.user_id);
  }

  getRetroAchievementsToken(userId) {
    const id = requireUuid(userId, 'userId');
    const row = this.db.prepare(`
      SELECT token_ciphertext, token_nonce, token_auth_tag
      FROM retroachievements_connections WHERE user_id = ?
    `).get(id);
    if (!row) return null;
    const decipher = crypto.createDecipheriv('aes-256-gcm', this._getEncryptionKey(), Buffer.from(row.token_nonce));
    decipher.setAAD(Buffer.from(`emuhub:ra:${id}:v1`, 'utf8'));
    decipher.setAuthTag(Buffer.from(row.token_auth_tag));
    return Buffer.concat([
      decipher.update(Buffer.from(row.token_ciphertext)),
      decipher.final(),
    ]).toString('utf8');
  }

  unlinkRetroAchievements(userId, audit = {}) {
    const id = requireUuid(userId, 'userId');
    const now = nowIso();
    this._transaction(() => {
      const result = this.db.prepare('DELETE FROM retroachievements_connections WHERE user_id = ?').run(id);
      if (Number(result.changes) === 0) return;
      this._insertAuditEvent({
        actorUserId: audit.actorUserId || id,
        subjectUserId: id,
        action: 'retroachievements.unlinked',
        targetType: 'retroachievements_connection',
        targetId: id,
        details: {},
        createdAt: now,
      });
    });
    return null;
  }

  recordAuditEvent(event) {
    return this._insertAuditEvent({ ...event, createdAt: event?.createdAt || nowIso() });
  }

  listAuditEvents({ userId = null, limit = 100 } = {}) {
    const boundedLimit = Math.max(1, Math.min(500, Number.parseInt(String(limit), 10) || 100));
    const rows = userId
      ? this.db.prepare(`
          SELECT * FROM audit_events
          WHERE actor_user_id = ? OR subject_user_id = ?
          ORDER BY created_at DESC LIMIT ?
        `).all(requireUuid(userId, 'userId'), requireUuid(userId, 'userId'), boundedLimit)
      : this.db.prepare('SELECT * FROM audit_events ORDER BY created_at DESC LIMIT ?').all(boundedLimit);
    return rows.map(auditEventRow);
  }

  getMigrationState(source = LEGACY_MIGRATION_SOURCE) {
    const row = this.db.prepare('SELECT * FROM migration_state WHERE source = ?')
      .get(requireNonEmptyString(source, 'migration source', 120));
    return row ? {
      source: row.source,
      completedAt: row.completed_at,
      details: JSON.parse(row.detail_json),
    } : null;
  }

  migrateLegacyAccountData({
    settingsPath = path.join(this.configDir, 'settings.json'),
    remoteStatePath = path.join(this.configDir, 'remote-access-state.json'),
    backupRoot = path.join(this.configDir, 'backups', 'account-migration'),
  } = {}) {
    const prior = this.getMigrationState();
    if (prior) return { migrated: false, reason: 'already_migrated', migration: prior };

    const backup = backupLegacyAccountFiles({ settingsPath, remoteStatePath, backupRoot });
    const settingsBackup = backup.files.find((entry) => entry.source === path.resolve(settingsPath));
    const stateBackup = backup.files.find((entry) => entry.source === path.resolve(remoteStatePath));
    const settings = settingsBackup ? readBoundedJson(settingsBackup.backup) : {};
    const remoteState = stateBackup ? readBoundedJson(stateBackup.backup) : {};
    const remoteAccess = isPlainObject(settings.remoteAccess) ? settings.remoteAccess : {};
    const favorites = isPlainObject(remoteState.favorites) && Array.isArray(remoteState.favorites.owner)
      ? remoteState.favorites.owner
      : [];
    const recents = isPlainObject(remoteState.recents) && Array.isArray(remoteState.recents.owner)
      ? remoteState.recents.owner
      : [];
    const devices = isPlainObject(remoteState.devices) ? remoteState.devices : {};
    const refreshTokens = isPlainObject(remoteState.refreshTokens) ? remoteState.refreshTokens : {};
    const hasOwnerData = Boolean(
      String(remoteAccess.ownerUsername || '').trim()
      || String(remoteAccess.ownerPassword || '')
      || favorites.length
      || recents.length
      || Object.keys(devices).length
      || Object.keys(refreshTokens).length
    );
    const rawOwnerPassword = String(remoteAccess.ownerPassword || '');
    const canMigrateOwner = rawOwnerPassword.length > 0;
    const completedAt = nowIso();
    let ownerId = null;
    const counts = { users: 0, devices: 0, refreshSessions: 0, favorites: 0, recents: 0 };

    this._transaction(() => {
      if (hasOwnerData && canMigrateOwner) {
        ownerId = crypto.randomUUID();
        const ownerUsername = normalizeUsername(remoteAccess.ownerUsername || 'owner');
        const passwordHash = isPasswordHash(rawOwnerPassword) ? rawOwnerPassword : hashPassword(rawOwnerPassword);
        this._insertUser({
          id: ownerId,
          username: ownerUsername.display,
          usernameNormalized: ownerUsername.key,
          passwordHash,
          role: 'admin',
          status: 'active',
          nickname: ownerUsername.display,
          now: completedAt,
        });
        counts.users = 1;

        const deviceIds = new Map();
        for (const [legacyId, rawDevice] of Object.entries(devices).slice(0, 1000)) {
          if (!isPlainObject(rawDevice)) continue;
          const id = crypto.randomUUID();
          const createdAt = safeIso(rawDevice.createdAt, completedAt);
          const lastSeenAt = safeIso(rawDevice.lastSeenAt, createdAt);
          const revokedAt = nullableSafeIso(rawDevice.revokedAt);
          this.db.prepare(`
            INSERT INTO devices (
              id, user_id, name, platform, client_id, user_agent,
              created_at, last_seen_at, revoked_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
          `).run(
            id,
            ownerId,
            normalizeOptionalString(rawDevice.name, 'legacy device name', 80) || 'Remote Device',
            normalizeOptionalString(rawDevice.platform, 'legacy platform', 40) || 'web',
            normalizeClientId(rawDevice.clientId),
            normalizeOptionalString(rawDevice.userAgent, 'legacy userAgent', 240),
            createdAt,
            lastSeenAt,
            revokedAt,
          );
          deviceIds.set(String(legacyId), id);
          counts.devices += 1;
        }

        for (const rawSession of Object.values(refreshTokens).slice(0, 5000)) {
          if (!isPlainObject(rawSession)) continue;
          const mappedDeviceId = deviceIds.get(String(rawSession.deviceId || ''));
          const tokenHash = String(rawSession.tokenHash || '').trim();
          if (!mappedDeviceId || !tokenHash || tokenHash.length > 256) continue;
          const createdAt = safeIso(rawSession.createdAt, completedAt);
          const expiresAt = safeIso(rawSession.expiresAt, createdAt);
          this.db.prepare(`
            INSERT OR IGNORE INTO refresh_sessions (
              id, user_id, device_id, token_hash, client_id, created_at,
              expires_at, last_used_at, revoked_at, rotated_from_id
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, NULL)
          `).run(
            crypto.randomUUID(),
            ownerId,
            mappedDeviceId,
            tokenHash,
            normalizeClientId(rawSession.clientId),
            createdAt,
            expiresAt,
            safeIso(rawSession.lastUsedAt, createdAt),
            nullableSafeIso(rawSession.revokedAt),
          );
          counts.refreshSessions += 1;
        }

        for (const rawFavorite of favorites.slice(0, 200)) {
          try {
            const entry = normalizeGameEntry(rawFavorite);
            this.db.prepare(`
              INSERT OR REPLACE INTO favorites (
                user_id, system_id, game_key, title, metadata_json, added_at
              ) VALUES (?, ?, ?, ?, ?, ?)
            `).run(
              ownerId,
              entry.systemId,
              entry.gameKey,
              entry.title,
              entry.metadataJson,
              safeIso(rawFavorite.addedAt, completedAt),
            );
            counts.favorites += 1;
          } catch {
            // Skip malformed legacy entries while preserving the source backup.
          }
        }

        for (const rawRecent of recents.slice(0, 40)) {
          try {
            const entry = normalizeGameEntry(rawRecent);
            this.db.prepare(`
              INSERT OR REPLACE INTO recents (
                user_id, system_id, game_key, title, metadata_json, played_at
              ) VALUES (?, ?, ?, ?, ?, ?)
            `).run(
              ownerId,
              entry.systemId,
              entry.gameKey,
              entry.title,
              entry.metadataJson,
              safeIso(rawRecent.playedAt, completedAt),
            );
            counts.recents += 1;
          } catch {
            // Skip malformed legacy entries while preserving the source backup.
          }
        }

        this._insertAuditEvent({
          actorUserId: null,
          subjectUserId: ownerId,
          action: 'account.legacy_migrated',
          targetType: 'user',
          targetId: ownerId,
          details: counts,
          createdAt: completedAt,
        });
      }

      const details = {
        backupDir: backup.backupDir,
        backupFiles: backup.files.map((entry) => path.basename(entry.backup)),
        ownerUserId: ownerId,
        bootstrapRequired: counts.users === 0,
        skippedLegacyOwnerReason: hasOwnerData && !canMigrateOwner ? 'missing_owner_password' : '',
        counts,
      };
      this.db.prepare('INSERT INTO migration_state (source, completed_at, detail_json) VALUES (?, ?, ?)')
        .run(LEGACY_MIGRATION_SOURCE, completedAt, boundedJson(details, 'migration details', 32768));
    });

    return {
      migrated: true,
      ownerUserId: ownerId,
      backup,
      counts,
      migration: this.getMigrationState(),
    };
  }

  _runMigrations() {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        version INTEGER PRIMARY KEY,
        applied_at TEXT NOT NULL
      ) STRICT;
    `);
    const applied = new Set(this.db.prepare('SELECT version FROM schema_migrations').all().map((row) => Number(row.version)));
    for (const migration of MIGRATIONS) {
      if (applied.has(migration.version)) continue;
      this._transaction(() => {
        // Admin and Web can both observe a pending migration before BEGIN IMMEDIATE.
        if (this.db.prepare('SELECT 1 FROM schema_migrations WHERE version = ?').get(migration.version)) return;
        this.db.exec(migration.sql);
        this.db.prepare('INSERT INTO schema_migrations (version, applied_at) VALUES (?, ?)')
          .run(migration.version, nowIso());
      });
    }
  }

  _transaction(callback) {
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const result = callback();
      this.db.exec('COMMIT');
      return result;
    } catch (error) {
      try {
        this.db.exec('ROLLBACK');
      } catch {
        // Preserve the original error if SQLite already ended the transaction.
      }
      throw error;
    }
  }

  _insertUser({
    id,
    username,
    usernameNormalized,
    passwordHash,
    role,
    status,
    nickname,
    mustChangePassword = false,
    lanOnly = false,
    now,
  }) {
    this.db.prepare(`
      INSERT INTO users (
        id, username, username_normalized, password_hash, role, status,
        must_change_password, lan_only, created_at, updated_at, last_login_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL)
    `).run(
      id,
      username,
      usernameNormalized,
      passwordHash,
      role,
      status,
      mustChangePassword ? 1 : 0,
      lanOnly ? 1 : 0,
      now,
      now,
    );
    this.db.prepare(`
      INSERT INTO profiles (user_id, nickname, avatar_path, created_at, updated_at)
      VALUES (?, ?, NULL, ?, ?)
    `).run(id, nickname, now, now);
  }

  _requireUser(userId) {
    const row = this.db.prepare('SELECT id FROM users WHERE id = ?').get(userId);
    if (!row) throw new AccountStoreValidationError('Unknown user', 'ACCOUNT_STORE_NOT_FOUND');
  }

  _insertAuditEvent({
    actorUserId = null,
    subjectUserId = null,
    action,
    targetType = '',
    targetId = '',
    details = {},
    createdAt,
  } = {}) {
    const id = crypto.randomUUID();
    this.db.prepare(`
      INSERT INTO audit_events (
        id, actor_user_id, subject_user_id, action, target_type,
        target_id, detail_json, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      id,
      actorUserId ? requireUuid(actorUserId, 'actorUserId') : null,
      subjectUserId ? requireUuid(subjectUserId, 'subjectUserId') : null,
      requireNonEmptyString(action, 'audit action', 120),
      normalizeOptionalString(targetType, 'audit targetType', 80),
      normalizeOptionalString(targetId, 'audit targetId', 160),
      boundedJson(details, 'audit details', 16384),
      safeIso(createdAt, nowIso()),
    );
    return id;
  }

  _getEncryptionKey() {
    if (this.encryptionKey) return this.encryptionKey;
    const secretsDir = path.join(this.configDir, 'secrets');
    const keyPath = path.join(secretsDir, ENCRYPTION_KEY_FILENAME);
    fs.mkdirSync(secretsDir, { recursive: true, mode: 0o700 });
    let descriptor;
    try {
      descriptor = fs.openSync(keyPath, 'wx', 0o600);
      const key = crypto.randomBytes(32);
      fs.writeFileSync(descriptor, key);
      fs.fsyncSync(descriptor);
    } catch (error) {
      if (error.code !== 'EEXIST') throw error;
    } finally {
      if (descriptor !== undefined) fs.closeSync(descriptor);
    }
    fs.chmodSync(keyPath, 0o600);
    const key = fs.readFileSync(keyPath);
    if (key.length !== 32) throw new Error(`Invalid account encryption key length at ${keyPath}`);
    this.encryptionKey = key;
    return key;
  }

  _encryptRetroAchievementsToken(userId, token) {
    const nonce = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv('aes-256-gcm', this._getEncryptionKey(), nonce);
    cipher.setAAD(Buffer.from(`emuhub:ra:${userId}:v1`, 'utf8'));
    const ciphertext = Buffer.concat([cipher.update(token, 'utf8'), cipher.final()]);
    return { ciphertext, nonce, authTag: cipher.getAuthTag() };
  }
}

function backupLegacyAccountFiles({ settingsPath, remoteStatePath, backupRoot } = {}) {
  const sources = [settingsPath, remoteStatePath]
    .filter(Boolean)
    .map((source) => path.resolve(String(source)))
    .filter((source, index, all) => all.indexOf(source) === index && fs.existsSync(source));
  const resolvedBackupRoot = path.resolve(requireNonEmptyString(backupRoot, 'backupRoot', 4096));
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const backupDir = path.join(resolvedBackupRoot, `${stamp}-${crypto.randomUUID()}`);
  fs.mkdirSync(backupDir, { recursive: true, mode: 0o700 });
  const files = [];
  for (const source of sources) {
    const stat = fs.statSync(source);
    if (!stat.isFile()) throw new AccountStoreValidationError(`Legacy source is not a file: ${source}`);
    if (stat.size > MAX_LEGACY_JSON_BYTES) {
      throw new AccountStoreValidationError(`Legacy source exceeds ${MAX_LEGACY_JSON_BYTES} bytes: ${source}`);
    }
    const backup = path.join(backupDir, path.basename(source));
    fs.copyFileSync(source, backup, fs.constants.COPYFILE_EXCL);
    fs.chmodSync(backup, 0o600);
    files.push({ source, backup, bytes: stat.size });
  }
  return { backupDir, files };
}

function hashPassword(password) {
  const normalized = requireSecretString(password, 'password', 1024);
  if (isPasswordHash(normalized)) return normalized;
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(normalized, salt, 64).toString('hex');
  return `scrypt$${salt}$${derived}`;
}

function hashNewAccountPassword(password) {
  const value = String(password ?? '');
  if (value.length < 10) {
    throw new AccountStoreValidationError('password must be at least 10 characters', 'ACCOUNT_STORE_PASSWORD_WEAK');
  }
  return hashPassword(value);
}

function verifyPassword(storedPassword, candidatePassword) {
  const stored = String(storedPassword || '');
  const candidate = String(candidatePassword || '');
  if (!stored || !candidate || !isPasswordHash(stored)) return false;
  const [, salt, expected] = stored.split('$');
  try {
    const derived = crypto.scryptSync(candidate, salt, 64).toString('hex');
    return timingSafeStringEqual(expected, derived);
  } catch {
    return false;
  }
}

function isPasswordHash(value) {
  return /^scrypt\$[a-f0-9]{32}\$[a-f0-9]{128}$/i.test(String(value || ''));
}

function requirePasswordHash(value) {
  const hash = String(value || '');
  if (!isPasswordHash(hash)) throw new AccountStoreValidationError('Unsupported password hash');
  return hash;
}

function timingSafeStringEqual(left, right) {
  const leftBuffer = Buffer.from(String(left), 'utf8');
  const rightBuffer = Buffer.from(String(right), 'utf8');
  return leftBuffer.length === rightBuffer.length && crypto.timingSafeEqual(leftBuffer, rightBuffer);
}

function publicUser(row) {
  return {
    id: row.id,
    username: row.username,
    role: row.role,
    status: row.status,
    nickname: row.nickname,
    avatarPath: row.avatar_path,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    lastLoginAt: row.last_login_at,
    mustChangePassword: Number(row.must_change_password || 0) === 1,
    lanOnly: Number(row.lan_only || 0) === 1,
    householdVisible: Number(row.household_visible || 0) === 1,
  };
}

function loginUser(row) {
  return { ...publicUser(row), passwordHash: row.password_hash };
}

function favoriteRow(row) {
  return {
    systemId: row.system_id,
    gameKey: row.game_key,
    title: row.title,
    ...JSON.parse(row.metadata_json),
    addedAt: row.added_at,
  };
}

function recentRow(row) {
  return {
    systemId: row.system_id,
    gameKey: row.game_key,
    title: row.title,
    ...JSON.parse(row.metadata_json),
    playedAt: row.played_at,
  };
}

function deviceRow(row) {
  return {
    id: row.id,
    userId: row.user_id,
    name: row.name,
    platform: row.platform,
    clientId: row.client_id,
    userAgent: row.user_agent,
    createdAt: row.created_at,
    lastSeenAt: row.last_seen_at,
    revokedAt: row.revoked_at,
  };
}

function refreshSessionRow(row) {
  return {
    id: row.id,
    userId: row.user_id,
    deviceId: row.device_id,
    clientId: row.client_id,
    createdAt: row.created_at,
    expiresAt: row.expires_at,
    lastUsedAt: row.last_used_at,
    revokedAt: row.revoked_at,
    rotatedFromId: row.rotated_from_id,
  };
}

function auditEventRow(row) {
  return {
    id: row.id,
    actorUserId: row.actor_user_id,
    subjectUserId: row.subject_user_id,
    action: row.action,
    targetType: row.target_type,
    targetId: row.target_id,
    details: JSON.parse(row.detail_json),
    createdAt: row.created_at,
  };
}

function normalizeGameEntry(value) {
  requirePlainObject(value, 'game entry');
  const systemId = requireNonEmptyString(value.systemId, 'systemId', 120);
  const gameKey = requireNonEmptyString(value.gameKey, 'gameKey', 512);
  const title = normalizeOptionalString(value.title || value.gameKey, 'title', 512);
  const metadata = { ...value };
  delete metadata.systemId;
  delete metadata.gameKey;
  delete metadata.title;
  delete metadata.addedAt;
  delete metadata.playedAt;
  return {
    systemId,
    gameKey,
    title,
    metadataJson: boundedJson(metadata, 'game metadata', 16384),
  };
}

function normalizeUsername(value) {
  const display = requireNonEmptyString(value, 'username', 80).normalize('NFKC');
  if (/[\u0000-\u001f\u007f]/u.test(display)) {
    throw new AccountStoreValidationError('Username contains control characters');
  }
  return { display, key: display.toLocaleLowerCase('en-US') };
}

function normalizeRole(value) {
  const role = String(value || '').trim().toLowerCase();
  if (role !== 'admin' && role !== 'player') throw new AccountStoreValidationError('Role must be admin or player');
  return role;
}

function normalizeStatus(value) {
  const status = String(value || '').trim().toLowerCase();
  if (status !== 'active' && status !== 'disabled') throw new AccountStoreValidationError('Status must be active or disabled');
  return status;
}

function normalizeClientId(value) {
  return String(value || 'web')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '')
    .slice(0, 32) || 'web';
}

function normalizePreferenceAllowlist(value) {
  requirePlainObject(value, 'preferenceAllowlist');
  const result = Object.create(null);
  for (const [key, validator] of Object.entries(value)) {
    if (typeof validator !== 'function') throw new AccountStoreValidationError(`Preference validator must be a function: ${key}`);
    result[key] = validator;
  }
  return Object.freeze(result);
}

function resolveEffectivePreferences({
  popupDefault,
  version = DEFAULT_PREFERENCE_ALLOWLIST_VERSION,
  userValues = {},
  systemOverrides = {},
  gameOverrides = {},
  safetyOverrides = {},
  supportedKeys = Object.keys(DEFAULT_EFFECTIVE_PREFERENCES),
} = {}) {
  const values = { ...DEFAULT_EFFECTIVE_PREFERENCES };
  const sources = Object.fromEntries(Object.keys(values).map((key) => [key, 'default']));
  applyPreferenceLayer(values, sources, userValues, 'user', false);
  applyPreferenceLayer(values, sources, systemOverrides, 'system', true);
  applyPreferenceLayer(values, sources, gameOverrides, 'game', true);
  applyPreferenceLayer(values, sources, safetyOverrides, 'safety', true);
  const popup = 'achievements.popupStyle';
  values[popup] = resolveAchievementPopupStyle(userValues?.[popup], popupDefault);
  sources[popup] = POPUP_STYLES.has(userValues?.[popup]) ? 'user' : 'default';
  const supported = new Set(Array.isArray(supportedKeys) ? supportedKeys : []);
  return {
    version: requirePositiveInteger(version, 'preference version'),
    requested: isPlainObject(userValues) ? { ...userValues } : {},
    effective: values,
    sources,
    unsupported: Object.keys(values).filter((key) => !supported.has(key)),
  };
}

function applyPreferenceLayer(target, sources, layer, source, trusted) {
  if (!isPlainObject(layer)) return;
  for (const [key, value] of Object.entries(layer)) {
    if (!Object.hasOwn(DEFAULT_EFFECTIVE_PREFERENCES, key)) continue;
    const valid = trusted
      ? isTrustedPreferenceOverride(key, value)
      : Boolean(DEFAULT_PREFERENCE_ALLOWLIST[key]?.(value));
    if (!valid) continue;
    target[key] = value;
    sources[key] = source;
  }
}

function isTrustedPreferenceOverride(key, value) {
  if (key === 'controls.profile') {
    return typeof value === 'string' && /^[a-z0-9][a-z0-9_-]{0,79}$/i.test(value);
  }
  if (key === 'video.shader') {
    return typeof value === 'string'
      && /^[a-z0-9][a-z0-9._-]{0,159}$/i.test(value)
      && !value.includes('..');
  }
  return Boolean(DEFAULT_PREFERENCE_ALLOWLIST[key]?.(value));
}

function boundedJson(value, label, maxBytes) {
  let json;
  try {
    json = JSON.stringify(value);
  } catch {
    throw new AccountStoreValidationError(`${label} is not JSON serializable`);
  }
  if (json === undefined) throw new AccountStoreValidationError(`${label} is not JSON serializable`);
  if (Buffer.byteLength(json, 'utf8') > maxBytes) throw new AccountStoreValidationError(`${label} is too large`);
  return json;
}

function requireUuid(value, label) {
  const normalized = String(value || '').trim();
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(normalized)) {
    throw new AccountStoreValidationError(`${label} must be a UUID`);
  }
  return normalized;
}

function requireNonEmptyString(value, label, maxLength) {
  const normalized = String(value ?? '').trim();
  if (!normalized) throw new AccountStoreValidationError(`${label} is required`);
  if (normalized.length > maxLength) throw new AccountStoreValidationError(`${label} exceeds ${maxLength} characters`);
  return normalized;
}

function requireSecretString(value, label, maxLength) {
  const normalized = String(value ?? '');
  if (!normalized) throw new AccountStoreValidationError(`${label} is required`);
  if (normalized.length > maxLength) throw new AccountStoreValidationError(`${label} exceeds ${maxLength} characters`);
  return normalized;
}

function normalizeOptionalString(value, label, maxLength) {
  const normalized = String(value ?? '').trim();
  if (normalized.length > maxLength) throw new AccountStoreValidationError(`${label} exceeds ${maxLength} characters`);
  if (/\u0000/u.test(normalized)) throw new AccountStoreValidationError(`${label} contains a null character`);
  return normalized;
}

function normalizeNullableString(value, label, maxLength) {
  if (value === null || value === undefined || value === '') return null;
  return normalizeOptionalString(value, label, maxLength);
}

function normalizeAvatarPath(value) {
  const normalized = normalizeNullableString(value, 'avatarPath', 1024);
  if (normalized === null) return null;
  if (path.isAbsolute(normalized) || normalized.split(/[\\/]+/u).includes('..')) {
    throw new AccountStoreValidationError('avatarPath must be a generated relative path');
  }
  if (!/^[a-z0-9][a-z0-9._/-]*$/i.test(normalized)) {
    throw new AccountStoreValidationError('avatarPath contains unsupported characters');
  }
  return normalized;
}

function requirePositiveInteger(value, label) {
  const number = Number(value);
  if (!Number.isSafeInteger(number) || number < 1) throw new AccountStoreValidationError(`${label} must be a positive integer`);
  return number;
}

function requireFutureIso(value, label) {
  const timestamp = Date.parse(String(value || ''));
  if (!Number.isFinite(timestamp) || timestamp <= Date.now()) throw new AccountStoreValidationError(`${label} must be a future ISO timestamp`);
  return new Date(timestamp).toISOString();
}

function safeIso(value, fallback) {
  const timestamp = Date.parse(String(value || ''));
  return Number.isFinite(timestamp) ? new Date(timestamp).toISOString() : fallback;
}

function nullableSafeIso(value) {
  const timestamp = Date.parse(String(value || ''));
  return Number.isFinite(timestamp) ? new Date(timestamp).toISOString() : null;
}

function nowIso() {
  return new Date().toISOString();
}

function requireChanged(result) {
  if (Number(result.changes) < 1) throw new AccountStoreValidationError('Record was not found or is no longer active', 'ACCOUNT_STORE_NOT_FOUND');
}

function rejectUnknownKeys(value, allowed, label) {
  const unknown = Object.keys(value).filter((key) => !allowed.has(key));
  if (unknown.length) throw new AccountStoreValidationError(`Unknown ${label} fields: ${unknown.join(', ')}`);
}

function isPlainObject(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

function requirePlainObject(value, label) {
  if (!isPlainObject(value)) throw new AccountStoreValidationError(`${label} must be an object`);
}

function isBoolean(value) {
  return typeof value === 'boolean';
}

function shortString(maxLength) {
  return (value) => typeof value === 'string' && value.length <= maxLength && !/\u0000/u.test(value);
}

function readBoundedJson(filePath) {
  const stat = fs.statSync(filePath);
  if (!stat.isFile() || stat.size > MAX_LEGACY_JSON_BYTES) {
    throw new AccountStoreValidationError(`Legacy JSON is not a bounded file: ${filePath}`);
  }
  const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8'));
  if (!isPlainObject(parsed)) throw new AccountStoreValidationError(`Legacy JSON root must be an object: ${filePath}`);
  return parsed;
}

module.exports = {
  AccountStore,
  AccountStoreValidationError,
  DEFAULT_EFFECTIVE_PREFERENCES,
  DEFAULT_PREFERENCE_ALLOWLIST,
  DEFAULT_PREFERENCE_ALLOWLIST_VERSION,
  LEGACY_MIGRATION_SOURCE,
  backupLegacyAccountFiles,
  hashPassword,
  isPasswordHash,
  resolveEffectivePreferences,
  resolveAchievementPopupStyle,
  verifyPassword,
};
