/**
 * API client for server.js backend.
 * In local preview mode, uses mock data.
 * In production (Docker), calls the real Express API.
 */

import { SYSTEMS as SYSTEM_DEFS } from '@/config/systems';
import { getClientRuntimeProfile } from '@/lib/clientPerformance';
import { isSystemVisibleToClient } from '@/lib/clientSystemAvailability';

export const API_BASE = import.meta.env.VITE_API_BASE || '';
export const THEME_MEDIA_VERSION_KEY = 'emuhub-theme-media-version';
export const LAYOUTS_VERSION_KEY = 'emuhub-layouts-version';
export const EMUHUB_THEME_MEDIA_UPDATED_EVENT = 'emuhub:theme-media-updated';
export const EMUHUB_FRONTEND_CACHE_CLEARED_EVENT = 'emuhub:frontend-cache-cleared';
const IS_PREVIEW_MODE = import.meta.env.DEV && !API_BASE;
let systemsPromise: Promise<SystemListItem[]> | null = null;
let systemsCache: { systems: SystemListItem[]; cachedAt: number } | null = null;
const systemConfigPromises = new Map<string, Promise<SystemConfig>>();
const SYSTEM_CONFIG_CACHE_TTL_MS = 60 * 1000;
const SYSTEMS_CACHE_TTL_MS = 5 * 60 * 1000;
const SEARCH_INDEX_CACHE_TTL_MS = 5 * 60 * 1000;
const systemConfigCache = new Map<string, { config: SystemConfig; cachedAt: number }>();

function dispatchWindowEvent(name: string, detail?: Record<string, unknown>) {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent(name, { detail }));
}

function apiUrl(path: string): string {
  return `${API_BASE}${path}`;
}

export function withCacheBust(url: string, version?: string | number | null): string {
  if (!url) return url;
  if (version === undefined || version === null || version === '') return url;
  const separator = url.includes('?') ? '&' : '?';
  return `${url}${separator}v=${encodeURIComponent(String(version))}`;
}

export async function fetchThemeRevision(): Promise<string> {
  if (IS_PREVIEW_MODE) return '0';
  const res = await fetch(apiUrl('/api/theme-revision'), { cache: 'no-store' });
  if (!res.ok) throw new Error(`Failed to fetch theme revision: ${res.status}`);
  const data = await res.json();
  return String(data?.revision || '0');
}

export function publishThemeMediaRevision(revision = String(Date.now()), options?: { includeLayouts?: boolean }) {
  try {
    localStorage.setItem(THEME_MEDIA_VERSION_KEY, revision);
    if (options?.includeLayouts) {
      localStorage.setItem(LAYOUTS_VERSION_KEY, revision);
    }
  } catch {
    // localStorage may be unavailable in privacy-restricted browser contexts.
  }
  dispatchWindowEvent(EMUHUB_THEME_MEDIA_UPDATED_EVENT, {
    revision,
    includeLayouts: !!options?.includeLayouts,
  });
  return revision;
}

let catalogGeneration = 0;
let scanRevision: string | undefined;
export const getCatalogGeneration = () => catalogGeneration;
export async function checkLibraryScan(signal: AbortSignal) {
  if (IS_PREVIEW_MODE || getClientRuntimeProfile().family !== 'web') return;
  const res = await fetch(apiUrl('/api/library-revision'), { cache: 'no-store', signal });
  if (!res.ok) return;
  const { revision } = await res.json();
  if (signal.aborted || typeof revision !== 'string') return;
  if (scanRevision !== undefined && scanRevision !== revision) clearLibraryCaches();
  scanRevision = revision;
}

function clearLibraryCaches() {
  catalogGeneration++;
  systemsPromise = null;
  systemsCache = null;
  systemConfigPromises.clear();
  systemConfigCache.clear();
  searchIndexPromise = null;
  searchIndexCache = null;
}

export async function clearFrontendRuntimeCaches() {
  clearLibraryCaches();
  try {
    localStorage.removeItem(THEME_MEDIA_VERSION_KEY);
    localStorage.removeItem(LAYOUTS_VERSION_KEY);
  } catch {
    // Cache clearing remains best-effort when browser storage is unavailable.
  }
  if (typeof window !== 'undefined' && 'caches' in window) {
    try {
      const names = await window.caches.keys();
      await Promise.all(
        names
          .filter((name) => /^emuhub/i.test(name))
          .map((name) => window.caches.delete(name)),
      );
    } catch {
      // Ignore cache-storage failures; browser HTTP cache remains browser-managed.
    }
  }
  dispatchWindowEvent(EMUHUB_FRONTEND_CACHE_CLEARED_EVENT);
}

