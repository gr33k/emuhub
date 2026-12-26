const test = require('node:test');
const assert = require('node:assert/strict');
const { mergeSingleSystemMainMenu } = require('./scanner-main-menu');

test('single-system scan adds Xbox without changing saved layouts or ordering', () => {
  const original = {
    title: 'EmuHub',
    display_items: 15,
    defaults: { path: 'main', video_position: 'custom' },
    items: {
      amiga: { title: 'Amiga', video_position: 'user-layout', has_video: false },
      psx: { title: 'PlayStation', custom: true },
    },
  };

  const merged = mergeSingleSystemMainMenu(original, 'xbox', 'Xbox', { hasCorner: false });
  assert.deepEqual(Object.keys(merged.items), ['amiga', 'psx', 'xbox']);
  assert.deepEqual(merged.defaults, original.defaults);
  assert.deepEqual(merged.items.amiga, original.items.amiga);
  assert.deepEqual(merged.items.psx, original.items.psx);
  assert.equal(merged.items.xbox.title, 'Xbox');
  assert.equal(original.items.xbox, undefined);
});

test('re-scan preserves a customized existing system entry', () => {
  const original = { items: { xbox: { title: 'My Xbox', video_position: 'saved' } } };
  assert.deepEqual(mergeSingleSystemMainMenu(original, 'xbox', 'Xbox'), original);
});

test('re-scan corrects an auto-generated lowercase title only', () => {
  const original = { items: { xbox: { title: 'xbox', video_position: 'saved' } } };
  const merged = mergeSingleSystemMainMenu(original, 'xbox', 'Xbox');
  assert.deepEqual(merged.items.xbox, { title: 'Xbox', video_position: 'saved' });
});

test('removing one system leaves every other setting intact', () => {
  const original = { defaults: { path: 'main' }, items: { psx: { title: 'PSX' }, xbox: { title: 'Xbox' } } };
  const merged = mergeSingleSystemMainMenu(original, 'xbox', 'Xbox', { removed: true });
  assert.deepEqual(merged, { defaults: { path: 'main' }, items: { psx: { title: 'PSX' } } });
});

test('invalid main-menu data fails instead of replacing user settings', () => {
  assert.throws(() => mergeSingleSystemMainMenu({ items: [] }, 'xbox', 'Xbox'), /invalid/);
});
