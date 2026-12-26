import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';

const root = resolve(import.meta.dirname, '..');
const playerSource = readFileSync(resolve(root, 'public', 'emulator-player.html'), 'utf8');
const profileSource = readFileSync(resolve(root, 'src', 'lib', 'clientPerformance.ts'), 'utf8');
const outerPlayerSource = readFileSync(resolve(root, 'src', 'pages', 'EmulatorPlayer.tsx'), 'utf8');
const videoPlayerSource = readFileSync(resolve(root, 'src', 'components', 'VideoPlayer.tsx'), 'utf8');
const hyperspinWheelSource = readFileSync(resolve(root, 'src', 'components', 'HyperspinWheel.tsx'), 'utf8');
const systemWheelSource = readFileSync(resolve(root, 'src', 'pages', 'SystemWheel.tsx'), 'utf8');
const gameWheelSource = readFileSync(resolve(root, 'src', 'pages', 'GameWheel.tsx'), 'utf8');
const searchWheelSource = readFileSync(resolve(root, 'src', 'pages', 'SearchWheel.tsx'), 'utf8');
const androidActivitySource = readFileSync(
  resolve(root, 'clients', 'android', 'app', 'src', 'main', 'java', 'com', 'thec0de', 'emuhub', 'firetv', 'MainActivity.java'),
  'utf8',
);

test('legacy Fire TV launch profile disables runtime shaders and WebGL2', () => {
  assert.match(profileSource, /query\.set\('shader', 'none'\)/);
  assert.match(profileSource, /query\.set\('opt\.shader', 'disabled'\)/);
  assert.match(profileSource, /query\.set\('opt\.webgl2Enabled', 'disabled'\)/);
  assert.match(playerSource, /params\.get\('clientPerformance'\) === 'legacy-fire-tv'/);
  assert.match(playerSource, /legacyFireTvPerformance\s*\|\| \/\^\(\?:none\|off\|disabled\)\$\/i/);
});

test('enhanced Fire TV defaults to shader-off while retaining explicit shader diagnostics', () => {
  assert.match(profileSource, /query\.set\('clientPerformance', profile\)/);
  assert.match(profileSource, /if \(profile === 'enhanced-fire-tv'\) query\.set\('shader', 'none'\)/);
  assert.match(profileSource, /else if \(useWebOsGameBoyPalette\) query\.set\('shader', 'gb-palette-light\.glslp'\)/);
  assert.match(playerSource, /params\.get\('clientPerformance'\) === 'enhanced-fire-tv'/);
  assert.match(playerSource, /enhancedFireTvPerformance && requestedWebgl2/);
  assert.match(playerSource, /queryOverrides\.webgl2Enabled = 'enabled'/);
});

test('enhanced Fire TV uses the qualified full-speed core only for implicit NES cartridge launches', () => {
  assert.match(playerSource, /coreIds: \['nestopia', 'fceumm', 'quicknes', 'fceumm-ra-casual'\]/);
  assert.match(playerSource, /systemId === 'nes'\s*&& !explicitCoreOverride\s*&& \/\\\.\(\?:nes\|unif\|unf\)\$\/i\.test\(romExt\)\s*&& \(launchCore === 'nes' \|\| launchCore === 'nestopia'\)/);
  assert.match(playerSource, /launchCore = speedFirstNesPerformance\s*\? 'fceumm-ra-casual'\s*: 'nestopia'/);
  assert.match(playerSource, /const enhancedFireTvNesPerformanceCore = enhancedFireTvPerformance\s*&& systemId === 'nes'\s*&& !explicitCoreOverride\s*&& launchCore === 'fceumm-ra-casual'/);
});

