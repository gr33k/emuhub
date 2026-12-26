import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { ArtLayers } from '@/components/ArtLayers';
import { HyperspinWheel, WheelItem } from '@/components/HyperspinWheel';
import { VideoPlayer } from '@/components/VideoPlayer';
import { WheelSearchOverlay } from '@/components/WheelSearchOverlay';
import {
  assetUrl,
  fetchSearchIndex,
  fetchSystems,
  fetchThemeRevision,
  getCachedSearchIndex,
  getCachedSystems,
  fetchSystemConfig,
  GameItem,
  SearchIndexItem,
  SystemListItem,
  SystemConfig,
  THEME_MEDIA_VERSION_KEY,
  withCacheBust,
} from '@/config/api';
import { normalizeFrontendShaderSelection } from '@/config/frontendShaders';
import { buildGameRouteSlug } from '@/lib/slug';
import { buildLaunchRouteState } from '@/lib/launchArt';
import { formatLaunchDisplayTitle } from '@/lib/gamePresentation';
import { getWheelSearchOriginPath, parseWheelSearchState, buildWheelSearchParams, filterWheelSearchResults, type WheelSearchState } from '@/lib/wheelSearch';
import { FAVORITES_SYSTEM_ID, LAST_SYSTEM_STORAGE_KEY, buildFavoritesSystemReturnState } from '@/lib/systemWheelReturn';
import { isImageLoaded, loadImage, preloadVideos } from '@/lib/mediaCache';
import { useFrontendMediaSettings } from '@/lib/frontendSettings';
import { useWheelSettingsRefresh } from '@/lib/wheelSettings';
import { useSettledValue } from '@/lib/useSettledValue';
import { getCircularNeighborIndexes } from '@/lib/wheelNavigation';
import { getClientRuntimeProfile } from '@/lib/clientPerformance';
import { isSystemVisibleToClient } from '@/lib/clientSystemAvailability';
import { isWebNativeOnlySystem } from '@/lib/webNativeOnly';
import { useAccount } from '@/lib/account';
import { SYSTEMS } from '@/config/coremap';
import { Star } from 'lucide-react';
import { toast } from 'sonner';
import favoritesWheelBackground from '@/assets/favorites-wheel-background.webp';

const HANDHELD_SYSTEMS = new Set([
  'gb', 'gbc', 'gba', 'nds', 'vb', 'pokemini', 'segaGG', 'lynx', 'ngp', 'ws', 'psp',
]);

type LayoutData = { video_position?: string; crt_enabled?: boolean; crt_border_radius?: number; video_shader?: string };

type MixedGameWheelMode = 'search' | 'favorites';

interface SearchWheelProps {
  mode?: MixedGameWheelMode;
  entries?: SearchIndexItem[];
  externalLoading?: boolean;
  onRemoveFavorite?: (entry: SearchIndexItem) => void;
}

const EMPTY_MIXED_WHEEL_ENTRIES: SearchIndexItem[] = [];
const WHEEL_MEDIA_SETTLE_MS = 180;

const readThemeMediaVersion = () => {
  try {
    return localStorage.getItem(THEME_MEDIA_VERSION_KEY) || '';
  } catch {
    return '';
  }
};

const searchLayoutCache = new Map<string, LayoutData | null>();
const searchLayoutPromises = new Map<string, Promise<LayoutData | null>>();
const searchConfigCache = new Map<string, SystemConfig>();

function fetchSearchLayout(systemId: string): Promise<LayoutData | null> {
  if (searchLayoutCache.has(systemId)) {
    return Promise.resolve(searchLayoutCache.get(systemId) ?? null);
  }
  const inflight = searchLayoutPromises.get(systemId);
  if (inflight) return inflight;
  const promise = fetch(`${import.meta.env.VITE_API_BASE || ''}/api/layout/${systemId}`)
    .then(async (response) => response.ok ? await response.json() as LayoutData : null)
    .catch(() => null)
    .then((layout) => {
      searchLayoutCache.set(systemId, layout);
      return layout;
    })
    .finally(() => {
      searchLayoutPromises.delete(systemId);
    });
  searchLayoutPromises.set(systemId, promise);
  return promise;
}

