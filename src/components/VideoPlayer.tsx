import { useRef, useEffect, useLayoutEffect, useState, useCallback, useMemo } from 'react';
import { parsePositionStyle, resolveVideoPositionAspect } from '@/lib/mediaPosition';
import { isImageLoaded, isVideoLoaded, loadImage, loadVideo } from '@/lib/mediaCache';
import { getFrontendShaderPreset } from '@/config/frontendShaders';
import { getClientRuntimeProfile, resolveClientMediaUrl } from '@/lib/clientPerformance';

function normalizeMediaUrl(url?: string | null): string {
  if (!url) return '';
  try {
    const parsed = new URL(url, window.location.origin);
    return decodeURIComponent(parsed.pathname);
  } catch {
    return decodeURIComponent(String(url));
  }
}

// Keep LG's user-gesture audio grant across system preview source changes.
let tvPlaybackUnlockedByUser = false;

export const WEBOS_PREVIEW_PRIME_EVENT = 'emuhub:webos-preview-prime';

interface VideoPlayerProps {
  src: string;
  positionStyle?: string;
  contentFit?: 'fill' | 'contain';
  active: boolean;
  /** Resume a paused clip when the user presses a key or pointer input. */
  resumeOnInput?: boolean;
  mediaAudioEnabled?: boolean;
  volume?: number;
  posterSrc?: string;
  showPoster?: boolean;
  /** Keep decoded preview art visible while the next desktop preview loads. */
  retainPreviousPoster?: boolean;
  /** Allow the poster/screenshot to appear immediately without waiting for the wallpaper gate */
  posterBypassesWallpaperGate?: boolean;
  /** Apply CRT TV rounded corners + vignette effect */
  crtEffect?: boolean;
  /** CRT border radius percentage (default 1.8) */
  crtBorderRadius?: number;
  /**
   * Gates the CRT chrome (clipping container, vignette, poster) until the
   * underlying wallpaper has loaded. Prevents the black CRT square from
   * appearing before the system background, which would otherwise reveal
   * where the video overlay sits.
   */
  wallpaperReady?: boolean;
  /** Optional minimum delay before revealing the video layer, even when cached */
  revealDelayMs?: number;
  /** Keep the active video loading behind its poster until this reveal gate opens */
  revealVideo?: boolean;
  /** Lightweight frontend-only video shader preset */
  shaderPreset?: string;
  /**
   * When false, keep the video clipped/positioned by layout but do not paint
   * synthetic chrome above it. This lets bezel/wallpaper art own the TV frame.
   */
  decorativeOverlayEnabled?: boolean;
}

