'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { readFileSync } = require('node:fs');
const { enabledFor } = require('./system-bezels');
const source = readFileSync(path.join(__dirname, 'server.js'), 'utf8');

test('legacy and split global switches respect the requesting player', () => {
  for (const enabled of [true, false]) {
    assert.equal(enabledFor({ enabled }, { web: '1' }), enabled);
    const settings = { enabled, webEnabled: !enabled };
    assert.equal(enabledFor(settings, { web: '1' }), !enabled);
    assert.equal(enabledFor(settings, {}), enabled);
    assert.equal(enabledFor(settings, { web: '0' }), enabled);
  }
});

test('resumed and completed scans retain download totals beyond the visible results', () => {
  const section = source.slice(source.indexOf('function mediaScrapeCheckpointResponse('), source.indexOf('function createPlatformScrapeJob('));
  const [resume, done] = Function(section + '\nreturn [mediaScrapeCheckpointResponse, mediaScrapeJobResponse]')();
  const downloads = { logos: 281, videos: 0 };
  const job = { downloads, gameResults: Array(300).fill({ logos: 'ok' }) };
  assert.equal(done(job).gameResults.length, 250);
  assert.deepEqual(done(job).downloads, downloads);
  assert.deepEqual(resume(job).downloads, downloads);
});

test('Web Switch 2 hints exclude hidden and duplicate entries, filenames and paths', () => {
  const section = source.slice(source.indexOf('function switch2WebItems('), source.indexOf('function getWebSourceOnlySystemPreview('));
  const list = Function('path', 'loadHiddenGames', 'listSwitch2NupMediaCandidates', 'isValidAssetFile', 'DATA_DIR', 'ROMS_DIR', 'fs', section + '\nreturn switch2WebItems;');
  const row = { titleId: '0123456789ABCDEF', query: 'Example', sourceFile: 'Private.nup', preparation: 'nup-only' };
  const items = list(path, () => new Set(['Hidden', 'nup:3456789ABCDEF012']), () => [
    { ...row, titleId: '3456789ABCDEF012' },
    row, { ...row, titleId: '123456789ABCDEF0', query: 'Hidden' },
    { ...row, titleId: '23456789ABCDEF01', preparation: 'duplicate-title-id' },
    { ...row, titleId: '456789ABCDEF0123', sourceFile: 'partial.nup' },
    { ...row, titleId: '56789ABCDEF01234', sourceFile: '../outside.nup' },
  ], () => false, '/data', '/roms', {
    lstatSync: file => ({ isFile: () => true, nlink: 1, size: file.endsWith('partial.nup') ? 1 : 1024 }),
  })();
  assert.deepEqual(Object.keys(items), [row.titleId]);
  assert.equal(items[row.titleId].title, 'Example');
  assert.equal(items[row.titleId].playReady, false);
  assert.equal(items[row.titleId].type, 'game');
  assert.doesNotMatch(JSON.stringify(items), /Private|\.nup|\/roms|sourceFile/);
});
