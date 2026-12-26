export type AccountPolicy = "anonymous_play" | "public_browse_auth_to_play" | "auth_required";

export interface AccountPolicyResponse {
  policy: AccountPolicy;
  authConfigured: boolean;
  accountsEnabled?: boolean;
  allowedClients?: Record<string, boolean>;
}

const ACCOUNT_POLICIES = new Set<AccountPolicy>([
  "anonymous_play",
  "public_browse_auth_to_play",
  "auth_required",
]);

export function parseAccountPolicyResponse(value: unknown): AccountPolicyResponse | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const candidate = value as Record<string, unknown>;
  if (typeof candidate.policy !== "string" || !ACCOUNT_POLICIES.has(candidate.policy as AccountPolicy)) {
    return null;
  }
  if (typeof candidate.authConfigured !== "boolean") return null;
  if (candidate.accountsEnabled !== undefined && typeof candidate.accountsEnabled !== "boolean") return null;
  if (candidate.allowedClients !== undefined) {
    if (!candidate.allowedClients || typeof candidate.allowedClients !== "object" || Array.isArray(candidate.allowedClients)) {
      return null;
    }
    if (Object.values(candidate.allowedClients).some((allowed) => typeof allowed !== "boolean")) {
      return null;
    }
  }
  return {
    policy: candidate.policy as AccountPolicy,
    authConfigured: candidate.authConfigured,
    accountsEnabled: candidate.accountsEnabled as boolean | undefined,
    allowedClients: candidate.allowedClients as Record<string, boolean> | undefined,
  };
}

export function accountRouteRequiresSignIn(policy: AccountPolicy, forPlay = false) {
  return policy === "auth_required"
    || (forPlay && policy === "public_browse_auth_to_play");
}
