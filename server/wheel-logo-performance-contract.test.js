const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const repoRoot = path.resolve(__dirname, '..');
const read = (relativePath) => fs.readFileSync(path.join(repoRoot, relativePath), 'utf8');

test('wheel video warming is limited to selected-item previews', () => {
  const systemWheel = read('src/pages/SystemWheel.tsx');
  const gameWheel = read('src/pages/GameWheel.tsx');
  assert.match(systemWheel, /preloadVideos\(\[withCacheBust\(videoUrl\('main', activeSystemId\)[\s\S]{0,90}\], 1, 'urgent'\)/);
  assert.match(systemWheel, /preloadVideos\(\[withCacheBust\(videoUrl\(activeSystemId, firstKey\)[\s\S]{0,90}\], 1, 'idle'\)/);
  assert.doesNotMatch(gameWheel, /preloadVideos|preloadVideoUrls/);
});

test('revisioned theme images receive immutable persistent cache headers', () => {
  const source = read('server/server.js');
  assert.match(source, /isImage && hasRevision[\s\S]{0,120}max-age=31536000, immutable/);
  assert.match(source, /max-age=300, stale-while-revalidate=86400/);
});

test('wheel image preloading uses bounded queues and client-specific concurrency', () => {
  const cacheSource = read('src/lib/mediaCache.ts');
  const wheelSource = read('src/components/HyperspinWheel.tsx');
  assert.match(cacheSource, /MAX_IMAGE_PRELOAD_QUEUE = 120/);
  assert.match(cacheSource, /family === 'webos' \|\| family === 'fire-tv'\) return 2/);
  assert.match(cacheSource, /family === 'ios' \|\| family === 'android'\) return 4/);
  assert.match(cacheSource, /return 6/);
  assert.match(wheelSource, /items\.length <= 96/);
  assert.match(wheelSource, /items\.length <= 320/);
  assert.match(wheelSource, /preloadImages\(urls, 320, 'idle'\)/);
});

test('wheel image warming is bounded and does not block the first reveal', () => {
  const cacheSource = read('src/lib/mediaCache.ts');
  const pageSource = read('src/pages/SystemWheel.tsx');
  assert.match(cacheSource, /MAX_IMAGE_PRELOAD_QUEUE = 120/);
  assert.match(cacheSource, /if \(family === 'webos' \|\| family === 'fire-tv'\) return 2/);
  assert.match(cacheSource, /if \(family === 'ios' \|\| family === 'android'\) return 4/);
  assert.match(cacheSource, /return 6/);
  assert.match(pageSource, /preloadImages\(logoUrls\.slice\(0, 18\), 18, 'urgent'\)/);
  assert.doesNotMatch(pageSource, /preloadImagesAndWait\(/);
});
