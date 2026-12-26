const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');
const test = require('node:test');

const {
  DEFAULT_REMOTE_ACCESS_SETTINGS,
  createRemoteLaunchSession,
  createRemoteDevice,
  endRemoteSession,
  issueRemoteAuthTokens,
  findReusableRemoteDevice,
  listRemoteDeviceSessions,
  listRemoteDevices,
  refreshRemoteAuthTokens,
  renewRemoteLaunchSession,
  revokeRemoteDeviceSessionGroup,
  revokeRemoteDevicesByClientIds,
  touchRemoteSession,
  validateRemoteCheatSessionAccess,
  verifyRemoteAccessToken,
  verifyRemoteLaunchToken,
  issueRemoteDesktopStreamToken,
  verifyRemoteDesktopStreamToken,
} = require('./remote-access');

test('desktop stream tokens are game-session scoped and end with the session', () => withTempConfig((configDir) => {
  const device = createRemoteDevice(configDir, {
    userId: 'alice', clientId: 'desktop-windows', deviceName: 'Test PC',
  });
  const launch = createRemoteLaunchSession(configDir, DEFAULT_REMOTE_ACCESS_SETTINGS, {
    deviceId: device.id,
    userId: 'alice',
    clientId: 'desktop-windows',
    systemId: 'ps3',
    gameKey: 'test-game',
  });
  const stream = issueRemoteDesktopStreamToken(
    configDir, launch.launchToken, launch.session.id, DEFAULT_REMOTE_ACCESS_SETTINGS,
  );
  assert.ok(stream?.token);
  assert.equal(
    verifyRemoteDesktopStreamToken(configDir, stream.token, launch.session.id, DEFAULT_REMOTE_ACCESS_SETTINGS)?.session.gameKey,
    'test-game',
  );
  assert.equal(verifyRemoteDesktopStreamToken(configDir, stream.token, 'another-session', DEFAULT_REMOTE_ACCESS_SETTINGS), null);
  assert.equal(verifyRemoteLaunchToken(configDir, stream.token, launch.session.id, DEFAULT_REMOTE_ACCESS_SETTINGS), null);
  endRemoteSession(configDir, launch.session.id, 'ended');
  assert.equal(verifyRemoteDesktopStreamToken(configDir, stream.token, launch.session.id, DEFAULT_REMOTE_ACCESS_SETTINGS), null);
}));

function withTempConfig(callback) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'emuhub-remote-access-test-'));
  const cleanup = () => fs.rmSync(root, { recursive: true, force: true });
  try {
    const result = callback(root);
    if (result && typeof result.then === 'function') return result.finally(cleanup);
    cleanup();
    return result;
  } catch (error) {
    cleanup();
    throw error;
  }
}

function runRemoteChild(source, environment) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, ['-e', source], {
      env: { ...process.env, ...environment },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (chunk) => { stdout += chunk; });
    child.stderr.on('data', (chunk) => { stderr += chunk; });
    child.on('error', reject);
    child.on('exit', (code) => {
      if (code === 0) resolve(stdout);
      else reject(new Error(`Remote access child exited ${code}: ${stderr}`));
    });
  });
}

const synchronizedRemoteChildPrelude = `
const fs = require('node:fs');
const remote = require(process.env.REMOTE_MODULE);
const target = Number(process.env.TARGET_MS);
const statePath = process.env.STATE_PATH;
const originalRead = fs.readFileSync;
let delayed = false;
fs.readFileSync = function(file, ...args) {
  const value = originalRead.call(this, file, ...args);
  if (!delayed && (typeof file === 'number' || String(file) === statePath)) {
    delayed = true;
    const wait = target - Date.now();
    if (wait > 0) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, wait);
  }
  return value;
};
`;

