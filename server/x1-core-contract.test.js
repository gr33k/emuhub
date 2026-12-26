const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const root = path.resolve(__dirname, '..');
const serverSource = fs.readFileSync(path.join(__dirname, 'server.js'), 'utf8');
const buildSource = fs.readFileSync(path.join(root, 'scripts', 'build-x1-core.sh'), 'utf8');
const artifactDir = path.join(__dirname, 'extra-cores', 'x1');
const buildMetadata = JSON.parse(fs.readFileSync(path.join(artifactDir, 'build.json'), 'utf8'));

test('X1 is bundled first with a version-gated distinct legacy package', () => {
  assert.match(serverSource, /BUNDLED_FIRST_EXTRA_CORES = new Set\(\[[\s\S]*?'x1'/);
  assert.match(serverSource, /EXTRA_CORE_DISTINCT_LEGACY_IDS = new Set\(\[[\s\S]*?'x1'/);
  assert.match(serverSource, /\['x1', 229\]/);
});

test('X1 build is pinned and emits real WebGL variants', () => {
  assert.match(buildSource, /3106aa54ffb244cca4019a6e95dacaa698781bc3/);
  assert.match(buildSource, /d907a125ee76e02a21d89003c140fd0b72886e90/);
  assert.match(buildSource, /build_variant 1 2 x1\b/);
  assert.match(buildSource, /build_variant 0 1 x1_legacy\b/);
  assert.match(buildSource, /MAX_WEBGL_VERSION=1/);
  assert.match(buildSource, /function signature mismatch\|undefined symbol/);
});

test('X1 metadata records source and frontend revisions', () => {
  assert.equal(buildMetadata.version, '1.22.2-emuhub-x1-webgl2.1');
  assert.equal(buildMetadata.upstreamCommit, '3106aa54ffb244cca4019a6e95dacaa698781bc3');
  assert.equal(buildMetadata.retroarchCommit, 'd907a125ee76e02a21d89003c140fd0b72886e90');
});

test('X1 bundled standard and legacy artifacts are present and distinct', () => {
  const names = [
    'x1_libretro.js',
    'x1_libretro.wasm',
    'x1_legacy_libretro.js',
    'x1_legacy_libretro.wasm',
  ];
  const hashes = new Map();
  for (const name of names) {
    const bytes = fs.readFileSync(path.join(artifactDir, name));
    assert.ok(bytes.length > 100_000, `${name} should be a real core artifact`);
    hashes.set(name, crypto.createHash('sha256').update(bytes).digest('hex'));
  }
  assert.notEqual(hashes.get('x1_libretro.js'), hashes.get('x1_legacy_libretro.js'));
  assert.notEqual(hashes.get('x1_libretro.wasm'), hashes.get('x1_legacy_libretro.wasm'));
});