function shouldUseCrt(config: SystemConfig | null, systemId: string | undefined, layoutData?: LayoutData | null): boolean {
  if (!systemId) return false;
  if (layoutData?.crt_enabled !== undefined) return layoutData.crt_enabled;
  if (config?.defaults?.crt_enabled !== undefined) {
    return config.defaults.crt_enabled;
  }
  return !HANDHELD_SYSTEMS.has(systemId);
}

function getCrtBorderRadius(config: SystemConfig | null, layoutData?: LayoutData | null): number {
  if (layoutData?.crt_border_radius !== undefined) return layoutData.crt_border_radius;
  if (config?.defaults?.crt_border_radius !== undefined) {
    return config.defaults.crt_border_radius;
  }
  return 1.8;
}

function getVideoShader(config: SystemConfig | null, game: GameItem | null | undefined, layoutData?: LayoutData | null): string {
  if (game?.video_shader) return normalizeFrontendShaderSelection(game.video_shader);
  if (layoutData?.video_shader) return normalizeFrontendShaderSelection(layoutData.video_shader);
  if (config?.defaults?.video_shader) {
    return normalizeFrontendShaderSelection(config.defaults.video_shader);
  }
  return 'none';
}

function resolve<K extends keyof GameItem>(
  game: GameItem | null | undefined,
  defaults: SystemConfig['defaults'] | undefined,
  key: K,
): GameItem[K] | SystemConfig['defaults'][K] {
  if (game && game[key] !== undefined) return game[key];
  return defaults?.[key];
}