test('binds access and rotating refresh tokens to a user and device', () => withTempConfig((configDir) => {
  const user = {
    id: '8c0df3f4-349e-4ff1-855e-9b36ca319a74',
    username: 'player-one',
    role: 'player',
  };
  const device = createRemoteDevice(configDir, {
    deviceName: 'Test Browser',
    clientId: 'web',
    userId: user.id,
  });
  const tokens = issueRemoteAuthTokens(configDir, DEFAULT_REMOTE_ACCESS_SETTINGS, device, user);
  const verified = verifyRemoteAccessToken(configDir, tokens.accessToken);

  assert.equal(verified.payload.sub, user.id);
  assert.equal(verified.payload.username, user.username);
  assert.equal(verified.payload.role, user.role);
  assert.equal(verified.device.userId, user.id);

  const refreshed = refreshRemoteAuthTokens(configDir, DEFAULT_REMOTE_ACCESS_SETTINGS, tokens.refreshToken);
  assert.equal(refreshed.user.id, user.id);
  assert.equal(refreshed.user.username, user.username);
  assert.equal(verifyRemoteAccessToken(configDir, refreshed.tokens.accessToken).payload.sub, user.id);
  assert.equal(refreshRemoteAuthTokens(configDir, DEFAULT_REMOTE_ACCESS_SETTINGS, tokens.refreshToken), null);
}));

test('filters devices by owner and rejects malformed token signatures safely', () => withTempConfig((configDir) => {
  createRemoteDevice(configDir, { userId: 'owner-a', deviceName: 'A' });
  createRemoteDevice(configDir, { userId: 'owner-b', deviceName: 'B' });

  assert.deepEqual(listRemoteDevices(configDir, 'owner-a').map((device) => device.name), ['A']);
  assert.doesNotThrow(() => verifyRemoteAccessToken(configDir, 'e30.short'));
  assert.equal(verifyRemoteAccessToken(configDir, 'e30.short'), null);
}));

test('reuses endpoint identity and lists only consolidated active endpoint sessions', () => withTempConfig((configDir) => {
  const user = { id: 'player-one', username: 'player-one', role: 'player' };
  const identity = {
    userId: user.id,
    deviceName: 'macOS browser',
    platform: 'web',
    clientId: 'web',
    userAgent: 'Browser/1.0',
  };
  const dormant = createRemoteDevice(configDir, identity);
  const first = createRemoteDevice(configDir, identity);
  const second = createRemoteDevice(configDir, identity);
  const firstTokens = issueRemoteAuthTokens(configDir, DEFAULT_REMOTE_ACCESS_SETTINGS, first, user);
  const secondTokens = issueRemoteAuthTokens(configDir, DEFAULT_REMOTE_ACCESS_SETTINGS, second, user);
  const phone = createRemoteDevice(configDir, {
    userId: user.id,
    deviceName: 'Player phone',
    platform: 'ios',
    clientId: 'ios',
    userAgent: 'EmuHub iOS/1.0',
  });
  const phoneTokens = issueRemoteAuthTokens(configDir, DEFAULT_REMOTE_ACCESS_SETTINGS, phone, user);

  const reusable = findReusableRemoteDevice(configDir, identity);
  assert.ok([first.id, second.id].includes(reusable.id));

  const sessions = listRemoteDeviceSessions(configDir, user.id, { includeDeviceIds: [dormant.id] });
  assert.equal(sessions.length, 2);
  const browserSession = sessions.find((session) => session.name === 'macOS browser');
  assert.equal(browserSession.id, dormant.id);
  assert.equal(browserSession.current, true);
  assert.equal(browserSession.activeCredentialCount, 2);
  assert.deepEqual(new Set(browserSession.relatedDeviceIds), new Set([dormant.id, first.id, second.id]));

  const revoked = revokeRemoteDeviceSessionGroup(configDir, first.id, user.id);
  assert.deepEqual(new Set(revoked.map((device) => device.id)), new Set([dormant.id, first.id, second.id]));
  assert.equal(refreshRemoteAuthTokens(configDir, DEFAULT_REMOTE_ACCESS_SETTINGS, firstTokens.refreshToken), null);
  assert.equal(refreshRemoteAuthTokens(configDir, DEFAULT_REMOTE_ACCESS_SETTINGS, secondTokens.refreshToken), null);
  assert.ok(refreshRemoteAuthTokens(configDir, DEFAULT_REMOTE_ACCESS_SETTINGS, phoneTokens.refreshToken));
  assert.deepEqual(listRemoteDeviceSessions(configDir, user.id).map((session) => session.name), ['Player phone']);
}));

