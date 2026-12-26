import type { SearchIndexItem } from '@/config/api';

export type WheelSearchScope = 'all' | 'system';
export type WheelSearchOrigin = 'system-wheel' | 'game-wheel';

export interface WheelSearchState {
  q: string;
  scope: WheelSearchScope;
  system: string;
  origin: WheelSearchOrigin;
}

export function normalizeWheelSearchText(value: string): string {
  return String(value || '')
    .replace(/\s+/g, ' ')
    .trim()
    .toUpperCase();
}

export function isWheelSearchScope(value: string | null | undefined): value is WheelSearchScope {
  return value === 'all' || value === 'system';
}

export function isWheelSearchOrigin(value: string | null | undefined): value is WheelSearchOrigin {
  return value === 'system-wheel' || value === 'game-wheel';
}

export function parseWheelSearchState(search: string, defaults: WheelSearchState): WheelSearchState {
  const params = new URLSearchParams(search || '');
  return {
    q: normalizeWheelSearchText(params.get('q') || defaults.q),
    scope: isWheelSearchScope(params.get('scope')) ? (params.get('scope') as WheelSearchScope) : defaults.scope,
    system: String(params.get('system') || defaults.system || '').trim(),
    origin: isWheelSearchOrigin(params.get('origin')) ? (params.get('origin') as WheelSearchOrigin) : defaults.origin,
  };
}

export function buildWheelSearchParams(state: WheelSearchState): URLSearchParams {
  const params = new URLSearchParams();
  const q = normalizeWheelSearchText(state.q);
  if (q) params.set('q', q);
  params.set('scope', state.scope);
  if (state.system) params.set('system', state.system);
  params.set('origin', state.origin);
  return params;
}

export function filterWheelSearchResults(
  index: SearchIndexItem[],
  state: WheelSearchState,
): SearchIndexItem[] {
  const needle = normalizeWheelSearchText(state.q).toLowerCase();
  return index.filter((entry) => {
    if (state.scope === 'system' && state.system && entry.systemId !== state.system) return false;
    if (!needle) return true;
    return (entry.searchText || String(entry.title || '').toLowerCase()).includes(needle);
  });
}

export function getWheelSearchOriginPath(state: Pick<WheelSearchState, 'origin' | 'system'>): string {
  if (state.origin === 'game-wheel' && state.system) return `/system/${encodeURIComponent(state.system)}`;
  return '/';
}
