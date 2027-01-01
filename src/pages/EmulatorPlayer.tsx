import { useEffect, useRef, useState, useCallback, type CSSProperties } from 'react';
import { frameViewport, isHandheldBezel, type PlayerFrame } from './frameViewport';
import { SaveChoice, type LaunchChoice } from '@/components/SaveChoice';
import { useParams, useNavigate, useLocation } from 'react-router-dom';
import { assetUrl, fetchLaunchSystemConfig } from '@/config/api';
import { buildGameRouteSlug, findGameKeyFromSlug } from '@/lib/slug';
import { ControllerSupportPanel } from '@/components/player/ControllerSupportPanel';
import { attachCdiPointer, CDI_STICK_KEY, readCdiStick } from '@/lib/cdiPointer';
import netplayEmblem from '@/assets/netplay-emblem.png';
import { confirmNetplayRestart, installNetplayToolbar } from '../../public/emuhub-netplay-toolbar.mjs';
import {
  ScummVMPlayerTools,
  type ScummVMPlayerCommand,
  type ScummVMSaveSyncState,
} from '@/components/player/ScummVMPlayerTools';
import { LogoReadabilityHalo } from '@/components/LogoReadabilityHalo';
import { useAccount } from '@/lib/account';
import { readLaunchArt, readLaunchGameKey, resolveLaunchBootArt } from '@/lib/launchArt';
import { readWebLoaderArtworkMode, resolveWebLoaderArtwork, WEB_LOADER_THEME_BACKGROUND } from '@/lib/webLoaderArtwork';
import { isAnyGamepadMenuShortcutPressed } from '@/lib/gamepadMenuShortcut';
import { readStandardGamepadState } from '@/lib/gamepadInput';
import { PORTAL_THEMES, readStoredPortalTheme } from '@/lib/portalTheme';
import { playerMenuStyles } from './playerMenuStyles';
import { prettifyGameDisplayTitle } from '@/lib/playerTitle';
import { formatLaunchDisplayTitle } from '@/lib/gamePresentation';
import {
  defaultPlayerInputMode,
  resolvePlayerInputMode,
  supportsPlayerInputMode,
  type PlayerInputMode,
} from '@/lib/playerInputMode';
import {
  applyClientPerformanceLaunchOverrides,
  getClientPerformanceProfile,
  getClientRuntimeProfile,
} from '@/lib/clientPerformance';
import {
  isDesktopNativeSystem,
  launchDesktopNativeGame,
  toggleDesktopFullscreen,
} from '@/lib/desktopNativeBridge';

const ODYSSEY2_CONTROL_SIDE_KEY = 'emuhub_odyssey2_control_side';
const KEYBOARD_MODE_STORAGE_PREFIX = 'emuhub_keyboard_mode_';
const MOUSE_CAPTURE_STORAGE_PREFIX = 'emuhub_mouse_capture_';
const PC88_DIRECTION_MODE_STORAGE_KEY = 'emuhub_pc88_direction_mode';
const C64_JOYPORT_STORAGE_KEY = 'emuhub_c64_joyport';
const PLUS4_JOYPORT_STORAGE_KEY = 'emuhub_plus4_joyport';
const VICE_FAST_LOAD_STORAGE_PREFIX = 'emuhub_vice_fast_load_';
const QUAKE2_ASPECT_STORAGE_KEY = 'emuhub_quake2_aspect';
const ACTIVE_LOADING_TRANSFER_PATTERN = /\b(?:download|decompress|extract|stream|loading).*?(?:\d{1,3}\s*%|\d+\s*\/\s*\d+)/i;
const VICE_SYSTEM_IDS = new Set(['c64', 'c128', 'vic20', 'pet', 'plus4']);
type KeyboardMode = PlayerInputMode;
type Quake2Aspect = '4:3' | 'widescreen';
type Pc88DirectionMode = 'arrows' | 'numpad';
type ViceJoyport = '1' | '2';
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

function resolveQuake2Aspect(value: string | null | undefined): Quake2Aspect {
  return value === 'widescreen' ? 'widescreen' : '4:3';
}
function resolveKeyboardMode(value: string | null | undefined): KeyboardMode | null {
  return resolvePlayerInputMode(value);
}

function resolveKeyboardModeFromSearch(search = ''): KeyboardMode | null {
  try {
    return resolveKeyboardMode(new URLSearchParams(search).get('keyboardMode'));
  } catch {
    return null;
  }
}

const RAW_KEYBOARD_ALWAYS_CONSUME_KEYS = new Set([
  ' ',
  'Space',
  'Spacebar',
  'ArrowLeft',
  'ArrowRight',
  'ArrowUp',
  'ArrowDown',
  'Enter',
  'Shift',
  'Control',
  'Tab',
  'z',
  'Z',
  'x',
  'X',
]);
const QUAKE_RAW_KEYBOARD_KEYS = new Set([
  'Escape',
  'Tab',
  ' ',
  'Space',
  'Spacebar',
  'Control',
  'ControlLeft',
  'ControlRight',
  'ArrowLeft',
  'ArrowRight',
  'ArrowUp',
  'ArrowDown',
  'PageUp',
  'PageDown',
  'Home',
  'x',
  'X',
  'z',
  'Z',
  'c',
  'C',
  'w',
  'W',
  'a',
  'A',
  's',
  'S',
  'd',
  'D',
  'q',
  'Q',
  'e',
  'E',
  'r',
  'R',
  'f',
  'F',
]);
const RAW_KEYBOARD_FOCUS_SENSITIVE_SYSTEMS = new Set([
  'msx',
  'msx2',
]);
const FINALBURN_CORE_IDS = new Set([
  'fbneo',
  'fbalpha2012',
  'fbalpha2012_neogeo',
  'fbalpha2012_cps1',
  'fbalpha2012_cps2',
]);
const SYSTEM_ID_ALIASES: Record<string, string> = {
  segacd: 'segaCD',
};

function canonicalSystemId(systemId = '') {
  return SYSTEM_ID_ALIASES[systemId] || systemId;
}

const SIMPLE_LAUNCH_SYSTEMS = new Set([
  'nes',
  'fds',
  'snes',
  'gb',
  'gbc',
  'gba',
  'n64',
  'nds',
  'segaSG',
  'segaMS',
  'segaMD',
  'sega32x',
  'segaGG',
  'ws',
  'vb',
  'pokemini',
  'colecovision',
  'intv',
  'atari2600',
  'atari5200',
  'atari7800',
  'ngp',
  'lynx',
  'vectrex',
  'pce',
]);
function shouldUseExtendedDosLoaderReveal(gameId = '') {
  const normalized = String(gameId || '').trim().toLowerCase();
  return normalized.includes('command-and-conquer');
}

function shouldUseCommandAndConquerBootPause(gameId = '') {
  return shouldUseExtendedDosLoaderReveal(gameId);
}

type SimpleLaunchProfile = {
  systemId: string;
  gameKey: string;
  game: Record<string, unknown>;
  defaults: Record<string, unknown>;
};

function encodeSimpleLaunchProfile(profile: SimpleLaunchProfile) {
  try {
    const json = JSON.stringify(profile);
    return btoa(unescape(encodeURIComponent(json)));
  } catch {
    return '';
  }
}

function buildSimpleLaunchProfile(
  systemId: string,
  gameKey: string,
  gameItem: Record<string, unknown> | null,
  defaults: Record<string, unknown> | null,
) {
  if (!SIMPLE_LAUNCH_SYSTEMS.has(systemId)) return '';
  const game = gameItem && typeof gameItem === 'object' ? gameItem : {};
  const baseDefaults = defaults && typeof defaults === 'object' ? defaults : {};
  const parentUrl = String(
    game.parent_url
    || game.parentUrl
    || game.parent_rom_url
    || game.parentRomUrl
    || baseDefaults.parent_url
    || '',
  ).trim();
  const biosBundle = Boolean(baseDefaults.bios_bundle);
  const hasBiosFiles = Array.isArray(baseDefaults.bios_files) && baseDefaults.bios_files.length > 0;
  const biosValue = String(
    game.bios_file
    || game.bios
    || baseDefaults.preferred_bios
    || baseDefaults.bios
    || baseDefaults.bios_file
    || '',
  ).trim();
  const wantsThreads = Boolean(game.threads ?? baseDefaults.threads);
  if (parentUrl || biosBundle || hasBiosFiles || biosValue || wantsThreads) return '';
  const profile: SimpleLaunchProfile = {
    systemId,
    gameKey,
    game: {
      title: prettifyGameDisplayTitle(String(game.title || ''), gameKey),
      source_file: game.source_file || game.file || game.filename || game.path || '',
      rom_extension: game.rom_extension || '',
      preferred_core: game.preferred_core || game.emulator || '',
      url: game.url || game.rom_url || game.download_url || '',
      preferred_shader: game.preferred_shader || '',
      video_shader: game.video_shader || '',
      webgl2_enabled: game.webgl2_enabled ?? '',
      vsync_enabled: game.vsync_enabled ?? '',
    },
    defaults: {
      emulator: baseDefaults.emulator || '',
      preferred_core: baseDefaults.preferred_core || '',
      rom_extension: baseDefaults.rom_extension || '',
      preferred_shader: baseDefaults.preferred_shader || '',
      video_shader: baseDefaults.video_shader || '',
      webgl2_enabled: baseDefaults.webgl2_enabled ?? '',
      vsync_enabled: baseDefaults.vsync_enabled ?? '',
      threads: baseDefaults.threads ?? false,
      bios_bundle: false,
      bios_files: [],
      bios: '',
      preferred_bios: '',
      bios_file: '',
    },
  };
  return encodeSimpleLaunchProfile(profile);
}

function getExplicitDosBootMediaDefault(gameKey = '') {
  const key = String(gameKey || '').trim().toLowerCase();
  if ((key.includes('command and conquer') || key.includes('command & conquer')) && key.includes('(1995)')) {
    return 'cd/Command & Conquer CD-1.iso';
  }
  return '';
}

function normalizeDosBootMediaValue(value = '') {
  return String(value || '').replace(/\\/g, '/').replace(/^\.\/+/, '');
}

function formatDosBootMediaLabel(value = '') {
  const normalized = normalizeDosBootMediaValue(value);
  if (!normalized) return 'Auto';
  const segments = normalized.split('/').filter(Boolean);
  const baseName = segments[segments.length - 1] || normalized;
  const numberedDiscMatch = baseName.match(/^(\d+)\.(cue|iso|img|bin)$/i);
  if (numberedDiscMatch && segments.some((segment) => /^discs?$/i.test(segment))) {
    return `Disc ${numberedDiscMatch[1]}`;
  }
  return baseName;
}

function isAutoLikeDosBootMediaValue(value = '') {
  const normalized = normalizeDosBootMediaValue(value).trim().toLowerCase();
  return !normalized || normalized === 'auto';
}

async function getDosManifestDiscPaths(manifestUrl: string): Promise<string[]> {
  const href = new URL(manifestUrl, window.location.origin);
  const bootPaths = href.searchParams.getAll('bootMedia').filter(Boolean);
  // In Red Alert's original manifest the query is the selected cold-boot
  // disc, not the set of choices. The body carries the deferred families.
  const redAlertOriginal = href.origin === window.location.origin
    && href.searchParams.get('source') === 'original'
    && decodeURIComponent(href.pathname).toLowerCase() ===
      '/api/dos-external-manifest/command and conquer - red alert (1997)';
  if (bootPaths.length && !redAlertOriginal) return bootPaths;
  try {
    const response = await fetch(manifestUrl, { cache: 'no-store' });
    if (!response.ok) return bootPaths;
    const manifest = await response.json();
    const choices: string[] = redAlertOriginal && Array.isArray(manifest.bootMediaOptions)
      ? manifest.bootMediaOptions.filter((entry: unknown): entry is string => typeof entry === 'string' && entry.length > 0)
      : [];
    if (choices.length) {
      // The player host uses the first option as its initial disc when the URL has no explicit choice.
      const selectedIndex = choices.indexOf(manifest.selectedBootMedia);
      if (selectedIndex > 0) choices.unshift(...choices.splice(selectedIndex, 1));
      return choices;
    }
    if (bootPaths.length) return bootPaths;
    return (Array.isArray(manifest.entries) ? manifest.entries as Array<{ path?: unknown }> : [])
      .map(entry => entry?.path)
      .filter((entryPath): entryPath is string => typeof entryPath === 'string'
        && /(^|\/)(disc|discs|cd|cds)[^/]*\/.+\.(cue|iso|img)$/i.test(entryPath));
  } catch (error) {
    if (redAlertOriginal) return bootPaths;
    throw error;
  }
}

function sanitizeMsxCoreSettingsStorage(
  coreId: string,
  _safeShader = 'crt-easymode.glslp',
  _keyboardMode: KeyboardMode = 'raw',
) {
  if (typeof window === 'undefined' || !window.localStorage || !coreId) return [];
  const prefix = `ejs-1-${coreId}-`;
  const touched: string[] = [];
  for (let index = 0; index < window.localStorage.length; index += 1) {
    const key = window.localStorage.key(index);
    if (!key || !key.startsWith(prefix) || !key.endsWith('-settings')) continue;
    try {
      const raw = window.localStorage.getItem(key);
      if (!raw) continue;
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object') continue;
      parsed.settings = parsed.settings && typeof parsed.settings === 'object' ? parsed.settings : {};
      parsed.settings.webgl2Enabled = 'enabled';
      parsed.settings.ejs_threads = 'disabled';
      parsed.settings.keyboardInput = 'disabled';
      parsed.settings.altKeyboardInput = 'disabled';
      delete parsed.settings.video_shader;
      delete parsed.settings.preferred_shader;
      if (Object.prototype.hasOwnProperty.call(parsed, 'controlSettings')) {
        delete parsed.controlSettings;
      }
      window.localStorage.setItem(key, JSON.stringify(parsed));
      touched.push(key);
    } catch (_error) {
      // Ignore malformed persisted settings; the runtime will recreate them.
    }
  }
  return touched;
}

function normalizeMsxSettingsKeyToken(value = '') {
  return String(value || '')
    .normalize('NFKD')
    .replace(/\.[a-z0-9]+$/i, '')
    .replace(/[^a-zA-Z0-9]+/g, ' ')
    .trim()
    .toLowerCase();
}

function buildMsxCoreSettingsSeedKeys(coreId: string, resolvedGameKey = '', gameId = '') {
  if (!coreId) return [];
  const exact = [
    resolvedGameKey ? `ejs-1-${coreId}-${resolvedGameKey}-settings` : '',
    gameId ? `ejs-1-${coreId}-${gameId}-settings` : '',
  ].filter(Boolean);
  const tokenKeys = new Set<string>();
  for (const source of [resolvedGameKey, gameId]) {
    const normalized = normalizeMsxSettingsKeyToken(source);
    if (!normalized) continue;
    for (const token of normalized.split(/\s+/).filter((entry) => entry.length >= 3 || /^\d+$/.test(entry))) {
      tokenKeys.add(`ejs-1-${coreId}-${token}-settings`);
    }
  }
  return Array.from(new Set([...exact, ...tokenKeys]));
}

function seedMsxCoreSettingsStorage(
  coreId: string,
  resolvedGameKey = '',
  gameId = '',
  _safeShader = 'crt-easymode.glslp',
  _keyboardMode: KeyboardMode = 'raw',
) {
  if (typeof window === 'undefined' || !window.localStorage || !coreId) return [];
  const touched: string[] = [];
  for (const key of buildMsxCoreSettingsSeedKeys(coreId, resolvedGameKey, gameId)) {
    try {
      const raw = window.localStorage.getItem(key);
      const parsed = raw ? JSON.parse(raw) : {};
      const next = parsed && typeof parsed === 'object' ? parsed : {};
      next.settings = next.settings && typeof next.settings === 'object' ? next.settings : {};
      next.settings.webgl2Enabled = 'enabled';
      next.settings.ejs_threads = 'disabled';
      next.settings.keyboardInput = 'disabled';
      next.settings.altKeyboardInput = 'disabled';
      delete next.settings.video_shader;
      delete next.settings.preferred_shader;
      if (Object.prototype.hasOwnProperty.call(next, 'controlSettings')) {
        delete next.controlSettings;
      }
      if (!Array.isArray(next.cheats)) next.cheats = [];
      window.localStorage.setItem(key, JSON.stringify(next));
      touched.push(key);
    } catch (_error) {
      // Ignore malformed persisted settings; the runtime will recreate them.
    }
  }
  return touched;
}

function buildGenericCoreSettingsSeedKeys(
  coreId: string,
  resolvedGameKey = '',
  gameId = '',
) {
  if (!coreId) return [];
  const exact = [
    resolvedGameKey ? `ejs-1-${coreId}-${resolvedGameKey}-settings` : '',
    gameId ? `ejs-1-${coreId}-${gameId}-settings` : '',
  ].filter(Boolean);
  const tokenKeys = new Set<string>();
  for (const source of [resolvedGameKey, gameId]) {
    const normalized = normalizeMsxSettingsKeyToken(source);
    if (!normalized) continue;
    for (const token of normalized.split(/\s+/).filter((entry) => entry.length >= 3 || /^\d+$/.test(entry))) {
      tokenKeys.add(`ejs-1-${coreId}-${token}-settings`);
    }
  }
  return Array.from(new Set([...exact, ...tokenKeys]));
}

const COMPACT_CONTROL_SCHEMA_VERSION = 'compact-laptop-v1';
const COMPACT_CONTROL_CORE_IDS: Record<string, readonly string[]> = {
  segaMD: ['genesis_plus_gx', 'genesis_plus_gx_wide', 'picodrive', 'clownmdemu'],
  segaCD: ['picodrive', 'genesis_plus_gx', 'genesis_plus_gx_wide', 'clownmdemu'],
  sega32x: ['picodrive'],
  arduboy: ['ardens', 'arduous'],
};

function migratePersistedCompactControls(systemId: string) {
  if (typeof window === 'undefined' || !window.localStorage) return [];
  const coreIds = COMPACT_CONTROL_CORE_IDS[systemId];
  if (!coreIds?.length) return [];
  const markerKey = `emuhub-control-schema:${systemId}`;
  if (window.localStorage.getItem(markerKey) === COMPACT_CONTROL_SCHEMA_VERSION) return [];

  const prefixes = coreIds.map((coreId) => `ejs-1-${coreId}-`);
  const candidateKeys: string[] = [];
  for (let index = 0; index < window.localStorage.length; index += 1) {
    const key = window.localStorage.key(index);
    if (key && key.endsWith('-settings') && prefixes.some((prefix) => key.startsWith(prefix))) {
      candidateKeys.push(key);
    }
  }

  const touched: string[] = [];
  for (const key of candidateKeys) {
    try {
      const raw = window.localStorage.getItem(key);
      if (!raw) continue;
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object' || !Object.prototype.hasOwnProperty.call(parsed, 'controlSettings')) continue;
      delete parsed.controlSettings;
      window.localStorage.setItem(key, JSON.stringify(parsed));
      touched.push(key);
    } catch (_error) {}
  }
  window.localStorage.setItem(markerKey, COMPACT_CONTROL_SCHEMA_VERSION);
  return touched;
}

function sanitizeQuakeCoreSettingsStorage(
  coreId: string,
  resolvedGameKey = '',
  gameId = '',
) {
  if (typeof window === 'undefined' || !window.localStorage || !coreId) return [];
  const exactKeys = [
    resolvedGameKey ? `ejs-1-${coreId}-${resolvedGameKey}-settings` : '',
    gameId ? `ejs-1-${coreId}-${gameId}-settings` : '',
  ].filter(Boolean);
  const prefix = `ejs-1-${coreId}-`;
  const candidateKeys = new Set<string>(exactKeys);
  for (let index = 0; index < window.localStorage.length; index += 1) {
    const key = window.localStorage.key(index);
    if (!key || !key.startsWith(prefix) || !key.endsWith('-settings')) continue;
    candidateKeys.add(key);
  }
  const touched: string[] = [];
  for (const key of candidateKeys) {
    try {
      const raw = window.localStorage.getItem(key);
      const parsed = raw ? JSON.parse(raw) : {};
      const next = parsed && typeof parsed === 'object' ? parsed : {};
      next.settings = next.settings && typeof next.settings === 'object' ? next.settings : {};
      next.settings.keyboardInput = 'enabled';
      next.settings.altKeyboardInput = 'enabled';
      if (Object.prototype.hasOwnProperty.call(next, 'controlSettings')) {
        delete next.controlSettings;
      }
      window.localStorage.setItem(key, JSON.stringify(next));
      touched.push(key);
    } catch (_error) {}
  }
  return touched;
}