test('LG webOS hosted app gets its own speed-first profile without inheriting Fire TV quirks', () => {
  assert.match(profileSource, /'enhanced-fire-tv' \| 'webos-tv'/);
  assert.match(profileSource, /params\.get\('client'\) === 'webos' \|\| params\.get\('shell'\) === 'lg-webos'/);
  assert.match(profileSource, /family === 'webos'[\s\S]*?performance = 'webos-tv'/);
  assert.match(profileSource, /profile === 'enhanced-fire-tv' \|\| profile === 'webos-tv'/);
  assert.match(profileSource, /WEBOS_SESSION_MARKER_KEY = 'emuhub\.client\.webos'/);
  assert.match(profileSource, /window\.sessionStorage\?\.setItem\(WEBOS_SESSION_MARKER_KEY, '1'\)/);
  assert.match(profileSource, /if \(coreLane !== 'web'\) query\.set\('clientCoreLane', coreLane\)/);
  assert.match(profileSource, /coreLane !== 'lg-webos'/);
  assert.match(playerSource, /params\.get\('clientPerformance'\) === 'webos-tv'/);
  assert.match(playerSource, /params\.get\('clientCoreLane'\) \|\| 'web'/);
  assert.match(playerSource, /webosCanvas720p/);
  assert.match(playerSource, /webosCanvas540p/);
  assert.match(playerSource, /webosCanvasCapped/);
  assert.match(playerSource, /scheduleWebOsCanvasResolution/);
  assert.match(playerSource, /const speedFirstNesPerformance = enhancedFireTvPerformance \|\| webosTvPerformance/);
  assert.match(playerSource, /webosTvPerformance \? 'LG webOS TV' : 'Enhanced Fire TV'/);
  assert.doesNotMatch(playerSource, /webosTvPerformance\s*&& requestedWebgl2/);
});

test('enhanced Fire TV uses PicoDrive only when the Sega achievements lane is inactive', () => {
  assert.match(playerSource, /enhancedFireTvPerformance\s*&& systemId === 'segaMD'\s*&& !explicitCoreOverride\s*&& !retroAchievementsCanarySession\?\.active/);
  assert.match(playerSource, /\(launchCore === 'segaMD' \|\| launchCore === 'genesis_plus_gx'\)/);
  assert.match(playerSource, /launchCore = 'picodrive'/);
  assert.match(playerSource, /Enhanced Fire TV Sega cartridge launch using the faster non-threaded PicoDrive lane/);
});