test('explicit login token replacement keeps one live refresh credential per reused device', () => withTempConfig((configDir) => {
  const user = { id: 'player-one', username: 'player-one', role: 'player' };
  const device = createRemoteDevice(configDir, {
    userId: user.id,
    deviceName: 'Reusable browser',
    clientId: 'web',
  });
  const first = issueRemoteAuthTokens(configDir, DEFAULT_REMOTE_ACCESS_SETTINGS, device, user);
  const second = issueRemoteAuthTokens(
    configDir,
    DEFAULT_REMOTE_ACCESS_SETTINGS,
    device,
    user,
    { replaceExistingForDevice: true },
  );

  assert.equal(refreshRemoteAuthTokens(configDir, DEFAULT_REMOTE_ACCESS_SETTINGS, first.refreshToken), null);
  assert.ok(refreshRemoteAuthTokens(configDir, DEFAULT_REMOTE_ACCESS_SETTINGS, second.refreshToken));
}));

test('persists token state privately and repairs a permissive legacy mode', () => withTempConfig((configDir) => {
  const statePath = path.join(configDir, 'remote-access-state.json');
  createRemoteDevice(configDir, { userId: 'owner', deviceName: 'Private State' });

  assert.equal(fs.statSync(statePath).mode & 0o777, 0o600);
  assert.deepEqual(
    fs.readdirSync(configDir).filter((entry) => entry.includes('.tmp')),
    [],
  );

  fs.chmodSync(statePath, 0o644);
  assert.equal(listRemoteDevices(configDir).length, 1);
  assert.equal(fs.statSync(statePath).mode & 0o777, 0o600);
}));

test('recovers an abandoned stale state lock without leaving lock debris', () => withTempConfig((configDir) => {
  const lockPath = path.join(configDir, 'remote-access-state.lock');
  fs.writeFileSync(lockPath, JSON.stringify({ pid: 999999, nonce: 'stale' }), { mode: 0o600 });
  const staleTime = new Date(Date.now() - 60_000);
  fs.utimesSync(lockPath, staleTime, staleTime);

  createRemoteDevice(configDir, { userId: 'owner', deviceName: 'After stale lock' });

  assert.equal(fs.existsSync(lockPath), false);
  assert.deepEqual(listRemoteDevices(configDir).map((device) => device.name), ['After stale lock']);
}));

test('refuses corrupt existing state instead of resetting the signing secret', () => withTempConfig((configDir) => {
  const statePath = path.join(configDir, 'remote-access-state.json');
  fs.writeFileSync(statePath, '{"secret":', { mode: 0o600 });

  assert.throws(
    () => createRemoteDevice(configDir, { userId: 'owner', deviceName: 'Must not persist' }),
    (error) => error?.code === 'REMOTE_STATE_INVALID',
  );
  assert.equal(fs.readFileSync(statePath, 'utf8'), '{"secret":');
  assert.equal(fs.existsSync(path.join(configDir, 'remote-access-state.lock')), false);
}));

test('serializes fresh-state mutations across independent Node processes', () => withTempConfig(async (configDir) => {
  const modulePath = path.resolve(__dirname, 'remote-access.js');
  const statePath = path.join(configDir, 'remote-access-state.json');
  createRemoteDevice(configDir, { userId: 'seed', deviceName: 'seed' });
  const target = Date.now() + 700;
  const childSource = `${synchronizedRemoteChildPrelude}
remote.createRemoteDevice(process.env.CONFIG_DIR, {
  userId: process.env.USER_ID,
  deviceName: process.env.USER_ID,
});
`;
  const common = {
    REMOTE_MODULE: modulePath,
    STATE_PATH: statePath,
    TARGET_MS: String(target),
    CONFIG_DIR: configDir,
  };

  await Promise.all([
    runRemoteChild(childSource, { ...common, USER_ID: 'alice' }),
    runRemoteChild(childSource, { ...common, USER_ID: 'bob' }),
  ]);

  assert.deepEqual(
    listRemoteDevices(configDir).map((device) => device.name).sort(),
    ['alice', 'bob', 'seed'],
  );
}));

