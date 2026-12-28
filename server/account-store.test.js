const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('node:child_process');
const { DatabaseSync } = require('node:sqlite');
const test = require('node:test');

const {
  AccountStore,
  AccountStoreValidationError,
  hashPassword,
  verifyPassword,
} = require('./account-store');

test('skips migrations committed by the other service while waiting for the writer lock', (t) => {
  const configDir = fs.mkdtempSync(path.join(os.tmpdir(), 'emuhub-account-race-'));
  t.after(() => fs.rmSync(configDir, { recursive: true, force: true }));
  let otherVersions;
  class DelayedStore extends AccountStore {
    _transaction(callback) {
      if (!otherVersions) {
        const other = new AccountStore({ configDir });
        try {
          otherVersions = other.db.prepare('SELECT * FROM schema_migrations ORDER BY version').all();
        } finally {
          other.close();
        }
      }
      return super._transaction(callback);
    }
  }
  const store = new DelayedStore({ configDir });
  try {
    assert.ok(otherVersions.length);
    assert.deepEqual(store.db.prepare('SELECT * FROM schema_migrations ORDER BY version').all(), otherVersions);
    assert.equal(store.db.prepare('PRAGMA integrity_check').get().integrity_check, 'ok');
  } finally {
    store.close();
  }
});

function createFixture(t) {
  const configDir = fs.mkdtempSync(path.join(os.tmpdir(), 'emuhub-account-store-'));
  const store = new AccountStore({ configDir });
  t.after(() => {
    store.close();
    fs.rmSync(configDir, { recursive: true, force: true });
  });
  return { configDir, store };
}

function collectChild(child) {
  let stdout = '';
  let stderr = '';
  child.stdout.on('data', (chunk) => { stdout += chunk; });
  child.stderr.on('data', (chunk) => { stderr += chunk; });
  return new Promise((resolve, reject) => {
    child.once('error', reject);
    child.once('exit', (code, signal) => resolve({ code, signal, stdout, stderr }));
  });
}

function waitForChildSignal(child, signalText) {
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error(`Timed out waiting for child signal: ${signalText}`)), 5_000);
    const onData = (chunk) => {
      if (!String(chunk).includes(signalText)) return;
      clearTimeout(timeout);
      child.stdout.off('data', onData);
      resolve();
    };
    child.stdout.on('data', onData);
    child.once('error', (error) => {
      clearTimeout(timeout);
      reject(error);
    });
  });
}

test('waits through a concurrent SQLite startup lock', async (t) => {
  const configDir = fs.mkdtempSync(path.join(os.tmpdir(), 'emuhub-account-lock-'));
  const databasePath = path.join(configDir, 'emuhub-users.sqlite');
  t.after(() => fs.rmSync(configDir, { recursive: true, force: true }));

  const holder = spawn(process.execPath, ['-e', `
    const { DatabaseSync } = require('node:sqlite');
    const db = new DatabaseSync(${JSON.stringify(databasePath)});
    db.exec('BEGIN EXCLUSIVE; CREATE TABLE lock_holder (id INTEGER);');
    process.stdout.write('LOCKED\\n');
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 700);
    db.exec('COMMIT');
    db.close();
  `], { stdio: ['ignore', 'pipe', 'pipe'] });
  const holderDone = collectChild(holder);
  await waitForChildSignal(holder, 'LOCKED');

  const initializer = spawn(process.execPath, ['-e', `
    const { AccountStore } = require(${JSON.stringify(path.join(__dirname, 'account-store.js'))});
    const store = new AccountStore({ configDir: ${JSON.stringify(configDir)} });
    process.stdout.write(store.getJournalMode());
    store.close();
  `], { stdio: ['ignore', 'pipe', 'pipe'] });
  const [holderResult, initializerResult] = await Promise.all([holderDone, collectChild(initializer)]);

  assert.equal(holderResult.code, 0, holderResult.stderr);
  assert.equal(initializerResult.code, 0, initializerResult.stderr);
  assert.equal(initializerResult.stdout, 'wal');
});