export interface SystemConfig {
  resolved_game_key?: string;
  desktopNativeReady?: boolean;
  webNativeOnly?: boolean;
  title: string;
  root: string;
  parent: string;
  display_items: number;
  defaults: {
    core_options?: Record<string, string> & {
      amiga_whdload_mode?: 'files' | 'hdfs' | 'disabled';
    };
    emulator: string;
    bios: string;
    preferred_bios?: string;
    preferred_core?: string;
    preferred_shader?: string;
    webgl2_enabled?: boolean;
    dos_launch_behavior?: string;
    dos_optical_startup_style?: string;
    dos_mt32_behavior?: string;
    dos_audio_behavior?: string;
    dos_soundblaster_type?: string;
    dos_default_boot_media?: string;
    dos_cpu_core?: string;
    dos_cpu_type?: string;
    dos_cycles?: string;
    dos_memory_size?: string;
    dos_menu_time?: string;
    dos_conf?: string;
    fds_language_label_mode?: 'none' | 'english' | 'both';
    threads?: boolean;
    path: string;
    rom_extension: string;
    supported_extensions?: string[];
    video_position?: string;
    crt_enabled?: boolean;
    crt_border_radius?: number;
    video_shader?: string;
    has_back?: boolean;
    has_corner?: boolean;
    has_logo?: boolean;
    has_video?: boolean;
    type?: string;
  };
  items: Record<string, GameItem>;
}

export interface GameItem {
  title: string;
  core_options?: Record<string, string> & {
    amiga_whdload_mode?: 'files' | 'hdfs' | 'disabled';
  };
  emulator?: string;
  bios?: string;
  preferred_bios?: string;
  preferred_core?: string;
  preferred_shader?: string;
  webgl2_enabled?: boolean;
  vsync_enabled?: boolean;
  dos_launch_behavior?: string;
  dos_optical_startup_style?: string;
  dos_mt32_behavior?: string;
  dos_audio_behavior?: string;
  dos_soundblaster_type?: string;
  dos_default_boot_media?: string;
  dos_cpu_core?: string;
  dos_cpu_type?: string;
  dos_cycles?: string;
  dos_memory_size?: string;
  dos_menu_time?: string;
  dos_conf?: string;
  zx81_autorun_command?: string;
  zx81_autorun_delay_ms?: number;
  threads?: boolean;
  bios_file?: string;
  source_file?: string;
  path?: string;
  rom_extension?: string;
  video_position?: string;
  crt_enabled?: boolean;
  crt_border_radius?: number;
  video_shader?: string;
  has_back?: boolean;
  has_corner?: boolean;
  has_logo?: boolean;
  logo_revision?: string;
  has_video?: boolean;
  type?: string;
  multi_disc?: number;
  cloneof?: string;
  platform?: string;
}

export interface SystemListItem {
  id: string;
  name: string;
  gameCount: number;
  desktopNativeReady?: boolean;
  webNativeOnly?: boolean;
  manufacturer?: string;
  firstReleaseYear?: number | null;
  systemOrderVersion?: number;
  orderIndex?: Partial<Record<'manufacturer_year' | 'alphabetical' | 'manufacturer_alpha' | 'release_year', number>>;
}

export interface SearchIndexItem {
  systemId: string;
  systemName: string;
  gameKey: string;
  title: string;
  searchText?: string;
}

let searchIndexPromise: Promise<SearchIndexItem[]> | null = null;
let searchIndexCache: { index: SearchIndexItem[]; cachedAt: number } | null = null;

export async function fetchSystems(): Promise<SystemListItem[]> {
  if (IS_PREVIEW_MODE) return getMockSystems().filter((system) => isSystemVisibleToClient(system.id, getClientRuntimeProfile().family));
  if (systemsCache && Date.now() - systemsCache.cachedAt < SYSTEMS_CACHE_TTL_MS) {
    return systemsCache.systems;
  }
  if (systemsPromise) return systemsPromise;
  const generation = catalogGeneration;
  const webPreview = getClientRuntimeProfile().family === 'web' ? '?webPreview=1' : '';
  systemsPromise = fetch(apiUrl(`/api/systems${webPreview}`), { cache: 'no-store' })
    .then(async (res) => {
      if (!res.ok) throw new Error('Failed to fetch systems');
      const data = await res.json();
      if (!Array.isArray(data)) return data;
      return data.filter((system: SystemListItem) => isSystemVisibleToClient(system.id, getClientRuntimeProfile().family)).map((system: SystemListItem) => ({
        ...system,
        name: SYSTEM_DEFS[system.id]?.name || system.name || system.id,
      }));
    })
    .then((systems) => {
      if (generation === catalogGeneration) systemsCache = { systems, cachedAt: Date.now() };
      return systems;
    })
    .finally(() => {
      if (generation === catalogGeneration) systemsPromise = null;
    });
  return systemsPromise;
}

