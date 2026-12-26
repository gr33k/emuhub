import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import vm from 'node:vm';

const serverSource = fs.readFileSync(path.join(path.dirname(new URL(import.meta.url).pathname), 'server.js'), 'utf8');
const helperStart = serverSource.indexOf('function getRemoteMainThemeAssetSourceOrder');
const helperEnd = serverSource.indexOf('\nfunction resolveRemoteMainThemeAssetFilePath', helperStart);
const helperSource = serverSource.slice(helperStart, helperEnd);
const runtime = { Set, path, DATA_DIR: '/data' };
vm.runInNewContext(
  `${helperSource}\nthis.getRemoteMainThemeAssetSourceOrder = getRemoteMainThemeAssetSourceOrder;\n`
    + 'this.buildRemoteMainThemeAssetCandidatePath = buildRemoteMainThemeAssetCandidatePath;',
  runtime,
  { filename: 'remote-theme-asset-precedence.js' },
);

test('the selected active main background wins over uploaded and scraped variants', () => {
  assert.deepEqual(
    Array.from(runtime.getRemoteMainThemeAssetSourceOrder('backgrounds', '3do.png')),
    ['main', 'uploaded', 'scraped'],
  );
  assert.deepEqual(
    Array.from(runtime.getRemoteMainThemeAssetSourceOrder('BACKGROUNDS', 'GameCube.PNG')),
    ['main', 'uploaded', 'scraped'],
  );
});

test('the selected active main asset wins for every remote theme media type', () => {
  assert.deepEqual(
    Array.from(runtime.getRemoteMainThemeAssetSourceOrder('backgrounds', 'ps2.png')),
    ['main', 'uploaded', 'scraped'],
  );
  assert.deepEqual(
    Array.from(runtime.getRemoteMainThemeAssetSourceOrder('logos', 'dreamcast.png')),
    ['main', 'uploaded', 'scraped'],
  );
});

test('canonical main assets do not gain a duplicate main path segment', () => {
  assert.equal(
    runtime.buildRemoteMainThemeAssetCandidatePath('main', 'backgrounds', '3do.png'),
    '/data/main/backgrounds/3do.png',
  );
  assert.equal(
    runtime.buildRemoteMainThemeAssetCandidatePath('scraped', 'backgrounds', '3do.png'),
    '/data/scraped/main/backgrounds/3do.png',
  );
});
