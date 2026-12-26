const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const serverSource = fs.readFileSync(path.resolve(__dirname, 'server.js'), 'utf8');
const buildScript = fs.readFileSync(path.resolve(__dirname, '../scripts/build-gearboy-core.sh'), 'utf8');

test('Gearboy uses isolated pinned standard and threaded builds', () => {
  assert.match(serverSource, /'gearboy',/);
  assert.match(serverSource, /\['gearboy', 233\]/);
  assert.match(serverSource, /BUNDLED_FIRST_EXTRA_CORES\.has\(String\(coreId\)\.toLowerCase\(\)\)/);
  assert.match(buildScript, /58d7a8e18299f0b11efd952d245c6549390c2e92/);
  assert.match(buildScript, /d907a125ee76e02a21d89003c140fd0b72886e90/);
  assert.match(buildScript, /build_variant gearboy 0/);
  assert.match(buildScript, /build_variant gearboy_thread 1/);
  assert.match(buildScript, /--cpus="\$BUILD_JOBS"/);
  assert.match(buildScript, /--memory="\$BUILD_MEMORY"/);
});

test('Gearboy bundled artifacts and provenance are complete', (t) => {
  const coreDir = path.resolve(__dirname, 'extra-cores/gearboy');
  const expected = [
    'gearboy_libretro.js',
    'gearboy_libretro.wasm',
    'gearboy_thread_libretro.js',
    'gearboy_thread_libretro.wasm',
    'core.json',
    'build.json',
    'license.txt',
  ];
  if (!expected.every((name) => fs.existsSync(path.join(coreDir, name)))) {
    t.skip('run scripts/build-gearboy-core.sh to produce the pinned artifacts');
    return;
  }
  for (const name of expected) {
    assert.ok(fs.statSync(path.join(coreDir, name)).size > 0, `${name} must not be empty`);
  }
  const metadata = JSON.parse(fs.readFileSync(path.join(coreDir, 'build.json'), 'utf8'));
  assert.equal(metadata.sourceType, 'bundled');
  assert.equal(metadata.upstreamCommit, '58d7a8e18299f0b11efd952d245c6549390c2e92');
  assert.equal(metadata.retroarchCommit, 'd907a125ee76e02a21d89003c140fd0b72886e90');
  assert.ok(WebAssembly.validate(fs.readFileSync(path.join(coreDir, 'gearboy_libretro.wasm'))));
  assert.ok(WebAssembly.validate(fs.readFileSync(path.join(coreDir, 'gearboy_thread_libretro.wasm'))));
});
