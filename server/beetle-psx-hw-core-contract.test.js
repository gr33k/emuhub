const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const serverSource = fs.readFileSync(path.resolve(__dirname, 'server.js'), 'utf8');
const buildScript = fs.readFileSync(path.resolve(__dirname, '../scripts/build-beetle-psx-hw-core.sh'), 'utf8');
const patchSource = fs.readFileSync(path.resolve(__dirname, '../scripts/patches/beetle-psx-hw-chd-state.patch'), 'utf8');
const coreDir = path.resolve(__dirname, 'extra-cores/mednafen_psx_hw');

function sha256(filename) {
  return crypto.createHash('sha256').update(fs.readFileSync(path.join(coreDir, filename))).digest('hex');
}

test('Beetle PSX HW uses the pinned 640 MiB standard and threaded build', () => {
  assert.match(serverSource, /BUNDLED_FIRST_EXTRA_CORES = new Set\(\[[\s\S]*?'mednafen_psx_hw'/);
  assert.match(serverSource, /\['mednafen_psx_hw', 234\]/);
  assert.match(buildScript, /779b8942761ae6a1d5857e480325ddaf80ed06d7/);
  assert.match(buildScript, /170ffa717026f4cc1c17a6096d09a245e4f9b448/);
  assert.match(buildScript, /INITIAL_MEMORY="\$\{INITIAL_MEMORY:-671088640\}"/);
  assert.match(buildScript, /build_core_archive 0/);
  assert.match(buildScript, /build_core_archive 1/);
  assert.match(buildScript, /--cpus="\$BUILD_JOBS"/);
  assert.match(buildScript, /--memory="\$BUILD_MEMORY"/);
  assert.match(patchSource, /hunkmem = NULL/);
  assert.match(patchSource, /chd_open '%s' failed/);
});

test('Beetle PSX HW bundled artifacts retain exact build hashes', () => {
  const metadata = JSON.parse(fs.readFileSync(path.join(coreDir, 'build.json'), 'utf8'));
  const files = [
    'mednafen_psx_hw_libretro.js',
    'mednafen_psx_hw_libretro.wasm',
    'mednafen_psx_hw_thread_libretro.js',
    'mednafen_psx_hw_thread_libretro.wasm',
  ];
  assert.equal(metadata.sourceType, 'bundled');
  assert.equal(metadata.upstreamCommit, '779b8942761ae6a1d5857e480325ddaf80ed06d7');
  assert.equal(metadata.retroarchCommit, '170ffa717026f4cc1c17a6096d09a245e4f9b448');
  assert.equal(metadata.initialMemory, 671088640);
  assert.equal(sha256(files[0]), metadata.sourceJsSha256);
  assert.equal(sha256(files[1]), metadata.sourceWasmSha256);
  assert.equal(sha256(files[2]), metadata.sourceThreadJsSha256);
  assert.equal(sha256(files[3]), metadata.sourceThreadWasmSha256);
  assert.ok(fs.statSync(path.join(coreDir, 'license.txt')).size > 1000);
  assert.ok(WebAssembly.validate(fs.readFileSync(path.join(coreDir, files[1]))));
  assert.ok(WebAssembly.validate(fs.readFileSync(path.join(coreDir, files[3]))));
});
