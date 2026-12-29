import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import "@/test/setup";
import { MemoryRouter, useLocation } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import Profile from "@/pages/Profile";

const account = vi.hoisted(() => ({
  user: { id: "player-1", username: "player-one", nickname: "Player One", role: "player" } as Record<string, unknown> | null,
  accountFetch: vi.fn(),
  logout: vi.fn(),
  refreshProfile: vi.fn(),
}));

vi.mock("@/lib/account", () => ({
  useAccount: () => account,
}));

function response(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function LocationProbe() {
  const location = useLocation();
  return <output data-testid="location">{`${location.pathname}${location.search}`}</output>;
}

function renderProfile(initialEntry = "/profile") {
  return render(
    <MemoryRouter initialEntries={[initialEntry]}>
      <Profile />
      <LocationProbe />
    </MemoryRouter>,
  );
}

function baseResponse(path: string) {
  if (path === "/api/remote/library/favorites") return response({ favorites: [] });
  if (path === "/api/remote/retroachievements") return response({ status: { linked: false, runtimeAvailable: false } });
  if (path === "/api/remote/preferences") return response({ values: {} });
  throw new Error(`Unexpected request: ${path}`);
}

function standardResponse(path: string) {
  if (path === "/api/remote/profile") return response({ profile: { ...account.user, mustChangePassword: false } });
  if (path === "/api/remote/devices") return response({ devices: [] });
  if (path === "/api/remote/saves") return response({ saves: [], automaticSyncEnabled: true, manualUploadEnabled: false, supportedTargets: [] });
  return baseResponse(path);
}

beforeEach(() => {
  window.localStorage.clear();
  vi.stubGlobal("ResizeObserver", class {
    observe() {}
    unobserve() {}
    disconnect() {}
  });
  account.user = { id: "player-1", username: "player-one", nickname: "Player One", role: "player" };
  account.accountFetch.mockReset();
  account.logout.mockReset();
  account.refreshProfile.mockReset();
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("Profile layout and preferences", () => {
  it("keeps the library, controls guide and sign out available without the redundant account menu", async () => {
    account.accountFetch.mockImplementation(async (path: string) => standardResponse(path));
    renderProfile();
    expect(await screen.findByRole("heading", { name: "Player One" })).toBeVisible();
    expect(screen.getByLabelText("Upload profile photo")).toBeEnabled();
    fireEvent.click(screen.getByRole("button", { name: "Controls guide" }));
    expect(screen.getByTestId("location")).toHaveTextContent("/help");
    fireEvent.click(screen.getByRole("button", { name: "Back to library" }));
    expect(screen.getByTestId("location").textContent).toBe("/");
    fireEvent.click(screen.getByRole("button", { name: "Sign out" }));
    await waitFor(() => expect(screen.getByTestId("location")).toHaveTextContent("/login"));
    expect(account.logout).toHaveBeenCalledOnce();
  });

  it("uses the shared brand lockup in the user-panel header", async () => {
    account.accountFetch.mockImplementation(async (path: string) => standardResponse(path));
    renderProfile();

    expect(await screen.findByAltText("EmuHub Retro Paradise"))
      .toHaveAttribute("src", "/retro-paradise-lockup.webp");
  });

  it("owns vertical scrolling at the account route and keeps tab overflow horizontal", async () => {
    account.accountFetch.mockImplementation(async (path: string) => (
      path === "/api/remote/preferences"
        ? response({ values: { "controls.profile": "8bitdo-standard" } })
        : standardResponse(path)
    ));

    renderProfile();

    const scrollRoot = await screen.findByRole("main");
    expect(scrollRoot).toHaveClass("fixed", "inset-0", "overflow-y-auto", "overscroll-y-contain");
    expect(scrollRoot).not.toHaveClass("overflow-hidden");
    expect(screen.getByRole("tablist")).toHaveClass("overflow-x-auto");

    fireEvent.mouseDown(screen.getByRole("tab", { name: "Preferences" }), { button: 0, ctrlKey: false });
    expect(await screen.findByRole("heading", { name: "Gameplay" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Audio and video" })).toBeInTheDocument();
    expect(screen.getByRole("combobox", { name: "Controller profile" })).toHaveTextContent("8BitDo standard");
  });

  it("keeps the compact Preferences controls wired to the complete allowlisted payload", async () => {
    account.accountFetch.mockImplementation(async (path: string, init?: RequestInit) => {
      if (path === "/api/remote/preferences" && init?.method === "PATCH") {
        expect(JSON.parse(String(init.body))).toEqual({
          "achievements.mode": "softcore",
          "cloudSaves.enabled": true,
          "audio.volume": 0.65,
          "controls.keyboardMode": "retropad",
          "controls.profile": "modern-gamepad",
          "gameplay.cheatsEnabled": true,
          "gameplay.fastForwardRate": 3,
          "gameplay.rewindEnabled": true,
          "video.aspectRatio": "4:3",
          "video.shader": "crt-aperture.glslp",
          "video.shaderEnabled": true,
        });
        return response({ values: {
          "achievements.mode": "softcore",
          "audio.volume": 0.65,
          "controls.keyboardMode": "retropad",
          "controls.profile": "modern-gamepad",
          "gameplay.cheatsEnabled": true,
          "gameplay.fastForwardRate": 3,
          "gameplay.rewindEnabled": true,
          "ui.theme": "matrix",
          "ui.loginTheme": "profile",
          "video.aspectRatio": "4:3",
          "video.shader": "crt-aperture.glslp",
          "video.shaderEnabled": true,
        } });
      }
      if (path === "/api/remote/preferences") return response({ values: {
        "achievements.mode": "softcore",
        "audio.volume": 0.65,
        "controls.keyboardMode": "retropad",
        "controls.profile": "modern-gamepad",
        "gameplay.cheatsEnabled": false,
        "gameplay.fastForwardRate": 3,
        "gameplay.rewindEnabled": false,
        "ui.theme": "matrix",
        "ui.loginTheme": "modern",
        "video.aspectRatio": "4:3",
        "video.shader": "crt-aperture.glslp",
        "video.shaderEnabled": false,
      } });
      return standardResponse(path);
    });

    renderProfile();
    fireEvent.mouseDown(await screen.findByRole("tab", { name: "Preferences" }), { button: 0, ctrlKey: false });
    fireEvent.click(screen.getByRole("switch", { name: "Enable cheats" }));
    fireEvent.click(screen.getByRole("switch", { name: "Enable rewind" }));
    fireEvent.click(screen.getByRole("switch", { name: "Enable gameplay shader" }));
    expect(screen.getByRole("main")).toHaveAttribute("data-portal-theme", "emuhub");
    expect(screen.queryByText("Portal appearance")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /System wallpaper/ }));
    fireEvent.click(screen.getByRole("button", { name: "Save preferences" }));
    await waitFor(() => expect(window.localStorage.getItem("emuhub.web.loader-artwork")).toBe("system"));

    await waitFor(() => expect(account.accountFetch).toHaveBeenCalledWith(
      "/api/remote/preferences",
      expect.objectContaining({ method: "PATCH", body: expect.not.stringContaining('"ui.theme"') }),
    ));
  });
});

describe("Profile favorites", () => {
  it("shows favorites without waiting for the slower saves request", async () => {
    let releaseSaves: ((value: Response) => void) | undefined;
    const pendingSaves = new Promise<Response>((resolve) => { releaseSaves = resolve; });
    account.accountFetch.mockImplementation(async (path: string) => {
      if (path === "/api/remote/saves") return pendingSaves;
      if (path === "/api/remote/library/favorites") return response({ favorites: [
        { systemId: "snes", systemName: "SNES", gameKey: "Super Mario World", title: "Super Mario World" },
      ] });
      return standardResponse(path);
    });

    renderProfile("/profile?tab=favorites");
    expect(await screen.findByRole("button", { name: "Play Super Mario World" })).toBeInTheDocument();
    releaseSaves?.(response({ saves: [], supportedTargets: [] }));
  });

  it("keeps native-only favorites visible without opening a Web player route", async () => {
    account.accountFetch.mockImplementation(async (path: string) => {
      if (path === "/api/remote/library/favorites") return response({ favorites: [
        { systemId: "ps3", systemName: "PlayStation 3", gameKey: "Uncharted", title: "Uncharted" },
      ] });
      return standardResponse(path);
    });

    renderProfile("/profile?tab=favorites");

    const favorite = await screen.findByRole("button", { name: "Native client required for Uncharted" });
    fireEvent.click(favorite);
    expect(screen.getByTestId("location")).toHaveTextContent("/profile?tab=favorites");
  });

  it("lists every favorite, keeps the wheel available, and launches the exact game key", async () => {
    account.accountFetch.mockImplementation(async (path: string) => {
      if (path === "/api/remote/library/favorites") return response({ favorites: [
        { systemId: "snes", systemName: "SNES", gameKey: "Super Mario World (USA)", title: "Super Mario World", logoUrl: "/data/snes/logos/Super%20Mario%20World%20(USA).png" },
        { systemId: "segaCD", systemName: "Sega CD", gameKey: "Wonder Dog (USA)", title: "Wonder Dog", logoUrl: "/data/segaCD/logos/Wonder%20Dog%20(USA).png" },
      ] });
      return standardResponse(path);
    });

    renderProfile("/profile?tab=favorites");

    expect(await screen.findByRole("button", { name: "Play Super Mario World" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Play Wonder Dog" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Open favorites wheel" })).toBeInTheDocument();
    const search = screen.getByRole("searchbox", { name: /Search favorites/ });
    fireEvent.change(search, { target: { value: "snes MARIO" } });
    expect(screen.queryByRole("button", { name: "Play Wonder Dog" })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Play Super Mario World" }));
    await waitFor(() => expect(screen.getByTestId("location")).toHaveTextContent("/play/snes/Super%20Mario%20World%20(USA)"));
  });
});

describe("Profile security", () => {
  it("prioritizes required password replacement and sends the current password to the dedicated endpoint", async () => {
    let passwordChanged = false;
    account.accountFetch.mockImplementation(async (path: string, init?: RequestInit) => {
      if (path === "/api/remote/profile/password" && init?.method === "PUT") {
        expect(JSON.parse(String(init.body))).toEqual({
          currentPassword: "temporary-password",
          newPassword: "private-password",
        });
        passwordChanged = true;
        return response({ user: { ...account.user, mustChangePassword: false } });
      }
      if (path === "/api/remote/profile") {
        return response({ profile: { ...account.user, mustChangePassword: !passwordChanged } });
      }
      if (path === "/api/remote/devices") {
        return passwordChanged
          ? response({ devices: [{ id: "current", name: "MacBook browser", platform: "macOS", clientId: "web", current: true, lastSeenAt: "2026-07-13T16:00:00.000Z" }] })
          : response({ error: "Change the temporary password before continuing" }, 403);
      }
      if (path === "/api/remote/saves") {
        return passwordChanged
          ? response({ saves: [], automaticSyncEnabled: true, manualUploadEnabled: false, supportedTargets: [] })
          : response({ error: "Change the temporary password before continuing" }, 403);
      }
      if (!passwordChanged && path !== "/api/remote/profile") {
        return response({ error: "Change the temporary password before continuing" }, 403);
      }
      return baseResponse(path);
    });

    renderProfile();

    expect(await screen.findByText("Replace your temporary password")).toBeInTheDocument();
    const currentPassword = await screen.findByLabelText("Current password");
    const passwordForm = currentPassword.closest("form");
    if (!passwordForm) throw new Error("Password form was not rendered");
    fireEvent.change(currentPassword, { target: { value: "temporary-password" } });
    fireEvent.change(screen.getByLabelText("New password"), { target: { value: "private-password" } });
    fireEvent.change(screen.getByLabelText("Confirm new password"), { target: { value: "private-password" } });
    fireEvent.click(within(passwordForm).getByRole("button", { name: "Change password" }));

    await waitFor(() => expect(account.accountFetch).toHaveBeenCalledWith(
      "/api/remote/profile/password",
      expect.objectContaining({ method: "PUT" }),
    ));
    await waitFor(() => expect(account.refreshProfile).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(screen.getByTestId("location")).toHaveTextContent("/"));
  });

  it("confirms and revokes a selected non-current device session", async () => {
    let revoked = false;
    account.accountFetch.mockImplementation(async (path: string, init?: RequestInit) => {
      if (path === "/api/remote/profile") return response({ profile: { ...account.user, mustChangePassword: false } });
      if (path === "/api/remote/devices") return response({ devices: [
        { id: "current", name: "MacBook browser", platform: "macOS", clientId: "web", current: true },
        ...(!revoked ? [{ id: "phone", name: "iPhone", platform: "iOS", clientId: "ios" }] : []),
      ] });
      if (path === "/api/remote/devices/phone/revoke" && init?.method === "POST") {
        revoked = true;
        return response({ success: true });
      }
      if (path === "/api/remote/saves") return response({ saves: [], automaticSyncEnabled: true, manualUploadEnabled: false, supportedTargets: [] });
      return baseResponse(path);
    });

    renderProfile();
    fireEvent.mouseDown(await screen.findByRole("tab", { name: "Security" }), { button: 0, ctrlKey: false });
    expect(await screen.findByRole("heading", { name: "Signed-in devices" })).toBeInTheDocument();
    expect(screen.getByText("Sign out any device you no longer use.")).toBeInTheDocument();
    expect(await screen.findByText("iPhone")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Revoke session" }));
    expect(screen.getByRole("alertdialog")).toHaveTextContent("Revoke iPhone?");
    fireEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Keep sessions" }));
    expect(account.accountFetch).not.toHaveBeenCalledWith("/api/remote/devices/phone/revoke", expect.anything());
    expect(screen.getByText("iPhone")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Revoke session" }));
    fireEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Sign out" }));

    await waitFor(() => expect(account.accountFetch).toHaveBeenCalledWith(
      "/api/remote/devices/phone/revoke",
      { method: "POST" },
    ));
    await waitFor(() => expect(screen.queryByText("iPhone")).not.toBeInTheDocument());
    expect(screen.getByText("MacBook browser")).toBeInTheDocument();
  });
});

describe("Profile saves", () => {
  it("shows automatic sync, revision history, and conflict metadata without development notes", async () => {
    // jsdom lacks native dialog methods. Limit the shim to this render.
    const original = document.createElement.bind(document);
    const elements = vi.spyOn(document, 'createElement').mockImplementation((tag, options) => {
      const el = original(tag, options);
      if (el instanceof HTMLDialogElement) {
        el.showModal = () => { el.open = true; };
        el.close = () => { el.open = false; };
      }
      return el;
    });
    account.accountFetch.mockImplementation(async (path: string) => {
      if (path === "/api/remote/profile") return response({ profile: { ...account.user, mustChangePassword: false } });
      if (path === "/api/remote/devices") return response({ devices: [] });
      if (path === "/api/remote/saves") return response({
        automaticSyncEnabled: true,
        manualUploadEnabled: false,
        quotaBytes: 536870912,
        retentionPerGame: 20,
        supportedTargets: [{ systemId: "snes", coreId: "snes9x" }],
        saves: [{
          id: "save-1",
          systemId: "snes",
          gameKey: "chrono-trigger",
          title: "Chrono Trigger",
          coreId: "snes9x",
          kind: "battery",
          revision: 4,
          versionCount: 3,
          conflictCount: 1,
          sourceClient: "ps5-native",
          createdAt: "2026-07-13T16:00:00.000Z",
          sha256: "0123456789abcdef0123456789abcdef",
          sizeBytes: 8192,
          updatedAt: "2026-07-13T16:00:00.000Z",
          fileName: "snes9x-battery-r000004.srm",
          downloadUrl: "/api/remote/saves/versions/save-1",
        }],
      });
      if (path === "/api/remote/saves/versions/save-1/history") return response({ versions: [
        { id: "save-1", revision: 4, current: true },
        { id: "save-2", revision: 3, sourceClient: "desktop-windows", status: "conflict",
          createdAt: "2026-07-13T15:00:00.000Z", sizeBytes: 8192, coreId: "snes9x", kind: "battery" },
        { id: "save-3", revision: 2 },
      ] });
      return baseResponse(path);
    });

    renderProfile();
    fireEvent.mouseDown(await screen.findByRole("tab", { name: "Saves" }), { button: 0, ctrlKey: false });

    expect(await screen.findByText("Automatic sync enabled")).toBeInTheDocument();
    expect(screen.getByText("Revision 4")).toBeInTheDocument();
    expect(screen.getByText("3 versions")).toBeInTheDocument();
    expect(screen.getAllByText("1 conflict").length).toBeGreaterThan(0);
    expect(screen.queryByText("Manual upload stays off")).not.toBeInTheDocument();
    expect(screen.getByText("512.0 MB")).toBeInTheDocument();
    const search = screen.getByRole("searchbox", { name: /Search saves/ });
    fireEvent.change(search, { target: { value: "other game" } });
    expect(screen.getByText("No matching saves")).toBeVisible();
    fireEvent.change(search, { target: { value: "chrono snes9x" } });
    fireEvent.click(screen.getByRole("button", { name: "Review saves" }));
    const backups = await screen.findByRole("region", { name: "Backups for Chrono Trigger" });
    expect(within(backups).queryByText("Revision 4")).toBeNull();
    const actions = within(backups).getAllByRole("button", { name: "Restore" });
    expect(actions).toHaveLength(1);
    fireEvent.click(actions[0]);
    fireEvent.click(screen.getByRole("button", { name: "Keep current save" }));
    expect(account.accountFetch).not.toHaveBeenCalledWith(expect.stringMatching(/restore$/), expect.anything());
    fireEvent.click(within(backups).getByRole("button", {name: "Compare saves"}));
    const dialog = within(screen.getByRole("dialog", { name: /Which save/ }));
    expect(dialog.getByText('PS5')).toBeInTheDocument();
    expect(dialog.getByText('Windows')).toBeInTheDocument();
    fireEvent.click(dialog.getByText('Cancel'));
    expect(account.accountFetch).not.toHaveBeenCalledWith(expect.stringMatching(/resolve$/), expect.anything());
    fireEvent.click(within(backups).getByRole("button", {name: "Compare saves"}));
    fireEvent.click(screen.getByText('Use this copy'));
    await waitFor(() => expect(account.accountFetch).toHaveBeenCalledWith('/api/remote/saves/versions/save-2/resolve',
      expect.objectContaining({body: JSON.stringify({expectedCurrentId: 'save-1', keep: 'conflict'})})));
    elements.mockRestore();
  });
});

describe("Profile RetroAchievements connection", () => {
  it("shows softcore and hardcore provider totals separately", async () => {
    account.accountFetch.mockImplementation(async (path: string) => {
      if (path === "/api/remote/retroachievements") return response({ retroAchievements: { linked: true, username: "ra-player", runtimeAvailable: true } });
      if (path === "/api/remote/retroachievements/progress") return response({ progress: { username: "ra-player", points: 0, softcorePoints: 352, truePoints: 0, totalGames: 0, recent: [], games: [] } });
      return standardResponse(path);
    });

    renderProfile("/profile?tab=achievements");

    expect(await screen.findByText("Softcore points")).toBeInTheDocument();
    expect(screen.getByText("352")).toBeInTheDocument();
    expect(screen.getByText("Hardcore points")).toBeInTheDocument();
  });

  it("saves a popup override separately and can go back to following Admin", async () => {
    const writes: unknown[] = [];
    account.accountFetch.mockImplementation(async (path: string, init?: RequestInit) => {
      if (path === "/api/remote/preferences" && init?.method === "PATCH") {
        const values = JSON.parse(String(init.body));
        writes.push(values);
        return response({ values });
      }
      if (path === "/api/remote/preferences") return response({ values: {} });
      if (path === "/api/remote/retroachievements") return response({ retroAchievements: { linked: true, username: "ra-player", popupDefault: "compact" } });
      return standardResponse(path);
    });
    renderProfile("/profile?tab=achievements");
    const follow = await screen.findByRole("button", { name: "Server default" });
    const off = screen.getByRole("button", { name: "Off" });
    expect(follow).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(off);
    await waitFor(() => expect(off).toHaveAttribute("aria-pressed", "true"));
    fireEvent.click(follow);
    await waitFor(() => expect(follow).toHaveAttribute("aria-pressed", "true"));
    expect(writes).toEqual([{ "achievements.popupStyle": "off" }, { "achievements.popupStyle": "inherit" }]);
  });

  it("persists the selected achievement mode and reflects it across account views", async () => {
    let achievementMode = "softcore";
    account.accountFetch.mockImplementation(async (path: string, init?: RequestInit) => {
      if (path === "/api/remote/preferences" && init?.method === "PATCH") {
        expect(JSON.parse(String(init.body))).toEqual({ "achievements.mode": "hardcore" });
        achievementMode = "hardcore";
        return response({ values: { "achievements.mode": achievementMode } });
      }
      if (path === "/api/remote/preferences") return response({ values: { "achievements.mode": achievementMode } });
      if (path === "/api/remote/retroachievements") return response({ retroAchievements: { linked: true, username: "ra-player", runtimeAvailable: true, mode: achievementMode } });
      if (path === "/api/remote/retroachievements/progress") return response({ progress: { username: "ra-player", points: 0, truePoints: 0, totalGames: 0, recent: [], games: [] } });
      if (path === "/api/remote/retroachievements/catalog/systems") return response({ systems: [] });
      return standardResponse(path);
    });

    renderProfile("/profile?tab=achievements");

    const casualButton = await screen.findByRole("button", { name: "Casual" });
    const hardcoreButton = screen.getByRole("button", { name: "Hardcore" });
    expect(casualButton).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(hardcoreButton);

    await waitFor(() => expect(hardcoreButton).toHaveAttribute("aria-pressed", "true"));
    expect(screen.getByText(/Hardcore disables cheats, save-state loading/)).toBeInTheDocument();
    fireEvent.mouseDown(screen.getByRole("tab", { name: "Connections" }), { button: 0, ctrlKey: false });
    expect(await screen.findByText("Hardcore mode")).toBeInTheDocument();
  });

  it("renders same-origin provider artwork and replaces failed images with a trophy fallback", async () => {
    account.accountFetch.mockImplementation(async (path: string) => {
      if (path === "/api/remote/profile") return response({ profile: { ...account.user, mustChangePassword: false } });
      if (path === "/api/remote/devices") return response({ devices: [] });
      if (path === "/api/remote/saves") return response({ saves: [], automaticSyncEnabled: true, manualUploadEnabled: false, supportedTargets: [] });
      if (path === "/api/remote/retroachievements") return response({ retroAchievements: { linked: true, username: "ra-player", runtimeAvailable: true } });
      if (path === "/api/remote/retroachievements/progress") return response({ progress: {
        username: "ra-player",
        points: 5,
        truePoints: 5,
        totalGames: 1,
        recent: [],
        games: [{
          gameId: 7,
          title: "Super Game",
          consoleName: "SNES",
          imageIcon: "/api/remote/retroachievements/media?path=%2FImages%2F7.png",
          achievementsAwarded: 1,
          achievementsTotal: 2,
        }],
      } });
      if (path === "/api/remote/retroachievements/catalog/systems") return response({ systems: [{ id: 3, name: "SNES/Super Famicom" }] });
      if (path === "/api/remote/retroachievements/games/7") return response({ game: {
        gameId: 7,
        title: "Super Game",
        consoleName: "SNES",
        unlocked: 1,
        total: 2,
        achievements: [{
          id: 3,
          title: "First trophy",
          description: "Win once",
          points: 5,
          badgeUrl: "/api/remote/retroachievements/media?path=%2FBadge%2F3.png",
          unlocked: true,
        }],
      } });
      if (path === "/api/remote/library/favorites") return response({ favorites: [] });
      if (path === "/api/remote/preferences") return response({ values: {} });
      throw new Error(`Unexpected request: ${path}`);
    });

    renderProfile();
    fireEvent.mouseDown(await screen.findByRole("tab", { name: "Achievements" }), { button: 0, ctrlKey: false });

    const gameArtwork = await screen.findByRole("img", { name: "Super Game artwork" });
    expect(gameArtwork).toHaveAttribute("src", "/api/remote/retroachievements/media?path=%2FImages%2F7.png");
    fireEvent.error(gameArtwork);
    expect(screen.getByRole("img", { name: "Super Game artwork unavailable" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "View targets" }));
    const badge = await screen.findByRole("img", { name: "First trophy badge" });
    fireEvent.error(badge);
    expect(screen.getByRole("img", { name: "First trophy badge unavailable" })).toBeInTheDocument();
  });

  it("searches unplayed provider games and opens their complete target list", async () => {
    account.accountFetch.mockImplementation(async (path: string) => {
      if (path === "/api/remote/profile") return response({ profile: { ...account.user, mustChangePassword: false } });
      if (path === "/api/remote/devices") return response({ devices: [] });
      if (path === "/api/remote/saves") return response({ saves: [], automaticSyncEnabled: true, manualUploadEnabled: false, supportedTargets: [] });
      if (path === "/api/remote/retroachievements") return response({ retroAchievements: { linked: true, username: "ra-player", runtimeAvailable: true } });
      if (path === "/api/remote/retroachievements/progress") return response({ progress: { username: "ra-player", points: 0, truePoints: 0, totalGames: 0, recent: [], games: [] } });
      if (path === "/api/remote/retroachievements/catalog/systems") return response({ systems: [{ id: 3, name: "SNES/Super Famicom" }] });
      if (path.startsWith("/api/remote/retroachievements/catalog/search?")) {
        const url = new URL(path, "https://emuhub.example");
        expect(url.searchParams.get("consoleId")).toBe("3");
        expect(url.searchParams.get("q")).toBe("Super Mario World");
        return response({ search: {
          consoleId: 3,
          consoleName: "SNES/Super Famicom",
          query: "Super Mario World",
          results: [{ gameId: 228, title: "Super Mario World", consoleId: 3, consoleName: "SNES/Super Famicom", achievementsTotal: 89, pointsTotal: 711 }],
        } });
      }
      if (path === "/api/remote/retroachievements/games/228") return response({ game: {
        gameId: 228,
        title: "Super Mario World",
        consoleName: "SNES/Super Famicom",
        unlocked: 0,
        total: 89,
        achievements: [{ id: 341, title: "Unleash The Dragon", description: "Collect 5 Dragon Coins in a level", points: 2, unlocked: false }],
      } });
      if (path === "/api/remote/library/favorites") return response({ favorites: [] });
      if (path === "/api/remote/preferences") return response({ values: {} });
      throw new Error(`Unexpected request: ${path}`);
    });

    renderProfile();
    fireEvent.mouseDown(await screen.findByRole("tab", { name: "Achievements" }), { button: 0, ctrlKey: false });
    fireEvent.change(await screen.findByLabelText("Search achievement sets"), { target: { value: "Super Mario World" } });
    const searchButton = screen.getByRole("button", { name: "Search" });
    await waitFor(() => expect(searchButton).toBeEnabled());
    fireEvent.click(searchButton);

    await waitFor(() => expect(account.accountFetch).toHaveBeenCalledWith(expect.stringContaining("/api/remote/retroachievements/catalog/search?")));

    expect(await screen.findByText(/89 targets · 711 points/)).toBeInTheDocument();
    expect(screen.getByText("No recorded progress")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "View targets" }));
    expect(await screen.findByText("Unleash The Dragon")).toBeInTheDocument();
    expect(screen.getByText("Collect 5 Dragon Coins in a level")).toBeInTheDocument();
  });

  it("links over the secure profile flow without retaining the submitted password", async () => {
    let linked = false;
    account.accountFetch.mockImplementation(async (path: string, init?: RequestInit) => {
      if (path === "/api/remote/profile") return response({ profile: { ...account.user, mustChangePassword: false } });
      if (path === "/api/remote/devices") return response({ devices: [] });
      if (path === "/api/remote/saves") return response({ saves: [], automaticSyncEnabled: true, manualUploadEnabled: false, supportedTargets: [] });
      if (path === "/api/remote/retroachievements" && init?.method === "POST") {
        expect(JSON.parse(String(init.body))).toEqual({ username: "ra-player", password: "one-time-provider-password" });
        linked = true;
        return response({ success: true, retroAchievements: { linked: true, username: "ra-player" } });
      }
      if (path === "/api/remote/retroachievements") return response({ retroAchievements: {
        linked,
        username: linked ? "ra-player" : "",
        linkedAt: linked ? "2026-07-13T18:00:00.000Z" : "",
        runtimeAvailable: true,
        runtimeCoreReady: true,
        secureTransport: true,
        secureTransportRequired: true,
        mode: "softcore",
      } });
      if (path === "/api/remote/retroachievements/progress") return response({ progress: {
        username: "ra-player",
        points: 0,
        truePoints: 0,
        games: [],
        recent: [],
        totalGames: 0,
      } });
      if (path === "/api/remote/library/favorites") return response({ favorites: [] });
      if (path === "/api/remote/preferences") return response({ values: {} });
      throw new Error(`Unexpected request: ${path}`);
    });

    renderProfile();
    fireEvent.mouseDown(await screen.findByRole("tab", { name: "Connections" }), { button: 0, ctrlKey: false });
    fireEvent.change(await screen.findByLabelText("Username"), { target: { value: "ra-player" } });
    const passwordInput = screen.getByLabelText("Password") as HTMLInputElement;
    fireEvent.change(passwordInput, { target: { value: "one-time-provider-password" } });
    fireEvent.click(screen.getByRole("button", { name: "Connect RetroAchievements" }));

    await waitFor(() => expect(account.accountFetch).toHaveBeenCalledWith(
      "/api/remote/retroachievements",
      expect.objectContaining({ method: "POST" }),
    ));
    expect(await screen.findByText("Connected as ra-player")).toBeInTheDocument();
    expect(passwordInput.value).toBe("");
  });
});
