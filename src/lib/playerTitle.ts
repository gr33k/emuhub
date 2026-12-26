const KNOWN_GAME_FILE_EXTENSION_RE = /\.(?:7z|zip|rar|d88|u88|t88|dsk|adf|adz|hdf|lha|chd|cue|ccd|toc|iso|bin|rom|nes|sfc|smc|gb|gbc|gba|n64|z64|v64|nds|md|gen|sms|gg|pce|a26|a52|a78|col|int|vec|cas|tap|tzx|z80|prg|crt|d64|d71|d81|gcm|wbfs|rvz|wia|cso|pbp|pak|wad|dosz)$/i;

export function prettifyGameDisplayTitle(rawTitle = '', fallbackKey = '') {
  const stripTrailingCatalogId = (value: string) => value
    .replace(/(?:\s*\[[^\]]+\])+$/g, '')
    .trim();
  const decodeDisplayTitleToken = (value: string) => {
    const trimmed = String(value || '').trim();
    if (!trimmed) return '';
    const plusNormalized = trimmed.replace(/\+/g, ' ');
    try {
      return decodeURIComponent(plusNormalized);
    } catch {
      return plusNormalized
        .replace(/%20/gi, ' ')
        .replace(/%27/gi, "'")
        .replace(/%28/gi, '(')
        .replace(/%29/gi, ')')
        .replace(/%5B/gi, '[')
        .replace(/%5D/gi, ']');
    }
  };
  const collapseCatalogNoise = (value: string) => {
    const cleaned = value
      .replace(/\s*\[(?:!|b\d*|f\d*|h\d*|o\d*|p\d*|t\d*|x\d*)\]\s*/gi, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    const words = cleaned.split(' ');
    if (words.length >= 2 && words.length % 2 === 0) {
      const middle = words.length / 2;
      const left = words.slice(0, middle).join(' ');
      const right = words.slice(middle).join(' ');
      if (left.localeCompare(right, undefined, { sensitivity: 'accent' }) === 0) return left;
    }
    return cleaned;
  };
  const explicitTitle = collapseCatalogNoise(decodeDisplayTitleToken(rawTitle));
  const fallback = collapseCatalogNoise(decodeDisplayTitleToken(fallbackKey));
  const normalizeForCompare = (value: string) => value
    .toLowerCase()
    .replace(KNOWN_GAME_FILE_EXTENSION_RE, '')
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const candidate = explicitTitle || fallback;
  if (!candidate) return '';
  const shouldHumanize = !explicitTitle
    || normalizeForCompare(explicitTitle) === normalizeForCompare(fallback)
    || KNOWN_GAME_FILE_EXTENSION_RE.test(explicitTitle)
    || /[_-]/.test(explicitTitle);
  if (!shouldHumanize) return stripTrailingCatalogId(explicitTitle);

  const sanitized = candidate
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2')
    .replace(/(\d)([A-Z][a-z])/g, '$1 $2')
    .replace(KNOWN_GAME_FILE_EXTENSION_RE, '')
    .replace(/[_]+/g, ' ')
    .replace(/-/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (!sanitized) return candidate;
  if (!/[a-z]/i.test(sanitized)) return sanitized;

  const titleCased = sanitized.replace(/\b([a-z])([a-z']*)\b/gi, (_match, first: string, rest: string) => {
    const lowerFirst = first.toLowerCase();
    const lowerRest = rest.toLowerCase();
    if (!lowerRest && lowerFirst === 'x') return 'X';
    return `${lowerFirst.toUpperCase()}${lowerRest}`;
  });

  return stripTrailingCatalogId(titleCased)
    .replace(/\bIi\b/g, 'II')
    .replace(/\bIii\b/g, 'III')
    .replace(/\bIv\b/g, 'IV')
    .replace(/\bVi\b/g, 'VI')
    .replace(/\bVii\b/g, 'VII')
    .replace(/\bViii\b/g, 'VIII')
    .replace(/\bIx\b/g, 'IX')
    .replace(/\bXi\b/g, 'XI')
    .replace(/\bXii\b/g, 'XII')
    .replace(/\bPcecd\b/g, 'PC Engine CD')
    .replace(/\bNeogeo\b/g, 'Neo Geo')
    .replace(/\bNgp\b/g, 'Neo Geo Pocket')
    .replace(/\b3do\b/g, '3DO');
}
