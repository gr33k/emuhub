const assert = require('node:assert/strict');
const test = require('node:test');
const {
  isColecoCanaryCookieAuth,
  isColecoCanaryRequest,
  isPinnedColecoCanaryReady,
} = require('./retroachievements-coleco-canary');

const origin = 'https://example.test';
const auth = { authSource: 'cookie', user: { role: 'admin', id: 'qa' } };
const body = {
  canary: 'colecovision-dkjr-v1', canaryOptIn: true,
  systemId: 'colecovision', gameKey: 'Donkey Kong Jr (USA, Europe)',
};
const request = { auth, origin, requestOrigin: origin, header: body.canary, body };

test('same-origin Admin or linked player cookie plus exact header/body opts in', () => {
  assert.equal(isColecoCanaryRequest(request), true);
  assert.equal(isColecoCanaryCookieAuth(request), true);
  const player = { authSource: 'cookie', user: { role: 'player', id: 'linked' } };
  assert.equal(isColecoCanaryRequest({ ...request, auth: player, linked: true }), true);
  assert.equal(isColecoCanaryRequest({ ...request, auth: player, linked: false }), false);
  for (const altered of [
    { auth: { authSource: 'launch', user: auth.user } },
    { auth: { authSource: 'bearer', user: auth.user } },
    { auth: { authSource: 'cookie', user: { role: 'player' } } },
    { auth: null }, { origin: undefined }, { origin: 'https://evil.test' },
    { header: undefined }, { header: 'supergrafx-v1' },
    { body: { ...body, canary: undefined } },
    { body: { ...body, canaryOptIn: false } },
    { body: { ...body, gameKey: 'Venture (USA, Europe)' } },
    { body: { ...body, systemId: 'msx' } },
  ]) assert.equal(isColecoCanaryRequest({ ...request, ...altered }), false);
});
