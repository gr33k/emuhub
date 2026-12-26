/**
 * Comprehensive EmulatorJS 4.x system registry.
 * Every system supported by the EmulatorJS project is listed here
 * with core mapping, file extensions, BIOS requirements, default ROM paths,
 * and display metadata.
 *
 * IMPORTANT: EJS_core values use EmulatorJS SYSTEM IDs (e.g. 'nes', 'psx', 'segaMD')
 * NOT RetroArch core names. EmulatorJS internally maps system IDs to cores.
 * The `retroarchCore` field stores the actual RetroArch core name for CDN downloads.
 */

export interface BiosFile {
  filename: string;
  description: string;
  md5: string;
  required: boolean;
}

export interface SystemDef {
  id: string;
  name: string;
  /** EmulatorJS system ID — this is what EJS_core should be set to */
  ejsSystemId: string;
  /** RetroArch core name (used for CDN core file downloads) */
  retroarchCore: string;
  /** Alternative RetroArch cores available */
  altCores?: string[];
  /** Default ROM file extensions */
  extensions: string[];
  /** BIOS files with md5sums for verification */
  biosFiles: BiosFile[];
  /** Touch overlay layout */
  touchLayout: 'simple' | 'modern' | 'n64';
  /** Default container ROM path */
  defaultRomPath: string;
  /** Suggested host path example */
  hostPathExample: string;
  /** Category for grouping in UI */
  category: 'nintendo' | 'sega' | 'sony' | 'microsoft' | 'atari' | 'nec' | 'snk' | 'other' | 'computer' | 'arcade';
  /** Special options (e.g. PSP needs EJS_threads) */
  ejsOptions?: Record<string, unknown>;
  /** Honest user-facing maturity marker for systems still under qualification. */
  releaseStatus?: 'beta';
  /** Native-client system with no EmulatorJS/browser core. */
  nativeOnly?: boolean;
}

export const BETA_CORE_IDS = new Set(['azahar', '3ds', 'dolphin', 'ishiiruka', 'flycast', 'ppsspp', 'play', 'ps2', 'rpcs3', 'ps3', 'xemu', 'xbox', 'xenia-canary', 'xbox360', 'cemu', 'wiiu', 'vita3k', 'vita', 'ryujinx', 'switch', 'eglantineps5', 'switch2']);

export function isBetaCore(coreId: string): boolean {
  return BETA_CORE_IDS.has(String(coreId || '').trim());
}