test('upgrades an existing version-4 account database with forced-password state', (t) => {
  const configDir = fs.mkdtempSync(path.join(os.tmpdir(), 'emuhub-account-v4-'));
  const databasePath = path.join(configDir, 'emuhub-users.sqlite');
  t.after(() => fs.rmSync(configDir, { recursive: true, force: true }));
  const legacy = new DatabaseSync(databasePath);
  legacy.exec(`
    CREATE TABLE schema_migrations (
      version INTEGER PRIMARY KEY,
      applied_at TEXT NOT NULL
    ) STRICT;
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
    INSERT INTO schema_migrations (version, applied_at) VALUES
      (1, '2026-01-01T00:00:00.000Z'),
      (2, '2026-01-01T00:00:00.000Z'),
      (3, '2026-01-01T00:00:00.000Z'),
      (4, '2026-01-01T00:00:00.000Z');
  `);
  legacy.close();

  const store = new AccountStore({ configDir });
  const passwordColumn = store.db.prepare('PRAGMA table_info(users)').all()
    .find((column) => column.name === 'must_change_password');
  assert.ok(passwordColumn);
  assert.equal(String(passwordColumn.dflt_value), '0');
  assert.deepEqual(
    store.db.prepare('SELECT version FROM schema_migrations ORDER BY version').all().map((row) => Number(row.version)),
    [1, 2, 3, 4, 5, 6],
  );
  store.close();
});

test('migrates the legacy owner only after exact source backups are created', (t) => {
  const configDir = fs.mkdtempSync(path.join(os.tmpdir(), 'emuhub-account-migration-'));
  const passwordHash = hashPassword('legacy-password');
  const settings = {
    remoteAccess: {
      policy: 'anonymous_play',
      ownerUsername: 'LegacyOwner',
      ownerPassword: passwordHash,
    },
  };
  const remoteState = {
    version: 1,
    secret: 'not-imported-into-the-account-database',
    devices: {
      'legacy-device-id': {
        id: 'legacy-device-id',
        name: 'Owner iPhone',
        platform: 'ios',
        clientId: 'ios',
        userAgent: 'EmuHub iOS Tests',
        createdAt: '2026-01-01T00:00:00.000Z',
        lastSeenAt: '2026-01-02T00:00:00.000Z',
        revokedAt: '',
      },
    },
    refreshTokens: {
      'legacy-refresh-id': {
        id: 'legacy-refresh-id',
        tokenHash: 'legacy-refresh-token-hash',
        deviceId: 'legacy-device-id',
        clientId: 'ios',
        createdAt: '2026-01-01T00:00:00.000Z',
        expiresAt: '2027-01-01T00:00:00.000Z',
        lastUsedAt: '2026-01-02T00:00:00.000Z',
        revokedAt: '',
      },
    },
    favorites: {
      owner: [{ systemId: 'nes', gameKey: 'mario', title: 'Super Mario Bros.', addedAt: '2026-01-03T00:00:00.000Z' }],
    },
    recents: {
      owner: [{ systemId: 'snes', gameKey: 'zelda', title: 'A Link to the Past', playedAt: '2026-01-04T00:00:00.000Z' }],
    },
  };
  const settingsText = `${JSON.stringify(settings, null, 2)}\n`;
  const stateText = `${JSON.stringify(remoteState, null, 2)}\n`;
  fs.writeFileSync(path.join(configDir, 'settings.json'), settingsText);
  fs.writeFileSync(path.join(configDir, 'remote-access-state.json'), stateText);

  const store = new AccountStore({ configDir });
  t.after(() => {
    store.close();
    fs.rmSync(configDir, { recursive: true, force: true });
  });

  assert.equal(store.getJournalMode(), 'wal');
  for (const suffix of ['', '-wal', '-shm']) {
    const sqlitePath = path.join(configDir, `emuhub-users.sqlite${suffix}`);
    if (fs.existsSync(sqlitePath)) {
      assert.equal(fs.statSync(sqlitePath).mode & 0o777, 0o600, `${suffix || ' main DB'} is private`);
    }
  }
  const result = store.migrateLegacyAccountData();
  assert.equal(result.migrated, true);
  assert.match(result.ownerUserId, /^[0-9a-f-]{36}$/i);
  assert.deepEqual(result.counts, { users: 1, devices: 1, refreshSessions: 1, favorites: 1, recents: 1 });
  assert.equal(result.backup.files.length, 2);
  assert.equal(fs.readFileSync(path.join(result.backup.backupDir, 'settings.json'), 'utf8'), settingsText);
  assert.equal(fs.readFileSync(path.join(result.backup.backupDir, 'remote-access-state.json'), 'utf8'), stateText);
  assert.equal(fs.statSync(path.join(result.backup.backupDir, 'settings.json')).mode & 0o777, 0o600);

  const owner = store.findUserForLogin('legacyowner');
  assert.equal(owner.id, result.ownerUserId);
  assert.equal(owner.role, 'admin');
  assert.equal(owner.mustChangePassword, false);
  assert.equal(owner.passwordHash, passwordHash);
  assert.equal(store.authenticateUser('LEGACYOWNER', 'legacy-password').id, owner.id);
  assert.deepEqual(store.listFavorites(owner.id).map((item) => item.gameKey), ['mario']);
  assert.deepEqual(store.listRecents(owner.id).map((item) => item.gameKey), ['zelda']);
  const [device] = store.listDevices(owner.id);
  assert.notEqual(device.id, 'legacy-device-id');
  assert.equal(device.name, 'Owner iPhone');
  const [session] = store.listRefreshSessions(owner.id);
  assert.notEqual(session.id, 'legacy-refresh-id');
  assert.equal(session.deviceId, device.id);
  assert.equal(store.findActiveRefreshSessionByTokenHash('legacy-refresh-token-hash').id, session.id);
  assert.equal(store.listAuditEvents({ userId: owner.id })[0].action, 'account.legacy_migrated');

  const secondAttempt = store.migrateLegacyAccountData();
  assert.equal(secondAttempt.migrated, false);
  assert.equal(secondAttempt.reason, 'already_migrated');
  assert.equal(store.listUsers().length, 1);
});

