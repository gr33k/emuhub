import { describe, expect, it } from "vitest";
import { normalizeRuntimeShaderPreference, RUNTIME_SHADER_PREFERENCES } from "@/lib/runtimeShaders";

describe("runtime shader preferences", () => {
  it("offers the real Game Boy DMG dot-matrix shader with a player-facing label", () => {
    expect(RUNTIME_SHADER_PREFERENCES).toContainEqual(expect.objectContaining({
      value: "gb-dot-matrix-DMG.glslp",
      label: "Game Boy DMG Dot Matrix",
      group: "Handheld",
    }));
    expect(normalizeRuntimeShaderPreference("gb-dot-matrix-DMG.glslp")).toBe("gb-dot-matrix-DMG.glslp");
  });
});
