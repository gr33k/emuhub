'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { managementNetwork } = require('./management-network');

const proxy = '172.20.0.8';
const wan = '203.0.113.8';
const lan = '192.168.50.6';

function outcome(remoteAddress, headers = {}, trusted = '') {
  const req = { socket: { remoteAddress }, headers };
  const res = {
    status(code) { assert.equal(code, 403); return this; },
    set(name, value) { assert.deepEqual([name, value], ['Cache-Control', 'no-store']); return this; },
    end() { return 'deny'; },
  };
  return managementNetwork(trusted).guard(req, res, () => 'continue');
}

test('direct local management reaches the existing authentication layer', () => {
  for (const ip of [lan, '127.0.0.1', '::1', '10.0.1.2', '::ffff:172.31.1.1', 'fd00::7', 'fe80::1']) {
    assert.equal(outcome(ip), 'continue', ip);
  }
});

test('private socket peer is required even for a configured proxy', () => {
  for (const ip of [undefined, '', 'unknown', wan, '172.32.0.1', '::ffff:203.0.113.8', '2001:db8::4']) {
    assert.equal(outcome(ip), 'deny');
    assert.equal(outcome(ip, { 'x-real-ip': lan }, wan), 'deny');
  }
});

test('only a listed private peer may forward private clients', () => {
  const headers = { 'x-forwarded-for': lan + ', 10.10.0.2', 'x-forwarded-proto': 'https', 'x-real-ip': lan };
  assert.equal(outcome(proxy, headers), 'deny');
  assert.equal(outcome(proxy, headers, proxy), 'continue');
  assert.equal(outcome('::ffff:' + proxy, { 'x-real-ip': 'fd12::1' }, proxy), 'continue');
  assert.equal(outcome(lan, {}, proxy), 'continue');
  assert.equal(managementNetwork(proxy).trust(proxy), true);
  assert.equal(managementNetwork(proxy).trust(lan), false);
});

test('ambiguous or absent proxy client information is not accepted', () => {
  for (const headers of [
    {}, { 'x-forwarded-proto': 'https' }, { 'x-forwarded-for': '' },
    { 'x-real-ip': lan, 'x-forwarded-for': lan + ', ' + wan },
    { 'x-forwarded-for': lan + ',' }, { 'x-real-ip': lan, 'cf-connecting-ip': wan },
    { 'x-real-ip': 'not-an-ip' }, { forwarded: 'for=' + wan, 'x-real-ip': lan },
  ]) assert.equal(outcome(proxy, headers, proxy), 'deny');
});

test('Admin guard runs before redirect, CORS and account handling, not on the player', () => {
  const source = fs.readFileSync(path.join(__dirname, 'server.js'), 'utf8');
  const guard = source.indexOf('mgmt.use(adminNetwork.guard)');
  assert.ok(guard > 0);
  assert.ok(guard < source.indexOf('mgmt.use(maybeRedirectHttps'));
  assert.ok(guard < source.indexOf('mgmt.use(cors('));
  assert.ok(guard < source.indexOf("mgmt.use('/api/admin/accounts'"));
  assert.doesNotMatch(source, /\bapp\.use\(adminNetwork/);
});
