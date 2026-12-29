import { useState } from "react";
import { RetroCaption } from "./RetroCaption";
import { resolveLaunchBootArt } from "@/lib/launchArt";
import { getSessionLoadingPhrase } from "@/lib/retroPhrases";
import { readWebLoaderArtworkMode, resolveWebLoaderArtwork, WEB_LOADER_THEME_BACKGROUND } from "@/lib/webLoaderArtwork";

const DEFAULT_LOGO = "/retro-paradise-lockup.webp";

export default function EmuHubLoadingScreen({ compact = false }: { compact?: boolean }) {
  const [phrase] = useState(getSessionLoadingPhrase);
  const [bootArt] = useState(() => resolveLaunchBootArt(window.location.pathname));
  const [artworkMode] = useState(readWebLoaderArtworkMode);
  const [artwork] = useState(() => resolveWebLoaderArtwork(window.location.pathname, artworkMode));
  const [logoSource, setLogoSource] = useState(() => bootArt?.source || "");

  const handleLogoError = () => {
    if (bootArt && logoSource !== bootArt.fallbackSource) {
      setLogoSource(bootArt.fallbackSource);
      return;
    }
    setLogoSource("");
  };

  return (
    <main className="relative flex min-h-screen items-center justify-center overflow-hidden bg-[#020611] px-6 text-slate-100" role="status" aria-live="polite">
      <div
        aria-hidden="true"
        data-loading-backdrop
        className="pointer-events-none absolute inset-0"
        style={{
          backgroundImage: `linear-gradient(180deg, rgba(2, 6, 17, .2), rgba(2, 6, 17, .33)), url("${artwork.background}")${artwork.systemBackground ? `, url("${artwork.systemBackground}")` : ""}${artwork.background === WEB_LOADER_THEME_BACKGROUND ? "" : `, url("${WEB_LOADER_THEME_BACKGROUND}")`}`,
          backgroundPosition: "center",
          backgroundRepeat: "no-repeat",
          backgroundSize: "cover",
        }}
      />
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_50%_38%,rgba(2,6,17,0.65),transparent_56%)]" />
      <div className="pointer-events-none absolute left-1/2 top-[38%] h-[18rem] w-[38rem] max-w-[90vw] -translate-x-1/2 rounded-full bg-[radial-gradient(circle,rgba(59,130,246,0.18),rgba(15,23,42,0.02)_58%,transparent_78%)] blur-3xl" />
      <div className="relative flex w-full max-w-2xl flex-col items-center gap-5 text-center">
        <img src={DEFAULT_LOGO} alt="EmuHub" loading="eager" decoding="sync" {...{ fetchpriority: "high" }} className={`h-auto w-full object-contain drop-shadow-[0_0_26px_rgba(37,99,235,0.28)] ${compact ? "max-h-[12rem] max-w-[25rem]" : "max-h-[14rem] max-w-[28rem]"}`} />
        {bootArt && artwork.showGameLogo && logoSource && <img src={logoSource} alt="Selected game wheel logo" onError={handleLogoError} loading="eager" decoding="async" className="h-auto max-h-[11rem] w-full max-w-[23rem] object-contain drop-shadow-[0_0_24px_rgba(37,99,235,0.24)]" />}
        <div className="h-8 w-8 animate-spin rounded-full border-2 border-cyan-300/15 border-t-cyan-300/90" aria-hidden="true" />
        <RetroCaption phrase={phrase} />
      </div>
    </main>
  );
}
