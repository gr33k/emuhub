import { getClientRuntimeProfile } from "./clientPerformance";

type ReadableButton = {
  pressed?: boolean;
  touched?: boolean;
  value?: number;
};

type ReadableGamepad = {
  id?: string;
  index?: number;
  connected?: boolean;
  mapping?: string;
  timestamp?: number;
  axes?: ArrayLike<number>;
  buttons?: ArrayLike<ReadableButton | null>;
  vibrationActuator?: unknown;
};

const SF30_PRO_RAW_ID_PATTERN = /\b8bitdo\s+sf30\s+pro\b.*\bvendor:\s*2dc8\b.*\bproduct:\s*6100\b/i;
const SF30_PRO_STANDARD_TO_RAW_BUTTON = Object.freeze([
  1, 0, 4, 3,
  6, 7, 8, 9,
  10, 11, 13, 14,
] as const);

function readButton(button: ReadableButton | null | undefined) {
  const value = Math.max(0, Math.min(1, Number(button?.value) || 0));
  return {
    pressed: Boolean(button?.pressed) || value > 0.5,
    touched: Boolean(button?.touched) || value > 0,
    value,
  };
}

function syntheticButton(pressed: boolean) {
  return {
    pressed,
    touched: pressed,
    value: pressed ? 1 : 0,
  };
}

export function isRawLgWebOsSf30Pro(gamepad: ReadableGamepad | null | undefined) {
  return Boolean(
    gamepad
    && String(gamepad.mapping || "").toLowerCase() !== "standard"
    && SF30_PRO_RAW_ID_PATTERN.test(String(gamepad.id || "")),
  );
}

export function normalizeLgWebOsGamepad(
  gamepad: ReadableGamepad | null | undefined,
): ReadableGamepad | null | undefined {
  if (!isRawLgWebOsSf30Pro(gamepad)) return gamepad;

  const rawButtons = Array.from(gamepad?.buttons || []);
  const rawAxes = Array.from(gamepad?.axes || [], (value) => Number(value) || 0);
  const hatX = rawAxes[4] || 0;
  const hatY = rawAxes[5] || 0;
  const buttons = SF30_PRO_STANDARD_TO_RAW_BUTTON.map((rawIndex) => readButton(rawButtons[rawIndex]));
  buttons.push(
    syntheticButton(hatY < -0.5),
    syntheticButton(hatY > 0.5),
    syntheticButton(hatX < -0.5),
    syntheticButton(hatX > 0.5),
    readButton(rawButtons[2]),
  );

  return {
    ...gamepad,
    id: String(gamepad?.id || ""),
    index: Number(gamepad?.index) || 0,
    connected: gamepad?.connected !== false,
    mapping: "standard",
    timestamp: Number(gamepad?.timestamp) || 0,
    axes: rawAxes.slice(0, 4),
    buttons,
  };
}

export function installLgWebOsGamepadNormalization() {
  if (typeof navigator === "undefined" || getClientRuntimeProfile().family !== "webos") return false;
  const currentNavigator = navigator as Navigator & {
    __emuhubLgGamepadNormalized?: boolean;
  };
  if (currentNavigator.__emuhubLgGamepadNormalized) return true;
  if (typeof currentNavigator.getGamepads !== "function") return false;

  const originalGetGamepads = currentNavigator.getGamepads.bind(currentNavigator);
  try {
    Object.defineProperty(currentNavigator, "getGamepads", {
      configurable: true,
      value: () => Array.from(originalGetGamepads(), normalizeLgWebOsGamepad),
    });
    Object.defineProperty(currentNavigator, "__emuhubLgGamepadNormalized", {
      configurable: true,
      value: true,
    });
    return true;
  } catch (error) {
    console.warn("[EmuHub webOS] Could not normalize the raw LG gamepad report:", error);
    return false;
  }
}
