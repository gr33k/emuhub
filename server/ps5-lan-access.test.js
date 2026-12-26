'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { canServePS5LanResource } = require('./ps5-lan-access');

const settings = { allowedClients: { 'ps5-native': true }, ps5RequireLogin: false };

test('PS5 client header never bypasses the direct-LAN requirement', () => {
  assert.equal(canServePS5LanResource({ directLan: false, clientHeader: 'ps5-native', settings }), false);
  assert.equal(canServePS5LanResource({ directLan: true, clientHeader: 'ps5-native', settings }), true);
});

test('PS5 allow toggle and optional account token are enforced', () => {
  const input = { directLan: true, clientHeader: 'ps5-native', settings };
  assert.equal(canServePS5LanResource({ ...input, settings: { ...settings, allowedClients: { 'ps5-native': false } } }), false);
  assert.equal(canServePS5LanResource({ ...input, settings: { ...settings, ps5RequireLogin: true } }), false);
  assert.equal(canServePS5LanResource({ ...input, settings: { ...settings, ps5RequireLogin: true }, auth: { device: { clientId: 'ios' } } }), false);
  assert.equal(canServePS5LanResource({ ...input, settings: { ...settings, ps5RequireLogin: true }, auth: { device: { clientId: 'ps5-native' } } }), true);
});

test('management manifest can omit the client header but not LAN or policy checks', () => {
  assert.equal(canServePS5LanResource({ directLan: true, settings, requireHeader: false }), true);
  assert.equal(canServePS5LanResource({ directLan: false, settings, requireHeader: false }), false);
});
