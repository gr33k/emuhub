export type PlayerInputMode = "raw" | "retropad";

export const COMPUTER_INPUT_MODE_SYSTEMS = new Set([
  "doom",
  "dos",
  "msx",
  "msx2",
  "amiga",
  "c64",
  "c128",
  "vic20",
  "pet",
  "plus4",
  "zx81",
  "zxspectrum",
  "amstradcpc",
  "scummvm",
  "quake",
  "quake2",
  "pc88",
  "x1",
  "p2000",
  "wolf3d",
]);

export function resolvePlayerInputMode(value: string | null | undefined): PlayerInputMode | null {
  const normalized = String(value || "").trim().toLowerCase();
  if (normalized === "retropad" || normalized === "gamepad") return "retropad";
  if (normalized === "raw" || normalized === "keyboard") return "raw";
  return null;
}

export function defaultPlayerInputMode(embeddedClient = "", systemId = ""): PlayerInputMode {
  const client = String(embeddedClient || "").trim().toLowerCase();
  const normalizedSystemId = String(systemId || "").trim().toLowerCase();
  // Browser computer lanes default to the emulated machine's real keyboard.
  // Joystick-led Commodore libraries and touch clients retain RetroPad.
  return client === "ios"
    || client === "android"
    || normalizedSystemId === "doom"
    || normalizedSystemId === "c64"
    || normalizedSystemId === "vic20"
    || normalizedSystemId === "plus4"
    ? "retropad"
    : "raw";
}

export function supportsPlayerInputMode(systemId = "") {
  return COMPUTER_INPUT_MODE_SYSTEMS.has(String(systemId || "").trim());
}
