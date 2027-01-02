import { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { Link } from 'react-router-dom';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Progress } from '@/components/ui/progress';
import {
  AlertCircle,
  Check,
  ChevronDown,
  CircleCheckBig,
  Cpu,
  Download,
  Gamepad2,
  HardDrive,
  Image as ImageIcon,
  RefreshCw,
  ScanLine,
  Settings2,
  ShieldCheck,
  Trophy,
  Users,
} from 'lucide-react';
import { SYSTEMS } from '@/config/systems';
import PlatformIcon from '@/components/PlatformIcon';
import { type RetroAchievementsSupportMatrix } from '@/lib/retroachievementsSupport';
import { isWebNativeOnlySystem } from '@/lib/webNativeOnly';

const API_BASE = import.meta.env.VITE_API_BASE || '';

interface SystemSummary {
  id: string;
  name: string;
  gameCount: number;
  hasConfig: boolean;
}

interface ArchiveOnlySystem {
  id: string;
  archiveCount: number;
}

interface SetupStep {
  step: string;
  status: string;
  detail?: string;
  phaseId?: string | null;
}

interface CoreStatusEntry {
  core: string;
  present: boolean;
  source: 'cdn' | 'extra';
}

interface ActivityEvent {
  seq: number;
  ts: number;
  kind: string;
  message: string;
  phaseId?: string;
  transient?: boolean;
  progress?: {
    label?: string;
    current?: number;
    total?: number;
    percent?: number;
    item?: string;
  };
  transfer?: {
    id?: string;
    label?: string;
    state?: string;
    receivedBytes?: number;
    totalBytes?: number;
    percent?: number;
  };
  issues?: ActivityIssue | ActivityIssue[];
}

interface ActivityIssue {
  severity?: string;
  label?: string;
  detail?: string;
  affected?: string | string[];
}

interface DashboardBootstrap {
  systems?: SystemSummary[];
  archiveOnlySystems?: ArchiveOnlySystem[];
  coreStatus?: Record<string, CoreStatusEntry>;
  setupDone?: boolean | null;
  activeJob?: {
    id: string;
    status: string;
    mode?: string;
    steps?: SetupStep[];
    events?: ActivityEvent[];
  } | null;
}

interface ExtraCoreUpdateStatus {
  updateAvailable?: boolean;
  reason?: string | null;
}

interface ExtraCoreUpdatesResponse {
  success?: boolean;
  partial?: boolean;
  cdn?: {
    channel?: 'stable' | 'latest' | 'nightly';
    updateAvailable?: boolean | null;
    reason?: string | null;
    availableVersion?: string | null;
    newCoreFamilies?: string[];
  };
  updates?: Record<string, ExtraCoreUpdateStatus>;
  summary?: {
    checkFailed?: number;
    updatesAvailable?: number;
    extraUpdatesAvailable?: number;
    cdnUpdateAvailable?: boolean | null;
  };
}

interface AccountBootstrapStatus {
  bootstrapRequired?: boolean;
  userCount?: number;
  activeAdminCount?: number;
}

interface AdminAccountUser {
  id: string;
  username: string;
  nickname?: string;
  role?: 'admin' | 'player';
  status?: 'active' | 'disabled';
}

type RemoteAccessPolicy = 'anonymous_play' | 'public_browse_auth_to_play' | 'auth_required';

interface AdminSettingsSnapshot {
  coreChannel?: 'stable' | 'latest' | 'nightly';
  retroachievements?: {
    webApiKeyConfigured?: boolean;
    webApiUsername?: string;
    runtimeEnabled?: boolean;
    runtimeCoreReady?: boolean;
    runtimeAvailable?: boolean;
    supportMatrix?: RetroAchievementsSupportMatrix;
  };
  remoteAccess?: {
    policy?: RemoteAccessPolicy;
  };
}

interface MediaStorageSnapshot {
  systems?: Record<string, number>;
  mediaFiles?: Record<string, Record<'logos' | 'backgrounds' | 'corners' | 'videos', number>>;
  refreshing?: boolean;
}

type JobOutcome = 'idle' | 'running' | 'done' | 'error';
type JobMode = 'setup' | 'verify' | 'update-cores';
type AttentionSeverity = 'warning' | 'error';
type BackgroundLoadState = 'idle' | 'loading' | 'ready' | 'error';

interface AttentionItem {
  severity: AttentionSeverity;
  label: string;
  detail?: string;
  affected?: string;
}

let dashboardCache: DashboardBootstrap | null = null;
let dashboardCacheTs = 0;

function getCoreChannel(): 'stable' | 'latest' | 'nightly' {
  try {
    const raw = localStorage.getItem('emuhub_settings');
    const settings = raw ? JSON.parse(raw) : null;
    return settings?.coreChannel === 'latest' || settings?.coreChannel === 'nightly'
      ? settings.coreChannel
      : 'stable';
  } catch {
    return 'stable';
  }
}

function getProperSystemName(id: string): string {
  return SYSTEMS[id]?.name || id;
}

function isClientNativeBetaSystem(id: string): boolean {
  return isWebNativeOnlySystem(id)
    && SYSTEMS[id]?.releaseStatus === 'beta';
}

async function fetchJson<T>(path: string): Promise<T> {
  const response = await fetch(`${API_BASE}${path}`, { cache: 'no-store' });
  if (!response.ok) throw new Error(`Request failed with HTTP ${response.status}`);
  return response.json() as Promise<T>;
}

function updateCheckIsIncomplete(data: ExtraCoreUpdatesResponse): boolean {
  return data.success === false || data.partial === true || Number(data.summary?.checkFailed || 0) > 0;
}

function StepIcon({ status }: { status: string }) {
  if (status === 'ok') return <Check className="w-3.5 h-3.5 text-green-500 shrink-0 mt-0.5" />;
  if (status === 'error' || status === 'fail' || status === 'failed') return <AlertCircle className="w-3.5 h-3.5 text-destructive shrink-0 mt-0.5" />;
  if (status === 'warn' || status === 'warning') return <AlertCircle className="w-3.5 h-3.5 text-yellow-500 shrink-0 mt-0.5" />;
  return <span className="w-3.5 h-3.5 text-muted-foreground shrink-0 mt-0.5">—</span>;
}

const CONFIG_CHECK_PHASES = [
  { id: 'directories', label: 'Directories', matchers: ['Verify directories', 'Create '] },
  { id: 'cdn', label: 'CDN cores', matchers: ['Verify CDN cores', 'Refresh CDN cores'] },
  { id: 'extra', label: 'Extra cores', matchers: ['Verify extra cores', 'Refresh extra cores', 'Extra core:'] },
  { id: 'dolphin', label: 'Dolphin bundle', matchers: ['Verify Dolphin system bundle', 'Refresh Dolphin system bundle', 'dolphin-sys.zip', 'Checking Dolphin system bundle'] },
  { id: 'roms', label: 'ROMs and configs', matchers: ['ROM scan', 'Verify existing configs', 'Scan ', 'Scanning ROMs', 'Download missing cores'] },
  { id: 'configs', label: 'Config cleanup', matchers: ['Fix config emulator IDs', 'Validate config emulator IDs', 'Generate main.json'] },
  { id: 'assets', label: 'Assets and BIOS', matchers: ['Create art & bios directories', 'Check BIOS files'] },
  { id: 'theme', label: 'Theme restore', matchers: ['Apply theme selections'] },
  { id: 'runtime', label: 'Runtime patching', matchers: ['Repair emulator runtime', 'Patch emulator runtime'] },
];

const CORE_UPDATE_PHASES = [
  { id: 'cdn', label: 'CDN runtime and cores', matchers: ['Starting full core refresh', 'Refresh CDN cores', 'CDN core variants'] },
  { id: 'extra', label: 'Enabled extra cores', matchers: ['Refreshing ', 'Refresh extra cores', 'Extra core:', 'extra cores refreshed'] },
  { id: 'dolphin', label: 'Dolphin bundle', matchers: ['Refresh Dolphin system bundle', 'dolphin-sys.zip'] },
  { id: 'summary', label: 'Validation summary', matchers: ['Update Cores summary', 'Already current', 'Updated CDN', 'Updated extra cores'] },
];

function findPhaseId(message: string | null | undefined, phases = CONFIG_CHECK_PHASES) {
  const value = String(message || '');
  const phase = phases.find(({ matchers }) => matchers.some((matcher) => value.includes(matcher)));
  return phase?.id || null;
}

function appendActivityEvent(events: ActivityEvent[], event: ActivityEvent): ActivityEvent[] {
  let previous = events;
  if (event.transient && event.transfer) {
    previous = events.filter((item) => !(item.transient && item.transfer));
  } else if (event.transient && event.progress) {
    const progressKey = event.phaseId || event.progress.label || event.kind;
    previous = events.filter((item) => {
      if (!item.transient || !item.progress) return true;
      return (item.phaseId || item.progress.label || item.kind) !== progressKey;
    });
  }
  return [...previous, event].slice(-200);
}

function dedupeActivityEvents(events: ActivityEvent[]): ActivityEvent[] {
  return events.reduce<ActivityEvent[]>((deduped, event) => appendActivityEvent(deduped, event), []);
}

