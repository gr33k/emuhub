/** Return the center index followed by balanced circular neighbors. */
export function getCircularNeighborIndexes(length: number, centerIndex: number, radius: number): number[] {
  if (length <= 0) return [];
  const normalizedCenter = ((centerIndex % length) + length) % length;
  const indexes: number[] = [];
  const seen = new Set<number>();

  const add = (index: number) => {
    const normalized = ((index % length) + length) % length;
    if (seen.has(normalized)) return;
    seen.add(normalized);
    indexes.push(normalized);
  };

  add(normalizedCenter);
  for (let distance = 1; distance <= radius; distance += 1) {
    add(normalizedCenter - distance);
    add(normalizedCenter + distance);
  }
  return indexes;
}
