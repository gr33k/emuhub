'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { repairCheatDispatch } = require('./emulatorjs-cheat-dispatch');

for (const threeDS of [false, true]) {
  const player = threeDS ? 'this.ejs' : 'this';
  const idx = threeDS ? 'n' : 's';
  const flag = threeDS ? 't' : 'e';
  const label = threeDS ? '3DS' : 'shared';

  test(label + ': skip unchecked entries and clear removed codes on refresh', () => {
    const source = `    updateCheatUI() {
        const toggle = () => {
                ${player}.cheatChanged(input.checked, code, i);
        };
        const remove = () => {
                    ${player}.cheatChanged(false, code, i);
        };
        const row = () => {
            ${player}.cheatChanged(checked, code, i);
        };
        ${player}.gameManager.resetCheat();
    }`;
    const fixed = repairCheatDispatch(source, { threeDS });
    assert.equal(repairCheatDispatch(fixed, { threeDS }), fixed);
    const Player = Function('return class {' + fixed + '}')();
    const ui = new Player();
    const runtime = threeDS ? (ui.ejs = {}) : ui;
    const active = new Map();
    runtime.gameManager = { resetCheat() { active.clear(); } };
    runtime.cheatChanged = (enabled, code, index) => {
      assert.equal(enabled, true);
      active.set(index, code);
    };
    runtime.cheats = [false, undefined, true, 'false', true].map((checked, code) => ({ checked, code }));
    ui.updateCheatUI();
    assert.deepEqual([...active], [[2, 2], [4, 4]]);
    runtime.cheats[2].checked = false;
    ui.syncEnabledCheats();
    assert.deepEqual([...active], [[4, 4]]);
    runtime.cheats.splice(4, 1);
    ui.updateCheatUI();
    assert.equal(active.size, 0);
    const custom = source.replace('input.checked', 'other.checked');
    assert.equal(repairCheatDispatch(custom, { threeDS }), custom);
  });

  test(label + ': compressed player never submits false on toggle or removal', () => {
    const source = `updateCheatUI(){this.toggle=()=>${player}.cheatChanged(a.checked,i,${idx});this.remove=()=>{${player}.cheatChanged(!1,i,${idx}),this.updateCheatUI()};const row=()=>{this.append(),${player}.cheatChanged(${flag},i,${idx})};${player}.gameManager.resetCheat();}`;
    const options = { minified: true, threeDS };
    const fixed = repairCheatDispatch(source, options);
    assert.equal(repairCheatDispatch(fixed, options), fixed);
    const Player = Function('return class {' + fixed + '}')();
    const ui = new Player();
    const runtime = threeDS ? (ui.ejs = {}) : ui;
    const calls = [];
    runtime.gameManager = { resetCheat: () => calls.push('reset') };
    runtime.cheatChanged = (...args) => calls.push(args);
    runtime.cheats = [{ code: 'one', checked: false }];
    ui.updateCheatUI();
    runtime.cheats[0].checked = true;
    ui.toggle();
    runtime.cheats = [];
    ui.remove();
    assert.deepEqual(calls, ['reset', 'reset', [true, 'one', 0], 'reset']);
  });
}

test('legacy cache repair leaves other cores and custom paths alone', () => {
  const src = 'if(!this.debug){const i=await this.storage.core.get(s);if(i&&i.version===e.buildStart)return i.data}const o="cores/"+s;return o;';
  const fixed = repairCheatDispatch(src, { minified: true });
  const load = Function('return async function(s,e){' + fixed + '}')();
  const runtime = { config: {}, storage: { core: { get: () => ({ version: 1, data: 'cached' }) } } };
  const legacy = 'fceumm-legacy-wasm.data';
  return Promise.all([legacy, 'fceumm-wasm.data', 'nestopia-legacy-wasm.data'].map(async file => {
    const url = await load.call(runtime, file, { buildStart: 1 });
    assert.equal(url, file === legacy ? 'cores/' + file + '?rev=f1054b094e71' : 'cached');
    const custom = { ...runtime, config: { filePaths: { [file]: '/custom' } } };
    assert.equal(await load.call(custom, file, { buildStart: 1 }), 'cached');
  }));
});