test('allows only one cross-process rotation of a single-use refresh token', () => withTempConfig(async (configDir) => {
  const modulePath = path.resolve(__dirname, 'remote-access.js');
  const statePath = path.join(configDir, 'remote-access-state.json');
  const user = { id: 'owner', username: 'owner', role: 'admin' };
  const device = createRemoteDevice(configDir, { userId: user.id, deviceName: 'Refresh race' });
  const tokens = issueRemoteAuthTokens(configDir, DEFAULT_REMOTE_ACCESS_SETTINGS, device, user);
  const target = Date.now() + 700;
  const childSource = `${synchronizedRemoteChildPrelude}
const result = remote.refreshRemoteAuthTokens(
  process.env.CONFIG_DIR,
  remote.DEFAULT_REMOTE_ACCESS_SETTINGS,
  process.env.REFRESH_TOKEN,
);
process.stdout.write(result ? 'rotated' : 'rejected');
`;
  const common = {
    REMOTE_MODULE: modulePath,
    STATE_PATH: statePath,
    TARGET_MS: String(target),
    CONFIG_DIR: configDir,
    REFRESH_TOKEN: tokens.refreshToken,
  };

  const results = await Promise.all([
    runRemoteChild(childSource, common),
    runRemoteChild(childSource, common),
  ]);

  assert.deepEqual(results.sort(), ['rejected', 'rotated']);
  assert.equal(refreshRemoteAuthTokens(configDir, DEFAULT_REMOTE_ACCESS_SETTINGS, tokens.refreshToken), null);
}));

test('session mutation enforces an expected bearer owner while preserving launch-token mutation', () => withTempConfig((configDir) => {
  const alice = createRemoteDevice(configDir, { userId: 'alice', deviceName: 'Alice Browser' });
  const { session } = createRemoteLaunchSession(configDir, DEFAULT_REMOTE_ACCESS_SETTINGS, {
    deviceId: alice.id,
    userId: 'alice',
    systemId: 'nes',
    gameKey: 'metroid',
  });

  assert.equal(touchRemoteSession(configDir, session.id, {}, 'bob'), null);
  assert.equal(endRemoteSession(configDir, session.id, 'ended', 'bob'), null);
  assert.equal(touchRemoteSession(configDir, session.id, {}, 'alice').userId, 'alice');

  // The launch-token route verifies token/session binding first, so its helper
  // call intentionally omits an expected bearer user.
  assert.equal(endRemoteSession(configDir, session.id, 'ended').status, 'ended');
}));

test('renews launch sessions without letting a lost heartbeat response strand the client', () => withTempConfig((configDir) => {
  const device = createRemoteDevice(configDir, { userId: 'alice', clientId: 'ios', deviceName: 'Alice iPhone' });
  const launch = createRemoteLaunchSession(configDir, DEFAULT_REMOTE_ACCESS_SETTINGS, {
    deviceId: device.id,
    userId: 'alice',
    clientId: 'ios',
    systemId: 'nes',
    gameKey: 'metroid',
  });

  assert.equal(renewRemoteLaunchSession(configDir, DEFAULT_REMOTE_ACCESS_SETTINGS, launch.session.id, 'bob'), null);
  const firstRenewal = renewRemoteLaunchSession(configDir, DEFAULT_REMOTE_ACCESS_SETTINGS, launch.session.id, 'alice');
  assert.ok(firstRenewal.launchToken);
  assert.notEqual(firstRenewal.launchToken, launch.launchToken);
  assert.equal(
    verifyRemoteLaunchToken(configDir, firstRenewal.launchToken, launch.session.id, DEFAULT_REMOTE_ACCESS_SETTINGS).session.id,
    launch.session.id,
  );

  // The immediately previous token remains accepted briefly, allowing the next
  // heartbeat to recover if the renewal response was lost in transit.
  assert.equal(
    verifyRemoteLaunchToken(configDir, launch.launchToken, launch.session.id, DEFAULT_REMOTE_ACCESS_SETTINGS).session.id,
    launch.session.id,
  );
  const recovered = renewRemoteLaunchSession(configDir, DEFAULT_REMOTE_ACCESS_SETTINGS, launch.session.id, 'alice');
  assert.ok(recovered.launchToken);
  assert.equal(
    verifyRemoteLaunchToken(configDir, recovered.launchToken, launch.session.id, DEFAULT_REMOTE_ACCESS_SETTINGS).session.id,
    launch.session.id,
  );
}));

