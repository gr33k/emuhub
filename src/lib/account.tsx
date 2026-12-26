import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { RefreshCw, ShieldAlert } from "lucide-react";
import { Navigate, useLocation } from "react-router-dom";
import EmuHubLoadingScreen from "@/components/EmuHubLoadingScreen";
import { Button } from "@/components/ui/button";
import { API_BASE } from "@/config/api";
import {
  accountRouteRequiresSignIn,
  parseAccountPolicyResponse,
  type AccountPolicy,
  type AccountPolicyResponse,
} from "@/lib/account-policy";
import { getClientRuntimeProfile, type ClientFamily } from "@/lib/clientPerformance";

export type { AccountPolicy, AccountPolicyResponse } from "@/lib/account-policy";

export interface AccountUser {
  id: string;
  username: string;
  nickname?: string;
  role?: "admin" | "player";
  avatarUrl?: string;
  mustChangePassword?: boolean;
}

interface LoginInput {
  username: string;
  password: string;
  rememberDevice?: boolean;
}

interface AccountContextValue {
  policy: AccountPolicyResponse;
  user: AccountUser | null;
  loading: boolean;
  guestSession: boolean;
  login: (input: LoginInput) => Promise<AccountUser>;
  logout: () => Promise<void>;
  continueAsGuest: () => void;
  refreshProfile: () => Promise<void>;
  accountFetch: (path: string, init?: RequestInit) => Promise<Response>;
}

const GUEST_KEY = "emuhub-guest-session-v1";
const UNVERIFIED_POLICY: AccountPolicyResponse = {
  policy: "auth_required",
  authConfigured: false,
};
type PolicyLoadState = "loading" | "ready" | "error";

const AccountContext = createContext<AccountContextValue | null>(null);

function getDeviceName() {
  const platform = navigator.userAgentData?.platform || navigator.platform || "Web";
  return `${platform} browser`.slice(0, 80);
}

export function resolveAccountClientSurface(family: ClientFamily): "web" | "ios" | "android" | "webos" | "firetv" {
  if (family === "fire-tv") return "firetv";
  if (["ios", "android", "webos"].includes(family)) {
    return family as "ios" | "android" | "webos";
  }
  return "web";
}

async function readError(response: Response, fallback: string) {
  try {
    const body = await response.json();
    return String(body?.error || fallback);
  } catch {
    return fallback;
  }
}

function AccountPolicyGate({
  state,
  error,
  onRetry,
}: {
  state: Exclude<PolicyLoadState, "ready">;
  error: string;
  onRetry: () => void;
}) {
  const failed = state === "error";
  if (!failed) return <EmuHubLoadingScreen />;
  return (
    <main
      className="relative grid min-h-screen place-items-center overflow-hidden bg-[#030712] px-6 py-12 text-slate-100"
      role="alert"
    >
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_50%_32%,rgba(37,99,235,0.18),transparent_30%),linear-gradient(180deg,#030712,#050b17)]" />
      <div className="pointer-events-none absolute left-1/2 top-1/3 h-72 w-[34rem] -translate-x-1/2 rounded-full bg-blue-500/10 blur-3xl" />
      <section className="relative w-full max-w-md rounded-xl border border-white/10 bg-[#07101f]/96 p-7 text-center shadow-[0_30px_100px_rgba(0,0,0,0.58),0_0_0_1px_rgba(59,130,246,0.08)] sm:p-9">
        <img
          src="/retro-paradise-lockup.webp"
          alt="EmuHub"
          className="mx-auto h-auto w-52 object-contain drop-shadow-[0_0_22px_rgba(37,99,235,0.26)]"
        />
        <div className="mx-auto mt-7 grid h-12 w-12 place-items-center rounded-xl border border-blue-400/25 bg-blue-500/10 text-blue-200">
          <ShieldAlert className="h-6 w-6" aria-hidden="true" />
        </div>
        <h1 className="mt-5 text-xl font-semibold tracking-tight text-white">
          Unable to verify access policy
        </h1>
        <p className="mt-2 text-sm leading-6 text-slate-400">
          EmuHub is keeping the library locked until it can confirm whether this server requires a player account.
        </p>
        <p className="mt-4 rounded-lg border border-amber-300/15 bg-amber-950/10 px-4 py-3 text-xs leading-5 text-amber-100/80">
          {error || "The policy service did not return a trusted response."}
        </p>
        <Button
          type="button"
          onClick={onRetry}
          className="mt-6 h-11 w-full bg-blue-600 font-semibold text-white shadow-[0_12px_34px_rgba(37,99,235,0.28)] hover:bg-blue-500"
        >
          <RefreshCw className="mr-2 h-4 w-4" aria-hidden="true" />
          Retry policy check
        </Button>
      </section>
    </main>
  );
}

