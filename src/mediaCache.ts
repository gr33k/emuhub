import { getClientRuntimeProfile } from '@/lib/clientPerformance';

type ImageStatus = 'loading' | 'loaded' | 'failed';
type VideoStatus = 'loading' | 'loaded' | 'failed';
export type PreloadPriority = 'idle' | 'urgent';

const imageStatus = new Map<string, ImageStatus>();
const imagePromises = new Map<string, Promise<boolean>>();
const imageObjectUrls = new Map<string, string>();
const imageObjectUrlLastUsed = new Map<string, number>();
const imageObjectUrlPromises = new Map<string, Promise<string | null>>();
const videoStatus = new Map<string, VideoStatus>();
const videoPromises = new Map<string, Promise<boolean>>();
const imagePreloadQueue = new Map<string, PreloadPriority>();
const videoPreloadQueue = new Map<string, PreloadPriority>();
let activeImagePreloads = 0;
let activeVideoPreloads = 0;
let imageDrainScheduled = false;
let videoDrainScheduled = false;
let imageDrainPriority: PreloadPriority | null = null;
let videoDrainPriority: PreloadPriority | null = null;
let cancelImageDrain: (() => void) | null = null;
let cancelVideoDrain: (() => void) | null = null;
const MAX_VIDEO_PRELOAD_CONCURRENCY = 1;
const MAX_IMAGE_PRELOAD_QUEUE = 120;
const MAX_VIDEO_PRELOAD_QUEUE = 36;
const MAX_WEBOS_RENDERABLE_IMAGE_CACHE = 8;

function maxImagePreloadConcurrency(): number {
  const { family } = getClientRuntimeProfile();
  if (family === 'webos' || family === 'fire-tv') return 2;
  if (family === 'ios' || family === 'android') return 4;
  return 6;
}

function touchRenderableImage(url: string) {
  imageObjectUrlLastUsed.set(url, Date.now());
}

function trimWebOsRenderableImageCache() {
  if (getClientRuntimeProfile().family !== 'webos') return;
  while (imageObjectUrls.size > MAX_WEBOS_RENDERABLE_IMAGE_CACHE) {
    let oldestUrl = '';
    let oldestUsedAt = Number.POSITIVE_INFINITY;
    for (const [url, usedAt] of imageObjectUrlLastUsed) {
      if (usedAt < oldestUsedAt) {
        oldestUrl = url;
        oldestUsedAt = usedAt;
      }
    }
    if (!oldestUrl) break;
    const objectUrl = imageObjectUrls.get(oldestUrl);
    if (objectUrl) URL.revokeObjectURL(objectUrl);
    imageObjectUrls.delete(oldestUrl);
    imageObjectUrlLastUsed.delete(oldestUrl);
    imageStatus.delete(oldestUrl);
  }
}

function videoPreloadsEnabled(): boolean {
  // LG documents only one supported HTML video decoder at a time. Detached
  // metadata preload elements can starve the visible wheel video on webOS.
  return getClientRuntimeProfile().family !== 'webos';
}

function scheduleWork(task: () => void, priority: PreloadPriority = 'idle'): () => void {
  if (priority === 'urgent') {
    const timer = window.setTimeout(task, 0);
    return () => window.clearTimeout(timer);
  }
  const ric = window.requestIdleCallback;
  if (typeof ric === 'function') {
    const handle = ric(task, { timeout: 700 });
    return () => window.cancelIdleCallback?.(handle);
  }
  const timer = window.setTimeout(task, 0);
  return () => window.clearTimeout(timer);
}

function priorityRank(priority: PreloadPriority): number {
  return priority === 'urgent' ? 0 : 1;
}

function trimQueue(queue: Map<string, PreloadPriority>, maxSize: number) {
  if (queue.size <= maxSize) return;
  const entries = [...queue.entries()]
    .sort((a, b) => priorityRank(a[1]) - priorityRank(b[1]));
  queue.clear();
  for (const [url, priority] of entries.slice(0, maxSize)) {
    queue.set(url, priority);
  }
}

function scheduleImageDrain(priority: PreloadPriority = 'idle') {
  if (imageDrainScheduled) {
    if (priorityRank(priority) >= priorityRank(imageDrainPriority || 'idle')) return;
    cancelImageDrain?.();
  }
  imageDrainScheduled = true;
  imageDrainPriority = priority;
  cancelImageDrain = scheduleWork(() => {
    imageDrainScheduled = false;
    imageDrainPriority = null;
    cancelImageDrain = null;
    drainImageQueue();
  }, priority);
}

function scheduleVideoDrain(priority: PreloadPriority = 'idle') {
  if (videoDrainScheduled) {
    if (priorityRank(priority) >= priorityRank(videoDrainPriority || 'idle')) return;
    cancelVideoDrain?.();
  }
  videoDrainScheduled = true;
  videoDrainPriority = priority;
  cancelVideoDrain = scheduleWork(() => {
    videoDrainScheduled = false;
    videoDrainPriority = null;
    cancelVideoDrain = null;
    drainVideoQueue();
  }, priority);
}

