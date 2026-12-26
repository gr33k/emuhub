const REMOTE_CONTROL_CONTRACT_VERSION = 3;

const SYSTEM_LAYOUT_GROUPS = {
  nes: ['nes', 'fds'],
  snes: ['snes'],
  'game-boy': ['gb'],
  'game-boy-color': ['gbc'],
  gba: ['gba'],
  n64: ['n64'],
  'nintendo-ds': ['nds'],
  'virtual-boy': ['vb'],
  'pocket-two': ['pokemini'],
  gamecube: ['gamecube'],
  'wii-classic': ['wii'],
  'sega-two': ['segams', 'segagg', 'segasg'],
  'sega-six': ['segamd', 'segacd', 'sega32x'],
  'sega-saturn': ['segasaturn'],
  dreamcast: ['dreamcast'],
  playstation: ['psx', 'ps2', 'ps3'],
  psp: ['psp'],
  atari2600: ['atari2600'],
  atari5200: ['atari5200'],
  atari7800: ['atari7800'],
  jaguar: ['jaguar'],
  lynx: ['lynx'],
  pce: ['pce', 'pcecd', 'supergrafx'],
  pcfx: ['pcfx'],
  'neo-geo-pocket': ['ngp'],
  'arcade-six': ['arcade'],
  'neo-geo-four': ['neocd'],
  'three-do': ['3do'],
  colecovision: ['colecovision'],
  odyssey2: ['odyssey2'],
  vectrex: ['vectrex'],
  intellivision: ['intv'],
  wonderswan: ['ws'],
  'channel-f': ['channelf'],
  arduboy: ['arduboy'],
  'game-watch': ['gw'],
  tamagotchi: ['tamagotchi'],
  fantasy: ['lowresnx', 'retro8', 'tic80'],
  fps: ['doom', 'quake', 'quake2', 'wolf3d'],
  cdi: ['cdi'],
  computer: [
    'dos', 'msx', 'msx2', 'amiga', 'c64', 'c128', 'vic20', 'pet', 'plus4',
    'scummvm', 'zx81', 'pc88', 'x1', 'p2000', 'amstradcpc', 'zxspectrum',
  ],
};

const LAYOUT_BY_SYSTEM_ID = Object.freeze(Object.entries(SYSTEM_LAYOUT_GROUPS).reduce((result, [layout, systems]) => {
  for (const systemId of systems) result[systemId] = layout;
  return result;
}, {}));

const REMOTE_CONTROL_SYSTEM_IDS = Object.freeze(Object.keys(LAYOUT_BY_SYSTEM_ID).sort());
const HANDHELD_SYSTEM_IDS = new Set(['gb', 'gbc', 'gba', 'ngp', 'ws', 'vb', 'pokemini', 'lynx', 'segagg', 'nds', 'psp']);
const DIRECTIONS = ['up', 'down', 'left', 'right'];
const UTILITIES = ['start', 'select'];
const KEYBOARD_KEYPAD = [
  'keyboard_0', 'keyboard_1', 'keyboard_2', 'keyboard_3', 'keyboard_4',
  'keyboard_5', 'keyboard_6', 'keyboard_7', 'keyboard_8', 'keyboard_9',
  'keyboard_minus', 'keyboard_equal', 'keyboard_asterisk', 'keyboard_hash',
];
const COMPUTER_EXTRA_BUTTONS = {
  dos: ['y'],
  msx: ['keyboard_space'],
  msx2: ['keyboard_space'],
  amiga: ['keyboard_alt', 'keyboard_space'],
  c64: ['keyboard_enter', 'keyboard_space'],
  c128: ['keyboard_enter', 'keyboard_space'],
  vic20: ['keyboard_enter', 'keyboard_space'],
  pet: ['keyboard_enter', 'keyboard_space'],
  plus4: ['keyboard_enter', 'keyboard_space'],
  scummvm: ['keyboard_escape'],
  zx81: ['keyboard_enter', 'keyboard_space'],
  pc88: ['keyboard_enter', 'keyboard_space'],
  x1: ['keyboard_enter', 'keyboard_space'],
  p2000: ['keyboard_enter', 'keyboard_space'],
  amstradcpc: ['keyboard_enter', 'keyboard_space'],
  zxspectrum: ['keyboard_enter', 'keyboard_space'],
};

function uniqueButtons(...groups) {
  return [...new Set(groups.flat().filter(Boolean))];
}

