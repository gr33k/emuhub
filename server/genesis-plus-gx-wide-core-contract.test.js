const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const serverSource = fs.readFileSync(path.resolve(__dirname, 'server.js'), 'utf8');
const coreDir = path.resolve(__dirname, 'extra-cores/genesis_plus_gx_wide');
const metadata = JSON.parse(fs.readFileSync(path.join(coreDir, 'build.json'), 'utf8'));

function sha256(filename) {
  return crypto.createHash('sha256').update(fs.readFileSync(path.join(coreDir, filename))).digest('hex');
}

test('Genesis Plus GX Wide uses the isolated pinned nightly', () => {
  assert.match(serverSource, /'genesis_plus_gx_wide',/);
  assert.match(serverSource, /\['genesis_plus_gx_wide', 229\]/);
  assert.equal(metadata.sourceType, 'bundled');
  assert.equal(metadata.version, '2.0.3');
  assert.equal(metadata.sourceArchiveSha256, '92a73bbc0fc9382fd2fbd08735d790fe9c798caa1c184094ef8e76b642d201e0');
  assert.match(metadata.compatibilityAdjustment, /generated JS and WASM are unchanged/);
});

test('Genesis Plus GX Wide bundled assets retain exact upstream hashes', () => {
  const jsFile = 'genesis_plus_gx_wide_libretro.js';
  const wasmFile = 'genesis_plus_gx_wide_libretro.wasm';
  assert.equal(sha256(jsFile), metadata.sourceJsSha256);
  assert.equal(sha256(wasmFile), metadata.sourceWasmSha256);
  assert.ok(fs.statSync(path.join(coreDir, 'license.txt')).size > 1000);
  assert.ok(WebAssembly.validate(fs.readFileSync(path.join(coreDir, wasmFile))));
});
