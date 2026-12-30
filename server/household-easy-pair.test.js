'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
const { AccountStore } = require('./account-store');
const discovery = require('./household-discovery');
const security = require('./household-security');
const remote = require('./remote-access');

// Register the stock handlers without starting listeners or the library scanner.
function handlers(configDir, store, policy) {
  const source = fs.readFileSync(path.join(__dirname, 'server.js'), 'utf8');
  const section = (start, end) => {
    const from = source.indexOf(start);
    const to = source.indexOf(end, from);
    assert.ok(from >= 0 && to > from);
    return source.slice(from, to);
  };
  const routes = {};
  const register = method => (route, ...args) => { routes[method + route] = args.at(-1); };
  const router = { get: register('GET'), put: register('PUT'), post: register('POST') };
  const throttle = { retryAfterSeconds: () => 0, noteFailure() {}, clear() {} };
  vm.runInNewContext(
    section("server.get('/.well-known/emuhub'", "server.get('/api/remote/household/avatar/") +
    section('function householdEasyBlocker(', "mgmt.post('/api/admin/accounts/household/pairing'"), {
      ...discovery, ...security, ...remote, server: router, mgmt: router, express: { json() {} },
      fs, CONFIG_DIR: configDir, accountStore: store, accountStoreReady: true,
      process: { env: { NATIVE_GUEST_LAN_CIDR: '192.168.20.0/24' } },
      LAN_HTTPS_ENABLED: true, HTTPS_CERT_PATH: __filename, HTTPS_KEY_PATH: __filename,
      getRemoteAccessSettings: () => policy, getRequestOrigin: () => 'https://example.test',
      isTrustedHouseholdRequest: req => security.isTrustedHouseholdRequest(req, '192.168.20.0/24'),
      requireAdminAccount: (req, res) => req.admin || res.status(403).json({}),
      buildLoginThrottleKeys: () => ({ keys: [] }), householdDeviceThrottle: throttle,
      nativeEasyClaimThrottle: throttle, remoteLoginThrottle: throttle,
      sendAccountStoreError: (_res, error) => { throw error; },
    });
  return (route, body = {}, options = {}) => {
    const result = { status: 200 };
    const device = options.device;
    const headers = {
      'X-EmuHub-Client': 'ps5-native', 'X-EmuHub-Household-Device': device?.device.id,
      'X-EmuHub-Household-Secret': device?.deviceSecret,
    };
    routes[route]({
      socket: { encrypted: true, remoteAddress: '192.168.20.5' }, headers: {},
      body, get: key => headers[key], ...options,
    }, {
      setHeader() {}, status(code) { result.status = code; return this; },
      json(data) { result.data = data; },
    });
    return result;
  };
}

test('Admin opt-in, LAN discovery and grant snapshots agree for fresh and existing PS5s', t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ps5-home-'));
  const store = new AccountStore({ configDir: dir, databasePath: ':memory:' });
  t.after(() => { store.close(); fs.rmSync(dir, { recursive: true, force: true }); });
  const password = 'FixturePass123!';
  const owner = store.bootstrapFirstAdmin({ username: 'owner', password, nickname: 'Owner' });
  const other = store.createUser({ username: 'player', role: 'player', lanOnly: true, nickname: 'Player' },
    { actorUserId: owner.id });
  for (const player of [owner, other]) store.setHouseholdVisibility(player.id, true, { actorUserId: owner.id });
  discovery.writeHouseholdSettings(dir, { name: 'House', pickerEnabled: true, announceEnabled: false });
  const policy = remote.normalizeRemoteAccessSettings({});
  const call = handlers(dir, store, policy);
  const admin = { admin: { user: owner } };
  const put = 'PUT/api/admin/accounts/household/settings';
  const get = 'GET/api/admin/accounts/household';
  const easy = 'POST/api/remote/household/easy-pair';
  const caps = opts => call('GET/.well-known/emuhub', {}, opts).data.capabilities;
  const profiles = device => call('GET/api/remote/household/profiles', {}, { device }).data.profiles;
  const client = { clientId: 'ps5-native', deviceName: 'Test', platform: 'PS5' };
  const enable = { nativeLanEasyLogin: true, expectedPlayerIds: [owner.id, other.id] };
  assert.equal(call(get, {}, admin).data.easyLoginBlocker, null);
  assert.equal(call(put, enable).status, 403);
  assert.equal(call(put, { ...enable, expectedPlayerIds: [owner.id] }, admin).status, 409);
  assert.equal(caps().nativeLanEasyLogin, false);
  assert.equal(call(easy, client).status, 403);
  const first = call('POST/api/remote/household/password-pair', { ...client, username: 'owner', password });
  assert.equal(first.status, 201);
  assert.equal(profiles(first.data).length, 1);
  assert.equal(call(put, enable, admin).status, 200);
  assert.equal(caps().nativeLanEasyLogin, true);
  const forwarded = { headers: { 'x-forwarded-for': '192.168.20.8' } };
  assert.equal(caps(forwarded).nativeLanEasyLogin, false);
  assert.equal(call(easy, client, forwarded).status, 403);
  assert.equal(call(easy, { ...client, clientId: 'desktop-windows' }).status, 403);
  const fresh = call(easy, client);
  assert.equal(fresh.status, 201);
  assert.equal(profiles(fresh.data).length, 2);
  assert.equal(profiles(first.data).length, 1);
  policy.ps5RequireLogin = true;
  assert.equal(caps().nativeLanEasyLogin, false);
  assert.equal(call(easy, client).status, 403);
  assert.equal(call(put, { nativeLanEasyLogin: false }, admin).status, 200);
  assert.equal(call(put, enable, admin).status, 409);
  policy.ps5RequireLogin = false;
  assert.equal(call(easy, client).status, 403);
  assert.equal(profiles(fresh.data).length, 2);
  assert.equal(profiles(first.data).length, 1);
});
