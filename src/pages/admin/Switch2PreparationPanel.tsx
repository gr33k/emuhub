import { useEffect, useState } from 'react';
import { AlertCircle, Check, RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import PlatformIcon from './AdminPlatformIcon';

const API_BASE = import.meta.env.VITE_API_BASE || '';

interface Package {
  titleId?: string | null;
  title: string;
  sourceFile: string;
  sourceStable: boolean;
  duplicateTitleId?: boolean;
  preparedBase?: { state: string } | null;
  contentReference?: { state: string; adminReady?: boolean } | null;
}

interface PreparationInventory {
  packages: Package[];
  admitted: number;
  converterCapability: { enabled: boolean; reason?: string };
  clientLaunchReady: boolean;
  publicWheelReady: boolean;
}

function packageState(item: Package): { label: string; tone: string; detail: string } {
  if (item.duplicateTitleId) return {
    label: 'Duplicate ID', tone: 'text-red-300', detail: 'Resolve the duplicate package identity before admission.',
  };
  if (item.contentReference?.adminReady) return {
    label: 'Reference verified', tone: 'text-emerald-300', detail: 'Native-client launch still requires its own proof.',
  };
  if (item.preparedBase) return {
    label: 'Base prepared', tone: 'text-amber-300', detail: 'Client launch and update content are not qualified yet.',
  };
  if (!item.sourceStable) return {
    label: 'Source settling', tone: 'text-amber-300', detail: 'Refresh after the package stops changing.',
  };
  return {
    label: 'NUP indexed', tone: 'text-sky-300', detail: 'Package found; direct client launch is not yet verified.',
  };
}

export default function Switch2PreparationPanel() {
  const [refresh, setRefresh] = useState(0);
  const [inventory, setInventory] = useState<PreparationInventory | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError('');
    fetch(`${API_BASE}/api/admin/switch2-preparations`, { cache: 'no-store', signal: controller.signal })
      .then(async response => {
        if (!response.ok) throw new Error(`Inventory returned ${response.status}`);
        return response.json() as Promise<PreparationInventory>;
      })
      .then(data => {
        if (!controller.signal.aborted) setInventory(data);
      })
      .catch(cause => {
        if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : String(cause));
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [refresh]);

  const packages = inventory?.packages || [];
  const uniqueIds = new Set(packages.map(item => item.titleId).filter(Boolean));
  const duplicateCount = packages.filter(item => item.duplicateTitleId).length;

  return (
    <section className="rounded-lg border border-border bg-card/60" aria-label="Switch 2 preparation">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border/70 px-4 py-3">
        <div className="flex items-center gap-3">
          <PlatformIcon systemId="switch2" />
          <div>
            <h3 className="font-semibold">Switch 2 sources</h3>
            <p className="text-xs text-muted-foreground">NUP inventory and native-client qualification</p>
          </div>
        </div>
        <Button size="sm" variant="outline" disabled={loading} onClick={() => setRefresh(value => value + 1)}>
          <RefreshCw className={`mr-2 size-3.5 ${loading ? 'animate-spin' : ''}`} />Refresh inventory
        </Button>
      </div>

      {error ? <p role="alert" className="m-4 rounded border border-destructive/40 bg-destructive/10 p-3 text-xs text-destructive">{error}</p> : null}
      {loading && !inventory ? <p role="status" className="p-4 text-xs text-muted-foreground">Reading saved NUP inventory...</p> : null}
      {inventory ? (
        <>
          <div className="grid gap-2 border-b border-border/70 p-4 text-xs sm:grid-cols-3">
            <div><strong className="block text-lg text-foreground">{uniqueIds.size}</strong><span className="text-muted-foreground">unique title IDs</span></div>
            <div><strong className="block text-lg text-foreground">{inventory.admitted}</strong><span className="text-muted-foreground">verified extracted references</span></div>
            <div><strong className={`block text-lg ${duplicateCount ? 'text-red-300' : 'text-emerald-300'}`}>{duplicateCount}</strong><span className="text-muted-foreground">duplicate identities</span></div>
          </div>
          <div className="flex items-start gap-2 border-b border-border/70 bg-amber-500/[0.07] px-4 py-3 text-xs text-amber-100">
            <AlertCircle className="mt-0.5 size-4 shrink-0" />
            <p>{inventory.converterCapability.enabled
              ? 'Conversion is available, but each prepared source still needs native-client launch proof before publication.'
              : 'No server-side NUP converter is configured. Direct NUP play is being qualified on native clients; indexing a package does not prove it launches.'}</p>
          </div>
          {packages.length === 0 ? <p className="p-4 text-xs text-muted-foreground">No Switch 2 NUP packages were found in the configured library.</p> : (
            <div className="max-h-[26rem] overflow-auto">
              {packages.map(item => {
                const state = packageState(item);
                return <div key={item.sourceFile} className="grid gap-2 border-b border-border/40 px-4 py-3 last:border-b-0 sm:grid-cols-[minmax(0,1fr)_9rem]">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium" title={item.title}>{item.title}</p>
                    <p className="mt-0.5 truncate font-mono text-[10px] text-muted-foreground" title={item.sourceFile}>{item.titleId || 'Unknown title ID'} · {item.sourceFile}</p>
                    <p className="mt-1 text-[11px] text-muted-foreground">{state.detail}</p>
                  </div>
                  <div className={`flex items-start gap-1.5 text-xs font-medium sm:justify-end ${state.tone}`}>
                    {item.contentReference?.adminReady ? <Check className="size-3.5" /> : <AlertCircle className="size-3.5" />}
                    {state.label}
                  </div>
                </div>;
              })}
            </div>
          )}
          <p className="border-t border-border/70 px-4 py-2 text-[11px] text-muted-foreground">
            {inventory.clientLaunchReady && inventory.publicWheelReady
              ? 'Native launch and wheel publication qualified.'
              : 'Native launch and wheel publication remain pending; original packages are untouched.'}
          </p>
        </>
      ) : null}
    </section>
  );
}
