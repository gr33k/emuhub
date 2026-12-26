import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const genericPlayer = readFileSync(resolve(process.cwd(), "public", "emulator-player.html"), "utf8");
const segaCdPlayer = readFileSync(resolve(process.cwd(), "public", "segacd-player.html"), "utf8");
const hostPlayer = readFileSync(resolve(process.cwd(), "src", "pages", "EmulatorPlayer.tsx"), "utf8");
const supportPanel = readFileSync(resolve(process.cwd(), "src", "components", "player", "ControllerSupportPanel.tsx"), "utf8");

describe("compact laptop controls contract", () => {
  it("uses arrows plus the requested SNES-style face and shoulder layout", () => {
    for (const source of [genericPlayer, segaCdPlayer]) {
      expect(source).toContain("0:  { 'value': 'z',          'value2': 'BUTTON_2' }");
      expect(source).toContain("1:  { 'value': 'a',          'value2': 'BUTTON_4' }");
      expect(source).toContain("8:  { 'value': 'x',          'value2': 'BUTTON_1' }");
      expect(source).toContain("9:  { 'value': 's',          'value2': 'BUTTON_3' }");
      expect(source).toContain("10: { 'value': 'q',          'value2': 'LEFT_TOP_SHOULDER' }");
      expect(source).toContain("11: { 'value': 'w',          'value2': 'RIGHT_TOP_SHOULDER' }");
      expect(source).toContain("'value': 'up arrow'");
      expect(source).toContain("'value': 'down arrow'");
      expect(source).toContain("'value': 'left arrow'");
      expect(source).toContain("'value': 'right arrow'");
    }
  });

  it("uses native Sega Z/X/C and A/S/D rows", () => {
    for (const source of [genericPlayer, segaCdPlayer]) {
      expect(source).toContain("0:  { 'value': 'x',          'value2': 'BUTTON_2' },          // Sega B");
      expect(source).toContain("1:  { 'value': 'z',          'value2': 'BUTTON_4' },          // Sega A");
      expect(source).toContain("8:  { 'value': 'c',          'value2': 'BUTTON_1' },          // Sega C");
      expect(source).toContain("10: { 'value': 'a',          'value2': 'LEFT_TOP_SHOULDER' }, // Sega X");
      expect(source).toContain("11: { 'value': 'd',          'value2': 'RIGHT_TOP_SHOULDER' },// Sega Z");
    }
  });

  it("migrates stale Sega and Arduboy maps once and keeps controls discoverable", () => {
    expect(hostPlayer).toContain("COMPACT_CONTROL_SCHEMA_VERSION = 'compact-laptop-v1'");
    expect(hostPlayer).toContain("delete parsed.controlSettings");
    expect(supportPanel).toContain('controlProfile.visual === "sega-six"');
    expect(supportPanel).toContain("CompactKeyboardDiagram");
    expect(supportPanel).toContain("CompactGamepadDiagram");
  });
});
