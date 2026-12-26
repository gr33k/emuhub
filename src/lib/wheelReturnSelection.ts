import { findGameKeyFromSlug } from './slug';

export function findWheelReturnIndex<T extends { cloneof?: string }>(
  items: Record<string, T>,
  gameKeys: string[],
  requested: string,
): number {
  if (!requested || !gameKeys.length) return -1;
  let gameKey: string | null = null;
  try {
    gameKey = findGameKeyFromSlug(items, requested);
  } catch {
    return -1;
  }
  if (!gameKey) return -1;
  const parentKey = items[gameKey]?.cloneof;
  const visibleKey = parentKey && items[parentKey] ? parentKey : gameKey;
  return gameKeys.indexOf(visibleKey);
}