test('enhanced Fire TV full-speed NES lane uses the qualified lightweight shader and preserves controls', () => {
  assert.match(playerSource, /function sanitizeEnhancedFireTvNesPerformanceSettings/);
  assert.match(playerSource, /coreId !== 'fceumm-ra-casual'/);
  assert.match(playerSource, /parsed\.settings\.shader = 'crt-zfast\.glslp'/);
  assert.match(playerSource, /parsed\.settings\.webgl2Enabled = 'enabled'/);
  assert.match(playerSource, /const enhancedFireTvNesRuntimeShader = enhancedFireTvNesPerformanceCore\s*\? 'crt-zfast\.glslp'/);
  assert.match(playerSource, /else if \(enhancedFireTvNesPerformanceCore\) \{\s*queryOverrides\.shader = disableShaderFromUrl \? 'disabled' : 'crt-zfast\.glslp';\s*queryOverrides\.webgl2Enabled = 'enabled'/);
  const sanitizerStart = playerSource.indexOf('function sanitizeEnhancedFireTvNesPerformanceSettings');
  const sanitizerEnd = playerSource.indexOf('function getPersistedRuntimeShaderPreference', sanitizerStart);
  const sanitizerBlock = playerSource.slice(sanitizerStart, sanitizerEnd);
  assert.doesNotMatch(sanitizerBlock, /controlSettings/);
});

test('enhanced Fire TV keeps full-height gameplay with compact pillarbox notices and Exit', () => {
  assert.match(outerPlayerSource, /const clientPerformanceProfile = getClientPerformanceProfile\(\)/);
  assert.match(outerPlayerSource, /const enhancedFireTvClient = clientPerformanceProfile === 'enhanced-fire-tv'/);
  assert.match(outerPlayerSource, /embeddedClient === 'android' && !enhancedFireTvClient/);
  assert.match(outerPlayerSource, /data-emuhub-fire-tv-exit=\{enhancedFireTvClient \? 'true'/);
  assert.match(outerPlayerSource, /enhancedFireTvClient \? 'bg-black\/90' : 'bg-card\/75 backdrop-blur-sm'/);
  assert.match(outerPlayerSource, /className=\{`h-full w-full border-0/);
  assert.doesNotMatch(outerPlayerSource, /data-emuhub-gameplay-rail/);
  assert.doesNotMatch(outerPlayerSource, /calc\(100% - 80px\)/);
  assert.match(outerPlayerSource, /nativeBridge\.exitGameplay\(gameplayExitPath\)/);
  assert.match(outerPlayerSource, /window\.location\.assign\(gameplayExitPath\)/);
  assert.match(playerSource, /retroAchievementsOverlayDocument = window\.parent\.document/);
  assert.match(
    playerSource,
    /placement: webosTvPerformance\s*\? 'lg-webos'\s*: enhancedFireTvPerformance\s*\? 'fire-tv-pillarbox'\s*: 'game-overlay'/,
  );
});

test('enhanced Fire TV exits recycle the WebView renderer before returning to navigation', () => {
  assert.match(androidActivitySource, /public void exitGameplay\(String destination\)/);
  assert.match(androidActivitySource, /recycleGameplayRenderer\(normalizedPath\)/);
  assert.match(androidActivitySource, /WebViewRenderProcess renderer = currentWebView\.getWebViewRenderProcess\(\)/);
  assert.match(androidActivitySource, /renderer != null && renderer\.terminate\(\)/);
  assert.match(androidActivitySource, /public boolean onRenderProcessGone\(WebView view, RenderProcessGoneDetail detail\)/);
  assert.match(androidActivitySource, /finishRendererRecycle\(view, true\)/);
  assert.match(androidActivitySource, /pendingVoiceLaunchPath = nextPath/);
});

test('Fire TV profile and Achievements open over paused gameplay and Back resumes it', () => {
  assert.match(androidActivitySource, /private WebView companionWebView/);
  assert.match(androidActivitySource, /openProfileDestination\("\/profile\?tab=achievements"\)/);
  assert.match(androidActivitySource, /showGameplayCompanion\(path\)/);
  assert.match(androidActivitySource, /webView\.onPause\(\)/);
  assert.match(androidActivitySource, /if \(companionWebView != null\) \{\s*destroyCompanionWebView\(\);\s*return;/);
  assert.match(androidActivitySource, /webView\.onResume\(\);\s*webView\.requestFocus\(\)/);
});

test('Fire TV wheel videos keep one visible decoder and retry without destructive reloads', () => {
  assert.match(videoPlayerSource, /revealVideo = true/);
  assert.match(videoPlayerSource, /active && revealVideo && loaded && !error && revealGateOpen && firstFrameReady/);
  assert.match(videoPlayerSource, /requestVideoFrameCallback\(\(\) =>/);
  assert.match(videoPlayerSource, /retryPlaybackFromUserInput/);
  assert.match(videoPlayerSource, /const retryDelays = \[700, 1600, 3000\]/);
  assert.match(videoPlayerSource, /src=\{active && mediaSrc \? mediaSrc : undefined\}/);
  assert.doesNotMatch(videoPlayerSource, /key=\{src \|\| 'empty'\}/);
  assert.match(videoPlayerSource, /video\.getAttribute\('src'\)/);
  assert.match(videoPlayerSource, /canvas\.width = 24/);
  assert.match(videoPlayerSource, /blackFrameRecoveryRef\.current >= 1/);
  assert.match(videoPlayerSource, /setDecoderGeneration\(\(generation\) => generation \+ 1\)/);
  assert.match(videoPlayerSource, /samples < 2 \|\| video\.currentTime - firstSampleTime < 0\.18/);
  const inputRetryStart = videoPlayerSource.indexOf('const retryPlaybackFromUserInput');
  const inputRetryEnd = videoPlayerSource.indexOf('const primeWebOsPreview', inputRetryStart);
  const inputRetryBlock = videoPlayerSource.slice(inputRetryStart, inputRetryEnd);
  assert.ok(inputRetryStart >= 0 && inputRetryEnd > inputRetryStart);
  assert.match(inputRetryBlock, /playVideo\(video\)/);
  assert.doesNotMatch(inputRetryBlock, /removeAttribute\('src'\)|video\.load\(\)/);

  assert.match(gameWheelSource, /const runtimeProfile = getClientRuntimeProfile\(\)/);
  assert.match(gameWheelSource, /const fireTvClient = runtimeProfile\.family === 'fire-tv'/);
  assert.doesNotMatch(gameWheelSource, /urgentPreloadVideoUrls|preloadVideos/);
  assert.match(gameWheelSource, /active=\{!!activeVideoSrc && showVideo\}[\s\S]*?revealVideo=\{showVideo\}/);

  assert.match(searchWheelSource, /const fireTvClient = getClientRuntimeProfile\(\)\.family === 'fire-tv'/);
  assert.match(searchWheelSource, /if \(fireTvClient\) return;[\s\S]*?preloadVideos\(urls/);
  assert.match(searchWheelSource, /active=\{!!activeVideoSrc && showVideo\}[\s\S]*?revealVideo=\{showVideo\}/);
});

test('Fire TV wheels constrain logo work, refresh selected art, and preserve Favorites return', () => {
  assert.match(hyperspinWheelSource, /const runtimeProfile = getClientRuntimeProfile\(\)/);
  assert.match(hyperspinWheelSource, /const fireTvPerformance = runtimeProfile\.family === 'fire-tv'/);
  assert.match(hyperspinWheelSource, /const constrainedTvPerformance = fireTvPerformance \|\| webOsPerformance/);
  assert.match(hyperspinWheelSource, /const visibleRangeLimit = webOsPerformance \? 3 : fireTvPerformance \? 4 : VISIBLE_RANGE/);
  assert.match(hyperspinWheelSource, /preloadImages\(urls, constrainedTvPerformance \? 10/);
  assert.match(hyperspinWheelSource, /transition: constrainedTvPerformance/);
  assert.match(hyperspinWheelSource, /willChange: constrainedTvPerformance \? 'auto'/);

  assert.match(systemWheelSource, /void refreshFromRevision\(\);\s*const interval/);
  assert.match(gameWheelSource, /void refreshFromRevision\(\);\s*const interval/);
  assert.match(gameWheelSource, /if \(!wheelCornerArtEnabled\) return ''/);
  assert.match(gameWheelSource, /if \(legacyPerformance \|\| constrainedTvClient\) return \[\]/);
  assert.match(searchWheelSource, /void refreshThemeRevision\(\)/);
  assert.match(searchWheelSource, /if \(!wheelCornerArtEnabled\) return ''/);

  assert.match(searchWheelSource, /const returnSearch = isFavoritesMode \? '\?returnTo=favorites' : ''/);
  assert.match(outerPlayerSource, /get\('returnTo'\) === 'favorites'/);
  assert.match(androidActivitySource, /"favorites"\.equals\(uri\.getQueryParameter\("returnTo"\)\)/);
  assert.match(androidActivitySource, /normalizeGameplayExitDestination\(destination\)/);
});

test('enhanced Fire TV preserves the core video aspect and caps all backing surfaces at 720p', () => {
  assert.match(playerSource, /function applyEnhancedFireTvRuntimeShaderPolicy/);
  assert.match(playerSource, /normalized === 'crt-aperture\.glslp'/);
  assert.match(playerSource, /\? 'crt-zfast\.glslp'/);
  assert.match(playerSource, /function sanitizeEnhancedFireTvPersistedGraphicsSettings/);
  assert.match(playerSource, /function stabilizeEnhancedFireTvShaderCanvasResolution/);
  assert.match(playerSource, /if \(!enhancedFireTvPerformance\) return false/);
  assert.match(playerSource, /gameManager\?\.getVideoDimensions\?\.\('aspect'\)/);
  assert.match(playerSource, /systemId === 'segaMD'\s*&& videoRotation !== 1\s*&& videoRotation !== 3/);
  assert.match(playerSource, /coreAspect = 4 \/ 3/);
  assert.match(playerSource, /const presentationWidth = Math\.max/);
  assert.match(playerSource, /const resolutionScale = Math\.min/);
  assert.match(playerSource, /const maxBackingWidth = 1280/);
  assert.match(playerSource, /const maxBackingHeight = 720/);
  assert.match(playerSource, /canvasParent\.style\.justifyContent = 'center'/);
  assert.match(playerSource, /canvas\.style\.transformOrigin = 'center center'/);
  assert.match(playerSource, /canvas\.dataset\.emuhubEnhancedFireTvCoreAspect/);
  assert.match(playerSource, /canvas\.dataset\.emuhubEnhancedFireTvShaderResolution/);
  assert.match(playerSource, /canvas\.dataset\.emuhubEnhancedFireTvRenderResolution/);
  assert.match(playerSource, /scheduleEnhancedFireTvShaderCanvasResolution\('before-loader'\)/);
  assert.match(playerSource, /scheduleEnhancedFireTvShaderCanvasResolution\('script-load'\)/);
  assert.match(playerSource, /scheduleEnhancedFireTvShaderCanvasResolution\('game-started-event'\)/);
});

test('legacy Fire TV clears persisted shader state without touching controls', () => {
  assert.match(playerSource, /function sanitizeLegacyFireTvPersistedGraphicsSettings/);
  assert.match(playerSource, /delete parsed\.settings\.shader/);
  assert.match(playerSource, /parsed\.settings\.webgl2Enabled = 'disabled'/);
  assert.match(playerSource, /sanitizeLegacyFireTvPersistedGraphicsSettings\('player-bootstrap'\)/);
  const sanitizerStart = playerSource.indexOf('function sanitizeLegacyFireTvPersistedGraphicsSettings');
  const sanitizerEnd = playerSource.indexOf("sanitizeLegacyFireTvPersistedGraphicsSettings('player-bootstrap')", sanitizerStart);
  const sanitizerBlock = playerSource.slice(sanitizerStart, sanitizerEnd);
  assert.doesNotMatch(sanitizerBlock, /controlSettings/);
});

test('legacy Fire TV blocks later runtime shader activation', () => {
  assert.match(playerSource, /function installLegacyFireTvShaderGuard/);
  assert.match(playerSource, /const originalChangeSettingOption = emulator\.changeSettingOption\.bind\(emulator\)/);
  assert.match(playerSource, /optionName === 'shader'/);
  assert.match(playerSource, /for \(const methodName of \['enableShader', 'toggleShader'\]\)/);
  assert.match(playerSource, /!emulator\.changeSettingOption\[guardMarker\]/);
  assert.match(playerSource, /scheduleLegacyFireTvShaderGuard\('game-started-event'\)/);
  assert.match(playerSource, /30000, 45000/);
  assert.match(playerSource, /scheduleLegacyFireTvShaderGuard\('script-load'\)/);
});

test('legacy Fire TV caps the backing canvas at 720p without shrinking presentation', () => {
  assert.match(playerSource, /function stabilizeLegacyFireTvCanvasResolution/);
  assert.match(playerSource, /if \(!legacyFireTvPerformance\) return false/);
  assert.match(playerSource, /const maxBackingWidth = 1280/);
  assert.match(playerSource, /const maxBackingHeight = 720/);
  assert.match(playerSource, /maxBackingWidth \/ \(viewportWidth \* deviceScale\)/);
  assert.match(playerSource, /maxBackingHeight \/ \(viewportHeight \* deviceScale\)/);
  assert.match(playerSource, /canvas\.style\.transform = resolutionScale < 1/);
  assert.match(playerSource, /`scale\(\$\{presentationScale\}\)`/);
  assert.match(playerSource, /scheduleLegacyFireTvCanvasResolution\('before-loader'\)/);
  assert.match(playerSource, /scheduleLegacyFireTvCanvasResolution\('script-load'\)/);
  assert.match(playerSource, /scheduleLegacyFireTvCanvasResolution\('game-started-event'\)/);
});
