import { describe, expect, it } from "vitest";
import {
  FRONTEND_KEYBOARD_CONTRACT,
  readStandardGamepadState,
  webOsClientMenuOwnsInput,
} from "@/lib/gamepadInput";

function makePad(pressed: number[] = [], axes = [0, 0, 0, 0]) {
  return {
    id: "8BitDo SN30 Pro (XInput STANDARD GAMEPAD)",
    mapping: "standard",
    connected: true,
    axes,
    buttons: Array.from({ length: 18 }, (_, index) => ({
      pressed: pressed.includes(index),
      value: pressed.includes(index) ? 1 : 0,
    })),
  };
}

describe("shared standard gamepad input", () => {
  it("maps Select to frontend search without changing positional face buttons", () => {
    const state = readStandardGamepadState([makePad([8, 0])]);
    expect(state.select).toBe(true);
    expect(state.south).toBe(true);
    expect(state.east).toBe(false);
    expect(state.confirm).toBe(true);
    expect(state.back).toBe(false);
    expect(FRONTEND_KEYBOARD_CONTRACT.search).toEqual(["/"]);
  });

  it("reads the left stick with the same directional semantics as the D-pad", () => {
    expect(readStandardGamepadState([makePad([], [-0.8, 0.7, 0, 0])])).toMatchObject({
      left: true,
      down: true,
      right: false,
      up: false,
    });
  });

  it("maps the measured Windows Bluetooth SN30 Pro shoulders and hat for the wheel", () => {
    const rawPad = (pressed: number[], hat: number) => ({
      id: "Bluetooth Wireless Controller (Vendor: 2dc8 Product: 6101)",
      mapping: "",
      connected: true,
      buttons: Array.from({ length: 16 }, (_, index) => ({
        pressed: pressed.includes(index),
        value: pressed.includes(index) ? 1 : 0,
      })),
      axes: [0, 0, 0, 0, 0, 0, 0, 0, 0, hat],
    });
    expect(readStandardGamepadState([rawPad([6, 1, 10], 0.142857)])).toMatchObject({
      down: true, up: false, right: false, l1: true, r1: false,
      south: true, east: false, select: true,
      confirm: true, back: false,
    });
    expect(readStandardGamepadState([rawPad([7, 0], -1)])).toMatchObject({
      up: true, down: false, l1: false, r1: true,
      south: false, east: true,
      confirm: false, back: true,
    });
    expect(readStandardGamepadState([rawPad([], 3.285714)])).toMatchObject({
      up: false, down: false, left: false, right: false,
    });
  });

  it("uses printed B to choose and A to go back in EmuHub menus", () => {
    expect(readStandardGamepadState([makePad([0])])).toMatchObject({ confirm: true, back: false });
    const xboxPad = { ...makePad([1]), id: "Xbox Wireless Controller" };
    expect(readStandardGamepadState([xboxPad])).toMatchObject({ confirm: true, back: false });
    const playstationPad = { ...makePad([0]), id: "DualSense Wireless Controller" };
    expect(readStandardGamepadState([playstationPad])).toMatchObject({ confirm: false, back: true });
  });

  it("lets the LG side menu exclusively own wheel input while open", () => {
    document.documentElement.dataset.emuhubWebosMenuOpen = "true";
    expect(webOsClientMenuOwnsInput()).toBe(true);
    delete document.documentElement.dataset.emuhubWebosMenuOpen;
    expect(webOsClientMenuOwnsInput()).toBe(false);
  });
});
