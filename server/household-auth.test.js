'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { AccountStore } = require('./account-store');

function withStore(callback) {
  const configDir = fs.mkdtempSync(path.join(os.tmpdir(), 'emuhub-household-'));
  const store = new AccountStore({ configDir, databasePath: ':memory:' });
  try {
    return callback(store);
  } finally {
    store.close();
    fs.rmSync(configDir, { recursive: true, force: true });
  }
}

test('LAN-only players have no password login and may be selected only after pairing', () => withStore((store) => {
  const admin = store.bootstrapFirstAdmin({ username: 'owner', password: 'OwnerPass123!', nickname: 'Owner' });
  const player = store.createUser({ username: 'kid', role: 'player', lanOnly: true, nickname: 'Kid' },
    { actorUserId: admin.id });
  assert.equal(player.lanOnly, true);
  assert.equal(player.mustChangePassword, false);
  assert.equal(store.authenticateUser('kid', 'anything'), null);
  assert.throws(() => store.createHouseholdPairing([player.id], { actorUserId: admin.id }));

  store.setHouseholdVisibility(player.id, true, { actorUserId: admin.id });
  const pairing = store.createHouseholdPairing([player.id], { actorUserId: admin.id });
  const device = store.redeemHouseholdPairing({
    code: pairing.code,
    name: 'Living room TV',
    platform: 'firetv',
    clientId: 'firetv',
  });
  assert.ok(device.secret);
  assert.equal(store.redeemHouseholdPairing({
    code: pairing.code, name: 'Replay', platform: 'firetv', clientId: 'firetv',
  }), null);
  assert.equal(store.authorizeHouseholdDevice(device.id, 'wrong', 'firetv'), null);
  const authorized = store.authorizeHouseholdDevice(device.id, device.secret, 'firetv');
  assert.deepEqual(store.listHouseholdProfiles(authorized).map((user) => user.id), [player.id]);
  assert.equal(store.isHouseholdDeviceActive(device.id, player.id), true);
  store.revokeHouseholdDevice(device.id, { actorUserId: admin.id });
  assert.equal(store.isHouseholdDeviceActive(device.id, player.id), false);
  assert.equal(store.authorizeHouseholdDevice(device.id, device.secret, 'firetv'), null);
}));

test('admin accounts keep a password but may be visible for play-only pairing', () => withStore((store) => {
  const admin = store.bootstrapFirstAdmin({ username: 'owner', password: 'OwnerPass123!' });
  assert.throws(() => store.createUser({ username: 'bad', role: 'admin', lanOnly: true }));
  store.setHouseholdVisibility(admin.id, true);
  const pairing = store.createHouseholdPairing([admin.id]);
  const device = store.redeemHouseholdPairing({
    code: pairing.code, name: 'PS5', platform: 'ps5', clientId: 'ps5-native',
  });
  const authorized = store.authorizeHouseholdDevice(device.id, device.secret, 'ps5-native');
  assert.deepEqual(store.listHouseholdProfiles(authorized).map((user) => user.id), [admin.id]);
  assert.equal(store.isHouseholdDeviceActive(device.id, admin.id, 'ps5-native'), true);
  assert.equal(store.isHouseholdDeviceActive(device.id, admin.id, 'web'), false);
}));

test('a LAN-only player cannot become an administrator without a password', () => withStore((store) => {
  const player = store.createUser({ username: 'kid', lanOnly: true });
  assert.throws(() => store.setUserRole(player.id, 'admin'), /password/i);
  assert.equal(store.getUserById(player.id).role, 'player');
}));

test('setting a LAN-only user password enables credential login', () => withStore((store) => {
  store.bootstrapFirstAdmin({ username: 'owner', password: 'OwnerPass123!' });
  const player = store.createUser({ username: 'traveler', lanOnly: true });
  assert.equal(store.authenticateUser('traveler', 'TravelPass123!'), null);
  store.setUserPassword(player.id, 'TravelPass123!');
  assert.equal(store.getUserById(player.id).lanOnly, false);
  assert.equal(store.authenticateUser('traveler', 'TravelPass123!')?.id, player.id);
}));
