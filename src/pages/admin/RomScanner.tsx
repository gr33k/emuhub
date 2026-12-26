import { Fragment, Suspense, lazy, useState, useCallback, useEffect, useRef } from 'react';
import { useToast } from '@/hooks/use-toast';
import { Button } from '@/components/ui/button';
import { Progress } from '@/components/ui/progress';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { HardDrive, RefreshCw, Check, AlertCircle, X, Terminal } from 'lucide-react';
import { getAllSystems } from '@/config/systems';
import { SYSTEMS } from '@/config/systems';
import PlatformIcon from './AdminPlatformIcon';
import ThreeDSConversionPanel from './ThreeDSConversionPanel';
import SwitchPs5PreflightPanel from './SwitchPs5PreflightPanel';
import './RomScanner.css';


const API_BASE = import.meta.env.VITE_API_BASE || '';

interface ScanResult {
  systemId: string;
  systemName: string;
  romCount: number;
  archiveCount?: number;
  configGenerated: boolean;
  errors: string[];
}

interface ScummVMPrepared {
  total: number;
  alreadyOk: number;
  detected?: number;
  injected: number;
  failed: number;
  skippedPrepared?: number;
  undetected: string[];
  unsupported?: string[];
  compatible?: string[];
  warnings?: string[];
  incompatible?: string[];
  compatibility?: Record<string, ScummVMCompatibility>;
  successfulGames?: string[];
  failedFiles?: string[];
  mt32: { found: boolean; extracted: string[] } | null;
}

interface ScummVMCompatibility {
  zipName: string;
  gameName: string;
  status: 'compatible' | 'warning' | 'incompatible';
  reason?: string;
  detail?: string;
  gameId?: string;
  engine?: string;
  platform?: string;
}

interface BiosEntry {
  filename: string;
  required: boolean;
  present: boolean;
  valid: boolean | null;
}

interface BiosStatus {
  [systemId: string]: BiosEntry[];
}

interface CoreStatusEntry {
  core: string;
  present: boolean;
  source: 'cdn' | 'extra';
}

interface ScummVMLogEntry {
  zipName: string;
  status: 'ok' | 'injected' | 'failed' | 'unsupported' | 'undetected' | 'processing';
  compatibility?: ScummVMCompatibility;
  gameId?: string;
  timestamp: number;
}

interface ScannerEvent {
  type?: string;
  message?: string;
  phase?: string;
  systemId?: string;
  systemName?: string;
  current?: number;
  total?: number;
  results?: ScanResult[];
  result?: ScanResult;
  scummvmPrepared?: ScummVMPrepared | null;
  scummvmDetected?: boolean;
  timestamp?: string | null;
  status?: ScummVMLogEntry['status'];
  gameId?: string;
  compatibility?: ScummVMCompatibility;
}

function getProperName(id: string): string {
  return SYSTEMS[id]?.name || id;
}

function visibleScanResults(results: ScanResult[]): ScanResult[] {
  const bySystem = new Map<string, ScanResult>();
  for (const result of results) {
    if (result?.systemId && result.systemId !== 'neogeo') bySystem.set(result.systemId, result);
  }
  return [...bySystem.values()];
}

function isNativeClientBetaSystem(id: string): boolean {
  return ['ps2', 'ps3', 'xbox', 'xbox360', 'switch', 'switch2'].includes(id) && SYSTEMS[id]?.releaseStatus === 'beta';
}

function getBiosSummary(entries: BiosEntry[] | undefined): 'ok' | 'warn' | 'missing' | 'none' {
  if (!entries || entries.length === 0) return 'none';
  const requiredEntries = entries.filter(e => e.required);
  if (requiredEntries.length === 0) {
    const anyPresent = entries.some(e => e.present);
    return anyPresent ? 'ok' : 'none';
  }
  const allRequiredPresent = requiredEntries.every(e => e.present && e.valid !== false);
  return allRequiredPresent ? 'ok' : 'missing';
}

/** Parse SSE stream and call onEvent for each parsed JSON event */
async function consumeSSE(
  response: Response,
  onEvent: (event: ScannerEvent) => void
) {
  const reader = response.body?.getReader();
  if (!reader) return;
  const decoder = new TextDecoder();
  let buffer = '';
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split('\n');
    buffer = lines.pop() || '';
    for (const line of lines) {
      if (!line.startsWith('data: ')) continue;
      try {
        onEvent(JSON.parse(line.slice(6)) as ScannerEvent);
      } catch (error) {
        console.warn('Failed to parse scanner SSE event', error);
      }
    }
  }
}

function getStatusIcon(status: string) {
  switch (status) {
    case 'ok':
    case 'injected':
      return <span className="text-green-400">✓</span>;
    case 'failed':
      return <span style={{ color: 'hsl(var(--destructive))' }}>✗</span>;
    case 'unsupported':
      return <span className="text-yellow-500">—</span>;
    case 'undetected':
      return <span style={{ color: 'hsl(var(--destructive))' }}>?</span>;
    default:
      return <span className="text-muted-foreground animate-pulse">●</span>;
  }
}

function getStatusLabel(status: string) {
  switch (status) {
    case 'ok': return 'Detected';
    case 'injected': return 'Detected';
    case 'failed': return 'Failed';
    case 'unsupported': return 'Unsupported';
    case 'undetected': return 'Undetected';
    default: return 'Processing…';
  }
}

