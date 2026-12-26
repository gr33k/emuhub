import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Progress } from '@/components/ui/progress';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Checkbox } from '@/components/ui/checkbox';
import { Download, Image, Film, Package2, MonitorPlay, AlertCircle, Check, LoaderCircle, Square, X } from 'lucide-react';
import { getAllSystems } from '@/config/systems';
import SystemSelectLabel from '@/components/SystemSelectLabel';
import { cn } from '@/lib/utils';

const API_BASE = import.meta.env.VITE_API_BASE || '';
const monitorPaneStyle = { minHeight: '12rem', height: '42vh', maxHeight: '28rem' };

type ArtType = 'logos' | 'backgrounds' | 'corners' | 'videos' | 'bezels';
type BoxArtStyle = '2d' | '3d';
type WheelStyle = 'wheel' | 'carbon' | 'steel';
type BezelFormat = '16-9' | '4-3';
type ScanScope = 'empty' | 'missing' | 'all';

const regionOptions = [
  { value: 'us', label: 'USA / North America' },
  { value: 'wor', label: 'World' },
  { value: 'eu', label: 'Europe' },
  { value: 'jp', label: 'Japan' },
  { value: 'de', label: 'Germany' },
  { value: 'fr', label: 'France' },
  { value: 'uk', label: 'United Kingdom' },
];

function getSavedScanScope(): ScanScope {
  const saved = localStorage.getItem('screenscraper_scan_scope');
  return saved === 'missing' || saved === 'all' ? saved : 'empty';
}

interface GameResult {
  game: string;
  system: string;
  titleId?: string;
  previewStatus?: string;
  previewRoles?: string[];
  providerOptions?: Array<{ provider: string; title: string }>;
  logos: 'ok' | 'skip' | 'fail' | 'not_found' | 'pending';
  backgrounds: 'ok' | 'skip' | 'fail' | 'not_found' | 'pending';
  corners: 'ok' | 'skip' | 'fail' | 'not_found' | 'pending';
  videos: 'ok' | 'skip' | 'fail' | 'not_found' | 'pending';
  bezels?: 'ok' | 'skip' | 'fail' | 'not_found' | 'pending';
  bezelSavedFormats?: BezelFormat[];
  error?: string;
}

interface JobLog {
  timestamp: string;
  level: 'info' | 'warn' | 'error';
  message: string;
}

interface ArtJobResponse {
  id?: string;
  status: 'running' | 'done' | 'error' | 'cancelled' | 'quota_reached' | 'interrupted';
  progress: number;
  current: string;
  total: number;
  completed: number;
  logs: JobLog[];
  gameResults?: GameResult[];
  downloads?: Partial<Record<ArtType | "screenshots", number>>;
  error?: string | null;
  userMessage?: string | null;
  resumable?: boolean;
  scope?: ScanScope;
  quota?: {
    requestsToday?: number;
    maxRequestsPerDay?: number | null;
    maxRequestsPerMinute?: number | null;
    workers?: number;
    requestsThisRun?: number;
  } | null;
}

const scanScopeOptions: Array<{ value: ScanScope; label: string; description: string }> = [
  {
    value: 'empty',
    label: 'Games With No Media',
    description: 'Only queue games that have no media yet.',
  },
  {
    value: 'missing',
    label: 'Games Missing Selected Media',
    description: 'Queue games missing one or more selected media types.',
  },
  {
    value: 'all',
    label: 'All Games',
    description: 'Review every game while keeping existing files.',
  },
];

const artOptions: Array<{ type: ArtType; label: string; shortLabel: string; description: string; icon: React.ReactNode }> = [
  {
    type: 'logos',
    label: 'Wheel Logo',
    shortLabel: 'L',
    description: 'Game-list wheel or marquee.',
    icon: <Image className="w-4 h-4" />,
  },
  {
    type: 'corners',
    label: 'Box Art',
    shortLabel: 'B',
    description: '2D or 3D cover art.',
    icon: <Package2 className="w-4 h-4" />,
  },
  {
    type: 'backgrounds',
    label: 'Screenshot',
    shortLabel: 'S',
    description: 'Still shown before video.',
    icon: <MonitorPlay className="w-4 h-4" />,
  },
  {
    type: 'videos',
    label: 'Video',
    shortLabel: 'V',
    description: 'Gameplay preview clip.',
    icon: <Film className="w-4 h-4" />,
  },
  {
    type: 'bezels',
    label: 'Game Bezel',
    shortLabel: 'Z',
    description: 'Download a game-specific candidate for fit review; never activates automatically.',
    icon: <Image className="w-4 h-4" />,
  },
];

