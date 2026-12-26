import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';

const root = resolve(import.meta.dirname, '..');
const webOsSourceRoot = resolve(process.env.EMUHUB_WEBOS_ROOT || resolve(root, 'clients', 'webos'));
const appInfo = JSON.parse(readFileSync(resolve(webOsSourceRoot, 'appinfo.json'), 'utf8'));
const wakeLockSource = readFileSync(resolve(root, 'src', 'lib', 'webosWakeLock.ts'), 'utf8');
const mainSource = readFileSync(resolve(root, 'src', 'main.tsx'), 'utf8');
const playerSource = readFileSync(resolve(root, 'src', 'pages', 'EmulatorPlayer.tsx'), 'utf8');
const gameWheelSource = readFileSync(resolve(root, 'src', 'pages', 'GameWheel.tsx'), 'utf8');
const gamepadSource = readFileSync(resolve(root, 'src', 'lib', 'gamepadProfiles.ts'), 'utf8');
const sharedInputSource = readFileSync(resolve(root, 'src', 'lib', 'gamepadInput.ts'), 'utf8');
const videoPlayerSource = readFileSync(resolve(root, 'src', 'components', 'VideoPlayer.tsx'), 'utf8');
const mediaCacheSource = readFileSync(resolve(root, 'src', 'lib', 'mediaCache.ts'), 'utf8');
const systemWheelSource = readFileSync(resolve(root, 'src', 'pages', 'SystemWheel.tsx'), 'utf8');
const serverSource = readFileSync(resolve(root, 'server', 'server.js'), 'utf8');
const retroAchievementsSource = readFileSync(resolve(root, 'public', 'retroachievements-canary.js'), 'utf8');
const playerDocuments = [
  'emulator-player.html',
  '3do-player.html',
  'cdi-player.html',
  'pcfx-player.html',
  'quake-player.html',
  'dreamcast-player.html',
  'pcecd-player.html',
  'segacd-player.html',
].map((filename) => ({
  filename,
  source: readFileSync(resolve(root, 'public', filename), 'utf8'),
}));