function ScanSnapshotRail({ results, scummvmPrepared, state, onOpenReadiness }: {
  results: ScanResult[];
  scummvmPrepared: ScummVMPrepared | null;
  state: 'loading' | 'ready' | 'empty' | 'error';
  onOpenReadiness: () => void;
}) {
  const visible = visibleScanResults(results);
  const indexedGames = visible.reduce((total, result) => total + result.romCount, 0);
  const scummvmDetected = scummvmPrepared?.successfulGames?.length ?? scummvmPrepared?.detected ?? (scummvmPrepared ? scummvmPrepared.alreadyOk + scummvmPrepared.injected : 0);
  const systems = [
    { id: 'scummvm', label: 'ScummVM', accent: 'text-sky-300', border: 'border-sky-500/30', surface: 'bg-sky-500/[0.08]', detail: scummvmPrepared ? `${scummvmDetected} detected · ${scummvmPrepared.unsupported?.length || 0} unsupported` : 'Audit pending' },
    { id: '3ds', label: 'Nintendo 3DS', accent: 'text-amber-300', border: 'border-amber-500/25', surface: 'bg-amber-500/[0.06]', detail: 'Preparation in readiness' },
    { id: 'switch', label: 'Nintendo Switch', accent: 'text-cyan-300', border: 'border-cyan-500/25', surface: 'bg-cyan-500/[0.06]', detail: 'Preflight in readiness' },
    { id: 'switch2', label: 'Nintendo Switch 2', accent: 'text-orange-300', border: 'border-orange-500/25', surface: 'bg-orange-500/[0.06]', detail: 'Native play unverified' },
  ];

  return (
    <aside aria-label="Scanner overview" className="self-start overflow-hidden rounded-lg border border-border bg-card shadow-[0_12px_32px_rgba(0,0,0,0.12)]">
      <div className="border-b border-border bg-gradient-to-r from-amber-500/[0.09] via-card to-card px-4 py-4">
        <p className="font-mono text-[10px] font-semibold uppercase tracking-[0.18em] text-amber-300">Library / scan snapshot</p>
        <h2 className="mt-1 text-sm font-semibold">System overview</h2>
        <p className="mt-1 text-[11px] leading-relaxed text-muted-foreground">Saved inventory, not a gameplay test.</p>
      </div>
      <div className="grid grid-cols-2 divide-x divide-border/70 border-b border-border/70 bg-background/30 px-1 py-3 text-center">
        <div><strong className="block font-mono text-xl tabular-nums text-foreground">{state === 'loading' || state === 'error' ? '—' : visible.length}</strong><span className="font-mono text-[10px] uppercase text-muted-foreground">Systems</span></div>
        <div><strong className="block font-mono text-xl tabular-nums text-foreground">{state === 'loading' || state === 'error' ? '—' : indexedGames.toLocaleString()}</strong><span className="font-mono text-[10px] uppercase text-muted-foreground">Indexed games</span></div>
      </div>
      <div className="space-y-2.5 p-3">
        {systems.map(system => {
          const result = visible.find(item => item.systemId === system.id);
          const count = system.id === 'switch2' ? (result?.archiveCount || 0) + (result?.romCount || 0) : result?.romCount || 0;
          return <div key={system.id} className={`rounded-md border px-3 py-3 ${system.border} ${system.surface}`}>
            <div className="flex items-center gap-2.5">
              <span aria-hidden="true" className="grid size-9 shrink-0 place-items-center"><PlatformIcon systemId={system.id} className="size-7" /></span>
              <span className={`min-w-0 flex-1 truncate text-xs font-semibold ${system.accent}`}>{system.label}</span>
              <strong className={`font-mono text-lg tabular-nums ${system.accent}`}>{state === 'loading' || state === 'error' ? '—' : count}</strong>
            </div>
            <div className="mt-1.5 pl-[2.875rem] font-mono text-[10px] leading-snug text-muted-foreground">{state === 'loading' ? 'Loading saved scan…' : state === 'error' ? 'Saved scan unavailable' : result ? system.id === 'switch2' ? `${result.archiveCount || 0} NUP packages · ${system.detail}` : system.detail : 'Not in saved scan'}</div>
          </div>;
        })}
      </div>
      <button type="button" onClick={onOpenReadiness} className="w-full border-t border-border/70 px-4 py-3 text-left font-mono text-[10px] font-semibold uppercase tracking-wide text-amber-300 hover:bg-amber-500/[0.08] focus-visible:outline focus-visible:outline-2 focus-visible:outline-amber-400">View game readiness <span aria-hidden="true">→</span></button>
    </aside>
  );
}

