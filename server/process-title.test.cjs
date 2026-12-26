const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const { test } = require('node:test');
const { applyServerProcessTitle, titleForServerMode } = require('./process-title.cjs');

test('server modes have distinct names that fit the Linux comm limit', () => {
  const titles = ['frontend', 'management', 'scanner-worker', 'all'].map(titleForServerMode);
  assert.equal(new Set(titles).size, titles.length);
  for (const title of titles) assert.ok(Buffer.byteLength(title) <= 15, title);
  assert.equal(titleForServerMode('management'), 'EmuHub-Admin');
  assert.equal(titleForServerMode('frontend'), 'EmuHub-Web');
});

test('process title is visible to Linux process tools', { skip: process.platform !== 'linux' }, () => {
  const result = spawnSync(process.execPath, ['-e', `
    require(${JSON.stringify(require.resolve('./process-title.cjs'))}).applyServerProcessTitle('management');
    process.stdout.write(require('node:fs').readFileSync('/proc/self/comm', 'utf8').trim());
  `], { encoding: 'utf8' });
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stdout, 'EmuHub-Admin');
});
