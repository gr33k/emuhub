import { getDiscBadge, getSegaCdVariantBadge } from './discBadge';
import { getFdsLanguageBadge } from './fdsLanguageBadge';

type DisplayMetadata = { title?: unknown; source_file?: unknown; platform?: unknown };
type DisplayDefaults = { fds_language_label_mode?: unknown };

const FILE_EXTENSION = /\.(?:7z|zip|rar|multizip|iso|chd|cue|bin|cso|isz|elf|pkg|ps3dir|m3u|gcm|gcz|rvz|wbfs|wia|pbp|3ds|cci|cia|cxi|3dsx|app|nes|sfc|smc|rom|n64|z64|v64|nds|gb|gbc|gba|md|gen|sms|gg|pce|fds|dsk|d88|tap|tzx|z80|cas|adf|lha|d64|prg|wad|pak|dosz)$/i;
const CATALOG_GROUP = /\b(?:usa|us|europe|eur|eu|japan|jp|world|australia|korea|brazil|canada|france|germany|italy|spain|en|fr|de|es|it|ja|english|japanese|rev|revision|version|ntsc|pal|beta|proto|prototype|demo|disc|disk|cd|dvd|floppy|dos|windows|amiga|mac|macintosh|vga|ega|fmtowns|fm-towns|pc98|pc-98|atarist|atari st|ps1|multi-platform)\b|^v?\d[\d.]*$/i;

function text(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

function decodeTitle(value: string): string {
  try { return decodeURIComponent(value); } catch { return value; }
}

/** Display only: never use this value as a ROM key, route slug, or save identity. */
export function getGameDisplayTitle(rawTitle = '', gameKey = '', systemId = ''): string {
  const original = decodeTitle(rawTitle || gameKey);
  const platformSuffix = /[._](?:ps2|ps3|psp|psx|gamecube|wii)$/i;
  const sceneSuffix = platformSuffix.test(original.replace(FILE_EXTENSION, ''));
  let value = original.replace(FILE_EXTENSION, '').replace(platformSuffix, '')
    .replace(/\[[^\]]*\]/g, ' ')
    .replace(/\(([^)]*)\)/g, (whole, token: string) => CATALOG_GROUP.test(token) ? ' ' : whole);

  // Scene-style filenames use dots between words, unlike A.E or A.J.'s.
  if (sceneSuffix || /[A-Za-z]{2,}\.[A-Za-z]{2,}\./.test(value)) {
    value = value.replace(/\.(?=[A-Za-z0-9])/g, ' ');
  }
  if (systemId === 'psp') {
    const catalogNumber = decodeTitle(gameKey).match(/^(\d{4})\s*-\s*\S/);
    if (catalogNumber) value = value.replace(new RegExp(`^${catalogNumber[1]}\\s*-?\\s*`), '');
  }
  const slugLike = /^[a-z\d]+(?:-[a-z\d]+)+$/.test(value);
  if (slugLike) value = value.replace(/-/g, ' ');
  value = value.replace(/_/g, ' ').replace(/\s+/g, ' ').trim();
  if (slugLike || (value && value === value.toLowerCase())) {
    value = value.replace(/\b[a-z]/g, letter => letter.toUpperCase())
      .replace(/\b(?:Ii|Iii|Iv|Vi|Vii|Viii|Ix|Xi|Xii|Nba|Nfl|Nhl|Gta|Wwf|Wwe|Dos)\b/g, word => word.toUpperCase());
  }
  value = value.replace(/^(.+),\s*(The|An|A)(\s+-\s+.*)?$/i, '$2 $1$3');
  return value.trim() || gameKey || 'Untitled game';
}

const SCUMMVM_PLATFORMS: Record<string, string> = {
  pc: 'DOS', dos: 'DOS', windows: 'Windows', amiga: 'Amiga', fmtowns: 'FM-Towns',
  macintosh: 'Mac', mac: 'Mac', '3do': '3DO', segacd: 'Sega CD', pc98: 'PC-98',
  cd_dos: 'CD DOS', ega_dos: 'EGA DOS', vga_dos: 'VGA DOS', floppy_dos: 'Floppy DOS',
  floppy_vga: 'Floppy VGA', cd_vga: 'CD VGA', vga_remake: 'VGA Remake', atarist: 'Atari ST',
  c64: 'C64', psx: 'PS1', multi: 'Multi Platform',
};

export function getScummVmPlatformLabel(platform = '', source = ''): string | null {
  const key = platform.toLowerCase();
  if (SCUMMVM_PLATFORMS[key]) return SCUMMVM_PLATFORMS[key];
  const dosVersion = key.match(/^dos_v(\d+)$/);
  if (dosVersion) return `DOS v${dosVersion[1]}`;
  if (key) return platform.replace(/_/g, ' ').toUpperCase();
  for (const [pattern, label] of [
    [/\bmulti[ -]?platform\b/i, 'Multi Platform'], [/\bmac(?:intosh)?\b/i, 'Mac'],
    [/\bwindows\b/i, 'Windows'], [/\bfloppy dos\b/i, 'Floppy DOS'],
    [/\bcd dos\b/i, 'CD DOS'], [/\bdos\b/i, 'DOS'], [/\bamiga\b/i, 'Amiga'],
    [/\batari st\b/i, 'Atari ST'], [/\bfm[ -]?towns\b/i, 'FM-Towns'],
    [/\bpc[ -]?98\b/i, 'PC-98'], [/\b3do\b/i, '3DO'], [/\bsega cd\b/i, 'Sega CD'],
    [/\b(?:ps1|psx)\b/i, 'PS1'], [/\bc64\b/i, 'C64'],
  ] as const) {
    if (pattern.test(source)) return label;
  }
  return null;
}

export function getGameVariantTags(systemId: string, gameKey: string, game: DisplayMetadata = {}, defaults: DisplayDefaults = {}): string[] {
  const sources = [text(game.title), gameKey, text(game.source_file)].map(decodeTitle);
  const tags: string[] = [];
  if (systemId === 'scummvm') {
    const platform = getScummVmPlatformLabel(text(game.platform), sources.join(' '));
    if (platform) tags.push(platform);
  }
  if (systemId === 'segaCD' && sources.some(source => getSegaCdVariantBadge(source))) tags.push('32X');
  const disc = sources.map(getDiscBadge).find(Boolean);
  if (disc) tags.push(disc);
  const language = getFdsLanguageBadge(systemId, sources.join(' '), defaults.fds_language_label_mode);
  if (language) tags.push(language);
  return tags;
}

export function formatLaunchDisplayTitle(systemId: string, gameKey: string, game: DisplayMetadata = {}, defaults: DisplayDefaults = {}): string {
  let title = getGameDisplayTitle(text(game.title), gameKey, systemId);
  const tags = getGameVariantTags(systemId, gameKey, game, defaults);
  if (tags.some(tag => tag.startsWith('Disc '))) {
    title = title.replace(/\s*(?:[-:]\s*)?\b(?:disc|disk|cd|dvd)\s*(?:#|no\.?)?\s*(?:[1-9]|[A-D])\b(?:\s*of\s*\d+)?/gi, '').trim();
  }
  return [title, ...tags.filter(tag => !title.toLowerCase().endsWith(`(${tag.toLowerCase()})`)).map(tag => `(${tag})`)].join(' ');
}
