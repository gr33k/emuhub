import { useState, useRef, useEffect, useMemo, useCallback } from 'react';
import { useSearchParams } from 'react-router-dom';
import { AchievementPopups, type PopupStyle } from '@/components/AchievementPopups';
import { Button } from '@/components/ui/button';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Badge } from '@/components/ui/badge';
import { Progress } from '@/components/ui/progress';
import {
  Settings as SettingsIcon, Save, RotateCcw, Download, Upload,
  Eye, EyeOff, KeyRound, Cpu, Search, Loader2,
  Monitor, Wrench, Gamepad2, Volume2, Check, AlertCircle, Filter,
  FileCode, Copy, CheckCheck, Globe, Shield, ShieldAlert, RefreshCw, Users, Trash2, Activity, Cloud, History, Trophy
} from 'lucide-react';
import { toast } from '@/hooks/use-toast';
import { API_BASE, clearFrontendRuntimeCaches, publishThemeMediaRevision } from '@/config/api';
import { getAllSystems, isBetaCore, SYSTEMS } from '@/config/systems';
import { clearMediaCache } from '@/lib/mediaCache';
import { clearArtLayerFailureCache } from '@/components/ArtLayers';
import DisplaySettings from '@/components/DisplaySettings';
import AdminUserManager from '@/components/admin/AdminUserManager';
import HouseholdPairing from '@/components/admin/HouseholdPairing';
import IgdbCredentialsSection from '@/pages/admin/IgdbCredentialsSection';
import SteamGridCredentialsSection from '@/pages/admin/SteamGridCredentialsSection';
import {
  retroAchievementsSupportLabel,
  type RetroAchievementsSupportMatrix,
} from '@/lib/retroachievementsSupport';

const NGINX_PROXY_CONFIG = `# Preserve EmuHub's cross-origin isolation headers
proxy_pass_header Cross-Origin-Embedder-Policy;
proxy_pass_header Cross-Origin-Opener-Policy;
proxy_pass_header Cross-Origin-Resource-Policy;

# Required for live progress streams
proxy_buffering off;
proxy_cache off;

# WebSocket support
proxy_http_version 1.1;
proxy_set_header Upgrade $http_upgrade;
proxy_set_header Connection "upgrade";

# Forward the real client and original request
proxy_set_header X-Real-IP $remote_addr;
proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
proxy_set_header X-Forwarded-Proto $scheme;
proxy_set_header X-Forwarded-Host $host;
proxy_set_header Host $host;`;

const CADDY_PROXY_CONFIG = `emuhub.example.com {
  reverse_proxy emuhub-frontend:80

  # Caddy obtains and renews the public TLS certificate automatically.
  header {
    Cross-Origin-Embedder-Policy "require-corp"
    Cross-Origin-Opener-Policy "same-origin"
    Cross-Origin-Resource-Policy "cross-origin"
  }
}`;

const TRAEFIK_PROXY_CONFIG = `labels:
  - "traefik.enable=true"
  - "traefik.http.routers.emuhub.rule=Host(\`emuhub.example.com\`)"
  - "traefik.http.routers.emuhub.entrypoints=websecure"
  - "traefik.http.routers.emuhub.tls.certresolver=letsencrypt"
  - "traefik.http.services.emuhub.loadbalancer.server.port=80"
  - "traefik.http.middlewares.emuhub-isolation.headers.customresponseheaders.Cross-Origin-Embedder-Policy=require-corp"
  - "traefik.http.middlewares.emuhub-isolation.headers.customresponseheaders.Cross-Origin-Opener-Policy=same-origin"
  - "traefik.http.routers.emuhub.middlewares=emuhub-isolation"`;

async function writeClipboardText(value: string) {
  try {
    await navigator.clipboard.writeText(value);
  } catch {
    const textarea = document.createElement('textarea');
    textarea.value = value;
    textarea.style.position = 'fixed';
    textarea.style.left = '-9999px';
    document.body.appendChild(textarea);
    textarea.select();
    document.execCommand('copy');
    document.body.removeChild(textarea);
  }
}

interface AppSettings {
  defaultArtSource: 'screenscraper' | 'local';
  coreChannel: 'stable' | 'latest' | 'nightly';
  useThreadedCoresByDefault: boolean;
  enableTouch: boolean;
  touchpadStyle: 'simple' | 'modern' | 'n64' | 'system-artwork';
  retroArchEnabled: boolean;
  emulatorDebug: boolean;
  autoFullscreen: boolean;
  enableExtraCores: boolean;
  mediaAudioEnabled: boolean;
  videoVolume: string;
  systemWheelCornerArtEnabled: boolean;
  systemWheelLogoNormalizationEnabled: boolean;
  gameWheelLogoNormalizationEnabled: boolean;
  gameWheelPerGameWallpapersEnabled: boolean;
  gameWheelPreviewVideosEnabled: boolean;
  gameWheelPreviewDelaySeconds: string;
  netplay: { webEnabled: boolean; nativeEnabled: boolean };
  cloudSaves: {
    enabled: boolean;
    retentionPerGame: number;
  };
  arcadeSaves: {
    enabled: boolean;
  };
  desktopNative: {
    ps2: {
      resolutionScale: '1x' | '2x' | '3x' | '4x' | '6x' | '8x';
      aspectRatio: '4:3' | '16:9';
      widescreenPatches: boolean;
      blendingAccuracy: 'basic' | 'medium' | 'high';
      fastBoot: boolean;
    };
    ps3: {
      resolutionScale: '100' | '150' | '200';
      aspectRatio: '4:3' | '16:9';
      vsync: boolean;
    };
    xbox: {
      resolutionScale: '1x' | '2x' | '3x' | '4x';
      displayAspect: 'auto' | '4:3' | '16:9';
      vsync: boolean;
    };
    xbox360: {
      renderer: 'any' | 'd3d12';
      resolutionScale: '1' | '2' | '3' | '4';
      vsync: 'default' | 'on' | 'off';
    };
  };
  security: {
    autoBlockMaliciousProbes: boolean;
  };
  frontendLinkUrl: string;
  network: {
    lanHttpsEnabled: boolean;
    lanHttpsHosts: string;
    frontendHttpsPort: string;
    managementHttpsPort: string;
    httpsRedirectMode: 'none' | 'frontend' | 'management' | 'all';
  };
  romScanner: {
    includeSubfolders: boolean;
    includeSubfoldersSystems: string[];
  };
  screenscraper: {
    user: string;
    pass: string;
  };
  retroachievements: {
    webApiUsername: string;
    webApiKey: string;
    webApiKeyConfigured?: boolean;
    runtimeEnabled: boolean;
    popupStyle: PopupStyle;
    runtimeCoreReady?: boolean;
    runtimeAvailable?: boolean;
    supportMatrix?: RetroAchievementsSupportMatrix;
  };
  remoteAccess: {
    policy: 'anonymous_play' | 'public_browse_auth_to_play' | 'auth_required';
    ownerUsername: string;
    ownerPassword: string;
    accessTokenTtlMinutes: string;
    refreshTokenTtlDays: string;
    launchTokenTtlMinutes: string;
    ps5RequireLogin: boolean;
    allowedClients: {
      ios: boolean;
      android: boolean;
      web: boolean;
      webos: boolean;
      firetv: boolean;
      'desktop-windows': boolean;
      'desktop-macos': boolean;
      'ps5-native': boolean;
    };
  };
  _credentialStatus?: {
    screenscraper?: boolean;
  };
}

interface EmuHubRuntimeSettings {
  frontendUrl?: string;
  managementUrl?: string;
  trustedProxyIpsConfigured?: boolean;
  lanHttpsEnabled?: boolean;
  frontendHttpsPort?: string;
}

interface NetworkDeploymentSummary {
  lanHttpsHosts: string[];
  trustedProxyIps: string[];
  trustedProxyIpsConfigured: boolean;
}

function getRuntimeSettings(): EmuHubRuntimeSettings {
  return (window as Window & { __EMUHUB_RUNTIME__?: EmuHubRuntimeSettings }).__EMUHUB_RUNTIME__ || {};
}

function errorMessage(error: unknown, fallback: string) {
  return error instanceof Error ? error.message : fallback;
}

interface WallpaperOptimizeLog {
  timestamp: string;
  level: 'info' | 'warn' | 'error';
  message: string;
}

interface WallpaperOptimizeJob {
  id: string;
  mode?: 'wallpapers' | 'all';
  status: 'running' | 'done' | 'error' | 'cancelled';
  progress: number;
  current: string;
  total: number;
  completed: number;
  logs: WallpaperOptimizeLog[];
  error?: string | null;
  userMessage?: string | null;
  cancelRequested?: boolean;
  startedAt: string;
  finishedAt?: string | null;
  revision?: string;
  summary?: {
    scanned: number;
    optimized: number;
    unchanged: number;
    alreadyVerified: number;
    missing: number;
    invalid: number;
    errors: number;
    bytesBefore: number;
    bytesAfter: number;
    bytesSaved: number;
  };
}

interface MediaOptimizationStatus {
  inventory?: {
    checkedAt: string;
    totalFiles: number;
    totalBytes: number;
    verifiedFiles: number;
    verifiedBytes: number;
    newFiles: number;
    newBytes: number;
    changedFiles: number;
    changedBytes: number;
  };
  lastRun?: {
    status: WallpaperOptimizeJob['status'];
    startedAt: string;
    finishedAt: string;
    total: number;
    completed: number;
    summary: NonNullable<WallpaperOptimizeJob['summary']>;
    error?: string | null;
  };
  refreshing?: boolean;
  inventoryError?: string | null;
}

function mediaSize(bytes: number) {
  if (bytes >= 1024 ** 3) return `${(bytes / (1024 ** 3)).toFixed(1)} GB`;
  return `${(bytes / (1024 ** 2)).toFixed(1)} MB`;
}

