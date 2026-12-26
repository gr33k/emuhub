import {
  getRuntimeShaderPresetDisplayName,
  getRuntimeShaderPresetValue,
  getRuntimeShaderPresets,
} from "@/config/shaders";

export interface RuntimeShaderPreference {
  value: string;
  label: string;
  group: "CRT" | "Scaling" | "Handheld";
}

function getRuntimeShaderPreferenceGroup(value: string): RuntimeShaderPreference["group"] {
  const normalized = value.toLowerCase();
  if (normalized.includes("crt")) return "CRT";
  if (/(?:scale|sabr|bicubic|mix-?frames?)/.test(normalized)) return "Scaling";
  return "Handheld";
}

// Admin configuration, user preferences, and the native player menu all use
// the same real EmulatorJS shader catalog. CSS-only wheel effects never enter
// this list.
export const RUNTIME_SHADER_PREFERENCES: RuntimeShaderPreference[] = getRuntimeShaderPresets()
  .filter((preset) => preset.id !== "none")
  .map((preset) => {
    const value = getRuntimeShaderPresetValue(preset);
    return {
      value,
      label: getRuntimeShaderPresetDisplayName(preset),
      group: getRuntimeShaderPreferenceGroup(value),
    };
  });

const RUNTIME_SHADER_VALUES = new Set(RUNTIME_SHADER_PREFERENCES.map((shader) => shader.value));

const LEGACY_RUNTIME_SHADER_ALIASES: Record<string, string> = {
  "soft-crt": "crt-easymode.glslp",
  "crt-aperture": "crt-aperture.glslp",
  "crt-easymode": "crt-easymode.glslp",
  "crt-geom": "crt-geom.glslp",
  "crt-mattias": "crt-mattias.glslp",
  "lcd-grid": "lcd-shader.glslp",
  "lcd-grid-v2": "lcd-shader.glslp",
  "lcd-grid-v2.glslp": "lcd-shader.glslp",
};

export function normalizeRuntimeShaderPreference(value: unknown, fallback = "crt-easymode.glslp") {
  const normalized = String(value || "").trim();
  const resolved = LEGACY_RUNTIME_SHADER_ALIASES[normalized] || normalized;
  return RUNTIME_SHADER_VALUES.has(resolved) ? resolved : fallback;
}
