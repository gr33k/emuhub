import { test } from 'node:test';
import assert from 'node:assert/strict';
import { attachRuntimeUI, createSessionExit, installColecoKeypad, lockedSettings, standardControls } from './runtime-ui.mjs';
import { JSDOM } from 'jsdom';
import { installNetplayToolbar, confirmNetplayRestart } from '../../public/emuhub-netplay-toolbar.mjs';

test('runtime exit clears the player and releases the room once, even after a core error', async () => {
  const calls = [];
  const exit = createSessionExit({ stop() { calls.push('stop'); throw Error(); }, clearPlayer() { calls.push('clear'); },
    async release() { calls.push('release'); }, returnToLobby() { calls.push('lobby'); }, report() { assert.fail(); } });
  await Promise.all([exit(), exit()]); assert.deepEqual(calls, ['stop', 'clear', 'release', 'lobby']);
});
test('failed room cleanup is retryable, not silently reported as successful', async () => {
  let releases = 0; let returned = 0; let errors = 0;
  const exit = createSessionExit({ stop() {}, clearPlayer() {}, async release() { if (++releases === 1) throw Error(); },
    returnToLobby() { returned++; }, report() { errors++; } });
  await exit(); assert.equal(returned, 0); await exit(); assert.equal(returned, 1); assert.equal(errors, 1);
});
test('only timing/core settings are hidden; shaders and button mappings remain personal', () => {
  const emu = { config: {}, on(name, fn) { this[name] = fn; }, gameManager: { getCoreOptions: () => 'fbneo-dip; default|alternate\nfceumm_region|Auto; Auto|PAL' },
    setupSettingsMenu() { return 42; } };
  const exit = () => {}; attachRuntimeUI(emu, { onExit: exit });
  assert.equal(emu.exit, exit); assert.equal(emu.setupSettingsMenu(), 42);
  assert.ok(emu.config.hideSettings.includes('fbneo-dip'));
  assert.ok(emu.config.hideSettings.includes('fceumm_region'));
  assert.equal(lockedSettings.includes('shader'), false);
});
test('NES and arcade Select/Coin use Shift, Start uses Enter and all control slots exist', () => {
  for (const core of ['fceumm', 'mame2003_plus', 'fbneo']) {
    const controls = standardControls(core);
    assert.deepEqual(controls[0][2], { value: 'shift', value2: 'SELECT' });
    assert.deepEqual(controls[0][3], { value: 'enter', value2: 'START' });
    for (let port = 0; port < 4; port++) assert.equal(Object.keys(controls[port]).length, 30);
    assert.equal(controls[0][24].value, '');
  }
});
test('ColecoVision keypad sends analog-strength 9/0 and holds short taps for game frames', async () => {
  const dom = new JSDOM('<div id="game" tabindex="-1"></div>');
  const calls = [];
  const cleanup = installColecoKeypad(dom.window.document, { simulateInput(...args) { calls.push(args); } });
  const game = dom.window.document.getElementById('game');
  const key = (type, code) => game.dispatchEvent(new dom.window.KeyboardEvent(type, { code, bubbles: true, cancelable: true }));
  key('keydown', 'Digit9'); key('keyup', 'Digit9');
  assert.deepEqual(calls, [[0, 18, 0x7fff]]);
  await new Promise(resolve => setTimeout(resolve, 230));
  assert.deepEqual(calls, [[0, 18, 0x7fff], [0, 18, 0]]);
  key('keydown', 'Numpad0'); key('keydown', 'Digit1');
  dom.window.dispatchEvent(new dom.window.Event('blur'));
  assert.deepEqual(calls.slice(-4), [[0, 16, 0x7fff], [0, 1, 1], [0, 16, 0], [0, 1, 0]]);
  const dialog = dom.window.document.createElement('dialog'); dialog.setAttribute('open', ''); dom.window.document.body.append(dialog);
  key('keydown', 'Digit9'); assert.equal(calls.length, 6);
  dialog.remove(); key('keydown', 'Digit9'); dom.window.dispatchEvent(new dom.window.Event('blur'));
  assert.deepEqual(calls.slice(-2), [[0, 18, 0x7fff], [0, 18, 0]]);
  cleanup(); key('keydown', 'Digit9'); assert.equal(calls.length, 8);
  dom.window.close();
});
test('toolbar is idempotent, opens only on click, and restart cancel leaves the game intact', async () => {
  const dom = new JSDOM('<div class="ejs_menu_bar"></div>'); const doc = dom.window.document;
  let opens = 0;
  for (let i = 0; i < 2; i++) installNetplayToolbar(doc, { iconUrl: '/netplay-emblem.png', onOpen: () => opens++ });
  assert.equal(opens, 0); assert.equal(doc.querySelectorAll('[data-emuhub-netplay]').length, 1);
  doc.querySelector('button').click(); assert.equal(opens, 1);
  dom.window.HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  dom.window.HTMLDialogElement.prototype.close = function (value) { this.returnValue = value; this.dispatchEvent(new dom.window.Event('close')); };
  const result = confirmNetplayRestart(doc); assert.match(doc.querySelector('dialog').textContent, /Save your progress/);
  doc.querySelector('dialog button').click(); assert.equal(await result, false);
  assert.equal(doc.querySelector('dialog'), null); dom.window.close();
});
