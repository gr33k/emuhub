const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, '..', 'public', 'emulator-player.html'), 'utf8');
const start = source.indexOf('function assignWindowsGamepadPlayerOne()');
const end = source.indexOf('const webosGambatteCandidateEnabled', start);
assert.ok(start > 0 && end > start, 'Windows Player 1 assignment source exists');
const assignmentSource = source.slice(start, end);

function makeHarness({ lane = 'desktop-windows', pads = [], selected = 'notconnected', options = [] } = {}) {
  const events = [];
  const timers = [];
  const listeners = new Map();
  const select = {
    value: selected,
    options: [{ value: 'notconnected' }, ...options.map((value) => ({ value }))],
    dispatchEvent(event) { events.push(event.type); },
  };
  const sandbox = {
    clientCoreLane: lane,
    navigator: { getGamepads: () => pads },
    window: {
      EJS_emulator: { controlMenu: { querySelector: () => select } },
      setInterval(callback, delay) { timers.push({ callback, delay }); },
      setTimeout(callback) { callback(); },
      addEventListener(name, callback) { listeners.set(name, callback); },
    },
    Event: class Event { constructor(type) { this.type = type; } },
    console: { log() {} },
  };
  const assign = vm.runInNewContext(`${assignmentSource}\nassignWindowsGamepadPlayerOne`, sandbox);
  return { assign, select, events, timers, listeners, pads };
}

test('Windows assigns a usable pad to EmulatorJS Player 1 and ignores zero-button devices', () => {
  const sn30 = { id: 'SN30', index: 0, connected: true, buttons: Array(17) };
  const monitor = { id: 'UPS monitor', index: 1, connected: true, buttons: [] };
  const harness = makeHarness({ pads: [monitor, sn30], options: ['SN30_0'] });
  assert.equal(harness.assign(), true);
  assert.equal(harness.select.value, 'SN30_0');
  assert.deepEqual(harness.events, ['change']);
  assert.equal(harness.timers[0].delay, 750);
});

test('Windows keeps an already connected Player 1 choice and accepts a late pad', () => {
  const first = { id: 'first', index: 0, connected: true, buttons: Array(17) };
  const second = { id: 'second', index: 1, connected: true, buttons: Array(17) };
  const harness = makeHarness({ pads: [first, second], selected: 'second_1', options: ['first_0', 'second_1'] });
  assert.equal(harness.assign(), true);
  assert.equal(harness.select.value, 'second_1');
  assert.deepEqual(harness.events, []);
  harness.pads.splice(0, 2);
  harness.select.value = 'notconnected';
  assert.equal(harness.assign(), false);
  harness.pads.push(first);
  harness.timers[0].callback();
  assert.equal(harness.select.value, 'first_0');
});

test('other client lanes do not install Windows assignment', () => {
  const harness = makeHarness({ lane: 'web', pads: [{ id: 'pad', index: 0, connected: true, buttons: Array(17) }], options: ['pad_0'] });
  assert.equal(harness.assign(), false);
  assert.equal(harness.select.value, 'notconnected');
  assert.equal(harness.timers.length, 0);
  assert.equal(harness.listeners.size, 0);
});
