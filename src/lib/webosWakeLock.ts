import { getClientRuntimeProfile } from './clientPerformance';

type WakeLockSentinelLike = {
  released: boolean;
  release: () => Promise<void>;
  addEventListener?: (type: 'release', listener: () => void, options?: AddEventListenerOptions) => void;
};

declare global {
  interface Window {
    __emuhubWebOsWakeLock?: {
      supported: boolean;
      state: 'idle' | 'requesting' | 'active' | 'released' | 'denied' | 'error';
      attempts: number;
      lastError: string;
      videoState: 'idle' | 'starting' | 'playing' | 'paused' | 'error';
      videoAttempts: number;
      videoLastError: string;
    };
  }
}

let installed = false;
let sentinel: WakeLockSentinelLike | null = null;
let keepAliveVideo: HTMLVideoElement | null = null;

export function installWebOsWakeLock() {
  if (installed || typeof window === 'undefined' || typeof document === 'undefined') return;
  if (getClientRuntimeProfile().family !== 'webos') return;
  installed = true;

  const wakeLock = (navigator as Navigator & { wakeLock?: {
    request?: (type: 'screen') => Promise<WakeLockSentinelLike>;
  } }).wakeLock;
  const diagnostics = {
    supported: typeof wakeLock?.request === 'function',
    state: 'idle' as const as 'idle' | 'requesting' | 'active' | 'released' | 'denied' | 'error',
    attempts: 0,
    lastError: '',
    videoState: 'idle' as const as 'idle' | 'starting' | 'playing' | 'paused' | 'error',
    videoAttempts: 0,
    videoLastError: '',
  };
  window.__emuhubWebOsWakeLock = diagnostics;

  const installVideoKeepAlive = () => {
    if (keepAliveVideo?.isConnected) return keepAliveVideo;
    const root = document.getElementById('root');
    if (root) {
      root.style.position = 'relative';
      root.style.zIndex = '1';
    }
    const video = document.createElement('video');
    video.id = 'emuhub-webos-screensaver-keepalive';
    video.src = '/client/webos/screensaver-keepalive.mp4';
    video.muted = true;
    video.defaultMuted = true;
    video.loop = true;
    video.autoplay = true;
    video.playsInline = true;
    video.preload = 'auto';
    video.setAttribute('aria-hidden', 'true');
    video.setAttribute('tabindex', '-1');
    Object.assign(video.style, {
      position: 'fixed',
      inset: '0',
      width: '100vw',
      height: '100vh',
      objectFit: 'fill',
      opacity: '0.001',
      pointerEvents: 'none',
      zIndex: '0',
    });
    video.addEventListener('playing', () => {
      diagnostics.videoState = 'playing';
      diagnostics.videoLastError = '';
    });
    video.addEventListener('pause', () => {
      if (document.visibilityState === 'visible') diagnostics.videoState = 'paused';
    });
    video.addEventListener('error', () => {
      diagnostics.videoState = 'error';
      diagnostics.videoLastError = video.error?.message || `MediaError ${video.error?.code || 'unknown'}`;
    });
    document.body.prepend(video);
    keepAliveVideo = video;
    return video;
  };

  const removeVideoKeepAlive = () => {
    const video = keepAliveVideo;
    keepAliveVideo = null;
    if (!video) return;
    video.pause();
    video.removeAttribute('src');
    video.load();
    video.remove();
    diagnostics.videoState = 'idle';
  };

  const hasOtherMediaElement = () => Array.from(document.querySelectorAll('video, audio'))
    .some((element) => element !== keepAliveVideo && Boolean(
      (element as HTMLMediaElement).currentSrc || (element as HTMLMediaElement).getAttribute('src'),
    ));

  const shouldUseVideoKeepAlive = () => (
    window.location.pathname.startsWith('/play/')
    && !hasOtherMediaElement()
  );

  const playVideoKeepAlive = async () => {
    if (document.visibilityState !== 'visible' || !shouldUseVideoKeepAlive()) {
      removeVideoKeepAlive();
      return;
    }
    const video = installVideoKeepAlive();
    if (!video.paused && video.readyState >= 2) {
      diagnostics.videoState = 'playing';
      return;
    }
    diagnostics.videoState = 'starting';
    diagnostics.videoAttempts += 1;
    try {
      await video.play();
      diagnostics.videoState = 'playing';
      diagnostics.videoLastError = '';
    } catch (error) {
      diagnostics.videoState = 'error';
      diagnostics.videoLastError = String((error as Error)?.message || error || '').slice(0, 240);
    }
  };

  const request = async () => {
    if (!diagnostics.supported || document.visibilityState !== 'visible' || (sentinel && !sentinel.released)) return;
    diagnostics.state = 'requesting';
    diagnostics.attempts += 1;
    try {
      sentinel = await wakeLock!.request!('screen');
      diagnostics.state = 'active';
      diagnostics.lastError = '';
      sentinel.addEventListener?.('release', () => {
        diagnostics.state = 'released';
        sentinel = null;
      }, { once: true });
    } catch (error) {
      const name = String((error as Error)?.name || '');
      diagnostics.state = name === 'NotAllowedError' ? 'denied' : 'error';
      diagnostics.lastError = String((error as Error)?.message || error || '').slice(0, 240);
    }
  };

  const release = () => {
    const active = sentinel;
    sentinel = null;
    if (active && !active.released) void active.release().catch(() => {});
  };
  const retryFromUserInput = () => {
    if (diagnostics.state !== 'active' && diagnostics.state !== 'requesting') void request();
    void playVideoKeepAlive();
  };

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      void request();
      void playVideoKeepAlive();
    } else {
      release();
      removeVideoKeepAlive();
      diagnostics.videoState = 'paused';
    }
  });
  window.addEventListener('keydown', retryFromUserInput, true);
  window.addEventListener('pointerdown', retryFromUserInput, true);
  window.addEventListener('gamepadconnected', retryFromUserInput, true);
  window.addEventListener('pagehide', () => {
    release();
    removeVideoKeepAlive();
  }, { once: true });
  const mediaObserver = new MutationObserver(() => {
    window.setTimeout(() => void playVideoKeepAlive(), 0);
  });
  mediaObserver.observe(document.body, { childList: true, subtree: true });
  window.setInterval(() => void playVideoKeepAlive(), 2000);
  void playVideoKeepAlive();
  void request();
}
