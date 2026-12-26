const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, 'server.js'), 'utf8');
const start = source.indexOf("  server.get(['/data/:system/:folder/:filename', '/user/:system/:folder/:filename']");
const end = source.indexOf("  server.use('/roms'", start);
assert.ok(start >= 0 && end > start, 'asset hydration route exists');
const routeSource = source.slice(start, end);

function runRoute({ valid, selection } = {}) {
  const calls = { readSelections: 0, hydrated: 0, next: 0, threshold: null };
  let handler;
  const context = {
    server: { get: (_paths, callback) => { handler = callback; } },
    path,
    DATA_DIR: '/data',
    isNonEmptyFile: (_target, threshold) => {
      calls.threshold = threshold;
      return valid;
    },
    loadThemeSelections: () => {
      calls.readSelections++;
      return { nes: { logos: selection } };
    },
    hydrateBundledThemeAsset: () => { calls.hydrated++; },
  };
  vm.runInNewContext(routeSource, context);
  handler({ params: { system: 'nes', folder: 'logos', filename: 'test.png' } }, {}, () => { calls.next++; });
  return calls;
}

test('existing media bypasses theme selection parsing and bundled hydration', () => {
  assert.deepEqual(runRoute({ valid: true }), {
    readSelections: 0, hydrated: 0, next: 1, threshold: 64,
  });
});

test('missing uploaded media does not hydrate a bundled replacement', () => {
  assert.deepEqual(runRoute({ valid: false, selection: 'uploaded' }), {
    readSelections: 1, hydrated: 0, next: 1, threshold: 64,
  });
});

for (const selection of ['scraped', 'none', 'uploaded:custom']) {
  test(`missing ${selection} media does not hydrate a bundled replacement`, () => {
    assert.deepEqual(runRoute({ valid: false, selection }), {
      readSelections: 1, hydrated: 0, next: 1, threshold: 64,
    });
  });
}

test('missing bundled media still hydrates before serving', () => {
  assert.deepEqual(runRoute({ valid: false, selection: 'bundled' }), {
    readSelections: 1, hydrated: 1, next: 1, threshold: 64,
  });
});
