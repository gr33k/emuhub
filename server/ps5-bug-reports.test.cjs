'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { EventEmitter } = require('node:events');
const { Readable } = require('node:stream');
const { mountReports, postIssue, releaseVersion } = require('./ps5-bug-reports.cjs');

process.env.NATIVE_GUEST_LAN_CIDR = '127.0.0.0/8';

function setup(t) {
  const configDir = fs.mkdtempSync(path.join(os.tmpdir(), 'report-'));
  t.after(() => fs.rmSync(configDir, { recursive: true, force: true }));
  const data = {
    version: 1, confirmed: true, reportId: 'a'.repeat(32),
    report: { clientVersion: 'v0.1.0-beta.1', build: 'R404', serverVersion: 'v0.1.0-beta.34',
      firmware: '4.03', kstuff: null, category: 'launch', stage: 'launch-request', code: 'USER_REPORT' },
  };
  const headers = { authorization: 'Bearer synthetic', 'x-emuhub-client': 'ps5-native',
    'x-emuhub-household-device': 'fixture-pair', 'x-emuhub-household-secret': 'fixture-secret' };
  const user = { id: 'fixture-user', role: 'player', status: 'active', householdVisible: true };
  const auth = { authSource: 'bearer', user,
    device: { id: 'remote', clientId: 'ps5-native', platform: 'ps5' },
    payload: { sub: user.id, deviceId: 'remote', authOrigin: 'lan_pair', pairId: 'fixture-pair', clientId: 'ps5-native' } };
  const device = { id: 'fixture-pair', platform: 'ps5', clientId: 'ps5-native', allowedUserIds: [user.id] };
  const calls = [];
  const deps = {
    configDir, authenticate: () => auth,
    authorize: (id, secret) => secret === 'fixture-secret' && id === device.id ? device : null,
    raw: opts => {
      assert.equal(opts.limit, 1024);
      assert.equal(opts.inflate, false);
      return (_, res, next) => next();
    },
    approval: () => 'synthetic-only', clock: () => 100000000,
    submit: async issue => { calls.push(issue); return 42; },
  };
  async function send(body = data, extra = {}, tls = true) {
    let handlers;
    mountReports({ post(route, ...chain) {
      assert.equal(route, '/api/remote/ps5/bug-reports');
      handlers = chain;
    } }, deps);
    const req = { socket: { encrypted: tls, remoteAddress: '127.0.0.1' },
      originalUrl: '/api/remote/ps5/bug-reports', headers: { ...headers, ...extra },
      get(key) { return this.headers[key.toLowerCase()]; },
      body: Buffer.from(typeof body === 'string' ? body : JSON.stringify(body)) };
    const res = { set(k, v) { this[k] = v; }, status(n) { this.result = n; return this; },
      end() {}, json(v) { this.body = v; } };
    let pending;
    handlers[0](req, res, () => { pending = handlers[1](req, res); });
    await pending;
    assert.equal(res['Cache-Control'], 'private, no-store');
    if (res.result >= 400) assert.equal(res.body, undefined);
    return { status: res.result, body: res.body };
  }
  return { auth, device, calls, deps, data, send };
}

test('profile version only accepts a canonical, bounded release tag', () => {
  for (const value of ['v0.1.0-beta.34', 'v1.2.3', 'v99999.0.0-beta.1']) assert.equal(releaseVersion(value), value);
  for (const value of [undefined, null, [], 'v1.02.3', 'v1.0.0-beta.0', 'v1.0.0+local', 'v0.0.100000', 'nightly'])
    assert.equal(releaseVersion(value), undefined);
});

test('no approval, no submission or receipt', async t => {
  const { deps, send, calls } = setup(t);
  deps.approval = () => null;
  assert.equal((await send()).status, 404);
  deps.approval = () => { throw Error('unavailable'); };
  assert.equal((await send()).status, 503);
  assert.deepEqual(fs.readdirSync(deps.configDir), []);
  assert.equal(calls.length, 0);
});

test('reject unconfirmed, ambiguous or non-allowlisted reports without consulting approval', async t => {
  const { deps, send, calls, data } = setup(t);
  let reads = 0;
  deps.approval = () => { reads++; return 'mock'; };
  for (const bad of ['{', 'a'.repeat(1025), JSON.stringify(data).replace('"confirmed"', '"confirmed":false,"confirmed"'),
    { ...data, confirmed: false }, { ...data, confirmed: 1 }, { ...data, reportId: 'device' },
    { ...data, raw: 'anything' }, { ...data, report: null }, { ...data, version: 2 }])
    assert.equal((await send(bad)).status, 400);
  for (const bad of [{ user: 'x' }, { logs: 'x' }, { game: 'x' }, { firmware: '4.03 debug' }, { firmware: ['4.03'] },
    { kstuff: '1.2-rc' }, { kstuff: undefined }, { kstuff: '1.2.3.4.5' }, { clientVersion: 'v01.2.3' },
    { serverVersion: 'unavailable' }, { build: 'R0001' }, { code: 'oops' }, { stage: 'file' }, { category: 'custom' }])
    assert.equal((await send({ ...data, report: { ...data.report, ...bad } })).status, 400);
  assert.equal(reads + calls.length, 0);
});

