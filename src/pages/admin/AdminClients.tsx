import { useEffect, useState } from 'react';
import { Download, ExternalLink, RefreshCw } from 'lucide-react';
import { API_BASE } from '@/config/api';
import { Button } from '@/components/ui/button';

interface ClientAsset {
  name: string;
  url: string;
  size: number;
  sha256: string;
}

interface ClientRelease {
  id: string;
  name: string;
  install: string;
  sourceUrl: string | null;
  repositoryUrl?: string | null;
  visibility?: 'public' | 'private_or_unavailable';
  status: 'available' | 'missing_asset' | 'unavailable' | 'unconfigured' | 'check_failed';
  latestReleaseUrl?: string;
  latestVersion?: string;
  latestPrerelease?: boolean;
  latestChannel?: string;
  version?: string;
  publishedAt?: string;
  releaseUrl?: string;
  asset?: ClientAsset;
  channels?: { beta?: { version: string; asset: ClientAsset } };
}

interface ReleaseCatalog {
  schemaVersion: number;
  checkedAt: string;
  clients: ClientRelease[];
}

const platforms: Record<string, { label: string; detail: string; mark: string; color: string }> = {
  windows: { label: 'Windows', detail: 'Desktop installer', mark: 'windows', color: 'text-sky-400' },
  macos: { label: 'macOS', detail: 'Mac installer', mark: 'apple', color: 'text-slate-200' },
  ios: { label: 'iPhone & iPad', detail: 'iOS package', mark: 'apple', color: 'text-slate-200' },
  android: { label: 'Android', detail: 'Android package', mark: 'android', color: 'text-lime-400' },
  firetv: { label: 'Fire TV', detail: 'Fire OS package', mark: 'firetv', color: 'text-orange-400' },
  webos: { label: 'LG webOS', detail: 'TV package', mark: 'lg', color: 'text-rose-400' },
  ps5: { label: 'PlayStation 5', detail: 'Console package', mark: 'playstation5', color: 'text-slate-100' },
};

function PlatformMark({ id }: { id: string }) {
  const platform = platforms[id];
  if (!platform) return null;
  const url = `/client-platforms/${platform.mark}.svg`;
  return <span aria-hidden="true" className={`block h-7 w-7 shrink-0 bg-current ${platform.color}`} style={{ mask: `url('${url}') center / contain no-repeat`, WebkitMask: `url('${url}') center / contain no-repeat` }} />;
}

