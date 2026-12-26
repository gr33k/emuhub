export const EIGHTBITDO_STANDARD_PROFILE_ID = "8bitdo-standard";
export const EIGHTBITDO_STANDARD_PROFILE_NAME = "8BitDo · Standard layout";

export type GamepadFamily = "8bitdo" | "playstation" | "xbox" | "generic";
export type GamepadCompatibilityMode = "xinput" | "dinput" | "switch" | "standard" | "browser";
export type GamepadMappingSource =
  | "custom"
  | "8bitdo-standard"
  | "browser-standard"
  | "browser-passthrough";

export interface GamepadLike {
  id: string;
  mapping?: string;
  index?: number;
  connected?: boolean;
  buttons?: ArrayLike<unknown>;
  axes?: ArrayLike<number>;
}

export interface GamepadButtonTemplateEntry {
  index: number;
  position: string;
  commonLabel: string;
}

export interface GamepadAxisTemplateEntry {
  axes: readonly [number, number];
  position: string;
}

export const STANDARD_GAMEPAD_BUTTON_TEMPLATE = Object.freeze({
  face: Object.freeze([
    { index: 0, position: "South", commonLabel: "A / primary" },
    { index: 1, position: "East", commonLabel: "B / back" },
    { index: 2, position: "West", commonLabel: "X / secondary" },
    { index: 3, position: "North", commonLabel: "Y" },
  ] satisfies GamepadButtonTemplateEntry[]),
  shoulders: Object.freeze([
    { index: 4, position: "Left shoulder", commonLabel: "L1 / LB" },
    { index: 5, position: "Right shoulder", commonLabel: "R1 / RB" },
    { index: 6, position: "Left trigger", commonLabel: "L2 / LT" },
    { index: 7, position: "Right trigger", commonLabel: "R2 / RT" },
  ] satisfies GamepadButtonTemplateEntry[]),
  system: Object.freeze([
    { index: 8, position: "Select", commonLabel: "Select / Back / Minus" },
    { index: 9, position: "Start", commonLabel: "Start / Plus" },
    { index: 10, position: "Left stick press", commonLabel: "L3" },
    { index: 11, position: "Right stick press", commonLabel: "R3" },
    { index: 16, position: "Guide", commonLabel: "Home / Guide" },
  ] satisfies GamepadButtonTemplateEntry[]),
  dpad: Object.freeze([
    { index: 12, position: "D-pad up", commonLabel: "Up" },
    { index: 13, position: "D-pad down", commonLabel: "Down" },
    { index: 14, position: "D-pad left", commonLabel: "Left" },
    { index: 15, position: "D-pad right", commonLabel: "Right" },
  ] satisfies GamepadButtonTemplateEntry[]),
  axes: Object.freeze([
    { axes: [0, 1] as const, position: "Left stick" },
    { axes: [2, 3] as const, position: "Right stick" },
  ] satisfies GamepadAxisTemplateEntry[]),
});

