const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const serverSource = fs.readFileSync(path.resolve(__dirname, 'server.js'), 'utf8');
const buildScript = fs.readFileSync(
  path.resolve(__dirname, '../scripts/build-doublecherrygb-core.sh'),
  'utf8',
);

test('DoubleCherryGB uses its pinned bundled current-source build', () => {
  assert.match(serverSource, /'doublecherrygb',/);
  assert.match(serverSource, /\['DoubleCherryGB', 232\]/);
  assert.match(serverSource, /BUNDLED_FIRST_EXTRA_CORES\.has\(String\(coreId\)\.toLowerCase\(\)\)/);
  assert.match(buildScript, /1587acddb2b575ed2e6c6b1e2c2daaa26bb42134/);
  assert.match(buildScript, /d907a125ee76e02a21d89003c140fd0b72886e90/);
  assert.match(buildScript, /--cpus="\$BUILD_JOBS"/);
  assert.match(buildScript, /--memory="\$BUILD_MEMORY"/);
});

test('DoubleCherryGB bundled artifacts and provenance are complete', (t) => {
  const coreDir = path.resolve(__dirname, 'extra-cores/DoubleCherryGB');
  const expected = [
    'DoubleCherryGB_libretro.js',
    'DoubleCherryGB_libretro.wasm',
    'core.json',
    'build.json',
    'license.txt',
  ];
  if (!expected.every((name) => fs.existsSync(path.join(coreDir, name)))) {
    t.skip('run scripts/build-doublecherrygb-core.sh to produce the pinned artifacts');
    return;
  }
  for (const name of expected) {
    assert.ok(fs.statSync(path.join(coreDir, name)).size > 0, `${name} must not be empty`);
  }
  const metadata = JSON.parse(fs.readFileSync(path.join(coreDir, 'build.json'), 'utf8'));
  assert.equal(metadata.sourceType, 'bundled');
  assert.equal(metadata.upstreamCommit, '1587acddb2b575ed2e6c6b1e2c2daaa26bb42134');
  assert.equal(metadata.retroarchCommit, 'd907a125ee76e02a21d89003c140fd0b72886e90');
});
