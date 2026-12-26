'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const repoRoot = path.resolve(__dirname, '..');
const systemsSource = fs.readFileSync(path.join(repoRoot, 'src/config/systems.ts'), 'utf8');
const serverSource = fs.readFileSync(path.join(repoRoot, 'server/server.js'), 'utf8');
const iosPlaySource = fs.readFileSync(path.join(repoRoot, 'server/ios-play-canary.js'), 'utf8');
const composeSource = fs.readFileSync(path.join(repoRoot, 'docker-compose.yml'), 'utf8');
const playerSource = fs.readFileSync(path.join(repoRoot, 'public/emulator-player.html'), 'utf8');
const platformScraperSource = fs.readFileSync(path.join(repoRoot, 'src/components/PlatformScraper.tsx'), 'utf8');
const mediaScraperSource = fs.readFileSync(path.join(repoRoot, 'src/pages/admin/MediaScraper.tsx'), 'utf8');
const dashboardSource = fs.readFileSync(path.join(repoRoot, 'src/pages/admin/AdminDashboard.tsx'), 'utf8');
const romScannerSource = fs.readFileSync(path.join(repoRoot, 'src/pages/admin/RomScanner.tsx'), 'utf8');
const libraryManagerSource = fs.readFileSync(path.join(repoRoot, 'src/pages/admin/LibraryManager.tsx'), 'utf8');
const biosManagerSource = fs.readFileSync(path.join(repoRoot, 'src/pages/admin/BiosManager.tsx'), 'utf8');

test('PS2 and Play remain explicitly Beta', () => {
  const betaRegistry = systemsSource.match(/BETA_CORE_IDS = new Set\(\[([^\]]+)\]\)/)?.[1] || '';
  assert.match(betaRegistry, /'play'/);
  assert.match(betaRegistry, /'ps2'/);

  const ps2System = systemsSource.match(/\n  ps2: \{([\s\S]*?)\n  \},\n  ps3:/)?.[1] || '';
  assert.match(ps2System, /name: 'PlayStation 2'/);
  assert.match(ps2System, /retroarchCore: 'play'/);
  assert.match(ps2System, /releaseStatus: 'beta'/);
  assert.match(ps2System, /EJS_threads: true/);

  assert.match(
    serverSource,
    /releaseStatus: \['dolphin', 'ishiiruka', 'flycast', 'play'\]\.includes\(id\) \? 'beta' : 'stable'/,
  );
});

