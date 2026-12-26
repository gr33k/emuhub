import { SYSTEMS } from '@/config/systems';

/** Disc-based optical media extensions */
const DISC_EXTENSIONS = new Set(['.chd', '.cue', '.iso', '.pbp', '.bin', '.gdi', '.ccd', '.mds', '.nrg']);

/** Returns true if the system is a CD/optical-disc-based platform. */
export function isDiscBasedSystem(systemId: string | undefined): boolean {
  if (!systemId) return false;
  const sys = SYSTEMS[systemId];
  if (!sys) return false;
  // Explicit list of optical-disc systems
  const KNOWN = new Set([
    'segaCD', 'segaSaturn', 'dreamcast', 'psx', 'ps2', 'ps3', 'psp',
    '3do', 'pcecd', 'neocd', 'neogeocd', 'jaguarcd', 'pcfx', 'gamecube', 'wii', 'cdi',
  ]);
  if (KNOWN.has(systemId)) return true;
  // Heuristic: any system whose primary extensions are disc image formats
  return sys.extensions.some(ext => DISC_EXTENSIONS.has(ext.toLowerCase()));
}

/**
 * Parse a disc marker from a game title or filename.
 * Matches common ROM-naming conventions:
 *   "Final Fantasy VII (USA) (Disc 1)"  → "1"
 *   "Game (Disc 2 of 3)"                → "2"
 *   "Game [CD3]"                        → "3"
 *   "Game - Disk 4"                     → "4"
 *   "Game CD2"                          → "2"
 *   "Zeroigar (Disc A)"                 → "A"
 *   "Team Innocent - Disc B"            → "B"
 * Returns null if no disc indicator is found.
 */
export function parseDiscMarker(title: string | undefined): string | null {
  if (!title) return null;
  const patterns: RegExp[] = [
    /\[\s*([1-9])\s+of\s+\d+\s*\]/i,
    /\b(?:disc|disk|cd|dvd)\s*(?:#|no\.?)?\s*0*([1-9])\b/i,
    /\(\s*(?:disc|disk|cd|dvd)\s*0*([1-9])(?:\s*of\s*\d+)?\s*\)/i,
    /\[\s*(?:disc|disk|cd|dvd)\s*0*([1-9])(?:\s*of\s*\d+)?\s*\]/i,
    /\b(?:disc|disk|cd|dvd)\s*(?:#|no\.?)?\s*([A-D])\b/i,
    /\(\s*(?:disc|disk|cd|dvd)\s*([A-D])\s*\)/i,
    /\[\s*(?:disc|disk|cd|dvd)\s*([A-D])\s*\]/i,
  ];
  for (const re of patterns) {
    const m = title.match(re);
    if (m) {
      const marker = String(m[1] || '').toUpperCase();
      if (/^[1-9]$/.test(marker)) return marker;
      if (/^[A-D]$/.test(marker)) return marker;
    }
  }
  return null;
}

/** Build the disc badge label, e.g. "Disc 2" or "Disc B". */
export function getDiscBadge(title: string | undefined): string | null {
  const marker = parseDiscMarker(title);
  return marker ? `Disc ${marker}` : null;
}

/** Returns the Sega CD variant badge (currently only 32X) when present in the title. */
export function getSegaCdVariantBadge(title: string | undefined): string | null {
  if (!title) return null;
  return /\b32x\b/i.test(title) ? '32X' : null;
}
