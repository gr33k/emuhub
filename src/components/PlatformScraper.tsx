import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Progress } from '@/components/ui/progress';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Download, LoaderCircle, Check, X, Globe, AlertTriangle, Link2 } from 'lucide-react';
import { toast } from '@/hooks/use-toast';
import { getAllSystems } from '@/config/systems';
import SystemSelectLabel from '@/components/SystemSelectLabel';
import PlatformMediaLibrary from '@/components/PlatformMediaLibrary';

const API_BASE = import.meta.env.VITE_API_BASE || '';

interface JobLog {
  timestamp: string;
  level: 'info' | 'warn' | 'error';
  message: string;
}

interface PlatformResult {
  systemId: string;
  logo: string;
  picture: string;
  video: string;
  icon: string;
  background: string;
  error: string | null;
}

interface SsSystem {
  id: number;
  name: string;
}

function statusIcon(s: string) {
  if (s === 'ok') return <Check className="w-3.5 h-3.5 text-green-500" />;
  if (s === 'fail' || s === 'skip') return <X className="w-3.5 h-3.5 text-destructive" />;
  if (s === 'needs_mapping') return <AlertTriangle className="w-3.5 h-3.5 text-yellow-500" />;
  return <span className="text-muted-foreground text-[10px]">…</span>;
}