export const SYSTEMS: Record<string, SystemDef> = {
  // --- Nintendo ---
  nes: {
    id: 'nes',
    name: 'NES',
    ejsSystemId: 'nes',
    retroarchCore: 'nestopia',
    altCores: ['fceumm', 'quicknes'],
    extensions: ['.nes', '.zip'],
    biosFiles: [
      { filename: 'disksys.rom', description: 'Family Computer Disk System BIOS', md5: 'ca30b50f880eb660a320674ed365ef7a', required: false },
      { filename: 'gamegenie.nes', description: 'Game Genie add-on (fceumm only)', md5: '7f98d77d7a094ad7d069b74bd553ec98', required: false },
    ],
    touchLayout: 'simple',
    defaultRomPath: '/roms/nes',
    hostPathExample: '/path/to/roms/NES',
    category: 'nintendo',
  },
  fds: {
    id: 'fds',
    name: 'Famicom Disk System',
    ejsSystemId: 'nes',
    retroarchCore: 'mesen',
    altCores: ['mesen-ra-casual'],
    extensions: ['.fds', '.zip'],
    biosFiles: [
      { filename: 'disksys.rom', description: 'Family Computer Disk System BIOS', md5: 'ca30b50f880eb660a320674ed365ef7a', required: true },
    ],
    touchLayout: 'simple',
    defaultRomPath: '/roms/fds',
    hostPathExample: '/path/to/roms/FDS',
    category: 'nintendo',
  },
  snes: {
    id: 'snes',
    name: 'SNES',
    ejsSystemId: 'snes',
    retroarchCore: 'snes9x',
    altCores: ['bsnes', 'snes9x2002', 'snes9x2005', 'snes9x2010'],
    extensions: ['.smc', '.sfc', '.zip'],
    biosFiles: [],
    touchLayout: 'simple',
    defaultRomPath: '/roms/snes',
    hostPathExample: '/path/to/roms/SNES',
    category: 'nintendo',
  },
  gb: {
    id: 'gb',
    name: 'Game Boy',
    ejsSystemId: 'gb',
    retroarchCore: 'gambatte',
    altCores: ['DoubleCherryGB', 'tgbdual', 'gearboy'],
    extensions: ['.gb', '.zip'],
    biosFiles: [
      { filename: 'gb_bios.bin', description: 'Game Boy BIOS', md5: '32fbbd84168d3482956eb3c5051637f5', required: false },
    ],
    touchLayout: 'simple',
    defaultRomPath: '/roms/gb',
    hostPathExample: '/path/to/roms/Gameboy',
    category: 'nintendo',
  },
  gbc: {
    id: 'gbc',
    name: 'Game Boy Color',
    ejsSystemId: 'gb',
    retroarchCore: 'gambatte',
    altCores: ['DoubleCherryGB', 'tgbdual', 'gearboy'],
    extensions: ['.gbc', '.zip'],
    biosFiles: [
      { filename: 'gbc_bios.bin', description: 'Game Boy Color BIOS', md5: 'dbfce9db9deaa2567f6a84fde55f9680', required: false },
    ],
    touchLayout: 'simple',
    defaultRomPath: '/roms/gbc',
    hostPathExample: '/path/to/roms/GameboyColor',
    category: 'nintendo',
  },
  gba: {
    id: 'gba',
    name: 'Game Boy Advance',
    ejsSystemId: 'gba',
    retroarchCore: 'mgba',
    altCores: ['vba_next'],
    extensions: ['.gba', '.zip'],
    biosFiles: [
      { filename: 'gb_bios.bin', description: 'Game Boy BIOS', md5: '32fbbd84168d3482956eb3c5051637f5', required: false },
      { filename: 'gbc_bios.bin', description: 'Game Boy Color BIOS', md5: 'dbfce9db9deaa2567f6a84fde55f9680', required: false },
      { filename: 'gba_bios.bin', description: 'Game Boy Advance BIOS', md5: 'a860e8c0b6d573d191e4ec7db1b1e4f6', required: false },
      { filename: 'sgb_bios.bin', description: 'Super Game Boy BIOS', md5: 'd574d4f9c12f305074798f54c091a8b4', required: false },
    ],
    touchLayout: 'simple',
    defaultRomPath: '/roms/gba',
    hostPathExample: '/path/to/roms/GameboyAdvance',
    category: 'nintendo',
  },
  n64: {
    id: 'n64',
    name: 'Nintendo 64',
    ejsSystemId: 'n64',
    retroarchCore: 'mupen64plus_next',
    altCores: ['parallel_n64'],
    extensions: ['.n64', '.z64', '.v64', '.zip'],
    biosFiles: [],
    touchLayout: 'n64',
    defaultRomPath: '/roms/n64',
    hostPathExample: '/path/to/roms/N64',
    category: 'nintendo',
  },
  nds: {
    id: 'nds',
    name: 'Nintendo DS',
    ejsSystemId: 'nds',
    retroarchCore: 'melonds',
    altCores: ['desmume2015', 'desmume'],
    extensions: ['.nds', '.zip'],
    biosFiles: [
      { filename: 'bios7.bin', description: 'NDS ARM7 BIOS', md5: 'df692a80a5b1bc90728bc3dfc76cd948', required: true },
      { filename: 'bios9.bin', description: 'NDS ARM9 BIOS', md5: 'a392174eb3e572fed6447e956bde4b25', required: true },
      { filename: 'firmware.bin', description: 'NDS Firmware', md5: '145eaef5bd3037cbc247c213bb3da1b3', required: true },
    ],
    touchLayout: 'modern',
    defaultRomPath: '/roms/nds',
    hostPathExample: '/path/to/roms/NintendoDS',
    category: 'nintendo',
  },
  '3ds': {
    id: '3ds',
    name: 'Nintendo 3DS',
    ejsSystemId: '3ds',
    retroarchCore: 'azahar',
    extensions: ['.3ds', '.cci', '.cia', '.cxi', '.3dsx', '.app'],
    biosFiles: [],
    touchLayout: 'modern',
    defaultRomPath: '/roms/3ds',
    hostPathExample: '/NAS/Consoles/Nintendo_3DS_Games',
    category: 'nintendo',
    ejsOptions: { EJS_threads: true },
    releaseStatus: 'beta',
  },
  vb: {
    id: 'vb',
    name: 'Virtual Boy',
    ejsSystemId: 'vb',
    retroarchCore: 'beetle_vb',
    extensions: ['.vb', '.zip'],
    biosFiles: [],
    touchLayout: 'simple',
    defaultRomPath: '/roms/vb',
    hostPathExample: '/path/to/roms/VirtualBoy',
    category: 'nintendo',
  },
  pokemini: {
    id: 'pokemini',
    name: 'Pokémon Mini',
    ejsSystemId: 'pokemini',
    retroarchCore: 'pokemini',
    extensions: ['.min', '.zip'],
    biosFiles: [
      { filename: 'bios.min', description: 'Pokémon Mini BIOS', md5: '1e4fb124a3a886865acb574f388c803d', required: true },
    ],
    touchLayout: 'simple',
    defaultRomPath: '/roms/pokemini',
    hostPathExample: '/path/to/roms/PokemonMini',
    category: 'nintendo',
  },
  gamecube: {
    id: 'gamecube',
    name: 'Nintendo GameCube',
    ejsSystemId: 'gamecube',
    retroarchCore: 'dolphin',
    altCores: ['ishiiruka'],
    extensions: ['.gcm', '.bin', '.iso', '.gcz', '.ciso', '.wbfs', '.wia', '.rvz', '.nfs', '.dol', '.elf', '.tgc', '.wad'],
    biosFiles: [],
    touchLayout: 'modern',
    defaultRomPath: '/roms/gamecube',
    hostPathExample: '/path/to/roms/GameCube',
    category: 'nintendo',
    releaseStatus: 'beta',
  },
  wii: {
    id: 'wii',
    name: 'Nintendo Wii',
    ejsSystemId: 'wii',
    retroarchCore: 'dolphin',
    altCores: ['ishiiruka'],
    extensions: ['.iso', '.wbfs', '.ciso', '.gcz', '.wia', '.rvz', '.nfs', '.dol', '.elf', '.tgc', '.wad'],
    biosFiles: [],
    touchLayout: 'modern',
    defaultRomPath: '/roms/wii',
    hostPathExample: '/path/to/roms/Wii',
    category: 'nintendo',
    releaseStatus: 'beta',
  },
  wiiu: {
    id: 'wiiu',
    name: 'Nintendo Wii U',
    ejsSystemId: 'wiiu',
    retroarchCore: 'cemu',
    extensions: ['.wua'],
    biosFiles: [],
    touchLayout: 'modern',
    defaultRomPath: '/roms/wiiu',
    hostPathExample: '/NAS/Consoles/roms/Nintendo_WiiU',
    category: 'nintendo',
    releaseStatus: 'beta',
    nativeOnly: true,
  },
  switch: {
    id: 'switch',
    name: 'Nintendo Switch',
    ejsSystemId: 'switch',
    retroarchCore: 'ryujinx',
    extensions: ['.nsp', '.xci'],
    biosFiles: [],
    touchLayout: 'modern',
    defaultRomPath: '/roms/switch',
    hostPathExample: '/path/to/roms/Nintendo_Switch',
    category: 'nintendo',
    releaseStatus: 'beta',
    nativeOnly: true,
  },
  switch2: {
    id: 'switch2',
    name: 'Nintendo Switch 2',
    ejsSystemId: 'switch2',
    retroarchCore: 'eglantineps5',
    extensions: ['.nsp', '.xci'],
    biosFiles: [],
    touchLayout: 'modern',
    defaultRomPath: '/roms/switch2',
    hostPathExample: '/path/to/roms/Nintendo_Switch2',
    category: 'nintendo',
    releaseStatus: 'beta',
    nativeOnly: true,
  },

  // --- Sega ---
  segaMD: {
    id: 'segaMD',
    name: 'Sega Genesis / Mega Drive',
    ejsSystemId: 'segaMD',
    retroarchCore: 'genesis_plus_gx',
    altCores: ['genesis_plus_gx_wide', 'picodrive', 'clownmdemu'],
    extensions: ['.md', '.gen', '.bin', '.zip'],
    biosFiles: [
      { filename: 'bios_MD.bin', description: 'MegaDrive TMSS startup ROM', md5: '45e298905a08f9cfb38fd504cd6dbc84', required: false },
    ],
    touchLayout: 'simple',
    defaultRomPath: '/roms/segaMD',
    hostPathExample: '/path/to/roms/SegaGenesis',
    category: 'sega',
  },
  segaMS: {
    id: 'segaMS',
    name: 'Sega Master System',
    ejsSystemId: 'segaMS',
    retroarchCore: 'smsplus',
    altCores: ['genesis_plus_gx', 'genesis_plus_gx_wide', 'gearsystem'],
    extensions: ['.sms', '.zip'],
    biosFiles: [],
    touchLayout: 'simple',
    defaultRomPath: '/roms/segaMS',
    hostPathExample: '/path/to/roms/SegaMaster',
    category: 'sega',
  },
  segaGG: {
    id: 'segaGG',
    name: 'Game Gear',
    ejsSystemId: 'segaGG',
    retroarchCore: 'genesis_plus_gx',
    altCores: ['genesis_plus_gx_wide', 'gearsystem'],
    extensions: ['.gg', '.zip'],
    biosFiles: [],
    touchLayout: 'simple',
    defaultRomPath: '/roms/segaGG',
    hostPathExample: '/path/to/roms/GameGear',
    category: 'sega',
  },
  segaCD: {
    id: 'segaCD',
    name: 'Sega CD',
    ejsSystemId: 'segaCD',
    retroarchCore: 'picodrive',
    altCores: ['genesis_plus_gx', 'genesis_plus_gx_wide', 'clownmdemu'],
    extensions: ['.chd', '.cue', '.bin', '.iso', '.zip', '.7z', '.ccd', '.toc', '.m3u'],
    biosFiles: [
      { filename: 'bios_CD_E.bin', description: 'MegaCD EU BIOS', md5: 'e66fa1dc5820d254611fdcdba0662372', required: true },
      { filename: 'bios_CD_U.bin', description: 'SegaCD US BIOS', md5: '2efd74e3232ff260e371b99f84024f7f', required: true },
      { filename: 'bios_CD_J.bin', description: 'MegaCD JP BIOS', md5: '278a9397d192149e84e820ac621a8edd', required: true },
    ],
    touchLayout: 'simple',
    defaultRomPath: '/roms/segaCD',
    hostPathExample: '/path/to/roms/SegaCD',
    category: 'sega',
  },
  sega32x: {
    id: 'sega32x',
    name: 'Sega 32X',
    ejsSystemId: 'sega32x',
    retroarchCore: 'picodrive',
    extensions: ['.32x', '.zip'],
    biosFiles: [],
    touchLayout: 'simple',
    defaultRomPath: '/roms/sega32x',
    hostPathExample: '/path/to/roms/Sega32X',
    category: 'sega',
  },
  segaSaturn: {
    id: 'segaSaturn',
    name: 'Sega Saturn',
    ejsSystemId: 'segaSaturn',
    retroarchCore: 'yabause',
    extensions: ['.chd', '.cue', '.iso'],
    biosFiles: [
      { filename: 'saturn_bios.bin', description: 'Saturn BIOS (Yabause)', md5: 'af5828fdff51384f99b3c4926be27762', required: true },
      { filename: 'mpr-17933.bin', description: 'Saturn US/EU BIOS (Beetle Saturn)', md5: '3240872c70984b6cbfda1586cab68dbe', required: false },
      { filename: 'sega_101.bin', description: 'Saturn JP BIOS (Beetle Saturn)', md5: '85ec9ca47d8f6807718151cbcca8b964', required: false },
    ],
    touchLayout: 'modern',
    defaultRomPath: '/roms/segaSaturn',
    hostPathExample: '/path/to/roms/SegaSaturn',
    category: 'sega',
  },
  dreamcast: {
    id: 'dreamcast',
    name: 'Sega Dreamcast',
    ejsSystemId: 'dreamcast',
    retroarchCore: 'flycast',
    extensions: ['.chd', '.m3u', '.gdi', '.cdi', '.cue', '.zip', '.7z', '.rar'],
    biosFiles: [
      { filename: 'dc_boot.bin', description: 'Dreamcast BIOS / Boot ROM', md5: 'e10c53c2f8b90bab96ead2d368858623', required: false },
      { filename: 'dc_flash.bin', description: 'Dreamcast Flash ROM', md5: '9338b10ee6f13fbc8bfcd6276e156fad', required: false },
    ],
    touchLayout: 'modern',
    defaultRomPath: '/roms/dreamcast',
    hostPathExample: '/path/to/roms/Sega_Dreamcast',
    category: 'sega',
    ejsOptions: {},
    releaseStatus: 'beta',
  },
  segaSG: {
    id: 'segaSG',
    name: 'SG-1000',
    ejsSystemId: 'segaMS',
    retroarchCore: 'genesis_plus_gx',
    altCores: ['gearsystem'],
    extensions: ['.sg', '.zip'],
    biosFiles: [],
    touchLayout: 'simple',
    defaultRomPath: '/roms/segaSG',
    hostPathExample: '/path/to/roms/SG1000',
    category: 'sega',
  },

  // --- Sony ---
  psx: {
    id: 'psx',
    name: 'PlayStation',
    ejsSystemId: 'psx',
    retroarchCore: 'pcsx_rearmed',
    altCores: ['mednafen_psx_hw'],
    extensions: ['.chd', '.cue', '.bin', '.pbp', '.iso'],
    biosFiles: [
      { filename: 'scph5500.bin', description: 'PS1 JP BIOS', md5: '8dd7d5296a650fac7319bce665a6a53c', required: true },
      { filename: 'scph5501.bin', description: 'PS1 US BIOS', md5: '490f666e1afb15b7362b406ed1cea246', required: true },
      { filename: 'scph5502.bin', description: 'PS1 EU BIOS', md5: '32736f17079d0b2b7024407c39bd3050', required: true },
      { filename: 'scph1001.bin', description: 'PS1 v2.0 BIOS', md5: '924e392ed05558ffdb115408c263dccf', required: false },
      { filename: 'scph101.bin', description: 'PS1 v4.4 BIOS', md5: '6e3735ff4c7dc899ee98981385f6f3d0', required: false },
      { filename: 'scph7001.bin', description: 'PS1 v4.1 BIOS', md5: '1e68c231d0896b7eadcad1d7d8e76129', required: false },
    ],
    touchLayout: 'modern',
    defaultRomPath: '/roms/psx',
    hostPathExample: '/path/to/roms/PlayStation',
    category: 'sony',
  },
  ps2: {
    id: 'ps2',
    name: 'PlayStation 2',
    ejsSystemId: 'ps2',
    retroarchCore: 'play',
    extensions: ['.iso', '.chd', '.cso', '.isz', '.cue', '.elf'],
    biosFiles: [
      { filename: 'scph39001.bin', description: 'PS2 SCPH-39001 US BIOS (ARMSX2/PCSX2)', md5: 'd5ce2c7d119f563ce04bc04dbc3a323e', required: true },
    ],
    touchLayout: 'modern',
    defaultRomPath: '/roms/ps2',
    hostPathExample: '/NAS/Consoles/roms/Playstation_3_Games/PS2ISO',
    category: 'sony',
    ejsOptions: { EJS_threads: true },
    releaseStatus: 'beta',
  },
  ps3: {
    id: 'ps3',
    name: 'PlayStation 3',
    ejsSystemId: 'ps3',
    retroarchCore: 'rpcs3',
    extensions: ['.ps3dir', '.pkg', '.iso'],
    biosFiles: [],
    touchLayout: 'modern',
    defaultRomPath: '/roms/ps3',
    hostPathExample: '/NAS/Consoles/roms/Playstation_3_Games',
    category: 'sony',
    releaseStatus: 'beta',
  },
  psp: {
    id: 'psp',
    name: 'PSP',
    ejsSystemId: 'psp',
    retroarchCore: 'ppsspp',
    extensions: ['.iso', '.cso', '.pbp'],
    biosFiles: [],
    touchLayout: 'modern',
    defaultRomPath: '/roms/psp',
    hostPathExample: '/path/to/roms/PSP',
    category: 'sony',
    ejsOptions: { EJS_threads: true },
    releaseStatus: 'beta',
  },
  vita: {
    id: 'vita',
    name: 'PlayStation Vita',
    ejsSystemId: 'vita',
    retroarchCore: 'vita3k',
    extensions: ['.vpk'],
    biosFiles: [],
    touchLayout: 'modern',
    defaultRomPath: '/roms/vita',
    hostPathExample: '/NAS/Consoles/roms/Playstation_Vita',
    category: 'sony',
    releaseStatus: 'beta',
    nativeOnly: true,
  },

  // Original Xbox is a desktop-native lane, not an EmulatorJS/WASM core.
  xbox: {
    id: 'xbox',
    name: 'Xbox',
    ejsSystemId: 'xbox',
    retroarchCore: 'xemu',
    extensions: ['.iso'],
    biosFiles: [
      { filename: 'mcpx_1.0.bin', description: 'Xbox MCPX boot ROM', md5: 'd49c52a4102f6df7bcf8d0617ac475ed', required: true },
      { filename: 'Complex_4627.bin', description: 'Xbox-compatible flash BIOS', md5: '39cee882148a87f93cb440b99dde3ceb', required: true },
    ],
    touchLayout: 'modern',
    defaultRomPath: '/roms/xbox',
    hostPathExample: '/path/to/roms/Xbox',
    category: 'microsoft',
    releaseStatus: 'beta',
    nativeOnly: true,
  },

  // Xenia is a Windows-native emulator; archived dumps need preparation first.
  xbox360: {
    id: 'xbox360',
    name: 'Xbox 360',
    ejsSystemId: 'xbox360',
    retroarchCore: 'xenia-canary',
    extensions: ['.iso'],
    biosFiles: [],
    touchLayout: 'modern',
    defaultRomPath: '/roms/xbox360',
    hostPathExample: '/path/to/roms/Xbox360',
    category: 'microsoft',
    releaseStatus: 'beta',
    nativeOnly: true,
  },

  // --- Atari ---
  atari2600: {
    id: 'atari2600',
    name: 'Atari 2600',
    ejsSystemId: 'atari2600',
    retroarchCore: 'stella2014',
    extensions: ['.a26', '.bin', '.zip'],
    biosFiles: [],
    touchLayout: 'simple',
    defaultRomPath: '/roms/atari2600',
    hostPathExample: '/path/to/roms/Atari2600',
    category: 'atari',
  },
  atari5200: {
    id: 'atari5200',
    name: 'Atari 5200',
    ejsSystemId: 'atari5200',
    retroarchCore: 'a5200',
    extensions: ['.a52', '.bin', '.zip'],
    biosFiles: [],
    touchLayout: 'simple',
    defaultRomPath: '/roms/atari5200',
    hostPathExample: '/path/to/roms/Atari5200',
    category: 'atari',
  },
  atari7800: {
    id: 'atari7800',
    name: 'Atari 7800',
    ejsSystemId: 'atari7800',
    retroarchCore: 'prosystem',
    extensions: ['.a78', '.bin', '.zip'],
    biosFiles: [
      { filename: '7800 BIOS (U).rom', description: '7800 BIOS', md5: '0763f1ffb006ddbe32e52d497ee848ae', required: false },
    ],
    touchLayout: 'simple',
    defaultRomPath: '/roms/atari7800',
    hostPathExample: '/path/to/roms/Atari7800',
    category: 'atari',
  },
  jaguar: {
    id: 'jaguar',
    name: 'Atari Jaguar',
    ejsSystemId: 'jaguar',
    retroarchCore: 'virtualjaguar',
    extensions: ['.j64', '.jag', '.zip'],
    biosFiles: [
      { filename: '[BIOS] Atari Jaguar (World).j64', description: 'Atari Jaguar BIOS (optional)', md5: 'cb492f093cd9e22a913d158741e8f00a', required: false },
    ],
    touchLayout: 'simple',
    defaultRomPath: '/roms/jaguar',
    hostPathExample: '/path/to/roms/AtariJaguar',
    category: 'atari',
  },
  lynx: {
    id: 'lynx',
    name: 'Atari Lynx',
    ejsSystemId: 'lynx',
    retroarchCore: 'handy',
    altCores: ['mednafen_lynx'],
    extensions: ['.lnx', '.zip'],
    biosFiles: [
      { filename: 'lynxboot.img', description: 'Lynx Boot Image', md5: 'fcd403db69f54290b51035d82f835e7b', required: true },
    ],
    touchLayout: 'simple',
    defaultRomPath: '/roms/lynx',
    hostPathExample: '/path/to/roms/AtariLynx',
    category: 'atari',
  },

  // --- NEC ---
  pce: {
    id: 'pce',
    name: 'TurboGrafx-16 / PC Engine',
    ejsSystemId: 'pce',
    retroarchCore: 'mednafen_pce',
    altCores: ['geargrafx', 'mednafen_pce_fast'],
    extensions: ['.pce', '.zip'],
    biosFiles: [],
    touchLayout: 'simple',
    defaultRomPath: '/roms/pce',
    hostPathExample: '/path/to/roms/TurboGrafx16',
    category: 'nec',
  },
  supergrafx: {
    id: 'supergrafx',
    name: 'NEC SuperGrafx',
    ejsSystemId: 'pce',
    retroarchCore: 'mednafen_pce',
    altCores: ['geargrafx'],
    extensions: ['.pce', '.zip', '.7z'],
    biosFiles: [],
    touchLayout: 'simple',
    defaultRomPath: '/roms/supergrafx',
    hostPathExample: '/NAS/Consoles/roms/SuperGrafx',
    category: 'nec',
  },
  pcecd: {
    id: 'pcecd',
    name: 'TurboGrafx-CD / PC Engine CD',
    ejsSystemId: 'pce',
    retroarchCore: 'mednafen_pce',
    altCores: ['mednafen_pce_fast', 'geargrafx'],
    extensions: ['.cue', '.chd', '.ccd', '.toc', '.m3u'],
    biosFiles: [
      { filename: 'syscard3.pce', description: 'TurboGrafx-CD / PC Engine CD System Card 3.0', md5: '38179df8f4ac870017db21ebcbf53114', required: true },
    ],
    touchLayout: 'simple',
    defaultRomPath: '/roms/pcecd',
    hostPathExample: '/path/to/roms/TurboGrafxCD',
    category: 'nec',
  },
  pcfx: {
    id: 'pcfx',
    name: 'PC-FX',
    ejsSystemId: 'pcfx',
    retroarchCore: 'mednafen_pcfx',
    extensions: ['.chd', '.cue', '.iso'],
    biosFiles: [
      { filename: 'pcfx.rom', description: 'PC-FX BIOS', md5: '08e36edbea28a017f79f8d4f7ff9b6d7', required: true },
    ],
    touchLayout: 'simple',
    defaultRomPath: '/roms/pcfx',
    hostPathExample: '/path/to/roms/PCFX',
    category: 'nec',
  },

  // --- SNK ---
  ngp: {
    id: 'ngp',
    name: 'Neo Geo Pocket / Color',
    ejsSystemId: 'ngp',
    retroarchCore: 'mednafen_ngp',
    extensions: ['.ngp', '.ngc', '.zip'],
    biosFiles: [],
    touchLayout: 'simple',
    defaultRomPath: '/roms/ngp',
    hostPathExample: '/path/to/roms/NeoGeoPocket',
    category: 'snk',
  },
  neogeoaes: {
    id: 'neogeoaes',
    name: 'Neo Geo',
    ejsSystemId: 'arcade',
    retroarchCore: 'fbneo',
    altCores: ['fbalpha2012_neogeo'],
    extensions: ['.zip'],
    biosFiles: [
      { filename: 'neogeo.zip', description: 'Neo Geo BIOS with AES system ROMs', md5: 'dffb72f116d36d025068b23970a4f6df', required: true },
      { filename: 'aes.zip', description: 'Neo Geo AES BIOS for Geolith-compatible clients', md5: 'b95fde264333c05a8e2e2754cdc8accc', required: false },
    ],
    touchLayout: 'simple',
    defaultRomPath: '/roms/neogeoaes',
    hostPathExample: '/path/to/roms/NeoGeo_AES',
    category: 'snk',
  },

  // --- Arcade ---
  arcade: {
    id: 'arcade',
    name: 'Arcade (MAME)',
    ejsSystemId: 'mame2003_plus',
    retroarchCore: 'mame2003_plus',
    altCores: ['mame2003', 'fbneo', 'fbalpha2012', 'fbalpha2012_neogeo', 'fbalpha2012_cps1', 'fbalpha2012_cps2', 'mame2000'],
    extensions: ['.zip'],
    biosFiles: [],
    touchLayout: 'simple',
    defaultRomPath: '/roms/arcade',
    hostPathExample: '/path/to/roms/Arcade',
    category: 'arcade',
  },

  // --- Other consoles ---
  '3do': {
    id: '3do',
    name: '3DO',
    ejsSystemId: '3do',
    retroarchCore: 'opera',
    extensions: ['.chd', '.cue', '.iso'],
    biosFiles: [
      { filename: 'panafz1.bin', description: 'Panasonic FZ-1', md5: 'f47264dd47fe30f73ab3c010015c155b', required: true },
      { filename: 'panafz10.bin', description: 'Panasonic FZ-10', md5: '51f2f43ae2f3508a14d9f56597e2d3ce', required: false },
      { filename: 'goldstar.bin', description: 'Goldstar GDO-101M', md5: '8639fd5e549bd6238cfee79e3e749114', required: false },
      { filename: 'sanyotry.bin', description: 'Sanyo TRY IMP-21J', md5: '35fa1a1ebaaeea286dc5cd15487c13ea', required: false },
    ],
    touchLayout: 'simple',
    defaultRomPath: '/roms/3do',
    hostPathExample: '/path/to/roms/3DO',
    category: 'other',
  },
  colecovision: {
    id: 'colecovision',
    name: 'ColecoVision',
    ejsSystemId: 'coleco',
    retroarchCore: 'gearcoleco',
    extensions: ['.col', '.bin', '.zip'],
    biosFiles: [
      { filename: 'colecovision.rom', description: 'ColecoVision BIOS', md5: '2c66f5911e5b42b8ebe113403548eee7', required: true },
    ],
    touchLayout: 'simple',
    defaultRomPath: '/roms/colecovision',
    hostPathExample: '/path/to/roms/Colecovision',
    category: 'other',
  },
  odyssey2: {
    id: 'odyssey2',
    name: 'Odyssey 2 / Videopac',
    ejsSystemId: 'odyssey2',
    retroarchCore: 'o2em',
    extensions: ['.bin', '.zip', '.7z', '.o2', '.a26', '.iso'],
    biosFiles: [
      { filename: 'o2rom.bin', description: 'Odyssey 2 BIOS', md5: '562d5ebf9e030a40d6fabfc2f33139fd', required: true },
    ],
    touchLayout: 'simple',
    defaultRomPath: '/roms/odyssey2',
    hostPathExample: '/path/to/roms/Odyssey2',
    category: 'other',
  },
  vectrex: {
    id: 'vectrex',
    name: 'Vectrex',
    ejsSystemId: 'vectrex',
    retroarchCore: 'vecx',
    extensions: ['.vec', '.bin', '.zip'],
    biosFiles: [],
    touchLayout: 'simple',
    defaultRomPath: '/roms/vectrex',
    hostPathExample: '/path/to/roms/Vectrex',
    category: 'other',
  },
  intv: {
    id: 'intv',
    name: 'Intellivision',
    ejsSystemId: 'intv',
    retroarchCore: 'freeintv',
    extensions: ['.int', '.bin', '.rom', '.zip'],
    biosFiles: [
      { filename: 'exec.bin', description: 'Intellivision Executive ROM', md5: '62e761035cb657903761800f4437b8af', required: true },
      { filename: 'grom.bin', description: 'Intellivision Graphics ROM', md5: '0cd5946c6473e42e8e4c2137785e427f', required: true },
    ],
    touchLayout: 'simple',
    defaultRomPath: '/roms/intv',
    hostPathExample: '/path/to/roms/Intellivision',
    category: 'other',
  },
  ws: {
    id: 'ws',
    name: 'WonderSwan / Color',
    ejsSystemId: 'ws',
    retroarchCore: 'mednafen_wswan',
    extensions: ['.ws', '.wsc', '.zip'],
    biosFiles: [],
    touchLayout: 'simple',
    defaultRomPath: '/roms/ws',
    hostPathExample: '/path/to/roms/WonderSwan',
    category: 'other',
  },

  // --- Computers ---
  doom: {
    id: 'doom',
    name: 'DOOM',
    ejsSystemId: 'doom',
    retroarchCore: 'prboom',
    extensions: ['.wad'],
    biosFiles: [
      { filename: 'prboom.wad', description: 'PrBoom system WAD', md5: '72ae1b47820fcc93cc0df9c428d0face', required: true },
    ],
    touchLayout: 'modern',
    defaultRomPath: '/roms/doom',
    hostPathExample: '/path/to/roms/DOOM',
    category: 'computer',
  },
  dos: {
    id: 'dos',
    name: 'DOS',
    ejsSystemId: 'dos',
    retroarchCore: 'dosbox_pure',
    altCores: ['dosbox_core'],
    extensions: ['.zip', '.dosz', '.exe', '.com', '.bat'],
    biosFiles: [
      { filename: 'MT32_CONTROL.ROM', description: 'Roland MT-32 Control ROM', md5: '9513fec4f09a7d327748340ce3a2a59b', required: false },
      { filename: 'MT32_PCM.ROM', description: 'Roland MT-32 PCM ROM', md5: '89e42e386e82e0cacb4a2704a03706ca', required: false },
      { filename: 'ULTRASND.zip', description: 'Gravis Ultrasound support pack (ULTRASND directory zip)', md5: '0ea34f0c51997b42b406269fe225674a', required: false },
    ],
    touchLayout: 'modern',
    defaultRomPath: '/roms/dos',
    hostPathExample: '/path/to/roms/DOS',
    category: 'computer',
    ejsOptions: { EJS_threads: true },
  },
  msx: {
    id: 'msx',
    name: 'MSX',
    ejsSystemId: 'msx',
    retroarchCore: 'bluemsx',
    altCores: ['fmsx'],
    extensions: ['.rom', '.mx1', '.mx2', '.dsk', '.fdi', '.cas', '.m3u', '.zip', '.7z'],
    biosFiles: [
      { filename: 'MSX.ROM', description: 'MSX BIOS', md5: '364a1a579fe5cb8dba54519bcfcdac0d', required: true },
    ],
    touchLayout: 'simple',
    defaultRomPath: '/roms/msx',
    hostPathExample: '/path/to/roms/MSX',
    category: 'computer',
  },
  msx2: {
    id: 'msx2',
    name: 'MSX2',
    ejsSystemId: 'msx',
    retroarchCore: 'bluemsx',
    altCores: ['fmsx'],
    extensions: ['.rom', '.mx1', '.mx2', '.dsk', '.fdi', '.cas', '.m3u', '.zip', '.7z'],
    biosFiles: [
      { filename: 'MSX2.ROM', description: 'MSX2 BIOS', md5: 'ec3a01c91f24fbddcbcab0ad301bc9ef', required: true },
      { filename: 'MSX2EXT.ROM', description: 'MSX2 Extended BIOS', md5: '2183c2aff17cf4297bdb496de78c2e8a', required: true },
    ],
    touchLayout: 'simple',
    defaultRomPath: '/roms/msx2',
    hostPathExample: '/path/to/roms/MSX2',
    category: 'computer',
  },
  amiga: {
    id: 'amiga',
    name: 'Amiga',
    ejsSystemId: 'amiga',
    retroarchCore: 'puae',
    extensions: ['.adf', '.ipf', '.hdf', '.zip'],
    biosFiles: [
      { filename: 'kick34005.A500', description: 'Kickstart v1.3 rev 34.005', md5: '82a21c1890cae844b3df741f2762d48d', required: true },
      { filename: 'kick33180.A500', description: 'Kickstart v1.2 rev 33.180', md5: '85ad74194e87c08904327de1a9443b7a', required: false },
      { filename: 'kick37175.A500', description: 'Kickstart v2.04 rev 37.175', md5: 'dc10d7bdd1b6f450773dfb558477c230', required: false },
      { filename: 'kick40063.A600', description: 'Kickstart v3.1 rev 40.063', md5: 'e40a5dfb3d017ba8779faba30cbd1c8e', required: false },
      { filename: 'kick40068.A1200', description: 'Kickstart v3.1 rev 40.068', md5: '646773759326fbac3b2311fd8c8793ee', required: false },
    ],
    touchLayout: 'modern',
    defaultRomPath: '/roms/amiga',
    hostPathExample: '/path/to/roms/Amiga',
    category: 'computer',
  },
  c64: {
    id: 'c64',
    name: 'Commodore 64',
    ejsSystemId: 'c64',
    retroarchCore: 'vice_x64sc',
    altCores: ['vice_x64', 'vice_xscpu64'],
    extensions: ['.d64', '.t64', '.prg', '.crt', '.zip'],
    biosFiles: [],
    touchLayout: 'modern',
    defaultRomPath: '/roms/c64',
    hostPathExample: '/path/to/roms/Commodore64',
    category: 'computer',
  },
  c128: {
    id: 'c128',
    name: 'Commodore 128',
    ejsSystemId: 'c128',
    retroarchCore: 'vice_x128',
    extensions: ['.d64', '.d71', '.d81', '.prg', '.zip'],
    biosFiles: [],
    touchLayout: 'modern',
    defaultRomPath: '/roms/c128',
    hostPathExample: '/path/to/roms/Commodore128',
    category: 'computer',
  },
  vic20: {
    id: 'vic20',
    name: 'VIC-20',
    ejsSystemId: 'vic20',
    retroarchCore: 'vice_xvic',
    extensions: ['.d64', '.prg', '.crt', '.zip'],
    biosFiles: [],
    touchLayout: 'modern',
    defaultRomPath: '/roms/vic20',
    hostPathExample: '/path/to/roms/VIC20',
    category: 'computer',
  },
  pet: {
    id: 'pet',
    name: 'Commodore PET',
    ejsSystemId: 'pet',
    retroarchCore: 'vice_xpet',
    extensions: ['.d64', '.prg', '.zip'],
    biosFiles: [],
    touchLayout: 'modern',
    defaultRomPath: '/roms/pet',
    hostPathExample: '/path/to/roms/CommodorePET',
    category: 'computer',
  },
  plus4: {
    id: 'plus4',
    name: 'Commodore Plus/4',
    ejsSystemId: 'plus4',
    retroarchCore: 'vice_xplus4',
    extensions: ['.d64', '.prg', '.zip'],
    biosFiles: [],
    touchLayout: 'modern',
    defaultRomPath: '/roms/plus4',
    hostPathExample: '/path/to/roms/CommodorePlus4',
    category: 'computer',
  },
  scummvm: {
    id: 'scummvm',
    name: 'ScummVM',
    ejsSystemId: 'scummvm',
    retroarchCore: 'scummvm',
    extensions: ['.svm', '.zip'],
    biosFiles: [],
    touchLayout: 'modern',
    defaultRomPath: '/roms/scummvm',
    hostPathExample: '/path/to/roms/ScummVM',
    category: 'computer',
  },
  quake: {
    id: 'quake',
    name: 'Quake',
    ejsSystemId: 'quake',
    retroarchCore: 'tyrquake',
    extensions: ['.pak', '.zip'],
    biosFiles: [],
    touchLayout: 'modern',
    defaultRomPath: '/roms/quake',
    hostPathExample: '/path/to/roms/Quake',
    category: 'computer',
  },
  quake2: {
    id: 'quake2',
    name: 'Quake II',
    ejsSystemId: 'quake2',
    retroarchCore: 'vitaquake2',
    altCores: ['vitaquake2-rogue', 'vitaquake2-xatrix', 'vitaquake2-zaero'],
    extensions: ['.pak', '.zip'],
    biosFiles: [],
    touchLayout: 'modern',
    defaultRomPath: '/roms/quake2',
    hostPathExample: '/path/to/roms/Quake2',
    category: 'computer',
  },
  zx81: {
    id: 'zx81',
    name: 'ZX81',
    ejsSystemId: 'zx81',
    retroarchCore: '81',
    extensions: ['.p', '.zip'],
    biosFiles: [],
    touchLayout: 'modern',
    defaultRomPath: '/roms/zx81',
    hostPathExample: '/path/to/roms/ZX81',
    category: 'computer',
  },
  // --- Extra-core new systems ---
  neocd: {
    id: 'neocd',
    name: 'Neo Geo CD',
    ejsSystemId: 'neocd',
    retroarchCore: 'neocd',
    extensions: ['.cue', '.chd'],
    biosFiles: [
      { filename: 'neocdz.zip', description: 'Neo Geo CDZ BIOS archive for FBNeo / legacy sets', md5: 'c733b4b7bd30fa849874d96c591c8639', required: false },
      { filename: 'neocd.bin', description: 'Neo Geo CDZ BIOS (MAME)', md5: 'f39572af7584cb5b3f70ae8cc848aba2', required: false },
      { filename: 'front-sp1.bin', description: 'Neo Geo CD Front Loader BIOS (MAME)', md5: '5c2366f25ff92d71788468ca492ebeca', required: false },
      { filename: 'top-sp1.bin', description: 'Neo Geo CD Top Loader BIOS (MAME)', md5: '122aee210324c72e8a11116e6ef9c0d0', required: false },
      { filename: '000-lo.lo', description: 'Neo Geo CD Y-ZOOM ROM (MAME)', md5: 'fc7599f3f871578fe9a0453662d1c966', required: false },
      { filename: 'ng-lo.rom', description: 'Neo Geo CD Y-ZOOM ROM', md5: 'e255264d85d5765013b1b2fa8109dd53', required: false },
      { filename: 'neocd_f.rom', description: 'Neo Geo CD Front Loader BIOS', md5: '8834880c33164ccbe6476b559f3e37de', required: false },
      { filename: 'neocd_sf.rom', description: 'Neo Geo CD Front Loader BIOS (SMKDAN)', md5: '043d76d5f0ef836500700c34faef774d', required: false },
      { filename: 'neocd_t.rom', description: 'Neo Geo CD Top Loader BIOS', md5: 'de3cf45d227ad44645b22aa83b49f450', required: false },
      { filename: 'neocd_st.rom', description: 'Neo Geo CD Top Loader BIOS (SMKDAN)', md5: 'f6325a33c6d63ea4b9162a3fa8c32727', required: false },
      { filename: 'neocd_z.rom', description: 'Neo Geo CDZ BIOS', md5: '11526d58d4c524daef7d5d677dc6b004', required: false },
      { filename: 'neocd_sz.rom', description: 'Neo Geo CDZ BIOS (SMKDAN)', md5: '971ee8a36fb72da57aed01758f0a37f5', required: false },
      { filename: 'uni-bioscd.rom', description: 'Neo Geo CD Universe BIOS 3.3', md5: '08ca8b2dba6662e8024f9e789711c6fc', required: false },
    ],
    touchLayout: 'simple',
    defaultRomPath: '/roms/neocd',
    hostPathExample: '/path/to/roms/NeoGeoCD',
    category: 'snk',
  },
  channelf: {
    id: 'channelf',
    name: 'Fairchild Channel F',
    ejsSystemId: 'channelf',
    retroarchCore: 'freechaf',
    extensions: ['.bin', '.chf', '.zip'],
    biosFiles: [
      { filename: 'sl31253.bin', description: 'Channel F BIOS (SL31253)', md5: 'ac9804d4c0e9d07e33472e3726ed15c3', required: true },
      { filename: 'sl31254.bin', description: 'Channel F BIOS (SL31254)', md5: 'da98f4bb3242ab80d76629021bb27585', required: true },
    ],
    touchLayout: 'simple',
    defaultRomPath: '/roms/channelf',
    hostPathExample: '/path/to/roms/ChannelF',
    category: 'other',
  },
  pc88: {
    id: 'pc88',
    name: 'NEC PC-8801',
    ejsSystemId: 'pc88',
    retroarchCore: 'quasi88',
    extensions: ['.d88', '.t88', '.zip'],
    biosFiles: [
      { filename: 'n88.rom', description: 'PC-8801 N88-BASIC ROM', md5: '4f984e04a99d56c4cfe36115415d6eb8', required: true },
    ],
    touchLayout: 'modern',
    defaultRomPath: '/roms/pc88',
    hostPathExample: '/path/to/roms/PC88',
    category: 'computer',
  },
  x1: {
    id: 'x1',
    name: 'Sharp X1',
    ejsSystemId: 'x1',
    retroarchCore: 'x1',
    extensions: ['.dx1', '.2d', '.2hd', '.tfd', '.d88', '.zip', '.7z'],
    biosFiles: [
      { filename: 'IPLROM.X1', description: 'X1 IPL ROM', md5: 'eeeea1cd29c6e0e8b094790ae969bfa7', required: true },
    ],
    touchLayout: 'modern',
    defaultRomPath: '/roms/x1',
    hostPathExample: '/path/to/roms/SharpX1',
    category: 'computer',
  },
  p2000: {
    id: 'p2000',
    name: 'Philips P2000T',
    ejsSystemId: 'p2000',
    retroarchCore: 'm2000',
    extensions: ['.cas', '.zip'],
    biosFiles: [],
    touchLayout: 'modern',
    defaultRomPath: '/roms/p2000',
    hostPathExample: '/path/to/roms/P2000',
    category: 'computer',
  },
  wolf3d: {
    id: 'wolf3d',
    name: 'Wolfenstein 3D',
    ejsSystemId: 'wolf3d',
    retroarchCore: 'ecwolf',
    extensions: ['.wl6', '.sod', '.sdm', '.wl1', '.zip'],
    biosFiles: [
      { filename: 'ecwolf.pk3', description: 'ECWolf engine data', md5: 'dbaa5c4e20a11000d1c4db3a2a28f374', required: true },
    ],
    touchLayout: 'modern',
    defaultRomPath: '/roms/wolf3d',
    hostPathExample: '/path/to/roms/Wolf3D',
    category: 'computer',
  },
  arduboy: {
    id: 'arduboy',
    name: 'Arduboy',
    ejsSystemId: 'arduboy',
    retroarchCore: 'ardens',
    altCores: ['arduous'],
    extensions: ['.hex', '.arduboy', '.zip'],
    biosFiles: [],
    touchLayout: 'simple',
    defaultRomPath: '/roms/arduboy',
    hostPathExample: '/path/to/roms/Arduboy',
    category: 'other',
  },
  gw: {
    id: 'gw',
    name: 'Game & Watch',
    ejsSystemId: 'gw',
    retroarchCore: 'gw',
    extensions: ['.mgw', '.zip'],
    biosFiles: [],
    touchLayout: 'simple',
    defaultRomPath: '/roms/gw',
    hostPathExample: '/path/to/roms/GameAndWatch',
    category: 'other',
  },
  lowresnx: {
    id: 'lowresnx',
    name: 'LowRes NX',
    ejsSystemId: 'lowresnx',
    retroarchCore: 'lowresnx',
    extensions: ['.nx', '.zip'],
    biosFiles: [],
    touchLayout: 'simple',
    defaultRomPath: '/roms/lowresnx',
    hostPathExample: '/path/to/roms/LowResNX',
    category: 'other',
  },
  retro8: {
    id: 'retro8',
    name: 'PICO-8',
    ejsSystemId: 'retro8',
    retroarchCore: 'retro8',
    extensions: ['.p8', '.png', '.zip'],
    biosFiles: [],
    touchLayout: 'simple',
    defaultRomPath: '/roms/retro8',
    hostPathExample: '/path/to/roms/PICO8',
    category: 'other',
  },
  tamagotchi: {
    id: 'tamagotchi',
    name: 'Tamagotchi P1',
    ejsSystemId: 'tamagotchi',
    retroarchCore: 'tamalibretro',
    extensions: ['.b', '.bin', '.zip'],
    biosFiles: [],
    touchLayout: 'simple',
    defaultRomPath: '/roms/tamagotchi',
    hostPathExample: '/path/to/roms/Tamagotchi',
    category: 'other',
  },
  tic80: {
    id: 'tic80',
    name: 'TIC-80',
    ejsSystemId: 'tic80',
    retroarchCore: 'tic80',
    extensions: ['.tic', '.zip'],
    biosFiles: [],
    touchLayout: 'simple',
    defaultRomPath: '/roms/tic80',
    hostPathExample: '/path/to/roms/TIC80',
    category: 'other',
  },
  cdi: {
    id: 'cdi',
    name: 'Philips CD-i',
    ejsSystemId: 'cdi',
    retroarchCore: 'same_cdi',
    extensions: ['.chd', '.iso'],
    biosFiles: [
      { filename: 'cdibios.zip', description: 'CD-i BIOS bundle (cdi200, cdi220b, slave test ROM)', md5: '80efc8294a76783c92e9f7b5a6b6c11b', required: true },
      { filename: 'cdimono1.zip', description: 'CD-i Mono1 BIOS bundle', md5: 'c59f92647701428bc453976740eb75cf', required: true },
      { filename: 'cdimono2.zip', description: 'CD-i Mono2 / Digital Video Cartridge BIOS bundle', md5: '85084d1702b14385a0d3bdceb38501a3', required: false },
    ],
    touchLayout: 'simple',
    defaultRomPath: '/roms/cdi',
    hostPathExample: '/path/to/roms/CDi',
    category: 'other',
  },
  amstradcpc: {
    id: 'amstradcpc',
    name: 'Amstrad CPC',
    ejsSystemId: 'amstradcpc',
    retroarchCore: 'cap32',
    altCores: ['crocods'],
    extensions: ['.dsk', '.sna', '.kcr', '.cpr', '.tap', '.cdt', '.voc', '.m3u'],
    biosFiles: [],
    touchLayout: 'simple',
    defaultRomPath: '/roms/amstradcpc',
    hostPathExample: '/path/to/roms/AmstradCPC',
    category: 'computer',
  },
  zxspectrum: {
    id: 'zxspectrum',
    name: 'ZX Spectrum',
    ejsSystemId: 'zxspectrum',
    retroarchCore: 'fuse',
    extensions: ['.tzx', '.tap', '.z80', '.rzx', '.scl', '.trd'],
    biosFiles: [
      { filename: 'fuse/128p-0.rom', description: 'Pentagon 128K ROM 0', md5: 'a249565f03b98d004ee7f019570069cd', required: false },
      { filename: 'fuse/128p-1.rom', description: 'Pentagon 128K ROM 1', md5: '6e09e5d3c4aef166601669feaaadc01c', required: false },
      { filename: 'fuse/trdos.rom', description: 'Pentagon TR-DOS ROM', md5: '0da70a5d2a0e733398e005b96b7e4ba6', required: false },
      { filename: 'fuse/gluck.rom', description: 'Pentagon 512K Gluck ROM', md5: 'd5869034604dbfd2c1d54170e874fd0a', required: false },
      { filename: 'fuse/256s-0.rom', description: 'Scorpion 256K ROM 0', md5: 'b9fda5b6a747ff037365b0e2d8c4379a', required: false },
      { filename: 'fuse/256s-1.rom', description: 'Scorpion 256K ROM 1', md5: '643861ad34831b255bf2eb64e8b6ecb8', required: false },
      { filename: 'fuse/256s-2.rom', description: 'Scorpion 256K ROM 2', md5: 'd8ad507b1c915a9acfe0d73957082926', required: false },
      { filename: 'fuse/256s-3.rom', description: 'Scorpion 256K ROM 3', md5: 'ce0723f9bc02f4948c15d3b3230ae831', required: false },
    ],
    touchLayout: 'simple',
    defaultRomPath: '/roms/zxspectrum',
    hostPathExample: '/path/to/roms/ZXSpectrum',
    category: 'computer',
  },
};

