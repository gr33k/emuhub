import { useState, useEffect, useCallback } from 'react';
import { getCachedRenderableImageUrl, isImageLoaded, loadRenderableImageUrl, preloadImages } from '@/lib/mediaCache';

// Session-level retry-TTL cache. Failed URLs are blocked briefly, then re-tried
// once. Prevents the "stuck blank, requires hard refresh" bug while still
// avoiding 404 spam.
const FAIL_TTL_MS = 3000;
const failedUrlCache = new Map<string, number>(); // url -> first-failure timestamp

export function clearArtLayerFailureCache() {
  failedUrlCache.clear();
}

function isUrlBlocked(url: string | undefined | null): boolean {
  if (!url) return false;
  const ts = failedUrlCache.get(url);
  if (!ts) return false;
  if (Date.now() - ts > FAIL_TTL_MS) {
    failedUrlCache.delete(url);
    return false;
  }
  return true;
}

function markUrlFailed(url: string) {
  failedUrlCache.set(url, Date.now());
}

function clearUrlFailure(url: string) {
  failedUrlCache.delete(url);
}

interface ArtLayersProps {
  /** Full-screen background image URL */
  backgroundSrc?: string;
  /** Preserve desktop fill unless the caller explicitly opts into portrait cropping. */
  backgroundFit?: 'fill' | 'cover';
  /** Corner art image URL (box art — small, lower-right) */
  cornerSrc?: string;
  /** URLs to preload (e.g. neighboring system backgrounds) */
  preloadUrls?: (string | undefined)[];
  /** High-priority URLs to preload immediately (e.g. next/prev neighbors) */
  urgentPreloadUrls?: (string | undefined)[];
  /** Notified when the target background source becomes visible or pending */
  onBackgroundLoad?: (loaded: boolean, source?: string) => void;
}

/**
 * Renders the layered art behind the wheel:
 * - Background image: full viewport, fixed position
 * - Corner art (box art): small size in bottom-left, does NOT overlap video area
 */
export function ArtLayers({ backgroundSrc, backgroundFit = 'fill', cornerSrc, preloadUrls, urgentPreloadUrls, onBackgroundLoad }: ArtLayersProps) {
  const [visibleBgSrc, setVisibleBgSrc] = useState(() => getCachedRenderableImageUrl(backgroundSrc));
  const [bgLoaded, setBgLoaded] = useState(() => Boolean(getCachedRenderableImageUrl(backgroundSrc) || isImageLoaded(backgroundSrc)));
  const [bgAttempt, setBgAttempt] = useState(0);
  const [cornerLoaded, setCornerLoaded] = useState(false);
  const [cornerAttempt, setCornerAttempt] = useState(0);

  // Keep the previous wallpaper visible until the next one is decoded.
  useEffect(() => {
    if (!backgroundSrc) {
      setVisibleBgSrc('');
      setBgLoaded(false);
      onBackgroundLoad?.(false, '');
      return;
    }

    let cancelled = false;
    const cachedRenderableUrl = getCachedRenderableImageUrl(backgroundSrc);
    if (cachedRenderableUrl) {
      setVisibleBgSrc(cachedRenderableUrl);
      setBgLoaded(true);
      setBgAttempt(0);
      clearUrlFailure(backgroundSrc);
      onBackgroundLoad?.(true, backgroundSrc);
      return;
    }

    if (!visibleBgSrc) {
      setBgLoaded(false);
    }
    onBackgroundLoad?.(false, backgroundSrc);
    loadRenderableImageUrl(backgroundSrc, 'urgent').then((renderableUrl) => {
      if (cancelled) return;
      if (renderableUrl) {
        clearUrlFailure(backgroundSrc);
        setVisibleBgSrc(renderableUrl);
        setBgLoaded(true);
        setBgAttempt(0);
        onBackgroundLoad?.(true, backgroundSrc);
      } else {
        markUrlFailed(backgroundSrc);
        setBgLoaded(false);
        onBackgroundLoad?.(false, backgroundSrc);
        window.setTimeout(() => {
          if (!cancelled) {
            setBgAttempt((n) => n + 1);
          }
        }, FAIL_TTL_MS + 50);
      }
    });

    return () => {
      cancelled = true;
    };
  }, [backgroundSrc, bgAttempt, onBackgroundLoad, visibleBgSrc]);

  useEffect(() => {
    setCornerLoaded(false);
    setCornerAttempt(0);
  }, [cornerSrc]);

  useEffect(() => {
    if (!urgentPreloadUrls) return;
    preloadImages(urgentPreloadUrls, 8, 'urgent');
  }, [urgentPreloadUrls]);

  // Preload neighbor URLs in the background.
  useEffect(() => {
    if (!preloadUrls) return;
    preloadImages(preloadUrls, 16, 'idle');
  }, [preloadUrls]);

  const handleCornerLoad = useCallback(() => {
    setCornerLoaded(true);
    if (cornerSrc) clearUrlFailure(cornerSrc);
  }, [cornerSrc]);

  const handleCornerError = useCallback(() => {
    setCornerLoaded(false);
    if (cornerSrc) {
      markUrlFailed(cornerSrc);
      window.setTimeout(() => {
        setCornerAttempt((n) => n + 1);
      }, FAIL_TTL_MS + 50);
    }
  }, [cornerSrc]);

  const showBg = !!visibleBgSrc && !isUrlBlocked(visibleBgSrc);
  const showCorner = !!cornerSrc && !isUrlBlocked(cornerSrc);

  return (
    <div className="art-layer" style={{ zIndex: 0 }}>
      {/* Full-screen background */}
      {showBg && (
        <img
          key={`${visibleBgSrc}#${bgAttempt}`}
          src={visibleBgSrc}
          alt=""
          aria-hidden="true"
          className="pointer-events-none select-none"
          draggable={false}
          style={{
            position: 'fixed',
            inset: 0,
            width: '100vw',
            height: '100vh',
            objectFit: backgroundFit,
            objectPosition: 'center center',
            opacity: bgLoaded ? 1 : 0,
            transition: 'opacity 0.18s ease-out',
            zIndex: 0,
          }}
        />
      )}

      {/* Box art — small, positioned in lower-left, below the video area */}
      {showCorner && (
        <img
          key={`${cornerSrc}#${cornerAttempt}`}
          src={cornerSrc}
          alt=""
          onLoad={handleCornerLoad}
          onError={handleCornerError}
          className="pointer-events-none select-none"
          style={{
            position: 'fixed',
            left: '2vw',
            bottom: '6vh',
            height: '22vh',
            maxWidth: '14vw',
            width: 'auto',
            objectFit: 'contain',
            opacity: cornerLoaded ? 1 : 0,
            transition: 'opacity 0.5s ease-out',
            zIndex: 2,
          }}
          draggable={false}
        />
      )}
    </div>
  );
}
