import { useEffect, useState, useRef } from 'react';
import { Outlet, Link, useLocation } from 'react-router-dom';
import {
  Sidebar,
  SidebarContent,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarProvider,
  SidebarTrigger,
  useSidebar,
} from '@/components/ui/sidebar';
import { NavLink } from '@/components/NavLink';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { API_BASE } from '@/config/api';
import { HardDrive, Download, Palette, Settings, Home, ExternalLink, FileJson, Shield, ShieldCheck, FolderOpen, FileText, Loader2, LogOut, Wand2, Users, MonitorDown } from 'lucide-react';
import { AdminAuthProvider } from '@/lib/admin-auth';
import { useAdminAuth } from '@/lib/admin-auth-context';

const EMUHUB_LOGO_URL = '/retro-paradise-lockup.webp';

function safeHttpUrl(value?: string) {
  if (!value) return '';
  try {
    const parsed = new URL(value, window.location.origin);
    return ['http:', 'https:'].includes(parsed.protocol) ? parsed.toString() : '';
  } catch {
    return '';
  }
}

const navGroups = [
  {
    label: 'Operations',
    items: [
      { title: 'Dashboard', url: '/', icon: Home },
      { title: 'Access', url: '/access', icon: ShieldCheck },
      { title: 'Users', url: '/settings?tab=users', icon: Users },
      { title: 'Clients', url: '/clients', icon: MonitorDown },
      { title: 'Logs', url: '/logs', icon: FileText },
    ],
  },
  {
    label: 'Library',
    items: [
      { title: 'ROM Scanner', url: '/roms', icon: HardDrive },
      { title: 'Library Manager', url: '/library', icon: FolderOpen },
      { title: 'Media Scraper', url: '/scraper', icon: Download },
    ],
  },
  {
    label: 'Experience',
    items: [
      { title: 'Themes', url: '/themes', icon: Palette },
      { title: 'Configs', url: '/configs', icon: FileJson },
      { title: 'Cheats', url: '/cheats', icon: Wand2 },
    ],
  },
  {
    label: 'System',
    items: [
      { title: 'BIOS', url: '/bios', icon: Shield },
      { title: 'Settings', url: '/settings', icon: Settings },
    ],
  },
] as const;

const adminPagePreloaders: Record<string, () => Promise<unknown>> = {
  '/': () => import('@/pages/admin/AdminDashboard'),
  '/access': () => import('@/pages/admin/AdminAccess'),
  '/clients': () => import('@/pages/admin/AdminClients'),
  '/logs': () => import('@/pages/admin/LogViewer'),
  '/roms': () => import('@/pages/admin/RomScanner'),
  '/library': () => import('@/pages/admin/LibraryManager'),
  '/scraper': () => import('@/pages/admin/MediaScraper'),
  '/themes': () => import('@/pages/admin/ThemeManager'),
  '/configs': () => import('@/pages/admin/ConfigManager'),
  '/cheats': () => import('@/pages/admin/CheatManager'),
  '/bios': () => import('@/pages/admin/BiosManager'),
  '/settings': () => import('@/pages/admin/AdminSettings'),
};
const preloadedAdminPages = new Set<string>();

function preloadAdminPage(url: string) {
  const pathname = url.split('?')[0];
  if (preloadedAdminPages.has(pathname)) return;
  const preload = adminPagePreloaders[pathname];
  if (!preload) return;
  preloadedAdminPages.add(pathname);
  void preload().catch(() => preloadedAdminPages.delete(pathname));
}

function AdminSidebar() {
  const { state } = useSidebar();
  const location = useLocation();
  const collapsed = state === 'collapsed';
  const usersSelected = location.pathname === '/settings' && new URLSearchParams(location.search).get('tab') === 'users';
  const [savedFrontendUrl, setSavedFrontendUrl] = useState('');
  const runtime = (window as Window & {
    __EMUHUB_RUNTIME__?: {
      frontendUrl?: string;
      frontendPort?: string;
    };
  }).__EMUHUB_RUNTIME__;

  useEffect(() => {
    let cancelled = false;
    fetch(`${API_BASE}/api/admin/settings`, { cache: 'no-store', credentials: 'same-origin' })
      .then(response => response.ok ? response.json() : null)
      .then(settings => {
        if (!cancelled) setSavedFrontendUrl(safeHttpUrl(settings?.frontendLinkUrl));
      })
      .catch(() => {});
    return () => { cancelled = true; };
  }, []);

  const fallbackFrontendUrl = `${window.location.protocol}//${window.location.hostname}${runtime?.frontendPort ? `:${runtime.frontendPort}` : ''}`;
  const frontendHref = savedFrontendUrl || safeHttpUrl(runtime?.frontendUrl) || fallbackFrontendUrl;

  return (
    <Sidebar collapsible="icon" className="border-r border-border">
      <SidebarContent>
        <SidebarGroup className="pb-1">
          <SidebarGroupLabel className="h-auto px-0 py-1 group-data-[collapsible=icon]:hidden">
            {!collapsed && (
              <div className="flex min-h-[72px] w-full items-center justify-center px-2 py-3">
                <img
                  src={EMUHUB_LOGO_URL}
                  alt="EmuHub"
                  className="h-auto w-full max-w-[220px] object-contain drop-shadow-[0_0_18px_rgba(37,99,235,0.18)]"
                />
              </div>
            )}
          </SidebarGroupLabel>
        </SidebarGroup>

        {navGroups.map((group) => (
          <SidebarGroup key={group.label} className="py-1.5">
            <SidebarGroupLabel className="px-2 text-[10px] font-semibold uppercase tracking-[0.16em] text-muted-foreground/75 group-data-[collapsible=icon]:hidden">
              {group.label}
            </SidebarGroupLabel>
            <SidebarGroupContent>
              <SidebarMenu>
                {group.items.map((item) => (
                  <SidebarMenuItem key={item.title}>
                    <SidebarMenuButton asChild>
                      <NavLink
                        to={item.url}
                        end={item.url === '/'}
                        onPointerEnter={() => preloadAdminPage(item.url)}
                        onFocus={() => preloadAdminPage(item.url)}
                        className="hover:bg-muted/50"
                        activeClassName={item.title === 'Users'
                          ? usersSelected ? 'bg-muted text-primary font-medium' : ''
                          : item.title === 'Settings' && usersSelected ? '' : 'bg-muted text-primary font-medium'}
                      >
                        <item.icon className="mr-2 h-4 w-4 shrink-0" />
                        {!collapsed && <span>{item.title}</span>}
                      </NavLink>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                ))}
              </SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>
        ))}

        <SidebarGroup>
          <SidebarGroupContent>
            <SidebarMenu>
              <SidebarMenuItem>
                <SidebarMenuButton asChild>
                  <a
                    href={frontendHref}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center rounded-md px-2 py-1.5 text-muted-foreground hover:bg-muted/50"
                  >
                    <ExternalLink className="mr-2 h-4 w-4 shrink-0" />
                    {!collapsed && <span>Go to Frontend</span>}
                  </a>
                </SidebarMenuButton>
              </SidebarMenuItem>
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
      </SidebarContent>
    </Sidebar>
  );
}

