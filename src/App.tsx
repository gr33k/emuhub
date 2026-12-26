import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Component, lazy, Suspense, useEffect, type ErrorInfo, type ReactNode } from "react";
import { BrowserRouter, Route, Routes } from "react-router-dom";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import { RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { AccountProvider, RequireAccount } from "@/lib/account";
import EmuHubLoadingScreen from "@/components/EmuHubLoadingScreen";
import { getClientRuntimeProfile } from "@/lib/clientPerformance";
import { toggleDesktopFullscreen } from "@/lib/desktopNativeBridge";

function lazyWithRetry<T extends { default: React.ComponentType<unknown> }>(importer: () => Promise<T>, key: string) {
  return lazy(async () => {
    try {
      const module = await importer();
      sessionStorage.removeItem(`emuhub-lazy-retry:${key}`);
      return module;
    } catch (error) {
      const retryKey = `emuhub-lazy-retry:${key}`;
      if (!sessionStorage.getItem(retryKey)) {
        sessionStorage.setItem(retryKey, "1");
        window.location.reload();
        await new Promise(() => {});
      }
      throw error;
    }
  });
}

class AppErrorBoundary extends Component<{ children: ReactNode }, { hasError: boolean }> {
  constructor(props: { children: ReactNode }) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  componentDidCatch(_error: Error, _info: ErrorInfo) {}

  render() {
    if (this.state.hasError) {
      const pageLabel = runtimeMode === "management" ? "Management page" : "Page";
      return (
        <div className="min-h-screen bg-background text-foreground flex items-center justify-center p-6">
          <div className="max-w-md w-full rounded-lg border border-border bg-card p-6 space-y-4 text-center">
            <div className="space-y-2">
              <h1 className="text-lg font-semibold">{pageLabel} failed to load</h1>
              <p className="text-sm text-muted-foreground">
                We hit a stale or failed page chunk. This most often happens during a live deploy, and reload usually clears it immediately.
              </p>
            </div>
            <Button onClick={() => window.location.reload()} className="mx-auto">
              <RefreshCw className="w-4 h-4 mr-2" />
              Reload
            </Button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

function AppLoadingFallback() {
  if (runtimeMode === "management") {
    return null;
  }

  return <EmuHubLoadingScreen compact={window.location.pathname.startsWith("/play/")} />;
}

function AdminSectionLoadingFallback() {
  return (
    <div role="status" aria-live="polite" className="flex min-h-[18rem] items-center justify-center px-6">
      <div className="flex items-center gap-2.5 text-xs text-slate-400">
        <div className="h-4 w-4 animate-spin rounded-full border-2 border-slate-500/25 border-t-cyan-300" />
        Loading section...
      </div>
    </div>
  );
}

function adminSection(page: ReactNode) {
  return <Suspense fallback={<AdminSectionLoadingFallback />}>{page}</Suspense>;
}

const EmulatorPlayer = lazyWithRetry(() => import("./pages/EmulatorPlayer"), "EmulatorPlayer");
const SystemWheel = lazyWithRetry(() => import("./pages/SystemWheel"), "SystemWheel");
const GameWheel = lazyWithRetry(() => import("./pages/GameWheel"), "GameWheel");
const SearchWheel = lazyWithRetry(() => import("./pages/SearchWheel"), "SearchWheel");
const Login = lazyWithRetry(() => import("./pages/Login"), "Login");
const Help = lazyWithRetry(() => import("./pages/Help"), "Help");
const Profile = lazyWithRetry(() => import("./pages/Profile"), "Profile");
const Favorites = lazyWithRetry(() => import("./pages/Favorites"), "Favorites");
const Netplay = lazyWithRetry(() => import("./pages/Netplay"), "Netplay");
const AdminLayout = lazyWithRetry(() => import("./components/AdminLayout"), "AdminLayout");
const AdminDashboard = lazyWithRetry(() => import("./pages/admin/AdminDashboard"), "AdminDashboard");
const CheatManager = lazyWithRetry(() => import("./pages/admin/CheatManager"), "CheatManager");
const RomScanner = lazyWithRetry(() => import("./pages/admin/RomScanner"), "RomScanner");
const MediaScraper = lazyWithRetry(() => import("./pages/admin/MediaScraper"), "MediaScraper");
const LibraryManager = lazyWithRetry(() => import("./pages/admin/LibraryManager"), "LibraryManager");
const ThemeManager = lazyWithRetry(() => import("./pages/admin/ThemeManager"), "ThemeManager");
const AdminSettings = lazyWithRetry(() => import("./pages/admin/AdminSettings"), "AdminSettings");
const ConfigManager = lazyWithRetry(() => import("./pages/admin/ConfigManager"), "ConfigManager");
const BiosManager = lazyWithRetry(() => import("./pages/admin/BiosManager"), "BiosManager");
const AdminAccess = lazyWithRetry(() => import("./pages/admin/AdminAccess"), "AdminAccess");
const AdminClients = lazyWithRetry(() => import("./pages/admin/AdminClients"), "AdminClients");
const LogViewer = lazyWithRetry(() => import("./pages/admin/LogViewer"), "LogViewer");
const NotFound = lazyWithRetry(() => import("./pages/NotFound"), "NotFound");

const runtimeMode = (() => {
  if (import.meta.env.DEV && new URLSearchParams(window.location.search).get("__mode") === "management") {
    return "management" as const;
  }
  const runtime = (window as Window & {
    __EMUHUB_RUNTIME__?: {
      mode?: 'frontend' | 'management';
    };
  }).__EMUHUB_RUNTIME__;

  if (runtime?.mode) return runtime.mode;

  const metaMode = document.querySelector('meta[name="emuhub-runtime-mode"]')?.getAttribute('content');
  return metaMode === 'management' ? 'management' : 'frontend';
})();

const queryClient = new QueryClient();

function DesktopFullscreenShortcut() {
  useEffect(() => {
    if (getClientRuntimeProfile().family !== 'desktop-windows') return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (!event.ctrlKey || !event.altKey || event.shiftKey || event.code !== 'KeyF' || event.repeat) return;
      event.preventDefault();
      event.stopPropagation();
      void toggleDesktopFullscreen().catch(() => toast.error('Could not change desktop fullscreen.'));
    };
    document.addEventListener('keydown', onKeyDown, true);
    return () => document.removeEventListener('keydown', onKeyDown, true);
  }, []);
  return null;
}

function RuntimeAccountBoundary({ children }: { children: ReactNode }) {
  return runtimeMode === "frontend" ? <AccountProvider>{children}</AccountProvider> : children;
}

const App = () => (
  <QueryClientProvider client={queryClient}>
    <TooltipProvider>
      <Toaster />
      <Sonner />
      <BrowserRouter>
        <DesktopFullscreenShortcut />
        <RuntimeAccountBoundary>
          <AppErrorBoundary>
            <Suspense fallback={<AppLoadingFallback />}>
              <Routes>
              {runtimeMode === 'management' ? (
                <Route path="/" element={<AdminLayout />}>
                  <Route index element={adminSection(<AdminDashboard />)} />
                  <Route path="cheats" element={adminSection(<CheatManager />)} />
                  <Route path="roms" element={adminSection(<RomScanner />)} />
                  <Route path="scraper" element={adminSection(<MediaScraper />)} />
                  <Route path="library" element={adminSection(<LibraryManager />)} />
                  <Route path="themes" element={adminSection(<ThemeManager />)} />
                  <Route path="configs" element={adminSection(<ConfigManager />)} />
                  <Route path="bios" element={adminSection(<BiosManager />)} />
                  <Route path="access" element={adminSection(<AdminAccess />)} />
                  <Route path="clients" element={adminSection(<AdminClients />)} />
                  <Route path="logs" element={adminSection(<LogViewer />)} />
                  <Route path="settings" element={adminSection(<AdminSettings />)} />
                </Route>
              ) : (
                <>
                  <Route path="/login" element={<Login />} />
                  <Route path="/help" element={<Help />} />
                  <Route path="/" element={<RequireAccount><SystemWheel /></RequireAccount>} />
                  <Route path="/system/:systemId" element={<RequireAccount><GameWheel /></RequireAccount>} />
                  <Route path="/search" element={<RequireAccount><SearchWheel /></RequireAccount>} />
                  <Route path="/favorites" element={<RequireAccount><Favorites /></RequireAccount>} />
                  <Route path="/netplay" element={<RequireAccount><Netplay /></RequireAccount>} />
                  <Route path="/profile" element={<RequireAccount><Profile /></RequireAccount>} />
                  <Route path="/play/:systemId/:gameId" element={<RequireAccount forPlay><EmulatorPlayer /></RequireAccount>} />
                </>
              )}

              <Route path="*" element={<NotFound />} />
              </Routes>
            </Suspense>
          </AppErrorBoundary>
        </RuntimeAccountBoundary>
      </BrowserRouter>
    </TooltipProvider>
  </QueryClientProvider>
);

export default App;