function RomScannerOverview({ section, onOpenReadiness }: { section: string; onOpenReadiness: () => void }) {
  const { toast } = useToast();
  const [scanning, setScanning] = useState(false);
  const [scummvmScanning, setScummvmScanning] = useState(false);
  const [results, setResults] = useState<ScanResult[]>([]);
  const [scummvmPrepared, setScummvmPrepared] = useState<ScummVMPrepared | null>(null);
  const [scummvmDetected, setScummvmDetected] = useState(false);
  const [statusText, setStatusText] = useState('');
  const [biosStatus, setBiosStatus] = useState<BiosStatus>({});
  const [detectedSystems, setDetectedSystems] = useState<Set<string>>(new Set());
  const [scanningSystems, setScanningSystems] = useState<Set<string>>(new Set());
  const [coreStatus, setCoreStatus] = useState<Record<string, CoreStatusEntry>>({});
  const [hasPreviousScan, setHasPreviousScan] = useState(false);
  const [savedResultsState, setSavedResultsState] = useState<'loading' | 'ready' | 'empty' | 'error'>('loading');
  const [activeTool, setActiveTool] = useState('scummvm');
  const [scanProgress, setScanProgress] = useState(0);
  const [scanTotal, setScanTotal] = useState(0);
  const [scanPhase, setScanPhase] = useState('');
  const [lastScanTime, setLastScanTime] = useState<string | null>(null);
  const [scummvmLog, setScummvmLog] = useState<ScummVMLogEntry[]>([]);
  const [scummvmCurrentFile, setScummvmCurrentFile] = useState('');
  const [expandedErrorSystems, setExpandedErrorSystems] = useState<Set<string>>(new Set());
  const [rescanningSystems, setRescanningSystems] = useState<Set<string>>(new Set());
  const mountedRef = useRef(true);
  const scanStartedRef = useRef(false);

  const mergeRescanResultsPreservingOrder = useCallback((previous: ScanResult[], nextResults: ScanResult[], targetSystemId: string) => {
    if (!Array.isArray(nextResults) || nextResults.length === 0) return previous;
    const nextBySystem = new Map(nextResults.map((entry) => [entry.systemId, entry]));
    const ordered = previous
      .filter((entry) => entry?.systemId !== targetSystemId)
      .map((entry) => nextBySystem.get(entry.systemId) || entry);
    const targetEntry = nextBySystem.get(targetSystemId);
    const previousTargetIndex = previous.findIndex((entry) => entry?.systemId === targetSystemId);
    if (targetEntry) {
      if (previousTargetIndex >= 0) {
        ordered.splice(previousTargetIndex, 0, targetEntry);
      } else {
        ordered.push(targetEntry);
      }
    }
    return ordered;
  }, []);
  const logContainerRef = useRef<HTMLDivElement>(null);
  const userScrolledUpRef = useRef(false);

  useEffect(() => { mountedRef.current = true; return () => { mountedRef.current = false; }; }, []);

  // Smart auto-scroll: only if user hasn't scrolled up
  useEffect(() => {
    const el = logContainerRef.current;
    if (!el || userScrolledUpRef.current) return;
    el.scrollTop = el.scrollHeight;
  }, [scummvmLog]);

  const handleLogScroll = useCallback(() => {
    const el = logContainerRef.current;
    if (!el) return;
    const distFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    userScrolledUpRef.current = distFromBottom > 40;
  }, []);

  const allSystems = getAllSystems();

  const fetchBiosStatus = useCallback(async () => {
    try {
      const res = await fetch(`${API_BASE}/api/admin/bios-status`);
      if (res.ok) {
        const data = await res.json();
        setBiosStatus(data.bios || {});
      }
    } catch (error) {
      console.warn('Failed to fetch BIOS status', error);
    }
  }, []);

  const fetchCoreStatus = useCallback(async () => {
    try {
      const res = await fetch(`${API_BASE}/api/admin/core-status`);
      if (res.ok) {
        const data = await res.json();
        if (data.success) setCoreStatus(data.status || {});
      }
    } catch (error) {
      console.warn('Failed to fetch core status', error);
    }
  }, []);

  // Show the persisted snapshot before doing slower core and BIOS checks.
  useEffect(() => {
    const applySavedResults = (scanData: {
      success?: boolean;
      results?: ScanResult[];
      scummvmPrepared?: ScummVMPrepared | null;
      scummvmDetected?: boolean;
      timestamp?: string | null;
    }) => {
      if (!mountedRef.current || scanStartedRef.current) return false;
      if (scanData?.success && Array.isArray(scanData.results)) {
        setResults(scanData.results);
        setScummvmPrepared(scanData.scummvmPrepared || null);
        setScummvmDetected(scanData.scummvmDetected || !!scanData.scummvmPrepared || scanData.results.some((r: ScanResult) => r.systemId === 'scummvm'));
        setHasPreviousScan(Boolean(scanData.timestamp) || scanData.results.length > 0);
        setLastScanTime(scanData.timestamp || null);
        const displayedResults = visibleScanResults(scanData.results);
        const totalRoms = displayedResults.reduce((s: number, r: ScanResult) => s + r.romCount, 0);
        setStatusText(`Last scan: ${displayedResults.length} system(s), ${totalRoms} ROMs`);
        setDetectedSystems(new Set(scanData.results.map((r: ScanResult) => r.systemId)));
        setSavedResultsState(scanData.results.length > 0 ? 'ready' : 'empty');
        return true;
      }
      setSavedResultsState('empty');
      return false;
    };

    const load = async () => {
      let resultsLoaded = false;
      try {
        const response = await fetch(`${API_BASE}/api/admin/scan-results`, { cache: 'no-store' });
        if (!response.ok) throw new Error(`Saved scan request returned ${response.status}`);
        const data = await response.json();
        resultsLoaded = applySavedResults(data.scan || data);
      } catch {
        if (mountedRef.current && !scanStartedRef.current) setSavedResultsState('error');
      }

      try {
        const response = await fetch(`${API_BASE}/api/admin/scanner-bootstrap`);
        if (!response.ok) throw new Error(`Scanner status request returned ${response.status}`);
        const data = await response.json();
        if (!mountedRef.current) return;
        if (!resultsLoaded && data.scan?.success) applySavedResults(data.scan);
        if (data.systems?.length > 0) {
          setDetectedSystems(prev => {
            const merged = new Set(prev);
            data.systems.forEach((s: { id: string }) => merged.add(s.id));
            return merged;
          });
        }
        // Core status
        if (data.coreStatus) setCoreStatus(data.coreStatus);
        if (data.bios) setBiosStatus(data.bios);
      } catch {
        // The saved scan remains useful when ancillary status is unavailable.
      }
    };
    void load();
  }, []);

  const startScan = useCallback(async () => {
    scanStartedRef.current = true;
    setScanning(true);
    setScanProgress(0);
    setScanTotal(0);
    setScanPhase('Starting ROM scan…');
    setStatusText('Scanning…');
    setScanningSystems(new Set());

    try {
      const response = await fetch(`${API_BASE}/api/admin/scan-roms`, {
        method: 'POST',
        headers: { 'Accept': 'text/event-stream' },
      });

      if (!response.ok) {
        setStatusText(`Scan failed — server returned ${response.status}`);
        setScanning(false);
        return;
      }

      const newResults: ScanResult[] = [];

      await consumeSSE(response, (event) => {
        if (!mountedRef.current) return;
        switch (event.type) {
          case 'start':
            setScanTotal(event.total);
            setScanPhase(event.message);
            break;
          case 'system-scanning':
            setScanningSystems(prev => new Set([...prev, event.systemId]));
            setScanProgress(event.current);
            setScanTotal(event.total);
            setScanPhase(event.message);
            break;
          case 'progress':
            setScanProgress(event.current);
            setScanTotal(event.total);
            setScanPhase(event.message);
            break;
          case 'system-done':
            // System finished scanning but had 0 ROMs — remove from scanning set
            setScanningSystems(prev => {
              const next = new Set(prev);
              next.delete(event.systemId);
              return next;
            });
            break;
          case 'system-found':
            if (event.result || event.results?.[0]) {
              newResults.push((event.result || event.results?.[0]) as ScanResult);
              setResults(previous => {
                const next = [...previous];
                const index = next.findIndex(r => r.systemId === event.systemId);
                if (index >= 0) next[index] = newResults[newResults.length - 1];
                else next.push(newResults[newResults.length - 1]);
                return next;
              });
              setDetectedSystems(prev => new Set([...prev, event.systemId]));
              setScanningSystems(prev => {
                const next = new Set(prev);
                next.delete(event.systemId);
                return next;
              });
            }
            break;
          case 'scummvm-start':
            setScanProgress(0);
            setScanTotal(event.total);
            setScanPhase(event.message);
            break;
          case 'scummvm-progress':
            setScanProgress(event.current);
            setScanTotal(event.total);
            setScanPhase(event.message);
            break;
          case 'done': {
            setScanningSystems(new Set()); // Clear all scanning indicators
            setResults(event.results || newResults);
            setSavedResultsState((event.results || newResults).length > 0 ? 'ready' : 'empty');
            setScummvmPrepared(event.scummvmPrepared || null);
            setScummvmDetected(event.scummvmDetected || !!event.scummvmPrepared || (event.results || newResults).some((r: ScanResult) => r.systemId === 'scummvm'));
            setHasPreviousScan(true);
            setLastScanTime(event.timestamp || null);
            const displayedResults = visibleScanResults(event.results || newResults);
            const totalRoms = displayedResults.reduce((s: number, r: ScanResult) => s + r.romCount, 0);
            setStatusText(`Scan complete — ${displayedResults.length} system(s), ${totalRoms} ROMs`);
            setDetectedSystems(prev => {
              const merged = new Set(prev);
              for (const r of (event.results || newResults) as ScanResult[]) merged.add(r.systemId);
              return merged;
            });
            fetchBiosStatus();
            fetchCoreStatus();
            break;
          }
          case 'error':
            setStatusText(`Error: ${event.message}`);
            break;
        }
      });
    } catch (err: unknown) {
      setStatusText(`Scan failed — ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setScanning(false);
      setScanPhase('');
    }
  }, [fetchBiosStatus, fetchCoreStatus]);

  const startScummvmRescan = useCallback(async () => {
    setScummvmScanning(true);
    setScummvmLog([]);
    setScummvmCurrentFile('');
    setScanProgress(0);
    setScanTotal(0);
    setScanPhase('Re-scanning ScummVM…');

    try {
      const response = await fetch(`${API_BASE}/api/admin/scan-scummvm`, {
        method: 'POST',
        headers: { Accept: 'text/event-stream' },
      });

      if (!response.ok) {
        toast({ title: 'ScummVM audit failed', description: `Server returned ${response.status}.`, variant: 'destructive' });
        return;
      }

      await consumeSSE(response, (event) => {
        if (!mountedRef.current) return;
        switch (event.type) {
          case 'scummvm-start':
            setScanTotal(event.total);
            setScanPhase(event.message);
            break;
          case 'scummvm-progress':
            setScanProgress(event.current);
            setScanTotal(event.total);
            setScanPhase(event.message);
            setScummvmCurrentFile(event.message?.replace('ScummVM: ', '') || '');
            if (event.status && event.status !== 'processing') {
              setScummvmLog(prev => [...prev, {
                zipName: event.message?.replace('ScummVM: ', '') || '',
                status: event.status,
                compatibility: event.compatibility || undefined,
                gameId: event.gameId || undefined,
                timestamp: Date.now(),
              }]);
            }
            break;
          case 'done':
            setScummvmPrepared(event.scummvmPrepared || null);
            break;
          case 'error':
            toast({ title: 'ScummVM audit failed', description: event.message || 'The audit stopped unexpectedly.', variant: 'destructive' });
            break;
        }
      });
    } catch (error) {
      console.warn('ScummVM audit failed', error);
      toast({ title: 'ScummVM audit failed', description: error instanceof Error ? error.message : 'Could not complete the audit.', variant: 'destructive' });
    } finally {
      setScummvmScanning(false);
      setScummvmCurrentFile('');
      setScanPhase('');
    }
  }, [toast]);

  const startSystemRescan = useCallback(async (systemId: string) => {
    setRescanningSystems((prev) => new Set(prev).add(systemId));
    setScanningSystems((prev) => new Set(prev).add(systemId));
    setStatusText(`Re-scanning ${getProperName(systemId)}…`);

    try {
      const response = await fetch(`${API_BASE}/api/admin/scan-roms/${encodeURIComponent(systemId)}`, {
        method: 'POST',
      });
      const data = await response.json();
      if (!response.ok || !data?.success) {
        throw new Error(data?.message || `Server returned ${response.status}`);
      }

      setResults((prev) => mergeRescanResultsPreservingOrder(prev, data.results || [], systemId));
      setHasPreviousScan(Boolean(data.timestamp) || (data.results || []).length > 0);
      setLastScanTime(data.timestamp || null);
      setDetectedSystems(new Set((data.results || []).map((r: ScanResult) => r.systemId)));
      const totalRoms = (data.results || []).reduce((sum: number, row: ScanResult) => sum + row.romCount, 0);
      const archiveOnly = ['xbox360', 'switch2'].includes(systemId) && data.romCount === 0
        && (data.results || []).some((row: ScanResult) => row.systemId === systemId && (row.archiveCount || 0) > 0);
      const archiveLabel = systemId === 'switch2' ? 'Switch 2 NUP packages' : 'Xbox 360 archives';
      setStatusText(
        archiveOnly
          ? systemId === 'switch2'
            ? `${archiveLabel} indexed; native play is unverified`
            : `${archiveLabel} found; preparation is needed before native launch`
          : data.removed
          ? `${getProperName(systemId)} re-scanned — no ROMs found`
          : `${getProperName(systemId)} re-scanned — ${data.romCount} ROM${data.romCount === 1 ? '' : 's'}`
      );
      fetchBiosStatus();
      fetchCoreStatus();
      toast({
        title: archiveOnly ? `${archiveLabel} found` : data.removed ? 'System removed from scan results' : 'System re-scanned',
        description: archiveOnly
          ? systemId === 'switch2'
            ? 'NUP packages are indexed; native play has not been verified.'
            : 'Archives are listed in the scanner but are not playable until an ISO is prepared.'
          : data.removed
          ? `${getProperName(systemId)} no longer has detectable ROMs.`
          : `${getProperName(systemId)} now shows ${data.romCount} ROM${data.romCount === 1 ? '' : 's'}.`,
      });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : String(err);
      setStatusText(`Re-scan failed for ${getProperName(systemId)} — ${message}`);
      toast({
        title: 'System re-scan failed',
        description: `${getProperName(systemId)}: ${message}`,
        variant: 'destructive',
      });
    } finally {
      setRescanningSystems((prev) => {
        const next = new Set(prev);
        next.delete(systemId);
        return next;
      });
      setScanningSystems((prev) => {
        const next = new Set(prev);
        next.delete(systemId);
        return next;
      });
    }
  }, [fetchBiosStatus, fetchCoreStatus, mergeRescanResultsPreservingOrder, toast]);

  const progressPercent = scanTotal > 0 ? Math.round((scanProgress / scanTotal) * 100) : 0;
  const isAnyScanning = scanning || scummvmScanning;

  const toggleErrorLog = useCallback((systemId: string) => {
    setExpandedErrorSystems((prev) => {
      const next = new Set(prev);
      if (next.has(systemId)) next.delete(systemId);
      else next.add(systemId);
      return next;
    });
  }, []);

  function getSystemDotClass(sysId: string): string {
    if (scanningSystems.has(sysId)) return 'bg-primary animate-pulse';
    if (['xbox360', 'switch2'].includes(sysId) && results.some((row) => row.systemId === sysId && row.romCount === 0 && (row.archiveCount || 0) > 0)) return 'bg-amber-400';
    const isDetected = detectedSystems.has(sysId);
    if (!isDetected) return 'bg-destructive/50';
    const cs = coreStatus[sysId];
    if (cs && !cs.present && !isNativeClientBetaSystem(sysId)) return 'bg-yellow-500';
    return 'bg-green-500';
  }

  return (
    <div className="rom-scanner flex min-h-[calc(100dvh-7rem)] w-full min-w-0 flex-col gap-3 pb-2">
      {section === 'overview' && <>

      {/* Supported systems grid */}
      <div className="space-y-2 rounded-lg border border-border bg-muted/30 p-3 text-sm">
        <div className="flex items-center justify-between gap-3">
          <h3 className="text-xs font-semibold">Supported Systems</h3>
          <span className="font-mono text-[10px] text-muted-foreground">{allSystems.length} profiles</span>
        </div>
        <div className="rom-scanner-systems">
          {allSystems.map((sys) => {
            const dotClass = getSystemDotClass(sys.id);
            const isDetected = detectedSystems.has(sys.id);
            return (
              <button
                key={sys.id}
                type="button"
                title={`Scan ${sys.name} (${sys.id})`}
                aria-label={`Scan ${sys.name}`}
                onClick={() => startSystemRescan(sys.id)}
                disabled={isAnyScanning || rescanningSystems.size > 0}
                className="flex min-h-5 w-full min-w-0 items-center gap-1.5 rounded-sm text-left text-xs leading-4 hover:bg-muted/60 focus-visible:outline focus-visible:outline-1 focus-visible:outline-primary disabled:cursor-not-allowed"
              >
                <span className={`w-2 h-2 rounded-full shrink-0 ${dotClass} transition-colors duration-300`} />
                <PlatformIcon systemId={sys.id} className="h-4 w-4 shrink-0" />
                <span className={`min-w-0 break-words ${isDetected ? 'text-foreground' : 'text-muted-foreground'}`}>{sys.name}</span>
              </button>
            );
          })}
        </div>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-border/60 pt-2 text-[10px] text-muted-foreground">
          <span className="inline-flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-green-500 inline-block" /> Detected</span>
          <span className="inline-flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-primary animate-pulse inline-block" /> Scanning</span>
          <span className="inline-flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-yellow-500 inline-block" /> Detected, core missing</span>
          <span className="inline-flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-amber-400 inline-block" /> Archives need preparation</span>
          <span className="inline-flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-destructive/50 inline-block" /> Not detected</span>
        </div>
      </div>

      {/* Scan button */}
      <div className="flex min-h-9 flex-wrap items-center gap-x-3 gap-y-2">
        <Button onClick={startScan} disabled={isAnyScanning || rescanningSystems.size > 0} size="sm" className="h-8 shrink-0 active:scale-95 transition-transform">
          {scanning ? <RefreshCw className="w-4 h-4 mr-2 animate-spin" /> : <HardDrive className="w-4 h-4 mr-2" />}
          {scanning ? 'Scanning…' : hasPreviousScan ? 'Re-Scan All Systems' : 'Scan All Systems'}
        </Button>
        <div className="flex flex-col">
          {statusText && <span className="text-xs text-muted-foreground">{statusText}</span>}
          {lastScanTime && !isAnyScanning && (
            <span className="text-xs text-muted-foreground">
              {new Date(lastScanTime).toLocaleString()}
            </span>
          )}
        </div>
      </div>

      {/* Progress bar during any scan */}
      {isAnyScanning && (
        <div className="space-y-2">
          <Progress value={progressPercent} className="h-2" />
          <div className="flex justify-between text-xs text-muted-foreground">
            <span>{scanPhase}</span>
            <span>{scanTotal > 0 ? `${scanProgress} / ${scanTotal} (${progressPercent}%)` : ''}</span>
          </div>
        </div>
      )}

      <div className="rom-scanner-workspace xl:grid-cols-[minmax(0,1fr)_17rem]">
      {/* Results table */}
      <div role="region" aria-label="System scan results" tabIndex={0} className="rom-scanner-results rounded-lg border border-border focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring">
          <table className="rom-scanner-table w-full text-sm">
            <colgroup>
              <col />
              <col style={{ width: '6.25rem' }} />
              <col style={{ width: '4.5rem' }} />
              <col style={{ width: '3.75rem' }} />
              <col style={{ width: '3.75rem' }} />
              <col style={{ width: '3.75rem' }} />
              <col style={{ width: '8rem' }} />
              <col style={{ width: '6rem' }} />
            </colgroup>
            <thead className="bg-card">
              <tr className="bg-muted/50 border-b border-border">
                <th className="text-left px-4 py-2 font-medium text-muted-foreground">System</th>
                <th className="text-left px-4 py-2 font-medium text-muted-foreground">ID</th>
                <th className="text-right px-4 py-2 font-medium text-muted-foreground">Found</th>
                <th className="text-center px-4 py-2 font-medium text-muted-foreground">Config</th>
                <th className="text-center px-4 py-2 font-medium text-muted-foreground">Core</th>
                <th className="text-center px-4 py-2 font-medium text-muted-foreground">BIOS</th>
                <th className="text-left px-4 py-2 font-medium text-muted-foreground">Status</th>
                <th className="text-right px-4 py-2 font-medium text-muted-foreground">Actions</th>
              </tr>
            </thead>
            <tbody>
              {scanning && hasPreviousScan && results.length > 0 && (
                <tr>
                  <td colSpan={8} className="px-4 py-2 text-xs text-muted-foreground">
                    Updating scan; showing previous results until each system finishes.
                  </td>
                </tr>
              )}
              {visibleScanResults(results).length === 0 && (
                <tr>
                  <td colSpan={8} className="px-4 py-10 text-center text-sm text-muted-foreground">
                    {scanning ? 'Scanning systems; results will appear here.' : savedResultsState === 'loading' ? 'Loading saved scan results…' : savedResultsState === 'error' ? 'Could not load saved scan results. Reopen this page or run a new scan.' : hasPreviousScan ? 'Last scan found no systems or ROMs. Check the configured ROM paths, then re-scan.' : 'No scan results yet. Scan all systems or choose a system above.'}
                  </td>
                </tr>
              )}
              {visibleScanResults(results).map((r) => {
                const biosSummary = getBiosSummary(biosStatus[r.systemId]);
                const cs = coreStatus[r.systemId];
                const isNativeClientBeta = isNativeClientBetaSystem(r.systemId);
                const coreMissing = cs && !cs.present && !isNativeClientBeta;
                const biosRequired = biosSummary === 'missing';
                const hasErrors = r.errors.length > 0;
                const archiveOnly = ['xbox360', 'switch2'].includes(r.systemId) && r.romCount === 0 && (r.archiveCount || 0) > 0;
                const showErrorLog = expandedErrorSystems.has(r.systemId);
                const isRowRescanning = rescanningSystems.has(r.systemId);

                let overallStatus: 'ok' | 'no-core' | 'needs-bios' | 'issues' | 'archives' = 'ok';
                if (archiveOnly) overallStatus = 'archives';
                else if (coreMissing) overallStatus = 'no-core';
                else if (biosRequired) overallStatus = 'needs-bios';
                else if (hasErrors) overallStatus = 'issues';

                return (
                  <Fragment key={r.systemId}>
                    <tr className="border-b border-border/50 last:border-0 hover:bg-muted/20">
                      <td className="align-middle px-4 py-1 text-sm">
                        <div className="flex min-h-7 min-w-0 items-center gap-2">
                          <PlatformIcon systemId={r.systemId} className="h-4 w-4 shrink-0" />
                          <span className="min-w-0 break-words text-xs leading-4">{getProperName(r.systemId)}</span>
                          {SYSTEMS[r.systemId]?.releaseStatus === 'beta' && (
                            <span className="shrink-0 rounded border border-amber-400/40 px-1 py-0.5 text-[9px] font-semibold uppercase tracking-wide text-amber-300">Beta</span>
                          )}
                        </div>
                      </td>
                      <td className="align-middle px-4 py-1 font-mono text-xs text-muted-foreground">{r.systemId}</td>
                      <td className="align-middle px-4 py-1 text-right tabular-nums">
                        {r.systemId === 'switch2' ? `${(r.archiveCount || 0) + r.romCount} NUPs` : r.romCount}
                      </td>
                      <td className="align-middle px-4 py-1 text-center">
                        {r.configGenerated ? <Check className="w-4 h-4 text-green-500 mx-auto" /> : archiveOnly ? <span className="text-xs text-muted-foreground">—</span> : <AlertCircle className="w-4 h-4 text-yellow-500 mx-auto" />}
                      </td>
                      <td className="align-middle px-4 py-1 text-center">
                        {isNativeClientBeta ? (
                          <span className="text-[10px] font-semibold uppercase tracking-wide text-amber-300" title={r.systemId === 'switch2' ? 'PS5 provider qualification pending' : 'Available through supported native clients'}>Native</span>
                        ) : cs ? (
                          cs.present ? <Check className="w-4 h-4 text-green-500 mx-auto" /> : <X className="w-4 h-4 text-destructive mx-auto" />
                        ) : (
                          <span className="text-xs text-muted-foreground">—</span>
                        )}
                      </td>
                      <td className="align-middle px-4 py-1 text-center">
                        {biosSummary === 'ok' ? (
                          <Check className="w-4 h-4 text-green-500 mx-auto" />
                        ) : biosSummary === 'missing' ? (
                          <X className="w-4 h-4 text-destructive mx-auto" />
                        ) : biosSummary === 'warn' ? (
                          <AlertCircle className="w-4 h-4 text-yellow-500 mx-auto" />
                        ) : (
                          <span className="text-xs text-muted-foreground">—</span>
                        )}
                      </td>
                      <td className="align-middle px-4 py-1 text-xs">
                        <div className="flex min-h-7 items-center gap-2">
                          {overallStatus === 'archives' ? (
                            <span className="font-medium text-amber-300">
                              {r.systemId === 'switch2'
                                ? `${r.archiveCount} NUP package${r.archiveCount === 1 ? '' : 's'} indexed · native play unverified`
                                : `${r.archiveCount} archive${r.archiveCount === 1 ? '' : 's'} need ISO preparation`}
                            </span>
                          ) : overallStatus === 'no-core' ? (
                            <span className="text-destructive font-medium">No Core</span>
                          ) : overallStatus === 'needs-bios' ? (
                            <span className="text-destructive font-medium">Missing BIOS</span>
                          ) : overallStatus === 'issues' ? (
                            <div className="flex min-w-0 flex-wrap items-center gap-1">
                              <span className="text-destructive">{r.errors.length} issue{r.errors.length === 1 ? '' : 's'}</span>
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                className="h-6 px-2 text-[10px] shrink-0"
                                onClick={() => toggleErrorLog(r.systemId)}
                              >
                                {showErrorLog ? 'Hide Log' : 'View Log'}
                              </Button>
                            </div>
                          ) : isNativeClientBeta ? (
                            <span className="font-medium text-amber-300">{r.systemId === 'switch2' && r.romCount === 0 ? 'Catalog only / PS5 beta' : 'Native client Beta'}</span>
                          ) : (
                            <span className="text-green-500">OK</span>
                          )}
                        </div>
                      </td>
                      <td className="align-middle px-4 py-1 text-right">
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            className="h-7 px-2 text-[11px] text-muted-foreground hover:text-foreground shrink-0"
                            onClick={() => startSystemRescan(r.systemId)}
                            disabled={isAnyScanning || isRowRescanning}
                          >
                            <RefreshCw className={`w-3.5 h-3.5 ${isRowRescanning ? 'animate-spin' : ''}`} />
                            {isRowRescanning ? 'Scanning…' : 'Re-scan'}
                          </Button>
                      </td>
                    </tr>
                    {hasErrors && showErrorLog && (
                      <tr className="border-b border-border/50 last:border-0 bg-muted/20">
                        <td colSpan={8} className="px-4 py-3">
                          <div className="rounded border border-border bg-background/70 p-3">
                            <div className="flex items-center gap-2 text-xs font-medium text-muted-foreground mb-2">
                              <Terminal className="w-3.5 h-3.5" />
                              Scan Log
                            </div>
                            <div className="space-y-1 font-mono text-[11px] leading-5 text-destructive [overflow-wrap:anywhere]">
                              {r.errors.map((error, index) => (
                                <div key={`${r.systemId}-error-${index}`}>{error}</div>
                              ))}
                            </div>
                          </div>
                        </td>
                      </tr>
                    )}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        </div>

        <ScanSnapshotRail results={results} scummvmPrepared={scummvmPrepared} state={savedResultsState} onOpenReadiness={onOpenReadiness} />
      </div>
      </>}
      {section === 'tools' && <div className="rom-scanner-sidebar">
      <Tabs value={activeTool} onValueChange={setActiveTool} className="min-w-0">
        <TabsList className="grid h-9 w-full grid-cols-4" aria-label="ROM preparation tools">
          <TabsTrigger value="scummvm" className="text-xs">ScummVM</TabsTrigger>
          <TabsTrigger value="3ds" className="text-xs">3DS</TabsTrigger>
          <TabsTrigger value="switch" className="text-xs">Switch</TabsTrigger>
          <TabsTrigger value="switch2" className="text-xs">Switch 2</TabsTrigger>
        </TabsList>
        <TabsContent value="scummvm" className="mt-3 min-w-0">
      {/* ScummVM preparation section — shown whenever ScummVM ROMs are detected */}
      {(scummvmDetected || scummvmPrepared) && (
        <aside aria-label="ScummVM audit" className="rom-scanner-audit min-w-0 self-start rounded-lg border border-border bg-muted/15 p-3 text-sm">
          <div className="flex items-center justify-between flex-wrap gap-2">
            <h3 className="font-medium flex items-center gap-2">
              <PlatformIcon systemId="scummvm" />
              ScummVM Audit
            </h3>
            <div className="flex items-center gap-2">
              <Button
                size="sm"
                variant="outline"
                onClick={() => startScummvmRescan()}
                disabled={isAnyScanning}
                className="text-xs"
              >
                {scummvmScanning ? <RefreshCw className="w-3 h-3 mr-1 animate-spin" /> : <RefreshCw className="w-3 h-3 mr-1" />}
                {scummvmScanning ? 'Auditing…' : scummvmPrepared ? 'Re-audit' : 'Audit games'}
              </Button>
            </div>
          </div>

          {/* Scanner behavior note */}
          <div className="text-[11px] text-muted-foreground">
            Metadata only. Original archives are not modified.
          </div>

          {/* Live ScummVM Activity Log */}
          {(scummvmScanning || scummvmLog.length > 0) && (
            <div className="rounded-lg border border-border overflow-hidden">
              {/* Header bar */}
              <div className="flex items-center gap-2 px-3 py-1.5 bg-background/80 border-b border-border">
                <Terminal className="w-3.5 h-3.5 text-muted-foreground" />
                <span className="text-xs font-medium text-muted-foreground">Activity Log</span>
                {scummvmScanning && scummvmCurrentFile && (
                  <span className="text-xs text-muted-foreground ml-auto truncate max-w-[300px] animate-pulse">
                    ▸ {scummvmCurrentFile.replace(/\.zip$/i, '')}
                  </span>
                )}
                {!scummvmScanning && scummvmLog.length > 0 && (
                  <span className="text-xs text-muted-foreground ml-auto">
                    {scummvmLog.filter(l => l.status === 'ok' || l.status === 'injected').length} detected · {scummvmLog.filter(l => l.status === 'failed').length} failed · {scummvmLog.filter(l => l.status === 'unsupported').length} unsupported · {scummvmLog.filter(l => l.status === 'undetected').length} undetected
                  </span>
                )}
              </div>
              {/* Terminal-style log */}
              <div
                ref={logContainerRef}
                onScroll={handleLogScroll}
                className="max-h-48 space-y-0 overflow-y-auto bg-[hsl(var(--background))] p-2 font-mono text-[11px] leading-5"
                style={{ background: 'hsl(var(--background) / 0.5)' }}
              >
                {scummvmLog.map((entry, i) => (
                  <div key={i} className="flex items-center gap-2 hover:bg-muted/30 px-1 rounded">
                    <span className="w-4 shrink-0 text-center">{getStatusIcon(entry.status)}</span>
                    <span className="text-muted-foreground truncate flex-1">{entry.zipName.replace(/\.zip$/i, '')}</span>
                    {entry.gameId && entry.gameId !== '__unsupported__' && (
                      <span className="text-xs text-muted-foreground/60 shrink-0">→ {entry.gameId}</span>
                    )}
                    {entry.compatibility?.status === 'incompatible' && (
                      <span className="text-[10px] text-destructive shrink-0 truncate max-w-[180px]" title={entry.compatibility.detail || entry.compatibility.reason}>
                        hidden: {entry.compatibility.reason}
                      </span>
                    )}
                    {entry.compatibility?.status === 'warning' && (
                      <span className="text-[10px] text-yellow-500 shrink-0 truncate max-w-[180px]" title={entry.compatibility.detail || entry.compatibility.reason}>
                        warn: {entry.compatibility.reason}
                      </span>
                    )}
                    <span className={`text-[10px] shrink-0 px-1.5 py-0.5 rounded ${
                      entry.status === 'ok' || entry.status === 'injected' ? 'bg-green-500/10 text-green-400' :
                      entry.status === 'failed' ? 'bg-destructive/10 text-destructive' :
                      entry.status === 'unsupported' ? 'bg-yellow-500/10 text-yellow-500' :
                      entry.status === 'undetected' ? 'bg-destructive/10 text-destructive' :
                      'bg-muted text-muted-foreground'
                    }`}>
                      {getStatusLabel(entry.status)}
                    </span>
                  </div>
                ))}
                {scummvmScanning && (
                  <div className="flex items-center gap-2 px-1 text-muted-foreground animate-pulse">
                    <span className="w-4 shrink-0 text-center">●</span>
                    <span className="truncate">{scummvmCurrentFile ? scummvmCurrentFile.replace(/\.zip$/i, '') : 'Waiting…'}</span>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* ScummVM-specific progress bar */}
          {scummvmScanning && (
            <div className="space-y-2">
              <Progress value={progressPercent} className="h-2" />
              <div className="flex justify-between text-xs text-muted-foreground">
                <span>{scanPhase}</span>
                <span>{scanTotal > 0 ? `${scanProgress} / ${scanTotal} (${progressPercent}%)` : ''}</span>
              </div>
            </div>
          )}

          {scummvmPrepared ? (
            <>
              <dl className="rom-scanner-audit-stats">
                {[
                  { label: 'Archives', value: scummvmPrepared.total },
                  { label: 'Detected', value: scummvmPrepared.detected ?? scummvmPrepared.alreadyOk, color: 'text-primary' },
                  { label: 'Compatible', value: scummvmPrepared.compatible?.length || 0, color: 'text-green-500' },
                  { label: 'Failed', value: scummvmPrepared.failed || 0 },
                  { label: 'Unsupported', value: scummvmPrepared.unsupported?.length || 0 },
                  { label: 'Undetected', value: scummvmPrepared.undetected.length },
                  { label: 'Warnings', value: scummvmPrepared.warnings?.length || 0, color: 'text-yellow-500' },
                  { label: 'Auto-hidden', value: scummvmPrepared.incompatible?.length || 0, color: 'text-destructive' },
                ].map(({ label, value, color }) => (
                  <div key={label}>
                    <dt>{label}</dt>
                    <dd className={color}>{value}</dd>
                  </div>
                ))}
              </dl>

              {scummvmPrepared.mt32 && (
                <p className="text-xs">
                  <span className="font-medium">MT-32 Audio:</span>{' '}
                  {scummvmPrepared.mt32.found ? (
                    <span style={{ color: 'hsl(142, 71%, 45%)' }}>
                      ✓ {scummvmPrepared.mt32.extracted.length > 0 ? `Extracted ${scummvmPrepared.mt32.extracted.join(', ')}` : 'ROMs present'}
                    </span>
                  ) : (
                    <span className="text-muted-foreground">Not found — upload via BIOS Manager</span>
                  )}
                </p>
              )}

              <div className="rom-scanner-audit-lists">
              {/* Supported & detected games */}
              {(scummvmPrepared.successfulGames?.length || 0) > 0 && (
                <section className="text-xs">
                  <div className="rom-scanner-audit-list-heading">
                    <span>Supported games</span>
                    <span className="font-mono text-green-500">{scummvmPrepared.successfulGames!.length}</span>
                  </div>
                  <ul className="rom-scanner-audit-games">
                    {[...scummvmPrepared.successfulGames!].sort().map((name) => (
                      <li key={name}>{name.replace(/\.zip$/i, '')}</li>
                    ))}
                  </ul>
                </section>
              )}

              {/* Unsupported games (not in ScummVM at all) */}
              {(scummvmPrepared.incompatible?.length || 0) > 0 && scummvmPrepared.compatibility && (
                <details className="text-xs">
                  <summary>
                    <span>Hidden games</span>
                    <span className="font-mono text-yellow-500">{scummvmPrepared.incompatible!.length}</span>
                  </summary>
                  <ul className="rom-scanner-audit-games">
                    {[...scummvmPrepared.incompatible!].sort().map((name) => {
                      const gameName = name.replace(/\.zip$/i, '');
                      const compat = scummvmPrepared.compatibility?.[gameName];
                      return (
                        <li key={name}>
                          <span className="block font-medium text-foreground">{gameName}</span>
                          {compat?.reason && <span className="block text-[11px] text-amber-400">{compat.reason.replace(/-/g, ' ')}</span>}
                          {compat?.detail && <span className="block text-muted-foreground">{compat.detail}</span>}
                        </li>
                      );
                    })}
                  </ul>
                  <p className="mt-2 text-muted-foreground">
                    Hidden by the compatibility audit. Manage visibility in Library Manager.
                  </p>
                </details>
              )}

              {(scummvmPrepared.unsupported?.length || 0) > 0 && (
                <details className="text-xs">
                  <summary>
                    <span>Unsupported games</span>
                    <span className="font-mono text-destructive">{scummvmPrepared.unsupported!.length}</span>
                  </summary>
                  <ul className="rom-scanner-audit-games">
                    {scummvmPrepared.unsupported!.map((name) => (
                      <li key={name}>{name.replace(/\.zip$/i, '')}</li>
                    ))}
                  </ul>
                  <p className="mt-2 text-muted-foreground">
                    Unsupported titles are auto-hidden. Re-audit after a ScummVM update.
                  </p>
                </details>
              )}

              {/* Failed files */}
              {scummvmPrepared.failedFiles && scummvmPrepared.failedFiles.length > 0 && (
                <details className="text-xs">
                  <summary>
                    <span>Failed files</span>
                    <span className="font-mono text-destructive">{scummvmPrepared.failedFiles.length}</span>
                  </summary>
                  <ul className="rom-scanner-audit-games">
                    {scummvmPrepared.failedFiles.map((name) => (
                      <li key={name}>{name}</li>
                    ))}
                  </ul>
                  <p className="mt-2 text-muted-foreground">
                    <AlertCircle className="w-3 h-3 inline mr-1" />
                    Re-audit to retry failed files.
                  </p>
                </details>
              )}

              {/* Undetected games */}
              {scummvmPrepared.undetected.length > 0 && (
                <details className="text-xs">
                  <summary>
                    <span>Unidentified games</span>
                    <span className="font-mono text-muted-foreground">{scummvmPrepared.undetected.length}</span>
                  </summary>
                  <ul className="rom-scanner-audit-games">
                    {scummvmPrepared.undetected.map((name) => (
                      <li key={name}>{name}</li>
                    ))}
                  </ul>
                  <p className="mt-2 text-muted-foreground">
                    Unidentified titles remain hidden until a later audit succeeds.
                  </p>
                </details>
              )}
              </div>
            </>
          ) : (
            <p className="text-xs text-muted-foreground">
              Audit detected archives to identify launch IDs and hide unsupported titles.
            </p>
          )}
        </aside>
      )}
      {!scummvmDetected && !scummvmPrepared && <p className="rounded-lg border border-border bg-muted/15 p-3 text-xs text-muted-foreground">Scan ScummVM games to enable this audit.</p>}
        </TabsContent>
        <TabsContent value="3ds" className="mt-3 min-w-0">
          <ThreeDSConversionPanel scanVersion={lastScanTime} />
        </TabsContent>
        <TabsContent value="switch" className="mt-3 min-w-0">
          <SwitchPs5PreflightPanel scanVersion={lastScanTime} />
        </TabsContent>
        <TabsContent value="switch2" className="mt-3 min-w-0">
          <Suspense fallback={<p role="status" className="text-xs text-muted-foreground">Loading Switch 2 inventory...</p>}>
            <Switch2PreparationPanel />
          </Suspense>
        </TabsContent>
      </Tabs>
      </div>}
    </div>
  );
}

const GameReadinessTab = lazy(() => import('./GameReadinessTab'));
const Switch2PreparationPanel = lazy(() => import('./Switch2PreparationPanel'));

export default function RomScanner() {
  const [section, setSection] = useState('overview');
  return (
    <Tabs value={section} onValueChange={setSection} className="relative min-w-0">
      <header className="mb-3 min-h-10">
          <h1 className="text-2xl font-bold tracking-tight">ROM Scanner</h1>
          <p className="mt-1 text-sm text-muted-foreground">Scan supported systems, then inspect and prepare games in one list.</p>
      </header>
      <TabsList className="mb-3 h-9 right-0 top-0 z-10 md:absolute" aria-label="ROM Scanner sections">
        <TabsTrigger value="overview" className="text-xs">Overview</TabsTrigger>
        <TabsTrigger value="readiness" className="text-xs">Game readiness</TabsTrigger>
      </TabsList>
      {section !== 'readiness' && <RomScannerOverview section={section} onOpenReadiness={() => setSection('readiness')} />}
      {section === 'readiness' && (
        <TabsContent value="readiness" className="mt-0">
          <Suspense fallback={<p role="status" className="text-sm text-muted-foreground">Loading game readiness...</p>}>
            <GameReadinessTab />
          </Suspense>
        </TabsContent>
      )}
    </Tabs>
  );
}
