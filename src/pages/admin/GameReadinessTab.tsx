import * as React from 'react';
const { useEffect, useMemo, useRef, useState } = React;
import PlatformIcon from '@/components/PlatformIcon';
import {
  catalogReadinessRows,
  switch2ReadinessRows,
  type Catalog,
  type ReadinessBadge,
  type ReadinessRow,
  type ReadinessSystem,
  type ScummVMAudit,
  type Switch2Package,
  type SwitchPreflight,
  type ThreeDSStatus,
} from './gameReadiness';

const API_BASE = import.meta.env.VITE_API_BASE || '';
const SYSTEMS: { id: ReadinessSystem; label: string }[] = [
  { id: 'scummvm', label: 'ScummVM' },
  { id: '3ds', label: '3DS' },
  { id: 'switch', label: 'Switch' },
  { id: 'switch2', label: 'Switch 2' },
];
const SYSTEM_LABELS: Record<ReadinessSystem, string> = {
  scummvm: 'ScummVM',
  '3ds': 'Nintendo 3DS',
  switch: 'Nintendo Switch',
  switch2: 'Nintendo Switch 2',
};

type Selection = ReadinessSystem | 'all';
type ThreeDSJob = { status: string; completed: number; total: number; current?: string };
type ActionProgress = { label: string; current: number; total: number };

interface ScanResult {
  systemId: string;
  archiveCount?: number;
  packages?: Switch2Package[];
}

async function readJson<T>(url: string, signal: AbortSignal): Promise<T> {
  const response = await fetch(`${API_BASE}${url}`, { cache: 'no-store', signal });
  if (!response.ok) throw new Error(`${url} returned ${response.status}`);
  return response.json() as Promise<T>;
}

function StatusBadge({ value }: { value: ReadinessBadge }) {
  const toneClass = {
    neutral: 'border-border text-muted-foreground',
    green: 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300',
    amber: 'border-amber-500/40 bg-amber-500/10 text-amber-300',
    red: 'border-destructive/40 bg-destructive/10 text-destructive',
    blue: 'border-sky-500/40 bg-sky-500/10 text-sky-300',
  }[value.tone];
  return <span className={`inline-flex items-center gap-1.5 rounded border px-1.5 py-0.5 text-[10px] font-semibold ${toneClass}`} title={value.detail}><span aria-hidden="true" className="size-1 rounded-full bg-current" />{value.label}</span>;
}

