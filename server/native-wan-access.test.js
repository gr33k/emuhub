'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { isDirectNativeLanRequest } = require('./native-lan-guard');
const { isDirectLanRequest } = require('./ps5-ps3-manifest');

const cidr = '192.168.10.0/24';
const request = (peer, headers = {}) => ({ socket: { remoteAddress: peer }, headers });

test('native guest access recognizes only a direct configured LAN peer', () => {
  assert.equal(isDirectNativeLanRequest(request('192.168.10.25'), cidr), true);
  assert.equal(isDirectNativeLanRequest(request('::ffff:192.168.10.25'), cidr), true);
  assert.equal(isDirectNativeLanRequest(request('172.27.0.1'), cidr), false);
  assert.equal(isDirectNativeLanRequest(request('203.0.113.25'), cidr), false);
  assert.equal(isDirectNativeLanRequest(request('192.168.10.25'), ''), false);
});

test('forwarded traffic cannot claim direct LAN access', () => {
  assert.equal(isDirectNativeLanRequest(request('192.168.10.25', { 'x-forwarded-for': '192.168.10.25' }), cidr), false);
  assert.equal(isDirectNativeLanRequest(request('192.168.10.25', { 'x-real-ip': '192.168.10.25' }), cidr), false);
  assert.equal(isDirectNativeLanRequest(request('192.168.10.25', { forwarded: 'for=192.168.10.25' }), cidr), false);
  assert.equal(isDirectNativeLanRequest(request('192.168.10.25', { 'cf-connecting-ip': '192.168.10.25' }), cidr), false);
});

test('PS5 manifest host restriction remains intact', () => {
  assert.equal(isDirectLanRequest(request('192.168.10.25', { host: '192.168.10.44:3002' }), cidr, '192.168.10.44:3002'), true);
  assert.equal(isDirectLanRequest(request('192.168.10.25', { host: 'emuhub.tv' }), cidr, '192.168.10.44:3002'), false);
});

test('native file and session routes retain their separate guards', () => {
  const source = fs.readFileSync(path.join(__dirname, 'server.js'), 'utf8');
  for (const route of ['ps5-prepared-xbox360', 'ps5-prepared-disc', 'ps5-ds-rom', 'ps5-single-rom']) {
    const at = source.indexOf(`server.get(/^\\/api\\/${route}`);
    assert.notEqual(at, -1, `${route} route exists`);
    assert.match(source.slice(at, at + 260), /isDirectNativeLanRequest\(req\)/);
  }
  assert.match(source, /Authentication is required before starting native play/);
  assert.match(source, /requestedClientId !== 'web' && !isDirectNativeLanRequest\(req\)/);
  assert.equal((source.match(/!verified\.session\.userId && !isDirectNativeLanRequest\(req\)/g) || []).length, 4);
});
