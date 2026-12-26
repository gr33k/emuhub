import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import "@/test/setup";
import { afterEach, describe, expect, it } from "vitest";
import EmuHubLoadingScreen from "@/components/EmuHubLoadingScreen";
import { rememberWebLoaderGame, storeWebLoaderArtworkMode, WEB_LOADER_ARTWORK_KEY, WEB_LOADER_LAUNCH_KEY } from "@/lib/webLoaderArtwork";

describe("EmuHub loading screen branding", () => {
  afterEach(() => {
    cleanup();
    window.history.replaceState(null, "", "/");
    window.localStorage.removeItem(WEB_LOADER_ARTWORK_KEY);
    window.sessionStorage.removeItem(WEB_LOADER_LAUNCH_KEY);
  });

  it("uses the Retro Paradise lockup for general loading", () => {
    window.history.replaceState(null, "", "/");
    const { container } = render(<EmuHubLoadingScreen />);
    expect(screen.getByRole("img", { name: "EmuHub" })).toHaveAttribute("src", "/retro-paradise-lockup.webp");
    const backdrop = container.querySelector("[data-loading-backdrop]");
    expect(backdrop).toHaveAttribute("aria-hidden", "true");
    expect((backdrop as HTMLElement).style.backgroundImage).toContain("/retro-paradise-backdrop.webp");
    expect((backdrop as HTMLElement).style.backgroundSize).toBe("cover");
    expect((backdrop as HTMLElement).style.backgroundPosition).toBe("center center");
  });

  it("keeps launch art, then system art, before the branded fallback", () => {
    window.history.replaceState(null, "", "/play/snes/example");
    storeWebLoaderArtworkMode("game");
    render(<EmuHubLoadingScreen />);
    const logo = screen.getByRole("img", { name: "Selected game wheel logo" });
    expect(logo).toHaveAttribute("src", "/api/launch-art/snes/example");
    fireEvent.error(logo);
    expect(logo.getAttribute("src")).not.toBe("/api/launch-art/snes/example");
    expect(logo.getAttribute("src")).not.toBe("/retro-paradise-lockup.webp");
    fireEvent.error(logo);
    expect(logo).not.toBeInTheDocument();
  });

  it("keeps both EmuHub and the selected game logo in theme mode", () => {
    window.history.replaceState(null, "", "/play/snes/example");
    render(<EmuHubLoadingScreen />);
    expect(screen.getByRole("img", { name: "EmuHub" })).toHaveAttribute("src", "/retro-paradise-lockup.webp");
    expect(screen.getByRole("img", { name: "Selected game wheel logo" })).toHaveAttribute("src", "/api/launch-art/snes/example");
  });

  it("uses the remembered game backdrop when selected", () => {
    window.history.replaceState(null, "", "/play/msx/10-yard-fight");
    storeWebLoaderArtworkMode("game");
    rememberWebLoaderGame("/play/msx/10-yard-fight", "msx", "10-Yard Fight (Japan)", true);
    const { container } = render(<EmuHubLoadingScreen />);
    expect((container.querySelector("[data-loading-backdrop]") as HTMLElement).style.backgroundImage)
      .toContain("/data/msx/backgrounds/10-Yard%20Fight%20(Japan).png");
    expect((container.querySelector("[data-loading-backdrop]") as HTMLElement).style.backgroundImage)
      .toContain("/data/main/backgrounds/msx.png");
    expect(screen.getByRole("img", { name: "Selected game wheel logo" })).toBeInTheDocument();
  });

  it("hides game logos for the clean-art and system-wallpaper choices", () => {
    window.history.replaceState(null, "", "/play/msx/10-yard-fight");
    storeWebLoaderArtworkMode("game-clean");
    const { container, rerender } = render(<EmuHubLoadingScreen key="clean" />);
    expect(screen.queryByRole("img", { name: "Selected game wheel logo" })).not.toBeInTheDocument();
    expect(screen.getByRole("img", { name: "EmuHub" })).toBeInTheDocument();
    expect((container.querySelector("[data-loading-backdrop]") as HTMLElement).style.backgroundImage)
      .toContain("/data/main/backgrounds/msx.png");
    storeWebLoaderArtworkMode("system");
    rerender(<EmuHubLoadingScreen key="system" />);
    expect(screen.queryByRole("img", { name: "Selected game wheel logo" })).not.toBeInTheDocument();
    expect(screen.getByRole("img", { name: "EmuHub" })).toBeInTheDocument();
  });
});
