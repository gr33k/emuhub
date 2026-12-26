import { assetUrl, videoUrl } from '@/config/api';

const CACHE_NAME = 'emuhub-system-wheel-media-v1';
const MAX_ITEM_BYTES = 32 * 1024 * 1024;
const MAX_TOTAL_BYTES = 1200 * 1024 * 1024;
const QUIET_MS = 2500;
const BETWEEN_FILES_MS = 750;
export const WINDOWS_SYSTEM_MEDIA_REFRESH_EVENT = 'emuhub:windows-system-media-refresh';
export const WINDOWS_SYSTEM_MEDIA_UPDATED_EVENT = 'emuhub:windows-system-media-updated';
export const WINDOWS_SYSTEM_MEDIA_STATUS_EVENT = 'emuhub:windows-system-media-status';
export const WINDOWS_SYSTEM_MEDIA_NAVIGATION_EVENT = 'emuhub:windows-system-media-navigation';

type MediaItem = { url: string; video: boolean };
type SyncOptions = { systemIds: string[]; selectedId: string | null; revision: string; refreshId: number; onStatus?: (status: string) => void };
let checkedVersion = '';
const checkedThisVisit = new Set<string>();

export function systemMediaItems(systemIds: string[], selectedId: string | null): MediaItem[] {
  const valid = [...new Set(systemIds.filter((id) => /^[A-Za-z0-9_-]+$/.test(id) && id !== '__favorites__'))];
  if (selectedId && valid.includes(selectedId)) valid.unshift(...valid.splice(valid.indexOf(selectedId), 1));
  const forSystem = (id: string): MediaItem[] => [
    { url: assetUrl(id, 'logo'), video: false },
    { url: assetUrl('main', 'background', `${id}.png`), video: false },
    { url: assetUrl('main', 'corner', `${id}.png`), video: false },
    { url: videoUrl('main', id), video: true },
  ];
  if (!valid.length) return [];
  const [first, ...remaining] = valid;
  // Finish visible media first, then make every other logo available before
  // transferring wallpapers and videos that can be several megabytes each.
  return [
    ...forSystem(first),
    ...remaining.map((id) => forSystem(id)[0]),
    ...remaining.flatMap((id) => forSystem(id).slice(1, 3)),
    ...remaining.map((id) => forSystem(id)[3]),
  ];
}

function responseSize(response: Response): number {
  const length = Number(response.headers.get('Content-Length'));
  return Number.isFinite(length) && length > 0 ? length : 0;
}

function idle(signal: AbortSignal, delay: number): Promise<void> {
  return new Promise((resolve) => {
    if (signal.aborted) return resolve();
    const timer = window.setTimeout(resolve, delay);
    signal.addEventListener('abort', () => { window.clearTimeout(timer); resolve(); }, { once: true });
  });
}

