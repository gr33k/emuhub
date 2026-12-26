import { useEffect, useRef } from 'react';

export interface WheelSettings {
  baseSize?: number;
  selectedZoom?: number;
  defaultSystem?: string;
  wheelOffset?: number;
  systemSortMode?: string;
  showPlatformOverlay?: boolean;
  showDiscBadge?: boolean;
  showBetaStamp?: boolean;
  showBetaSystems?: boolean;
  showNativeSystems?: boolean;
}

export const WHEEL_SETTINGS_UPDATED_EVENT = 'emuhub-wheel-settings-updated';
let cached: WheelSettings | null = null;
let fetchedAt = 0;
let pending: Promise<WheelSettings> | null = null;

// Coalesce mount/focus/pageshow without retaining stale HTTP settings for minutes.
export function fetchWheelSettings(): Promise<WheelSettings> {
  if (pending) return pending;
  if (cached && Date.now() - fetchedAt < 1000) return Promise.resolve(cached);
  pending = fetch(`${import.meta.env.VITE_API_BASE || ''}/api/wheel-settings`, { cache: 'no-store' })
    .then(async (response) => {
      if (!response.ok) throw new Error(`Wheel settings: ${response.status}`);
      const settings: WheelSettings = await response.json();
      cached = settings;
      fetchedAt = Date.now();
      return settings;
    })
    .finally(() => { pending = null; });
  return pending;
}

export function useWheelSettingsRefresh(onSettings: (settings: WheelSettings) => void) {
  const callback = useRef(onSettings);
  callback.current = onSettings;
  useEffect(() => {
    let cancelled = false;
    const refresh = () => {
      if (document.visibilityState === 'hidden') return;
      void fetchWheelSettings().then((settings) => {
        if (!cancelled) callback.current(settings);
      }).catch(() => { /* Keep the last working settings on transient failures. */ });
    };
    const saved = () => {
      fetchedAt = 0;
      refresh();
    };
    refresh();
    window.addEventListener('focus', refresh);
    window.addEventListener('pageshow', refresh);
    window.addEventListener(WHEEL_SETTINGS_UPDATED_EVENT, saved);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      cancelled = true;
      window.removeEventListener('focus', refresh);
      window.removeEventListener('pageshow', refresh);
      window.removeEventListener(WHEEL_SETTINGS_UPDATED_EVENT, saved);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, []);
}
