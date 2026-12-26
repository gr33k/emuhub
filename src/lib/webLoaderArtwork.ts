export type WebLoaderArtworkMode = "theme" | "game" | "game-clean" | "system";

export const WEB_LOADER_ARTWORK_KEY = "emuhub.web.loader-artwork";
export const WEB_LOADER_LAUNCH_KEY = "emuhub.web.loader-launch";
export const WEB_LOADER_THEME_BACKGROUND = "/retro-paradise-backdrop.webp";

export function normalizeWebLoaderArtworkMode(value: unknown): WebLoaderArtworkMode {
  return value === "game" || value === "game-clean" || value === "system" ? value : "theme";
}

export function readWebLoaderArtworkMode(): WebLoaderArtworkMode {
  try {
    return normalizeWebLoaderArtworkMode(window.localStorage.getItem(WEB_LOADER_ARTWORK_KEY));
  } catch {
    return "theme";
  }
}

export function storeWebLoaderArtworkMode(mode: WebLoaderArtworkMode): void {
  try {
    window.localStorage.setItem(WEB_LOADER_ARTWORK_KEY, normalizeWebLoaderArtworkMode(mode));
  } catch {
    // Embedded and private browsers may deny local storage.
  }
}

export function rememberWebLoaderGame(path: string, systemId: string, gameKey: string, hasBackground: boolean): void {
  try {
    window.sessionStorage.setItem(WEB_LOADER_LAUNCH_KEY, JSON.stringify({ path, systemId, gameKey, hasBackground }));
  } catch {
    // A missing session hint falls back to system artwork.
  }
}

export function resolveWebLoaderArtwork(pathname: string, mode: WebLoaderArtworkMode) {
  const match = pathname.match(/^\/play\/([a-zA-Z0-9_.-]+)\/[^/]+$/);
  if (!match || match[1].includes("..")) {
    return { background: WEB_LOADER_THEME_BACKGROUND, systemBackground: "", showGameLogo: true };
  }
  const systemId = match[1];
  const systemBackground = `/data/main/backgrounds/${encodeURIComponent(systemId)}.png`;
  let background = systemBackground;
  if (mode === "game" || mode === "game-clean") {
    try {
      const hint = JSON.parse(window.sessionStorage.getItem(WEB_LOADER_LAUNCH_KEY) || "null");
      if (hint?.path === pathname && hint.systemId === systemId && hint.hasBackground === true
        && typeof hint.gameKey === "string" && hint.gameKey.length > 0 && hint.gameKey.length <= 512) {
        background = `/data/${encodeURIComponent(systemId)}/backgrounds/${encodeURIComponent(hint.gameKey)}.png`;
      }
    } catch {
      // Direct links or stale hints use the system wallpaper.
    }
  }
  return {
    background: mode === "theme" ? WEB_LOADER_THEME_BACKGROUND : background,
    systemBackground: mode !== "theme" && background !== systemBackground ? systemBackground : "",
    showGameLogo: mode !== "system" && mode !== "game-clean",
  };
}