function takeNextQueuedUrl(queue: Map<string, PreloadPriority>): { url: string; priority: PreloadPriority } | null {
  let selectedUrl = '';
  let selectedPriority: PreloadPriority | null = null;
  for (const [url, priority] of queue.entries()) {
    if (!selectedPriority || priorityRank(priority) < priorityRank(selectedPriority)) {
      selectedUrl = url;
      selectedPriority = priority;
      if (priority === 'urgent') break;
    }
  }
  if (!selectedUrl) return null;
  queue.delete(selectedUrl);
  return { url: selectedUrl, priority: selectedPriority || 'idle' };
}

function queuedImagePriority(): PreloadPriority {
  return [...imagePreloadQueue.values()].includes('urgent') ? 'urgent' : 'idle';
}

function drainImageQueue() {
  const maxConcurrent = maxImagePreloadConcurrency();
  let yieldedToUrgent = false;
  while (activeImagePreloads < maxConcurrent) {
    const next = takeNextQueuedUrl(imagePreloadQueue);
    if (!next) break;
    // Leave a slot for newly selected wheel art while background catalog
    // warming is in flight, especially on embedded clients with small pools.
    if (next.priority === 'idle' && activeImagePreloads >= Math.max(1, maxConcurrent - 2)) {
      imagePreloadQueue.set(next.url, next.priority);
      yieldedToUrgent = true;
      break;
    }
    if (imageStatus.get(next.url) === 'loaded' || imageStatus.get(next.url) === 'loading') continue;
    activeImagePreloads += 1;
    loadImage(next.url, next.priority).finally(() => {
      activeImagePreloads = Math.max(0, activeImagePreloads - 1);
      if (imagePreloadQueue.size) scheduleImageDrain(queuedImagePriority());
    });
  }
  if (!yieldedToUrgent && imagePreloadQueue.size && activeImagePreloads < maxConcurrent) {
    scheduleImageDrain(queuedImagePriority());
  }
}

function drainVideoQueue() {
  while (activeVideoPreloads < MAX_VIDEO_PRELOAD_CONCURRENCY) {
    const next = takeNextQueuedUrl(videoPreloadQueue);
    if (!next) break;
    if (videoStatus.get(next.url) === 'loaded' || videoStatus.get(next.url) === 'loading') continue;
    activeVideoPreloads += 1;
    loadVideo(next.url).finally(() => {
      activeVideoPreloads = Math.max(0, activeVideoPreloads - 1);
      if (videoPreloadQueue.size) scheduleVideoDrain('idle');
    });
  }
  if (videoPreloadQueue.size && activeVideoPreloads < MAX_VIDEO_PRELOAD_CONCURRENCY) {
    scheduleVideoDrain('idle');
  }
}

export function isImageLoaded(url: string | undefined | null): boolean {
  return Boolean(url && imageStatus.get(url) === 'loaded');
}

export function getCachedRenderableImageUrl(url: string | undefined | null): string {
  if (!url) return '';
  const cached = imageObjectUrls.get(url) || '';
  if (cached) touchRenderableImage(url);
  return cached;
}

export function loadImage(url: string | undefined | null, priority: PreloadPriority = 'idle'): Promise<boolean> {
  if (!url) return Promise.resolve(false);
  if (imageStatus.get(url) === 'loaded') return Promise.resolve(true);
  const inflight = imagePromises.get(url);
  if (inflight) return inflight;

  imageStatus.set(url, 'loading');
  const promise = new Promise<boolean>((resolve) => {
    const img = new Image();
    img.decoding = 'async';
    if ('fetchPriority' in img) {
      try {
        img.fetchPriority = priority === 'urgent' ? 'high' : 'low';
      } catch {
        // Older embedded browsers may expose but reject fetchPriority.
      }
    }
    const finish = (ok: boolean) => {
      imageStatus.set(url, ok ? 'loaded' : 'failed');
      imagePromises.delete(url);
      resolve(ok);
    };
    img.onload = () => {
      if (typeof img.decode === 'function') {
        img.decode()
          .then(() => finish(true))
          .catch(() => finish(true));
        return;
      }
      finish(true);
    };
    img.onerror = () => {
      imageStatus.set(url, 'failed');
      imagePromises.delete(url);
      resolve(false);
    };
    img.src = url;
    if (img.complete && img.naturalWidth > 0) {
      if (typeof img.decode === 'function') {
        img.decode()
          .then(() => finish(true))
          .catch(() => finish(true));
      } else {
        finish(true);
      }
    }
  });

  imagePromises.set(url, promise);
  return promise;
}

export function preloadImages(urls: Array<string | undefined | null>, limit = 16, priority: PreloadPriority = 'idle') {
  const pending = [...new Set(urls
    .filter((url): url is string => Boolean(
      url
      && imageStatus.get(url) !== 'loaded'
      && imageStatus.get(url) !== 'loading'
    )))]
    .slice(0, limit);
  if (!pending.length) return;

  for (const url of pending) {
    const existing = imagePreloadQueue.get(url);
    if (!existing || priorityRank(priority) < priorityRank(existing)) {
      imagePreloadQueue.set(url, priority);
    }
  }
  trimQueue(imagePreloadQueue, MAX_IMAGE_PRELOAD_QUEUE);
  scheduleImageDrain(priority);
}

