import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import "@/test/setup";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { WebOsUpdatePanel } from "./WebOsUpdatePanel";

vi.mock("@/lib/clientPerformance", () => ({
  getClientRuntimeProfile: () => ({ family: "webos", performance: "webos-tv" }),
  getWebOsPackagedReleaseVersion: () => "1.25.56",
}));

function response(client: Record<string, unknown>) {
  return Promise.resolve(new Response(JSON.stringify({ schemaVersion: 1, clients: [client] }), {
    status: 200,
    headers: { "Content-Type": "application/json" },
  }));
}

const available = {
  id: "webos",
  name: "LG webOS",
  install: "package",
  status: "available",
  version: "lg-webos-native-v1.25.57",
  releaseUrl: "https://github.com/gr33k/emuhub-webos/releases/tag/lg-webos-native-v1.25.57",
  asset: {
    name: "EmuHub-webOS-v1.25.57.ipk",
    url: "https://github.com/gr33k/emuhub-webos/releases/download/lg-webos-native-v1.25.57/EmuHub-webOS-v1.25.57.ipk",
    size: 1048576,
    sha256: "a".repeat(64),
  },
};

beforeEach(() => vi.stubGlobal("fetch", vi.fn(() => response(available))));
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

describe("LG TV update panel", () => {
  it("checks asynchronously and offers only the manual Developer Mode route", async () => {
    render(<WebOsUpdatePanel />);
    expect(screen.getByText("Installed bundle: 1.25.56")).toBeInTheDocument();
    expect(await screen.findByText("Bundle lg-webos-native-v1.25.57 is available for Developer Mode installation.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "View verified release" })).toHaveAttribute("href", available.releaseUrl);
    expect(screen.getByRole("link", { name: "Developer Mode guide" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /install/i })).not.toBeInTheDocument();
  });

  it("shows a clear unavailable state and can check again", async () => {
    const fetchMock = vi.mocked(fetch);
    fetchMock.mockImplementation(() => response({
      id: "webos",
      name: "LG webOS",
      install: "package",
      status: "unavailable",
      sourceUrl: "https://github.com/gr33k/emuhub-webos/releases",
    }));
    render(<WebOsUpdatePanel compact />);
    expect(await screen.findByText("No verified LG TV release is currently available from this server.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Check LG TV updates again" }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    expect(screen.queryByRole("link", { name: "View verified release" })).not.toBeInTheDocument();
  });

  it("rejects an available response with a bad digest", async () => {
    vi.mocked(fetch).mockImplementation(() => response({
      ...available,
      asset: { ...available.asset, sha256: "bad" },
    }));
    render(<WebOsUpdatePanel />);
    expect(await screen.findByText("The server returned release metadata that this client will not trust.")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "View verified release" })).not.toBeInTheDocument();
  });
});