function sanitizeN64CoreSettingsStorage(
  coreId: string,
  resolvedGameKey = '',
  gameId = '',
) {
  if (typeof window === 'undefined' || !window.localStorage || !coreId) return [];
  const prefix = `ejs-1-${coreId}-`;
  const candidateKeys = new Set<string>(buildGenericCoreSettingsSeedKeys(coreId, resolvedGameKey, gameId));
  for (let index = 0; index < window.localStorage.length; index += 1) {
    const key = window.localStorage.key(index);
    if (!key || !key.startsWith(prefix) || !key.endsWith('-settings')) continue;
    candidateKeys.add(key);
  }
  const touched: string[] = [];
  for (const key of candidateKeys) {
    try {
      const raw = window.localStorage.getItem(key);
      if (!raw) continue;
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object') continue;
      let changed = false;
      parsed.settings = parsed.settings && typeof parsed.settings === 'object' ? parsed.settings : {};
      if (Object.prototype.hasOwnProperty.call(parsed, 'controlSettings')) {
        delete parsed.controlSettings;
        changed = true;
      }
      if (parsed.settings.keyboardInput !== 'enabled') {
        parsed.settings.keyboardInput = 'enabled';
        changed = true;
      }
      if (parsed.settings.altKeyboardInput !== 'enabled') {
        parsed.settings.altKeyboardInput = 'enabled';
        changed = true;
      }
      if (changed) {
        window.localStorage.setItem(key, JSON.stringify(parsed));
        touched.push(key);
      }
    } catch (_error) {}
  }
  return touched;
}