export function AccountProvider({ children }: { children: ReactNode }) {
  const [policy, setPolicy] = useState<AccountPolicyResponse>(UNVERIFIED_POLICY);
  const [user, setUser] = useState<AccountUser | null>(null);
  const [loading, setLoading] = useState(true);
  const [policyLoadState, setPolicyLoadState] = useState<PolicyLoadState>("loading");
  const [policyLoadError, setPolicyLoadError] = useState("");
  const [policyLoadAttempt, setPolicyLoadAttempt] = useState(0);
  const [guestSession, setGuestSession] = useState(() => {
    try {
      return sessionStorage.getItem(GUEST_KEY) === "1";
    } catch {
      return false;
    }
  });
  const userRef = useRef<AccountUser | null>(null);
  const sessionGenerationRef = useRef(0);
  const refreshFlightRef = useRef<{ generation: number; promise: Promise<boolean> } | null>(null);

  const saveSession = useCallback((next: AccountUser | null) => {
    sessionGenerationRef.current += 1;
    userRef.current = next;
    setUser(next);
  }, []);

  const updateUserIfCurrent = useCallback((
    expectedGeneration: number,
    nextUser: AccountUser,
  ) => {
    if (
      sessionGenerationRef.current !== expectedGeneration
      || !nextUser?.id
    ) return false;
    userRef.current = nextUser;
    setUser(nextUser);
    return true;
  }, []);

  const refreshSession = useCallback((): Promise<boolean> => {
    const startingGeneration = sessionGenerationRef.current;
    const retainedFlight = refreshFlightRef.current;
    if (retainedFlight?.generation === startingGeneration) return retainedFlight.promise;

    const flight = (async () => {
      const response = await fetch(`${API_BASE}/api/remote/auth/refresh`, {
        method: "POST",
        cache: "no-store",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      });
      const isCurrentGeneration = () => sessionGenerationRef.current === startingGeneration;
      if (!response.ok) {
        if ((response.status === 401 || response.status === 403) && isCurrentGeneration()) {
          saveSession(null);
          return false;
        }
        if (!isCurrentGeneration()) return false;
        throw new Error(await readError(response, "Session refresh failed"));
      }
      const data = await response.json();
      const nextUser = data.user as AccountUser;
      if (!nextUser?.id) {
        if (!isCurrentGeneration()) return false;
        throw new Error("EmuHub returned an incomplete refreshed session");
      }
      if (!isCurrentGeneration()) return false;
      saveSession(nextUser);
      return true;
    })();

    refreshFlightRef.current = { generation: startingGeneration, promise: flight };
    void flight.then(
      () => {
        if (refreshFlightRef.current?.promise === flight) refreshFlightRef.current = null;
      },
      () => {
        if (refreshFlightRef.current?.promise === flight) refreshFlightRef.current = null;
      },
    );
    return flight;
  }, [saveSession]);

  const refreshProfile = useCallback(async () => {
    let expectedGeneration = sessionGenerationRef.current;
    let response = await fetch(`${API_BASE}/api/remote/me`, {
      cache: "no-store",
      credentials: "same-origin",
    });
    if (response.status === 401) {
      const refreshed = await refreshSession();
      if (!refreshed) return;
      expectedGeneration = sessionGenerationRef.current;
      response = await fetch(`${API_BASE}/api/remote/me`, {
        cache: "no-store",
        credentials: "same-origin",
      });
    }
    if (!response.ok) return;
    const data = await response.json();
    const nextUser = data.user as AccountUser;
    if (!nextUser?.id) {
      if (userRef.current) saveSession(null);
      return;
    }
    updateUserIfCurrent(expectedGeneration, nextUser);
  }, [refreshSession, saveSession, updateUserIfCurrent]);

  useEffect(() => {
    let cancelled = false;
    const bootstrap = async () => {
      setLoading(true);
      setPolicyLoadState("loading");
      setPolicyLoadError("");
      let verifiedPolicy: AccountPolicyResponse;
      try {
        const policyResponse = await fetch(`${API_BASE}/api/remote/policy`, { cache: "no-store" });
        if (!policyResponse.ok) throw new Error(`Policy service returned HTTP ${policyResponse.status}`);
        const contentType = String(policyResponse.headers.get("content-type") || "");
        if (!contentType.includes("application/json")) {
          throw new Error("Policy service returned an unexpected response format");
        }
        const parsedPolicy = parseAccountPolicyResponse(await policyResponse.json());
        if (!parsedPolicy) throw new Error("Policy service returned an invalid access policy");
        verifiedPolicy = parsedPolicy;
      } catch (error) {
        if (!cancelled) {
          setPolicyLoadError(error instanceof Error ? error.message : "The policy service could not be reached");
          setPolicyLoadState("error");
          setLoading(false);
        }
        return;
      }
      await refreshProfile().catch(() => {});
      if (!cancelled) {
        setPolicy(verifiedPolicy);
        setPolicyLoadState("ready");
        setLoading(false);
      }
    };
    void bootstrap();
    return () => {
      cancelled = true;
    };
  }, [policyLoadAttempt, refreshProfile]);

  const retryPolicyLoad = useCallback(() => {
    setPolicyLoadAttempt((attempt) => attempt + 1);
  }, []);

  const login = useCallback(async ({ username, password }: LoginInput) => {
    const clientSurface = resolveAccountClientSurface(getClientRuntimeProfile().family);
    const response = await fetch(`${API_BASE}/api/remote/auth/login`, {
      method: "POST",
      cache: "no-store",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        username,
        password,
        clientId: clientSurface,
        platform: clientSurface,
        deviceName: getDeviceName(),
      }),
    });
    if (!response.ok) throw new Error(await readError(response, "Sign in failed"));
    const data = await response.json();
    const nextUser = data.user as AccountUser;
    if (!nextUser?.id) {
      throw new Error("EmuHub returned an incomplete sign-in session");
    }
    try {
      sessionStorage.removeItem(GUEST_KEY);
    } catch {
      // Guest mode still works when session storage is unavailable.
    }
    setGuestSession(false);
    saveSession(nextUser);
    return nextUser;
  }, [saveSession]);

  const logout = useCallback(async () => {
    saveSession(null);
    await fetch(`${API_BASE}/api/remote/auth/logout`, {
      method: "POST",
      keepalive: true,
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({}),
    }).catch(() => {});
  }, [saveSession]);

  const continueAsGuest = useCallback(() => {
    try {
      sessionStorage.setItem(GUEST_KEY, "1");
    } catch {
      // Guest mode still works when session storage is unavailable.
    }
    setGuestSession(true);
  }, []);

  const accountFetch = useCallback(async (path: string, init: RequestInit = {}) => {
    const canRefresh = Boolean(userRef.current);
    const run = () => fetch(`${API_BASE}${path}`, {
      ...init,
      cache: init.cache || "no-store",
      credentials: "same-origin",
    });
    const response = await run();
    if (response.status !== 401 || !canRefresh) return response;
    const refreshed = await refreshSession();
    return refreshed ? run() : response;
  }, [refreshSession]);

  const value = useMemo<AccountContextValue>(() => ({
    policy,
    user,
    loading,
    guestSession,
    login,
    logout,
    continueAsGuest,
    refreshProfile,
    accountFetch,
  }), [
    accountFetch,
    continueAsGuest,
    guestSession,
    loading,
    login,
    logout,
    policy,
    refreshProfile,
    user,
  ]);

  if (policyLoadState !== "ready") {
    return (
      <AccountPolicyGate
        state={policyLoadState}
        error={policyLoadError}
        onRetry={retryPolicyLoad}
      />
    );
  }

  return <AccountContext.Provider value={value}>{children}</AccountContext.Provider>;
}

export function useAccount() {
  const context = useContext(AccountContext);
  if (!context) throw new Error("useAccount must be used inside AccountProvider");
  return context;
}

export function RequireAccount({ children, forPlay = false }: { children: ReactNode; forPlay?: boolean }) {
  const { loading, policy, user } = useAccount();
  const location = useLocation();
  if (loading) return null;
  const requiresSignIn = accountRouteRequiresSignIn(policy.policy, forPlay);
  if (!user && requiresSignIn) {
    return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  }
  if (user?.mustChangePassword && location.pathname !== "/profile") {
    return <Navigate to="/profile?tab=security" replace />;
  }
  return children;
}
