import { useEffect, useState } from 'react';
import { Download, ExternalLink, Gamepad2, Monitor, RefreshCw, ShieldCheck, Smartphone, Tv } from 'lucide-react';
import { API_BASE } from '@/config/api';
import { Button } from '@/components/ui/button';

interface ClientRelease {
  id: string;
  name: string;
  install: string;
  sourceUrl: string | null;
  status: 'available' | 'missing_asset' | 'unavailable' | 'unconfigured' | 'check_failed';
  latestVersion?: string;
  latestPrerelease?: boolean;
  latestChannel?: string;
  version?: string;
  publishedAt?: string;
  releaseUrl?: string;
  asset?: { name: string; url: string; size: number; sha256: string };
}

interface ReleaseCatalog {
  schemaVersion: number;
  checkedAt: string;
  clients: ClientRelease[];
}

const clientIcons: Record<string, typeof Monitor> = {
  windows: Monitor,
  macos: Monitor,
  ios: Smartphone,
  android: Smartphone,
  firetv: Tv,
  webos: Tv,
  ps5: Gamepad2,
};

const installLabels: Record<string, string> = {
  installer: 'Desktop installer',
  sideload: 'Signed iOS package',
  package: 'Device package',
  manual: 'Console package',
};

function releaseStatus(client: ClientRelease) {
  if (client.status === 'check_failed') return 'Check failed. Try again.';
  if (client.latestPrerelease) return client.latestChannel + ' · ' + client.latestVersion;
  if (client.status === 'available') return 'Release · Download ready';
  if (client.status === 'missing_asset') return 'Release · Installer pending';
  return 'No public release';
}

export default function AdminClients() {
  const [catalog, setCatalog] = useState<ReleaseCatalog | null>(null);
  const [error, setError] = useState('');
  const [refreshKey, setRefreshKey] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setError('');
    fetch(`${API_BASE}/api/admin/client-releases${refreshKey ? '?refresh=1' : ''}`, {
      credentials: 'same-origin',
      cache: 'no-store',
      signal: controller.signal,
    }).then(async (response) => {
      if (!response.ok) throw new Error(`Client releases could not be loaded (${response.status})`);
      const result = await response.json();
      if (result.schemaVersion !== 1 || !Array.isArray(result.clients)) throw new Error('Invalid client release catalog');
      setCatalog(result);
    }).catch((cause) => {
      if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : 'Client releases could not be loaded');
    });
    return () => controller.abort();
  }, [refreshKey]);

  return (
    <div className="space-y-5 p-4 text-foreground md:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-cyan-400">EmuHub devices</p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight">Client downloads</h1>
          <p className="mt-1 max-w-2xl text-sm text-muted-foreground">Find the latest verified installer for each platform. Your games, saves, and server settings stay on EmuHub.</p>
        </div>
        <Button variant="outline" size="sm" onClick={() => setRefreshKey((value) => value + 1)}>
          <RefreshCw className="mr-2 h-4 w-4" />Check releases
        </Button>
      </div>

      {error && <div role="alert" className="rounded-md border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm text-destructive">{error}</div>}
      {!catalog && !error && <p role="status" className="rounded-md border border-border bg-card px-4 py-8 text-center text-sm text-muted-foreground">Checking official client releases...</p>}

      {catalog && (
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {catalog.clients.map((client) => {
            const Icon = clientIcons[client.id] || Monitor;
            const ready = client.status === 'available' && Boolean(client.asset);
            return (
              <article key={client.id} className="flex min-h-52 flex-col rounded-lg border border-border bg-card p-4">
                <div className="flex items-start gap-3">
                  <div className="rounded-md border border-cyan-400/20 bg-cyan-400/5 p-2 text-cyan-300"><Icon className="h-5 w-5" /></div>
                  <div className="min-w-0 flex-1"><h2 className="text-sm font-semibold">{client.name}</h2><p className="text-xs text-muted-foreground">{installLabels[client.install] || 'Client package'}</p></div>
                </div>
                <div className="mt-4 flex-1">
                  <p className={`text-xs font-medium ${ready ? 'text-emerald-400' : 'text-muted-foreground'}`}>{releaseStatus(client)}</p>
                  {ready && <p className="mt-1 text-xs text-muted-foreground">{client.version} · {client.asset?.name}</p>}
                  {!ready && client.status === 'missing_asset' && <p className="mt-1 text-xs text-muted-foreground">The release exists, but no package passed the platform and checksum checks.</p>}
                </div>
                <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-border/70 pt-3">
                  {ready && client.asset && (
                    <Button asChild size="sm" className="h-8 bg-cyan-600 text-white hover:bg-cyan-500"><a href={client.asset.url} target="_blank" rel="noopener noreferrer"><Download className="mr-1.5 h-3.5 w-3.5" />Download stable</a></Button>
                  )}
                  {client.sourceUrl && <a className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground" href={client.sourceUrl} target="_blank" rel="noopener noreferrer">Releases <ExternalLink className="h-3 w-3" /></a>}
                </div>
              </article>
            );
          })}
        </div>
      )}

      <div className="flex items-start gap-2 rounded-md border border-border bg-muted/10 px-4 py-3 text-xs text-muted-foreground">
        <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-cyan-400" />
        <p>Private repositories require GitHub access. Preview builds open on GitHub. Downloads here require a stable release with a matching installer and SHA-256 digest.</p>
      </div>
    </div>
  );
}
