import { useState, useEffect, useLayoutEffect, useMemo, useCallback, useRef, useSyncExternalStore } from 'react';
import { gameLogoUrl, getCatalogGeneration } from '@/config/api';
import { useLibraryScan } from '@/hooks/useLibraryScan';
import { useLocation, useNavigate } from 'react-router-dom';
import { HyperspinWheel, WheelItem } from '@/components/HyperspinWheel';
import { VideoPlayer, WEBOS_PREVIEW_PRIME_EVENT } from '@/components/VideoPlayer';
import { ArtLayers } from '@/components/ArtLayers';
import { WheelSearchOverlay } from '@/components/WheelSearchOverlay';
import { fetchSearchIndex, fetchSystems, fetchSystemConfig, prefetchSystemConfig, assetUrl, videoUrl, SystemListItem, THEME_MEDIA_VERSION_KEY, withCacheBust, fetchThemeRevision, LAYOUTS_VERSION_KEY, EMUHUB_THEME_MEDIA_UPDATED_EVENT, EMUHUB_FRONTEND_CACHE_CLEARED_EVENT } from '@/config/api';
import { normalizeFrontendShaderSelection } from '@/config/frontendShaders';
import { SYSTEMS } from '@/config/coremap';
import { CircleHelp, Maximize } from 'lucide-react';
import { toast } from 'sonner';
import { AccountButton } from '@/components/account/AccountButton';
import { WindowsQuickPanel } from '@/components/WindowsQuickPanel';
import { NetplayButton } from '@/components/netplay/NetplayButton';
import EmuHubLoadingScreen from '@/components/EmuHubLoadingScreen';
import { useAccount } from '@/lib/account';
import { useFrontendMediaSettings } from '@/lib/frontendSettings';
import { fetchWheelSettings, useWheelSettingsRefresh, type WheelSettings } from '@/lib/wheelSettings';
import { DEFAULT_SYSTEM_SORT_MODE, sortSystemList } from '@/lib/systemOrder';
import { useSettledValue } from '@/lib/useSettledValue';
import { getClientRuntimeProfile, resolveClientMediaUrl } from '@/lib/clientPerformance';
import { getWebSystemStatusBadges, isSystemVisibleOnWebWheel, isSystemVisibleToClient } from '@/lib/clientSystemAvailability';
import { isWebNativeOnlySystem } from '@/lib/webNativeOnly';
import { toggleDesktopFullscreen } from '@/lib/desktopNativeBridge';
import { resolveVideoPositionAspect } from '@/lib/mediaPosition';
import { endWindowsGameLaunch, preloadImages, preloadVideos } from '@/lib/mediaCache';
import { wheelWarmHorizon } from '@/lib/wheelWarmHorizon';
import { startWindowsSystemMediaSync, WINDOWS_SYSTEM_MEDIA_NAVIGATION_EVENT, WINDOWS_SYSTEM_MEDIA_REFRESH_EVENT, WINDOWS_SYSTEM_MEDIA_STATUS_EVENT, WINDOWS_SYSTEM_MEDIA_UPDATED_EVENT } from '@/lib/windowsSystemMediaCache';
import { buildWheelSearchParams, WheelSearchState } from '@/lib/wheelSearch';
import { FAVORITES_SYSTEM_ID, LAST_SYSTEM_STORAGE_KEY, parseSystemWheelReturnState, resolveInitialSystemId } from '@/lib/systemWheelReturn';
import favoritesWheelLogo from '@/assets/favorites-wheel-logo.png';
import favoritesWheelBackground from '@/assets/favorites-wheel-background.webp';

const HANDHELD_SYSTEMS = new Set([
  'gb', 'gbc', 'gba', 'nds', 'vb', 'pokemini', 'segaGG', 'lynx', 'ngp', 'ws', 'psp',
]);

const SYSTEM_WHEEL_CACHE_TTL_MS = 5 * 60 * 1000;
const WINDOWS_SYSTEM_WHEEL_SNAPSHOT_MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;
const SYSTEM_WHEEL_SNAPSHOT_KEY = getClientRuntimeProfile().family === 'desktop-windows'
  ? 'emuhub-system-wheel-bootstrap-windows-v2'
  : 'emuhub-system-wheel-bootstrap-v1';
const systemWheelSnapshotStorage = () => getClientRuntimeProfile().family === 'desktop-windows' ? localStorage : sessionStorage;
const WHEEL_MEDIA_SETTLE_MS = 180;
const WEBOS_WHEEL_MEDIA_SETTLE_MS = 110;
const systemBackgroundUrl = (systemId: string, revision: string) => (
  systemId === FAVORITES_SYSTEM_ID
    ? favoritesWheelBackground
    : withCacheBust(assetUrl('main', 'background', `${systemId}.png`), revision)
);
const readThemeMediaVersion = () => {
  try {
    return localStorage.getItem(THEME_MEDIA_VERSION_KEY) || '';
  } catch {
    return '';
  }
};
type ThemeSystems = Record<string, { video_position?: string }>;

// Module-level cache — survives component unmount so returning is instant
let _cachedSystems: SystemListItem[] | null = null;
let _cachedWheelSettings: { baseSize?: number; selectedZoom?: number; defaultSystem?: string; wheelOffset?: number; systemSortMode?: string; showBetaStamp?: boolean; showBetaSystems?: boolean; showNativeSystems?: boolean } | null = null;
let _cachedLayouts: Record<string, { video_position?: string; crt_enabled?: boolean; crt_border_radius?: number; video_shader?: string }> | null = null;
let _cachedMainConfig: Record<string, { has_corner?: boolean }> | null = null;
let _cachedThemeSystems: ThemeSystems | null = null;
let _cachedLayoutsVersion: string | null = null;
let _cacheLoadedAt = 0;
let _bootstrapGeneration = 0;
let _bootstrapPromise: Promise<readonly [
  SystemListItem[],
  { baseSize?: number; selectedZoom?: number; defaultSystem?: string; wheelOffset?: number; systemSortMode?: string; showBetaStamp?: boolean; showBetaSystems?: boolean; showNativeSystems?: boolean },
  Record<string, { video_position?: string; crt_enabled?: boolean; crt_border_radius?: number; video_shader?: string }>,
  Record<string, { has_corner?: boolean }>,
  ThemeSystems
]> | null = null;