export function VideoPlayer({ src, positionStyle, contentFit = 'fill', active, resumeOnInput = true, mediaAudioEnabled = false, volume = 0, posterSrc, showPoster = false, retainPreviousPoster = false, posterBypassesWallpaperGate = false, crtEffect = false, crtBorderRadius = 1.8, wallpaperReady = true, revealDelayMs = 0, revealVideo = true, shaderPreset = 'none', decorativeOverlayEnabled = true }: VideoPlayerProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const runtimeProfile = getClientRuntimeProfile();
  const fireTvClient = runtimeProfile.family === 'fire-tv';
  const webOsClient = runtimeProfile.family === 'webos';
  const constrainedTvClient = fireTvClient || webOsClient;
  const holdPoster = retainPreviousPoster && runtimeProfile.family === 'web';
  const [visiblePosterSrc, setVisiblePosterSrc] = useState(posterSrc || '');
  const renderedPosterSrc = holdPoster ? visiblePosterSrc : posterSrc;
  const position = parsePositionStyle(positionStyle);
  const webOsLayoutAspect = useMemo(() => (
    webOsClient
      ? resolveVideoPositionAspect(
        positionStyle,
        typeof window === 'undefined' ? 1920 : window.innerWidth,
        typeof window === 'undefined' ? 1080 : window.innerHeight,
      )
      : null
  ), [positionStyle, webOsClient]);
  const mediaSrc = useMemo(
    () => resolveClientMediaUrl(src, undefined, webOsLayoutAspect),
    [src, webOsLayoutAspect],
  );
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState(false);
  const [posterLoaded, setPosterLoaded] = useState(false);
  const [firstFrameReady, setFirstFrameReady] = useState(false);
  const [revealGateOpen, setRevealGateOpen] = useState(wallpaperReady);
  const [decoderGeneration, setDecoderGeneration] = useState(0);
  const retryRef = useRef(0);
  const expectedSrcRef = useRef('');
  const stallRetryRef = useRef(0);
  const blackFrameRecoveryRef = useRef(0);
  const revealTimerRef = useRef<number | null>(null);
  const firstFrameTimerRef = useRef<number | null>(null);
  const firstFrameRequestIdRef = useRef<number | null>(null);

  const showPosterLayer = !!renderedPosterSrc && (showPoster
    || (active && (!loaded || (holdPoster && !firstFrameReady))) || !src || error);
  const shader = getFrontendShaderPreset(shaderPreset);
  const videoFilter = shader.frontendFilter || 'none';
  const shaderOverlay = shader.frontendOverlay || '';
  const shaderOverlaySize = shader.frontendOverlaySize || undefined;
  const shaderOverlayBlendMode = shader.frontendOverlayBlendMode || 'multiply';
  const shaderOverlayOpacity = shader.frontendOverlayOpacity ?? 0.85;
  const shaderLayerVisible = active && revealVideo && firstFrameReady && ((loaded && !error) || showPosterLayer);
  const posterVisible = showPosterLayer && posterLoaded && (posterBypassesWallpaperGate || revealGateOpen);
  const videoVisible = active && revealVideo && loaded && !error && revealGateOpen && firstFrameReady;
  const contentVisible = posterVisible || videoVisible;
  const normalizedVolume = Math.max(0, Math.min(1, Number.isFinite(volume) ? volume : 0));
  const configuredMuted = !mediaAudioEnabled || normalizedVolume <= 0;
  const [tvPlaybackUnlocked, setTvPlaybackUnlocked] = useState(() => (
    !constrainedTvClient || webOsClient || tvPlaybackUnlockedByUser
  ));
  const playbackMuted = configuredMuted || (constrainedTvClient && !tvPlaybackUnlocked);

  const playVideo = useCallback((video: HTMLVideoElement) => {
    video.play().catch(() => {
      if (playbackMuted || video !== videoRef.current) return;
      video.muted = true;
      video.play().catch(() => {});
    });
  }, [playbackMuted]);

  const clearFirstFrameWait = useCallback(() => {
    if (firstFrameTimerRef.current) {
      window.clearTimeout(firstFrameTimerRef.current);
      firstFrameTimerRef.current = null;
    }
    const video = videoRef.current as (HTMLVideoElement & { cancelVideoFrameCallback?: (handle: number) => void }) | null;
    if (video && firstFrameRequestIdRef.current != null && typeof video.cancelVideoFrameCallback === 'function') {
      try {
        video.cancelVideoFrameCallback(firstFrameRequestIdRef.current);
      } catch {}
    }
    firstFrameRequestIdRef.current = null;
  }, []);

  const armFirstFrameReady = useCallback(() => {
    const video = videoRef.current as (HTMLVideoElement & {
      requestVideoFrameCallback?: (cb: () => void) => number;
    }) | null;
    if (!video || !active || !mediaSrc) return;
    if (video.readyState < 2) return;

    clearFirstFrameWait();

    if (webOsClient && video.readyState >= 3 && !video.paused) {
      setFirstFrameReady(true);
      return;
    }

    if (typeof video.requestVideoFrameCallback === 'function') {
      firstFrameRequestIdRef.current = video.requestVideoFrameCallback(() => {
        setFirstFrameReady(true);
        firstFrameRequestIdRef.current = null;
      });
      return;
    }

    if (!video.paused && video.currentTime > 0) {
      setFirstFrameReady(true);
      return;
    }

    firstFrameTimerRef.current = window.setTimeout(() => {
      setFirstFrameReady(true);
      firstFrameTimerRef.current = null;
    }, 80);
  }, [active, clearFirstFrameWait, mediaSrc, webOsClient]);

  const scheduleLoaded = useCallback(() => {
    if (revealTimerRef.current) {
      window.clearTimeout(revealTimerRef.current);
      revealTimerRef.current = null;
    }
    if (revealDelayMs > 0) {
      revealTimerRef.current = window.setTimeout(() => {
        setLoaded(true);
        revealTimerRef.current = null;
      }, revealDelayMs);
      return;
    }
    setLoaded(true);
  }, [revealDelayMs]);

  const markLoadedIfReady = useCallback(() => {
    const video = videoRef.current;
    if (!video) return false;
    const currentSrc = normalizeMediaUrl(video.currentSrc || video.src || '');
    const expectedSrc = normalizeMediaUrl(expectedSrcRef.current);
    if (expectedSrc && currentSrc && currentSrc !== expectedSrc) {
      return false;
    }
    if (video.readyState >= 2) {
      scheduleLoaded();
      setError(false);
      retryRef.current = 0;
      return true;
    }
    return false;
  }, [scheduleLoaded]);

  useLayoutEffect(() => {
    setLoaded(false);
    setError(false);
    setFirstFrameReady(false);
    retryRef.current = 0;
    stallRetryRef.current = 0;
    blackFrameRecoveryRef.current = 0;
    expectedSrcRef.current = mediaSrc || '';
    return () => {
      if (revealTimerRef.current) {
        window.clearTimeout(revealTimerRef.current);
        revealTimerRef.current = null;
      }
      clearFirstFrameWait();
    };
  }, [clearFirstFrameWait, mediaSrc, scheduleLoaded]);

  useEffect(() => {
    if (!posterSrc) {
      if (holdPoster && mediaSrc) return;
      setVisiblePosterSrc('');
      setPosterLoaded(false);
      return;
    }
    if (isImageLoaded(posterSrc)) {
      setVisiblePosterSrc(posterSrc);
      setPosterLoaded(true);
      return;
    }

    let cancelled = false;
    if (!holdPoster) setPosterLoaded(false);
    void loadImage(posterSrc, 'urgent').then((loadedOk) => {
      if (cancelled) return;
      if (holdPoster && !loadedOk) return;
      if (loadedOk) setVisiblePosterSrc(posterSrc);
      setPosterLoaded(loadedOk);
    });
    return () => {
      cancelled = true;
    };
  }, [holdPoster, mediaSrc, posterSrc]);

  useEffect(() => {
    if (!active && !showPosterLayer) {
      setRevealGateOpen(false);
      return;
    }

    setRevealGateOpen(wallpaperReady);
  }, [active, showPosterLayer, wallpaperReady, mediaSrc]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    video.volume = normalizedVolume;
    video.muted = playbackMuted;

    if (active && mediaSrc) {
      expectedSrcRef.current = mediaSrc;
      const currentAssignedSrc = normalizeMediaUrl(video.getAttribute('src') || '');
      const expectedSrc = normalizeMediaUrl(mediaSrc);
      if (currentAssignedSrc !== expectedSrc) {
        video.src = mediaSrc;
        video.load();
      }
      if (isVideoLoaded(mediaSrc)) {
        scheduleLoaded();
        setError(false);
        armFirstFrameReady();
      } else if (!fireTvClient && !webOsClient) {
        void loadVideo(mediaSrc).catch(() => {});
      }
      playVideo(video);
      const rafId = window.requestAnimationFrame(() => {
        markLoadedIfReady();
      });
      return () => {
        window.cancelAnimationFrame(rafId);
      };
    } else {
      video.pause();
      video.removeAttribute('src');
      video.load();
    }
  }, [mediaSrc, active, armFirstFrameReady, fireTvClient, markLoadedIfReady, normalizedVolume, playbackMuted, playVideo, scheduleLoaded, webOsClient]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    video.volume = normalizedVolume;
    video.muted = playbackMuted;
  }, [normalizedVolume, playbackMuted]);

  useEffect(() => {
    if (!webOsClient || !mediaSrc || !tvPlaybackUnlockedByUser || tvPlaybackUnlocked) return;
    // Directional input unlocks the next settled preview, not the old preview
    // that is still visible during the wheel debounce.
    setTvPlaybackUnlocked(true);
  }, [mediaSrc, tvPlaybackUnlocked, webOsClient]);

  useEffect(() => {
    if (!constrainedTvClient || !active || !mediaSrc) return;

    const resumeAfterForeground = () => {
      if (document.visibilityState !== 'visible') return;
      const video = videoRef.current;
      if (!video) return;
      video.volume = normalizedVolume;
      video.muted = playbackMuted;
      playVideo(video);
      armFirstFrameReady();
    };

    document.addEventListener('visibilitychange', resumeAfterForeground);
    window.addEventListener('pageshow', resumeAfterForeground);
    return () => {
      document.removeEventListener('visibilitychange', resumeAfterForeground);
      window.removeEventListener('pageshow', resumeAfterForeground);
    };
  }, [active, armFirstFrameReady, constrainedTvClient, mediaSrc, normalizedVolume, playbackMuted, playVideo]);

  useEffect(() => {
    if (!active || !mediaSrc || (!fireTvClient && configuredMuted)) return;

    let rafId: number | null = null;
    let delayedRetryId: number | null = null;
    const retryPlaybackFromUserInput = (event: Event) => {
      const key = event.type === 'keydown' ? (event as KeyboardEvent).key : '';
      const webOsNavigationInput = webOsClient && [
        'ArrowUp',
        'ArrowDown',
        'PageUp',
        'PageDown',
      ].includes(key);

      if (webOsNavigationInput) {
        if (!configuredMuted) {
          tvPlaybackUnlockedByUser = true;
          setTvPlaybackUnlocked(true);
          const video = videoRef.current;
          if (video) {
            // Keep the outgoing preview inaudible while consuming the trusted
            // key gesture on the same decoder that will receive the settled
            // source. This preserves LG's audio grant without the old-source
            // burst that occurred when navigation resumed it at full volume.
            video.volume = 0;
            video.muted = false;
            video.play().catch(() => {
              if (video === videoRef.current) video.muted = true;
            });
          }
        }
        return;
      }

      const resumeCurrentVideo = () => {
        const video = videoRef.current;
        if (!video || !active || !mediaSrc) return;
        if (constrainedTvClient && !configuredMuted) {
          tvPlaybackUnlockedByUser = true;
          setTvPlaybackUnlocked(true);
        }
        video.volume = normalizedVolume;
        video.muted = configuredMuted;
        playVideo(video);
        armFirstFrameReady();
      };

      resumeCurrentVideo();
      if (constrainedTvClient) {
        if (rafId !== null) window.cancelAnimationFrame(rafId);
        if (delayedRetryId !== null) window.clearTimeout(delayedRetryId);
        rafId = window.requestAnimationFrame(resumeCurrentVideo);
        delayedRetryId = window.setTimeout(resumeCurrentVideo, 120);
      }
    };

    const primeWebOsPreview = (event: Event) => {
      if (!webOsClient || configuredMuted) return;
      const nextSrc = (event as CustomEvent<{ src?: string }>).detail?.src;
      const video = videoRef.current;
      if (!nextSrc || !video) return;

      tvPlaybackUnlockedByUser = true;
      setTvPlaybackUnlocked(true);
      setLoaded(false);
      setFirstFrameReady(false);
      expectedSrcRef.current = nextSrc;
      video.pause();
      video.src = nextSrc;
      video.load();
      video.volume = normalizedVolume;
      video.muted = false;
      video.play().catch(() => {
        if (video !== videoRef.current) return;
        video.muted = true;
        video.play().catch(() => {});
      });
    };

    if (resumeOnInput) {
      window.addEventListener('pointerdown', retryPlaybackFromUserInput);
      window.addEventListener('keydown', retryPlaybackFromUserInput);
    }
    window.addEventListener(WEBOS_PREVIEW_PRIME_EVENT, primeWebOsPreview);
    return () => {
      if (resumeOnInput) {
        window.removeEventListener('pointerdown', retryPlaybackFromUserInput);
        window.removeEventListener('keydown', retryPlaybackFromUserInput);
      }
      window.removeEventListener(WEBOS_PREVIEW_PRIME_EVENT, primeWebOsPreview);
      if (rafId !== null) window.cancelAnimationFrame(rafId);
      if (delayedRetryId !== null) window.clearTimeout(delayedRetryId);
    };
  }, [active, armFirstFrameReady, configuredMuted, constrainedTvClient, fireTvClient, mediaSrc, normalizedVolume, playVideo, resumeOnInput, webOsClient]);

  useEffect(() => {
    if (!constrainedTvClient || !active || !mediaSrc || error || firstFrameReady) return;
    const retryDelays = [700, 1600, 3000];
    const timers = retryDelays.map((delay) => window.setTimeout(() => {
      const video = videoRef.current;
      if (!video || video !== videoRef.current) return;
      video.volume = normalizedVolume;
      video.muted = playbackMuted;
      playVideo(video);
      armFirstFrameReady();
    }, delay));

    return () => {
      timers.forEach((timer) => window.clearTimeout(timer));
    };
  }, [active, armFirstFrameReady, constrainedTvClient, error, firstFrameReady, mediaSrc, normalizedVolume, playbackMuted, playVideo]);

  useEffect(() => {
    if (
      !fireTvClient
      || !active
      || !mediaSrc
      || !loaded
      || !firstFrameReady
      || error
      || blackFrameRecoveryRef.current >= 1
    ) return;

    let cancelled = false;
    let timer: number | null = null;
    let samples = 0;
    let blackSamples = 0;
    let firstSampleTime = -1;

    const scheduleProbe = (delay: number) => {
      timer = window.setTimeout(probeFrame, delay);
    };

    const probeFrame = () => {
      if (cancelled) return;
      const video = videoRef.current;
      if (!video || video.readyState < 2 || video.paused || video.currentTime <= 0) {
        scheduleProbe(250);
        return;
      }

      if (firstSampleTime < 0) firstSampleTime = video.currentTime;
      try {
        const canvas = document.createElement('canvas');
        canvas.width = 24;
        canvas.height = 18;
        const context = canvas.getContext('2d', { willReadFrequently: true });
        if (!context) return;
        context.drawImage(video, 0, 0, canvas.width, canvas.height);
        const pixels = context.getImageData(0, 0, canvas.width, canvas.height).data;
        let brightestPixel = 0;
        for (let index = 0; index < pixels.length; index += 4) {
          brightestPixel = Math.max(brightestPixel, pixels[index], pixels[index + 1], pixels[index + 2]);
          if (brightestPixel > 12) break;
        }
        samples += 1;
        if (brightestPixel <= 12) blackSamples += 1;
      } catch {
        return;
      }

      if (blackSamples < samples) return;
      if (samples < 2 || video.currentTime - firstSampleTime < 0.18) {
        scheduleProbe(250);
        return;
      }

      blackFrameRecoveryRef.current += 1;
      setLoaded(false);
      setFirstFrameReady(false);
      clearFirstFrameWait();
      setDecoderGeneration((generation) => generation + 1);
    };

    scheduleProbe(320);
    return () => {
      cancelled = true;
      if (timer !== null) window.clearTimeout(timer);
    };
  }, [active, clearFirstFrameWait, error, fireTvClient, firstFrameReady, loaded, mediaSrc]);

  useEffect(() => {
    if (!active || !mediaSrc || loaded || error || fireTvClient) return;
    const video = videoRef.current;
    if (!video) return;

    const timer = window.setTimeout(() => {
      if (!videoRef.current || stallRetryRef.current >= 1 || loaded || error) return;
      stallRetryRef.current += 1;
      const currentVideo = videoRef.current;
      currentVideo.pause();
      currentVideo.removeAttribute('src');
      currentVideo.load();
      currentVideo.src = mediaSrc;
      currentVideo.load();
      currentVideo.volume = normalizedVolume;
      currentVideo.muted = playbackMuted;
      playVideo(currentVideo);
    }, 1800);

    return () => window.clearTimeout(timer);
  }, [active, error, fireTvClient, loaded, mediaSrc, normalizedVolume, playbackMuted, playVideo]);

  const handleCanPlay = useCallback(() => {
    const video = videoRef.current;
    if (!video) return;
    const currentSrc = normalizeMediaUrl(video.currentSrc || video.src || '');
    const expectedSrc = normalizeMediaUrl(expectedSrcRef.current);
    if (expectedSrc && currentSrc && currentSrc !== expectedSrc) {
      return;
    }
    scheduleLoaded();
    armFirstFrameReady();
    setError(false);
    retryRef.current = 0;
  }, [armFirstFrameReady, scheduleLoaded]);

  const handleLoadedData = useCallback(() => {
    handleCanPlay();
  }, [handleCanPlay]);

  const handleLoadedMetadata = useCallback(() => {
    handleCanPlay();
  }, [handleCanPlay]);

  const handlePlaying = useCallback(() => {
    handleCanPlay();
  }, [handleCanPlay]);

  const handleError = useCallback(() => {
    const video = videoRef.current;
    if (!video?.src || video.src === window.location.href) return;

    if (retryRef.current < 1 && mediaSrc) {
      retryRef.current += 1;
      setTimeout(() => {
        if (video && mediaSrc) {
          video.src = mediaSrc;
          video.load();
          video.volume = normalizedVolume;
          video.muted = playbackMuted;
          playVideo(video);
        }
      }, 500);
      return;
    }

    setError(true);
    setLoaded(false);
    setFirstFrameReady(false);
    clearFirstFrameWait();
  }, [clearFirstFrameWait, mediaSrc, normalizedVolume, playbackMuted, playVideo]);

  // webOS TV presents HTML video through a hardware plane. Keep that plane
  // out of clipped, filtered, opacity-animated CRT wrappers; those compositor
  // effects can leave audio playing behind a black rectangle on LG TVs.
  if (webOsClient) {
    return (
      <>
        {renderedPosterSrc && (
          <img
            key={renderedPosterSrc}
            src={renderedPosterSrc}
            alt=""
            aria-hidden="true"
            onLoad={() => setPosterLoaded(true)}
            onError={() => setPosterLoaded(false)}
            className="pointer-events-none select-none"
            style={{
              position: 'fixed',
              ...position,
              width: position.width,
              height: position.height,
              objectFit: contentFit,
              opacity: posterVisible ? 1 : 0,
              zIndex: 1,
            }}
            draggable={false}
          />
        )}
        <video
          key={`decoder-${decoderGeneration}`}
          ref={videoRef}
          src={active && mediaSrc ? mediaSrc : undefined}
          autoPlay
          muted={playbackMuted}
          loop
          playsInline
          preload="auto"
          onLoadedMetadata={handleLoadedMetadata}
          onCanPlay={handleCanPlay}
          onLoadedData={handleLoadedData}
          onPlaying={handlePlaying}
          onError={handleError}
          className="pointer-events-none"
          style={{
            position: 'fixed',
            ...position,
            width: position.width,
            height: position.height,
            objectFit: contentFit,
            objectPosition: 'center center',
            visibility: videoVisible ? 'visible' : 'hidden',
            zIndex: 2,
          }}
        />
      </>
    );
  }

  // When CRT effect is enabled, wrap everything in a clipping container
  if (crtEffect) {
    return (
      <div
        style={{
          position: 'fixed',
          ...position,
          borderRadius: `${crtBorderRadius}%`,
          overflow: 'hidden',
          zIndex: 1,
          // Do not reveal the CRT chrome until the wallpaper is ready AND there
          // is actual media content to show. This prevents the floating grey
          // box from appearing before the video or poster has started.
          opacity: contentVisible ? 1 : 0,
          transition: 'opacity 0.24s ease-out',
        }}
      >
        {renderedPosterSrc && (
          <img
            key={renderedPosterSrc}
            src={renderedPosterSrc}
            alt=""
            aria-hidden="true"
            onLoad={() => setPosterLoaded(true)}
            onError={() => setPosterLoaded(false)}
            className="pointer-events-none select-none"
            style={{
              position: 'absolute',
              inset: 0,
              width: '100%',
              height: '100%',
              objectFit: contentFit,
              objectPosition: 'center center',
              filter: videoFilter,
              opacity: posterVisible ? 1 : 0,
              transition: 'opacity 0.35s ease-out',
              zIndex: 1,
            }}
            draggable={false}
          />
        )}

        <video
          key={`decoder-${decoderGeneration}`}
          ref={videoRef}
          src={active && mediaSrc ? mediaSrc : undefined}
          autoPlay
          muted={playbackMuted}
          loop
          playsInline
          preload="auto"
          onLoadedMetadata={handleLoadedMetadata}
          onCanPlay={handleCanPlay}
          onLoadedData={handleLoadedData}
          onPlaying={handlePlaying}
          onError={handleError}
          className="pointer-events-none"
          style={{
            position: 'absolute',
            inset: 0,
            width: '100%',
            height: '100%',
            objectFit: contentFit,
            objectPosition: 'center center',
            filter: videoFilter,
            opacity: videoVisible ? 1 : 0,
            transition: 'opacity 0.4s ease-out',
            zIndex: 2,
          }}
        />

        {decorativeOverlayEnabled && (
          <div
            aria-hidden="true"
            className="pointer-events-none"
            style={{
              position: 'absolute',
              inset: 0,
              width: '100%',
              height: '100%',
              zIndex: 3,
              borderRadius: `${crtBorderRadius}%`,
              boxShadow: 'inset 0 0 3vw 0.8vw rgba(0,0,0,0.5), inset 0 0 0 1px rgba(255,255,255,0.08), 0 0 1.5vw rgba(0,0,0,0.2)',
              background: 'radial-gradient(ellipse at center, rgba(255,255,255,0.02) 0%, rgba(255,255,255,0) 42%, rgba(0,0,0,0.2) 74%, rgba(0,0,0,0.42) 100%)',
              opacity: videoVisible ? 1 : 0,
              transition: 'opacity 0.12s linear',
            }}
          />
        )}
        {decorativeOverlayEnabled && shaderOverlay && (
          <div
            aria-hidden="true"
            className="pointer-events-none"
            style={{
              position: 'absolute',
              inset: 0,
              zIndex: 4,
              borderRadius: `${crtBorderRadius}%`,
              background: shaderOverlay,
              backgroundSize: shaderOverlaySize,
              mixBlendMode: shaderOverlayBlendMode,
              opacity: videoVisible && shaderLayerVisible ? shaderOverlayOpacity : 0,
              transition: 'opacity 0.12s linear',
            }}
          />
        )}
      </div>
    );
  }

  // Non-CRT path (handhelds) — original flat rendering
  return (
    <>
      {renderedPosterSrc && (
        <img
          key={renderedPosterSrc}
          src={renderedPosterSrc}
          alt=""
          aria-hidden="true"
          onLoad={() => setPosterLoaded(true)}
          onError={() => setPosterLoaded(false)}
          className="pointer-events-none select-none"
          style={{
            position: 'fixed',
            objectFit: contentFit,
            objectPosition: 'center center',
            filter: videoFilter,
            ...position,
            opacity: posterVisible ? 1 : 0,
            transition: 'opacity 0.35s ease-out',
            zIndex: 1,
          }}
          draggable={false}
        />
      )}

      <video
        key={`decoder-${decoderGeneration}`}
        ref={videoRef}
        src={active && mediaSrc ? mediaSrc : undefined}
        autoPlay
        muted={playbackMuted}
        loop
        playsInline
        preload="auto"
        onLoadedMetadata={handleLoadedMetadata}
        onCanPlay={handleCanPlay}
        onLoadedData={handleLoadedData}
        onPlaying={handlePlaying}
        onError={handleError}
        className="pointer-events-none"
        style={{
          position: 'fixed',
          objectFit: contentFit,
          objectPosition: 'center center',
          filter: videoFilter,
          ...position,
          opacity: videoVisible ? 1 : 0,
          transition: 'opacity 0.4s ease-out',
          zIndex: 2,
        }}
      />
      {shaderOverlay && (
        <div
          aria-hidden="true"
          className="pointer-events-none"
          style={{
            position: 'fixed',
            ...position,
            background: shaderOverlay,
            backgroundSize: shaderOverlaySize,
            mixBlendMode: shaderOverlayBlendMode,
            opacity: revealGateOpen && shaderLayerVisible ? shaderOverlayOpacity : 0,
            transition: 'opacity 0.4s ease-out',
            zIndex: 3,
          }}
        />
      )}
    </>
  );
}
