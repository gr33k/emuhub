export const LAST_SYSTEM_STORAGE_KEY = 'emuhub-last-system';
export const FAVORITES_SYSTEM_ID = '__favorites__';
export const DEFAULT_SYSTEM_FALLBACK_ID = 'arcade';

export interface SystemWheelReturnState {
  selectedSystemId: string;
  favoriteCount: number;
}

export function buildFavoritesSystemReturnState(favoriteCount: number): SystemWheelReturnState {
  return {
    selectedSystemId: FAVORITES_SYSTEM_ID,
    favoriteCount: Number.isSafeInteger(favoriteCount) && favoriteCount > 0 ? favoriteCount : 0,
  };
}

export function parseSystemWheelReturnState(value: unknown): SystemWheelReturnState | null {
  if (!value || typeof value !== 'object') return null;
  const candidate = value as Partial<SystemWheelReturnState>;
  if (candidate.selectedSystemId !== FAVORITES_SYSTEM_ID) return null;
  const favoriteCount = Number(candidate.favoriteCount);
  if (!Number.isSafeInteger(favoriteCount) || favoriteCount < 0) return null;
  return { selectedSystemId: FAVORITES_SYSTEM_ID, favoriteCount };
}

export function resolveInitialSystemId(
  systemIds: readonly string[],
  {
    lastSystem = '',
    configuredDefault = '',
    favoriteCount = 0,
  }: { lastSystem?: string; configuredDefault?: string; favoriteCount?: number } = {},
): string | null {
  if (lastSystem === FAVORITES_SYSTEM_ID && favoriteCount > 0) return FAVORITES_SYSTEM_ID;
  if (lastSystem && systemIds.includes(lastSystem)) return lastSystem;
  if (configuredDefault && systemIds.includes(configuredDefault)) return configuredDefault;
  if (systemIds.includes(DEFAULT_SYSTEM_FALLBACK_ID)) return DEFAULT_SYSTEM_FALLBACK_ID;
  return systemIds[0] || null;
}
