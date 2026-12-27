const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const { rankings, startHandler, nativePlatformNames } = require('./game-launches');

function setup(t, scanner) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'launch-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const handler = startHandler({
    dir, scanner, sameOrigin: req => !req.foreign,
    authenticate: req => req.client && ({ device: { id: req.client + '-device', clientId: req.client }, authSource: 'cookie' }),
    verify: token => token === 'signed' && ({ session: { id: 'one', userId: 'private', deviceId: 'd', clientId: 'ios', systemId: 'nes', gameKey: 'game' } }),
    resolve: (systemId, gameKey) => gameKey === 'game' && ({ systemId, gameKey, title: 'Game' }),
  });
  const send = (client, n = 0, body = {}, token, foreign = false) => {
    let code;
    handler({ client, foreign, body: { systemId: 'nes', gameKey: 'game', launchId: n.toString(16).padStart(32,'0'), event: 'game-started', ...body },
      get: name => token && (name.endsWith('Session') ? 'one' : token) },
    { setHeader() {}, status(value) { code = value; return this; }, end() {} });
    return code;
  };
  return { send, read: (id, now) => rankings(dir, s => s.toUpperCase(), now).find(g => g.id === id) };
}

test('only signed-in game starts; never use submitted platform or title', t => {
  const { send, read } = setup(t);
  assert.equal(send(null), 401);
  assert.equal(send('management'), 403);
  assert.equal(send('web', 0, {}, null, true), 403);
  for (const event of ['download','heartbeat','page-view','loading']) assert.equal(send('web', 0, { event }), 400);
  assert.equal(send('web', 0, { gameKey: 'absent' }), 404);
  assert.equal(read('all').count, 0);
  assert.equal(send('web', 0, { clientId: 'ios', title: 'lie' }), 204);
  assert.equal(read('web').topGames[0].title, 'Game');
  assert.equal(read('native').count, 0);
});

test('session games bound, retries cannot switch to cookie or double count', t => {
  const { send, read } = setup(t);
  assert.equal(send('web', 0, {}, 'expired'), 401);
  assert.equal(send('web', 0, { systemId: 'snes' }, 'signed'), 403);
  assert.equal(send('web', 0, {}, 'signed'), 204);
  assert.equal(send('web', 1, {}, 'signed'), 204);
  assert.equal(read('ios').count, 1);
  assert.equal(read('web').count, 0);
  assert.doesNotMatch(JSON.stringify(read('all')), /private|signed|device|receipt/);
});

test('real remote sessions: issuance alone does not count; renewal, replay and revocation', t => {
  const remote = require('./remote-access');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'launch-session-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const settings = remote.normalizeRemoteAccessSettings({ allowedClients: { webos: true, firetv: true } });
  const request = startHandler({
    dir, resolve: (systemId, gameKey) => ({ systemId, gameKey, title: 'Game' }),
    verify: (token, sid) => remote.verifyRemoteLaunchToken(dir, token, sid, settings),
    authenticate: req => remote.verifyRemoteAccessToken(dir, req.token, settings),
  });
  const count = () => rankings(dir, s => s)[0].count;
  for (const clientId of ['web', ...nativePlatformNames.keys()]) {
    const device = remote.createRemoteDevice(dir, { clientId, userId: 'user' });
    const { accessToken } = remote.issueRemoteAuthTokens(dir, settings, device, { id: 'user' });
    const before = count();
    const game = { systemId: 'nes', gameKey: 'game' };
    const { session, launchToken } = remote.createRemoteLaunchSession(dir, settings,
      { ...game, deviceId: device.id, userId: 'user', clientId });
    const send = token => {
      let status;
      request({ body: { ...game, launchId: '0'.repeat(32), event: 'game-started' },
        token: accessToken, get: name => token && (name.endsWith('Session') ? session.id : token) },
      { setHeader() {}, status(code) { status = code; return this; }, end() {} });
      return status;
    };
    assert.equal(count(), before);
    assert.equal(send(launchToken), 204);
    const renewed = remote.renewRemoteLaunchSession(dir, settings, session.id);
    assert.equal(send(renewed.launchToken), 204);
    assert.equal(count(), before + 1);
    assert.equal(send(null), 204);
    assert.equal(send(null), 204);
    assert.equal(count(), before + 2);
    remote.revokeRemoteDevice(dir, device.id);
    assert.equal(send(renewed.launchToken), 401);
    assert.equal(send(null), 401);
  }
  assert.equal(count(), 16);
});

