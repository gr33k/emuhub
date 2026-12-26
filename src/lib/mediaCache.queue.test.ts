import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const client = vi.hoisted(() => ({ family: 'web' }));
vi.mock('@/lib/clientPerformance', () => ({ getClientRuntimeProfile: () => client }));
let requests: string[];
let images: Array<{ onload?: () => void; complete: boolean; naturalWidth: number; naturalHeight: number }>;

beforeEach(() => {
  vi.resetModules();
  vi.useFakeTimers();
  client.family = 'web';
  requests = [];
  images = [];
  vi.stubGlobal('Image', class {
    complete = false;
    naturalWidth = 0;
    naturalHeight = 0;
    onload?: () => void;
    onerror?: () => void;
    set src(url: string) { requests.push(url); images.push(this); }
  });
});
afterEach(() => { vi.clearAllTimers(); vi.useRealTimers(); vi.unstubAllGlobals(); });

it('replaces stale queued web catalog work without losing urgent selected media', async () => {
  const { preloadImages } = await import('./mediaCache');
  preloadImages(Array.from({ length: 200 }, (_, i) => `/old/${i}`), 200);
  preloadImages(['/selected'], 1, 'urgent');
  preloadImages(['/next/1', '/next/2'], 2, 'idle', { replaceIdle: true });
  await vi.advanceTimersByTimeAsync(0);
  expect(requests).toEqual(['/selected', '/next/1', '/next/2']);
});

it('replaces stale Windows idle logos when the selected wheel item changes', async () => {
  client.family = 'desktop-windows';
  const { preloadImages } = await import('./mediaCache');
  preloadImages(Array.from({ length: 80 }, (_, i) => `/old/${i}`), 80);
  preloadImages(['/selected'], 1, 'urgent', { replaceIdle: true });
  await vi.advanceTimersByTimeAsync(0);
  expect(requests).toEqual(['/selected']);
});

it('gives a Windows game launch the network by stopping wheel artwork requests', async () => {
  client.family = 'desktop-windows';
  const { beginWindowsGameLaunch, endWindowsGameLaunch, preloadImages } = await import('./mediaCache');
  preloadImages(Array.from({ length: 20 }, (_, i) => `/logo/${i}`), 20);
  await vi.advanceTimersByTimeAsync(0);
  expect(requests.filter(Boolean)).toEqual(['/logo/0', '/logo/1']);

  beginWindowsGameLaunch();
  expect(requests.filter((url) => url === '')).toHaveLength(2);
  preloadImages(['/new-logo'], 1, 'urgent');
  await vi.advanceTimersByTimeAsync(0);
  expect(requests.filter(Boolean)).toEqual(['/logo/0', '/logo/1']);

  endWindowsGameLaunch();
  preloadImages(['/new-logo'], 1, 'urgent');
  await vi.advanceTimersByTimeAsync(0);
  expect(requests.filter(Boolean).at(-1)).toBe('/new-logo');
});

it('prepares a revisioned Windows wallpaper once and reuses its bounded render URL', async () => {
  client.family = 'desktop-windows';
  const fetch = vi.fn(async () => ({ ok: true, blob: async () => new Blob(['image']) }));
  vi.stubGlobal('fetch', fetch);
  vi.stubGlobal('URL', {
    createObjectURL: vi.fn(() => 'blob:prepared-wallpaper'),
    revokeObjectURL: vi.fn(),
  });
  const { preloadImages, loadRenderableImageUrl, getCachedRenderableImageUrl } = await import('./mediaCache');
  const url = '/data/main/backgrounds/nes.png?v=one';
  preloadImages([url], 1, 'urgent');
  await vi.advanceTimersByTimeAsync(0);
  const image = images.at(-1)!;
  expect(requests).toEqual(['blob:prepared-wallpaper']);
  image.complete = true; image.naturalWidth = 1920; image.naturalHeight = 1080;
  image.onload?.();
  await vi.advanceTimersByTimeAsync(0);
  expect(getCachedRenderableImageUrl(url)).toBe('blob:prepared-wallpaper');
  expect(await loadRenderableImageUrl(url, 'urgent')).toBe('blob:prepared-wallpaper');
  expect(requests).toHaveLength(1);
  expect(fetch).toHaveBeenCalledTimes(1);
  expect(fetch).toHaveBeenCalledWith(url, { cache: 'force-cache', signal: expect.any(AbortSignal) });
});

it('retains active requests and keeps the existing preload concurrency bound', async () => {
  const { preloadImages } = await import('./mediaCache');
  preloadImages(Array.from({ length: 8 }, (_, i) => `/old/${i}`), 8);
  await vi.advanceTimersByTimeAsync(0);
  expect(requests).toEqual(['/old/0', '/old/1', '/old/2', '/old/3']);
  preloadImages(['/next'], 1, 'idle', { replaceIdle: true });
  preloadImages(['/selected'], 1, 'urgent');
  await vi.advanceTimersByTimeAsync(0);
  expect(requests).toEqual(['/old/0', '/old/1', '/old/2', '/old/3', '/selected']);
  images[0].onload?.();
  images[1].onload?.();
  await vi.advanceTimersByTimeAsync(0);
  expect(requests.at(-1)).toBe('/next');
  expect(requests).not.toContain('/old/4');
});

it.each(['ios', 'desktop-macos', 'webos', 'fire-tv', 'android'])(
  'does not replace the %s client queue', async family => {
    client.family = family;
    const { preloadImages } = await import('./mediaCache');
    preloadImages(['/original'], 1);
    preloadImages(['/next'], 1, 'idle', { replaceIdle: true });
    await vi.advanceTimersByTimeAsync(0);
    expect(requests[0]).toBe('/original');
  },
);

it('does not treat an evicted web image as still decoded, and prepares it again', async () => {
  const { isImageLoaded, loadImage } = await import('./mediaCache');
  for (let i = 0; i < 70; i++) {
    const pending = loadImage(`/logo/${i}`);
    const image = images.at(-1)!;
    image.complete = true; image.naturalWidth = 600; image.naturalHeight = 300;
    image.onload?.();
    await pending;
  }
  expect(isImageLoaded('/logo/0')).toBe(false);
  expect(isImageLoaded('/logo/69')).toBe(true);
  void loadImage('/logo/0');
  expect(requests).toHaveLength(71);
});

it('a cache clear cannot be repopulated by an old in-flight web decode', async () => {
  const { clearMediaCache, isImageLoaded, loadImage } = await import('./mediaCache');
  const pending = loadImage('/old?v=one');
  clearMediaCache();
  const image = images[0];
  image.complete = true; image.naturalWidth = 600; image.naturalHeight = 300;
  image.onload?.();
  expect(await pending).toBe(false);
  expect(isImageLoaded('/old?v=one')).toBe(false);
});
