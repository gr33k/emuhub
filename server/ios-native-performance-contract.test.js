import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';

const root = resolve(import.meta.dirname, '..');
const playerSource = readFileSync(resolve(root, 'public', 'emulator-player.html'), 'utf8');
const profileSource = readFileSync(resolve(root, 'src', 'lib', 'clientPerformance.ts'), 'utf8');
const outerPlayerSource = readFileSync(resolve(root, 'src', 'pages', 'EmulatorPlayer.tsx'), 'utf8');
const dolphinPlayerSource = readFileSync(resolve(root, 'public', 'dolphin-player.html'), 'utf8');
const iosSourceDir = process.env.EMUHUB_IOS_SOURCE_DIR;
const clientSource = (...segments) => readFileSync(resolve(iosSourceDir, 'EmuHubRemote', ...segments), 'utf8');
const iosGambatteBuildSource = readFileSync(
  resolve(root, 'scripts', 'build-ios-gambatte-core.sh'),
  'utf8',
);
const saveSyncSource = readFileSync(resolve(root, 'server', 'save-sync.js'), 'utf8');

test('the web player retains an explicit native iOS lane', () => {
  assert.match(profileSource, /'ios-native'/);
  assert.match(profileSource, /params\.get\('embeddedClient'\) === 'ios'/);
  assert.match(playerSource, /const iosNativePerformance =/);
});

test('the iOS client uses its authenticated native lane without hosted fallback', { skip: !iosSourceDir }, () => {
  const remoteWebViewSource = clientSource('Sources', 'Features', 'Player', 'RemoteWebView.swift');
  const remoteApiSource = clientSource('Sources', 'Services', 'RemoteAPIClient.swift');
  const playerSessionSource = clientSource('Sources', 'Features', 'Player', 'PlayerSessionView.swift');
  assert.match(remoteWebViewSource, /applicationNameForUserAgent = "EmuHubIOS\//);
  assert.match(remoteApiSource, /"X-EmuHub-Client": "ios-native"/);
  assert.match(remoteApiSource, /path: "\/api\/ios-native\/session"/);
  assert.match(playerSessionSource, /Hosted\/WASM gameplay is disabled on iOS/);
});

test('iOS performance policy is scoped and chooses GPU, thread, and shader paths per core', () => {
  assert.match(playerSource, /IOS_NATIVE_PARALLEL_CORE_SYSTEMS/);
  assert.match(playerSource, /IOS_NATIVE_FAST_SHADER_MAP/);
  assert.match(playerSource, /iosNativeAllowsThreads/);
  assert.match(
    playerSource,
    /queryOverrides\.webgl2Enabled = isDosboxCoreLaunch \? 'disabled' : 'enabled'/,
  );
  assert.match(playerSource, /queryOverrides\.ejs_threads = 'disabled'/);
  assert.match(playerSource, /'gb-dot-matrix-DMG\.glslp': 'gb-palette-dmg\.glslp'/);
  assert.match(outerPlayerSource, /const iosNativeClient = clientPerformanceProfile === 'ios-native'/);
  assert.match(outerPlayerSource, /query\.set\('opt\.rewindEnabled', 'disabled'\)/);
  assert.match(outerPlayerSource, /query\.set\('dreamcastCoreThreadedRendering', '1'\)/);
  assert.match(outerPlayerSource, /query\.set\('dreamcastInternalResolution', '320x240'\)/);
  assert.match(outerPlayerSource, /query\.set\('dolphinMainCpuThread', 'enabled'\)/);
  assert.match(dolphinPlayerSource, /iosNativePerformance \? \{ rewindEnabled: 'disabled' \}/);
});

test('iOS Game Boy uses an isolated fixed-memory core compatible with iOS 15', () => {
  assert.match(playerSource, /launchCore = 'gambatte-ra-ios'/);
  assert.match(playerSource, /iosNativePerformance[\s\S]+systemId === 'gb'[\s\S]+systemId === 'gbc'/);
  assert.match(iosGambatteBuildSource, /CORE_ID="\$\{CORE_ID:-gambatte-ra-ios\}"/);
  assert.match(iosGambatteBuildSource, /ALLOW_MEMORY_GROWTH=0/);
  assert.match(iosGambatteBuildSource, /INITIAL_HEAP='\$INITIAL_HEAP'/);
  assert.match(iosGambatteBuildSource, /LTO=1/);
  assert.doesNotMatch(iosGambatteBuildSource, /-msimd128/);
  assert.match(saveSyncSource, /'gambatte-ra-ios'/);
});

test('native input avoids source-string serialization and button feedback is event-driven', { skip: !iosSourceDir }, () => {
  const remoteWebViewSource = clientSource('Sources', 'Features', 'Player', 'RemoteWebView.swift');
  const controllerSurfaceSource = clientSource('Sources', 'Features', 'Controls', 'PrecisionControllerSurface.swift');
  assert.match(remoteWebViewSource, /callAsyncJavaScript\(/);
  assert.match(remoteWebViewSource, /arguments: \["payload": payload\]/);
  assert.match(remoteWebViewSource, /pendingAxisValues\[stick\] = vector/);
  assert.match(remoteWebViewSource, /flushPendingAxisPayloads/);
  assert.doesNotMatch(controllerSurfaceSource, /targetVisualPressValues/);
  assert.doesNotMatch(controllerSurfaceSource, /visualPressVelocities/);
  assert.doesNotMatch(controllerSurfaceSource, /synchronizeVisualPressTargets/);
});

test('native audio requests a stable Web Audio rate and underrun-resistant buffer', { skip: !iosSourceDir }, () => {
  const appSource = clientSource('Sources', 'App', 'EmuHubRemoteApp.swift');
  assert.match(appSource, /preferredSampleRate = 48_000\.0/);
  assert.match(appSource, /preferredIOBufferDuration = 0\.02/);
  assert.match(appSource, /setPreferredSampleRate\(preferredSampleRate\)/);
  assert.match(appSource, /setPreferredIOBufferDuration\(preferredIOBufferDuration\)/);
});
