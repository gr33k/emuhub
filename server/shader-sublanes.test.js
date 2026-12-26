import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';

const root = resolve(import.meta.dirname, '..');
const playerSource = readFileSync(resolve(root, 'public', 'emulator-player.html'), 'utf8');
const wrapperSource = readFileSync(resolve(root, 'src', 'pages', 'EmulatorPlayer.tsx'), 'utf8');
const preferenceSource = readFileSync(resolve(root, 'src', 'lib', 'runtimeShaders.ts'), 'utf8');
const curatedNames = JSON.parse(
  readFileSync(resolve(root, 'src', 'config', 'curated-runtime-shader-names.json'), 'utf8'),
).shaderNames;

const shaderLaneSystems = ['arduboy', 'lowresnx', 'tamagotchi', 'tic80', 'vb'];

function laneBlock(systemId) {
  const start = playerSource.indexOf(`        ${systemId}: Object.freeze({`);
  assert.notEqual(start, -1, `missing ${systemId} lane`);
  const end = playerSource.indexOf('\n        }),', start);
  assert.notEqual(end, -1, `unterminated ${systemId} lane`);
  return playerSource.slice(start, end);
}

test('fragile shader behavior is explicitly scoped to the requested launch sublanes', () => {
  for (const systemId of shaderLaneSystems) {
    const block = laneBlock(systemId);
    assert.match(block, /completeRuntimeShaderCatalog: true/);
    assert.match(block, /quietRuntimeShaderStartup: true/);
    assert.match(block, /runtimeRetroArchShaderKeeper: true/);
  }
});

