export type PortalThemeId = "emuhub" | "modern" | "arcade" | "sixteen-bit" | "ultraviolet" | "emerald" | "gold" | "matrix";
export type LoginThemeMode = "modern" | "profile";

export interface PortalThemeOption {
  id: PortalThemeId;
  label: string;
  description: string;
  colors: readonly [string, string, string];
}

export const PORTAL_THEMES: readonly PortalThemeOption[] = [
  {
    id: "emuhub",
    label: "EmuHub",
    description: "Graphite panels with restrained cyan and amber.",
    colors: ["#07101f", "#22d3ee", "#f59e0b"],
  },
  {
    id: "modern",
    label: "Modern",
    description: "The current clean blue portal style.",
    colors: ["#0a101c", "#3b82f6", "#22d3ee"],
  },
  {
    id: "arcade",
    label: "Arcade",
    description: "Cabinet charcoal with red and amber highlights.",
    colors: ["#160b0b", "#ef4444", "#f59e0b"],
  },
  {
    id: "sixteen-bit",
    label: "16-Bit",
    description: "Midnight indigo with teal and magenta accents.",
    colors: ["#0d1024", "#2dd4bf", "#ec4899"],
  },
  {
    id: "ultraviolet",
    label: "Ultraviolet",
    description: "Deep violet with electric lilac and rose.",
    colors: ["#120b25", "#a78bfa", "#fb7185"],
  },
  {
    id: "emerald",
    label: "Emerald",
    description: "Forest black with vivid green and mint.",
    colors: ["#082018", "#34d399", "#a7f3d0"],
  },
  {
    id: "gold",
    label: "Gold Rush",
    description: "Warm graphite with gold and copper.",
    colors: ["#201708", "#fbbf24", "#fb923c"],
  },
  {
    id: "matrix",
    label: "Matrix",
    description: "Terminal black with phosphor-green type and controls.",
    colors: ["#050805", "#6dfc8b", "#1da84b"],
  },
] as const;

export const DEFAULT_PORTAL_THEME: PortalThemeId = "emuhub";
export const DEFAULT_LOGIN_THEME_MODE: LoginThemeMode = "modern";

const PORTAL_THEME_STORAGE_KEY = "emuhub.portal.theme";
const LOGIN_THEME_MODE_STORAGE_KEY = "emuhub.login.theme-mode";
const PORTAL_THEME_IDS = new Set<PortalThemeId>(PORTAL_THEMES.map((theme) => theme.id));

function getStorage() {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

export function normalizePortalTheme(value: unknown): PortalThemeId {
  const normalized = String(value || "").trim() as PortalThemeId;
  return PORTAL_THEME_IDS.has(normalized) ? normalized : DEFAULT_PORTAL_THEME;
}

export function normalizeLoginThemeMode(value: unknown): LoginThemeMode {
  return value === "profile" ? "profile" : DEFAULT_LOGIN_THEME_MODE;
}

export function readStoredPortalTheme(): PortalThemeId {
  return normalizePortalTheme(getStorage()?.getItem(PORTAL_THEME_STORAGE_KEY));
}

export function readStoredLoginThemeMode(): LoginThemeMode {
  return normalizeLoginThemeMode(getStorage()?.getItem(LOGIN_THEME_MODE_STORAGE_KEY));
}

export function storePortalThemePreferences(theme: PortalThemeId, loginMode: LoginThemeMode) {
  const storage = getStorage();
  if (!storage) return;
  try {
    storage.setItem(PORTAL_THEME_STORAGE_KEY, normalizePortalTheme(theme));
    storage.setItem(LOGIN_THEME_MODE_STORAGE_KEY, normalizeLoginThemeMode(loginMode));
  } catch {
    // Private browsing and embedded clients may deny local storage.
  }
}

export function resolveStoredLoginTheme(): PortalThemeId {
  return DEFAULT_PORTAL_THEME;
}
