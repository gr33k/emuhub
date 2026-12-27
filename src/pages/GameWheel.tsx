import { useState, useEffect, useLayoutEffect, useMemo, useCallback, useRef } from 'react';
import { useParams, useNavigate, useLocation } from 'react-router-dom';
import { useLibraryScan } from '@/hooks/useLibraryScan';
import { HyperspinWheel, WheelItem } from '@/components/HyperspinWheel';
import { NetplayButton } from '@/components/netplay/NetplayButton';
import { AccountButton } from '@/components/account/AccountButton';
import { WindowsQuickPanel } from '@/components/WindowsQuickPanel';
import { VideoPlayer, WEBOS_PREVIEW_PRIME_EVENT } from '@/components/VideoPlayer';
import { ArtLayers } from '@/components/ArtLayers';
import { LogoReadabilityHalo } from '@/components/LogoReadabilityHalo';
import { WheelSearchOverlay } from '@/components/WheelSearchOverlay';
import EmuHubLoadingScreen from '@/components/EmuHubLoadingScreen';
import { resolveVideoPosition, resolveVideoPositionAspect } from '@/lib/mediaPosition';
import { fetchSystemConfig, getCachedSystemConfig, getCachedSystems, assetUrl, videoUrl, SystemConfig, GameItem, THEME_MEDIA_VERSION_KEY, withCacheBust, fetchThemeRevision, EMUHUB_THEME_MEDIA_UPDATED_EVENT, EMUHUB_FRONTEND_CACHE_CLEARED_EVENT, fetchSystems, SystemListItem } from '@/config/api';
import { normalizeFrontendShaderSelection } from '@/config/frontendShaders';
import { gameLogoUrl } from '@/config/api';
import { SYSTEMS } from '@/config/coremap';
import { buildGameRouteSlug } from '@/lib/slug';
import { buildLaunchRouteState, type LaunchArt } from '@/lib/launchArt';
import { rememberWebLoaderGame } from '@/lib/webLoaderArtwork';
import { getDiscBadge, getSegaCdVariantBadge } from '@/lib/discBadge';
import { beginWindowsGameLaunch, endWindowsGameLaunch, isImageLoaded, loadImage } from '@/lib/mediaCache';
import { useFrontendMediaSettings } from '@/lib/frontendSettings';
import { fetchWheelSettings, useWheelSettingsRefresh } from '@/lib/wheelSettings';
import { useSettledValue } from '@/lib/useSettledValue';
import { buildWheelSearchParams, WheelSearchState } from '@/lib/wheelSearch';
import { CircleHelp, Maximize, Star } from 'lucide-react';
import { toast } from 'sonner';
import { useAccount } from '@/lib/account';
import { getClientRuntimeProfile, isLegacyFireTvClient, resolveClientMediaUrl } from '@/lib/clientPerformance';
import { isWebNativeOnlySystem } from '@/lib/webNativeOnly';
import { getFdsLanguageBadge } from '@/lib/fdsLanguageBadge';
import { getGameDisplayTitle } from '@/lib/gamePresentation';
import { findWheelReturnIndex } from '@/lib/wheelReturnSelection';
import { LAST_SYSTEM_STORAGE_KEY } from '@/lib/systemWheelReturn';

type WebOsNativeBridge = {
  isAvailable: () => boolean;
  cleanupNativeRuntime?: () => Promise<{ requested: boolean }>;
  requestAndLaunch: (request: {
    systemId: string;
    gameKey: string;
    core?: string;
    returnTo?: 'wheel' | 'favorites';
    settings?: Record<string, unknown>;
  }) => Promise<{ launched: boolean }>;
};

const HANDHELD_SYSTEMS = new Set([
  'gb', 'gbc', 'gba', 'nds', 'vb', 'pokemini', 'segaGG', 'lynx', 'ngp', 'ws', 'psp',
]);
const WEBOS_NATIVE_LAUNCH_TIMEOUT_MS = 180000;

/** Determine CRT from config, falling back to HANDHELD_SYSTEMS heuristic */
function shouldUseCrt(
  config: SystemConfig | null,
  systemId: string | undefined,
  layoutData?: { crt_enabled?: boolean } | null,
): boolean {
  if (!systemId) return false;
  if (layoutData?.crt_enabled !== undefined) {
    return layoutData.crt_enabled;
  }
  if (config?.defaults.crt_enabled !== undefined) {
    return config.defaults.crt_enabled;
  }
  return !HANDHELD_SYSTEMS.has(systemId);
}

function getCrtBorderRadius(
  config: SystemConfig | null,
  layoutData?: { crt_border_radius?: number } | null,
): number {
  if (layoutData?.crt_border_radius !== undefined) {
    return layoutData.crt_border_radius;
  }
  if (config?.defaults.crt_border_radius !== undefined) {
    return config.defaults.crt_border_radius;
  }
  return 1.8;
}

function getVideoShader(
  config: SystemConfig | null,
  game: GameItem | undefined,
  layoutData?: { video_shader?: string } | null,
): string {
  if (game?.video_shader) return normalizeFrontendShaderSelection(game.video_shader);
  if (layoutData?.video_shader) return normalizeFrontendShaderSelection(layoutData.video_shader);
  if (config?.defaults.video_shader) {
    return normalizeFrontendShaderSelection(config.defaults.video_shader);
  }
  return 'none';
}

type ThemeSystems = Record<string, { video_position?: string }>;
type LayoutData = { video_position?: string; crt_enabled?: boolean; crt_border_radius?: number; video_shader?: string };
type WheelSettings = {
  baseSize?: number;
  selectedZoom?: number;
  showPlatformOverlay?: boolean;
  showDiscBadge?: boolean;
  wheelOffset?: number;
};

const GAME_WHEEL_CACHE_TTL_MS = 5 * 60 * 1000;
const WHEEL_MEDIA_SETTLE_MS = 180;
const readThemeMediaVersion = () => {
  try {
    return localStorage.getItem(THEME_MEDIA_VERSION_KEY) || '';
  } catch {
    return '';
  }
};
const configCache = new Map<string, SystemConfig>();
let configGeneration = 0;
const configCacheTs = new Map<string, number>();
let themeSystemsCache: ThemeSystems | null = null;
let themeSystemsCacheTs = 0;
let themeSystemsPromise: Promise<ThemeSystems> | null = null;
let wheelSettingsCache: WheelSettings | null = null;
let wheelSettingsCacheTs = 0;
let wheelSettingsPromise: Promise<WheelSettings> | null = null;
const layoutCache = new Map<string, { data: LayoutData | null; cachedAt: number }>();

function normalizeDirectionalOffset(offset: number, total: number): number {
  if (total <= 0) return offset;
  let adjusted = offset;
  if (adjusted > total / 2) adjusted -= total;
  if (adjusted < -total / 2) adjusted += total;
  return adjusted;
}

function stemFromSourceFile(value: string | undefined): string {
  const raw = String(value || '').trim();
  if (!raw) return '';
  const normalized = raw.replace(/\\/g, '/');
  const leaf = normalized.split('/').pop() || normalized;
  return leaf.replace(/\.[^.]+$/, '');
}

async function fetchThemeSystems(): Promise<ThemeSystems> {
  if (themeSystemsCache && Date.now() - themeSystemsCacheTs < GAME_WHEEL_CACHE_TTL_MS) {
    return themeSystemsCache;
  }
  if (themeSystemsPromise) return themeSystemsPromise;
  themeSystemsPromise = fetch('/default-theme/manifest.json', { cache: 'force-cache' })
    .then((response) => (response.ok ? response.json() : { systems: {} }))
    .catch(() => ({ systems: {} }))
    .then((manifest) => {
      themeSystemsCache = manifest?.systems || {};
      themeSystemsCacheTs = Date.now();
      return themeSystemsCache;
    })
    .finally(() => {
      themeSystemsPromise = null;
    });
  return themeSystemsPromise;
}

