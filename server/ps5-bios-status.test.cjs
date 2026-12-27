'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { mountBiosStatus } = require('./ps5-bios-status.cjs');

process.env.NATIVE_GUEST_LAN_CIDR = '127.0.0.0/8';

function fixture(t) {
  const root = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'bios-status-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const device = { platform: 'ps5', clientId: 'ps5-native' };
  const user = { id: 'test', status: 'active' };
  let handler;
  mountBiosStatus({ get(route, fn) {
    assert.equal(route, '/api/remote/ps5/bios-status/:systemId');
    handler = fn;
  } }, {
    authenticatePaired: req => req.get('Authorization') === 'Bearer ok'
      ? { payload: { pairId: 'test' }, device, user } : null,
    systems: ['segaCD', 'fds', 'empty', 'local'],
    entries: id => ({
      segaCD: [{ filename: 'one', required: true, size: 3 },
        { filename: 'two', required: true }, { filename: 'three', required: false }],
      fds: [{ filename: 'two', required: true }],
      local: [{ filename: 'local', clientOnly: true }],
      empty: [],
    })[id],
    candidates: (_, name) => [path.join(root, name), path.join(root, 'shared', name)],
  });
  async function get(systemId = 'segaCD', extra = {}, socket = {}) {
    const headers = { authorization: 'Bearer ok', 'x-emuhub-client': 'ps5-native', ...extra };
    const res = {
      code: 200, set(k, v) { this[k] = v; }, status(n) { this.code = n; return this; },
      json(data) { this.body = data; }, end() {},
    };
    await handler({ headers, params: { systemId }, get: k => headers[k.toLowerCase()],
      socket: { encrypted: true, remoteAddress: '127.0.0.1', ...socket } }, res);
    assert.match(res['Cache-Control'], /no-store/);
    if (res.code !== 200) assert.equal(res.body, undefined);
    return res;
  }
  return { get, device, user, root };
}

test('direct paired HTTPS only; no registry enumeration before authorization', async t => {
  const { get, user, device } = fixture(t);
  for (const extra of [{ authorization: '' }, { authorization: 'Bearer bad' },
    { 'x-forwarded-for': '127.0.0.1' }, { 'x-emuhub-client': 'web' }]) {
    assert.equal((await get('unknown', extra)).code, 403);
  }
  assert.equal((await get('fds', {}, { encrypted: false })).code, 403);
  assert.equal((await get('fds', {}, { remoteAddress: '192.0.2.1' })).code, 403);
  for (const id of ['segacd', 'constructor', '../fds', 'empty', 'local']) {
    assert.equal((await get(id)).code, 404);
  }
  device.revokedAt = 123;
  assert.equal((await get()).code, 403);
  delete device.revokedAt;
  device.platform = 'android';
  assert.equal((await get()).code, 403);
  device.platform = 'ps5';
  user.status = 'disabled';
  assert.equal((await get()).code, 403);
});

test('fresh, partial and shared files; only aggregate flags, no cached result', async t => {
  const { get, root } = fixture(t);
  const flags = async (requiredPresent, optionalPresent) =>
    assert.deepEqual((await get()).body, { version: 1, systemId: 'segaCD', requiredPresent, optionalPresent });
  await flags(false, false);
  fs.mkdirSync(path.join(root, 'shared'));
  fs.writeFileSync(path.join(root, 'shared', 'two'), 'test');
  assert.deepEqual((await get('fds')).body,
    { version: 1, systemId: 'fds', requiredPresent: true, optionalPresent: null });
  fs.writeFileSync(path.join(root, 'one'), 'wrong length');
  fs.writeFileSync(path.join(root, 'three'), '');
  await flags(false, false);
  fs.writeFileSync(path.join(root, 'one'), '123');
  await flags(true, false);
  fs.writeFileSync(path.join(root, 'three'), 'test');
  await flags(true, true);
  fs.unlinkSync(path.join(root, 'three'));
  fs.symlinkSync('one', path.join(root, 'three'));
  await flags(true, false);
  fs.renameSync(path.join(root, 'shared'), path.join(root, 'old'));
  fs.writeFileSync(path.join(root, 'shared'), 'not a directory');
  await flags(null, null);
});
