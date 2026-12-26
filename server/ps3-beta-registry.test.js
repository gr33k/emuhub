'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const root = path.resolve(__dirname, '..');
const systemsSource = fs.readFileSync(path.join(root, 'src', 'config', 'systems.ts'), 'utf8');
const serverSource = fs.readFileSync(path.join(root, 'server', 'server.js'), 'utf8');
const composeSource = fs.readFileSync(path.join(root, 'docker-compose.yml'), 'utf8');
const policy = require('./ios-play-canary');
const playerSource = fs.readFileSync(path.join(root, 'public', 'emulator-player.html'), 'utf8');

test('PlayStation 3 is an official native-only Beta system', () => {
  const ps3System = systemsSource.match(/\n  ps3: \{([\s\S]*?)\n  \},\n  psp:/)?.[1] || '';
  assert.match(ps3System, /name: 'PlayStation 3'/);
  assert.match(ps3System, /retroarchCore: 'rpcs3'/);
  assert.match(ps3System, /defaultRomPath: '\/roms\/ps3'/);
  assert.match(ps3System, /releaseStatus: 'beta'/);
  assert.match(serverSource, /function getUnsupportedEjsSystems\(\) \{[\s\S]*return new Set\(\[[^\]]*'ps3'/);
  assert.match(serverSource, /if \(systemId === 'ps3'\) return 'rpcs3'/);
  assert.doesNotMatch(serverSource.match(/const CORE_MAP = \{([\s\S]*?)\n\};/)?.[1] || '', /\bps3\s*:/);
  assert.match(playerSource, /ps3: Object\.freeze\(\{\s*coreIds: \['rpcs3'\],\s*nativeOnly: true,/);
});

test('PS3 scanner and ScreenScraper use canonical IDs', () => {
  assert.match(serverSource, /psx: 57, ps2: 58, ps3: 59, psp: 61/);
  assert.match(serverSource, /scanPS3LaunchEntries\(romDir\)/);
  assert.match(serverSource, /native_only: true/);
  assert.match(serverSource, /native_provider: 'rpcs3'/);
  assert.match(
    composeSource,
    /^  - \.\/roms\/ps3:\/roms\/ps3:ro$/m,
  );
});

test('PS3 Web preview never enables Web or webOS play; desktop requests retain their identity', () => {
  assert.match(serverSource, /shouldBrowsePendingWindowsNativeSystem\(req, entry\.id\)/);
  const web = { headers: {}, query: { webPreview: '1' } };
  assert.equal(policy.shouldBrowseWebNativePreview(web, 'ps3'), true);
  assert.equal(policy.shouldExposeIOSPlayBetaSystem(web, 'ps3'), false);
  assert.equal(policy.shouldExposeIOSPlayBetaSystem({ headers: { 'x-emuhub-client': 'lg-webos-native' } }, 'ps3'), false);
  const agent = 'Mozilla/5.0 EmuHubDesktopWindows/0.1 WebView2';
  assert.equal(policy.isDesktopNativeRequest({ headers: { 'user-agent': agent } }), true);
  const desktop = path.join(root, 'clients', 'desktop', 'src-tauri', 'tauri.conf.json');
  if (fs.existsSync(desktop)) assert.ok(fs.readFileSync(desktop, 'utf8').includes(agent));
});