function releaseStatus(client: ClientRelease) {
  if (client.status === 'check_failed') return 'Check failed. Try again.';
  if (client.latestPrerelease) return client.latestChannel || 'Preview';
  if (client.status === 'available') return 'Download ready';
  if (client.status === 'missing_asset') return 'Installer pending';
  if (client.visibility === 'private_or_unavailable') return 'Private or unavailable';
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
      <header className="flex flex-wrap items-end justify-between gap-4 border-b border-border pb-5">
        <div>
          <h1 className="text-2xl font-bold tracking-tight md:text-[28px]">Clients</h1>
          <p className="mt-1 text-sm text-muted-foreground">Install EmuHub on your devices. Releases open in the project repositories.</p>
        </div>
        <Button variant="outline" size="sm" onClick={() => setRefreshKey((value) => value + 1)}>
          <RefreshCw className="mr-2 h-4 w-4" />Check releases
        </Button>
      </header>

      {error && <div role="alert" className="rounded-md border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm text-destructive">{error}</div>}
      {!catalog && !error && <p role="status" className="rounded-lg border border-border bg-card px-4 py-12 text-center text-sm text-muted-foreground">Checking client releases...</p>}

      {catalog && (
        <div className="overflow-hidden rounded-lg border border-border bg-card">
          <table aria-label="Client releases" className="block w-full text-left text-sm lg:table">
            <thead className="sr-only border-b border-border bg-muted/20 text-[11px] uppercase tracking-wider text-muted-foreground lg:not-sr-only lg:table-header-group">
              <tr>
                {['Platform', 'Package', 'Latest release', 'Status', 'Links'].map(label => (
                  <th key={label} scope="col" className="px-4 py-3 font-medium last:text-right">{label}</th>
                ))}
              </tr>
            </thead>
            <tbody className="block divide-y divide-border lg:table-row-group">
              {catalog.clients.map(client => {
                const platform = platforms[client.id];
                const ready = client.status === 'available' && client.asset;
                const beta = client.channels?.beta;
                const version = client.latestVersion || client.version;
                const versionUrl = client.latestReleaseUrl || client.releaseUrl;
                const statusColor = client.latestPrerelease ? 'text-amber-400' : ready ? 'text-emerald-400' : 'text-muted-foreground';
                return (
                  <tr key={client.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-2 gap-y-1 px-3 py-3 hover:bg-muted/20 lg:table-row">
                    <th scope="row" className="col-span-2 text-left font-semibold lg:px-4 lg:py-2">
                      <div className="flex items-center gap-3">
                        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-border bg-background/60">
                          <PlatformMark id={client.id} />
                        </span>
                        {client.repositoryUrl ? (
                          <a href={client.repositoryUrl} className="hover:underline" target="_blank" rel="noopener noreferrer">
                            {platform?.label || client.name}
                          </a>
                        ) : platform?.label || client.name}
                      </div>
                    </th>
                    <td className="hidden px-4 py-2 text-xs text-muted-foreground lg:table-cell">{platform?.detail || client.install}</td>
                    <td className="col-start-1 row-start-2 break-words pl-12 text-xs text-muted-foreground lg:px-4 lg:py-2 lg:text-sm">
                      {version && versionUrl ? (
                        <a href={versionUrl} className="inline-flex max-w-full items-center gap-1 text-sky-400 hover:underline" target="_blank" rel="noopener noreferrer">
                          <span className="break-all">{version}</span><ExternalLink className="h-3 w-3 shrink-0" />
                        </a>
                      ) : version || (client.status === 'check_failed' ? 'Unknown' : 'Not published')}
                    </td>
                    <td className={`col-start-1 row-start-3 pl-12 text-xs font-medium lg:px-4 lg:py-2 ${statusColor}`}>{releaseStatus(client)}</td>
                    <td className="col-start-2 row-span-2 row-start-2 lg:px-4 lg:py-2">
                      <div className="flex flex-col items-end justify-end gap-1.5 lg:flex-row lg:flex-wrap lg:items-center">
                        {ready && (
                          <Button asChild size="sm" className="h-8 px-2 text-xs">
                            <a href={ready.url} target="_blank" rel="noopener noreferrer" title={ready.name}>
                              <Download className="mr-1 h-3.5 w-3.5" />{client.latestPrerelease || beta ? 'Download stable' : 'Download'}
                            </a>
                          </Button>
                        )}
                        {beta?.asset?.url && (
                          <Button asChild variant="outline" size="sm" className="h-8 px-2 text-xs">
                            <a href={beta.asset.url} target="_blank" rel="noopener noreferrer" title={beta.asset.name}>
                              <Download className="mr-1 h-3.5 w-3.5" />Download beta
                              {beta.version !== version && <span className="ml-1">{beta.version}</span>}
                            </a>
                          </Button>
                        )}
                        {client.sourceUrl && (
                          <Button asChild variant="outline" size="sm" className="h-8 px-3 text-xs">
                            <a href={client.sourceUrl} target="_blank" rel="noopener noreferrer">Releases <ExternalLink className="ml-1 h-3 w-3" /></a>
                          </Button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      <p className="text-xs text-muted-foreground">Select a platform to open its GitHub project or a version to see the release. Direct downloads appear for verified stable and beta packages. Beta builds are for testing.</p>
    </div>
  );
}
