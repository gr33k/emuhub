'use strict';

const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const repoRoot = path.resolve(__dirname, '..');
const buildSource = fs.readFileSync(path.join(repoRoot, 'scripts/build-legacy-arcade-web-core.sh'), 'utf8');
const metadataSource = fs.readFileSync(path.join(repoRoot, 'scripts/write-legacy-arcade-core-metadata.mjs'), 'utf8');
const cps1Patch = fs.readFileSync(path.join(repoRoot, 'scripts/patches/fbalpha2012-cps1-merged-archive.patch'), 'utf8');
const mame2000PathPatch = fs.readFileSync(path.join(repoRoot, 'scripts/patches/mame2000-libretro-common-path-abi.patch'), 'utf8');
const serverSource = fs.readFileSync(path.join(repoRoot, 'server/server.js'), 'utf8');

test('legacy Arcade builds stay bounded, pinned, and raw-ZIP compatible', () => {
  assert.match(buildSource, /--cpus="\$JOBS" --memory="\$DOCKER_MEMORY"/);
  assert.match(buildSource, /HAVE_THREADS=0/);
  assert.match(buildSource, /HAVE_OPENGLES3=1/);
  assert.match(buildSource, /WebAssembly\.validate/);
  assert.match(buildSource, /platform=emscripten AR=emar clean/);
  assert.match(buildSource, /git -C "\$CORE_SOURCE" apply --check "\$PATCH_FILE"/);
  assert.match(buildSource, /0ce31536bef3162fe7e69ff5f555334ec4913cef/);
  assert.match(buildSource, /d6f5267a3abe8b079ed31d2ab3521911e6498372/);
  assert.match(buildSource, /e092097037d494c50d17c5144a2758d68538061b/);
  assert.match(buildSource, /f099ba44c7664906fd7e01cbed89d13a7e32dee1/);
  assert.match(buildSource, /170ffa717026f4cc1c17a6096d09a245e4f9b448/);
  assert.match(metadataSource, /fbalpha2012_cps1/);
  assert.match(metadataSource, /fbalpha2012_neogeo/);
  assert.match(metadataSource, /mame2000/);
  assert.match(metadataSource, /extensions: \['zip'\]/);
  assert.match(metadataSource, /upstreamCommit: coreCommit/);
  assert.match(metadataSource, /retroarchCommit/);
  assert.match(metadataSource, /archiveFormat: 'store-zip-v1'/);
  assert.match(metadataSource, /sourceWasmSha256: digest\(wasmPath, 'sha256'\)/);
  assert.match(metadataSource, /\.\.\.artifactMetadata/);
  assert.match(metadataSource, /mame2000: \['mame2000-libretro-common-path-abi\.patch'\]/);
  assert.match(metadataSource, /source: 'emuhub-source-build'/);
  assert.match(cps1Patch, /Failed to find archive:[\s\S]*?continue;/);
  assert.match(mame2000PathPatch, /size_t path_basedir\(char \*path\)/);
  assert.match(mame2000PathPatch, /return \(size_t\)\(last \+ 1 - path\)/);
  for (const coreId of ['fbalpha2012', 'fbalpha2012_cps1', 'fbalpha2012_neogeo', 'mame2000']) {
    assert.match(serverSource, new RegExp(`BUNDLED_FIRST_EXTRA_CORES = new Set\\(\\[[\\s\\S]*?'${coreId}'`));
    assert.match(serverSource, new RegExp(`BUNDLED_FULL_METADATA_EXTRA_CORES = new Set\\(\\[[\\s\\S]*?'${coreId}'`));
  }
  assert.match(serverSource, /bundled upstream license is incomplete/);
});

test('qualified legacy Arcade artifacts retain their pinned hashes and full licenses', () => {
  const coreIds = ['fbalpha2012', 'fbalpha2012_cps1', 'fbalpha2012_neogeo', 'mame2000'];
  for (const coreId of coreIds) {
    const coreDir = path.join(repoRoot, 'server/extra-cores', coreId);
    const metadata = JSON.parse(fs.readFileSync(path.join(coreDir, 'build.json'), 'utf8'));
    const jsPath = path.join(coreDir, `${coreId}_libretro.js`);
    const wasmPath = path.join(coreDir, `${coreId}_libretro.wasm`);
    const digest = (filePath) => crypto
      .createHash('sha256')
      .update(fs.readFileSync(filePath))
      .digest('hex');

    assert.equal(fs.statSync(jsPath).size, metadata.sourceJsSize);
    assert.equal(fs.statSync(wasmPath).size, metadata.sourceWasmSize);
    assert.equal(digest(jsPath), metadata.sourceJsSha256);
    assert.equal(digest(wasmPath), metadata.sourceWasmSha256);
    assert.ok(WebAssembly.validate(fs.readFileSync(wasmPath)), `${coreId} contains a valid Wasm module`);
    assert.ok(
      fs.statSync(path.join(coreDir, 'license.txt')).size > 1000,
      `${coreId} carries its complete upstream redistribution terms`,
    );
  }
});