export default function GameReadinessTab() {
  const [system, setSystem] = useState<Selection>('all');
  const [refresh, setRefresh] = useState(0);
  const [query, setQuery] = useState('');
  const [rows, setRows] = useState<ReadinessRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadedSystems, setLoadedSystems] = useState<Set<ReadinessSystem>>(new Set());
  const [failedSystems, setFailedSystems] = useState<Set<ReadinessSystem>>(new Set());
  const [error, setError] = useState('');
  const [switch2Count, setSwitch2Count] = useState<number | null>(null);
  const [switch2HasNames, setSwitch2HasNames] = useState(false);
  const [switchPreflight, setSwitchPreflight] = useState<SwitchPreflight[] | null>(null);
  const [switchChecking, setSwitchChecking] = useState(false);
  const preflightController = useRef<AbortController | null>(null);
  const actionController = useRef<AbortController | null>(null);
  const [threeDSJob, setThreeDSJob] = useState<ThreeDSJob | null>(null);
  const [actionBusy, setActionBusy] = useState(false);
  const [actionProgress, setActionProgress] = useState<ActionProgress | null>(null);
  const [visibleCount, setVisibleCount] = useState(100);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError('');
    setRows([]);
    setLoadedSystems(new Set());
    setFailedSystems(new Set());
    setVisibleCount(100);
    setSwitch2Count(null);
    setSwitch2HasNames(false);
    setSwitchPreflight(null);
    setSwitchChecking(false);
    let scanRequest: Promise<{ success?: boolean; results?: ScanResult[]; scummvmPrepared?: ScummVMAudit }> | null = null;
    const getScan = () => scanRequest ??= readJson('/api/admin/scan-results', controller.signal);
    const loadOne = async (selected: ReadinessSystem): Promise<{ rows: ReadinessRow[]; nupCount?: number; hasNupNames?: boolean }> => {
      if (selected === 'switch2') {
        const scan = await getScan();
        if (!scan.success || !Array.isArray(scan.results)) throw new Error('Saved scanner results are unavailable.');
        const entry = scan.results.find(result => result.systemId === 'switch2');
        const rawPackages = Array.isArray(entry?.packages) ? entry.packages : null;
        const packages = (rawPackages || []).filter(item => typeof item?.sourceFile === 'string' && typeof item?.title === 'string');
        return {
          rows: switch2ReadinessRows(packages),
          nupCount: entry?.archiveCount ?? 0,
          hasNupNames: rawPackages !== null && packages.length === (entry?.archiveCount ?? packages.length),
        };
      }
      const catalogPromise = readJson<Catalog>(`/api/config/${selected}`, controller.signal);
      if (selected === 'scummvm') {
        const [catalog, scan] = await Promise.all([catalogPromise, getScan()]);
        return { rows: catalogReadinessRows(selected, catalog, { scummvm: scan.scummvmPrepared }) };
      }
      if (selected === '3ds') {
        const [catalog, preparation] = await Promise.all([
          catalogPromise,
          readJson<{ success?: boolean; games?: ThreeDSStatus[]; job?: ThreeDSJob }>('/api/admin/3ds-decryption', controller.signal),
        ]);
        if (!preparation.success) throw new Error('3DS preparation status is unavailable.');
        if (!controller.signal.aborted) {
          setThreeDSJob(preparation.job || null);
        }
        return { rows: catalogReadinessRows(selected, catalog, { threeDS: preparation.games }) };
      }
      if (selected === 'switch') {
        const [catalog, cached] = await Promise.all([
          catalogPromise,
          readJson<{ success?: boolean; cached?: boolean; games?: SwitchPreflight[] }>(
            '/api/admin/switch-preflight?cached=1', controller.signal),
        ]);
        const games = cached.success && cached.cached && Array.isArray(cached.games) ? cached.games : null;
        if (!controller.signal.aborted) setSwitchPreflight(games);
        return { rows: catalogReadinessRows(selected, catalog, { switchPreflight: games || undefined }) };
      }
      return { rows: catalogReadinessRows(selected, await catalogPromise) };
    };
    const load = async () => {
      await Promise.all(SYSTEMS.map(async option => {
        try {
          const result = await loadOne(option.id);
          if (controller.signal.aborted) return;
          setRows(previous => SYSTEMS.flatMap(system => system.id === option.id
            ? result.rows : previous.filter(row => row.system === system.id)));
          if (result.nupCount !== undefined) {
            setSwitch2Count(result.nupCount);
            setSwitch2HasNames(result.hasNupNames ?? false);
          }
          setLoadedSystems(previous => new Set(previous).add(option.id));
        } catch (cause) {
          if (controller.signal.aborted) return;
          setFailedSystems(previous => new Set(previous).add(option.id));
          setError(previous => [previous, `${option.id}: ${cause instanceof Error ? cause.message : String(cause)}`].filter(Boolean).join(' · '));
        }
      }));
      if (controller.signal.aborted) return;
      setLoading(false);
    };
    void load();
    return () => { controller.abort(); preflightController.current?.abort(); };
  }, [refresh]);

  useEffect(() => () => actionController.current?.abort(), []);

  useEffect(() => {
    if (threeDSJob?.status !== 'running') return;
    const timer = window.setInterval(async () => {
      try {
        const controller = new AbortController();
        const result = await readJson<{ success?: boolean; job?: ThreeDSJob; games?: ThreeDSStatus[] }>('/api/admin/3ds-decryption', controller.signal);
        if (!result.success) throw new Error('Could not refresh 3DS preparation.');
        const next = result.job || null;
        setThreeDSJob(next);
        if (next?.status === 'running') {
          setActionProgress({ label: next.current || 'Preparing 3DS games', current: next.completed, total: next.total });
        } else {
          setActionBusy(false);
          setActionProgress(null);
          setRefresh(value => value + 1);
        }
      } catch (cause) {
        setActionBusy(false);
        setActionProgress(null);
        setError(cause instanceof Error ? cause.message : String(cause));
        setThreeDSJob(null);
      }
    }, 2000);
    return () => window.clearInterval(timer);
  }, [threeDSJob?.status]);

  const prepareThreeDS = async (gameKeys: string[]) => {
    setActionBusy(true);
    setError('');
    setActionProgress({ label: gameKeys.length === 1 ? 'Starting game preparation' : 'Starting 3DS batch', current: 0, total: gameKeys.length });
    try {
      const response = await fetch(`${API_BASE}/api/admin/3ds-decryption`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ gameKeys }),
      });
      const result = await response.json();
      if (!response.ok || !result.success) throw new Error(result.message || 'Could not start 3DS preparation.');
      const status = await readJson<{ success?: boolean; job?: ThreeDSJob }>('/api/admin/3ds-decryption', new AbortController().signal);
      if (!status.success) throw new Error('Could not read 3DS job status.');
      setThreeDSJob(status.job || null);
      if (status.job?.status !== 'running') {
        setActionBusy(false);
        setActionProgress(null);
        setRefresh(value => value + 1);
      }
    } catch (cause) {
      setActionBusy(false);
      setActionProgress(null);
      setError(cause instanceof Error ? cause.message : String(cause));
    }
  };

  const scanAndPrepareThreeDS = async () => {
    setActionBusy(true);
    setError('');
    setActionProgress({ label: 'Checking 3DS games', current: 0, total: 0 });
    try {
      const status = await readJson<{ success?: boolean; games?: ThreeDSStatus[]; job?: ThreeDSJob }>(
        '/api/admin/3ds-decryption', new AbortController().signal,
      );
      if (!status.success) throw new Error('3DS preparation status is unavailable.');
      const pending = (status.games || []).filter(game => game.state === 'encrypted' || game.state === 'package');
      setThreeDSJob(status.job || null);
      if (status.job?.status === 'running') return;
      if (pending.length) {
        await prepareThreeDS(pending.slice(0, 256).map(game => game.gameKey));
        return;
      }
      setRefresh(value => value + 1);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setActionBusy(false);
      setActionProgress(null);
    }
  };

  const auditScummVM = async () => {
    const controller = new AbortController();
    actionController.current = controller;
    setActionBusy(true);
    setError('');
    setActionProgress({ label: 'Starting ScummVM audit', current: 0, total: rows.length });
    try {
      const response = await fetch(`${API_BASE}/api/admin/scan-scummvm`, {
        method: 'POST', headers: { Accept: 'text/event-stream' }, signal: controller.signal,
      });
      if (!response.ok || !response.body) throw new Error(`ScummVM audit returned ${response.status}.`);
      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      let finished = false;
      while (true) {
        const { done, value } = await reader.read();
        buffer += decoder.decode(value || new Uint8Array(), { stream: !done });
        const lines = buffer.split('\n');
        buffer = lines.pop() || '';
        for (const line of lines) {
          if (!line.startsWith('data: ')) continue;
          const event = JSON.parse(line.slice(6));
          if (event.type === 'scummvm-start' || event.type === 'scummvm-progress') {
            setActionProgress({ label: event.type === 'scummvm-start' ? 'Preparing system data and first archive' : event.message || 'Auditing ScummVM games', current: event.current || 0, total: event.total || rows.length });
          } else if (event.type === 'done') finished = true;
          else if (event.type === 'error') throw new Error(event.message || 'ScummVM audit failed.');
        }
        if (done) break;
      }
      if (!finished) throw new Error('ScummVM audit ended without a result.');
      setRefresh(value => value + 1);
    } catch (cause) {
      if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      if (actionController.current === controller) actionController.current = null;
      setActionBusy(false);
      setActionProgress(null);
    }
  };

  const checkSwitchPreflight = async () => {
    preflightController.current?.abort();
    const controller = new AbortController();
    preflightController.current = controller;
    setSwitchChecking(true);
    setError('');
    setActionProgress({ label: 'Checking Switch sources', current: 0, total: rows.filter(row => row.system === 'switch').length });
    try {
      const response = await fetch(`${API_BASE}/api/admin/switch-preflight?refresh=1&stream=1`, {
        headers: { Accept: 'text/event-stream' }, cache: 'no-store', signal: controller.signal,
      });
      if (!response.ok || !response.body) throw new Error(`Switch source check returned ${response.status}.`);
      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      let inventory: { success?: boolean; keyReady?: boolean; truncated?: boolean; games?: SwitchPreflight[] } | null = null;
      while (true) {
        const { done, value } = await reader.read();
        buffer += decoder.decode(value || new Uint8Array(), { stream: !done });
        const frames = buffer.split(/\r?\n\r?\n/);
        buffer = frames.pop() || '';
        for (const frame of frames) {
          const event = frame.match(/^event: (.+)$/m)?.[1];
          const data = frame.match(/^data: (.+)$/m)?.[1];
          if (!event || !data) continue;
          const payload = JSON.parse(data);
          if (event === 'progress') setActionProgress({
            label: payload.gameTitle || 'Checking Switch sources',
            current: payload.inspectedRows || 0,
            total: payload.catalogRows || 0,
          });
          if (event === 'result') inventory = payload;
          if (event === 'error') throw new Error(payload.message || 'Switch source check failed.');
        }
        if (done) break;
      }
      if (!inventory) throw new Error('Switch source check ended without a result.');
      if (!inventory.success) throw new Error('Switch preflight is unavailable.');
      if (inventory.keyReady === false) throw new Error('Switch keys are unavailable. Review BIOS Manager before checking games.');
      if (inventory.truncated) throw new Error('Switch check stopped early. Recheck before treating unchecked games as ready.');
      setSwitchPreflight(inventory.games || []);
      const catalog = await readJson<Catalog>('/api/config/switch', controller.signal);
      setRows(current => [...current.filter(row => row.system !== 'switch'), ...catalogReadinessRows('switch', catalog, { switchPreflight: inventory.games })]);
    } catch (cause) {
      if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      if (preflightController.current === controller) preflightController.current = null;
      if (!controller.signal.aborted) setSwitchChecking(false);
      setActionProgress(null);
    }
  };

  const scanReadiness = () => {
    if (system === 'scummvm') return void auditScummVM();
    if (system === '3ds') return void scanAndPrepareThreeDS();
    if (system === 'switch') return void checkSwitchPreflight();
    setRefresh(value => value + 1);
  };

  const filtered = useMemo(() => {
    const needle = query.trim().toLocaleLowerCase();
    const selected = system === 'all' ? rows : rows.filter(row => row.system === system);
    return needle ? selected.filter(row =>
      row.title.toLocaleLowerCase().includes(needle)
      || row.source.toLocaleLowerCase().includes(needle)
      || row.key.toLocaleLowerCase().includes(needle)
    ) : selected;
  }, [rows, query, system]);

  const shown = filtered.slice(0, visibleCount);
  const checkedCount = filtered.filter(row => row.preparation.tone === 'green').length;
  const notReadyCount = filtered.length - checkedCount + (system === 'switch2' && !switch2HasNames ? Math.max(0, (switch2Count || 0) - filtered.length) : 0);
  const count = system === 'switch2' ? switch2Count : filtered.length;
  const countLabel = system === 'all'
    ? `${rows.filter(row => row.system !== 'switch2').length} indexed games · ${switch2Count ?? 0} NUP packages`
    : `${count ?? 0} ${system === 'switch2' ? 'NUP packages' : 'indexed games'}`;
  const selectedLoading = system === 'all'
    ? loading && rows.length === 0
    : !loadedSystems.has(system) && !failedSystems.has(system);
  const jobRunning = actionBusy || threeDSJob?.status === 'running';
  const systemSummary = SYSTEMS.map(option => {
    const items = rows.filter(row => row.system === option.id);
    const total = option.id === 'switch2' ? switch2Count ?? items.length : items.length;
    const cleared = items.filter(row => row.preparation.tone === 'green').length;
    const review = total - cleared;
    const detail = option.id === 'scummvm' ? `${cleared} audit compatible`
      : option.id === '3ds' ? `${cleared} prepared · ${review} not ready`
      : option.id === 'switch' ? switchPreflight ? `${cleared} sources ready · native play separate` : 'Source check not run'
      : switch2HasNames ? `${cleared} direct NUPs · native play separate` : 'NUP names not available';
    return { ...option, total, cleared, review, detail, loaded: loadedSystems.has(option.id), failed: failedSystems.has(option.id) };
  });

  return (
    <div className="grid min-w-0 gap-3 xl:grid-cols-[minmax(0,1fr)_17rem]">
    <section aria-label="Game readiness" className="min-w-0 space-y-0 overflow-hidden rounded-lg border border-border bg-card shadow-[0_12px_32px_rgba(0,0,0,0.12)]">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border bg-gradient-to-r from-sky-500/[0.08] via-card to-card px-4 py-4 md:px-5">
        <div>
          <p className="mb-1 font-mono text-[10px] font-semibold uppercase tracking-[0.18em] text-sky-400">Library / readiness matrix</p>
          <h2 className="text-lg font-semibold tracking-tight">Game readiness</h2>
          <p className="mt-1 text-xs text-muted-foreground">Ready means no more Admin preparation is needed. Native gameplay is tested separately.</p>
        </div>
        <span className="rounded border border-sky-500/25 bg-sky-500/[0.07] px-2.5 py-1.5 font-mono text-[11px] text-sky-300">
          {selectedLoading ? `Loading ${loadedSystems.size} of ${SYSTEMS.length} systems…` : countLabel}
        </span>
      </div>

      <div className="flex gap-1 overflow-x-auto border-b border-border bg-background/40 px-3 md:px-4" role="group" aria-label="Readiness systems">
        <button type="button" aria-pressed={system === 'all'}
          className={`shrink-0 border-b-2 px-3 py-2.5 font-mono text-[11px] font-semibold uppercase tracking-wide ${system === 'all' ? 'border-primary bg-primary/[0.08] text-foreground' : 'border-transparent text-muted-foreground hover:bg-muted/40 hover:text-foreground'}`}
          onClick={() => { setSystem('all'); setQuery(''); }}>All systems</button>
        {SYSTEMS.map(option => (
          <button
            key={option.id}
            type="button"
            aria-pressed={system === option.id}
            className={`inline-flex shrink-0 items-center gap-2 border-b-2 px-3 py-2.5 font-mono text-[11px] font-semibold uppercase tracking-wide ${system === option.id ? 'border-primary bg-primary/[0.08] text-foreground' : 'border-transparent text-muted-foreground hover:bg-muted/40 hover:text-foreground'}`}
            onClick={() => { setSystem(option.id); setQuery(''); }}
          ><span aria-hidden="true"><PlatformIcon systemId={option.id} className="size-4" /></span>{option.label}</button>
        ))}
      </div>

      <div className="flex flex-wrap items-center gap-2 border-b border-border/70 px-4 py-3 md:px-5">
        <input
          type="search"
          aria-label="Search games"
          placeholder="Search game or source file"
          value={query}
          onChange={event => { setQuery(event.target.value); setVisibleCount(100); }}
          className="h-9 min-w-[14rem] flex-1 rounded border border-input bg-background/70 px-3 text-xs outline-none focus:border-sky-400"
        />
        {system === 'switch2' && <span className="font-mono text-[10px] text-sky-300">Direct NUP inventory · no server conversion</span>}
        <button type="button" className="inline-flex h-9 items-center justify-center rounded border border-sky-500/40 bg-sky-500/10 px-4 text-xs font-semibold text-sky-100 hover:bg-sky-500/20 disabled:cursor-not-allowed disabled:opacity-50" disabled={selectedLoading || actionBusy || switchChecking || jobRunning} onClick={scanReadiness} title={system === 'scummvm' ? 'Audit and prepare ScummVM games' : system === 'switch' ? 'Check Switch sources and keys' : system === 'switch2' ? 'Recheck direct NUP sources' : system === '3ds' ? 'Check and prepare eligible 3DS games' : 'Refresh all readiness results'}>{system === 'all' ? 'Refresh all' : switchChecking || actionBusy ? 'Working…' : 'Scan / Prepare'}</button>
      </div>
      {actionProgress && <div className="border-b border-sky-500/20 bg-sky-500/[0.06] px-4 py-3 md:px-5" role="status"><div className="flex items-center justify-between gap-3 text-xs"><span className="min-w-0 truncate font-medium text-foreground" title={actionProgress.label}>{actionProgress.label}</span><span className="shrink-0 font-mono tabular-nums text-sky-300">{actionProgress.total > 0 ? `${actionProgress.current} / ${actionProgress.total}` : 'Starting'}</span></div>{actionProgress.total > 0 && <div className="mt-2 h-1 rounded-full bg-sky-950"><div className="h-full rounded-full bg-sky-400 transition-[width] duration-300" style={{ width: `${Math.min(100, Math.round(actionProgress.current / actionProgress.total * 100))}%` }} /></div>}</div>}

      {!selectedLoading && <div className="grid grid-cols-3 divide-x divide-border/70 border-b border-border/70 bg-background/25 font-mono text-[10px] uppercase tracking-wide">
        <div className="px-4 py-2.5 md:px-5"><span className="text-muted-foreground">Visible rows</span><strong className="ml-2 text-sm text-foreground">{filtered.length}</strong></div>
        <div className="px-4 py-2.5 md:px-5"><span className="text-muted-foreground">Ready</span><strong className="ml-2 text-sm text-emerald-400">{checkedCount}</strong></div>
        <div className="px-4 py-2.5 md:px-5"><span className="text-muted-foreground">Not ready</span><strong className="ml-2 text-sm text-amber-400">{notReadyCount}</strong></div>
      </div>}

      {error && <p role="alert" className="px-4 py-2 text-xs text-destructive md:px-5">{error}</p>}
      {(system === 'switch2' || system === 'all') && !selectedLoading && switch2Count !== null && !switch2HasNames && (
        <p className="mx-4 mt-3 rounded border border-amber-500/30 bg-amber-500/5 px-3 py-2 text-xs text-amber-300 md:mx-5">
          {switch2Count ? `${switch2Count} root NUP packages counted. ` : 'No Switch 2 packages in saved scanner results. '}
          Per-game source names are not available in this scanner response. Refresh the saved scan before reviewing native launch status.
        </p>
      )}
      {system === 'switch' && !switchPreflight && !selectedLoading && (
        <p className="px-4 py-2 text-xs text-muted-foreground md:px-5">Preflight runs on request. Indexed games have not had source and key checks yet.</p>
      )}

      <div
        role="region"
        aria-label="Game readiness list"
        tabIndex={0}
        className="max-h-[34rem] overflow-auto"
        onScroll={event => {
          const list = event.currentTarget;
          if (list.scrollTop + list.clientHeight >= list.scrollHeight - 160) {
            setVisibleCount(value => Math.min(value + 100, filtered.length));
          }
        }}
      >
        <table className="w-full min-w-[760px] border-separate border-spacing-0 text-left text-xs">
          <thead className="sticky top-0 z-10 bg-muted text-[10px] uppercase tracking-[0.12em] text-muted-foreground shadow-[0_1px_0_hsl(var(--border))]">
            <tr>
              <th scope="col" className="w-9 py-2 pl-4 pr-1 font-medium">#</th>
              <th scope="col" className="px-3 py-2 font-medium">System / game</th>
              <th scope="col" className="px-3 py-2 font-medium">Source file</th>
              <th scope="col" className="px-3 py-2 font-medium">Source / preparation</th>
            </tr>
          </thead>
          <tbody>
            {shown.map((row, index) => (
              <tr key={`${row.system}:${row.key}`} className="group bg-card hover:bg-sky-500/[0.045] [&>td]:border-b [&>td]:border-border/50">
                <td className="py-2 pl-4 pr-1 font-mono text-[10px] text-muted-foreground">{String(index + 1).padStart(2, '0')}</td>
                <td className="max-w-[250px] px-3 py-2" title={row.title}><div className="flex items-center gap-2.5"><span aria-hidden="true" className="grid size-7 shrink-0 place-items-center rounded border border-border/70 bg-background"><PlatformIcon systemId={row.system} className="size-5" /></span><span className="min-w-0"><span className="block truncate font-medium text-foreground">{row.title}</span><span className="block truncate font-mono text-[10px] text-muted-foreground">{SYSTEM_LABELS[row.system]}</span></span></div></td>
                <td className="max-w-[270px] px-3 py-2 font-mono text-[11px] text-muted-foreground" title={row.source}><span className="block truncate">{row.source || 'Unknown'}</span></td>
                <td className="max-w-[300px] px-3 py-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className={`font-mono text-[10px] font-bold uppercase tracking-wide ${row.preparation.tone === 'green' ? 'text-emerald-300' : row.preparation.tone === 'blue' ? 'text-sky-300' : 'text-amber-300'}`}>
                      {row.preparation.tone === 'green' ? 'Ready' : 'Not ready'}
                    </span>
                    <StatusBadge value={row.preparation} />
                  </div>
                  {row.preparation.detail && <p className="mt-1 max-w-[34ch] text-[11px] leading-snug text-muted-foreground">{row.preparation.detail}</p>}
                </td>
              </tr>
            ))}
            {!selectedLoading && shown.length === 0 && (
              <tr><td colSpan={4} className="px-3 py-6 text-center text-muted-foreground">
                {(system === 'switch2' || system === 'all') && (switch2Count || 0) > 0 && !query ? 'Package names await a per-file scanner response.' : query ? 'No games match this search.' : 'No indexed games in this system.'}
              </td></tr>
            )}
          </tbody>
        </table>
      </div>
      {selectedLoading && <p role="status" className="px-4 py-3 text-xs text-muted-foreground md:px-5">Loading readiness…</p>}
      {filtered.length > shown.length && <p className="border-t border-border/70 px-4 py-2 font-mono text-[10px] text-muted-foreground md:px-5">Showing {shown.length} of {filtered.length} · scroll the matrix for more</p>}
    </section>
    <aside aria-label="Readiness overview" className="self-start overflow-hidden rounded-lg border border-border bg-card shadow-[0_12px_32px_rgba(0,0,0,0.12)]">
      <div className="border-b border-border bg-gradient-to-r from-amber-500/[0.08] to-card px-4 py-4">
        <p className="font-mono text-[10px] font-semibold uppercase tracking-[0.18em] text-amber-300">Library / system status</p>
        <h2 className="mt-1 text-sm font-semibold">Readiness overview</h2>
        <p className="mt-1 text-[11px] leading-relaxed text-muted-foreground">File checks and preparation status for each supported workflow.</p>
      </div>
      <div className="divide-y divide-border/70">
        {systemSummary.map(item => <div key={item.id} className="px-4 py-3">
          <div className="flex items-center gap-2.5"><span aria-hidden="true" className="grid size-8 shrink-0 place-items-center rounded border border-border/70 bg-background"><PlatformIcon systemId={item.id} className="size-5" /></span><span className="min-w-0 flex-1 truncate text-xs font-semibold">{item.label}</span><strong className="font-mono text-lg tabular-nums text-foreground">{item.loaded ? item.total : '—'}</strong></div>
          <div className="mt-2 flex items-center justify-between gap-2 font-mono text-[10px]"><span className="truncate text-muted-foreground">{item.failed ? 'Status unavailable' : item.loaded ? item.detail : 'Checking status…'}</span><span className={item.failed ? 'text-destructive' : item.review > 0 ? 'text-amber-300' : item.cleared > 0 ? 'text-emerald-300' : 'text-sky-300'}>{item.failed ? 'ERROR' : !item.loaded ? '…' : item.review > 0 ? 'NOT READY' : item.cleared > 0 ? 'READY' : 'NOT READY'}</span></div>
          <div className="mt-2 h-1 overflow-hidden rounded-full bg-muted"><div className={`h-full ${item.review > 0 || item.id === 'switch2' ? 'bg-amber-400' : item.cleared > 0 ? 'bg-emerald-400' : 'bg-sky-400'}`} style={{ width: `${item.loaded && item.total ? Math.max(4, Math.round(item.cleared / item.total * 100)) : 0}%` }} /></div>
        </div>)}
      </div>
      <p className="border-t border-border/70 px-4 py-3 font-mono text-[10px] leading-relaxed text-muted-foreground">Select a system above to inspect files and run its available checks.</p>
    </aside>
    </div>
  );
}
