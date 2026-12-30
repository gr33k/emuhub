'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  isTrustedHouseholdRequest,
  isPairedSessionAllowed,
  effectivePairedUser,
  ps5EasyPolicyAllows, easyPairPlayers, easyPairBlocker,
} = require('./household-security');

const lan = { socket: { encrypted: true, remoteAddress: '192.168.20.5' }, headers: {} };
const cidr = '192.168.20.0/24';

test('PS5 easy registration requires explicit policy and 1..16 eligible Home players', () => {
  const policy = { allowedClients: { 'ps5-native': true }, ps5RequireLogin: false };
  const picker = { pickerEnabled: true };
  const profile = { status: 'active', householdVisible: true, mustChangePassword: false };
  const players = easyPairPlayers([profile, { ...profile, status: 'disabled' },
    { ...profile, householdVisible: false }, { ...profile, mustChangePassword: true }]);
  assert.deepEqual(players, [profile]);
  assert.equal(ps5EasyPolicyAllows(policy), true);
  for (const denied of [undefined, {}, { ...policy, ps5RequireLogin: true },
    { ...policy, allowedClients: { 'ps5-native': false } }]) {
    assert.equal(ps5EasyPolicyAllows(denied), false);
    assert.ok(easyPairBlocker(picker, denied, true, players));
  }
  assert.ok(easyPairBlocker({}, policy, true, players));
  assert.ok(easyPairBlocker(picker, policy, false, players));
  assert.ok(easyPairBlocker(picker, policy, true, []));
  assert.equal(easyPairBlocker(picker, policy, true, players), null);
  assert.equal(easyPairBlocker(picker, policy, true, Array(16).fill(profile)), null);
  assert.ok(easyPairBlocker(picker, policy, true, Array(17).fill(profile)));
});
const payload = { authOrigin: 'lan_pair', pairId: 'pair', clientId: 'desktop-windows' };
const user = { id: 'user', role: 'admin', status: 'active', householdVisible: true };
const store = { isHouseholdDeviceActive: (id, uid, client) =>
  id === 'pair' && uid === 'user' && client === 'desktop-windows' };

test('requires direct TLS on configured LAN, not forwarded addresses', () => {
  assert.equal(isTrustedHouseholdRequest(lan, cidr), true);
  assert.equal(isTrustedHouseholdRequest({ ...lan, socket: { ...lan.socket, encrypted: false } }, cidr), false);
  assert.equal(isTrustedHouseholdRequest({ ...lan, socket: { ...lan.socket, remoteAddress: '8.8.8.8' } }, cidr), false);
  assert.equal(isTrustedHouseholdRequest({ ...lan, headers: { 'x-forwarded-for': '192.168.20.5' } }, cidr), false);
});

test('pair grant is checked on every token request and admin becomes play-only', () => {
  process.env.NATIVE_GUEST_LAN_CIDR = cidr;
  try {
    assert.equal(isPairedSessionAllowed(lan, payload, store, user), true);
    assert.equal(effectivePairedUser(user, payload).role, 'player');
    assert.equal(isPairedSessionAllowed(lan, payload, { isHouseholdDeviceActive: () => false }, user), false);
    assert.equal(isPairedSessionAllowed(lan, payload, store, { ...user, householdVisible: false }), false);
    assert.equal(isPairedSessionAllowed(lan, { ...payload, clientId: 'web' }, store, user), false);
  } finally {
    delete process.env.NATIVE_GUEST_LAN_CIDR;
  }
});
