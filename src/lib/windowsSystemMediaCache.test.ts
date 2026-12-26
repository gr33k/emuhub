import { afterEach, expect, it, vi } from 'vitest';
vi.mock('@/config/api', () => ({
  assetUrl: (system: string, kind: string, filename = 'default.png') => `/data/${system}/${kind === 'logo' ? 'logos' : `${kind}s`}/${filename}`,
  videoUrl: (system: string, id: string) => `/data/${system}/videos/${id}.mp4`,
}));
import { startWindowsSystemMediaSync, syncWindowsSystemMedia, systemMediaItems, WINDOWS_SYSTEM_MEDIA_NAVIGATION_EVENT } from './windowsSystemMediaCache';

afterEach(() => vi.unstubAllGlobals());

it('downloads only system-wheel assets and prioritizes the selected system', () => {
  const urls = systemMediaItems(['nes', 'snes', 'nes', '__favorites__', '../bad'], 'snes').map((item) => item.url);
  expect(urls).toEqual([
    '/data/snes/logos/default.png',
    '/data/main/backgrounds/snes.png',
    '/data/main/corners/snes.png',
    '/data/main/videos/snes.mp4',
    '/data/nes/logos/default.png',
    '/data/main/backgrounds/nes.png',
    '/data/main/corners/nes.png',
    '/data/main/videos/nes.mp4',
  ]);
  expect(urls.some((url) => /\/data\/(?:nes|snes)\/(?:backgrounds|corners|videos)\//.test(url))).toBe(false);
});

it('checks remaining logos before downloading their larger art and videos', () => {
  const urls = systemMediaItems(['a', 'b', 'c'], 'a').map((item) => item.url);
  expect(urls.slice(4, 6)).toEqual([
    '/data/b/logos/default.png',
    '/data/c/logos/default.png',
  ]);
  expect(urls.slice(-2)).toEqual([
    '/data/main/videos/b.mp4',
    '/data/main/videos/c.mp4',
  ]);
});

it('moves the newly selected system ahead of bulk media after navigation settles', async () => {
  const listeners = new Map<string, (event: Event) => void>();
  const timers = new Map<number, { callback: () => void; delay: number }>();
  let nextTimer = 0;
  const cache = {
    keys: async () => [],
    match: async () => undefined,
    put: async () => {},
  };
  vi.stubGlobal('window', {
    isSecureContext: true,
    caches: { open: async () => cache },
    location: { origin: 'https://emuhub.test' },
    setTimeout: (callback: () => void, delay: number) => {
      const id = ++nextTimer;
      timers.set(id, { callback, delay });
      return id;
    },
    clearTimeout: (id: number) => timers.delete(id),
    addEventListener: (name: string, listener: (event: Event) => void) => listeners.set(name, listener),
    removeEventListener: (name: string) => listeners.delete(name),
    dispatchEvent: () => true,
  });
  vi.stubGlobal('caches', { open: async () => cache });
  vi.stubGlobal('navigator', { serviceWorker: {
    getRegistration: async () => null,
    register: async () => ({}),
  } });
  const fetchMedia = vi.fn(async (_key: string) => new Response('data', { status: 200, headers: {
    'Content-Type': 'image/png', 'Content-Length': '4',
  } }));
  vi.stubGlobal('fetch', fetchMedia);
  const stop = startWindowsSystemMediaSync({
    systemIds: ['nes', 'msx'], selectedId: 'nes', revision: 'v1', refreshId: 0,
  });
  listeners.get(WINDOWS_SYSTEM_MEDIA_NAVIGATION_EVENT)?.({
    type: WINDOWS_SYSTEM_MEDIA_NAVIGATION_EVENT, detail: { selectedId: 'msx' },
  } as unknown as Event);
  expect([...timers.values()].map((timer) => timer.delay)).toEqual([550]);
  timers.values().next().value?.callback();
  for (let attempt = 0; attempt < 30 && !fetchMedia.mock.calls.length; attempt++) await Promise.resolve();
  expect(fetchMedia).toHaveBeenCalled();
  expect(fetchMedia.mock.calls[0][0]).toBe('https://emuhub.test/data/msx/logos/default.png');
  stop();
});

it('resumes after route remount without rechecking completed files and honors manual refresh', async () => {
  const stored = new Map<string, Response>();
  const cache = {
    keys: async () => [...stored.keys()].map((key) => new Request(key)),
    match: async (key: string | Request) => stored.get(typeof key === 'string' ? key : key.url)?.clone(),
    put: async (key: string, response: Response) => { stored.set(key, response.clone()); },
    delete: async (key: Request) => stored.delete(key.url),
  };
  const fetchMedia = vi.fn(async (key: string, init: RequestInit) => {
    if (init.headers instanceof Headers && init.headers.has('If-None-Match')) {
      return new Response(null, { status: 304 });
    }
    return new Response('data', { status: 200, headers: {
      'Content-Type': key.endsWith('.mp4') ? 'video/mp4' : 'image/png',
      'Content-Length': '4',
      ETag: 'v1',
    } });
  });
  vi.stubGlobal('window', {
    isSecureContext: true,
    caches: { open: async () => cache },
    location: { origin: 'https://emuhub.test' },
    setTimeout: (callback: () => void) => setTimeout(callback, 0),
    clearTimeout,
    dispatchEvent: () => true,
  });
  vi.stubGlobal('caches', { open: async () => cache });
  vi.stubGlobal('navigator', { serviceWorker: {
    getRegistration: async () => null,
    register: async () => ({}),
  } });
  vi.stubGlobal('fetch', fetchMedia);
  const options = { systemIds: ['nes'], selectedId: 'nes', revision: 'visit-1', refreshId: 0 };
  await syncWindowsSystemMedia(options, new AbortController().signal);
  expect(fetchMedia).toHaveBeenCalledTimes(4);
  await syncWindowsSystemMedia(options, new AbortController().signal);
  expect(fetchMedia).toHaveBeenCalledTimes(4);
  await syncWindowsSystemMedia({ ...options, refreshId: 1 }, new AbortController().signal);
  expect(fetchMedia).toHaveBeenCalledTimes(8);
  expect(stored.size).toBe(4);
});
