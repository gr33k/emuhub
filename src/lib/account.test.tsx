import { useEffect } from "react";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AccountProvider, RequireAccount, useAccount } from "@/lib/account";

type AccountValue = ReturnType<typeof useAccount>;

interface Deferred<T> {
  promise: Promise<T>;
  resolve: (value: T) => void;
}

function deferred<T>(): Deferred<T> {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((resolvePromise) => {
    resolve = resolvePromise;
  });
  return { promise, resolve };
}

function response(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function policyResponse(policy = "anonymous_play") {
  return response({ policy, authConfigured: true, accountsEnabled: true });
}

function authResponse(userId: string) {
  return response({
    user: { id: userId, username: userId, nickname: userId },
    session: {
      accessTokenExpiresAt: "2099-01-01T00:00:00.000Z",
      refreshTokenExpiresAt: "2099-02-01T00:00:00.000Z",
    },
  });
}

function requestPath(input: RequestInfo | URL) {
  const raw = input instanceof Request ? input.url : String(input);
  return new URL(raw, "http://emuhub.test").pathname;
}

function AccountProbe({ onChange }: { onChange: (account: AccountValue) => void }) {
  const account = useAccount();
  useEffect(() => onChange(account), [account, onChange]);
  return <span data-testid="account-state">{account.loading ? "loading" : "ready"}</span>;
}

function LocationProbe() {
  const location = useLocation();
  return <span>{`${location.pathname}${location.search}`}</span>;
}

async function renderAccountProbe(fetchMock: ReturnType<typeof vi.fn>) {
  vi.stubGlobal("fetch", fetchMock);
  let current: AccountValue | null = null;
  render(<AccountProvider><AccountProbe onChange={(account) => { current = account; }} /></AccountProvider>);
  await screen.findByText("ready");
  return () => {
    if (!current) throw new Error("Account provider did not publish its context");
    return current;
  };
}

beforeEach(() => {
  sessionStorage.clear();
});

afterEach(() => {
  cleanup();
  sessionStorage.clear();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("AccountProvider policy and cookie bootstrap", () => {
  it("keeps routes locked on policy failure and preserves anonymous mode after retry", async () => {
    let policyCalls = 0;
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const path = requestPath(input);
      if (path === "/api/remote/policy") {
        policyCalls += 1;
        if (policyCalls === 1) throw new TypeError("Failed to fetch");
        return policyResponse("anonymous_play");
      }
      if (path === "/api/remote/me") return response({ authenticated: false, user: null, device: null });
      if (path === "/api/remote/auth/refresh") throw new Error("Guest bootstrap should not refresh without a session hint");
      throw new Error(`Unexpected request: ${path}`);
    });
    vi.stubGlobal("fetch", fetchMock);

    render(
      <AccountProvider>
        <MemoryRouter initialEntries={["/"]}>
          <RequireAccount><div>Anonymous library is available</div></RequireAccount>
        </MemoryRouter>
      </AccountProvider>,
    );

    expect(await screen.findByRole("heading", { name: "Unable to verify access policy" })).toBeInTheDocument();
    expect(screen.queryByText("Anonymous library is available")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Retry policy check" }));
    expect(await screen.findByText("Anonymous library is available")).toBeInTheDocument();
    expect(policyCalls).toBe(2);
  });

  it("restores a web session from the HttpOnly-cookie-backed me endpoint", async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const path = requestPath(input);
      if (path === "/api/remote/policy") return policyResponse("auth_required");
      if (path === "/api/remote/me") return response({ user: { id: "cookie-player", username: "cookie-player" } });
      throw new Error(`Unexpected request: ${path}`);
    });
    const getAccount = await renderAccountProbe(fetchMock);
    expect(getAccount().user?.id).toBe("cookie-player");
    expect(sessionStorage.getItem("emuhub-account-session-v1")).toBeNull();
  });

  it("routes a temporary-password session to Profile Security before mounting the library", async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const path = requestPath(input);
      if (path === "/api/remote/policy") return policyResponse("auth_required");
      if (path === "/api/remote/me") {
        return response({
          user: {
            id: "temporary-player",
            username: "temporary-player",
            mustChangePassword: true,
          },
        });
      }
      throw new Error(`Unexpected request: ${path}`);
    });
    vi.stubGlobal("fetch", fetchMock);

    render(
      <AccountProvider>
        <MemoryRouter initialEntries={["/"]}>
          <Routes>
            <Route path="/" element={<RequireAccount><div>Library mounted</div></RequireAccount>} />
            <Route path="/profile" element={<RequireAccount><LocationProbe /></RequireAccount>} />
          </Routes>
        </MemoryRouter>
      </AccountProvider>,
    );

    expect(await screen.findByText("/profile?tab=security")).toBeInTheDocument();
    expect(screen.queryByText("Library mounted")).not.toBeInTheDocument();
  });

  it("accepts a web login response without exposing or storing bearer tokens", async () => {
    let signedIn = false;
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const path = requestPath(input);
      if (path === "/api/remote/policy") return policyResponse();
      if (path === "/api/remote/me") return response({ authenticated: false, user: null, device: null });
      if (path === "/api/remote/auth/refresh") throw new Error("Guest bootstrap should not refresh without a session hint");
      if (path === "/api/remote/auth/login") {
        signedIn = true;
        expect(init?.credentials).toBe("same-origin");
        return authResponse("player-one");
      }
      throw new Error(`Unexpected request: ${path}`);
    });
    const getAccount = await renderAccountProbe(fetchMock);
    await act(async () => {
      await getAccount().login({ username: "player-one", password: "password-one" });
    });
    expect(signedIn).toBe(true);
    expect(getAccount().user?.id).toBe("player-one");
    expect(sessionStorage.getItem("emuhub-account-session-v1")).toBeNull();
  });
});

