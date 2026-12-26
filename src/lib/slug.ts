import { prettifyGameDisplayTitle } from './playerTitle';

export function slugifyGameId(value: string): string {
  return value
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/&/g, ' and ')
    .replace(/[^a-zA-Z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .replace(/-{2,}/g, '-')
    .toLowerCase();
}

export function buildGameRouteSlug<T extends Record<string, unknown>>(
  gameKey: string,
  rawTitle = '',
  items?: T,
): string {
  const friendlyTitle = prettifyGameDisplayTitle(rawTitle, gameKey);
  const friendlySlug = slugifyGameId(friendlyTitle);
  if (!friendlySlug || !items) return friendlySlug || slugifyGameId(gameKey);

  const matchingKeys = Object.entries(items)
    .filter(([key, value]) => {
      const title = value && typeof value === 'object' && 'title' in value
        ? String((value as { title?: unknown }).title || '')
        : '';
      return slugifyGameId(prettifyGameDisplayTitle(title, key)) === friendlySlug;
    })
    .map(([key]) => key)
    .sort((left, right) => left.localeCompare(right));

  const ordinal = matchingKeys.indexOf(gameKey);
  if (ordinal < 0) return friendlySlug;
  return ordinal === 0 ? friendlySlug : `${friendlySlug}-${ordinal + 1}`;
}

const GAME_SLUG_ALIASES: Record<string, string[]> = {
  'ad-cop-1997': ['a-d-cop-1997'],
  'red-alert-1997': ['command-and-conquer-red-alert-1997'],
  'full-throttle-dos': ['full-throttle-1995'],
};

function slugifyGameIdCollapsed(value: string): string {
  return value
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/&/g, ' and ')
    .replace(/['’]/g, '')
    .replace(/[^a-zA-Z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .replace(/-{2,}/g, '-')
    .toLowerCase();
}

function slugifyBaseGameId(value: string): string {
  return slugifyGameId(
    value
      .replace(/\s+v\d+(?:\.\d+)*/i, '')
      .replace(/\s*[\[(].*$/g, '')
      .trim()
  );
}

function slugifyBaseGameIdCollapsed(value: string): string {
  return slugifyGameIdCollapsed(
    value
      .replace(/\s+v\d+(?:\.\d+)*/i, '')
      .replace(/\s*[\[(].*$/g, '')
      .trim()
  );
}

export function findGameKeyFromSlug<T extends Record<string, unknown>>(items: T, candidate: string): string | null {
  if (!candidate) return null;
  if (candidate in items) return candidate;

  const decoded = decodeURIComponent(candidate);
  if (decoded in items) return decoded;

  const matches = Object.keys(items).filter((key) => {
    const canonical = slugifyGameId(key);
    const collapsed = slugifyGameIdCollapsed(key);
    return canonical === candidate || collapsed === candidate;
  });
  if (matches.length > 0) return matches[0];

  const normalizedCandidate = slugifyGameId(decoded);
  const collapsedCandidate = slugifyGameIdCollapsed(decoded);
  const friendlyEntries = Object.entries(items)
    .map(([key, value]) => {
      const title = value && typeof value === 'object' && 'title' in value
        ? String((value as { title?: unknown }).title || '')
        : '';
      return { key, slug: slugifyGameId(prettifyGameDisplayTitle(title, key)) };
    })
    .sort((left, right) => left.key.localeCompare(right.key));
  const exactFriendlyMatches = friendlyEntries.filter(({ slug }) => slug === normalizedCandidate);
  if (exactFriendlyMatches.length === 1) return exactFriendlyMatches[0].key;

  const ordinalMatch = normalizedCandidate.match(/^(.*)-(\d+)$/);
  if (ordinalMatch) {
    const ordinalMatches = friendlyEntries.filter(({ slug }) => slug === ordinalMatch[1]);
    const ordinal = Number(ordinalMatch[2]);
    if (ordinalMatches.length > 1 && ordinal >= 2 && ordinal <= ordinalMatches.length) {
      return ordinalMatches[ordinal - 1].key;
    }
  }

  if (exactFriendlyMatches.length > 1) return exactFriendlyMatches[0].key;

  const baseMatches = Object.entries(items).filter(([key, value]) => {
    const title = value && typeof value === 'object' && 'title' in value
      ? String((value as { title?: unknown }).title || '')
      : '';
    const slugs = [
      slugifyBaseGameId(key),
      slugifyBaseGameIdCollapsed(key),
      title ? slugifyBaseGameId(title) : '',
      title ? slugifyBaseGameIdCollapsed(title) : '',
    ].filter(Boolean);
    return slugs.includes(normalizedCandidate) || slugs.includes(collapsedCandidate);
  }).map(([key]) => key);
  const uniqueBaseMatches = Array.from(new Set(baseMatches));
  if (uniqueBaseMatches.length === 1) return uniqueBaseMatches[0];

  const prefixMatches = Object.entries(items).filter(([key, value]) => {
    const title = value && typeof value === 'object' && 'title' in value
      ? String((value as { title?: unknown }).title || '')
      : '';
    const slugs = [
      slugifyGameId(key),
      slugifyGameIdCollapsed(key),
      title ? slugifyGameId(title) : '',
      title ? slugifyGameIdCollapsed(title) : '',
    ].filter(Boolean);
    return slugs.some((slug) => (
      (normalizedCandidate && slug.startsWith(`${normalizedCandidate}-`))
      || (collapsedCandidate && slug.startsWith(`${collapsedCandidate}-`))
    ));
  }).map(([key]) => key);
  const uniquePrefixMatches = Array.from(new Set(prefixMatches));
  if (uniquePrefixMatches.length === 1) return uniquePrefixMatches[0];

  const aliasCandidates = GAME_SLUG_ALIASES[candidate] || GAME_SLUG_ALIASES[decoded] || [];
  if (aliasCandidates.length > 0) {
    const aliased = Object.keys(items).find((key) => {
      const canonical = slugifyGameId(key);
      const collapsed = slugifyGameIdCollapsed(key);
      return aliasCandidates.includes(canonical) || aliasCandidates.includes(collapsed);
    });
    if (aliased) return aliased;
  }

  return null;
}
