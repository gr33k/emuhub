const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const rootDir = path.resolve(__dirname, '..');
const serverPath = process.env.EMUHUB_SERVER_SOURCE || path.join(__dirname, 'server.js');
const serverSource = fs.readFileSync(serverPath, 'utf8');
const buildSource = fs.readFileSync(path.join(rootDir, 'scripts', 'build-pokemini-core.sh'), 'utf8');

test('Pokemon Mini build emits separate ES3 and GLES2 variants', () => {
  assert.match(buildSource, /build_retroarch_variant 1 pokemini\b/);
  assert.match(buildSource, /build_retroarch_variant 0 pokemini_legacy\b/);
  assert.match(buildSource, /HAVE_OPENGLES3="\$HAVE_OPENGLES3"/);
  assert.match(buildSource, /FULL_ES2=1\/s\/MAX_WEBGL_VERSION=2\/MAX_WEBGL_VERSION=1/);
});

test('Pokemon Mini legacy package is distinct and version-gated', () => {
  assert.match(serverSource, /EXTRA_CORE_DISTINCT_LEGACY_IDS = new Set\(\[\s*'pokemini'/);
  assert.match(serverSource, /\['pokemini', 229\]/);
  assert.match(serverSource, /installExtraCoreDistinctLegacyVariant\(coreId/);
  assert.match(serverSource, /currentLegacyHash === currentHash/);
  assert.match(serverSource, /aliasHash !== baseHash && inspectShimmedCoreArchive\(vPath, coreId\)\.valid/);
});
