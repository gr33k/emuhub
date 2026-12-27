'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const {
  DEFAULT_REMOTE_ACCESS_SETTINGS,
  createRemoteDevice,
  createRemoteLaunchSession,
  inspectRemoteRefreshToken,
  issueRemoteAuthTokens,
  refreshRemoteAuthTokens,
  verifyRemoteAccessToken,
  verifyRemoteLaunchToken,
} = require('./remote-access');

test('paired tokens retain their LAN-only origin through refresh and launch', () => {
  const configDir = fs.mkdtempSync(path.join(os.tmpdir(), 'emuhub-pair-session-'));
  try {
    const user = { id: 'player-id', username: 'kid', role: 'player' };
    const device = createRemoteDevice(configDir, {
      userId: user.id, clientId: 'ios', deviceName: 'iPad', platform: 'ios',
    });
    const tokens = issueRemoteAuthTokens(configDir, DEFAULT_REMOTE_ACCESS_SETTINGS, device, user, {
      authOrigin: 'lan_pair', pairId: 'pair-id',
    });
    assert.equal(verifyRemoteAccessToken(configDir, tokens.accessToken).payload.authOrigin, 'lan_pair');
    assert.equal(inspectRemoteRefreshToken(configDir, tokens.refreshToken).pairId, 'pair-id');
    assert.equal(refreshRemoteAuthTokens(configDir, DEFAULT_REMOTE_ACCESS_SETTINGS, tokens.refreshToken), null);
    const refreshed = refreshRemoteAuthTokens(configDir, DEFAULT_REMOTE_ACCESS_SETTINGS,
      tokens.refreshToken, { allowLanPair: true });
    assert.equal(verifyRemoteAccessToken(configDir, refreshed.tokens.accessToken).payload.pairId, 'pair-id');
    const launch = createRemoteLaunchSession(configDir, DEFAULT_REMOTE_ACCESS_SETTINGS, {
      deviceId: device.id,
      userId: user.id,
      clientId: 'ios',
      systemId: 'snes',
      gameKey: 'game',
      authOrigin: refreshed.user.authOrigin,
      pairId: refreshed.user.pairId,
    });
    assert.equal(verifyRemoteLaunchToken(configDir, launch.launchToken).session.authOrigin, 'lan_pair');
    assert.equal(verifyRemoteLaunchToken(configDir, launch.launchToken).session.pairId, 'pair-id');
  } finally {
    fs.rmSync(configDir, { recursive: true, force: true });
  }
});