const EIGHTBITDO_BRAND_PATTERN = /\b8\s*bit\s*do\b/i;
const PLAYSTATION_PATTERN = /\b(?:playstation|dualshock|dualsense|sony interactive entertainment)\b/i;
const PLAYSTATION_VENDOR_PATTERN = /\b(?:vendor(?:[\s_-]*id)?|vid)[\s:=#_-]*(?:0x)?054c\b/i;
const XBOX_PATTERN = /\b(?:xbox|xinput|x-input)\b/i;
const EIGHTBITDO_VENDOR_PATTERNS = [
  /\b(?:usb[\s_-]*)?(?:vendor(?:[\s_-]*id)?|vid)[\s:=#_-]*(?:0x)?2dc8\b/i,
  /\b(?:0x)?2dc8[-_:][0-9a-f]{4}\b/i,
];

function normalizeGamepadId(id: unknown) {
  return String(id || "").trim().replace(/\s+/g, " ");
}

function hasEightBitDoVendorId(id: string) {
  return EIGHTBITDO_VENDOR_PATTERNS.some((pattern) => pattern.test(id));
}

function eightBitDoDisplayName(id: string) {
  const brandIndex = id.search(EIGHTBITDO_BRAND_PATTERN);
  if (brandIndex < 0) return "8BitDo Controller";
  const branded = id
    .slice(brandIndex)
    .replace(EIGHTBITDO_BRAND_PATTERN, "8BitDo")
    .replace(/\s*(?:\(|\[)?(?:x-?input|d-?input|directinput|switch mode|standard gamepad|vendor(?: id)?|vid|product(?: id)?|pid)\b.*$/i, "")
    .replace(/[\s([_-]+$/g, "")
    .trim();
  return branded || "8BitDo Controller";
}

export function detectGamepadCompatibilityMode(
  id: string,
  mapping = "",
): GamepadCompatibilityMode {
  const normalized = normalizeGamepadId(id);
  if (/\b(?:xinput|x-input|xbox(?: 360| one| series)?)\b/i.test(normalized)) return "xinput";
  if (/\b(?:dinput|d-input|directinput)\b/i.test(normalized)) return "dinput";
  if (/\b(?:switch mode|nintendo switch|pro controller)\b/i.test(normalized)) return "switch";
  if (String(mapping).toLowerCase() === "standard") return "standard";
  return "browser";
}

export function gamepadCompatibilityLabel(mode: GamepadCompatibilityMode) {
  switch (mode) {
  case "xinput":
    return "XInput-compatible";
  case "dinput":
    return "DInput / browser mapping";
  case "switch":
    return "Switch-mode compatible";
  case "standard":
    return "Standard Gamepad API";
  default:
    return "Browser-provided mapping";
  }
}

export interface DetectedGamepadFamily {
  family: GamepadFamily;
  displayName: string;
  rawId: string;
  compatibilityMode: GamepadCompatibilityMode;
  compatibilityLabel: string;
}

export function detectGamepadFamily(gamepad: Pick<GamepadLike, "id" | "mapping">): DetectedGamepadFamily {
  const rawId = normalizeGamepadId(gamepad.id);
  const isEightBitDo = EIGHTBITDO_BRAND_PATTERN.test(rawId) || hasEightBitDoVendorId(rawId);
  const isPlayStation = !isEightBitDo && (PLAYSTATION_PATTERN.test(rawId) || PLAYSTATION_VENDOR_PATTERN.test(rawId));
  const isXbox = !isEightBitDo && !isPlayStation && XBOX_PATTERN.test(rawId);
  const compatibilityMode = detectGamepadCompatibilityMode(rawId, gamepad.mapping);
  const family: GamepadFamily = isEightBitDo
    ? "8bitdo"
    : isPlayStation
      ? "playstation"
      : isXbox
        ? "xbox"
        : "generic";
  return {
    family,
    displayName: isEightBitDo
      ? eightBitDoDisplayName(rawId)
      : isPlayStation
        ? (/dualsense/i.test(rawId) ? "PlayStation DualSense" : /dualshock/i.test(rawId) ? "PlayStation DualShock" : "PlayStation Controller")
        : isXbox
          ? (/360/i.test(rawId) ? "Xbox 360 Controller" : /series/i.test(rawId) ? "Xbox Series Controller" : "Xbox Controller")
          : (rawId || "Generic Gamepad"),
    rawId,
    compatibilityMode,
    compatibilityLabel: gamepadCompatibilityLabel(compatibilityMode),
  };
}

export interface ResolveGamepadProfileOptions {
  customProfileId?: string;
  customProfileName?: string;
}

export interface ResolvedGamepadProfile extends DetectedGamepadFamily {
  profileId: string;
  profileName: string;
  mappingSource: GamepadMappingSource;
  usesStandardTemplate: boolean;
}

export function resolveGamepadProfile(
  gamepad: GamepadLike,
  options: ResolveGamepadProfileOptions = {},
): ResolvedGamepadProfile {
  const detected = detectGamepadFamily(gamepad);
  const customProfileId = String(options.customProfileId || "").trim();
  if (customProfileId) {
    return {
      ...detected,
      profileId: customProfileId,
      profileName: String(options.customProfileName || "Custom controller mapping").trim(),
      mappingSource: "custom",
      usesStandardTemplate: false,
    };
  }

  const browserStandard = String(gamepad.mapping || "").toLowerCase() === "standard";
  if (detected.family === "8bitdo" && browserStandard) {
    return {
      ...detected,
      profileId: EIGHTBITDO_STANDARD_PROFILE_ID,
      profileName: EIGHTBITDO_STANDARD_PROFILE_NAME,
      mappingSource: "8bitdo-standard",
      usesStandardTemplate: true,
    };
  }

  if (browserStandard) {
    return {
      ...detected,
      profileId: detected.family === "playstation"
        ? "playstation-standard"
        : detected.family === "xbox"
          ? "xbox-standard"
          : "modern-gamepad",
      profileName: detected.family === "playstation"
        ? "PlayStation · Standard layout"
        : detected.family === "xbox"
          ? "Xbox · Standard layout"
          : "Modern gamepad · Browser standard layout",
      mappingSource: "browser-standard",
      usesStandardTemplate: true,
    };
  }

  return {
    ...detected,
    profileId: "automatic",
    profileName: detected.family === "8bitdo" ? "8BitDo · Existing device mapping" : "Automatic controller mapping",
    mappingSource: "browser-passthrough",
    usesStandardTemplate: false,
  };
}
