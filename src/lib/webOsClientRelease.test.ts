import { describe, expect, it } from "vitest";
import {
  compareClientReleaseVersions,
  resolveWebOsReleaseState,
  verifiedWebOsReleaseAsset,
  type ClientReleaseEntry,
} from "./webOsClientRelease";

function release(overrides: Partial<ClientReleaseEntry> = {}): ClientReleaseEntry {
  return {
    id: "webos",
    name: "LG webOS",
    install: "package",
    status: "available",
    version: "lg-webos-native-v1.25.57",
    releaseUrl: "https://github.com/gr33k/emuhub-webos/releases/tag/lg-webos-native-v1.25.57",
    asset: {
      name: "EmuHub-webOS-v1.25.57.ipk",
      url: "https://github.com/gr33k/emuhub-webos/releases/download/lg-webos-native-v1.25.57/EmuHub-webOS-v1.25.57.ipk",
      size: 1024,
      sha256: "a".repeat(64),
    },
    ...overrides,
  };
}

describe("LG webOS client release contract", () => {
  it("compares bundle tags without confusing the prefix for a version", () => {
    expect(compareClientReleaseVersions("lg-webos-native-v1.25.57", "1.25.56")).toBe(1);
    expect(compareClientReleaseVersions("v1.25.56", "1.25.56")).toBe(0);
    expect(compareClientReleaseVersions("1.25.55", "1.25.56")).toBe(-1);
    expect(compareClientReleaseVersions("not-a-version", "1.25.56")).toBeNull();
  });

  it("offers only a newer verified IPK from the exact release repository", () => {
    const next = release();
    expect(resolveWebOsReleaseState({ schemaVersion: 1, clients: [next] }, "1.25.56").kind)
      .toBe("update_available");
    expect(resolveWebOsReleaseState({ schemaVersion: 1, clients: [next] }, "1.25.57").kind)
      .toBe("current");
  });

  it("fails closed for a bad digest, wrong host, wrong package type, or missing asset", () => {
    expect(verifiedWebOsReleaseAsset(release({
      asset: { ...release().asset!, sha256: "bad" },
    }))).toBeNull();
    expect(verifiedWebOsReleaseAsset(release({
      asset: { ...release().asset!, url: "https://example.com/EmuHub-webOS-v1.25.57.ipk" },
    }))).toBeNull();
    expect(verifiedWebOsReleaseAsset(release({
      asset: { ...release().asset!, name: "EmuHub-webOS-v1.25.57.zip" },
    }))).toBeNull();
    expect(resolveWebOsReleaseState({
      schemaVersion: 1,
      clients: [release({ status: "missing_asset", asset: undefined })],
    }, "1.25.56").kind).toBe("missing_asset");
  });

  it("does not treat source metadata or an unsupported schema as an installer", () => {
    expect(resolveWebOsReleaseState({
      schemaVersion: 1,
      clients: [release({ status: "unavailable", asset: undefined, sourceUrl: "https://github.com/gr33k/emuhub-webos" })],
    }, "1.25.56").kind).toBe("unavailable");
    expect(resolveWebOsReleaseState({ schemaVersion: 2, clients: [release()] }, "1.25.56").kind)
      .toBe("invalid");
  });
});