export default function PlatformScraper({ selectedSystem, onSystemChange, onEditLayout }: {
  selectedSystem: string;
  onSystemChange: (systemId: string) => void;
  onEditLayout?: () => void;
}) {
  const PLATFORM_SCRAPER_DISMISSED_KEY = 'emuhub_platform_scraper_dismissed';
  const [scraping, setScraping] = useState(false);
  const [results, setResults] = useState<PlatformResult[]>([]);
  const [progress, setProgress] = useState(0);
  const [completed, setCompleted] = useState(0);
  const [total, setTotal] = useState(0);
  const [currentItem, setCurrentItem] = useState('');
  const [logs, setLogs] = useState<JobLog[]>([]);
  const [jobId, setJobId] = useState<string | null>(null);
  const [libraryVersion, setLibraryVersion] = useState(0);
  const [showResults, setShowResults] = useState(() => localStorage.getItem(PLATFORM_SCRAPER_DISMISSED_KEY) !== 'true');
  const [showLog, setShowLog] = useState(() => localStorage.getItem(PLATFORM_SCRAPER_DISMISSED_KEY) !== 'true');
  const allSystems = useMemo(() => getAllSystems().filter(system => system.id !== 'emulatorjs-cores'), []);
  const pollRef = useRef<number | null>(null);
  const logRef = useRef<HTMLDivElement>(null);
  const [ssSystems, setSsSystems] = useState<SsSystem[]>([]);
  const [mappingSelections, setMappingSelections] = useState<Record<string, string>>({});
  const [savingMapping, setSavingMapping] = useState<string | null>(null);
  const [serverHasCredentials, setServerHasCredentials] = useState(false);
  const alphabetizedSystems = useMemo(
    () => [...allSystems].sort((a, b) => a.name.localeCompare(b.name)),
    [allSystems],
  );

  useEffect(() => {
    fetch(`${API_BASE}/api/admin/settings`, { cache: 'no-store' })
      .then((r) => r.ok ? r.json() : null)
      .then((data) => {
        setServerHasCredentials(Boolean(data?._credentialStatus?.screenscraper));
      })
      .catch(() => {});
  }, []);

  const hasCredentials = serverHasCredentials;

  const unmappedResults = useMemo(() => results.filter(r => r.logo === 'needs_mapping'), [results]);

  // Fetch ScreenScraper systems list when unmapped results appear
  useEffect(() => {
    if (unmappedResults.length === 0 || ssSystems.length > 0) return;
    fetch(`${API_BASE}/api/admin/screenscraper-systems`)
      .then(r => r.json())
      .then(data => { if (data.systems) setSsSystems(data.systems); })
      .catch(() => {});
  }, [unmappedResults.length, ssSystems.length]);

  const stopPolling = useCallback(() => {
    if (pollRef.current) {
      window.clearInterval(pollRef.current);
      pollRef.current = null;
    }
  }, []);

  const pollJob = useCallback(async (activeJobId: string) => {
    const res = await fetch(`${API_BASE}/api/admin/scrape-platforms/${activeJobId}`);
    if (!res.ok) throw new Error(`Platform job polling failed (${res.status})`);
    const data = await res.json();
    setProgress(data.progress || 0);
    setCompleted(data.completed || 0);
    setTotal(data.total || 0);
    setCurrentItem(data.current || '');
    setLogs(data.logs || []);
    setResults(data.results || []);

    if (data.status !== 'running') {
      setScraping(false);
      setJobId(null);
      stopPolling();
      setLibraryVersion(version => version + 1);
    }
  }, [stopPolling]);

  useEffect(() => {
    fetch(`${API_BASE}/api/admin/scrape-platforms-active`)
      .then((r) => r.json())
      .then((data) => {
        if (!data?.id) return;

        const dismissed = localStorage.getItem(PLATFORM_SCRAPER_DISMISSED_KEY) === 'true';
        setProgress(data.progress || 0);
        setCompleted(data.completed || 0);
        setTotal(data.total || 0);
        setCurrentItem(data.current || '');
        setLogs(dismissed && data.status !== 'running' ? [] : (data.logs || []));
        setResults(dismissed && data.status !== 'running' ? [] : (data.results || []));

        if (data.status === 'running') {
          localStorage.removeItem(PLATFORM_SCRAPER_DISMISSED_KEY);
          setShowResults(true);
          setShowLog(true);
          setJobId(data.id);
          setScraping(true);
          pollRef.current = window.setInterval(() => {
            pollJob(data.id).catch(() => {
              stopPolling();
              setScraping(false);
            });
          }, 1200);
        }
      })
      .catch(() => undefined);

    return () => stopPolling();
  }, [pollJob, stopPolling]);

  useEffect(() => {
    if (logRef.current) {
      logRef.current.scrollTop = logRef.current.scrollHeight;
    }
  }, [logs.length]);

  const clearResults = useCallback(() => {
    setResults([]);
    setLogs([]);
    setProgress(0);
    setCompleted(0);
    setTotal(0);
    setCurrentItem('');
    setShowResults(false);
    setShowLog(false);
    localStorage.setItem(PLATFORM_SCRAPER_DISMISSED_KEY, 'true');
  }, []);

  const stopScan = useCallback(async () => {
    if (!jobId) return;
    try {
      await fetch(`${API_BASE}/api/admin/scrape-platforms/${jobId}/cancel`, {
        method: 'POST',
      });
      setLogs((prev) => [...prev, {
        timestamp: new Date().toISOString(),
        level: 'warn',
        message: 'Stop requested… waiting for current platform to finish safely.',
      }]);
    } catch (err) {
      toast({
        title: 'Failed to stop platform scrape',
        description: err instanceof Error ? err.message : 'Unknown error',
        variant: 'destructive',
      });
    }
  }, [jobId]);

  const scrapePlatforms = useCallback(async (requestedSystemIds?: string[]) => {
    setScraping(true);
    setResults([]);
    setLogs([]);
    setProgress(0);
    setCompleted(0);
    setTotal(0);
    setCurrentItem('');
    localStorage.removeItem(PLATFORM_SCRAPER_DISMISSED_KEY);
    setShowResults(true);
    setShowLog(true);
    stopPolling();

    try {
      const res = await fetch(`${API_BASE}/api/admin/scrape-platforms`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          systemIds: requestedSystemIds ?? [selectedSystem],
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || 'Failed');
      if (!data.jobId) throw new Error('No job ID returned');
      setJobId(data.jobId);
      await pollJob(data.jobId);
      pollRef.current = window.setInterval(() => {
        pollJob(data.jobId).catch(() => {
          stopPolling();
          setScraping(false);
        });
      }, 1200);
    } catch (err) {
      setResults([{ systemId: 'error', logo: 'fail', picture: 'fail', video: 'fail', icon: 'fail', background: 'fail', error: err instanceof Error ? err.message : 'Unknown error' }]);
      setLogs((prev) => [...prev, { timestamp: new Date().toISOString(), level: 'error', message: err instanceof Error ? err.message : 'Unknown error' }]);
      setJobId(null);
      stopPolling();
      setScraping(false);
    }
  }, [pollJob, selectedSystem, stopPolling]);

  const selectedSystemName = alphabetizedSystems.find((system) => system.id === selectedSystem)?.name || selectedSystem;

  return (
    <div className="space-y-3">
      <section className="overflow-hidden rounded-lg border border-border bg-card/60">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 px-3 py-2">
          <div className="shrink-0">
            <h3 className="flex items-center gap-2 text-xs font-semibold"><Globe className="h-3.5 w-3.5 text-primary" />Platform media</h3>
          </div>
          <div className="flex min-w-0 flex-1 items-center gap-2 sm:flex-none">
            <label htmlFor="platform-media-system" className="shrink-0 text-[10px] font-medium text-muted-foreground">Platforms</label>
            <Select value={selectedSystem} onValueChange={onSystemChange}>
              <SelectTrigger id="platform-media-system" className="h-8 min-w-0 flex-1 text-xs sm:w-72">
                <SystemSelectLabel
                  systemId={selectedSystem}
                  label={`${selectedSystemName}${selectedSystem === 'ps2' ? ' · Beta' : ''}`}
                  iconClassName="h-7 w-7"
                />
              </SelectTrigger>
              <SelectContent>
                {alphabetizedSystems.map((system) => (
                  <SelectItem key={system.id} value={system.id}>
                    <SystemSelectLabel
                      systemId={system.id}
                      label={`${system.name}${system.releaseStatus === 'beta' ? ' · Beta' : ''}`}
                      iconClassName="h-7 w-7"
                    />
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="flex w-full flex-wrap items-center gap-1.5 sm:ml-auto sm:w-auto sm:justify-end">
            {scraping && jobId ? (
              <Button variant="outline" size="sm" className="h-8" onClick={stopScan}><X className="mr-1 h-3.5 w-3.5" />Stop</Button>
            ) : (results.length > 0 || logs.length > 0) && !scraping ? (
              <Button variant="outline" size="sm" className="h-8" onClick={clearResults}><X className="mr-1 h-3.5 w-3.5" />Clear</Button>
            ) : null}
            <Button onClick={() => scrapePlatforms()} disabled={scraping || !hasCredentials} size="sm" className="h-8">
              {scraping ? <LoaderCircle className="mr-1.5 h-3.5 w-3.5 animate-spin" /> : <Download className="mr-1.5 h-3.5 w-3.5" />}
              {scraping ? 'Downloading...' : 'Download selected'}
            </Button>
            <Button onClick={() => scrapePlatforms([])} disabled={scraping || !hasCredentials} variant="outline" size="sm" className="h-8">Download all systems</Button>
          </div>
        </div>
        {!hasCredentials ? <p className="border-t border-border/70 px-3 py-2 text-[10px] text-destructive">Configure ScreenScraper in Settings before downloading platform media.</p> : null}
      </section>

      {(scraping || progress > 0) && (
        <div className="space-y-2 rounded-lg border border-border bg-muted/20 p-3">
          <div className="flex items-center justify-between gap-3 text-xs">
            <span className="font-medium">Download progress</span>
            <div className="flex items-center gap-3 text-muted-foreground">
              {total > 0 && <span className="tabular-nums">{completed}/{total} systems</span>}
              <span className="tabular-nums">{progress}%</span>
            </div>
          </div>
          <Progress className="h-1.5" value={progress} />
          <p className="break-all text-[10px] text-muted-foreground">{currentItem || 'Preparing platform media...'}</p>
        </div>
      )}

      <PlatformMediaLibrary key={`${selectedSystem}:${libraryVersion}`} systemId={selectedSystem} systemName={selectedSystemName} onEditLayout={onEditLayout} />

      {results.length > 0 && showResults && (
        <div className="rounded-lg border border-border overflow-hidden">
          <div className="border-b border-border px-4 py-2 bg-muted/30 flex items-center justify-between">
            <h4 className="text-sm font-medium">Platform Results ({results.length})</h4>
            <Button variant="ghost" size="sm" className="h-6 w-6 p-0" onClick={() => setShowResults(false)}>
              <X className="w-3.5 h-3.5" />
            </Button>
          </div>
          <div className="max-h-[300px] overflow-y-auto">
            <table className="w-full text-xs">
              <thead className="sticky top-0 bg-muted/80 backdrop-blur-sm">
                <tr className="border-b border-border">
                  <th className="text-left px-3 py-1.5 font-medium text-muted-foreground">System</th>
                  <th className="text-center w-16 py-1.5 font-medium text-muted-foreground">Logo</th>
                  <th className="text-center w-16 py-1.5 font-medium text-muted-foreground">Picture</th>
                  <th className="text-center w-16 py-1.5 font-medium text-muted-foreground">Video</th>
                  <th className="text-center w-16 py-1.5 font-medium text-muted-foreground">BG</th>
                </tr>
              </thead>
              <tbody>
                {results.map((r, i) => (
                  <tr key={i} className="border-b border-border/30 hover:bg-muted/20">
                    <td className="px-3 py-1.5 font-mono text-muted-foreground">{r.systemId}</td>
                    <td className="text-center w-16 py-1.5">{statusIcon(r.logo)}</td>
                    <td className="text-center w-16 py-1.5">{statusIcon(r.picture)}</td>
                    <td className="text-center w-16 py-1.5">{statusIcon(r.video)}</td>
                    <td className="text-center w-16 py-1.5">{statusIcon(r.background || 'skip')}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Unmapped systems section */}
      {unmappedResults.length > 0 && !scraping && (
        <div className="rounded-lg border border-yellow-500/30 bg-yellow-500/5 overflow-hidden">
          <div className="border-b border-yellow-500/20 px-4 py-2 bg-yellow-500/10 flex items-center justify-between">
            <h4 className="text-sm font-medium flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-yellow-500" />
              Unmapped Systems ({unmappedResults.length})
            </h4>
            <Button
              variant="outline"
              size="sm"
              disabled={scraping || !hasCredentials || Object.keys(mappingSelections).length === 0}
              onClick={() => {
                const mapped = unmappedResults.filter(r => mappingSelections[r.systemId]);
                if (mapped.length > 0) {
                  scrapePlatforms(mapped.map((result) => result.systemId));
                }
              }}
            >
              <Download className="w-3.5 h-3.5 mr-1" />
              Re-scrape mapped
            </Button>
          </div>
          <div className="p-4 space-y-3">
            <p className="text-xs text-muted-foreground">
              These systems couldn't be matched to ScreenScraper platforms automatically. Select the correct platform to enable media downloads.
            </p>
            {unmappedResults.map(r => (
              <div key={r.systemId} className="flex items-center gap-3 flex-wrap">
                <span className="text-sm font-mono min-w-[100px]">{r.systemId}</span>
                <Select
                  value={mappingSelections[r.systemId] || ''}
                  onValueChange={(val) => setMappingSelections(prev => ({ ...prev, [r.systemId]: val }))}
                >
                  <SelectTrigger className="h-8 w-[250px] text-xs">
                    <SelectValue placeholder="Select ScreenScraper platform…" />
                  </SelectTrigger>
                  <SelectContent className="max-h-[300px]">
                    {ssSystems.map(ss => (
                      <SelectItem key={ss.id} value={String(ss.id)} className="text-xs">
                        {ss.name} ({ss.id})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <Button
                  variant="outline"
                  size="sm"
                  className="h-8"
                  disabled={!mappingSelections[r.systemId] || savingMapping === r.systemId}
                  onClick={async () => {
                    setSavingMapping(r.systemId);
                    try {
                      const res = await fetch(`${API_BASE}/api/admin/screenscraper-system-map`, {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ systemId: r.systemId, screenScraperId: mappingSelections[r.systemId] }),
                      });
                      if (!res.ok) throw new Error('Failed');
                      toast({ title: 'Mapping saved', description: `${r.systemId} → ScreenScraper ID ${mappingSelections[r.systemId]}` });
                    } catch {
                      toast({ title: 'Failed to save mapping', variant: 'destructive' });
                    } finally {
                      setSavingMapping(null);
                    }
                  }}
                >
                  <Link2 className="w-3 h-3 mr-1" />
                  {savingMapping === r.systemId ? 'Saving…' : 'Save'}
                </Button>
              </div>
            ))}
          </div>
        </div>
      )}

      {(scraping || logs.length > 0) && showLog && (
        <div className="rounded-lg border border-border overflow-hidden">
          <div className="border-b border-border px-4 py-3 flex items-center justify-between gap-3">
            <div>
              <h4 className="text-sm font-medium">Platform Scrape Log</h4>
              <p className="text-xs text-muted-foreground">Live output for platform media downloads.</p>
            </div>
            <div className="flex items-center gap-2">
              <span className="text-xs text-muted-foreground tabular-nums">{logs.length} entries</span>
              <Button variant="ghost" size="sm" className="h-6 w-6 p-0" onClick={() => setShowLog(false)}>
                <X className="w-3.5 h-3.5" />
              </Button>
            </div>
          </div>
          <div ref={logRef} className="px-4 py-3 max-h-[220px] overflow-y-auto font-mono text-xs space-y-0.5 select-text">
            {logs.map((log, i) => (
              <div key={`${log.timestamp}-${i}`} className={`${log.level === 'error' ? 'text-destructive' : log.level === 'warn' ? 'text-yellow-500' : 'text-muted-foreground'}`}>
                [{new Date(log.timestamp).toLocaleTimeString()}] {log.message}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
