import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import AdminUserManager from "@/components/admin/AdminUserManager";
import { AdminAuthContext, type AdminAuthValue } from "@/lib/admin-auth-context";

const signedInAdmin = {
  id: "admin-1",
  username: "admin-one",
  nickname: "Admin One",
  role: "admin" as const,
  status: "active" as const,
};

const refreshSession = vi.fn(async () => true);

function response(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function requestPath(input: RequestInfo | URL) {
  const raw = input instanceof Request ? input.url : String(input);
  return new URL(raw, "http://emuhub.test").pathname;
}

function renderManager() {
  const value: AdminAuthValue = {
    user: signedInAdmin,
    refreshSession,
    signOut: vi.fn(async () => {}),
  };
  return render(<AdminAuthContext.Provider value={value}><AdminUserManager /></AdminAuthContext.Provider>);
}

const users = [
  signedInAdmin,
  {
    id: "player-1",
    username: "player-one",
    nickname: "Player One",
    role: "player",
    status: "active",
    mustChangePassword: true,
    lastLoginAt: "2026-07-13T16:00:00.000Z",
  },
];

beforeEach(() => {
  refreshSession.mockClear();
  vi.stubGlobal("ResizeObserver", class {
    observe() {}
    unobserve() {}
    disconnect() {}
  });
  Object.defineProperty(HTMLElement.prototype, "hasPointerCapture", { configurable: true, value: () => false });
  Object.defineProperty(HTMLElement.prototype, "setPointerCapture", { configurable: true, value: () => {} });
  Object.defineProperty(HTMLElement.prototype, "releasePointerCapture", { configurable: true, value: () => {} });
  Object.defineProperty(Element.prototype, "scrollIntoView", { configurable: true, value: () => {} });
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("AdminUserManager", () => {
  it("can create a user without requiring a first-login password change", async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const path = requestPath(input);
      if (path === "/api/admin/accounts/users" && (!init?.method || init.method === "GET")) return response({ users });
      if (path === "/api/admin/accounts/audit") return response({ events: [] });
      if (path === "/api/admin/accounts/users" && init?.method === "POST") {
        return response({ user: { id: "player-2", username: "ready-player", nickname: "", role: "player", status: "active", mustChangePassword: false } }, 201);
      }
      throw new Error(`Unexpected request: ${path}`);
    });
    vi.stubGlobal("fetch", fetchMock);

    renderManager();
    fireEvent.click(await screen.findByRole("button", { name: "Add user" }));
    fireEvent.change(screen.getByLabelText("Username"), { target: { value: "ready-player" } });
    fireEvent.change(screen.getByLabelText("Temporary password"), { target: { value: "ready-password" } });
    fireEvent.click(screen.getByRole("switch", { name: "Require password change at first sign-in" }));
    fireEvent.click(screen.getByRole("button", { name: "Create user" }));

    await waitFor(() => expect(fetchMock.mock.calls.some(([input, init]) => {
      if (requestPath(input) !== "/api/admin/accounts/users" || init?.method !== "POST") return false;
      return JSON.parse(String(init.body)).mustChangePassword === false;
    })).toBe(true));
  });

  it("shows password-change state and a readable account audit trail", async () => {
    vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL) => {
      const path = requestPath(input);
      if (path === "/api/admin/accounts/users") return response({ users });
      if (path === "/api/admin/accounts/audit") return response({ events: [{
        id: "event-1",
        actorUserId: "admin-1",
        subjectUserId: "player-1",
        action: "account.password_reset",
        details: { mustChangePassword: true },
        createdAt: "2026-07-13T16:30:00.000Z",
      }] });
      throw new Error(`Unexpected request: ${path}`);
    }));

    renderManager();

    expect(await screen.findByText("Change required")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Account activity" }));
    expect(await screen.findByText("Temporary password issued")).toBeInTheDocument();
    expect(screen.getAllByText("@admin-one").length).toBeGreaterThan(0);
    expect(screen.getByText("User must replace this password at next sign-in")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Users" }));
    const playerRow = screen.getByText("Player One").closest("tr");
    if (!playerRow) throw new Error("Player row was not rendered");
    fireEvent.pointerDown(within(playerRow).getByRole("button", { name: "Actions for player-one" }), {
      button: 0,
      ctrlKey: false,
      pointerType: "mouse",
    });
    fireEvent.click(await screen.findByRole("menuitem", { name: "Reset password" }));
    expect(screen.getByRole("dialog")).toHaveTextContent("Active EmuHub sessions are revoked");
    expect(screen.getByRole("button", { name: "Set temporary password" })).toBeDisabled();
  });

  it("does not change a player role until the administrator confirms it", async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const path = requestPath(input);
      if (path === "/api/admin/accounts/users" && (!init?.method || init.method === "GET")) return response({ users });
      if (path === "/api/admin/accounts/audit") return response({ events: [] });
      if (path === "/api/admin/accounts/users/player-1" && init?.method === "PATCH") {
        return response({ user: { ...users[1], role: "admin" } });
      }
      throw new Error(`Unexpected request: ${path}`);
    });
    vi.stubGlobal("fetch", fetchMock);

    renderManager();
    const roleTrigger = await screen.findByRole("combobox", { name: "Role for player-one" });
    fireEvent.pointerDown(roleTrigger, { button: 0, ctrlKey: false, pointerType: "mouse" });
    fireEvent.click(await screen.findByRole("option", { name: "Administrator" }));

    expect(screen.getByRole("alertdialog")).toHaveTextContent("Change @player-one to Administrator?");
    expect(fetchMock.mock.calls.some(([input, init]) => requestPath(input) === "/api/admin/accounts/users/player-1" && init?.method === "PATCH")).toBe(false);
    fireEvent.click(screen.getByRole("button", { name: "Confirm role change" }));

    await waitFor(() => expect(fetchMock.mock.calls.some(([input, init]) => {
      if (requestPath(input) !== "/api/admin/accounts/users/player-1" || init?.method !== "PATCH") return false;
      return JSON.parse(String(init.body)).role === "admin";
    })).toBe(true));
  });

  it("warns before disabling the signed-in administrator account", async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const path = requestPath(input);
      if (path === "/api/admin/accounts/users" && (!init?.method || init.method === "GET")) return response({ users });
      if (path === "/api/admin/accounts/audit") return response({ events: [] });
      if (path === "/api/admin/accounts/users/admin-1" && init?.method === "PATCH") {
        return response({ user: { ...signedInAdmin, status: "disabled" } });
      }
      throw new Error(`Unexpected request: ${path}`);
    });
    vi.stubGlobal("fetch", fetchMock);

    renderManager();
    fireEvent.click(await screen.findByRole("switch", { name: "Disable admin-one" }));

    expect(screen.getByRole("alertdialog")).toHaveTextContent("You are changing your own account");
    expect(fetchMock.mock.calls.some(([input, init]) => requestPath(input) === "/api/admin/accounts/users/admin-1" && init?.method === "PATCH")).toBe(false);
    fireEvent.click(screen.getByRole("button", { name: "Disable user" }));

    await waitFor(() => expect(fetchMock.mock.calls.some(([input, init]) => {
      if (requestPath(input) !== "/api/admin/accounts/users/admin-1" || init?.method !== "PATCH") return false;
      return JSON.parse(String(init.body)).status === "disabled";
    })).toBe(true));
    await waitFor(() => expect(refreshSession).toHaveBeenCalledTimes(1));
  });

  it("requires the exact username before permanently deleting a user and private data", async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const path = requestPath(input);
      if (path === "/api/admin/accounts/users" && (!init?.method || init.method === "GET")) return response({ users });
      if (path === "/api/admin/accounts/audit") return response({ events: [] });
      if (path === "/api/admin/accounts/users/player-1" && init?.method === "DELETE") {
        return response({ success: true, deletedUser: users[1], deletedSaveVersions: 2 });
      }
      throw new Error(`Unexpected request: ${path}`);
    });
    vi.stubGlobal("fetch", fetchMock);

    renderManager();
    fireEvent.pointerDown(await screen.findByRole("button", { name: "Actions for player-one" }), {
      button: 0,
      ctrlKey: false,
      pointerType: "mouse",
    });
    fireEvent.click(await screen.findByRole("menuitem", { name: "Delete user" }));

    const dialog = screen.getByRole("alertdialog");
    expect(dialog).toHaveTextContent("favorites, saves, preferences, connected accounts, and device sessions");
    const confirmButton = within(dialog).getByRole("button", { name: "Delete user and data" });
    expect(confirmButton).toBeDisabled();
    fireEvent.change(within(dialog).getByRole("textbox", { name: "Type username to confirm deletion" }), { target: { value: "player-one" } });
    expect(confirmButton).toBeEnabled();
    fireEvent.click(confirmButton);

    await waitFor(() => expect(fetchMock.mock.calls.some(([input, init]) => {
      if (requestPath(input) !== "/api/admin/accounts/users/player-1" || init?.method !== "DELETE") return false;
      return JSON.parse(String(init.body)).confirmationUsername === "player-one";
    })).toBe(true));
  });
});
