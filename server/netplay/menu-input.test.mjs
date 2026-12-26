import { test } from 'node:test';
import assert from 'node:assert/strict';
import { controllerMenuAction, gatePlayerInput } from './menu-input.mjs';

test('menu releases every local control and suppresses held inputs without pausing', () => {
  const calls = []; const original = (...args) => calls.push(args);
  const manager = { simulateInput: original }; const gate = gatePlayerInput(manager);
  gate.block(true); assert.equal(calls.length, 96);
  assert.ok(calls.every(([, , value]) => value === 0));
  manager.simulateInput(0, 8, 1); assert.equal(calls.length, 96);
  manager.simulateInput(0, 8, 0); assert.deepEqual(calls.at(-1), [0, 8, 0]);
  gate.block(false); manager.simulateInput(0, 8, 1);
  assert.deepEqual(calls.at(-1), [0, 8, 1]);
  gate.restore(); assert.equal(manager.simulateInput, original);
});
test('disruptive hotkeys are blocked even when the menu is closed', () => {
  let count = 0; const manager = { simulateInput() { count++; } }; gatePlayerInput(manager);
  for (let key = 24; key <= 29; key++) manager.simulateInput(0, key, 1);
  assert.equal(count, 0);
});
test('standard controller navigation uses confirm, back, dpad, axes and menu chord', () => {
  const pad = { mapping: 'standard', buttons: Array.from({ length: 17 }, () => ({ pressed: false })), axes: [0, 0] };
  assert.equal(controllerMenuAction(pad), '');
  for (const [index, action] of [[0, 'confirm'], [1, 'back'], [12, 'previous'], [13, 'next']]) {
    pad.buttons[index].pressed = true; assert.equal(controllerMenuAction(pad), action); pad.buttons[index].pressed = false;
  }
  pad.axes[0] = -0.7; assert.equal(controllerMenuAction(pad), 'previous'); pad.axes[0] = 0;
  pad.buttons[8].pressed = pad.buttons[9].pressed = true;
  assert.equal(controllerMenuAction(pad), 'menu');
  pad.mapping = ''; assert.equal(controllerMenuAction(pad), '');
  assert.equal(controllerMenuAction(null), '');
});