export default function EmulatorPlayer() {
  const { systemId: routeSystemId, gameId } = useParams<{ systemId: string; gameId: string }>();
  const systemId = canonicalSystemId(routeSystemId);
  const playerRevisionBase = systemId === 'fds'
    ? 'v428-fds-stable-timing-control-migration'
    : systemId === 'arduboy'
    ? 'v427-arduboy-ardens-ra'
    : systemId === 'wolf3d'
    ? 'v436-wolf3d-ecwolf-input-latch'
    : systemId === 'x1'
    ? 'v433-x1-preserved-webgl2'
    : systemId === 'cdi'
    ? 'v437-cdi-safe-no-postboot-shader'
    : systemId === 'c128'
    ? 'v431-c128-vdc-titles'
    : systemId === 'quake'
    ? 'v405-quake-shader-sublanes'
    : systemId === 'quake2'
    ? 'v415-quake2-aspect-correct-canvas'
    : systemId === 'plus4'
    ? 'v413-plus4-wrapper-observer-fix'
    : 'v426-nds-real-shader';
  const playerRevision = `${playerRevisionBase}-menu-visibility-v1${VICE_SYSTEM_IDS.has(systemId) ? '-vice-fast-load-v1' : ''}`;
  const navigate = useNavigate();
  const location = useLocation();
  const { accountFetch } = useAccount();
  const currentSearch = location.search;
  const routeLaunchGameKey = readLaunchGameKey(location.state, systemId, gameId || '');
  const exitGameKeyRef = useRef(routeLaunchGameKey || gameId || '');
  const containerRef = useRef<HTMLDivElement>(null);
  const loadingFallbackTimerRef = useRef<number | null>(null);
  const loadingProbeTimerRef = useRef<number | null>(null);
  const loadingRevealTimerRef = useRef<number | null>(null);
  const dosBootPauseTimerRef = useRef<number | null>(null);
  const dosBootPauseTokenRef = useRef(0);
  const dosBootstrapPollTimerRef = useRef<number | null>(null);
  const dosBootstrapTimeoutsRef = useRef<number[]>([]);
  const dosBootstrapArmedRef = useRef<string>('');
  const [loading, setLoading] = useState(true);
  const [playerSrc, setPlayerSrc] = useState<string>('');
  const [launchId, setLaunchId] = useState<string>('');
  const [saveChoice, setSaveChoice] = useState<LaunchChoice | null>(null);
  useEffect(() => {
    const request = (event: Event) => {
      if (event.target !== containerRef.current) return;
      const choice = (event as CustomEvent<LaunchChoice>).detail;
      if (!choice?.current || !choice.conflict || typeof choice.answer !== 'function') return;
      event.preventDefault();
      setSaveChoice(choice);
    };
    window.addEventListener('emuhub-save-choice', request);
    return () => {
      window.removeEventListener('emuhub-save-choice', request);
      setSaveChoice(null);
    };
  }, [launchId, playerSrc]);
  const [playerRevealed, setPlayerRevealed] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pointerCaptured, setPointerCaptured] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [controlsOpen, setControlsOpen] = useState(false);
  const [playerMenuOpen, setPlayerMenuOpen] = useState(false);
  const [playerMenuExitConfirm, setPlayerMenuExitConfirm] = useState(false);
  const [menuControlsOpen, setMenuControlsOpen] = useState(false);
  const [nativeMappingOpen, setNativeMappingOpen] = useState(false);
  const [menuSelection, setMenuSelection] = useState(0);
  const [activeCore, setActiveCore] = useState('');
  const [bezelEndpoint, setBezelEndpoint] = useState('');
  const [bezelGeom, setBezelGeom] = useState(false);
  const [bezel, setBezel] = useState<{ url: string; fullscreen: boolean; viewport?: CSSProperties } | null>(null);
  const showBezel = bezel && playerRevealed && !loading && (!isFullscreen || bezel.fullscreen);

  useEffect(() => {
    setBezel(null);
    if (!bezelEndpoint) return;
    const controller = new AbortController();
    const { signal } = controller;
    const endpoint = bezelEndpoint + (bezelGeom ? '&geom=1' : '');
    void fetch(endpoint, { cache: 'no-store', signal })
      .then(response => response.ok ? response.json() : null)
      .then(async data => {
        if (!data?.enabled || typeof data.url !== 'string' || !data.url.startsWith('/data/')) return;
        const viewport = data.fit === 1 ? frameViewport(data as PlayerFrame, systemId) : undefined;
        if (data.fit === 1 && !viewport) return;
        const image = new Image();
        image.src = data.url;
        await image.decode();
        if (signal.aborted || (viewport && (image.naturalWidth !== data.width || image.naturalHeight !== data.height))) return;
        setBezel({ url: data.url, fullscreen: data.fullscreen !== false, viewport });
      })
      .catch(() => { /* Artwork must never block or retry a game launch. */ });
    return () => controller.abort();
  }, [bezelEndpoint, bezelGeom, systemId]);
  const isFinalBurnCore = FINALBURN_CORE_IDS.has(activeCore.toLowerCase());
  const [launchArt, setLaunchArt] = useState<{ sources: string[]; title: string } | null>(() => {
    const routeArt = readLaunchArt(location.state, systemId, gameId || '');
    if (routeArt) return { sources: routeArt.sources, title: routeArt.title };
    const bootArt = resolveLaunchBootArt(window.location.pathname);
    return bootArt ? { sources: [bootArt.source, bootArt.fallbackSource], title: '' } : null;
  });
  const [loaderArtworkMode] = useState(readWebLoaderArtworkMode);
  const [loaderArtwork] = useState(() => resolveWebLoaderArtwork(window.location.pathname, loaderArtworkMode));
  const [loadingProgress, setLoadingProgress] = useState<{ percent: number; message: string }>({
    percent: 8,
    message: 'Preparing game…',
  });
  const [manualInputArmed, setManualInputArmed] = useState(false);
  const [setup, setSetup] = useState<{ step: number; detail: string; seconds: number } | null>(null);
  const waitingForRuntime = loading && !error && !!playerSrc && loadingProgress.percent <= 30;
  const [elapsed, setElapsed] = useState(0);
  useEffect(() => {
    setSetup(null);
    if (!waitingForRuntime) return;
    const controller = new AbortController();
    let timer: number;
    let started = performance.now();
    const tick = window.setInterval(() => setElapsed(Math.floor((performance.now() - started) / 1000)), 1000);
    async function checkSetup() {
      try {
        const res = await fetch('/api/player-setup', { cache: 'no-store', signal: controller.signal });
        const status = res.ok ? await res.json() : null;
        if (controller.signal.aborted) return;
        if (Number.isFinite(status?.seconds)) started = Math.min(started, performance.now() - status.seconds * 1000);
        setSetup(status?.step >= 1 && status.step <= 4 ? status : null);
      } catch {
        // Setup feedback must not interrupt gameplay on an older or offline host.
        if (controller.signal.aborted) return;
        setSetup(null);
      }
      timer = window.setTimeout(checkSetup, 1000);
    }
    timer = window.setTimeout(checkSetup, 1100);
    return () => {
      controller.abort();
      window.clearInterval(tick);
      window.clearTimeout(timer);
    };
  }, [waitingForRuntime, playerSrc]);
  const installing = waitingForRuntime && setup;
  const setupLabel = installing && ['Preparing player files', 'Downloading player assets', 'Installing emulator files', 'Finishing setup'][installing.step - 1];
  const [mouseCapturePreferred, setMouseCapturePreferred] = useState(() => {
    try {
      const initialSystemId = canonicalSystemId(String(routeSystemId || '').toLowerCase());
      return localStorage.getItem(`${MOUSE_CAPTURE_STORAGE_PREFIX}${initialSystemId}`) !== 'disabled';
    } catch {
      return true;
    }
  });
  const [pc88DirectionMode, setPc88DirectionMode] = useState<Pc88DirectionMode>(() => {
    try {
      return localStorage.getItem(PC88_DIRECTION_MODE_STORAGE_KEY) === 'numpad' ? 'numpad' : 'arrows';
    } catch {
      return 'arrows';
    }
  });
  const [c64Joyport, setC64Joyport] = useState<ViceJoyport>(() => {
    try {
      return localStorage.getItem(C64_JOYPORT_STORAGE_KEY) === '1' ? '1' : '2';
    } catch {
      return '2';
    }
  });
  const [plus4Joyport, setPlus4Joyport] = useState<ViceJoyport>(() => {
    try {
      return localStorage.getItem(PLUS4_JOYPORT_STORAGE_KEY) === '2' ? '2' : '1';
    } catch {
      return '1';
    }
  });
  const [viceFastLoadEnabled, setViceFastLoadEnabled] = useState(() => {
    try {
      const initialSystemId = canonicalSystemId(String(routeSystemId || '').toLowerCase());
      const explicitValue = new URLSearchParams(window.location.search).get('viceFastLoad');
      if (explicitValue === '0') return false;
      if (explicitValue === '1') return true;
      return localStorage.getItem(`${VICE_FAST_LOAD_STORAGE_PREFIX}${initialSystemId}`) !== 'disabled';
    } catch {
      return true;
    }
  });
  const [scummVMSaveSyncState, setScummVMSaveSyncState] = useState<ScummVMSaveSyncState>({
    status: 'idle',
    message: 'Native save sync is preparing.',
  });
  const [dosBootMediaOptions, setDosBootMediaOptions] = useState<Array<{ path: string; label: string }>>([]);
  const [dosOpticalStartupStyle, setDosOpticalStartupStyle] = useState("auto");
  const [dosOpticalSwitchMode, setDosOpticalSwitchMode] = useState("restart_required");
  const [dosRuntimeDisc, setDosRuntimeDisc] = useState("");
  const [dosSelectedBootMedia, setDosSelectedBootMedia] = useState("");
  const [dosPendingBootMedia, setDosPendingBootMedia] = useState("");
  const [dosRestartPromptVisible, setDosRestartPromptVisible] = useState(false);
  const [dosSwapBusy, setDosSwapBusy] = useState(false);
  const [dosSwapError, setDosSwapError] = useState<string | null>(null);
  const [odyssey2ControlSide, setOdyssey2ControlSide] = useState<'left' | 'right' | 'both'>(() => {
    try {
      const raw = localStorage.getItem(ODYSSEY2_CONTROL_SIDE_KEY);
      return raw === 'left' || raw === 'right' || raw === 'both' ? raw : 'left';
    } catch {
      return 'left';
    }
  });
  const [keyboardMode, setKeyboardMode] = useState<KeyboardMode>(() => {
    try {
      const explicitMode = resolveKeyboardModeFromSearch(window.location.search);
      if (explicitMode) return explicitMode;
      const initialSystemId = canonicalSystemId(String(routeSystemId || '').toLowerCase());
      const embedded = new URLSearchParams(window.location.search).get('embeddedClient') || '';
      const fallbackMode = defaultPlayerInputMode(embedded, initialSystemId);
      return resolveKeyboardMode(localStorage.getItem(`${KEYBOARD_MODE_STORAGE_PREFIX}${initialSystemId}`)) || fallbackMode;
    } catch {
      const initialSystemId = canonicalSystemId(String(routeSystemId || '').toLowerCase());
      return initialSystemId === 'c64' || initialSystemId === 'plus4' ? 'retropad' : 'raw';
    }
  });
  const [quake2Aspect, setQuake2Aspect] = useState<Quake2Aspect>(() => {
    try {
      const searchValue = new URLSearchParams(window.location.search).get('quake2Aspect');
      return resolveQuake2Aspect(searchValue || localStorage.getItem(QUAKE2_ASPECT_STORAGE_KEY));
    } catch {
      return '4:3';
    }
  });
  const menuShortcutLatched = useRef(false);
  const menuNavLatched = useRef('');
  const menuConfirmReleased = useRef(false);
  const menuBackReleased = useRef(false);
  const menuPausedEmulatorRef = useRef<{
    paused: boolean;
    pause: (silent: boolean) => void;
    play: (silent: boolean) => void;
  } | null>(null);
  const nativeAppLaunchRef = useRef({
    pending: false,
    sawHidden: false,
  });
  const embeddedClient = new URLSearchParams(location.search).get('embeddedClient') || '';
  const returningToFavorites = new URLSearchParams(location.search).get('returnTo') === 'favorites';
  const clientPerformanceProfile = getClientPerformanceProfile();
  const clientRuntimeFamily = getClientRuntimeProfile().family;
  const [cdiStick, setCdiStick] = useState(readCdiStick);
  const webCdi = systemId === 'cdi' && clientRuntimeFamily === 'web' && !embeddedClient;
  useEffect(() => {
    if (!webCdi || loading || error || !playerSrc || controlsOpen || playerMenuOpen || nativeMappingOpen) return;
    const frame = (containerRef.current as unknown as HTMLIFrameElement | null)?.contentWindow;
    if (frame) return attachCdiPointer(frame, cdiStick);
  }, [webCdi, loading, error, playerSrc, controlsOpen, playerMenuOpen, nativeMappingOpen, cdiStick]);
  const desktopNativeClient = clientRuntimeFamily === 'desktop-windows'
    || clientRuntimeFamily === 'desktop-macos';
  const enhancedFireTvClient = clientPerformanceProfile === 'enhanced-fire-tv';
  const webosTvClient = clientPerformanceProfile === 'webos-tv';
  const iosNativeClient = clientPerformanceProfile === 'ios-native';
  const hideHostExitChrome = embeddedClient === 'ios'
    || (embeddedClient === 'android' && !enhancedFireTvClient);
  const isKeyboardToggleSystem = supportsPlayerInputMode(systemId);
  const mouseCaptureEnabled = isKeyboardToggleSystem && keyboardMode === 'raw' && mouseCapturePreferred;
  const hidePlayerChrome = pointerCaptured || (isFullscreen && systemId !== 'scummvm') || hideHostExitChrome;
  const playerMenuTheme = PORTAL_THEMES.find((theme) => theme.id === readStoredPortalTheme()) || PORTAL_THEMES[0];
  const playerMenuVars = {
    '--menu-base': playerMenuTheme.colors[0],
    '--menu-accent': playerMenuTheme.colors[1],
  } as CSSProperties;
  const hideExitChrome = hideHostExitChrome
    || (!webosTvClient && (pointerCaptured || isFullscreen));
  const requiresManualKeyboardFocus = RAW_KEYBOARD_FOCUS_SENSITIVE_SYSTEMS.has(systemId) && keyboardMode === 'raw';
  const RAW_KEYBOARD_FORWARD_SYSTEMS = new Set([
    'amstradcpc',
    'c64',
    'c128',
    'dreamcast',
    'msx',
    'msx2',
    'n64',
    'p2000',
    'pc88',
    'pet',
    'plus4',
    'quake',
    'quake2',
    'scummvm',
    'segaSaturn',
    'vic20',
    'x1',
    'zx81',
    'zxspectrum',
  ]);
  const cdiExitPending = useRef(false);
  const exitGame = useCallback(async () => {
    const returnGame = exitGameKeyRef.current;
    if (systemId === 'cdi') {
      const frame = containerRef.current as unknown as HTMLIFrameElement | null;
      const sync = (frame?.contentWindow as (Window & {
        EmuHubSaveSync?: { flushCdi?: () => Promise<boolean> };
      }) | null)?.EmuHubSaveSync;
      if (sync?.flushCdi) {
        if (cdiExitPending.current) return;
        cdiExitPending.current = true;
        try {
          const synced = await sync.flushCdi().catch(() => false);
          if (!frame?.isConnected || frame !== (containerRef.current as unknown)) return;
          if (!synced && !window.confirm('Cloud save not confirmed. Exit anyway? Cancel to stay in the game.')) return;
        } finally {
          cdiExitPending.current = false;
        }
      }
    }
    const gameplayExitPath = returningToFavorites
      ? '/favorites'
      : `/system/${systemId}${returnGame ? `?returnGame=${encodeURIComponent(returnGame)}` : ''}`;
    if (enhancedFireTvClient) {
      const nativeBridge = (window as Window & {
        EmuHubTV?: { exitGameplay?: (destination: string) => void };
      }).EmuHubTV;
      if (typeof nativeBridge?.exitGameplay === 'function') {
        nativeBridge.exitGameplay(gameplayExitPath);
        return;
      }
      window.location.assign(gameplayExitPath);
      return;
    }
    if (systemId === 'wolf3d') {
      window.location.assign(gameplayExitPath);
      return;
    }
    navigate(gameplayExitPath);
  }, [enhancedFireTvClient, navigate, returningToFavorites, systemId]);

  useEffect(() => {
    if (!webosTvClient) return;

    const handleNativeVisibilityChange = () => {
      const launchState = nativeAppLaunchRef.current;
      if (!launchState.pending) return;
      if (document.visibilityState === 'hidden') {
        launchState.sawHidden = true;
        return;
      }
      if (!launchState.sawHidden) return;

      launchState.pending = false;
      launchState.sawHidden = false;
      const nativeBridge = (window as Window & {
        EmuHubWebOSNativeBridge?: WebOsNativeBridge;
      }).EmuHubWebOSNativeBridge;
      void nativeBridge?.cleanupNativeRuntime?.().catch(() => undefined);
      exitGame();
    };

    document.addEventListener('visibilitychange', handleNativeVisibilityChange);
    return () => {
      document.removeEventListener('visibilitychange', handleNativeVisibilityChange);
      nativeAppLaunchRef.current.pending = false;
      nativeAppLaunchRef.current.sawHidden = false;
    };
  }, [exitGame, webosTvClient]);

  const getLoaderRevealDelayMs = useCallback(() => {
    if (systemId === 'dos') {
      return shouldUseExtendedDosLoaderReveal(gameId) ? 2200 : 900;
    }
    if (systemId === 'scummvm') return 300;
    return 150;
  }, [gameId, systemId]);

  const revealPlayerSurface = useCallback((delayMs = 0) => {
    if (loadingRevealTimerRef.current) {
      window.clearTimeout(loadingRevealTimerRef.current);
      loadingRevealTimerRef.current = null;
    }
    setLoadingProgress({
      percent: 100,
      message: 'Starting game…',
    });
    const finishReveal = () => {
      setPlayerRevealed(true);
      setLoading(false);
      loadingRevealTimerRef.current = null;
    };
    if (delayMs <= 0) {
      finishReveal();
      return;
    }
    loadingRevealTimerRef.current = window.setTimeout(finishReveal, delayMs);
  }, []);

  const updateDosBootMedia = useCallback((value: string) => {
    const nextParams = new URLSearchParams(currentSearch);
    const normalizedValue = normalizeDosBootMediaValue(value);
    if (normalizedValue) nextParams.set('dosBootMedia', normalizedValue);
    else nextParams.delete('dosBootMedia');
    const nextSearch = nextParams.toString();
    navigate(
      {
        pathname: location.pathname,
        search: nextSearch ? `?${nextSearch}` : '',
      },
      { replace: true },
    );
  }, [currentSearch, location.pathname, navigate]);

  const persistDosBootMediaWithoutReload = useCallback((value: string) => {
    const nextParams = new URLSearchParams(window.location.search);
    const normalizedValue = normalizeDosBootMediaValue(value);
    const normalizedSwitchMode = String(dosOpticalSwitchMode || '').trim().toLowerCase();
    const normalizedStartupStyle = String(dosOpticalStartupStyle || '').trim().toLowerCase();
    const shouldPersistColdBootDisc = !(
      normalizedSwitchMode === 'live_swap'
      && normalizedStartupStyle === 'startup_mount_set'
    );
    if (shouldPersistColdBootDisc && normalizedValue) nextParams.set('dosBootMedia', normalizedValue);
    else nextParams.delete('dosBootMedia');
    const nextSearch = nextParams.toString();
    navigate(
      {
        pathname: location.pathname,
        search: nextSearch ? `?${nextSearch}` : '',
      },
      { replace: true },
    );
    setDosSelectedBootMedia(shouldPersistColdBootDisc ? normalizedValue : '');
  }, [dosOpticalStartupStyle, dosOpticalSwitchMode, location.pathname, navigate]);

  const clearDosBootPauseTimer = useCallback(() => {
    dosBootPauseTokenRef.current += 1;
    if (dosBootPauseTimerRef.current) {
      window.clearTimeout(dosBootPauseTimerRef.current);
      dosBootPauseTimerRef.current = null;
    }
  }, []);

  const withDosIframeEmulator = useCallback((callback: (emulator: {
    pause?: (dontUpdate?: boolean) => void;
    play?: (dontUpdate?: boolean) => void;
  }) => void) => {
    const iframe = containerRef.current as unknown as HTMLIFrameElement | null;
    const emulator = (iframe?.contentWindow as (Window & {
      EJS_emulator?: {
        pause?: (dontUpdate?: boolean) => void;
        play?: (dontUpdate?: boolean) => void;
      };
    }) | null)?.EJS_emulator;
    if (!emulator) return false;
    callback(emulator);
    return true;
  }, []);

  const requestDosDiscPrepare = useCallback((value: string, options: { deferRuntimeSelection?: boolean } = {}) => {
    const normalizedValue = normalizeDosBootMediaValue(value);
    if (!normalizedValue || systemId !== "dos" || !launchId) return;
    const iframe = containerRef.current as unknown as HTMLIFrameElement | null;
    const targetWindow = iframe?.contentWindow;
    if (!targetWindow) return;
    setDosSwapBusy(true);
    setDosSwapError(null);
    targetWindow.postMessage({
      source: "emuhub-host",
      type: "dos-prepare-disc",
      systemId,
      launchId,
      bootMedia: normalizedValue,
      deferRuntimeSelection: !!options.deferRuntimeSelection,
    }, window.location.origin);
  }, [launchId, systemId]);
  const requestDosDiscSwap = useCallback((value: string) => {
    const normalizedValue = normalizeDosBootMediaValue(value);
    if (!normalizedValue || systemId !== "dos" || !launchId) return;
    const iframe = containerRef.current as unknown as HTMLIFrameElement | null;
    const targetWindow = iframe?.contentWindow;
    if (!targetWindow) return;
    setDosSwapBusy(true);
    setDosSwapError(null);
    targetWindow.postMessage({
      source: "emuhub-host",
      type: "dos-swap-disc",
      systemId,
      launchId,
      bootMedia: normalizedValue,
    }, window.location.origin);
  }, [launchId, systemId]);
  const requestDosCoreRestart = useCallback((value: string) => {
    const normalizedValue = normalizeDosBootMediaValue(value);
    if (!normalizedValue || systemId !== "dos" || !launchId) return;
    const iframe = containerRef.current as unknown as HTMLIFrameElement | null;
    const targetWindow = iframe?.contentWindow;
    if (!targetWindow) return;
    setDosSwapBusy(true);
    setDosSwapError(null);
    targetWindow.postMessage({
      source: "emuhub-host",
      type: "dos-restart-core",
      systemId,
      launchId,
      bootMedia: normalizedValue,
    }, window.location.origin);
  }, [launchId, systemId]);
  const relaunchDosIframeForBootMedia = useCallback((value: string) => {
    const normalizedValue = normalizeDosBootMediaValue(value);
    if (!normalizedValue || systemId !== "dos" || !playerSrc) return;
    const iframe = containerRef.current as unknown as HTMLIFrameElement | null;
    iframe?.blur?.();
    setDosSwapBusy(true);
    setDosSwapError(null);
    const nextLaunchId = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    setLaunchId(nextLaunchId);
    const nextUrl = new URL(playerSrc, window.location.origin);
    nextUrl.searchParams.set("launchId", nextLaunchId);
    nextUrl.searchParams.delete("dosBootMedia");
    nextUrl.searchParams.append("dosBootMedia", normalizedValue);
    setLoading(true);
    setLoadingProgress({
      percent: 8,
      message: "Restarting DOS core…",
    });
    setPlayerSrc(`${nextUrl.pathname}?${nextUrl.searchParams.toString()}`);
  }, [playerSrc, systemId]);
  const shouldTreatDosBootMediaAsColdBootState = !(
    String(dosOpticalSwitchMode || '').trim().toLowerCase() === 'live_swap'
    && String(dosOpticalStartupStyle || '').trim().toLowerCase() === 'startup_mount_set'
  );
  const selectedStartupDosBootMedia = normalizeDosBootMediaValue(
    dosSelectedBootMedia
      || (shouldTreatDosBootMediaAsColdBootState ? new URLSearchParams(currentSearch).get("dosBootMedia") : "")
      || "",
  );
  const selectedDosDiscValue = normalizeDosBootMediaValue(dosPendingBootMedia || "")
    || selectedStartupDosBootMedia
    || normalizeDosBootMediaValue(dosRuntimeDisc || "")
    || dosBootMediaOptions[0]?.path
    || "";
  const normalizedDosSwitchMode = String(dosOpticalSwitchMode || "").trim().toLowerCase();
  const normalizedDosStartupStyle = String(dosOpticalStartupStyle || "").trim().toLowerCase();
  const shouldUseDosRuntimeSwap = normalizedDosSwitchMode === "live_swap";
  const shouldUseDosFastCoreRestart = normalizedDosStartupStyle === "startup_mount_set";
  const currentDosDiscLabel = (() => {
    const match = dosBootMediaOptions.find((option) => normalizeDosBootMediaValue(option.path) === selectedDosDiscValue);
    return match?.label || "Current Disc";
  })();
  const handleDosDiscSelection = useCallback((value: string) => {
    const normalizedValue = normalizeDosBootMediaValue(value);
    if (!normalizedValue) return;
    if (normalizedValue === selectedDosDiscValue && !dosRestartPromptVisible) return;
    setDosSwapError(null);
    setDosPendingBootMedia(normalizedValue);
    setDosRestartPromptVisible(true);
  }, [dosRestartPromptVisible, selectedDosDiscValue]);

  const confirmDosDiscSelection = useCallback((restartNow: boolean) => {
    const normalizedValue = normalizeDosBootMediaValue(dosPendingBootMedia || selectedDosDiscValue);
    if (!normalizedValue) {
      setDosRestartPromptVisible(false);
      return;
    }
    setDosSwapError(null);
    persistDosBootMediaWithoutReload(normalizedValue);
    setDosPendingBootMedia("");
    setDosRestartPromptVisible(false);
    if (restartNow) {
      if (shouldUseDosFastCoreRestart) {
        requestDosCoreRestart(normalizedValue);
      } else if (shouldUseDosRuntimeSwap) {
        requestDosDiscSwap(normalizedValue);
      } else {
        relaunchDosIframeForBootMedia(normalizedValue);
      }
      return;
    }
    if (shouldUseDosRuntimeSwap) {
      requestDosDiscSwap(normalizedValue);
      return;
    }
    requestDosDiscPrepare(normalizedValue, { deferRuntimeSelection: true });
  }, [
    dosPendingBootMedia,
    persistDosBootMediaWithoutReload,
    requestDosDiscPrepare,
    requestDosCoreRestart,
    requestDosDiscSwap,
    relaunchDosIframeForBootMedia,
    selectedDosDiscValue,
    shouldUseDosFastCoreRestart,
    shouldUseDosRuntimeSwap,
  ]);

  useEffect(() => {
    if (systemId !== 'msx' && systemId !== 'msx2') return;
    sanitizeMsxCoreSettingsStorage('bluemsx', 'crt-easymode.glslp', keyboardMode);
    sanitizeMsxCoreSettingsStorage('fmsx', 'crt-easymode.glslp', keyboardMode);
  }, [systemId, gameId, keyboardMode]);

  const focusPlayerFrame = useCallback(() => {
    const iframe = containerRef.current as unknown as HTMLIFrameElement | null;
    if (!iframe) return;
    iframe.focus();
    iframe.contentWindow?.focus();
  }, []);

  const resumePlayer = useCallback(() => {
    setPlayerMenuExitConfirm(false);
    setPlayerMenuOpen(false);
    window.setTimeout(focusPlayerFrame, 0);
  }, [focusPlayerFrame]);

  const toggleGameFullscreen = useCallback(() => {
    if (clientRuntimeFamily === 'desktop-windows') {
      void toggleDesktopFullscreen().catch((error) => console.warn('[EmuHub Player] Desktop fullscreen failed:', error));
      return;
    }
    if (document.fullscreenElement) void document.exitFullscreen();
    else void document.documentElement.requestFullscreen();
  }, [clientRuntimeFamily]);

  const activateMenuChoice = useCallback((selection: number) => {
    if (playerMenuExitConfirm) {
      if (selection === 1) exitGame();
      else resumePlayer();
      return;
    }
    if (selection === 0) resumePlayer();
    else if (selection === 1) {
      setMenuControlsOpen(true);
      setControlsOpen(true);
      setPlayerMenuOpen(false);
    } else if (selection === 2) {
      toggleGameFullscreen();
      resumePlayer();
    } else {
      setMenuSelection(0);
      setPlayerMenuExitConfirm(true);
    }
  }, [exitGame, playerMenuExitConfirm, resumePlayer, toggleGameFullscreen]);

  const sendScummVMPlayerCommand = useCallback((command: ScummVMPlayerCommand, payload: Record<string, unknown> = {}) => {
    if (systemId !== 'scummvm') return false;
    if (command === 'fullscreen') {
      toggleGameFullscreen();
      return true;
    }
    const iframe = containerRef.current as unknown as HTMLIFrameElement | null;
    const targetWindow = iframe?.contentWindow;
    if (command === 'global-menu' || command === 'game-menu') focusPlayerFrame();
    if (!targetWindow) return false;
    targetWindow.postMessage({
      source: 'emuhub-host',
      type: 'scummvm-command',
      systemId,
      launchId,
      command,
      ...payload,
    }, window.location.origin);
    return true;
  }, [focusPlayerFrame, launchId, systemId, toggleGameFullscreen]);

  const isPlayerFrameReady = useCallback(() => {
    const iframe = containerRef.current as unknown as HTMLIFrameElement | null;
    if (!iframe) return false;
    try {
      const doc = iframe.contentDocument;
      const childWindow = iframe.contentWindow as (Window & {
        __emuhubGameStarted?: boolean;
        EJS_emulator?: { started?: boolean };
      }) | null;
      if (!doc || !childWindow?.__emuhubGameStarted) return false;
      const status = doc.getElementById('status');
      if (status?.isConnected) {
        const style = childWindow.getComputedStyle(status);
        const rect = status.getBoundingClientRect();
        const statusVisible = !status.hidden
          && status.getAttribute('aria-hidden') !== 'true'
          && style.display !== 'none'
          && style.visibility !== 'hidden'
          && Number(style.opacity || '1') > 0
          && rect.width > 0
          && rect.height > 0;
        if (statusVisible) return false;
      }
      const runtimeVisual = systemId === 'fds'
        ? Array.from(doc.querySelectorAll<HTMLElement>('canvas, video')).find((candidate) => {
          const candidateRect = candidate.getBoundingClientRect();
          return candidateRect.width >= 64 && candidateRect.height >= 64;
        }) || null
        : doc.querySelector('canvas, video') as HTMLElement | null;
      if (!runtimeVisual) return false;
      const rect = runtimeVisual.getBoundingClientRect();
      if (rect.width < 64 || rect.height < 64) return false;
      if (runtimeVisual instanceof iframe.contentWindow!.HTMLVideoElement) {
        return runtimeVisual.readyState >= 2;
      }
      if (runtimeVisual instanceof iframe.contentWindow!.HTMLCanvasElement) {
        const webOsThreadedReadinessSystems = new Set(['nes', 'pce', 'gb', 'gbc']);
        if (webosTvClient && webOsThreadedReadinessSystems.has(systemId)) {
          return childWindow.EJS_emulator?.started === true;
        }
        // Mupen renders through WebGL without preserving a readable backbuffer,
        // so a 2D luma copy can stay black after gameplay has started. Require
        // both the child start event above and EmulatorJS's core-start marker.
        if (systemId === 'n64') return childWindow.EJS_emulator?.started === true;
        // These machine-owned WebGL lanes can hold a black frame during media
        // handoff, and their child player already requires a stable, started
        // canvas. A second luma readback can strand the outer loader at 98%.
        if (systemId === '3do' || systemId === 'pc88' || systemId === 'segaCD' || systemId === 'segaSaturn') return true;
        try {
          const sampleCanvas = doc.createElement('canvas');
          sampleCanvas.width = 32;
          sampleCanvas.height = 18;
          const context = sampleCanvas.getContext('2d', { willReadFrequently: true });
          if (!context) return true;
          context.drawImage(runtimeVisual, 0, 0, sampleCanvas.width, sampleCanvas.height);
          const pixels = context.getImageData(0, 0, sampleCanvas.width, sampleCanvas.height).data;
          let paintedPixels = 0;
          const paintedPixelFloor = systemId === 'cdi' ? 96 : 24;
          for (let index = 0; index < pixels.length; index += 4) {
            if (
              pixels[index + 3] > 16
              && (pixels[index] + pixels[index + 1] + pixels[index + 2]) > paintedPixelFloor
            ) {
              paintedPixels += 1;
              if (paintedPixels >= 2) return true;
            }
          }
          return false;
        } catch {
          return true;
        }
      }
      return true;
    } catch {
      return false;
    }
  }, [systemId, webosTvClient]);

  useEffect(() => {
    const hostWindow = window as Window & {
      __EMUHUB_REMOTE_BRIDGE__?: {
        sendInput: (payload: Record<string, unknown>) => boolean;
        focusPlayer: () => boolean;
        getState: () => Record<string, unknown>;
      };
    };
    const directSystems = new Set(['dos', 'msx', 'msx2', 'quake', 'wolf3d', 'x1']);
    const keymapForSystem = (control: string) => {
      const directMap: Record<string, { code: string; key: string }> = {
        up: { code: 'ArrowUp', key: 'ArrowUp' },
        down: { code: 'ArrowDown', key: 'ArrowDown' },
        left: { code: 'ArrowLeft', key: 'ArrowLeft' },
        right: { code: 'ArrowRight', key: 'ArrowRight' },
        primary: { code: 'ControlLeft', key: 'Control' },
        secondary: { code: 'Space', key: ' ' },
        start: { code: 'Enter', key: 'Enter' },
        select: { code: 'ShiftRight', key: 'Shift' },
      };
      const retropadMap: Record<string, { code: string; key: string }> = {
        up: { code: 'ArrowUp', key: 'ArrowUp' },
        down: { code: 'ArrowDown', key: 'ArrowDown' },
        left: { code: 'ArrowLeft', key: 'ArrowLeft' },
        right: { code: 'ArrowRight', key: 'ArrowRight' },
        a: { code: 'KeyX', key: 'x' },
        b: { code: 'KeyZ', key: 'z' },
        x: { code: 'KeyA', key: 'a' },
        y: { code: 'KeyS', key: 's' },
        l1: { code: 'KeyQ', key: 'q' },
        r1: { code: 'KeyW', key: 'w' },
        start: { code: 'Enter', key: 'Enter' },
        select: { code: 'ShiftRight', key: 'Shift' },
        primary: { code: 'KeyX', key: 'x' },
        secondary: { code: 'KeyZ', key: 'z' },
      };
      return (directSystems.has(systemId) ? directMap : retropadMap)[control];
    };
    hostWindow.__EMUHUB_REMOTE_BRIDGE__ = {
      sendInput: (payload) => {
        const iframe = containerRef.current as unknown as HTMLIFrameElement | null;
        const targetWindow = iframe?.contentWindow;
        if (!targetWindow) return false;
        const remoteInputTarget = targetWindow as Window & {
          __emuhubRemoteInput?: { send?: (nextPayload: Record<string, unknown>) => boolean };
          KeyboardEvent?: typeof KeyboardEvent;
        };
        if (typeof remoteInputTarget.__emuhubRemoteInput?.send === 'function') {
          return remoteInputTarget.__emuhubRemoteInput.send(payload);
        }
        const control = String(payload?.control || payload?.button || '').trim().toLowerCase();
        const action = String(payload?.action || payload?.state || '').trim().toLowerCase();
        const binding = keymapForSystem(control);
        if (directSystems.has(systemId) && binding && typeof remoteInputTarget.KeyboardEvent === 'function') {
          const event = new remoteInputTarget.KeyboardEvent(
            action === 'release' || action === 'up' || action === 'keyup' ? 'keyup' : 'keydown',
            {
              key: binding.key,
              code: binding.code,
              bubbles: true,
              cancelable: true,
            },
          );
          targetWindow.dispatchEvent(event);
          targetWindow.document?.dispatchEvent?.(event);
          return true;
        }
        targetWindow.postMessage({
          source: 'emuhub-host',
          type: 'remote-input',
          payload,
        }, window.location.origin);
        return true;
      },
      focusPlayer: () => {
        focusPlayerFrame();
        return true;
      },
      getState: () => ({
        systemId,
        gameId,
        launchId,
        loading,
        playerSrc,
      }),
    };
    return () => {
      delete hostWindow.__EMUHUB_REMOTE_BRIDGE__;
    };
  }, [focusPlayerFrame, gameId, launchId, loading, playerSrc, systemId]);

  // Poll the host while an iframe owns focus. The same press that opens the
  // menu cannot immediately close it; opening a menu never exits gameplay.
  useEffect(() => {
    let frame = 0;
    const poll = () => {
      let pressed = false;
      try {
        pressed = isAnyGamepadMenuShortcutPressed(navigator.getGamepads?.());
      } catch (_error) {
        pressed = false;
      }
      if (pressed && !menuShortcutLatched.current && !controlsOpen) {
        menuShortcutLatched.current = true;
        setPlayerMenuExitConfirm(false);
        setMenuSelection(0);
        setPlayerMenuOpen((open) => !open);
      }
      if (!pressed) menuShortcutLatched.current = false;
      frame = window.requestAnimationFrame(poll);
    };
    frame = window.requestAnimationFrame(poll);
    return () => {
      window.cancelAnimationFrame(frame);
      menuShortcutLatched.current = false;
    };
  }, [controlsOpen]);

  useEffect(() => {
    if (!playerMenuOpen) return;
    const timer = window.setTimeout(() => document.querySelector<HTMLElement>('.emuhub-player-menu-panel')?.focus(), 0);
    return () => window.clearTimeout(timer);
  }, [playerMenuOpen]);

  useEffect(() => {
    const iframe = containerRef.current as unknown as HTMLIFrameElement | null;
    const emulator = (iframe?.contentWindow as (Window & {
      EJS_emulator?: { paused: boolean; pause: (silent: boolean) => void; play: (silent: boolean) => void };
    }) | null)?.EJS_emulator;
    if (playerMenuOpen || controlsOpen || nativeMappingOpen) {
      if (emulator && typeof emulator.pause === 'function' && !emulator.paused && !menuPausedEmulatorRef.current) {
        emulator.pause(true);
        menuPausedEmulatorRef.current = emulator;
      }
    } else if (menuPausedEmulatorRef.current) {
      const pausedByMenu = menuPausedEmulatorRef.current;
      menuPausedEmulatorRef.current = null;
      if (pausedByMenu.paused && typeof pausedByMenu.play === 'function') pausedByMenu.play(true);
    }
  }, [playerMenuOpen, controlsOpen, nativeMappingOpen, playerSrc]);

  useEffect(() => {
    if (!playerSrc) return;
    const compactWindowsMapping = getClientRuntimeProfile().family === 'desktop-windows';
    let selectedRow: HTMLElement | null = null;
    let previousAction = '';
    let nextRepeatAt = 0;
    let confirmReleased = false;
    let backReleased = false;
    let lastMenu: HTMLElement | null = null;
    const clearSelection = () => {
      selectedRow?.removeAttribute('data-emuhub-gamepad-focus');
      selectedRow = null;
    };
    const poll = () => {
      const iframe = containerRef.current as unknown as HTMLIFrameElement | null;
      const frameWindow = iframe?.contentWindow as (Window & {
        EJS_emulator?: { controlMenu?: HTMLElement };
        MouseEvent: typeof MouseEvent;
      }) | null;
      let menu: HTMLElement | null = null;
      try {
        const candidate = frameWindow?.EJS_emulator?.controlMenu;
        if (candidate?.isConnected && candidate.getClientRects().length) menu = candidate;
      } catch (_error) {}
      setNativeMappingOpen((open) => open === Boolean(menu) ? open : Boolean(menu));
      if (!menu || !frameWindow) {
        clearSelection();
        previousAction = '';
        lastMenu = null;
        return;
      }
      if (lastMenu !== menu) {
        clearSelection();
        previousAction = '';
        lastMenu = menu;
      }
      if (compactWindowsMapping) menu.classList.add('emuhub-windows-control-mapping');
      if (compactWindowsMapping) {
        const body = menu.querySelector('.ejs_control_body');
        const holder = Array.from(body?.children || []).find((child) => child.querySelector('.ejs_control_bar'));
        for (const group of Array.from(holder?.children || []) as HTMLElement[]) {
          group.dataset.emuhubPlayerHidden = group.hasAttribute('hidden') ? 'true' : 'false';
        }
      }
      if (!menu.querySelector('#emuhub-native-gamepad-style')) {
        const style = frameWindow.document.createElement('style');
        style.id = 'emuhub-native-gamepad-style';
        style.textContent = `
          .ejs_control_bar[data-emuhub-gamepad-focus="true"] { outline: 2px solid #67e8f9; outline-offset: 2px; background: rgba(34,211,238,.12); }
          .emuhub-windows-control-mapping { box-sizing: border-box; position: fixed !important; left: 50% !important; top: 50% !important; transform: translate(-50%, -50%) !important; width: min(1040px, calc(100vw - 32px)) !important; max-width: calc(100vw - 32px) !important; max-height: calc(100vh - 32px); overflow: hidden; }
          .emuhub-windows-control-mapping .ejs_control_body { box-sizing: border-box; max-height: calc(100vh - 176px); overflow-y: auto; overscroll-behavior: contain; padding: 8px 12px; }
          .emuhub-windows-control-mapping .ejs_control_body > div > div { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 4px 12px; }
          .emuhub-windows-control-mapping .ejs_control_body > div > div[data-emuhub-player-hidden="false"] { display: grid; }
          .emuhub-windows-control-mapping .ejs_control_body > div > div[data-emuhub-player-hidden="true"] { display: none !important; }
          .emuhub-windows-control-mapping .ejs_control_body > div > div > div:first-child { grid-column: 1 / -1; }
          .emuhub-windows-control-mapping .ejs_control_bar { box-sizing: border-box; margin-bottom: 0 !important; min-width: 0; min-height: 30px; padding: 2px 4px; border-radius: 5px; }
          .emuhub-windows-control-mapping .ejs_control_bar[data-emuhub-gamepad-focus="true"] { outline-offset: -2px; box-shadow: inset 0 0 0 2px #67e8f9; }
          .emuhub-windows-control-mapping .ejs_control_bar input { height: 24px !important; }
          .emuhub-windows-control-mapping .ejs_control_bar label { white-space: nowrap; }
          .emuhub-windows-control-mapping .emuhub-native-gamepad-hint { margin: 4px 0 !important; padding: 5px 8px !important; }
          @media (max-width: 700px) {
            .emuhub-windows-control-mapping .ejs_control_body > div > div { grid-template-columns: minmax(0, 1fr); }
          }
        `;
        menu.appendChild(style);
        const hint = frameWindow.document.createElement('div');
        hint.className = 'emuhub-native-gamepad-hint';
        hint.textContent = 'D-pad: move between controls · B: remap · L1/R1: switch Player 1–4 tabs · A: close';
        Object.assign(hint.style, {
          margin: '0.5rem 0', padding: '0.5rem 0.75rem',
          border: '1px solid rgba(103,232,249,.35)', color: '#a5f3fc',
          background: 'rgba(6,24,37,.9)', fontSize: '12px',
        });
        menu.querySelector('.ejs_control_body')?.prepend(hint);
      }
      if (!selectedRow) {
        const firstRow = Array.from(menu.querySelectorAll<HTMLElement>('.ejs_control_bar'))
          .find((row) => row.getClientRects().length > 0);
        if (firstRow) {
          selectedRow = firstRow;
          selectedRow.setAttribute('data-emuhub-gamepad-focus', 'true');
        }
      }
      // Once a binding prompt is open, EmulatorJS owns the next pad press.
      const bindingPromptOpen = Array.from(menu.querySelectorAll<HTMLElement>('.ejs_popup_container'))
        .some((popup) => popup.getClientRects().length > 0 && frameWindow.getComputedStyle(popup).display !== 'none');
      if (bindingPromptOpen) {
        previousAction = '';
        return;
      }
      const state = readStandardGamepadState(navigator.getGamepads?.());
      if (!state.confirm) confirmReleased = true;
      if (!state.back) backReleased = true;
      const action = state.up ? 'up' : state.down ? 'down'
        : compactWindowsMapping && state.left ? 'left' : compactWindowsMapping && state.right ? 'right'
        : state.l1 ? 'previous-player' : state.r1 ? 'next-player'
          : state.confirm && confirmReleased ? 'confirm'
            : state.back && backReleased ? 'back' : '';
      if (!action) { previousAction = ''; return; }
      const now = performance.now();
      if (action === previousAction && (!['up', 'down', 'left', 'right'].includes(action) || now < nextRepeatAt)) return;
      previousAction = action;
      nextRepeatAt = now + 280;
      if (action === 'back') {
        menu.style.display = 'none';
        clearSelection();
        return;
      }
      if (action === 'previous-player' || action === 'next-player') {
        const tabs = Array.from(menu.querySelectorAll<HTMLElement>('.ejs_control_player_bar [role="tab"]'));
        const current = Math.max(0, tabs.findIndex((tab) => tab.getAttribute('aria-selected') === 'true'
          || tab.parentElement?.classList.contains('ejs_control_selected')));
        tabs[(current + (action === 'previous-player' ? tabs.length - 1 : 1)) % tabs.length]?.click();
        clearSelection();
        return;
      }
      const rows = Array.from(menu.querySelectorAll<HTMLElement>('.ejs_control_bar'))
        .filter((row) => row.getClientRects().length > 0);
      if (!rows.length) return;
      if (!selectedRow) {
        selectedRow = rows[0];
        selectedRow.setAttribute('data-emuhub-gamepad-focus', 'true');
      }
      const current = selectedRow && rows.includes(selectedRow) ? rows.indexOf(selectedRow) : -1;
      if (action === 'confirm') {
        const target = current < 0 ? rows[0] : rows[current];
        target.dispatchEvent(new frameWindow.MouseEvent('mousedown', { bubbles: true, cancelable: true }));
        return;
      }
      let index: number;
      if (current < 0) index = 0;
      else if (compactWindowsMapping && frameWindow.innerWidth > 700) {
        const column = current % 2;
        if (action === 'up') index = current >= 2 ? current - 2 : rows.length - 1 - ((rows.length - 1 - column) % 2);
        else if (action === 'down') index = current + 2 < rows.length ? current + 2 : column;
        else if (action === 'left') index = current % 2 === 1 ? current - 1 : current;
        else index = current % 2 === 0 && current + 1 < rows.length ? current + 1 : current;
      } else index = (current + (action === 'up' ? rows.length - 1 : 1)) % rows.length;
      clearSelection();
      selectedRow = rows[index];
      selectedRow.setAttribute('data-emuhub-gamepad-focus', 'true');
      selectedRow.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    };
    const timer = window.setInterval(poll, 32);
    return () => {
      window.clearInterval(timer);
      clearSelection();
      setNativeMappingOpen(false);
    };
  }, [playerSrc]);

  useEffect(() => {
    if (!playerMenuOpen) {
      menuNavLatched.current = '';
      menuConfirmReleased.current = false;
      menuBackReleased.current = false;
      return;
    }
    let frame = 0;
    const poll = () => {
      const state = readStandardGamepadState(navigator.getGamepads?.());
      const confirmPressed = state.confirm;
      const backPressed = state.back;
      if (!confirmPressed) menuConfirmReleased.current = true;
      if (!backPressed) menuBackReleased.current = true;
      const action = state.up ? 'up'
        : state.down ? 'down'
          : confirmPressed && menuConfirmReleased.current ? 'confirm'
            : backPressed && menuBackReleased.current ? 'back'
              : '';
      if (action && action !== menuNavLatched.current) {
        if (action === 'up' || action === 'down') {
          const count = playerMenuExitConfirm ? 2 : 4;
          setMenuSelection((current) => (current + (action === 'up' ? count - 1 : 1)) % count);
        } else if (action === 'back') {
          if (playerMenuExitConfirm) {
            setPlayerMenuExitConfirm(false);
            setMenuSelection(0);
          } else resumePlayer();
        } else {
          activateMenuChoice(menuSelection);
        }
      }
      menuNavLatched.current = action;
      frame = window.requestAnimationFrame(poll);
    };
    frame = window.requestAnimationFrame(poll);
    return () => window.cancelAnimationFrame(frame);
  }, [activateMenuChoice, menuSelection, playerMenuExitConfirm, playerMenuOpen, resumePlayer]);

  // Escape is a real key on computer systems and the browser-standard pointer
  // unlock gesture. Preserve it for the emulated machine; require the explicit
  // Shift+Escape host chord to leave a computer-class player.
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (playerMenuOpen) {
        if (!['Escape', 'ArrowUp', 'ArrowDown', 'Enter', ' '].includes(e.key)) return;
        e.preventDefault();
        e.stopPropagation();
        if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
          const count = playerMenuExitConfirm ? 2 : 4;
          setMenuSelection((current) => (current + (e.key === 'ArrowUp' ? count - 1 : 1)) % count);
        } else if (e.key === 'Escape') {
          if (playerMenuExitConfirm) { setPlayerMenuExitConfirm(false); setMenuSelection(0); }
          else resumePlayer();
        } else activateMenuChoice(menuSelection);
        return;
      }
      if (e.key !== 'Escape') return;
      if (isKeyboardToggleSystem && !e.shiftKey) return;
      e.preventDefault();
      e.stopPropagation();
      exitGame();
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [activateMenuChoice, exitGame, isKeyboardToggleSystem, menuSelection, playerMenuExitConfirm, playerMenuOpen, resumePlayer]);

  useEffect(() => {
    if (systemId !== 'pcecd') return;
    const editableTags = new Set(['INPUT', 'TEXTAREA', 'SELECT']);
    const isEditableTarget = (target: EventTarget | null) => {
      const el = target as HTMLElement | null;
      if (!el) return false;
      if (editableTags.has(el.tagName)) return true;
      return Boolean(el.isContentEditable || el.closest?.('[contenteditable="true"]'));
    };
    const keyCodeForEvent = (event: KeyboardEvent) => {
      if (event.code === 'Enter' || event.code === 'NumpadEnter' || event.key === 'Enter') return 13;
      if (event.code === 'ShiftLeft' || event.code === 'ShiftRight' || event.key === 'Shift') return 16;
      if (event.code === 'ArrowUp' || event.key === 'ArrowUp') return 38;
      if (event.code === 'ArrowDown' || event.key === 'ArrowDown') return 40;
      if (event.code === 'ArrowLeft' || event.key === 'ArrowLeft') return 37;
      if (event.code === 'ArrowRight' || event.key === 'ArrowRight') return 39;
      if (event.code === 'KeyX' || event.key === 'x' || event.key === 'X') return 88;
      if (event.code === 'KeyZ' || event.key === 'z' || event.key === 'Z') return 90;
      return 0;
    };
    const mirrorNativePcecdKey = (win: Window, event: KeyboardEvent) => {
      try {
        const init: KeyboardEventInit = {
          key: event.key,
          code: event.code,
          location: event.location,
          repeat: event.repeat,
          isComposing: event.isComposing,
          shiftKey: event.shiftKey,
          altKey: event.altKey,
          ctrlKey: event.ctrlKey,
          metaKey: event.metaKey,
          bubbles: true,
          cancelable: true,
          composed: true,
        };
        const WinKeyboardEvent = (win as unknown as { KeyboardEvent: typeof KeyboardEvent }).KeyboardEvent;
        const legacyCode = keyCodeForEvent(event);
        const buildForwardedEvent = () => {
          const forwarded = new WinKeyboardEvent(event.type, init);
          if (legacyCode > 0) {
            try {
              Object.defineProperty(forwarded, 'keyCode', { configurable: true, get: () => legacyCode });
              Object.defineProperty(forwarded, 'which', { configurable: true, get: () => legacyCode });
              Object.defineProperty(forwarded, 'charCode', { configurable: true, get: () => legacyCode });
            } catch (_error) {}
          }
          return forwarded;
        };
        try {
          win.focus?.();
          const canvas = win.document?.querySelector('canvas') as HTMLElement | null;
          canvas?.focus?.({ preventScroll: true });
          (win.document?.activeElement as HTMLElement | null)?.focus?.({ preventScroll: true });
        } catch (_error) {}
        const targets: EventTarget[] = [];
        targets.push(win);
        if (win.document) targets.push(win.document);
        if (win.document?.body) targets.push(win.document.body);
        const canvas = win.document?.querySelector('canvas') as HTMLElement | null;
        if (canvas && !targets.includes(canvas)) targets.push(canvas);
        const activeElement = win.document?.activeElement as HTMLElement | null;
        if (activeElement && !targets.includes(activeElement)) targets.push(activeElement);
        let consumed = false;
        for (const target of targets) {
          const forwarded = buildForwardedEvent();
          const handled = target.dispatchEvent(forwarded);
          if (!handled || forwarded.defaultPrevented) consumed = true;
        }
        return consumed;
      } catch (_error) {
        return false;
      }
    };
    const handlePcecdKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey) return;
      if (isEditableTarget(event.target)) return;
      const keyCode = keyCodeForEvent(event);
      if (!keyCode) return;
      const iframe = containerRef.current as HTMLIFrameElement | null;
      const win = iframe?.contentWindow as (Window & {
        __emuhubPcecdHandleKey?: (type: string, keyCode: number, repeat?: boolean) => boolean;
        __emuhubPcecdNativeKeyMirror?: boolean;
      }) | null;
      const threadedNativeMirror = !!win?.__emuhubPcecdNativeKeyMirror;
      const handled = !!win?.__emuhubPcecdHandleKey?.(event.type, keyCode, event.repeat);
      const mirrored = !!(threadedNativeMirror && win && mirrorNativePcecdKey(win, event));
      if (!handled && !mirrored) return;
      if (threadedNativeMirror) {
        if (mirrored) {
          event.preventDefault();
          event.stopPropagation();
        }
        return;
      }
      event.preventDefault();
      event.stopPropagation();
    };
    window.addEventListener('keydown', handlePcecdKey, true);
    window.addEventListener('keyup', handlePcecdKey, true);
    return () => {
      window.removeEventListener('keydown', handlePcecdKey, true);
      window.removeEventListener('keyup', handlePcecdKey, true);
    };
  }, [systemId]);

  useEffect(() => {
    setManualInputArmed(!requiresManualKeyboardFocus);
  }, [launchId, requiresManualKeyboardFocus]);

  useEffect(() => {
    if (!systemId || !RAW_KEYBOARD_FORWARD_SYSTEMS.has(systemId) || systemId === 'pcecd') return;
    const isMsxSystem = systemId === 'msx' || systemId === 'msx2';
    if (isMsxSystem && keyboardMode !== 'raw') return;
    // Gamepad mode installs the retropad bridge. Do not also forward the same
    // PC-88 keyboard event through the raw path.
    if (systemId === 'pc88' && keyboardMode !== 'raw') return;
    const editableTags = new Set(['INPUT', 'TEXTAREA', 'SELECT']);
    const isEditableTarget = (target: EventTarget | null) => {
      const el = target as HTMLElement | null;
      if (!el) return false;
      if (editableTags.has(el.tagName)) return true;
      return Boolean(el.isContentEditable || el.closest?.('[contenteditable="true"]'));
    };
    const forwardKeyboardEvent = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.metaKey || event.ctrlKey) return;
      if (isEditableTarget(event.target)) return;
      if (isMsxSystem && event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        return;
      }
      const iframe = containerRef.current as HTMLIFrameElement | null;
      const win = iframe?.contentWindow;
      if (!win) return;
      if (systemId === 'pc88' && event.altKey && (event.code === 'ArrowLeft' || event.code === 'ArrowRight')) {
        event.preventDefault();
        event.stopPropagation();
        if (event.type === 'keydown' && !event.repeat) {
          const emulator = (win as Window & {
            EJS_emulator?: {
              started?: boolean;
              gameManager?: { simulateInput?: (port: number, button: number, value: number) => void };
            };
          }).EJS_emulator;
          const simulateInput = emulator?.gameManager?.simulateInput;
          if (emulator?.started && typeof simulateInput === 'function') {
            const shoulderButton = event.shiftKey ? 11 : 10;
            const directionButton = event.code === 'ArrowLeft' ? 6 : 7;
            simulateInput.call(emulator.gameManager, 0, shoulderButton, 1);
            simulateInput.call(emulator.gameManager, 0, directionButton, 1);
            window.setTimeout(() => {
              try {
                simulateInput.call(emulator.gameManager, 0, directionButton, 0);
                simulateInput.call(emulator.gameManager, 0, shoulderButton, 0);
              } catch (_error) {
                // The player may close before the short synthetic input release.
              }
            }, 80);
          }
        }
        return;
      }
      try {
        const pc88ArrowKey = systemId === 'pc88' && pc88DirectionMode === 'arrows'
          ? ({
              ArrowUp: { key: '8', code: 'Numpad8', keyCode: 104 },
              ArrowDown: { key: '2', code: 'Numpad2', keyCode: 98 },
              ArrowLeft: { key: '4', code: 'Numpad4', keyCode: 100 },
              ArrowRight: { key: '6', code: 'Numpad6', keyCode: 102 },
            } as Record<string, { key: string; code: string; keyCode: number }>)[event.code]
          : undefined;
        const petBomberArrowKey = systemId === 'pet'
          && keyboardMode === 'raw'
          && /^bomber(?:-|$)/i.test(gameId)
          ? ({
              ArrowUp: { key: '[', code: 'BracketLeft', keyCode: 219 },
              ArrowDown: { key: ']', code: 'BracketRight', keyCode: 221 },
            } as Record<string, { key: string; code: string; keyCode: number }>)[event.code]
          : undefined;
        const translatedKey = pc88ArrowKey || petBomberArrowKey;
        const init: KeyboardEventInit = {
          key: translatedKey?.key || event.key,
          code: translatedKey?.code || event.code,
          location: pc88ArrowKey ? 3 : event.location,
          repeat: event.repeat,
          isComposing: event.isComposing,
          shiftKey: event.shiftKey,
          altKey: event.altKey,
          ctrlKey: event.ctrlKey,
          metaKey: event.metaKey,
          bubbles: true,
          cancelable: true,
          composed: true,
        };
        const WinKeyboardEvent = (win as unknown as { KeyboardEvent: typeof KeyboardEvent }).KeyboardEvent;
        const legacyCode = translatedKey?.keyCode || (typeof event.keyCode === 'number' && event.keyCode > 0
          ? event.keyCode
          : typeof event.which === 'number' && event.which > 0
            ? event.which
            : ({
                Enter: 13,
                Escape: 27,
                Space: 32,
                ArrowLeft: 37,
                ArrowUp: 38,
                ArrowRight: 39,
                ArrowDown: 40,
                Shift: 16,
                Tab: 9,
              } as Record<string, number>)[event.key]
                || (/^Key([A-Z])$/.test(event.code) ? event.code.charCodeAt(3) : 0)
                || (/^Digit([0-9])$/.test(event.code) ? event.code.charCodeAt(5) : 0));
        const buildForwardedEvent = () => {
          const forwarded = new WinKeyboardEvent(event.type, init);
          if (legacyCode > 0) {
            try {
              Object.defineProperty(forwarded, 'keyCode', { configurable: true, get: () => legacyCode });
              Object.defineProperty(forwarded, 'which', { configurable: true, get: () => legacyCode });
              Object.defineProperty(forwarded, 'charCode', { configurable: true, get: () => legacyCode });
            } catch (_error) {}
          }
          return forwarded;
        };
        try {
          win.focus?.();
          const canvas = win.document?.querySelector('canvas') as HTMLElement | null;
          canvas?.focus?.({ preventScroll: true });
          (win.document?.activeElement as HTMLElement | null)?.focus?.({ preventScroll: true });
        } catch (_error) {}
        const canvas = win.document?.querySelector('canvas') as HTMLElement | null;
        // Dispatch once. A canvas/body event bubbles through the iframe
        // document and window, so dispatching separately to every ancestor
        // duplicated physical key presses and could leave cores with stuck or
        // erratic directional state (notably Quasi88/PC-8801).
        const target: EventTarget = canvas || win.document?.body || win.document || win;
        const forwarded = buildForwardedEvent();
        const handled = target.dispatchEvent(forwarded);
        const consumed = !handled || forwarded.defaultPrevented;
        if (consumed) {
          event.preventDefault();
          event.stopPropagation();
          return;
        }
        if (
          RAW_KEYBOARD_ALWAYS_CONSUME_KEYS.has(event.key)
          || RAW_KEYBOARD_ALWAYS_CONSUME_KEYS.has(event.code)
          || (systemId === 'quake' && (QUAKE_RAW_KEYBOARD_KEYS.has(event.key) || QUAKE_RAW_KEYBOARD_KEYS.has(event.code)))
        ) {
          event.preventDefault();
          event.stopPropagation();
        }
      } catch (_error) {}
    };
    window.addEventListener('keydown', forwardKeyboardEvent, true);
    window.addEventListener('keyup', forwardKeyboardEvent, true);
    return () => {
      window.removeEventListener('keydown', forwardKeyboardEvent, true);
      window.removeEventListener('keyup', forwardKeyboardEvent, true);
    };
  }, [gameId, keyboardMode, pc88DirectionMode, systemId, RAW_KEYBOARD_FORWARD_SYSTEMS]);

  // Resolve slugged game route to an isolated player document.
  useEffect(() => {
    let cancelled = false;

    async function init() {
      try {
        if (!systemId || !gameId) return;
        setBezel(null);
        setBezelGeom(false);
        setBezelEndpoint('');
        setLoadingProgress({ percent: 12, message: 'Loading system configuration…' });
        const config = await fetchLaunchSystemConfig(systemId, gameId, routeLaunchGameKey);
        if (cancelled) return;
        if (clientRuntimeFamily === 'web' && config.webNativeOnly) {
          setError('This system runs on a native core. It currently works only in a supported EmuHub native client, not the web player.');
          return;
        }
        setLoadingProgress({ percent: 20, message: 'Resolving launch profile…' });
        const resolvedGameKey = config.resolved_game_key
          || findGameKeyFromSlug(config.items || {}, gameId);

        if (!resolvedGameKey) {
          throw new Error(`Game ${gameId} not found`);
        }
        exitGameKeyRef.current = resolvedGameKey;

        const resolvedRouteGame = config.items?.[resolvedGameKey] || null;
        const canonicalGameId = buildGameRouteSlug(
          resolvedGameKey,
          String(resolvedRouteGame?.title || ''),
          config.items,
        );
        if (canonicalGameId && canonicalGameId !== gameId) {
          navigate(
            {
              pathname: `/play/${systemId}/${canonicalGameId}`,
              search: location.search,
            },
            { replace: true, state: location.state },
          );
          return;
        }

        const migratedControlKeys = migratePersistedCompactControls(systemId);
        if (migratedControlKeys.length) {
          console.info('[EmuHub Player] Migrated persisted compact controls:', migratedControlKeys.join(', '));
        }

        if (systemId === 'msx' || systemId === 'msx2') {
          sanitizeMsxCoreSettingsStorage('bluemsx', 'crt-easymode.glslp', keyboardMode);
          sanitizeMsxCoreSettingsStorage('fmsx', 'crt-easymode.glslp', keyboardMode);
          seedMsxCoreSettingsStorage('bluemsx', resolvedGameKey, gameId, 'crt-easymode.glslp', keyboardMode);
          seedMsxCoreSettingsStorage('fmsx', resolvedGameKey, gameId, 'crt-easymode.glslp', keyboardMode);
        } else if (systemId === 'n64') {
          const touched = [
            ...sanitizeN64CoreSettingsStorage('n64', resolvedGameKey, gameId),
            ...sanitizeN64CoreSettingsStorage('mupen64plus_next', resolvedGameKey, gameId),
          ];
          if (touched.length) {
            console.log('[EmuHub Player] Sanitized persisted N64 settings:', touched.join(', '));
          }
        } else if (systemId === 'quake') {
          sanitizeQuakeCoreSettingsStorage('tyrquake', resolvedGameKey, gameId);
        } else if (systemId === 'quake2') {
          const touched = [
            ...sanitizeQuakeCoreSettingsStorage('vitaquake2', resolvedGameKey, gameId),
            ...sanitizeQuakeCoreSettingsStorage('vitaquake2-xatrix', resolvedGameKey, gameId),
            ...sanitizeQuakeCoreSettingsStorage('vitaquake2-rogue', resolvedGameKey, gameId),
            ...sanitizeQuakeCoreSettingsStorage('vitaquake2-zaero', resolvedGameKey, gameId),
          ];
          if (touched.length) {
            console.log('[EmuHub Player] Sanitized persisted Quake II input settings:', touched.join(', '));
          }
        }

        if (cancelled) return;
        if (systemId !== 'dos') {
          setDosBootMediaOptions([]);
        }

        const gameItem = config.items?.[resolvedGameKey] || null;
        const configDefaults = config.defaults && typeof config.defaults === 'object'
          ? (config.defaults as Record<string, unknown>)
          : {};
        const currentSearchParams = new URLSearchParams(window.location.search || currentSearch);
        const resolvedActiveCore = String(
          currentSearchParams.get('core')
          || gameItem?.preferred_core
          || configDefaults.preferred_core
          || configDefaults.emulator
          || '',
        ).trim();
        setActiveCore(resolvedActiveCore);
        const artSources = [
          gameItem?.has_logo === false ? '' : assetUrl(systemId, 'logo', `${resolvedGameKey}.png`),
          assetUrl('main', 'logo', `${systemId}.png`),
        ].filter(Boolean);
        setLaunchArt({
          sources: Array.from(new Set(artSources)),
          title: formatLaunchDisplayTitle(systemId, resolvedGameKey, gameItem || {}, config.defaults),
        });
        if (!cancelled) setBezelEndpoint(`/api/bezel/${encodeURIComponent(systemId)}/${encodeURIComponent(resolvedGameKey)}?fit=1&web=${clientRuntimeFamily === 'web' ? '1' : '0'}`);
        const nativeBridge = (window as Window & {
          EmuHubWebOSNativeBridge?: WebOsNativeBridge;
        }).EmuHubWebOSNativeBridge;
        if (webosTvClient) {
          if (currentSearchParams.get('native') === '0') {
            setError('Native gameplay is required on LG webOS. Return to the wheel and try again.');
            return;
          }
          if (!nativeBridge?.isAvailable()) {
            setError('The native LG runtime is unavailable. Relaunch EmuHub or reinstall the native package, then try again.');
            return;
          }
          try {
            setLoadingProgress({
              percent: 32,
              message: 'Preparing native TV core…',
            });
            nativeAppLaunchRef.current.pending = true;
            nativeAppLaunchRef.current.sawHidden = document.visibilityState === 'hidden';
            await nativeBridge.requestAndLaunch({
              systemId,
              gameKey: resolvedGameKey,
              core: currentSearchParams.get('core') || '',
              returnTo: currentSearchParams.get('returnTo') === 'favorites'
                ? 'favorites'
                : 'wheel',
              settings: {
                keyboardMode,
                mouseCapture: mouseCapturePreferred,
              },
            });
            if (!cancelled) {
              setLoadingProgress({
                percent: 100,
                message: 'Starting native TV core…',
              });
            }
            return;
          } catch (nativeError) {
            nativeAppLaunchRef.current.pending = false;
            nativeAppLaunchRef.current.sawHidden = false;
            const launchError = nativeError as {
              code?: string;
              detail?: { code?: string; message?: string; status?: number };
            };
            console.error('[EmuHub Player] Native LG launch failed:', nativeError);
            if (!cancelled) {
              setError(
                launchError.detail?.message
                || 'The native LG core could not start. Return to the wheel and try again.',
              );
            }
            return;
          }
        }
        // NES stays on its established hosted lane unless Windows explicitly
        // selects the RetroArch qualification path for this launch.
        const retroarchNesCandidate = clientRuntimeFamily === 'desktop-windows'
          && systemId === 'nes' && currentSearchParams.get('native') === 'retroarch';
        if (desktopNativeClient && (isDesktopNativeSystem(systemId) || retroarchNesCandidate)) {
          try {
            const nativeResult = await launchDesktopNativeGame({
              systemId,
              gameKey: resolvedGameKey,
              nativeProvider: retroarchNesCandidate ? 'retroarch' : undefined,
              accountFetch,
              returnTo: currentSearchParams.get('returnTo') === 'favorites'
                ? 'favorites'
                : 'wheel',
              onProgress: (progress) => {
                if (cancelled) return;
                const percent = Number(progress.percent);
                setLoadingProgress({
                  percent: Number.isFinite(percent) ? Math.max(26, Math.min(100, percent)) : 32,
                  message: String(progress.message || 'Preparing native game…'),
                });
              },
            });
            if (!cancelled && nativeResult.launched) {
              setLoadingProgress({ percent: 100, message: 'Returning to EmuHub…' });
              exitGame();
            }
            return;
          } catch (nativeError) {
            console.error('[EmuHub Player] Desktop native launch failed:', nativeError);
            if (!cancelled) {
              setError(
                nativeError instanceof Error
                  ? nativeError.message
                  : 'The desktop-native provider could not start.',
              );
            }
            return;
          }
        }
        if (systemId === 'xbox') {
          setError('Original Xbox games require the EmuHub desktop app. Browser play is not available for this system.');
          return;
        }
        if (systemId === 'xbox360') {
          setError('Xbox 360 games require EmuHub Desktop for Windows. Browser play is not available for this system.');
          return;
        }
        if (systemId === 'switch') {
          setError('Nintendo Switch is a native-client beta. Browser play is not available, and Windows gameplay is not yet qualified.');
          return;
        }
        const explicitDosBootMediaDefault = systemId === 'dos'
          ? normalizeDosBootMediaValue(String(gameItem?.dos_default_boot_media || getExplicitDosBootMediaDefault(resolvedGameKey) || ''))
          : '';
        if (systemId === 'dos' && explicitDosBootMediaDefault && !currentSearchParams.get('dosBootMedia')) {
          currentSearchParams.set('dosBootMedia', explicitDosBootMediaDefault);
          navigate(
            {
              pathname: location.pathname,
              search: `?${currentSearchParams.toString()}`,
            },
            { replace: true },
          );
          return;
        }
        let resolvedDosOpticalStartupStyle = 'auto';
        let resolvedDosOpticalSwitchMode = 'restart_required';
        let resolvedDosExperimentalLauncher = '';
        if (systemId === 'dos') {
          try {
            const launchHeadUrl = new URL(`/api/dos-launch/${encodeURIComponent(resolvedGameKey)}.dosz`, window.location.origin);
            const launchHeadBootMedia = normalizeDosBootMediaValue(
              currentSearchParams.get('dosBootMedia')
              || explicitDosBootMediaDefault
              || '',
            );
            if (launchHeadBootMedia) {
              launchHeadUrl.searchParams.append('bootMedia', launchHeadBootMedia);
            }
            const launchHead = await fetch(`${launchHeadUrl.pathname}${launchHeadUrl.search}`, {
              method: 'HEAD',
              cache: 'no-store',
            });
            const startupStyleHeader = launchHead.headers.get('X-EmuHub-DOS-Optical-Startup-Style') || '';
            resolvedDosOpticalStartupStyle = String(startupStyleHeader || 'auto')
              .trim()
              .toLowerCase()
              .replace(/[^a-z0-9]+/g, '_')
              .replace(/^_+|_+$/g, '') || 'auto';
            const switchModeHeader = launchHead.headers.get('X-EmuHub-DOS-Optical-Switch-Mode') || '';
            resolvedDosOpticalSwitchMode = String(switchModeHeader || 'restart_required')
              .trim()
              .toLowerCase()
              .replace(/[^a-z0-9]+/g, '_')
              .replace(/^_+|_+$/g, '') || 'restart_required';
            resolvedDosExperimentalLauncher = decodeURIComponent(
              launchHead.headers.get('X-EmuHub-DOS-Experimental-Launcher') || ''
            ).trim();
            if (!cancelled) {
              setDosOpticalStartupStyle(resolvedDosOpticalStartupStyle);
              setDosOpticalSwitchMode(resolvedDosOpticalSwitchMode);
            }
            const manifestUrl = launchHead.headers.get('X-EmuHub-DOS-External-Manifest') || '';
            if (manifestUrl) {
              const opticalOptions = (await getDosManifestDiscPaths(manifestUrl))
                .map((entryPath) => ({
                  path: normalizeDosBootMediaValue(entryPath),
                  label: formatDosBootMediaLabel(entryPath),
                }))
                .filter((option) => !isAutoLikeDosBootMediaValue(option.path) && !/^auto$/i.test(option.label))
                .filter((option, index, array) => (
                  array.findIndex((candidate) => candidate.path === option.path) === index
                ));
              if (!cancelled) setDosBootMediaOptions(opticalOptions);
            } else if (!cancelled) {
              setDosBootMediaOptions([]);
            }
          } catch (_error) {
            if (!cancelled) {
              setDosOpticalStartupStyle('auto');
              setDosOpticalSwitchMode('restart_required');
              setDosBootMediaOptions([]);
            }
          }
        }

  const dedicatedPlayerDocuments: Record<string, string> = {
    quake: '/quake-player.html',
    gamecube: '/dolphin-player.html',
    wii: '/dolphin-player.html',
    dreamcast: '/dreamcast-player.html',
    segaCD: '/segacd-player.html',
    '3do': '/3do-player.html',
    cdi: '/cdi-player.html',
    pcecd: '/pcecd-player.html',
    pcfx: '/pcfx-player.html',
  };
  const playerDoc = dedicatedPlayerDocuments[systemId] || '/emulator-player.html';
        let debugEnabled = false;
        try {
          const savedSettings = JSON.parse(localStorage.getItem('emuhub_settings') || '{}');
          debugEnabled = !!savedSettings?.emulatorDebug;
        } catch (_error) {}
        const query = new URLSearchParams({
          v: playerRevision,
          system: systemId,
          game: resolvedGameKey,
        });
        query.set('launchTitle', formatLaunchDisplayTitle(systemId, resolvedGameKey, gameItem || {}, config.defaults));
        for (const source of artSources) query.append('launchLogo', source);
        const simpleLaunchProfile = buildSimpleLaunchProfile(
          systemId,
          resolvedGameKey,
          gameItem && typeof gameItem === 'object' ? (gameItem as Record<string, unknown>) : null,
          configDefaults,
        );
        if (simpleLaunchProfile) {
          query.set('simpleLaunchProfile', simpleLaunchProfile);
        }
        const nextLaunchId = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
        setLaunchId(nextLaunchId);
        query.set('launchId', nextLaunchId);
        if (systemId === 'odyssey2') {
          query.set('odyssey2ControlSide', odyssey2ControlSide);
        }
        if (isKeyboardToggleSystem) {
          query.set('keyboardMode', keyboardMode);
          let launchMouseCapturePreferred = true;
          try {
            launchMouseCapturePreferred = localStorage.getItem(`${MOUSE_CAPTURE_STORAGE_PREFIX}${systemId}`) !== 'disabled';
          } catch (_error) {}
          query.set('mouseCapture', keyboardMode === 'raw' && launchMouseCapturePreferred ? '1' : '0');
        }
        if (systemId === 'c64') {
          query.set('c64Joyport', c64Joyport);
        }
        if (systemId === 'plus4') {
          query.set('plus4Joyport', plus4Joyport);
        }
        if (VICE_SYSTEM_IDS.has(systemId)) {
          query.set('viceFastLoad', viceFastLoadEnabled ? '1' : '0');
        }
        if (systemId === 'quake2') {
          query.set('quake2Aspect', quake2Aspect);
        }
        if (debugEnabled) {
          query.set('emuhub_debug', '1');
          query.set('coreLog', 'debug');
        }
        for (const [key, value] of currentSearchParams.entries()) {
          if (
            key !== 'core'
            && key !== 'threads'
            && key !== 'preflight'
            && key !== 'cacheprobe'
            && key !== 'emuhub_debug'
            && key !== 'coreLog'
            && key !== 'shaderDiag'
            && key !== 'fps'
            && key !== 'showFps'
            && key !== 'shader'
            && key !== 'webosCanvas'
            && !key.startsWith('opt.')
          ) continue;
          query.set(key, value);
        }
        if (systemId === 'lowresnx') {
          // The LowRes NX runtime consumes this option from the iframe URL
          // after persisted/default settings have been resolved. Keeping it
          // internal preserves the clean public route and prevents the core's
          // shader startup from falling back to WebGL1.
          query.set('opt.webgl2Enabled', 'enabled');
        }
        if (systemId === 'dos') {
          const shouldForwardColdBootDisc = !(
            String(resolvedDosOpticalSwitchMode || '').trim().toLowerCase() === 'live_swap'
            && String(resolvedDosOpticalStartupStyle || '').trim().toLowerCase() === 'startup_mount_set'
          );
          if (shouldForwardColdBootDisc) {
            for (const [key, value] of currentSearchParams.entries()) {
              if (key !== 'dosBootMedia') continue;
              query.append(key, value);
            }
          }
          for (const [key, value] of currentSearchParams.entries()) {
            if (key !== 'dosFallbackStage') continue;
            query.set(key, value);
          }
          for (const [key, value] of currentSearchParams.entries()) {
            if (key !== 'dosExperimentalLauncher' && key !== 'dosLauncher') continue;
            query.set(key, value);
          }
          if (!query.get('dosExperimentalLauncher') && !query.get('dosLauncher') && resolvedDosExperimentalLauncher) {
            query.set('dosExperimentalLauncher', resolvedDosExperimentalLauncher);
          }
          query.set('dosOpticalStartupStyle', resolvedDosOpticalStartupStyle || 'auto');
          query.set('dosOpticalSwitchMode', resolvedDosOpticalSwitchMode || 'restart_required');
        }
        if (systemId === 'gamecube') {
          query.set('dolphinMainCpuThread', 'disabled');
          query.set('dolphinPresentation', 'buffer640');
          query.set('dolphinLayoutPatch', '1');
          query.set('dolphinAutoFallback', '1');
          query.set('highPerfWebgl', '1');
          query.set('dolphinCanvasMirror', '1');
          query.set('dolphinMirrorMode', 'gpu');
          query.set('dolphinMirrorHideSource', '1');
          query.set('dolphinMirrorSourceLayout', '1');
          query.set('dolphinMirrorCssFlip', '0');
          query.set('dolphinSkipBlackPresents', '1');
          query.set('dolphinSkipSolidPresents', '1');
          query.set('dolphinPresentAutoSkipFirstFbo', '0');
          query.set('returnUrl', `/system/${encodeURIComponent(systemId)}`);
          query.set(
            'dolphinOptions',
            [
              'dolphin_skip_dupe_frames=disabled',
              'dolphin_vi_skip=disabled',
              'dolphin_efb_to_texture=enabled',
              'dolphin_xfb_to_texture_enable=enabled',
              'dolphin_store_xfb_to_texture=enabled',
              'dolphin_immediate_xfb=disabled',
              'dolphin_early_xfb_output=disabled',
              'dolphin_defer_efb_copies=disabled',
              'dolphin_efb_scaled_copy=disabled',
              'dolphin_texture_cache_accuracy=512',
            ].join(',')
          );
          for (const [key, value] of currentSearchParams.entries()) {
            if (!key.startsWith('dolphin')) continue;
            query.set(key, value);
          }
        }
        for (const [key, value] of currentSearchParams.entries()) {
          if (
            key !== 'remoteSession'
            && key !== 'remoteLaunchToken'
            && key !== 'remoteClientId'
            && key !== 'embeddedClient'
            && key !== 'nativeControls'
          ) continue;
          query.set(key, value);
        }
        const raCanary = currentSearchParams.get('raCanary');
        if ((systemId === 'supergrafx' || systemId === 'neogeoaes' || systemId === 'colecovision') && raCanary === systemId) {
          query.set('raCanary', systemId);
        }
        applyClientPerformanceLaunchOverrides(query);
        if (iosNativeClient) {
          query.set('opt.webgl2Enabled', 'enabled');
          query.set('opt.rewindEnabled', 'disabled');

          if (systemId === 'gamecube' || systemId === 'wii') {
            query.set('threads', '1');
            query.set('dolphinWebgl2', 'enabled');
            query.set('dolphinMainCpuThread', 'enabled');
            query.set('dolphinAudioLeadMs', '120');
            query.set('highPerfWebgl', '1');
          } else if (systemId === 'dreamcast') {
            query.set('threads', '1');
            query.set('dreamcastCoreThreadedRendering', '1');
            query.set('dreamcastInternalResolution', '320x240');
            query.set('dreamcastAudioLatency', '64');
            query.set('dreamcastAudioBlockFrames', '4');
            query.set('dreamcastOutputRate', '48000');
            query.set('dreamcastVideoMaxFrameLatency', '1');
          }
        }
        const src = `${playerDoc}?${query.toString()}`;
        if (systemId === 'gamecube') {
          window.location.replace(src);
          return;
        }
        if (systemId === 'psp' && !window.isSecureContext) {
          setError('PSP games need a secure connection. Open the Web Player over HTTPS, or use localhost on the computer running EmuHub.');
          return;
        }
        setPlayerSrc(src);
        setError(null);
        setLoading(true);
        setLoadingProgress({
          percent: 26,
          message: 'Opening emulator runtime…',
        });
      } catch (err) {
        if (!cancelled) setError(String(err));
      }
    }

    init();
    return () => {
      cancelled = true;
    };
  }, [playerRevision, systemId, gameId, routeLaunchGameKey, odyssey2ControlSide, keyboardMode, c64Joyport, plus4Joyport, viceFastLoadEnabled, quake2Aspect, currentSearch, navigate, location.pathname, updateDosBootMedia, isKeyboardToggleSystem, iosNativeClient, webosTvClient, desktopNativeClient, accountFetch, exitGame]);

  const updateOdyssey2ControlSide = useCallback((value: 'left' | 'right' | 'both') => {
    setOdyssey2ControlSide(value);
    try {
      localStorage.setItem(ODYSSEY2_CONTROL_SIDE_KEY, value);
    } catch (_error) {}
  }, []);

  useEffect(() => {
    if (!isKeyboardToggleSystem) return;
    try {
      const explicitMode = resolveKeyboardModeFromSearch(currentSearch);
      const storedMode = resolveKeyboardMode(localStorage.getItem(`${KEYBOARD_MODE_STORAGE_PREFIX}${systemId}`)) || defaultPlayerInputMode(embeddedClient, systemId);
      const nextMode = explicitMode || storedMode;
      setKeyboardMode(nextMode);
      if (explicitMode && explicitMode !== storedMode) {
        localStorage.setItem(`${KEYBOARD_MODE_STORAGE_PREFIX}${systemId}`, explicitMode);
      }
    } catch {
      setKeyboardMode(defaultPlayerInputMode(embeddedClient, systemId));
    }
  }, [currentSearch, embeddedClient, isKeyboardToggleSystem, systemId]);

  useEffect(() => {
    setPlayerRevealed(false);
    if (systemId === 'scummvm') {
      setScummVMSaveSyncState({ status: 'idle', message: 'Native save sync is preparing.' });
    }
    clearDosBootPauseTimer();
    if (loadingRevealTimerRef.current) {
      window.clearTimeout(loadingRevealTimerRef.current);
      loadingRevealTimerRef.current = null;
    }
  }, [clearDosBootPauseTimer, launchId, playerSrc, systemId]);

  useEffect(() => () => {
    clearDosBootPauseTimer();
    if (loadingRevealTimerRef.current) {
      window.clearTimeout(loadingRevealTimerRef.current);
      loadingRevealTimerRef.current = null;
    }
  }, [clearDosBootPauseTimer]);

  const updateKeyboardMode = useCallback((value: KeyboardMode) => {
    setKeyboardMode(value);
    try {
      localStorage.setItem(`${KEYBOARD_MODE_STORAGE_PREFIX}${systemId}`, value);
    } catch (_error) {}
    const nextParams = new URLSearchParams(currentSearch);
    nextParams.set('keyboardMode', value);
    const nextSearch = nextParams.toString();
    navigate(
      {
        pathname: location.pathname,
        search: nextSearch ? `?${nextSearch}` : '',
      },
      { replace: true },
    );
  }, [currentSearch, location.pathname, navigate, systemId]);

  useEffect(() => {
    try {
      setMouseCapturePreferred(localStorage.getItem(`${MOUSE_CAPTURE_STORAGE_PREFIX}${systemId}`) !== 'disabled');
    } catch (_error) {
      setMouseCapturePreferred(true);
    }
  }, [systemId]);

  const updateMouseCapturePreference = useCallback((enabled: boolean) => {
    setMouseCapturePreferred(enabled);
    try {
      localStorage.setItem(`${MOUSE_CAPTURE_STORAGE_PREFIX}${systemId}`, enabled ? 'enabled' : 'disabled');
    } catch (_error) {}
  }, [systemId]);

  const updatePc88DirectionMode = useCallback((value: Pc88DirectionMode) => {
    setPc88DirectionMode(value);
    try {
      localStorage.setItem(PC88_DIRECTION_MODE_STORAGE_KEY, value);
    } catch (_error) {
      // Keep the in-memory preference when browser storage is unavailable.
    }
  }, []);

  const updateC64Joyport = useCallback((value: ViceJoyport) => {
    setC64Joyport(value);
    try {
      localStorage.setItem(C64_JOYPORT_STORAGE_KEY, value);
    } catch (_error) {
      // Keep the in-memory port choice when browser storage is unavailable.
    }
  }, []);

  const updatePlus4Joyport = useCallback((value: ViceJoyport) => {
    setPlus4Joyport(value);
    try {
      localStorage.setItem(PLUS4_JOYPORT_STORAGE_KEY, value);
    } catch (_error) {
      // Keep the in-memory port choice when browser storage is unavailable.
    }
  }, []);

  useEffect(() => {
    if (!VICE_SYSTEM_IDS.has(systemId)) return;
    try {
      const explicitValue = new URLSearchParams(currentSearch).get('viceFastLoad');
      const storedEnabled = localStorage.getItem(`${VICE_FAST_LOAD_STORAGE_PREFIX}${systemId}`) !== 'disabled';
      const nextEnabled = explicitValue === '0' ? false : explicitValue === '1' ? true : storedEnabled;
      setViceFastLoadEnabled(nextEnabled);
      if (explicitValue === '0' || explicitValue === '1') {
        localStorage.setItem(
          `${VICE_FAST_LOAD_STORAGE_PREFIX}${systemId}`,
          nextEnabled ? 'enabled' : 'disabled',
        );
      }
    } catch {
      setViceFastLoadEnabled(true);
    }
  }, [currentSearch, systemId]);

  const updateViceFastLoad = useCallback((enabled: boolean) => {
    setViceFastLoadEnabled(enabled);
    try {
      localStorage.setItem(
        `${VICE_FAST_LOAD_STORAGE_PREFIX}${systemId}`,
        enabled ? 'enabled' : 'disabled',
      );
    } catch {
      // Keep the in-memory preference when browser storage is unavailable.
    }
    const nextParams = new URLSearchParams(currentSearch);
    nextParams.set('viceFastLoad', enabled ? '1' : '0');
    navigate({ pathname: location.pathname, search: `?${nextParams.toString()}` }, { replace: true });
  }, [currentSearch, location.pathname, navigate, systemId]);

  const updateQuake2Aspect = useCallback((value: Quake2Aspect) => {
    setQuake2Aspect(value);
    try {
      localStorage.setItem(QUAKE2_ASPECT_STORAGE_KEY, value);
    } catch (_error) {}
    const nextParams = new URLSearchParams(currentSearch);
    nextParams.set('quake2Aspect', value);
    navigate({ pathname: location.pathname, search: `?${nextParams.toString()}` }, { replace: true });
  }, [currentSearch, location.pathname, navigate]);

  const requestPlayerFullscreen = useCallback(() => {
    const target = (containerRef.current as unknown as HTMLIFrameElement | null) || document.documentElement;
    const request = target.requestFullscreen
      || (target as HTMLElement & { webkitRequestFullscreen?: () => Promise<void> | void }).webkitRequestFullscreen;
    try {
      if (request === target.requestFullscreen) {
        request.call(target, { navigationUI: 'hide' });
      } else {
        request?.call(target);
      }
    } catch (error) {
      console.warn('[EmuHub Player] Fullscreen request failed:', error);
    }
  }, []);

  const openNativeControlMapping = useCallback(() => {
    const iframe = containerRef.current as unknown as HTMLIFrameElement | null;
    const frameWindow = iframe?.contentWindow as (Window & {
      __emuhubOpenNativeControlMapping?: () => boolean;
    }) | null;
    setControlsOpen(false);
    window.setTimeout(() => frameWindow?.__emuhubOpenNativeControlMapping?.(), 0);
  }, []);

  const handheldBezel = isHandheldBezel(systemId, Boolean(showBezel));
  const syncIframeChromeVisibility = useCallback(() => {
    const iframe = containerRef.current as unknown as HTMLIFrameElement | null;
    try {
      const root = iframe?.contentDocument?.documentElement;
      if (!root) return;
      root.toggleAttribute('data-emuhub-handheld-bezel', handheldBezel);
      if (hidePlayerChrome) root.dataset.emuhubHostChromeHidden = 'true';
      else delete root.dataset.emuhubHostChromeHidden;
    } catch (_error) {
      // Dedicated player documents are same-origin in normal operation; fail
      // closed if a future embed prevents host chrome coordination.
    }
  }, [handheldBezel, hidePlayerChrome]);

  const syncIframeMouseCapturePreference = useCallback(() => {
    if (!isKeyboardToggleSystem) return;
    const iframe = containerRef.current as unknown as HTMLIFrameElement | null;
    const frameWindow = iframe?.contentWindow as (Window & {
      __emuhubSetMouseCaptureEnabled?: (enabled: boolean) => void;
    }) | null;
    const frameDocument = iframe?.contentDocument;
    if (!frameWindow) return;
    try {
      frameWindow.__emuhubSetMouseCaptureEnabled?.(mouseCaptureEnabled);
      frameWindow.postMessage({
        source: 'emuhub-host',
        type: 'mouse-capture-preference',
        systemId,
        launchId,
        enabled: mouseCaptureEnabled,
      }, window.location.origin);
      if (!mouseCaptureEnabled && frameDocument?.pointerLockElement) {
        frameDocument.exitPointerLock?.();
      }
    } catch (_error) {}
  }, [isKeyboardToggleSystem, launchId, mouseCaptureEnabled, systemId]);

  const installPlayerToolbarExtensions = useCallback(() => {
    const iframe = containerRef.current as unknown as HTMLIFrameElement | null;
    const frameWindow = iframe?.contentWindow as (Window & {
      __emuhubEnsureControlsAccess?: () => void;
      __emuhubControlsContextListenerInstalled?: boolean;
      __emuhubControlsToolbarListenerDocument?: Document;
      __emuhubAllowNativeControlMapping?: boolean;
      __emuhubOpenNativeControlMapping?: () => boolean;
    }) | null;
    const frameDocument = iframe?.contentDocument;
    if (!frameWindow || !frameDocument?.body) return false;
    if (getClientRuntimeProfile().family === 'web') {
      installNetplayToolbar(frameDocument, { iconUrl: netplayEmblem, onOpen: async () => {
        const emulator = (frameWindow as Window & { EJS_emulator?: { paused: boolean; pause: (silent: boolean) => void; play: (silent: boolean) => void } }).EJS_emulator;
        const wasPaused = emulator?.paused;
        if (emulator && !wasPaused) emulator.pause(true);
        const confirmed = await confirmNetplayRestart(frameDocument);
        if (!confirmed) { if (emulator && !wasPaused) emulator.play(true); return; }
        const launch = new URL(iframe.src, window.location.origin);
        const query = new URLSearchParams({ system: systemId, game: launch.searchParams.get('game') || gameId });
        navigate(`/netplay?${query}`);
      } });
    }

    const ensureFallbackContextMenu = () => {
      if (systemId !== 'scummvm' || frameDocument.querySelector('.ejs_context_menu')) return;
      const menu = frameDocument.createElement('div');
      menu.className = 'ejs_context_menu';
      menu.dataset.emuhubFallbackContextMenu = 'true';
      menu.setAttribute('role', 'menu');
      Object.assign(menu.style, {
        display: 'none',
        position: 'fixed',
        zIndex: '2147483647',
        minWidth: '12rem',
        border: '1px solid rgba(148, 163, 184, 0.22)',
        borderRadius: '0.6rem',
        background: 'rgba(7, 16, 31, 0.97)',
        boxShadow: '0 18px 48px rgba(0, 0, 0, 0.5)',
        padding: '0.35rem',
        color: '#e2e8f0',
        font: '500 13px/1.4 ui-sans-serif, system-ui, sans-serif',
      });
      const list = frameDocument.createElement('ul');
      Object.assign(list.style, { listStyle: 'none', margin: '0', padding: '0' });
      menu.appendChild(list);
      frameDocument.body.appendChild(menu);
      const hideMenu = () => { menu.style.display = 'none'; };
      frameDocument.addEventListener('contextmenu', (event) => {
        event.preventDefault();
        const left = Math.min(event.clientX, Math.max(8, frameWindow.innerWidth - 208));
        const top = Math.min(event.clientY, Math.max(8, frameWindow.innerHeight - 72));
        menu.style.left = `${Math.max(8, left)}px`;
        menu.style.top = `${Math.max(8, top)}px`;
        menu.style.display = 'block';
      });
      frameDocument.addEventListener('pointerdown', (event) => {
        if (!menu.contains(event.target as Node)) hideMenu();
      });
    };

    const ensureIntegratedControlsButton = () => {
      const menuButtons = Array.from(frameDocument.querySelectorAll<HTMLButtonElement>('.ejs_menu_bar .ejs_menu_button'));
      const controlsButton = menuButtons.find((button) => {
        if (button.dataset.emuhubIntegratedControls === 'true') return true;
        const label = button.querySelector('.ejs_menu_text')?.textContent || '';
        return /control settings/i.test(label);
      });
      if (!controlsButton) return false;

      controlsButton.dataset.emuhubIntegratedControls = 'true';
      controlsButton.title = 'Game controls: input mode, button mapping, and help';
      controlsButton.setAttribute('aria-label', 'Game controls');
      controlsButton.style.color = '#67e8f9';
      const controlsIcon = controlsButton.querySelector('svg');
      if (controlsIcon) controlsIcon.setAttribute('style', 'filter: drop-shadow(0 0 4px rgba(34, 211, 238, 0.55));');
      const controlsLabel = controlsButton.querySelector('.ejs_menu_text');
      if (controlsLabel) controlsLabel.textContent = 'Game controls';

      controlsButton.dataset.emuhubIntegratedListener = 'delegated';

      frameWindow.__emuhubOpenNativeControlMapping = () => {
        frameWindow.__emuhubAllowNativeControlMapping = true;
        controlsButton.click();
        frameWindow.setTimeout(() => {
          frameWindow.__emuhubAllowNativeControlMapping = false;
        }, 0);
        return true;
      };
      return true;
    };

    const ensureContextMenuExtensions = () => {
      const menus = Array.from(frameDocument.querySelectorAll('.ejs_context_menu ul'));
      for (const menu of menus) {
        const versionItem = Array.from(menu.children).find((child) => /EmulatorJS/i.test(child.textContent || ''));
        if (isFinalBurnCore) {
          let exitItem = menu.querySelector('[data-emuhub-exit-game]') as HTMLLIElement | null;
          if (!exitItem) {
            exitItem = frameDocument.createElement('li');
            exitItem.dataset.emuhubExitGame = 'true';
            const exitLink = frameDocument.createElement('a');
            exitLink.href = '#';
            exitLink.textContent = 'Exit game';
            Object.assign(exitLink.style, {
              display: 'block',
              borderRadius: '0.4rem',
              padding: '0.5rem 0.65rem',
              color: '#fca5a5',
              textDecoration: 'none',
            });
            exitLink.addEventListener('click', (event) => {
              event.preventDefault();
              event.stopPropagation();
              const contextMenu = menu.closest('.ejs_context_menu') as HTMLElement | null;
              if (contextMenu) contextMenu.style.display = 'none';
              exitGame();
            });
            exitItem.appendChild(exitLink);
            menu.insertBefore(exitItem, versionItem || null);
          }
        }

        if (isKeyboardToggleSystem) {
          let captureItem = menu.querySelector('[data-emuhub-mouse-capture]') as HTMLLIElement | null;
          if (!captureItem) {
            captureItem = frameDocument.createElement('li');
            captureItem.dataset.emuhubMouseCapture = 'true';
            captureItem.appendChild(frameDocument.createElement('a'));
            menu.insertBefore(captureItem, versionItem || null);
          }
          const captureLink = captureItem.querySelector('a') as HTMLAnchorElement;
          captureLink.href = '#';
          captureLink.textContent = keyboardMode === 'retropad'
            ? 'Mouse capture: Off (Gamepad)'
            : `Mouse capture: ${mouseCaptureEnabled ? 'On' : 'Off'}`;
          captureLink.setAttribute('aria-checked', mouseCaptureEnabled ? 'true' : 'false');
          captureLink.setAttribute('role', 'menuitemcheckbox');
          captureLink.style.opacity = keyboardMode === 'retropad' ? '0.55' : '';
          captureLink.onclick = (event) => {
            event.preventDefault();
            event.stopPropagation();
            if (keyboardMode === 'retropad') return;
            updateMouseCapturePreference(!mouseCaptureEnabled);
          };
        }

        if (systemId === 'pc88') {
          let directionsItem = menu.querySelector('[data-emuhub-pc88-directions]') as HTMLLIElement | null;
          if (!directionsItem) {
            directionsItem = frameDocument.createElement('li');
            directionsItem.dataset.emuhubPc88Directions = 'true';
            directionsItem.appendChild(frameDocument.createElement('a'));
            menu.insertBefore(directionsItem, versionItem || null);
          }
          const directionsLink = directionsItem.querySelector('a') as HTMLAnchorElement;
          directionsLink.href = '#';
          directionsLink.textContent = keyboardMode === 'retropad'
            ? 'PC-88 directions: Gamepad D-pad'
            : `PC-88 directions: ${pc88DirectionMode === 'arrows' ? 'Arrow keys' : 'Numpad'}`;
          directionsLink.style.opacity = keyboardMode === 'retropad' ? '0.55' : '';
          directionsLink.onclick = (event) => {
            event.preventDefault();
            event.stopPropagation();
            if (keyboardMode === 'retropad') return;
            updatePc88DirectionMode(pc88DirectionMode === 'arrows' ? 'numpad' : 'arrows');
          };
        }
      }
    };

    ensureFallbackContextMenu();
    if (frameWindow.__emuhubControlsToolbarListenerDocument !== frameDocument) {
      frameWindow.__emuhubControlsToolbarListenerDocument = frameDocument;
      frameDocument.addEventListener('click', (event) => {
        const eventTarget = event.target as Element | null;
        const controlsButton = eventTarget?.closest?.('.ejs_menu_bar .ejs_menu_button') as HTMLButtonElement | null;
        if (!controlsButton) return;
        const controlsLabel = controlsButton.querySelector('.ejs_menu_text')?.textContent || '';
        if (controlsButton.dataset.emuhubIntegratedControls !== 'true'
          && !/^(?:control settings|game controls)$/i.test(controlsLabel.trim())) return;
        if (frameWindow.__emuhubAllowNativeControlMapping) {
          frameWindow.__emuhubAllowNativeControlMapping = false;
          return;
        }
        event.preventDefault();
        event.stopImmediatePropagation();
        setControlsOpen(true);
      }, true);
    }
    ensureIntegratedControlsButton();
    ensureContextMenuExtensions();
    frameWindow.__emuhubEnsureControlsAccess = () => {
      ensureIntegratedControlsButton();
      ensureContextMenuExtensions();
    };
    if (!frameWindow.__emuhubControlsContextListenerInstalled) {
      frameWindow.__emuhubControlsContextListenerInstalled = true;
      frameDocument.addEventListener('contextmenu', () => {
        frameWindow.setTimeout(() => frameWindow.__emuhubEnsureControlsAccess?.(), 0);
      }, true);
    }
    syncIframeChromeVisibility();
    syncIframeMouseCapturePreference();
    return true;
  }, [exitGame, gameId, navigate, isFinalBurnCore, isKeyboardToggleSystem, keyboardMode, mouseCaptureEnabled, pc88DirectionMode, syncIframeChromeVisibility, syncIframeMouseCapturePreference, systemId, updateMouseCapturePreference, updatePc88DirectionMode]);

  useEffect(() => {
    syncIframeChromeVisibility();
    if (hidePlayerChrome) setControlsOpen(false);
  }, [hidePlayerChrome, syncIframeChromeVisibility]);

  useEffect(() => {
    syncIframeMouseCapturePreference();
    if (playerSrc) installPlayerToolbarExtensions();
  }, [installPlayerToolbarExtensions, mouseCaptureEnabled, playerSrc, syncIframeMouseCapturePreference]);

  useEffect(() => {
    setPointerCaptured(false);
  }, [launchId, playerSrc, systemId]);

  useEffect(() => {
    const documentWithWebkit = document as Document & { webkitFullscreenElement?: Element | null };
    const syncFullscreen = () => {
      setIsFullscreen(Boolean(document.fullscreenElement || documentWithWebkit.webkitFullscreenElement));
    };
    syncFullscreen();
    document.addEventListener('fullscreenchange', syncFullscreen);
    document.addEventListener('webkitfullscreenchange', syncFullscreen as EventListener);
    return () => {
      document.removeEventListener('fullscreenchange', syncFullscreen);
      document.removeEventListener('webkitfullscreenchange', syncFullscreen as EventListener);
    };
  }, []);

  useEffect(() => {
    if (systemId !== "dos") return;
    const liveSearch = window.location.search || currentSearch;
    const bootMediaFromSearch = shouldTreatDosBootMediaAsColdBootState
      ? normalizeDosBootMediaValue(new URLSearchParams(liveSearch).get("dosBootMedia") || "")
      : "";
    const fallbackBootMedia = dosBootMediaOptions[0]?.path || "";
    setDosSelectedBootMedia(bootMediaFromSearch || fallbackBootMedia);
    setDosRuntimeDisc((current) => current || bootMediaFromSearch || fallbackBootMedia);
    setDosPendingBootMedia("");
  }, [currentSearch, dosBootMediaOptions, shouldTreatDosBootMediaAsColdBootState, systemId]);

  useEffect(() => {
    const handlePlayerMessage = (event: MessageEvent) => {
      const data = event.data;
      if (!data || data.source !== 'emuhub-player') return;
      if (data.systemId !== systemId || data.launchId !== launchId) return;
      if (data.type === 'bezel-shader') {
        const frame = containerRef.current as unknown as HTMLIFrameElement | null;
        if (event.origin === window.location.origin && event.source === frame?.contentWindow) {
          setBezelGeom(data.geom === true);
        }
        return;
      }
      if (data.type === 'save-choice-cancelled') {
        const frame = containerRef.current as unknown as HTMLIFrameElement | null;
        if (event.origin === window.location.origin && event.source === frame?.contentWindow) exitGame();
        return;
      }
      if (data.type === 'save-choice-failed' || (data.type === 'launch-blocked' && systemId === '3ds')) {
        const playerFrame = containerRef.current as unknown as HTMLIFrameElement | null;
        if (event.origin !== window.location.origin || event.source !== playerFrame?.contentWindow) return;
        setLoading(false);
        setError(typeof data.message === 'string' && data.message.trim()
          ? data.message.trim().slice(0, 300)
          : 'This 3DS game is not ready for browser play.');
        return;
      }
      if (data.type === 'desktop-fullscreen-toggle' && clientRuntimeFamily === 'desktop-windows') {
        const playerFrame = containerRef.current as unknown as HTMLIFrameElement | null;
        if (event.origin !== window.location.origin || event.source !== playerFrame?.contentWindow) return;
        toggleGameFullscreen();
        return;
      }
      if (data.type === 'scummvm-core-exited' && systemId === 'scummvm') {
        const playerFrame = containerRef.current as unknown as HTMLIFrameElement | null;
        if (event.origin !== window.location.origin || event.source !== playerFrame?.contentWindow) return;
        exitGame();
        return;
      }
      if (data.type === 'pointer-lock') {
        setPointerCaptured(Boolean(data.active));
        return;
      }
      if (data.type === 'cdi-activation-required' && systemId === 'cdi') {
        const playerFrame = containerRef.current as unknown as HTMLIFrameElement | null;
        if (event.origin !== window.location.origin || event.source !== playerFrame?.contentWindow) return;
        // Expose the child's button without declaring a playable frame ready.
        setPlayerRevealed(true);
        return;
      }
      if (data.type === 'scummvm-save-sync-state' && systemId === 'scummvm') {
        const allowedStatuses = new Set<ScummVMSaveSyncState['status']>([
          'idle',
          'restoring',
          'ready',
          'saving',
          'synced',
          'conflict',
          'error',
          'unavailable',
        ]);
        const status = allowedStatuses.has(data.status) ? data.status : 'error';
        const message = typeof data.message === 'string' && data.message.trim()
          ? data.message.trim().slice(0, 180)
          : 'Native save sync status changed.';
        setScummVMSaveSyncState({ status, message });
        return;
      }
      if (data.type === 'loading-progress') {
        const rawMessage = typeof data.message === 'string' && data.message.trim().length > 0
          ? data.message
          : 'Preparing game…';
        let nextPercent = Math.max(0, Math.min(97, Number.isFinite(data.progress) ? Math.round(data.progress) : 8));
        let nextMessage = rawMessage.replace(/\s+-\d+%$/, '');
        if (systemId === 'quake') {
          if (/^loading emulator/i.test(rawMessage)) {
            nextPercent = Math.min(nextPercent, 89);
            nextMessage = 'Mounting Quake data and music…';
          } else if (/^starting /i.test(rawMessage)) {
            nextMessage = 'Starting Quake…';
          }
        }
        setLoadingProgress((current) => ({
          percent: Math.max(current.percent, nextPercent),
          message: nextPercent < current.percent ? current.message : nextMessage,
        }));
        return;
      }
      if (data.type === "game-started") {
        installPlayerToolbarExtensions();
        if (!isPlayerFrameReady()) {
          setLoadingProgress((current) => ({
            percent: Math.max(current.percent, 98),
            message: 'Waiting for first playable frame…',
          }));
          return;
        }
        if (loadingFallbackTimerRef.current) {
          window.clearTimeout(loadingFallbackTimerRef.current);
          loadingFallbackTimerRef.current = null;
        }
        const revealDelayMs = getLoaderRevealDelayMs();
        clearDosBootPauseTimer();
        if (systemId === 'dos' && shouldUseCommandAndConquerBootPause(gameId)) {
          const pauseToken = dosBootPauseTokenRef.current;
          try {
            withDosIframeEmulator((emulator) => emulator.pause?.(true));
          } catch (error) {
            console.warn('[EmuHub Player] Failed to pause Command & Conquer boot window:', error);
          }
          dosBootPauseTimerRef.current = window.setTimeout(() => {
            if (dosBootPauseTokenRef.current !== pauseToken) return;
            dosBootPauseTimerRef.current = null;
            try {
              withDosIframeEmulator((emulator) => emulator.play?.(true));
            } catch (error) {
              console.warn('[EmuHub Player] Failed to resume Command & Conquer boot window:', error);
            }
          }, Math.max(2000, revealDelayMs));
        }
        revealPlayerSurface(revealDelayMs);
        setDosSwapBusy(false);
        setDosRestartPromptVisible(false);
        if (!requiresManualKeyboardFocus) {
          window.setTimeout(() => focusPlayerFrame(), Math.max(0, revealDelayMs - 50));
        }
        return;
      }
      if (data.type === "dos-disc-swap-status") {
        const status = typeof data.status === "string" ? data.status : "";
        if (status === "start") {
          setDosSwapBusy(true);
          setDosSwapError(null);
          return;
        }
        if (status === "active") {
          if (typeof data.bootMedia === "string" && data.bootMedia.trim()) {
            const normalizedBootMedia = normalizeDosBootMediaValue(data.bootMedia);
            // A selected-only restart reports a mount, not a live disk-swap completion.
            if (data.redAlertMounted === true) {
              const frame = containerRef.current as unknown as HTMLIFrameElement | null;
              if (systemId !== "dos" || !frame?.contentWindow || event.origin !== window.location.origin || event.source !== frame.contentWindow) return;
              const query = new URL(frame.src, window.location.origin).searchParams;
              if (query.get("launchId") !== data.launchId || normalizeDosBootMediaValue(query.get("dosBootMedia") || "") !== normalizedBootMedia) return;
              setDosSwapBusy(false);
              setDosSwapError(null);
            }
            setDosRuntimeDisc(normalizedBootMedia);
          }
          return;
        }
        if (status === "success") {
          setDosSwapBusy(false);
          setDosSwapError(null);
          if (typeof data.bootMedia === "string" && data.bootMedia.trim()) {
            setDosRuntimeDisc(normalizeDosBootMediaValue(data.bootMedia));
          }
          return;
        }
        if (status === "prepared") {
          setDosSwapBusy(false);
          setDosSwapError(null);
          return;
        }
        if (status === "error") {
          setDosSwapBusy(false);
          setDosSwapError(typeof data.message === "string" && data.message.trim()
            ? data.message
            : "Disc swap failed.");
        }
      }
    };
    window.addEventListener('message', handlePlayerMessage);
    return () => window.removeEventListener('message', handlePlayerMessage);
  }, [
    clearDosBootPauseTimer,
    clientRuntimeFamily,
    exitGame,
    focusPlayerFrame,
    gameId,
    getLoaderRevealDelayMs,
    installPlayerToolbarExtensions,
    isPlayerFrameReady,
    launchId,
    requiresManualKeyboardFocus,
    revealPlayerSurface,
    systemId,
    toggleGameFullscreen,
    withDosIframeEmulator,
  ]);

  useEffect(() => () => {
    if (loadingFallbackTimerRef.current) {
      window.clearTimeout(loadingFallbackTimerRef.current);
      loadingFallbackTimerRef.current = null;
    }
    if (loadingProbeTimerRef.current) {
      window.clearInterval(loadingProbeTimerRef.current);
      loadingProbeTimerRef.current = null;
    }
    if (dosBootstrapPollTimerRef.current) {
      window.clearInterval(dosBootstrapPollTimerRef.current);
      dosBootstrapPollTimerRef.current = null;
    }
    if (dosBootstrapTimeoutsRef.current.length) {
      dosBootstrapTimeoutsRef.current.forEach((timeoutId) => window.clearTimeout(timeoutId));
      dosBootstrapTimeoutsRef.current = [];
    }
  }, []);

  useEffect(() => {
    dosBootstrapArmedRef.current = '';
    if (dosBootstrapPollTimerRef.current) {
      window.clearInterval(dosBootstrapPollTimerRef.current);
      dosBootstrapPollTimerRef.current = null;
    }
    if (dosBootstrapTimeoutsRef.current.length) {
      dosBootstrapTimeoutsRef.current.forEach((timeoutId) => window.clearTimeout(timeoutId));
      dosBootstrapTimeoutsRef.current = [];
    }
  }, [launchId, playerSrc]);

  useEffect(() => {
    if (systemId !== 'dos' || !playerSrc || !launchId) return;
    const iframe = containerRef.current as unknown as HTMLIFrameElement | null;
    if (!iframe) return;
    const pollStartedAt = window.performance.now();

    const clearBootstrapTimers = () => {
      if (dosBootstrapPollTimerRef.current) {
        window.clearInterval(dosBootstrapPollTimerRef.current);
        dosBootstrapPollTimerRef.current = null;
      }
      if (dosBootstrapTimeoutsRef.current.length) {
        dosBootstrapTimeoutsRef.current.forEach((timeoutId) => window.clearTimeout(timeoutId));
        dosBootstrapTimeoutsRef.current = [];
      }
    };

    const dispatchIframeActivation = (win: Window, canvas: HTMLCanvasElement) => {
      const moduleRef = (win as Window & {
        EJS_emulator?: { Module?: { _ejs_set_keyboard_enabled?: (enabled: number) => void } };
      }).EJS_emulator?.Module;
      if (moduleRef && typeof moduleRef._ejs_set_keyboard_enabled === 'function') {
        try {
          moduleRef._ejs_set_keyboard_enabled(1);
          console.info('[EmuHub] DOS outer bootstrap keyboard enabled');
        } catch (error) {
          console.warn('[EmuHub] DOS outer bootstrap keyboard enable failed', error);
        }
      }
      try {
        win.focus?.();
        canvas.focus?.({ preventScroll: true });
      } catch (_error) {}
      const rect = canvas.getBoundingClientRect();
      const clientX = rect.left + Math.max(8, rect.width / 2);
      const clientY = rect.top + Math.max(8, rect.height / 2);
      const eventInit: MouseEventInit = {
        bubbles: true,
        cancelable: true,
        composed: true,
        button: 0,
        buttons: 1,
        clientX,
        clientY,
        screenX: clientX,
        screenY: clientY,
        view: win,
      };
      const pointerEventInit = {
        ...eventInit,
        pointerId: 1,
        pointerType: 'mouse',
        isPrimary: true,
      };
      try {
        const PointerCtor = (win as Window & { PointerEvent?: typeof PointerEvent }).PointerEvent;
        if (PointerCtor) {
          canvas.dispatchEvent(new PointerCtor('pointerdown', pointerEventInit));
          canvas.dispatchEvent(new PointerCtor('pointerup', pointerEventInit));
        }
        canvas.dispatchEvent(new win.MouseEvent('mousedown', eventInit));
        canvas.dispatchEvent(new win.MouseEvent('mouseup', eventInit));
        canvas.dispatchEvent(new win.MouseEvent('click', eventInit));
        console.info('[EmuHub] DOS outer bootstrap activation dispatched');
      } catch (error) {
        console.warn('[EmuHub] DOS outer bootstrap activation failed', error);
      }
    };

    const dispatchIframeKey = (
      win: Window,
      canvas: HTMLCanvasElement,
      spec: { key: string; code?: string; keyCode?: number }
    ) => {
      try {
        win.focus?.();
        canvas.focus?.({ preventScroll: true });
      } catch (_error) {}
      const legacyCode = Number(spec.keyCode || 0);
      const eventInit: KeyboardEventInit = {
        key: spec.key,
        code: spec.code || '',
        location: 0,
        repeat: false,
        bubbles: true,
        cancelable: true,
        composed: true,
      };
      const targets: EventTarget[] = [];
      if (win) targets.push(win);
      if (win.document) targets.push(win.document);
      if (win.document?.body) targets.push(win.document.body);
      if (canvas && !targets.includes(canvas)) targets.push(canvas);
      const activeElement = win.document?.activeElement;
      if (activeElement && !targets.includes(activeElement)) targets.push(activeElement);
      const KeyboardCtor = (win as Window & { KeyboardEvent: typeof KeyboardEvent }).KeyboardEvent;
      const buildForwardedEvent = (type: 'keydown' | 'keyup') => {
        const forwarded = new KeyboardCtor(type, eventInit);
        if (legacyCode > 0) {
          try {
            Object.defineProperty(forwarded, 'keyCode', { configurable: true, get: () => legacyCode });
            Object.defineProperty(forwarded, 'which', { configurable: true, get: () => legacyCode });
            Object.defineProperty(forwarded, 'charCode', { configurable: true, get: () => legacyCode });
          } catch (_error) {}
        }
        return forwarded;
      };
      try {
        for (const target of targets) {
          target.dispatchEvent(buildForwardedEvent('keydown'));
        }
        for (const target of targets) {
          target.dispatchEvent(buildForwardedEvent('keypress'));
        }
        for (const target of targets) {
          target.dispatchEvent(buildForwardedEvent('keyup'));
        }
        console.info('[EmuHub] DOS outer bootstrap key dispatched', spec.key);
      } catch (error) {
        console.warn('[EmuHub] DOS outer bootstrap key failed', spec.key, error);
      }
    };

    const armOuterDosBootstrap = () => {
      const frame = containerRef.current as unknown as HTMLIFrameElement | null;
      if (!frame) return false;
      try {
        const win = frame.contentWindow as (Window & {
          __emuhubDosBootstrapKeys?: Array<{ at: number; key: string; code?: string; keyCode?: number }>;
        }) | null;
        const doc = frame.contentDocument;
        if (!win || !doc) return false;
        const specs = Array.isArray(win.__emuhubDosBootstrapKeys) ? win.__emuhubDosBootstrapKeys : [];
        if (!specs.length) return false;
        const canvas = doc.querySelector('canvas') as HTMLCanvasElement | null;
        if (!canvas) return false;
        const bootstrapKey = `${launchId}:${specs.map((spec) => `${spec.at}:${spec.key}:${spec.code || ''}:${spec.keyCode || ''}`).join('|')}`;
        if (dosBootstrapArmedRef.current === bootstrapKey) {
          return true;
        }
        dosBootstrapArmedRef.current = bootstrapKey;
        clearBootstrapTimers();
        const orderedSpecs = [...specs].sort((left, right) => Number(left.at || 0) - Number(right.at || 0));
        const scheduleWave = (baseDelay: number, label: string) => {
          dosBootstrapTimeoutsRef.current.push(window.setTimeout(() => {
            const liveFrame = containerRef.current as unknown as HTMLIFrameElement | null;
            const liveWin = liveFrame?.contentWindow as Window | null;
            const liveCanvas = liveFrame?.contentDocument?.querySelector('canvas') as HTMLCanvasElement | null;
            if (!liveWin || !liveCanvas) return;
            console.info('[EmuHub] DOS outer bootstrap wave activation', label);
            dispatchIframeActivation(liveWin, liveCanvas);
          }, baseDelay));
          orderedSpecs.forEach((spec, index) => {
            const delay = baseDelay + ((index + 1) * 800);
            dosBootstrapTimeoutsRef.current.push(window.setTimeout(() => {
              const liveFrame = containerRef.current as unknown as HTMLIFrameElement | null;
              const liveWin = liveFrame?.contentWindow as Window | null;
              const liveCanvas = liveFrame?.contentDocument?.querySelector('canvas') as HTMLCanvasElement | null;
              if (!liveWin || !liveCanvas) return;
              console.info('[EmuHub] DOS outer bootstrap wave key', label, spec.key);
              dispatchIframeKey(liveWin, liveCanvas, spec);
            }, delay));
          });
        };
        [
          [0, 'primary'],
          [20000, 'retry-1'],
          [40000, 'retry-2'],
          [60000, 'retry-3'],
        ].forEach(([delay, label]) => scheduleWave(Number(delay), String(label)));
        console.info('[EmuHub] DOS outer bootstrap armed', { launchId, specs });
        return true;
      } catch (error) {
        console.warn('[EmuHub] DOS outer bootstrap poll failed', error);
        return false;
      }
    };

    dosBootstrapPollTimerRef.current = window.setInterval(() => {
      if (armOuterDosBootstrap()) {
        if (dosBootstrapPollTimerRef.current) {
          window.clearInterval(dosBootstrapPollTimerRef.current);
          dosBootstrapPollTimerRef.current = null;
        }
      }
    }, 500);

    return () => {
      clearBootstrapTimers();
    };
  }, [launchId, playerSrc, systemId]);

  return (
    <div className="relative h-screen w-screen bg-black">
      {saveChoice && <SaveChoice {...saveChoice} answer={decision => {
        setSaveChoice(null);
        saveChoice.answer(decision);
      }} />}
      <ControllerSupportPanel
        systemId={systemId}
        gameId={gameId}
        coreId={activeCore}
        cdiStick={webCdi && ['', 'cdi', 'same_cdi'].includes(activeCore) ? cdiStick : undefined}
        onCdiStickChange={(stick) => {
          setCdiStick(stick);
          try { localStorage.setItem(CDI_STICK_KEY, stick); } catch { /* Keep this session's selection. */ }
        }}
        inputMode={keyboardMode}
        open={controlsOpen && (!hidePlayerChrome || menuControlsOpen)}
        onOpenChange={(open) => {
          setControlsOpen(open);
          if (!open) setMenuControlsOpen(false);
          if (!open) window.setTimeout(focusPlayerFrame, 0);
        }}
        inputModeAvailable={isKeyboardToggleSystem}
        onInputModeChange={(mode) => {
          setControlsOpen(false);
          updateKeyboardMode(mode);
        }}
        onRequestControlMapping={openNativeControlMapping}
        pc88DirectionMode={systemId === 'pc88' ? pc88DirectionMode : undefined}
        onPc88DirectionModeChange={systemId === 'pc88' ? updatePc88DirectionMode : undefined}
        c64Joyport={systemId === 'c64' ? c64Joyport : undefined}
        onC64JoyportChange={systemId === 'c64' ? updateC64Joyport : undefined}
        plus4Joyport={systemId === 'plus4' ? plus4Joyport : undefined}
        onPlus4JoyportChange={systemId === 'plus4' ? updatePlus4Joyport : undefined}
        viceFastLoadEnabled={VICE_SYSTEM_IDS.has(systemId) ? viceFastLoadEnabled : undefined}
        onViceFastLoadChange={VICE_SYSTEM_IDS.has(systemId) ? updateViceFastLoad : undefined}
        displayAspect={systemId === 'quake2' ? quake2Aspect : undefined}
        onDisplayAspectChange={systemId === 'quake2' ? updateQuake2Aspect : undefined}
        onRequestFullscreen={systemId === 'quake2' ? requestPlayerFullscreen : undefined}
      />

      {playerMenuOpen && (
        <div className="emuhub-player-menu" style={playerMenuVars} role="dialog" aria-modal="true" aria-label="EmuHub game menu">
          <style>{playerMenuStyles}</style>
          <div className="emuhub-player-menu-panel" tabIndex={-1}>
            <header className="emuhub-player-menu-header">
              <p className="emuhub-player-menu-brand">EmuHub / Player 01</p>
              <h2 className="emuhub-player-menu-title">{playerMenuExitConfirm ? 'Exit game?' : 'Game menu'}</h2>
              <div className="emuhub-player-menu-bars" aria-hidden="true"><i /><i /><i /></div>
            </header>
            {playerMenuExitConfirm && <p className="emuhub-player-menu-description">Return to the EmuHub wheel? Unsaved game progress may be lost.</p>}
            <div className="emuhub-player-menu-options">
              {(playerMenuExitConfirm
                ? ['Keep playing', 'Exit to wheel']
                : ['Resume game', 'Controls & settings', 'Toggle fullscreen', 'Exit to wheel']
              ).map((label, index) => <button
                key={label}
                type="button"
                className="emuhub-player-menu-choice"
                data-selected={menuSelection === index ? 'true' : undefined}
                onClick={() => activateMenuChoice(index)}
              >
                <span className="emuhub-player-menu-number">0{index + 1}</span>
                <span>{label}</span>
                <span className="emuhub-player-menu-arrow" aria-hidden="true">▸</span>
              </button>)}
            </div>
            <footer className="emuhub-player-menu-footer"><b>D-PAD / STICK</b> MOVE &nbsp;·&nbsp; <b>B / CHOOSE</b> SELECT &nbsp;·&nbsp; <b>A / BACK</b> RETURN</footer>
          </div>
        </div>
      )}

      {systemId === 'scummvm' && !hidePlayerChrome && (
        <ScummVMPlayerTools
          syncState={scummVMSaveSyncState}
          mouseCaptureEnabled={mouseCaptureEnabled}
          onCommand={(command) => sendScummVMPlayerCommand(command)}
          onMouseCaptureChange={updateMouseCapturePreference}
          onExit={exitGame}
        />
      )}

      {/* Exit button */}
      {!hideExitChrome && (
        <button
          onClick={exitGame}
          data-emuhub-fire-tv-exit={enhancedFireTvClient ? 'true' : undefined}
          className={`absolute left-3 top-3 z-50 rounded-md border border-border/45 px-2.5 py-1 text-xs text-foreground transition-colors hover:bg-card active:scale-95 ${
            enhancedFireTvClient ? 'bg-black/90' : 'bg-card/75 backdrop-blur-sm'
          }`}
        >
          ← Exit
        </button>
      )}

      {systemId === 'odyssey2' && !hidePlayerChrome && (
        <label className="absolute top-4 right-4 z-50 flex items-center gap-2 rounded-md border border-border/50 bg-card/80 px-3 py-1.5 text-sm text-foreground backdrop-blur-sm">
          <span className="text-muted-foreground">Controller</span>
          <select
            value={odyssey2ControlSide}
            onChange={(event) => updateOdyssey2ControlSide(event.target.value as 'left' | 'right' | 'both')}
            className="rounded bg-transparent outline-none"
          >
            <option value="left">Left</option>
            <option value="both">Both</option>
            <option value="right">Right (experimental)</option>
          </select>
        </label>
      )}

      {systemId === "dos" && !hidePlayerChrome && dosBootMediaOptions.length > 1 && loading && (
        <label
          className="absolute right-3 top-3 z-50 flex max-w-[min(18rem,calc(100vw-5rem))] items-center gap-1.5 rounded-lg border border-white/15 bg-slate-950/90 px-2 py-1 text-xs text-white shadow-lg backdrop-blur-md"
          data-testid="dos-startup-disc-control"
        >
          <span className="shrink-0 text-[10px] font-semibold uppercase tracking-[0.12em] text-slate-400">Disc</span>
          <select
            value={normalizeDosBootMediaValue(new URLSearchParams(currentSearch).get("dosBootMedia") || "")}
            onChange={(event) => updateDosBootMedia(event.target.value)}
            className="min-w-0 flex-1 truncate rounded-md border border-white/10 bg-slate-900 px-1.5 py-0.5 text-xs text-white outline-none transition-colors hover:bg-slate-800 focus:border-cyan-400/60"
            aria-label="Select DOS startup disc"
            style={{ colorScheme: "dark" }}
          >
            <option value="" className="bg-slate-950 text-white">Auto</option>
            {dosBootMediaOptions.map((option) => (
              <option key={option.path} value={option.path} className="bg-slate-950 text-white">
                {option.label}
              </option>
            ))}
          </select>
        </label>
      )}

      {systemId === "dos" && !hidePlayerChrome && dosBootMediaOptions.length > 1 && !loading && (
        <div
          className="pointer-events-none absolute right-3 top-3 z-50 flex max-w-[calc(100vw-1.5rem)] flex-col items-end gap-2"
          data-testid="dos-runtime-disc-control"
        >
          <div className="pointer-events-auto flex max-w-[min(18rem,calc(100vw-5rem))] items-center gap-1.5 rounded-lg border border-white/15 bg-slate-950/90 px-2 py-1 text-xs text-white shadow-lg backdrop-blur-md">
            <span className="shrink-0 text-[10px] font-semibold uppercase tracking-[0.12em] text-slate-400">Disc</span>
            <select
              value={selectedDosDiscValue}
              onChange={(event) => handleDosDiscSelection(event.target.value)}
              className="min-w-0 max-w-56 flex-1 truncate rounded-md border border-white/10 bg-slate-900 px-1.5 py-0.5 text-xs text-white outline-none transition-colors hover:bg-slate-800 focus:border-cyan-400/60 disabled:opacity-60"
              aria-label="DOS disc selector"
              disabled={dosSwapBusy}
              title={currentDosDiscLabel}
              style={{ colorScheme: "dark" }}
            >
              {dosBootMediaOptions.map((option) => (
                <option key={option.path} value={option.path} className="bg-slate-950 text-white">
                  {option.label}
                </option>
              ))}
            </select>
          </div>
          {dosSwapBusy && (
            <div className="pointer-events-auto rounded-md border border-white/15 bg-slate-950/90 px-2.5 py-1 text-xs text-slate-300 shadow-lg backdrop-blur-md">
              Staging disc…
            </div>
          )}
          {dosSwapError && (
            <div className="pointer-events-auto max-w-72 rounded-md border border-red-400/40 bg-slate-950/95 px-3 py-1 text-xs text-red-200 shadow-lg backdrop-blur-md">
              {dosSwapError}
            </div>
          )}
          {dosRestartPromptVisible && !dosSwapBusy && (
            <div className="pointer-events-auto w-[min(20rem,calc(100vw-1.5rem))] rounded-xl border border-white/15 bg-slate-950/95 px-4 py-3 text-xs text-white shadow-2xl backdrop-blur-md">
              <div className="px-1 pt-1 font-semibold text-white">Switch to {currentDosDiscLabel}?</div>
              <div className="mt-1.5 space-y-0.5 px-1 leading-relaxed text-slate-200">
                {shouldUseDosRuntimeSwap && shouldUseDosFastCoreRestart ? (
                  <>
                    <p>{currentDosDiscLabel} can be mounted now without a full reload.</p>
                    <p>Restart the core now for the same fast in-session reboot as the manual button.</p>
                  </>
                ) : shouldUseDosRuntimeSwap ? (
                  <>
                    <p>{currentDosDiscLabel} is ready in this session.</p>
                    <p>Switch now, or keep the current disc active for the moment.</p>
                  </>
                ) : shouldUseDosFastCoreRestart ? (
                  <>
                    <p>{currentDosDiscLabel} will be used the next time the core restarts.</p>
                    <p>The current session stays on its active disc until then.</p>
                  </>
                ) : (
                  <>
                    <p>{currentDosDiscLabel} is ready for the next restart.</p>
                    <p>Restart the core when you want to boot from that disc.</p>
                  </>
                )}
              </div>
              <div className="mt-2.5 flex items-center justify-end gap-2 px-1 pt-1">
                <button
                  type="button"
                  onClick={() => confirmDosDiscSelection(false)}
                  className="rounded-md border border-white/15 bg-white/5 px-2.5 py-1 text-xs text-slate-200 transition-colors hover:bg-white/10"
                >
                  Not now
                </button>
                <button
                  type="button"
                  onClick={() => confirmDosDiscSelection(true)}
                  className="rounded-md border border-amber-300/30 bg-amber-400/90 px-2.5 py-1 text-xs font-medium text-black transition-colors hover:bg-amber-300"
                >
                  {shouldUseDosFastCoreRestart ? "Restart core now" : shouldUseDosRuntimeSwap ? "Switch now" : "Restart core now"}
                </button>
              </div>
            </div>
          )}
        </div>
      )}
      {loading && !error && !(systemId === 'cdi' && playerRevealed) && (
        <div
          className={`absolute inset-0 z-40 flex items-center justify-center overflow-hidden ${systemId === 'dos' && loadingProgress.percent >= 96 ? 'bg-background/78 backdrop-blur-[2px]' : 'bg-[#020611]'}`}
        >
          <div className="pointer-events-none absolute inset-0">
            <div
              data-player-loading-backdrop
              className={`absolute inset-0 ${systemId === 'dos' && loadingProgress.percent >= 96 ? 'opacity-20' : ''}`}
              style={{
                backgroundImage: `linear-gradient(180deg, rgba(2, 6, 17, .27), rgba(2, 6, 17, .52)), url("${loaderArtwork.background}")${loaderArtwork.systemBackground ? `, url("${loaderArtwork.systemBackground}")` : ''}${loaderArtwork.background === WEB_LOADER_THEME_BACKGROUND ? '' : `, url("${WEB_LOADER_THEME_BACKGROUND}")`}`,
                backgroundPosition: 'center',
                backgroundRepeat: 'no-repeat',
                backgroundSize: 'cover',
              }}
            />
            <div className="absolute inset-0 bg-[radial-gradient(circle_at_50%_38%,rgba(2,6,17,0.48),transparent_62%)]" />
            <div className="absolute left-1/2 top-[35%] h-px w-[min(72vw,46rem)] -translate-x-1/2 bg-[linear-gradient(90deg,transparent,rgba(59,130,246,0.5),rgba(245,158,11,0.32),transparent)] blur-[2px]" />
            <div className="absolute left-1/2 top-[60%] h-px w-[min(56vw,34rem)] -translate-x-1/2 bg-[linear-gradient(90deg,transparent,rgba(14,165,233,0.24),transparent)] blur-[3px]" />
          </div>
          <div className={`relative flex w-full flex-col items-center text-center ${webosTvClient ? 'max-w-[80rem] gap-10 px-16' : 'max-w-3xl gap-6 px-6'}`}>
            <img
              src="/retro-paradise-lockup.webp"
              alt="EmuHub"
              className={`h-auto object-contain drop-shadow-[0_20px_38px_rgba(37,99,235,0.22)] ${webosTvClient ? 'w-[42vw] max-w-[42rem]' : 'w-full max-w-[22rem]'}`}
            />
            {(loaderArtworkMode === 'theme' || loaderArtworkMode === 'game') && launchArt?.sources?.length ? (
              <LogoReadabilityHalo className={webosTvClient ? 'h-[22rem] w-[72vw] max-w-6xl' : 'min-h-[9rem] min-w-[18rem] max-w-[44rem]'}>
                <img
                  src={launchArt.sources[0]}
                  alt={launchArt.title || 'Game logo'}
                  className={`relative z-10 object-contain drop-shadow-[0_0_3px_rgba(255,255,255,0.98)] drop-shadow-[0_0_18px_rgba(255,255,255,0.5)] drop-shadow-[0_0_34px_rgba(147,197,253,0.28)] drop-shadow-[0_18px_30px_rgba(0,0,0,0.5)] ${webosTvClient ? 'h-full w-full' : 'max-h-48 max-w-full md:max-h-56'}`}
                  onError={(event) => {
                    const img = event.currentTarget;
                    const currentIndex = Number(img.dataset.launchArtIndex || '0');
                    const nextIndex = currentIndex + 1;
                    if (nextIndex >= launchArt.sources.length) {
                      img.style.display = 'none';
                      return;
                    }
                    img.dataset.launchArtIndex = String(nextIndex);
                    img.src = launchArt.sources[nextIndex];
                  }}
                />
              </LogoReadabilityHalo>
            ) : null}
            <div className={`flex w-full flex-col items-center ${webosTvClient ? 'max-w-4xl gap-5' : 'max-w-xl gap-3'}`}>
              {installing ? (
                <div className="flex items-center gap-3 font-semibold text-2xl text-white">
                  First-time setup
                  <span className="text-base tabular-nums text-cyan-300">{installing.step} / 4</span>
                </div>
              ) : <div className="flex items-end gap-3">
                <span className={`${webosTvClient ? 'text-7xl' : 'text-4xl md:text-5xl'} font-semibold tabular-nums text-white`}>
                  {loadingProgress.percent}
                </span>
                <span className={`${webosTvClient ? 'pb-2 text-lg' : 'pb-1 text-sm'} font-medium uppercase tracking-[0.34em] text-cyan-300/80`}>
                  Percent
                </span>
              </div>}
              {installing ? (
                <div className="flex w-full gap-2" aria-hidden="true">
                  {[1, 2, 3, 4].map(step => (
                    <div key={step} className={`h-2 flex-1 rounded-full ${step < installing.step ? 'bg-cyan-400' : step === installing.step ? 'bg-cyan-300 motion-safe:animate-pulse' : 'bg-white/15'}`} />
                  ))}
                </div>
              ) : (
              <div className={`relative w-full overflow-hidden rounded-full bg-white/10 shadow-[inset_0_1px_0_rgba(255,255,255,0.05)] ${webosTvClient ? 'h-5' : 'h-3'}`}>
                <div
                  className="absolute inset-y-0 left-0 rounded-full bg-[linear-gradient(90deg,rgba(34,211,238,0.92),rgba(59,130,246,0.95)_45%,rgba(244,114,182,0.88))] shadow-[0_0_22px_rgba(59,130,246,0.35)] transition-[width] duration-300 ease-out"
                  style={{ width: `${Math.max(4, loadingProgress.percent)}%` }}
                />
                <div
                  className="absolute inset-y-[1px] left-0 rounded-full bg-[linear-gradient(90deg,rgba(255,255,255,0.34),rgba(255,255,255,0.02))]"
                  style={{ width: `${Math.max(4, loadingProgress.percent)}%` }}
                />
              </div>
              )}
              <p role="status" className={`${webosTvClient ? 'text-lg tracking-[0.3em]' : 'text-[0.68rem] tracking-[0.4em]'} uppercase text-white/70`}>
                {setupLabel || 'Preparing launch sequence'}
              </p>
            </div>
            <div className={`flex flex-col items-center ${webosTvClient ? 'gap-4' : 'gap-2'}`}>
              {launchArt?.title && (
                <p className={`${webosTvClient ? 'max-w-5xl text-4xl' : 'max-w-2xl text-xl md:text-2xl'} text-balance text-center font-semibold tracking-[0.04em] text-white/96`}>
                  {launchArt.title}
                </p>
              )}
              <p className={`${webosTvClient ? 'text-2xl' : 'text-sm'} font-medium text-white/80 tabular-nums`}>
                {installing ? [installing.detail, `${Math.max(elapsed, installing.seconds)}s elapsed`].filter(Boolean).join(' · ') : loadingProgress.message}
              </p>
            </div>
              {!hideHostExitChrome && (
              <p className="text-muted-foreground/50 text-xs">
                Use Exit Game to leave this title
              </p>
              )}
          </div>
        </div>
      )}

      {error && (
        <div className="absolute inset-0 flex items-center justify-center z-40 bg-background">
          <div className="text-center space-y-4">
            <p className="text-destructive text-lg font-medium">
              {webosTvClient && error.includes('larger than the bounded LG TV runtime')
                ? 'Game exceeds LG TV runtime storage'
                : error.startsWith('This system runs on a native core.')
                  ? 'Native client required'
                : 'Failed to load game'}
            </p>
            <p className="text-muted-foreground text-sm max-w-md">{error}</p>
            <button
              onClick={exitGame}
              className="px-4 py-2 rounded-md bg-primary text-primary-foreground hover:bg-primary/90 transition-colors active:scale-95"
            >
              Back to games
            </button>
          </div>
        </div>
      )}

      {!error && playerSrc && (
        <>
          <iframe
            key={playerSrc}
            ref={containerRef as unknown as React.RefObject<HTMLIFrameElement>}
            src={playerSrc}
            title="Emulator Player"
            data-player-shell="true"
            style={showBezel ? bezel.viewport : undefined}
            className={`h-full w-full border-0 transition-opacity duration-200 ${playerRevealed ? 'opacity-100' : 'opacity-0'} ${requiresManualKeyboardFocus && !manualInputArmed ? 'pointer-events-none' : ''}`}
            allow="fullscreen; gamepad; keyboard-map"
            onLoad={() => {
              installPlayerToolbarExtensions();
              if (!requiresManualKeyboardFocus) {
                focusPlayerFrame();
              }
              if (loadingFallbackTimerRef.current) {
                window.clearTimeout(loadingFallbackTimerRef.current);
              }
              if (loadingProbeTimerRef.current) {
                window.clearInterval(loadingProbeTimerRef.current);
                loadingProbeTimerRef.current = null;
              }
              const probeFrameReady = () => {
                if (isPlayerFrameReady()) {
                  revealPlayerSurface(getLoaderRevealDelayMs());
                  return true;
                }
                return false;
              };
              loadingProbeTimerRef.current = window.setInterval(() => {
                if (probeFrameReady() && loadingProbeTimerRef.current) {
                  window.clearInterval(loadingProbeTimerRef.current);
                  loadingProbeTimerRef.current = null;
                }
              }, 500);
              loadingFallbackTimerRef.current = window.setTimeout(() => {
                setLoadingProgress((current) => ({
                  percent: current.percent,
                  message: ACTIVE_LOADING_TRANSFER_PATTERN.test(current.message)
                    ? current.message
                    : 'Still waiting for the first playable frame…',
                }));
                loadingFallbackTimerRef.current = null;
              }, 90000);
            }}
            tabIndex={0}
          />
          {showBezel && (
            <img
              src={bezel.url}
              alt=""
              aria-hidden="true"
              className={`pointer-events-none absolute inset-0 h-full w-full select-none object-contain ${bezel.viewport ? 'z-0' : 'z-20'}`}
              draggable={false}
              onError={() => setBezel(null)}
            />
          )}
          {requiresManualKeyboardFocus && !manualInputArmed && !loading && (
            <button
              type="button"
              className="absolute inset-0 z-30 flex items-end justify-center bg-transparent px-6 pb-8 text-center"
              onClick={() => {
                setManualInputArmed(true);
                window.setTimeout(() => focusPlayerFrame(), 0);
              }}
            >
              <span className="rounded-md border border-border/50 bg-card/85 px-4 py-2 text-sm text-foreground shadow-lg backdrop-blur-sm">
                Click game area to activate keyboard and mouse
              </span>
            </button>
          )}
        </>
      )}
    </div>
  );
}
