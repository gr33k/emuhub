export type ClientPerformanceProfile =
  'default' | 'legacy-fire-tv' | 'enhanced-fire-tv' | 'webos-tv' | 'ios-native';
export type ClientCoreLane =
  | 'web'
  | 'lg-webos'
  | 'fire-tv-legacy'
  | 'fire-tv-standard'
  | 'fire-tv-enhanced'
  | 'android'
  | 'ios'
  | 'desktop-windows'
  | 'desktop-macos';
export type ClientFamily =
  | 'web'
  | 'fire-tv'
  | 'ios'
  | 'android'
  | 'webos'
  | 'desktop-windows'
  | 'desktop-macos';
export type WebOsGameplayQuality = 'auto' | 'quality' | 'balanced' | 'performance';
export type WebOsCanvasMode = '1080p' | '720p' | '540p';

export interface ClientRuntimeProfile {
  family: ClientFamily;
  performance: ClientPerformanceProfile;
}

const FIRE_TV_CLIENT_PATTERN = /\bEmuHubFireTV\/[\w.-]+/i;
const LEGACY_FIRE_TV_PATTERN = /(?:\(AFTN\)|\bmodel=AFTN\b|\bdevice=needle\b|\bperformance=legacy\b)/i;
const ENHANCED_FIRE_TV_PATTERN = /(?:\bmodel=AFTMA08C15\b|\bdevice=karat\b|\bperformance=enhanced\b)/i;
const WEBOS_SESSION_MARKER_KEY = 'emuhub.client.webos';
const WEBOS_RELEASE_VERSION_SESSION_KEY = 'emuhub.client.webos.releaseVersion';
export const WEBOS_GAMEPLAY_QUALITY_STORAGE_KEY = 'emuhub.webos.gameplayQuality';
const WEBOS_AUTO_540P_SYSTEMS = new Set([
  '3do',
  'dreamcast',
  'jaguar',
  'pcfx',
  'psp',
  'segaSaturn',
]);
const WEBOS_AUTO_720P_SYSTEMS = new Set([
  'arcade',
  'fbneo',
  'gb',
  'gba',
  'gbc',
  'lynx',
  'n64',
  'nds',
  'nes',
  'ngp',
  'ngpc',
  'pce',
  'pcecd',
  'psx',
  'scummvm',
  'segaCD',
  'segaGG',
  'segaMD',
  'segaMS',
  'snes',
  'vb',
  'ws',
]);
const CLIENT_FAMILY_PATTERNS: Array<[ClientFamily, RegExp]> = [
  ['fire-tv', FIRE_TV_CLIENT_PATTERN],
  ['ios', /\bEmuHubIOS\/[\w.-]+/i],
  ['android', /\bEmuHubAndroid\/[\w.-]+/i],
  ['webos', /\bEmuHubWebOS\/[\w.-]+/i],
  ['desktop-windows', /\bEmuHubDesktopWindows\/[\w.-]+/i],
  ['desktop-macos', /\bEmuHubDesktopMacOS\/[\w.-]+/i],
];

function hasWebOsLaunchMarker(search = ''): boolean {
  try {
    const params = new URLSearchParams(String(search || '').replace(/^\?/, ''));
    return params.get('client') === 'webos' || params.get('shell') === 'lg-webos';
  } catch {
    return /\b(?:client=webos|shell=lg-webos)\b/i.test(String(search || ''));
  }
}

function webOsReleaseVersionFromSearch(search = ''): string {
  try {
    const params = new URLSearchParams(String(search || '').replace(/^\?/, ''));
    const version = String(params.get('clientVersion') || '').trim();
    return /^[0-9A-Za-z][0-9A-Za-z._-]{0,63}$/.test(version) ? version : '';
  } catch {
    return '';
  }
}

function hasIOSLaunchMarker(search = ''): boolean {
  try {
    const params = new URLSearchParams(String(search || '').replace(/^\?/, ''));
    return params.get('embeddedClient') === 'ios'
      || params.get('clientCoreLane') === 'ios'
      || params.get('clientPerformance') === 'ios-native';
  } catch {
    return /\b(?:embeddedClient=ios|clientCoreLane=ios|clientPerformance=ios-native)\b/i.test(
      String(search || ''),
    );
  }
}