test('cheat session access is launch-bound, owner-bound for mutations, and preference-aware', () => withTempConfig((configDir) => {
  const alice = createRemoteDevice(configDir, { userId: 'alice', deviceName: 'Alice Browser' });
  const allowed = createRemoteLaunchSession(configDir, DEFAULT_REMOTE_ACCESS_SETTINGS, {
    deviceId: alice.id,
    userId: 'alice',
    systemId: 'snes',
    gameKey: 'earthbound',
    effectivePreferences: { effective: { 'gameplay.cheatsEnabled': true } },
  });
  const verifiedAllowed = verifyRemoteLaunchToken(configDir, allowed.launchToken, allowed.session.id);
  assert.equal(validateRemoteCheatSessionAccess(verifiedAllowed, 'alice'), null);
  assert.equal(validateRemoteCheatSessionAccess(verifiedAllowed, 'bob')?.code, 'REMOTE_SESSION_OWNER_MISMATCH');

  const denied = createRemoteLaunchSession(configDir, DEFAULT_REMOTE_ACCESS_SETTINGS, {
    deviceId: alice.id,
    userId: 'alice',
    systemId: 'snes',
    gameKey: 'earthbound',
    effectivePreferences: { effective: { 'gameplay.cheatsEnabled': false } },
  });
  const verifiedDenied = verifyRemoteLaunchToken(configDir, denied.launchToken, denied.session.id);
  assert.equal(validateRemoteCheatSessionAccess(verifiedDenied)?.code, 'REMOTE_CHEATS_DISABLED');

  const guest = createRemoteDevice(configDir, { userId: 'guest', deviceName: 'Guest Browser' });
  const guestLaunch = createRemoteLaunchSession(configDir, DEFAULT_REMOTE_ACCESS_SETTINGS, {
    deviceId: guest.id,
    userId: '',
    systemId: 'nes',
    gameKey: 'metroid',
  });
  const verifiedGuest = verifyRemoteLaunchToken(configDir, guestLaunch.launchToken, guestLaunch.session.id);
  assert.equal(validateRemoteCheatSessionAccess(verifiedGuest), null);
}));

test('denies disabled clients across issue, refresh, access verification, and launch verification', () => withTempConfig((configDir) => {
  const enabled = {
    ...DEFAULT_REMOTE_ACCESS_SETTINGS,
    allowedClients: { ...DEFAULT_REMOTE_ACCESS_SETTINGS.allowedClients, ios: true },
  };
  const disabled = {
    ...enabled,
    allowedClients: { ...enabled.allowedClients, ios: false },
  };
  const user = { id: 'ios-player', username: 'ios-player', role: 'player' };
  const device = createRemoteDevice(configDir, { userId: user.id, clientId: 'ios', deviceName: 'iPhone' });
  const tokens = issueRemoteAuthTokens(configDir, enabled, device, user);
  const launch = createRemoteLaunchSession(configDir, enabled, {
    deviceId: device.id,
    userId: user.id,
    clientId: 'ios',
    systemId: 'snes',
    gameKey: 'test-game',
  });

  assert.equal(verifyRemoteAccessToken(configDir, tokens.accessToken, enabled).payload.sub, user.id);
  assert.equal(verifyRemoteLaunchToken(configDir, launch.launchToken, launch.session.id, enabled).session.id, launch.session.id);
  assert.equal(verifyRemoteAccessToken(configDir, tokens.accessToken, disabled), null);
  assert.equal(verifyRemoteLaunchToken(configDir, launch.launchToken, launch.session.id, disabled), null);
  assert.equal(refreshRemoteAuthTokens(configDir, disabled, tokens.refreshToken), null);
  assert.ok(listRemoteDevices(configDir, user.id)[0].revokedAt);
  assert.equal(verifyRemoteLaunchToken(configDir, launch.launchToken, launch.session.id, enabled), null);

  const deniedDevice = createRemoteDevice(configDir, { userId: user.id, clientId: 'ios', deviceName: 'Denied iPhone' });
  assert.throws(
    () => issueRemoteAuthTokens(configDir, disabled, deniedDevice, user),
    (error) => error?.code === 'REMOTE_CLIENT_DISABLED',
  );
}));

