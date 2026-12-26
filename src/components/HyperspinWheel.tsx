import { useRef, useEffect, useLayoutEffect, useState, useCallback, useMemo } from 'react';
import { cn } from '@/lib/utils';
import { isImageLoaded, loadImage, preloadImages, preloadImagesAndWait } from '@/lib/mediaCache';
import {
  FRONTEND_KEYBOARD_CONTRACT,
  readStandardGamepadState,
  webOsClientMenuOwnsInput,
} from '@/lib/gamepadInput';
import { getClientRuntimeProfile } from '@/lib/clientPerformance';
import { buildWheelLetterStarts, wheelLetterDestination } from '@/lib/wheelLetterNavigation';

export interface WheelItem {
  id: string;
  label: string;
  /** Stable catalog sort title; independent of scraped/display-only names. */
  navigationLabel?: string;
  previewImageUrl?: string;
  /** Optional image URL for the wheel item (logo) */
  imageUrl?: string;
  /** Optional treatment for a source logo that is black on transparency. */
  logoFilter?: 'light-on-dark';
  subtitle?: string;
  /** Optional badge text shown on active item (e.g. platform name) */
  badge?: string;
  /** Optional second stamp for wheel consumers that intentionally stack badges. */
  secondaryBadge?: string;
  /** Keep mixed-system labels below the logo instead of over its artwork. */
  badgePlacement?: 'overlay' | 'artwork-corner' | 'below-right';
  /** Optional visual treatment for a non-gameplay system status marker. */
  badgeTone?: 'default' | 'beta-stamp';
}

interface HyperspinWheelProps {
  items: WheelItem[];
  activeIndex: number;
  onIndexChange: (index: number) => void;
  onSelect: (item: WheelItem) => void;
  onBack?: () => void;
  onSearch?: () => void;
  onPageUp?: () => void;
  onPageDown?: () => void;
  onFavorite?: () => void;
  enabled?: boolean;
  className?: string;
  style?: React.CSSProperties;
  /** Base logo size as percentage (default 100) */
  baseSize?: number;
  /** Selected item zoom as percentage (default 115) */
  selectedZoom?: number;
  /** Smooth the bottom-to-top re-entry used by short Favorites wheels. */
  smoothUpwardCircularWrap?: boolean;
  /** Fit every source image into the same logo box instead of preserving its native pixel size. */
  normalizeLogoSize?: boolean;
  /** Keep the active system count readable in a narrow, centered web wheel. */
  subtitlePlacement?: 'adjacent' | 'centered-above';
}

/**
 * C-shaped wheel — active item is larger and centered,
 * items above/below curve away to the right like a vertical carousel.
 */
const VISIBLE_RANGE = 6;
const PAGE_JUMP_SIZE = 10;
const LOGO_PRELOAD_VISIBLE_PAD = 4;
const WHEEL_TRANSITION_MS = 96;
const GAMEPAD_REPEAT_INITIAL_DELAY_MS = 240;
const GAMEPAD_REPEAT_INTERVAL_MS = 78;
const SELECT_AFTER_MOVE_GUARD_MS = 180;

interface VisibleLogoBounds {
  left: number;
  top: number;
  width: number;
  height: number;
}

interface RenderedLogoBounds {
  width: number;
  height: number;
}

interface NormalizedLogoGeometry extends RenderedLogoBounds {
  transform?: string;
}

const LOGO_ALPHA_THRESHOLD = 8;
const LOGO_BOUNDS_SAMPLE_MAX_WIDTH = 256;
const LOGO_BOUNDS_SAMPLE_MAX_HEIGHT = 128;
const NORMALIZED_LOGO_VISIBLE_FILL = 0.9;
const NORMALIZED_LOGO_VISIBLE_AREA_FILL = 0.48;
const visibleLogoBoundsCache = new Map<string, VisibleLogoBounds | null>();

function getContainedImageBounds(image: HTMLImageElement): RenderedLogoBounds | null {
  if (!image.naturalWidth || !image.naturalHeight || !image.clientWidth || !image.clientHeight) return null;
  const scale = Math.min(
    image.clientWidth / image.naturalWidth,
    image.clientHeight / image.naturalHeight,
  );
  return {
    width: image.naturalWidth * scale,
    height: image.naturalHeight * scale,
  };
}

function getVisibleLogoBounds(image: HTMLImageElement, cacheKey: string): VisibleLogoBounds | null {
  if (visibleLogoBoundsCache.has(cacheKey)) return visibleLogoBoundsCache.get(cacheKey) ?? null;

  try {
    const sampleScale = Math.min(
      1,
      LOGO_BOUNDS_SAMPLE_MAX_WIDTH / image.naturalWidth,
      LOGO_BOUNDS_SAMPLE_MAX_HEIGHT / image.naturalHeight,
    );
    const sampleWidth = Math.max(1, Math.round(image.naturalWidth * sampleScale));
    const sampleHeight = Math.max(1, Math.round(image.naturalHeight * sampleScale));
    const canvas = document.createElement('canvas');
    canvas.width = sampleWidth;
    canvas.height = sampleHeight;
    const context = canvas.getContext('2d', { willReadFrequently: true });
    if (!context) throw new Error('Canvas context unavailable');

    context.drawImage(image, 0, 0, sampleWidth, sampleHeight);
    const pixels = context.getImageData(0, 0, sampleWidth, sampleHeight).data;
    let minX = sampleWidth;
    let minY = sampleHeight;
    let maxX = -1;
    let maxY = -1;
    for (let y = 0; y < sampleHeight; y += 1) {
      for (let x = 0; x < sampleWidth; x += 1) {
        if (pixels[(y * sampleWidth + x) * 4 + 3] <= LOGO_ALPHA_THRESHOLD) continue;
        minX = Math.min(minX, x);
        minY = Math.min(minY, y);
        maxX = Math.max(maxX, x);
        maxY = Math.max(maxY, y);
      }
    }

    const bounds = maxX >= minX && maxY >= minY
      ? {
          left: minX / sampleWidth,
          top: minY / sampleHeight,
          width: (maxX - minX + 1) / sampleWidth,
          height: (maxY - minY + 1) / sampleHeight,
        }
      : null;
    visibleLogoBoundsCache.set(cacheKey, bounds);
    return bounds;
  } catch {
    // Cross-origin or unsupported canvases fall back to normal object-contain sizing.
    visibleLogoBoundsCache.set(cacheKey, null);
    return null;
  }
}