export function detectClientRuntimeProfile(
  userAgent = '',
  search = '',
  persistedWebOsMarker = false,
): ClientRuntimeProfile {
  const normalized = String(userAgent || '');
  const family = hasWebOsLaunchMarker(search) || persistedWebOsMarker
    ? 'webos'
    : hasIOSLaunchMarker(search)
      ? 'ios'
      : CLIENT_FAMILY_PATTERNS.find(([, pattern]) => pattern.test(normalized))?.[0] || 'web';
  let performance: ClientPerformanceProfile = 'default';
  if (family === 'fire-tv') {
    if (LEGACY_FIRE_TV_PATTERN.test(normalized)) {
      performance = 'legacy-fire-tv';
    } else if (ENHANCED_FIRE_TV_PATTERN.test(normalized)) {
      performance = 'enhanced-fire-tv';
    }
  } else if (family === 'webos') {
    performance = 'webos-tv';
  } else if (family === 'ios') {
    performance = 'ios-native';
  }
  return { family, performance };
}

export function detectClientPerformanceProfile(
  userAgent = '',
  search = '',
  persistedWebOsMarker = false,
): ClientPerformanceProfile {
  return detectClientRuntimeProfile(userAgent, search, persistedWebOsMarker).performance;
}

export function getClientRuntimeProfile(): ClientRuntimeProfile {
  if (typeof navigator === 'undefined') return { family: 'web', performance: 'default' };
  let search = '';
  let persistedWebOsMarker = false;
  try {
    search = window.location.search || '';
  } catch {
    search = '';
  }
  try {
    if (hasWebOsLaunchMarker(search)) {
      window.sessionStorage?.setItem(WEBOS_SESSION_MARKER_KEY, '1');
      const releaseVersion = webOsReleaseVersionFromSearch(search);
      if (releaseVersion) {
        window.sessionStorage?.setItem(WEBOS_RELEASE_VERSION_SESSION_KEY, releaseVersion);
      }
      persistedWebOsMarker = true;
    } else {
      persistedWebOsMarker = window.sessionStorage?.getItem(WEBOS_SESSION_MARKER_KEY) === '1';
    }
  } catch {
    persistedWebOsMarker = false;
  }
  return detectClientRuntimeProfile(navigator.userAgent, search, persistedWebOsMarker);
}

export function getClientPerformanceProfile(): ClientPerformanceProfile {
  return getClientRuntimeProfile().performance;
}

export function getWebOsPackagedReleaseVersion(): string {
  if (typeof window === 'undefined') return '';
  try {
    const fromLaunch = hasWebOsLaunchMarker(window.location.search)
      ? webOsReleaseVersionFromSearch(window.location.search)
      : '';
    if (fromLaunch) {
      window.sessionStorage?.setItem(WEBOS_RELEASE_VERSION_SESSION_KEY, fromLaunch);
      return fromLaunch;
    }
    return String(window.sessionStorage?.getItem(WEBOS_RELEASE_VERSION_SESSION_KEY) || '');
  } catch {
    return '';
  }
}

export function normalizeWebOsGameplayQuality(value: unknown): WebOsGameplayQuality {
  const normalized = String(value || '').trim().toLowerCase();
  if (normalized === 'quality' || normalized === 'balanced' || normalized === 'performance') {
    return normalized;
  }
  return 'auto';
}

export function getWebOsGameplayQuality(): WebOsGameplayQuality {
  if (typeof window === 'undefined') return 'auto';
  try {
    return normalizeWebOsGameplayQuality(
      window.localStorage?.getItem(WEBOS_GAMEPLAY_QUALITY_STORAGE_KEY),
    );
  } catch {
    return 'auto';
  }
}

export function setWebOsGameplayQuality(value: WebOsGameplayQuality): WebOsGameplayQuality {
  const normalized = normalizeWebOsGameplayQuality(value);
  if (typeof window === 'undefined') return normalized;
  try {
    window.localStorage?.setItem(WEBOS_GAMEPLAY_QUALITY_STORAGE_KEY, normalized);
  } catch {
    // Storage can be unavailable in private or restricted TV sessions.
  }
  return normalized;
}

export function resolveWebOsCanvasMode(
  systemId = '',
  quality: WebOsGameplayQuality = getWebOsGameplayQuality(),
): WebOsCanvasMode {
  if (quality === 'quality') return '1080p';
  if (quality === 'balanced') return '720p';
  if (quality === 'performance') return '540p';
  if (WEBOS_AUTO_540P_SYSTEMS.has(systemId)) return '540p';
  if (WEBOS_AUTO_720P_SYSTEMS.has(systemId)) return '720p';
  return '1080p';
}

