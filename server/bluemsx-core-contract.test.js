const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const serverSource = fs.readFileSync(path.resolve(__dirname, 'server.js'), 'utf8');
const buildScript = fs.readFileSync(path.resolve(__dirname, '..', 'scripts', 'build-bluemsx-core.sh'), 'utf8');
const linkPatch = fs.readFileSync(path.resolve(__dirname, '..', 'scripts', 'patches', 'emulatorjs-retroarch-bluemsx-function-pointer-casts.patch'), 'utf8');
const artifactDir = path.resolve(__dirname, 'extra-cores', 'bluemsx');

function sha256(filename) {
  return crypto.createHash('sha256').update(fs.readFileSync(path.join(artifactDir, filename))).digest('hex');
}

test('blueMSX uses a pinned bundled cast-safe normal core', () => {
  assert.match(serverSource, /BUNDLED_FIRST_EXTRA_CORES = new Set\(\[[\s\S]*?'bluemsx'/);
  assert.match(serverSource, /BUNDLED_FULL_METADATA_EXTRA_CORES = new Set\(\[[\s\S]*?'bluemsx'/);
  assert.match(serverSource, /\['bluemsx', 235\]/);
  assert.match(buildScript, /f1715c8bf6443c4de7cad254ea14037704f8058e/);
  assert.match(buildScript, /d907a125ee76e02a21d89003c140fd0b72886e90/);
  assert.match(buildScript, /--cpus="\$BUILD_JOBS"/);
  assert.match(buildScript, /--memory="\$BUILD_MEMORY"/);
  assert.match(buildScript, /Makefile\.libretro platform=emscripten/);
  assert.match(linkPatch, /EMULATE_FUNCTION_POINTER_CASTS=1/);
});

test('blueMSX artifacts and metadata are complete and internally hashed', () => {
  const metadata = JSON.parse(fs.readFileSync(path.join(artifactDir, 'build.json'), 'utf8'));
  assert.equal(metadata.flags.HAVE_CHEEVOS, 0);
  assert.equal(metadata.flags.HAVE_THREADS, 0);
  assert.equal(metadata.flags.EMULATE_FUNCTION_POINTER_CASTS, 1);
  assert.equal(metadata.artifacts.bluemsx_libretro_js.sha256, sha256('bluemsx_libretro.js'));
  assert.equal(metadata.artifacts.bluemsx_libretro_wasm.sha256, sha256('bluemsx_libretro.wasm'));
  assert.ok(fs.statSync(path.join(artifactDir, 'bluemsx_libretro.js')).size > 100_000);
  assert.ok(fs.statSync(path.join(artifactDir, 'bluemsx_libretro.wasm')).size > 1_000_000);
  assert.ok(fs.statSync(path.join(artifactDir, 'license.txt')).size > 1_000);
  assert.ok(WebAssembly.validate(fs.readFileSync(path.join(artifactDir, 'bluemsx_libretro.wasm'))));
  assert.equal(JSON.parse(fs.readFileSync(path.join(artifactDir, 'core.json'), 'utf8')).license, 'license.txt');
});
