'use strict';

const { isDirectNativeLanRequest } = require('./native-lan-guard');

function isTrustedHouseholdRequest(req, cidr = process.env.NATIVE_GUEST_LAN_CIDR || '') {
  return Boolean(req.socket?.encrypted) && isDirectNativeLanRequest(req, cidr);
}

function isPairedSessionAllowed(req, payload, store, user) {
  if (payload?.authOrigin !== 'lan_pair') return true;
  if (!isTrustedHouseholdRequest(req) || !store || !user) return false;
  if (user.status !== 'active' || !user.householdVisible || user.mustChangePassword) return false;
  if (payload.clientId === 'web' || payload.clientId === 'management') return false;
  try {
    return store.isHouseholdDeviceActive(payload.pairId, user.id, payload.clientId);
  } catch {
    return false;
  }
}

function effectivePairedUser(user, payload) {
  return payload?.authOrigin === 'lan_pair' ? { ...user, role: 'player' } : user;
}

function ps5EasyPolicyAllows(remote) {
  return remote?.allowedClients?.['ps5-native'] === true && remote.ps5RequireLogin === false;
}

function easyPairPlayers(users) {
  return users.filter(user => user.status === 'active' && user.householdVisible && !user.mustChangePassword);
}

function easyPairBlocker(settings, remote, lanReady, players) {
  if (!settings.pickerEnabled) return 'Enable the household player picker first.';
  if (!lanReady) return 'Configure direct LAN HTTPS and a trusted LAN subnet first.';
  if (!ps5EasyPolicyAllows(remote)) return 'Enable PS5 (LAN only), turn off Require PS5 sign-in and save settings.';
  if (players.length < 1 || players.length > 16) return 'Choose between 1 and 16 eligible household players.';
  return null;
}

module.exports = {
  isTrustedHouseholdRequest, isPairedSessionAllowed, effectivePairedUser,
  ps5EasyPolicyAllows, easyPairPlayers, easyPairBlocker,
};
