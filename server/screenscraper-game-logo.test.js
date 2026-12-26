const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { gameLogoCandidates, downloadGameLogo } = require('./screenscraper-game-logo');

test('bulk and manual game scrapes use the same logo selector', () => {
  const server = fs.readFileSync(path.join(__dirname, 'server.js'), 'utf8');
  assert.equal((server.match(/downloadGameLogo\(medias, destPath, downloadFile,/g) || []).length, 2);
});

test('standard Wheel keeps the preferred region, then World, and never uses bordered variants', () => {
  const medias = [
    { type: 'wheel', region: 'wor', url: 'world' },
    { type: 'wheel-hd', region: 'eu', url: 'hd-eu' },
    { type: 'wheel-hd', region: 'us', url: 'hd-us' },
    { type: 'wheel-hd', region: 'wor', url: 'hd-world' },
    { type: 'wheel-steel', region: 'us', url: 'steel-us' },
    { type: 'wheel', region: 'us', url: 'us' },
  ];
  assert.deepEqual(gameLogoCandidates(medias).map((item) => item.url), ['hd-us', 'us', 'hd-world', 'world']);
  assert.deepEqual(gameLogoCandidates(medias, { preferredRegion: 'eu' }).map((item) => item.url), ['hd-eu', 'hd-world', 'world', 'hd-us']);
  assert.deepEqual(gameLogoCandidates(medias, { style: 'steel' }).map((item) => item.url), ['steel-us']);
});

test('never silently falls back from Wheel to Steel or Carbon', async () => {
  const attempted = [];
  await assert.rejects(downloadGameLogo([
    { type: 'wheel', region: 'us', url: 'missing' },
    { type: 'wheel', region: 'wor', url: 'invalid' },
    { type: 'wheel-steel', region: 'us', url: 'bordered' },
  ], '/tmp/logo.png', async (url) => {
    attempted.push(url);
    if (url === 'missing') throw new Error('VALIDATION: ScreenScraper reports NOMEDIA');
    if (url === 'invalid') throw new Error('VALIDATION: Downloaded file is not a valid image');
  }), /No valid game logo/);
  assert.deepEqual(attempted, ['missing', 'invalid', 'invalid']);
});

test('recovers when the same media URL returns a transient bad payload', async () => {
  let calls = 0;
  const result = await downloadGameLogo([{ type: 'wheel', url: 'transient' }], '/tmp/logo.png', async () => {
    if (++calls === 1) throw new Error('VALIDATION: Downloaded file is not a valid image');
  });
  assert.equal(result.found, true);
  assert.equal(calls, 2);
});

test('treats exhausted NOMEDIA variants as unavailable and stops on auth failure', async () => {
  const unavailable = await downloadGameLogo([{ type: 'wheel', url: 'missing' }], '/tmp/logo.png', async () => {
    throw new Error('VALIDATION: ScreenScraper reports NOMEDIA');
  });
  assert.equal(unavailable.found, false);
  await assert.rejects(
    downloadGameLogo([{ type: 'wheel', url: 'denied' }], '/tmp/logo.png', async () => {
      throw new Error('HTTP 403');
    }),
    /HTTP 403/,
  );
});
