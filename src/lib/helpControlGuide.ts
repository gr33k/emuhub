import { SYSTEMS } from '@/config/systems';
import { resolvePlayerControlProfile } from '@/lib/playerControlProfiles';

export type ControlRow = { action: string; keyboard: string; gamepad: string };
export type HelpControlGuide = {
  systemName: string;
  coreId: string;
  context: string;
  rows: ControlRow[];
  notes: string[];
};

// Button names are printed on the controller; each slash follows the action order in its row.
const firstFace = '8BitDo B · Xbox A · PS ×';
const secondFace = '8BitDo A · Xbox B · PS ○';
const firstTwoFaces = '8BitDo B / A · Xbox A / B · PS × / ○';
const otherTwoFaces = '8BitDo Y / X · Xbox X / Y · PS □ / △';

const browserRows: Record<string, ControlRow[]> = {
  nes: [
    { action: 'Move', keyboard: 'Arrow keys', gamepad: 'D-pad or left stick' },
    { action: 'B', keyboard: 'Z', gamepad: firstFace },
    { action: 'A', keyboard: 'X', gamepad: secondFace },
    { action: 'Start / Select', keyboard: 'Enter / Shift', gamepad: 'Start / Select' },
  ],
  standard: [
    { action: 'Move', keyboard: 'Arrow keys', gamepad: 'D-pad or left stick' },
    { action: 'B / A', keyboard: 'Z / X', gamepad: firstTwoFaces },
    { action: 'Y / X', keyboard: 'A / S', gamepad: otherTwoFaces },
    { action: 'Shoulders', keyboard: 'Q / W', gamepad: 'L1 / R1' },
    { action: 'Start / Select', keyboard: 'Enter / Shift', gamepad: 'Start / Select' },
  ],
  'sega-six': [
    { action: 'Move', keyboard: 'Arrow keys', gamepad: 'D-pad or left stick' },
    { action: 'A / B / C', keyboard: 'Z / X / C', gamepad: 'Core RetroPad face buttons' },
    { action: 'X / Y / Z', keyboard: 'A / S / D', gamepad: 'Core RetroPad face / shoulder buttons' },
    { action: 'Start / Mode', keyboard: 'Enter / Shift', gamepad: 'Start / Select' },
  ],
  'arcade-six': [
    { action: 'Move', keyboard: 'Arrow keys', gamepad: 'D-pad or left stick' },
    { action: 'Buttons 1–3', keyboard: 'Z / X / C', gamepad: '8BitDo B / A / R1 · Xbox A / B / RB · PS × / ○ / R1' },
    { action: 'Buttons 4–6', keyboard: 'A / S / D', gamepad: '8BitDo Y / X / L1 · Xbox X / Y / LB · PS □ / △ / L1' },
    { action: 'Start / Coin', keyboard: 'Enter / Shift', gamepad: 'Start / Select' },
  ],
  n64: [
    { action: 'Move', keyboard: 'Arrow keys', gamepad: 'Left stick' },
    { action: 'B / A', keyboard: 'Z / X', gamepad: firstTwoFaces },
    { action: 'C buttons', keyboard: 'W A S D or C / V', gamepad: 'Right stick or core mapping' },
    { action: 'Start / Select', keyboard: 'Enter / Shift', gamepad: 'Start / Select' },
  ],
  playstation: [
    { action: 'D-pad', keyboard: 'Arrow keys', gamepad: 'D-pad' },
    { action: 'Cross / Circle', keyboard: 'Z / X', gamepad: firstTwoFaces },
    { action: 'Square / Triangle', keyboard: 'A / S', gamepad: otherTwoFaces },
    { action: 'L1 / R1 / L2 / R2', keyboard: 'Q / W / E / R', gamepad: 'Matching shoulders and triggers' },
    { action: 'Start / Select', keyboard: 'Enter / Shift', gamepad: 'Start / Select' },
  ],
  'dual-analog': [
    { action: 'Move / look', keyboard: 'Arrow keys / core-specific keys', gamepad: 'Left / right sticks' },
    { action: 'Primary / secondary', keyboard: 'X / Z', gamepad: '8BitDo A / B · Xbox B / A · PS ○ / ×' },
    { action: 'Other face buttons', keyboard: 'A / S', gamepad: otherTwoFaces },
    { action: 'Start / Select', keyboard: 'Enter / Shift', gamepad: 'Start / Select' },
  ],
  computer: [
    { action: 'Keyboard', keyboard: 'Original machine keys', gamepad: 'Switch to Keyboard input for text' },
    { action: 'Move', keyboard: 'Arrow keys; some games use WASD', gamepad: 'D-pad or left stick' },
    { action: 'Action', keyboard: 'Space / Enter / game-specific key', gamepad: 'Core RetroPad mapping' },
    { action: 'Menu', keyboard: 'Game-specific key', gamepad: 'Start / Select where supported' },
  ],
};

