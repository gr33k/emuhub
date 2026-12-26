const assert = require('node:assert/strict');
const test = require('node:test');

const {
  buildLoginThrottleKeys,
  createLoginThrottle,
  frontendRequestNeedsAccount,
  isSameOriginCookieMutation,
  isSecureRequest,
  resolveSecurityClientIp,
  resolveSecurityClientIpDetails,
  resolveSecurityRequestHost,
  resolveSecurityRequestProtocol,
} = require('./auth-security');

function request(peer, headers = {}) {
  return { socket: { remoteAddress: peer }, headers };
}

test('ignores spoofed forwarding headers from an untrusted direct peer', () => {
  const req = request('192.168.10.52', {
    'cf-connecting-ip': '8.8.8.8',
    'x-forwarded-for': '1.1.1.1',
  });
  assert.equal(resolveSecurityClientIp(req, ''), '192.168.10.52');
});

test('accepts a forwarded client only from an explicitly trusted proxy', () => {
  const req = request('172.20.0.10', { 'x-forwarded-for': '203.0.113.14, 172.20.0.10' });
  assert.equal(resolveSecurityClientIp(req, '172.20.0.10'), '203.0.113.14');
  assert.equal(resolveSecurityClientIp(req, '172.20.0.11'), '172.20.0.10');
});

test('prefers the trusted nginx real-IP header over spoofable forwarding aliases', () => {
  const req = request('172.27.0.1', {
    'cf-connecting-ip': '3.83.227.40',
    'true-client-ip': '13.94.131.108',
    'x-forwarded-for': '127.0.0.1, 195.178.110.135',
    'x-real-ip': '195.178.110.135',
  });
  assert.deepEqual(resolveSecurityClientIpDetails(req, '172.27.0.1'), {
    ip: '195.178.110.135',
    source: 'x-real-ip',
    chain: ['195.178.110.135', '127.0.0.1', '3.83.227.40', '13.94.131.108', '172.27.0.1'],
    proxyDetected: true,
  });
});

test('accepts forwarded HTTPS and host only from the trusted socket peer', () => {
  const spoofed = request('192.168.10.52', {
    host: 'emuhub.lan:3000',
    'x-forwarded-host': 'emuhub.example.test',
    'x-forwarded-proto': 'https',
  });
  assert.equal(isSecureRequest(spoofed, ''), false);
  assert.equal(resolveSecurityRequestProtocol(spoofed, ''), 'http');
  assert.equal(resolveSecurityRequestHost(spoofed, ''), 'emuhub.lan:3000');

  const proxied = request('172.20.0.10', {
    host: 'emuhub:3000',
    'x-forwarded-host': 'emuhub.example.test',
    'x-forwarded-proto': 'https',
  });
  assert.equal(isSecureRequest(proxied, '172.20.0.10'), true);
  assert.equal(resolveSecurityRequestProtocol(proxied, '172.20.0.10'), 'https');
  assert.equal(resolveSecurityRequestHost(proxied, '172.20.0.10'), 'emuhub.example.test');
});

test('recognizes direct TLS and rejects malformed forwarded hosts', () => {
  const directTls = request('192.168.10.52', { host: '[::1]:3443' });
  directTls.socket.encrypted = true;
  assert.equal(isSecureRequest(directTls, ''), true);
  assert.equal(resolveSecurityRequestHost(directTls, ''), '[::1]:3443');

  const proxied = request('172.20.0.10', {
    host: 'emuhub:3000',
    'x-forwarded-host': 'evil.test/\"><script>',
    'x-forwarded-proto': 'HTTPS, http',
  });
  assert.equal(isSecureRequest(proxied, '172.20.0.10'), true);
  assert.equal(resolveSecurityRequestHost(proxied, '172.20.0.10'), 'emuhub:3000');
});

test('binds throttling to both the trusted client address and normalized account name', () => {
  const result = buildLoginThrottleKeys(request('10.0.0.8'), '  ArcadeAdmin  ', '');
  assert.deepEqual(result, {
    ip: '10.0.0.8',
    keys: ['ip:10.0.0.8', 'account:arcadeadmin'],
  });
});

test('blocks on either account or IP key and clears successful credentials', () => {
  let currentTime = 1_000;
  const throttle = createLoginThrottle({
    windowMs: 10_000,
    maxAttempts: 2,
    now: () => currentTime,
  });
  throttle.noteFailure(['ip:10.0.0.8', 'account:player']);
  throttle.noteFailure(['ip:10.0.0.9', 'account:player']);
  assert.equal(throttle.retryAfterSeconds(['ip:10.0.0.10', 'account:player']), 10);
  assert.equal(throttle.retryAfterSeconds(['ip:10.0.0.8', 'account:someone-else']), 0);
  throttle.clear(['account:player']);
  assert.equal(throttle.retryAfterSeconds(['ip:10.0.0.10', 'account:player']), 0);
  currentTime = 12_000;
  assert.equal(throttle.retryAfterSeconds(['ip:10.0.0.8']), 0);
});

test('keeps throttle state bounded under account-name spray', () => {
  const throttle = createLoginThrottle({ maxEntries: 3 });
  for (let index = 0; index < 10; index += 1) {
    throttle.noteFailure([`account:spray-${index}`]);
  }
  assert.equal(throttle.size(), 3);
});

test('permits cookie mutations only from the management origin', () => {
  assert.equal(isSameOriginCookieMutation({ method: 'GET', headers: {} }), true);
  assert.equal(isSameOriginCookieMutation({
    method: 'POST',
    headers: { 'sec-fetch-site': 'same-origin', host: 'admin.example.test' },
  }), true);
  assert.equal(isSameOriginCookieMutation({
    method: 'POST',
    headers: { 'sec-fetch-site': 'cross-site', origin: 'https://evil.test', host: 'admin.example.test' },
  }), false);
  assert.equal(isSameOriginCookieMutation({
    method: 'POST',
    headers: { origin: 'https://admin.example.test', host: 'admin.example.test' },
  }), true);
  assert.equal(isSameOriginCookieMutation({ method: 'POST', headers: {} }), false);
});

test('enforces each frontend account policy at the server data boundary', () => {
  assert.equal(frontendRequestNeedsAccount('/api/systems', 'anonymous_play'), false);
  assert.equal(frontendRequestNeedsAccount('/api/systems', 'public_browse_auth_to_play'), false);
  assert.equal(frontendRequestNeedsAccount('/roms/nes/game.zip', 'public_browse_auth_to_play'), true);
  assert.equal(frontendRequestNeedsAccount('/home/web_user/scummvm/games/loom/loom.scummvm', 'public_browse_auth_to_play'), true);
  assert.equal(frontendRequestNeedsAccount('/api/bios-bundle/psx', 'public_browse_auth_to_play'), true);
  assert.equal(frontendRequestNeedsAccount('/api/systems', 'auth_required'), true);
  assert.equal(frontendRequestNeedsAccount('/api/remote/client-releases', 'auth_required'), false);
  assert.equal(frontendRequestNeedsAccount('/data/scraped/nes/logo.png', 'auth_required'), true);
  assert.equal(frontendRequestNeedsAccount('/home/web_user/scummvm/games/loom/loom.scummvm', 'auth_required'), true);
  assert.equal(frontendRequestNeedsAccount('/assets/index.js', 'auth_required'), false);
  assert.equal(frontendRequestNeedsAccount('/api/remote/policy', 'auth_required'), false);
  assert.equal(frontendRequestNeedsAccount('/api/remote/auth/login', 'auth_required'), false);
});