const mediaFormatHints: Record<ArtType, { format: string; dimensions: string }> = {
  logos: { format: 'Transparent PNG', dimensions: '400 × 200 px example' },
  corners: { format: 'PNG · 2D or 3D', dimensions: '345 × 680 px example' },
  backgrounds: { format: 'PNG', dimensions: '1920 × 1080 px example' },
  videos: { format: 'MP4', dimensions: 'Up to 1280 px wide if optimized' },
  bezels: { format: 'PNG candidate', dimensions: '16:9 or 4:3 · min 640 × 360 px' },
};

function hasPreview(game: GameResult, role: ArtType) {
  if (game.previewStatus !== 'preview-staged') return false;
  const roles = new Set(game.previewRoles || []);
  if (role === 'logos') return roles.has('logo') || roles.has('wheel');
  if (role === 'corners') return roles.has('corner') || roles.has('artworkCandidate');
  if (role === 'backgrounds') return roles.has('background') || roles.has('screenshot');
  if (role === 'videos') return roles.has('video');
  return roles.has('bezel');
}

function statusIcon(s: string, preview = false) {
  if (s === 'ok') return <span title="Media saved"><Check className="inline-block w-3.5 h-3.5 text-green-500" /></span>;
  if (preview && s === 'not_found') return <span title="Candidate staged; source review required before publishing"><AlertCircle className="inline-block w-3.5 h-3.5 text-amber-400" /></span>;
  if (s === 'not_found') return <span title="No matching media found"><X className="inline-block w-3.5 h-3.5 text-destructive" /></span>;
  if (s === 'fail') return <span title="Media download failed"><X className="inline-block w-3.5 h-3.5 text-destructive" /></span>;
  if (s === 'skip') return <span className="text-muted-foreground text-[10px]" title="Not requested">—</span>;
  return <span className="text-muted-foreground text-[10px]" title="In progress">…</span>;
}