describe("AccountProvider cookie refresh coordination", () => {
  it("uses one refresh request for parallel 401 responses and retries both requests", async () => {
    const pendingRefresh = deferred<Response>();
    let signedIn = false;
    let refreshCalls = 0;
    const protectedCalls = new Map<string, number>();
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const path = requestPath(input);
      if (path === "/api/remote/policy") return policyResponse();
      if (path === "/api/remote/me") return response({ error: "not signed in" }, 401);
      if (path === "/api/remote/auth/login") {
        signedIn = true;
        return authResponse("player-one");
      }
      if (path === "/api/remote/auth/refresh") {
        if (!signedIn) return response({ error: "no refresh cookie" }, 401);
        refreshCalls += 1;
        expect(init?.credentials).toBe("same-origin");
        expect(init?.body).toBe("{}");
        return pendingRefresh.promise;
      }
      if (path === "/api/private/one" || path === "/api/private/two") {
        protectedCalls.set(path, (protectedCalls.get(path) || 0) + 1);
        expect(new Headers(init?.headers).has("Authorization")).toBe(false);
        expect(init?.credentials).toBe("same-origin");
        return protectedCalls.get(path) === 1
          ? response({ error: "expired" }, 401)
          : response({ ok: true });
      }
      throw new Error(`Unexpected request: ${path}`);
    });
    const getAccount = await renderAccountProbe(fetchMock);
    await act(async () => {
      await getAccount().login({ username: "player-one", password: "password-one" });
    });

    const requests = Promise.all([
      getAccount().accountFetch("/api/private/one"),
      getAccount().accountFetch("/api/private/two"),
    ]);
    await waitFor(() => expect(refreshCalls).toBe(1));
    let responses: Response[] = [];
    await act(async () => {
      pendingRefresh.resolve(authResponse("player-one"));
      responses = await requests;
    });

    expect(responses.map((item) => item.status)).toEqual([200, 200]);
    expect(refreshCalls).toBe(1);
    expect(protectedCalls.get("/api/private/one")).toBe(2);
    expect(protectedCalls.get("/api/private/two")).toBe(2);
  });

  it("does not let a stale refresh overwrite a newer login", async () => {
    const pendingRefresh = deferred<Response>();
    let signedIn = false;
    let loginCalls = 0;
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const path = requestPath(input);
      if (path === "/api/remote/policy") return policyResponse();
      if (path === "/api/remote/me") return response({ error: "not signed in" }, 401);
      if (path === "/api/remote/auth/login") {
        signedIn = true;
        loginCalls += 1;
        return authResponse(loginCalls === 1 ? "player-old" : "player-current");
      }
      if (path === "/api/remote/auth/refresh") {
        return signedIn ? pendingRefresh.promise : response({ error: "no refresh cookie" }, 401);
      }
      if (path === "/api/private") return response({ error: "expired" }, 401);
      throw new Error(`Unexpected request: ${path}`);
    });
    const getAccount = await renderAccountProbe(fetchMock);
    await act(async () => {
      await getAccount().login({ username: "player-old", password: "password-old" });
    });
    const request = getAccount().accountFetch("/api/private");
    await waitFor(() => expect(fetchMock.mock.calls.filter(([input]) => requestPath(input) === "/api/remote/auth/refresh")).toHaveLength(2));
    await act(async () => {
      await getAccount().login({ username: "player-current", password: "password-current" });
      pendingRefresh.resolve(authResponse("player-old"));
      await request;
    });
    expect(getAccount().user?.id).toBe("player-current");
  });

  it("does not restore a logged-out session when an older refresh succeeds", async () => {
    const pendingRefresh = deferred<Response>();
    let signedIn = false;
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const path = requestPath(input);
      if (path === "/api/remote/policy") return policyResponse();
      if (path === "/api/remote/me") return response({ error: "not signed in" }, 401);
      if (path === "/api/remote/auth/login") {
        signedIn = true;
        return authResponse("player-old");
      }
      if (path === "/api/remote/auth/refresh") {
        return signedIn ? pendingRefresh.promise : response({ error: "no refresh cookie" }, 401);
      }
      if (path === "/api/remote/auth/logout") return response({ success: true });
      if (path === "/api/private") return response({ error: "expired" }, 401);
      throw new Error(`Unexpected request: ${path}`);
    });
    const getAccount = await renderAccountProbe(fetchMock);
    await act(async () => {
      await getAccount().login({ username: "player-old", password: "password-old" });
    });
    const request = getAccount().accountFetch("/api/private");
    await waitFor(() => expect(fetchMock.mock.calls.filter(([input]) => requestPath(input) === "/api/remote/auth/refresh")).toHaveLength(2));
    await act(async () => {
      await getAccount().logout();
      pendingRefresh.resolve(authResponse("player-old"));
      await request;
    });
    expect(getAccount().user).toBeNull();
  });
});
