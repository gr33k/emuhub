import { ArrowLeft } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { AccountButton } from "@/components/account/AccountButton";
import { cn } from "@/lib/utils";
import type { PortalThemeId } from "@/lib/portalTheme";
import type { ReactNode } from "react";

export function AccountPageShell({
  children,
  contentClassName,
  theme = "emuhub",
}: {
  children: ReactNode;
  contentClassName?: string;
  theme?: PortalThemeId;
}) {
  const navigate = useNavigate();
  return (
    <main className="portal-theme portal-shell fixed inset-0 overflow-y-auto overscroll-y-contain text-slate-100" data-portal-theme={theme}>
      <header className="portal-header sticky top-0 z-30 border-b border-white/8 px-5 py-3 shadow-[0_12px_40px_rgba(0,0,0,0.24)] backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <Button
              type="button"
              size="icon"
              variant="ghost"
              onClick={() => navigate("/")}
              className="text-slate-400 hover:bg-white/5 hover:text-white"
              aria-label="Back to library"
            >
              <ArrowLeft className="h-5 w-5" />
            </Button>
            <img src="/retro-paradise-lockup.webp" alt="EmuHub Retro Paradise" width="2030" height="775" className="h-auto w-36 object-contain sm:w-44" />
          </div>
          <AccountButton />
        </div>
      </header>
      <div className={cn("mx-auto max-w-6xl px-5 py-8 sm:px-7 lg:px-10", contentClassName)}>{children}</div>
    </main>
  );
}
