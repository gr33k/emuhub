import { useCallback, useEffect, useRef, useState } from "react";
import { AlertTriangle, CheckCircle2, ExternalLink, Loader2, RefreshCw, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { getClientRuntimeProfile, getWebOsPackagedReleaseVersion } from "@/lib/clientPerformance";
import {
  resolveWebOsReleaseState,
  type ClientReleaseCatalog,
  type WebOsReleaseState,
} from "@/lib/webOsClientRelease";

export const WEBOS_DEVELOPER_INSTALL_GUIDE =
  "https://github.com/gr33k/emuhub-webos/blob/main/source/webos-native/DEVELOPER_MODE_INSTALL.md";

function bytesLabel(bytes: number) {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

function statusCopy(state: WebOsReleaseState | null, failed: boolean) {
  if (failed) return "The server could not check LG TV releases. Your installed app is unchanged.";
  if (!state) return "Checking the EmuHub server without delaying sign-in or gameplay.";
  if (state.kind === "update_available") return `Bundle ${state.release.version} is available for Developer Mode installation.`;
  if (state.kind === "current") return "This LG TV bundle is up to date.";
  if (state.kind === "missing_asset") return "A release exists, but it has no verified LG installer package.";
  if (state.kind === "unconfigured") return "This server has not configured an LG TV release channel.";
  if (state.kind === "unavailable") return "No verified LG TV release is currently available from this server.";
  if (state.kind === "unknown_current") return "The installed bundle version could not be compared safely.";
  return "The server returned release metadata that this client will not trust.";
}

export function WebOsUpdatePanel({ compact = false }: { compact?: boolean }) {
  const webOsClient = getClientRuntimeProfile().family === "webos";
  const currentVersion = getWebOsPackagedReleaseVersion();
  const [state, setState] = useState<WebOsReleaseState | null>(null);
  const [checking, setChecking] = useState(false);
  const [failed, setFailed] = useState(false);
  const checkingRef = useRef(false);

  const check = useCallback(async () => {
    if (!webOsClient || checkingRef.current) return;
    checkingRef.current = true;
    setChecking(true);
    setFailed(false);
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 5000);
    try {
      const response = await fetch("/api/remote/client-releases", {
        cache: "no-store",
        credentials: "same-origin",
        signal: controller.signal,
      });
      if (!response.ok) throw new Error(`Release check failed (${response.status})`);
      const catalog = await response.json() as ClientReleaseCatalog;
      setState(resolveWebOsReleaseState(catalog, currentVersion));
    } catch {
      setState(null);
      setFailed(true);
    } finally {
      window.clearTimeout(timeout);
      checkingRef.current = false;
      setChecking(false);
    }
  }, [currentVersion, webOsClient]);

  useEffect(() => {
    if (!webOsClient) return;
    void check();
    const poll = window.setInterval(() => { void check(); }, 10 * 60 * 1000);
    return () => window.clearInterval(poll);
  }, [check, webOsClient]);

  if (!webOsClient) return null;
  const update = state?.kind === "update_available" ? state : null;
  const updateAvailable = Boolean(update);
  const current = state?.kind === "current";

  return (
    <section
      aria-label="LG TV updates"
      className={compact
        ? "mt-5 border-t border-white/10 pt-4"
        : "rounded-lg border border-white/8 bg-slate-950/30 p-3.5 lg:col-span-2"}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-start gap-2.5">
          <div className={`mt-0.5 grid size-8 shrink-0 place-items-center rounded-md border ${
            updateAvailable
              ? "border-amber-300/25 bg-amber-400/10 text-amber-200"
              : current
                ? "border-emerald-300/25 bg-emerald-400/10 text-emerald-200"
                : "border-blue-300/20 bg-blue-400/10 text-blue-200"
          }`}>
            {checking ? <Loader2 className="h-4 w-4 animate-spin" /> : updateAvailable ? <AlertTriangle className="h-4 w-4" /> : current ? <CheckCircle2 className="h-4 w-4" /> : <ShieldCheck className="h-4 w-4" />}
          </div>
          <div className="min-w-0">
            <h3 className="text-sm font-semibold text-white">LG TV updates</h3>
            <p className="mt-0.5 text-xs leading-5 text-slate-400">{statusCopy(state, failed)}</p>
            <p className="mt-1 text-[11px] text-slate-500">Installed bundle: {currentVersion || "version unavailable"}</p>
          </div>
        </div>
        <Button
          type="button"
          size="icon"
          variant="outline"
          disabled={checking}
          onClick={() => { void check(); }}
          aria-label="Check LG TV updates again"
          title="Check again"
          className="size-8 shrink-0 border-white/12 bg-white/5 text-slate-300 hover:bg-white/10 hover:text-white"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${checking ? "animate-spin" : ""}`} />
        </Button>
      </div>

      {update ? (
        <div className="mt-3 rounded-md border border-amber-300/15 bg-amber-400/5 p-3 text-xs text-amber-50/85">
          <p className="font-medium text-amber-100">{update.asset.name} - {bytesLabel(update.asset.size)}</p>
          <p className="mt-1 break-all font-mono text-[10px] text-amber-100/60">SHA-256 {update.asset.sha256}</p>
          <p className="mt-2 leading-5 text-slate-300">Install from a computer through LG Developer Mode. EmuHub will not replace a running IPK or remove app data.</p>
        </div>
      ) : null}

      <div className="mt-3 flex flex-wrap gap-2">
        {update ? (
          <a
            href={update.release.releaseUrl}
            target="_blank"
            rel="noreferrer"
            className="inline-flex h-8 items-center gap-1.5 rounded-md border border-amber-300/25 bg-amber-400/10 px-3 text-xs font-medium text-amber-100 hover:bg-amber-400/15"
          >
            <ExternalLink className="h-3.5 w-3.5" />View verified release
          </a>
        ) : null}
        <a
          href={WEBOS_DEVELOPER_INSTALL_GUIDE}
          target="_blank"
          rel="noreferrer"
          className="inline-flex h-8 items-center gap-1.5 rounded-md border border-blue-300/20 bg-blue-400/5 px-3 text-xs font-medium text-blue-100 hover:bg-blue-400/10"
        >
          <ExternalLink className="h-3.5 w-3.5" />Developer Mode guide
        </a>
      </div>
    </section>
  );
}