test('direct TLS, explicit native client, matching live pair and active bearer required', async t => {
  const { send, calls, auth, device } = setup(t);
  assert.equal((await send(undefined, {}, false)).status, 403);
  for (const name of ['origin', 'cookie', 'forwarded', 'x-forwarded-for', 'x-forwarded-proto',
    'authorization', 'x-emuhub-client', 'x-emuhub-household-device', 'x-emuhub-household-secret'])
    assert.equal((await send(undefined, { [name]: 'wrong' })).status, 403);
  for (const [obj, field, bad] of [[auth, 'authSource', 'cookie'], [auth.payload, 'authOrigin', 'password'],
    [auth.payload, 'clientId', 'web'], [auth.payload, 'pairId', 'other'], [auth.device, 'revokedAt', 'now'],
    [auth.user, 'status', 'disabled'], [auth.user, 'mustChangePassword', true], [auth.user, 'householdVisible', false],
    [device, 'allowedUserIds', []], [device, 'platform', 'other'], [device, 'revokedAt', 'now']]) {
    const before = obj[field];
    obj[field] = bad;
    assert.equal((await send()).status, 403);
    obj[field] = before;
  }
  assert.equal(calls.length, 0);
});

test('reviewed content only, remount replay, changed report, approval withdrawal and rate limits', async t => {
  const { send, calls, deps, data, auth, device } = setup(t);
  const result = { version: 1, issueNumber: 42 };
  assert.deepEqual(await send(), { status: 201, body: result });
  assert.deepEqual(calls, [{ title: 'PS5: launch (R404)',
    body: ['Client: v0.1.0-beta.1', 'Build: R404', 'Server: v0.1.0-beta.34',
      'Firmware (reported or player corrected): 4.03', 'kstuff (user-reported): Unavailable',
      'Category: launch', 'Stage: launch-request', 'Code: USER_REPORT'].join('\n\n') }]);
  assert.deepEqual(await send(), { status: 200, body: result });
  data.report.stage = 'none';
  assert.equal((await send()).status, 409);
  Object.assign(data.report, { code: 'PREVIOUS_INTERRUPTION', kstuff: '1.2.3.4', firmware: null, serverVersion: null });
  data.reportId = 'b'.repeat(32);
  assert.equal((await send()).status, 201);
  data.reportId = 'c'.repeat(32);
  assert.equal((await send()).status, 429);
  deps.clock = () => 105000000;
  for (let i = 0; i < 9; i++) {
    device.id = auth.payload.pairId = 'synthetic-' + i;
    assert.equal((await send(data, { 'x-emuhub-household-device': device.id })).status, i < 8 ? 201 : 429);
  }
  deps.clock = () => 200000000;
  assert.equal((await send(data, { 'x-emuhub-household-device': device.id })).status, 201);
  deps.approval = () => null;
  assert.equal((await send(data, { 'x-emuhub-household-device': device.id })).status, 404);
  assert.equal(calls.length, 11);
});

test('optional statuses are independent and never inferred', async t => {
  for (const fields of [{}, { ps5Upload: 'running' }, { shadowMount: 'inactive' },
    { ps5Upload: 'inactive', shadowMount: 'running' }]) {
    const { send, calls, data } = setup(t);
    Object.assign(data.report, fields);
    assert.equal((await send()).status, 201);
    for (const [key, label] of [['ps5Upload', 'PS5Upload'], ['shadowMount', 'ShadowMount']]) {
      assert.equal(calls[0].body.includes(label), key in fields);
      if (key in fields) assert.ok(calls[0].body.includes(label + ': ' + fields[key]));
    }
  }
  const { send, calls, data } = setup(t);
  for (const bad of [{ ps5Upload: null }, { shadowMount: ['running'] }, { ps5Upload: 'pid' },
    { ps5Upload: true }, { shadowMount: 'active' }, { processes: [] }])
    assert.equal((await send({ ...data, report: { ...data.report, ...bad } })).status, 400);
  assert.equal(calls.length, 0);
});

test('concurrent and uncertain submissions are never repeated', async t => {
  const { send, deps } = setup(t);
  let reject, attempts = 0;
  deps.submit = () => new Promise((_, fail) => { attempts++; reject = fail; });
  const first = send();
  assert.equal((await send()).status, 409);
  reject(Error('simulated lost reply'));
  assert.equal((await first).status, 409);
  assert.equal((await send()).status, 409);
  assert.equal(attempts, 1);
});

test('fixed GitHub destination, minimal payload, no redirects or retries, numeric reply only', async () => {
  for (const [statusCode, response, valid] of [[201, '{"number":17,"extra":"private"}', true],
    [302, '{}'], [401, '{}'], [201, 'not json'], [201, '{"number":"17"}'], [201, 'x'.repeat(65537)]]) {
    let count = 0;
    const request = (options, receive) => {
      count++;
      assert.equal(options.hostname, 'api.github.com');
      assert.equal(options.path, '/repos/gr33k/emuhub-ps5/issues');
      assert.equal(options.method, 'POST');
      assert.equal(options.rejectUnauthorized, true);
      assert.equal(options.headers.Authorization, 'Bearer synthetic');
      const req = new EventEmitter();
      req.end = body => {
        assert.deepEqual(JSON.parse(body), { title: 'mock', body: 'mock' });
        const res = Readable.from([response]);
        res.statusCode = statusCode;
        res.once('close', () => req.emit('close'));
        receive(res);
      };
      return req;
    };
    const result = postIssue({ title: 'mock', body: 'mock' }, 'synthetic', request);
    if (valid) assert.equal(await result, 17);
    else await assert.rejects(result);
    assert.equal(count, 1);
  }
});
