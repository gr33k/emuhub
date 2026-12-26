import { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Heart, Menu, Power, RefreshCw, Settings2, Trophy, UserRound, X } from 'lucide-react';
import { toast } from 'sonner';
import { useAccount } from '@/lib/account';
import { openDesktopSettings, quitDesktopApp } from '@/lib/desktopNativeBridge';
import { WINDOWS_SYSTEM_MEDIA_REFRESH_EVENT, WINDOWS_SYSTEM_MEDIA_STATUS_EVENT } from '@/lib/windowsSystemMediaCache';
import { AlertDialog, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog';

type RecentAward = { achievementId: number; title: string; gameTitle: string; points: number };

export function WindowsQuickPanel() {
  const navigate = useNavigate();
  const location = useLocation();
  const { accountFetch, user } = useAccount();
  const [open, setOpen] = useState(false);
  const [recent, setRecent] = useState<RecentAward[]>([]);
  const [loading, setLoading] = useState(false);
  const [confirmQuit, setConfirmQuit] = useState(false);
  const [quitting, setQuitting] = useState(false);
  const [mediaStatus, setMediaStatus] = useState('Checks run while the system wheel is idle.');

  useEffect(() => {
    const handleStatus = (event: Event) => {
      const status = (event as CustomEvent<{ status?: string }>).detail?.status;
      if (status) setMediaStatus(status);
    };
    window.addEventListener(WINDOWS_SYSTEM_MEDIA_STATUS_EVENT, handleStatus);
    return () => window.removeEventListener(WINDOWS_SYSTEM_MEDIA_STATUS_EVENT, handleStatus);
  }, []);

  useEffect(() => {
    if (!open || !user) return;
    let cancelled = false;
    setLoading(true);
    void accountFetch('/api/remote/retroachievements/progress')
      .then(async (response) => response.ok ? response.json() : null)
      .then((body) => {
        if (!cancelled) setRecent(Array.isArray(body?.progress?.recent) ? body.progress.recent.slice(0, 3) : []);
      })
      .catch(() => { if (!cancelled) setRecent([]); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [accountFetch, open, user]);

  const go = (path: string) => { setOpen(false); navigate(path); };
  const exitApp = async () => {
    if (quitting) return;
    setQuitting(true);
    try {
      await quitDesktopApp();
    } catch {
      setQuitting(false);
      toast.error('Could not quit EmuHub.');
    }
  };
  return (
    <div className="relative">
      <button type="button" aria-label={open ? 'Close desktop panel' : 'Open desktop panel'} aria-expanded={open}
        title={open ? 'Close menu' : 'Open menu'} onClick={() => setOpen(!open)}
        className="relative z-50 inline-flex h-11 w-11 items-center justify-center rounded-md border border-white/15 bg-black/55 text-white/85 backdrop-blur-sm transition-[background-color,border-color,color] hover:border-blue-300/40 hover:bg-black/75 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-300/70">
        {open ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
      </button>
      {open && <>
        <button type="button" aria-label="Dismiss desktop panel" className="fixed inset-0 z-30 cursor-default bg-black/30" onClick={() => setOpen(false)} />
        <section aria-label="Desktop panel" className="absolute right-0 top-14 z-40 w-[min(340px,calc(100vw-24px))] rounded-lg border border-blue-300/25 bg-[#081427]/95 p-4 text-white shadow-2xl backdrop-blur-xl">
          <div className="mb-4 flex items-center justify-between border-b border-white/10 pb-3">
            <div><p className="text-xs uppercase tracking-[.18em] text-blue-300">EmuHub</p><p className="text-sm font-semibold">{user ? (user.nickname || user.username) : 'Guest arcade'}</p></div>
            <span className="rounded border border-blue-300/20 px-2 py-1 text-[10px] uppercase tracking-wider text-blue-200">Windows</span>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <button type="button" onClick={() => go(user ? '/profile' : '/login')} className="flex items-center gap-2 rounded border border-white/10 bg-white/5 p-3 text-left text-sm hover:bg-white/10"><UserRound className="h-4 w-4 text-blue-300" />{user ? 'Profile' : 'Sign in'}</button>
            <button type="button" onClick={() => go('/favorites')} className="flex items-center gap-2 rounded border border-white/10 bg-white/5 p-3 text-left text-sm hover:bg-white/10"><Heart className="h-4 w-4 text-red-300" />Favorites</button>
            <button type="button" onClick={() => go('/profile?tab=achievements')} className="flex items-center gap-2 rounded border border-white/10 bg-white/5 p-3 text-left text-sm hover:bg-white/10"><Trophy className="h-4 w-4 text-amber-300" />Achievements</button>
            <button type="button" onClick={() => { void openDesktopSettings().catch(() => toast.error('Could not open Desktop Settings.')); setOpen(false); }} className="flex items-center gap-2 rounded border border-white/10 bg-white/5 p-3 text-left text-sm hover:bg-white/10"><Settings2 className="h-4 w-4 text-slate-300" />Settings</button>
          </div>
          <button type="button" onClick={() => {
            setOpen(false);
            if (location.pathname === '/') window.dispatchEvent(new Event(WINDOWS_SYSTEM_MEDIA_REFRESH_EVENT));
            else navigate('/');
            toast.message('Refreshing system media in the background');
          }} className="mt-3 flex w-full items-center gap-2 rounded border border-white/10 bg-white/5 p-3 text-left text-sm hover:bg-white/10">
            <RefreshCw className="h-4 w-4 text-blue-300" />Refresh system media
          </button>
          <p className="mt-1 text-xs text-white/50">{mediaStatus}</p>
          <button type="button" onClick={() => setConfirmQuit(true)} className="mt-3 flex w-full items-center gap-2 rounded border border-red-300/20 bg-red-400/5 p-3 text-left text-sm text-red-100 hover:bg-red-400/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-red-300">
            <Power className="h-4 w-4 text-red-300" />Quit EmuHub
          </button>
          {user && <div className="mt-4 border-t border-white/10 pt-3">
            <p className="mb-2 text-[11px] uppercase tracking-[.15em] text-white/50">Recent achievements</p>
            {loading ? <p className="text-xs text-white/50">Loading…</p> : recent.length ? recent.map((award) => <div key={award.achievementId} className="mb-2 flex justify-between gap-2 text-xs"><span className="min-w-0 truncate">{award.title}<span className="block truncate text-white/45">{award.gameTitle}</span></span><span className="shrink-0 text-amber-300">{award.points} pts</span></div>) : <p className="text-xs text-white/50">No recent awards to show.</p>}
          </div>}
        </section>
      </>}
      <AlertDialog open={confirmQuit} onOpenChange={(nextOpen) => { if (!quitting) setConfirmQuit(nextOpen); }}>
        <AlertDialogContent className="w-[min(420px,calc(100vw-32px))] rounded-lg border-blue-300/25 bg-[#081427] text-white shadow-2xl">
          <AlertDialogHeader>
            <AlertDialogTitle>Quit EmuHub?</AlertDialogTitle>
            <AlertDialogDescription className="text-slate-300">Close the desktop app and return to Windows.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className="gap-2 sm:space-x-0">
            <AlertDialogCancel disabled={quitting} className="mt-0 border-white/20 bg-white/5 text-white hover:bg-white/10 hover:text-white">No, stay here</AlertDialogCancel>
            <button type="button" disabled={quitting} onClick={() => { void exitApp(); }} className="inline-flex h-10 items-center justify-center rounded-md border border-red-300/35 bg-red-500/15 px-4 text-sm font-medium text-red-100 hover:bg-red-500/25 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-300 disabled:opacity-50">
              {quitting ? 'Quitting…' : 'Yes, quit'}
            </button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
