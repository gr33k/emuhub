export function wheelLetterGroup(label: string): string {
  const normalized = String(label || '').trim().toUpperCase();
  const match = normalized.match(/[A-Z0-9]/);
  return !match || /\d/.test(match[0]) ? '#' : match[0];
}

export function buildWheelLetterStarts(items: { label: string; navigationLabel?: string }[]) {
  const first = new Map<string, number>();
  items.forEach((item, index) => {
    const group = wheelLetterGroup(item.navigationLabel ?? item.label);
    if (!first.has(group)) first.set(group, index);
  });
  return [...first].sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0);
}

export function wheelLetterDestination(starts: [string, number][], label: string, direction: -1 | 1) {
  if (!starts.length) return 0;
  const current = starts.findIndex(([group]) => group === wheelLetterGroup(label));
  return starts[(Math.max(0, current) + direction + starts.length) % starts.length][1];
}