export function getCachedSystems(): SystemListItem[] | null {
  if (!systemsCache) return null;
  return systemsCache.systems;
}

export async function fetchSearchIndex(): Promise<SearchIndexItem[]> {
  if (IS_PREVIEW_MODE) return [];
  if (searchIndexCache && Date.now() - searchIndexCache.cachedAt < SEARCH_INDEX_CACHE_TTL_MS) {
    return searchIndexCache.index;
  }
  if (searchIndexPromise) return searchIndexPromise;
  const generation = catalogGeneration;
  // Revalidate the catalog after its in-memory TTL; force-cache can keep a
  // pre-release index indefinitely even when new systems are live.
  searchIndexPromise = fetch(apiUrl('/api/search-index'), { cache: 'no-cache' })
    .then(async (res) => {
      if (!res.ok) throw new Error('Failed to fetch search index');
      const data = await res.json();
      return Array.isArray(data)
        ? data.filter((entry: SearchIndexItem) => isSystemVisibleToClient(entry.systemId, getClientRuntimeProfile().family)).map((entry: SearchIndexItem) => ({
            ...entry,
            searchText: String(entry.title || '').toLowerCase(),
          }))
        : [];
    })
    .then((index) => {
      if (generation === catalogGeneration) searchIndexCache = { index, cachedAt: Date.now() };
      return index;
    })
    .finally(() => {
      if (generation === catalogGeneration) searchIndexPromise = null;
    });
  return searchIndexPromise;
}

export function getCachedSearchIndex(): SearchIndexItem[] | null {
  if (!searchIndexCache) return null;
  return searchIndexCache.index;
}

export function getCachedSystemConfig(systemId: string): SystemConfig | null {
  const cached = systemConfigCache.get(systemId);
  if (!cached) return null;
  if (Date.now() - cached.cachedAt > SYSTEM_CONFIG_CACHE_TTL_MS) {
    return cached.config;
  }
  return cached.config;
}

export function prefetchSystemConfig(systemId: string): void {
  if (!systemId || IS_PREVIEW_MODE) return;
  const cached = systemConfigCache.get(systemId);
  if (cached && Date.now() - cached.cachedAt < SYSTEM_CONFIG_CACHE_TTL_MS) return;
  void fetchSystemConfig(systemId).catch(() => {});
}

export function preserveEmptyWebSwitch2Catalog(systemId: string, family: string, config: SystemConfig): SystemConfig {
  if (
    systemId !== 'switch2'
    || family !== 'web'
    || !config || typeof config !== 'object'
    || (config.items && typeof config.items === 'object' && !Array.isArray(config.items))
  ) return config;
  return { ...config, items: {}, webNativeOnly: true };
}

export async function fetchSystemConfig(systemId: string, options?: { forceRefresh?: boolean }): Promise<SystemConfig> {
  if (IS_PREVIEW_MODE) return getMockConfig(systemId);
  const forceRefresh = !!options?.forceRefresh;
  const generation = catalogGeneration;
  const cached = systemConfigCache.get(systemId);
  if (!forceRefresh && cached && Date.now() - cached.cachedAt < SYSTEM_CONFIG_CACHE_TTL_MS) {
    return cached.config;
  }
  const inflightKey = forceRefresh ? `${systemId}:fresh` : systemId;
  const inflight = systemConfigPromises.get(inflightKey);
  if (inflight) return inflight;
  const params = new URLSearchParams();
  if (getClientRuntimeProfile().family === 'web') params.set('webPreview', '1');
  if (forceRefresh) params.set('_', String(Date.now()));
  const query = params.size ? `?${params.toString()}` : '';
  const requestUrl = apiUrl(`/api/config/${systemId}${query}`);
  const promise = fetch(requestUrl, { cache: forceRefresh || generation ? 'no-store' : 'default' })
    .then(async (res) => {
      if (!res.ok) throw new Error(`Failed to fetch config for ${systemId}`);
      const data = await res.json();
      // A pending Switch 2 profile can contain only media defaults, not a game catalog.
      const config = preserveEmptyWebSwitch2Catalog(systemId, getClientRuntimeProfile().family, data);
      if (generation === catalogGeneration) systemConfigCache.set(systemId, { config, cachedAt: Date.now() });
      return config;
    })
    .finally(() => {
      if (generation === catalogGeneration) systemConfigPromises.delete(inflightKey);
    });
  systemConfigPromises.set(inflightKey, promise);
  return promise;
}

