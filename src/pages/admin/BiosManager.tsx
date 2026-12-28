import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Copy,
  ExternalLink,
  Loader2,
  RefreshCw,
  Search,
  ShieldCheck,
  Upload,
  XCircle,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { toast } from '@/hooks/use-toast';
import { getAllSystems } from '@/config/systems';
import PlatformIcon from '@/components/PlatformIcon';
import { cn } from '@/lib/utils';

const API_BASE = import.meta.env.VITE_API_BASE || '';

interface BiosEntry {
  filename: string;
  description: string;
  md5: string;
  required: boolean;
  present: boolean;
  valid: boolean | null;
  actualMd5: string | null;
  clientOnly?: boolean;
  version?: string | null;
  versions?: string[];
}

interface FirmwareChecksums {
  currentMd5: string;
  expectedMd5: string | null;
  matchesExpected: boolean | null;
}

interface UploadResult {
  success?: boolean;
  error?: string;
  actualMd5?: string;
  expectedMd5?: string | null;
  valid?: boolean | null;
  version?: string | null;
  preferredVersion?: string | null;
}

interface UploadTarget {
  systemId: string;
  filename: string;
}

function toBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || '');
      resolve(result.includes(',') ? result.split(',')[1] : result);
    };
    reader.onerror = () => reject(new Error('Failed to read file'));
    reader.readAsDataURL(file);
  });
}

function fallbackCopy(value: string) {
  const textarea = document.createElement('textarea');
  textarea.value = value;
  textarea.style.position = 'fixed';
  textarea.style.opacity = '0';
  document.body.appendChild(textarea);
  textarea.select();
  try {
    document.execCommand('copy');
    toast({ title: 'Copied', description: 'Checksum copied to clipboard.' });
  } catch {
    toast({ title: 'Copy failed', description: 'Please copy the checksum manually.', variant: 'destructive' });
  }
  document.body.removeChild(textarea);
}

function CopyChecksum({ value }: { value: string | null }) {
  if (!value) return <span className="text-muted-foreground/60">Not available</span>;

  const handleCopy = () => {
    if (!navigator.clipboard?.writeText) {
      fallbackCopy(value);
      return;
    }
    navigator.clipboard.writeText(value)
      .then(() => toast({ title: 'Copied', description: 'Checksum copied to clipboard.' }))
      .catch(() => fallbackCopy(value));
  };

  return (
    <span className="group flex min-w-0 items-center gap-1.5">
      <code className="truncate text-[10px] text-foreground/80" title={value}>{value}</code>
      <button
        type="button"
        onClick={handleCopy}
        className="shrink-0 rounded p-0.5 text-muted-foreground opacity-70 transition-opacity hover:bg-muted hover:opacity-100"
        title="Copy checksum"
      >
        <Copy className="size-3" />
      </button>
    </span>
  );
}

function getEntryStatus(entry: BiosEntry) {
  if (!entry.present) {
    return entry.required
      ? { label: 'Missing', tone: 'danger' as const }
      : { label: 'Not installed', tone: 'muted' as const };
  }
  if (entry.valid === false) return { label: 'Mismatch', tone: 'danger' as const };
  if (entry.md5) return { label: 'Verified', tone: 'safe' as const };
  return { label: 'Present', tone: 'safe' as const };
}

interface FirmwareDevice { id: string; name: string; allowed: boolean }