test('PS2 registry uses the reversible Play extra-core lane', () => {
  assert.match(serverSource, /\n  play: 'ps2',/);
  assert.match(serverSource, /\n  ps2:\s+new Set\(\['\.iso', '\.chd', '\.cso', '\.isz', '\.cue', '\.elf'\]\),/);
  assert.match(serverSource, /const THREADED_CORE_SYSTEMS = new Set\(\[[^\]]*'ps2'/);
  assert.match(serverSource, /if \(coreId === 'play'\) \{/);
  assert.match(serverSource, /stability: 'beta'/);

  const webSublane = playerSource.match(/\n        ps2: Object\.freeze\(\{([\s\S]*?)\n        \}\),\n        psp:/)?.[1] || '';
  assert.match(webSublane, /coreIds: \['play'\]/);
  assert.match(webSublane, /keyboardMode: 'retropad'/);
  assert.match(webSublane, /strictParentKeyboardBridge: true/);
  assert.match(webSublane, /forceShaderWebgl2: true/);
});

test('iOS ARMSX2 requires and privately leases the verified PS2 BIOS', () => {
  assert.match(
    serverSource,
    /ps2:\s*\[[\s\S]*filename: 'scph39001\.bin'[\s\S]*md5: 'd5ce2c7d119f563ce04bc04dbc3a323e'[\s\S]*size: 4 \* 1024 \* 1024[\s\S]*required: true/,
  );
  assert.match(serverSource, /isVerifiedBiosPresent\('ps2', 'scph39001\.bin'\)/);
  assert.match(serverSource, /IOS_NATIVE_PS2_BIOS_REQUIRED/);
  assert.match(serverSource, /resolveBiosFiles: resolveWebOsNativeBiosFiles/);
  assert.match(serverSource, /registryEntry\.size && buffer\.length !== registryEntry\.size/);
  assert.match(
    serverSource,
    /server\.get\(\/\^\\\/api\\\/bios[\s\S]*systemId === IOS_PLAY_BETA_SYSTEM_ID[\s\S]*BIOS file not found/,
  );
  assert.match(
    serverSource,
    /server\.get\('\/api\/bios-bundle\/:system'[\s\S]*systemId === IOS_PLAY_BETA_SYSTEM_ID[\s\S]*BIOS bundle is not available/,
  );
  assert.match(
    serverSource,
    /server\.get\('\/api\/bios-bundle-flat\/:system'[\s\S]*systemId === IOS_PLAY_BETA_SYSTEM_ID[\s\S]*Flat BIOS bundle is not available/,
  );
  assert.doesNotMatch(serverSource, /f4c948e61a291d4b3f92a141e550cf8357204287a31ff784caccbedaef910c9d/);
});

test('PS2 ROM library is mounted read-only at the canonical container path', () => {
  assert.match(
    composeSource,
    /^  - \.\/roms\/ps2:\/roms\/ps2:ro$/m,
  );
  assert.match(systemsSource, /defaultRomPath: '\/roms\/ps2'/);
  assert.match(systemsSource, /hostPathExample: '\/NAS\/Consoles\/roms\/Playstation_3_Games\/PS2ISO'/);
});

test('native PS2 providers can request play but Web preview is browse-only', () => {
  const policy = require('./ios-play-canary');
  const preview = { headers: {}, query: { webPreview: '1' } };
  assert.equal(policy.shouldBrowseWebNativePreview(preview, 'ps2'), true);
  assert.equal(policy.shouldExposeIOSPlayBetaSystem(preview, 'ps2'), false);
  assert.equal(policy.shouldBrowsePendingWindowsNativeSystem(preview, 'ps2'), false);
  for (const client of ['ps5-native', 'lg-webos-native']) {
    assert.equal(policy.shouldExposeIOSPlayBetaSystem({ headers: { 'x-emuhub-client': client } }, 'ps2'), true);
  }
  assert.match(iosPlaySource, /IOS_PLAY_BETA_SYSTEM_ID = 'ps2'/);
  assert.match(iosPlaySource, /X-EmuHub-Client/);
  assert.match(iosPlaySource, /X-EmuHub-iOS-Distribution/);
  assert.doesNotMatch(iosPlaySource, /Metal Slug Anthology/);
  assert.doesNotMatch(iosPlaySource, /test-content\/ps2-metal-slug/);

  assert.match(serverSource, /resolveGame: resolveAccountRuntimeGame/);
  assert.match(serverSource, /'ps2': 'PlayStation 2'/);
  assert.match(
    serverSource,
    /async function handleGetSystems\(req, res\) \{[\s\S]*shouldBrowsePendingWindowsNativeSystem\(req, entry\.id\)/,
  );
  assert.match(
    serverSource,
    /async function handleGetConfig\(req, res\) \{[\s\S]*shouldBrowsePendingWindowsNativeSystem\(req, systemId\)/,
  );
  assert.match(
    serverSource,
    /server\.get\('\/api\/search-index'[\s\S]*includeAdminDiagnostics \|\| shouldBrowsePendingWindowsNativeSystem\(req, entry\.systemId\)/,
  );
  assert.doesNotMatch(serverSource, /getIOSPlayCanaryConfig/);
  assert.doesNotMatch(serverSource, /resolveIOSPlayCanaryContentFile/);
});

test('admin media tools expose PS2 without broadening the public runtime gate', () => {
  assert.match(
    serverSource,
    /server\.get\('\/api\/search-index'[\s\S]*includeAdminDiagnostics \|\| shouldBrowsePendingWindowsNativeSystem\(req, entry\.systemId\)/,
  );
  assert.match(serverSource, /psx: 57, ps2: 58, ps3: 59, psp: 61/);
  assert.match(serverSource, /const \{ screenscraper: inputCreds = \{\}, systemIds \} = payload \|\| \{\}/);
  assert.match(serverSource, /Array\.isArray\(systemIds\) && systemIds\.length > 0/);
  assert.match(platformScraperSource, /systemIds: requestedSystemIds \?\? \[selectedSystem\]/);
  assert.match(platformScraperSource, /scrapePlatforms\(\[\]\)/);
  assert.match(platformScraperSource, /'Download selected'/);
  assert.match(platformScraperSource, /Download all systems/);
  assert.match(mediaScraperSource, /systemId: selectedSystem === 'all' \? null : selectedSystem/);
  assert.match(mediaScraperSource, /s\.releaseStatus === 'beta'/);
  assert.match(dashboardSource, /function isClientNativeBetaSystem\(id: string\)/);
  assert.match(dashboardSource, /isWebNativeOnlySystem\(id\)\s*&& SYSTEMS\[id\]\?\.releaseStatus === 'beta'/);
  assert.match(dashboardSource, /hasQualifiedRuntime/);
  assert.match(dashboardSource, />Native only</);
  assert.match(romScannerSource, /Native client Beta/);
  assert.match(libraryManagerSource, /s\.releaseStatus === 'beta'/);
  assert.match(biosManagerSource, /system\.releaseStatus === 'beta'/);

  assert.match(
    serverSource,
    /async function handleGetSystems\(req, res\) \{[\s\S]*shouldBrowsePendingWindowsNativeSystem\(req, entry\.id\)/,
  );
});