async function fetchWheelSettingsCached(): Promise<WheelSettings> {
  if (wheelSettingsCache && Date.now() - wheelSettingsCacheTs < GAME_WHEEL_CACHE_TTL_MS) {
    return wheelSettingsCache;
  }
  if (wheelSettingsPromise) return wheelSettingsPromise;
  wheelSettingsPromise = fetchWheelSettings()
    .catch(() => ({}))
    .then((ws) => {
      wheelSettingsCache = ws || {};
      wheelSettingsCacheTs = Date.now();
      return wheelSettingsCache;
    })
    .finally(() => {
      wheelSettingsPromise = null;
    });
  return wheelSettingsPromise;
}

/** Resolve a field from game item, falling back to system defaults */
function resolve<K extends keyof GameItem>(
  game: GameItem | undefined,
  defaults: SystemConfig['defaults'],
  key: K,
): GameItem[K] {
  if (game && game[key] !== undefined) return game[key];
  return (defaults as Partial<GameItem>)[key];
}

export default function GameWheel() {
  const { systemId } = useParams<{ systemId: string }>();
  const libraryGeneration = useLibraryScan();
  const navigate = useNavigate();
  const location = useLocation();
  const { accountFetch, user } = useAccount();
  const frontendMediaSettings = useFrontendMediaSettings();
  const runtimeProfile = getClientRuntimeProfile();
  const legacyPerformance = isLegacyFireTvClient();
  const fireTvClient = runtimeProfile.family === 'fire-tv';
  const webOsClient = runtimeProfile.family === 'webos';
  const windowsDesktopClient = runtimeProfile.family === 'desktop-windows';
  useEffect(() => {
    if (windowsDesktopClient) endWindowsGameLaunch();
  }, [windowsDesktopClient]);
  const constrainedTvClient = fireTvClient || webOsClient;
  const wheelCornerArtEnabled = frontendMediaSettings.systemWheelCornerArtEnabled === true;
  const launchPendingRef = useRef(false);
  const launchPendingTimerRef = useRef<number | null>(null);
  const nativeLaunchFallbackTimerRef = useRef<number | null>(null);
  const nativeLaunchActiveRef = useRef(false);
  const nativeLaunchSawHiddenRef = useRef(false);
  const nativeLaunchToastRef = useRef<string | number | null>(null);
  const webOsPreviewWarmInFlightRef = useRef(false);
  const cachedConfig = systemId ? configCache.get(systemId) || getCachedSystemConfig(systemId) || null : null;
  const [config, setConfig] = useState<SystemConfig | null>(cachedConfig);
  const cachedLayout = systemId ? layoutCache.get(systemId) : null;
  const [layoutData, setLayoutData] = useState<LayoutData | null>(cachedLayout && Date.now() - cachedLayout.cachedAt < GAME_WHEEL_CACHE_TTL_MS ? cachedLayout.data : null);
  const [themeSystems, setThemeSystems] = useState<ThemeSystems>(themeSystemsCache || {});
  const [activeIndex, setActiveIndex] = useState(() => {
    const saved = sessionStorage.getItem(`emuhub-last-game-${systemId}`);
    return saved ? parseInt(saved, 10) || 0 : 0;
  });
  const [loading, setLoading] = useState(!cachedConfig);
  const [showVideo, setShowVideo] = useState(false);
  const [wheelBaseSize, setWheelBaseSize] = useState(wheelSettingsCache?.baseSize ?? 100);
  const [wheelSelectedZoom, setWheelSelectedZoom] = useState(wheelSettingsCache?.selectedZoom ?? 115);
  const [showPlatformOverlay, setShowPlatformOverlay] = useState(wheelSettingsCache?.showPlatformOverlay ?? true);
  const [showDiscBadge, setShowDiscBadge] = useState(wheelSettingsCache?.showDiscBadge ?? true);
  const [wheelOffset, setWheelOffset] = useState(wheelSettingsCache?.wheelOffset ?? 0);
  const [wallpaperReady, setWallpaperReady] = useState(false);
  const [visibleWallpaperSource, setVisibleWallpaperSource] = useState('');
  const [activeScreenshotReady, setActiveScreenshotReady] = useState(false);
  const [activeScreenshotResolved, setActiveScreenshotResolved] = useState(false);
  const [themeMediaVersion, setThemeMediaVersion] = useState<string>(readThemeMediaVersion);
  const [searchOverlayOpen, setSearchOverlayOpen] = useState(false);
  const [searchDraft, setSearchDraft] = useState<WheelSearchState>({ q: '', scope: 'system', system: systemId || '', origin: 'game-wheel' });
  const [searchSystems, setSearchSystems] = useState<SystemListItem[]>(() => getCachedSystems() || []);
  const [favoriteKeys, setFavoriteKeys] = useState<Set<string>>(() => new Set());
  const [nativeLaunchArt, setNativeLaunchArt] = useState<LaunchArt | null>(null);
  const videoTimerRef = useRef<number | null>(null);
  const lastThemeRefreshRef = useRef(0);
  const lastActiveIndexRef = useRef(activeIndex);
  const scrollDirectionRef = useRef<1 | -1>(1);

  useWheelSettingsRefresh((ws) => {
    wheelSettingsCache = ws;
    wheelSettingsCacheTs = Date.now();
    if (ws.baseSize != null) setWheelBaseSize(ws.baseSize);
    if (ws.selectedZoom != null) setWheelSelectedZoom(ws.selectedZoom);
    if (ws.wheelOffset != null) setWheelOffset(ws.wheelOffset);
    if (ws.showPlatformOverlay != null) setShowPlatformOverlay(ws.showPlatformOverlay);
    if (ws.showDiscBadge != null) setShowDiscBadge(ws.showDiscBadge);
  });

  useEffect(() => {
    if (!user) {
      setFavoriteKeys(new Set());
      return;
    }
    let cancelled = false;
    void accountFetch('/api/remote/library/favorites')
      .then((response) => response.ok ? response.json() : { favorites: [] })
      .then((data) => {
        if (cancelled) return;
        const keys = new Set<string>();
        if (Array.isArray(data?.favorites)) {
          for (const favorite of data.favorites) keys.add(`${favorite.systemId}:${favorite.gameKey}`);
        }
        setFavoriteKeys(keys);
      });
    return () => {
      cancelled = true;
    };
  }, [accountFetch, user]);

  useEffect(() => {
    if (!systemId) return;
    let cancelled = false;
    if (configGeneration !== libraryGeneration) {
      configGeneration = libraryGeneration;
      configCache.clear();
      configCacheTs.clear();
    }
    const cached = configCache.get(systemId) || getCachedSystemConfig(systemId) || null;
    const savedIndex = sessionStorage.getItem(`emuhub-last-game-${systemId}`);

    setActiveIndex(savedIndex ? parseInt(savedIndex, 10) || 0 : 0);
    setConfig(cached);
    setLoading(!cached);
    if (themeSystemsCache) setThemeSystems(themeSystemsCache);
    if (wheelSettingsCache) {
      if (wheelSettingsCache.baseSize != null) setWheelBaseSize(wheelSettingsCache.baseSize);
      if (wheelSettingsCache.selectedZoom != null) setWheelSelectedZoom(wheelSettingsCache.selectedZoom);
      if (wheelSettingsCache.showPlatformOverlay != null) setShowPlatformOverlay(wheelSettingsCache.showPlatformOverlay);
      if (wheelSettingsCache.showDiscBadge != null) setShowDiscBadge(wheelSettingsCache.showDiscBadge);
      if (wheelSettingsCache.wheelOffset != null) setWheelOffset(wheelSettingsCache.wheelOffset);
    }

    void fetchSystemConfig(systemId)
      .then((nextConfig) => {
        if (cancelled) return;
        configCache.set(systemId, nextConfig);
        configCacheTs.set(systemId, Date.now());
        setConfig(nextConfig);
      })
      .catch(console.error)
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    void fetchThemeSystems()
      .then((nextThemeSystems) => {
        if (!cancelled) return;
        setThemeSystems(nextThemeSystems);
      });

    void fetchWheelSettingsCached()
      .then((ws) => {
        if (cancelled) return;
        if (ws.baseSize != null) setWheelBaseSize(ws.baseSize);
        if (ws.selectedZoom != null) setWheelSelectedZoom(ws.selectedZoom);
        if (ws.showPlatformOverlay != null) setShowPlatformOverlay(ws.showPlatformOverlay);
        if (ws.showDiscBadge != null) setShowDiscBadge(ws.showDiscBadge);
        if (ws.wheelOffset != null) setWheelOffset(ws.wheelOffset);
      });

    return () => {
      cancelled = true;
    };
  }, [systemId, libraryGeneration]);

  useEffect(() => {
    let cancelled = false;
    const cachedSystems = getCachedSystems();
    if (cachedSystems) {
      setSearchSystems(cachedSystems);
    }
    fetchSystems()
      .then((systems) => {
        if (!cancelled) setSearchSystems(systems);
      })
      .catch(() => {
        if (!cancelled) setSearchSystems([]);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!systemId) {
      setLayoutData(null);
      return;
    }
    let cancelled = false;
    const cached = layoutCache.get(systemId);
    if (cached && Date.now() - cached.cachedAt < GAME_WHEEL_CACHE_TTL_MS) {
      setLayoutData(cached.data);
    }
    fetch(`${import.meta.env.VITE_API_BASE || ''}/api/layout/${systemId}`, { cache: 'no-store' })
      .then((response) => (response.ok ? response.json() : null))
      .then((data) => {
        if (cancelled) return;
        layoutCache.set(systemId, { data, cachedAt: Date.now() });
        setLayoutData(data);
      })
      .catch(() => {
        if (cancelled) return;
        layoutCache.set(systemId, { data: null, cachedAt: Date.now() });
        setLayoutData(null);
      });
    return () => {
      cancelled = true;
    };
  }, [systemId]);

  // Persist last game index per system
  useEffect(() => {
    if (systemId) {
      sessionStorage.setItem(`emuhub-last-game-${systemId}`, String(activeIndex));
    }
  }, [activeIndex, systemId]);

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
    if (!systemId) return;
    let cancelled = false;
    let inFlight = false;
    let suspendedUntil = 0;

    const refreshFromRevision = async (hintRevision?: string) => {
      if (inFlight) return;
      if (suspendedUntil && Date.now() < suspendedUntil) return;
      inFlight = true;
      try {
        const revision = hintRevision || await fetchThemeRevision();
        suspendedUntil = 0;
        if (cancelled || !revision || revision === themeMediaVersion) return;
        lastThemeRefreshRef.current = Date.now();
        try {
          localStorage.setItem(THEME_MEDIA_VERSION_KEY, revision);
        } catch {
          // localStorage may be unavailable in privacy-restricted browser contexts.
        }
        setThemeMediaVersion(revision);

        const apiBase = import.meta.env.VITE_API_BASE || '';
        const [nextLayout, nextWheelSettings] = await Promise.all([
          fetch(`${apiBase}/api/layout/${systemId}`, { cache: 'no-store' })
            .then((response) => (response.ok ? response.json() : null))
            .catch(() => null),
          fetch(`${apiBase}/api/wheel-settings`, { cache: 'no-store' })
            .then(r => r.ok ? r.json() : {})
            .catch(() => ({})),
        ]);
        if (cancelled) return;
        layoutCache.set(systemId, { data: nextLayout, cachedAt: Date.now() });
        setLayoutData(nextLayout);
        wheelSettingsCache = nextWheelSettings || {};
        wheelSettingsCacheTs = Date.now();
        if (nextWheelSettings.baseSize != null) setWheelBaseSize(nextWheelSettings.baseSize);
        if (nextWheelSettings.selectedZoom != null) setWheelSelectedZoom(nextWheelSettings.selectedZoom);
        if (nextWheelSettings.showPlatformOverlay != null) setShowPlatformOverlay(nextWheelSettings.showPlatformOverlay);
        if (nextWheelSettings.showDiscBadge != null) setShowDiscBadge(nextWheelSettings.showDiscBadge);
        if (nextWheelSettings.wheelOffset != null) setWheelOffset(nextWheelSettings.wheelOffset);
      } catch (error) {
        const message = error instanceof Error ? error.message : '';
        if (message.includes('404')) {
          suspendedUntil = Date.now() + 60_000;
        }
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
      if (event.key !== THEME_MEDIA_VERSION_KEY) return;
      void refreshFromRevision(event.newValue || undefined);
    };
    const handleCacheCleared = () => {
      setThemeMediaVersion(readThemeMediaVersion());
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
  }, [systemId, themeMediaVersion]);

  // Build items list, filtering clones
  const { wheelItems, gameKeys } = useMemo(() => {
    if (!config) return { wheelItems: [] as WheelItem[], gameKeys: [] as string[] };
    const keys: string[] = [];
    const items: WheelItem[] = [];
    const PLATFORM_LABELS: Record<string, string> = {
      pc: 'DOS', windows: 'Windows', amiga: 'Amiga', fmtowns: 'FM-Towns',
      macintosh: 'Mac', '3do': '3DO', segacd: 'Sega CD', pc98: 'PC-98',
      cd_dos: 'CD DOS', ega_dos: 'EGA DOS', vga_dos: 'VGA DOS',
      floppy_dos: 'Floppy DOS', floppy_vga: 'Floppy VGA', cd_vga: 'CD VGA',
      vga_remake: 'VGA Remake', atarist: 'Atari ST', c64: 'C64',
      psx: 'PS1', multi: 'Multi Platform',
    };
    const inferScummVmPlatformFallback = (label: string) => {
      const value = String(label || '').toLowerCase();
      if (/\bmulti(?:\s*|-)?platform\b/.test(value)) return 'multi';
      if (/\bmac\b|\bmacintosh\b/.test(value)) return 'macintosh';
      return '';
    };
    for (const [key, game] of Object.entries(config.items)) {
      if (game.cloneof && config.items[game.cloneof]) continue;
      keys.push(key);
      const hasLogo = resolve(game, config.defaults, 'has_logo') !== false;
      const rawPlatform = game.platform || (systemId === 'scummvm'
        ? inferScummVmPlatformFallback(`${game.title || ''} ${key}`)
        : '');
      const badgeParts: string[] = [];
      let discLabel: string | null = null;
      if (showPlatformOverlay && systemId === 'scummvm' && rawPlatform) {
        // Handle dynamic dos_vN labels
        const versionMatch = rawPlatform.match(/^dos_v(\d+)$/);
        badgeParts.push(versionMatch
          ? `DOS v${versionMatch[1]}`
          : (PLATFORM_LABELS[rawPlatform] || rawPlatform.replace(/_/g, ' ').toUpperCase()));
      }
      if (showDiscBadge) {
        if (systemId === 'segaCD') {
          const variantLabel =
            getSegaCdVariantBadge(game.title)
            || getSegaCdVariantBadge(key)
            || getSegaCdVariantBadge(stemFromSourceFile(game.source_file));
          if (variantLabel) badgeParts.push(variantLabel);
        }
        discLabel =
          getDiscBadge(game.title)
          || getDiscBadge(key)
          || getDiscBadge(game.source_file)
          || getDiscBadge(stemFromSourceFile(game.source_file));
        if (discLabel) badgeParts.push(discLabel);
      }
      const fdsLanguageBadge = getFdsLanguageBadge(
        systemId,
        game.source_file,
        config.defaults.fds_language_label_mode,
      );
      if (fdsLanguageBadge) badgeParts.push(fdsLanguageBadge);
      items.push({
        id: key,
        label: getGameDisplayTitle(game.title, key, systemId),
        navigationLabel: key,
        previewImageUrl: resolve(game, config.defaults, 'has_back') === true
          ? withCacheBust(assetUrl(game.type === 'menu' ? 'main' : systemId!, 'background', `${key}.png`), themeMediaVersion)
          : undefined,
        imageUrl: hasLogo
          ? gameLogoUrl(systemId!, key, game, themeMediaVersion)
          : undefined,
        logoFilter: systemId === 'xbox360' && key === 'Halo Reach' && game.logo_revision === 'halo-reach-wheel-20261008'
          ? 'light-on-dark'
          : undefined,
        badge: badgeParts.length ? badgeParts.join(' · ') : undefined,
        badgePlacement: (discLabel || fdsLanguageBadge)
          ? 'below-right'
          : runtimeProfile.family === 'web' && systemId === 'scummvm' && rawPlatform && showPlatformOverlay
            ? 'artwork-corner'
            : undefined,
      });
    }
    return { wheelItems: items, gameKeys: keys };
  }, [config, systemId, showPlatformOverlay, showDiscBadge, themeMediaVersion]);

  useEffect(() => {
    const params = new URLSearchParams(location.search);
    const requested = params.get('returnGame');
    if (!requested || !config || !gameKeys.length) return;
    const index = findWheelReturnIndex(config.items, gameKeys, requested);
    if (index >= 0) setActiveIndex(index);
    params.delete('returnGame');
    navigate({ pathname: location.pathname, search: params.toString() }, { replace: true });
  }, [config, gameKeys, location.pathname, location.search, navigate]);

  const activeGameKey = gameKeys[activeIndex];
  const activeGame = config?.items[activeGameKey];
  const activeFavoriteKey = systemId && activeGameKey ? `${systemId}:${activeGameKey}` : '';
  const isActiveFavorite = Boolean(activeFavoriteKey && favoriteKeys.has(activeFavoriteKey));
  const settledActiveIndex = useSettledValue(activeIndex, windowsDesktopClient ? 450 : WHEEL_MEDIA_SETTLE_MS);
  const mediaGameKey = gameKeys[settledActiveIndex] || activeGameKey;
  const mediaGame = config?.items[mediaGameKey] || activeGame;
  const mediaType = config && mediaGame ? resolve(mediaGame, config.defaults, 'type') : undefined;
  const mediaIsMenuItem = mediaType === 'menu';
  const gameWheelPreviewVideosEnabled = frontendMediaSettings.gameWheelPreviewVideosEnabled !== false;
  const gameWheelPreviewDelayMs = frontendMediaSettings.gameWheelPreviewDelaySeconds * 1000;

  useEffect(() => {
    if (!gameKeys.length) {
      lastActiveIndexRef.current = activeIndex;
      return;
    }
    const previousIndex = lastActiveIndexRef.current;
    if (previousIndex !== activeIndex) {
      const normalizedDelta = normalizeDirectionalOffset(activeIndex - previousIndex, gameKeys.length);
      if (normalizedDelta !== 0) {
        scrollDirectionRef.current = normalizedDelta > 0 ? 1 : -1;
      }
      lastActiveIndexRef.current = activeIndex;
    }
  }, [activeIndex, gameKeys.length]);

  // Video source for active game
  const activeVideoSrc = useMemo(() => {
    if (!gameWheelPreviewVideosEnabled) return '';
    if (!mediaGame || !systemId || !mediaGameKey) return '';
    const hasVideo = resolve(mediaGame, config!.defaults, 'has_video') !== false;
    if (!hasVideo) return '';
    return withCacheBust(mediaIsMenuItem ? videoUrl('main', mediaGameKey) : videoUrl(systemId, mediaGameKey), themeMediaVersion);
  }, [config, gameWheelPreviewVideosEnabled, mediaGame, mediaGameKey, mediaIsMenuItem, systemId, themeMediaVersion]);

  const activeScreenshotSrc = useMemo(() => {
    if (!config || !systemId || !mediaGame || !mediaGameKey) return '';
    if (mediaIsMenuItem) return withCacheBust(assetUrl('main', 'background', `${mediaGameKey}.png`), themeMediaVersion);

    const hasBack = resolve(mediaGame, config.defaults, 'has_back') === true;
    return hasBack ? withCacheBust(assetUrl(systemId, 'background', `${mediaGameKey}.png`), themeMediaVersion) : '';
  }, [config, mediaGame, mediaGameKey, mediaIsMenuItem, systemId, themeMediaVersion]);

  // Saved Layout Editor geometry is authoritative for every game in a system.
  const activeVideoPosition = useMemo(() => {
    if (!config || !systemId) return undefined;

    if (mediaIsMenuItem && mediaGameKey) {
      return resolveVideoPosition({
        savedLayoutPosition: layoutData?.video_position,
        itemPosition: mediaGame?.video_position,
        defaultPosition: config.defaults.video_position as string | undefined,
        themePosition: themeSystems[mediaGameKey]?.video_position || themeSystems[systemId]?.video_position,
      });
    }

    return resolveVideoPosition({
      savedLayoutPosition: layoutData?.video_position,
      itemPosition: mediaGame?.video_position,
      defaultPosition: config.defaults.video_position as string | undefined,
      themePosition: themeSystems[systemId]?.video_position,
    });
  }, [config, layoutData, mediaGame, mediaGameKey, mediaIsMenuItem, systemId, themeSystems]);

  const resolveGamePreviewMediaUrl = useCallback((index: number) => {
    if (!config || !systemId) return '';
    const gameKey = gameKeys[index];
    const game = config.items[gameKey];
    if (!gameKey || !game || resolve(game, config.defaults, 'has_video') === false) return '';
    const isMenuItem = resolve(game, config.defaults, 'type') === 'menu';
    const position = resolveVideoPosition({
      savedLayoutPosition: layoutData?.video_position,
      itemPosition: game.video_position,
      defaultPosition: config.defaults.video_position as string | undefined,
      themePosition: isMenuItem
        ? themeSystems[gameKey]?.video_position || themeSystems[systemId]?.video_position
        : themeSystems[systemId]?.video_position,
    });
    const aspect = resolveVideoPositionAspect(position, window.innerWidth, window.innerHeight);
    const source = withCacheBust(
      isMenuItem ? videoUrl('main', gameKey) : videoUrl(systemId, gameKey),
      themeMediaVersion,
    );
    return resolveClientMediaUrl(source, undefined, aspect);
  }, [config, gameKeys, layoutData, systemId, themeMediaVersion, themeSystems]);

  const handleIndexChange = useCallback((newIndex: number) => {
    if (
      webOsClient
      && gameWheelPreviewVideosEnabled
      && config
      && systemId
    ) {
      const nextSource = resolveGamePreviewMediaUrl(newIndex);
      if (nextSource) {
        window.dispatchEvent(new CustomEvent(WEBOS_PREVIEW_PRIME_EVENT, {
          detail: { src: nextSource },
        }));
      }
    }

    setActiveIndex(newIndex);
  }, [config, gameWheelPreviewVideosEnabled, resolveGamePreviewMediaUrl, systemId, webOsClient]);

  useEffect(() => {
    if (!webOsClient || !gameWheelPreviewVideosEnabled || gameKeys.length < 2) return;
    const timer = window.setTimeout(async () => {
      if (webOsPreviewWarmInFlightRef.current) return;
      const direction = scrollDirectionRef.current > 0 ? 1 : -1;
      const nextIndex = (activeIndex + direction + gameKeys.length) % gameKeys.length;
      const nextSource = resolveGamePreviewMediaUrl(nextIndex);
      if (!nextSource) return;
      webOsPreviewWarmInFlightRef.current = true;
      try {
        const response = await fetch(nextSource, { cache: 'force-cache' });
        await response.body?.cancel();
      } catch {
        // The visible decoder remains authoritative; warming is best effort.
      } finally {
        webOsPreviewWarmInFlightRef.current = false;
      }
    }, 700);
    return () => window.clearTimeout(timer);
  }, [activeIndex, gameKeys.length, gameWheelPreviewVideosEnabled, resolveGamePreviewMediaUrl, webOsClient]);

  const usePerGameWallpaper = frontendMediaSettings.gameWheelPerGameWallpapersEnabled && !!activeScreenshotSrc;

  // Background: keep the main theme system wallpaper fixed unless per-game wallpapers are enabled
  const backgroundSrc = useMemo(() => {
    if (!systemId) return '';
    if (usePerGameWallpaper) return activeScreenshotSrc;
    return withCacheBust(assetUrl('main', 'background', `${systemId}.png`), themeMediaVersion);
  }, [activeScreenshotSrc, systemId, themeMediaVersion, usePerGameWallpaper]);

  // Corner art: game box art
  const cornerSrc = useMemo(() => {
    if (!wheelCornerArtEnabled) return '';
    if (!config || !systemId) return '';
    if (mediaIsMenuItem && mediaGameKey) {
      return withCacheBust(assetUrl('main', 'corner', `${mediaGameKey}.png`), themeMediaVersion);
    }

    const useGameCorner = !!mediaGame && !!mediaGameKey && resolve(mediaGame, config.defaults, 'has_corner') === true;
    if (useGameCorner) {
      return withCacheBust(assetUrl(systemId, 'corner', `${mediaGameKey}.png`), themeMediaVersion);
    }

    return config.defaults.has_corner === false
      ? ''
      : withCacheBust(assetUrl(systemId, 'corner', 'default.png'), themeMediaVersion);
  }, [config, mediaGame, mediaGameKey, mediaIsMenuItem, systemId, themeMediaVersion, wheelCornerArtEnabled]);

  const posterSrc = useMemo(() => {
    if (!activeScreenshotSrc) return '';
    if (!gameWheelPreviewVideosEnabled) return '';
    if (usePerGameWallpaper) return '';
    return activeScreenshotSrc;
  }, [activeScreenshotSrc, gameWheelPreviewVideosEnabled, usePerGameWallpaper]);

  const urgentPreloadUrls = useMemo(() => {
    if (!config || !systemId || !gameKeys.length) return [];
    const urls: string[] = [backgroundSrc];
    // The immediate target (0) is intentionally preloaded while the displayed
    // artwork remains on the settled item. This keeps fast scrolling smooth
    // without making the eventual screenshot/corner/video wait another 180ms.
    const directionalOffsets = legacyPerformance || constrainedTvClient
      ? [0]
      : windowsDesktopClient
        ? scrollDirectionRef.current > 0 ? [0, 1] : [0, -1]
      : scrollDirectionRef.current > 0 ? [0, 1, 2, 3, -1] : [0, -1, -2, -3, 1];
    for (const offset of directionalOffsets) {
      const i = (activeIndex + offset + gameKeys.length) % gameKeys.length;
      const key = gameKeys[i];
      const game = config.items[key];
      if (!key || !game) continue;
      const itemType = resolve(game, config.defaults, 'type');
      if (itemType === 'menu') {
        urls.push(withCacheBust(assetUrl('main', 'background', `${key}.png`), themeMediaVersion));
        if (wheelCornerArtEnabled) {
          urls.push(withCacheBust(assetUrl('main', 'corner', `${key}.png`), themeMediaVersion));
        }
        continue;
      }
      if (resolve(game, config.defaults, 'has_back') === true) {
        urls.push(withCacheBust(assetUrl(systemId, 'background', `${key}.png`), themeMediaVersion));
      }
      if (wheelCornerArtEnabled && resolve(game, config.defaults, 'has_corner') === true) {
        urls.push(withCacheBust(assetUrl(systemId, 'corner', `${key}.png`), themeMediaVersion));
      }
    }
    if (cornerSrc) urls.push(cornerSrc);
    if (activeScreenshotSrc) urls.push(activeScreenshotSrc);
    return urls;
  }, [activeIndex, activeScreenshotSrc, backgroundSrc, config, constrainedTvClient, cornerSrc, gameKeys, legacyPerformance, systemId, themeMediaVersion, wheelCornerArtEnabled, windowsDesktopClient]);

  const preloadUrls = useMemo(() => {
    if (legacyPerformance || constrainedTvClient || windowsDesktopClient) return [];
    if (!config || !systemId || !gameKeys.length) return [];
    const urls: string[] = [backgroundSrc];
    const range = Math.min(12, Math.max(4, Math.ceil(gameKeys.length / 20)));
    const directionalOffsets: number[] = [];
    for (let distance = 2; distance <= range; distance += 1) {
      if (scrollDirectionRef.current > 0) {
        directionalOffsets.push(distance, -distance);
      } else {
        directionalOffsets.push(-distance, distance);
      }
    }
    for (const offset of directionalOffsets) {
      const i = (activeIndex + offset + gameKeys.length) % gameKeys.length;
      const key = gameKeys[i];
      const game = config.items[key];
      if (!key || !game) continue;
      const itemType = resolve(game, config.defaults, 'type');
      if (itemType === 'menu') {
        urls.push(withCacheBust(assetUrl('main', 'background', `${key}.png`), themeMediaVersion));
        if (wheelCornerArtEnabled) {
          urls.push(withCacheBust(assetUrl('main', 'corner', `${key}.png`), themeMediaVersion));
        }
        continue;
      }
      if (resolve(game, config.defaults, 'has_back') === true) {
        urls.push(withCacheBust(assetUrl(systemId, 'background', `${key}.png`), themeMediaVersion));
      }
      if (wheelCornerArtEnabled && resolve(game, config.defaults, 'has_corner') === true) {
        urls.push(withCacheBust(assetUrl(systemId, 'corner', `${key}.png`), themeMediaVersion));
      }
    }
    if (cornerSrc) urls.push(cornerSrc);
    if (activeScreenshotSrc) urls.push(activeScreenshotSrc);
    return urls;
  }, [activeIndex, activeScreenshotSrc, backgroundSrc, config, constrainedTvClient, cornerSrc, gameKeys, legacyPerformance, systemId, themeMediaVersion, wheelCornerArtEnabled, windowsDesktopClient]);

  useLayoutEffect(() => {
    setWallpaperReady(false);
    setVisibleWallpaperSource('');
  }, [backgroundSrc, themeMediaVersion]);

  useEffect(() => {
    if (!activeScreenshotSrc || !gameWheelPreviewVideosEnabled || usePerGameWallpaper) {
      setActiveScreenshotReady(false);
      setActiveScreenshotResolved(true);
      return;
    }

    if (isImageLoaded(activeScreenshotSrc)) {
      setActiveScreenshotReady(true);
      setActiveScreenshotResolved(true);
      return;
    }

    let cancelled = false;
    setActiveScreenshotReady(false);
    setActiveScreenshotResolved(false);

    void loadImage(activeScreenshotSrc, 'urgent').then((ok) => {
      if (cancelled) return;
      setActiveScreenshotReady(ok);
      setActiveScreenshotResolved(true);
    });

    return () => {
      cancelled = true;
    };
  }, [activeScreenshotSrc, gameWheelPreviewVideosEnabled, usePerGameWallpaper]);

  // When the game changes, hold the screenshot for the configured interval.
  // Always clear any pending timer first so fast scrolling doesn't queue stale ones.
  useEffect(() => {
    if (videoTimerRef.current) {
      clearTimeout(videoTimerRef.current);
      videoTimerRef.current = null;
    }
    setShowVideo(false);

    if (!activeVideoSrc) return;

    if (activeScreenshotSrc && !activeScreenshotResolved) {
      return () => {
        if (videoTimerRef.current) {
          clearTimeout(videoTimerRef.current);
          videoTimerRef.current = null;
        }
      };
    }

    const revealDelayMs = activeScreenshotSrc
      ? activeScreenshotReady
        ? gameWheelPreviewDelayMs
        : 150
      : 150;

    videoTimerRef.current = window.setTimeout(() => {
      setShowVideo(true);
      videoTimerRef.current = null;
    }, revealDelayMs);

    return () => {
      if (videoTimerRef.current) {
        clearTimeout(videoTimerRef.current);
        videoTimerRef.current = null;
      }
    };
  }, [activeScreenshotReady, activeScreenshotResolved, activeScreenshotSrc, activeVideoSrc, gameWheelPreviewDelayMs]);

  const handleBackgroundLoad = useCallback((loaded: boolean, source?: string) => {
    setWallpaperReady(loaded);
    setVisibleWallpaperSource(loaded ? (source || '') : '');
  }, []);

  const handleSelect = useCallback(
    (item: WheelItem) => {
      if (runtimeProfile.family === 'web' && isWebNativeOnlySystem(systemId, config?.webNativeOnly)) {
        toast.info('Native client required', {
          description: 'This system currently runs in a supported EmuHub native client, not the web player.',
          position: 'bottom-right',
          duration: 5500,
          style: { background: '#090909', color: '#fff', border: '1px solid #3f3f46' },
        });
        return;
      }
      if (systemId === 'switch' && webOsClient) {
        toast.error('A native LG core is not available for Nintendo Switch.');
        return;
      }
      if (systemId === 'switch' && runtimeProfile.family !== 'web'
        && (!windowsDesktopClient || config?.desktopNativeReady !== true)) {
        toast.info('Nintendo Switch is a beta catalog while Windows gameplay testing continues.');
        return;
      }
      if (windowsDesktopClient && (systemId === 'wiiu' || systemId === 'vita')
        && config?.desktopNativeReady !== true) {
        toast.info(`${SYSTEMS[systemId]?.name || systemId} is visible while Windows gameplay testing continues.`);
        return;
      }
      if (launchPendingRef.current) {
        if (webOsClient) toast.info('The selected game is already starting');
        return;
      }
      launchPendingRef.current = true;
      if (launchPendingTimerRef.current) {
        window.clearTimeout(launchPendingTimerRef.current);
      }
      launchPendingTimerRef.current = window.setTimeout(() => {
        launchPendingRef.current = false;
        launchPendingTimerRef.current = null;
      }, webOsClient ? WEBOS_NATIVE_LAUNCH_TIMEOUT_MS : 4000);
      const game = config?.items[item.id];
      if (game?.type === 'menu' || resolve(game, config!.defaults, 'type') === 'menu') {
        navigate(`/system/${item.id}`);
      } else {
        const launchPath = `/play/${systemId}/${buildGameRouteSlug(item.id, String(game?.title || item.label || ''), config?.items)}`;
        if (windowsDesktopClient) beginWindowsGameLaunch();
        const nativeBridge = (window as Window & {
          EmuHubWebOSNativeBridge?: WebOsNativeBridge;
        }).EmuHubWebOSNativeBridge;
        if (webOsClient) {
          if (!systemId || !nativeBridge?.isAvailable()) {
            launchPendingRef.current = false;
            toast.error('The native LG runtime is unavailable. Relaunch EmuHub or reinstall the native package, then try again.');
            return;
          }
          const nextLaunchArt = buildLaunchRouteState(
            systemId,
            item.id,
            String(game?.title || item.label || ''),
            game?.has_logo !== false,
            game,
            config?.defaults,
          ).launchArt;
          setNativeLaunchArt(nextLaunchArt);
          nativeLaunchActiveRef.current = true;
          nativeLaunchSawHiddenRef.current = document.visibilityState === 'hidden';
          if (nativeLaunchFallbackTimerRef.current) {
            window.clearTimeout(nativeLaunchFallbackTimerRef.current);
          }
          nativeLaunchFallbackTimerRef.current = window.setTimeout(() => {
            if (document.visibilityState === 'visible') {
              setNativeLaunchArt(null);
              nativeLaunchActiveRef.current = false;
              launchPendingRef.current = false;
            }
            nativeLaunchFallbackTimerRef.current = null;
          }, WEBOS_NATIVE_LAUNCH_TIMEOUT_MS);
          const launchToastId = toast.loading(`Starting ${item.label}...`, {
            description: 'Preparing the native LG core',
          });
          nativeLaunchToastRef.current = launchToastId;
          const core = String(
            game?.preferred_core
            || game?.emulator
            || config?.defaults.preferred_core
            || config?.defaults.emulator
            || '',
          ).trim();
          void nativeBridge.requestAndLaunch({
            systemId,
            gameKey: item.id,
            core,
            returnTo: 'wheel',
          }).then(() => {
            window.setTimeout(() => {
              toast.dismiss(launchToastId);
              if (nativeLaunchToastRef.current === launchToastId) {
                nativeLaunchToastRef.current = null;
              }
            }, 2500);
          }).catch((nativeError: {
            detail?: { message?: string };
            message?: string;
          }) => {
            launchPendingRef.current = false;
            setNativeLaunchArt(null);
            nativeLaunchActiveRef.current = false;
            nativeLaunchSawHiddenRef.current = false;
            if (nativeLaunchFallbackTimerRef.current) {
              window.clearTimeout(nativeLaunchFallbackTimerRef.current);
              nativeLaunchFallbackTimerRef.current = null;
            }
            nativeLaunchToastRef.current = null;
            toast.error(
              nativeError?.detail?.message
              || nativeError?.message
              || 'The native LG core could not start.',
              { id: launchToastId },
            );
          });
          return;
        }
        if (systemId === 'wolf3d') {
          window.location.assign(launchPath);
          return;
        }
        if (systemId && runtimeProfile.family === 'web') {
          rememberWebLoaderGame(
            launchPath,
            systemId,
            item.id,
            resolve(game, config!.defaults, 'has_back') === true,
          );
        }
        navigate(launchPath, {
          state: buildLaunchRouteState(
            systemId || '',
            item.id,
            item.label,
            game?.has_logo !== false,
            game,
            config?.defaults,
          ),
        });
      }
    },
    [navigate, systemId, config, webOsClient, windowsDesktopClient],
  );

  const handleFavorite = useCallback(async () => {
    if (!user) {
      navigate('/login', { state: { from: `/system/${systemId || ''}` } });
      return;
    }
    if (!systemId || !activeGameKey || !activeGame || resolve(activeGame, config!.defaults, 'type') === 'menu') return;
    const enabled = !isActiveFavorite;
    const response = await accountFetch('/api/remote/library/favorites', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        systemId,
        gameKey: activeGameKey,
        title: activeGame.title || activeGameKey,
        enabled,
      }),
    });
    if (!response.ok) {
      toast.error('Favorite could not be updated');
      return;
    }
    setFavoriteKeys((current) => {
      const next = new Set(current);
      if (enabled) next.add(activeFavoriteKey);
      else next.delete(activeFavoriteKey);
      return next;
    });
    toast.success(enabled ? 'Added to favorites' : 'Removed from favorites');
  }, [accountFetch, activeFavoriteKey, activeGame, activeGameKey, config, isActiveFavorite, navigate, systemId, user]);

  useEffect(() => {
    launchPendingRef.current = false;
    setNativeLaunchArt(null);
    nativeLaunchActiveRef.current = false;
    nativeLaunchSawHiddenRef.current = false;
    if (launchPendingTimerRef.current) {
      window.clearTimeout(launchPendingTimerRef.current);
      launchPendingTimerRef.current = null;
    }
    if (nativeLaunchFallbackTimerRef.current) {
      window.clearTimeout(nativeLaunchFallbackTimerRef.current);
      nativeLaunchFallbackTimerRef.current = null;
    }
    return () => {
      if (launchPendingTimerRef.current) {
        window.clearTimeout(launchPendingTimerRef.current);
        launchPendingTimerRef.current = null;
      }
      if (nativeLaunchFallbackTimerRef.current) {
        window.clearTimeout(nativeLaunchFallbackTimerRef.current);
        nativeLaunchFallbackTimerRef.current = null;
      }
    };
  }, [systemId]);

  useEffect(() => {
    if (!webOsClient) return;
    const handleVisibilityChange = () => {
      if (!nativeLaunchActiveRef.current) return;
      if (document.visibilityState === 'hidden') {
        nativeLaunchSawHiddenRef.current = true;
        if (nativeLaunchToastRef.current !== null) {
          toast.dismiss(nativeLaunchToastRef.current);
          nativeLaunchToastRef.current = null;
        }
        return;
      }
      if (!nativeLaunchSawHiddenRef.current) return;
      const nativeBridge = (window as Window & {
        EmuHubWebOSNativeBridge?: WebOsNativeBridge;
      }).EmuHubWebOSNativeBridge;
      void nativeBridge?.cleanupNativeRuntime?.().catch(() => undefined);
      setNativeLaunchArt(null);
      nativeLaunchActiveRef.current = false;
      nativeLaunchSawHiddenRef.current = false;
      launchPendingRef.current = false;
      if (nativeLaunchFallbackTimerRef.current) {
        window.clearTimeout(nativeLaunchFallbackTimerRef.current);
        nativeLaunchFallbackTimerRef.current = null;
      }
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => document.removeEventListener('visibilitychange', handleVisibilityChange);
  }, [webOsClient]);

  const handleBack = useCallback(() => {
    if (runtimeProfile.family === 'web' && systemId) {
      sessionStorage.setItem(LAST_SYSTEM_STORAGE_KEY, systemId);
    }
    navigate('/');
  }, [navigate, runtimeProfile.family, systemId]);

  const toggleFullscreen = useCallback(() => {
    const action = document.fullscreenElement
      ? document.exitFullscreen()
      : document.documentElement.requestFullscreen();
    void action.catch(() => toast.error('Could not change fullscreen.'));
  }, []);

  const handleSearchOpen = useCallback(() => {
    setSearchDraft({ q: '', scope: 'system', system: systemId || '', origin: 'game-wheel' });
    setSearchOverlayOpen(true);
  }, [systemId]);

  const handleSearchSubmit = useCallback(() => {
    const params = buildWheelSearchParams(searchDraft);
    setSearchOverlayOpen(false);
    navigate(`/search?${params.toString()}`);
  }, [navigate, searchDraft]);

  const systemDef = systemId ? SYSTEMS[systemId] : null;
  const emptyWebNativeWheel = runtimeProfile.family === 'web'
    && config?.webNativeOnly === true
    && wheelItems.length === 0;

  if (loading) {
    return <EmuHubLoadingScreen />;
  }

  const favoriteButton = activeGame && resolve(activeGame, config?.defaults, 'type') !== 'menu' ? (
    <button
      type="button"
      onClick={handleFavorite}
      className={`inline-flex items-center justify-center rounded-md border bg-black/40 backdrop-blur-sm transition-[color,background-color,border-color,transform] hover:bg-black/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300/70 active:scale-95 ${
        webOsClient ? 'h-8 w-8' : windowsDesktopClient || runtimeProfile.family === 'web' ? 'h-11 w-11' : 'h-10 w-10'
      } ${
        isActiveFavorite
          ? 'border-amber-300/45 bg-amber-400/10 text-amber-300'
          : 'border-white/15 text-white/60 hover:border-amber-300/40 hover:text-amber-200'
      }`}
      aria-pressed={isActiveFavorite}
      aria-label={isActiveFavorite ? 'Remove from favorites' : 'Add to favorites'}
      title={isActiveFavorite ? 'Remove from favorites' : 'Add to favorites'}
    >
      <Star className={`${webOsClient ? 'h-[15px] w-[15px]' : windowsDesktopClient || runtimeProfile.family === 'web' ? 'h-5 w-5' : 'h-[18px] w-[18px]'} ${isActiveFavorite ? 'fill-current' : ''}`} aria-hidden="true" />
    </button>
  ) : null;

  return (
    <div className="wheel-screen" style={{ backgroundColor: 'black' }}>
      {/* System theme background (same as main screen) */}
      <ArtLayers
        backgroundSrc={backgroundSrc}
        cornerSrc={cornerSrc}
        urgentPreloadUrls={urgentPreloadUrls}
        preloadUrls={preloadUrls}
        onBackgroundLoad={handleBackgroundLoad}
      />

      {runtimeProfile.family === 'web' && (
        <div className="web-ps5-header web-ps5-game-header">
          <div className="web-ps5-header-main">
            <button type="button" onClick={handleBack} className="web-ps5-brand web-ps5-brand-button" aria-label="Back to systems" title="Back to systems">
              <img src="/retro-paradise-lockup.webp" alt="" decoding="async" />
            </button>
            <button type="button" onClick={handleBack} className="web-ps5-back-link">Back</button>
          </div>
          <div className="web-ps5-header-actions">
            <AccountButton />
            <NetplayButton enabled={!searchOverlayOpen} systemId={systemId} gameId={activeGameKey} accountBar />
            {favoriteButton}
            <button type="button" onClick={() => navigate('/help')} className="web-ps5-header-action" aria-label="Help & About" title="Help & About">
              <CircleHelp className="h-5 w-5" aria-hidden="true" />
            </button>
            <button type="button" onClick={toggleFullscreen} className="web-ps5-header-action" aria-label="Toggle fullscreen" title="Toggle fullscreen">
              <Maximize className="h-5 w-5" aria-hidden="true" />
            </button>
          </div>
        </div>
      )}

      {webOsClient && nativeLaunchArt && (
        <div
          data-emuhub-webos-native-launch
          className="absolute inset-0 z-[100] flex items-center justify-center overflow-hidden bg-[#020611]"
          role="status"
          aria-live="polite"
        >
          <div className="flex w-full max-w-[80rem] flex-col items-center gap-8 px-16 text-center">
            <LogoReadabilityHalo className="h-[22rem] w-[72vw] max-w-6xl">
              <img
                src={nativeLaunchArt.sources[0] || '/retro-paradise-lockup.webp'}
                alt={nativeLaunchArt.title || 'Game logo'}
                loading="eager"
                decoding="sync"
                className="relative z-10 h-full w-full object-contain drop-shadow-[0_0_3px_rgba(255,255,255,0.98)] drop-shadow-[0_0_18px_rgba(255,255,255,0.5)] drop-shadow-[0_18px_30px_rgba(0,0,0,0.5)]"
                onError={(event) => {
                  const image = event.currentTarget;
                  const currentIndex = Number(image.dataset.launchArtIndex || '0');
                  const nextIndex = currentIndex + 1;
                  if (nextIndex >= nativeLaunchArt.sources.length) {
                    image.src = '/retro-paradise-lockup.webp';
                    image.onerror = null;
                    return;
                  }
                  image.dataset.launchArtIndex = String(nextIndex);
                  image.src = nativeLaunchArt.sources[nextIndex];
                }}
              />
            </LogoReadabilityHalo>
            <div className="h-3 w-full max-w-4xl overflow-hidden rounded-full bg-white/10">
              <div className="h-full w-1/2 animate-pulse rounded-full bg-cyan-300/90" />
            </div>
            <div className="space-y-2">
              <p className="text-4xl font-semibold text-white">{nativeLaunchArt.title}</p>
              <p className="text-2xl font-medium text-white/68">Preparing native TV core...</p>
            </div>
          </div>
        </div>
      )}

      {/* An empty native-only wheel has no game media to hand to the player. */}
      {!emptyWebNativeWheel && <VideoPlayer
        src={activeVideoSrc}
        positionStyle={activeVideoPosition}
        active={!!activeVideoSrc && showVideo}
        revealVideo={showVideo}
        mediaAudioEnabled={frontendMediaSettings.mediaAudioEnabled}
        volume={frontendMediaSettings.videoVolume / 100}
        posterSrc={posterSrc}
        retainPreviousPoster
        showPoster={!showVideo}
        posterBypassesWallpaperGate={false}
        crtEffect={shouldUseCrt(config, systemId, layoutData)}
        crtBorderRadius={getCrtBorderRadius(config, layoutData)}
        wallpaperReady={wallpaperReady && visibleWallpaperSource === backgroundSrc}
        revealDelayMs={220}
        shaderPreset={legacyPerformance ? 'none' : getVideoShader(config, mediaGame, layoutData)}
        decorativeOverlayEnabled={false}
      />}

      {emptyWebNativeWheel && (
        <section
          role="status"
          aria-label={`${systemDef?.name || systemId} native availability`}
          style={{
            position: 'absolute',
            zIndex: 20,
            top: '32%',
            left: '50%',
            transform: 'translateX(-50%)',
            width: 'min(42vw, 28rem)',
            maxWidth: 'calc(100vw - 2rem)',
            minWidth: 'min(22rem, calc(100vw - 2rem))',
            padding: '1.3rem 1.5rem',
            color: '#eaf5ff',
            background: 'linear-gradient(150deg, rgba(2,8,22,.92), rgba(5,15,30,.8))',
            border: '1px solid rgba(70,189,253,.35)',
            boxShadow: '0 18px 70px rgba(0,0,0,.55), inset 0 1px rgba(255,255,255,.1)',
            borderRadius: '.35rem',
            textAlign: 'center',
          }}
        >
          <span style={{ color: '#f87171', fontSize: '.7rem', fontWeight: 800, letterSpacing: '.18em' }}>
            NATIVE
          </span>
          <h2 style={{ margin: '.55rem 0', fontSize: 'clamp(1.2rem, 2.2vw, 1.8rem)', fontWeight: 700 }}>
            {systemDef?.name || config?.title || systemId}
          </h2>
          <p style={{ margin: 0, color: '#b7c9dc', fontSize: '.86rem', lineHeight: 1.5 }}>
            Open this system in a supported native client to play.
          </p>
        </section>
      )}

      {/* Wheel */}
      <HyperspinWheel
        items={wheelItems}
        activeIndex={activeIndex}
        onIndexChange={handleIndexChange}
        onSelect={handleSelect}
        onBack={handleBack}
        onSearch={handleSearchOpen}
        onFavorite={handleFavorite}
        enabled={!searchOverlayOpen}
        baseSize={wheelBaseSize}
        selectedZoom={wheelSelectedZoom}
        normalizeLogoSize={frontendMediaSettings.gameWheelLogoNormalizationEnabled}
        className="absolute top-0 h-full"
        style={{ right: `${wheelOffset}vw`, width: `${40 + wheelOffset}vw` }}
      />

      {runtimeProfile.family !== 'web' && (
        <div className="absolute right-16 top-4 z-30"><NetplayButton enabled={!searchOverlayOpen} systemId={systemId} gameId={activeGameKey} /></div>
      )}
      {windowsDesktopClient && (
        <div className="absolute right-4 top-4 z-40 flex items-center gap-2">
          {favoriteButton}
          <WindowsQuickPanel />
        </div>
      )}

      {/* Back button */}
      {runtimeProfile.family !== 'web' && (
        <div className="absolute left-4 top-4 z-20">
          <button
            onClick={handleBack}
            className="text-white/60 hover:text-white text-sm flex items-center gap-2 transition-colors active:scale-95"
          >
            ← {systemDef?.name || systemId}
          </button>
        </div>
      )}

      {windowsDesktopClient && systemId === 'xbox360' && (
        <div className="absolute left-4 top-12 z-20 max-w-sm rounded-lg border border-cyan-300/20 bg-slate-950/80 px-3 py-2 text-xs leading-5 text-slate-100">
          <div className="font-semibold text-cyan-100">Xbox 360 keyboard</div>
          <div>WASD move · arrows look · Space/Enter A · Tab Start</div>
          <div>E = X · R = Y · F = fire · Alt+F4 exits</div>
          <div className="text-slate-400">Full layout: Help → Xbox 360</div>
        </div>
      )}

      {!windowsDesktopClient && runtimeProfile.family !== 'web' && favoriteButton && (
        <div className={`absolute z-30 ${webOsClient ? 'bottom-3 left-3' : 'right-4 top-4'}`}>
          {favoriteButton}
        </div>
      )}

      {/* Game counter */}
      {wheelItems.length > 0 && (
        <div className={`absolute bottom-4 z-20 text-white/40 text-xs ${webOsClient ? 'left-14' : 'left-4'}`}>
          {activeIndex + 1} / {wheelItems.length}
        </div>
      )}

      <div className={`absolute bottom-4 left-1/2 -translate-x-1/2 z-20 ${runtimeProfile.family === 'web' ? 'web-ps5-wheel-footer' : 'text-white/30 text-xs tracking-widest uppercase'}`}>
        <span className={runtimeProfile.family === 'web' ? 'hidden sm:inline' : ''}>
          {emptyWebNativeWheel
            ? 'Back to systems · Native client required'
            : searchOverlayOpen
            ? 'Type · Enter/Start search · A select key · Backspace/B delete · Esc/Select close'
            : 'L1/R1 · PageUp/Down jump · F/Y favorite · / Search · Select on gamepad'}
        </span>
        {runtimeProfile.family === 'web' && (
          <span className="sm:hidden">
            {emptyWebNativeWheel
              ? 'Back to systems · Native client required'
              : searchOverlayOpen
              ? 'Search games · Tap a result'
              : 'Swipe to browse · Tap to select'}
          </span>
        )}
      </div>

      <WheelSearchOverlay
        open={searchOverlayOpen}
        query={searchDraft.q}
        scope={searchDraft.scope}
        systemId={searchDraft.system || systemId || ''}
        origin={searchDraft.origin}
        systemName={systemDef?.name || systemId}
        systemOptions={searchSystems}
        onClose={() => setSearchOverlayOpen(false)}
        onSubmit={handleSearchSubmit}
        onQueryChange={(value) => setSearchDraft((current) => ({ ...current, q: value }))}
        onScopeChange={(value) => setSearchDraft((current) => ({ ...current, scope: value }))}
        onSystemChange={(value) => setSearchDraft((current) => ({ ...current, system: value, scope: 'system' }))}
      />
    </div>
  );
}
