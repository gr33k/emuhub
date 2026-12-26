const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const {
  buildVideoFilter,
  isFreshCache,
  normalizeTargetAspectMilli,
  resolveWebOsVideoPaths,
  targetDimensions,
} = require('./webos-media-cache');

test('LG fast-start cache accepts only data video paths and keeps cache outside active media', () => {
  const resolved = resolveWebOsVideoPaths('/data', '/data/main/videos/arcade.mp4');
  assert.deepEqual(resolved, {
    sourcePath: '/data/main/videos/arcade.mp4',
    cachePath: '/data/.client-media/lg-webos/baseline-aac-v3-square-pixels/source/main/videos/arcade.mp4',
    targetAspectMilli: null,
  });
  assert.deepEqual(
    resolveWebOsVideoPaths('/data', '/data/main/videos/arcade.mp4?fit=1730'),
    {
      sourcePath: '/data/main/videos/arcade.mp4',
      cachePath: '/data/.client-media/lg-webos/baseline-aac-v3-square-pixels/fit-1730/main/videos/arcade.mp4',
      targetAspectMilli: 1730,
    },
  );
  assert.deepEqual(
    resolveWebOsVideoPaths('/data', '/data/arcade/videos/1943.mp4?fit=1730'),
    {
      sourcePath: '/data/arcade/videos/1943.mp4',
      cachePath: '/data/.client-media/lg-webos/baseline-aac-v2/fit-1730/arcade/videos/1943.mp4',
      targetAspectMilli: 1730,
    },
  );
  assert.equal(resolveWebOsVideoPaths('/data', '/data/main/backgrounds/arcade.mp4'), null);
  assert.equal(resolveWebOsVideoPaths('/data', '/data/main/videos/../../config/users.mp4'), null);
  assert.equal(resolveWebOsVideoPaths('/data', '/roms/nes/game.mp4'), null);
});

test('LG layout aspect variants are bounded and produce even decoder dimensions', () => {
  assert.equal(normalizeTargetAspectMilli('1730'), 1730);
  assert.equal(normalizeTargetAspectMilli('1730oops'), null);
  assert.equal(normalizeTargetAspectMilli('400'), null);
  assert.deepEqual(targetDimensions(1730), { width: 640, height: 370 });
  assert.deepEqual(targetDimensions(1000), { width: 480, height: 480 });
  assert.equal(buildVideoFilter(1730), 'scale=640:370,setsar=1');
  assert.equal(
    buildVideoFilter(null),
    "scale='min(1280,iw)':-2:force_original_aspect_ratio=decrease",
  );
});

test('LG fast-start cache freshness follows source modification time', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'emuhub-webos-media-'));
  const source = path.join(root, 'source.mp4');
  const cache = path.join(root, 'cache.mp4');
  try {
    fs.writeFileSync(source, Buffer.alloc(300));
    fs.writeFileSync(cache, Buffer.alloc(300));
    const now = Date.now();
    fs.utimesSync(source, now / 1000, now / 1000);
    fs.utimesSync(cache, (now + 1000) / 1000, (now + 1000) / 1000);
    assert.equal(isFreshCache(source, cache), true);
    fs.utimesSync(source, (now + 2000) / 1000, (now + 2000) / 1000);
    assert.equal(isFreshCache(source, cache), false);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});
