import { beforeEach, describe, expect, it } from "vitest";
import {
  normalizeLoginThemeMode,
  normalizePortalTheme,
  readStoredLoginThemeMode,
  readStoredPortalTheme,
  resolveStoredLoginTheme,
  storePortalThemePreferences,
} from "@/lib/portalTheme";

describe("portal theme preferences", () => {
  beforeEach(() => window.localStorage.clear());

  it("uses EmuHub for the portal and login by default", () => {
    expect(readStoredPortalTheme()).toBe("emuhub");
    expect(readStoredLoginThemeMode()).toBe("modern");
    expect(resolveStoredLoginTheme()).toBe("emuhub");
  });

  it("keeps sign-in branded despite a saved profile theme", () => {
    storePortalThemePreferences("sixteen-bit", "profile");
    expect(readStoredPortalTheme()).toBe("sixteen-bit");
    expect(readStoredLoginThemeMode()).toBe("profile");
    expect(resolveStoredLoginTheme()).toBe("emuhub");
  });

  it("rejects unknown persisted values", () => {
    expect(normalizePortalTheme("javascript:alert(1)")).toBe("emuhub");
    expect(normalizeLoginThemeMode("custom")).toBe("modern");
  });

  it("preserves each new dark palette as a saved preference", () => {
    for (const theme of ["ultraviolet", "emerald", "gold", "matrix"] as const) {
      storePortalThemePreferences(theme, "profile");
      expect(readStoredPortalTheme()).toBe(theme);
      expect(resolveStoredLoginTheme()).toBe("emuhub");
    }
  });

  it("retires the neon pink preference safely", () => {
    expect(normalizePortalTheme("pink")).toBe("emuhub");
  });
});
