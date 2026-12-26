import { describe, expect, it } from "vitest";
import { accountRouteRequiresSignIn, parseAccountPolicyResponse } from "@/lib/account-policy";

describe("account route policy", () => {
  it("keeps browsing and play available when login is optional", () => {
    expect(accountRouteRequiresSignIn("anonymous_play")).toBe(false);
    expect(accountRouteRequiresSignIn("anonymous_play", true)).toBe(false);
  });

  it("requires login only for play in browse-as-guest mode", () => {
    expect(accountRouteRequiresSignIn("public_browse_auth_to_play")).toBe(false);
    expect(accountRouteRequiresSignIn("public_browse_auth_to_play", true)).toBe(true);
  });

  it("requires login everywhere in required mode", () => {
    expect(accountRouteRequiresSignIn("auth_required")).toBe(true);
    expect(accountRouteRequiresSignIn("auth_required", true)).toBe(true);
  });

  it("accepts a complete server policy without weakening anonymous mode", () => {
    expect(parseAccountPolicyResponse({
      policy: "anonymous_play",
      authConfigured: true,
      accountsEnabled: true,
      allowedClients: { web: true, ios: true },
    })).toEqual({
      policy: "anonymous_play",
      authConfigured: true,
      accountsEnabled: true,
      allowedClients: { web: true, ios: true },
    });
  });

  it("rejects untrusted or incomplete policy payloads", () => {
    expect(parseAccountPolicyResponse(null)).toBeNull();
    expect(parseAccountPolicyResponse({ policy: "anonymous_play" })).toBeNull();
    expect(parseAccountPolicyResponse({ policy: "allow_everything", authConfigured: false })).toBeNull();
    expect(parseAccountPolicyResponse({
      policy: "auth_required",
      authConfigured: true,
      allowedClients: { web: "yes" },
    })).toBeNull();
  });
});
