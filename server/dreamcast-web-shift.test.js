const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const player = fs.readFileSync(path.join(__dirname, '..', 'public', 'emulator-player.html'), 'utf8');
const dreamcastPlayer = fs.readFileSync(path.join(__dirname, '..', 'public', 'dreamcast-player.html'), 'utf8');

test('Web Dreamcast does not bind Shift as Select in EmulatorJS controls', () => {
  assert.match(player, /const DREAMCAST_PLAYER_0_CONTROLS = \{\s*\.\.\.PLAYER_0_CONTROLS,/);
  assert.match(player, /const DREAMCAST_WEB_CONTROLS = \{[\s\S]{0,180}2: \{ 'value': '', 'value2': 'SELECT' \}/);
  assert.match(player, /systemId === 'dreamcast'\) \{\s*return clientCoreLane === 'web' \? DREAMCAST_WEB_CONTROLS : DREAMCAST_CONTROLS;/);
});

test('Dreamcast keyboard bridge filters Shift on Web but preserves native bindings', () => {
  assert.match(player, /const DREAMCAST_KEYBOARD_BINDINGS = new Map\(\[[\s\S]{0,1000}\['ShiftLeft', \{ button: 8/);
  const guard = player.match(/if \((clientCoreLane === 'web' && \(event.code === 'ShiftLeft' \|\| event.code === 'ShiftRight' \|\| event.key === 'Shift'\))\) return null;\s*return DREAMCAST_KEYBOARD_BINDINGS/);
  assert.ok(guard, 'the Web-only bridge guard must run before the inherited binding');
  const suppress = new Function('clientCoreLane', 'event', `return ${guard[1]};`);
  assert.equal(suppress('web', { code: 'ShiftLeft', key: 'Shift' }), true);
  assert.equal(suppress('web', { code: 'ShiftRight', key: 'Shift' }), true);
  assert.equal(suppress('web', { code: 'KeyZ', key: 'z' }), false);
  assert.equal(suppress('desktop-windows', { code: 'ShiftLeft', key: 'Shift' }), false);
});

test('dedicated Dreamcast player omits Shift in the displayed and active controls', () => {
  const controls = dreamcastPlayer.split('const DREAMCAST_PLAYER_0_CONTROLS = {')[1].split('const DREAMCAST_CONTROLS = {')[0];
  const bridge = dreamcastPlayer.split('const DREAMCAST_KEYBOARD_BINDINGS = new Map([')[1].split('const PCECD_KEYBOARD_BINDINGS')[0];
  const shim = dreamcastPlayer.split('function installDreamcastKeyboardGamepadShim() {')[1].split('function installPcecdKeyboardGamepadShim()')[0];
  assert.match(controls, /2:\s*\{ 'value': '',\s*'value2': 'SELECT' \}/);
  assert.doesNotMatch(bridge, /ShiftLeft|ShiftRight/);
  assert.doesNotMatch(shim, /ShiftLeft|ShiftRight/);
  assert.match(dreamcastPlayer, /else if \(systemId === 'dreamcast'\) \{[\s\S]{0,400}input_player1_select = "nul"/);
});

test('saved Dreamcast default migrates without changing custom controls or other systems', () => {
  const source = dreamcastPlayer.match(/function migrateDreamcastShiftSelect\(coreId\) \{[\s\S]*?\n      \}/)?.[0];
  assert.ok(source);
  assert.match(dreamcastPlayer, /migrateDreamcastShiftSelect\(window.EJS_core\)/);
  const saved = new Map();
  const storage = { get length() { return saved.size; }, key: index => [...saved.keys()][index], getItem: key => saved.get(key), setItem: (key, value) => saved.set(key, value) };
  const key = 'ejs-1-flycast-Namco Museum-settings';
  const custom = { controlSettings: { 0: { 2: { value: 'shift', value2: 'SELECT' }, 3: { value: 'space', value2: 'START' } } }, settings: { shader: 'crt' } };
  saved.set(key, JSON.stringify(custom));
  const run = new Function('window', 'systemId', `${source}; return migrateDreamcastShiftSelect;`);
  run({ localStorage: storage }, 'dreamcast')('flycast');
  assert.equal(JSON.parse(saved.get(key)).controlSettings[0][2].value, '');
  assert.equal(JSON.parse(saved.get(key)).controlSettings[0][3].value, 'space');
  assert.equal(JSON.parse(saved.get(key)).settings.shader, 'crt');
  const untouched = JSON.stringify({ controlSettings: { 0: { 2: { value: 'tab', value2: 'SELECT' } } } });
  saved.set(key, untouched);
  run({ localStorage: storage }, 'dreamcast')('flycast');
  assert.equal(saved.get(key), untouched);
  saved.set(key, JSON.stringify(custom));
  run({ localStorage: storage }, 'snes')('flycast');
  assert.equal(JSON.parse(saved.get(key)).controlSettings[0][2].value, 'shift');
});
