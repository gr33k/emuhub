const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const serverSource = fs.readFileSync(path.resolve(__dirname, 'server.js'), 'utf8');
const buildScript = fs.readFileSync(path.resolve(__dirname, '../scripts/build-clownmdemu-core.sh'), 'utf8');
const coreDir = path.resolve(__dirname, 'extra-cores/clownmdemu');

function sha256(filename) {
  return crypto.createHash('sha256').update(fs.readFileSync(path.join(coreDir, filename))).digest('hex');
}

test('ClownMDEmu uses the isolated current-source build', () => {
  assert.match(serverSource, /'clownmdemu',/);
  assert.match(serverSource, /\['clownmdemu', 229\]/);
  assert.match(buildScript, /935d6fc060eb82172dac29e880fe9b877fbdb640/);
  assert.match(buildScript, /d907a125ee76e02a21d89003c140fd0b72886e90/);
  assert.match(buildScript, /--cpus="\$BUILD_JOBS"/);
  assert.match(buildScript, /--memory="\$BUILD_MEMORY"/);
  assert.match(buildScript, /HAVE_THREADS=0/);
});

test('ClownMDEmu bundled artifacts retain exact build hashes', () => {
  const metadata = JSON.parse(fs.readFileSync(path.join(coreDir, 'build.json'), 'utf8'));
  const jsFile = 'clownmdemu_libretro.js';
  const wasmFile = 'clownmdemu_libretro.wasm';
  assert.equal(metadata.sourceType, 'bundled');
  assert.equal(metadata.upstreamCommit, '935d6fc060eb82172dac29e880fe9b877fbdb640');
  assert.equal(metadata.retroarchCommit, 'd907a125ee76e02a21d89003c140fd0b72886e90');
  assert.equal(sha256(jsFile), metadata.sourceJsSha256);
  assert.equal(sha256(wasmFile), metadata.sourceWasmSha256);
  assert.ok(fs.statSync(path.join(coreDir, 'license.txt')).size > 1000);
  assert.ok(WebAssembly.validate(fs.readFileSync(path.join(coreDir, wasmFile))));
});
