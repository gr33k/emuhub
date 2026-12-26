const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const root = path.resolve(__dirname, '..');
const serverSource = fs.readFileSync(path.join(__dirname, 'server.js'), 'utf8');
const buildSource = fs.readFileSync(path.join(root, 'scripts', 'build-ecwolf-core.sh'), 'utf8');
const patchSource = fs.readFileSync(
  path.join(root, 'scripts', 'patches', 'ecwolf-emulatorjs-file-path-abi.patch'),
  'utf8',
);
const inputPatchSource = fs.readFileSync(
  path.join(root, 'scripts', 'patches', 'ecwolf-emuhub-keyboard-latch.patch'),
  'utf8',
);
const artifactDir = path.join(__dirname, 'extra-cores', 'ecwolf');
const buildMetadata = JSON.parse(fs.readFileSync(path.join(artifactDir, 'build.json'), 'utf8'));

test('ECWolf is bundled first with a version-gated distinct legacy package', () => {
  assert.match(serverSource, /BUNDLED_FIRST_EXTRA_CORES = new Set\(\[[\s\S]*?'ecwolf'/);
  assert.match(serverSource, /EXTRA_CORE_DISTINCT_LEGACY_IDS = new Set\(\[[\s\S]*?'ecwolf'/);
  assert.match(serverSource, /\['ecwolf', 231\]/);
});

test('ECWolf build pins the compatible input fix and emits real WebGL variants', () => {
  assert.match(buildSource, /cbd3eedd220e25715020e870303848e70999be53/);
  assert.match(buildSource, /2a3f75550d79fab5c0deb45349de7011bf696f1a/);
  assert.match(buildSource, /d907a125ee76e02a21d89003c140fd0b72886e90/);
  assert.match(buildSource, /build_variant 1 2 ecwolf\b/);
  assert.match(buildSource, /build_variant 0 1 ecwolf_legacy\b/);
  assert.match(buildSource, /MAX_WEBGL_VERSION=1/);
  assert.match(buildSource, /function signature mismatch\|undefined symbol/);
  assert.match(patchSource, /-int64_t path_get_size/);
  assert.match(patchSource, /\+int32_t path_get_size/);
  assert.match(buildSource, /git -C "\$ECWOLF_SRC" apply --check "\$INPUT_PATCH"/);
  assert.match(inputPatchSource, /static int keyboard_release_mask = 0/);
  assert.match(inputPatchSource, /keyboard_button_mask &= ~keyboard_release_mask/);
});

test('ECWolf metadata identifies the ABI and raw-key latch patches', () => {
  assert.equal(buildMetadata.version, '1.22.2-emuhub-ecwolf-webgl2.2');
  assert.equal(buildMetadata.compatibilityPatch, 'ecwolf-emulatorjs-file-path-abi.patch');
  assert.equal(buildMetadata.inputPatch, 'ecwolf-emuhub-keyboard-latch.patch');
  assert.deepEqual(buildMetadata.patches, [
    'ecwolf-emulatorjs-file-path-abi.patch',
    'ecwolf-emuhub-keyboard-latch.patch',
  ]);
});

test('ECWolf bundled standard and legacy artifacts are present and distinct', () => {
  const names = [
    'ecwolf_libretro.js',
    'ecwolf_libretro.wasm',
    'ecwolf_legacy_libretro.js',
    'ecwolf_legacy_libretro.wasm',
  ];
  const hashes = new Map();
  for (const name of names) {
    const bytes = fs.readFileSync(path.join(artifactDir, name));
    assert.ok(bytes.length > 100_000, `${name} should be a real core artifact`);
    hashes.set(name, crypto.createHash('sha256').update(bytes).digest('hex'));
  }
  assert.notEqual(hashes.get('ecwolf_libretro.js'), hashes.get('ecwolf_legacy_libretro.js'));
  assert.notEqual(hashes.get('ecwolf_libretro.wasm'), hashes.get('ecwolf_legacy_libretro.wasm'));
});
