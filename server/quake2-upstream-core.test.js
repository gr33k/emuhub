const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const assert = require('node:assert/strict');

const root = path.resolve(__dirname, '..');
const serverSource = fs.readFileSync(path.join(__dirname, 'server.js'), 'utf8');
const playerSource = fs.readFileSync(path.join(root, 'public/emulator-player.html'), 'utf8');
const wrapperSource = fs.readFileSync(path.join(root, 'src/pages/EmulatorPlayer.tsx'), 'utf8');
const controlsSource = fs.readFileSync(path.join(root, 'src/components/player/ControllerSupportPanel.tsx'), 'utf8');
const buildSource = fs.readFileSync(path.join(root, 'scripts/build-vitaquake2-web-cores.sh'), 'utf8');
const inputPatchSource = fs.readFileSync(path.join(root, 'scripts/patches/vitaquake2-emuhub-input.patch'), 'utf8');
const callbackAdapterPatchSource = fs.readFileSync(path.join(root, 'scripts/patches/emulatorjs-retroarch-vitaquake2-callback-adapters.patch'), 'utf8');
const addedInputPatchSource = inputPatchSource
  .split('\n')
  .filter((line) => line.startsWith('+') && !line.startsWith('+++'))
  .join('\n');

const cores = ['vitaquake2', 'vitaquake2-xatrix', 'vitaquake2-rogue', 'vitaquake2-zaero'];

test('Quake II ships the current upstream web-core artifacts', () => {
  for (const core of cores) {
    assert.match(serverSource, new RegExp(`'${core.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}'`));
    assert.ok(fs.existsSync(path.join(root, 'server/extra-cores', core, `${core}_libretro.js`)));
    assert.ok(fs.existsSync(path.join(root, 'server/extra-cores', core, `${core}_libretro.wasm`)));
  }
  assert.match(serverSource, /'vitaquake2',/);
  assert.doesNotMatch(serverSource, /'vitaquake2-xatrix',\s*\n\s*'vitaquake2-rogue'/);
});

