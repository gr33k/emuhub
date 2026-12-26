/**
 * Platform mini icons — served dynamically via the server's /api/platform-icon/:systemId route.
 * The server serves bundled icons first (/default-theme/icons/{system}.png),
 * then falls back to scraped icons (/data/{system}/platform-icon.png).
 */

const API_BASE = import.meta.env.VITE_API_BASE || '';
const IS_PREVIEW_MODE = import.meta.env.DEV && !API_BASE;

function iconUrl(systemId: string): string {
  const revision = systemId === 'ps3'
    ? '?v=screenscraper-59-console-20261002'
    : systemId === '3ds' ? '?v=screenscraper-17-20260923' : '';
  if (IS_PREVIEW_MODE) return `/default-theme/icons/${systemId}.png${revision}`;
  return `${API_BASE}/api/platform-icon/${systemId}${revision}`;
}

const SYSTEM_IDS = [
  '3do', '3ds', 'amiga', 'arcade', 'atari2600', 'atari5200', 'atari7800',
  'c128', 'c64', 'colecovision', 'doom', 'dos', 'fbneo',
  'dreamcast',
  'fds', 'gamecube', 'gb', 'gba', 'gbc', 'jaguar', 'lynx', 'msx', 'msx2',
  'n64', 'nds', 'nes', 'ngp', 'neogeoaes', 'odyssey2', 'pce', 'pcecd', 'pcfx', 'supergrafx',
  'pet', 'plus4', 'pokemini', 'ps2', 'ps3', 'psp', 'psx', 'vita', 'xbox', 'xbox360', 'switch', 'switch2',
  'sega32x', 'segaCD', 'segaGG', 'segaMD', 'segaMS', 'segaSG', 'segaSaturn',
  'snes', 'thomson', 'vb', 'vectrex', 'vic20', 'wii', 'wiiu', 'ws', 'zx81',
  'intv', 'scummvm', 'quake',
  // Extra-core new systems
  'neocd', 'channelf', 'pc88', 'x1', 'p2000',
  'wolf3d', 'quake2',
  'arduboy', 'gw', 'lowresnx', 'retro8', 'tamagotchi', 'tic80',
  'cdi', 'amstradcpc', 'zxspectrum',
];

export const PLATFORM_ICONS: Record<string, string> = {
  ...Object.fromEntries(SYSTEM_IDS.map(id => [id, iconUrl(id)])),
  'ps2-disc': iconUrl('ps2'),
};
