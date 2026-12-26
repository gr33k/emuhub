const assert = require('node:assert/strict');
const { test } = require('node:test');
const { createScreenScraperPreviewStore, isScreenScraperMediaUrl } = require('./screenscraper-preview');

test('only HTTPS ScreenScraper hosts are accepted', () => {
  assert.equal(isScreenScraperMediaUrl('https://media.screenscraper.fr/image.php?ssid=secret'), true);
  assert.equal(isScreenScraperMediaUrl('https://screenscraper.fr.evil.test/image.php'), false);
  assert.equal(isScreenScraperMediaUrl('http://media.screenscraper.fr/image.php'), false);
  assert.equal(isScreenScraperMediaUrl('https://evil.test/image.php'), false);
});

test('preview URL hides provider URL and expires', async () => {
  let time = 1000;
  const png = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10, 0]);
  const seen = [];
  const store = createScreenScraperPreviewStore({
    now: () => time,
    fetchImpl: async (url, options) => {
      seen.push({ url, options });
      return new Response(png, { status: 200, headers: { 'content-type': 'text/html' } });
    },
  });
  const localUrl = store.add('https://media.screenscraper.fr/image.php?ssid=secret');
  assert.match(localUrl, /^\/api\/admin\/screenscraper-preview\/[A-Za-z0-9_-]{24}$/);
  assert.equal(localUrl.includes('secret'), false);
  const token = localUrl.split('/').pop();
  const image = await store.get(token);
  assert.equal(image.mimeType, 'image/png');
  assert.equal(seen.length, 1);
  assert.equal(seen[0].options.redirect, 'error');
  time += 600_001;
  assert.equal(await store.get(token), null);
  assert.equal(await store.get('../image.php'), null);
});

test('rejects HTML and oversize responses', async () => {
  const store = createScreenScraperPreviewStore({
    fetchImpl: async () => new Response('<html>error</html>', { status: 200 }),
  });
  const token = store.add('https://media.screenscraper.fr/image.php').split('/').pop();
  assert.equal(await store.get(token), null);
  const large = createScreenScraperPreviewStore({
    fetchImpl: async () => new Response(Buffer.alloc(1_500_001), { status: 200 }),
  });
  const largeToken = large.add('https://media.screenscraper.fr/image.php').split('/').pop();
  assert.equal(await large.get(largeToken), null);
});
