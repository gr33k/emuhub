export type ClientReleaseStatus = "available" | "unavailable" | "missing_asset" | "unconfigured";

export interface ClientReleaseAsset {
  name: string;
  url: string;
  size: number;
  sha256: string;
}

export interface ClientReleaseEntry {
  id: string;
  name: string;
  install: string;
  sourceUrl?: string | null;
  status: ClientReleaseStatus;
  version?: string;
  publishedAt?: string;
  releaseUrl?: string;
  asset?: ClientReleaseAsset;
}

export interface ClientReleaseCatalog {
  schemaVersion: number;
  checkedAt?: string;
  clients?: ClientReleaseEntry[];
}

export type WebOsReleaseState =
  | { kind: "update_available"; release: ClientReleaseEntry; asset: ClientReleaseAsset }
  | { kind: "current"; release: ClientReleaseEntry; asset: ClientReleaseAsset }
  | { kind: "unavailable" | "missing_asset" | "unconfigured" | "invalid" | "unknown_current"; release?: ClientReleaseEntry };

const WEBOS_REPOSITORY_PATH = "/gr33k/emuhub-webos/";

function versionParts(value: unknown): number[] | null {
  const matches = String(value || "").match(/\d+/g);
  if (!matches?.length) return null;
  return matches.slice(0, 4).map((part) => Number.parseInt(part, 10));
}

export function compareClientReleaseVersions(left: unknown, right: unknown): number | null {
  const leftParts = versionParts(left);
  const rightParts = versionParts(right);
  if (!leftParts || !rightParts) return null;
  const length = Math.max(leftParts.length, rightParts.length);
  for (let index = 0; index < length; index += 1) {
    const delta = (leftParts[index] || 0) - (rightParts[index] || 0);
    if (delta !== 0) return delta > 0 ? 1 : -1;
  }
  return 0;
}

function trustedGitHubUrl(rawValue: unknown, kind: "asset" | "release"): URL | null {
  try {
    const parsed = new URL(String(rawValue || ""));
    if (
      parsed.protocol !== "https:"
      || parsed.hostname !== "github.com"
      || parsed.username
      || parsed.password
      || parsed.port
      || parsed.search
      || parsed.hash
      || !parsed.pathname.startsWith(WEBOS_REPOSITORY_PATH)
    ) return null;
    const requiredPath = kind === "asset" ? "/releases/download/" : "/releases/tag/";
    return parsed.pathname.includes(requiredPath) ? parsed : null;
  } catch {
    return null;
  }
}

export function verifiedWebOsReleaseAsset(release: ClientReleaseEntry): ClientReleaseAsset | null {
  const asset = release.asset;
  if (release.id !== "webos" || release.status !== "available" || !asset) return null;
  if (!/\.ipk$/i.test(String(asset.name || ""))) return null;
  if (!Number.isSafeInteger(asset.size) || asset.size <= 0) return null;
  if (!/^[a-f0-9]{64}$/i.test(String(asset.sha256 || ""))) return null;
  const assetUrl = trustedGitHubUrl(asset.url, "asset");
  const releaseUrl = trustedGitHubUrl(release.releaseUrl, "release");
  if (!assetUrl || !releaseUrl) return null;
  if (decodeURIComponent(assetUrl.pathname.split("/").at(-1) || "") !== asset.name) return null;
  return { ...asset, sha256: asset.sha256.toLowerCase() };
}

export function resolveWebOsReleaseState(
  catalog: ClientReleaseCatalog,
  currentVersion: string,
): WebOsReleaseState {
  if (catalog?.schemaVersion !== 1 || !Array.isArray(catalog.clients)) return { kind: "invalid" };
  const release = catalog.clients.find((client) => client?.id === "webos");
  if (!release) return { kind: "invalid" };
  if (release.status !== "available") return { kind: release.status, release };
  const asset = verifiedWebOsReleaseAsset(release);
  if (!asset || !release.version) return { kind: "invalid", release };
  const comparison = compareClientReleaseVersions(release.version, currentVersion);
  if (comparison === null) return { kind: "unknown_current", release };
  return comparison > 0
    ? { kind: "update_available", release, asset }
    : { kind: "current", release, asset };
}

