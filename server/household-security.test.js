'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  isTrustedHouseholdRequest,
  isPairedSessionAllowed,
  effectivePairedUser,
} = require('./household-security');

const lan = { socket: { encrypted: true, remoteAddress: '192.168.20.5' }, headers: {} };
const cidr = '192.168.20.0/24';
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