function controlsForLayout(layout, systemId) {
  const digital = { left: 'digital8' };
  const dualAnalog = { left: 'analog', right: 'analog' };
  switch (layout) {
    case 'gba':
      return { buttons: uniqueButtons(DIRECTIONS, ['a', 'b', 'l1', 'r1'], UTILITIES), stickModes: digital };
    case 'snes':
    case 'nintendo-ds':
      return { buttons: uniqueButtons(DIRECTIONS, ['a', 'b', 'x', 'y', 'l1', 'r1'], UTILITIES), stickModes: digital };
    case 'n64':
      return {
        buttons: uniqueButtons(DIRECTIONS, ['b', 'y', 'l1', 'l2', 'r1', 'start']),
        stickModes: dualAnalog,
      };
    case 'virtual-boy':
      return {
        buttons: uniqueButtons(DIRECTIONS, ['a', 'b', 'l1', 'r1', 'l2', 'r2', 'l3', 'r3'], UTILITIES),
        stickModes: digital,
      };
    case 'gamecube':
      return {
        buttons: uniqueButtons(DIRECTIONS, ['a', 'b', 'x', 'y', 'r1', 'l2', 'r2', 'start']),
        stickModes: dualAnalog,
      };
    case 'wii-classic':
    case 'playstation':
      return {
        buttons: uniqueButtons(DIRECTIONS, ['a', 'b', 'x', 'y', 'l1', 'r1', 'l2', 'r2', 'l3', 'r3'], UTILITIES),
        stickModes: dualAnalog,
      };
    case 'sega-six':
      return { buttons: uniqueButtons(DIRECTIONS, ['a', 'b', 'x', 'y', 'l1', 'r1'], UTILITIES), stickModes: digital };
    case 'sega-saturn':
      return {
        buttons: uniqueButtons(DIRECTIONS, ['a', 'b', 'x', 'y', 'l1', 'r1', 'l2', 'r2', 'start']),
        stickModes: digital,
      };
    case 'dreamcast':
      return {
        buttons: uniqueButtons(DIRECTIONS, ['a', 'b', 'x', 'y', 'l2', 'r2', 'start']),
        stickModes: { left: 'analog' },
      };
    case 'psp':
      return {
        buttons: uniqueButtons(DIRECTIONS, ['a', 'b', 'x', 'y', 'l1', 'r1'], UTILITIES),
        stickModes: { left: 'analog' },
      };
    case 'atari2600':
      return { buttons: uniqueButtons(DIRECTIONS, ['b'], UTILITIES), stickModes: digital };
    case 'atari5200':
      return {
        buttons: uniqueButtons(DIRECTIONS, ['a', 'b'], UTILITIES, KEYBOARD_KEYPAD),
        stickModes: { left: 'analog' },
      };
    case 'atari7800':
      return { buttons: uniqueButtons(DIRECTIONS, ['a', 'b'], UTILITIES), stickModes: digital };
    case 'neo-geo-pocket':
      return { buttons: uniqueButtons(DIRECTIONS, ['a', 'b', 'start']), stickModes: digital };
    case 'pocket-two':
      return { buttons: uniqueButtons(DIRECTIONS, ['a', 'b', 'l1', 'r1', 'select']), stickModes: digital };
    case 'odyssey2':
      return { buttons: uniqueButtons(DIRECTIONS, ['b', 'y', 'select']), stickModes: digital };
    case 'jaguar':
      return {
        buttons: uniqueButtons(DIRECTIONS, ['a', 'b', 'x', 'y', 'l1', 'r1', 'l2', 'r2', 'l3', 'r3'], UTILITIES, KEYBOARD_KEYPAD),
        stickModes: digital,
      };
    case 'lynx':
      return { buttons: uniqueButtons(DIRECTIONS, ['a', 'b', 'l1', 'r1', 'start']), stickModes: digital };
    case 'pcfx':
      return { buttons: uniqueButtons(DIRECTIONS, ['a', 'b', 'x', 'y', 'l1', 'r1'], UTILITIES), stickModes: digital };
    case 'arcade-six':
      return { buttons: uniqueButtons(DIRECTIONS, ['y', 'x', 'l1', 'b', 'a', 'r1'], UTILITIES), stickModes: digital };
    case 'neo-geo-four':
      return { buttons: uniqueButtons(DIRECTIONS, ['a', 'b', 'x', 'y'], UTILITIES), stickModes: digital };
    case 'three-do':
      return { buttons: uniqueButtons(DIRECTIONS, ['a', 'b', 'x', 'y', 'l1'], UTILITIES), stickModes: digital };
    case 'colecovision':
      return {
        buttons: uniqueButtons(DIRECTIONS, ['a', 'b', 'x', 'y', 'l1', 'r1', 'l2', 'r2', 'l3', 'r3'], UTILITIES),
        stickModes: digital,
      };
    case 'vectrex':
      return {
        buttons: uniqueButtons(DIRECTIONS, ['a', 'b', 'x', 'y'], UTILITIES),
        stickModes: { left: 'analog' },
      };
    case 'intellivision':
      return {
        buttons: uniqueButtons(DIRECTIONS, ['a', 'b', 'y', 'l2', 'r2', 'l3', 'r3'], UTILITIES),
        stickModes: { left: 'analog' },
      };
    case 'wonderswan':
      return { buttons: uniqueButtons(DIRECTIONS, ['a', 'b', 'x', 'y', 'start']), stickModes: digital };
    case 'arduboy':
      return { buttons: uniqueButtons(DIRECTIONS, ['a', 'b']), stickModes: digital };
    case 'game-watch':
      return {
        buttons: uniqueButtons(DIRECTIONS, ['a', 'b', 'x', 'y', 'l1', 'r1', 'l2', 'r2', 'l3', 'r3'], UTILITIES),
        stickModes: digital,
      };
    case 'channel-f':
      return { buttons: uniqueButtons(DIRECTIONS, ['a', 'b', 'x', 'y'], UTILITIES), stickModes: digital };
    case 'tamagotchi':
      return { buttons: ['a', 'b', 'y'], stickModes: {} };
    case 'cdi':
      return { buttons: uniqueButtons(DIRECTIONS, ['a', 'b', 'y', 'select', 'start']), stickModes: digital };
    case 'sega-two':
      if (systemId === 'segagg') {
        return { buttons: uniqueButtons(DIRECTIONS, ['a', 'b', 'start']), stickModes: digital };
      }
      return { buttons: uniqueButtons(DIRECTIONS, ['a', 'b'], UTILITIES), stickModes: digital };
    case 'fantasy':
      return { buttons: uniqueButtons(DIRECTIONS, ['a', 'b', 'x', 'y'], UTILITIES), stickModes: digital };
    case 'fps':
      return {
        buttons: uniqueButtons(DIRECTIONS, ['a', 'b', 'x', 'y', 'l1', 'r1', 'l2', 'r2', 'l3', 'r3'], UTILITIES),
        stickModes: dualAnalog,
      };
    case 'computer':
      if (systemId === 'scummvm') {
        return {
          buttons: uniqueButtons(DIRECTIONS, ['primary', 'secondary'], UTILITIES, COMPUTER_EXTRA_BUTTONS[systemId]),
          stickModes: { left: 'analog' },
        };
      }
      return {
        buttons: uniqueButtons(DIRECTIONS, ['a', 'b'], UTILITIES, COMPUTER_EXTRA_BUTTONS[systemId]),
        stickModes: digital,
      };
    default:
      return { buttons: uniqueButtons(DIRECTIONS, ['a', 'b'], UTILITIES), stickModes: digital };
  }
}