export function resolveClientCoreLane(profile: ClientRuntimeProfile): ClientCoreLane {
  if (profile.family === 'webos') return 'lg-webos';
  if (profile.family === 'fire-tv') {
    if (profile.performance === 'legacy-fire-tv') return 'fire-tv-legacy';
    if (profile.performance === 'enhanced-fire-tv') return 'fire-tv-enhanced';
    return 'fire-tv-standard';
  }
  if (profile.family === 'android') return 'android';
  if (profile.family === 'ios') return 'ios';
  if (profile.family === 'desktop-windows') return 'desktop-windows';
  if (profile.family === 'desktop-macos') return 'desktop-macos';
  return 'web';
}

export function getClientCoreLane(): ClientCoreLane {
  return resolveClientCoreLane(getClientRuntimeProfile());
}

export function resolveClientMediaUrl(
  sourceUrl: string,
  coreLane: ClientCoreLane = getClientCoreLane(),
  targetAspect?: number | null,
): string {
  if (!sourceUrl || coreLane !== 'lg-webos' || typeof window === 'undefined') return sourceUrl;
  try {
    const parsed = new URL(sourceUrl, window.location.origin);
    if (parsed.origin !== window.location.origin) return sourceUrl;
    if (!/^\/data\/[^/]+\/videos\/.+\.mp4$/i.test(parsed.pathname)) return sourceUrl;
    const normalizedAspect = Number.isFinite(targetAspect)
      ? Math.round(Number(targetAspect) * 1000)
      : 0;
    const nestedSource = normalizedAspect >= 500 && normalizedAspect <= 3000
      ? `${parsed.pathname}?fit=${normalizedAspect}`
      : parsed.pathname;
    const query = new URLSearchParams({ src: nestedSource });
    const revision = parsed.searchParams.get('v');
    if (revision) query.set('v', revision);
    return `/api/client-media/lg-webos/faststart?${query.toString()}`;
  } catch {
    return sourceUrl;
  }
}

export function isLegacyFireTvClient(): boolean {
  return getClientPerformanceProfile() === 'legacy-fire-tv';
}

export function applyClientPerformanceDocumentProfile(): ClientPerformanceProfile {
  const runtimeProfile = getClientRuntimeProfile();
  const profile = runtimeProfile.performance;
  if (typeof document !== 'undefined') {
    document.documentElement.dataset.emuhubClient = runtimeProfile.family;
    document.documentElement.dataset.emuhubPerformance = profile;
  }
  return profile;
}

export function applyClientPerformanceLaunchOverrides(
  query: URLSearchParams,
  profile: ClientPerformanceProfile = getClientPerformanceProfile(),
  coreLane: ClientCoreLane = getClientCoreLane(),
  webOsGameplayQuality: WebOsGameplayQuality = getWebOsGameplayQuality(),
): URLSearchParams {
  if (coreLane !== 'web') query.set('clientCoreLane', coreLane);
  if (profile === 'ios-native') {
    query.set('clientPerformance', profile);
    return query;
  }
  if (profile === 'enhanced-fire-tv' || profile === 'webos-tv') {
    query.set('clientPerformance', profile);
    if (!query.has('shader')) {
      const useWebOsGameBoyPalette = profile === 'webos-tv'
        && coreLane === 'lg-webos'
        && query.get('system') === 'gb'
        && webOsGameplayQuality === 'quality';
      if (profile === 'enhanced-fire-tv') query.set('shader', 'none');
      else if (useWebOsGameBoyPalette) query.set('shader', 'gb-palette-light.glslp');
    }
    if (profile === 'webos-tv' && coreLane === 'lg-webos' && !query.has('webosCanvas')) {
      query.set(
        'webosCanvas',
        resolveWebOsCanvasMode(query.get('system') || '', webOsGameplayQuality),
      );
    }
    if (
      profile === 'webos-tv'
      && coreLane === 'lg-webos'
      && query.get('system') === 'scummvm'
      && !query.has('scummAudio')
    ) {
      query.set(
        'scummAudio',
        webOsGameplayQuality === 'quality'
          ? 'mt32-full'
          : (webOsGameplayQuality === 'performance' ? 'adlib' : 'mt32-efficient'),
      );
    }
    return query;
  }
  if (profile !== 'legacy-fire-tv') return query;
  query.set('clientPerformance', profile);
  query.set('shader', 'none');
  query.set('opt.shader', 'disabled');
  query.set('opt.webgl2Enabled', 'disabled');
  return query;
}
