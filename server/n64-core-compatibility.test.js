const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const source = fs.readFileSync(path.join(__dirname, 'server.js'), 'utf8');

test('WWF No Mercy defaults to the proven ParaLLEl N64 compatibility lane', () => {
  assert.match(
    source,
    /'wwf no mercy \(usa\)\.z64': Object\.freeze\(\{\s*preferred_core: 'parallel_n64',\s*threads: false,/,
  );
});

test('N64 compatibility defaults are applied before saved administrator overrides', () => {
  const applyIndex = source.indexOf('const freshConfigWithCompatibility = applyN64CoreCompatibilityDefaults(freshConfig);');
  const mergeIndex = source.indexOf('mergeSavedConfigWithFresh(savedConfig, freshConfigWithCompatibility)', applyIndex);
  assert.ok(applyIndex > 0, 'scanner must apply fresh N64 compatibility defaults');
  assert.ok(mergeIndex > applyIndex, 'saved per-game choices must merge after generated defaults');
});