try {
  const snapshot = JSON.parse(systemWheelSnapshotStorage().getItem(SYSTEM_WHEEL_SNAPSHOT_KEY) || 'null');
  const layoutsVersion = localStorage.getItem(LAYOUTS_VERSION_KEY);
  const snapshotAge = Date.now() - Number(snapshot?.cachedAt);
  // A saved Windows wheel can render immediately while the server refreshes.
  // Its five-minute freshness limit still controls the network refresh below.
  const maxSnapshotAge = getClientRuntimeProfile().family === 'desktop-windows'
    ? WINDOWS_SYSTEM_WHEEL_SNAPSHOT_MAX_AGE_MS : SYSTEM_WHEEL_CACHE_TTL_MS;
  if (snapshot
    && Number.isFinite(snapshotAge) && snapshotAge >= 0 && snapshotAge < maxSnapshotAge
    && snapshot.layoutsVersion === layoutsVersion
    && Array.isArray(snapshot.systems)
    && snapshot.wheelSettings && snapshot.layouts && snapshot.mainConfig && snapshot.themeSystems) {
    _cachedSystems = snapshot.systems;
    _cachedWheelSettings = snapshot.wheelSettings;
    _cachedLayouts = snapshot.layouts;
    _cachedMainConfig = snapshot.mainConfig;
    _cachedThemeSystems = snapshot.themeSystems;
    _cachedLayoutsVersion = layoutsVersion;
    _cacheLoadedAt = getClientRuntimeProfile().family === 'web' ? 0 : snapshot.cachedAt;
  }
} catch {
  // Storage may be unavailable; network bootstrap remains the fallback.
}

async function fetchSystemWheelCornerFlags(apiBase: string) {
  return fetch(`${apiBase}/api/config/main`, { cache: 'no-store' })
    .then(r => r.ok ? r.json() : {})
    .catch(() => ({}))
    .then((mainCfg: { items?: Record<string, { has_corner?: boolean }>; defaults?: { has_corner?: boolean } }) => {
      const cornerFlags: Record<string, { has_corner?: boolean }> = {};
      if (mainCfg?.items) {
        for (const [id, item] of Object.entries(mainCfg.items)) {
          cornerFlags[id] = { has_corner: item.has_corner };
        }
      }
      if (mainCfg?.defaults?.has_corner !== undefined) {
        cornerFlags.__default__ = { has_corner: mainCfg.defaults.has_corner };
      }
      return cornerFlags;
    });
}

async function fetchSystemWheelBootstrap() {
  const generation = getCatalogGeneration();
  if (_bootstrapGeneration !== generation) {
    _bootstrapGeneration = generation;
    _cacheLoadedAt = 0;
    _bootstrapPromise = null;
  }
  const apiBase = import.meta.env.VITE_API_BASE || '';
  const currentLayoutsVersion = (() => {
    try {
      return localStorage.getItem(LAYOUTS_VERSION_KEY);
    } catch {
      return null;
    }
  })();
  const freshEnough =
    _cachedSystems &&
    _cachedWheelSettings &&
    _cachedLayouts &&
    _cachedMainConfig &&
    _cachedThemeSystems &&
    _cachedLayoutsVersion === currentLayoutsVersion &&
    Date.now() - _cacheLoadedAt < SYSTEM_WHEEL_CACHE_TTL_MS;

  if (freshEnough) {
    return [_cachedSystems, _cachedWheelSettings, _cachedLayouts, _cachedMainConfig, _cachedThemeSystems] as const;
  }
  if (_bootstrapPromise) return _bootstrapPromise;

  _bootstrapPromise = Promise.all([
    fetchSystems(),
    fetchWheelSettings()
      .catch(() => ({})) as Promise<{ baseSize?: number; selectedZoom?: number; defaultSystem?: string; wheelOffset?: number; systemSortMode?: string; showBetaStamp?: boolean; showBetaSystems?: boolean; showNativeSystems?: boolean }>,
    fetch(`${apiBase}/api/layouts`, { cache: 'no-store' })
      .then(r => r.ok ? r.json() : {})
      .catch(() => ({})) as Promise<Record<string, { video_position?: string; crt_enabled?: boolean; crt_border_radius?: number; video_shader?: string }>>,
    fetchSystemWheelCornerFlags(apiBase),
    fetch('/default-theme/manifest.json', { cache: 'force-cache' })
      .then(r => r.ok ? r.json() : { systems: {} })
      .catch(() => ({ systems: {} }))
      .then((manifest) => manifest?.systems || {}) as Promise<ThemeSystems>,
  ])
    .then(([sys, ws, layouts, cornerFlags, themeSystems]) => {
      if (generation !== getCatalogGeneration()) return [sys, ws, layouts, cornerFlags, themeSystems] as const;
      _cachedSystems = sys;
      _cachedWheelSettings = ws;
      _cachedLayouts = layouts;
      _cachedMainConfig = cornerFlags;
      _cachedThemeSystems = themeSystems;
      _cachedLayoutsVersion = currentLayoutsVersion;
      _cacheLoadedAt = Date.now();
      try {
        systemWheelSnapshotStorage().setItem(SYSTEM_WHEEL_SNAPSHOT_KEY, JSON.stringify({
          systems: sys,
          wheelSettings: ws,
          layouts,
          mainConfig: cornerFlags,
          themeSystems,
          layoutsVersion: currentLayoutsVersion,
          cachedAt: _cacheLoadedAt,
        }));
      } catch {
        // Full or unavailable storage must not delay the visible wheel.
      }
      return [sys, ws, layouts, cornerFlags, themeSystems] as const;
    })
    .finally(() => {
      if (generation === getCatalogGeneration()) _bootstrapPromise = null;
    });

  return _bootstrapPromise;
}

const WEB_SYSTEM_PORTRAIT_QUERY = '(max-width: 600px) and (orientation: portrait)';
const WEB_SYSTEM_PORTRAIT_VIDEO_POSITION = 'left:8vw;top:18dvh;width:84vw;height:min(47.25vw, 27dvh);';

function subscribeToPortraitViewport(onChange: () => void) {
  if (typeof window === 'undefined' || !window.matchMedia) return () => {};
  const query = window.matchMedia(WEB_SYSTEM_PORTRAIT_QUERY);
  query.addEventListener('change', onChange);
  return () => query.removeEventListener('change', onChange);
}

function isPortraitViewport() {
  return typeof window !== 'undefined'
    && !!window.matchMedia?.(WEB_SYSTEM_PORTRAIT_QUERY).matches;
}