export default function SearchWheel({
  mode = 'search',
  entries = EMPTY_MIXED_WHEEL_ENTRIES,
  externalLoading = false,
  onRemoveFavorite,
}: SearchWheelProps = {}) {
  const navigate = useNavigate();
  const location = useLocation();
  const { accountFetch, user } = useAccount();
  const frontendMediaSettings = useFrontendMediaSettings();
  const [wheelOffset, setWheelOffset] = useState(0);
  useWheelSettingsRefresh((settings) => setWheelOffset(settings.wheelOffset ?? 0));
  const fireTvClient = getClientRuntimeProfile().family === 'fire-tv';
  const wheelCornerArtEnabled = frontendMediaSettings.systemWheelCornerArtEnabled === true;
  const isFavoritesMode = mode === 'favorites';
  const [index, setIndex] = useState<SearchIndexItem[]>(() => isFavoritesMode ? [] : (getCachedSearchIndex() || []));
  const [searchSystems, setSearchSystems] = useState<SystemListItem[]>(() => isFavoritesMode ? [] : (getCachedSystems() || []));
  const [searchLoading, setSearchLoading] = useState(() => !isFavoritesMode && !getCachedSearchIndex());
  const [overlayOpen, setOverlayOpen] = useState(false);
  const [draftState, setDraftState] = useState<WheelSearchState>({ q: '', scope: 'all', system: '', origin: 'system-wheel' });
  const [activeIndex, setActiveIndex] = useState(0);
  const [configMap, setConfigMap] = useState<Record<string, SystemConfig>>({});
  const [layoutMap, setLayoutMap] = useState<Record<string, LayoutData | null>>({});
  const [wallpaperReady, setWallpaperReady] = useState(false);
  const [visibleWallpaperSource, setVisibleWallpaperSource] = useState('');
  const [showVideo, setShowVideo] = useState(false);
  const [activeScreenshotReady, setActiveScreenshotReady] = useState(false);
  const [activeScreenshotResolved, setActiveScreenshotResolved] = useState(false);
  const [favoriteKeys, setFavoriteKeys] = useState<Set<string>>(() => new Set());
  const [themeMediaVersion, setThemeMediaVersion] = useState<string>(readThemeMediaVersion);
  const videoTimerRef = useRef<number | null>(null);
  const gameWheelPreviewDelayMs = frontendMediaSettings.gameWheelPreviewDelaySeconds * 1000;

  const searchState = useMemo(() => parseWheelSearchState(location.search, {
    q: '',
    scope: 'all',
    system: '',
    origin: 'system-wheel',
  }), [location.search]);

  const originPath = useMemo(() => getWheelSearchOriginPath(searchState), [searchState]);
  const originSystemName = searchState.system ? (SYSTEMS[searchState.system]?.name || searchState.system) : '';

  useEffect(() => {
    if (isFavoritesMode) {
      setSearchLoading(false);
      return;
    }
    let cancelled = false;
    const cachedIndex = getCachedSearchIndex();
    const cachedSystems = getCachedSystems();
    if (cachedIndex) {
      setIndex(cachedIndex);
      setSearchLoading(false);
    } else {
      setSearchLoading(true);
    }
    if (cachedSystems) {
      setSearchSystems(cachedSystems);
    }
    Promise.all([fetchSearchIndex(), fetchSystems().catch(() => [])])
      .then(([data, systems]) => {
        if (cancelled) return;
        setIndex(data);
        setSearchSystems(systems);
      })
      .catch(() => {
        if (cancelled) return;
        setIndex([]);
        setSearchSystems([]);
      })
      .finally(() => {
        if (!cancelled) setSearchLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [isFavoritesMode]);

  useEffect(() => {
    if (!overlayOpen) return;
    setDraftState(searchState);
  }, [overlayOpen, searchState]);

  const results = useMemo(
    () => (isFavoritesMode ? entries : filterWheelSearchResults(index, searchState))
      .filter((entry) => isSystemVisibleToClient(entry.systemId, getClientRuntimeProfile().family)),
    [entries, index, isFavoritesMode, searchState],
  );
  const loading = isFavoritesMode ? externalLoading : searchLoading;

  useEffect(() => {
    if (isFavoritesMode) {
      setFavoriteKeys(new Set(entries.map((entry) => `${entry.systemId}:${entry.gameKey}`)));
      return;
    }
    if (!user) {
      setFavoriteKeys(new Set());
      return;
    }
    let cancelled = false;
    void accountFetch('/api/remote/library/favorites')
      .then((response) => response.ok ? response.json() : { favorites: [] })
      .then((data) => {
        if (cancelled) return;
        const next = new Set<string>();
        if (Array.isArray(data?.favorites)) {
          for (const favorite of data.favorites) {
            next.add(`${favorite.systemId}:${favorite.gameKey}`);
          }
        }
        setFavoriteKeys(next);
      });
    return () => {
      cancelled = true;
    };
  }, [accountFetch, entries, isFavoritesMode, user]);

  useEffect(() => {
    if (activeIndex < results.length) return;
    setActiveIndex(0);
  }, [activeIndex, results.length]);

  useEffect(() => {
    let cancelled = false;
    const refreshThemeRevision = async () => {
      try {
        const revision = await fetchThemeRevision();
        if (cancelled || !revision) return;
        try {
          localStorage.setItem(THEME_MEDIA_VERSION_KEY, revision);
        } catch {}
        setThemeMediaVersion(revision);
      } catch {}
    };
    void refreshThemeRevision();
    window.addEventListener('focus', refreshThemeRevision);
    window.addEventListener('pageshow', refreshThemeRevision);
    return () => {
      cancelled = true;
      window.removeEventListener('focus', refreshThemeRevision);
      window.removeEventListener('pageshow', refreshThemeRevision);
    };
  }, []);

  const wheelItems = useMemo<WheelItem[]>(() => (
    results.map((entry) => ({
      id: `${entry.systemId}::${entry.gameKey}`,
      label: formatLaunchDisplayTitle(entry.systemId, entry.gameKey, { title: entry.title }),
      imageUrl: withCacheBust(
        assetUrl(entry.systemId, 'logo', `${entry.gameKey}.png`),
        themeMediaVersion,
      ),
      badge: SYSTEMS[entry.systemId]?.name || entry.systemName,
      badgePlacement: 'below-right',
    }))
  ), [results, themeMediaVersion]);

  const activeResult = results[activeIndex];
  const activeFavoriteKey = activeResult ? `${activeResult.systemId}:${activeResult.gameKey}` : '';
  const isActiveFavorite = Boolean(activeResult && (isFavoritesMode || favoriteKeys.has(activeFavoriteKey)));
  const settledActiveIndex = useSettledValue(activeIndex, WHEEL_MEDIA_SETTLE_MS);
  const mediaResult = results[settledActiveIndex] || activeResult;
  const mediaConfig = mediaResult ? (configMap[mediaResult.systemId] || searchConfigCache.get(mediaResult.systemId) || null) : null;
  const mediaLayout = mediaResult ? (layoutMap[mediaResult.systemId] ?? searchLayoutCache.get(mediaResult.systemId) ?? null) : null;
  const mediaGame = mediaResult && mediaConfig?.items ? mediaConfig.items[mediaResult.gameKey] : null;

  useEffect(() => {
    const nearbyIndexes = getCircularNeighborIndexes(results.length, activeIndex, 3);
    const immediateSystemIds = Array.from(new Set(
      nearbyIndexes.slice(0, 3).map((index) => results[index]?.systemId).filter(Boolean),
    ));
    const deferredSystemIds = Array.from(new Set(
      nearbyIndexes.slice(3).map((index) => results[index]?.systemId).filter(Boolean),
    )).filter((systemId) => !immediateSystemIds.includes(systemId));
    if (!immediateSystemIds.length && !deferredSystemIds.length) return;
    let cancelled = false;

    const loadMetadata = async (targetSystemIds: string[]) => {
      if (!targetSystemIds.length) return;
      await Promise.all(targetSystemIds.map(async (systemId) => {
      if (!searchConfigCache.has(systemId)) {
        try {
          const config = await fetchSystemConfig(systemId);
          searchConfigCache.set(systemId, config);
        } catch {
          return;
        }
      }
        await fetchSearchLayout(systemId);
      }));
      if (cancelled) return;
      setConfigMap((current) => {
        const next = { ...current };
        let changed = false;
        for (const systemId of targetSystemIds) {
          const cached = searchConfigCache.get(systemId);
          if (cached && current[systemId] !== cached) {
            next[systemId] = cached;
            changed = true;
          }
        }
        return changed ? next : current;
      });
      setLayoutMap((current) => {
        const next = { ...current };
        let changed = false;
        for (const systemId of targetSystemIds) {
          const cached = searchLayoutCache.get(systemId) ?? null;
          if (searchLayoutCache.has(systemId) && current[systemId] !== cached) {
            next[systemId] = cached;
            changed = true;
          }
        }
        return changed ? next : current;
      });
    };

    void loadMetadata(immediateSystemIds);
    const deferredTimer = window.setTimeout(() => {
      void loadMetadata(deferredSystemIds);
    }, 360);

    return () => {
      cancelled = true;
      window.clearTimeout(deferredTimer);
    };
  }, [activeIndex, results]);

  const navigationConfig = activeResult
    ? (configMap[activeResult.systemId] || searchConfigCache.get(activeResult.systemId) || null)
    : null;
  const navigationGame = activeResult && navigationConfig?.items
    ? navigationConfig.items[activeResult.gameKey]
    : null;
  const navigationPreloadUrls = useMemo(() => {
    if (!activeResult) return [];
    const urls = [withCacheBust(assetUrl('main', 'background', `${activeResult.systemId}.png`), themeMediaVersion)];
    if (!navigationConfig || !navigationGame) return urls;
    if (resolve(navigationGame, navigationConfig.defaults, 'has_back') === true) {
      urls.push(withCacheBust(assetUrl(activeResult.systemId, 'background', `${activeResult.gameKey}.png`), themeMediaVersion));
    }
    if (wheelCornerArtEnabled && resolve(navigationGame, navigationConfig.defaults, 'has_corner') === true) {
      urls.push(withCacheBust(assetUrl(activeResult.systemId, 'corner', `${activeResult.gameKey}.png`), themeMediaVersion));
    } else if (wheelCornerArtEnabled && navigationConfig.defaults.has_corner !== false) {
      urls.push(withCacheBust(assetUrl(activeResult.systemId, 'corner', 'default.png'), themeMediaVersion));
    }
    return urls;
  }, [activeResult, navigationConfig, navigationGame, themeMediaVersion, wheelCornerArtEnabled]);

  const navigationVideoSrc = useMemo(() => {
    if (!frontendMediaSettings.gameWheelPreviewVideosEnabled || !activeResult || !navigationConfig || !navigationGame) return '';
    if (resolve(navigationGame, navigationConfig.defaults, 'has_video') === false) return '';
    return withCacheBust(assetUrl(activeResult.systemId, 'video', `${activeResult.gameKey}.mp4`), themeMediaVersion);
  }, [activeResult, frontendMediaSettings.gameWheelPreviewVideosEnabled, navigationConfig, navigationGame, themeMediaVersion]);

  const activeVideoSrc = useMemo(() => {
    if (!frontendMediaSettings.gameWheelPreviewVideosEnabled) return '';
    if (!mediaResult || !mediaConfig || !mediaGame) return '';
    const hasVideo = resolve(mediaGame, mediaConfig.defaults, 'has_video') !== false;
    if (!hasVideo) return '';
    return withCacheBust(assetUrl(mediaResult.systemId, 'video', `${mediaResult.gameKey}.mp4`), themeMediaVersion);
  }, [frontendMediaSettings.gameWheelPreviewVideosEnabled, mediaConfig, mediaGame, mediaResult, themeMediaVersion]);

  const activeScreenshotSrc = useMemo(() => {
    if (!mediaResult || !mediaConfig || !mediaGame) return '';
    const hasBack = resolve(mediaGame, mediaConfig.defaults, 'has_back') === true;
    return hasBack ? withCacheBust(assetUrl(mediaResult.systemId, 'background', `${mediaResult.gameKey}.png`), themeMediaVersion) : '';
  }, [mediaConfig, mediaGame, mediaResult, themeMediaVersion]);

  const usePerGameWallpaper = !isFavoritesMode
    && frontendMediaSettings.gameWheelPerGameWallpapersEnabled
    && !!activeScreenshotSrc;

  const backgroundSrc = useMemo(() => {
    if (!mediaResult) return isFavoritesMode ? favoritesWheelBackground : '';
    if (usePerGameWallpaper) return activeScreenshotSrc;
    return withCacheBust(assetUrl('main', 'background', `${mediaResult.systemId}.png`), themeMediaVersion);
  }, [activeScreenshotSrc, isFavoritesMode, mediaResult, themeMediaVersion, usePerGameWallpaper]);

  const cornerSrc = useMemo(() => {
    if (!wheelCornerArtEnabled) return '';
    if (!mediaResult || !mediaConfig) return '';
    const hasGameCorner = !!mediaGame && resolve(mediaGame, mediaConfig.defaults, 'has_corner') === true;
    if (hasGameCorner) {
      return withCacheBust(assetUrl(mediaResult.systemId, 'corner', `${mediaResult.gameKey}.png`), themeMediaVersion);
    }
    if (mediaConfig.defaults.has_corner === false) return '';
    return withCacheBust(assetUrl(mediaResult.systemId, 'corner', 'default.png'), themeMediaVersion);
  }, [mediaConfig, mediaGame, mediaResult, themeMediaVersion, wheelCornerArtEnabled]);

  const posterSrc = useMemo(() => {
    if (!activeScreenshotSrc || !frontendMediaSettings.gameWheelPreviewVideosEnabled) return '';
    if (usePerGameWallpaper) return '';
    return activeScreenshotSrc;
  }, [activeScreenshotSrc, frontendMediaSettings.gameWheelPreviewVideosEnabled, usePerGameWallpaper]);

  useLayoutEffect(() => {
    setWallpaperReady(false);
    setVisibleWallpaperSource('');
  }, [backgroundSrc]);

  useEffect(() => {
    if (!activeScreenshotSrc || !frontendMediaSettings.gameWheelPreviewVideosEnabled) {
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
  }, [activeScreenshotSrc, frontendMediaSettings.gameWheelPreviewVideosEnabled]);

  useEffect(() => {
    if (videoTimerRef.current) {
      clearTimeout(videoTimerRef.current);
      videoTimerRef.current = null;
    }
    setShowVideo(false);
    if (!activeVideoSrc) return;
    if (activeScreenshotSrc && !activeScreenshotResolved) return;
    const revealDelayMs = activeScreenshotSrc ? (activeScreenshotReady ? gameWheelPreviewDelayMs : 150) : 150;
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

  useEffect(() => {
    if (fireTvClient) return;
    const urls = Array.from(new Set([activeVideoSrc, navigationVideoSrc].filter(Boolean)));
    if (!urls.length) return;
    const timer = window.setTimeout(() => {
      preloadVideos(urls, 4, 'urgent');
    }, 60);
    return () => window.clearTimeout(timer);
  }, [activeVideoSrc, fireTvClient, navigationVideoSrc]);

  const handleBackgroundLoad = useCallback((loaded: boolean, source?: string) => {
    setWallpaperReady(loaded);
    setVisibleWallpaperSource(loaded ? (source || '') : '');
  }, []);

  const submitDraftSearch = useCallback(() => {
    const params = buildWheelSearchParams(draftState);
    setOverlayOpen(false);
    navigate(`/search?${params.toString()}`);
  }, [draftState, navigate]);

  const handleSearchOpen = useCallback(() => {
    if (isFavoritesMode) {
      const params = buildWheelSearchParams({ q: '', scope: 'all', system: '', origin: 'system-wheel' });
      navigate(`/search?${params.toString()}`);
      return;
    }
    setDraftState(searchState);
    setOverlayOpen(true);
  }, [isFavoritesMode, navigate, searchState]);

  const handleScopeToggle = useCallback(() => {
    const nextScope = searchState.scope === 'all' ? 'system' : 'all';
    const params = buildWheelSearchParams({ ...searchState, scope: nextScope });
    navigate(`/search?${params.toString()}`);
  }, [navigate, searchState]);

  const handleBack = useCallback(() => {
    if (isFavoritesMode) {
      try {
        sessionStorage.setItem(LAST_SYSTEM_STORAGE_KEY, FAVORITES_SYSTEM_ID);
      } catch {
        // Route state below still restores Favorites when session storage is unavailable.
      }
      navigate('/', { state: buildFavoritesSystemReturnState(results.length) });
      return;
    }
    navigate(originPath);
  }, [isFavoritesMode, navigate, originPath, results.length]);

  const handleSelect = useCallback((item: WheelItem) => {
    const [systemId, gameKey] = item.id.split('::');
    if (!systemId || !gameKey) return;
    if (getClientRuntimeProfile().family === 'web' && isWebNativeOnlySystem(systemId)) {
      toast.info('Native client required', {
        description: 'This game is available on a supported native client, not in the Web player.',
        position: 'bottom-right',
        duration: 5500,
        style: { background: '#090909', color: '#fff', border: '1px solid #3f3f46' },
      });
      return;
    }
    const result = results.find((entry) => entry.systemId === systemId && entry.gameKey === gameKey);
    const game = configMap[systemId]?.items?.[gameKey] || searchConfigCache.get(systemId)?.items?.[gameKey];
    const returnSearch = isFavoritesMode ? '?returnTo=favorites' : '';
    navigate(`/play/${systemId}/${buildGameRouteSlug(gameKey, result?.title || item.label, configMap[systemId]?.items || searchConfigCache.get(systemId)?.items)}${returnSearch}`, {
      state: buildLaunchRouteState(systemId, gameKey, result?.title || item.label, game?.has_logo !== false, game, configMap[systemId]?.defaults || searchConfigCache.get(systemId)?.defaults),
    });
  }, [configMap, isFavoritesMode, navigate, results]);

  const handleFavorite = useCallback(async () => {
    if (!activeResult) return;
    if (isFavoritesMode) {
      onRemoveFavorite?.(activeResult);
      return;
    }
    if (!user) {
      navigate('/login', {
        state: { from: `${location.pathname}${location.search}` },
      });
      return;
    }
    const enabled = !isActiveFavorite;
    const response = await accountFetch('/api/remote/library/favorites', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        systemId: activeResult.systemId,
        gameKey: activeResult.gameKey,
        title: activeResult.title || activeResult.gameKey,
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
  }, [accountFetch, activeFavoriteKey, activeResult, isActiveFavorite, isFavoritesMode, location.pathname, location.search, navigate, onRemoveFavorite, user]);

  const activeVideoPosition = useMemo(() => mediaLayout?.video_position, [mediaLayout]);

  if (loading) {
    return (
      <div className="flex items-center justify-center h-screen" style={{ backgroundColor: 'black' }}>
        <div className="w-12 h-12 border-2 border-primary/30 border-t-primary rounded-full animate-spin" />
      </div>
    );
  }

  return (
    <div className="wheel-screen" style={{ backgroundColor: 'black' }}>
      <ArtLayers
        backgroundSrc={backgroundSrc}
        cornerSrc={cornerSrc}
        urgentPreloadUrls={Array.from(new Set([
          backgroundSrc,
          cornerSrc,
          ...navigationPreloadUrls,
        ].filter(Boolean) as string[]))}
        preloadUrls={[]}
        onBackgroundLoad={handleBackgroundLoad}
      />

      <VideoPlayer
        src={activeVideoSrc}
        positionStyle={activeVideoPosition}
        active={!!activeVideoSrc && showVideo}
        revealVideo={showVideo}
        mediaAudioEnabled={frontendMediaSettings.mediaAudioEnabled}
        volume={frontendMediaSettings.videoVolume / 100}
        posterSrc={posterSrc}
        showPoster={!showVideo}
        posterBypassesWallpaperGate={false}
        crtEffect={shouldUseCrt(mediaConfig, mediaResult?.systemId, mediaLayout)}
        crtBorderRadius={getCrtBorderRadius(mediaConfig, mediaLayout)}
        wallpaperReady={wallpaperReady && visibleWallpaperSource === backgroundSrc}
        revealDelayMs={220}
        shaderPreset={getVideoShader(mediaConfig, mediaGame, mediaLayout)}
        decorativeOverlayEnabled={false}
      />

      <HyperspinWheel
        items={wheelItems}
        activeIndex={activeIndex}
        onIndexChange={setActiveIndex}
        onSelect={handleSelect}
        onBack={handleBack}
        onSearch={handleSearchOpen}
        onPageUp={isFavoritesMode ? undefined : handleScopeToggle}
        onPageDown={isFavoritesMode ? undefined : handleScopeToggle}
        onFavorite={handleFavorite}
        smoothUpwardCircularWrap={isFavoritesMode}
        normalizeLogoSize={frontendMediaSettings.gameWheelLogoNormalizationEnabled}
        enabled={!overlayOpen && results.length > 0}
        className="absolute top-0 h-full"
        style={{ right: `${wheelOffset}vw`, width: `${40 + wheelOffset}vw` }}
      />

      {isFavoritesMode && getClientRuntimeProfile().family === 'web' ? (
        <div className="web-ps5-header web-ps5-game-header">
          <div className="web-ps5-header-main">
            <button type="button" onClick={handleBack} className="web-ps5-brand web-ps5-brand-button" aria-label="Back to systems" title="Back to systems">
              <img src="/retro-paradise-lockup.webp" alt="" decoding="async" />
            </button>
            <button type="button" onClick={handleBack} className="web-ps5-back-link">Back</button>
          </div>
        </div>
      ) : (
        <div className="absolute left-4 top-4 z-20">
          <button
            onClick={handleBack}
            className="text-white/60 hover:text-white text-sm flex items-center gap-2 transition-colors active:scale-95"
          >
            ← {isFavoritesMode
              ? 'Back to systems'
              : (searchState.origin === 'game-wheel' ? (originSystemName || 'Back to system') : 'Back to systems')}
          </button>
        </div>
      )}

      {activeResult && (
        <button
          type="button"
          onClick={handleFavorite}
          className={`absolute right-4 top-4 z-30 inline-flex h-10 w-10 items-center justify-center rounded-md border bg-black/40 backdrop-blur-sm transition-[color,background-color,border-color,transform] hover:bg-black/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300/70 active:scale-95 ${
            isActiveFavorite
              ? 'border-amber-300/45 bg-amber-400/10 text-amber-300'
              : 'border-white/15 text-white/60 hover:border-amber-300/40 hover:text-amber-200'
          }`}
          aria-pressed={isActiveFavorite}
          aria-label={isActiveFavorite ? 'Remove from favorites' : 'Add to favorites'}
          title={isActiveFavorite ? 'Remove from favorites' : 'Add to favorites'}
        >
          <Star className={`h-[18px] w-[18px] ${isActiveFavorite ? 'fill-current' : ''}`} aria-hidden="true" />
        </button>
      )}

      <div className="absolute bottom-4 left-4 z-20 text-white/40 text-xs">
        {results.length ? `${activeIndex + 1} / ${results.length}` : '0 / 0'}
      </div>

      {!results.length && (
        <div className="absolute inset-0 z-20 flex items-center justify-center pointer-events-none">
          <div className="rounded-3xl border border-white/10 bg-black/55 px-8 py-7 text-center backdrop-blur-sm">
            <div className="text-sm uppercase tracking-[0.24em] text-white/42">
              {isFavoritesMode ? 'No Favorites' : 'No Matches'}
            </div>
            <div className="mt-3 text-xl font-semibold text-white/88">
              {isFavoritesMode
                ? 'No favorites yet.'
                : <>No titles match {searchState.q ? `"${searchState.q}"` : 'the current filter'}.</>}
            </div>
            <div className="mt-2 text-sm text-white/48">
              {isFavoritesMode
                ? 'Open Search and use F or the north face button to add a game.'
                : 'Edit the search or toggle the scope to widen results.'}
            </div>
          </div>
        </div>
      )}

      <div className="absolute bottom-4 left-1/2 -translate-x-1/2 z-20 flex max-w-[78vw] flex-col items-center gap-1 text-center">
        {!overlayOpen && (
          <div className="text-[11px] uppercase tracking-[0.2em] text-white/48">
            {isFavoritesMode
              ? `Favorites · ${results.length} ${results.length === 1 ? 'Game' : 'Games'}`
              : <>Search: {searchState.q || 'All Titles'} · {searchState.scope === 'all' ? 'All Systems' : (originSystemName || 'Current System')}</>}
          </div>
        )}
        <div className="text-white/30 text-xs tracking-widest uppercase">
          {isFavoritesMode
            ? 'Enter launch · F/Y remove · / Search · Select on gamepad · Back/Escape systems'
            : overlayOpen
            ? 'Type · Enter/Start search · A select key · Backspace/B delete · Esc/Select close'
            : 'F/Y favorite · / Edit Search · Select on gamepad · Back/Escape Clear Search · L1/R1 Toggle Scope'}
        </div>
      </div>

      {!isFavoritesMode && (
        <WheelSearchOverlay
          open={overlayOpen}
          query={draftState.q}
          scope={draftState.scope}
          systemId={draftState.system || ''}
          origin={draftState.origin}
          systemName={originSystemName}
          systemOptions={searchSystems}
          onClose={() => setOverlayOpen(false)}
          onSubmit={submitDraftSearch}
          onQueryChange={(value) => setDraftState((current) => ({ ...current, q: value }))}
          onScopeChange={(value) => setDraftState((current) => ({ ...current, scope: value }))}
          onSystemChange={(value) => setDraftState((current) => ({ ...current, system: value, scope: 'system' }))}
        />
      )}
    </div>
  );
}
