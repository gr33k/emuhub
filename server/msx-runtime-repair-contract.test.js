const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const serverPath = path.join(__dirname, 'server.js');
const serverSource = fs.readFileSync(serverPath, 'utf8');
const playerPath = path.join(__dirname, '..', 'public', 'emulator-player.html');
const playerSource = fs.readFileSync(playerPath, 'utf8');
const helperStart = serverSource.indexOf('function patchEmulatorJsMsxLaunchPathMinified');
const helperEnd = serverSource.indexOf('\nfunction patchEmulatorJsDiskMenuStartupGuardMinified', helperStart);
const runtime = {};

assert.notEqual(helperStart, -1, 'MSX runtime repair helper is missing');
assert.notEqual(helperEnd, -1, 'MSX runtime repair helper boundary is missing');

vm.runInNewContext(
  `${serverSource.slice(helperStart, helperEnd)}\nthis.patchMsxRuntime = patchEmulatorJsMsxLaunchPathMinified;`,
  runtime,
  { filename: 'msx-runtime-repair.js' },
);

test('MSX cartridge selection survives the current versioned PC-88 selector shape', () => {
  const pc88Marker = '/*__EMUHUB_PC88_RA_CORE_LAUNCH_FINAL_V5__*/';
  const currentRuntimeShape = [
    'prefix,(("cap32"===this.getCore())||/\\.(?:cue|gdi)$/i.test(String(this.fileName||"")))',
    '||(null!==i?t("iso")&&(this.fileName=i):t("cue")&&(this.fileName=a));',
    pc88Marker,
    '(()=>{const r=o.find((t=>/\\.m3u$/i.test(t)));r&&(this.fileName=r)})(),e()}suffix',
  ].join('');

  const repaired = runtime.patchMsxRuntime(currentRuntimeShape);

  assert.equal(repaired.changed, true);
  assert.match(repaired.content, /__EMUHUB_MSX_CART_LAUNCH_FINAL_V2__/);
  assert.match(repaired.content, /\["bluemsx","bluemsx-ra-casual","fmsx"\]/);
  assert.match(repaired.content, /\\\.\(rom\|mx1\|mx2\|ri\|dsk\|fdi\|cas\|col\|sg\|sc\|sf\)/);
  assert.ok(repaired.content.indexOf('__EMUHUB_MSX_CART_LAUNCH_FINAL_V2__') < repaired.content.indexOf(pc88Marker));

  const secondPass = runtime.patchMsxRuntime(repaired.content);
  assert.equal(secondPass.changed, false);
  assert.equal(secondPass.content, repaired.content);
});

test('MSX runtime repair remains fail-closed when no known selector anchor exists', () => {
  const untouched = runtime.patchMsxRuntime('unrelated-runtime-content');

  assert.equal(untouched.changed, false);
  assert.equal(untouched.content, 'unrelated-runtime-content');
});

test('MSX startup config is armed before EmulatorJS constructs GameManager', () => {
  const armCall = playerSource.indexOf('armMsxGameManagerRetroArchPatch();');
  const loaderAppend = playerSource.indexOf("script.src = loaderUrl;");

  assert.notEqual(armCall, -1, 'MSX GameManager startup hook is not armed');
  assert.notEqual(loaderAppend, -1, 'EmulatorJS loader insertion is missing');
  assert.ok(armCall < loaderAppend, 'MSX startup hook must be armed before EmulatorJS loader insertion');
  assert.match(playerSource, /function armMsxGameManagerRetroArchPatch\(\)/);
  assert.match(playerSource, /system_directory = "\/home\/web_user\/retroarch\/userdata\/system"/);
  assert.match(playerSource, /input_libretro_device_p1 = "3"/);
  assert.match(playerSource, /input_libretro_device_p2 = "1"/);
  assert.match(
    playerSource,
    /appendOrReplaceRetroArchConfigLines\(baseConfig, MSX_RETROARCH_STARTUP_LINES\)/,
  );
});

test('MSX Gamepad keys go to the advertised buttons without synthetic Shift remapping', () => {
  const mapStart = playerSource.indexOf('const MSX_RETROPAD_KEYBOARD_BINDINGS = new Map([');
  const mapEnd = playerSource.indexOf(']);', mapStart);
  assert.notEqual(mapStart, -1);
  assert.notEqual(mapEnd, -1);
  const keyRuntime = {};
  vm.runInNewContext(`${playerSource.slice(mapStart, mapEnd + 3)}\nthis.bindings = MSX_RETROPAD_KEYBOARD_BINDINGS;`, keyRuntime);
  assert.equal(keyRuntime.bindings.get('KeyX'), 0);
  assert.equal(keyRuntime.bindings.get('KeyZ'), 8);
  assert.equal(keyRuntime.bindings.get('ArrowLeft'), 6);
  assert.equal(keyRuntime.bindings.get('ArrowRight'), 7);

  const pathStart = playerSource.indexOf('if (usesRetropadKeyboardPath(systemId) || usesDirectKeyboardPath(systemId))');
  const pathEnd = playerSource.indexOf('const existingReady = window.EJS_ready;', pathStart);
  const keyboardPath = playerSource.slice(pathStart, pathEnd);
  assert.ok(pathStart >= 0 && pathEnd > pathStart);
  assert.match(keyboardPath, /installRetropadKeyboardBridge\(systemId\)/);
  assert.doesNotMatch(keyboardPath, /installMsxRetropadKeyRemap\(/);
});
