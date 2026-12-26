const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const publicDir = path.join(__dirname, '..', 'public');
const source = fs.readFileSync(path.join(publicDir, 'windows-gamepad-bridge.js'), 'utf8');

function harness({ lane = 'desktop-windows', pads = [] } = {}) {
  const timers = [];
  const listeners = new Map();
  const originalGetGamepads = () => pads;
  const navigator = { getGamepads: originalGetGamepads };
  const window = {
    EJS_emulator: null,
    setInterval(callback, delay) { timers.push({ callback, delay }); },
    setTimeout(callback) { callback(); },
    addEventListener(name, callback) { listeners.set(name, callback); },
  };
  const sandbox = {
    URLSearchParams,
    location: { search: `?clientCoreLane=${lane}` },
    navigator,
    window,
    Event: class Event { constructor(type) { this.type = type; } },
    console: { log() {}, warn() {} },
  };
  vm.runInNewContext(source, sandbox);
  return { navigator, window, timers, listeners, pads, originalGetGamepads };
}

function rawSn30() {
  const buttons = Array.from({ length: 16 }, () => ({ pressed: false, value: 0 }));
  buttons[1] = { pressed: true, value: 1 }; // Physical B.
  buttons[2] = { pressed: true, value: 1 }; // Home.
  const axes = Array(10).fill(0);
  axes[9] = 0.14; // Measured hat Down.
  return {
    id: 'Bluetooth Wireless Controller (Vendor: 2dc8 Product: 6101)',
    index: 1,
    connected: true,
    mapping: '',
    buttons,
    axes,
  };
}

test('dedicated Windows pages normalize SN30 and filter zero-button devices', () => {
  const sn30 = rawSn30();
  const h = harness({ pads: [{ id: 'UPS', index: 0, connected: true, buttons: [], axes: Array(5) }, sn30] });
  const pads = h.navigator.getGamepads();
  assert.equal(pads.length, 1);
  assert.equal(pads[0].index, 0);
  assert.equal(pads[0].mapping, 'standard');
  assert.equal(pads[0].buttons.length, 17);
  assert.equal(pads[0].buttons[0].pressed, true);
  assert.equal(pads[0].buttons[13].pressed, true);
  assert.equal(pads[0].buttons[16].pressed, true);
  assert.equal(h.timers[0].delay, 750);
});

test('dedicated Windows pages assign a late controller to Player 1', () => {
  const h = harness();
  const events = [];
  const select = {
    value: 'notconnected',
    options: [{ value: 'notconnected' }, { value: `${rawSn30().id}_0` }],
    dispatchEvent(event) { events.push(event.type); },
  };
  h.window.EJS_emulator = { controlMenu: { querySelector: () => select } };
  h.timers[0].callback();
  assert.equal(select.value, 'notconnected');
  h.pads.push(rawSn30());
  h.listeners.get('gamepadconnected')();
  assert.equal(select.value, `${rawSn30().id}_0`);
  assert.deepEqual(events, ['change']);
  h.timers[0].callback();
  assert.deepEqual(events, ['change']);
});

test('other client lanes leave the Gamepad API and timers untouched', () => {
  const h = harness({ lane: 'web', pads: [rawSn30()] });
  assert.equal(h.navigator.getGamepads, h.originalGetGamepads);
  assert.equal(h.timers.length, 0);
  assert.equal(h.listeners.size, 0);
});

test('all seven hosted Windows dedicated pages load the bridge before their body player code', () => {
  for (const system of ['pcecd', 'dreamcast', '3do', 'segacd', 'pcfx', 'quake', 'cdi']) {
    const html = fs.readFileSync(path.join(publicDir, `${system}-player.html`), 'utf8');
    const bridgeAt = html.indexOf('<script src="/windows-gamepad-bridge.js"></script>');
    assert.ok(bridgeAt > 0, `${system} loads the bridge`);
    assert.ok(bridgeAt < html.indexOf('</head>'), `${system} loads it before the player body`);
  }
});
