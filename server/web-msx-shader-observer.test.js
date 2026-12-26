const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const player = fs.readFileSync(path.join(__dirname, '..', 'public', 'emulator-player.html'), 'utf8');
const start = player.indexOf('function installPlayerShaderSelectionObserver(');
const end = player.indexOf('function schedulePlayerShaderSelectionObserver(', start);
assert.ok(start >= 0 && end > start, 'shader observer source is present');
const createObserver = new Function(
  'systemId',
  'legacyFireTvPerformance',
  'window',
  'notePlayerRuntimeShaderSelection',
  `${player.slice(start, end)}\nreturn installPlayerShaderSelectionObserver;`,
);

function observedSelections(systemId) {
  const selections = [];
  const emulator = {
    changeSettingOption() {},
    menuOptionChanged() {},
  };
  const window = { EJS_emulator: emulator, __emuhubGameStarted: true };
  const install = createObserver(systemId, false, window, (shader, reason) => {
    selections.push({ shader, reason });
  });
  assert.equal(install('test'), true);
  return { emulator, selections, window };
}

for (const systemId of ['msx', 'msx2']) {
  test(`${systemId} ignores internal shader menu defaults but observes a player change`, () => {
    const { emulator, selections, window } = observedSelections(systemId);
    emulator.menuOptionChanged('shader', 'crt-easymode.glslp');
    assert.deepEqual(selections, []);

    emulator.changeSettingOption('shader', 'crt-aperture.glslp');
    assert.deepEqual(selections, [{ shader: 'crt-aperture.glslp', reason: 'changeSettingOption-test' }]);

    window.__emuhubManagedShaderMutation = true;
    emulator.changeSettingOption('shader', 'disabled');
    assert.equal(selections.length, 1);
  });
}

test('non-MSX player observer retains its existing menu behavior', () => {
  const { emulator, selections } = observedSelections('neogeoaes');
  emulator.menuOptionChanged('shader', 'crt-aperture.glslp');
  assert.deepEqual(selections, [{ shader: 'crt-aperture.glslp', reason: 'menuOptionChanged-test' }]);
});