function getNormalizedLogoGeometry(
  image: HTMLImageElement,
  visibleBounds: VisibleLogoBounds | null,
): NormalizedLogoGeometry | null {
  const contained = getContainedImageBounds(image);
  if (!contained) return null;
  if (!visibleBounds) return contained;

  const canvasLeft = (image.clientWidth - contained.width) / 2;
  const canvasTop = (image.clientHeight - contained.height) / 2;
  const visibleLeft = canvasLeft + visibleBounds.left * contained.width;
  const visibleTop = canvasTop + visibleBounds.top * contained.height;
  const visibleWidth = visibleBounds.width * contained.width;
  const visibleHeight = visibleBounds.height * contained.height;
  if (!visibleWidth || !visibleHeight) return contained;

  const normalizationScale = Math.min(
    Math.sqrt(
      (image.clientWidth * image.clientHeight * NORMALIZED_LOGO_VISIBLE_AREA_FILL)
        / (visibleWidth * visibleHeight),
    ),
    (image.clientWidth * NORMALIZED_LOGO_VISIBLE_FILL) / visibleWidth,
    (image.clientHeight * NORMALIZED_LOGO_VISIBLE_FILL) / visibleHeight,
  );
  const visibleCenterX = visibleLeft + visibleWidth / 2;
  const visibleCenterY = visibleTop + visibleHeight / 2;
  const translateX = image.clientWidth / 2 - normalizationScale * visibleCenterX;
  const translateY = image.clientHeight / 2 - normalizationScale * visibleCenterY;

  return {
    width: visibleWidth * normalizationScale,
    height: visibleHeight * normalizationScale,
    transform: `matrix(${normalizationScale}, 0, 0, ${normalizationScale}, ${translateX}, ${translateY})`,
  };
}

function getWheelLetterGroup(label: string): string {
  const normalized = String(label || '').trim().toUpperCase();
  const match = normalized.match(/[A-Z0-9]/);
  if (!match) return '#';
  return /\d/.test(match[0]) ? '#' : match[0];
}