test('aggregate before ranking, distinguish same game on two systems and age out', t => {
  const { send, read } = setup(t);
  for (const client of nativePlatformNames.keys()) {
    assert.equal(send(client), 204);
    assert.equal(send(client), 204);
    assert.equal(read(client).count, 1);
  }
  send('web');
  send('ios', 1, { systemId: 'snes' });
  assert.equal(read('native').count, 8);
  assert.deepEqual(read('native').topSystems.map(s => s.launches), [7,1]);
  assert.deepEqual(read('all').topGames.map(g => g.launches), [8,1]);
  assert.equal(read('all', Date.now() + 31 * 86400000).count, 0);
  for (let i=0; i<20; i++) send('web',i);
  assert.equal(send('web',99), 429);
});

test('shared player posts only through the runtime start hook and retries with same receipt', async () => {
  const html = fs.readFileSync(path.join(__dirname, '../public/emulator-player.html'), 'utf8');
  const reporter = html.slice(html.indexOf('let launchReported'), html.indexOf('function installGameStartNotifier'));
  const hook = html.match(/const onRuntimeStarted = window.EJS_onGameStart;[^]*?\n          };/)[0];
  const calls = [];
  let existing = 0;
  const context = { bindShellFullscreen() {}, window: { EJS_onGameStart() { existing++; } }, params: new URLSearchParams('remoteSession=one&remoteLaunchToken=signed'),
    systemId: 'nes', gameKey: 'game', crypto: require('node:crypto').webcrypto,
    setTimeout: fn => fn(), fetch: async (url, opts) => { calls.push({ url, ...opts }); return { status: calls.length === 1 ? 503 : 204 }; } };
  vm.runInNewContext(reporter + hook, context);
  assert.equal(calls.length, 0);
  context.window.EJS_onGameStart();
  context.window.EJS_onGameStart();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(existing, 2);
  assert.equal(calls.length, 2);
  assert.equal(calls[0].url, '/api/remote/game-starts');
  assert.equal(calls[0].body, calls[1].body);
  assert.equal(calls[0].headers['X-EmuHub-Remote-Session'], 'one');
  assert.doesNotMatch(calls[0].body, /signed/);
});

test('exact scanner starts are limited to authenticated PS5 devices', t => {
  const gameKey = 'nup:0123456789ABCDEF';
  const row = { systemId: 'switch2', gameKey, title: 'From scanner' };
  let lookups = 0;
  const { send, read } = setup(t, key => {
    lookups++;
    return key === gameKey ? row : null;
  });
  for (const client of [null, 'web', 'ios']) {
    assert.equal(send(client, 1, row), client ? 404 : 401);
  }
  assert.equal(send('ps5-native', 1, {...row, systemId:'ps2'}), 404);
  assert.equal(send('ps5-native', 1, {...row, gameKey:'nup:bad'}), 404);
  assert.equal(lookups, 0);
  assert.equal(send('ps5-native', 1, {...row, gameKey:'nup:0000000000000000'}), 404);
  for (let i = 0; i < 2; ++i) assert.equal(send('ps5-native', 2, {...row,title:'Ignored'}), 204);
  assert.equal(read('ps5-native').count, 1);
  assert.equal(read('native').topGames[0].title, row.title);
  assert.equal(read('web').count, 0);
});
