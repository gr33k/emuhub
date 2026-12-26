// Windows desktop only. Keep this worker's interception narrower than the hosted game wheel.
const SYSTEM_MEDIA_CACHE = 'emuhub-system-wheel-media-v1';
const MAX_ITEM_BYTES = 32 * 1024 * 1024;
const MAX_TOTAL_BYTES = 1200 * 1024 * 1024;

function systemMediaKey(rawUrl) {
  const url = new URL(rawUrl);
  if (url.origin !== self.location.origin) return null;
  const path = url.pathname;
  const systemLogo = /^\/data\/[A-Za-z0-9_-]+\/logos\/default\.png$/i.test(path);
  const mainArt = /^\/data\/main\/(?:backgrounds|corners)\/[A-Za-z0-9_-]+\.png$/i.test(path);
  const mainVideo = /^\/data\/main\/videos\/[A-Za-z0-9_-]+\.mp4$/i.test(path);
  if (!systemLogo && !mainArt && !mainVideo) return null;
  return `${url.origin}${path}`;
}

function videoRange(response, rangeHeader) {
  const match = /^bytes=(\d*)-(\d*)$/i.exec(rangeHeader || '');
  if (!match) return null;
  return response.blob().then((blob) => {
    const start = match[1] ? Number(match[1]) : Math.max(0, blob.size - Number(match[2]));
    const end = match[1] && match[2] ? Math.min(blob.size - 1, Number(match[2])) : blob.size - 1;
    if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start > end || start >= blob.size) {
      return new Response(null, { status: 416, headers: { 'Content-Range': `bytes */${blob.size}` } });
    }
    const slice = blob.slice(start, end + 1);
    return new Response(slice, {
      status: 206,
      headers: {
        'Content-Type': response.headers.get('Content-Type') || 'video/mp4',
        'Content-Length': String(slice.size),
        'Content-Range': `bytes ${start}-${end}/${blob.size}`,
        'Accept-Ranges': 'bytes',
      },
    });
  });
}

async function storeVisibleImage(cache, key, response) {
  const size = Number(response.headers.get('Content-Length'));
  if (!response.ok || response.status !== 200 || !response.headers.get('Content-Type')?.startsWith('image/')
      || !Number.isFinite(size) || size <= 0 || size > MAX_ITEM_BYTES) return;
  if (await cache.match(key)) return;
  let total = 0;
  for (const request of await cache.keys()) {
    const stored = await cache.match(request);
    total += Number(stored?.headers.get('Content-Length')) || 0;
    if (total + size > MAX_TOTAL_BYTES) return;
  }
  await cache.put(key, response);
}

self.addEventListener('install', (event) => event.waitUntil(self.skipWaiting()));
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));
self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET' || request.headers.has('X-EmuHub-System-Media-Sync')) return;
  const key = systemMediaKey(request.url);
  if (!key) return;
  event.respondWith((async () => {
    const cache = await caches.open(SYSTEM_MEDIA_CACHE);
    const cached = await cache.match(key);
    if (cached) {
      const range = request.headers.get('Range');
      if (range && key.endsWith('.mp4')) return videoRange(cached, range);
      return cached;
    }
    // The visible request remains first priority. Save its complete images in
    // the background so a second wheel visit does not wait for the bulk queue.
    const response = await fetch(request);
    if (!key.endsWith('.mp4')) event.waitUntil(storeVisibleImage(cache, key, response.clone()).catch(() => {}));
    return response;
  })());
});