test('keeps passwordless legacy state recoverable through one-time first-admin bootstrap', (t) => {
  const configDir = fs.mkdtempSync(path.join(os.tmpdir(), 'emuhub-account-bootstrap-'));
  fs.writeFileSync(path.join(configDir, 'settings.json'), JSON.stringify({
    remoteAccess: { ownerUsername: 'PasswordlessOwner', ownerPassword: '' },
  }));
  fs.writeFileSync(path.join(configDir, 'remote-access-state.json'), JSON.stringify({
    favorites: { owner: [{ systemId: 'nes', gameKey: 'metroid' }] },
  }));
  const store = new AccountStore({ configDir });
  t.after(() => {
    store.close();
    fs.rmSync(configDir, { recursive: true, force: true });
  });

  const migration = store.migrateLegacyAccountData();
  assert.equal(migration.migrated, true);
  assert.equal(migration.ownerUserId, null);
  assert.equal(migration.counts.users, 0);
  assert.equal(migration.migration.details.bootstrapRequired, true);
  assert.equal(migration.migration.details.skippedLegacyOwnerReason, 'missing_owner_password');
  assert.deepEqual(store.getBootstrapState(), { required: true, userCount: 0, activeAdminCount: 0 });

  const admin = store.bootstrapFirstAdmin({
    username: 'FirstAdmin',
    password: 'first-admin-password',
    nickname: 'First Admin',
  });
  assert.equal(admin.role, 'admin');
  assert.equal(admin.status, 'active');
  assert.equal(admin.mustChangePassword, false);
  assert.equal(store.authenticateUser('firstadmin', 'first-admin-password').id, admin.id);
  assert.deepEqual(store.getBootstrapState(), { required: false, userCount: 1, activeAdminCount: 1 });
  assert.equal(store.listAuditEvents({ userId: admin.id })[0].action, 'account.bootstrap_admin_created');
  assert.throws(
    () => store.bootstrapFirstAdmin({ username: 'SecondAdmin', password: 'second-admin-password' }),
    (error) => error instanceof AccountStoreValidationError && error.code === 'ACCOUNT_STORE_BOOTSTRAP_CLOSED',
  );
});

