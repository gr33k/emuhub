'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const server = fs.readFileSync(path.join(__dirname, 'server.js'), 'utf8');
const player = fs.readFileSync(path.join(__dirname, '..', 'public', 'emulator-player.html'), 'utf8');
const floor = server.match(/function enforceMsxDefaultFloor\(config\) \{[\s\S]*?\n\}/);
assert.ok(floor);
const enforce = vm.runInNewContext('(' + floor[0] + ')');

for (const [root, fallback, bios] of [['msx', 'fmsx', 'MSX.ROM'], ['msx2', 'bluemsx', 'MSX2.ROM']]) {
  test(root + ' only chooses a default for a missing core', () => {
    for (const core of ['fmsx', 'bluemsx', undefined, '   ']) {
      const defaults = { preferred_core: core, preferred_shader: 'none', threads: false };
      const config = { root, defaults };
      enforce(enforce(config));
      assert.equal(defaults.preferred_core, core?.trim() || fallback);
      assert.equal(defaults.preferred_bios, bios);
      assert.equal(defaults.preferred_shader, 'none');
      assert.equal(defaults.threads, false);
    }
  });
  test(root + ' Web launch honors configured shaders instead of stale local settings', () => {
    const begin = player.indexOf('        ' + root + ': Object.freeze({');
    assert.notEqual(begin, -1);
    const lane = player.slice(begin, player.indexOf('\n        }),', begin));
    assert.match(lane, /respectPersistedShaderSelection: false/);
    assert.match(lane, /runtimeShaderLane: 'post_boot'/);
  });
}

test('MSX defaults do not change Coleco', () => {
  const config = { root: 'colecovision', defaults: { preferred_core: 'gearcoleco' } };
  const before = structuredClone(config);
  assert.deepEqual(enforce(config), before);
});
