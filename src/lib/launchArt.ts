import { assetUrl, gameLogoUrl } from '@/config/api';
import { slugifyGameId } from '@/lib/slug';
import { formatLaunchDisplayTitle } from './gamePresentation';

export type LaunchArt = {
  systemId: string;
  gameId: string;
  sources: string[];
  title: string;
};

export type LaunchRouteState = {
  launchArt: LaunchArt;
  launchGameKey: string;
};

export type LaunchBootArt = {
  source: string;
  fallbackSource: string;
};

export function resolveLaunchBootArt(pathname: string): LaunchBootArt | null {
  const match = String(pathname || '').match(/^\/play\/([^/]+)\/([^/?#]+)/);
  if (!match) return null;

  let systemId = '';
  let gameId = '';
  try {
    systemId = decodeURIComponent(match[1]);
    gameId = decodeURIComponent(match[2]);
  } catch {
    return null;
  }

  if (!/^[a-zA-Z0-9_.-]+$/.test(systemId) || systemId.includes('..')) return null;
  if (!gameId || gameId.length > 512 || gameId.includes('/') || gameId.includes('\\')) return null;

  return {
    source: `/api/launch-art/${encodeURIComponent(systemId)}/${encodeURIComponent(gameId)}`,
    fallbackSource: assetUrl('main', 'logo', `${systemId}.png`),
  };
}

export function buildLaunchRouteState(
  systemId: string,
  gameKey: string,
  title: string,
  hasLogo = true,
  game: { source_file?: unknown; platform?: unknown; logo_revision?: unknown } = {},
  defaults: { fds_language_label_mode?: unknown } = {},
): LaunchRouteState {
  const sources = [
    hasLogo ? gameLogoUrl(systemId, gameKey, game) : '',
    assetUrl('main', 'logo', `${systemId}.png`),
  ].filter(Boolean);

  return {
    launchGameKey: gameKey,
    launchArt: {
      systemId,
      gameId: slugifyGameId(gameKey),
      sources: Array.from(new Set(sources)),
      title: formatLaunchDisplayTitle(systemId, gameKey, { ...game, title }, defaults),
    },
  };
}

export function readLaunchGameKey(state: unknown, systemId: string, gameId: string): string {
  if (!readLaunchArt(state, systemId, gameId)) return '';
  const launchGameKey = (state as { launchGameKey?: unknown }).launchGameKey;
  if (typeof launchGameKey !== 'string') return '';
  const normalized = launchGameKey.trim();
  return normalized && normalized.length <= 1024 ? normalized : '';
}

export function readLaunchArt(state: unknown, systemId: string, gameId: string): LaunchArt | null {
  if (!state || typeof state !== 'object') return null;
  const launchArt = (state as { launchArt?: Partial<LaunchArt> }).launchArt;
  if (!launchArt || launchArt.systemId !== systemId || launchArt.gameId !== gameId) return null;
  if (!Array.isArray(launchArt.sources) || launchArt.sources.some((source) => typeof source !== 'string')) return null;
  return {
    systemId,
    gameId,
    sources: launchArt.sources.filter(Boolean),
    title: typeof launchArt.title === 'string' ? launchArt.title : '',
  };
}