function ConfigCheckBanner() {
  const [active, setActive] = useState(false);
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    const check = () => {
      fetch(`${API_BASE}/api/admin/config-check-active`)
        .then(r => r.json())
        .then(data => setActive(data.active && data.status === 'running'))
        .catch(() => {});
    };
    check();
    intervalRef.current = setInterval(check, 8000);
    return () => { if (intervalRef.current) clearInterval(intervalRef.current); };
  }, []);

  if (!active) return null;
  return (
    <div className="bg-primary/10 border-b border-primary/20 px-4 py-1.5 flex items-center gap-2 text-xs text-primary shrink-0">
      <Loader2 className="w-3.5 h-3.5 animate-spin" />
      <span>Configuration check in progress…</span>
      <Link to="/" className="underline hover:text-primary/80 ml-1">View progress</Link>
    </div>
  );
}

function AdminLayoutContent() {
  const { state } = useSidebar();
  const { user, signOut } = useAdminAuth();
  const collapsed = state === 'collapsed';
  const accountLabel = user.nickname || user.username;
  const accountInitials = accountLabel
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0])
    .join('')
    .toUpperCase() || 'A';

  return (
    <div className="h-screen flex w-full bg-background overflow-hidden">
      <AdminSidebar />
      <div className="flex-1 flex flex-col min-w-0 overflow-x-hidden">
        <header className="h-14 flex items-center border-b border-border px-4 shrink-0">
          <SidebarTrigger className="mr-4" />
          <div className="flex items-center gap-3">
            {collapsed && (
              <img
                src={EMUHUB_LOGO_URL}
                alt="EmuHub"
                className="h-8 w-auto object-contain drop-shadow-[0_0_18px_rgba(37,99,235,0.2)]"
              />
            )}
            <span className="text-sm font-medium text-slate-200">Management Console</span>
          </div>
          <div className="ml-auto flex items-center gap-2">
            <div className="hidden h-9 items-center gap-2 rounded-md border border-border/90 bg-muted/25 py-1 pl-1 pr-3 shadow-[inset_0_1px_0_rgba(255,255,255,0.025)] sm:flex">
              <Avatar className="h-7 w-7 rounded-md border border-cyan-300/20 bg-slate-950">
                <AvatarImage src={user.avatarUrl} alt={`${accountLabel} avatar`} className="object-cover" />
                <AvatarFallback className="rounded-md bg-[linear-gradient(145deg,rgba(14,116,144,0.28),rgba(30,64,175,0.22))] text-[10px] font-bold tracking-[0.08em] text-cyan-100">
                  {accountInitials}
                </AvatarFallback>
              </Avatar>
              <div className="leading-tight">
                <p className="max-w-36 truncate text-xs font-medium text-slate-200">{accountLabel}</p>
                <p className="text-[10px] text-muted-foreground">Administrator</p>
              </div>
            </div>
            <button type="button" onClick={() => void signOut()} className="inline-flex h-8 items-center gap-2 rounded-md border border-border px-2.5 text-xs text-muted-foreground transition hover:border-red-400/25 hover:bg-red-500/8 hover:text-red-200" title="Sign out of EmuHub management">
              <LogOut className="h-3.5 w-3.5" />
              <span className="hidden md:inline">Sign out</span>
            </button>
          </div>
        </header>
        <ConfigCheckBanner />
        <main className="flex-1 p-6 overflow-y-auto">
          <Outlet />
        </main>
      </div>
    </div>
  );
}

function AdminLayoutShell() {
  return (
    <AdminAuthProvider>
      <SidebarProvider>
        <AdminLayoutContent />
      </SidebarProvider>
    </AdminAuthProvider>
  );
}

export { AdminLayoutShell as default };
