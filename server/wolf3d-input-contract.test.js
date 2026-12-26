const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const root = path.resolve(__dirname, '..');
const playerSource = fs.readFileSync(path.join(root, 'public/emulator-player.html'), 'utf8');
const inputModeSource = fs.readFileSync(path.join(root, 'src/lib/playerInputMode.ts'), 'utf8');

test('Wolf3D fresh web sessions preserve the proven native keyboard lane', () => {
  assert.doesNotMatch(inputModeSource, /systemId \|\| ""\)\.trim\(\) === "wolf3d"\) return "retropad"/);
  assert.match(inputModeSource, /return client === "ios"[\s\S]*normalizedSystemId === "plus4"[\s\S]*\?\s*"retropad"\s*:\s*"raw"/);
  assert.match(playerSource, /wolf3d: Object\.freeze\(\{[\s\S]*?keyboardMode: 'direct'/);
});

test('Wolf3D optional keyboard-to-gamepad bridge matches RetroPad logical indices', () => {
  const start = playerSource.indexOf('const WOLF3D_KEYBOARD_BINDINGS = new Map([');
  const end = playerSource.indexOf('\n      ]);', start);
  const block = playerSource.slice(start, end);
  assert.match(block, /\['KeyX', \{ button: 8/);
  assert.match(block, /\['KeyZ', \{ button: 0/);
  assert.match(block, /\['Enter', \{ button: 8/);
  assert.match(block, /\['Space', \{ button: 0/);
  assert.match(block, /\['ShiftLeft', \{ button: 9/);
  assert.match(block, /\['Tab', \{ button: 2/);
  assert.match(block, /\['Escape', \{ button: 3/);
  assert.match(block, /\['ArrowUp', \{ button: 4/);
  assert.match(block, /\['ArrowRight', \{ button: 7/);
});

test('Wolf3D raw keyboard enables game focus without doubling the RetroPad lane', () => {
  const start = playerSource.indexOf('function usesRuntimeGameFocus(targetSystemId)');
  const end = playerSource.indexOf('\n      const DOLPHIN_BROWSER_DISC_MAX_BYTES', start);
  const block = playerSource.slice(start, end);
  assert.match(block, /targetSystemId === 'amiga' \|\| targetSystemId === 'wolf3d'/);
  assert.match(block, /return requestedKeyboardMode === 'raw'/);
});

test('computer input mode selection overrides static lane defaults', () => {
  const retropadStart = playerSource.indexOf('function usesRetropadKeyboardPath(targetSystemId)');
  const directStart = playerSource.indexOf('function usesDirectKeyboardPath(targetSystemId)');
  const parentBridgeStart = playerSource.indexOf('const PARENT_KEYBOARD_BRIDGE_SYSTEMS', directStart);
  const retropadBlock = playerSource.slice(retropadStart, directStart);
  const directBlock = playerSource.slice(directStart, parentBridgeStart);
  assert.match(retropadBlock, /COMPUTER_INPUT_MODE_SYSTEMS\.has\(targetSystemId\)[\s\S]*?requestedKeyboardMode === 'retropad'/);
  assert.match(directBlock, /COMPUTER_INPUT_MODE_SYSTEMS\.has\(targetSystemId\)[\s\S]*?requestedKeyboardMode !== 'retropad'/);
  assert.match(playerSource, /'c64', 'c128', 'vic20'/);
  assert.match(playerSource, /'pc88', 'x1', 'p2000', 'wolf3d'/);

  const strictStart = playerSource.indexOf('if (\n              usesRetropadKeyboardPath(systemId)');
  const strictBlock = playerSource.slice(strictStart, strictStart + 360);
  assert.match(strictBlock, /usesRetropadKeyboardPath\(systemId\)[\s\S]*?STRICT_BRIDGED_KEYBOARD_SYSTEMS/);
  assert.match(playerSource, /wolf3d: Object\.freeze\(\{[\s\S]*?parentKeyboardBridge: true,[\s\S]*?strictParentKeyboardBridge: true/);
});

test('Wolf3D RetroPad taps remain pressed long enough for the core poll', () => {
  const bridgeStart = playerSource.indexOf('function installRetropadKeyboardBridge(systemId)');
  const start = playerSource.indexOf("if (event.type === 'keydown') {", bridgeStart);
  const end = playerSource.indexOf('\n        const releasePressed = () => {', start);
  const block = playerSource.slice(start, end);
  assert.match(block, /systemId === 'dreamcast' \|\| systemId === 'wolf3d'/);
  assert.match(block, /if \(systemId === 'wolf3d'\) return 80/);
  assert.match(block, /window\.setTimeout\(\(\) => \{[\s\S]*?gameManager\.simulateInput\(port, button, binding\.release\)/);
});

test('RetroPad menu guard ignores hidden toolbar descendants but protects visible menus', () => {
  const start = playerSource.indexOf('function isEmulatorMenuActive()');
  const end = playerSource.indexOf('\n      function installRetropadKeyboardBridge', start);
  const block = playerSource.slice(start, end);
  assert.match(block, /node\.getClientRects\(\)\.length === 0/);
  assert.match(block, /while \(current instanceof HTMLElement\)/);
  assert.match(block, /style\.pointerEvents === 'none'/);
  assert.match(block, /Number\.isFinite\(opacity\) && opacity <= 0/);
  assert.doesNotMatch(block, /'\.ejs_volume_parent'/);
});
