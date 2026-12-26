'use strict';

const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const {
  DEFAULT_REMOTE_ACCESS_SETTINGS,
  compactRemoteState,
  createRemoteDevice,
  issueRemoteAuthTokens,
  verifyRemoteAccessToken,
} = require('./remote-access');

test('compacts only old terminal auth records without changing live credentials or user data', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'emuhub-auth-compact-'));
  const file = path.join(dir, 'remote-access-state.json');
  const at = (days) => new Date(Date.now() + days * 86400000).toISOString();
  try {
    const device = createRemoteDevice(dir, { userId: 'test', clientId: 'web', deviceName: 'Browser' });
    const tokens = issueRemoteAuthTokens(dir, DEFAULT_REMOTE_ACCESS_SETTINGS, device, {
      id: 'test', username: 'test', role: 'player',
    });
    const state = JSON.parse(fs.readFileSync(file, 'utf8'));
    const token = (expiresAt, revokedAt = '', lastUsedAt = at(-70)) => ({ expiresAt, revokedAt, lastUsedAt });
    state.refreshTokens.oldExpired = token(at(-60));
    state.refreshTokens.oldRevoked = token(at(-60), at(-61));
    state.refreshTokens.recentExpired = token(at(-5), '', at(-5));
    state.refreshTokens.futureRevoked = token(at(20), at(-60));
    state.refreshTokens.invalidDate = token('unknown');
    state.sessions.oldEnded = { expiresAt: at(-60), endedAt: at(-59), lastSeenAt: at(-59), status: 'ended' };
    state.sessions.recentEnded = { expiresAt: at(-5), endedAt: at(-5), lastSeenAt: at(-5), status: 'ended' };
    state.sessions.active = { expiresAt: at(5), endedAt: '', lastSeenAt: at(-1), status: 'active' };
    state.favorites.test = [{ systemId: 'nes', gameKey: 'example' }];
    state.recents.test = [{ systemId: 'nes', gameKey: 'example' }];
    fs.writeFileSync(file, `${JSON.stringify(state, null, 2)}\n`, { mode: 0o600 });

    const removed = compactRemoteState(dir);
    assert.deepEqual(removed, { refreshTokens: 2, sessions: 1 });
    const after = JSON.parse(fs.readFileSync(file, 'utf8'));
    assert.equal(after.secret, state.secret);
    assert.deepEqual(after.devices, state.devices);
    assert.deepEqual(after.favorites, state.favorites);
    assert.deepEqual(after.recents, state.recents);
    assert.deepEqual(Object.keys(after.refreshTokens).sort(),
      Object.keys(state.refreshTokens).filter((id) => !['oldExpired', 'oldRevoked'].includes(id)).sort());
    assert.deepEqual(Object.keys(after.sessions).sort(), ['active', 'recentEnded']);
    assert.ok(verifyRemoteAccessToken(dir, tokens.accessToken, DEFAULT_REMOTE_ACCESS_SETTINGS));

    const hash = crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
    assert.deepEqual(compactRemoteState(dir), { refreshTokens: 0, sessions: 0 });
    assert.equal(crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex'), hash);
    assert.throws(() => compactRemoteState(dir, { retentionDays: 0 }), TypeError);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