test('supports scrypt-compatible case-insensitive login lookup without exposing hashes in public users', (t) => {
  const { store } = createFixture(t);
  const admin = store.createUser({
    username: 'ArcadeAdmin',
    password: 'correct horse battery staple',
    role: 'admin',
    nickname: 'Arcade Admin',
  });

  assert.equal(admin.passwordHash, undefined);
  assert.equal(admin.mustChangePassword, true);
  const loginRecord = store.findUserForLogin('arcadeadmin');
  assert.match(loginRecord.passwordHash, /^scrypt\$/);
  assert.equal(verifyPassword(loginRecord.passwordHash, 'correct horse battery staple'), true);
  assert.equal(verifyPassword(loginRecord.passwordHash, 'wrong password'), false);
  assert.equal(store.authenticateUser('ARCADEADMIN', 'correct horse battery staple').id, admin.id);
  assert.equal(store.authenticateUser('ARCADEADMIN', 'wrong password'), null);

  const spaced = store.createUser({ username: 'space-password', password: '  intentional spaces  ' });
  assert.equal(store.authenticateUser(spaced.username, '  intentional spaces  ').id, spaced.id);
  assert.equal(store.authenticateUser(spaced.username, 'intentional spaces'), null);

  store.setUserStatus(admin.id, 'disabled', { actorUserId: admin.id });
  assert.equal(store.authenticateUser('ArcadeAdmin', 'correct horse battery staple'), null);
});

test('rejects weak passwords for new users and resets', (t) => {
  const { store } = createFixture(t);
  assert.throws(
    () => store.createUser({ username: 'weak-user', password: 'short' }),
    (error) => error instanceof AccountStoreValidationError && error.code === 'ACCOUNT_STORE_PASSWORD_WEAK',
  );
  const user = store.createUser({ username: 'strong-user', password: 'strong-password' });
  assert.throws(
    () => store.setUserPassword(user.id, 'tiny'),
    (error) => error instanceof AccountStoreValidationError && error.code === 'ACCOUNT_STORE_PASSWORD_WEAK',
  );
});

test('forces an administrator-reset password to be replaced and verifies the current password', (t) => {
  const { store } = createFixture(t);
  const admin = store.createUser({ username: 'reset-admin', password: 'admin-password', role: 'admin' });
  const user = store.createUser({ username: 'reset-player', password: 'original-password' });

  const reset = store.setUserPassword(user.id, 'temporary-password', { actorUserId: admin.id });
  assert.equal(reset.mustChangePassword, true);
  assert.equal(store.authenticateUser(user.username, 'original-password'), null);
  assert.equal(store.authenticateUser(user.username, 'temporary-password').mustChangePassword, true);
  assert.equal(store.listAuditEvents({ userId: user.id })[0].action, 'account.password_reset');

  assert.throws(
    () => store.changeOwnPassword(user.id, 'wrong-password', 'replacement-password'),
    (error) => (
      error instanceof AccountStoreValidationError
      && error.code === 'ACCOUNT_STORE_CURRENT_PASSWORD_INVALID'
    ),
  );
  assert.equal(store.getUserById(user.id).mustChangePassword, true);
  assert.throws(
    () => store.changeOwnPassword(user.id, 'temporary-password', 'temporary-password'),
    (error) => error instanceof AccountStoreValidationError && error.code === 'ACCOUNT_STORE_PASSWORD_REUSED',
  );

  const changed = store.changeOwnPassword(user.id, 'temporary-password', 'replacement-password');
  assert.equal(changed.mustChangePassword, false);
  assert.equal(store.authenticateUser(user.username, 'temporary-password'), null);
  assert.equal(store.authenticateUser(user.username, 'replacement-password').mustChangePassword, false);
  assert.equal(store.listAuditEvents({ userId: user.id })[0].action, 'account.password_changed');
});

test('allows an administrator to create a ready-to-use account password', (t) => {
  const { store } = createFixture(t);
  const user = store.createUser({
    username: 'ready-player',
    password: 'ready-player-password',
    mustChangePassword: false,
  });

  assert.equal(user.mustChangePassword, false);
  assert.equal(store.authenticateUser(user.username, 'ready-player-password').mustChangePassword, false);
});

