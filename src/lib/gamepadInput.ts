import type { GamepadLike } from "@/lib/gamepadProfiles";
import { detectGamepadFamily } from "@/lib/gamepadProfiles";

export const GAMEPAD_DEAD_ZONE = 0.4;

export const STANDARD_GAMEPAD_INDEX = Object.freeze({
  south: 0,
  east: 1,
  west: 2,
  north: 3,
  l1: 4,
  r1: 5,
  l2: 6,
  r2: 7,
  select: 8,
  start: 9,
  l3: 10,
  r3: 11,
  up: 12,
  down: 13,
  left: 14,
  right: 15,
  home: 16,
} as const);

export const FRONTEND_KEYBOARD_CONTRACT = Object.freeze({
  up: ["ArrowUp"],
  down: ["ArrowDown"],
  confirm: ["ArrowRight", "Enter"],
  back: ["ArrowLeft", "Backspace", "Escape"],
  search: ["/"],
  pageUp: ["PageUp"],
  pageDown: ["PageDown"],
  favorite: ["f", "F"],
});

export interface StandardGamepadState {
  up: boolean;
  down: boolean;
  left: boolean;
  right: boolean;
  south: boolean;
  east: boolean;
  confirm: boolean;
  back: boolean;
  west: boolean;
  north: boolean;
  l1: boolean;
  r1: boolean;
  l2: boolean;
  r2: boolean;
  select: boolean;
  start: boolean;
  home: boolean;
}

export const EMPTY_STANDARD_GAMEPAD_STATE: StandardGamepadState = Object.freeze({
  up: false,
  down: false,
  left: false,
  right: false,
  south: false,
  east: false,
  confirm: false,
  back: false,
  west: false,
  north: false,
  l1: false,
  r1: false,
  l2: false,
  r2: false,
  select: false,
  start: false,
  home: false,
});

export function webOsClientMenuOwnsInput(): boolean {
  return typeof document !== "undefined"
    && document.documentElement?.dataset.emuhubWebosMenuOpen === "true";
}

type ReadableGamepad = GamepadLike & {
  buttons?: ArrayLike<{ pressed?: boolean; value?: number } | null>;
};

function isButtonPressed(gamepad: ReadableGamepad, index: number) {
  const button = gamepad.buttons?.[index];
  return Boolean(button?.pressed || Number(button?.value || 0) > 0.5);
}

function isRawWindowsSn30(gamepad: ReadableGamepad) {
  return gamepad.mapping !== "standard"
    && /vendor:\s*2dc8\s+product:\s*6101/i.test(gamepad.id)
    && gamepad.buttons?.length === 16
    && gamepad.axes?.length === 10;
}

function hatNear(value: number, direction: number) {
  return Math.abs(value - direction) < 0.1;
}

export function readStandardGamepadState(
  gamepads: ArrayLike<ReadableGamepad | null | undefined> | null | undefined,
  deadZone = GAMEPAD_DEAD_ZONE,
): StandardGamepadState {
  const state = { ...EMPTY_STANDARD_GAMEPAD_STATE };
  if (!gamepads) return state;

  for (const gamepad of Array.from(gamepads)) {
    if (!gamepad || gamepad.connected === false || !gamepad.buttons?.length) continue;
    const axisX = Number(gamepad.axes?.[0] || 0);
    const axisY = Number(gamepad.axes?.[1] || 0);
    if (isRawWindowsSn30(gamepad)) {
      // Physical positions captured on the owner's Bluetooth SN30 Pro in
      // Windows WebView2. Its D-pad is a hat on axis 9, not buttons 12-15.
      const hat = Number(gamepad.axes?.[9]);
      state.up ||= [-1, -0.714285, 1].some((value) => hatNear(hat, value)) || axisY < -deadZone;
      state.down ||= [-0.142857, 0.142857, 0.428571].some((value) => hatNear(hat, value)) || axisY > deadZone;
      state.left ||= [0.428571, 0.714285, 1].some((value) => hatNear(hat, value)) || axisX < -deadZone;
      state.right ||= [-0.714285, -0.428571, -0.142857].some((value) => hatNear(hat, value)) || axisX > deadZone;
      state.south ||= isButtonPressed(gamepad, 1);
      state.east ||= isButtonPressed(gamepad, 0);
      // The SN30 Pro prints B on the bottom and A on the right. Keep the
      // positional state for cores; EmuHub menus use printed B to choose.
      state.confirm ||= isButtonPressed(gamepad, 1);
      state.back ||= isButtonPressed(gamepad, 0);
      state.west ||= isButtonPressed(gamepad, 4);
      state.north ||= isButtonPressed(gamepad, 3);
      state.l1 ||= isButtonPressed(gamepad, 6);
      state.r1 ||= isButtonPressed(gamepad, 7);
      state.l2 ||= isButtonPressed(gamepad, 8);
      state.r2 ||= isButtonPressed(gamepad, 9);
      state.select ||= isButtonPressed(gamepad, 10);
      state.start ||= isButtonPressed(gamepad, 11);
      state.home ||= isButtonPressed(gamepad, 2);
      continue;
    }
    state.up ||= isButtonPressed(gamepad, STANDARD_GAMEPAD_INDEX.up) || axisY < -deadZone;
    state.down ||= isButtonPressed(gamepad, STANDARD_GAMEPAD_INDEX.down) || axisY > deadZone;
    state.left ||= isButtonPressed(gamepad, STANDARD_GAMEPAD_INDEX.left) || axisX < -deadZone;
    state.right ||= isButtonPressed(gamepad, STANDARD_GAMEPAD_INDEX.right) || axisX > deadZone;
    state.south ||= isButtonPressed(gamepad, STANDARD_GAMEPAD_INDEX.south);
    state.east ||= isButtonPressed(gamepad, STANDARD_GAMEPAD_INDEX.east);
    const eightBitDo = detectGamepadFamily(gamepad).family === "8bitdo";
    state.confirm ||= isButtonPressed(gamepad, eightBitDo ? STANDARD_GAMEPAD_INDEX.south : STANDARD_GAMEPAD_INDEX.east);
    state.back ||= isButtonPressed(gamepad, eightBitDo ? STANDARD_GAMEPAD_INDEX.east : STANDARD_GAMEPAD_INDEX.south);
    state.west ||= isButtonPressed(gamepad, STANDARD_GAMEPAD_INDEX.west);
    state.north ||= isButtonPressed(gamepad, STANDARD_GAMEPAD_INDEX.north);
    state.l1 ||= isButtonPressed(gamepad, STANDARD_GAMEPAD_INDEX.l1);
    state.r1 ||= isButtonPressed(gamepad, STANDARD_GAMEPAD_INDEX.r1);
    state.l2 ||= isButtonPressed(gamepad, STANDARD_GAMEPAD_INDEX.l2);
    state.r2 ||= isButtonPressed(gamepad, STANDARD_GAMEPAD_INDEX.r2);
    state.select ||= isButtonPressed(gamepad, STANDARD_GAMEPAD_INDEX.select);
    state.start ||= isButtonPressed(gamepad, STANDARD_GAMEPAD_INDEX.start);
    // Browser-standard Home/Guide is index 16. Do not guess at later indexes:
    // 8BitDo exposes a distinct Star button that must remain available.
    state.home ||= isButtonPressed(gamepad, STANDARD_GAMEPAD_INDEX.home);
  }
  return state;
}
