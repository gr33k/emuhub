import type { ClientFamily } from './clientPerformance';

// Catalog visibility is separate from per-game Web qualification.
export function isSystemVisibleToClient(systemId: string, family: ClientFamily): boolean {
  // PS4 and PS5 catalog entries are exclusive to the separate PS5 native client for now.
  if (systemId.toLowerCase() === 'ps4' || systemId.toLowerCase() === 'ps5') return false;
  // Web can show a native-only catalog card; Windows and the separate PS5 client own native beta lanes.
  if (systemId.toLowerCase() === 'switch2') return family === 'web' || family === 'desktop-windows';
  // Switch is a browse-only beta on every client until Windows gameplay is qualified.
  if (systemId.toLowerCase() === 'xbox360') return family === 'desktop-windows' || family === 'web';
  return true;
}

export function isSystemVisibleOnWebWheel(
  nativeOnly: boolean,
  beta: boolean,
  showBetaSystems: boolean,
  showNativeSystems: boolean,
): boolean {
  if (nativeOnly) return showNativeSystems;
  return !beta || showBetaSystems;
}

export function getWebSystemStatusBadges(nativeOnly: boolean, beta: boolean): {
  badge?: string;
  badgeTone?: 'beta-stamp';
} {
  if (nativeOnly) {
    return { badge: 'Native', badgeTone: 'beta-stamp' };
  }
  return beta ? { badge: 'Beta', badgeTone: 'beta-stamp' } : {};
}