test('keeps favorites, recents, devices, and refresh-session metadata separated by user', (t) => {
  const { store } = createFixture(t);
  const alice = store.createUser({ username: 'alice', password: 'alice-password' });
  const bob = store.createUser({ username: 'bob', password: 'bob-password' });

  store.setFavorite(alice.id, { systemId: 'nes', gameKey: 'metroid', title: 'Metroid' });
  store.setFavorite(bob.id, { systemId: 'genesis', gameKey: 'sonic', title: 'Sonic' });
  store.recordRecent(alice.id, { systemId: 'snes', gameKey: 'fzero', title: 'F-Zero' });
  store.recordRecent(bob.id, { systemId: 'psx', gameKey: 'wipeout', title: 'Wipeout' });

  assert.deepEqual(store.listFavorites(alice.id).map((item) => item.gameKey), ['metroid']);
  assert.deepEqual(store.listFavorites(bob.id).map((item) => item.gameKey), ['sonic']);
  assert.deepEqual(store.listRecents(alice.id).map((item) => item.gameKey), ['fzero']);
  assert.deepEqual(store.listRecents(bob.id).map((item) => item.gameKey), ['wipeout']);

  const aliceDevice = store.createDevice(alice.id, { name: 'Alice iPhone', platform: 'ios', clientId: 'ios' });
  const bobDevice = store.createDevice(bob.id, { name: 'Bob Browser', platform: 'web', clientId: 'web' });
  assert.equal(store.getDevice(bob.id, aliceDevice.id), null);
  assert.deepEqual(store.listDevices(alice.id).map((device) => device.id), [aliceDevice.id]);
  assert.deepEqual(store.listDevices(bob.id).map((device) => device.id), [bobDevice.id]);

  const expiresAt = new Date(Date.now() + 60_000).toISOString();
  const aliceSession = store.createRefreshSession(alice.id, {
    deviceId: aliceDevice.id,
    tokenHash: 'alice-token-hash',
    clientId: 'ios',
    expiresAt,
  });
  store.createRefreshSession(bob.id, {
    deviceId: bobDevice.id,
    tokenHash: 'bob-token-hash',
    clientId: 'web',
    expiresAt,
  });
  assert.equal(store.getRefreshSession(bob.id, aliceSession.id), null);
  assert.equal(store.findActiveRefreshSessionByTokenHash('alice-token-hash').userId, alice.id);
  assert.equal(store.listRefreshSessions(bob.id).length, 1);
  assert.equal(Object.hasOwn(store.listRefreshSessions(bob.id)[0], 'tokenHash'), false);
});

test('deleting a user cascades private account data and retains a de-identified audit event', (t) => {
  const { store } = createFixture(t);
  const admin = store.createUser({ username: 'admin-delete-test', password: 'admin-password', role: 'admin' });
  const player = store.createUser({ username: 'player-delete-test', password: 'player-password' });
  store.setFavorite(player.id, { systemId: 'nes', gameKey: 'metroid', title: 'Metroid' });
  store.recordRecent(player.id, { systemId: 'snes', gameKey: 'fzero', title: 'F-Zero' });
  const device = store.createDevice(player.id, { name: 'Player browser', platform: 'web', clientId: 'web' });
  store.createRefreshSession(player.id, {
    deviceId: device.id,
    tokenHash: 'delete-player-token',
    clientId: 'web',
    expiresAt: new Date(Date.now() + 60_000).toISOString(),
  });

  assert.deepEqual(store.deleteUser(player.id, { actorUserId: admin.id }), {
    id: player.id,
    username: 'player-delete-test',
    role: 'player',
  });
  assert.equal(store.getUserById(player.id), null);
  assert.equal(store.db.prepare('SELECT COUNT(*) AS count FROM favorites WHERE user_id = ?').get(player.id).count, 0);
  assert.equal(store.db.prepare('SELECT COUNT(*) AS count FROM recents WHERE user_id = ?').get(player.id).count, 0);
  assert.equal(store.db.prepare('SELECT COUNT(*) AS count FROM devices WHERE user_id = ?').get(player.id).count, 0);
  assert.equal(store.db.prepare('SELECT COUNT(*) AS count FROM refresh_sessions WHERE user_id = ?').get(player.id).count, 0);
  const deletion = store.listAuditEvents({ limit: 10 }).find((event) => event.action === 'account.deleted');
  assert.equal(deletion.subjectUserId, null);
  assert.equal(deletion.actorUserId, admin.id);
  assert.equal(deletion.details.username, 'player-delete-test');
});

