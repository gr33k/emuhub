const assert = require('node:assert/strict');
const test = require('node:test');
const {
  RetroAchievementsMediaClient,
  RetroAchievementsMediaError,
  buildRetroAchievementsMediaUrl,
  normalizeRetroAchievementsMediaPath,
} = require('./retroachievements-media');

test('normalizes only the provider artwork paths EmuHub is allowed to proxy', () => {
  assert.equal(normalizeRetroAchievementsMediaPath('/Images/108450.png'), '/Images/108450.png');
  assert.equal(normalizeRetroAchievementsMediaPath('617683'), '/Badge/617683.png');
  assert.equal(normalizeRetroAchievementsMediaPath('https://media.retroachievements.org/Badge/617683.png'), '/Badge/617683.png');
  assert.equal(buildRetroAchievementsMediaUrl('/Images/108450.png'), '/api/remote/retroachievements/media?path=%2FImages%2F108450.png');
  assert.equal(normalizeRetroAchievementsMediaPath('https://example.com/Badge/617683.png'), '');
  assert.equal(normalizeRetroAchievementsMediaPath('/Badge/../../etc/passwd.png'), '');
  assert.equal(normalizeRetroAchievementsMediaPath('/API/API_GetUserProfile.php'), '');
});

test('fetches bounded image bytes from the fixed provider media origin', async () => {
  const requests = [];
  const client = new RetroAchievementsMediaClient({
    fetchImpl: async (url) => {
      requests.push(String(url));
      return new Response(Buffer.from([0x89, 0x50, 0x4e, 0x47]), {
        status: 200,
        headers: { 'Content-Type': 'image/png', 'Content-Length': '4' },
      });
    },
  });

  const artwork = await client.get('/Images/108450.png');
  assert.deepEqual(requests, ['https://media.retroachievements.org/Images/108450.png']);
  assert.equal(artwork.contentType, 'image/png');
  assert.equal(artwork.body.length, 4);
  assert.match(artwork.cacheControl, /max-age=86400/);
});

test('rejects invalid paths and non-image provider responses', async () => {
  const client = new RetroAchievementsMediaClient({
    fetchImpl: async () => new Response('not an image', { status: 200, headers: { 'Content-Type': 'text/html' } }),
  });

  await assert.rejects(() => client.get('https://example.com/image.png'), (error) => (
    error instanceof RetroAchievementsMediaError
    && error.code === 'RA_MEDIA_INVALID'
    && error.statusCode === 400
  ));
  await assert.rejects(() => client.get('/Images/108450.png'), (error) => (
    error instanceof RetroAchievementsMediaError
    && error.code === 'RA_MEDIA_INVALID_TYPE'
  ));
});