export async function preloadImagesAndWait(
  urls: Array<string | undefined | null>,
  limit = 96,
  timeoutMs = 5_000,
): Promise<boolean> {
  const pending = [...new Set(urls.filter((url): url is string => Boolean(url)))].slice(0, limit);
  if (!pending.length) return true;

  let nextIndex = 0;
  const worker = async () => {
    while (nextIndex < pending.length) {
      const url = pending[nextIndex];
      nextIndex += 1;
      await loadImage(url, 'urgent');
    }
  };
  const completed = Promise.all(
    Array.from({ length: Math.min(maxImagePreloadConcurrency(), pending.length) }, worker),
  ).then(() => true);
  let timeoutId = 0;
  const timedOut = new Promise<boolean>((resolve) => {
    timeoutId = window.setTimeout(() => resolve(false), timeoutMs);
  });
  const result = await Promise.race([completed, timedOut]);
  window.clearTimeout(timeoutId);
  return result;
}

export function loadRenderableImageUrl(url: string | undefined | null, priority: PreloadPriority = 'idle'): Promise<string | null> {
  if (!url) return Promise.resolve(null);
  const cached = imageObjectUrls.get(url);
  if (cached) {
    touchRenderableImage(url);
    return Promise.resolve(cached);
  }
  const inflight = imageObjectUrlPromises.get(url);
  if (inflight) return inflight;

  const promise = (async () => {
    try {
      const response = await fetch(url, { cache: 'force-cache' });
      if (!response.ok) throw new Error(`Failed to fetch image: ${response.status}`);
      const blob = await response.blob();
      const objectUrl = URL.createObjectURL(blob);
      const decoded = await loadImage(objectUrl, priority);
      if (!decoded) {
        URL.revokeObjectURL(objectUrl);
        return null;
      }
      imageObjectUrls.set(url, objectUrl);
      touchRenderableImage(url);
      trimWebOsRenderableImageCache();
      imageStatus.set(url, 'loaded');
      return objectUrl;
    } catch {
      imageStatus.set(url, 'failed');
      return null;
    } finally {
      imageObjectUrlPromises.delete(url);
    }
  })();

  imageObjectUrlPromises.set(url, promise);
  return promise;
}

export function isVideoLoaded(url: string | undefined | null): boolean {
  return Boolean(url && videoStatus.get(url) === 'loaded');
}

export function loadVideo(url: string | undefined | null): Promise<boolean> {
  if (!url) return Promise.resolve(false);
  if (!videoPreloadsEnabled()) return Promise.resolve(false);
  if (videoStatus.get(url) === 'loaded') return Promise.resolve(true);
  const inflight = videoPromises.get(url);
  if (inflight) return inflight;

  videoStatus.set(url, 'loading');
  const promise = new Promise<boolean>((resolve) => {
    const video = document.createElement('video');
    video.preload = 'metadata';
    video.muted = true;
    video.playsInline = true;

    const cleanup = () => {
      video.onloadeddata = null;
      video.onerror = null;
      video.removeAttribute('src');
      video.load();
    };

    video.onloadeddata = () => {
      videoStatus.set(url, 'loaded');
      videoPromises.delete(url);
      cleanup();
      resolve(true);
    };

    video.onerror = () => {
      videoStatus.set(url, 'failed');
      videoPromises.delete(url);
      cleanup();
      resolve(false);
    };

    video.src = url;
    video.load();
  });

  videoPromises.set(url, promise);
  return promise;
}

export function preloadVideos(urls: Array<string | undefined | null>, limit = 6, priority: PreloadPriority = 'idle') {
  if (!videoPreloadsEnabled()) return;
  const pending = [...new Set(urls
    .filter((url): url is string => Boolean(
      url
      && videoStatus.get(url) !== 'loaded'
      && videoStatus.get(url) !== 'loading'
    )))]
    .slice(0, limit);
  if (!pending.length) return;

  for (const url of pending) {
    const existing = videoPreloadQueue.get(url);
    if (!existing || priorityRank(priority) < priorityRank(existing)) {
      videoPreloadQueue.set(url, priority);
    }
  }
  trimQueue(videoPreloadQueue, MAX_VIDEO_PRELOAD_QUEUE);
  scheduleVideoDrain(priority);
}

export function clearMediaCache() {
  imageStatus.clear();
  imagePromises.clear();
  for (const objectUrl of imageObjectUrls.values()) {
    URL.revokeObjectURL(objectUrl);
  }
  imageObjectUrls.clear();
  imageObjectUrlLastUsed.clear();
  imageObjectUrlPromises.clear();
  videoStatus.clear();
  videoPromises.clear();
  imagePreloadQueue.clear();
  videoPreloadQueue.clear();
  activeImagePreloads = 0;
  activeVideoPreloads = 0;
  imageDrainScheduled = false;
  videoDrainScheduled = false;
}
