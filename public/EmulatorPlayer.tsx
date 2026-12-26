import { useEffect, useRef, useState, useCallback } from 'react';
import { useParams, useNavigate, useLocation } from 'react-router-dom';
import { assetUrl, fetchSystemConfig } from '@/config/api';
import { findGameKeyFromSlug } from '@/lib/slug';

const ODYSSEY2_CONTROL_SIDE_KEY = 'emuhub_odyssey2_control_side';
const MSX_KEYBOARD_MODE_STORAGE_PREFIX = 'emuhub_msx_keyboard_mode_';
type MsxKeyboardMode = 'raw' | 'retropad';
function resolveMsxKeyboardMode(value: string | null | undefined): MsxKeyboardMode | null {
  const normalized = String(value || '').trim().toLowerCase();
  if (normalized === 'retropad') return 'retropad';
  if (normalized === 'raw') return 'raw';
  return null;
}

function resolveMsxKeyboardModeFromSearch(search = ''): MsxKeyboardMode | null {
  try {
    return resolveMsxKeyboardMode(new URLSearchParams(search).get('keyboardMode'));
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
const HOST_EXIT_REQUIRES_SHIFT_SYSTEMS = new Set([
  'dos',
]);
const SYSTEM_ID_ALIASES: Record<string, string> = {
  segacd: 'segaCD',
};

function canonicalSystemId(systemId = '') {
  return SYSTEM_ID_ALIASES[systemId] || systemId;
}

const SIMPLE_LAUNCH_SYSTEMS = new Set([
  'nes',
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
const GAMEPAD_HOME_EXIT_SYSTEMS = new Set([
  'dos',
  'msx',
  'msx2',
  'pcecd',
  'scummvm',
  'quake',
  'wolf3d',
  'x1',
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

function prettifyGameDisplayTitle(rawTitle = '', fallbackKey = '') {
  const explicitTitle = String(rawTitle || '').trim();
  const fallback = String(fallbackKey || '').trim();
  const normalizeForCompare = (value: string) => value
    .toLowerCase()
    .replace(/\.[a-z0-9]{1,6}$/i, '')
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const candidate = explicitTitle || fallback;
  if (!candidate) return '';
  const shouldHumanize = !explicitTitle
    || normalizeForCompare(explicitTitle) === normalizeForCompare(fallback)
    || /\.[a-z0-9]{1,6}$/i.test(explicitTitle)
    || /[_-]/.test(explicitTitle);
  if (!shouldHumanize) return explicitTitle;

  const sanitized = candidate
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2')
    .replace(/(\d)([A-Z][a-z])/g, '$1 $2')
    .replace(/\.[a-z0-9]{1,6}$/i, '')
    .replace(/[_]+/g, ' ')
    .replace(/-/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (!sanitized) return candidate;
  if (!/[a-z]/i.test(sanitized)) return sanitized;

  return sanitized.replace(/\b([a-z])([a-z']*)\b/gi, (_match, first: string, rest: string) => {
    const lowerFirst = first.toLowerCase();
    const lowerRest = rest.toLowerCase();
    if (!lowerRest && lowerFirst === 'x') return 'X';
    return `${lowerFirst.toUpperCase()}${lowerRest}`;
  });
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

function sanitizeMsxCoreSettingsStorage(
  coreId: string,
  safeShader = 'crt-easymode.glslp',
  _keyboardMode: MsxKeyboardMode = 'raw',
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
      parsed.settings.shader = safeShader;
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
    } catch (_error) {}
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
  safeShader = 'crt-easymode.glslp',
  _keyboardMode: MsxKeyboardMode = 'raw',
) {
  if (typeof window === 'undefined' || !window.localStorage || !coreId) return [];
  const touched: string[] = [];
  for (const key of buildMsxCoreSettingsSeedKeys(coreId, resolvedGameKey, gameId)) {
    try {
      const raw = window.localStorage.getItem(key);
      const parsed = raw ? JSON.parse(raw) : {};
      const next = parsed && typeof parsed === 'object' ? parsed : {};
      next.settings = next.settings && typeof next.settings === 'object' ? next.settings : {};
      next.settings.shader = safeShader;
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
    } catch (_error) {}
  }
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

export default function EmulatorPlayer() {
const playerRevision = 'v273-quake-loader-timing';
  const { systemId: routeSystemId, gameId } = useParams<{ systemId: string; gameId: string }>();
  const systemId = canonicalSystemId(routeSystemId);
  const navigate = useNavigate();
  const location = useLocation();
  const currentSearch = location.search;
  const containerRef = useRef<HTMLDivElement>(null);
  const loadingFallbackTimerRef = useRef<number | null>(null);
  const loadingProbeTimerRef = useRef<number | null>(null);
  const loadingRevealTimerRef = useRef<number | null>(null);
  const loadingProgressHintTimerRef = useRef<number | null>(null);
  const dosBootPauseTimerRef = useRef<number | null>(null);
  const dosBootPauseTokenRef = useRef(0);
  const dosBootstrapPollTimerRef = useRef<number | null>(null);
  const dosBootstrapTimeoutsRef = useRef<number[]>([]);
  const dosBootstrapArmedRef = useRef<string>('');
  const [loading, setLoading] = useState(true);
  const [playerRevealed, setPlayerRevealed] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [playerSrc, setPlayerSrc] = useState<string>('');
  const [launchId, setLaunchId] = useState<string>('');
  const [pointerCaptured, setPointerCaptured] = useState(false);
  const [launchArt, setLaunchArt] = useState<{ sources: string[]; title: string } | null>(null);
  const [loadingProgress, setLoadingProgress] = useState<{ percent: number; message: string }>({
    percent: 8,
    message: 'Loading emulator…',
  });
  const [manualInputArmed, setManualInputArmed] = useState(false);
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
  const [msxKeyboardMode, setMsxKeyboardMode] = useState<MsxKeyboardMode>(() => {
    try {
      const explicitMode = resolveMsxKeyboardModeFromSearch(window.location.search);
      if (explicitMode) return explicitMode;
      return resolveMsxKeyboardMode(localStorage.getItem(`${MSX_KEYBOARD_MODE_STORAGE_PREFIX}msx`)) || 'raw';
    } catch {
      return 'raw';
    }
  });
  const homeCount = useRef(0);
  const homeTimer = useRef<number | null>(null);
  const lastGuidePressed = useRef<Record<number, boolean>>({});
  const isMsxKeyboardToggleSystem = systemId === 'msx' || systemId === 'msx2';
  const requiresManualKeyboardFocus = RAW_KEYBOARD_FOCUS_SENSITIVE_SYSTEMS.has(systemId) && msxKeyboardMode === 'raw';
  const RAW_KEYBOARD_FORWARD_SYSTEMS = new Set([
    'amstradcpc',
    'c64',
    'c128',
    'msx',
    'msx2',
    'p2000',
    'pc88',
    'pet',
    'plus4',
    'quake',
    'scummvm',
    'segaSaturn',
    'vic20',
    'x1',
    'zx81',
    'zxspectrum',
  ]);
  const PCECD_KEY_CODES: Record<string, number> = {
    Enter: 13,
    NumpadEnter: 13,
    ShiftLeft: 16,
    ShiftRight: 16,
    ArrowUp: 38,
    ArrowDown: 40,
    ArrowLeft: 37,
    ArrowRight: 39,
    KeyX: 88,
    KeyZ: 90,
  };

  const exitGame = useCallback(() => {
    navigate(`/system/${systemId}`);
  }, [navigate, systemId]);

  const getLoaderRevealDelayMs = useCallback(() => {
    if (systemId === 'dos') {
      return shouldUseExtendedDosLoaderReveal(gameId) ? 2200 : 900;
    }
    if (systemId === 'scummvm') return 300;
    return 150;
  }, [gameId, systemId]);

  const revealPlayerSurface = useCallback((delayMs = 0) => {
    if (loadingProgressHintTimerRef.current) {
      window.clearInterval(loadingProgressHintTimerRef.current);
      loadingProgressHintTimerRef.current = null;
    }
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
    sanitizeMsxCoreSettingsStorage('bluemsx', 'crt-easymode.glslp', msxKeyboardMode);
    sanitizeMsxCoreSettingsStorage('fmsx', 'crt-easymode.glslp', msxKeyboardMode);
  }, [systemId, gameId, msxKeyboardMode]);

  const focusPlayerFrame = useCallback(() => {
    const iframe = containerRef.current as unknown as HTMLIFrameElement | null;
    if (!iframe) return;
    iframe.focus();
    iframe.contentWindow?.focus();
  }, []);

  // Triple-press guide/home button to exit.
  // Keep this away from the simple console lane so extra buttons on Bluetooth
  // pads like 8BitDo do not interfere with normal gameplay or remapping.
  useEffect(() => {
    if (!GAMEPAD_HOME_EXIT_SYSTEMS.has(systemId)) {
      lastGuidePressed.current = {};
      homeCount.current = 0;
      if (homeTimer.current) {
        clearTimeout(homeTimer.current);
        homeTimer.current = null;
      }
      return;
    }
    const poll = setInterval(() => {
      const gamepads = navigator.getGamepads?.();
      if (!gamepads) return;
      for (const [index, gp] of Array.from(gamepads).entries()) {
        if (!gp) continue;
        const guidePressed = !!(gp.buttons[16]?.pressed || gp.buttons[17]?.pressed);
        const previouslyPressed = !!lastGuidePressed.current[index];
        lastGuidePressed.current[index] = guidePressed;
        if (guidePressed && !previouslyPressed) {
          homeCount.current++;
          if (homeCount.current >= 3) {
            exitGame();
            return;
          }
          if (homeTimer.current) clearTimeout(homeTimer.current);
          homeTimer.current = window.setTimeout(() => {
            homeCount.current = 0;
          }, 1500);
        }
      }
    }, 100);
    return () => {
      clearInterval(poll);
      lastGuidePressed.current = {};
    };
  }, [exitGame, systemId]);

  // Keyboard escape to exit
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (systemId === 'scummvm' || systemId === 'quake' || systemId === 'msx' || systemId === 'msx2') return;
      if (e.key !== 'Escape') return;
      if ((requiresManualKeyboardFocus || HOST_EXIT_REQUIRES_SHIFT_SYSTEMS.has(systemId)) && !e.shiftKey) return;
      exitGame();
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [exitGame, requiresManualKeyboardFocus, systemId]);

  // Some iframe-hosted runtimes still depend on receiving raw keyboard events
  // in the player document even when focus handling is flaky. Forward a clean
  // copy of those events into the iframe for the affected systems.
  useEffect(() => {
    if (systemId !== 'pcecd') return;
    const editableTags = new Set(['INPUT', 'TEXTAREA', 'SELECT']);
    const isEditableTarget = (target: EventTarget | null) => {
      const el = target as HTMLElement | null;
      if (!el) return false;
      if (editableTags.has(el.tagName)) return true;
      return Boolean(el.isContentEditable || el.closest?.('[contenteditable="true"]'));
    };
    const handlePcecdKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey) return;
      if (isEditableTarget(event.target)) return;
      const keyCode = PCECD_KEY_CODES[event.code] || PCECD_KEY_CODES[event.key];
      if (!keyCode) return;
      const iframe = containerRef.current as HTMLIFrameElement | null;
      const win = iframe?.contentWindow as (Window & {
        __emuhubPcecdHandleKey?: (type: string, keyCode: number, repeat?: boolean) => boolean;
      }) | null;
      if (!win?.__emuhubPcecdHandleKey?.(event.type, keyCode, event.repeat)) return;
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
    if (!systemId || !RAW_KEYBOARD_FORWARD_SYSTEMS.has(systemId)) return;
    const isMsxSystem = systemId === 'msx' || systemId === 'msx2';
    if (isMsxSystem && msxKeyboardMode !== 'raw') return;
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
        const legacyCode = (typeof event.keyCode === 'number' && event.keyCode > 0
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
        const targets: EventTarget[] = [];
        if (win) targets.push(win);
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
          if (!handled || forwarded.defaultPrevented) {
            consumed = true;
          }
        }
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
  }, [msxKeyboardMode, systemId]);

  // Resolve slugged game route to an isolated player document.
  useEffect(() => {
    let cancelled = false;

    async function init() {
      try {
        if (!systemId || !gameId) return;
        const config = await fetchSystemConfig(systemId);
        const resolvedGameKey = findGameKeyFromSlug(config.items || {}, gameId);

        if (!resolvedGameKey) {
          throw new Error(`Game ${gameId} not found`);
        }

        if (systemId === 'msx' || systemId === 'msx2') {
          sanitizeMsxCoreSettingsStorage('bluemsx', 'crt-easymode.glslp', msxKeyboardMode);
          sanitizeMsxCoreSettingsStorage('fmsx', 'crt-easymode.glslp', msxKeyboardMode);
          seedMsxCoreSettingsStorage('bluemsx', resolvedGameKey, gameId, 'crt-easymode.glslp', msxKeyboardMode);
          seedMsxCoreSettingsStorage('fmsx', resolvedGameKey, gameId, 'crt-easymode.glslp', msxKeyboardMode);
        } else if (systemId === 'quake') {
          sanitizeQuakeCoreSettingsStorage('tyrquake', resolvedGameKey, gameId);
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
        const artSources = [
          gameItem?.has_logo === false ? '' : assetUrl(systemId, 'logo', `${resolvedGameKey}.png`),
          assetUrl('main', 'logo', `${systemId}.png`),
        ].filter(Boolean);
        setLaunchArt({
          sources: Array.from(new Set(artSources)),
          title: prettifyGameDisplayTitle(String(gameItem?.title || ''), resolvedGameKey),
        });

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
              const manifestHref = new URL(manifestUrl, window.location.origin);
              const advertisedOptions = manifestHref.searchParams
                .getAll('bootMedia')
                .map((entryPath) => String(entryPath || ''))
                .filter(Boolean)
                .map((entryPath) => ({
                  path: normalizeDosBootMediaValue(entryPath),
                  label: formatDosBootMediaLabel(entryPath),
                }))
                .filter((option) => !isAutoLikeDosBootMediaValue(option.path) && !/^auto$/i.test(option.label))
                .filter((option, index, array) => (
                  array.findIndex((candidate) => candidate.path === option.path) === index
                ));
              if (advertisedOptions.length) {
                if (!cancelled) {
                  setDosBootMediaOptions(advertisedOptions);
                }
              } else {
                const manifestRes = await fetch(manifestUrl, { cache: 'no-store' });
                if (manifestRes.ok) {
                  const manifest = await manifestRes.json();
                  const entries = Array.isArray(manifest.entries) ? manifest.entries : [];
                  const opticalOptions = entries
                    .filter((entry) => entry && typeof entry.path === 'string')
                    .map((entry) => String(entry.path))
                    .filter((entryPath) => /(^|\/)(disc|discs|cd|cds)[^/]*\/.+\.(cue|iso|img)$/i.test(entryPath))
                    .map((entryPath) => ({
                      path: normalizeDosBootMediaValue(entryPath),
                      label: formatDosBootMediaLabel(entryPath),
                    }))
                    .filter((option) => !isAutoLikeDosBootMediaValue(option.path) && !/^auto$/i.test(option.label))
                    .filter((option, index, array) => (
                      array.findIndex((candidate) => candidate.path === option.path) === index
                    ));
                  if (!cancelled) {
                    setDosBootMediaOptions(opticalOptions);
                  }
                }
              }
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
        if (systemId === 'msx' || systemId === 'msx2') {
          query.set('keyboardMode', msxKeyboardMode);
        }
        if (debugEnabled) {
          query.set('emuhub_debug', '1');
          query.set('coreLog', 'debug');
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
          query.set('returnUrl', `/system/${encodeURIComponent(systemId)}`);
          query.set(
            'dolphinOptions',
            [
              'dolphin_skip_dupe_frames=disabled',
              'dolphin_vi_skip=disabled',
              'dolphin_efb_to_texture=enabled',
              'dolphin_xfb_to_texture_enable=enabled',
              'dolphin_store_xfb_to_texture=enabled',
            ].join(',')
          );
          for (const [key, value] of currentSearchParams.entries()) {
            if (!key.startsWith('dolphin')) continue;
            query.set(key, value);
          }
        }
        const src = `${playerDoc}?${query.toString()}`;
        if (systemId === 'gamecube') {
          window.location.replace(src);
          return;
        }
        setPlayerSrc(src);
        setError(null);
        setLoading(true);
        setLoadingProgress({
          percent: 8,
          message: 'Preparing launch…',
        });
      } catch (err) {
        if (!cancelled) setError(String(err));
      }
    }

    init();
    return () => {
      cancelled = true;
    };
  }, [playerRevision, systemId, gameId, odyssey2ControlSide, msxKeyboardMode, currentSearch, navigate, location.pathname, updateDosBootMedia]);

  const updateOdyssey2ControlSide = useCallback((value: 'left' | 'right' | 'both') => {
    setOdyssey2ControlSide(value);
    try {
      localStorage.setItem(ODYSSEY2_CONTROL_SIDE_KEY, value);
    } catch (_error) {}
  }, []);

  useEffect(() => {
    if (!isMsxKeyboardToggleSystem) return;
    try {
      const explicitMode = resolveMsxKeyboardModeFromSearch(currentSearch);
      const storedMode = resolveMsxKeyboardMode(localStorage.getItem(`${MSX_KEYBOARD_MODE_STORAGE_PREFIX}${systemId}`)) || 'raw';
      const nextMode = explicitMode || storedMode;
      setMsxKeyboardMode(nextMode);
      if (explicitMode && explicitMode !== storedMode) {
        localStorage.setItem(`${MSX_KEYBOARD_MODE_STORAGE_PREFIX}${systemId}`, explicitMode);
      }
    } catch {
      setMsxKeyboardMode('raw');
    }
  }, [currentSearch, isMsxKeyboardToggleSystem, systemId]);

  useEffect(() => {
    setPlayerRevealed(false);
    clearDosBootPauseTimer();
    if (loadingRevealTimerRef.current) {
      window.clearTimeout(loadingRevealTimerRef.current);
      loadingRevealTimerRef.current = null;
    }
  }, [clearDosBootPauseTimer, launchId, playerSrc]);

  useEffect(() => () => {
    clearDosBootPauseTimer();
    if (loadingRevealTimerRef.current) {
      window.clearTimeout(loadingRevealTimerRef.current);
      loadingRevealTimerRef.current = null;
    }
  }, [clearDosBootPauseTimer]);

  const updateMsxKeyboardMode = useCallback((value: MsxKeyboardMode) => {
    setMsxKeyboardMode(value);
    try {
      localStorage.setItem(`${MSX_KEYBOARD_MODE_STORAGE_PREFIX}${systemId}`, value);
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
    setPointerCaptured(false);
  }, [launchId, playerSrc, systemId]);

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
      if (data.type === 'pointer-lock') {
        setPointerCaptured(Boolean(data.active));
        return;
      }
      if (data.type === 'loading-progress') {
        const rawMessage = typeof data.message === 'string' && data.message.trim().length > 0
          ? data.message
          : 'Loading emulator…';
        let nextPercent = Math.max(0, Math.min(99, Number.isFinite(data.progress) ? Math.round(data.progress) : 8));
        let nextMessage = rawMessage;
        if (systemId === 'quake') {
          if (/^loading emulator/i.test(rawMessage)) {
            nextPercent = Math.min(nextPercent, 89);
            nextMessage = 'Mounting Quake data and music…';
          } else if (/^starting /i.test(rawMessage)) {
            nextMessage = 'Starting Quake…';
          }
        }
        setLoadingProgress({
          percent: nextPercent,
          message: nextMessage,
        });
        return;
      }
      if (data.type === "game-started") {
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
    focusPlayerFrame,
    gameId,
    getLoaderRevealDelayMs,
    launchId,
    requiresManualKeyboardFocus,
    revealPlayerSurface,
    systemId,
    withDosIframeEmulator,
  ]);

  useEffect(() => {
    if (!loading || playerRevealed || systemId !== 'quake') {
      if (loadingProgressHintTimerRef.current) {
        window.clearInterval(loadingProgressHintTimerRef.current);
        loadingProgressHintTimerRef.current = null;
      }
      return;
    }
    if (loadingProgressHintTimerRef.current) {
      window.clearInterval(loadingProgressHintTimerRef.current);
      loadingProgressHintTimerRef.current = null;
    }
    loadingProgressHintTimerRef.current = window.setInterval(() => {
      setLoadingProgress((current) => {
        const message = String(current.message || '');
        if (!/Mounting Quake data and music|Starting Quake|Loading emulator/i.test(message)) return current;
        const floor = /Starting Quake/i.test(message) ? 94 : 86;
        const ceiling = /Starting Quake/i.test(message) ? 98 : 93;
        const nextPercent = Math.max(floor, Math.min(ceiling, current.percent + 1));
        if (nextPercent === current.percent) return current;
        return { ...current, percent: nextPercent };
      });
    }, 1200);
    return () => {
      if (loadingProgressHintTimerRef.current) {
        window.clearInterval(loadingProgressHintTimerRef.current);
        loadingProgressHintTimerRef.current = null;
      }
    };
  }, [loading, playerRevealed, systemId]);

  useEffect(() => () => {
    if (loadingFallbackTimerRef.current) {
      window.clearTimeout(loadingFallbackTimerRef.current);
      loadingFallbackTimerRef.current = null;
    }
    if (loadingProbeTimerRef.current) {
      window.clearInterval(loadingProbeTimerRef.current);
      loadingProbeTimerRef.current = null;
    }
    if (loadingProgressHintTimerRef.current) {
      window.clearInterval(loadingProgressHintTimerRef.current);
      loadingProgressHintTimerRef.current = null;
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
      {/* Exit button */}
      {!pointerCaptured && (
        <button
          onClick={exitGame}
          className="absolute top-4 left-4 z-50 px-3 py-1.5 rounded-md bg-card/80 text-foreground text-sm border border-border/50 hover:bg-card transition-colors active:scale-95 backdrop-blur-sm"
        >
          ← Exit Game
        </button>
      )}

      {systemId === 'odyssey2' && (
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

      {systemId === "dos" && !pointerCaptured && dosBootMediaOptions.length > 1 && loading && (
        <label className="absolute top-4 right-4 z-50 flex items-center gap-2 rounded-md border border-border/50 bg-card/80 px-3 py-1.5 text-sm text-foreground backdrop-blur-sm">
          <span className="text-muted-foreground">Startup Disc</span>
          <select
            value={normalizeDosBootMediaValue(new URLSearchParams(currentSearch).get("dosBootMedia") || "")}
            onChange={(event) => updateDosBootMedia(event.target.value)}
            className="rounded bg-transparent outline-none"
            aria-label="Select DOS startup disc"
          >
            <option value="">Auto</option>
            {dosBootMediaOptions.map((option) => (
              <option key={option.path} value={option.path}>
                {option.label}
              </option>
            ))}
          </select>
        </label>
      )}

      {systemId === "dos" && !pointerCaptured && dosBootMediaOptions.length > 1 && !loading && (
        <div className="absolute top-4 right-4 z-50 flex flex-col items-end gap-2">
          <div className="flex items-center gap-2 rounded-md border border-border/60 bg-card/88 px-2.5 py-1.5 text-xs text-foreground shadow-lg backdrop-blur-md">
            <span className="text-muted-foreground">Disc</span>
            <select
              value={selectedDosDiscValue}
              onChange={(event) => handleDosDiscSelection(event.target.value)}
              className="max-w-48 truncate rounded bg-transparent outline-none"
              aria-label="DOS disc selector"
              disabled={dosSwapBusy}
            >
              {dosBootMediaOptions.map((option) => (
                <option key={option.path} value={option.path}>
                  {option.label}
                </option>
              ))}
            </select>
          </div>
          {dosSwapBusy && (
            <div className="rounded-md border border-border/50 bg-card/80 px-3 py-1 text-xs text-muted-foreground backdrop-blur-sm">
              Staging disc…
            </div>
          )}
          {dosSwapError && (
            <div className="max-w-72 rounded-md border border-red-500/40 bg-card/90 px-3 py-1 text-xs text-red-200 backdrop-blur-sm">
              {dosSwapError}
            </div>
          )}
          {dosRestartPromptVisible && !dosSwapBusy && (
            <div className="w-80 rounded-2xl border border-white/12 bg-black/84 px-5 pt-3 pb-3 text-xs text-white shadow-2xl backdrop-blur-md">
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
      {isMsxKeyboardToggleSystem && (
        <label className="absolute top-4 right-4 z-50 flex items-center gap-2 rounded-md border border-border/50 bg-card/80 px-3 py-1.5 text-sm text-foreground backdrop-blur-sm">
          <select
            value={msxKeyboardMode}
            onChange={(event) => updateMsxKeyboardMode(event.target.value as MsxKeyboardMode)}
            className="rounded bg-transparent outline-none"
          >
            <option value="raw">Real Keyboard</option>
            <option value="retropad">Gamepad Keys</option>
          </select>
        </label>
      )}

      {loading && !error && (
        <div
          className={`absolute inset-0 z-40 flex items-center justify-center overflow-hidden ${systemId === 'dos' && loadingProgress.percent >= 96 ? 'bg-background/78 backdrop-blur-[2px]' : 'bg-background'}`}
        >
          <div className="pointer-events-none absolute inset-0">
            <div className="absolute inset-0 bg-[linear-gradient(180deg,rgba(2,6,23,0.97),rgba(2,6,23,0.99)),linear-gradient(90deg,rgba(37,99,235,0.08),transparent_34%,rgba(245,158,11,0.06)_66%,transparent)]" />
            <div className="absolute left-1/2 top-[35%] h-px w-[min(72vw,46rem)] -translate-x-1/2 bg-[linear-gradient(90deg,transparent,rgba(59,130,246,0.5),rgba(245,158,11,0.32),transparent)] blur-[2px]" />
            <div className="absolute left-1/2 top-[60%] h-px w-[min(56vw,34rem)] -translate-x-1/2 bg-[linear-gradient(90deg,transparent,rgba(14,165,233,0.24),transparent)] blur-[3px]" />
          </div>
          <div className="relative flex w-full max-w-3xl flex-col items-center gap-6 px-6 text-center">
            {launchArt?.sources?.length ? (
              <div className="relative flex min-h-[9rem] min-w-[18rem] max-w-[44rem] items-center justify-center">
                <img
                  src={launchArt.sources[0]}
                  alt={launchArt.title || 'Game logo'}
                  className="relative z-10 max-h-48 max-w-full object-contain drop-shadow-[0_18px_30px_rgba(0,0,0,0.5)] md:max-h-56"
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
              </div>
            ) : (
              <img
                src="/emuhub-logo.png"
                alt="EmuHub"
                className="h-auto w-full max-w-[24rem] object-contain drop-shadow-[0_20px_38px_rgba(37,99,235,0.22)]"
              />
            )}
            <div className="flex w-full max-w-xl flex-col items-center gap-3">
              <div className="flex items-end gap-3">
                <span className="text-4xl font-semibold tabular-nums text-white md:text-5xl">
                  {loadingProgress.percent}
                </span>
                <span className="pb-1 text-sm font-medium uppercase tracking-[0.34em] text-cyan-300/80">
                  Percent
                </span>
              </div>
              <div className="relative h-3 w-full overflow-hidden rounded-full bg-white/10 shadow-[inset_0_1px_0_rgba(255,255,255,0.05)]">
                <div
                  className="absolute inset-y-0 left-0 rounded-full bg-[linear-gradient(90deg,rgba(34,211,238,0.92),rgba(59,130,246,0.95)_45%,rgba(244,114,182,0.88))] shadow-[0_0_22px_rgba(59,130,246,0.35)] transition-[width] duration-300 ease-out"
                  style={{ width: `${Math.max(4, loadingProgress.percent)}%` }}
                />
                <div
                  className="absolute inset-y-[1px] left-0 rounded-full bg-[linear-gradient(90deg,rgba(255,255,255,0.34),rgba(255,255,255,0.02))]"
                  style={{ width: `${Math.max(4, loadingProgress.percent)}%` }}
                />
              </div>
              <p className="text-[0.68rem] uppercase tracking-[0.4em] text-white/35">
                Preparing launch sequence
              </p>
            </div>
            <div className="flex flex-col items-center gap-2">
              {launchArt?.title && (
                <p className="max-w-2xl text-balance text-center text-xl font-semibold tracking-[0.04em] text-white/96 md:text-2xl">
                  {launchArt.title}
                </p>
              )}
              <p className="text-sm font-medium text-white/68">{loadingProgress.message}</p>
            </div>
              <p className="text-muted-foreground/50 text-xs">
                Use Exit Game to leave this title
              </p>
          </div>
        </div>
      )}

      {error && (
        <div className="absolute inset-0 flex items-center justify-center z-40 bg-background">
          <div className="text-center space-y-4">
            <p className="text-destructive text-lg font-medium">Failed to load game</p>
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
            className={`h-full w-full border-0 transition-opacity duration-200 ${playerRevealed ? 'opacity-100' : 'opacity-0'} ${requiresManualKeyboardFocus && !manualInputArmed ? 'pointer-events-none' : ''}`}
            allow="fullscreen; gamepad; keyboard-map"
            onLoad={() => {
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
                const iframe = containerRef.current as unknown as HTMLIFrameElement | null;
                if (!iframe) return false;
                try {
                  const doc = iframe.contentDocument;
                  const childWindow = iframe.contentWindow as (Window & { __emuhubGameStarted?: boolean }) | null;
                  if (!doc) return false;
                  const runtimeVisual = doc.querySelector('canvas, video') as HTMLElement | null;
                  if (!runtimeVisual) return false;
                  const rect = runtimeVisual.getBoundingClientRect();
                  if (rect.width < 64 && rect.height < 64) return false;
                  if (!childWindow?.__emuhubGameStarted) return false;
                  revealPlayerSurface(getLoaderRevealDelayMs());
                  return true;
                } catch {
                  return false;
                }
              };
              loadingProbeTimerRef.current = window.setInterval(() => {
                if (probeFrameReady() && loadingProbeTimerRef.current) {
                  window.clearInterval(loadingProbeTimerRef.current);
                  loadingProbeTimerRef.current = null;
                }
              }, 500);
              loadingFallbackTimerRef.current = window.setTimeout(() => {
                revealPlayerSurface(0);
                if (loadingProbeTimerRef.current) {
                  window.clearInterval(loadingProbeTimerRef.current);
                  loadingProbeTimerRef.current = null;
                }
                loadingFallbackTimerRef.current = null;
              }, 90000);
            }}
            tabIndex={0}
          />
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