test('enforces every client-surface toggle for access and launch tokens', () => withTempConfig((configDir) => {
  for (const clientId of [
    'ios',
    'android',
    'web',
    'webos',
    'firetv',
    'desktop-windows',
    'desktop-macos',
    'ps5-native',
  ]) {
    const enabled = {
      ...DEFAULT_REMOTE_ACCESS_SETTINGS,
      allowedClients: { ...DEFAULT_REMOTE_ACCESS_SETTINGS.allowedClients, [clientId]: true },
    };
    const disabled = {
      ...enabled,
      allowedClients: { ...enabled.allowedClients, [clientId]: false },
    };
    const user = { id: `${clientId}-surface-user`, username: `${clientId}-surface-user`, role: 'player' };
    const device = createRemoteDevice(configDir, { userId: user.id, clientId, deviceName: `${clientId} client` });
    const tokens = issueRemoteAuthTokens(configDir, enabled, device, user);
    const launch = createRemoteLaunchSession(configDir, enabled, {
      deviceId: device.id,
      userId: user.id,
      clientId,
      systemId: 'nes',
      gameKey: 'surface-contract',
    });
    assert.equal(verifyRemoteAccessToken(configDir, tokens.accessToken, enabled).device.clientId, clientId);
    assert.equal(verifyRemoteLaunchToken(configDir, launch.launchToken, launch.session.id, enabled).session.clientId, clientId);
    assert.equal(verifyRemoteAccessToken(configDir, tokens.accessToken, disabled), null, clientId);
    assert.equal(verifyRemoteLaunchToken(configDir, launch.launchToken, launch.session.id, disabled), null, clientId);
  }
}));

test('revokes every matching client device and active launch while preserving management', () => withTempConfig((configDir) => {
  const user = { id: 'owner', username: 'owner', role: 'admin' };
  const firstWeb = createRemoteDevice(configDir, { userId: user.id, clientId: 'web', deviceName: 'Web One' });
  const secondWeb = createRemoteDevice(configDir, { userId: user.id, clientId: 'web', deviceName: 'Web Two' });
  const management = createRemoteDevice(configDir, { userId: user.id, clientId: 'management', deviceName: 'Management' });
  const launch = createRemoteLaunchSession(configDir, DEFAULT_REMOTE_ACCESS_SETTINGS, {
    deviceId: firstWeb.id,
    userId: user.id,
    clientId: 'web',
    systemId: 'nes',
    gameKey: 'metroid',
  });
  const managementSettings = {
    ...DEFAULT_REMOTE_ACCESS_SETTINGS,
    allowedClients: { ...DEFAULT_REMOTE_ACCESS_SETTINGS.allowedClients, web: false },
  };
  assert.doesNotThrow(() => issueRemoteAuthTokens(configDir, managementSettings, management, user));

  const revoked = revokeRemoteDevicesByClientIds(configDir, ['web']);
  assert.deepEqual(revoked.map((device) => device.id).sort(), [firstWeb.id, secondWeb.id].sort());
  assert.equal(listRemoteDevices(configDir).find((device) => device.id === management.id).revokedAt, '');
  assert.equal(verifyRemoteLaunchToken(configDir, launch.launchToken, launch.session.id), null);
}));

test('requires a live matching device before creating a launch session', () => withTempConfig((configDir) => {
  assert.throws(
    () => createRemoteLaunchSession(configDir, DEFAULT_REMOTE_ACCESS_SETTINGS, {
      deviceId: 'invented-device',
      clientId: 'web',
      systemId: 'nes',
      gameKey: 'metroid',
    }),
    (error) => error?.code === 'REMOTE_DEVICE_INVALID',
  );
  const device = createRemoteDevice(configDir, { userId: 'owner', clientId: 'web' });
  assert.throws(
    () => createRemoteLaunchSession(configDir, DEFAULT_REMOTE_ACCESS_SETTINGS, {
      deviceId: device.id,
      clientId: 'ios',
      systemId: 'nes',
      gameKey: 'metroid',
    }),
    (error) => error?.code === 'REMOTE_CLIENT_MISMATCH',
  );
}));
