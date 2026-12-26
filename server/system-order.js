'use strict';

const ORDER_VERSION = 1;
const DEFAULT_MODE = 'manufacturer_year';
const MODES = Object.freeze(['manufacturer_year', 'alphabetical', 'manufacturer_alpha', 'release_year']);

// First commercial release year of the represented hardware/platform, not a regional launch.
// Null is deliberate for virtual platforms without an agreed hardware-style release date.
const GROUPS = [
  ['3DO', [['3do', 1993]]],
  ['Amstrad', [['amstradcpc', 1984]]],
  ['Arcade', [['arcade', null]]],
  ['Arduboy', [['arduboy', 2016]]],
  ['Atari', [['atari2600', 1977], ['atari5200', 1982], ['atari7800', 1984], ['lynx', 1989], ['jaguar', 1993]]],
  ['Bandai', [['tamagotchi', 1996], ['ws', 1999]]],
  ['Coleco', [['colecovision', 1982]]],
  ['Commodore', [['pet', 1977], ['vic20', 1980], ['c64', 1982], ['plus4', 1984], ['c128', 1985], ['amiga', 1985]]],
  ['Fairchild', [['channelf', 1976]]],
  ['Fantasy Consoles', [['retro8', null], ['lowresnx', null], ['tic80', null]]],
  ['GCE', [['vectrex', 1982]]],
  ['id Software', [['wolf3d', 1992], ['doom', 1993], ['quake', 1996], ['quake2', 1997]]],
  ['Magnavox', [['odyssey2', 1978]]],
  ['Mattel', [['intv', 1979]]],
  ['Microsoft', [['dos', 1981], ['xbox', 2001], ['xbox360', 2005]]],
  ['MSX', [['msx', 1983], ['msx2', 1985]]],
  ['NEC', [['pc88', 1981], ['pce', 1987], ['pcecd', 1988], ['supergrafx', 1989], ['pcfx', 1994]]],
  ['Nintendo', [['gw', 1980], ['nes', 1983], ['fds', 1986], ['gb', 1989], ['snes', 1990], ['vb', 1995], ['n64', 1996], ['gbc', 1998], ['gba', 2001], ['gamecube', 2001], ['pokemini', 2001], ['nds', 2004], ['wii', 2006], ['3ds', 2011], ['wiiu', 2012], ['switch', 2017], ['switch2', 2025]]],
  ['Philips', [['p2000', 1980], ['cdi', 1991]]],
  ['ScummVM', [['scummvm', 2001]]],
  ['Sega', [['segaSG', 1983], ['segaMS', 1985], ['segaMD', 1988], ['segaGG', 1990], ['segaCD', 1991], ['sega32x', 1994], ['segaSaturn', 1994], ['dreamcast', 1998]]],
  ['Sharp', [['x1', 1982]]],
  ['Sinclair', [['zx81', 1981], ['zxspectrum', 1982]]],
  ['SNK', [['neogeoaes', 1990], ['neocd', 1994], ['ngp', 1998]]],
  ['Sony', [['psx', 1994], ['ps2', 2000], ['psp', 2004], ['ps3', 2006], ['vita', 2011]]],
];

const metadata = Object.create(null);
for (const [manufacturer, entries] of GROUPS) {
  for (const [id, releaseYear] of entries) {
    if (metadata[id]) throw new Error(`Duplicate system-order metadata: ${id}`);
    metadata[id] = Object.freeze({ manufacturer, releaseYear });
  }
}
Object.freeze(metadata);

function compareName(a, b) {
  const name = String(a.name || a.id).localeCompare(String(b.name || b.id), 'en', { sensitivity: 'base', numeric: true });
  return name || String(a.id).localeCompare(String(b.id), 'en');
}

function normalizeMode(mode) {
  if (mode === 'alpha') return 'alphabetical';
  if (mode === 'manufacturer') return 'manufacturer_alpha';
  return MODES.includes(mode) ? mode : DEFAULT_MODE;
}

function compareYear(a, b) {
  const left = metadata[a.id]?.releaseYear ?? Infinity;
  const right = metadata[b.id]?.releaseYear ?? Infinity;
  return left - right || compareName(a, b);
}

function compareSystems(a, b, mode = DEFAULT_MODE) {
  const pin = (id) => id === 'favorites' ? 0 : id === 'arcade' ? 1 : 2;
  const pinned = pin(a.id) - pin(b.id);
  if (pinned) return pinned;
  if (pin(a.id) < 2) return compareName(a, b);
  if (mode === 'alphabetical') return compareName(a, b);
  const maker = (metadata[a.id]?.manufacturer || 'Other').localeCompare(metadata[b.id]?.manufacturer || 'Other', 'en');
  if (mode === 'manufacturer_alpha') return maker || compareName(a, b);
  if (mode === 'release_year') return compareYear(a, b);
  return maker || compareYear(a, b);
}

function decorateSystems(systems) {
  const ranks = Object.fromEntries(MODES.map((mode) => [mode, new Map(
    [...systems].sort((a, b) => compareSystems(a, b, mode)).map((system, index) => [system.id, index]),
  )]));
  return systems.map((system) => ({
    ...system,
    manufacturer: metadata[system.id]?.manufacturer || 'Other',
    firstReleaseYear: metadata[system.id]?.releaseYear ?? null,
    systemOrderVersion: ORDER_VERSION,
    orderIndex: Object.fromEntries(MODES.map((mode) => [mode, ranks[mode].get(system.id)])),
  }));
}

module.exports = { ORDER_VERSION, DEFAULT_MODE, MODES, metadata, normalizeMode, compareSystems, decorateSystems };
