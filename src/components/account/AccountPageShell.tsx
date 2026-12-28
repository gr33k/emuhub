import { ArrowLeft } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { ReactNode } from "react";

export function AccountPageShell({
  children,
  contentClassName,
}: {
  children: ReactNode;
  contentClassName?: string;
}) {
  const navigate = useNavigate();
  return (
    <main className="portal-theme portal-shell fixed inset-0 overflow-y-auto overscroll-y-contain text-slate-100" data-portal-theme="emuhub">
      <header className="portal-header sticky top-0 z-30 border-b border-white/8 px-5 py-3 shadow-[0_12px_40px_rgba(0,0,0,0.24)] backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-2 sm:px-2 lg:px-5">
          <img src="/retro-paradise-lockup.webp" alt="EmuHub Retro Paradise" width="2030" height="775" className="h-auto w-36 object-contain sm:w-44" />
          <Button type="button" onClick={() => navigate("/")} aria-label="Back to library"
            className="gap-2 border border-slate-700 bg-[#14243c] px-3 text-slate-100 hover:bg-[#203956]">
            <ArrowLeft className="size-4" />
            <span><span className="hidden sm:inline">Back to </span>Library</span>
          </Button>
        </div>
      </header>
      <div className={cn("mx-auto max-w-6xl px-5 py-8 sm:px-7 lg:px-10", contentClassName)}>{children}</div>
    </main>
  );
}