export default function MediaScraper() {
  const [selectedSystem, setSelectedSystem] = useState<string>('all');
  const [artTypes, setArtTypes] = useState<ArtType[]>(['logos', 'backgrounds', 'corners', 'videos']);
  const [boxArtStyle, setBoxArtStyle] = useState<BoxArtStyle>(() => (localStorage.getItem('screenscraper_box_art_style') as BoxArtStyle) || '3d');
  const [wheelStyle, setWheelStyle] = useState<WheelStyle>(() => {
    const saved = localStorage.getItem('screenscraper_wheel_style');
    return saved === 'carbon' || saved === 'steel' ? saved : 'wheel';
  });
  const [preferredRegion, setPreferredRegion] = useState(() => {
    const saved = localStorage.getItem('screenscraper_preferred_region');
    return regionOptions.some(region => region.value === saved) ? saved! : 'us';
  });
  const [bezelFormats, setBezelFormats] = useState<BezelFormat[]>(() =>
    localStorage.getItem('screenscraper_bezel_4_3') === 'true' ? ['16-9', '4-3'] : ['16-9']);
  const [scanScope, setScanScope] = useState<ScanScope>(getSavedScanScope);
  const [downloading, setDownloading] = useState(false);
  const [gameResults, setGameResults] = useState<GameResult[]>([]);
  const [downloads, setDownloads] = useState<ArtJobResponse['downloads']>();
  const previewCount = useMemo(() => gameResults.filter(game => game.previewStatus === 'preview-staged').length, [gameResults]);
  const [progress, setProgress] = useState(0);
  const [totalGames, setTotalGames] = useState(0);
  const [completedGames, setCompletedGames] = useState(0);
  const [jobLogs, setJobLogs] = useState<JobLog[]>([]);
  const [currentItem, setCurrentItem] = useState('');
  const [currentJobId, setCurrentJobId] = useState<string | null>(null);
  const [jobStatus, setJobStatus] = useState<ArtJobResponse['status'] | null>(null);
  const [userMessage, setUserMessage] = useState<string | null>(null);
  const [resumable, setResumable] = useState(false);
  const [serverHasCredentials, setServerHasCredentials] = useState(false);

  const pollRef = useRef<number | null>(null);
  const pollInFlightRef = useRef(false);
  const pollAbortRef = useRef<AbortController | null>(null);
  const pollWarningShownRef = useRef(false);
  const logContainerRef = useRef<HTMLDivElement>(null);
  const resultsContainerRef = useRef<HTMLDivElement>(null);
  const logScrolledAway = useRef(false);
  const resultsScrolledAway = useRef(false);

  const allSystems = getAllSystems();
  const alphabetizedSystems = useMemo(
    () => [...allSystems].sort((a, b) => a.name.localeCompare(b.name)),
    [allSystems],
  );

  const scraperSettings = useMemo(() => {
    const raw = localStorage.getItem('emuhub_settings');
    if (!raw) return { user: '', pass: '' };
    try {
      const parsed = JSON.parse(raw);
      return {
        user: parsed?.screenscraper?.user || localStorage.getItem('screenscraper_user') || '',
        pass: parsed?.screenscraper?.pass || '',
      };
    } catch {
      return { user: '', pass: '' };
    }
  }, []);

  useEffect(() => {
    fetch(`${API_BASE}/api/admin/settings`, { cache: 'no-store' })
      .then((r) => r.ok ? r.json() : null)
      .then((data) => {
        setServerHasCredentials(Boolean(data?._credentialStatus?.screenscraper));
      })
      .catch(() => {});
  }, []);

  const stopPolling = useCallback(() => {
    if (pollRef.current) { window.clearInterval(pollRef.current); pollRef.current = null; }
    pollAbortRef.current?.abort();
    pollAbortRef.current = null;
    pollInFlightRef.current = false;
  }, []);

  const applyJobState = useCallback((data: ArtJobResponse) => {
    setJobStatus(data.status);
    setProgress(data.progress || 0);
    setTotalGames(data.total || 0);
    setCompletedGames(data.completed || 0);
    setCurrentItem(data.status === 'done' ? 'Scraping Complete' : (data.current || ''));
    setJobLogs(data.logs || []);
    setGameResults(data.gameResults || []);
    setDownloads(data.downloads);
    setUserMessage(data.userMessage || null);
    setResumable(Boolean(data.resumable));
    if (data.scope) setScanScope(data.scope);
    pollWarningShownRef.current = false;

    if (data.status !== 'running') {
      setDownloading(false);
      setCurrentJobId(null);
      stopPolling();
    }
  }, [stopPolling]);

  const pollJob = useCallback(async (jobId: string) => {
    if (pollInFlightRef.current) return null;
    pollInFlightRef.current = true;
    const controller = new AbortController();
    pollAbortRef.current = controller;
    const timeout = window.setTimeout(() => controller.abort(), 10000);
    try {
      let res = await fetch(`${API_BASE}/api/admin/scrape-media/${jobId}`, { cache: 'no-store', signal: controller.signal });
      if (res.status === 404) {
        res = await fetch(`${API_BASE}/api/admin/scrape-media-active`, { cache: 'no-store', signal: controller.signal });
      }
      if (!res.ok) throw new Error(`Job polling failed (${res.status})`);
      const data: ArtJobResponse | null = await res.json();
      if (!data?.id) throw new Error('The server has no active or recent media scan');
      setCurrentJobId(data.id);
      applyJobState(data);
      return data;
    } finally {
      window.clearTimeout(timeout);
      if (pollAbortRef.current === controller) pollAbortRef.current = null;
      pollInFlightRef.current = false;
    }
  }, [applyJobState]);

  const handlePollFailure = useCallback((error: unknown) => {
    setCurrentItem('Connection interrupted; retrying job status...');
    if (pollWarningShownRef.current) return;
    pollWarningShownRef.current = true;
    setJobLogs((prev) => [...prev, {
      timestamp: new Date().toISOString(),
      level: 'warn',
      message: error instanceof Error ? `${error.message}; retrying` : 'Job status connection interrupted; retrying',
    }]);
  }, []);

  useEffect(() => {
    // On mount, check for active/recent job to reconnect
    fetch(`${API_BASE}/api/admin/scrape-media-active`)
      .then(r => r.json())
      .then(data => {
        if (data && data.id && data.status === 'running') {
          setCurrentJobId(data.id);
          setDownloading(true);
          applyJobState(data);
          pollRef.current = window.setInterval(() => {
            pollJob(data.id).catch(handlePollFailure);
          }, 1500);
        } else if (data && data.id) {
          applyJobState(data);
        }
      })
      .catch(() => {});

    return () => { if (pollRef.current) window.clearInterval(pollRef.current); };
  }, [applyJobState, handlePollFailure, pollJob]);

  const toggleArtType = (type: ArtType) => {
    if (type === 'bezels' && !artTypes.includes('bezels') && scanScope === 'empty') {
      setScanScope('missing');
      localStorage.setItem('screenscraper_scan_scope', 'missing');
    }
    setArtTypes((prev) => (prev.includes(type) ? prev.filter((t) => t !== type) : [...prev, type]));
  };

  const handleBoxArtStyleChange = (value: BoxArtStyle) => { setBoxArtStyle(value); localStorage.setItem('screenscraper_box_art_style', value); };
  const handleWheelStyleChange = (value: WheelStyle) => { setWheelStyle(value); localStorage.setItem('screenscraper_wheel_style', value); };
  const handlePreferredRegionChange = (value: string) => { setPreferredRegion(value); localStorage.setItem('screenscraper_preferred_region', value); };
  const handleFourThreeChange = (checked: boolean) => {
    setBezelFormats(checked ? ['16-9', '4-3'] : ['16-9']);
    localStorage.setItem('screenscraper_bezel_4_3', String(checked));
  };
  const handleScanScopeChange = (value: ScanScope) => { setScanScope(value); localStorage.setItem('screenscraper_scan_scope', value); };

  const stopDownload = useCallback(async () => {
    if (!currentJobId) return;
    await fetch(`${API_BASE}/api/admin/scrape-media/${currentJobId}/cancel`, { method: 'POST' }).catch(() => undefined);
  }, [currentJobId]);

  const startDownload = useCallback(async () => {
    setDownloading(true);
    setProgress(0);
    setGameResults([]);
    setDownloads(undefined);
    setJobLogs([]);
    setCurrentItem('');
    setJobStatus('running');
    setUserMessage(null);
    setResumable(false);
    logScrolledAway.current = false;
    resultsScrolledAway.current = false;
    stopPolling();

    try {
      const res = await fetch(`${API_BASE}/api/admin/scrape-media`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          systemId: selectedSystem === 'all' ? null : selectedSystem,
          artTypes,
          boxArtStyle,
          wheelStyle,
          preferredRegion,
          bezelFormats,
          scope: scanScope,
        }),
      });
      if (!res.ok) throw new Error(`Server returned ${res.status}`);
      const data = await res.json();
      if (!data.jobId) throw new Error('No job ID returned');

      setCurrentJobId(data.jobId);
      const initialState = await pollJob(data.jobId);
      if (initialState?.status === 'running') {
        pollRef.current = window.setInterval(() => {
          pollJob(data.jobId).catch(handlePollFailure);
        }, 1500);
      }
    } catch (err) {
      setDownloading(false);
      setJobStatus('error');
      setJobLogs((prev) => [...prev, { timestamp: new Date().toISOString(), level: 'error', message: err instanceof Error ? err.message : 'Server not reachable' }]);
    }
  }, [artTypes, bezelFormats, boxArtStyle, handlePollFailure, pollJob, preferredRegion, scanScope, selectedSystem, stopPolling, wheelStyle]);

  const resumeDownload = useCallback(async () => {
    setDownloading(true);
    setJobStatus('running');
    setUserMessage(null);
    stopPolling();
    try {
      const res = await fetch(`${API_BASE}/api/admin/scrape-media-resume`, { method: 'POST' });
      if (res.status === 409) {
        const completed = await res.json();
        if (completed?.job?.id) {
          applyJobState(completed.job);
          setUserMessage(completed.error || 'The most recent media scan already completed.');
          return;
        }
      }
      if (res.status === 404) {
        const recentRes = await fetch(`${API_BASE}/api/admin/scrape-media-active`, { cache: 'no-store' });
        const recent = recentRes.ok ? await recentRes.json() : null;
        if (recent?.id) {
          applyJobState(recent);
          setUserMessage(recent.status === 'done'
            ? 'The most recent media scan already completed.'
            : 'No saved media scan is available to resume.');
          return;
        }
      }
      if (!res.ok) {
        const detail = await res.json().catch(() => null);
        throw new Error(detail?.error || `Server returned ${res.status}`);
      }
      const data = await res.json();
      if (!data.jobId) throw new Error('No resumed job ID returned');
      setCurrentJobId(data.jobId);
      setResumable(false);
      const initialState = await pollJob(data.jobId);
      if (initialState?.status === 'running') {
        pollRef.current = window.setInterval(() => {
          pollJob(data.jobId).catch(handlePollFailure);
        }, 1500);
      }
    } catch (err) {
      setDownloading(false);
      setJobStatus('error');
      setJobLogs((prev) => [...prev, { timestamp: new Date().toISOString(), level: 'error', message: err instanceof Error ? err.message : 'Could not resume saved scan' }]);
    }
  }, [applyJobState, handlePollFailure, pollJob, stopPolling]);

  // Auto-scroll log to bottom when new entries arrive (only if user hasn't scrolled away)
  useEffect(() => {
    const logEl = logContainerRef.current;
    if (logEl && !logScrolledAway.current) {
      logEl.scrollTop = logEl.scrollHeight;
    }
  }, [jobLogs.length]);

  // Auto-scroll results to bottom
  useEffect(() => {
    const el = resultsContainerRef.current;
    if (el && !resultsScrolledAway.current) {
      el.scrollTop = el.scrollHeight;
    }
  }, [gameResults.length]);

  const handleLogScroll = () => {
    const el = logContainerRef.current;
    if (!el) return;
    const isAtBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 30;
    logScrolledAway.current = !isAtBottom;
  };

  const handleResultsScroll = () => {
    const el = resultsContainerRef.current;
    if (!el) return;
    const isAtBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 30;
    resultsScrolledAway.current = !isAtBottom;
  };

  const hasCredentials = !!(serverHasCredentials || scraperSettings.user);
  const progressMessage = jobStatus === 'done'
    ? 'Scraping Complete'
    : jobStatus === 'cancelled'
      ? 'Scraping Cancelled'
      : jobStatus === 'quota_reached'
        ? 'Daily Scrape Limit Reached'
      : jobStatus === 'interrupted'
        ? 'Scan Interrupted'
      : jobStatus === 'error'
        ? 'Scraping Failed'
        : currentItem || 'Waiting for ScreenScraper response...';
  const activeScope = scanScopeOptions.find((option) => option.value === scanScope) || scanScopeOptions[0];
  const hasProgress = downloading || progress > 0 || jobStatus !== null;

  return (
    <div className="flex min-h-[calc(100dvh-7rem)] w-full max-w-none flex-col gap-4 pb-2">
      <div className="border-b border-border/70 pb-3">
        <h1 className="text-2xl font-semibold tracking-tight">Media Scraper</h1>
        <p className="mt-0.5 text-sm text-muted-foreground">
          Download game logos, box art, screenshots, videos, and optional bezel candidates from ScreenScraper.
          {!hasCredentials ? <span className="ml-1 text-destructive">Add account credentials in Settings first.</span> : null}
        </p>
      </div>

      {/* Platform Media Scraper has been moved to Themes > Platform Media tab */}

      <section className="overflow-hidden rounded-lg border border-border/70 bg-card/55">
        <div className="flex h-9 items-center justify-between border-b border-border/60 px-3">
          <h2 className="text-xs font-semibold">Scan setup</h2>
          <span className="text-[10px] tabular-nums text-muted-foreground">{artTypes.length}/5 media types selected</span>
        </div>

        <div className="grid divide-y divide-border/60 lg:grid-cols-[minmax(15rem,1fr)_minmax(15rem,1fr)_12rem] lg:divide-x lg:divide-y-0">
          <div className="min-w-0 p-2.5">
            <label className="mb-1.5 block text-[10px] font-medium uppercase tracking-[0.12em] text-muted-foreground">System</label>
            <Select value={selectedSystem} onValueChange={setSelectedSystem}>
              <SelectTrigger className="h-9 text-xs">
                {selectedSystem === 'all' ? (
                  <span>All Systems ({allSystems.length})</span>
                ) : selectedSystem ? (
                  <SystemSelectLabel
                    systemId={selectedSystem}
                    label={`${alphabetizedSystems.find((system) => system.id === selectedSystem)?.name || selectedSystem}${selectedSystem === 'ps2' ? ' · Beta' : ''}`}
                    iconClassName="h-6 w-6"
                  />
                ) : (
                  <SelectValue />
                )}
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Systems ({allSystems.length})</SelectItem>
                {alphabetizedSystems.map((s) => (
                  <SelectItem key={s.id} value={s.id}>
                    <SystemSelectLabel systemId={s.id} label={`${s.name}${s.releaseStatus === 'beta' ? ' · Beta' : ''}`} iconClassName="h-7 w-7" />
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="min-w-0 p-2.5">
            <label className="mb-1.5 block text-[10px] font-medium uppercase tracking-[0.12em] text-muted-foreground">Scope</label>
            <Select value={scanScope} onValueChange={(value) => handleScanScopeChange(value as ScanScope)}>
              <SelectTrigger className="h-9 text-xs"><SelectValue /></SelectTrigger>
              <SelectContent>
                {scanScopeOptions.map((option) => (
                  <SelectItem key={option.value} value={option.value}>{option.label}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="min-w-0 p-2.5">
            <label className="mb-1.5 block text-[10px] font-medium uppercase tracking-[0.12em] text-muted-foreground">Box art</label>
            <Select value={boxArtStyle} onValueChange={(value) => handleBoxArtStyleChange(value as BoxArtStyle)}>
              <SelectTrigger className="h-9 text-xs"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="2d">2D Box Art</SelectItem>
                <SelectItem value="3d">3D Box Art</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>

        <div className="flex flex-col gap-2 border-t border-border/60 px-2.5 py-2.5 md:flex-row md:items-center">
          <div className="flex min-w-24 items-center justify-between md:block">
            <span className="text-xs font-medium">Media</span>
            <span className="text-[10px] text-muted-foreground md:ml-1">select files</span>
          </div>
          <div className="grid min-w-0 flex-1 grid-cols-2 gap-1.5 sm:grid-cols-5">
            {artOptions.map(({ type, icon, label, description }) => {
              const selected = artTypes.includes(type);
              return (
                <label
                  key={type}
                  title={description}
                  className={cn(
                    'flex h-9 cursor-pointer items-center gap-2 rounded-md border px-2.5 text-xs transition-colors',
                    selected
                      ? 'border-primary/35 bg-primary/[0.08] text-foreground'
                      : 'border-border/70 text-muted-foreground hover:bg-muted/45 hover:text-foreground',
                  )}
                >
                  <Checkbox checked={selected} onCheckedChange={() => toggleArtType(type)} className="size-3.5" />
                  <span className={selected ? 'text-primary' : 'text-muted-foreground'}>{icon}</span>
                  <span className="truncate font-medium">{label}</span>
                </label>
              );
            })}
          </div>
        </div>

        <div className="grid gap-3 border-t border-border/60 px-3 py-3 sm:grid-cols-2 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,1.3fr)]">
          <div className="min-w-0 space-y-1.5">
            <label className="block text-[10px] font-medium uppercase tracking-[0.12em] text-muted-foreground">Wheel style</label>
            <Select value={wheelStyle} onValueChange={value => handleWheelStyleChange(value as WheelStyle)} disabled={!artTypes.includes('logos')}>
              <SelectTrigger className="h-9 text-xs" aria-label="Wheel style"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="wheel">Standard Wheel (default)</SelectItem>
                <SelectItem value="carbon">Carbon Wheel</SelectItem>
                <SelectItem value="steel">Steel Wheel</SelectItem>
              </SelectContent>
            </Select>
            <p className="text-[10px] text-muted-foreground">Never substitutes Carbon or Steel for a missing standard Wheel.</p>
          </div>
          <div className="min-w-0 space-y-1.5">
            <label className="block text-[10px] font-medium uppercase tracking-[0.12em] text-muted-foreground">Preferred artwork region</label>
            <Select value={preferredRegion} onValueChange={handlePreferredRegionChange}>
              <SelectTrigger className="h-9 text-xs" aria-label="Preferred artwork region"><SelectValue /></SelectTrigger>
              <SelectContent>{regionOptions.map(region => <SelectItem key={region.value} value={region.value}>{region.label}</SelectItem>)}</SelectContent>
            </Select>
            <p className="text-[10px] text-muted-foreground">World is tried next, then other available regions.</p>
          </div>
          <div className="min-w-0 space-y-2">
            <span className="block text-[10px] font-medium uppercase tracking-[0.12em] text-muted-foreground">Bezel candidate formats</span>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs">
              <span className="flex items-center gap-2"><Checkbox checked disabled className="size-3.5" />16:9</span>
              <label className="flex cursor-pointer items-center gap-2"><Checkbox checked={bezelFormats.includes('4-3')} onCheckedChange={value => handleFourThreeChange(value === true)} disabled={!artTypes.includes('bezels')} className="size-3.5" />4:3 optional</label>
            </div>
            <p className="text-[10px] text-muted-foreground">Stored for fit review only. Neither format covers gameplay or controls automatically.</p>
          </div>
        </div>

        <details open className="border-t border-border/60 px-3 py-2 text-xs">
          <summary className="cursor-pointer font-medium text-foreground">Media size &amp; format</summary>
          <div className="mt-2 grid gap-x-4 gap-y-2 sm:grid-cols-2 xl:grid-cols-5">
            {artOptions.map(({ type, icon, label }) => (
              <div key={type} className="flex min-w-0 items-start gap-2">
                <span className="mt-0.5 shrink-0 text-primary" aria-hidden="true">{icon}</span>
                <div className="min-w-0">
                  <p className="font-medium text-foreground">{label}</p>
                  <p className="text-muted-foreground">{mediaFormatHints[type].format}</p>
                  <p className="text-muted-foreground">{mediaFormatHints[type].dimensions}</p>
                </div>
              </div>
            ))}
          </div>
          <p className="mt-2 text-[10px] text-muted-foreground">Image sizes vary by provider. Bezel files are for fit review, not automatically applied to games. <a className="text-primary underline underline-offset-2" href="https://www.screenscraper.fr/webapi2.php" target="_blank" rel="noreferrer">ScreenScraper formats</a></p>
        </details>

        <div className="flex flex-col gap-2 border-t border-border/60 bg-muted/15 px-3 py-2 sm:flex-row sm:items-center sm:justify-between">
          <p className="min-w-0 text-xs text-muted-foreground">
            <span className="font-medium text-foreground">{activeScope.label}:</span> {activeScope.description}
          </p>
          <div className="flex shrink-0 flex-wrap gap-2">
            {resumable && !downloading ? (
              <Button variant="outline" onClick={resumeDownload} size="sm" className="h-8">
                <AlertCircle className="size-3.5" />
                Resume Saved Scan
              </Button>
            ) : null}
            <Button variant="outline" onClick={stopDownload} disabled={!downloading || !currentJobId} size="sm" className="h-8">
              <Square className="size-3.5" />
              Stop
            </Button>
            <Button onClick={startDownload} disabled={downloading || artTypes.length === 0} size="sm" className="h-8">
              {downloading ? <LoaderCircle className="size-3.5 animate-spin" /> : <Download className="size-3.5" />}
              {downloading ? 'Scanning' : 'Start Scan'}
            </Button>
          </div>
        </div>
      </section>

      {hasProgress ? (
        <section className="overflow-hidden rounded-lg border border-border/70 bg-card/55">
          <div className="flex min-h-10 items-center justify-between gap-3 border-b border-border/60 px-3 text-xs">
            <span className="font-semibold">Scan status</span>
            <div className="flex items-center gap-3 text-muted-foreground">
              {totalGames > 0 ? <span className="tabular-nums">{completedGames}/{totalGames} games</span> : null}
              <span className="tabular-nums">{progress}%</span>
            </div>
          </div>
          <div className="space-y-2 px-3 py-2.5">
            <Progress className="h-1.5" value={progress} />
            <p className="break-words text-xs text-muted-foreground" aria-live="polite">{progressMessage}</p>
            {jobStatus === 'done' && downloads && (
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs tabular-nums" role="status">
                <span className="font-medium">New downloads</span>
                {artOptions.map(({ type, label }) => (
                  <span key={type} className="text-muted-foreground">
                    {type === 'backgrounds' && downloads.screenshots !== undefined ? 'Background' : label}
                    <strong className="ml-1.5 text-foreground">{downloads[type] || 0}</strong>
                  </span>
                ))}
                {downloads.screenshots !== undefined && <span>Screenshot <strong>{downloads.screenshots}</strong></span>}
              </div>
            )}
            {jobStatus === 'quota_reached' ? (
              <div className="flex items-start gap-2 rounded-md border border-amber-500/35 bg-amber-500/10 px-2.5 py-2 text-xs text-amber-100">
                <AlertCircle className="mt-0.5 size-3.5 shrink-0" />
                <div>
                  <p className="font-medium">Daily limit reached</p>
                  <p className="text-amber-100/80">{userMessage || 'The scan is saved. Resume it after the quota resets.'}</p>
                  {resumable ? <p className="mt-0.5 text-[10px] text-amber-100/65">Completed games remain saved.</p> : null}
                </div>
              </div>
            ) : null}
            {jobStatus === 'interrupted' ? (
              <div className="flex items-start gap-2 rounded-md border border-amber-500/35 bg-amber-500/10 px-2.5 py-2 text-xs text-amber-100">
                <AlertCircle className="mt-0.5 size-3.5 shrink-0" />
                <div>
                  <p className="font-medium">Scan paused after restart</p>
                  <p className="text-amber-100/80">{userMessage || 'Saved progress is ready to resume.'}</p>
                </div>
              </div>
            ) : null}
          </div>
        </section>
      ) : null}

      <section className="grid overflow-hidden rounded-lg border border-border/70 bg-card/55 xl:grid-cols-[minmax(0,1.45fr)_minmax(20rem,0.85fr)]">
        <div className="flex min-w-0 flex-col border-b border-border/60 xl:border-b-0 xl:border-r">
          <div className="flex h-10 shrink-0 items-center justify-between gap-3 border-b border-border/60 px-3">
            <h2 className="text-xs font-semibold">Progress matrix</h2>
            <span className="text-[10px] tabular-nums text-muted-foreground">
              {gameResults.length} {gameResults.length === 1 ? 'game' : 'games'}{previewCount ? ` · ${previewCount} ${previewCount === 1 ? 'preview' : 'previews'}` : ''}
            </span>
          </div>
          <div ref={resultsContainerRef} role="region" aria-label="Scan results" tabIndex={0} style={monitorPaneStyle} className="overflow-auto" onScroll={handleResultsScroll}>
            {gameResults.length === 0 ? (
              <div className="grid h-full min-h-[12rem] place-items-center px-4 text-center text-xs text-muted-foreground">
                Results appear here when a scan starts.
              </div>
            ) : (
              <table className="w-full min-w-[620px] text-xs">
                <thead className="sticky top-0 z-10 bg-muted/90 backdrop-blur-sm">
                  <tr className="border-b border-border/70 text-[10px] uppercase tracking-[0.1em] text-muted-foreground">
                    <th className="px-3 py-2 text-left font-medium">System</th>
                    <th className="px-3 py-2 text-left font-medium">Game</th>
                    <th className="w-16 py-2 text-center font-medium">Logo</th>
                    <th className="w-16 py-2 text-center font-medium">Box</th>
                    <th className="w-16 py-2 text-center font-medium">Screen</th>
                    <th className="w-16 py-2 text-center font-medium">Video</th>
                    <th className="w-20 py-2 text-center font-medium" title="Downloaded for fit review, not active in the player">Bezel</th>
                  </tr>
                </thead>
                <tbody>
                  {gameResults.map((game, index) => (
                    <tr key={`${game.system}-${game.game}-${index}`} className="border-b border-border/35 hover:bg-muted/25">
                      <td className="px-3 py-2 font-mono text-[10px] text-muted-foreground">{game.system}</td>
                      <td className="max-w-[320px] px-3 py-2" title={game.game}>
                        <span className="block truncate">{game.game}</span>
                        {game.previewStatus === 'preview-staged' ? (
                          <span className="block truncate text-[10px] text-amber-400" title="Source and media association must be reviewed before publishing">
                            {game.providerOptions?.[0]?.provider?.toUpperCase() || 'Provider'} preview · review required
                          </span>
                        ) : null}
                      </td>
                      <td className="w-16 py-2 text-center">{statusIcon(game.logos, hasPreview(game, 'logos'))}</td>
                      <td className="w-16 py-2 text-center">{statusIcon(game.corners, hasPreview(game, 'corners'))}</td>
                      <td className="w-16 py-2 text-center">{statusIcon(game.backgrounds, hasPreview(game, 'backgrounds'))}</td>
                      <td className="w-16 py-2 text-center">{statusIcon(game.videos, hasPreview(game, 'videos'))}</td>
                      <td className="w-20 py-2 text-center" title="Candidate only; fit review required">
                        {game.bezelSavedFormats?.includes('16-9') ? (
                          <a href={`${API_BASE}/data/${encodeURIComponent(game.system)}/bezel-candidates/16-9/${encodeURIComponent(game.game)}.png`} target="_blank" rel="noreferrer" title="Review 16:9 bezel candidate" className="inline-flex min-h-6 min-w-6 items-center justify-center rounded hover:bg-muted/50">{statusIcon(game.bezels || 'pending')}</a>
                        ) : statusIcon(game.bezels || 'skip')}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>

        <div className="flex min-w-0 flex-col">
          <div className="flex h-10 shrink-0 items-center justify-between gap-3 border-b border-border/60 px-3">
            <h2 className="text-xs font-semibold">Live log</h2>
            <span className="text-[10px] tabular-nums text-muted-foreground">{jobLogs.length} entries</span>
          </div>
          <div ref={logContainerRef} role="region" aria-label="Live log" tabIndex={0} style={{ ...monitorPaneStyle, overflowWrap: 'anywhere' }} onScroll={handleLogScroll} className="space-y-0.5 overflow-y-auto px-3 py-2.5 font-mono text-[11px] select-text">
            {jobLogs.length === 0 ? <p className="text-muted-foreground">No scan activity yet.</p> : null}
            {jobLogs.map((log, index) => (
              <div key={index} className={log.level === 'error' ? 'text-destructive' : log.level === 'warn' ? 'text-amber-400' : 'text-muted-foreground'}>
                [{new Date(log.timestamp).toLocaleTimeString()}] {log.message}
              </div>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
}
// PlatformScraper has been moved to src/components/PlatformScraper.tsx
// and is now available in the Themes > Platform Media tab