function getRemoteControlProfile(systemId = '', _game = null) {
  const normalizedSystemId = String(systemId || '').trim().toLowerCase();
  const layoutFamily = LAYOUT_BY_SYSTEM_ID[normalizedSystemId] || 'generic';
  const control = controlsForLayout(layoutFamily, normalizedSystemId);
  const analogSticks = Object.entries(control.stickModes)
    .filter(([, mode]) => mode === 'analog')
    .map(([stick]) => stick);

  return {
    contractVersion: REMOTE_CONTROL_CONTRACT_VERSION,
    profile: normalizedSystemId === 'scummvm' ? 'pointer_required' : 'retropad',
    keyboardMode: 'retropad',
    gamepadMode: 'standard',
    layoutFamily,
    orientationHint: HANDHELD_SYSTEM_IDS.has(normalizedSystemId) ? 'portrait' : 'landscape',
    buttons: control.buttons,
    analogSticks,
    stickModes: control.stickModes,
    flags: {
      pointerPrimary: normalizedSystemId === 'scummvm',
      pointerRelative: ['scummvm', 'quake', 'quake2', 'wolf3d'].includes(normalizedSystemId),
      requiresKeyboard: layoutFamily === 'computer',
    },
  };
}

module.exports = {
  LAYOUT_BY_SYSTEM_ID,
  REMOTE_CONTROL_CONTRACT_VERSION,
  REMOTE_CONTROL_SYSTEM_IDS,
  getRemoteControlProfile,
};