export async function fetchLaunchSystemConfig(
  systemId: string,
  gameId: string,
  exactGameKey = '',
): Promise<SystemConfig> {
  if (IS_PREVIEW_MODE) return getMockConfig(systemId);

  const params = new URLSearchParams();
  if (exactGameKey) params.set('gameKey', exactGameKey);
  const query = params.size ? `?${params.toString()}` : '';
  const requestUrl = apiUrl(
    `/api/launch-config/${encodeURIComponent(systemId)}/${encodeURIComponent(gameId)}${query}`,
  );

  try {
    const res = await fetch(requestUrl, { cache: 'no-store' });
    if (res.ok) return await res.json();
  } catch {
    // Older or temporarily unavailable backends retain the complete config path.
  }

  return fetchSystemConfig(systemId, { forceRefresh: true });
}

/**
 * Build asset URL matching the original linuxserver/emulatorjs path structure:
 *   user/{system}/logos/{name}.png
 *   user/{system}/backgrounds/{name}.png
 *   user/{system}/corners/{name}.png
 *   user/{system}/videos/{name}.mp4
 */
export function assetUrl(
  systemId: string,
  type: 'logo' | 'background' | 'corner' | 'video',
  filename?: string,
): string {
  const folder =
    type === 'logo'
      ? 'logos'
      : type === 'background'
        ? 'backgrounds'
        : type === 'corner'
          ? 'corners'
          : 'videos';

  if (IS_PREVIEW_MODE) return '/placeholder.svg';

  const defaultFile = type === 'video' ? 'default.mp4' : 'default.png';
  const encodedSystemId = encodeURIComponent(systemId);
  const encodedFilename = String(filename || defaultFile)
    .split('/')
    .map((segment) => encodeURIComponent(segment))
    .join('/');
  return apiUrl(`/data/${encodedSystemId}/${folder}/${encodedFilename}`);
}

export function gameLogoUrl(systemId: string, gameKey: string, game: { logo_revision?: unknown } = {}, themeRevision?: string | number | null): string {
  const revision = typeof game.logo_revision === 'string' && game.logo_revision ? game.logo_revision : themeRevision;
  return withCacheBust(assetUrl(systemId, 'logo', `${gameKey}.png`), revision);
}

/** Video URL for a specific game */
export function videoUrl(systemId: string, gameName: string): string {
  if (IS_PREVIEW_MODE) return '';
  const encodedSystemId = encodeURIComponent(systemId);
  const encodedGameName = `${gameName}.mp4`
    .split('/')
    .map((segment) => encodeURIComponent(segment))
    .join('/');
  return apiUrl(`/data/${encodedSystemId}/videos/${encodedGameName}`);
}

export function romUrl(systemId: string, filename: string): string {
  if (IS_PREVIEW_MODE) return '';
  const encodedSystemId = encodeURIComponent(systemId);
  const encodedFilename = String(filename)
    .split('/')
    .map((segment) => encodeURIComponent(segment))
    .join('/');
  return apiUrl(`/roms/${encodedSystemId}/${encodedFilename}`);
}

// --- Mock data for local preview ---

function getMockSystems(): SystemListItem[] {
  // In preview mode, return empty so the welcome/setup screen shows
  return [];
}

function getMockConfig(systemId: string): SystemConfig {
  const mockGames: Record<string, GameItem> = {};
  const names = [
    'Super Mario Bros',
    'Contra',
    'Mega Man 2',
    'Castlevania',
    'Legend of Zelda',
    'Metroid',
    'Final Fantasy',
    'Punch-Out',
    'Kirby Adventure',
    'Ninja Gaiden',
  ];
  names.forEach((name) => {
    mockGames[name] = {
      title: name,
      has_logo: true,
      has_back: true,
      has_corner: false,
      has_video: true,
      type: 'game',
      video_position: 'left:11.5vw;top:31.5vh;width:36vw;height:43vh;',
    };
  });
  return {
    title: systemId.toUpperCase(),
    root: systemId,
    parent: 'main',
    display_items: 11,
    defaults: {
      emulator: systemId,
      bios: '',
      path: systemId,
      rom_extension: '.zip',
      video_position: 'left:11.5vw;top:31.5vh;width:36vw;height:43vh;',
      has_back: true,
      has_corner: false,
      has_logo: true,
      has_video: true,
      type: 'game',
    },
    items: mockGames,
  };
}
