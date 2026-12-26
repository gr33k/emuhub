const test = require('node:test');
const assert = require('node:assert/strict');
const {
  MINIFIED_ANCHOR,
  MINIFIED_REPLACEMENT,
  SOURCE_ANCHOR,
  SOURCE_REPLACEMENT,
  PCE_MINIFIED_ANCHOR,
  PCE_MINIFIED_REPLACEMENT,
  PCE_SOURCE_ANCHOR,
  PCE_SOURCE_REPLACEMENT,
  patchEmulatorJsGpgxCueGuard,
} = require('./emulatorjs-gpgx-cue-guard');

test('adds the isolated GPGX core to the minified no-generated-cue family', () => {
  const input = `s=!(!${MINIFIED_ANCHOR},"mednafen_pce"].includes(this.getCore()))`;
  const result = patchEmulatorJsGpgxCueGuard(input);
  assert.equal(result.changed, true);
  assert.match(result.content, new RegExp(MINIFIED_REPLACEMENT.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
});

test('adds the isolated GPGX core to the readable source no-generated-cue family', () => {
  const input = `if (${SOURCE_ANCHOR}, "mednafen_pce"].includes(this.getCore())) {}`;
  const result = patchEmulatorJsGpgxCueGuard(input);
  assert.equal(result.changed, true);
  assert.ok(result.content.includes(SOURCE_REPLACEMENT));
});

test('adds the isolated PCE companion to the minified no-generated-cue family', () => {
  const input = `["picodrive",${PCE_MINIFIED_ANCHOR}].includes(this.getCore())`;
  const result = patchEmulatorJsGpgxCueGuard(input);
  assert.equal(result.changed, true);
  assert.ok(result.content.includes(PCE_MINIFIED_REPLACEMENT));
});

test('adds the isolated PCE companion to the readable no-generated-cue family', () => {
  const input = `["picodrive", ${PCE_SOURCE_ANCHOR}].includes(this.getCore())`;
  const result = patchEmulatorJsGpgxCueGuard(input);
  assert.equal(result.changed, true);
  assert.ok(result.content.includes(PCE_SOURCE_REPLACEMENT));
});

test('cue guard patch is idempotent and leaves unrelated runtime text unchanged', () => {
  const once = patchEmulatorJsGpgxCueGuard(`${MINIFIED_ANCHOR},${PCE_MINIFIED_ANCHOR}`).content;
  assert.deepEqual(patchEmulatorJsGpgxCueGuard(once), { content: once, changed: false });
  assert.deepEqual(patchEmulatorJsGpgxCueGuard('unrelated'), { content: 'unrelated', changed: false });
});
