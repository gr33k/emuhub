'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const lanes = require('./retroachievements-sega-core-readiness');
const pins = require('./web-achievement-pins.json');

const source = fs.readFileSync(path.join(__dirname, 'server.js'), 'utf8');
const start = source.indexOf('function serveRetroAchievementsCoreDataFile(');
const end = source.indexOf('function sendColecoCanaryCoreReport(', start);
assert.ok(start >= 0 && end > start);

function request(name, omitLegacy = false) {
  const serve = vm.runInNewContext('(' + source.slice(start, end).trim() + ')', {
    ...lanes,
    COLECO_CANARY_CORE_ALIAS_FILENAME: 'gearcoleco-ra-casual-wasm.data',
    EMULATORJS_CORES_DIR: '/cores',
    path,
    isPinnedColecoCanaryCoreReady: () => true,
    getRetroAchievementsLaunchCoreReadiness(systemId, lane) {
      if (systemId === 'colecovision') return { ready: true };
      const id = systemId === 'snes' ? 'snes9x-ra-casual' : lane.coreId;
      const variants = systemId === 'supergrafx' ? ['wasm'] : lane?.artifactFlavors || ['wasm'];
      const filePaths = {};
      for (const variant of variants) {
        if (omitLegacy && variant === 'legacy-wasm') continue;
        filePaths[variant] = '/cores/' + id + '-' + variant + '.data';
      }
      return { ready: true, filePath: filePaths.wasm, filePaths };
    },
  });
  return serve({ params: { filename: name } }, {
    setHeader() {},
    status: code => ({ json: () => code }),
    sendFile: file => path.basename(file),
  }, () => 'next');
}

test('all Web achievement URLs select their exact artifact or identical SuperGrafx alias', () => {
  for (const [name, hash] of Object.entries(pins)) {
    const selected = request(name);
    assert.equal(pins[selected], hash, name + ' resolved to ' + selected);
  }
});

test('a missing Neo Geo legacy path must not serve the standard archive', () => {
  assert.equal(request('fbneo_neogeo-ra-casual-legacy-wasm.data', true), 503);
  assert.equal(request('other-wasm.data'), 'next');
});