test('encrypts each RetroAchievements runtime token with a restricted separate key', (t) => {
  const { configDir, store } = createFixture(t);
  const user = store.createUser({ username: 'ra-player', password: 'ra-player-password' });
  const token = 'ra_runtime_token_plaintext_canary_123456789';
  assert.deepEqual(store.listRetroAchievementsLinkedUserIds(), []);

  const connection = store.setRetroAchievementsConnection(user.id, {
    username: 'RetroPlayer',
    externalId: '12345',
    token,
  });
  assert.deepEqual(connection, {
    userId: user.id,
    username: 'RetroPlayer',
    externalId: '12345',
    linkedAt: connection.linkedAt,
    updatedAt: connection.updatedAt,
  });
  assert.equal(connection.token, undefined);
  assert.equal(store.getRetroAchievementsToken(user.id), token);
  assert.deepEqual(store.listRetroAchievementsLinkedUserIds(), [user.id]);

  const keyPath = path.join(configDir, 'secrets', 'account-store.key');
  assert.equal(fs.statSync(keyPath).mode & 0o777, 0o600);
  assert.equal(fs.readFileSync(keyPath).length, 32);
  store.close();
  for (const suffix of ['', '-wal', '-shm']) {
    const sqlitePath = path.join(configDir, `emuhub-users.sqlite${suffix}`);
    if (fs.existsSync(sqlitePath)) {
      assert.equal(fs.readFileSync(sqlitePath).includes(Buffer.from(token, 'utf8')), false, `${suffix || ' main DB'} leaked plaintext`);
    }
  }
  const reopened = new AccountStore({ configDir });
  t.after(() => reopened.close());
  assert.equal(reopened.getRetroAchievementsToken(user.id), token);
  assert.deepEqual(reopened.listRetroAchievementsLinkedUserIds(), [user.id]);
});

test('popup overrides follow the server until explicitly selected and never change hardcore or sync', (t) => {
  const { store } = createFixture(t);
  const user = store.createUser({ username: 'popup-player', password: 'preferences-password' });
  const key = 'achievements.popupStyle';
  const read = (popupDefault) => store.getEffectivePreferences(user.id, { popupDefault }).effective;
  assert.equal(read()[key], 'detailed');
  assert.equal(read('compact')[key], 'compact');
  assert.equal(read('invalid')[key], 'detailed');
  store.setPreferences(user.id, { [key]: 'off', 'achievements.mode': 'hardcore' });
  assert.equal(read('detailed')[key], 'off');
  assert.equal(read()['achievements.syncEnabled'], true);
  assert.throws(() => store.setPreferences(user.id, { [key]: 'bad' }), AccountStoreValidationError);
  store.setPreferences(user.id, { [key]: 'detailed' });
  assert.equal(read('off')[key], 'detailed');
  store.setPreferences(user.id, { [key]: 'inherit' });
  assert.equal(read('off')[key], 'off');
  assert.equal(read('detailed')[key], 'detailed');
  assert.equal(read()['achievements.mode'], 'hardcore');
});

