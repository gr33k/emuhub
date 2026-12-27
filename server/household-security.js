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

module.exports = { isTrustedHouseholdRequest, isPairedSessionAllowed, effectivePairedUser };
