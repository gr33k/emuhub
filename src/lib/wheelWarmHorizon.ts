import type { ClientFamily } from './clientPerformance';

/** Keep web and Windows warm-up work proportional to the visible navigation horizon. */
export function wheelWarmHorizon(keys: string[], center: number, family: ClientFamily): string[] {
  if (family !== 'web' && family !== 'desktop-windows') {
    return keys.map((_, index) => index)
      .sort((a, b) => Math.abs(a - center) - Math.abs(b - center))
      .map(index => keys[index]);
  }
  const result: string[] = [];
  const limit = Math.min(family === 'desktop-windows' ? 64 : 420, keys.length);
  const pivot = Math.max(0, Math.min(keys.length - 1,
    Math.floor(Number.isFinite(center) ? center : 0)));
  for (let distance = 0; result.length < limit; distance += 1) {
    const left = pivot - distance;
    const right = pivot + distance;
    if (left >= 0 && left < keys.length) result.push(keys[left]);
    if (distance && right < keys.length && result.length < limit) result.push(keys[right]);
  }
  return result;
}