export function getHelpControlGuide(systemId: string, coreId: string): HelpControlGuide {
  const system = SYSTEMS[systemId];
  const profile = resolvePlayerControlProfile(systemId, coreId);
  const selectedCore = profile.cores.includes(coreId) ? coreId : profile.primaryCore;
  const base = {
    systemName: profile.systemName,
    coreId: selectedCore,
    context: 'Browser player default',
    rows: browserRows[profile.visual] || browserRows.standard,
    notes: ['Button names follow the order of the actions in each row. A game or a saved custom mapping can change individual buttons.'],
  };

  if (systemId === 'psx') return {
    ...base,
    rows: browserRows.playstation,
  };
  if ((systemId === 'wii' || systemId === 'gamecube') && selectedCore !== profile.primaryCore) return {
    ...base,
    context: 'Browser player · alternate core',
    notes: ['This alternate browser core can change individual bindings. Check its in-game Controls panel. Windows native games use Dolphin and its separate profile.'],
  };
  if (systemId === 'wii') return {
    ...base,
    context: 'Windows desktop · Dolphin default',
    rows: [
      { action: 'Move', keyboard: 'W A S D', gamepad: 'Left stick' },
      { action: 'Point', keyboard: 'Mouse (starts active with no pad)', gamepad: 'Right stick (starts active with pad)' },
      { action: 'Switch pointer', keyboard: 'M', gamepad: 'Click right stick (R3)' },
      { action: 'Wii A / B', keyboard: 'Left / right mouse click', gamepad: 'SN30 Pro A / B face buttons' },
      { action: 'Wii + / −', keyboard: 'E / Q', gamepad: 'Start / Select' },
      { action: 'Nunchuk C / Z', keyboard: 'Left Ctrl / Left Shift', gamepad: 'L1 / L2' },
    ],
    notes: [
      'R3 or M switches between right-stick and direct mouse pointing. The pointer stays where you leave it.',
      'The controller can connect after the game starts. Motion-heavy games may need different bindings.',
      'The browser Dolphin core and custom Dolphin profiles may use different controls.',
    ],
  };
  if (systemId === 'gamecube') return {
    ...base,
    context: 'Windows desktop · Dolphin default',
    rows: [
      { action: 'Main stick / C-stick', keyboard: 'Arrow keys / I J K L', gamepad: 'Left / right sticks' },
      { action: 'A / B / X / Y', keyboard: 'X / Z / C / S', gamepad: 'Matching SN30 Pro face buttons' },
      { action: 'Start', keyboard: 'Enter', gamepad: 'Start' },
      { action: 'L / R / Z', keyboard: 'Q / W / D', gamepad: 'L2 / R2 / R1' },
      { action: 'D-pad', keyboard: 'T F G H', gamepad: 'D-pad' },
    ],
    notes: ['The Windows client selects its keyboard or SN30 Pro profile when the game launches. A pad connected after a keyboard-only launch may need a relaunch.'],
  };
  if (systemId === 'xbox360') return {
    ...base,
    context: 'Windows desktop · Xenia keyboard default',
    rows: [
      { action: 'Move / look', keyboard: 'W A S D / arrow keys', gamepad: 'Left / right sticks' },
      { action: 'A / B', keyboard: 'Space or Enter / C', gamepad: 'A / B' },
      { action: 'X / Y', keyboard: 'E / R', gamepad: 'X / Y' },
      { action: 'Start / Back / Guide', keyboard: 'Tab / Backspace / F1', gamepad: 'Start / Back / Guide' },
      { action: 'Left / right trigger', keyboard: 'Q / F', gamepad: 'LT / RT' },
      { action: 'Left / right shoulder', keyboard: 'Shift / G', gamepad: 'LB / RB' },
      { action: 'Stick clicks / D-pad', keyboard: 'Ctrl / V · I J K L', gamepad: 'Stick clicks / D-pad' },
    ],
    notes: [
      'In Halo Reach, Space jumps, E handles the X action, R handles the Y action, and F fires. Tab opens Start. Alt+F4 exits Xenia and returns to EmuHub.',
      'Xenia maps keyboard keys to Xbox controller buttons. Its standard keyboard path uses arrow keys for the right stick; mouse aim is not part of this default.',
      'A saved custom Xenia binding takes precedence over the EmuHub default for that button.',
    ],
  };
  if (systemId === 'psp') return {
    ...base,
    context: 'Windows desktop · PPSSPP default',
    rows: [
      { action: 'Move', keyboard: 'Provider keyboard profile', gamepad: 'D-pad or left stick' },
      { action: 'Cross / Circle', keyboard: 'Provider keyboard profile', gamepad: firstTwoFaces },
      { action: 'Square / Triangle', keyboard: 'Provider keyboard profile', gamepad: otherTwoFaces },
      { action: 'Start / Select', keyboard: 'Provider keyboard profile', gamepad: 'Physical Start / Select' },
    ],
    notes: ['The SN30 Pro Start mapping was physically checked in Darius Burst. PPSSPP or a saved profile may remap keys.'],
  };
  if (systemId === 'ps3' || systemId === 'ps2' || systemId === 'xbox') return {
    ...base,
    context: 'Windows desktop · native emulator',
    rows: [
      { action: 'Move / look', keyboard: 'Saved emulator keyboard profile', gamepad: 'D-pad and left / right sticks' },
      { action: 'Face buttons', keyboard: 'Saved emulator keyboard profile', gamepad: 'Physical face buttons' },
      { action: 'Shoulders / triggers', keyboard: 'Saved emulator keyboard profile', gamepad: 'Physical shoulders / triggers' },
      { action: 'Start / Select', keyboard: 'Saved emulator keyboard profile', gamepad: 'Physical Start / Select' },
    ],
    notes: [
      systemId === 'ps3' ? 'The SN30 Pro default was physically checked in God of War: Ascension.' : 'Exact native bindings depend on the installed emulator profile and still need title-by-title checks.',
      ...(systemId === 'xbox' ? ['On the tested SN30 Pro, Select + Start opens xemu’s own menu. Home did not open xemu’s menu in this Windows build.'] : []),
      'Open the emulator’s own input settings to inspect or change a saved profile.',
    ],
  };
  if (systemId === 'nds') return {
    ...base,
    notes: [...base.notes, 'Touch-screen input depends on the player and core. Direct mouse-to-touch control on Windows is still being qualified.'],
  };
  if (system?.category === 'computer') return {
    ...base,
    notes: [...base.notes, 'Computer games often need their original keyboard. The player’s Input selector can switch between Keyboard and Gamepad where offered.'],
  };
  return base;
}