function clampPercent(value: number): number {
  return Math.min(100, Math.max(0, value));
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function formatTransferBytes(value: number | undefined): string {
  if (!isFiniteNumber(value) || value < 0) return '—';
  const bytes = value;
  if (bytes < 1024) return `${bytes.toFixed(0)} B`;
  if (bytes < 1024 ** 2) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 ** 3) return `${(bytes / 1024 ** 2).toFixed(1)} MB`;
  return `${(bytes / 1024 ** 3).toFixed(1)} GB`;
}

function normalizeAttentionSeverity(value: string | undefined): AttentionSeverity | null {
  const severity = String(value || '').toLowerCase();
  if (severity === 'warn' || severity === 'warning') return 'warning';
  if (severity === 'error' || severity === 'fail' || severity === 'failed') return 'error';
  return null;
}

function visibleDashboardSystems(systems: SystemSummary[]): SystemSummary[] {
  return systems.filter((system) => system.id !== 'neogeo');
}

type ImageUpdate = { status: 'available'; installed: string; latest: string; digest: string; challenge?: string; channel?: 'nightly' };

function ImageUpdateNotice() {
  const [update, setUpdate] = useState<ImageUpdate | null>(null);
  const [requested, setRequested] = useState<string | null>(null);
  const [message, setMessage] = useState('');
  async function install(release: ImageUpdate) {
    if (requested || !release.challenge || !window.confirm(
      `Back up and install ${release.latest}?\n\nMake sure everyone has finished playing, scanning and transferring games. Both services will pause while the backup is made and verified. Allow space for a full copy of config and data.`
    )) return;
    setMessage('');
    setRequested(release.latest);
    try {
      const fresh = await fetchJson<ImageUpdate>('/api/admin/image-update');
      if (!fresh.challenge || fresh.installed !== release.installed || fresh.latest !== release.latest ||
          fresh.digest !== release.digest) {
        setMessage('The update or helper changed. Refresh this page before trying again.');
        setRequested(null);
        return;
      }
      const response = await fetch(`${API_BASE}/api/admin/image-update`, {
        method: 'POST', headers: { 'Content-Type': 'application/json', 'X-EmuHub-Update': 'confirm' },
        body: JSON.stringify({ ...fresh, confirmed: true }),
      });
      if (response.status === 202) return;
      setMessage(response.status === 423 ? 'A library task is running. Try again when it finishes.' :
        'Update not accepted. Check the server helper, then refresh this page.');
      setRequested(null);
    } catch {
      setMessage('Connection interrupted. Check the server helper before retrying.');
    }
  }
  useEffect(() => {
    let active = true;
    const started = Date.now();
    async function check() {
      if (document.hidden) return;
      if (requested && Date.now() - started > 30 * 60000) {
        setMessage('Still waiting for confirmation. Check the server helper and refresh this page.');
        return;
      }
      try {
        const result = await fetchJson<ImageUpdate | { status: 'current' | 'unknown' | 'unversioned'; installed?: string }>('/api/admin/image-update');
        if (requested) {
          if (active && result.installed === requested) window.location.reload();
          return;
        }
        if (active && result.status !== 'unknown') setUpdate(result.status === 'available' ? result : null);
      } catch {
        // A release check must never block the library or replace a known update with an error.
      }
    }
    void check();
    const timer = window.setInterval(check, requested ? 10000 : 60 * 60 * 1000);
    document.addEventListener('visibilitychange', check);
    return () => {
      active = false;
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', check);
    };
  }, [requested]);

  if (!update) return null;
  return (
    <section aria-label="EmuHub update" className="rounded-lg border border-primary/35 bg-primary/5 px-4 py-3 text-[13px]">
      <details>
        <summary className="flex cursor-pointer list-none flex-wrap items-center gap-x-3 gap-y-1 group">
          <span role="status" className="flex items-center gap-2 font-semibold text-primary">
            <Download className="size-4" /> EmuHub update available
            {update.channel === 'nightly' && <span className="text-xs text-slate-300">Nightly</span>}
          </span>
          <span className="break-all text-slate-300">{update.installed} → {update.latest}</span>
          <span className="ml-auto flex items-center gap-1 font-medium">{update.challenge ? 'Review update' : 'How to update'} <ChevronDown className="size-4 group-open:rotate-180" /></span>
        </summary>
        <div className="mt-3 space-y-2 border-t border-primary/20 pt-3 text-slate-300 select-text">
          {update.challenge ? <>
            <p>Finish games, scans and transfers first. Both services pause for a verified backup before switching versions.</p>
            <button type="button" disabled={!!requested} onClick={() => void install(update)}
              className="rounded-md bg-primary px-3 py-2 font-semibold text-primary-foreground disabled:opacity-60">
              {requested ? 'Waiting for the server…' : 'Back up and update'}
            </button>
            <p role="status">{message || (requested && 'This page will reload when the new version responds. Check the helper on your server for progress.')}</p>
          </> : <>
          <p>Finish games, scans and transfers first. On your server, open the folder with your Compose file.</p>
          <p>To update here, start <code>sh emuhub.sh listen</code> on your Linux server, then refresh this page.</p>
          <p><strong>Using the Linux helper?</strong> Run <code>sh emuhub.sh update</code>. It backs up your installation before switching versions.</p>
          <p><strong>Using Docker Compose with <code>{update.channel === 'nightly' ? 'gr33k420/emuhub:nightly' : 'gr33k420/emuhub:beta'}</code>?</strong> Back up your settings and data, then run each line in order. Stop if the pull fails.</p>
          <pre className="overflow-x-auto rounded bg-black/40 p-3 text-xs text-slate-100">{'docker compose pull frontend management\ndocker compose up -d frontend management'}</pre>
          </>}
          <p>Nothing installs automatically. <a className="text-primary underline" href="https://github.com/gr33k/emuhub/wiki/Backup-and-Upgrades" target="_blank" rel="noopener noreferrer">Backup and update guide</a></p>
        </div>
      </details>
    </section>
  );
}