test('LG package requests the supported extended screensaver policy and foreground wake lock', () => {
  assert.equal(appInfo.screenSaverProperties.preferredType, 2);
  assert.match(mainSource, /installWebOsWakeLock\(\)/);
  assert.match(wakeLockSource, /getClientRuntimeProfile\(\)\.family !== 'webos'/);
  assert.match(wakeLockSource, /wakeLock!\.request!\('screen'\)/);
  assert.match(wakeLockSource, /document\.visibilityState === 'visible'/);
  assert.match(wakeLockSource, /window\.addEventListener\('keydown', retryFromUserInput/);
  assert.match(wakeLockSource, /window\.addEventListener\('gamepadconnected', retryFromUserInput/);
});

test('LG Dreamcast route reaches the SPA native handoff while browser clients keep the dedicated player', () => {
  assert.match(
    serverSource,
    /app\.get\('\/play\/dreamcast\/:gameId', \(req, res, next\) => \{[\s\S]{0,500}clientId === 'webos' && shellId === 'lg-webos'[\s\S]{0,80}return next\(\)/,
  );
  assert.match(
    serverSource,
    /app\.get\('\/play\/dreamcast\/:gameId',[\s\S]{0,800}return res\.redirect\(302, `\/dreamcast-player\.html\?\$\{params\.toString\(\)\}`\)/,
  );
});

test('LG gameplay fails closed when the native bridge is missing or explicitly disabled', () => {
  const wheelGateStart = gameWheelSource.indexOf('const nativeBridge = (window as Window & {');
  const wheelGateEnd = gameWheelSource.indexOf("if (systemId === 'wolf3d')", wheelGateStart);
  const wheelGate = gameWheelSource.slice(wheelGateStart, wheelGateEnd);
  assert.ok(wheelGateStart >= 0 && wheelGateEnd > wheelGateStart);
  assert.match(wheelGate, /if \(webOsClient\)/);
  assert.match(wheelGate, /!systemId \|\| !nativeBridge\?\.isAvailable\(\)/);
  assert.match(wheelGate, /The native LG runtime is unavailable/);
  assert.match(gameWheelSource, /systemId === 'switch' && webOsClient[\s\S]{0,160}A native LG core is not available/);
  assert.doesNotMatch(wheelGate, /WASM|EmulatorJS|hosted player/i);

  const playerGateEnd = playerSource.indexOf('// NES stays on its established hosted lane');
  const playerGateStart = playerSource.lastIndexOf('const nativeBridge = (window as Window & {', playerGateEnd);
  const playerGate = playerSource.slice(playerGateStart, playerGateEnd);
  assert.ok(playerGateStart >= 0 && playerGateEnd > playerGateStart);
  assert.match(playerGate, /if \(webosTvClient\)/);
  assert.match(playerGate, /currentSearchParams\.get\('native'\) === '0'/);
  assert.match(playerGate, /!nativeBridge\?\.isAvailable\(\)/);
  assert.match(playerGate, /Native gameplay is required on LG webOS/);
  assert.match(playerGate, /The native LG runtime is unavailable/);
  assert.doesNotMatch(playerGate, /WASM|EmulatorJS|hosted player/i);
});

test('LG player grants standard keyboard and gamepad input without vendor lock-in', () => {
  assert.match(playerSource, /allow="fullscreen; gamepad; keyboard-map"/);
  assert.match(gamepadSource, /8\\s\*bit\\s\*do/);
  assert.match(gamepadSource, /playstation\|dualshock\|dualsense/);
  assert.match(gamepadSource, /xbox\|xinput\|x-input/);
  assert.match(gamepadSource, /family: GamepadFamily/);
  assert.match(sharedInputSource, /navigator|getGamepads|STANDARD_GAMEPAD_INDEX/);
  assert.match(sharedInputSource, /select: 8/);
  assert.match(sharedInputSource, /start: 9/);
  assert.match(sharedInputSource, /up: 12/);
});

test('fullscreen toolbar controls belong only to the canonical web lane', () => {
  for (const { filename, source } of playerDocuments) {
    assert.doesNotMatch(source, /fullscreen:\s*true/, filename);
    assert.match(source, /fullscreen:[^\n]*clientCoreLane/, filename);
  }
  assert.match(systemWheelSource, /clientRuntimeProfile\.family === 'web'/);
  assert.match(systemWheelSource, /title="Toggle fullscreen"/);
});

test('LG reveals decoded wheel video without waiting forever on requestVideoFrameCallback', () => {
  assert.match(videoPlayerSource, /const webOsClient = runtimeProfile\.family === 'webos'/);
  assert.match(videoPlayerSource, /webOsClient && video\.readyState >= 3 && !video\.paused/);
  assert.match(videoPlayerSource, /setFirstFrameReady\(true\)/);
});

test('LG hardware-plane video fills the saved Layout Editor rectangle without decoder remounts', () => {
  assert.match(videoPlayerSource, /if \(webOsClient\)[\s\S]*objectFit: 'fill'/);
  assert.match(videoPlayerSource, /if \(webOsClient\)[\s\S]*objectPosition: 'center center'/);
  assert.doesNotMatch(systemWheelSource, /webOsVideoPlaneKey/);
  assert.match(systemWheelSource, /<VideoPlayer[\s\S]{0,180}active=\{!!systemVideoSrc\}/);
});

test('LG wheel media keeps one decoder by bypassing detached video preload elements', () => {
  assert.match(videoPlayerSource, /!fireTvClient && !webOsClient/);
  assert.match(mediaCacheSource, /getClientRuntimeProfile\(\)\.family !== 'webos'/);
  assert.match(mediaCacheSource, /if \(!videoPreloadsEnabled\(\)\) return Promise\.resolve\(false\)/);
  assert.match(mediaCacheSource, /if \(!videoPreloadsEnabled\(\)\) return;/);
});

test('LG achievement notices avoid expensive TV backdrop composition without becoming unreadable', () => {
  const sharedPlayerSource = playerDocuments.find(({ filename }) => filename === 'emulator-player.html')?.source || '';
  assert.match(sharedPlayerSource, /webosTvPerformance[\s\S]*?'lg-webos'[\s\S]*?enhancedFireTvPerformance/);
  assert.match(retroAchievementsSource, /data-placement="lg-webos"/);
  assert.match(retroAchievementsSource, /width: min\(240px, calc\(100vw - 20px\)\)/);
  assert.match(retroAchievementsSource, /backdrop-filter: none/);
  assert.match(retroAchievementsSource, /placement === 'lg-webos'/);
});

test('LG launch loader uses ten-foot 1080p sizing without changing other client defaults', () => {
  assert.match(playerSource, /const webosTvClient = clientPerformanceProfile === 'webos-tv'/);
  assert.match(playerSource, /webosTvClient \? 'max-w-\[80rem\] gap-10 px-16'/);
  assert.match(playerSource, /webosTvClient \? 'h-\[22rem\] w-\[72vw\] max-w-6xl'/);
  assert.match(playerSource, /webosTvClient \? 'w-\[48vw\] max-w-\[48rem\]'/);
  assert.match(playerSource, /webosTvClient \? 'max-w-4xl gap-5'/);
  assert.match(playerSource, /webosTvClient \? 'h-5' : 'h-3'/);
  assert.match(playerSource, /webosTvClient \? 'text-2xl' : 'text-sm'/);
});

test('LG Gambatte optimization rewrites only the artifact and preserves the stable logical core', () => {
  const sharedPlayerSource = playerDocuments.find(({ filename }) => filename === 'emulator-player.html')?.source || '';
  assert.match(sharedPlayerSource, /webosGambatteCandidateEnabled/);
  assert.match(sharedPlayerSource, /clientCoreLane === 'lg-webos'/);
  assert.match(sharedPlayerSource, /gambatte-ra-casual-wasm\.data/);
  assert.match(sharedPlayerSource, /gambatte-ra-lg-webos-wasm\.data/);
  assert.match(sharedPlayerSource, /stable-fallback/);
  assert.doesNotMatch(playerSource, /gambatte-ra-lg-webos/);
});

test('LG original Game Boy keeps the light palette on explicit Quality only', () => {
  const performanceSource = readFileSync(resolve(root, 'src', 'lib', 'clientPerformance.ts'), 'utf8');
  assert.match(performanceSource, /query\.get\('system'\) === 'gb'/);
  assert.match(performanceSource, /webOsGameplayQuality === 'quality'/);
  assert.match(performanceSource, /gb-palette-light\.glslp/);
});

test('LG measured 2D lanes enable threaded video without widening the policy globally', () => {
  const sharedPlayerSource = playerDocuments.find(({ filename }) => filename === 'emulator-player.html')?.source || '';
  assert.match(sharedPlayerSource, /new Set\(\['nes', 'pce', 'gb', 'gbc'\]\)\.has\(systemId\)/);
  assert.match(sharedPlayerSource, /if \(lgWebOsThreadedVideo\)[\s\S]{0,100}video_threaded = "true"/);
  assert.match(
    sharedPlayerSource,
    /emuhub:game-started[\s\S]{0,140}scheduleLgWebOsThreadedVideoConfig\('painted-game'\)[\s\S]{0,140}installGameStartNotifier\(\)/,
  );
  assert.match(sharedPlayerSource, /scheduleLgWebOsThreadedVideoConfig\('ready'\)/);
  assert.match(sharedPlayerSource, /scheduleLgWebOsThreadedVideoConfig\('game-start'\)/);
  assert.match(sharedPlayerSource, /const deadline = Date\.now\(\) \+ 20000/);
  assert.match(sharedPlayerSource, /if \(lgWebOsThreadedVideo\) lines\.push\('video_threaded = "true"'\)/);
  assert.match(sharedPlayerSource, /scheduleVsyncGameManagerRetroArchPatch\('before-loader'\)/);
  assert.doesNotMatch(sharedPlayerSource, /new Set\(\[[^\]]*'arcade'[^\]]*\]\)\.has\(systemId\)/);
});

test('LG threaded lanes use EmulatorJS started state instead of black worker-canvas sampling', () => {
  const playerSource = readFileSync(resolve(root, 'src', 'pages', 'EmulatorPlayer.tsx'), 'utf8');
  assert.match(playerSource, /webOsThreadedReadinessSystems = new Set\(\['nes', 'pce', 'gb', 'gbc'\]\)/);
  assert.match(playerSource, /webosTvClient && webOsThreadedReadinessSystems\.has\(systemId\)/);
  assert.match(playerSource, /childWindow\.EJS_emulator\?\.started === true/);
});

test('LG Arcade uses crisp integer scaling and dedicated optical wrappers cap backing size', () => {
  const sharedPlayerSource = playerDocuments.find(({ filename }) => filename === 'emulator-player.html')?.source || '';
  assert.match(sharedPlayerSource, /systemId === 'arcade'[\s\S]{0,120}image-rendering', 'pixelated'/);
  for (const filename of ['pcecd-player.html', 'segacd-player.html']) {
    const source = playerDocuments.find((document) => document.filename === filename)?.source || '';
    assert.match(source, /function scheduleLgWebOsDedicatedCanvas/, filename);
    assert.match(source, /const targetWidth = 960/, filename);
    assert.match(source, /const targetHeight = 540/, filename);
    assert.match(source, /transform-origin', '0 0'/, filename);
    assert.match(source, /scheduleLgWebOsDedicatedCanvas\('script-load'\)/, filename);
  }
  const segaCdSource = playerDocuments.find((document) => document.filename === 'segacd-player.html')?.source || '';
  assert.match(segaCdSource, /systemId === 'segaCD' && lgWebOsPerformance[\s\S]{0,80}\? 'chd'[\s\S]{0,30}: 'zip'/);
  assert.doesNotMatch(segaCdSource, /systemId === 'segaCD' && webosTvPerformance/);
});