function useWheelInput(actions: {
  onUp: () => void;
  onDown: () => void;
  onSelect: () => void;
  onBack: () => void;
  onSearch?: () => void;
  onPageUp?: () => void;
  onPageDown?: () => void;
  onFavorite?: () => void;
}, enabled = true) {
  const capturePreviewWheel = getClientRuntimeProfile().family === 'desktop-windows';
  const actionsRef = useRef(actions);
  actionsRef.current = actions;

  const gamepadInterval = useRef<number | null>(null);
  const touchStart = useRef<{ y: number; time: number } | null>(null);
  const wheelTargetRef = useRef<HTMLElement | null>(null);
  const gamepadArmed = useRef(false);
  const lastMoveAt = useRef(0);
  const heldDirection = useRef<null | 'up' | 'down'>(null);
  const heldDirectionStartedAt = useRef(0);
  const lastDirectionRepeatAt = useRef(0);
  const lastPressedState = useRef({
    up: false,
    down: false,
    right: false,
    left: false,
    l1: false,
    r1: false,
    select: false,
    favorite: false,
  });

  const disarmGamepadUntilNeutral = useCallback(() => {
    gamepadArmed.current = false;
    heldDirection.current = null;
    heldDirectionStartedAt.current = 0;
    lastDirectionRepeatAt.current = 0;
    lastPressedState.current = {
      up: false,
      down: false,
      right: false,
      left: false,
      l1: false,
      r1: false,
      select: false,
      favorite: false,
    };
  }, []);

  useEffect(() => {
    if (!enabled) return;
    const markMove = () => {
      lastMoveAt.current = Date.now();
    };
    const handler = (e: KeyboardEvent) => {
      if (webOsClientMenuOwnsInput()) {
        e.preventDefault();
        return;
      }
      switch (true) {
        case FRONTEND_KEYBOARD_CONTRACT.up.includes(e.key):
          e.preventDefault();
          disarmGamepadUntilNeutral();
          markMove();
          actionsRef.current.onUp();
          break;
        case FRONTEND_KEYBOARD_CONTRACT.down.includes(e.key):
          e.preventDefault();
          disarmGamepadUntilNeutral();
          markMove();
          actionsRef.current.onDown();
          break;
        case FRONTEND_KEYBOARD_CONTRACT.confirm.includes(e.key):
          e.preventDefault();
          if (e.repeat || Date.now() - lastMoveAt.current < SELECT_AFTER_MOVE_GUARD_MS) break;
          disarmGamepadUntilNeutral();
          actionsRef.current.onSelect();
          break;
        case FRONTEND_KEYBOARD_CONTRACT.back.includes(e.key):
          e.preventDefault();
          if (e.repeat) break;
          disarmGamepadUntilNeutral();
          actionsRef.current.onBack();
          break;
        case FRONTEND_KEYBOARD_CONTRACT.search.includes(e.key):
          e.preventDefault();
          if (e.repeat) break;
          disarmGamepadUntilNeutral();
          actionsRef.current.onSearch?.();
          break;
        case FRONTEND_KEYBOARD_CONTRACT.pageUp.includes(e.key):
          e.preventDefault();
          disarmGamepadUntilNeutral();
          markMove();
          actionsRef.current.onPageUp?.();
          break;
        case FRONTEND_KEYBOARD_CONTRACT.pageDown.includes(e.key):
          e.preventDefault();
          disarmGamepadUntilNeutral();
          markMove();
          actionsRef.current.onPageDown?.();
          break;
        case FRONTEND_KEYBOARD_CONTRACT.favorite.includes(e.key):
          e.preventDefault();
          if (e.repeat) break;
          disarmGamepadUntilNeutral();
          actionsRef.current.onFavorite?.();
          break;
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [disarmGamepadUntilNeutral, enabled]);

  useEffect(() => {
    if (!enabled) return;

    const poll = () => {
      if (webOsClientMenuOwnsInput()) {
        disarmGamepadUntilNeutral();
        return;
      }
      const gamepads = navigator.getGamepads?.();
      if (!gamepads) return;
      const state = readStandardGamepadState(gamepads);
      const up = state.up;
      const down = state.down;
      const right = state.right || state.confirm;
      const left = state.left || state.back;
      const l1 = state.l1;
      const r1 = state.r1;
      const select = state.select;
      const favorite = state.north;

      const anyPressed = up || down || right || left || l1 || r1 || select || favorite;
      if (!gamepadArmed.current) {
        if (!anyPressed) {
          gamepadArmed.current = true;
          lastPressedState.current = { up: false, down: false, right: false, left: false, l1: false, r1: false, select: false, favorite: false };
        }
        return;
      }

      const previous = lastPressedState.current;
      const direction: 'up' | 'down' | null = up && !down ? 'up' : down && !up ? 'down' : null;
      if (!direction) {
        heldDirection.current = null;
        heldDirectionStartedAt.current = 0;
        lastDirectionRepeatAt.current = 0;
      } else {
        const now = Date.now();
        const isNewDirection = heldDirection.current !== direction;
        const initialPress = direction === 'up' ? !previous.up : !previous.down;
        const repeatReady =
          !isNewDirection
          && heldDirectionStartedAt.current > 0
          && now - heldDirectionStartedAt.current >= GAMEPAD_REPEAT_INITIAL_DELAY_MS
          && now - lastDirectionRepeatAt.current >= GAMEPAD_REPEAT_INTERVAL_MS;

        if (isNewDirection) {
          heldDirection.current = direction;
          heldDirectionStartedAt.current = now;
          lastDirectionRepeatAt.current = now;
        }

        if (initialPress || repeatReady) {
          lastMoveAt.current = now;
          lastDirectionRepeatAt.current = now;
          if (direction === 'up') actionsRef.current.onUp();
          else actionsRef.current.onDown();
        }
      }

      if (right && !previous.right && !up && !down && Date.now() - lastMoveAt.current >= SELECT_AFTER_MOVE_GUARD_MS) {
        disarmGamepadUntilNeutral();
        actionsRef.current.onSelect();
      } else if (left && !previous.left && !up && !down) {
        disarmGamepadUntilNeutral();
        actionsRef.current.onBack();
      } else if (l1 && !previous.l1) {
        disarmGamepadUntilNeutral();
        actionsRef.current.onPageUp?.();
      } else if (r1 && !previous.r1) {
        disarmGamepadUntilNeutral();
        actionsRef.current.onPageDown?.();
      } else if (select && !previous.select) {
        disarmGamepadUntilNeutral();
        actionsRef.current.onSearch?.();
      } else if (favorite && !previous.favorite) {
        disarmGamepadUntilNeutral();
        actionsRef.current.onFavorite?.();
      }

      lastPressedState.current = { up, down, right, left, l1, r1, select, favorite };
    };

    gamepadInterval.current = window.setInterval(poll, 16);
    return () => {
      if (gamepadInterval.current) clearInterval(gamepadInterval.current);
      disarmGamepadUntilNeutral();
    };
  }, [disarmGamepadUntilNeutral, enabled]);

  const handleNativeWheel = useCallback((e: WheelEvent) => {
    if (!enabled) return;
    const target = e.target;
    if (target instanceof Element && target.closest(
      'button, a, input, textarea, select, [contenteditable="true"], [role="dialog"], [data-emuhub-account-area="true"], [data-wheel-scroll-ignore="true"]',
    )) return;
    if (webOsClientMenuOwnsInput()) {
      e.preventDefault();
      return;
    }
    e.preventDefault();
    lastMoveAt.current = Date.now();
    if (e.deltaY < 0) actionsRef.current.onUp();
    else if (e.deltaY > 0) actionsRef.current.onDown();
  }, [enabled]);

  const wheelRef = useCallback((node: HTMLElement | null) => {
    if (wheelTargetRef.current) {
      wheelTargetRef.current.removeEventListener('wheel', handleNativeWheel as EventListener);
    }
    // The preview occupies most of the screen on desktop. Treat it as part of
    // the wheel while leaving buttons, menus and dialogs to handle their own scroll.
    const target = capturePreviewWheel ? node?.closest<HTMLElement>('.wheel-screen') ?? node : node;
    wheelTargetRef.current = target ?? null;
    if (target && enabled) {
      target.addEventListener('wheel', handleNativeWheel as EventListener, { passive: false });
    }
  }, [capturePreviewWheel, enabled, handleNativeWheel]);

  const onTouchStart = useCallback((e: React.TouchEvent) => {
    if (!enabled) return;
    if (webOsClientMenuOwnsInput()) {
      touchStart.current = null;
      return;
    }
    touchStart.current = { y: e.touches[0].clientY, time: Date.now() };
  }, [enabled]);

  const onTouchMove = useCallback((e: React.TouchEvent) => {
    if (!enabled) return;
    if (webOsClientMenuOwnsInput()) {
      e.preventDefault();
      return;
    }
    e.preventDefault();
  }, [enabled]);

  const onTouchEnd = useCallback((e: React.TouchEvent) => {
    if (!enabled || !touchStart.current) return;
    if (webOsClientMenuOwnsInput()) {
      touchStart.current = null;
      return;
    }
    const dy = touchStart.current.y - e.changedTouches[0].clientY;
    const dt = Date.now() - touchStart.current.time;
    if (Math.abs(dy) > 30 && dt < 500) {
      lastMoveAt.current = Date.now();
      if (dy > 0) actionsRef.current.onDown();
      else actionsRef.current.onUp();
    }
    touchStart.current = null;
  }, [enabled]);

  return { wheelRef, onTouchStart, onTouchMove, onTouchEnd };
}

function SmoothWheelLogo({
  src,
  label,
  className,
  style,
  isActive,
  adjustedOffset,
  normalizeVisibleBounds,
  onRenderedWidthChange,
  webMediaFallback,
}: {
  src: string;
  label: string;
  className?: string;
  style?: React.CSSProperties;
  isActive: boolean;
  adjustedOffset: number;
  normalizeVisibleBounds?: boolean;
  onRenderedWidthChange?: (bounds: RenderedLogoBounds) => void;
  webMediaFallback?: boolean;
}) {
  const [visibleSrc, setVisibleSrc] = useState(src);
  const [failed, setFailed] = useState(false);
  const [normalizationTransform, setNormalizationTransform] = useState<string>();
  const imageRef = useRef<HTMLImageElement>(null);
  const fallbackRef = useRef<HTMLParagraphElement>(null);

  useEffect(() => {
    let cancelled = false;
    setFailed(false);

    if (!src) {
      setVisibleSrc('');
      return () => {
        cancelled = true;
      };
    }

    if (!visibleSrc || isImageLoaded(src)) {
      setVisibleSrc(src);
      return () => {
        cancelled = true;
      };
    }

    void loadImage(src, isActive || Math.abs(adjustedOffset) <= 2 ? 'urgent' : 'idle').then((ok) => {
      if (cancelled) return;
      if (ok) {
        setVisibleSrc(src);
      } else if (webMediaFallback || !visibleSrc) {
        setFailed(true);
      }
    });

    return () => {
      cancelled = true;
    };
  }, [adjustedOffset, isActive, src, visibleSrc, webMediaFallback]);

  useLayoutEffect(() => {
    if ((failed || (webMediaFallback && visibleSrc !== src)) && fallbackRef.current) {
      onRenderedWidthChange?.({
        width: fallbackRef.current.offsetWidth,
        height: fallbackRef.current.offsetHeight,
      });
      return;
    }
    const image = imageRef.current;
    if (!image || visibleSrc !== src) return;
    if (!normalizeVisibleBounds && !onRenderedWidthChange) {
      setNormalizationTransform(undefined);
      return;
    }

    const reportBounds = () => {
      if (!image.complete || !image.naturalWidth || !image.naturalHeight) return;
      const geometry = getNormalizedLogoGeometry(
        image,
        normalizeVisibleBounds ? getVisibleLogoBounds(image, visibleSrc) : null,
      );
      if (!geometry) return;
      setNormalizationTransform((current) => (
        current === geometry.transform ? current : geometry.transform
      ));
      onRenderedWidthChange?.({ width: geometry.width, height: geometry.height });
    };
    image.addEventListener('load', reportBounds);
    const observer = typeof ResizeObserver === 'undefined'
      ? null
      : new ResizeObserver(reportBounds);
    observer?.observe(image);
    reportBounds();
    return () => {
      image.removeEventListener('load', reportBounds);
      observer?.disconnect();
    };
  }, [failed, normalizeVisibleBounds, onRenderedWidthChange, src, visibleSrc, webMediaFallback]);

  if (!visibleSrc || failed || (webMediaFallback && visibleSrc !== src)) {
    return (
      <p
        ref={fallbackRef}
        className={webMediaFallback ? 'text-white' : 'text-white font-sans text-[3.5vh]'}
        style={{
          maxWidth: style?.maxWidth || '28vw',
          whiteSpace: 'normal',
          overflowWrap: 'anywhere',
          textAlign: 'center',
          lineHeight: 1.08,
          ...(webMediaFallback ? {
            fontFamily: '"Avenir Next", "Helvetica Neue", sans-serif',
            fontWeight: 900,
            fontSize: 'clamp(17px, 2.3vw, 36px)',
            letterSpacing: '0.025em',
            textTransform: 'uppercase' as const,
            color: '#f2f8ff',
            WebkitTextStroke: '0.5px rgba(6, 23, 53, 0.85)',
            textShadow: '0 3px 0 #071126, 0 0 14px rgba(33, 131, 248, 0.72), 0 0 28px rgba(4, 12, 27, 0.9)',
          } : null),
        }}
      >
        {label}
      </p>
    );
  }

  return (
    <img
      ref={imageRef}
      src={visibleSrc}
      alt={label}
      title={label}
      className={className}
      style={{
        ...style,
        ...(normalizationTransform
          ? { transform: normalizationTransform, transformOrigin: '0 0' }
          : null),
      }}
      draggable={false}
      loading="eager"
      decoding="async"
      {...{ fetchpriority: isActive ? 'high' : Math.abs(adjustedOffset) <= 2 ? 'auto' : 'low' }}
      onError={() => {
        setFailed(true);
      }}
    />
  );
}

export function HyperspinWheel({
  items,
  activeIndex,
  onIndexChange,
  onSelect,
  onBack,
  onSearch,
  onPageUp,
  onPageDown,
  onFavorite,
  enabled = true,
  className,
  style,
  baseSize = 100,
  selectedZoom = 115,
  smoothUpwardCircularWrap = false,
  normalizeLogoSize = false,
  subtitlePlacement = 'adjacent',
}: HyperspinWheelProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [isTransitioning, setIsTransitioning] = useState(false);
  const [activeLogoMeasurement, setActiveLogoMeasurement] = useState<{
    key: string;
    width: number;
    height: number;
  } | null>(null);
  const activeMeasurementKey = `${items[activeIndex]?.id}:${items[activeIndex]?.imageUrl}:${baseSize}:${normalizeLogoSize}`;
  const reportActiveLogoBounds = useCallback(({ width, height }: RenderedLogoBounds) => {
    setActiveLogoMeasurement((current) => (
      current?.key === activeMeasurementKey
        && Math.abs(current.width - width) < 0.5
        && Math.abs(current.height - height) < 0.5
        ? current
        : { key: activeMeasurementKey, width, height }
    ));
  }, [activeMeasurementKey]);

  const runtimeProfile = getClientRuntimeProfile();
  const fireTvPerformance = runtimeProfile.family === 'fire-tv';
  const webOsPerformance = runtimeProfile.family === 'webos';
  const constrainedTvPerformance = fireTvPerformance || webOsPerformance;
  const visibleRangeLimit = webOsPerformance ? 3 : fireTvPerformance ? 4 : VISIBLE_RANGE;
  const logoPreloadPad = constrainedTvPerformance ? 1 : LOGO_PRELOAD_VISIBLE_PAD;
  const constrainedTransitionMs = fireTvPerformance ? 70 : 60;
  const webOsActiveIndexRef = useRef(activeIndex);
  const pagePreparationRef = useRef({ generation: 0, pending: false });

  useEffect(() => () => {
    pagePreparationRef.current.generation += 1;
    pagePreparationRef.current.pending = false;
  }, [activeIndex, items, enabled]);

  useEffect(() => {
    if (webOsPerformance) webOsActiveIndexRef.current = activeIndex;
  }, [activeIndex, webOsPerformance]);

  const clampIndex = useCallback(
    (i: number) => {
      if (items.length === 0) return 0;
      return ((i % items.length) + items.length) % items.length;
    },
    [items.length],
  );

  const preloadLogosAroundIndex = useCallback((centerIndex: number, priority: 'idle' | 'urgent' = 'idle') => {
    if (!items.length) return;
    const urls: string[] = [];
    const range = runtimeProfile.family === 'desktop-windows'
      ? visibleRangeLimit
      : visibleRangeLimit + logoPreloadPad;
    for (let offset = -range; offset <= range; offset += 1) {
      const item = items[clampIndex(centerIndex + offset)];
      if (item?.imageUrl) urls.push(item.imageUrl);
    }
    preloadImages(urls, priority === 'urgent' ? 28 : 56, priority,
      runtimeProfile.family === 'desktop-windows' ? { replaceIdle: true } : undefined);
  }, [clampIndex, items, logoPreloadPad, runtimeProfile.family, visibleRangeLimit]);

  useEffect(() => {
    if (items.length > 500 && !constrainedTvPerformance && runtimeProfile.family !== 'desktop-windows') {
      preloadLogosAroundIndex(activeIndex, 'urgent');
    }
  }, [activeIndex, constrainedTvPerformance, items.length, preloadLogosAroundIndex, runtimeProfile.family]);

  const letterStarts = useMemo(() => runtimeProfile.family === 'web'
    && items.some(item => item.navigationLabel !== undefined)
    ? buildWheelLetterStarts(items) : null, [items, runtimeProfile.family]);

  const findPreviousLetterIndex = useCallback(() => {
    if (items.length === 0) return 0;
    if (letterStarts) return wheelLetterDestination(letterStarts,
      items[activeIndex]?.navigationLabel ?? items[activeIndex]?.label ?? '', -1);
    const currentGroup = getWheelLetterGroup(items[activeIndex]?.label || '');
    let currentGroupStart = activeIndex;
    while (currentGroupStart > 0 && getWheelLetterGroup(items[currentGroupStart - 1]?.label || '') === currentGroup) {
      currentGroupStart -= 1;
    }
    if (currentGroupStart > 0) {
      let previousGroupStart = currentGroupStart - 1;
      const previousGroup = getWheelLetterGroup(items[previousGroupStart]?.label || '');
      while (previousGroupStart > 0 && getWheelLetterGroup(items[previousGroupStart - 1]?.label || '') === previousGroup) {
        previousGroupStart -= 1;
      }
      return previousGroupStart;
    }

    let wrappedGroupStart = items.length - 1;
    const wrappedGroup = getWheelLetterGroup(items[wrappedGroupStart]?.label || '');
    while (wrappedGroupStart > 0 && getWheelLetterGroup(items[wrappedGroupStart - 1]?.label || '') === wrappedGroup) {
      wrappedGroupStart -= 1;
    }
    return wrappedGroupStart;
  }, [activeIndex, items, letterStarts]);

  const findNextLetterIndex = useCallback(() => {
    if (items.length === 0) return 0;
    if (letterStarts) return wheelLetterDestination(letterStarts,
      items[activeIndex]?.navigationLabel ?? items[activeIndex]?.label ?? '', 1);
    const currentGroup = getWheelLetterGroup(items[activeIndex]?.label || '');
    let nextIndex = activeIndex + 1;
    while (nextIndex < items.length && getWheelLetterGroup(items[nextIndex]?.label || '') === currentGroup) {
      nextIndex += 1;
    }
    if (nextIndex < items.length) return nextIndex;
    return 0;
  }, [activeIndex, items, letterStarts]);

  const moveUp = useCallback(() => {
    if ((!webOsPerformance && isTransitioning) || items.length === 0) return;
    const nextIndex = clampIndex(
      (webOsPerformance ? webOsActiveIndexRef.current : activeIndex) - 1,
    );
    if (webOsPerformance) webOsActiveIndexRef.current = nextIndex;
    preloadLogosAroundIndex(nextIndex, 'urgent');
    setIsTransitioning(true);
    onIndexChange(nextIndex);
  }, [activeIndex, clampIndex, isTransitioning, items.length, onIndexChange, preloadLogosAroundIndex, webOsPerformance]);

  const moveDown = useCallback(() => {
    if ((!webOsPerformance && isTransitioning) || items.length === 0) return;
    const nextIndex = clampIndex(
      (webOsPerformance ? webOsActiveIndexRef.current : activeIndex) + 1,
    );
    if (webOsPerformance) webOsActiveIndexRef.current = nextIndex;
    preloadLogosAroundIndex(nextIndex, 'urgent');
    setIsTransitioning(true);
    onIndexChange(nextIndex);
  }, [activeIndex, clampIndex, isTransitioning, items.length, onIndexChange, preloadLogosAroundIndex, webOsPerformance]);

  const handleSelect = useCallback(() => {
    if (items.length === 0) return;
    onSelect(items[activeIndex]);
  }, [activeIndex, items, onSelect]);

  const handleBack = useCallback(() => {
    onBack?.();
  }, [onBack]);

  const jumpToIndex = useCallback(async (nextIndex: number) => {
    if (pagePreparationRef.current.pending) return;
    if (runtimeProfile.family === 'web') {
      const generation = ++pagePreparationRef.current.generation;
      pagePreparationRef.current.pending = true;
      const urls: string[] = [];
      // Prepare the whole painted destination, selected logo first. Keep the
      // existing wheel visible while a cold network request completes.
      for (let distance = 0; distance <= visibleRangeLimit; distance += 1) {
        for (const offset of distance ? [distance, -distance] : [0]) {
          const url = items[clampIndex(nextIndex + offset)]?.imageUrl;
          if (url) urls.push(url);
        }
      }
      try {
        if (!urls.every(isImageLoaded)) await preloadImagesAndWait(urls, 28, 5000);
      } finally {
        if (pagePreparationRef.current.generation === generation) pagePreparationRef.current.pending = false;
      }
      if (pagePreparationRef.current.generation !== generation) return;
    }
    preloadLogosAroundIndex(nextIndex, 'urgent');
    setIsTransitioning(true);
    onIndexChange(nextIndex);
  }, [clampIndex, items, onIndexChange, preloadLogosAroundIndex, runtimeProfile.family, visibleRangeLimit]);

  const pageUp = useCallback(() => {
    if (onPageUp) {
      onPageUp();
      return;
    }
    if (isTransitioning || items.length === 0) return;
    const nextIndex = findPreviousLetterIndex();
    void jumpToIndex(nextIndex);
  }, [findPreviousLetterIndex, isTransitioning, items.length, jumpToIndex, onPageUp]);

  const pageDown = useCallback(() => {
    if (onPageDown) {
      onPageDown();
      return;
    }
    if (isTransitioning || items.length === 0) return;
    const nextIndex = findNextLetterIndex();
    void jumpToIndex(nextIndex);
  }, [findNextLetterIndex, isTransitioning, items.length, jumpToIndex, onPageDown]);

  const { wheelRef, onTouchStart, onTouchMove, onTouchEnd } = useWheelInput(
    {
      onUp: moveUp,
      onDown: moveDown,
      onSelect: handleSelect,
      onBack: handleBack,
      onSearch,
      onPageUp: pageUp,
      onPageDown: pageDown,
      onFavorite,
    },
    enabled,
  );
  const attachWheelRef = useCallback((node: HTMLDivElement | null) => {
    (containerRef as React.MutableRefObject<HTMLDivElement | null>).current = node;
    wheelRef(node);
  }, [wheelRef]);

  useEffect(() => {
    if (!isTransitioning) return;
    const timer = setTimeout(
      () => setIsTransitioning(false),
      fireTvPerformance ? 72 : webOsPerformance ? 62 : WHEEL_TRANSITION_MS,
    );
    return () => clearTimeout(timer);
  }, [isTransitioning, activeIndex, fireTvPerformance, webOsPerformance]);

  useEffect(() => {
    // The Windows WebView shares its network pool with the player iframe.
    // Keep visible logos warm, but never schedule the distant catalog horizon.
    if (!items.length || runtimeProfile.family === 'desktop-windows') return;
    const timer = window.setTimeout(() => {
      const urls: string[] = [];
      const centers = constrainedTvPerformance
        ? [activeIndex]
        : letterStarts
        ? [activeIndex, ...(() => {
            const destinations: number[] = [];
            let next = activeIndex;
            let previous = activeIndex;
            for (let step = 0; step < 3; step += 1) {
              next = wheelLetterDestination(letterStarts,
                items[next]?.navigationLabel ?? items[next]?.label ?? '', 1);
              previous = wheelLetterDestination(letterStarts,
                items[previous]?.navigationLabel ?? items[previous]?.label ?? '', -1);
              destinations.push(next, previous);
            }
            return destinations;
          })()]
        : items.length > 500
        ? [activeIndex, activeIndex - PAGE_JUMP_SIZE, activeIndex + PAGE_JUMP_SIZE]
        : [
            activeIndex,
            activeIndex - PAGE_JUMP_SIZE,
            activeIndex + PAGE_JUMP_SIZE,
            activeIndex - PAGE_JUMP_SIZE * 2,
            activeIndex + PAGE_JUMP_SIZE * 2,
          ];
      const range = constrainedTvPerformance
        ? visibleRangeLimit + logoPreloadPad
        : letterStarts || items.length > 500
          ? VISIBLE_RANGE + 1
          : VISIBLE_RANGE + LOGO_PRELOAD_VISIBLE_PAD;
      for (const center of centers) {
        for (let offset = -range; offset <= range; offset += 1) {
          const item = items[clampIndex(center + offset)];
          if (item?.imageUrl) urls.push(item.imageUrl);
        }
      }
      preloadImages(urls, constrainedTvPerformance ? 10 : letterStarts ? 110 : items.length > 500 ? 40 : 56, 'idle',
        letterStarts || runtimeProfile.family === 'desktop-windows' ? { replaceIdle: true } : undefined);
    }, 90);
    return () => window.clearTimeout(timer);
  }, [activeIndex, clampIndex, constrainedTvPerformance, findNextLetterIndex, findPreviousLetterIndex, items, letterStarts, logoPreloadPad, runtimeProfile.family, visibleRangeLimit]);

  // Small wheels are cheap enough to prepare in full. Larger game wheels warm the
  // active navigation horizon first, then alphabet landing points. This keeps
  // scrolling instant without downloading an entire multi-thousand-game catalog.
  const bulkPreloadItemsRef = useRef<WheelItem[] | null>(null);
  useEffect(() => {
    if (!items.length) return;

    if (runtimeProfile.family === 'desktop-windows') {
      preloadLogosAroundIndex(activeIndex, 'urgent');
      return;
    }

    if (items.length > 500 && !constrainedTvPerformance) {
      if (bulkPreloadItemsRef.current === items) return;
      bulkPreloadItemsRef.current = items;
    }

    if (constrainedTvPerformance) {
      preloadLogosAroundIndex(activeIndex, 'idle');
      return;
    }

    if (items.length <= 96) {
      preloadImages(items.map((item) => item.imageUrl), items.length, 'urgent');
      return;
    }

    const urls: Array<string | undefined> = [];
    if (letterStarts) {
      // Alphabet jumps can skip thousands of rows; prepare those destinations
      // before spending the bounded idle queue on adjacent catalog entries.
      for (const [, index] of letterStarts) {
        urls.push(items[index]?.imageUrl, items[index]?.previewImageUrl);
      }
    }
    if (items.length <= 320) {
      urls.push(...items.map((item) => item.imageUrl));
    } else {
      const horizon = items.length > 1500 ? 90 : 120;
      for (let distance = 0; distance <= horizon; distance += 1) {
        urls.push(items[clampIndex(activeIndex + distance)]?.imageUrl);
        if (distance > 0) urls.push(items[clampIndex(activeIndex - distance)]?.imageUrl);
      }
    }

    let previousGroup = '';
    for (let index = 0; index < items.length; index += 1) {
      const group = getWheelLetterGroup(items[index]?.label || '');
      if (group === previousGroup) continue;
      previousGroup = group;
      for (let offset = -2; offset <= 2; offset += 1) {
        urls.push(items[clampIndex(index + offset)]?.imageUrl);
      }
    }
    preloadImages(urls, 320, 'idle');
  }, [activeIndex, clampIndex, constrainedTvPerformance, items, letterStarts, preloadLogosAroundIndex, runtimeProfile.family]);

  const circularPositionRef = useRef({ items, activeIndex, virtualIndex: activeIndex });
  if (circularPositionRef.current.items !== items) {
    circularPositionRef.current = { items, activeIndex, virtualIndex: activeIndex };
  } else if (circularPositionRef.current.activeIndex !== activeIndex && items.length) {
    let delta = activeIndex - circularPositionRef.current.activeIndex;
    if (delta > items.length / 2) delta -= items.length;
    if (delta < -items.length / 2) delta += items.length;
    circularPositionRef.current.activeIndex = activeIndex;
    circularPositionRef.current.virtualIndex += delta;
  }
  const virtualActiveIndex = circularPositionRef.current.virtualIndex;

  const visibleEntries = useMemo(() => {
    if (!items.length) return [];
    const entries: Array<{
      item: WheelItem;
      index: number;
      adjustedOffset: number;
      renderKey: string;
      isBuffer: boolean;
    }> = [];

    if (smoothUpwardCircularWrap && items.length <= visibleRangeLimit * 2 + 1) {
      const uniqueRange = Math.max(0, Math.floor((items.length - 1) / 2));
      const renderRange = Math.min(visibleRangeLimit, uniqueRange + 1);
      for (let offset = -renderRange; offset <= renderRange; offset += 1) {
        const absoluteIndex = virtualActiveIndex + offset;
        const index = clampIndex(absoluteIndex);
        const cycle = Math.floor(absoluteIndex / items.length);
        entries.push({
          item: items[index],
          index,
          adjustedOffset: offset,
          renderKey: `${items[index].id}:${cycle}`,
          isBuffer: Math.abs(offset) > uniqueRange,
        });
      }
      return entries;
    }

    const seen = new Set<number>();
    const visibleRange = Math.min(visibleRangeLimit, Math.max(0, Math.floor((items.length - 1) / 2)));

    for (let offset = -visibleRange; offset <= visibleRange; offset += 1) {
      const index = clampIndex(activeIndex + offset);
      if (seen.has(index)) continue;
      seen.add(index);
      entries.push({
        item: items[index],
        index,
        adjustedOffset: offset,
        renderKey: `${items[index].id}:${index}`,
        isBuffer: false,
      });
    }

    return entries;
  }, [activeIndex, clampIndex, items, smoothUpwardCircularWrap, virtualActiveIndex, visibleRangeLimit]);

  /**
   * C-shaped wheel positioning:
   * - Active item: scale(1.15) centered, no X shift
   * - Items curve away: increasing translateX and decreasing scale as they move from center
   * - Creates a gentle C/arc shape
   */
  const getItemStyle = (offset: number): React.CSSProperties => {
    const absOffset = Math.abs(offset);
    const zoomScale = selectedZoom / 100;
    const baseFactor = baseSize / 100;

    if (absOffset > visibleRangeLimit) {
      return { opacity: 0, transform: 'scale(0.3) translateX(18vw)', pointerEvents: 'none' };
    }

    const isActive = offset === 0;

    if (isActive) {
      return {
        transform: `scale(${zoomScale}) translateX(0)`,
        opacity: 1,
        zIndex: 10,
        transition: constrainedTvPerformance
          ? `transform ${constrainedTransitionMs}ms linear, opacity ${constrainedTransitionMs}ms linear, top ${constrainedTransitionMs}ms linear`
          : 'transform 0.3s cubic-bezier(0.16, 1, 0.3, 1), opacity 0.3s cubic-bezier(0.16, 1, 0.3, 1), top 0.3s cubic-bezier(0.16, 1, 0.3, 1), filter 0.3s cubic-bezier(0.16, 1, 0.3, 1)',
        top: 'calc(50% - 4vh)',
        filter: constrainedTvPerformance ? 'none' : 'brightness(1.08)',
      };
    }

    // C-shape curve: items shift right based on distance from center (quadratic curve)
    const curveX = 2 + absOffset * absOffset * 0.8; // vw — quadratic curve
    const scale = Math.max(0.3, (0.55 * baseFactor) - absOffset * 0.04);
    const opacity = Math.max(0.12, 0.75 - absOffset * 0.14);
    const brightness = Math.max(0.35, 0.65 - absOffset * 0.08);
    const verticalSpacing = 8.5; // vh per item

    return {
      transform: `scale(${scale}) translateX(${curveX}vw)`,
      opacity,
      zIndex: 5 - absOffset,
      transition: constrainedTvPerformance
        ? `transform ${constrainedTransitionMs}ms linear, opacity ${constrainedTransitionMs}ms linear, top ${constrainedTransitionMs}ms linear`
        : 'transform 0.3s cubic-bezier(0.16, 1, 0.3, 1), opacity 0.3s cubic-bezier(0.16, 1, 0.3, 1), top 0.3s cubic-bezier(0.16, 1, 0.3, 1), filter 0.3s cubic-bezier(0.16, 1, 0.3, 1)',
      top: `calc(50% + ${offset * verticalSpacing}vh - 4vh)`,
      filter: constrainedTvPerformance ? 'none' : `brightness(${brightness})`,
    };
  };

  const getActiveBadgePresentation = (badge: string | undefined) => {
    const normalized = String(badge || '').trim();
    const length = normalized.length;
    if (length >= 10) {
      return {
        className: 'bottom-[-0.98vh] right-[-0.38vw] text-[clamp(10px,1.15vh,13px)] tracking-[0.08em]',
      };
    }
    if (length >= 7) {
      return {
        className: 'bottom-[-1.02vh] right-[-0.42vw] text-[clamp(10px,1.18vh,13.5px)] tracking-[0.08em]',
      };
    }
    return {
      className: 'bottom-[-1.06vh] right-[-0.48vw] text-[clamp(10px,1.15vh,13px)] tracking-[0.06em]',
    };
  };

  return (
    <div
      data-hyperspin-wheel
      ref={attachWheelRef}
      className={cn('relative z-10 flex flex-col items-center justify-center', className)}
      style={style}
      onTouchStart={onTouchStart}
      onTouchMove={onTouchMove}
      onTouchEnd={onTouchEnd}
    >
      {visibleEntries.map(({ item, index: i, adjustedOffset, renderKey, isBuffer }) => {
        const isActive = adjustedOffset === 0;
        const measurementKey = `${item.id}:${item.imageUrl}:${baseSize}:${normalizeLogoSize}`;
        const logoMeasurement = activeLogoMeasurement?.key === measurementKey ? activeLogoMeasurement : null;
        const awaitingLogoBounds = !!item.imageUrl && normalizeLogoSize && !logoMeasurement;
        const betaStamp = item.badgeTone === 'beta-stamp';
        const activeBadgePresentation = betaStamp
          ? {
              className: '-rotate-[10deg] rounded-sm border-2 border-double border-red-500/90 bg-black/20 px-[0.42em] py-[0.1em] text-[clamp(9px,1.15vh,13px)] tracking-[0.16em] text-red-500 shadow-[0_0_0_1px_rgba(239,68,68,0.22)]',
            }
          : item.badgePlacement === 'below-right'
          ? {
              className: 'text-[clamp(10px,1.15vh,13px)] tracking-[0.06em]',
            }
          : getActiveBadgePresentation(item.badge);

        return (
          <div
            key={renderKey}
            className="absolute cursor-pointer select-none"
            style={{
              ...getItemStyle(adjustedOffset),
              ...(isBuffer ? {
                opacity: 0,
                pointerEvents: 'none',
              } : null),
              display: 'flex',
              justifyContent: 'center',
              alignItems: 'center',
              contain: isActive ? 'layout style' : 'layout paint style',
              backfaceVisibility: 'hidden',
              willChange: constrainedTvPerformance ? 'auto' : 'transform, opacity',
              overflow: 'visible',
            }}
            onClick={() => {
              if (isActive) {
                handleSelect();
              } else {
                onIndexChange(i);
              }
            }}
          >
            {item.imageUrl ? (
              <div
                className="relative flex items-center justify-center"
                style={{
                  ...(normalizeLogoSize
                    ? {
                        width: `${28 * (baseSize / 100)}vw`,
                        height: `${8 * (baseSize / 100)}vh`,
                      }
                    : {
                        maxWidth: `${28 * (baseSize / 100)}vw`,
                        maxHeight: `${8 * (baseSize / 100)}vh`,
                      }),
                }}
                data-logo-sizing={normalizeLogoSize ? 'normalized' : 'source'}
              >
                <SmoothWheelLogo
                  src={item.imageUrl}
                  label={item.label}
                  className={cn(
                    'relative block object-contain',
                    normalizeLogoSize ? 'h-full w-full' : 'h-auto w-auto',
                  )}
                  style={{
                    maxWidth: `${28 * (baseSize / 100)}vw`,
                    maxHeight: `${8 * (baseSize / 100)}vh`,
                    ...(normalizeLogoSize ? { width: '100%', height: '100%' } : null),
                    filter: item.logoFilter === 'light-on-dark' ? 'brightness(0) invert(1)' : 'none',
                  }}
                  isActive={isActive}
                  adjustedOffset={adjustedOffset}
                  normalizeVisibleBounds={normalizeLogoSize}
                  onRenderedWidthChange={normalizeLogoSize && isActive
                    ? reportActiveLogoBounds
                    : undefined}
                  webMediaFallback={runtimeProfile.family === 'web'}
                />
                {item.badge && isActive && (
                  <span
                    className={cn(
                      'pointer-events-none absolute z-20 whitespace-nowrap font-semibold uppercase',
                      betaStamp ? 'text-red-500' : 'text-white/95',
                      activeBadgePresentation.className,
                    )}
                    style={{
                      ...(item.secondaryBadge
                        ? {
                            visibility: awaitingLogoBounds ? 'hidden' : undefined,
                            right: 'calc(50% + 0.45rem)',
                            bottom: 'auto',
                            top: normalizeLogoSize && logoMeasurement
                              ? `calc(50% + ${logoMeasurement.height / 2}px + clamp(0.35rem, 0.8vh, 0.7rem))`
                              : 'calc(100% + 0.35rem)',
                          }
                        : betaStamp && runtimeProfile.family === 'web'
                        ? {
                            visibility: awaitingLogoBounds ? 'hidden' : undefined,
                            right: normalizeLogoSize && logoMeasurement
                              ? `calc(50% - ${logoMeasurement.width / 2}px - 0.5rem)`
                              : 0,
                            bottom: normalizeLogoSize && logoMeasurement
                              ? `calc(50% - ${logoMeasurement.height / 2}px - 0.5rem)`
                              : 0,
                          }
                        : betaStamp
                        ? {
                            visibility: awaitingLogoBounds ? 'hidden' : undefined,
                            left: normalizeLogoSize && logoMeasurement
                              ? `calc(50% - ${logoMeasurement.width / 2}px + clamp(0.25rem, 0.55vw, 0.65rem))`
                              : '18%',
                            top: normalizeLogoSize && logoMeasurement
                              ? `calc(50% - ${logoMeasurement.height / 2}px + clamp(0.2rem, 0.4vh, 0.45rem))`
                              : '12%',
                          }
                        : item.badgePlacement === 'artwork-corner' && runtimeProfile.family === 'web'
                        ? {
                            visibility: awaitingLogoBounds ? 'hidden' : undefined,
                            right: normalizeLogoSize && logoMeasurement
                              ? `calc(50% - ${logoMeasurement.width / 2}px - 0.5rem)`
                              : undefined,
                            bottom: normalizeLogoSize && logoMeasurement
                              ? `calc(50% - ${logoMeasurement.height / 2}px - 0.5rem)`
                              : undefined,
                          }
                        : item.badgePlacement === 'below-right'
                        ? {
                            visibility: awaitingLogoBounds ? 'hidden' : undefined,
                            right: normalizeLogoSize && logoMeasurement
                              ? `calc(50% - ${logoMeasurement.width / 2}px)`
                              : 0,
                            top: normalizeLogoSize && logoMeasurement
                              ? `calc(50% + ${logoMeasurement.height / 2}px + 0.35vh)`
                              : 'calc(100% + 0.35vh)',
                          }
                        : null),
                      textShadow: betaStamp
                        ? '0 1px 0 rgba(0,0,0,0.95), 0 0 12px rgba(239,68,68,0.35)'
                        : '0 2px 8px rgba(0,0,0,0.96), 0 0 14px rgba(0,0,0,0.72)',
                    }}
                  >
                    {item.badge}
                  </span>
                )}
                {item.secondaryBadge && isActive && (
                  <span
                    data-wheel-secondary-badge
                    className="pointer-events-none absolute z-20 -rotate-[10deg] whitespace-nowrap rounded-sm border-2 border-double border-red-500/90 bg-black/20 px-[0.42em] py-[0.1em] text-[clamp(9px,1.15vh,13px)] font-semibold uppercase tracking-[0.16em] text-red-500 shadow-[0_0_0_1px_rgba(239,68,68,0.22)]"
                    style={{
                      visibility: awaitingLogoBounds ? 'hidden' : undefined,
                      left: 'calc(50% + 0.45rem)',
                      top: normalizeLogoSize && logoMeasurement
                        ? `calc(50% + ${logoMeasurement.height / 2}px + clamp(0.35rem, 0.8vh, 0.7rem))`
                        : 'calc(100% + 0.35rem)',
                      textShadow: '0 1px 0 rgba(0,0,0,0.95), 0 0 12px rgba(239,68,68,0.35)',
                    }}
                  >
                    {item.secondaryBadge}
                  </span>
                )}
              </div>
            ) : (
              <p
                className={cn(
                  'font-sans',
                  isActive ? 'text-white text-[3.5vh]' : 'text-white/70 text-[2.5vh]',
                )}
                style={{
                  maxWidth: `${28 * (baseSize / 100)}vw`,
                  whiteSpace: 'normal',
                  overflowWrap: 'anywhere',
                  textAlign: 'center',
                  lineHeight: 1.08,
                  textShadow: isActive ? '0 0 20px rgba(255,255,255,0.4)' : 'none',
                }}
              >
                {item.label}
              </p>
            )}
            {item.subtitle && isActive && (
              <span
                data-wheel-subtitle={item.id}
                data-logo-rendered-width={logoMeasurement
                  ? logoMeasurement.width.toFixed(1)
                  : undefined}
                className={cn(
                  'absolute whitespace-nowrap text-[clamp(9px,0.95vh,11px)] font-medium tracking-[0.06em] text-white/50',
                  subtitlePlacement === 'centered-above' ? 'text-center' : 'top-1/2 -translate-y-1/2',
                )}
                style={{
                  // Never paint the full-box fallback before the artwork is measured.
                  visibility: awaitingLogoBounds ? 'hidden' : undefined,
                  maxWidth: subtitlePlacement === 'centered-above' ? 'calc(100vw - 2rem)' : '5vw',
                  width: subtitlePlacement === 'centered-above' ? 'max-content' : undefined,
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  left: subtitlePlacement === 'centered-above'
                    ? '50%'
                    : normalizeLogoSize && logoMeasurement
                      ? `calc(50% + ${logoMeasurement.width / 2}px + clamp(0.25rem, 0.5vw, 0.5rem))`
                      : 'calc(100% + 0.25rem)',
                  top: subtitlePlacement === 'centered-above' ? 'calc(50% - 8rem)' : undefined,
                  transform: subtitlePlacement === 'centered-above' ? 'translate(-50%, -50%)' : undefined,
                  padding: subtitlePlacement === 'centered-above' ? '0.15rem 0.5rem' : undefined,
                  border: subtitlePlacement === 'centered-above' ? '1px solid rgba(160, 197, 249, 0.24)' : undefined,
                  borderRadius: subtitlePlacement === 'centered-above' ? '0.25rem' : undefined,
                  background: subtitlePlacement === 'centered-above' ? 'rgba(2, 6, 20, 0.72)' : undefined,
                  color: subtitlePlacement === 'centered-above' ? 'rgba(239, 246, 255, 0.78)' : undefined,
                }}
              >
                {item.subtitle}
              </span>
            )}
            {item.badge && isActive && !item.imageUrl && (
              <span
                className={cn(
                  'absolute z-20 whitespace-nowrap font-semibold uppercase text-white/95',
                  item.badgePlacement === 'below-right'
                    ? 'right-0 top-full mt-[0.35vh] text-[clamp(10px,1.15vh,13px)] tracking-[0.08em]'
                    : 'bottom-[0.2vh] right-[0.15vw] text-[clamp(12px,1.45vh,16px)] tracking-[0.18em]',
                )}
                style={{ textShadow: '0 2px 8px rgba(0,0,0,0.96), 0 0 14px rgba(0,0,0,0.72)' }}
              >
                {item.badge}
              </span>
            )}
          </div>
        );
      })}
    </div>
  );
}