export default function AdminDashboard() {
  const [systems, setSystems] = useState<SystemSummary[]>(visibleDashboardSystems(dashboardCache?.systems || []));
  const [archiveOnlySystems, setArchiveOnlySystems] = useState<ArchiveOnlySystem[]>(dashboardCache?.archiveOnlySystems || []);
  const [loading, setLoading] = useState(!dashboardCache);
  const [dashboardLoadError, setDashboardLoadError] = useState<string | null>(null);
  const [setupRunning, setSetupRunning] = useState(false);
  const [setupDone, setSetupDone] = useState<boolean | null>(dashboardCache?.setupDone ?? null);
  const [coreRefreshRunning, setCoreRefreshRunning] = useState(false);
  const [setupSteps, setSetupSteps] = useState<SetupStep[]>(dashboardCache?.activeJob?.steps || []);
  const [activityLog, setActivityLog] = useState<ActivityEvent[]>(() => dedupeActivityEvents(dashboardCache?.activeJob?.events || []));
  const [coreStatus, setCoreStatus] = useState<Record<string, CoreStatusEntry>>(dashboardCache?.coreStatus || {});
  const [currentJobId, setCurrentJobId] = useState<string | null>(null);
  const [jobMode, setJobMode] = useState<JobMode>(
    dashboardCache?.activeJob?.mode === 'update-cores'
      ? 'update-cores'
      : dashboardCache?.activeJob?.mode === 'setup'
        ? 'setup'
        : 'verify',
  );
  const [jobOutcome, setJobOutcome] = useState<JobOutcome>(
    dashboardCache?.activeJob?.status === 'running'
      ? 'running'
      : dashboardCache?.activeJob?.status === 'error'
        ? 'error'
        : dashboardCache?.activeJob
          ? 'done'
          : 'idle',
  );
  const [setupPanelOpen, setSetupPanelOpen] = useState(dashboardCache?.activeJob?.status === 'running');
  const [coreChannel, setCoreChannel] = useState<'stable' | 'latest' | 'nightly'>(() => getCoreChannel());
  const [extraCoreUpdates, setExtraCoreUpdates] = useState<Record<string, ExtraCoreUpdateStatus>>({});
  const [cdnLaneUpdate, setCdnLaneUpdate] = useState<ExtraCoreUpdatesResponse['cdn'] | null>(null);
  const [updateCheckState, setUpdateCheckState] = useState<BackgroundLoadState>('idle');
  const [accountBootstrap, setAccountBootstrap] = useState<AccountBootstrapStatus | null>(null);
  const [accountStatusError, setAccountStatusError] = useState(false);
  const [accountUsers, setAccountUsers] = useState<AdminAccountUser[]>([]);
  const [accountUsersError, setAccountUsersError] = useState(false);
  const [selectedPlayerId, setSelectedPlayerId] = useState('all');
  const [mediaStorage, setMediaStorage] = useState<Record<string, number> | null>(null);
  const [mediaFiles, setMediaFiles] = useState<MediaStorageSnapshot['mediaFiles'] | null>(null);
  const [mediaStorageRefreshing, setMediaStorageRefreshing] = useState(false);
  const [mediaStorageState, setMediaStorageState] = useState<BackgroundLoadState>('idle');
  const [remotePolicy, setRemotePolicy] = useState<RemoteAccessPolicy | null>(null);
  const [retroAchievements, setRetroAchievements] = useState<AdminSettingsSnapshot['retroachievements'] | null>(null);
  const logContainerRef = useRef<HTMLDivElement>(null);
  const userScrolledUpRef = useRef(false);
  const sseRef = useRef<EventSource | null>(null);
  const mountedRef = useRef(true);
  const lastSeqRef = useRef(-1);

  const applyBootstrap = useCallback((data: DashboardBootstrap) => {
    dashboardCache = data;
    dashboardCacheTs = Date.now();
    setSystems(visibleDashboardSystems(data.systems || []));
    setArchiveOnlySystems(data.archiveOnlySystems || []);
    setCoreStatus(data.coreStatus || {});
    setSetupDone(data.setupDone ?? null);
  }, []);

  const refreshUpdateAvailability = useCallback(async () => {
    setUpdateCheckState('loading');
    try {
      const data = await fetchJson<ExtraCoreUpdatesResponse>('/api/admin/extra-cores/check-updates');
      if (!mountedRef.current) return;
      const updates = data.updates || {};
      const cdn = data.cdn || null;
      setExtraCoreUpdates(updates);
      setCdnLaneUpdate(cdn);
      setUpdateCheckState(updateCheckIsIncomplete(data) ? 'error' : 'ready');
      const availableCount = Object.values(updates).filter((status) => status.updateAvailable).length
        + (cdn?.updateAvailable === true ? 1 : 0);
      if (availableCount > 0) setSetupPanelOpen(true);
    } catch {
      if (!mountedRef.current) return;
      setUpdateCheckState('error');
    }
  }, []);

  const refreshBootstrap = useCallback(async () => {
    const res = await fetch(`${API_BASE}/api/admin/dashboard-bootstrap`, { cache: 'no-store' });
    if (!res.ok) {
      throw new Error(res.status === 401
        ? 'Your management session expired. Sign in again to refresh dashboard data.'
        : `Dashboard data could not be loaded (HTTP ${res.status}).`);
    }
    const data = await res.json();
    if (!mountedRef.current) return null;
    applyBootstrap(data);
    setDashboardLoadError(null);
    return data as DashboardBootstrap;
  }, [applyBootstrap]);

  const refreshFastOperationalStatus = useCallback(async () => {
    setAccountStatusError(false);
    setAccountUsersError(false);
    setMediaStorageState('loading');
    const settingsRequest = fetchJson<AdminSettingsSnapshot>('/api/admin/settings')
      .then((settings) => {
        if (!mountedRef.current) return;
        if (settings.coreChannel === 'stable' || settings.coreChannel === 'latest' || settings.coreChannel === 'nightly') {
          setCoreChannel(settings.coreChannel);
        }
        setRemotePolicy(settings.remoteAccess?.policy || null);
        setRetroAchievements(settings.retroachievements || {});
      });
    const accountsRequest = fetchJson<AccountBootstrapStatus>('/api/admin/accounts/bootstrap')
      .then((status) => {
        if (mountedRef.current) setAccountBootstrap(status);
      })
      .catch(() => {
        if (mountedRef.current) setAccountStatusError(true);
      });
    const usersRequest = fetchJson<{ users?: AdminAccountUser[] }>('/api/admin/accounts/users')
      .then((response) => {
        if (mountedRef.current) setAccountUsers(Array.isArray(response.users) ? response.users : []);
      })
      .catch(() => {
        if (mountedRef.current) setAccountUsersError(true);
      });
    const mediaRequest = fetchJson<MediaStorageSnapshot>('/api/admin/media-storage')
      .then((snapshot) => {
        if (!mountedRef.current) return;
        const storedSystems = snapshot.systems || {};
        const storedMediaFiles = snapshot.mediaFiles || {};
        setMediaStorage(storedSystems);
        setMediaStorageRefreshing(snapshot.refreshing === true);
        if (Object.keys(storedMediaFiles).length > 0 || !snapshot.refreshing) {
          setMediaFiles(storedMediaFiles);
        }
        setMediaStorageState(snapshot.refreshing && Object.keys(storedMediaFiles).length === 0 ? 'loading' : 'ready');
      })
      .catch(() => {
        if (!mountedRef.current) return;
        setMediaStorage(null);
        setMediaFiles(null);
        setMediaStorageRefreshing(false);
        setMediaStorageState('error');
      });

    await Promise.allSettled([settingsRequest, accountsRequest, usersRequest, mediaRequest]);
  }, []);

  useEffect(() => {
    if (!mediaStorageRefreshing) return undefined;
    let requestInFlight = false;
    const timer = window.setInterval(() => {
      if (requestInFlight || !mountedRef.current) return;
      requestInFlight = true;
      fetchJson<MediaStorageSnapshot>('/api/admin/media-storage')
        .then((snapshot) => {
          if (!mountedRef.current) return;
          const storedMediaFiles = snapshot.mediaFiles || {};
          setMediaStorage(snapshot.systems || {});
          setMediaStorageRefreshing(snapshot.refreshing === true);
          if (Object.keys(storedMediaFiles).length > 0 || !snapshot.refreshing) {
            setMediaFiles(storedMediaFiles);
            setMediaStorageState('ready');
          }
        })
        .catch(() => {
          if (mountedRef.current) setMediaStorageState('error');
        })
        .finally(() => { requestInFlight = false; });
    }, 4000);
    return () => window.clearInterval(timer);
  }, [mediaStorageRefreshing]);

  useEffect(() => {
    mountedRef.current = true;
    return () => { mountedRef.current = false; };
  }, []);

  // Smart auto-scroll
  useEffect(() => {
    const el = logContainerRef.current;
    if (!el || userScrolledUpRef.current) return;
    el.scrollTop = el.scrollHeight;
  }, [activityLog]);

  const handleLogScroll = useCallback(() => {
    const el = logContainerRef.current;
    if (!el) return;
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    userScrolledUpRef.current = distanceFromBottom > 40;
  }, []);

  // Connect to SSE stream for a job
  const connectSSE = useCallback((jobId: string, sinceSeq = -1) => {
    // Close any existing connection
    if (sseRef.current) {
      sseRef.current.close();
      sseRef.current = null;
    }

    const url = `${API_BASE}/api/admin/config-check-stream/${jobId}?since=${sinceSeq}`;
    const eventSource = new EventSource(url);
    sseRef.current = eventSource;

    eventSource.onmessage = (e) => {
      if (!mountedRef.current) return;
      try {
        const evt: ActivityEvent = JSON.parse(e.data);
        // Always track latest seq in ref for reconnect
        if (typeof evt.seq === 'number') lastSeqRef.current = evt.seq;
        if (evt.kind === 'done') {
          setSetupRunning(false);
          setCoreRefreshRunning(false);
          setJobOutcome(evt.message === 'error' ? 'error' : 'done');
          setCurrentJobId(null);
          setActivityLog((previous) => {
            const durableEvents = previous.filter((item) => !item.transient);
            const hasIssues = Array.isArray(evt.issues) ? evt.issues.length > 0 : !!evt.issues;
            return hasIssues
              ? appendActivityEvent(durableEvents, { ...evt, transient: false })
              : durableEvents;
          });
          eventSource.close();
          sseRef.current = null;
          // Refresh system health and update availability after the job completes.
          Promise.allSettled([refreshBootstrap(), refreshFastOperationalStatus()])
            .catch(() => {});
          void refreshUpdateAvailability();
          return;
        }
        if (evt.kind === 'step') {
          const match = evt.message.match(/^\[(\w+)\]\s+(.+?)(?:\s+—\s+(.*))?$/);
          if (match) {
            setSetupSteps(prev => [...prev, { step: match[2], status: match[1], detail: match[3] || '' }]);
          }
        }
        setActivityLog((previous) => appendActivityEvent(previous, evt));
      } catch {
        return;
      }
    };

    eventSource.onerror = () => {
      eventSource.close();
      sseRef.current = null;
      // Auto-reconnect after 2s using ref for latest seq (avoids stale closure)
      setTimeout(() => {
        if (!mountedRef.current) return;
        fetch(`${API_BASE}/api/admin/config-check-active`)
          .then(r => r.json())
          .then(data => {
            if (!mountedRef.current) return;
            if (data.active && data.status === 'running') {
              setSetupRunning(data.mode !== 'update-cores');
              setCoreRefreshRunning(data.mode === 'update-cores');
              setJobMode(data.mode === 'update-cores' ? 'update-cores' : data.mode === 'setup' ? 'setup' : 'verify');
              setJobOutcome('running');
              connectSSE(data.id, lastSeqRef.current);
            } else if (data.active && data.status !== 'running') {
              setSetupRunning(false);
              setCoreRefreshRunning(false);
              setJobOutcome(data.status === 'error' ? 'error' : 'done');
              setCurrentJobId(null);
            }
          })
          .catch(() => {});
      }, 2000);
    };
  }, [refreshBootstrap, refreshFastOperationalStatus, refreshUpdateAvailability]);

  // Show the last in-memory dashboard immediately, then refresh the operational lanes.
  useEffect(() => {
    if (dashboardCache) {
      applyBootstrap(dashboardCache);
      setLoading(false);
    }
    refreshBootstrap()
      .then(data => {
        if (!mountedRef.current || !data) return;
        setLoading(false);

        // Reconnect to active job if any
        if (data.activeJob) {
          if (data.activeJob.status === 'running') setSetupPanelOpen(true);
          setSetupSteps(data.activeJob.steps || []);
          const events = dedupeActivityEvents(data.activeJob.events || []);
          setActivityLog(data.activeJob.status === 'running' ? events : events.filter((event) => !event.transient));
          setJobMode(data.activeJob.mode === 'update-cores' ? 'update-cores' : data.activeJob.mode === 'setup' ? 'setup' : 'verify');
          setJobOutcome(data.activeJob.status === 'running' ? 'running' : data.activeJob.status === 'error' ? 'error' : 'done');
          if (data.activeJob.status === 'running') {
            setSetupRunning(data.activeJob.mode !== 'update-cores');
            setCoreRefreshRunning(data.activeJob.mode === 'update-cores');
            setCurrentJobId(data.activeJob.id);
            userScrolledUpRef.current = false;
            const lastSeq = data.activeJob.events?.length > 0
              ? data.activeJob.events[data.activeJob.events.length - 1].seq
              : -1;
            lastSeqRef.current = lastSeq;
            connectSSE(data.activeJob.id, lastSeq);
          }
        }
      })
      .catch((error) => {
        if (!mountedRef.current) return;
        setLoading(false);
        setDashboardLoadError(error instanceof Error ? error.message : 'Dashboard data could not be loaded.');
      });
    void refreshFastOperationalStatus().catch(() => {
      if (!mountedRef.current) return;
      setAccountStatusError(true);
      setAccountUsersError(true);
      setMediaStorageState('error');
    });

    return () => {
      if (sseRef.current) {
        sseRef.current.close();
        sseRef.current = null;
      }
    };
  }, [applyBootstrap, connectSSE, refreshBootstrap, refreshFastOperationalStatus]);

  const dismissConfigResults = useCallback(async () => {
    const jobId = currentJobId || dashboardCache?.activeJob?.id;
    setSetupSteps([]);
    setActivityLog([]);
    setCurrentJobId(null);
    setJobOutcome('idle');
    lastSeqRef.current = -1;
    if (jobId) {
      await fetch(`${API_BASE}/api/admin/config-check/${encodeURIComponent(jobId)}/dismiss`, { method: 'POST', cache: 'no-store' }).catch(() => {});
    }
    if (dashboardCache?.activeJob) {
      dashboardCache = { ...dashboardCache, activeJob: null };
      dashboardCacheTs = Date.now();
    }
  }, [currentJobId]);

  const totalGames = systems.reduce((sum, s) => sum + s.gameCount, 0);
  const inventoryOnlyIds = new Set(archiveOnlySystems.map((system) => system.id));
  const archiveNoticeSystems = archiveOnlySystems.filter((system) => system.id !== 'switch2');
  const playableIds = new Set(systems.filter((system) => system.gameCount > 0).map((system) => system.id));
  const displayedSystems: Array<
    | { kind: 'playable'; system: SystemSummary }
    | { kind: 'inventory'; system: ArchiveOnlySystem }
  > = [
    ...systems.filter((system) => system.gameCount > 0 || !inventoryOnlyIds.has(system.id))
      .map((system) => ({ kind: 'playable' as const, system })),
    ...archiveOnlySystems.filter((system) => !playableIds.has(system.id))
      .map((system) => ({ kind: 'inventory' as const, system })),
  ].sort((left, right) => getProperSystemName(left.system.id).localeCompare(getProperSystemName(right.system.id)));
  const configsReady = systems.filter((system) => system.hasConfig).length;
  const hasQualifiedRuntime = (systemId: string) => coreStatus[systemId]?.present === true
    || isClientNativeBetaSystem(systemId);
  const coresPresent = systems.filter((system) => hasQualifiedRuntime(system.id)).length;
  const totalMediaAssets = totalGames * 4;
  const presentMediaAssets = mediaFiles
    ? systems.reduce((sum, system) => {
      const counts = mediaFiles[system.id];
      if (!counts) return sum;
      return sum
        + Math.min(system.gameCount, Number(counts.logos || 0))
        + Math.min(system.gameCount, Number(counts.backgrounds || 0))
        + Math.min(system.gameCount, Number(counts.corners || 0))
        + Math.min(system.gameCount, Number(counts.videos || 0));
    }, 0)
    : 0;
  const missingMediaAssets = Math.max(0, totalMediaAssets - presentMediaAssets);
  const mediaCoveragePercent = totalMediaAssets > 0
    ? Math.round((presentMediaAssets / totalMediaAssets) * 100)
    : 0;
  const extraCoreUpdateIds = useMemo(() => Object.entries(extraCoreUpdates)
    .filter(([, status]) => status.updateAvailable === true)
    .map(([coreId]) => coreId), [extraCoreUpdates]);
  const cdnLaneUpdateAvailable = cdnLaneUpdate?.updateAvailable === true;
  const totalUpdateCount = extraCoreUpdateIds.length + (cdnLaneUpdateAvailable ? 1 : 0);
  const policyLabel = remotePolicy === 'auth_required'
    ? 'Sign-in required'
    : remotePolicy === 'public_browse_auth_to_play'
      ? 'Sign-in to play'
      : remotePolicy === 'anonymous_play'
        ? 'Optional sign-in'
        : 'Policy unavailable';
  const accountCount = accountBootstrap?.userCount ?? (accountUsersError ? null : accountUsers.length);
  const selectedPlayer = selectedPlayerId === 'all'
    ? null
    : accountUsers.find((user) => user.id === selectedPlayerId) || null;
  const effectivePlayerId = selectedPlayer?.id || 'all';
  const selectedPlayerLabel = selectedPlayer
    ? (selectedPlayer.nickname || selectedPlayer.username)
    : 'All players';

  const runConfigCheck = useCallback(async () => {
    setSetupRunning(true);
    setJobMode(setupDone ? 'verify' : 'setup');
    setJobOutcome('running');
    setSetupPanelOpen(true);
    setSetupSteps([]);
    setActivityLog([]);
    lastSeqRef.current = -1;
    userScrolledUpRef.current = false;

    try {
      const res = await fetch(`${API_BASE}/api/admin/config-check`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ coreChannel }),
      });
      const data = await res.json();
      if (!data.jobId) throw new Error('No job ID returned');
      if (data.mode === 'update-cores') {
        setSetupRunning(false);
        setCoreRefreshRunning(true);
        setJobMode('update-cores');
      } else {
        setJobMode(data.mode === 'setup' ? 'setup' : 'verify');
      }
      setCurrentJobId(data.jobId);
      connectSSE(data.jobId);
    } catch (err) {
      setSetupRunning(false);
      setJobOutcome('error');
      setSetupSteps([{ step: 'Connection error', status: 'error', detail: err instanceof Error ? err.message : 'Could not reach server' }]);
    }
  }, [connectSSE, coreChannel, setupDone]);

  const refreshCores = useCallback(async () => {
    setCoreRefreshRunning(true);
    setJobMode('update-cores');
    setJobOutcome('running');
    setSetupPanelOpen(true);
    setSetupSteps([]);
    setActivityLog([{ seq: -1, ts: Date.now(), kind: 'progress', message: 'Starting core update...' }]);
    lastSeqRef.current = -1;
    userScrolledUpRef.current = false;
    try {
      const res = await fetch(`${API_BASE}/api/admin/update-cores`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ coreChannel, coreIds: extraCoreUpdateIds, includeRuntime: cdnLaneUpdateAvailable }),
      });
      const data = await res.json();
      if (res.ok && data.jobId) {
        if (data.mode !== 'update-cores') {
          setCoreRefreshRunning(false);
          setSetupRunning(true);
          setJobMode(data.mode === 'setup' ? 'setup' : 'verify');
        }
        setCurrentJobId(data.jobId);
        connectSSE(data.jobId, -1);
      } else if (res.ok) {
        throw new Error('No job ID returned');
      } else {
        setSetupSteps([{ step: 'Update EmulatorJS cores', status: 'error', detail: data?.error || `Server returned ${res.status}` }]);
        setCoreRefreshRunning(false);
        setJobOutcome('error');
      }
    } catch (error) {
      setSetupSteps([{ step: 'Update EmulatorJS cores', status: 'error', detail: error instanceof Error ? error.message : 'Could not reach server' }]);
      setCoreRefreshRunning(false);
      setJobOutcome('error');
    }
  }, [connectSSE, coreChannel, extraCoreUpdateIds, cdnLaneUpdateAvailable]);

  const attentionItems = useMemo<AttentionItem[]>(() => {
    const items: AttentionItem[] = [];
    const seen = new Set<string>();
    const stepsWithStructuredIssues = new Set(
      activityLog
        .filter((event) => event.kind === 'step' && (Array.isArray(event.issues) ? event.issues.length > 0 : !!event.issues))
        .map((event) => event.message.match(/^\[\w+\]\s+(.+?)(?:\s+—\s+.*)?$/)?.[1])
        .filter((label): label is string => !!label),
    );
    const addItem = (item: AttentionItem) => {
      const key = `${item.severity}\u0000${item.label}\u0000${item.detail || ''}\u0000${item.affected || ''}`;
      if (seen.has(key)) return;
      seen.add(key);
      items.push(item);
    };

    for (const step of setupSteps) {
      if (stepsWithStructuredIssues.has(step.step)) continue;
      const severity = normalizeAttentionSeverity(step.status);
      if (severity) addItem({ severity, label: step.step, detail: step.detail });
    }
    for (const event of activityLog) {
      const issues = event.issues ? (Array.isArray(event.issues) ? event.issues : [event.issues]) : [];
      for (const issue of issues) {
        const severity = normalizeAttentionSeverity(issue.severity);
        if (!severity) continue;
        const affected = Array.isArray(issue.affected) ? issue.affected.join(', ') : issue.affected;
        addItem({
          severity,
          label: issue.label || event.message || 'Configuration issue',
          detail: issue.detail,
          affected,
        });
      }
    }
    return items;
  }, [activityLog, setupSteps]);
  const passedStepNames = useMemo(
    () => Array.from(new Set(setupSteps.filter((step) => step.status === 'ok').map((step) => step.step))),
    [setupSteps],
  );
  const stepsOk = passedStepNames.length;
  const warningCount = attentionItems.filter((item) => item.severity === 'warning').length;
  const errorCount = attentionItems.filter((item) => item.severity === 'error').length;
  const hasCheckResults = setupSteps.length > 0 || attentionItems.length > 0;
  const metadataCredentialLabel = retroAchievements === null
    ? 'Checking…'
    : retroAchievements.webApiKeyConfigured
      ? 'Saved'
      : 'Not configured';
  const runtimeLabel = retroAchievements === null
    ? 'Checking…'
    : retroAchievements.runtimeAvailable
      ? 'Enabled and ready'
      : retroAchievements.runtimeEnabled
        ? 'Enabled, core unavailable'
        : 'Not enabled';
  const achievementMatrix = retroAchievements?.supportMatrix;
  const webAchievementSystems = achievementMatrix?.systems
    .filter((system) => system.qualification !== 'standalone_gap') || [];
  const nativeAchievementSystems = achievementMatrix?.systems
    .filter((system) => system.qualification === 'standalone_gap') || [];
  const webAchievementGaps = webAchievementSystems.filter((system) => !system.runtimeReady);
  // Provider-side awards exist for these exact-game pilots, but their routes are not player-wide yet.
  const awardProvenPilots = webAchievementGaps.filter((system) =>
    system.systemId === 'neogeoaes' || system.systemId === 'supergrafx');
  // Older Admin APIs still supply per-system readiness and qualification.
  const webAchievementSummary = achievementMatrix?.webSummary ?? {
    supported: webAchievementSystems.length,
    ready: webAchievementSystems.length - webAchievementGaps.length,
    pending: webAchievementGaps.length,
    nativeFuture: nativeAchievementSystems.length,
  };
  const coreReadinessLabel = retroAchievements === null
    ? 'Checking…'
    : achievementMatrix
      ? `${webAchievementSummary.ready} of ${webAchievementSummary.supported} ready`
      : retroAchievements.runtimeCoreReady
        ? 'Validated and installed'
        : 'Not installed or validated';
  const retroAchievementsQualifying = webAchievementGaps.filter((system) =>
    system.qualification === 'qualifying' && !awardProvenPilots.includes(system));
  const retroAchievementsReplacementGaps = webAchievementGaps.filter((system) => system.qualification === 'replacement_required');
  const retroAchievementsCoreGaps = webAchievementGaps.filter((system) => system.qualification === 'qualified');
  const missingWebCoreCount = systems.filter((system) => !isClientNativeBetaSystem(system.id) && !coreStatus[system.id]?.present).length;
  const missingConfigCount = systems.length - configsReady;
  const systemsWithoutMediaCount = mediaStorageState === 'ready'
    ? systems.filter((system) => !(Number(mediaStorage?.[system.id] || 0) > 0)).length
    : null;
  // Get latest activity message for the live indicator
  const latestActivity = activityLog.length > 0 ? activityLog[activityLog.length - 1] : null;
  const visibleActivityLog = useMemo(
    () => activityLog.filter((event) => !(event.transient && (event.progress || event.transfer || event.kind === 'progress'))),
    [activityLog],
  );
  const currentTransferEvent = useMemo(() => {
    if (!setupRunning && !coreRefreshRunning) return null;
    return [...activityLog].reverse().find((event) => {
      if (!event.transfer) return false;
      return !/^(complete|completed|done|success)$/i.test(event.transfer.state || '');
    }) || null;
  }, [activityLog, coreRefreshRunning, setupRunning]);
  const currentTransfer = currentTransferEvent?.transfer || null;
  const progressSummary = useMemo(() => {
    const phases = jobMode === 'update-cores' ? CORE_UPDATE_PHASES : CONFIG_CHECK_PHASES;
    const completed = new Set<string>();
    for (const step of setupSteps) {
      const phaseId = findPhaseId(step.step, phases);
      if (phaseId) completed.add(phaseId);
    }
    for (const event of activityLog) {
      if (event.kind === 'step' && event.phaseId && phases.some((phase) => phase.id === event.phaseId)) {
        completed.add(event.phaseId);
      }
    }

    const latestProgressEvent = [...activityLog].reverse().find((event) => event.progress);
    const latestPhaseEvent = [...activityLog].reverse().find((event) => event.phaseId);
    const latestPhaseId = latestPhaseEvent?.phaseId
      || findPhaseId(latestActivity?.message, phases)
      || [...setupSteps].reverse().map((step) => findPhaseId(step.step, phases)).find(Boolean)
      || null;
    const matchedPhase = phases.find((phase) => phase.id === latestPhaseId) || phases[0];
    const currentPhase = latestProgressEvent?.progress?.label
      ? { ...matchedPhase, label: latestProgressEvent.progress.label }
      : matchedPhase;
    const structuredProgress = latestProgressEvent?.progress;
    const structuredPercent = isFiniteNumber(structuredProgress?.percent)
      ? structuredProgress.percent
      : isFiniteNumber(structuredProgress?.current) && isFiniteNumber(structuredProgress?.total) && structuredProgress.total > 0
        ? (structuredProgress.current / structuredProgress.total) * 100
        : null;
    const inferredPercent = phases.length > 0 ? (completed.size / phases.length) * 100 : 0;
    const percent = clampPercent(structuredPercent ?? inferredPercent);
    const latestStepDetail = structuredProgress?.item
      || [...setupSteps].reverse().find((step) => findPhaseId(step.step, phases) === currentPhase.id)?.detail
      || '';
    const isDolphinPhase = currentPhase.id === 'dolphin'
      || /dolphin-sys\.zip/i.test(latestActivity?.message || '')
      || /dolphin/i.test(currentTransfer?.label || '');

    return {
      currentPhase,
      percent,
      latestDetail: latestStepDetail,
      isDolphinPhase,
      completedCount: completed.size,
      totalCount: phases.length,
    };
  }, [activityLog, currentTransfer?.label, jobMode, latestActivity?.message, setupSteps]);
  const updateActionLabel = coreRefreshRunning
    ? 'Updating…'
    : updateCheckState === 'loading'
      ? 'Checking core updates…'
      : updateCheckState === 'error'
        ? 'Retry core check'
        : updateCheckState === 'idle'
          ? 'Check core updates'
        : totalUpdateCount > 0
          ? 'Install core updates'
          : 'Check core updates';
  const handlePrimaryUpdateAction = updateCheckState === 'idle' || updateCheckState === 'error' || totalUpdateCount === 0
    ? refreshUpdateAvailability
    : refreshCores;
  const operationIsSetup = jobMode !== 'update-cores'
    && (setupRunning || (jobOutcome !== 'idle' && hasCheckResults));
  const operationStatus = setupRunning || coreRefreshRunning
    ? progressSummary.currentPhase.label
    : operationIsSetup
      ? jobOutcome === 'error' || errorCount > 0 ? 'Needs attention' : `${stepsOk} checks passed`
      : updateCheckState === 'loading' ? 'Checking for updates…'
        : updateCheckState === 'error' ? 'Update check unavailable'
          : updateCheckState === 'idle' ? 'Not checked yet'
            : totalUpdateCount > 0 ? `${totalUpdateCount} update${totalUpdateCount === 1 ? '' : 's'} ready: ${[...(cdnLaneUpdateAvailable ? ['Web runtime'] : []), ...extraCoreUpdateIds].join(', ')}` : 'Up to date';

  return (
    <div className="w-full min-w-0 space-y-3.5 pb-2">
      <header className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        <div>
          <h1 className="text-[27px] font-bold leading-[1.12] tracking-[-0.025em] text-slate-100">
            EmuHub overview
          </h1>
          <p className="mt-1.5 text-[13px] text-muted-foreground select-text">
            See library health, emulator readiness, player access, and updates at a glance.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button asChild variant="outline" className="h-10 border-border bg-card px-3.5 text-[13px]">
            <Link to="/roms"><ScanLine className="mr-2 size-4" />Scan library</Link>
          </Button>
          <Button
            type="button"
            className="h-10 px-3.5 text-[13px] shadow-[0_5px_18px_hsl(var(--primary)/0.08)]"
            onClick={runConfigCheck}
            disabled={setupRunning || coreRefreshRunning}
          >
            {setupRunning ? <span className="mr-2 size-4 animate-spin rounded-full border-2 border-primary-foreground/30 border-t-primary-foreground" /> : <ShieldCheck className="mr-2 size-4" />}
            {setupRunning ? 'Checking…' : 'Check setup'}
          </Button>
        </div>
      </header>

      <ImageUpdateNotice />

      {dashboardLoadError && (
        <Alert variant="destructive" role="status">
          <AlertCircle />
          <AlertTitle>Dashboard refresh failed</AlertTitle>
          <AlertDescription>{dashboardLoadError} Existing on-screen data was left unchanged.</AlertDescription>
        </Alert>
      )}

      <section
        aria-label="EmuHub summary"
        className="grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-border bg-border shadow-[0_14px_32px_rgba(0,0,0,0.15)] sm:grid-cols-3 xl:grid-cols-6"
      >
        <SummaryMetric icon={<Gamepad2 />} iconClassName="text-sky-400" value={Object.keys(SYSTEMS).length} label="Supported profiles" secondaryLabel={loading ? undefined : `${systems.length} ${systems.length === 1 ? 'system' : 'systems'} with games`} />
        <SummaryMetric icon={<HardDrive />} iconClassName="text-violet-400" value={loading ? '…' : totalGames.toLocaleString()} label="Game library" />
        <SummaryMetric icon={<CircleCheckBig />} iconClassName="text-emerald-400" value={loading ? '…' : coresPresent} suffix={loading ? undefined : `/ ${systems.length}`} label="Runtime mappings" />
        <SummaryMetric icon={<Settings2 />} iconClassName="text-primary" value={loading ? '…' : configsReady} suffix={loading ? undefined : `/ ${systems.length}`} label="Configurations" />
        <SummaryMetric
          icon={<ImageIcon />}
          iconClassName="text-cyan-400"
          value={mediaStorageState === 'idle' || mediaStorageState === 'loading' ? '…' : mediaStorageState === 'error' ? '—' : `${mediaCoveragePercent}%`}
          label="Media coverage"
          secondaryLabel={mediaStorageState === 'ready' ? `${presentMediaAssets.toLocaleString()} present · ${missingMediaAssets.toLocaleString()} missing` : undefined}
        />
        <SummaryMetric
          icon={<Download />}
          iconClassName="text-orange-400"
          value={coreRefreshRunning ? 'Updating' : updateCheckState === 'loading' ? '…' : updateCheckState === 'idle' || updateCheckState === 'error' ? '—' : totalUpdateCount}
          label={coreRefreshRunning ? 'Emulator updates in progress' : updateCheckState === 'idle' ? 'Updates not checked' : updateCheckState === 'error' ? 'Update check unavailable' : 'Emulator updates'}
        />
      </section>

      {!loading && archiveNoticeSystems.length > 0 && (
        <section aria-label="Archive-only systems" className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border border-border bg-card px-3 py-2 text-xs">
          <span className="font-semibold uppercase tracking-wide text-muted-foreground">Package inventory</span>
          {archiveNoticeSystems.map((system) => (
            <span key={system.id} className="inline-flex items-center gap-1.5 text-slate-200">
              <PlatformIcon systemId={system.id} className="size-4" />
              {getProperSystemName(system.id)}: {system.archiveCount.toLocaleString()} archives, 0 ready games
            </span>
          ))}
          <Link to="/roms" className="ml-auto text-sky-400 hover:text-sky-300">Open ROM Scanner</Link>
        </section>
      )}

      <section data-dashboard-section="setup-summary" aria-label="Emulator operations" className="overflow-hidden rounded-lg border border-border bg-card">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3">
          <div className="flex min-w-0 items-center gap-2">
            <Download className="size-4 shrink-0 text-primary" />
            <h2 className="whitespace-nowrap text-sm font-semibold text-slate-100">
              Emulator operations
            </h2>
            {!operationIsSetup && <span className="hidden text-[10px] uppercase tracking-wide text-muted-foreground sm:inline">{coreChannel} channel</span>}
          </div>
          <span role="status" className={setupRunning || coreRefreshRunning || totalUpdateCount > 0 || jobOutcome === 'error' || updateCheckState === 'error' ? 'min-w-0 truncate text-xs text-primary' : 'min-w-0 truncate text-xs text-emerald-400'}>
            {operationStatus}
          </span>
          {(setupRunning || coreRefreshRunning) && (
            <div className="flex min-w-[180px] flex-1 items-center gap-2" aria-label="Operation progress">
              <Progress value={progressSummary.percent} className="h-2 min-w-0 flex-1" aria-label="Operation progress" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(progressSummary.percent)} />
              <span className="w-9 text-right font-mono text-[11px] tabular-nums text-slate-200">{Math.round(progressSummary.percent)}%</span>
            </div>
          )}
          <div className="ml-auto flex items-center gap-2">
            {!setupRunning && !coreRefreshRunning && (
              <Button type="button" variant="outline" size="sm" className="h-8 border-primary/45 bg-background/30 px-3 text-[11px] text-primary hover:text-primary" onClick={() => void handlePrimaryUpdateAction()} disabled={updateCheckState === 'loading'}>
                <RefreshCw className={updateCheckState === 'loading' ? 'mr-1.5 size-3.5 animate-spin' : 'mr-1.5 size-3.5'} />
                {updateActionLabel}
              </Button>
            )}
            <Button type="button" variant="ghost" size="sm" className="h-8 px-2 text-[11px] text-muted-foreground" aria-expanded={setupPanelOpen} aria-controls="dashboard-operation-details" onClick={() => setSetupPanelOpen((open) => !open)}>
              Details <ChevronDown className={setupPanelOpen ? 'ml-1.5 size-3.5 rotate-180' : 'ml-1.5 size-3.5'} />
            </Button>
          </div>
        </div>
        {setupPanelOpen && (
          <div id="dashboard-operation-details" className="border-t border-border px-3 pb-3 pt-2.5">
            {totalUpdateCount > 0 && !setupRunning && !coreRefreshRunning && !operationIsSetup && (
              <div className="mb-2 flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-border/70 px-1 pb-2 text-[11px]">
                <span className="font-medium text-slate-200">{totalUpdateCount} update{totalUpdateCount === 1 ? '' : 's'} ready</span>
                {cdnLaneUpdateAvailable && <span className="text-muted-foreground">EmulatorJS {cdnLaneUpdate?.availableVersion || 'runtime refresh'}</span>}
                {extraCoreUpdateIds.length > 0 && <span className="text-muted-foreground">Extra core updates ({extraCoreUpdateIds.length}): {extraCoreUpdateIds.join(' · ')}</span>}
                {(cdnLaneUpdate?.newCoreFamilies?.length || 0) > 0 && <span className="text-muted-foreground">New CDN families ({cdnLaneUpdate?.newCoreFamilies?.length}): {cdnLaneUpdate?.newCoreFamilies?.join(' · ')}</span>}
              </div>
            )}
            {attentionItems.length > 0 && (
              <div className="mb-2 border-l-2 border-primary/70 bg-primary/5 px-3 py-2 text-[11px]" aria-label="Attention needed">
                <strong className="text-primary">Attention needed</strong>
                {attentionItems.map((item, index) => (
                  <p key={`${item.label}-${index}`} className="mt-1 text-slate-300">
                    <span className="font-medium">{item.label}</span>{item.detail ? ` · ${item.detail}` : ''}{item.affected ? ` · Affected: ${item.affected}` : ''}
                  </p>
                ))}
              </div>
            )}
            {currentTransfer && (setupRunning || coreRefreshRunning) && (
              <p className="mb-2 px-1 text-[10px] text-muted-foreground">
                {currentTransfer.label || 'Current transfer'} · {formatTransferBytes(currentTransfer.receivedBytes)}
                {isFiniteNumber(currentTransfer.totalBytes) && currentTransfer.totalBytes > 0 ? ' / ' + formatTransferBytes(currentTransfer.totalBytes) : ''}
              </p>
            )}
            <div className="overflow-hidden rounded-md border border-border/80 bg-background/35">
              <div className="grid grid-cols-[4.6rem_1.5rem_minmax(0,1fr)] border-b border-border/70 px-3 py-1.5 text-[9px] font-semibold uppercase tracking-wide text-muted-foreground">
                <span>Time</span><span></span><span>Activity</span>
              </div>
              <div ref={logContainerRef} onScroll={handleLogScroll} role="log" aria-label="Operation activity" className="max-h-52 min-h-20 overflow-y-auto px-3 py-1 font-mono select-text">
                {visibleActivityLog.length > 0 ? visibleActivityLog.map((evt) => (
                  <div key={evt.seq} className="grid grid-cols-[4.6rem_1.5rem_minmax(0,1fr)] gap-0 border-b border-border/40 py-1.5 text-[10px] leading-relaxed last:border-0">
                    <time className="tabular-nums text-muted-foreground">{new Date(evt.ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}</time>
                    <StepIcon status={evt.kind === 'step' ? evt.message.match(/^\[(\w+)\]/)?.[1] || 'ok' : 'info'} />
                    <span className="min-w-0 break-words text-slate-300">{evt.kind === 'step' ? evt.message.replace(/^\[\w+\]\s+/, '') : evt.message}</span>
                  </div>
                )) : setupSteps.length > 0 ? setupSteps.map((step, index) => (
                  <div key={index} className="flex items-start gap-2 border-b border-border/40 py-1.5 text-[10px] last:border-0">
                    <StepIcon status={step.status} />
                    <span className="text-slate-300">{step.step}{step.detail ? ' · ' + step.detail : ''}</span>
                  </div>
                )) : <p className="py-4 text-center text-[11px] text-muted-foreground">No recent activity. Check core updates or run Check setup to see a live log.</p>}
              </div>
            </div>
            {!setupRunning && !coreRefreshRunning && hasCheckResults && (
              <div className="mt-2 flex flex-wrap items-center gap-3 px-1 text-[10px] text-muted-foreground">
                <span>{stepsOk} passed</span><span>{warningCount} warnings</span><span>{errorCount} errors</span>
                <button type="button" className="ml-auto text-primary hover:underline" onClick={() => void dismissConfigResults()}>Dismiss result</button>
              </div>
            )}
          </div>
        )}
      </section>

      <div
        data-dashboard-section="detected-systems"
        className="grid min-w-0 items-start gap-3.5 min-[1120px]:grid-cols-[minmax(0,1fr)_20.5rem]"
      >
        <section className="min-w-0 overflow-hidden rounded-lg border border-border bg-card shadow-[0_14px_32px_rgba(0,0,0,0.13)]" aria-labelledby="detected-systems-heading">
          <div className="flex h-[52px] items-center border-b border-border px-4">
            <div>
              <h2 id="detected-systems-heading" className="text-base font-semibold text-slate-100">Detected systems</h2>
              <p className="mt-0.5 text-[10px] text-muted-foreground">Library and emulator readiness by platform.</p>
            </div>
          </div>

          {loading ? (
            <div className="flex min-h-[160px] items-center justify-center gap-2 text-sm text-muted-foreground">
              <span className="size-4 animate-spin rounded-full border-2 border-primary/30 border-t-primary" />Loading systems…
            </div>
          ) : systems.length === 0 && archiveOnlySystems.length === 0 ? (
            <div className="flex min-h-[160px] flex-col items-center justify-center px-6 text-center">
              <Gamepad2 className="size-8 text-muted-foreground" />
              <p className="mt-3 text-sm font-medium">No systems detected</p>
              <p className="mt-1 max-w-md text-xs text-muted-foreground">Run Check setup, or confirm that ROMs are mounted under <code className="rounded bg-muted px-1 py-0.5">/roms/</code>.</p>
            </div>
          ) : (
            <div className="overflow-x-auto select-text">
              <div role="table" aria-label="Detected systems readiness" className="min-w-[760px]">
                <div role="row" className="grid h-8 grid-cols-[minmax(10rem,1.5fr)_4rem_6.5rem_6rem_5.5rem_7rem_5rem] items-center bg-background/25 px-3 text-[9px] font-semibold uppercase tracking-[0.08em] text-muted-foreground">
                  <span role="columnheader">System</span><span role="columnheader">Games</span><span role="columnheader">Web core</span><span role="columnheader">Native</span><span role="columnheader">Artwork</span><span role="columnheader">Configuration</span><span role="columnheader" />
                </div>
                {displayedSystems.map(({ kind, system }) => {
                  if (kind === 'inventory') {
                    const profile = systems.find((candidate) => candidate.id === system.id);
                    const isSwitch2 = system.id === 'switch2';
                    const configLabel = profile?.hasConfig ? 'Ready'
                      : isSwitch2 && !profile ? 'Catalog only'
                        : isSwitch2 ? 'Needs setup' : 'Needs ISO';
                    return (
                    <div key={system.id} role="row" className="grid h-9 grid-cols-[minmax(10rem,1.5fr)_4rem_6.5rem_6rem_5.5rem_7rem_5rem] items-center border-t border-border/80 px-3 text-[11px] text-slate-300 transition-colors hover:bg-muted/20">
                    <span role="cell" className="flex min-w-0 items-center gap-2 font-semibold text-slate-100">
                      <PlatformIcon systemId={system.id} className="size-4" />
                      <span className="truncate">{getProperSystemName(system.id)}</span>
                      <Badge variant="outline" className="h-4 shrink-0 border-amber-400/40 px-1 text-[8px] uppercase tracking-wide text-amber-300">{isSwitch2 ? 'Beta' : 'Archive only'}</Badge>
                    </span>
                    <span role="cell" className="tabular-nums" title={`${system.archiveCount} indexed files; native gameplay has not been verified`}>{isSwitch2 ? system.archiveCount.toLocaleString() : '0 ready'}</span>
                    <span role="cell">{isSwitch2 ? <span className="text-amber-300" title="No qualified browser core; Switch 2 is a native-client beta">Native only</span> : <span className="text-muted-foreground">Not offered</span>}</span>
                    <span role="cell"><StatusDot tone="warning" label="Beta" /></span>
                    <span role="cell"><StatusDot tone={mediaStorageState === 'idle' || mediaStorageState === 'loading' || mediaStorageState === 'error' ? 'neutral' : Number(mediaStorage?.[system.id] || 0) > 0 ? 'good' : 'warning'} label={mediaStorageState === 'idle' || mediaStorageState === 'loading' ? 'Checking' : mediaStorageState === 'error' ? 'Unavailable' : Number(mediaStorage?.[system.id] || 0) > 0 ? 'Stored' : 'No media'} /></span>
                    <span role="cell"><StatusDot tone={profile?.hasConfig ? 'good' : isSwitch2 && !profile ? 'neutral' : 'warning'} label={configLabel} /></span>
                    <span role="cell" className="text-right"><Link to={isSwitch2 ? '/configs?system=switch2' : '/roms'} className="text-[10px] text-sky-400 hover:text-sky-300">{isSwitch2 ? 'Open settings' : 'Open scanner'}</Link></span>
                    </div>
                  );
                  }
                  const core = coreStatus[system.id];
                  const mediaBytes = mediaStorage?.[system.id] || 0;
                  const isNativeClientBeta = isClientNativeBetaSystem(system.id);
                  return (
                    <div key={system.id} role="row" className="grid h-9 grid-cols-[minmax(10rem,1.5fr)_4rem_6.5rem_6rem_5.5rem_7rem_5rem] items-center border-t border-border/80 px-3 text-[11px] text-slate-300 transition-colors hover:bg-muted/20">
                      <span role="cell" className="flex min-w-0 items-center gap-2 font-semibold text-slate-100">
                        <PlatformIcon systemId={system.id} className="size-4" />
                        <span className="truncate">{getProperSystemName(system.id)}</span>
                        {SYSTEMS[system.id]?.releaseStatus === 'beta' && (
                          <Badge variant="outline" className="h-4 shrink-0 border-amber-400/40 px-1 text-[8px] uppercase tracking-wide text-amber-300">Beta</Badge>
                        )}
                      </span>
                      <span role="cell" className="tabular-nums">{system.gameCount.toLocaleString()}</span>
                      <span role="cell">
                        {isNativeClientBeta
                          ? <span className="text-amber-300" title="No qualified web core; use a supported native client">Native only</span>
                          : <StatusDot tone={core?.present ? 'good' : 'error'} label={core?.present ? 'Available' : core ? 'Missing' : 'Unmapped'} />}
                      </span>
                      <span role="cell" title="Native clients bundle their own cores. Support varies by client and game.">
                        {isNativeClientBeta
                          ? <StatusDot tone="warning" label="Beta" />
                          : SYSTEMS[system.id]?.id === system.id
                            ? <StatusDot tone="good" label="Available" />
                            : <StatusDot tone="error" label="Unavailable" />}
                      </span>
                      <span role="cell"><StatusDot tone={mediaStorageState === 'idle' || mediaStorageState === 'loading' ? 'neutral' : mediaStorageState === 'error' ? 'neutral' : mediaBytes > 0 ? 'good' : 'warning'} label={mediaStorageState === 'idle' || mediaStorageState === 'loading' ? 'Checking' : mediaStorageState === 'error' ? 'Unavailable' : mediaBytes > 0 ? 'Stored' : 'No media'} /></span>
                      <span role="cell"><StatusDot tone={system.hasConfig ? 'good' : 'warning'} label={system.hasConfig ? 'Ready' : 'Needs setup'} /></span>
                      <span role="cell" className="text-right">
                        <Link to={`/configs?system=${encodeURIComponent(system.id)}`} className="text-[10px] text-sky-400 transition hover:text-sky-300">Open settings</Link>
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </section>

        <aside className="grid min-w-0 self-start content-start gap-3.5 min-[1120px]:sticky min-[1120px]:top-0">
          <section className="min-w-0 overflow-hidden rounded-lg border border-border bg-card shadow-[0_14px_32px_rgba(0,0,0,0.13)]" aria-labelledby="retroachievements-heading">
            <div className="flex items-center gap-2.5 border-b border-border px-4 py-3">
              <Trophy className="size-4 shrink-0 text-primary" />
              <h2 id="retroachievements-heading" className="min-w-0 flex-1 text-sm font-semibold text-slate-100">RetroAchievements</h2>
              <span className={`rounded px-2 py-1 text-[10px] font-semibold ${retroAchievements?.runtimeAvailable ? 'bg-emerald-400/10 text-emerald-300' : 'bg-primary/10 text-primary'}`}>
                {retroAchievements === null ? 'Checking' : retroAchievements.runtimeAvailable ? 'Connected' : 'Needs setup'}
              </span>
            </div>
            <div className="px-4 pb-3.5">
            <div className="mt-3 flex min-w-0 items-center gap-2">
              <span className="shrink-0 text-[10px] font-medium text-muted-foreground">Player scope</span>
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button type="button" variant="outline" size="sm" className="h-8 min-w-0 flex-1 justify-between gap-1.5 bg-background/35 px-2 text-[10px]" aria-label="Choose player">
                    <Users className="size-3.5 text-muted-foreground" />
                    <span className="min-w-0 flex-1 truncate text-left">{selectedPlayerLabel}</span>
                    <ChevronDown className="size-3 shrink-0" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-60">
                  <DropdownMenuRadioGroup value={effectivePlayerId} onValueChange={setSelectedPlayerId}>
                    <DropdownMenuRadioItem value="all" className="gap-2 text-xs">
                      <span className="min-w-0 flex-1 truncate">All players</span>
                      <span className="text-[10px] text-muted-foreground">{accountCount === null ? 'Unavailable' : `${accountCount ?? '…'} accounts`}</span>
                    </DropdownMenuRadioItem>
                    {accountUsers.map((user) => (
                      <DropdownMenuRadioItem key={user.id} value={user.id} className="gap-2 text-xs">
                        <span className="min-w-0 flex-1 truncate">{user.nickname || user.username}</span>
                        <span className="text-[10px] capitalize text-muted-foreground">{user.status || user.role || 'Account'}</span>
                      </DropdownMenuRadioItem>
                    ))}
                  </DropdownMenuRadioGroup>
                  {accountUsersError && <p className="px-2 py-1.5 text-[10px] text-destructive">Player list unavailable</p>}
                </DropdownMenuContent>
              </DropdownMenu>
            </div>

            <div className="mt-3 border-t border-border/70 pt-2">
              <StatusLine label="Players" value={accountStatusError ? 'Unavailable' : `${accountCount ?? '…'} accounts · ${policyLabel}`} />
              <StatusLine label="Service setup" value={metadataCredentialLabel} positive={retroAchievements?.webApiKeyConfigured === true} />
              <StatusLine label="Achievement play" value={runtimeLabel} positive={retroAchievements?.runtimeAvailable === true} />
              <StatusLine label="Web achievement systems" value={coreReadinessLabel} positive={achievementMatrix ? webAchievementSummary.ready > 0 : retroAchievements?.runtimeCoreReady === true} />
            </div>

            {webAchievementGaps.length > 0 && (
              <details className="group mt-2 overflow-hidden rounded-md border border-border bg-background/25">
                <summary className="flex min-h-8 cursor-pointer list-none items-center gap-2 px-2.5 text-[10px] font-medium text-slate-300 marker:hidden">
                  <AlertCircle className="size-3.5 shrink-0 text-primary" />
                  <span>{awardProvenPilots.length} award-proven pilots · {webAchievementGaps.length - awardProvenPilots.length} unresolved</span>
                  <ChevronDown className="ml-auto size-3.5 text-muted-foreground transition-transform group-open:rotate-180" />
                </summary>
                <div className="divide-y divide-border/70 border-t border-border px-2.5">
                  {awardProvenPilots.length > 0 && (
                    <AchievementGapRow
                      systems={awardProvenPilots.map((system) => system.name)}
                      status="Award earned; limited rollout"
                    />
                  )}
                  {retroAchievementsQualifying.length > 0 && (
                    <AchievementGapRow
                      systems={retroAchievementsQualifying.map((system) => system.name)}
                      status="Provider award not verified"
                    />
                  )}
                  {retroAchievementsReplacementGaps.length > 0 && (
                    <AchievementGapRow
                      systems={retroAchievementsReplacementGaps.map((system) => system.name)}
                      status="Compatible core required"
                    />
                  )}
                  {retroAchievementsCoreGaps.length > 0 && (
                    <AchievementGapRow
                      systems={retroAchievementsCoreGaps.map((system) => system.name)}
                      status="Qualified core unavailable"
                    />
                  )}
                </div>
              </details>
            )}

            <Button asChild variant="outline" className="mt-3 h-9 w-full bg-background/25 text-xs">
              <Link to="/settings?tab=achievements">Manage RetroAchievements</Link>
            </Button>
            </div>
          </section>

          <section className="min-w-0 overflow-hidden rounded-lg border border-border bg-card shadow-[0_14px_32px_rgba(0,0,0,0.13)]" aria-labelledby="attention-summary-heading">
            <div className="flex items-center gap-2.5 border-b border-border px-4 py-3">
              <AlertCircle className="size-4 shrink-0 text-primary" />
              <h2 id="attention-summary-heading" className="text-sm font-semibold text-slate-100">Attention summary</h2>
            </div>
            <div className="divide-y divide-border/70 px-4 py-1">
              <AttentionSummaryRow count={missingWebCoreCount} label="systems without a web core" href="/settings?tab=cores" />
              <AttentionSummaryRow count={systemsWithoutMediaCount} label="systems without stored media" href="/scraper" />
              <AttentionSummaryRow count={missingConfigCount} label="systems needing configuration" href="/configs" />
              <div className="flex min-h-10 items-center gap-2 text-[11px]">
                <span className={`size-1.5 shrink-0 rounded-full ${updateCheckState === 'idle' || updateCheckState === 'loading' ? 'bg-slate-500' : updateCheckState === 'error' ? 'bg-red-400' : totalUpdateCount > 0 ? 'bg-primary' : 'bg-emerald-400'}`} />
                <span className="text-slate-300">{updateCheckState === 'idle' ? 'Update check not run yet' : updateCheckState === 'error' ? 'Update check unavailable' : updateCheckState === 'loading' ? 'Checking emulator updates' : totalUpdateCount > 0 ? `${totalUpdateCount} emulator update${totalUpdateCount === 1 ? '' : 's'} available` : 'Emulators up to date'}</span>
              </div>
            </div>
          </section>

        </aside>
      </div>
    </div>
  );
}

function SummaryMetric({
  icon,
  iconClassName,
  label,
  value,
  suffix,
  secondaryLabel,
}: {
  icon: React.ReactNode;
  iconClassName: string;
  label: string;
  value: React.ReactNode;
  suffix?: string;
  secondaryLabel?: string;
}) {
  const content = (
    <>
      <span className={`shrink-0 [&>svg]:size-[22px] ${iconClassName}`}>{icon}</span>
      <div className="min-w-0">
        <strong className="block whitespace-nowrap text-[22px] font-bold leading-none tracking-[-0.03em] text-slate-100 tabular-nums">
          {value} {suffix && <small className="text-sm font-semibold text-slate-400">{suffix}</small>}
        </strong>
        <span className="mt-2 block truncate text-[11px] leading-tight text-muted-foreground select-text" title={secondaryLabel ? `${label} · ${secondaryLabel}` : label}>{label}</span>
      </div>
    </>
  );
  return (
    <div className="flex min-h-[84px] min-w-0 items-center justify-center gap-2.5 bg-card px-3 py-3">
      {content}
    </div>
  );
}

type ReadinessTone = 'good' | 'warning' | 'error';

function StatusDot({ tone, label }: { tone: ReadinessTone | 'neutral'; label: string }) {
  const dotClassName = tone === 'good'
    ? 'bg-emerald-400 shadow-[0_0_0_3px_rgba(52,211,153,0.10)]'
    : tone === 'warning'
      ? 'bg-primary shadow-[0_0_0_3px_hsl(var(--primary)/0.10)]'
      : tone === 'error'
        ? 'bg-red-400 shadow-[0_0_0_3px_rgba(248,113,113,0.10)]'
        : 'bg-muted-foreground';
  return (
    <span className="flex items-center gap-1.5 whitespace-nowrap">
      <span className={`size-1.5 rounded-full ${dotClassName}`} />
      <span>{label}</span>
    </span>
  );
}

function StatusLine({ label, value, positive = false }: { label: string; value: string; positive?: boolean }) {
  return (
    <div className="flex min-h-[27px] items-center justify-between gap-3 border-b border-border/70 text-[10px] last:border-b-0">
      <span className="text-slate-400">{label}</span>
      <strong className={`text-right font-semibold ${positive ? 'text-emerald-400' : 'text-slate-300'}`}>{value}</strong>
    </div>
  );
}

function AttentionSummaryRow({ count, label, href }: { count: number | null; label: string; href: string }) {
  const hasIssue = count !== null && count > 0;
  return (
    <Link to={href} className="flex min-h-10 items-center gap-2 text-[11px] transition-colors hover:text-slate-100">
      <span className={`size-1.5 shrink-0 rounded-full ${hasIssue ? 'bg-primary' : 'bg-emerald-400'}`} />
      <span className="text-slate-300">{count === null ? 'Checking' : count} {label}</span>
    </Link>
  );
}


function AchievementGapRow({ systems, status }: { systems: string[]; status: string }) {
  return (
    <div className="flex items-start justify-between gap-3 py-2 text-[10px]">
      <span className="min-w-0 text-slate-300">{systems.join(' · ')}</span>
      <span className="shrink-0 text-right text-muted-foreground">{status}</span>
    </div>
  );
}
