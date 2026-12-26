import { cleanup, render, screen } from "@testing-library/react";
import "@/test/setup";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import Login, { resolvePostLoginDestination } from "@/pages/Login";
import { storePortalThemePreferences } from "@/lib/portalTheme";

const account = vi.hoisted(() => ({
  continueAsGuest: vi.fn(),
  loading: false,
  login: vi.fn(),
  policy: { policy: "anonymous_play" },
  user: null,
}));

vi.mock("@/lib/account", () => ({
  useAccount: () => account,
}));

vi.mock("@/lib/retroPhrases", () => ({
  chooseRetroPhrase: () => "Ready player one.",
}));

function renderLogin() {
  return render(
    <MemoryRouter initialEntries={["/login"]}>
      <Login />
    </MemoryRouter>,
  );
}

describe("Login portal themes", () => {
  beforeEach(() => window.localStorage.clear());
  afterEach(cleanup);

  it("keeps the EmuHub login palette by default", () => {
    renderLogin();
    expect(screen.getByRole("main")).toHaveAttribute("data-portal-theme", "emuhub");
    expect(screen.getByRole("img", { name: "EmuHub" })).toHaveAttribute("src", "/retro-paradise-lockup.webp");
    expect(screen.getByText("Ready player one.")).toBeVisible();
    expect(screen.getByRole("main")).toHaveClass("retro-login-scene");
  });

  it("does not leak a saved profile theme onto sign-in", () => {
    storePortalThemePreferences("arcade", "profile");
    renderLogin();
    expect(screen.getByRole("main")).toHaveAttribute("data-portal-theme", "emuhub");
  });

  it("sends temporary-password users directly to password setup", () => {
    expect(resolvePostLoginDestination({ mustChangePassword: true }, "/")).toBe("/profile?tab=security");
    expect(resolvePostLoginDestination({ mustChangePassword: false }, "/favorites")).toBe("/favorites");
  });
});
