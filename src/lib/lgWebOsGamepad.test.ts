import { describe, expect, it } from "vitest";
import {
  isRawLgWebOsSf30Pro,
  normalizeLgWebOsGamepad,
} from "./lgWebOsGamepad";

function rawPad(pressed: number[] = [], axes = [0, 0, 0, 0, 0, 0]) {
  return {
    id: "8Bitdo SF30 Pro (Vendor: 2dc8 Product: 6100)",
    index: 0,
    connected: true,
    mapping: "",
    timestamp: 42,
    axes,
    buttons: Array.from({ length: 16 }, (_, index) => ({
      pressed: pressed.includes(index),
      touched: pressed.includes(index),
      value: pressed.includes(index) ? 1 : 0,
    })),
  };
}

describe("LG webOS raw 8BitDo normalization", () => {
  it("recognizes only the raw SF30 Pro 2dc8:6100 report", () => {
    expect(isRawLgWebOsSf30Pro(rawPad())).toBe(true);
    expect(isRawLgWebOsSf30Pro({ ...rawPad(), mapping: "standard" })).toBe(false);
    expect(isRawLgWebOsSf30Pro({ ...rawPad(), id: "Xbox Wireless Controller" })).toBe(false);
  });

  it("maps face and system buttons to the W3C standard positions", () => {
    const normalized = normalizeLgWebOsGamepad(rawPad([0, 1, 2, 10, 11]));
    expect(normalized?.mapping).toBe("standard");
    expect(normalized?.buttons?.[0]?.pressed).toBe(true);
    expect(normalized?.buttons?.[1]?.pressed).toBe(true);
    expect(normalized?.buttons?.[8]?.pressed).toBe(true);
    expect(normalized?.buttons?.[9]?.pressed).toBe(true);
    expect(normalized?.buttons?.[16]?.pressed).toBe(true);
  });

  it("converts the raw hat axes to standard D-pad buttons", () => {
    const normalized = normalizeLgWebOsGamepad(rawPad([], [0.25, -0.5, 0.75, -1, -1, 1]));
    expect(Array.from(normalized?.axes || [])).toEqual([0.25, -0.5, 0.75, -1]);
    expect(normalized?.buttons?.[12]?.pressed).toBe(false);
    expect(normalized?.buttons?.[13]?.pressed).toBe(true);
    expect(normalized?.buttons?.[14]?.pressed).toBe(true);
    expect(normalized?.buttons?.[15]?.pressed).toBe(false);
  });
});
