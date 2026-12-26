import { describe, expect, it } from "vitest";
import {
  COMPUTER_INPUT_MODE_SYSTEMS,
  defaultPlayerInputMode,
  resolvePlayerInputMode,
  supportsPlayerInputMode,
} from "@/lib/playerInputMode";
import { SYSTEMS } from "@/config/systems";

describe("computer player input mode", () => {
  it("covers every configured computer family used by the player", () => {
    for (const systemId of ["dos", "msx", "msx2", "amiga", "c64", "quake", "scummvm", "wolf3d"]) {
      expect(COMPUTER_INPUT_MODE_SYSTEMS.has(systemId)).toBe(true);
    }
    expect(supportsPlayerInputMode("pc88")).toBe(true);
    expect(supportsPlayerInputMode("nes")).toBe(false);
    const configuredComputerSystems = Object.entries(SYSTEMS)
      .filter(([, system]) => system.category === "computer")
      .map(([systemId]) => systemId)
      .sort();
    expect([...COMPUTER_INPUT_MODE_SYSTEMS].sort()).toEqual(configuredComputerSystems);
  });

  it("defaults embedded mobile clients to gamepad and normal web to keyboard", () => {
    expect(defaultPlayerInputMode("ios")).toBe("retropad");
    expect(defaultPlayerInputMode("android")).toBe("retropad");
    expect(defaultPlayerInputMode("web")).toBe("raw");
    expect(defaultPlayerInputMode("")).toBe("raw");
    expect(defaultPlayerInputMode("web", "c64")).toBe("retropad");
    expect(defaultPlayerInputMode("web", "vic20")).toBe("retropad");
    expect(defaultPlayerInputMode("web", "plus4")).toBe("retropad");
    expect(defaultPlayerInputMode("web", "doom")).toBe("retropad");
    expect(defaultPlayerInputMode("", "c128")).toBe("raw");
    expect(defaultPlayerInputMode("web", "wolf3d")).toBe("raw");
  });

  it("accepts both internal and user-facing mode names", () => {
    expect(resolvePlayerInputMode("gamepad")).toBe("retropad");
    expect(resolvePlayerInputMode("keyboard")).toBe("raw");
  });
});