function Ps5FirmwareAccess() {
  const [devices, setDevices] = useState<FirmwareDevice[]>([]);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState('');
  const endpoint = API_BASE + '/api/admin/switch-firmware/ps5';

  const refresh = async (signal?: AbortSignal) => {
    setBusy(true);
    setError('');
    try {
      const response = await fetch(endpoint, { cache: 'no-store', signal });
      const data = await response.json();
      if (!response.ok || !Array.isArray(data.devices)) throw new Error();
      if (!signal?.aborted) setDevices(data.devices);
    } catch {
      if (!signal?.aborted) setError('Could not load paired consoles. Try refreshing.');
    } finally {
      if (!signal?.aborted) setBusy(false);
    }
  };

  useEffect(() => {
    const controller = new AbortController();
    void refresh(controller.signal);
    return () => controller.abort();
  }, []);

  const changeAccess = async ({ id, allowed }: FirmwareDevice) => {
    setBusy(true);
    setError('');
    try {
      const response = await fetch(endpoint + '/' + encodeURIComponent(id), {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ allowed: !allowed }),
      });
      if (!response.ok || (await response.json()).allowed !== !allowed) throw new Error();
      await refresh();
    } catch {
      setError('Could not confirm firmware access. Refresh before trying again.');
      setBusy(false);
    }
  };

  return (
    <section className="mt-2 border-t border-border/60 pt-2 text-foreground" aria-label="PS5 firmware access">
      <div className="flex items-center justify-between">
        <span className="font-medium">PS5 firmware access</span>
        <button type="button" className="text-primary underline" disabled={busy} onClick={() => void refresh()}>Refresh consoles</button>
      </div>
      <p className="mt-1 text-muted-foreground">
        Automatic setup covers firmware only, not personal key files. Admin shows what’s on the server, not whether the PS5 is ready.{' '}
        <a href="https://github.com/gr33k/emuhub/wiki/PS5-Switch-Firmware" target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-primary underline underline-offset-2">
          PS5 Switch firmware setup <ExternalLink aria-hidden="true" className="size-3" />
        </a>
      </p>
      <p className="mt-1 text-muted-foreground">Allow downloads over LAN HTTPS for the consoles you select. Unchecking a console leaves installed files in place.</p>
      {error ? <p role="alert" className="text-red-300">{error}</p> : null}
      {!busy && !error && !devices.length ? <p className="mt-1">Pair a PS5 with EmuHub to see it here.</p> : null}
      {devices.map(device => (
        <label key={device.id} className="mt-1 flex items-center gap-2 break-all">
          <input type="checkbox" checked={device.allowed} disabled={busy || !!error} onChange={() => void changeAccess(device)} />
          {device.name} ({device.id.slice(-8)})
        </label>
      ))}
    </section>
  );
}

