import { useEffect, useState } from 'react';
import { getClientPerformanceProfile, type ClientPerformanceProfile } from './clientPerformance';

const API_BASE = import.meta.env.VITE_API_BASE || '';

export interface FrontendMediaSettings {
  webNetplayEnabled: boolean;
  mediaAudioEnabled: boolean;
  videoVolume: number;
  systemWheelCornerArtEnabled: boolean;
  systemWheelLogoNormalizationEnabled: boolean;
  gameWheelLogoNormalizationEnabled: boolean;
  gameWheelPerGameWallpapersEnabled: boolean;
  gameWheelPreviewVideosEnabled: boolean;
  gameWheelPreviewDelaySeconds: number;
}

export const DEFAULT_FRONTEND_MEDIA_SETTINGS: FrontendMediaSettings = {
  webNetplayEnabled: false,
  mediaAudioEnabled: true,
  videoVolume: 50,
  systemWheelCornerArtEnabled: false,
  systemWheelLogoNormalizationEnabled: true,
  gameWheelLogoNormalizationEnabled: false,
  gameWheelPerGameWallpapersEnabled: false,
  gameWheelPreviewVideosEnabled: true,
  gameWheelPreviewDelaySeconds: 5,
};

function clampVolume(value: unknown): number {
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return DEFAULT_FRONTEND_MEDIA_SETTINGS.videoVolume;
  return Math.max(0, Math.min(100, parsed));
}

function clampPreviewDelay(value: unknown): number {
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return DEFAULT_FRONTEND_MEDIA_SETTINGS.gameWheelPreviewDelaySeconds;
  return Math.max(1, Math.min(30, Math.round(parsed)));
}

function normalizeFrontendMediaSettings(raw: any): FrontendMediaSettings {
  return {
    webNetplayEnabled: raw?.webNetplayEnabled === true,
    mediaAudioEnabled: raw?.mediaAudioEnabled !== false,
    videoVolume: clampVolume(raw?.videoVolume),
    systemWheelCornerArtEnabled: raw?.systemWheelCornerArtEnabled === true,
    systemWheelLogoNormalizationEnabled: raw?.systemWheelLogoNormalizationEnabled !== false,
    gameWheelLogoNormalizationEnabled: raw?.gameWheelLogoNormalizationEnabled === true,
    gameWheelPerGameWallpapersEnabled: raw?.gameWheelPerGameWallpapersEnabled === true,
    gameWheelPreviewVideosEnabled: raw?.gameWheelPreviewVideosEnabled !== false,
    gameWheelPreviewDelaySeconds: clampPreviewDelay(raw?.gameWheelPreviewDelaySeconds),
  };
}

export function applyClientPerformanceMediaSettings(
  settings: FrontendMediaSettings,
  profile: ClientPerformanceProfile = getClientPerformanceProfile(),
): FrontendMediaSettings {
  if (profile !== 'legacy-fire-tv') return settings;
  return {
    ...settings,
    gameWheelPerGameWallpapersEnabled: false,
    gameWheelPreviewVideosEnabled: false,
  };
}

async function fetchFrontendMediaSettings(): Promise<FrontendMediaSettings> {
  try {
    const response = await fetch(`${API_BASE}/api/frontend/settings`, { cache: 'no-store' });
    if (response.ok) {
      return applyClientPerformanceMediaSettings(normalizeFrontendMediaSettings(await response.json()));
    }
  } catch {
    // Fall back below for older servers and dev/offline frontend previews.
  }

  try {
    const response = await fetch(`${API_BASE}/api/admin/settings`, { cache: 'no-store' });
    if (response.ok) {
      return applyClientPerformanceMediaSettings(normalizeFrontendMediaSettings(await response.json()));
    }
  } catch {
    // Fall back to browser settings below.
  }

  try {
    const raw = localStorage.getItem('emuhub_settings');
    if (raw) return applyClientPerformanceMediaSettings(normalizeFrontendMediaSettings(JSON.parse(raw)));
  } catch {}

  return applyClientPerformanceMediaSettings(DEFAULT_FRONTEND_MEDIA_SETTINGS);
}

export function useFrontendMediaSettings(): FrontendMediaSettings {
  const [settings, setSettings] = useState(() => applyClientPerformanceMediaSettings(DEFAULT_FRONTEND_MEDIA_SETTINGS));

  useEffect(() => {
    let cancelled = false;
    const refresh = () => {
      fetchFrontendMediaSettings().then((next) => {
        if (!cancelled) setSettings(next);
      });
    };

    refresh();
    window.addEventListener('focus', refresh);
    window.addEventListener('pageshow', refresh);
    return () => {
      cancelled = true;
      window.removeEventListener('focus', refresh);
      window.removeEventListener('pageshow', refresh);
    };
  }, []);

  return settings;
}
