'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const {
  isNeoGeoCanaryContentAllowed,
  isNeoGeoCanaryCookieAuth,
} = require('./retroachievements-neogeo-content-access');

const origin = 'https://emuhub.example.test';
const player = (id) => ({ authSource: 'cookie', user: { id, role: 'player' } });
const referer = `${origin}/emulator-player.html?system=neogeoaes&game=mslug`;

test('exact same-origin Metal Slug cookie launch permits different signed-in players', () => {
  for (const id of ['player-a', 'player-b']) {
    const auth = player(id);
    assert.equal(isNeoGeoCanaryCookieAuth({ auth, enabled: true, origin, requestOrigin: origin, playerId: 'former-canary' }), true);
    assert.equal(isNeoGeoCanaryContentAllowed({ auth, gameKey: 'mslug', enabled: true,
      linked: true, referer, fetchSite: 'same-origin', requestOrigin: origin,
      playerId: 'former-canary' }), true);
  }
});

test('content requires linked player and exact game/page', () => {
  const base = { auth: player('player-b'), gameKey: 'mslug', enabled: true,
    linked: true, referer, fetchSite: 'same-origin', requestOrigin: origin };
  assert.equal(isNeoGeoCanaryContentAllowed({ ...base, linked: false }), false);
  assert.equal(isNeoGeoCanaryContentAllowed({ ...base, gameKey: 'mslug2' }), false);
  assert.equal(isNeoGeoCanaryContentAllowed({ ...base, referer: `${origin}/emulator-player.html?system=arcade&game=mslug` }), false);
  assert.equal(isNeoGeoCanaryContentAllowed({ ...base, referer: 'https://other.example/emulator-player.html?system=neogeoaes&game=mslug' }), false);
  assert.equal(isNeoGeoCanaryContentAllowed({ ...base, fetchSite: 'cross-site' }), false);
});

test('cookie launch rejects anonymous, foreign-origin, and disabled requests', () => {
  const base = { auth: player('player-a'), enabled: true, origin, requestOrigin: origin };
  assert.equal(isNeoGeoCanaryCookieAuth({ ...base, auth: null }), false);
  assert.equal(isNeoGeoCanaryCookieAuth({ ...base, enabled: false }), false);
  assert.equal(isNeoGeoCanaryCookieAuth({ ...base, origin: 'https://other.example' }), false);
  assert.equal(isNeoGeoCanaryCookieAuth({ ...base, auth: { authSource: 'token', user: { id: 'player-a', role: 'player' } } }), false);
});