export default function SystemWheel() {
  const navigate = useNavigate();
  const location = useLocation();
  const { accountFetch, user } = useAccount();
  const frontendMediaSettings = useFrontendMediaSettings();
  const clientRuntimeProfile = getClientRuntimeProfile();
  const portraitViewport = useSyncExternalStore(subscribeToPortraitViewport, isPortraitViewport, () => false);
  const webSystemPortrait = clientRuntimeProfile.family === 'web' && portraitViewport;
  const fireTvClient = clientRuntimeProfile.family === 'fire-tv';
  const webOsClient = clientRuntimeProfile.family === 'webos';
  const windowsDesktopClient = clientRuntimeProfile.family === 'desktop-windows';
  useEffect(() => {
    if (windowsDesktopClient) endWindowsGameLaunch();
  }, [windowsDesktopClient]);
  const constrainedTvClient = fireTvClient || webOsClient;
  const legacyPerformance = clientRuntimeProfile.performance === 'legacy-fire-tv';
  const initialReturnStateRef = useRef(parseSystemWheelReturnState(location.state));
  const [systems, setSystems] = useState<SystemListItem[]>(_cachedSystems || []);
  const libraryGeneration = useLibraryScan();
  // Track by system ID, not numeric index — immune to sort-order changes
  const [activeSystemId, setActiveSystemId] = useState<string | null>(() => {
    return initialReturnStateRef.current?.selectedSystemId
      || sessionStorage.getItem(LAST_SYSTEM_STORAGE_KEY)
      || _cachedWheelSettings?.defaultSystem
      || null;
  });
  const activeSystemIdRef = useRef(activeSystemId);
  activeSystemIdRef.current = activeSystemId;
  const [loading, setLoading] = useState(!_cachedSystems);
  const [wheelBaseSize, setWheelBaseSize] = useState(_cachedWheelSettings?.baseSize ?? 100);
  const [wheelSelectedZoom, setWheelSelectedZoom] = useState(_cachedWheelSettings?.selectedZoom ?? 115);
  const [wheelOffset, setWheelOffset] = useState(_cachedWheelSettings?.wheelOffset ?? 0);
  const [systemSortMode, setSystemSortMode] = useState(_cachedWheelSettings?.systemSortMode ?? DEFAULT_SYSTEM_SORT_MODE);
  const [showBetaStamp, setShowBetaStamp] = useState(_cachedWheelSettings?.showBetaStamp !== false);
  const [showBetaSystems, setShowBetaSystems] = useState(_cachedWheelSettings?.showBetaSystems !== false);
  const [showNativeSystems, setShowNativeSystems] = useState(_cachedWheelSettings?.showNativeSystems !== false);
  const [layoutData, setLayoutData] = useState<Record<string, { video_position?: string; crt_enabled?: boolean; crt_border_radius?: number; video_shader?: string }>>(_cachedLayouts || {});
  const [mainConfig, setMainConfig] = useState<Record<string, { has_corner?: boolean }>>(_cachedMainConfig || {});
  const [themeSystems, setThemeSystems] = useState<ThemeSystems>(_cachedThemeSystems || {});
  const [wallpaperReady, setWallpaperReady] = useState(false);
  const [visibleWallpaperSource, setVisibleWallpaperSource] = useState('');
  const [themeMediaVersion, setThemeMediaVersion] = useState<string>(readThemeMediaVersion);
  const [localMediaEpoch, setLocalMediaEpoch] = useState(0);
  const [mediaSyncRequest, setMediaSyncRequest] = useState(0);
  const effectiveMediaVersion = windowsDesktopClient ? `${themeMediaVersion}-${localMediaEpoch}` : themeMediaVersion;
  const [searchOverlayOpen, setSearchOverlayOpen] = useState(false);
  const [searchDraft, setSearchDraft] = useState<WheelSearchState>({ q: '', scope: 'all', system: '', origin: 'system-wheel' });
  const [favoriteCount, setFavoriteCount] = useState(() => initialReturnStateRef.current?.favoriteCount || 0);
  const mountedRef = useRef(true);
  const lastThemeRefreshRef = useRef(0);

  useWheelSettingsRefresh((ws) => {
    _cachedWheelSettings = ws;
    if (ws.baseSize != null) setWheelBaseSize(ws.baseSize);
    if (ws.selectedZoom != null) setWheelSelectedZoom(ws.selectedZoom);
    if (ws.wheelOffset != null) setWheelOffset(ws.wheelOffset);
    if (ws.systemSortMode) setSystemSortMode(ws.systemSortMode);
    setShowBetaStamp(ws.showBetaStamp !== false);
    setShowBetaSystems(ws.showBetaSystems !== false);
    setShowNativeSystems(ws.showNativeSystems !== false);
  });

  useEffect(() => {
    mountedRef.current = true;
    const hasCached = !!_cachedSystems;
    if (hasCached) setLoading(false);

    fetchSystemWheelBootstrap()
      .then(([sys, ws, layouts, cornerFlags, nextThemeSystems]) => {
        if (!mountedRef.current || libraryGeneration !== getCatalogGeneration()) return;
        setSystems(sys);
        if (ws.baseSize != null) setWheelBaseSize(ws.baseSize);
        if (ws.selectedZoom != null) setWheelSelectedZoom(ws.selectedZoom);
        if (ws.wheelOffset != null) setWheelOffset(ws.wheelOffset);
        if (ws.systemSortMode) setSystemSortMode(ws.systemSortMode);
        setShowBetaStamp(ws.showBetaStamp !== false);
        setShowBetaSystems(ws.showBetaSystems !== false);
        setShowNativeSystems(ws.showNativeSystems !== false);
        setLayoutData(layouts);
        setMainConfig(cornerFlags);
        setThemeSystems(nextThemeSystems);

        // Determine initial system only on first load (not background refresh)
        if (!hasCached) {
          const lastSystem = sessionStorage.getItem(LAST_SYSTEM_STORAGE_KEY);
          const defaultSys = ws.defaultSystem || '';
          setActiveSystemId(resolveInitialSystemId(sys.map((system) => system.id), {
            lastSystem: lastSystem || '',
            configuredDefault: defaultSys,
            favoriteCount: initialReturnStateRef.current?.favoriteCount || 0,
          }));
        }
      })
      .catch(console.error)
      .finally(() => { if (mountedRef.current) setLoading(false); });

    return () => { mountedRef.current = false; };
  }, [clientRuntimeProfile.family, libraryGeneration]);

  // Warm the selected system's background video without making it part of the
  // wheel's first-render path. The visible player remains the source of truth.
  useEffect(() => {
    if (!activeSystemId || activeSystemId === FAVORITES_SYSTEM_ID || windowsDesktopClient) return;
    const timer = window.setTimeout(() => {
      preloadVideos([withCacheBust(videoUrl('main', activeSystemId), themeMediaVersion)], 1, 'urgent');
    }, 80);
    return () => window.clearTimeout(timer);
  }, [activeSystemId, themeMediaVersion, windowsDesktopClient]);

  useEffect(() => {
    if (!user) {
      setFavoriteCount(0);
      return;
    }
    let cancelled = false;
    void accountFetch('/api/remote/library/favorites')
      .then((response) => response.ok ? response.json() : { favorites: [] })
      .then((data) => {
        if (!cancelled) setFavoriteCount(Array.isArray(data?.favorites) ? data.favorites.length : 0);
      });
    return () => {
      cancelled = true;
    };
  }, [accountFetch, user]);

  const accountSystems = useMemo(() => {
    const visibleSystems = systems.filter((system) => {
      if (!isSystemVisibleToClient(system.id, clientRuntimeProfile.family)) return false;
      if (clientRuntimeProfile.family !== 'web') return true;
      return isSystemVisibleOnWebWheel(
        isWebNativeOnlySystem(system.id, system.webNativeOnly === true),
        SYSTEMS[system.id]?.releaseStatus === 'beta',
        showBetaSystems,
        showNativeSystems,
      );
    });
    if (!user || favoriteCount < 1) return visibleSystems;
    return [
      { id: FAVORITES_SYSTEM_ID, name: 'Favorites', gameCount: favoriteCount },
      ...visibleSystems,
    ];
  }, [clientRuntimeProfile.family, favoriteCount, showBetaSystems, showNativeSystems, systems, user]);

  const sortedSystems = useMemo(() => sortSystemList(accountSystems, systemSortMode), [accountSystems, systemSortMode]);

  const systemMediaIds = useMemo(() => systems.map((system) => system.id).join(','), [systems]);
  useEffect(() => {
    if (!windowsDesktopClient || !systemMediaIds) return;
    return startWindowsSystemMediaSync({
      systemIds: systemMediaIds.split(','),
      selectedId: activeSystemIdRef.current,
      revision: themeMediaVersion,
      refreshId: mediaSyncRequest,
      onStatus: (status) => window.dispatchEvent(new CustomEvent(WINDOWS_SYSTEM_MEDIA_STATUS_EVENT, { detail: { status } })),
    });
  }, [windowsDesktopClient, systemMediaIds, themeMediaVersion, mediaSyncRequest]);

  useEffect(() => {
    if (windowsDesktopClient && activeSystemId) window.dispatchEvent(new CustomEvent(WINDOWS_SYSTEM_MEDIA_NAVIGATION_EVENT, { detail: { selectedId: activeSystemId } }));
  }, [windowsDesktopClient, activeSystemId]);

  useEffect(() => {
    if (!windowsDesktopClient) return;
    const refresh = () => setMediaSyncRequest((value) => value + 1);
    const changed = () => setLocalMediaEpoch((value) => value + 1);
    window.addEventListener(WINDOWS_SYSTEM_MEDIA_REFRESH_EVENT, refresh);
    window.addEventListener(WINDOWS_SYSTEM_MEDIA_UPDATED_EVENT, changed);
    return () => {
      window.removeEventListener(WINDOWS_SYSTEM_MEDIA_REFRESH_EVENT, refresh);
      window.removeEventListener(WINDOWS_SYSTEM_MEDIA_UPDATED_EVENT, changed);
    };
  }, [windowsDesktopClient]);

  // Derive activeIndex from activeSystemId — always correct regardless of sort order
  const activeIndex = useMemo(() => {
    if (!activeSystemId || sortedSystems.length === 0) return 0;
    const idx = sortedSystems.findIndex(s => s.id === activeSystemId);
    return idx >= 0 ? idx : 0;
  }, [activeSystemId, sortedSystems]);
  const wheelMediaSettleMs = webOsClient ? WEBOS_WHEEL_MEDIA_SETTLE_MS : windowsDesktopClient ? 180 : WHEEL_MEDIA_SETTLE_MS;
  const settledActiveIndex = useSettledValue(activeIndex, wheelMediaSettleMs);
  const wheelMediaSettled = settledActiveIndex === activeIndex;

  useEffect(() => {
    if (libraryGeneration && sortedSystems.length && !sortedSystems.some(s => s.id === activeSystemId)) {
      setActiveSystemId(sortedSystems[0].id);
    }
  }, [libraryGeneration, sortedSystems, activeSystemId]);

  // Persist last system on change
  useEffect(() => {
    if (!activeSystemId) return;
    if (!webOsClient) {
      sessionStorage.setItem(LAST_SYSTEM_STORAGE_KEY, activeSystemId);
      return;
    }
    const timer = window.setTimeout(() => {
      sessionStorage.setItem(LAST_SYSTEM_STORAGE_KEY, activeSystemId);
    }, WEBOS_WHEEL_MEDIA_SETTLE_MS);
    return () => window.clearTimeout(timer);
  }, [activeSystemId, webOsClient]);

  useEffect(() => {
    const syncMediaVersion = () => setThemeMediaVersion(readThemeMediaVersion());
    window.addEventListener('focus', syncMediaVersion);
    window.addEventListener('pageshow', syncMediaVersion);
    return () => {
      window.removeEventListener('focus', syncMediaVersion);
      window.removeEventListener('pageshow', syncMediaVersion);
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    let inFlight = false;

    const refreshFromRevision = async (hintRevision?: string) => {
      if (inFlight) return;
      inFlight = true;
      try {
        const revision = hintRevision || await fetchThemeRevision();
        if (cancelled || !revision || revision === themeMediaVersion) return;
        lastThemeRefreshRef.current = Date.now();
        try {
          localStorage.setItem(THEME_MEDIA_VERSION_KEY, revision);
          localStorage.setItem(LAYOUTS_VERSION_KEY, revision);
        } catch {
          // localStorage may be unavailable in privacy-restricted browser contexts.
        }
        setThemeMediaVersion(revision);
        const apiBase = import.meta.env.VITE_API_BASE || '';
        const [layouts, ws, cornerFlags] = await Promise.all([
          fetch(`${apiBase}/api/layouts`, { cache: 'no-store' })
            .then(r => r.ok ? r.json() : {})
            .catch(() => ({})),
          fetch(`${apiBase}/api/wheel-settings`, { cache: 'no-store' })
            .then(r => r.ok ? r.json() : {})
            .catch(() => ({})) as Promise<WheelSettings>,
          fetchSystemWheelCornerFlags(apiBase),
        ]);
        if (cancelled) return;
        _cachedLayouts = layouts;
        _cachedLayoutsVersion = revision;
        setLayoutData(layouts);
        _cachedMainConfig = cornerFlags;
        setMainConfig(cornerFlags);
        if (ws) {
          _cachedWheelSettings = ws;
          if (ws.baseSize != null) setWheelBaseSize(ws.baseSize);
          if (ws.selectedZoom != null) setWheelSelectedZoom(ws.selectedZoom);
          if (ws.wheelOffset != null) setWheelOffset(ws.wheelOffset);
          if (ws.systemSortMode) setSystemSortMode(ws.systemSortMode);
          setShowBetaStamp(ws.showBetaStamp !== false);
          setShowBetaSystems(ws.showBetaSystems !== false);
          setShowNativeSystems(ws.showNativeSystems !== false);
        }
      } catch {
        // Ignore transient revision fetch failures.
      } finally {
        inFlight = false;
      }
    };

    const handleThemeMediaUpdated = (event: Event) => {
      const revision = (event as CustomEvent<{ revision?: string }>).detail?.revision;
      void refreshFromRevision(typeof revision === 'string' ? revision : undefined);
    };
    const handleVisibleRefresh = () => {
      void refreshFromRevision();
    };
    const handleStorage = (event: StorageEvent) => {
      if (event.key !== THEME_MEDIA_VERSION_KEY && event.key !== LAYOUTS_VERSION_KEY) return;
      void refreshFromRevision(event.newValue || undefined);
    };
    const handleCacheCleared = () => {
      try { systemWheelSnapshotStorage().removeItem(SYSTEM_WHEEL_SNAPSHOT_KEY); } catch {
        // Storage may be unavailable in privacy-restricted browsers.
      }
      setThemeMediaVersion(readThemeMediaVersion());
      if (windowsDesktopClient) setMediaSyncRequest((value) => value + 1);
      void refreshFromRevision();
    };

    void refreshFromRevision();
    const interval = window.setInterval(() => {
      if (document.visibilityState !== 'visible') return;
      if (Date.now() - lastThemeRefreshRef.current < 25_000) return;
      void refreshFromRevision();
    }, 30_000);
    window.addEventListener('focus', handleVisibleRefresh);
    window.addEventListener('pageshow', handleVisibleRefresh);
    window.addEventListener(EMUHUB_THEME_MEDIA_UPDATED_EVENT, handleThemeMediaUpdated);
    window.addEventListener(EMUHUB_FRONTEND_CACHE_CLEARED_EVENT, handleCacheCleared);
    window.addEventListener('storage', handleStorage);

    return () => {
      cancelled = true;
      window.clearInterval(interval);
      window.removeEventListener('focus', handleVisibleRefresh);
      window.removeEventListener('pageshow', handleVisibleRefresh);
      window.removeEventListener(EMUHUB_THEME_MEDIA_UPDATED_EVENT, handleThemeMediaUpdated);
      window.removeEventListener(EMUHUB_FRONTEND_CACHE_CLEARED_EVENT, handleCacheCleared);
      window.removeEventListener('storage', handleStorage);
    };
  }, [themeMediaVersion, windowsDesktopClient]);

  // Warm only the system the user has actually paused on. Rapid wheel input
  // used to fan out large config downloads for six neighbors on every step,
  // which could intermittently delay the selected system and its first media.
  useEffect(() => {
    if (!activeSystemId || activeSystemId === FAVORITES_SYSTEM_ID) return;
    const selectedTimer = window.setTimeout(() => {
      prefetchSystemConfig(activeSystemId);
    }, windowsDesktopClient ? 450 : 80);

    const currentIndex = sortedSystems.findIndex((system) => system.id === activeSystemId);
    const neighborTimer = windowsDesktopClient || currentIndex < 0 ? null : window.setTimeout(() => {
      [-1, 1].forEach((offset) => {
        const system = sortedSystems[(currentIndex + offset + sortedSystems.length) % sortedSystems.length];
        if (system?.id && system.id !== FAVORITES_SYSTEM_ID) prefetchSystemConfig(system.id);
      });
    }, 600);

    return () => {
      window.clearTimeout(selectedTimer);
      if (neighborTimer !== null) window.clearTimeout(neighborTimer);
    };
  }, [activeSystemId, sortedSystems, windowsDesktopClient]);

  // Start decoding the selected system's first visible game media before the
  // user enters its wheel. The rest of a large logo catalog warms at idle
  // priority and never blocks system-wheel input or video playback.
  useEffect(() => {
    if (!activeSystemId || activeSystemId === FAVORITES_SYSTEM_ID) return;
    let cancelled = false;
    let catalogTimer: number | null = null;
    const timer = window.setTimeout(() => {
      void fetchSystemConfig(activeSystemId).then((config) => {
        if (cancelled) return;
        const keys = Object.keys(config.items || {});
        if (!keys.length) return;
        const savedIndex = Number(sessionStorage.getItem(`emuhub-last-game-${activeSystemId}`) || 0);
        const center = Number.isFinite(savedIndex) ? Math.max(0, Math.min(keys.length - 1, savedIndex)) : 0;
        const orderedKeys = wheelWarmHorizon(keys, center, clientRuntimeProfile.family);
        const logoUrls = orderedKeys.map((key) => (
          gameLogoUrl(activeSystemId, key, config.items[key], themeMediaVersion)
        ));
        const firstKey = keys[center] || keys[0];
        const firstGame = config.items[firstKey];
        const artUrls = [withCacheBust(assetUrl('main', 'background', `${activeSystemId}.png`), themeMediaVersion)];
        if (firstGame?.has_back) {
          artUrls.push(withCacheBust(assetUrl(activeSystemId, 'background', `${firstKey}.png`), themeMediaVersion));
        }
        if (firstGame?.has_corner) {
          artUrls.push(withCacheBust(assetUrl(activeSystemId, 'corner', `${firstKey}.png`), themeMediaVersion));
        }
        const web = clientRuntimeProfile.family === 'web';
        if (web) preloadImages([logoUrls[0], ...artUrls], artUrls.length + 1, 'urgent');
        preloadImages(logoUrls.slice(web ? 1 : 0, windowsDesktopClient ? 12 : 18),
          windowsDesktopClient ? 12 : 18, 'urgent', windowsDesktopClient ? { replaceIdle: true } : undefined);
        if (!web) preloadImages(artUrls, artUrls.length, 'urgent');
        catalogTimer = window.setTimeout(() => {
          if (!cancelled) preloadImages(logoUrls, Math.min(windowsDesktopClient ? 64 : web ? 48 : 420, logoUrls.length), 'idle',
            windowsDesktopClient ? { replaceIdle: true } : undefined);
        }, windowsDesktopClient ? 1200 : 900);
        if (firstGame?.has_video && !windowsDesktopClient) {
          preloadVideos([withCacheBust(videoUrl(activeSystemId, firstKey), themeMediaVersion)], 1, 'idle');
        }
      }).catch(() => {});
    }, windowsDesktopClient ? 550 : 90);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      if (catalogTimer !== null) window.clearTimeout(catalogTimer);
    };
  }, [activeSystemId, clientRuntimeProfile.family, themeMediaVersion, windowsDesktopClient]);

  useEffect(() => {
    if (!systems.length) return;
    const timer = window.setTimeout(() => {
      void fetchSearchIndex().catch(() => {});
    }, 900);
    return () => window.clearTimeout(timer);
  }, [systems.length]);

  // When wheel index changes, update the tracked ID
  const handleIndexChange = useCallback((newIndex: number) => {
    const nextSystem = sortedSystems[newIndex];
    if (!nextSystem) return;

    if (
      webOsClient
      && frontendMediaSettings.gameWheelPreviewVideosEnabled
      && nextSystem.id !== FAVORITES_SYSTEM_ID
    ) {
      const nextPosition = layoutData[nextSystem.id]?.video_position
        || themeSystems[nextSystem.id]?.video_position;
      const nextAspect = resolveVideoPositionAspect(
        nextPosition,
        window.innerWidth,
        window.innerHeight,
      );
      const nextSource = withCacheBust(videoUrl('main', nextSystem.id), themeMediaVersion);
      window.dispatchEvent(new CustomEvent(WEBOS_PREVIEW_PRIME_EVENT, {
        detail: { src: resolveClientMediaUrl(nextSource, undefined, nextAspect) },
      }));
    }

    setActiveSystemId(nextSystem.id);
  }, [frontendMediaSettings.gameWheelPreviewVideosEnabled, layoutData, sortedSystems, themeMediaVersion, themeSystems, webOsClient]);

  const wheelItems: WheelItem[] = useMemo(
    () =>
      sortedSystems.map((s) => ({
        id: s.id,
        label: SYSTEMS[s.id]?.name || s.name,
        imageUrl: s.id === FAVORITES_SYSTEM_ID
          ? favoritesWheelLogo
          : withCacheBust(assetUrl(s.id, 'logo'), effectiveMediaVersion),
        subtitle: `${s.gameCount} games`,
        ...(clientRuntimeProfile.family === 'web'
          ? getWebSystemStatusBadges(isWebNativeOnlySystem(s.id, s.webNativeOnly === true), SYSTEMS[s.id]?.releaseStatus === 'beta')
          : {
              badge: windowsDesktopClient && s.desktopNativeReady === false
                ? 'Testing'
                : showBetaStamp && SYSTEMS[s.id]?.releaseStatus === 'beta' ? 'Beta' : undefined,
              badgeTone: showBetaStamp && SYSTEMS[s.id]?.releaseStatus === 'beta'
                ? 'beta-stamp' as const : undefined,
            }),
      })),
    [clientRuntimeProfile.family, showBetaStamp, sortedSystems, effectiveMediaVersion, windowsDesktopClient],
  );

  const activeSystem = sortedSystems[activeIndex];
  const settledActiveSystem = sortedSystems[settledActiveIndex] || activeSystem;
  const activeBackgroundSrc = useMemo(() => {
    if (!activeSystem) return '';
    return systemBackgroundUrl(activeSystem.id, effectiveMediaVersion);
  }, [activeSystem, effectiveMediaVersion]);

  const activeCornerSrc = useMemo(() => {
    if (!frontendMediaSettings.systemWheelCornerArtEnabled) return '';
    if (!activeSystem || activeSystem.id === FAVORITES_SYSTEM_ID) return '';
    const itemFlags = mainConfig[activeSystem.id];
    const defaultFlag = mainConfig['__default__'];
    const hasCorner = itemFlags?.has_corner ?? defaultFlag?.has_corner ?? false;
    if (!hasCorner) return '';
    return withCacheBust(assetUrl('main', 'corner', `${activeSystem.id}.png`), effectiveMediaVersion);
  }, [activeSystem, frontendMediaSettings.systemWheelCornerArtEnabled, mainConfig, effectiveMediaVersion]);

  const backgroundSrc = useMemo(() => {
    if (!settledActiveSystem) return '';
    return systemBackgroundUrl(settledActiveSystem.id, effectiveMediaVersion);
  }, [settledActiveSystem, effectiveMediaVersion]);

  // After the visible wallpaper is ready, prepare just the next Windows
  // system. Cold NAS PNGs can take seconds under load; doing this while the
  // user is paused avoids competing with the selected wallpaper and logos.
  useEffect(() => {
    if (!windowsDesktopClient || !wallpaperReady || visibleWallpaperSource !== backgroundSrc
        || sortedSystems.length < 2 || activeIndex < 0) return;
    const timer = window.setTimeout(() => {
      const next = sortedSystems[(activeIndex + 1) % sortedSystems.length];
      if (next?.id && next.id !== FAVORITES_SYSTEM_ID) {
        preloadImages([systemBackgroundUrl(next.id, effectiveMediaVersion)], 1, 'idle');
      }
    }, 400);
    return () => window.clearTimeout(timer);
  }, [activeIndex, backgroundSrc, sortedSystems, effectiveMediaVersion, visibleWallpaperSource, wallpaperReady, windowsDesktopClient]);

  const cornerSrc = useMemo(() => {
    if (!frontendMediaSettings.systemWheelCornerArtEnabled) return '';
    if (!settledActiveSystem || settledActiveSystem.id === FAVORITES_SYSTEM_ID) return '';
    const itemFlags = mainConfig[settledActiveSystem.id];
    const defaultFlag = mainConfig['__default__'];
    const hasCorner = itemFlags?.has_corner ?? defaultFlag?.has_corner ?? false;
    if (!hasCorner) return '';
    return withCacheBust(assetUrl('main', 'corner', `${settledActiveSystem.id}.png`), effectiveMediaVersion);
  }, [frontendMediaSettings.systemWheelCornerArtEnabled, settledActiveSystem, mainConfig, effectiveMediaVersion]);

  const systemVideoSrc = useMemo(() => {
    if (!frontendMediaSettings.gameWheelPreviewVideosEnabled) return '';
    if (!settledActiveSystem || settledActiveSystem.id === FAVORITES_SYSTEM_ID) return '';
    return withCacheBust(videoUrl('main', settledActiveSystem.id), effectiveMediaVersion);
  }, [frontendMediaSettings.gameWheelPreviewVideosEnabled, settledActiveSystem, effectiveMediaVersion]);

  const urgentPreloadArtUrls = useMemo(() => {
    if (!sortedSystems.length || !activeSystem) return [];
    const urls: string[] = [];
    // Windows WebView2 was starting multi-megabyte wallpapers for every wheel
    // step before media settled, delaying small system logos by over a second.
    // The settled background below is already the image the user can see.
    if (!windowsDesktopClient && activeBackgroundSrc) urls.push(activeBackgroundSrc);
    if (!windowsDesktopClient && activeCornerSrc) urls.push(activeCornerSrc);
    if (backgroundSrc && backgroundSrc !== activeBackgroundSrc) urls.push(backgroundSrc);
    if (cornerSrc && cornerSrc !== activeCornerSrc) urls.push(cornerSrc);
    const neighborOffsets = legacyPerformance || windowsDesktopClient ? []
      : (constrainedTvClient || clientRuntimeProfile.family === 'web' ? [-1, 1] : [-2, -1, 1, 2]);
    for (const offset of neighborOffsets) {
      const i = (activeIndex + offset + sortedSystems.length) % sortedSystems.length;
      const system = sortedSystems[i];
      if (!system) continue;
      urls.push(systemBackgroundUrl(system.id, effectiveMediaVersion));
      if (system.id === FAVORITES_SYSTEM_ID) continue;
      const itemFlags = mainConfig[system.id];
      const defaultFlag = mainConfig['__default__'];
      const hasCorner = itemFlags?.has_corner ?? defaultFlag?.has_corner ?? false;
      if (hasCorner) {
        urls.push(withCacheBust(assetUrl('main', 'corner', `${system.id}.png`), effectiveMediaVersion));
      }
    }
    return urls;
  }, [activeBackgroundSrc, activeCornerSrc, activeIndex, activeSystem, backgroundSrc, clientRuntimeProfile.family, constrainedTvClient, cornerSrc, effectiveMediaVersion, legacyPerformance, mainConfig, sortedSystems, windowsDesktopClient]);

  const preloadArtUrls = useMemo(() => {
    if (legacyPerformance || constrainedTvClient || windowsDesktopClient || clientRuntimeProfile.family === 'web') return [];
    if (!sortedSystems.length || !activeSystem) return [];
    const urls: string[] = [backgroundSrc];
    if (cornerSrc) urls.push(cornerSrc);
    const range = Math.min(10, Math.max(4, Math.ceil(sortedSystems.length / 20)));
    for (let offset = -range; offset <= range; offset += 1) {
      if (offset === 0 || Math.abs(offset) <= 2) continue;
      const i = (activeIndex + offset + sortedSystems.length) % sortedSystems.length;
      const system = sortedSystems[i];
      if (!system) continue;
      urls.push(systemBackgroundUrl(system.id, effectiveMediaVersion));
      if (system.id === FAVORITES_SYSTEM_ID) continue;
      const itemFlags = mainConfig[system.id];
      const defaultFlag = mainConfig['__default__'];
      const hasCorner = itemFlags?.has_corner ?? defaultFlag?.has_corner ?? false;
      if (hasCorner) {
        urls.push(withCacheBust(assetUrl('main', 'corner', `${system.id}.png`), effectiveMediaVersion));
      }
    }
    return urls;
  }, [activeIndex, activeSystem, backgroundSrc, clientRuntimeProfile.family, constrainedTvClient, cornerSrc, effectiveMediaVersion, legacyPerformance, mainConfig, sortedSystems, windowsDesktopClient]);

  useLayoutEffect(() => {
    setWallpaperReady(false);
    setVisibleWallpaperSource('');
  }, [settledActiveSystem?.id, effectiveMediaVersion]);

  const handleBackgroundLoad = useCallback((loaded: boolean, source?: string) => {
    setWallpaperReady(loaded);
    setVisibleWallpaperSource(loaded ? (source || '') : '');
  }, []);

  const activeVideoPosition = useMemo(() => {
    if (!settledActiveSystem) return undefined;
    return layoutData[settledActiveSystem.id]?.video_position || themeSystems[settledActiveSystem.id]?.video_position;
  }, [settledActiveSystem, layoutData, themeSystems]);
  const activeCrt = useMemo(() => {
    if (!settledActiveSystem || settledActiveSystem.id === FAVORITES_SYSTEM_ID) return false;
    const layout = layoutData[settledActiveSystem.id];
    if (layout?.crt_enabled !== undefined) return layout.crt_enabled;
    return !HANDHELD_SYSTEMS.has(settledActiveSystem.id);
  }, [settledActiveSystem, layoutData]);

  const activeCrtRadius = useMemo(() => {
    if (!settledActiveSystem) return 1.8;
    return layoutData[settledActiveSystem.id]?.crt_border_radius ?? 1.8;
  }, [settledActiveSystem, layoutData]);

  const activeVideoShader = useMemo(() => {
    if (legacyPerformance) return 'none';
    if (!settledActiveSystem) return 'none';
    return normalizeFrontendShaderSelection(layoutData[settledActiveSystem.id]?.video_shader || 'none');
  }, [legacyPerformance, settledActiveSystem, layoutData]);

  const handleSelect = useCallback(
    (item: WheelItem) => {
      if (item.id === FAVORITES_SYSTEM_ID) {
        navigate('/favorites');
        return;
      }
      navigate(`/system/${item.id}`);
    },
    [navigate],
  );

  const handleSearchOpen = useCallback(() => {
    setSearchDraft({ q: '', scope: 'all', system: activeSystem?.id || '', origin: 'system-wheel' });
    setSearchOverlayOpen(true);
  }, [activeSystem]);

  const handleSearchSubmit = useCallback(() => {
    const params = buildWheelSearchParams(searchDraft);
    setSearchOverlayOpen(false);
    navigate(`/search?${params.toString()}`);
  }, [navigate, searchDraft]);

  const toggleFullscreen = useCallback(() => {
    if (document.fullscreenElement) {
      document.exitFullscreen();
    } else {
      document.documentElement.requestFullscreen();
    }
  }, []);

  if (loading) {
    return <EmuHubLoadingScreen />;
  }

  if (systems.length === 0) {
    const runtime = (window as Window & {
      __EMUHUB_RUNTIME__?: {
        managementPort?: string;
        managementUrl?: string;
      };
    }).__EMUHUB_RUNTIME__;
    const mgmtUrl = runtime?.managementUrl || '';
    return (
      <div
        className="relative flex h-screen items-center justify-center overflow-hidden px-6"
        style={{ backgroundColor: '#0a0a0f' }}
      >
        <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_top,rgba(37,99,235,0.16),transparent_32%),radial-gradient(circle_at_bottom,rgba(251,191,36,0.10),transparent_26%)]" />
        <div className="pointer-events-none absolute inset-x-0 top-[18%] h-44 bg-[radial-gradient(circle,rgba(59,130,246,0.20),transparent_68%)] blur-3xl" />
        <div className="relative flex max-w-xl flex-col items-center gap-6 text-center">
          <div className="relative flex flex-col items-center gap-4">
            <div className="pointer-events-none absolute inset-x-[-8%] top-[18%] h-24 bg-[radial-gradient(circle,rgba(37,99,235,0.28),transparent_70%)] blur-2xl" />
            <img
              src="/retro-paradise-lockup.webp"
              alt="EmuHub"
              className="relative h-auto w-full max-w-[360px] object-contain drop-shadow-[0_0_34px_rgba(37,99,235,0.24)]"
            />
          </div>
          <h1 className="text-3xl font-bold text-white sm:text-[2.15rem]" style={{ lineHeight: '1.05' }}>
            Welcome to EmuHub
          </h1>
          <p className="max-w-[34rem] text-sm leading-relaxed text-white/58 sm:text-base">
            No systems have been configured yet. Open the management console to run the initial setup — it will scan your ROMs, generate configs, and prepare your library.
          </p>
          <div className="flex w-full max-w-[44rem] flex-col gap-3">
            {mgmtUrl ? (
              <a
                href={mgmtUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center justify-center rounded-2xl bg-primary px-6 py-3.5 text-sm font-semibold text-primary-foreground shadow-[0_18px_50px_rgba(245,158,11,0.26)] transition-all duration-200 hover:-translate-y-0.5 hover:bg-primary/92 hover:shadow-[0_24px_65px_rgba(245,158,11,0.32)] active:translate-y-0"
              >
                Launch Management Console
              </a>
            ) : (
              <div className="rounded-2xl border border-white/10 bg-white/[0.04] px-6 py-3.5 text-sm font-medium text-white/64">
                Management console is available on the LAN only.
              </div>
            )}
            <p className="text-xs tracking-[0.14em] text-white/30 uppercase">
              The management interface runs on a separate port (default: 3000).
            </p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="wheel-screen" style={{ backgroundColor: 'black' }}>
      <ArtLayers
        backgroundSrc={backgroundSrc}
        backgroundFit={webSystemPortrait ? 'cover' : 'fill'}
        cornerSrc={webSystemPortrait ? undefined : cornerSrc}
        urgentPreloadUrls={urgentPreloadArtUrls}
        preloadUrls={preloadArtUrls}
        onBackgroundLoad={handleBackgroundLoad}
      />

      {clientRuntimeProfile.family === 'web' && (
        <div className="web-ps5-system-brand web-ps5-brand" aria-hidden="true">
          <img src="/retro-paradise-lockup.webp" alt="" decoding="async" />
        </div>
      )}

      <VideoPlayer
        src={systemVideoSrc}
        positionStyle={webSystemPortrait ? WEB_SYSTEM_PORTRAIT_VIDEO_POSITION : activeVideoPosition}
        contentFit={webSystemPortrait ? 'contain' : 'fill'}
        active={!!systemVideoSrc}
        resumeOnInput={false}
        mediaAudioEnabled={frontendMediaSettings.mediaAudioEnabled && (!webOsClient || wheelMediaSettled)}
        volume={frontendMediaSettings.videoVolume / 100}
        crtEffect={webSystemPortrait ? false : activeCrt}
        crtBorderRadius={activeCrtRadius}
        wallpaperReady={wallpaperReady && visibleWallpaperSource === backgroundSrc}
        revealDelayMs={webOsClient ? 0 : 260}
        shaderPreset={activeVideoShader}
        decorativeOverlayEnabled={false}
      />

      <HyperspinWheel
        items={wheelItems}
        activeIndex={activeIndex}
        onIndexChange={handleIndexChange}
        onSelect={handleSelect}
        onSearch={handleSearchOpen}
        enabled={!searchOverlayOpen}
        baseSize={wheelBaseSize}
        selectedZoom={wheelSelectedZoom}
        normalizeLogoSize={frontendMediaSettings.systemWheelLogoNormalizationEnabled}
        subtitlePlacement={webSystemPortrait ? 'centered-above' : 'adjacent'}
        className="absolute top-0 h-full"
        style={webSystemPortrait
          ? { top: '30dvh', height: '70dvh', right: 0, width: '100vw' }
          : { right: `${wheelOffset}vw`, width: `${40 + wheelOffset}vw` }}
      />

      <div
        data-emuhub-account-area="true"
        className={`absolute top-4 z-30 flex items-center gap-2 ${clientRuntimeProfile.family === 'web' ? 'web-ps5-system-actions' : ''}`}
        style={clientRuntimeProfile.family === 'web' ? undefined : { right: webOsClient ? '124px' : '1rem' }}
      >
        {windowsDesktopClient && <WindowsQuickPanel />}
        <AccountButton />
        {user && frontendMediaSettings.webNetplayEnabled && <NetplayButton enabled={!searchOverlayOpen} accountBar />}
        <button
          onClick={() => navigate('/help')}
          className="inline-flex h-11 w-11 items-center justify-center rounded-md border border-white/15 bg-black/40 text-white/60 backdrop-blur-sm transition-colors duration-150 hover:bg-black/60 hover:text-white"
          title="Help & About"
          aria-label="Help & About"
          type="button"
        >
          <CircleHelp className="h-5 w-5" />
        </button>
        {(clientRuntimeProfile.family === 'web' || clientRuntimeProfile.family === 'desktop-windows') && (
          <button
            onClick={() => {
              if (clientRuntimeProfile.family === 'desktop-windows') {
                void toggleDesktopFullscreen().catch(() => toast.error('Could not change desktop fullscreen.'));
              }
              else toggleFullscreen();
            }}
            className="inline-flex h-11 w-11 items-center justify-center rounded-md bg-black/40 backdrop-blur-sm border border-white/15 text-white/60 hover:text-white hover:bg-black/60 transition-colors duration-150 active:scale-95"
            title={clientRuntimeProfile.family === 'desktop-windows' ? 'Toggle fullscreen (Ctrl+Alt+F)' : 'Toggle fullscreen'}
            aria-label="Toggle fullscreen"
            type="button"
          >
            <Maximize className="w-5 h-5" />
          </button>
        )}
      </div>

      <div className={`absolute bottom-4 left-1/2 -translate-x-1/2 z-20 ${clientRuntimeProfile.family === 'web' ? 'web-ps5-wheel-footer' : 'text-white/30 text-xs tracking-widest uppercase'}`}>
        <span className={clientRuntimeProfile.family === 'web' ? 'hidden sm:inline' : ''}>
          {searchOverlayOpen
            ? 'Type · Enter/Start search · A select key · Backspace/B delete · Esc/Select close'
            : '↑↓ Navigate · Enter select · / Search · Select on gamepad · 🎮 Controller supported'}
        </span>
        {clientRuntimeProfile.family === 'web' && (
          <span className="sm:hidden">
            {searchOverlayOpen ? 'Search systems · Tap a result' : 'Swipe to browse · Tap a system'}
          </span>
        )}
      </div>

      <WheelSearchOverlay
        open={searchOverlayOpen}
        query={searchDraft.q}
        scope={searchDraft.scope}
        systemId={searchDraft.system || activeSystem?.id || ''}
        origin={searchDraft.origin}
        systemName={activeSystem ? (SYSTEMS[activeSystem.id]?.name || activeSystem.name) : 'Selected System'}
        systemOptions={sortedSystems}
        onClose={() => setSearchOverlayOpen(false)}
        onSubmit={handleSearchSubmit}
        onQueryChange={(value) => setSearchDraft((current) => ({ ...current, q: value }))}
        onScopeChange={(value) => setSearchDraft((current) => ({ ...current, scope: value }))}
        onSystemChange={(value) => setSearchDraft((current) => ({ ...current, system: value, scope: 'system' }))}
      />
    </div>
  );
}
