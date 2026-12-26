const assert = require('node:assert/strict');
const test = require('node:test');

const {
  classifyFrontendProbe,
  createVisitorOffenseTracker,
  normalizeProbeTarget,
  summarizeFrontendVisitorThreat,
} = require('./visitor-security');

test('normalizes encoded traversal and unicode slash variants', () => {
  assert.match(normalizeProbeTarget('/%252e%252e%252fetc%252fpasswd'), /\.\.\/etc\/passwd/);
  assert.equal(normalizeProbeTarget('/.git\uff0fconfig'), '/.git/config');
});

test('mobile controller artwork and preview requests are not security probes', () => {
  for (const target of [
    '/controller-art/nes.json',
    '/controller-art/controller-nes-123456789abc.webp',
    '/controller-art-preview.html',
    '/emuhub-touch-bootstrap.js',
    '/emuhub-touch-controls.js',
    '/emuhub-touch-controls.css',
  ]) assert.equal(classifyFrontendProbe(target).severity, 'none', target);
});

test('immediately identifies secret, credential, and exploit probes', () => {
  for (const target of [
    '/.env',
    '/backend/.git/HEAD',
    '/.gitconfig',
    '/%2egitconfig',
    '/home/player/.git-credentials',
    '/home/player/.git_credentials',
    '/%252e%252e%252fetc%252fpasswd',
    '/root/.ssh/id_rsa',
    '/.aws/credentials',
    '/wp-config.php.bak',
    '/vendor/phpunit/phpunit/src/Util/PHP/eval-stdin.php',
    '/actuator/env',
    '/proc/self/environ',
    '/wp-login.php',
    '/wp-json/',
    '/wp-json/gravitysmtp/v1/tests/mock-data?page=gravitysmtp-settings',
    '/wp-content/plugins/example/readme.txt',
    '//blog/wp-includes/wlwmanifest.xml',
    '/wlwmanifest.xml',
    '//xmlrpc.php?rsd',
    '/phpmyadmin/',
    '/random-shell.php',
    '/backup.sql',
    '/package.json',
    '/server-status',
    '/swagger-ui/',
    '/manager/html',
    '/site-backup.tar.gz',
    '/payload.jsp',
    '/search?q=%3Cscript%3Ealert(1)%3C/script%3E',
  ]) {
    assert.equal(classifyFrontendProbe(target).severity, 'high', target);
  }
  assert.equal(classifyFrontendProbe('/', { method: 'TRACE' }).severity, 'high');
});

test('allows authenticated desktop WebDAV discovery without weakening other probe methods', () => {
  const root = '/api/desktop-native/session/ff9c1cc7-f294-4a83-934d-62779eecb7c3/stream/';
  assert.equal(classifyFrontendProbe(root, { method: 'PROPFIND' }).severity, 'none');
  assert.equal(classifyFrontendProbe(`${root}folder/`, { method: 'PROPFIND' }).severity, 'none');
  assert.equal(classifyFrontendProbe(root, { method: 'TRACE' }).severity, 'high');
  assert.equal(classifyFrontendProbe('/api/desktop-native/session/invalid/stream/', { method: 'PROPFIND' }).severity, 'high');
  assert.equal(classifyFrontendProbe(`${root}%2e%2e/.env`, { method: 'PROPFIND' }).severity, 'high');
  assert.equal(classifyFrontendProbe('/.git/config', { method: 'PROPFIND' }).severity, 'high');
});

test('keeps legitimate EmuHub routes out of the malicious classifier', () => {
  for (const target of [
    '/',
    '/login',
    '/profile?tab=security',
    '/play/snes/super-mario-world-usa',
    '/api/remote/auth/login',
    '/api/ra/dorequest.php',
    '/api/ra/dorequest.php?r=login2&u=player',
    '/?client=webos&shell=lg-webos',
    '/?client=webos&shell=lg-webos&source=webos-app',
    '/?client=webos&shell=lg-webos&source=webos-smoke&fps=show',
    '/api/ios-native/session/abc123/content',
    '/api/webos-native/session/abc123/frontend.cfg',
    '/api/client-media/lg-webos/faststart?src=%2Fdata%2Fmain%2Fvideos%2Fpsx.mp4',
    '/api/remote/auth/login',
    '/search?q=.env',
    '/.well-known/security.txt',
  ]) {
    assert.equal(classifyFrontendProbe(target).severity, 'none', target);
  }
});

test('requires repeated malicious referrers and random root-query noise', () => {
  assert.equal(classifyFrontendProbe('/', { referrer: 'https://www.google.com/search?q=.env+production' }).severity, 'medium');
  assert.equal(classifyFrontendProbe('/?_=600zshg0&v=u2tgj').severity, 'noise');
  const tracker = createVisitorOffenseTracker({ mediumThreshold: 3, noiseThreshold: 4 });
  assert.equal(tracker.note('203.0.113.10', 'medium').shouldBlock, false);
  assert.equal(tracker.note('203.0.113.10', 'medium').shouldBlock, false);
  assert.equal(tracker.note('203.0.113.10', 'medium').shouldBlock, true);
  assert.equal(tracker.note('203.0.113.11', 'noise').shouldBlock, false);
  assert.equal(tracker.note('203.0.113.11', 'noise').shouldBlock, false);
  assert.equal(tracker.note('203.0.113.11', 'noise').shouldBlock, false);
  assert.equal(tracker.note('203.0.113.11', 'noise').shouldBlock, true);
});

test('does not let client markers hide scanner noise or PHP lookalikes', () => {
  assert.equal(classifyFrontendProbe('/?client=webos&shell=lg-webos&token=random').severity, 'noise');
  assert.equal(classifyFrontendProbe('/api/ra/dorequest.php.bak').severity, 'high');
  assert.equal(classifyFrontendProbe('/api/ra/not-dorequest.php').severity, 'high');
});

test('bounds offense tracking under address spray', () => {
  const tracker = createVisitorOffenseTracker({ maxEntries: 4 });
  for (let index = 0; index < 20; index += 1) tracker.note(`203.0.113.${index}`, 'noise');
  assert.equal(tracker.size(), 4);
});

test('summarizes the backend enforcement state used by Access', () => {
  const wordpress = { paths: ['/wp-login.php'], lastPath: '/wp-login.php' };
  assert.deepEqual(summarizeFrontendVisitorThreat(wordpress), {
    status: 'action-required',
    severity: 'high',
    rule: 'wordpress-admin',
    target: '/wp-login.php',
    evidenceCount: 1,
    rules: ['wordpress-admin'],
  });
  assert.equal(summarizeFrontendVisitorThreat(wordpress, { blocked: true }).status, 'blocked');
  assert.equal(summarizeFrontendVisitorThreat(wordpress, { privateAddress: true }).status, 'local-review');
  assert.equal(summarizeFrontendVisitorThreat({ lastPath: '/?_=600zshg0&v=u2tgj' }).status, 'watching');
  assert.equal(summarizeFrontendVisitorThreat({ lastPath: '/?client=webos&shell=lg-webos&source=webos-app' }).status, 'allowed');
  assert.equal(summarizeFrontendVisitorThreat({ lastPath: '/' }, { blocked: true }).status, 'blocked');
});