/** Get all systems sorted by category then name */
export function getSystemsByCategory(): Record<string, SystemDef[]> {
  const categories: Record<string, SystemDef[]> = {};
  for (const sys of Object.values(SYSTEMS)) {
    if (!categories[sys.category]) categories[sys.category] = [];
    categories[sys.category].push(sys);
  }
  for (const cat of Object.keys(categories)) {
    categories[cat].sort((a, b) => a.name.localeCompare(b.name));
  }
  return categories;
}

/** Get all systems as flat sorted array */
export function getAllSystems(): SystemDef[] {
  return Object.values(SYSTEMS)
    .sort((a, b) => a.name.localeCompare(b.name));
}

/** Category display names */
export const CATEGORY_LABELS: Record<string, string> = {
  nintendo: 'Nintendo',
  sega: 'Sega',
  sony: 'Sony',
  microsoft: 'Microsoft',
  atari: 'Atari',
  nec: 'NEC',
  snk: 'SNK',
  arcade: 'Arcade',
  other: 'Other Consoles',
  computer: 'Computers & Other',
};

/**
 * Resolve a system ID or legacy core name to the EmulatorJS system ID.
 * EmulatorJS 4.x uses system IDs as EJS_core, NOT RetroArch core names.
 */
export function resolveCore(idOrLegacy: string): string {
  // If it's already a valid system ID, return the EJS system ID
  if (SYSTEMS[idOrLegacy]) return SYSTEMS[idOrLegacy].ejsSystemId;

  // Check if it matches any ejsSystemId
  for (const sys of Object.values(SYSTEMS)) {
    if (sys.ejsSystemId === idOrLegacy) return idOrLegacy;
  }

  // Check if it's a RetroArch core name — map back to system ID
  for (const sys of Object.values(SYSTEMS)) {
    if (sys.retroarchCore === idOrLegacy) return sys.ejsSystemId;
    if (sys.altCores?.includes(idOrLegacy)) return sys.ejsSystemId;
  }

  // Strip libretro- prefix (legacy linuxserver format)
  if (idOrLegacy.startsWith('libretro-')) {
    return resolveCore(idOrLegacy.replace('libretro-', ''));
  }

  return idOrLegacy;
}

/** EmulatorJS local data path (served by our backend from /data/emulatorjs/) */
export const EMULATORJS_CDN = '/emulatorjs/';

/** Get BIOS files for a system */
export function getSystemBios(systemId: string): BiosFile[] {
  return SYSTEMS[systemId]?.biosFiles || [];
}

/** Get all unique BIOS files across all systems */
export function getAllBiosFiles(): { systemId: string; bios: BiosFile }[] {
  const result: { systemId: string; bios: BiosFile }[] = [];
  for (const sys of Object.values(SYSTEMS)) {
    for (const bios of sys.biosFiles) {
      result.push({ systemId: sys.id, bios });
    }
  }
  return result;
}