function OptimizationJobStatus({ job }: { job: WallpaperOptimizeJob }) {
  return (
    <div className="rounded-lg border border-border bg-muted/15 p-3">
      <div className="space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <div className="text-sm font-semibold">
              {job.mode === 'all' ? 'Media optimization' : 'Wallpaper optimization'}
            </div>
            <p className="text-xs text-muted-foreground">
              {job.status === 'running'
                ? (job.current || 'Preparing media optimization…')
                : (job.userMessage || 'Most recent optimization job')}
            </p>
          </div>
          <Badge variant={job.status === 'error' ? 'destructive' : 'secondary'} className="text-xs">
            {job.status === 'running' ? 'Running' : job.status}
          </Badge>
        </div>
        <div className="space-y-2">
          <div className="flex items-center justify-between text-[11px] text-muted-foreground">
            <span>Progress</span>
            <span>{job.completed || 0} / {job.total || 0}</span>
          </div>
          <Progress value={job.progress || 0} className="h-1.5" />
        </div>
        <div className="grid gap-2 sm:grid-cols-3">
          <div className="rounded-md border border-border px-3 py-2">
            <div className="text-[10px] text-muted-foreground">Optimized</div>
            <div className="text-base font-semibold">{job.summary?.optimized || 0}</div>
          </div>
          <div className="rounded-md border border-border px-3 py-2">
            <div className="text-[10px] text-muted-foreground">Already verified</div>
            <div className="text-base font-semibold">{job.summary?.alreadyVerified || 0}</div>
          </div>
          <div className="rounded-md border border-border px-3 py-2">
            <div className="text-[10px] text-muted-foreground">Space saved</div>
            <div className="text-base font-semibold">{((job.summary?.bytesSaved || 0) / (1024 * 1024)).toFixed(1)} MB</div>
          </div>
        </div>
        <div className="grid gap-2 text-xs text-muted-foreground sm:grid-cols-3">
          <div>Scanned: {job.summary?.scanned || 0}</div>
          <div>Unchanged: {job.summary?.unchanged || 0}</div>
          <div>Errors: {job.summary?.errors || 0}</div>
        </div>
        {job.logs?.length > 0 && (
          <div className="rounded-md border border-border p-3">
            <div className="mb-2 text-[10px] text-muted-foreground">Recent activity</div>
            <div className="max-h-28 space-y-1 overflow-auto pr-1 text-xs text-muted-foreground">
              {job.logs.slice(-6).map((entry, index) => (
                <div key={`${entry.timestamp}-${index}`}>
                  [{new Date(entry.timestamp).toLocaleTimeString()}] {entry.message}
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

const DEFAULT_INCLUDE_SUBFOLDER_SYSTEMS = ['quake', 'quake2'];
const SETTINGS_TABS = new Set(['general', 'credentials', 'achievements', 'users', 'frontend', 'cores', 'network']);

const DEFAULT_SETTINGS: AppSettings = {
  defaultArtSource: 'screenscraper',
  coreChannel: 'stable',
  useThreadedCoresByDefault: true,
  enableTouch: true,
  touchpadStyle: 'simple',
  retroArchEnabled: true,
  emulatorDebug: false,
  autoFullscreen: true,
  enableExtraCores: false,
  mediaAudioEnabled: true,
  videoVolume: '50',
  systemWheelCornerArtEnabled: false,
  systemWheelLogoNormalizationEnabled: true,
  gameWheelLogoNormalizationEnabled: false,
  gameWheelPerGameWallpapersEnabled: false,
  gameWheelPreviewVideosEnabled: true,
  gameWheelPreviewDelaySeconds: '5',
  netplay: { webEnabled: false, nativeEnabled: false },
  cloudSaves: {
    enabled: true,
    retentionPerGame: 3,
  },
  arcadeSaves: {
    enabled: true,
  },
  desktopNative: {
    ps2: {
      resolutionScale: '3x',
      aspectRatio: '16:9',
      widescreenPatches: true,
      blendingAccuracy: 'high',
      fastBoot: true,
    },
    ps3: {
      resolutionScale: '100',
      aspectRatio: '16:9',
      vsync: false,
    },
    xbox: {
      resolutionScale: '1x',
      displayAspect: 'auto',
      vsync: true,
    },
    xbox360: { renderer: 'any', resolutionScale: '1', vsync: 'on' },
  },
  security: {
    autoBlockMaliciousProbes: false,
  },
  frontendLinkUrl: '',
  network: {
    lanHttpsEnabled: false,
    lanHttpsHosts: '',
    frontendHttpsPort: '8443',
    managementHttpsPort: '3443',
    httpsRedirectMode: 'none',
  },
  romScanner: {
    includeSubfolders: false,
    includeSubfoldersSystems: DEFAULT_INCLUDE_SUBFOLDER_SYSTEMS,
  },
  screenscraper: {
    user: '',
    pass: '',
  },
  retroachievements: {
    webApiUsername: '',
    webApiKey: '',
    webApiKeyConfigured: false,
    runtimeEnabled: false,
    popupStyle: 'detailed',
    runtimeCoreReady: false,
    runtimeAvailable: false,
  },
  remoteAccess: {
    policy: 'anonymous_play',
    ownerUsername: '',
    ownerPassword: '',
    accessTokenTtlMinutes: '30',
    refreshTokenTtlDays: '30',
    launchTokenTtlMinutes: '15',
    ps5RequireLogin: false,
    allowedClients: {
      ios: true,
      android: true,
      web: true,
      webos: false,
      firetv: false,
      'desktop-windows': true,
      'desktop-macos': true,
      'ps5-native': true,
    },
  },
};

const CONFIG_KEYS = ['emuhub_settings'];

function sanitizeSettingsForBrowserStorage(settings: AppSettings): AppSettings {
  return {
    ...settings,
    screenscraper: {
      ...settings.screenscraper,
      pass: '',
    },
    retroachievements: {
      ...settings.retroachievements,
      webApiKey: '',
    },
    remoteAccess: {
      ...settings.remoteAccess,
      ownerPassword: '',
    },
  };
}

function purgeLegacyCredentialCache() {
  localStorage.removeItem('screenscraper_pass');
  localStorage.removeItem('hyperspin_pass');
  localStorage.removeItem('hyperspin_user');
  localStorage.removeItem('emuhub_remote_owner_pass');
}

function exportAllConfig() {
  const exported: Record<string, unknown> = { _version: 2, _app: 'EmuHub', _exportedAt: new Date().toISOString() };
  for (const key of CONFIG_KEYS) {
    const raw = localStorage.getItem(key);
    if (raw) {
      try {
        const parsed = JSON.parse(raw);
        if (parsed.screenscraper?.pass) parsed.screenscraper.pass = btoa(parsed.screenscraper.pass);
        if (parsed.remoteAccess?.ownerPassword) parsed.remoteAccess.ownerPassword = btoa(parsed.remoteAccess.ownerPassword);
        exported[key] = parsed;
      } catch { exported[key] = raw; }
    }
  }
  const blob = new Blob([JSON.stringify(exported, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `emuhub-config-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  URL.revokeObjectURL(url);
}

function importAllConfig(file: File): Promise<number> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const data = JSON.parse(reader.result as string);
        let count = 0;
        for (const key of CONFIG_KEYS) {
          if (data[key]) {
            const parsed = typeof data[key] === 'string' ? JSON.parse(data[key]) : data[key];
            if (parsed.screenscraper) {
              parsed.screenscraper.pass = '';
              delete parsed.screenscraper.devId;
              delete parsed.screenscraper.devPass;
              delete parsed.screenscraper.softname;
            }
            delete parsed.hyperspin;
            if (parsed.remoteAccess) parsed.remoteAccess.ownerPassword = '';
            localStorage.setItem(key, JSON.stringify(sanitizeSettingsForBrowserStorage(parsed as AppSettings)));
            count++;
          }
        }
        resolve(count);
      } catch (e) {
        reject(new Error('Invalid config file'));
      }
    };
    reader.onerror = () => reject(new Error('Failed to read file'));
    reader.readAsText(file);
  });
}

/** Map RetroArch core names to human-readable display names for cores not in SYSTEMS */
const CORE_DISPLAY_NAMES: Record<string, string> = {
  // Alt / duplicate CDN cores
  nestopia: 'NES (Nestopia)',
  bsnes: 'SNES (bsnes)',
  parallel_n64: 'Nintendo 64 (ParaLLEl)',
  parallel_n64_gln64: 'Nintendo 64 (ParaLLEl GLN64)',
  desmume: 'Nintendo DS (DeSmuME)',
  desmume2015: 'Nintendo DS (DeSmuME 2015)',
  mednafen_psx_hw: 'PlayStation (Mednafen HW)',
  'beetle-psx-ra-casual': 'PlayStation (Beetle PSX RetroAchievements)',
  vice_x64: 'Commodore 64 (VICE x64)',
  vice_x64sc: 'Commodore 64 (VICE x64sc)',
  vice_x128: 'Commodore 128 (VICE x128)',
  vice_xvic: 'VIC-20 (VICE xVIC)',
  vice_xpet: 'Commodore PET (VICE xPET)',
  vice_xplus4: 'Commodore Plus/4 (VICE xPlus4)',
  vice_xscpu64: 'Commodore 64 SuperCPU (VICE xscpu64)',
  genesis_plus_gx: 'Sega Genesis / Mega Drive',
  genesis_plus_gx_wide: 'Sega Genesis Widescreen (Genesis Plus GX Wide)',
  picodrive: 'Sega Genesis (PicoDrive)',
  smsplus: 'Sega Master System (SMS Plus)',
  pcsx_rearmed: 'PlayStation (PCSX ReARMed)',
  mupen64plus_next: 'Nintendo 64 (Mupen64Plus)',
  mednafen_pce: 'TurboGrafx-16 / PC Engine / CD / SuperGrafx',
  mednafen_pcfx: 'PC-FX',
  mednafen_ngp: 'Neo Geo Pocket / Color',
  mednafen_wswan: 'WonderSwan / Color',
  stella2014: 'Atari 2600 (Stella)',
  a5200: 'Atari 5200',
  prosystem: 'Atari 7800 (ProSystem)',
  virtualjaguar: 'Atari Jaguar',
  handy: 'Atari Lynx (Handy)',
  opera: '3DO (Opera)',
  fceumm: 'NES (FCEUmm)',
  snes9x: 'SNES (Snes9x)',
  gambatte: 'Game Boy / Color (Gambatte)',
  mgba: 'Game Boy Advance (mGBA)',
  melonds: 'Nintendo DS (melonDS)',
  beetle_vb: 'Virtual Boy (Beetle VB)',
  ppsspp: 'PSP (PPSSPP)',
  yabause: 'Sega Saturn (Yabause)',
  flycast: 'Dreamcast (Flycast)',
  gearcoleco: 'ColecoVision (Gearcoleco)',
  freeintv: 'Intellivision (FreeIntv)',
  puae: 'Amiga (PUAE)',
  dosbox_pure: 'DOS (DOSBox Pure)',
  prboom: 'DOOM (PrBoom)',
  fbneo: 'Arcade (FinalBurn Neo)',
  mame2003_plus: 'Arcade (MAME 2003+)',
  mame2003: 'Arcade (MAME 2003)',
  fbalpha2012_cps1: 'Arcade (CPS1)',
  fbalpha2012_cps2: 'Arcade (CPS2)',
  bluemsx: 'MSX / MSX2 (blueMSX)',
  pokemini: 'Pokémon Mini',
  '81': 'ZX81 (EightyOne)',
  scummvm: 'ScummVM',
  o2em: 'Odyssey 2 / Videopac (O2EM)',
  // Extra cores — new system types
  vecx: 'Vectrex (vecx)',
  tyrquake: 'Quake (TyrQuake)',
  quasi88: 'NEC PC-8801 (QUASI88)',
  x1: 'Sharp X1 (X Millennium)',
  ecwolf: 'Wolfenstein 3D (ECWolf)',
  neocd: 'Neo Geo CD (NeoCD)',
  freechaf: 'Fairchild Channel F (FreeChaF)',
  m2000: 'Philips P2000T (M2000)',
  vitaquake2: 'Quake II (vitaQuake 2)',
  'vitaquake2-rogue': 'Quake II - Ground Zero (vitaQuake 2)',
  'vitaquake2-xatrix': 'Quake II - The Reckoning (vitaQuake 2)',
  'vitaquake2-zaero': 'Quake II - Zaero (vitaQuake 2)',
  ardens: 'Arduboy (Ardens)',
  arduous: 'Arduboy (Arduous)',
  gw: 'Handheld Electronic (GW)',
  lowresnx: 'LowRes NX',
  retro8: 'PICO-8 (Retro8)',
  tamalibretro: 'Tamagotchi P1 (TamaLIBretro)',
  tic80: 'TIC-80',
  same_cdi: 'Philips CD-i (SAME CDI)',
  crocods: 'Amstrad CPC (CrocoDS)',
  fuse: 'ZX Spectrum (Fuse)',
  // Extra cores — alternative cores for existing systems
  quicknes: 'NES (QuickNES)',
  DoubleCherryGB: 'Game Boy / Color (DoubleCherryGB)',
  tgbdual: 'Game Boy / Color (TGB Dual)',
  gearboy: 'Game Boy / Color (GearBoy)',
  vba_next: 'Game Boy Advance (VBA Next)',
  gpsp: 'Game Boy Advance (gpSP)',
  snes9x2002: 'SNES (Snes9x 2002)',
  snes9x2005: 'SNES (Snes9x 2005)',
  snes9x2010: 'SNES (Snes9x 2010)',
  clownmdemu: 'Mega Drive / Sega CD (ClownMdEmu)',
  gearsystem: 'Sega MS/GG (Gearsystem)',
  geargrafx: 'PC Engine / CD (GearGrafx)',
  mednafen_lynx: 'Atari Lynx (Beetle Lynx)',
  mednafen_pce_fast: 'TurboGrafx-16 / PC Engine CD (Beetle PCE Fast)',
  fbalpha2012: 'Arcade (FB Alpha 2012)',
  fbalpha2012_neogeo: 'Arcade (FB Alpha 2012 NeoGeo)',
  mame2000: 'Arcade (MAME 2000)',
  // Standalone / game engines
  cannonball: 'OutRun (Cannonball)',
  craft: 'Craft (Demo)',
  gme: 'Game Music Emu',
  mrboom: 'Mr. Boom',
  uzem: 'Uzebox (Uzem)',
  chailove: 'ChaiLove (2D)',
  freej2me: 'Java ME (FreeJ2ME)',
  oberon: 'Oberon RISC',
  potator: 'Watara Supervision (Potator)',
  wasm4: 'WASM-4',
  pc98: 'NEC PC-9801 (Neko Project II)',
  nekop2: 'NEC PC-9801 (Neko Project II)',
  np2kai: 'NEC PC-9801 (NP2kai)',
  cap32: 'Amstrad CPC (Caprice32)',
  fmsx: 'MSX (fMSX)',
  hatari: 'Atari ST (Hatari)',
  beetle_ngp: 'Neo Geo Pocket (Beetle NGP)',
  beetle_pce: 'TurboGrafx-16 / PC Engine CD (Beetle PCE)',
  beetle_pce_fast: 'TurboGrafx-16 / PC Engine CD (Beetle PCE Fast)',
  beetle_psx: 'PlayStation (Beetle PSX)',
  beetle_psx_hw: 'PlayStation (Beetle PSX HW)',
  beetle_saturn: 'Sega Saturn (Beetle Saturn)',
  beetle_wswan: 'WonderSwan (Beetle WSwan)',
  kronos: 'Sega Saturn (Kronos)',
  mednafen_supergrafx: 'SuperGrafx (Mednafen)',
  superbroswar: 'Super Bros War',
  dinothawr: 'Dinothawr',
  '2048': '2048',
};

function getSystemName(id: string): string {
  return SYSTEMS[id]?.name || id;
}

/** Get display name for a core — tries SYSTEMS first, then the core display names map */
function getCoreName(coreName: string, systemId?: string | null): string {
  if (systemId && SYSTEMS[systemId]) return SYSTEMS[systemId].name;
  return CORE_DISPLAY_NAMES[coreName] || coreName;
}

function normalizeCoreLabel(value: string): string {
  return String(value || '')
    .toLowerCase()
    .replace(/[_\-\s()]/g, '');
}

const EXTRA_CORE_SYSTEM_TAG_OVERRIDES: Record<string, string[]> = {
  bluemsx: ['MSX1', 'MSX2', 'SVI', 'ColecoVision', 'SG-1000'],
  fmsx: ['MSX1', 'MSX2', 'MSX2+'],
  clownmdemu: ['Mega Drive', 'Sega CD'],
  geargrafx: ['TurboGrafx-16', 'TurboGrafx-CD', 'SuperGrafx'],
  mednafen_pce: ['TurboGrafx-16', 'TurboGrafx-CD', 'SuperGrafx'],
  mednafen_pce_fast: ['TurboGrafx-16', 'TurboGrafx-CD'],
  beetle_pce_fast: ['TurboGrafx-16', 'TurboGrafx-CD'],
  beetle_pce: ['TurboGrafx-16', 'TurboGrafx-CD', 'SuperGrafx'],
  gearsystem: ['Master System', 'Game Gear', 'SG-1000'],
  dolphin: ['GameCube', 'Wii'],
  flycast: ['Dreamcast'],
  ishiiruka: ['GameCube', 'Wii'],
};

const SYSTEM_TAG_LABEL_OVERRIDES: Record<string, string> = {
  gb: 'Game Boy',
  gbc: 'Game Boy Color',
  gba: 'Game Boy Advance',
  segaMD: 'Mega Drive',
  segaMS: 'Master System',
  segaGG: 'Game Gear',
  segaCD: 'Sega CD',
  segaSG: 'SG-1000',
  pce: 'TurboGrafx-16',
  pcecd: 'TurboGrafx-CD',
  supergrafx: 'SuperGrafx',
  psx: 'PlayStation',
  intv: 'Intellivision',
  gw: 'Game & Watch',
  channelf: 'Channel F',
  gamecube: 'GameCube',
  dreamcast: 'Dreamcast',
  pokemini: 'Pokemon Mini',
  odyssey2: 'Odyssey2',
  amstradcpc: 'Amstrad CPC',
  p2000: 'P2000T',
  pc88: 'PC-88',
  retro8: 'PICO-8',
};

function parseSystemTextTags(systemStr: string): string[] {
  return String(systemStr || '')
    .split(/[,/]/)
    .map(s => s.trim())
    .filter(Boolean)
    .map((tag) => tag
      .replace(/\s+/g, ' ')
      .replace(/^Nintendo\s*-\s*/i, '')
      .replace(/^Sega\s*-\s*/i, '')
      .replace(/^NEC\s*-\s*/i, '')
      .replace(/^Philips\s*-\s*/i, '')
      .replace(/^Fairchild\s*/i, ''))
    .filter(Boolean);
}

function getSystemTagLabel(systemId: string): string {
  if (SYSTEM_TAG_LABEL_OVERRIDES[systemId]) return SYSTEM_TAG_LABEL_OVERRIDES[systemId];
  return SYSTEMS[systemId]?.name || systemId;
}

function getExtraCoreSupportedTags(core: ExtraCore): string[] {
  const override = EXTRA_CORE_SYSTEM_TAG_OVERRIDES[core.id];
  if (override?.length) return override;

  const idTags = Array.isArray(core.systemIds)
    ? core.systemIds.map(getSystemTagLabel).filter(Boolean)
    : [];
  if (idTags.length) return [...new Set(idTags)];

  return [...new Set(parseSystemTextTags(core.system))];
}

function getExtraCoreLabel(core: ExtraCore): { title: string; showId: boolean; systemTags: string[] } {
  const systemTags = getExtraCoreSupportedTags(core);
  const title = CORE_DISPLAY_NAMES[core.id]
    || (core.system && normalizeCoreLabel(core.system) !== normalizeCoreLabel(core.id) ? core.system : '')
    || (core.name && normalizeCoreLabel(core.name) !== normalizeCoreLabel(core.id) ? core.name : '')
    || (systemTags.length > 0 ? `${systemTags.slice(0, 2).join(' / ')} (${core.id})` : '')
    || core.id;
  const showId = normalizeCoreLabel(title) !== normalizeCoreLabel(core.id);
  return { title, showId, systemTags };
}

function isSameIdExtraCoreOverride(core: ExtraCore): boolean {
  return !!core.systemIds?.some((systemId) => SYSTEMS[systemId]?.retroarchCore === core.id);
}

function isLockedCdnDefault(core: ExtraCore): boolean {
  return !!core.isDefault && !isSameIdExtraCoreOverride(core);
}

export default function AdminSettings() {
  const [searchParams, setSearchParams] = useSearchParams();
  const requestedTab = searchParams.get('tab') || 'general';
  const activeTab = SETTINGS_TABS.has(requestedTab) ? requestedTab : 'general';
  const runtime = getRuntimeSettings();
  const romScannerSystemOptions = useMemo(
    () => getAllSystems(),
    []
  );
  const [settings, setSettings] = useState<AppSettings>(() => {
    purgeLegacyCredentialCache();
    const saved = localStorage.getItem('emuhub_settings');
    if (!saved) return DEFAULT_SETTINGS;
    const parsed = JSON.parse(saved);
    if (parsed?.screenscraper) {
      delete parsed.screenscraper.devId;
      delete parsed.screenscraper.devPass;
      delete parsed.screenscraper.softname;
    }
    return {
      ...DEFAULT_SETTINGS,
      ...parsed,
      screenscraper: {
        ...DEFAULT_SETTINGS.screenscraper,
        ...parsed.screenscraper,
        user: parsed.screenscraper?.user || localStorage.getItem('screenscraper_user') || '',
        pass: '',
      },
      retroachievements: {
        ...DEFAULT_SETTINGS.retroachievements,
        ...parsed.retroachievements,
        webApiKey: '',
      },
      netplay: { ...DEFAULT_SETTINGS.netplay, ...parsed.netplay },
      cloudSaves: {
        ...DEFAULT_SETTINGS.cloudSaves,
        ...parsed.cloudSaves,
      },
      arcadeSaves: {
        ...DEFAULT_SETTINGS.arcadeSaves,
        ...parsed.arcadeSaves,
      },
      desktopNative: {
        ...DEFAULT_SETTINGS.desktopNative,
        ...parsed.desktopNative,
        ps2: {
          ...DEFAULT_SETTINGS.desktopNative.ps2,
          ...parsed.desktopNative?.ps2,
        },
        ps3: {
          ...DEFAULT_SETTINGS.desktopNative.ps3,
          ...parsed.desktopNative?.ps3,
        },
        xbox: {
          ...DEFAULT_SETTINGS.desktopNative.xbox,
          ...parsed.desktopNative?.xbox,
        },
        xbox360: {
          ...DEFAULT_SETTINGS.desktopNative.xbox360,
          ...parsed.desktopNative?.xbox360,
        },
      },
      security: {
        ...DEFAULT_SETTINGS.security,
        ...parsed.security,
      },
      remoteAccess: {
        ...DEFAULT_SETTINGS.remoteAccess,
        ...parsed.remoteAccess,
        ownerUsername: parsed.remoteAccess?.ownerUsername || localStorage.getItem('emuhub_remote_owner_user') || '',
        ownerPassword: '',
        accessTokenTtlMinutes: String(parsed.remoteAccess?.accessTokenTtlMinutes || DEFAULT_SETTINGS.remoteAccess.accessTokenTtlMinutes),
        refreshTokenTtlDays: String(parsed.remoteAccess?.refreshTokenTtlDays || DEFAULT_SETTINGS.remoteAccess.refreshTokenTtlDays),
        launchTokenTtlMinutes: String(parsed.remoteAccess?.launchTokenTtlMinutes || DEFAULT_SETTINGS.remoteAccess.launchTokenTtlMinutes),
        allowedClients: {
          ...DEFAULT_SETTINGS.remoteAccess.allowedClients,
          ...parsed.remoteAccess?.allowedClients,
        },
      },
      romScanner: {
        ...DEFAULT_SETTINGS.romScanner,
        ...parsed.romScanner,
        includeSubfoldersSystems: Array.isArray(parsed.romScanner?.includeSubfoldersSystems)
          ? parsed.romScanner.includeSubfoldersSystems
          : DEFAULT_SETTINGS.romScanner.includeSubfoldersSystems,
      },
      network: {
        ...DEFAULT_SETTINGS.network,
        ...parsed.network,
      },
    };
  });
  const [saved, setSaved] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [confirmArcadeReset, setConfirmArcadeReset] = useState(false);
  const [resettingArcadeScores, setResettingArcadeScores] = useState(false);
  const [netplayConfigured, setNetplayConfigured] = useState<boolean | null>(null);
  const [networkDeployment, setNetworkDeployment] = useState<NetworkDeploymentSummary>({
    lanHttpsHosts: [],
    trustedProxyIps: [],
    trustedProxyIpsConfigured: runtime.trustedProxyIpsConfigured === true,
  });
  const importRef = useRef<HTMLInputElement>(null);
  const [showPasswords, setShowPasswords] = useState<Record<string, boolean>>({});
  const [wallpaperOptimizeJob, setWallpaperOptimizeJob] = useState<WallpaperOptimizeJob | null>(null);
  const [mediaOptimizationStatus, setMediaOptimizationStatus] = useState<MediaOptimizationStatus | null>(null);
  const mediaInventoryAutoRequestedRef = useRef(false);
  const wallpaperOptimizePollRef = useRef<number | null>(null);
  const wallpaperOptimizeNoticeRef = useRef<string | null>(null);

  // On mount, try to load settings from server (source of truth for credentials)
  useEffect(() => {
    fetch(`${API_BASE}/api/admin/settings`)
      .then(r => r.ok ? r.json() : null)
      .then(serverSettings => {
        if (serverSettings && Object.keys(serverSettings).length > 0) {
          if (serverSettings._deployment) {
            setNetworkDeployment({
              lanHttpsHosts: Array.isArray(serverSettings._deployment.lanHttpsHosts)
                ? serverSettings._deployment.lanHttpsHosts
                : [],
              trustedProxyIps: Array.isArray(serverSettings._deployment.trustedProxyIps)
                ? serverSettings._deployment.trustedProxyIps
                : [],
              trustedProxyIpsConfigured: serverSettings._deployment.trustedProxyIpsConfigured === true,
            });
          }
          const persistedSettings = { ...serverSettings };
          delete persistedSettings._deployment;
          setNetplayConfigured(typeof serverSettings._netplayConfigured === 'boolean' ? serverSettings._netplayConfigured : null);
          delete persistedSettings._netplayConfigured;
          setSettings(prev => ({
            ...prev,
            ...persistedSettings,
            network: {
              ...prev.network,
              ...persistedSettings.network,
              lanHttpsHosts: persistedSettings.network?.lanHttpsHosts
                || serverSettings._deployment?.lanHttpsHosts?.join(', ')
                || prev.network.lanHttpsHosts,
            },
            romScanner: {
              ...prev.romScanner,
              ...persistedSettings.romScanner,
              includeSubfoldersSystems: Array.isArray(persistedSettings.romScanner?.includeSubfoldersSystems)
                ? persistedSettings.romScanner.includeSubfoldersSystems
                : prev.romScanner.includeSubfoldersSystems,
            },
            screenscraper: { ...prev.screenscraper, ...persistedSettings.screenscraper },
            retroachievements: {
              ...prev.retroachievements,
              ...persistedSettings.retroachievements,
              webApiKey: prev.retroachievements.webApiKey,
            },
            netplay: { ...DEFAULT_SETTINGS.netplay, ...persistedSettings.netplay },
            cloudSaves: {
              ...prev.cloudSaves,
              ...persistedSettings.cloudSaves,
            },
            arcadeSaves: {
              ...prev.arcadeSaves,
              ...persistedSettings.arcadeSaves,
            },
            desktopNative: {
              ...prev.desktopNative,
              ...persistedSettings.desktopNative,
              ps2: {
                ...prev.desktopNative.ps2,
                ...persistedSettings.desktopNative?.ps2,
              },
              ps3: {
                ...prev.desktopNative.ps3,
                ...persistedSettings.desktopNative?.ps3,
              },
              xbox: {
                ...prev.desktopNative.xbox,
                ...persistedSettings.desktopNative?.xbox,
              },
              xbox360: {
                ...prev.desktopNative.xbox360,
                ...persistedSettings.desktopNative?.xbox360,
              },
            },
            security: {
              ...prev.security,
              ...persistedSettings.security,
            },
            remoteAccess: {
              ...prev.remoteAccess,
              ...persistedSettings.remoteAccess,
              ownerUsername: persistedSettings.remoteAccess?.ownerUsername || prev.remoteAccess.ownerUsername,
              ownerPassword: prev.remoteAccess.ownerPassword,
              accessTokenTtlMinutes: String(persistedSettings.remoteAccess?.accessTokenTtlMinutes || prev.remoteAccess.accessTokenTtlMinutes),
              refreshTokenTtlDays: String(persistedSettings.remoteAccess?.refreshTokenTtlDays || prev.remoteAccess.refreshTokenTtlDays),
              launchTokenTtlMinutes: String(persistedSettings.remoteAccess?.launchTokenTtlMinutes || prev.remoteAccess.launchTokenTtlMinutes),
              allowedClients: {
                ...prev.remoteAccess.allowedClients,
                ...persistedSettings.remoteAccess?.allowedClients,
              },
            },
          }));
          return;
        }

        purgeLegacyCredentialCache();
      })
      .catch(() => {});
  }, []);
  const update = <K extends keyof AppSettings>(key: K, value: AppSettings[K]) => {
    setSettings((prev) => ({ ...prev, [key]: value }));
    setSaved(false);
    setDirty(true);
  };

  const toggleRomScannerSystem = (systemId: string) => {
    const current = new Set(settings.romScanner.includeSubfoldersSystems || []);
    if (current.has(systemId)) current.delete(systemId);
    else current.add(systemId);
    update('romScanner', {
      ...settings.romScanner,
      includeSubfoldersSystems: Array.from(current).sort(),
    });
  };

  const togglePassword = (key: string) => setShowPasswords(prev => ({ ...prev, [key]: !prev[key] }));

  const handleTabChange = (tab: string) => {
    const next = new URLSearchParams(searchParams);
    if (tab === 'general') next.delete('tab');
    else next.set('tab', tab);
    setSearchParams(next);
  };

  const stopWallpaperOptimizePolling = useCallback(() => {
    if (wallpaperOptimizePollRef.current) {
      window.clearInterval(wallpaperOptimizePollRef.current);
      wallpaperOptimizePollRef.current = null;
    }
  }, []);

  const loadMediaOptimizationStatus = useCallback(async () => {
    const res = await fetch(`${API_BASE}/api/admin/media/optimization-status`, { cache: 'no-store' });
    if (!res.ok) throw new Error(`Media status request failed (${res.status})`);
    const status: MediaOptimizationStatus = await res.json();
    setMediaOptimizationStatus(status);
    return status;
  }, []);

  const refreshMediaInventory = useCallback(async (quiet = false) => {
    try {
      const res = await fetch(`${API_BASE}/api/admin/media/optimization-inventory`, { method: 'POST' });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        if (!quiet) toast({ title: 'Could not refresh media count', description: data.error || `HTTP ${res.status}`, variant: 'destructive' });
        return;
      }
      setMediaOptimizationStatus((previous) => ({ ...previous, refreshing: true }));
    } catch (error) {
      if (!quiet) toast({ title: 'Could not refresh media count', description: errorMessage(error, 'Network request failed'), variant: 'destructive' });
    }
  }, []);

  const pollWallpaperOptimizeJob = useCallback(async (jobId: string) => {
    const res = await fetch(`${API_BASE}/api/admin/theme/optimize-existing-wallpapers/${jobId}`, { cache: 'no-store' });
    if (!res.ok) throw new Error(`Wallpaper optimization polling failed (${res.status})`);
    const data: WallpaperOptimizeJob = await res.json();
    setWallpaperOptimizeJob(data);
    if (data.status !== 'running') {
      stopWallpaperOptimizePolling();
      if (data.mode === 'all') loadMediaOptimizationStatus().catch(() => {});
      if (data.revision) {
        publishThemeMediaRevision(String(data.revision));
      }
      const noticeKey = `${data.id}:${data.status}`;
      if (wallpaperOptimizeNoticeRef.current !== noticeKey) {
        wallpaperOptimizeNoticeRef.current = noticeKey;
        const label = data.mode === 'all' ? 'Media' : 'Wallpaper';
        if (data.status === 'done') {
          toast({
            title: `${label} optimization complete`,
            description: data.userMessage || 'Existing wallpapers were reprocessed successfully.',
          });
        } else if (data.status === 'cancelled') {
          toast({
            title: `${label} optimization cancelled`,
            description: data.userMessage || 'The background optimization job was stopped.',
          });
        } else if (data.status === 'error') {
          toast({
            title: `${label} optimization failed`,
            description: data.error || data.userMessage || 'Unknown error',
            variant: 'destructive',
          });
        }
      }
    }
    return data;
  }, [loadMediaOptimizationStatus, stopWallpaperOptimizePolling]);

  const handleRefreshFrontendMedia = async () => {
    publishThemeMediaRevision(String(Date.now()), { includeLayouts: true });
    toast({
      title: 'Frontend media refresh triggered',
      description: 'Wheel art, layouts, and theme videos should reload without waiting on the old polling loop.',
    });
  };

  const handleClearFrontendCaches = async () => {
    clearMediaCache();
    clearArtLayerFailureCache();
    await clearFrontendRuntimeCaches();
    toast({
      title: 'Frontend caches cleared',
      description: 'App-side media/config caches were flushed. Reloading now for a clean pass.',
    });
    window.setTimeout(() => {
      window.location.reload();
    }, 150);
  };

  const handleStartWallpaperOptimization = async (mode: 'wallpapers' | 'all' = 'wallpapers') => {
    stopWallpaperOptimizePolling();
    try {
      const endpoint = mode === 'all'
        ? '/api/admin/media/optimize-existing'
        : '/api/admin/theme/optimize-existing-wallpapers';
      const res = await fetch(`${API_BASE}${endpoint}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data?.error || `HTTP ${res.status}`);
      }
      if (!data?.jobId) {
        throw new Error('No wallpaper optimization job ID returned');
      }
      wallpaperOptimizeNoticeRef.current = null;
      await pollWallpaperOptimizeJob(String(data.jobId));
      wallpaperOptimizePollRef.current = window.setInterval(() => {
        pollWallpaperOptimizeJob(String(data.jobId)).catch(() => {
          stopWallpaperOptimizePolling();
        });
      }, 1500);
      toast({
        title: data?.reused ? 'Media optimization still running' : 'Media optimization started',
        description: 'This runs in the background. You can leave this page and come back later.',
      });
    } catch (err) {
      toast({
        title: 'Failed to start media optimization',
        description: err instanceof Error ? err.message : 'Unknown error',
        variant: 'destructive',
      });
    }
  };

  const handleCancelWallpaperOptimization = async () => {
    if (!wallpaperOptimizeJob?.id || wallpaperOptimizeJob.status !== 'running') return;
    await fetch(`${API_BASE}/api/admin/theme/optimize-existing-wallpapers/${wallpaperOptimizeJob.id}/cancel`, {
      method: 'POST',
    }).catch(() => undefined);
  };

  const handleResetArcadeScores = async () => {
    setResettingArcadeScores(true);
    try {
      const response = await fetch(`${API_BASE}/api/admin/saves/arcade`, { method: 'DELETE' });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error || `Arcade score reset failed (${response.status})`);
      setConfirmArcadeReset(false);
      toast({
        title: 'Arcade scores reset',
        description: result.deletedSlots
          ? `Removed ${result.deletedSlots} stored game ${result.deletedSlots === 1 ? 'record' : 'records'}.`
          : 'No stored Arcade scores were found.',
      });
    } catch (error) {
      toast({
        title: 'Arcade scores were not reset',
        description: errorMessage(error, 'The reset request failed.'),
        variant: 'destructive',
      });
    } finally {
      setResettingArcadeScores(false);
    }
  };

  const handleSave = async () => {
    setSaving(true);
    setSaved(false);
    // Keep the EmuHub favicon authoritative even if older saved settings had an alternate icon.
    const fav = document.getElementById('emuhub-favicon') as HTMLLinkElement | null;
    if (fav) {
      fav.href = '/favicon.png';
      fav.type = 'image/png';
    }
    try {
      const res = await fetch(`${API_BASE}/api/admin/settings`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        // Native display preferences are edited in Configs; do not overwrite newer values.
        body: JSON.stringify({ ...settings, desktopNative: undefined, netplay: netplayConfigured === null ? undefined : settings.netplay }),
      });
      if (!res.ok) {
        const errData = await res.json().catch(() => ({ error: `HTTP ${res.status}` }));
        toast({ title: 'Failed to save settings to server', description: errData.error || `Server returned ${res.status}`, variant: 'destructive' });
        return;
      }
    } catch (err) {
      console.warn('Failed to sync settings to server:', err);
      toast({ title: 'Settings were not saved', description: 'Could not reach the EmuHub server. Your previous server configuration is unchanged.', variant: 'destructive' });
      return;
    } finally {
      setSaving(false);
    }
    localStorage.setItem('emuhub_settings', JSON.stringify(sanitizeSettingsForBrowserStorage(settings)));
    localStorage.setItem('screenscraper_user', settings.screenscraper.user);
    localStorage.setItem('emuhub_remote_owner_user', settings.remoteAccess.ownerUsername);
    purgeLegacyCredentialCache();
    setDirty(false);
    setSaved(true);
    toast({ title: 'Settings saved', description: 'EmuHub configuration is up to date.' });
    setTimeout(() => setSaved(false), 2000);
  };

  const handleReset = () => {
    setSettings(DEFAULT_SETTINGS);
    localStorage.removeItem('emuhub_settings');
    localStorage.removeItem('screenscraper_user');
    localStorage.removeItem('emuhub_remote_owner_user');
    purgeLegacyCredentialCache();
    setSaved(false);
    setDirty(true);
  };

  const handleImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const count = await importAllConfig(file);
      toast({ title: 'Config imported', description: `Restored ${count} config section(s). Reload to apply.` });
      const saved = localStorage.getItem('emuhub_settings');
      if (saved) {
        const parsed = JSON.parse(saved);
        setSettings({
          ...DEFAULT_SETTINGS,
          ...parsed,
          netplay: { ...DEFAULT_SETTINGS.netplay, ...parsed.netplay },
          screenscraper: {
            ...DEFAULT_SETTINGS.screenscraper,
            ...parsed.screenscraper,
            pass: '',
          },
          remoteAccess: {
            ...DEFAULT_SETTINGS.remoteAccess,
            ...parsed.remoteAccess,
            ownerPassword: '',
          },
        });
        setDirty(true);
      }
    } catch (err: unknown) {
      toast({ title: 'Import failed', description: errorMessage(err, 'Invalid settings backup'), variant: 'destructive' });
    }
    if (importRef.current) importRef.current.value = '';
  };

  useEffect(() => {
    fetch(`${API_BASE}/api/admin/theme/optimize-existing-wallpapers-active`, { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!data?.id) return;
        setWallpaperOptimizeJob(data);
        if (data.status === 'running') {
          wallpaperOptimizePollRef.current = window.setInterval(() => {
            pollWallpaperOptimizeJob(data.id).catch(() => {
              stopWallpaperOptimizePolling();
            });
          }, 1500);
        }
      })
      .catch(() => {});

    return () => {
      stopWallpaperOptimizePolling();
    };
  }, [pollWallpaperOptimizeJob, stopWallpaperOptimizePolling]);

  useEffect(() => {
    if (activeTab !== 'general') return;
    loadMediaOptimizationStatus().then((status) => {
      if (!status.inventory && !status.refreshing && !mediaInventoryAutoRequestedRef.current) {
        mediaInventoryAutoRequestedRef.current = true;
        refreshMediaInventory(true).catch(() => {});
      }
    }).catch(() => {});
  }, [activeTab, loadMediaOptimizationStatus, refreshMediaInventory]);

  useEffect(() => {
    if (activeTab !== 'general' || !mediaOptimizationStatus?.refreshing) return;
    const timer = window.setInterval(() => loadMediaOptimizationStatus().catch(() => {}), 2000);
    return () => window.clearInterval(timer);
  }, [activeTab, mediaOptimizationStatus?.refreshing, loadMediaOptimizationStatus]);

  return (
    <div className="max-w-none space-y-3">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-[26px] font-bold tracking-tight leading-none">Settings</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Configure EmuHub services, accounts, playback, emulators, and network access.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className={`mr-1 inline-flex items-center gap-1.5 text-[11px] ${dirty ? 'text-amber-400' : 'text-muted-foreground'}`} aria-live="polite">
            <span className={`h-1.5 w-1.5 rounded-full ${saving ? 'animate-pulse bg-amber-400' : dirty ? 'bg-amber-400' : 'bg-emerald-400'}`} />
            {saving ? 'Saving changes' : dirty ? 'Unsaved changes' : saved ? 'All changes saved' : 'Settings loaded'}
          </span>
          <Button variant="ghost" size="sm" onClick={handleReset} className="h-8 px-2.5 text-xs text-muted-foreground hover:text-foreground">
            <RotateCcw className="mr-1.5 h-3.5 w-3.5" />
            Restore defaults
          </Button>
          <Button size="sm" onClick={handleSave} disabled={saving || !dirty} className="h-8 min-w-28 bg-amber-500 text-xs text-slate-950 shadow-none hover:bg-amber-400 disabled:bg-muted disabled:text-muted-foreground">
            {saving ? <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" /> : <Save className="mr-1.5 h-3.5 w-3.5" />}
            {saving ? 'Saving...' : 'Save settings'}
          </Button>
        </div>
      </div>

      <Tabs value={activeTab} onValueChange={handleTabChange} className="w-full">
        <TabsList className="flex h-10 w-full justify-start gap-5 overflow-x-auto rounded-none border-b border-border bg-transparent p-0">
          <TabsTrigger value="general" className="h-10 shrink-0 gap-1.5 rounded-none border-b-2 border-transparent bg-transparent px-1 text-xs text-muted-foreground shadow-none data-[state=active]:border-amber-400 data-[state=active]:bg-transparent data-[state=active]:text-foreground data-[state=active]:shadow-none">
            <Wrench className="w-3.5 h-3.5" />
            Library
          </TabsTrigger>
          <TabsTrigger value="credentials" className="h-10 shrink-0 gap-1.5 rounded-none border-b-2 border-transparent bg-transparent px-1 text-xs text-muted-foreground shadow-none data-[state=active]:border-amber-400 data-[state=active]:bg-transparent data-[state=active]:text-foreground data-[state=active]:shadow-none">
            <KeyRound className="w-3.5 h-3.5" />
            Credentials
          </TabsTrigger>
          <TabsTrigger value="achievements" className="h-10 shrink-0 gap-1.5 rounded-none border-b-2 border-transparent bg-transparent px-1 text-xs text-muted-foreground shadow-none data-[state=active]:border-amber-400 data-[state=active]:bg-transparent data-[state=active]:text-foreground data-[state=active]:shadow-none">
            <Trophy className="w-3.5 h-3.5" />
            Achievements
          </TabsTrigger>
          <TabsTrigger value="users" className="h-10 shrink-0 gap-1.5 rounded-none border-b-2 border-transparent bg-transparent px-1 text-xs text-muted-foreground shadow-none data-[state=active]:border-amber-400 data-[state=active]:bg-transparent data-[state=active]:text-foreground data-[state=active]:shadow-none">
            <Users className="w-3.5 h-3.5" />
            Accounts
          </TabsTrigger>
          <TabsTrigger value="frontend" className="h-10 shrink-0 gap-1.5 rounded-none border-b-2 border-transparent bg-transparent px-1 text-xs text-muted-foreground shadow-none data-[state=active]:border-amber-400 data-[state=active]:bg-transparent data-[state=active]:text-foreground data-[state=active]:shadow-none">
            <Monitor className="w-3.5 h-3.5" />
            Frontend
          </TabsTrigger>
          <TabsTrigger value="cores" className="h-10 shrink-0 gap-1.5 rounded-none border-b-2 border-transparent bg-transparent px-1 text-xs text-muted-foreground shadow-none data-[state=active]:border-amber-400 data-[state=active]:bg-transparent data-[state=active]:text-foreground data-[state=active]:shadow-none">
            <Cpu className="w-3.5 h-3.5" />
            Emulators
          </TabsTrigger>
          <TabsTrigger value="network" className="h-10 shrink-0 gap-1.5 rounded-none border-b-2 border-transparent bg-transparent px-1 text-xs text-muted-foreground shadow-none data-[state=active]:border-amber-400 data-[state=active]:bg-transparent data-[state=active]:text-foreground data-[state=active]:shadow-none">
            <Globe className="w-3.5 h-3.5" />
            Network
          </TabsTrigger>
        </TabsList>

        {/* ── General ── */}
        <TabsContent value="general" className="mt-3 space-y-3">
          <SettingsSection title="Configuration Backup">
            <div className="px-4 py-3 space-y-3">
              <p className="text-xs text-muted-foreground">Export or restore non-secret EmuHub preferences. Passwords and keys are excluded.</p>
              <div className="flex gap-3">
                <Button variant="outline" size="sm" onClick={exportAllConfig} className="active:scale-95 transition-transform">
                  <Download className="w-4 h-4 mr-2" />
                Export
                </Button>
                <Button variant="outline" size="sm" onClick={() => importRef.current?.click()} className="active:scale-95 transition-transform">
                  <Upload className="w-4 h-4 mr-2" />
                Import
                </Button>
                <input ref={importRef} type="file" accept=".json" className="hidden" onChange={handleImport} />
              </div>
            </div>
          </SettingsSection>

          <SettingsSection title="ROM Scanner">
            <SettingsRow
              label="Scan Subfolders by Default"
              description="Default subfolder scan behavior for systems without an override."
            >
              <Switch
                checked={settings.romScanner.includeSubfolders}
                onCheckedChange={(v) => update('romScanner', { ...settings.romScanner, includeSubfolders: v })}
              />
            </SettingsRow>
            <div className="px-4 py-3 border-t border-border/40 space-y-3">
              <div>
                <div className="text-sm font-medium">Scan Subfolders for Specific Systems</div>
                <p className="text-xs text-muted-foreground mt-1">Choose systems that store games in per-title folders.</p>
              </div>
              <details className="group overflow-hidden rounded-md border border-border/70 bg-muted/15">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-4 px-3 py-2.5 text-xs font-medium transition hover:bg-muted/35 [&::-webkit-details-marker]:hidden">
                  <span>
                    {settings.romScanner.includeSubfoldersSystems.length} system{settings.romScanner.includeSubfoldersSystems.length === 1 ? '' : 's'} selected
                  </span>
                  <span className="text-muted-foreground group-open:hidden">Choose systems</span>
                  <span className="hidden text-muted-foreground group-open:inline">Close list</span>
                </summary>
                <div data-subfolder-system-list className="border-t border-border/60 p-2.5">
                  <div className="flex flex-wrap gap-1.5">
                    {romScannerSystemOptions.map((system) => {
                      const enabled = settings.romScanner.includeSubfoldersSystems.includes(system.id);
                      return (
                        <Button
                          key={system.id}
                          type="button"
                          variant={enabled ? 'default' : 'outline'}
                          size="sm"
                          aria-pressed={enabled}
                          className="h-7 rounded-md px-2.5 text-xs"
                          onClick={() => toggleRomScannerSystem(system.id)}
                        >
                          {system.name}
                        </Button>
                      );
                    })}
                  </div>
                </div>
              </details>
            </div>
          </SettingsSection>

          <SettingsSection title="Media Maintenance" icon={<Activity className="w-3.5 h-3.5" />}>
            <div className="space-y-3 px-4 py-3">
              <p className="text-xs text-muted-foreground">
                Optimize existing game and platform artwork and videos when no scan, scrape, or game preparation job is running. ROMs and BIOS are excluded; scraping and optimization cannot run together.
              </p>
              <div className="rounded-md border border-border/70 bg-muted/15 p-3 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="font-semibold text-foreground">Media inventory</div>
                    <div className="mt-0.5 text-muted-foreground">
                      {mediaOptimizationStatus?.inventory
                        ? `Counted ${new Date(mediaOptimizationStatus.inventory.checkedAt).toLocaleString()}. New/changed means not verified since the last optimization pass.`
                        : mediaOptimizationStatus?.refreshing ? 'Counting media in the background…' : 'No media count saved yet.'}
                    </div>
                  </div>
                  <Button type="button" variant="outline" size="sm" onClick={() => refreshMediaInventory()} disabled={mediaOptimizationStatus?.refreshing || wallpaperOptimizeJob?.status === 'running'}>
                    {mediaOptimizationStatus?.refreshing ? <Loader2 className="mr-2 h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="mr-2 h-3.5 w-3.5" />}
                    Refresh count
                  </Button>
                </div>
                {mediaOptimizationStatus?.inventory && (
                  <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
                    <div><span className="text-muted-foreground">New</span><div className="font-semibold text-foreground">{mediaOptimizationStatus.inventory.newFiles.toLocaleString()} files · {mediaSize(mediaOptimizationStatus.inventory.newBytes)}</div></div>
                    <div><span className="text-muted-foreground">Changed</span><div className="font-semibold text-foreground">{mediaOptimizationStatus.inventory.changedFiles.toLocaleString()} files · {mediaSize(mediaOptimizationStatus.inventory.changedBytes)}</div></div>
                    <div><span className="text-muted-foreground">Verified</span><div className="font-semibold text-foreground">{mediaOptimizationStatus.inventory.verifiedFiles.toLocaleString()} files · {mediaSize(mediaOptimizationStatus.inventory.verifiedBytes)}</div></div>
                    <div><span className="text-muted-foreground">Total media</span><div className="font-semibold text-foreground">{mediaOptimizationStatus.inventory.totalFiles.toLocaleString()} files · {mediaSize(mediaOptimizationStatus.inventory.totalBytes)}</div></div>
                  </div>
                )}
                {mediaOptimizationStatus?.inventoryError && <p className="mt-2 text-destructive">Count failed: {mediaOptimizationStatus.inventoryError}</p>}
              </div>
              <div className="text-xs text-muted-foreground">
                {mediaOptimizationStatus?.lastRun
                  ? <>Last run: {new Date(mediaOptimizationStatus.lastRun.finishedAt).toLocaleString()} ({mediaOptimizationStatus.lastRun.status}). {mediaOptimizationStatus.lastRun.summary.optimized.toLocaleString()} optimized, {mediaOptimizationStatus.lastRun.summary.alreadyVerified.toLocaleString()} already verified, {mediaSize(mediaOptimizationStatus.lastRun.summary.bytesSaved)} saved.</>
                  : 'Last run: no saved history yet. Earlier runs were not retained.'}
              </div>
              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => handleStartWallpaperOptimization('all')}
                  disabled={wallpaperOptimizeJob?.status === 'running'}
                  className="active:scale-95 transition-transform"
                >
                  {wallpaperOptimizeJob?.mode === 'all' && wallpaperOptimizeJob.status === 'running'
                    ? <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    : <Activity className="mr-2 h-4 w-4" />}
                  Optimize All Media
                </Button>
                {wallpaperOptimizeJob?.mode === 'all' && wallpaperOptimizeJob.status === 'running' && (
                  <Button type="button" variant="outline" size="sm" onClick={handleCancelWallpaperOptimization} className="active:scale-95 transition-transform">
                    <Trash2 className="mr-2 h-4 w-4" />
                    Stop Optimization
                  </Button>
                )}
              </div>
              {wallpaperOptimizeJob?.mode === 'all' && <OptimizationJobStatus job={wallpaperOptimizeJob} />}
            </div>
          </SettingsSection>

        </TabsContent>

        {/* ── Credentials ── */}
        <TabsContent value="credentials" className="mt-3 space-y-3">
          <SettingsSection title="ScreenScraper.fr" icon={<KeyRound className="w-3.5 h-3.5" />}>
            <div className="px-4 py-3">
              <p className="text-xs text-muted-foreground">Connect your account to download game artwork and metadata.</p>
            </div>
            <SettingsRow label="Username" description="Your ScreenScraper.fr account username.">
              <Input
                value={settings.screenscraper.user}
                onChange={(e) => update('screenscraper', { ...settings.screenscraper, user: e.target.value })}
                placeholder="screenscraper username"
                className="h-8 text-sm max-w-sm"
              />
            </SettingsRow>
            <SettingsRow label="Password" description={settings._credentialStatus?.screenscraper ? 'A password is stored. Leave blank to keep it unchanged.' : 'Enter your ScreenScraper.fr password.'}>
              <div className="flex items-center gap-2">
                <Input
                  type={showPasswords['ss_pass'] ? 'text' : 'password'}
                  value={settings.screenscraper.pass}
                  onChange={(e) => update('screenscraper', { ...settings.screenscraper, pass: e.target.value })}
                  placeholder={settings._credentialStatus?.screenscraper ? 'Password stored — enter to replace' : 'ScreenScraper password'}
                  className="h-8 text-sm max-w-sm"
                />
                <button onClick={() => togglePassword('ss_pass')} className="p-1 rounded hover:bg-muted" type="button">
                  {showPasswords['ss_pass'] ? <EyeOff className="w-3.5 h-3.5 text-muted-foreground" /> : <Eye className="w-3.5 h-3.5 text-muted-foreground" />}
                </button>
              </div>
            </SettingsRow>
          </SettingsSection>

          <IgdbCredentialsSection />
          <SteamGridCredentialsSection />

        </TabsContent>

        {/* ── Achievements ── */}
        <TabsContent value="achievements" className="mt-3 space-y-3">
          <SettingsSection title="RetroAchievements" icon={<Trophy className="w-3.5 h-3.5" />}>
            <div className="px-4 py-3">
              <p className="text-xs text-muted-foreground">Configure RetroAchievements for EmuHub. Players connect their own accounts from Profile.</p>
            </div>
            <SettingsRow label="Service setup" description="RetroAchievements account that owns the Web API key.">
              <Input
                value={settings.retroachievements.webApiUsername}
                onChange={(e) => update('retroachievements', { ...settings.retroachievements, webApiUsername: e.target.value })}
                placeholder="RetroAchievements username"
                className="h-8 text-sm max-w-sm"
              />
            </SettingsRow>
            <SettingsRow label="Web API Key" description={settings.retroachievements.webApiKeyConfigured ? 'A key is stored. Leave blank to keep it unchanged.' : 'Enter your RetroAchievements Web API key.'}>
              <div className="flex items-center gap-2">
                <Input
                  type={showPasswords['ra_web_api_key'] ? 'text' : 'password'}
                  value={settings.retroachievements.webApiKey}
                  onChange={(e) => update('retroachievements', { ...settings.retroachievements, webApiKey: e.target.value })}
                  placeholder={settings.retroachievements.webApiKeyConfigured ? 'Key stored — enter to replace' : 'Web API key'}
                  className="h-8 text-sm max-w-sm"
                />
                <button onClick={() => togglePassword('ra_web_api_key')} className="p-1 rounded hover:bg-muted" type="button">
                  {showPasswords['ra_web_api_key'] ? <EyeOff className="w-3.5 h-3.5 text-muted-foreground" /> : <Eye className="w-3.5 h-3.5 text-muted-foreground" />}
                </button>
              </div>
            </SettingsRow>
            <SettingsRow
              label="Achievement play"
              description="Allow linked players to earn achievements on supported systems. Other launches keep their normal emulator."
            >
              <div className="flex items-center gap-3">
                <Badge
                  variant={settings.retroachievements.runtimeCoreReady ? 'secondary' : 'outline'}
                  className={settings.retroachievements.runtimeCoreReady ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-600 dark:text-emerald-300' : 'text-muted-foreground'}
                >
                  {settings.retroachievements.supportMatrix
                    ? `${settings.retroachievements.supportMatrix.summary.ready} ready · ${settings.retroachievements.supportMatrix.summary.artifactReady} installed`
                    : settings.retroachievements.runtimeCoreReady ? 'Ready' : 'Setup needed'}
                </Badge>
                <Switch
                  checked={settings.retroachievements.runtimeEnabled}
                  disabled={!settings.retroachievements.runtimeCoreReady && !settings.retroachievements.runtimeEnabled}
                  onCheckedChange={(runtimeEnabled) => update('retroachievements', {
                    ...settings.retroachievements,
                    runtimeEnabled,
                  })}
                  aria-label="Enable qualified RetroAchievements runtimes"
                />
              </div>
            </SettingsRow>
            <SettingsRow label="Achievement popups" description="Detailed includes the challenge description. Compact shows the badge, title and points. Off hides popups without disabling achievements. Players can override this in their profile.">
              <AchievementPopups value={settings.retroachievements.popupStyle}
                onChange={(popupStyle) => update('retroachievements', { ...settings.retroachievements, popupStyle })} />
            </SettingsRow>
            {settings.retroachievements.supportMatrix && (
              <div className="border-t border-border px-4 py-3">
                <details className="group overflow-hidden rounded-md border border-border bg-background/25">
                  <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-3 py-2.5 text-xs font-medium marker:hidden">
                    <span>Supported systems</span>
                    <span className="text-[11px] text-muted-foreground">
                      {settings.retroachievements.supportMatrix.summary.ready} ready · {settings.retroachievements.supportMatrix.summary.artifactReady} installed
                    </span>
                  </summary>
                  <div className="max-h-80 overflow-y-auto border-t border-border px-2">
                    {settings.retroachievements.supportMatrix.systems.map((system) => (
                      <div key={system.systemId} className="flex items-center justify-between gap-4 border-b border-border/70 px-1 py-2 last:border-0">
                        <p className="min-w-0 truncate text-xs font-medium">{system.name}</p>
                        <Badge
                          variant="outline"
                          className={system.runtimeReady
                            ? 'shrink-0 border-emerald-500/30 bg-emerald-500/10 text-emerald-600 dark:text-emerald-300'
                            : system.artifactReady
                              ? 'shrink-0 border-sky-500/30 bg-sky-500/10 text-sky-700 dark:text-sky-300'
                              : 'shrink-0 text-muted-foreground'}
                        >
                          {retroAchievementsSupportLabel(system)}
                        </Badge>
                      </div>
                    ))}
                  </div>
                </details>
              </div>
            )}
          </SettingsSection>
        </TabsContent>

        <TabsContent value="users" className="mt-3 space-y-3">
          <AdminUserManager />
          <AccountAccessPolicySection
            value={settings.remoteAccess}
            onChange={(remoteAccess) => update('remoteAccess', remoteAccess)}
          />
          <SettingsSection title="PS5 LAN pairing" icon={<Users className="h-3.5 w-3.5" />}>
            <HouseholdPairing policyPending={dirty || saving} />
          </SettingsSection>
        </TabsContent>

        {/* ── Frontend ── */}
        <TabsContent value="frontend" className="mt-3 space-y-3">
          <SettingsSection title="Netplay" icon={<Users className="w-3.5 h-3.5" />}>
            <SettingsRow
              label="Web Player"
              description={netplayConfigured
                ? 'Let signed-in players host or join games. Turning this off leaves active games running.'
                : 'The lobby is not configured. Players need HTTPS, a Netplay game catalog and a relay.'}
            >
              <Switch
                aria-label="Web Player Netplay"
                checked={settings.netplay.webEnabled}
                disabled={saving || netplayConfigured === null}
                onCheckedChange={(webEnabled) => update('netplay', { ...settings.netplay, webEnabled })}
              />
            </SettingsRow>
            <SettingsRow
              label="Native clients"
              description="Reserved for future EmuHub lobbies. This does not change Netplay in RetroArch."
            >
              <Switch
                aria-label="Native client Netplay"
                checked={settings.netplay.nativeEnabled}
                disabled={saving || netplayConfigured === null}
                onCheckedChange={(nativeEnabled) => update('netplay', { ...settings.netplay, nativeEnabled })}
              />
            </SettingsRow>
          </SettingsSection>
          <SettingsSection title="Cloud Saves" icon={<Cloud className="w-3.5 h-3.5" />}>
            <SettingsRow
              label="Allow Cloud Saves"
              description="Master switch for signed-in player save synchronization. RetroAchievements remain independent and continue to work when this is off."
            >
              <Switch
                checked={settings.cloudSaves.enabled}
                onCheckedChange={(enabled) => update('cloudSaves', { ...settings.cloudSaves, enabled })}
              />
            </SettingsRow>
            <SettingsRow
              label="Retain Arcade Scores"
              description="Restore Arcade state for signed-in players so high scores survive between sessions."
            >
              <Switch
                checked={settings.arcadeSaves.enabled}
                onCheckedChange={(enabled) => update('arcadeSaves', { enabled })}
              />
            </SettingsRow>
            <SettingsRow
              label="Reset Arcade Scores"
              description="Delete every stored Arcade state and return games to a clean scoreboard."
            >
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-8 border-destructive/40 px-3 text-destructive hover:bg-destructive/10 hover:text-destructive"
                onClick={() => setConfirmArcadeReset(true)}
                disabled={resettingArcadeScores}
              >
                {resettingArcadeScores
                  ? <Loader2 className="mr-2 h-3.5 w-3.5 animate-spin" />
                  : <Trash2 className="mr-2 h-3.5 w-3.5" />}
                Reset scores
              </Button>
            </SettingsRow>
            <SettingsRow
              label="Save History"
              description="Keep the current save plus this many backups for each game and core. Lowering the limit removes older backups when you save settings."
            >
              <Select
                value={String(settings.cloudSaves.retentionPerGame)}
                onValueChange={(value) => update('cloudSaves', { ...settings.cloudSaves, retentionPerGame: Number(value) })}
              >
                <SelectTrigger className="h-8 w-52 text-sm" aria-label="Cloud save history">
                  <History className="mr-2 h-3.5 w-3.5 text-muted-foreground" />
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="1">Current only</SelectItem>
                  {Array.from({ length: 10 }, (_, i) => (
                    <SelectItem key={i} value={String(i + 2)}>Current + {i + 1} {i ? "backups" : "backup"}</SelectItem>
                  ))}
                  {settings.cloudSaves.retentionPerGame === 20 && <SelectItem value="20">Current + 19 backups</SelectItem>}
                </SelectContent>
              </Select>
            </SettingsRow>
          </SettingsSection>

          <SettingsSection title="Player Experience" icon={<Gamepad2 className="w-3.5 h-3.5" />}>
            <SettingsRow label="Player Debugging" description="Keep this off for normal use. Turn it on only when you want verbose player/runtime logging while troubleshooting.">
              <Switch checked={settings.emulatorDebug} onCheckedChange={(v) => update('emulatorDebug', v)} />
            </SettingsRow>
            <SettingsRow label="Auto Fullscreen" description="Automatically enter fullscreen when launching a game.">
              <Switch checked={settings.autoFullscreen} onCheckedChange={(v) => update('autoFullscreen', v)} />
            </SettingsRow>
            <SettingsRow label="Touch Controls" description="Show on-screen touch gamepad on mobile devices.">
              <Switch checked={settings.enableTouch} onCheckedChange={(v) => update('enableTouch', v)} />
            </SettingsRow>
            {settings.enableTouch && (
              <SettingsRow label="Touch Control Style" description="System Artwork uses the matching iOS controller design in supported mobile web players.">
                <div className="flex items-center gap-3">
                  <a href="/controller-art-preview.html" target="_blank" rel="noopener noreferrer" className="text-xs text-primary hover:underline">Preview</a>
                  <Select
                    value={settings.touchpadStyle}
                    onValueChange={(v) => update('touchpadStyle', v as AppSettings['touchpadStyle'])}
                  >
                    <SelectTrigger className="h-8 text-sm w-40">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="system-artwork">System Artwork</SelectItem>
                      <SelectItem value="simple">Simple</SelectItem>
                      <SelectItem value="modern">Modern</SelectItem>
                      <SelectItem value="n64">N64</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </SettingsRow>
            )}
          </SettingsSection>

          <SettingsSection title="Media" icon={<Volume2 className="w-3.5 h-3.5" />}>
            <SettingsRow label="Frontend Media Audio" description="Enable audio for system menu and game menu preview videos. Disable this for silent cabinet browsing.">
              <Switch checked={settings.mediaAudioEnabled !== false} onCheckedChange={(v) => update('mediaAudioEnabled', v)} />
            </SettingsRow>
            <SettingsRow label="Video Volume" description="Volume for system menu and game menu preview videos when frontend media audio is enabled (0–100).">
              <Input
                type="number"
                min="0"
                max="100"
                value={settings.videoVolume}
                onChange={(e) => update('videoVolume', e.target.value)}
                className="h-8 text-sm w-20"
              />
            </SettingsRow>
            <SettingsRow
              label="System Wheel Corner Art"
              description="Show the small platform artwork in the lower-left corner of the main system wheel."
            >
              <Switch
                checked={settings.systemWheelCornerArtEnabled !== false}
                onCheckedChange={(v) => update('systemWheelCornerArtEnabled', v)}
              />
            </SettingsRow>
            <SettingsRow
              label="Normalize System Wheel Logos"
              description="Fit scraped and uploaded system logos to one consistent display area."
            >
              <Switch
                checked={settings.systemWheelLogoNormalizationEnabled !== false}
                onCheckedChange={(v) => update('systemWheelLogoNormalizationEnabled', v)}
              />
            </SettingsRow>
            <SettingsRow
              label="Normalize Game Wheel Logos"
              description="Fit game logos to the same display area; disabled by default to preserve original artwork sizing."
            >
              <Switch
                checked={settings.gameWheelLogoNormalizationEnabled === true}
                onCheckedChange={(v) => update('gameWheelLogoNormalizationEnabled', v)}
              />
            </SettingsRow>
            <SettingsRow
              label="Per-Game Wallpapers"
              description="Experimental. When enabled, the game wheel uses each game's background art as the full wallpaper when that game has a local/scraped background file. Off keeps the current fixed system wallpaper."
            >
              <Switch
                checked={settings.gameWheelPerGameWallpapersEnabled === true}
                onCheckedChange={(v) => update('gameWheelPerGameWallpapersEnabled', v)}
              />
            </SettingsRow>
            <SettingsRow
              label="Wheel Preview Videos"
              description="Enable or disable preview videos on both the main system wheel and game wheels."
            >
              <Switch
                checked={settings.gameWheelPreviewVideosEnabled !== false}
                onCheckedChange={(v) => update('gameWheelPreviewVideosEnabled', v)}
              />
            </SettingsRow>
            <SettingsRow
              label="Game Preview Screenshot Time"
              description="Seconds to show a game's screenshot before its preview video starts and fades in. System-wheel videos still start immediately."
            >
              <Input
                type="number"
                min={1}
                max={30}
                step={1}
                value={settings.gameWheelPreviewDelaySeconds}
                onChange={(event) => update('gameWheelPreviewDelaySeconds', event.target.value)}
                className="h-9 w-24"
                aria-label="Game preview screenshot seconds"
              />
            </SettingsRow>
            <details className="group border-t border-border/60">
              <summary className="flex h-10 cursor-pointer list-none items-center px-3.5 text-xs font-medium marker:hidden">Advanced details</summary>
              <div className="space-y-3 border-t border-border/60 px-3.5 py-3">
              <p className="text-xs text-muted-foreground">Refresh frontend media or optimize existing wallpapers. Library-wide optimization is under Library → Media Maintenance.</p>
              <div className="flex flex-wrap gap-2">
                <Button type="button" variant="outline" size="sm" onClick={handleRefreshFrontendMedia} className="active:scale-95 transition-transform">
                  <RefreshCw className="w-4 h-4 mr-2" />
                  Refresh Media Now
                </Button>
                <Button type="button" variant="outline" size="sm" onClick={handleClearFrontendCaches} className="active:scale-95 transition-transform">
                  <RotateCcw className="w-4 h-4 mr-2" />
                  Clear Frontend Caches
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => handleStartWallpaperOptimization('wallpapers')}
                  disabled={wallpaperOptimizeJob?.status === 'running'}
                  className="active:scale-95 transition-transform"
                >
                  {wallpaperOptimizeJob?.status === 'running' ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <Activity className="w-4 h-4 mr-2" />}
                  Optimize Existing Wallpapers
                </Button>
                {wallpaperOptimizeJob?.mode !== 'all' && wallpaperOptimizeJob?.status === 'running' && (
                  <Button type="button" variant="outline" size="sm" onClick={handleCancelWallpaperOptimization} className="active:scale-95 transition-transform">
                    <Trash2 className="w-4 h-4 mr-2" />
                    Stop Optimization
                  </Button>
                )}
              </div>
              {wallpaperOptimizeJob && wallpaperOptimizeJob.mode !== 'all' && <OptimizationJobStatus job={wallpaperOptimizeJob} />}
              </div>
            </details>
          </SettingsSection>

          <SettingsSection title="Display" icon={<Monitor className="w-3.5 h-3.5" />}>
            <DisplaySettings />
          </SettingsSection>
        </TabsContent>

        {/* ── Cores ── */}
        <TabsContent value="cores" className="mt-3 space-y-3">
          <SettingsSection title="Core Release Lane" icon={<Cpu className="w-3.5 h-3.5" />}>
            <div className="px-4 py-3">
              <p className="text-xs leading-relaxed text-muted-foreground">Choose the official EmulatorJS lane EmuHub checks and updates. Stable is recommended for normal installations; Latest and Nightly trade predictability for newer builds.</p>
            </div>
            <SettingsRow label="Selected Lane" description="Dashboard update checks and Update Cores use this lane.">
              <Select value={settings.coreChannel} onValueChange={(value) => update('coreChannel', value as AppSettings['coreChannel'])}>
                <SelectTrigger className="h-8 w-44 text-sm">
                  <SelectValue>
                    {settings.coreChannel === 'stable'
                      ? 'Stable'
                      : settings.coreChannel === 'latest'
                        ? 'Latest'
                        : 'Nightly'}
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="stable">Stable (recommended)</SelectItem>
                  <SelectItem value="latest">Latest</SelectItem>
                  <SelectItem value="nightly">Nightly</SelectItem>
                </SelectContent>
              </Select>
            </SettingsRow>
            <SettingsRow label="Prefer Threaded Builds" description="Use threaded variants for newly generated configs when supported. Per-system Config choices still take priority and survive scans.">
              <Switch checked={settings.useThreadedCoresByDefault} onCheckedChange={(value) => update('useThreadedCoresByDefault', value)} />
            </SettingsRow>
          </SettingsSection>

          <CDNCoresSection />

          <SettingsSection title="Core Configuration" icon={<Cpu className="w-3.5 h-3.5" />}>
            <SettingsRow label="Enable Extra Cores" description="Access additional libretro cores beyond the default EmulatorJS set.">
              <Switch checked={settings.enableExtraCores} onCheckedChange={(v) => update('enableExtraCores', v)} />
            </SettingsRow>
          </SettingsSection>

          {settings.enableExtraCores && <ExtraCoresSection />}
        </TabsContent>

        {/* ── Network & Proxy ── */}
        <TabsContent value="network" className="mt-3 space-y-3">
          <SettingsSection title="Automated Abuse Protection" icon={<ShieldAlert className="w-3.5 h-3.5" />}>
            <div className="px-4 py-3">
              <p className="text-xs text-muted-foreground">Detect and block malicious requests before they reach EmuHub services.</p>
            </div>
            <SettingsRow
              label="Auto-block malicious probe IPs"
              description="Adds the trusted public client IP to Access → Blocked IPs. LAN, link-local, and management-console addresses are never auto-blocked."
            >
              <div className="flex items-center gap-2">
                <Badge variant={settings.security.autoBlockMaliciousProbes ? 'destructive' : 'outline'} className="text-xs">
                  {settings.security.autoBlockMaliciousProbes ? 'Armed' : 'Off'}
                </Badge>
                <Switch
                  checked={settings.security.autoBlockMaliciousProbes}
                  onCheckedChange={(value) => update('security', { ...settings.security, autoBlockMaliciousProbes: value })}
                />
              </div>
            </SettingsRow>
            <div className="flex items-start gap-2 border-t border-border/60 px-4 py-3 text-xs leading-relaxed text-muted-foreground">
              <AlertCircle className="mt-0.5 size-4 shrink-0 text-amber-500" />
              <p>EmuHub trusts client-address headers only from configured reverse-proxy socket peers. Keep <code className="rounded bg-muted px-1 py-0.5 text-[11px]">TRUSTED_PROXY_IPS</code> accurate so spoofed headers cannot frame another address.</p>
            </div>
          </SettingsSection>

          <SettingsSection title="Frontend Shortcut" icon={<Monitor className="w-3.5 h-3.5" />}>
            <div className="px-4 py-3">
              <p className="text-xs text-muted-foreground">Choose where the management sidebar opens EmuHub.</p>
            </div>
            <SettingsRow label="Preferred Frontend URL" description="A complete HTTP or HTTPS address; credentials and non-web schemes are rejected by the server.">
              <Input
                type="url"
                value={settings.frontendLinkUrl}
                onChange={(event) => update('frontendLinkUrl', event.target.value)}
                placeholder="https://emuhub.example.com"
                className="h-8 w-72 max-w-[42vw] text-sm"
              />
            </SettingsRow>
            <SettingsRow label="Automatic Fallback" description="Used when the preferred URL is blank.">
              <code className="max-w-72 truncate rounded bg-muted px-2 py-1 font-mono text-xs text-muted-foreground">
                {runtime.frontendUrl || 'Current host and frontend port'}
              </code>
            </SettingsRow>
          </SettingsSection>

          <details className="group overflow-hidden rounded-lg border border-border bg-card">
            <summary className="flex h-10 cursor-pointer list-none items-center px-3.5 text-xs font-semibold marker:hidden">Advanced proxy details</summary>
            <div className="space-y-3 border-t border-border p-3">
          <SettingsSection title="Reverse Proxy Configuration" icon={<Shield className="w-3.5 h-3.5" />}>
            <div className="px-4 py-3">
              <p className="text-xs text-muted-foreground leading-relaxed">
                When running behind a reverse proxy (Nginx, Traefik, Caddy), configure the environment variables below in your <code className="px-1 py-0.5 bg-muted rounded text-[11px]">docker-compose.yml</code> to ensure correct URL generation and cross-service linking.
              </p>
            </div>
            <SettingsRow label="FRONTEND_PUBLIC_URL" description="Full public URL of the frontend (e.g., https://emuhub.example.com). Set this when behind a reverse proxy.">
              <code className="text-xs px-2 py-1 bg-muted rounded font-mono text-muted-foreground">
                {runtime.frontendUrl || 'Not set'}
              </code>
            </SettingsRow>
            <SettingsRow label="MANAGEMENT_PUBLIC_URL" description="Full public URL of the admin panel (e.g., https://admin.emuhub.example.com). Set this when the management port differs from the public URL.">
              <code className="text-xs px-2 py-1 bg-muted rounded font-mono text-muted-foreground">
                {runtime.managementUrl || 'Not set'}
              </code>
            </SettingsRow>
            <SettingsRow label="CORS_ORIGIN" description="Restrict cross-origin requests to the frontend. Leave empty to disable CORS (default). Set to your public URL for strict mode.">
              <code className="text-xs px-2 py-1 bg-muted rounded font-mono text-muted-foreground">env var</code>
            </SettingsRow>
            <SettingsRow label="Administrator sign-in" description="The built-in administrator account and secure session protect the management console. No separate ADMIN_PASSWORD environment variable is used.">
              <Badge variant="default" className="text-xs">Account login active</Badge>
            </SettingsRow>
            <SettingsRow label="TRUSTED_PROXY_IPS" description="Comma-separated proxy socket addresses allowed to supply real-client IP headers for login throttling and visitor attribution.">
              <div className="flex max-w-md flex-wrap items-center justify-end gap-1.5">
                {networkDeployment.trustedProxyIps.length > 0
                  ? networkDeployment.trustedProxyIps.map(ip => (
                    <code key={ip} className="rounded border border-border bg-muted px-2 py-1 font-mono text-[11px] text-foreground">{ip}</code>
                  ))
                  : <Badge variant="outline" className="text-xs">None configured</Badge>}
              </div>
            </SettingsRow>
            <div className="px-4 py-3 text-xs leading-relaxed text-muted-foreground">
              Define these peers once under <code className="rounded bg-muted px-1 py-0.5 text-[11px]">x-emuhub-env</code> in <code className="rounded bg-muted px-1 py-0.5 text-[11px]">docker-compose.yml</code>; both EmuHub services inherit them. Use only the IP address that directly connects from Nginx, Caddy, or Traefik to EmuHub—never a visitor address. Loopback is trusted automatically.
            </div>
          </SettingsSection>
            </div>
          </details>

          <SettingsSection title="LAN HTTPS" icon={<Shield className="w-3.5 h-3.5" />}>
            <div className="px-4 py-3 space-y-2">
              <div className="flex items-start gap-2 text-xs text-muted-foreground leading-relaxed">
                <AlertCircle className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
                <p>Offer secure local addresses without disabling HTTP.</p>
              </div>
            </div>
            <SettingsRow label="Enable LAN HTTPS" description="Start an additional HTTPS listener without disabling the regular HTTP port.">
              <Switch
                checked={settings.network.lanHttpsEnabled}
                onCheckedChange={(v) => update('network', { ...settings.network, lanHttpsEnabled: v })}
              />
            </SettingsRow>
            <SettingsRow label="LAN certificate names" description="Comma-separated LAN IPs or hostnames users actually type. EmuHub regenerates its self-signed certificate only when a required name is missing.">
              <Input
                className="h-8 w-72 max-w-[42vw] font-mono text-xs"
                value={settings.network.lanHttpsHosts}
                onChange={(event) => update('network', { ...settings.network, lanHttpsHosts: event.target.value })}
                placeholder="192.168.1.50, emuhub.local"
              />
            </SettingsRow>
            <SettingsRow label="Frontend HTTPS Port" description="Direct LAN player URL, usually https://server-ip:8443.">
              <Input
                className="w-24 h-8 text-xs"
                value={settings.network.frontendHttpsPort}
                onChange={(e) => update('network', { ...settings.network, frontendHttpsPort: e.target.value })}
              />
            </SettingsRow>
            <SettingsRow label="Admin HTTPS Port" description="Optional HTTPS admin URL for LAN setup/testing.">
              <Input
                className="w-24 h-8 text-xs"
                value={settings.network.managementHttpsPort}
                onChange={(e) => update('network', { ...settings.network, managementHttpsPort: e.target.value })}
              />
            </SettingsRow>
            <SettingsRow label="Trust certificate" description="Download the generated public certificate and trust it once on each LAN client to remove repeat browser warnings.">
              {runtime.lanHttpsEnabled ? (
                <Button variant="outline" size="sm" asChild>
                  <a href={`${API_BASE}/api/admin/network/lan-certificate`} download="emuhub-local.crt">
                    <Download className="mr-2 size-3.5" />
                    Download certificate
                  </a>
                </Button>
              ) : <Badge variant="outline" className="text-xs">Enable and restart first</Badge>}
            </SettingsRow>
            <SettingsRow label="HTTP Redirect" description="Leave this off when using nginx-proxy-manager; HTTP stays available for proxy traffic.">
              <Select
                value={settings.network.httpsRedirectMode}
                onValueChange={(v) => update('network', { ...settings.network, httpsRedirectMode: v as AppSettings['network']['httpsRedirectMode'] })}
              >
                <SelectTrigger className="w-36 h-8 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">No redirect</SelectItem>
                  <SelectItem value="frontend">Frontend only</SelectItem>
                  <SelectItem value="management">Admin only</SelectItem>
                  <SelectItem value="all">Both</SelectItem>
                </SelectContent>
              </Select>
            </SettingsRow>
            <SettingsRow label="Current LAN HTTPS" description="Runtime state from this server process.">
              <Badge variant={runtime.lanHttpsEnabled ? 'default' : 'outline'} className="text-xs">
                {runtime.lanHttpsEnabled
                  ? `On :${runtime.frontendHttpsPort || settings.network.frontendHttpsPort}`
                  : 'Off'}
              </Badge>
            </SettingsRow>
          </SettingsSection>

          <details className="group overflow-hidden rounded-lg border border-border bg-card">
            <summary className="flex h-10 cursor-pointer list-none items-center px-3.5 text-xs font-semibold marker:hidden">Deployment templates and headers</summary>
            <div className="space-y-3 border-t border-border p-3">
          <SettingsSection title="Required Reverse Proxy Headers">
            <div className="px-4 py-3 space-y-3">
              <p className="text-xs text-muted-foreground leading-relaxed">
                EmuHub uses <code className="px-1 py-0.5 bg-muted rounded text-[11px]">SharedArrayBuffer</code> for multi-threaded emulator modes and the bundled ScummVM runtime. Your reverse proxy must forward these headers:
              </p>
              <div className="rounded-md bg-muted/50 border border-border p-3 font-mono text-[11px] space-y-1 text-muted-foreground">
                <p>Cross-Origin-Embedder-Policy: require-corp</p>
                <p>Cross-Origin-Opener-Policy: same-origin</p>
              </div>
              <p className="text-xs text-muted-foreground leading-relaxed">
                EmuHub sets the isolation headers itself. Use the matching proxy block below and add that proxy's exact socket IP to <code className="rounded bg-muted px-1 py-0.5 text-[11px]">TRUSTED_PROXY_IPS</code>.
              </p>
              <CopyableCodeBlock title="Nginx / Nginx Proxy Manager advanced configuration" text={NGINX_PROXY_CONFIG} />
              <CopyableCodeBlock title="Caddyfile — automatic HTTPS and renewal" text={CADDY_PROXY_CONFIG} />
              <CopyableCodeBlock title="Traefik Docker labels" text={TRAEFIK_PROXY_CONFIG} />
            </div>
          </SettingsSection>

          <SettingsSection title="Security Headers">
            <div className="px-4 py-3 space-y-2">
              <p className="text-xs text-muted-foreground leading-relaxed">
                The frontend automatically sets these security headers:
              </p>
              <div className="space-y-1">
                {[
                  ['Content-Security-Policy', 'Restricts script/style/media sources to same-origin'],
                  ['X-Content-Type-Options', 'nosniff — prevents MIME-type sniffing'],
                  ['Referrer-Policy', 'strict-origin-when-cross-origin'],
                  ['Permissions-Policy', 'Disables camera, microphone, geolocation, payment'],
                  ['X-Frame-Options', 'SAMEORIGIN (via CSP frame-ancestors)'],
                  ['COEP/COOP', 'Cross-origin isolation for SharedArrayBuffer'],
                ].map(([header, desc]) => (
                  <div key={header} className="flex items-start gap-2 text-xs">
                    <Check className="w-3.5 h-3.5 text-green-500 shrink-0 mt-0.5" />
                    <div>
                      <span className="font-medium font-mono">{header}</span>
                      <span className="text-muted-foreground ml-1">— {desc}</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </SettingsSection>

          <DockerComposeGenerator />
            </div>
          </details>
        </TabsContent>

      </Tabs>

      <AlertDialog
        open={confirmArcadeReset}
        onOpenChange={(open) => { if (!resettingArcadeScores) setConfirmArcadeReset(open); }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Reset every stored Arcade score?</AlertDialogTitle>
            <AlertDialogDescription>
              This permanently deletes Arcade states for all players. Open games are blocked from restoring the deleted scores.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={resettingArcadeScores}>Keep scores</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              disabled={resettingArcadeScores}
              onClick={(event) => {
                event.preventDefault();
                void handleResetArcadeScores();
              }}
            >
              {resettingArcadeScores && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Reset scores
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

    </div>
  );
}

/* ── Docker Compose Generator ── */

function DockerComposeGenerator() {
  const [yaml, setYaml] = useState('');
  const [image, setImage] = useState('');
  const [loading, setLoading] = useState(false);
  const [copied, setCopied] = useState(false);

  const generate = async () => {
    setLoading(true);
    setYaml('');
    setCopied(false);
    try {
      const imageRef = image.trim();
      const query = imageRef ? `?${new URLSearchParams({ image: imageRef })}` : '';
      const res = await fetch(`${API_BASE}/api/admin/generate-compose${query}`);
      if (!res.ok) {
        const body = await res.json().catch(() => null);
        throw new Error(body?.error || 'Could not generate Docker Compose');
      }
      const text = await res.text();
      if (imageRef && text.split('\n').filter(line => line === `    image: "${imageRef}"`).length !== 2) {
        throw new Error('This server did not apply the requested image. No Compose file was generated.');
      }
      setYaml(text);
    } catch (err: unknown) {
      toast({ title: 'Generation failed', description: errorMessage(err, 'Could not generate Docker Compose'), variant: 'destructive' });
    } finally {
      setLoading(false);
    }
  };

  const copyToClipboard = async () => {
    await writeClipboardText(yaml);
    setCopied(true);
    toast({ title: 'Copied!', description: 'Docker Compose YAML copied to clipboard.' });
    setTimeout(() => setCopied(false), 2000);
  };

  const downloadFile = () => {
    const blob = new Blob([yaml], { type: 'text/yaml' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'docker-compose.yml';
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <SettingsSection title="Docker Compose Generator" icon={<FileCode className="w-3.5 h-3.5" />}>
      <div className="px-4 py-3 space-y-3">
        <p className="text-xs text-muted-foreground">
          Generate a docker-compose.yml with volume mappings for all supported systems. Active ROM directories are uncommented; others are commented out for easy enabling.
        </p>
        <label className="block max-w-lg space-y-1.5 text-sm font-medium">
          <span>Published image (optional)</span>
          <Input
            value={image}
            onChange={event => { setImage(event.target.value); setYaml(''); }}
            placeholder="publisher/emuhub:version"
            aria-describedby="compose-image-help"
            maxLength={384}
            disabled={loading}
          />
          <span id="compose-image-help" className="block text-xs font-normal text-muted-foreground">
            Use a reviewed tag or digest. Leave blank to build from source.
          </span>
        </label>
        <Button variant="outline" size="sm" onClick={generate} disabled={loading} className="active:scale-95 transition-transform">
          {loading ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <FileCode className="w-4 h-4 mr-2" />}
          Generate docker-compose.yml
        </Button>
        {yaml && (
          <div className="space-y-2">
            <div className="flex gap-2">
              <Button variant="outline" size="sm" onClick={copyToClipboard} className="active:scale-95 transition-transform">
                {copied ? <CheckCheck className="w-4 h-4 mr-2" /> : <Copy className="w-4 h-4 mr-2" />}
                {copied ? 'Copied!' : 'Copy to Clipboard'}
              </Button>
              <Button variant="outline" size="sm" onClick={downloadFile} className="active:scale-95 transition-transform">
                <Download className="w-4 h-4 mr-2" />
                Download
              </Button>
            </div>
            <textarea
              value={yaml}
              readOnly
              spellCheck={false}
              className="h-80 w-full resize-y rounded border border-border bg-muted/50 p-3 font-mono text-xs leading-relaxed text-foreground outline-none selection:bg-primary/30"
              aria-label="Generated docker compose YAML"
            />
          </div>
        )}
      </div>
    </SettingsSection>
  );
}

/* ── Reusable layout components ── */

function CopyableCodeBlock({ title, text }: { title: string; text: string }) {
  const [copied, setCopied] = useState(false);
  const resetTimer = useRef<number | null>(null);

  useEffect(() => () => {
    if (resetTimer.current !== null) window.clearTimeout(resetTimer.current);
  }, []);

  const copy = async () => {
    await writeClipboardText(text);
    setCopied(true);
    toast({ title: 'Copied', description: `${title} copied to the clipboard.` });
    if (resetTimer.current !== null) window.clearTimeout(resetTimer.current);
    resetTimer.current = window.setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="relative overflow-hidden rounded-md border border-border bg-muted/50">
      <div className="flex min-h-10 items-center border-b border-border/70 px-3 pr-12 text-[11px] font-medium text-foreground">
        {title}
      </div>
      <Button
        type="button"
        variant="ghost"
        size="icon"
        onClick={copy}
        className="absolute right-1.5 top-1.5 size-7"
        aria-label={`Copy ${title}`}
        title={`Copy ${title}`}
      >
        {copied ? <CheckCheck className="size-3.5 text-green-500" /> : <Copy className="size-3.5" />}
      </Button>
      <pre className="max-h-72 overflow-auto whitespace-pre-wrap p-3 pr-10 font-mono text-[11px] leading-relaxed text-muted-foreground"><code>{text}</code></pre>
    </div>
  );
}

function SettingsSection({ title, children, icon }: { title: string; children: React.ReactNode; icon?: React.ReactNode }) {
  return (
    <section className="overflow-hidden rounded-lg border border-border bg-card">
      <h2 className="flex h-10 items-center gap-2 border-b border-border px-3.5 text-sm font-semibold tracking-tight text-foreground">
        <span className="text-muted-foreground">{icon || <SettingsIcon className="h-3.5 w-3.5" />}</span>
        {title}
      </h2>
      <div className="divide-y divide-border/60">
        {children}
      </div>
    </section>
  );
}

function SettingsRow({ label, description, children }: { label: string; description: string; children: React.ReactNode }) {
  return (
    <div className="flex min-h-[58px] flex-col items-start justify-between gap-2 px-3.5 py-2.5 sm:flex-row sm:items-center sm:gap-5">
      <div className="min-w-0">
        <p className="text-xs font-semibold">{label}</p>
        <p className="mt-0.5 text-[11px] leading-4 text-muted-foreground">{description}</p>
      </div>
      <div className="w-full shrink-0 sm:w-auto">{children}</div>
    </div>
  );
}

function AccountAccessPolicySection({
  value,
  onChange,
}: {
  value: AppSettings['remoteAccess'];
  onChange: (value: AppSettings['remoteAccess']) => void;
}) {
  return (
    <SettingsSection title="Frontend & API Access" icon={<Shield className="h-3.5 w-3.5" />}>
      <div className="border-b border-border/50 px-3.5 py-2 text-[11px] text-muted-foreground">
        Player access policy for web and client APIs. Admin routes always require an administrator.
      </div>
      <SettingsRow label="Player Sign-in Policy" description="Applied by both the web interface and the server data boundary, including ROM and player assets.">
        <Select value={value.policy} onValueChange={(policy) => onChange({ ...value, policy: policy as AppSettings['remoteAccess']['policy'] })}>
          <SelectTrigger className="h-9 w-72 max-w-[46vw] text-sm"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="anonymous_play">No login required</SelectItem>
            <SelectItem value="public_browse_auth_to_play">Browse as guest; sign in to play</SelectItem>
            <SelectItem value="auth_required">Sign in for all library access</SelectItem>
          </SelectContent>
        </Select>
      </SettingsRow>
      <div className="grid divide-y divide-border/60 border-b border-border/50 sm:grid-cols-3 sm:divide-x sm:divide-y-0">
        {([
          ['accessTokenTtlMinutes', 'Access session', 'minutes', 5, 240],
          ['refreshTokenTtlDays', 'Remember device', 'days', 1, 365],
          ['launchTokenTtlMinutes', 'Launch link', 'minutes', 1, 60],
        ] as const).map(([key, label, unit, min, max]) => (
          <label key={key} className="flex items-center justify-between gap-3 px-3.5 py-2.5">
            <span className="min-w-0">
            <span className="block text-xs font-medium">{label}</span>
            <span className="mt-0.5 block text-[11px] text-muted-foreground">Lifetime in {unit}</span>
            </span>
            <Input type="number" min={min} max={max} value={value[key]} onChange={(event) => onChange({ ...value, [key]: event.target.value })} className="h-8 w-20 shrink-0 text-sm" />
          </label>
        ))}
      </div>
      <div className="px-3.5 py-3">
        <div className="mb-2">
          <p className="text-xs font-medium">Allowed clients</p>
          <p className="mt-0.5 text-[11px] text-muted-foreground">Enable only the clients you use.</p>
        </div>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {([
            ['ios', 'iOS'],
            ['android', 'Android'],
            ['web', 'Web'],
            ['webos', 'LG webOS'],
            ['firetv', 'Fire TV'],
            ['desktop-windows', 'Windows Desktop'],
            ['desktop-macos', 'Mac Desktop'],
            ['ps5-native', 'PS5 (LAN only)'],
          ] as const).map(([clientKey, label]) => (
            <label key={clientKey} className="flex items-center justify-between gap-3 rounded-md border border-border/60 bg-muted/15 px-2.5 py-2 text-xs">
              <span>{label}</span>
              <Switch checked={value.allowedClients[clientKey]} onCheckedChange={(checked) => onChange({
                ...value,
                allowedClients: { ...value.allowedClients, [clientKey]: checked },
              })} />
            </label>
          ))}
        </div>
        <label className="mt-3 flex items-center justify-between gap-3 rounded-md border border-border/60 bg-muted/15 px-2.5 py-2 text-xs">
          <span>
            <span className="block">Require PS5 sign-in</span>
            <span className="mt-0.5 block text-[11px] text-muted-foreground">Dedicated PS5 files stay LAN-only. A client name or User-Agent is not a login.</span>
          </span>
          <Switch checked={value.ps5RequireLogin} disabled={!value.allowedClients['ps5-native']} onCheckedChange={(checked) => onChange({
            ...value,
            ps5RequireLogin: checked,
          })} />
        </label>
      </div>
    </SettingsSection>
  );
}

/* ── CDN Cores Section ── */

interface CDNCore {
  systemId: string | null;
  coreName: string;
  present: boolean;
  channel: string;
  extraAlternative: { core: string; enabled: boolean; downloaded: boolean } | null;
  variants?: { threaded?: boolean; nonThreaded?: boolean; threadOnly?: boolean };
}

function CDNCoresSection() {
  const [cores, setCores] = useState<CDNCore[]>([]);
  const [loading, setLoading] = useState(true);
  const [channel, setChannel] = useState('');

  useEffect(() => {
    fetch(`${API_BASE}/api/admin/cdn-core-status`)
      .then(r => r.json())
      .then(data => {
        if (data.success) {
          setCores(data.cores);
          setChannel(data.channel);
        }
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  const presentCount = cores.filter(c => c.present).length;
  const sortedCores = useMemo(() => (
    [...cores].sort((left, right) =>
      getCoreName(left.coreName, left.systemId).localeCompare(getCoreName(right.coreName, right.systemId))
      || left.coreName.localeCompare(right.coreName)
      || String(left.systemId || '').localeCompare(String(right.systemId || ''))
    )
  ), [cores]);

  return (
    <SettingsSection title="EmulatorJS CDN Cores" icon={<Cpu className="w-3.5 h-3.5" />}>
      <div className="px-4 py-3 space-y-3">
        <p className="text-xs text-muted-foreground">
          Official emulator cores from the EmulatorJS CDN ({channel || 'stable'} channel). These are downloaded automatically during setup.
        </p>
        {loading ? (
          <div className="flex items-center gap-2 py-2 text-sm text-muted-foreground">
            <Loader2 className="w-4 h-4 animate-spin" /> Loading…
          </div>
        ) : (
          <>
            <div className="text-xs text-muted-foreground">
              {presentCount}/{cores.length} cores installed
            </div>
            <div className="max-h-64 overflow-y-auto divide-y divide-border/50 rounded border border-border/50">
              {sortedCores.map(core => (
                <div key={`${core.systemId || 'core'}:${core.coreName}`} className="flex items-center justify-between px-3 py-1.5 gap-3">
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium truncate flex items-center gap-1.5">
                      {getCoreName(core.coreName, core.systemId)}
                      <span className="font-mono text-[10px] text-muted-foreground">({core.coreName})</span>
                      {isBetaCore(core.coreName) && (
                        <span className="text-[9px] px-1.5 py-0.5 rounded border border-amber-500/30 bg-amber-500/10 text-amber-500">Beta</span>
                      )}
                      {core.variants?.threadOnly && (
                        <span className="text-[9px] px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-600">threaded only</span>
                      )}
                      {core.variants?.threaded && core.variants?.nonThreaded && (
                        <span className="text-[9px] px-1.5 py-0.5 rounded bg-muted text-muted-foreground">thread variant</span>
                      )}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {core.extraAlternative && core.extraAlternative.core !== core.coreName && (
                      <span className="text-[10px] text-muted-foreground">
                        alt: {core.extraAlternative.core}
                        {core.extraAlternative.downloaded && (
                          <span className="ml-1 text-green-500">✓</span>
                        )}
                      </span>
                    )}
                    {core.present ? (
                      <Check className="w-3.5 h-3.5 text-green-500" />
                    ) : (
                      <AlertCircle className="w-3.5 h-3.5 text-destructive" />
                    )}
                  </div>
                </div>
              ))}
            </div>
          </>
        )}
      </div>
    </SettingsSection>
  );
}

/* ── Extra Cores ── */

interface ExtraCore {
  id: string;
  name: string;
  system: string;
  systemIds?: string[];
  isDefault: boolean;
  matchesCdnCore?: boolean;
  sameIdOverride?: boolean;
  enabled: boolean;
  downloaded: boolean;
  variants?: { threaded?: boolean; nonThreaded?: boolean; threadOnly?: boolean };
  availableVariants?: { threaded?: boolean; nonThreaded?: boolean };
}

function ExtraCoresSection() {
  const [cores, setCores] = useState<ExtraCore[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [search, setSearch] = useState('');
  const [error, setError] = useState('');
  const [downloading, setDownloading] = useState<Set<string>>(new Set());
  const [hideCdnDupes, setHideCdnDupes] = useState(true);
  const [updates, setUpdates] = useState<Record<string, { updateAvailable: boolean; reason?: string }>>({});
  const [checkingUpdates, setCheckingUpdates] = useState(false);
  const [upgradingAll, setUpgradingAll] = useState(false);

  const fetchCores = () => {
    setLoading(true);
    setError('');
    fetch(`${API_BASE}/api/admin/extra-cores`, { cache: 'no-store' })
      .then(r => r.json())
      .then(data => {
        if (data.success) setCores(data.cores);
        else setError(data.error || 'Failed to load');
      })
      .catch(e => setError(e.message))
      .finally(() => setLoading(false));
  };

  const checkForUpdates = async () => {
    setCheckingUpdates(true);
    try {
      const res = await fetch(`${API_BASE}/api/admin/extra-cores/check-updates`, { cache: 'no-store' });
      const data = await res.json();
      if (data.success || data.extraSuccess) setUpdates(data.updates || {});
    } catch {
      // Keep the existing core list visible when an update probe is unavailable.
    }
    setCheckingUpdates(false);
  };

  useEffect(() => { fetchCores(); }, []);

  const managedCores = useMemo(() => cores.filter(c => !isLockedCdnDefault(c)), [cores]);
  const enabledCount = managedCores.filter(c => c.enabled).length;
  const totalExtra = managedCores.length;
  const updateableCores = managedCores.filter(c => c.enabled && c.downloaded && updates[c.id]?.updateAvailable);

  const filtered = useMemo(() => {
    let result = managedCores;
    if (hideCdnDupes) {
      result = result.filter(c => !c.matchesCdnCore || isSameIdExtraCoreOverride(c) || !!c.sameIdOverride);
    }
    if (search) {
      const q = search.toLowerCase();
      result = result.filter(c =>
        c.name.toLowerCase().includes(q) ||
        c.system.toLowerCase().includes(q) ||
        c.id.toLowerCase().includes(q)
      );
    }
    return [...result].sort((left, right) => {
      const leftLabel = getExtraCoreLabel(left).title;
      const rightLabel = getExtraCoreLabel(right).title;
      return leftLabel.localeCompare(rightLabel) || left.id.localeCompare(right.id);
    });
  }, [managedCores, search, hideCdnDupes]);

  const toggleCore = async (coreId: string, enabled: boolean) => {
    const updated = cores.map(c => c.id === coreId ? { ...c, enabled } : c);
    setCores(updated);
    setSaving(true);
    try {
      const enabledCores = updated.filter(c => c.enabled && !isLockedCdnDefault(c)).map(c => c.id);
      await fetch(`${API_BASE}/api/admin/extra-cores/configure`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ cores: enabledCores }),
      });
    } catch {
      toast({ title: 'Failed to save', variant: 'destructive' });
    } finally {
      setSaving(false);
    }
  };

  const downloadCore = async (coreId: string, options: { silent?: boolean; refresh?: boolean } = {}) => {
    const { silent = false, refresh = true } = options;
    setDownloading(prev => new Set(prev).add(coreId));
    try {
      const res = await fetch(`${API_BASE}/api/admin/download-extra-core`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ coreId }),
      });
      const data = await res.json();
      if (data.success) {
        if (!silent) toast({ title: 'Core downloaded', description: `${coreId} is ready to use.` });
        setUpdates(prev => { const n = { ...prev }; delete n[coreId]; return n; });
        if (refresh) fetchCores();
        return true;
      } else {
        if (!silent) toast({ title: 'Download failed', description: data.error, variant: 'destructive' });
        return false;
      }
    } catch (err: unknown) {
      if (!silent) toast({ title: 'Download failed', description: errorMessage(err, 'Could not download core'), variant: 'destructive' });
      return false;
    } finally {
      setDownloading(prev => { const n = new Set(prev); n.delete(coreId); return n; });
    }
  };

  const upgradeAllCores = async () => {
    const targets = updateableCores.map(c => c.id);
    if (targets.length === 0) return;
    setUpgradingAll(true);
    let upgraded = 0;
    let failed = 0;
    try {
      for (const coreId of targets) {
        const ok = await downloadCore(coreId, { silent: true, refresh: false });
        if (ok) upgraded++;
        else failed++;
      }
      fetchCores();
      toast({
        title: failed > 0 ? 'Some core updates failed' : 'Cores updated',
        description: failed > 0
          ? `${upgraded}/${targets.length} updated, ${failed} failed.`
          : `${upgraded} core${upgraded === 1 ? '' : 's'} updated.`,
        variant: failed > 0 ? 'destructive' : undefined,
      });
    } finally {
      setUpgradingAll(false);
    }
  };

  function renderSystemTags(systems: string[]) {
    if (!systems?.length) return null;
    return (
      <div className="flex flex-wrap gap-1 mt-0.5">
        {systems.slice(0, 4).map((sys, i) => (
          <Badge key={i} variant="secondary" className="text-[9px] px-1.5 py-0 h-4 font-normal">
            {sys}
          </Badge>
        ))}
        {systems.length > 4 && (
          <span className="text-[9px] text-muted-foreground">+{systems.length - 4} more</span>
        )}
      </div>
    );
  }

  return (
    <SettingsSection title="Extra Cores (thec0de.com)" icon={<Cpu className="w-3.5 h-3.5" />}>
      <div className="px-4 py-3 space-y-3">
        <p className="text-xs text-muted-foreground">
          Additional libretro cores from thec0de.com. Enable individual cores, then download them to make their systems available.
        </p>
        <div className="flex flex-wrap gap-3 text-[10px] text-muted-foreground">
          <span className="inline-flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-primary inline-block" /> Default (CDN)</span>
          <span className="inline-flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-green-500 inline-block" /> Downloaded</span>
          <span className="inline-flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-amber-500 inline-block" /> Update available</span>
          <span className="inline-flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-destructive inline-block" /> Enabled, not downloaded</span>
          <span className="inline-flex items-center gap-1"><span className="text-[9px] px-1 py-0 rounded bg-muted">thread</span> Auto-downloads threaded variant</span>
        </div>
        {loading ? (
          <div className="flex items-center gap-2 py-4 text-sm text-muted-foreground">
            <Loader2 className="w-4 h-4 animate-spin" /> Loading available cores…
          </div>
        ) : error ? (
          <p className="text-sm text-destructive py-2">{error}</p>
        ) : (
          <>
            <div className="flex items-center gap-3">
              <div className="relative flex-1 max-w-sm">
                <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-muted-foreground" />
                <Input
                  value={search}
                  onChange={e => setSearch(e.target.value)}
                  placeholder="Search cores…"
                  className="h-8 text-sm pl-8"
                />
              </div>
              <button
                onClick={() => setHideCdnDupes(!hideCdnDupes)}
                className={`flex items-center gap-1 text-[10px] px-2 py-1 rounded border transition-colors ${
                  hideCdnDupes
                    ? 'bg-primary/10 border-primary/30 text-primary'
                    : 'bg-muted border-border text-muted-foreground'
                }`}
                title={hideCdnDupes ? 'Show CDN duplicates' : 'Hide CDN duplicates'}
              >
                <Filter className="w-3 h-3" />
                {hideCdnDupes ? 'CDN hidden' : 'Show all'}
              </button>
              <button
                onClick={checkForUpdates}
                disabled={checkingUpdates || upgradingAll}
                className="flex items-center gap-1 text-[10px] px-2 py-1 rounded border transition-colors bg-muted border-border text-muted-foreground hover:bg-accent"
                title="Check thec0de.com for newer core versions"
              >
                {checkingUpdates ? <Loader2 className="w-3 h-3 animate-spin" /> : <RefreshCw className="w-3 h-3" />}
                Check Updates
              </button>
              {updateableCores.length > 0 && (
                <button
                  onClick={upgradeAllCores}
                  disabled={upgradingAll || checkingUpdates}
                  className="flex items-center gap-1 text-[10px] px-2 py-1 rounded border transition-colors border-amber-500/50 text-amber-600 hover:bg-amber-500/10 disabled:opacity-60"
                  title={`Update ${updateableCores.length} changed extra core${updateableCores.length === 1 ? '' : 's'}`}
                >
                  {upgradingAll ? <Loader2 className="w-3 h-3 animate-spin" /> : <RefreshCw className="w-3 h-3" />}
                  Upgrade All ({updateableCores.length})
                </button>
              )}
              <span className="text-xs text-muted-foreground whitespace-nowrap">
                {enabledCount} of {totalExtra} enabled
                {saving && <Loader2 className="inline w-3 h-3 ml-1 animate-spin" />}
              </span>
            </div>
            <div className="max-h-80 overflow-y-auto divide-y divide-border/50 rounded border border-border/50 mt-2">
              {filtered.map(core => {
                const label = getExtraCoreLabel(core);
                const lockedDefault = isLockedCdnDefault(core);
                const sameIdOverride = isSameIdExtraCoreOverride(core) || !!core.sameIdOverride;
                return (
                <div key={core.id} className="flex items-center justify-between px-3 py-2 gap-3">
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium truncate flex items-center gap-1.5">
                      {label.title}
                      {label.showId && <span className="font-mono text-[10px] text-muted-foreground">({core.id})</span>}
                      {lockedDefault && (
                        <span className="ml-1 inline-block w-2 h-2 rounded-full bg-primary" title="Default CDN core" />
                      )}
                      {sameIdOverride && (
                        <span className="text-[9px] px-1.5 py-0.5 rounded bg-primary/10 text-primary">CDN override</span>
                      )}
                      {isBetaCore(core.id) && (
                        <span className="text-[9px] px-1.5 py-0.5 rounded border border-amber-500/30 bg-amber-500/10 text-amber-500">Beta</span>
                      )}
                      {core.enabled && !lockedDefault && core.downloaded && !updates[core.id]?.updateAvailable && (
                        <span className="ml-1 inline-block w-2 h-2 rounded-full bg-green-500" title="Downloaded — up to date" />
                      )}
                      {core.enabled && !lockedDefault && core.downloaded && updates[core.id]?.updateAvailable && (
                        <span className="ml-1 inline-block w-2 h-2 rounded-full bg-amber-500 animate-pulse" title={`Update available (${updates[core.id]?.reason || 'newer version'})`} />
                      )}
                      {core.enabled && !lockedDefault && !core.downloaded && (
                        <span className="ml-1 inline-block w-2 h-2 rounded-full bg-destructive" title="Not downloaded" />
                      )}
                      {core.variants?.threadOnly && (
                        <span className="text-[9px] px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-600">threaded only</span>
                      )}
                      {core.variants?.threaded && core.variants?.nonThreaded && (
                        <span className="text-[9px] px-1.5 py-0.5 rounded bg-muted text-muted-foreground">thread installed</span>
                      )}
                      {core.availableVariants?.threaded && !core.variants?.threaded && (
                        <span className="text-[9px] px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-600">thread available</span>
                      )}
                    </p>
                    {renderSystemTags(label.systemTags)}
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {core.enabled && !lockedDefault && core.downloaded && updates[core.id]?.updateAvailable && (
                      <Button
                        variant="outline"
                        size="sm"
                        className="h-7 px-2.5 text-xs gap-1.5 border-amber-500/50 text-amber-600 hover:bg-amber-500/10"
                        disabled={downloading.has(core.id)}
                        onClick={() => downloadCore(core.id)}
                      >
                        {downloading.has(core.id) ? (
                          <Loader2 className="w-3 h-3 animate-spin" />
                        ) : (
                          <RefreshCw className="w-3 h-3" />
                        )}
                        <span>Update</span>
                      </Button>
                    )}
                    {core.enabled && !lockedDefault && !core.downloaded && (
                      <Button
                        variant="outline"
                        size="sm"
                        className="h-7 px-2.5 text-xs gap-1.5"
                        disabled={downloading.has(core.id)}
                        onClick={() => downloadCore(core.id)}
                      >
                        {downloading.has(core.id) ? (
                          <Loader2 className="w-3 h-3 animate-spin" />
                        ) : (
                          <Download className="w-3 h-3" />
                        )}
                        <span>Download</span>
                      </Button>
                    )}
                    <Switch
                      checked={core.enabled || lockedDefault}
                      disabled={lockedDefault}
                      onCheckedChange={(v) => toggleCore(core.id, v)}
                    />
                  </div>
                </div>
              );
              })}
              {filtered.length === 0 && (
                <p className="text-sm text-muted-foreground py-4 text-center">No cores match your search.</p>
              )}
            </div>
          </>
        )}
      </div>
    </SettingsSection>
  );
}