test('Quake II uses upstream vitaquakeii option keys and enables CD audio', () => {
  assert.doesNotMatch(playerSource, /vitequakeii_/);
  assert.doesNotMatch(serverSource, /['"]vitequakeii_/);
  assert.match(playerSource, /vitaquakeii_cdaudio_enabled:\s*'enabled'/);
  assert.match(serverSource, /vitaquakeii_cdaudio_enabled = "enabled"/);
});

test('Quake II bundles OGG music without the video tree and exposes native controls', () => {
  assert.match(serverSource, /music\\\/\(\?:track\)\?\(\\d\{2\}\)\\\.ogg/);
  assert.match(serverSource, /quake2-launch-v14-ogg-cd-audio/);
  assert.match(wrapperSource, /v415-quake2-aspect-correct-canvas/);
  assert.match(controlsSource, /const QUAKE2_KEYBOARD_ROWS = \[/);
  assert.match(controlsSource, /keyboardGame === "quake2"/);
  assert.match(controlsSource, /Left click/);
  assert.match(controlsSource, /aria-label="Quake II display aspect"/);
  assert.match(wrapperSource, /containerRef\.current[\s\S]*?navigationUI: 'hide'/);
  assert.match(playerSource, /quake2Aspect === 'widescreen' \? '1280x720' : '800x600'/);
});

test('Quake II selects the native device for each input mode and captures mouse focus', () => {
  assert.match(playerSource, /function armQuake2GameManagerInputPatch\(\)/);
  assert.match(playerSource, /requestedKeyboardMode === 'retropad' \? '1' : '3'/);
  assert.match(playerSource, /input_libretro_device_p1 = "\$\{device\}"/);
  assert.match(playerSource, /function forceQuake2RuntimeControllerDevice\(reason = ''\)/);
  assert.match(playerSource, /moduleRef\?\._ejs_set_controller_port_device/);
  assert.match(playerSource, /setControllerDevice\(0, device\)/);
  assert.match(playerSource, /quake2RuntimeControllerDeviceConfirmed/);
  assert.match(playerSource, /scheduleQuake2RuntimeControllerDevice\('game-start'\)/);
  assert.match(playerSource, /systemId === 'quake2'[\s\S]*?requestNativePointerLock\(canvas\)/);
  assert.match(playerSource, /lockRequest\.catch\(\(\) => \{[\s\S]*?notifyPointerLockState\(false\)/);
  assert.match(playerSource, /const isQuake2RawPointerLock = systemId === 'quake2' && requestedKeyboardMode !== 'retropad'/);
  assert.match(playerSource, /event\.key !== 'Escape'[\s\S]*?document\.exitPointerLock/);
  assert.match(playerSource, /dispatchQuake2EscapeMenuPulse[\s\S]*?canvas\.dispatchEvent\(buildEvent\('keydown'\)\)/);
  assert.match(playerSource, /wasLocked && !quake2EscapePending && document\.hasFocus\(\)/);
  assert.match(playerSource, /systemId === 'quake2'[\s\S]*?return KEYBOARD_PASSTHROUGH_CONTROLS/);
  assert.doesNotMatch(playerSource, /installQuake2MappedInputBridge/);
  assert.match(playerSource, /const shouldManageDirectKeyboardAtRuntime = systemId !== 'wolf3d'/);
  assert.match(playerSource, /scheduleDirectKeyboardMode\('game-start'\)/);
  assert.match(playerSource, /gameManager\.setKeyboardEnabled\?\.\(keyboardMode === 'enabled'\)/);
  assert.match(playerSource, /forceDirectKeyboardMode\('pointerdown'\)/);
  assert.match(controlsSource, /keyboardGame = inputMode === "raw" && \(systemId === "quake" \|\| systemId === "quake2"\)/);
  assert.match(wrapperSource, /RAW_KEYBOARD_FORWARD_SYSTEMS[\s\S]*?'quake2'/);
  assert.match(playerSource, /\['quake', 'quake2', 'x1', 'msx', 'msx2'\]/);
  assert.match(playerSource, /const skipUnusedQuake2ShaderCatalog = systemId === 'quake2' && !runtimeShader/);
  assert.match(playerSource, /function stabilizeQuake2CanvasLayout\(reason = ''\)/);
  assert.match(playerSource, /const aspectRatio = widescreen \? \(16 \/ 9\) : \(4 \/ 3\)/);
  assert.match(playerSource, /Math\.min\(availableWidth, availableHeight \* aspectRatio\)/);
  assert.match(playerSource, /canvas\.style\.setProperty\('width', widthValue, 'important'\)/);
  assert.match(playerSource, /stabilizeQuake2CanvasLayout\('ready'\)/);
  assert.match(playerSource, /stabilizeQuake2CanvasLayout\('game-start'\)/);
});

test('Quake II build stays isolated from shared RetroArch symbols', () => {
  assert.match(buildSource, /-Dgl_clear=vq2_gl_clear/);
  assert.match(buildSource, /-Dgl_finish=vq2_gl_finish/);
  assert.match(buildSource, /-Drglgen_symbol_map=vq2_rglgen_symbol_map/);
  assert.match(buildSource, /INITIAL_HEAP=268435456/);
  assert.match(buildSource, /vitaquake2-emuhub-input\.patch/);
  assert.match(buildSource, /emulatorjs-retroarch-vitaquake2-callback-adapters\.patch/);
  assert.match(buildSource, /EMULATE_FUNCTION_POINTER_CASTS=1/);
  assert.match(callbackAdapterPatchSource, /EMULATE_FUNCTION_POINTER_CASTS/);
  assert.match(inputPatchSource, /emuhub_keyboard_joypad_fallback/);
  assert.match(inputPatchSource, /RETRO_DEVICE_ID_JOYPAD_R2/);
  assert.match(addedInputPatchSource, /infantry_die\s*\(self, inflictor, attacker, damage, point\)/);
  assert.doesNotMatch(addedInputPatchSource, /infantry_die\s*\(self, inflictor, attacker, damage\);/);
  for (const core of cores) {
    assert.match(serverSource, new RegExp(`BUNDLED_FIRST_EXTRA_CORES[\\s\\S]*?'${core.replace(/[.*+?^${}()|[\\]\\\\]/g, '\\\\$&')}'`));
  }
});