export async function syncWindowsSystemMedia(options: SyncOptions, signal: AbortSignal, startIndex = 0, onAdvance?: (index: number) => void): Promise<void> {
  if (!('serviceWorker' in navigator) || !('caches' in window) || !window.isSecureContext) return;
  const version = `${options.revision}\u0000${options.refreshId}`;
  if (checkedVersion !== version) {
    checkedVersion = version;
    checkedThisVisit.clear();
  }
  const priorWorker = await navigator.serviceWorker.getRegistration('/');
  const priorScript = priorWorker?.active?.scriptURL || priorWorker?.waiting?.scriptURL || priorWorker?.installing?.scriptURL;
  if (priorScript && !priorScript.endsWith('/system-wheel-media-sw.js')) {
    options.onStatus?.('Another offline worker owns this page; system media cache paused');
    return;
  }
  await navigator.serviceWorker.register('/system-wheel-media-sw.js', { scope: '/', updateViaCache: 'none' });
  if (signal.aborted) return;
  const cache = await caches.open(CACHE_NAME);
  const items = systemMediaItems(options.systemIds, options.selectedId);
  const allowed = new Set(items.map((item) => new URL(item.url, window.location.origin).href));
  let total = 0;
  for (const request of await cache.keys()) {
    if (signal.aborted) return;
    if (!allowed.has(request.url)) {
      await cache.delete(request);
      continue;
    }
    const existing = await cache.match(request);
    if (existing) total += responseSize(existing);
  }

  for (let index = startIndex; index < items.length; index++) {
    const item = items[index];
    if (signal.aborted) return;
    const key = new URL(item.url, window.location.origin).href;
    if (checkedThisVisit.has(key)) {
      onAdvance?.(index + 1);
      continue;
    }
    const existing = await cache.match(key);
    const headers = new Headers({ 'X-EmuHub-System-Media-Sync': '1' });
    if (existing?.headers.get('ETag')) headers.set('If-None-Match', existing.headers.get('ETag')!);
    else if (existing?.headers.get('Last-Modified')) headers.set('If-Modified-Since', existing.headers.get('Last-Modified')!);
    try {
      const response = await fetch(key, { cache: 'no-store', headers, signal });
      if (response.status === 304 || response.status === 404) checkedThisVisit.add(key);
      if (response.ok && response.status === 200) {
        const size = responseSize(response);
        const type = response.headers.get('Content-Type') || '';
        const validType = item.video ? type.startsWith('video/') : type.startsWith('image/');
        if (validType && size > 0 && size <= MAX_ITEM_BYTES && total - (existing ? responseSize(existing) : 0) + size <= MAX_TOTAL_BYTES) {
          const oldValidator = existing?.headers.get('ETag') || existing?.headers.get('Last-Modified');
          const newValidator = response.headers.get('ETag') || response.headers.get('Last-Modified');
          try {
            await cache.put(key, response);
          } catch {
            options.onStatus?.('System media storage is full; cached files are intact');
            return;
          }
          total += size - (existing ? responseSize(existing) : 0);
          if (existing && oldValidator !== newValidator) {
            window.dispatchEvent(new CustomEvent(WINDOWS_SYSTEM_MEDIA_UPDATED_EVENT, { detail: { url: key } }));
          }
          checkedThisVisit.add(key);
        } else {
          checkedThisVisit.add(key);
          void response.body?.cancel().catch(() => {});
        }
      }
    } catch {
      if (signal.aborted) return;
      // A failed transfer retains the last good local response.
    }
    onAdvance?.(index + 1);
    if ((index + 1) % 4 === 0) options.onStatus?.(`Checking system media ${index + 1}/${items.length}`);
    await idle(signal, index < 4 ? 250 : BETWEEN_FILES_MS);
  }
  const cachedCount = (await cache.keys()).length;
  options.onStatus?.(`${cachedCount} system media files stored locally`);
}

export function startWindowsSystemMediaSync(options: SyncOptions): () => void {
  let currentOptions = options;
  let controller = new AbortController();
  let cursor = 0;
  let stopped = false;
  let activeRun: Promise<void> | null = null;
  let runTimer: number;
  let scheduleGeneration = 0;
  const schedule = (delay: number) => {
    const generation = ++scheduleGeneration;
    window.clearTimeout(runTimer);
    runTimer = window.setTimeout(() => {
      if (stopped) return;
      void (async () => {
        if (activeRun) await activeRun;
        if (stopped || generation !== scheduleGeneration) return;
        controller = new AbortController();
        const runController = controller;
        activeRun = syncWindowsSystemMedia(currentOptions, runController.signal, cursor, (next) => {
          if (!runController.signal.aborted) cursor = next;
        }).catch(() => {});
        await activeRun;
        activeRun = null;
      })();
    }, delay);
  };
  schedule(1800);
  const pause = (event: Event) => {
    // First paint and navigation always outrank the background queue.
    controller.abort();
    if (event.type === WINDOWS_SYSTEM_MEDIA_NAVIGATION_EVENT) {
      const selectedId = (event as CustomEvent<{ selectedId?: string }>).detail?.selectedId;
      if (selectedId && currentOptions.systemIds.includes(selectedId) && selectedId !== currentOptions.selectedId) {
        currentOptions = { ...currentOptions, selectedId };
        cursor = 0;
      }
      // A short stop after the last wheel step lets the selected system lead
      // without restarting a bulk transfer on every controller input.
      schedule(550);
    } else {
      schedule(QUIET_MS);
    }
  };
  window.addEventListener('keydown', pause);
  window.addEventListener('pointerdown', pause);
  window.addEventListener(WINDOWS_SYSTEM_MEDIA_NAVIGATION_EVENT, pause);
  return () => {
    stopped = true;
    controller.abort();
    window.clearTimeout(runTimer);
    window.removeEventListener('keydown', pause);
    window.removeEventListener('pointerdown', pause);
    window.removeEventListener(WINDOWS_SYSTEM_MEDIA_NAVIGATION_EVENT, pause);
  };
}