test('Arcade stays on the shared known-good shader path without fragile launch mutations', () => {
  const block = laneBlock('arcade');
  assert.match(block, /coreIds: \['mame2003_plus', 'mame2003', 'mame2000', 'fbneo'/);
  assert.doesNotMatch(block, /shaderAliasStartup: true/);
  assert.doesNotMatch(block, /preseedStartupShaderFiles: true/);
  assert.doesNotMatch(block, /forceShaderWebgl2: true/);
  assert.doesNotMatch(block, /runtimeShaderAliasWrite: true/);
  assert.doesNotMatch(block, /runtimeRetroArchShaderKeeper: true/);
  assert.doesNotMatch(block, /runtimeShaderRetoggle: true/);
  assert.doesNotMatch(block, /quietRuntimeShaderStartup: true/);
  assert.doesNotMatch(block, /startupRetroArchShaderConfig: true/);
  assert.doesNotMatch(block, /frontendShaderFallback: true/);
  assert.doesNotMatch(block, /disableThreadsForShader: true/);
  assert.doesNotMatch(block, /deferRuntimeShaderUntilGameStart: true/);
});

test('Arcade reconciles a missing first-boot shader only after gameplay starts', () => {
  const start = playerSource.indexOf('function scheduleArcadeFirstBootShader(');
  const end = playerSource.indexOf('\n      function ', start + 1);
  assert.ok(start >= 0 && end > start);
  const repair = playerSource.slice(start, end);
  assert.match(playerSource, /systemId === 'arcade' && postBootRuntimeShader && !deferRuntimeShaderUntilGameStart/);
  assert.match(playerSource, /scheduleArcadeFirstBootShader\(postBootRuntimeShader\)/);
  assert.match(repair, /hasPlayerRuntimeShaderSelection\(\)/);
  assert.match(repair, /emulator\?\.gameManager/);
  assert.match(repair, /stat\('\/shader\/shader\.glslp'\)/);
  assert.match(repair, /installBinarySafeRuntimeShaderWriter\('arcade-first-boot'\)/);
  assert.doesNotMatch(repair, /reload|reset|changeSettingOption|fetch\(/i);
});

test('Nintendo DS uses its configured real LCD shader on normal and threaded melonDS', () => {
  const block = laneBlock('nds');
  const fallbackStart = playerSource.indexOf('const FRONTEND_SHADER_FALLBACK_SYSTEMS = new Set([');
  const fallbackEnd = playerSource.indexOf('\n      ]);', fallbackStart);
  const fallbackBlock = playerSource.slice(fallbackStart, fallbackEnd);
  assert.match(block, /coreIds: \['nds', 'melonds', 'desmume', 'desmume2015'\]/);
  assert.match(block, /preseedPersistedShaderSettings: true/);
  assert.doesNotMatch(block, /frontendShaderFallback: true/);
  assert.doesNotMatch(fallbackBlock, /'nds'/);
  assert.match(playerSource, /const SHADER_WEBGL2_SYSTEMS = new Set\(\[[\s\S]*?'nds'/);
});

test('PSP uses its configured real LCD shader instead of the retired CSS fallback', () => {
  const block = laneBlock('psp');
  const fallbackStart = playerSource.indexOf('const FRONTEND_SHADER_FALLBACK_SYSTEMS = new Set([');
  const fallbackEnd = playerSource.indexOf('\n      ]);', fallbackStart);
  const fallbackBlock = playerSource.slice(fallbackStart, fallbackEnd);
  assert.match(block, /coreIds: \['psp', 'ppsspp'\]/);
  assert.doesNotMatch(block, /frontendShaderFallback: true/);
  assert.doesNotMatch(fallbackBlock, /'psp'/);
  assert.match(playerSource, /const SHADER_WEBGL2_SYSTEMS = new Set\(\[[\s\S]*?'psp'/);
  assert.match(playerSource, /ppsspp_internal_resolution: '480x272'/);
  assert.match(playerSource, /if \(systemId === 'psp'\) \{\s*window\.EJS_defaultOptions = \{\s*\.\.\.PSP_PERFORMANCE_OPTIONS,\s*\.\.\.\(window\.EJS_defaultOptions \|\| \{\}\),/);
});

test('FinalBurn gets an isolated real-shader and six-button input sublane', () => {
  const fbneoBlock = laneBlock('fbneo');
  assert.match(fbneoBlock, /FINALBURN_ARCADE_LANE_POLICY/);
  assert.match(playerSource, /const FINALBURN_ARCADE_LANE_POLICY = Object\.freeze\(\{/);
  assert.match(playerSource, /arcadeSixButtonMapping: true/);
  assert.match(playerSource, /runtimeRetroArchShaderKeeper: true/);
  assert.match(playerSource, /completeRuntimeShaderCatalog: true/);
  assert.match(playerSource, /quietRuntimeShaderStartup: true/);
  assert.match(playerSource, /fbneo: FINALBURN_ARCADE_LANE_POLICY/);
  assert.match(playerSource, /fbalpha2012_cps2: FINALBURN_ARCADE_LANE_POLICY/);
  assert.match(playerSource, /const FINALBURN_KEYBOARD_BINDINGS = new Map\(\[/);
  assert.match(playerSource, /window\.__emuhubLaunchLaneContract\?\.policy\?\.arcadeSixButtonMapping/);
  assert.match(playerSource, /getDefaultControlsForSystem\(systemId, launchCore\)/);
});

test('CPS2 shader catalog hydration does not rebuild its open settings menu', () => {
  const start = playerSource.indexOf('function installLazyCompleteRuntimeShaderCatalog(');
  const end = playerSource.indexOf("window.addEventListener('load'", start);
  assert.ok(start >= 0 && end > start);
  const hydration = playerSource.slice(start, end);
  assert.match(hydration, /launchCore === 'fbalpha2012_cps2'/);
  assert.match(hydration, /scheduleCompletedRuntimeShaderSettingsMenuRefresh\('cps2-catalog'\);\s*return;/);
});

test('configured shader lanes receive quiet config before GameManager starts', () => {
  const quietConfigStart = playerSource.indexOf('const QUIET_RETROARCH_CONFIG_LINES');
  const quietConfigEnd = playerSource.indexOf('const SCUMMVM_RETROARCH_INPUT_CONFIG', quietConfigStart);
  assert.notEqual(quietConfigStart, -1);
  assert.notEqual(quietConfigEnd, -1);
  const quietConfigBlock = playerSource.slice(quietConfigStart, quietConfigEnd);
  assert.match(playerSource, /window\.__emuhubQuietRuntimeShaderStartup = !!launchLane\.policy\?\.quietRuntimeShaderStartup/);
  assert.match(playerSource, /installWolf3dGameManagerRetroArchPatch\('constructor-assignment'\)/);
  assert.match(playerSource, /\.\.\.QUIET_RETROARCH_CONFIG_LINES/);
  assert.match(quietConfigBlock, /'video_font_enable = "false"'/);
  assert.doesNotMatch(quietConfigBlock, /video_shader_enable\s*=\s*"false"/);
});

test('fragile startup requirements stay isolated by launch lane', () => {
  assert.match(laneBlock('lowresnx'), /forceShaderWebgl2: true/);
  assert.doesNotMatch(laneBlock('arduboy'), /deferRuntimeShaderUntilGameStart: true/);
  assert.match(laneBlock('tamagotchi'), /deferRuntimeShaderUntilGameStart: true/);
  assert.match(laneBlock('tic80'), /deferRuntimeShaderUntilGameStart: true/);
  assert.doesNotMatch(laneBlock('vb'), /deferRuntimeShaderUntilGameStart: true/);
  assert.match(playerSource, /delete startupOptions\.shader/);
  assert.match(playerSource, /sanitizeDeferredRuntimeShaderSettings/);
  assert.match(playerSource, /game-start-deferred/);
  assert.match(wrapperSource, /systemId === 'lowresnx'/);
  assert.match(wrapperSource, /query\.set\('opt\.webgl2Enabled', 'enabled'\)/);
});

test('complete custom catalog stays off the launch path and loads from Settings', () => {
  assert.match(playerSource, /else if \(launchLane\.policy\?\.completeRuntimeShaderCatalog\)/);
  assert.match(playerSource, /recordShaderDiag\('shader-catalog-lazy-ready'/);
  assert.match(playerSource, /function installLazyCompleteRuntimeShaderCatalog\(runtimeRevision = ''\)/);
  assert.match(playerSource, /document\.addEventListener\('pointerdown', \(event\) => hydrateCatalog\(event\.target\), true\)/);
  assert.match(playerSource, /preserveRuntimeShaderCatalog\('settings-open-complete-load'\)/);
  assert.doesNotMatch(playerSource, /scheduleCompletedRuntimeShaderSettingsMenuRefresh\('background-complete-load'\)/);
});

test('selected real shader preserves the complete known-good startup registry', () => {
  assert.match(playerSource, /\/emulatorjs\/src\/startup-shader\.js\?\$\{shaderParams\.toString\(\)\}/);
  assert.match(playerSource, /'shaders\.js': startupShaderAsset/);
  assert.match(playerSource, /startupShaderAsset = revisionedRuntimeAsset\('shaders\.js', true\)/);
});

test('threaded cores preserve their threaded binary and defer real shaders until game start', () => {
  for (const systemId of ['dos', 'c64', 'c128', 'pet', 'plus4']) {
    assert.doesNotMatch(laneBlock(systemId), /disableThreadsForShader: true/);
  }
  assert.doesNotMatch(playerSource, /\|\| \(!!runtimeShader && isThreadedSystem\)/);
  assert.match(playerSource, /THREAD_SHADER_BOOTSTRAP_ISOLATION_SYSTEMS/);
  assert.match(playerSource, /isolateThreadedShaderBootstrap/);
  assert.match(playerSource, /runtimeShader = ''/);
  assert.match(playerSource, /shaderCatalogTarget = ''/);
  assert.match(playerSource, /delete startupOptions\.shader/);
  assert.match(playerSource, /phase === 'game-start'/);
  assert.match(playerSource, /deferRuntimeShaderUntilGameStart && postBootRuntimeShader/);
  assert.match(playerSource, /shaderCatalogTarget && !deferRuntimeShaderUntilGameStart/);
  assert.match(playerSource, /loadRuntimeShaderCatalog\(runtimeRevision\)/);
  assert.match(playerSource, /game-start-deferred-load/);
  assert.match(playerSource, /const useViceAutostartWarp = isThreadedSystem/);
  assert.match(playerSource, /vice_autostart: useViceAutostartWarp \? 'warp' : 'enabled'/);
  assert.match(playerSource, /vice_autoloadwarp: useViceAutostartWarp \? 'enabled' : 'disabled'/);
  assert.match(playerSource, /vice_warp_boost: useViceAutostartWarp \? 'enabled' : 'disabled'/);
});

test('public player route forwards an explicit shader override', () => {
  assert.match(wrapperSource, /key !== 'shader'/);
});

test('player wrapper never observes the emulator DOM subtree during core boot', () => {
  assert.doesNotMatch(wrapperSource, /observer\.observe\(frameDocument\.body, \{ childList: true, subtree: true \}\)/);
  assert.match(wrapperSource, /data\.type === "game-started"[\s\S]{0,120}installPlayerToolbarExtensions\(\)/);
});

test('Quake II never blocks boot on a shader catalog that its visible lane cannot apply', () => {
  assert.match(playerSource, /const skipUnusedQuake2ShaderCatalog = systemId === 'quake2' && !runtimeShader/);
  assert.match(playerSource, /let shaderCatalogTarget = skipUnusedQuake2ShaderCatalog[\s\S]{0,100}\? ''/);
});

test('DOS startup reuses its launch metadata response and skips a redundant BIOS bundle HEAD', () => {
  assert.match(playerSource, /earlyDosLaunchPreflight\?\.normalizedUrl === window\.EJS_gameUrl/);
  assert.match(playerSource, /Skipping redundant DOS support-bundle HEAD/);
  assert.match(playerSource, /shouldRunLaunchPreflight && systemId !== 'dos'/);
});

test('admin and user shader preferences share one real runtime catalog', () => {
  assert.match(preferenceSource, /getRuntimeShaderPresets\(\)/);
  assert.match(preferenceSource, /preset\.id !== "none"/);
  assert.match(preferenceSource, /getRuntimeShaderPresetValue\(preset\)/);
});

test('configured shaders remain startup defaults while the player can change or disable them', () => {
  assert.match(playerSource, /respectPersistedShaderSelection: config\?\.respectPersistedShaderSelection !== false/);
  assert.match(playerSource, /window\.__emuhubPlayerShaderOverride = selectedShader/);
  const source = playerSource.slice(playerSource.indexOf('function installPlayerShaderSelectionObserver('),
    playerSource.indexOf('function schedulePlayerShaderSelectionObserver('));
  const install = Function('window', 'legacyFireTvPerformance', 'systemId', 'notePlayerRuntimeShaderSelection',
    source + '\nreturn installPlayerShaderSelectionObserver()');
  for (const system of ['gba', 'msx', 'msx2']) {
    const choices = [];
    const emulator = { changeSettingOption() {}, menuOptionChanged() {} };
    const host = { EJS_emulator: emulator, __emuhubGameStarted: true };
    assert.equal(install(host, false, system, choice => choices.push(choice)), true);
    emulator.changeSettingOption('shader', 'gba-color.glslp');
    emulator.menuOptionChanged('shader', 'disabled');
    host.__emuhubManagedShaderMutation = true;
    emulator.changeSettingOption('shader', 'automatic');
    assert.deepEqual(choices, system === 'gba' ? ['gba-color.glslp', 'disabled'] : ['gba-color.glslp']);
  }
  assert.match(playerSource, /window\.__emuhubRuntimeShaderKeeperEnabled = false/);
  assert.match(playerSource, /window\.__emuhubRuntimeShaderRetoggleEnabled = false/);
  assert.match(playerSource, /if \(hasPlayerRuntimeShaderSelection\(\)\) return false/);
  assert.match(playerSource, /withManagedRuntimeShaderMutation\(\(\) => \{/);
  assert.match(playerSource, /const disableShaderFromPersisted = !explicitShaderParam/);
  assert.match(playerSource, /\? \(requestedRuntimeShader \|\| runtimeShader \|\| effectiveLaunchLaneForcedRuntimeShader\)/);
});

test('every curated custom shader remains visible in the native player menu', () => {
  const hiddenStart = playerSource.indexOf('const HIDDEN_RUNTIME_SHADER_MENU_IDS = new Set([');
  const hiddenEnd = playerSource.indexOf('\n      ]);', hiddenStart);
  const hiddenBlock = playerSource.slice(hiddenStart, hiddenEnd);
  for (const shaderName of curatedNames) {
    assert.equal(hiddenBlock.includes(`'${shaderName}'`), false, `${shaderName} must not be hidden`);
  }
});
