'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, 'server.js'), 'utf8');
const start = source.indexOf('function loadExtraCoresConfig()');
const end = source.indexOf('function saveExtraCoresConfig(', start);
assert(start > 0 && end > start);

function enabled({ setting, library = true, js = true, wasm = true } = {}) {
  const files = new Set();
  if (library) files.add('/config/quake.json');
  if (setting !== undefined) files.add('/config/extra-cores.json');
  if (js) files.add('/app/server/extra-cores/tyrquake/tyrquake_libretro.js');
  if (wasm) files.add('/app/server/extra-cores/tyrquake/tyrquake_libretro.wasm');
  const result = vm.runInNewContext(source.slice(start, end) + '\nloadExtraCoresConfig()', {
    CONFIG_DIR: '/config', EXTRA_CORES_CONFIG_FILE: '/config/extra-cores.json',
    path, __dirname: '/app/server', normalizeSafeExtraCoreIds: ids => ids,
    fs: { existsSync: file => files.has(file), readFileSync: () => setting },
    isNonEmptyFile: file => files.has(file),
  });
  return Array.from(result.enabledCores);
}

test('first-run Quake requires a scanned system and a complete local pair', () => {
  assert.deepEqual(enabled(), ['tyrquake']);
  for (const missing of ['library', 'js', 'wasm']) assert.deepEqual(enabled({ [missing]: false }), []);
});

test('existing extra-core selections remain authoritative', () => {
  for (const enabledCores of [[], ['bluemsx'], ['tyrquake']]) {
    assert.deepEqual(enabled({ setting: JSON.stringify({ enabledCores }) }), enabledCores);
  }
  assert.deepEqual(enabled({ setting: '{' }), []);
});