test('applies the versioned preference allowlist atomically', (t) => {
  const { store } = createFixture(t);
  const user = store.createUser({ username: 'preferences-player', password: 'preferences-password' });

  assert.deepEqual(store.setPreferences(user.id, {
    'achievements.mode': 'hardcore',
    'achievements.syncEnabled': false,
    'cloudSaves.enabled': false,
    'audio.volume': 0.65,
    'controls.profile': '8bitdo-standard',
    'gameplay.cheatsEnabled': false,
    'ui.theme': 'emuhub',
    'ui.loginTheme': 'profile',
    'video.shader': 'gb-dot-matrix-DMG.glslp',
  }), {
    version: 6,
    values: {
      'achievements.mode': 'hardcore',
      'achievements.syncEnabled': false,
      'cloudSaves.enabled': false,
      'audio.volume': 0.65,
      'controls.profile': '8bitdo-standard',
      'gameplay.cheatsEnabled': false,
      'ui.theme': 'emuhub',
      'ui.loginTheme': 'profile',
      'video.shader': 'gb-dot-matrix-DMG.glslp',
    },
  });

  assert.throws(
    () => store.setPreferences(user.id, { 'audio.volume': 0.1, 'unsafe.shellCommand': 'rm -rf /' }),
    (error) => error instanceof AccountStoreValidationError && error.code === 'ACCOUNT_STORE_PREFERENCE_NOT_ALLOWED',
  );
  assert.equal(store.getPreferences(user.id).values['audio.volume'], 0.65);

  for (const theme of ['ultraviolet', 'emerald', 'gold', 'matrix']) {
    assert.equal(store.setPreferences(user.id, { 'ui.theme': theme }).values['ui.theme'], theme);
  }

  assert.throws(
    () => store.setPreferences(user.id, { 'ui.theme': 'pink' }),
    (error) => error instanceof AccountStoreValidationError && error.code === 'ACCOUNT_STORE_PREFERENCE_INVALID',
  );

  assert.throws(
    () => store.setPreferences(user.id, { 'gameplay.fastForwardRate': 100 }),
    (error) => error instanceof AccountStoreValidationError && error.code === 'ACCOUNT_STORE_PREFERENCE_INVALID',
  );
  for (const patch of [
    { 'achievements.mode': 'ultra-hardcore' },
    { 'controls.keyboardMode': 'javascript:alert(1)' },
    { 'controls.profile': '../../shell' },
    { 'ui.theme': 'javascript:alert(1)' },
    { 'ui.loginTheme': 'custom' },
    { 'video.aspectRatio': 'expression(calc())' },
    { 'video.shader': '../../untrusted.glslp' },
    { 'gameplay.fastForwardRate': 1.25 },
  ]) {
    assert.throws(
      () => store.setPreferences(user.id, patch),
      (error) => error instanceof AccountStoreValidationError && error.code === 'ACCOUNT_STORE_PREFERENCE_INVALID',
    );
  }
  store.setPreferences(user.id, { 'video.shader': null });
  assert.equal(Object.hasOwn(store.getPreferences(user.id).values, 'video.shader'), false);
});

test('resolves effective preferences with safety then game then system then user precedence', (t) => {
  const { store } = createFixture(t);
  const user = store.createUser({ username: 'effective-player', password: 'effective-password' });
  store.setPreferences(user.id, {
    'audio.volume': 0.6,
    'controls.keyboardMode': 'retropad',
    'gameplay.cheatsEnabled': true,
    'video.shader': 'crt-aperture.glslp',
    'video.shaderEnabled': true,
  });

  const result = store.getEffectivePreferences(user.id, {
    systemOverrides: {
      'audio.volume': 0.7,
      'video.shader': 'lcd-shader-gbc-color.glslp',
      'video.shaderEnabled': false,
    },
    gameOverrides: {
      'audio.volume': 0.75,
      'gameplay.cheatsEnabled': true,
    },
    safetyOverrides: {
      'controls.keyboardMode': 'raw',
      'controls.profile': 'direct_keyboard',
      'gameplay.cheatsEnabled': false,
    },
    supportedKeys: ['audio.volume', 'controls.keyboardMode', 'controls.profile', 'gameplay.cheatsEnabled'],
  });

  assert.equal(result.version, 6);
  assert.equal(result.requested['audio.volume'], 0.6);
  assert.equal(result.effective['audio.volume'], 0.75);
  assert.equal(result.sources['audio.volume'], 'game');
  assert.equal(result.effective['controls.keyboardMode'], 'raw');
  assert.equal(result.sources['controls.keyboardMode'], 'safety');
  assert.equal(result.effective['controls.profile'], 'direct_keyboard');
  assert.equal(result.effective['gameplay.cheatsEnabled'], false);
  assert.equal(result.sources['gameplay.cheatsEnabled'], 'safety');
  assert.equal(result.effective['video.shader'], 'lcd-shader-gbc-color.glslp');
  assert.equal(result.sources['video.shader'], 'system');
  assert.equal(result.effective['video.shaderEnabled'], false);
  assert.equal(result.sources['video.shaderEnabled'], 'system');
  assert.ok(result.unsupported.includes('video.shader'));
});