export default function BiosManager() {
  const systems = useMemo(() => getAllSystems(), []);
  // null means no inventory yet. Xbox 360 has no BIOS files, so it would otherwise win the initial selection.
  const [biosStatus, setBiosStatus] = useState<Record<string, BiosEntry[]> | null>(null);
  const [selectedSystem, setSelectedSystem] = useState('');
  const [searchText, setSearchText] = useState('');
  const [attentionOnly, setAttentionOnly] = useState(false);
  const [expandedEntryKey, setExpandedEntryKey] = useState('');
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [uploadingKey, setUploadingKey] = useState('');
  const [firmwareChecksums, setFirmwareChecksums] = useState<Record<string, FirmwareChecksums>>({});
  const [firmwareChecksumLoading, setFirmwareChecksumLoading] = useState('');
  const [firmwareChecksumError, setFirmwareChecksumError] = useState<Record<string, string>>({});
  const inputRef = useRef<HTMLInputElement>(null);
  const uploadTargetRef = useRef<UploadTarget | null>(null);

  const systemInventory = useMemo(() => biosStatus === null ? [] : systems
    .filter((system) => (biosStatus[system.id] || []).length > 0 || system.id === 'xbox360')
    .map((system) => {
      const entries = biosStatus[system.id] || [];
      const ready = entries.filter((entry) => entry.present && entry.valid !== false).length;
      const missingRequired = entries.filter((entry) => entry.required && !entry.present).length;
      const mismatched = entries.filter((entry) => entry.present && entry.valid === false).length;
      return {
        system,
        entries,
        ready,
        missingRequired,
        mismatched,
        attention: missingRequired + mismatched,
      };
    })
    .sort((left, right) => left.system.name.localeCompare(right.system.name)), [biosStatus, systems]);

  const inventorySummary = useMemo(() => {
    const entries = Object.values(biosStatus ?? {}).flat();
    const required = entries.filter((entry) => entry.required);
    const optional = entries.filter((entry) => !entry.required);
    const ready = entries.filter((entry) => entry.present && entry.valid !== false).length;
    const missingRequired = required.filter((entry) => !entry.present).length;
    const mismatched = entries.filter((entry) => entry.present && entry.valid === false).length;
    return {
      files: entries.length,
      ready,
      required: required.length,
      requiredReady: required.filter((entry) => entry.present && entry.valid !== false).length,
      optional: optional.length,
      optionalPresent: optional.filter((entry) => entry.present && entry.valid !== false).length,
      attention: missingRequired + mismatched,
    };
  }, [biosStatus]);

  const selectedInventory = useMemo(
    () => systemInventory.find((item) => item.system.id === selectedSystem) || null,
    [selectedSystem, systemInventory],
  );
  const switchFirmware = selectedInventory?.system.id === 'switch'
    ? selectedInventory.entries.find((entry) => entry.filename === 'switch-firmware.zip')
    : null;

  const loadFirmwareChecksums = async (version: string) => {
    setFirmwareChecksumLoading(version);
    setFirmwareChecksumError((current) => ({ ...current, [version]: '' }));
    try {
      const response = await fetch(`${API_BASE}/api/admin/switch-firmware/versions/${encodeURIComponent(version)}/checksums`, { cache: 'no-store' });
      const data = await response.json();
      if (!response.ok) throw new Error(data?.error || `Server returned ${response.status}`);
      setFirmwareChecksums((current) => ({ ...current, [version]: data }));
    } catch (error) {
      setFirmwareChecksumError((current) => ({ ...current, [version]: error instanceof Error ? error.message : 'Checksum unavailable' }));
    } finally {
      setFirmwareChecksumLoading('');
    }
  };

  const filteredInventory = useMemo(() => {
    const query = searchText.trim().toLowerCase();
    return systemInventory.filter((item) => {
      if (attentionOnly && item.attention === 0) return false;
      if (!query) return true;
      return item.system.name.toLowerCase().includes(query)
        || item.system.id.toLowerCase().includes(query)
        || item.entries.some((entry) => `${entry.filename} ${entry.description}`.toLowerCase().includes(query));
    });
  }, [attentionOnly, searchText, systemInventory]);

  const attentionSystems = useMemo(
    () => systemInventory.filter((item) => item.attention > 0).length,
    [systemInventory],
  );

  useEffect(() => {
    if (selectedInventory || systemInventory.length === 0) return;
    setSelectedSystem(systemInventory.find((item) => item.attention > 0)?.system.id || systemInventory[0].system.id);
  }, [selectedInventory, systemInventory]);

  const fetchBiosStatus = useCallback(async () => {
    setLoading(true);
    setLoadError('');
    try {
      const response = await fetch(`${API_BASE}/api/admin/bios-status`, { cache: 'no-store' });
      const data = await response.json();
      if (!response.ok) throw new Error(data?.error || `Server returned ${response.status}`);
      setBiosStatus(data.bios || {});
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unknown error';
      setLoadError(message);
      toast({ title: 'Failed to load BIOS status', description: message, variant: 'destructive' });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void fetchBiosStatus(); }, [fetchBiosStatus]);

  const requestUpload = (systemId: string, filename: string) => {
    uploadTargetRef.current = { systemId, filename };
    if (inputRef.current) inputRef.current.value = '';
    inputRef.current?.click();
  };

  const handleUpload = useCallback(async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    const target = uploadTargetRef.current;
    uploadTargetRef.current = null;
    if (!file || !target) return;

    const targetKey = `${target.systemId}:${target.filename}`;
    setUploadingKey(targetKey);
    try {
      const isPs3Firmware = target.systemId === 'ps3' && target.filename === 'PS3UPDAT.PUP';
      const isVitaFirmware = target.systemId === 'vita' && target.filename === 'PSVUPDAT.PUP';
      const isSwitchKey = target.systemId === 'switch' && ['prod.keys', 'title.keys'].includes(target.filename);
      const isSwitchFirmware = target.systemId === 'switch' && target.filename === 'switch-firmware.zip';
      const switchFirmwareVersion = isSwitchFirmware
        ? file.name.match(/(?:^|[^0-9])(\d{1,4}\.\d{1,4}\.\d{1,4})(?=\.zip$)/i)?.[1] || null
        : null;
      if ((isPs3Firmware || isVitaFirmware) && (file.name.toUpperCase() !== target.filename
        || file.size < 64 * 1024 * 1024 || file.size > 512 * 1024 * 1024)) {
        throw new Error(`Select a ${target.filename} file between 64 and 512 MiB.`);
      }
      if (isSwitchKey && (file.name.toLowerCase() !== target.filename || file.size < 32 || file.size > 128 * 1024)) {
        throw new Error(`Select a ${target.filename} file up to 128 KiB.`);
      }
      if (isSwitchFirmware && (!file.name.toLowerCase().endsWith('.zip')
        || file.size < 1024 * 1024 || file.size > 1024 * 1024 * 1024)) {
        throw new Error('Select a Switch firmware ZIP between 1 MiB and 1 GiB.');
      }
      const response = isSwitchKey
        ? await fetch(`${API_BASE}/api/admin/switch-keys/${target.filename}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/octet-stream' },
          body: file,
        })
        : isSwitchFirmware
          ? await fetch(`${API_BASE}/api/admin/switch-firmware`, {
            method: 'PUT',
            headers: {
              'Content-Type': 'application/octet-stream',
              ...(switchFirmwareVersion ? { 'X-EmuHub-Firmware-Version': switchFirmwareVersion } : {}),
            },
            body: file,
          })
        : isPs3Firmware || isVitaFirmware
        ? await fetch(`${API_BASE}/api/admin/${isPs3Firmware ? 'ps3' : 'vita'}-firmware`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/octet-stream' },
          body: file,
        })
        : await fetch(`${API_BASE}/api/admin/bios-upload`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            systemId: target.systemId,
            filename: target.filename,
            contentBase64: await toBase64(file),
          }),
        });
      const data: UploadResult = await response.json();
      if (!response.ok) throw new Error(data.error || `Server returned ${response.status}`);
      toast({
        title: `${target.filename} uploaded`,
        description: isSwitchFirmware
          ? `Stored privately${data.version ? ` as version ${data.version}` : ''}; preferred version: ${data.preferredVersion || 'legacy'}.`
          : isSwitchKey ? 'Stored privately for native Switch clients.'
          : isPs3Firmware || isVitaFirmware ? `Stored privately for native ${isPs3Firmware ? 'PS3' : 'Vita'} clients.`
          : data.expectedMd5 ? 'Checksum verified.' : 'File saved successfully.',
      });
      await fetchBiosStatus();
    } catch (error) {
      toast({ title: 'BIOS upload failed', description: error instanceof Error ? error.message : 'Unknown error', variant: 'destructive' });
    } finally {
      setUploadingKey('');
      if (inputRef.current) inputRef.current.value = '';
    }
  }, [fetchBiosStatus]);

  const hasInventory = systemInventory.length > 0;
  const initialLoading = loading && !hasInventory;
  const coverage = inventorySummary.files > 0
    ? Math.round((inventorySummary.ready / inventorySummary.files) * 100)
    : 0;

  return (
    <div className="flex w-full max-w-none flex-col gap-4 pb-6">
      <div className="flex flex-col gap-3 border-b border-border/70 pb-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0">
          <h1 className="text-2xl font-semibold tracking-tight">BIOS</h1>
          <p className="mt-0.5 text-sm text-muted-foreground">Manage firmware files and verify system readiness.</p>
        </div>
        <Button type="button" variant="outline" size="sm" onClick={() => void fetchBiosStatus()} disabled={loading || !!uploadingKey}>
          {loading ? <Loader2 className="animate-spin" /> : <RefreshCw />}
          {loading ? 'Checking' : 'Refresh'}
        </Button>
      </div>

      <div className="grid grid-cols-2 overflow-hidden rounded-lg border border-border/70 bg-card/55 lg:grid-cols-5">
        <MetricCell
          label="Ready"
          value={initialLoading ? '--' : `${inventorySummary.ready}/${inventorySummary.files}`}
          detail={initialLoading ? 'checking files' : `${coverage}% coverage`}
          tone={inventorySummary.attention ? 'warning' : 'safe'}
        />
        <MetricCell
          label="Systems"
          value={initialLoading ? '--' : systemInventory.length}
          detail="firmware profiles"
          className="border-r-0 lg:border-r"
        />
        <MetricCell
          label="Required"
          value={initialLoading ? '--' : `${inventorySummary.requiredReady}/${inventorySummary.required}`}
          detail="files ready"
          tone={inventorySummary.requiredReady === inventorySummary.required ? 'safe' : 'danger'}
        />
        <MetricCell
          label="Optional"
          value={initialLoading ? '--' : `${inventorySummary.optionalPresent}/${inventorySummary.optional}`}
          detail="files installed"
          className="border-r-0 lg:border-r"
        />
        <MetricCell
          label="Attention"
          value={initialLoading ? '--' : inventorySummary.attention}
          detail="missing or mismatched"
          tone={inventorySummary.attention ? 'danger' : 'safe'}
          className="col-span-2 border-b-0 border-r-0 lg:col-span-1"
        />
      </div>

      <section className="grid overflow-hidden rounded-lg border border-border/70 bg-card/55 lg:h-[calc(100dvh-15rem)] lg:min-h-[30rem] lg:grid-cols-[17rem_minmax(0,1fr)]">
        <aside className="flex min-h-0 flex-col border-b border-border/70 lg:border-b-0 lg:border-r">
          <div className="flex h-11 items-center justify-between border-b border-border/60 px-3">
            <span className="text-xs font-semibold">Systems</span>
            <span className="text-[10px] tabular-nums text-muted-foreground">{systemInventory.length} profiles</span>
          </div>
          <div className="flex gap-2 border-b border-border/60 p-2.5">
            <div className="relative min-w-0 flex-1">
              <Search className="absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={searchText}
                onChange={(event) => setSearchText(event.target.value)}
                placeholder="Search systems or files"
                className="h-8 pl-8 text-xs"
              />
            </div>
            <Button
              type="button"
              variant={attentionOnly ? 'secondary' : 'outline'}
              size="sm"
              className={cn('h-8 shrink-0 px-2 text-xs', attentionOnly && 'text-amber-200')}
              onClick={() => setAttentionOnly((current) => !current)}
              aria-pressed={attentionOnly}
              aria-label={`${attentionSystems} systems need attention`}
              title="Show systems that need attention"
            >
              <AlertTriangle className="size-3.5" />
              {attentionSystems}
            </Button>
          </div>

          <div className="max-h-72 min-h-0 overflow-y-auto lg:max-h-none lg:flex-1">
            {initialLoading ? (
              <div className="grid h-44 place-items-center text-xs text-muted-foreground">
                <span><Loader2 className="mr-2 inline size-4 animate-spin" />Checking BIOS files...</span>
              </div>
            ) : filteredInventory.length === 0 ? (
              <div className="grid h-32 place-items-center px-4 text-center text-xs text-muted-foreground">
                {attentionOnly ? 'No systems need attention.' : 'No systems match this search.'}
              </div>
            ) : filteredInventory.map((item) => {
              const active = item.system.id === selectedSystem;
              return (
                <button
                  key={item.system.id}
                  type="button"
                  onClick={() => setSelectedSystem(item.system.id)}
                  className={cn(
                    'grid min-h-12 w-full grid-cols-[2rem_minmax(0,1fr)_auto] items-center gap-2 border-l-2 border-b border-border/45 px-2.5 text-left transition-colors hover:bg-muted/45',
                    active ? 'border-l-primary bg-primary/[0.07]' : 'border-l-transparent',
                  )}
                  aria-current={active ? 'true' : undefined}
                >
                  <PlatformIcon systemId={item.system.id} className="size-7 object-contain" />
                  <span className="min-w-0">
                    <span className="block truncate text-xs font-medium">{item.system.name}</span>
                    <span className="block truncate font-mono text-[9px] text-muted-foreground">
                      {item.system.id}{item.system.releaseStatus === 'beta' ? ' · Beta' : ''}
                    </span>
                  </span>
                  <span className="flex items-center gap-1.5">
                    <span className="text-[10px] tabular-nums text-muted-foreground">{item.entries.length ? `${item.ready}/${item.entries.length}` : 'No BIOS'}</span>
                    {item.attention > 0
                      ? <span className="size-1.5 rounded-full bg-red-400" title={`${item.attention} need attention`} />
                      : <CheckCircle2 className="size-3.5 text-emerald-300" />}
                  </span>
                </button>
              );
            })}
          </div>
        </aside>

        <div className="flex min-h-0 min-w-0 flex-col">
          {initialLoading ? (
            <div className="grid min-h-[24rem] flex-1 place-items-center text-sm text-muted-foreground">
              <span><Loader2 className="mr-2 inline size-4 animate-spin" />Verifying registered firmware...</span>
            </div>
          ) : loadError && !hasInventory ? (
            <div className="grid min-h-[24rem] flex-1 place-items-center px-6 text-center">
              <div>
                <XCircle className="mx-auto size-5 text-red-300" />
                <p className="mt-2 text-sm font-medium">BIOS status is unavailable</p>
                <p className="mt-1 text-xs text-muted-foreground">{loadError}</p>
                <Button type="button" variant="outline" size="sm" className="mt-3" onClick={() => void fetchBiosStatus()}>Try again</Button>
              </div>
            </div>
          ) : selectedInventory ? (
            <>
              <div className="flex min-h-14 items-center justify-between gap-3 border-b border-border/60 px-3">
                <div className="flex min-w-0 items-center gap-2.5">
                  <PlatformIcon systemId={selectedInventory.system.id} className="size-8 shrink-0 object-contain" />
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <h2 className="truncate text-sm font-semibold">{selectedInventory.system.name}</h2>
                      {selectedInventory.system.releaseStatus === 'beta' ? (
                        <Badge variant="outline" className="h-5 px-1.5 text-[9px] uppercase tracking-wide">Beta</Badge>
                      ) : null}
                    </div>
                    <p className="font-mono text-[9px] text-muted-foreground">
                      {selectedInventory.entries.length ? `${selectedInventory.entries.filter((entry) => entry.required).length} required · ${selectedInventory.entries.filter((entry) => !entry.required).length} optional` : 'No BIOS or firmware required'}
                    </p>
                  </div>
                </div>
                <span className={cn(
                  'flex shrink-0 items-center gap-1.5 text-xs',
                  selectedInventory.attention > 0 ? 'text-red-300' : 'text-emerald-300',
                )}>
                  {selectedInventory.attention > 0 ? <AlertTriangle className="size-3.5" /> : <ShieldCheck className="size-3.5" />}
                  {selectedInventory.attention > 0 ? `${selectedInventory.attention} need attention` : selectedInventory.system.id === 'switch' ? 'Assets present' : selectedInventory.entries.length ? 'Ready' : 'No BIOS required'}
                </span>
              </div>

              <div className="min-h-0 flex-1 overflow-auto">
                {selectedInventory.system.id === 'switch' ? (
                  <div className="border-b border-border/50 px-3 py-2 text-[11px] text-amber-200">
                    <p className="text-foreground">Name the firmware ZIP after its version, for example <code className="text-primary">22.5.0.zip</code>. EmuHub prefers the highest valid version and keeps older ones.</p>
                    <p className="mt-1 text-muted-foreground">An unversioned ZIP replaces the previous unversioned upload. MD5 is for comparison only.</p>
                    {switchFirmware?.versions?.length ? (
                      <div className="mt-2 rounded border border-border/60 bg-background/40 p-2 text-foreground" aria-label="Stored Switch firmware versions">
                        <p className="mb-1 font-semibold">Stored firmware versions</p>
                        {switchFirmware.versions.map((version) => {
                          const checksums = firmwareChecksums[version];
                          return (
                            <div key={version} className="border-t border-border/40 py-1.5 first:border-t-0">
                              <div className="flex items-center gap-2">
                                <span className="font-mono">{version}</span>
                                {version === switchFirmware.version ? <Badge variant="outline" className="h-5 text-[9px]">Preferred</Badge> : null}
                                <button type="button" className="ml-auto text-primary underline" onClick={() => void loadFirmwareChecksums(version)} disabled={firmwareChecksumLoading === version}>
                                  {firmwareChecksumLoading === version ? 'Checking...' : checksums ? 'Recheck MD5' : 'Show MD5'}
                                </button>
                              </div>
                              {checksums ? (
                                <div className="mt-1 grid gap-1 sm:grid-cols-2">
                                  <span>Current MD5: <CopyChecksum value={checksums.currentMd5} /></span>
                                  <span>Expected MD5: <CopyChecksum value={checksums.expectedMd5} /></span>
                                  <span className="sm:col-span-2">{checksums.matchesExpected === null ? 'No trusted reference recorded for this version.' : checksums.matchesExpected ? 'Matches the recorded reference.' : 'Checksum mismatch. Do not use this package.'}</span>
                                </div>
                              ) : null}
                              {firmwareChecksumError[version] ? <p className="mt-1 text-red-300">{firmwareChecksumError[version]}</p> : null}
                            </div>
                          );
                        })}
                      </div>
                    ) : null}
                    <p className="mt-1">Keys and firmware are not included in public BIOS bundles.</p>
                    <Ps5FirmwareAccess />
                  </div>
                ) : null}
                {selectedInventory.system.id === 'ps3' || selectedInventory.system.id === 'vita' ? (
                  <p className="border-b border-border/50 px-3 py-2 text-[11px] text-muted-foreground">
                    EmuHub currently stores one validated firmware PUP for this system. Uploading another replaces it; package version and compatibility are not verified here. Keep a copy before replacing firmware. Vita system fonts are a separate package.
                  </p>
                ) : null}
                {selectedInventory.entries.length === 0 ? (
                  <p className="px-3 py-4 text-xs text-muted-foreground">Xenia runs Xbox 360 games without console BIOS or firmware files. Nothing needs uploading here.</p>
                ) : null}
                <div className={cn('min-w-[680px]', selectedInventory.entries.length === 0 && 'hidden')}>
                  <div className="sticky top-0 z-10 grid grid-cols-[minmax(280px,1.4fr)_100px_120px_92px] items-center border-b border-border/70 bg-muted/90 px-3 py-2 text-[10px] font-medium uppercase tracking-[0.12em] text-muted-foreground backdrop-blur">
                    <span>BIOS file</span><span>Type</span><span>Status</span><span className="text-right">Action</span>
                  </div>
                  {selectedInventory.entries.map((entry) => {
                    const entryKey = `${selectedInventory.system.id}:${entry.filename}`;
                    const expanded = expandedEntryKey === entryKey;
                    const uploading = uploadingKey === entryKey;
                    const status = getEntryStatus(entry);
                    return (
                      <div key={entry.filename} className="border-b border-border/50 last:border-b-0">
                        <div className="grid min-h-14 grid-cols-[minmax(280px,1.4fr)_100px_120px_92px] items-center px-3 text-xs">
                          <button
                            type="button"
                            className="flex min-w-0 items-center gap-2 pr-4 text-left"
                            onClick={() => setExpandedEntryKey(expanded ? '' : entryKey)}
                            aria-expanded={expanded}
                          >
                            {expanded ? <ChevronDown className="size-3.5 shrink-0 text-muted-foreground" /> : <ChevronRight className="size-3.5 shrink-0 text-muted-foreground" />}
                            <span className="min-w-0">
                              <code className="block truncate font-medium text-foreground" title={entry.filename}>{entry.filename}</code>
                              <span className="block truncate text-[10px] text-muted-foreground" title={entry.description}>{entry.description}</span>
                            </span>
                          </button>
                          <span className={cn('text-[11px]', entry.required ? 'text-foreground' : 'text-muted-foreground')}>
                            {entry.required ? 'Required' : 'Optional'}
                          </span>
                          <span className={cn(
                            'flex items-center gap-1.5 text-[11px]',
                            status.tone === 'safe' && 'text-emerald-300',
                            status.tone === 'danger' && 'text-red-300',
                            status.tone === 'muted' && 'text-muted-foreground',
                          )}>
                            {status.tone === 'safe' && <CheckCircle2 className="size-3.5" />}
                            {status.tone === 'danger' && <AlertTriangle className="size-3.5" />}
                            {status.tone === 'muted' && <span className="ml-0.5 size-2 rounded-full border border-muted-foreground/70" />}
                            {status.label}
                          </span>
                          <div className="text-right">
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              className="h-7 px-2 text-[11px]"
                              onClick={() => requestUpload(selectedInventory.system.id, entry.filename)}
                              disabled={!!uploadingKey || loading}
                            >
                              {uploading ? <Loader2 className="animate-spin" /> : <Upload />}
                              {uploading ? 'Saving' : entry.present ? 'Replace' : 'Upload'}
                            </Button>
                          </div>
                        </div>
                        {expanded ? (
                          <div className="grid gap-3 border-t border-border/40 bg-background/35 px-8 py-2.5 text-[10px] sm:grid-cols-2">
                            <div className="min-w-0">
                              <p className="mb-1 uppercase tracking-[0.12em] text-muted-foreground">Expected MD5</p>
                              <CopyChecksum value={entry.md5 || null} />
                            </div>
                            <div className="min-w-0">
                              <p className="mb-1 uppercase tracking-[0.12em] text-muted-foreground">Current MD5</p>
                              <CopyChecksum value={entry.actualMd5} />
                            </div>
                          </div>
                        ) : null}
                      </div>
                    );
                  })}
                </div>
              </div>
            </>
          ) : (
            <div className="grid min-h-[24rem] flex-1 place-items-center text-sm text-muted-foreground">No BIOS profiles are registered.</div>
          )}
        </div>
      </section>

      <input ref={inputRef} type="file" className="hidden" onChange={handleUpload} />
    </div>
  );
}

function MetricCell({ label, value, detail, tone = 'default', className }: {
  label: string;
  value: string | number;
  detail: string;
  tone?: 'default' | 'safe' | 'warning' | 'danger';
  className?: string;
}) {
  return (
    <div className={cn('min-w-0 border-b border-r border-border/60 px-3 py-2.5 lg:border-b-0', className)}>
      <p className="text-[10px] font-medium uppercase tracking-[0.13em] text-muted-foreground">{label}</p>
      <div className="mt-0.5 flex min-w-0 items-baseline gap-2">
        <span className={cn(
          'truncate text-lg font-semibold tabular-nums tracking-tight',
          tone === 'safe' && 'text-emerald-300',
          tone === 'warning' && 'text-amber-300',
          tone === 'danger' && 'text-red-300',
        )}>{value}</span>
        <span className="truncate text-[10px] text-muted-foreground">{detail}</span>
      </div>
    </div>
  );
}
