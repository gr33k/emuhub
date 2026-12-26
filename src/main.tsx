import { createRoot } from "react-dom/client";
import App from "./App.tsx";
import "./index.css";
import { applyClientPerformanceDocumentProfile } from "./lib/clientPerformance";
import { installLgWebOsGamepadNormalization } from "./lib/lgWebOsGamepad";
import { installWebOsWakeLock } from "./lib/webosWakeLock";
import { claimBrowserEntry } from "./lib/browserEntry";

function isIgnorableExtensionBridgeMessage(message: unknown): boolean {
  const text = String(message || "").trim();
  if (!text) return false;
  return /Could not establish connection\. Receiving end does not exist\./i.test(text);
}

function installExtensionNoiseGuard() {
  window.addEventListener("error", (event) => {
    const message = String(event?.message || event?.error?.message || "").trim();
    if (!isIgnorableExtensionBridgeMessage(message)) return;
    event.preventDefault();
    event.stopImmediatePropagation();
  }, true);

  window.addEventListener("unhandledrejection", (event) => {
    const reason = event?.reason;
    const message = String(reason?.message || reason || "").trim();
    if (!isIgnorableExtensionBridgeMessage(message)) return;
    event.preventDefault();
    event.stopImmediatePropagation();
  }, true);
}

installExtensionNoiseGuard();
applyClientPerformanceDocumentProfile();
installLgWebOsGamepadNormalization();
installWebOsWakeLock();

// EmuHub owns the browser chrome icon; do not let old settings state swap it.
const fav = document.getElementById('emuhub-favicon') as HTMLLinkElement | null;
if (fav) {
  fav.href = '/favicon.png';
  fav.type = 'image/png';
}

const appRoot = claimBrowserEntry(document, import.meta.url);
if (appRoot) createRoot(appRoot).render(<App />);
