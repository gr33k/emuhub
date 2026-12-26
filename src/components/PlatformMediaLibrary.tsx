import { useCallback, useEffect, useRef, useState } from 'react';
import { Check, CircleDot, Film, Image, LoaderCircle, Play, RefreshCw, Upload } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { toast } from '@/hooks/use-toast';
import { publishThemeMediaRevision, THEME_MEDIA_VERSION_KEY, withCacheBust } from '@/config/api';

const API_BASE = import.meta.env.VITE_API_BASE || '';
const MAX_UPLOAD_BYTES = 14 * 1024 * 1024;

type AssetType = 'backgrounds' | 'logos' | 'corners' | 'videos';

interface AssetInfo {
  active: string;
  bundled: boolean;
  scraped: boolean;
  uploadedFiles?: Array<{ filename: string; url: string; label?: string | null }>;
  bundledUrl: string | null;
  scrapedUrl: string | null;
}

type AssetMap = Record<AssetType, AssetInfo>;

const ASSETS: Array<{
  type: AssetType;
  label: string;
  description: string;
  accept: string;
  format: string;
  icon: typeof Image;
}> = [
  { type: 'backgrounds', label: 'Background', description: 'The scene behind the system wheel.', accept: 'image/png,image/jpeg,image/webp', format: 'PNG, JPG or WebP', icon: Image },
  { type: 'logos', label: 'Wheel logo', description: 'The platform mark in the system wheel.', accept: 'image/png', format: 'Transparent PNG', icon: CircleDot },
  { type: 'corners', label: 'Platform picture', description: 'Optional corner artwork beside the wheel.', accept: 'image/png,image/jpeg,image/webp', format: 'PNG, JPG or WebP', icon: Image },
  { type: 'videos', label: 'System video', description: 'A looping video for the frontend.', accept: 'video/mp4', format: 'MP4', icon: Film },
];

function activeUrl(info: AssetInfo): string | null {
  if (info.active === 'bundled') return info.bundledUrl;
  if (info.active === 'scraped') return info.scrapedUrl;
  if (info.active.startsWith('uploaded:')) {
    return info.uploadedFiles?.find(file => `uploaded:${file.filename}` === info.active)?.url || null;
  }
  return null;
}

function sourceLabel(source: string): string {
  if (source === 'bundled') return 'Original';
  if (source === 'scraped') return 'Downloaded';
  if (source.startsWith('uploaded:')) return 'Your upload';
  return 'Not set';
}

async function readDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('Could not read that file.'));
    reader.readAsDataURL(file);
  });
}

export default function PlatformMediaLibrary({ systemId, systemName, onEditLayout }: {
  systemId: string;
  systemName: string;
  onEditLayout?: () => void;
}) {
  const [assets, setAssets] = useState<AssetMap | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busyType, setBusyType] = useState<AssetType | null>(null);
  const [videoOpen, setVideoOpen] = useState(false);
  const [revision, setRevision] = useState(() => {
    try { return localStorage.getItem(THEME_MEDIA_VERSION_KEY) || ''; } catch { return ''; }
  });
  const inputs = useRef<Partial<Record<AssetType, HTMLInputElement | null>>>({});

  const loadAssets = useCallback(async (signal?: AbortSignal) => {
    const response = await fetch(`${API_BASE}/api/admin/theme/assets/${encodeURIComponent(systemId)}`, { signal });
    if (!response.ok) throw new Error(`Media inventory returned ${response.status}.`);
    const next = await response.json();
    if (!signal?.aborted) setAssets(next);
  }, [systemId]);

  useEffect(() => {
    const controller = new AbortController();
    setAssets(null);
    setLoading(true);
    setError('');
    setVideoOpen(false);
    loadAssets(controller.signal)
      .catch(cause => { if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : 'Could not load platform media.'); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [loadAssets]);

  const refresh = async () => {
    try {
      await loadAssets();
      setError('');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not refresh platform media.');
    }
  };

  const changed = () => {
    const next = publishThemeMediaRevision();
    setRevision(next);
    setVideoOpen(false);
  };

  const upload = async (type: AssetType, file: File) => {
    const allowed = ASSETS.find(asset => asset.type === type)!;
    if (!allowed.accept.split(',').includes(file.type) || !file.size || file.size > MAX_UPLOAD_BYTES) {
      toast({ title: 'File not accepted', description: `Use ${allowed.format}, up to 14 MB.`, variant: 'destructive' });
      return;
    }
    setBusyType(type);
    try {
      const data = await readDataUrl(file);
      const response = await fetch(`${API_BASE}/api/admin/theme/upload/${encodeURIComponent(systemId)}/${type}`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ data }),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok || !result.success) throw new Error(result.error || `Upload returned ${response.status}.`);
      changed();
      await refresh();
      toast({ title: `${allowed.label} uploaded`, description: `Your file is now active for ${systemName}.` });
    } catch (cause) {
      toast({ title: 'Upload failed', description: cause instanceof Error ? cause.message : 'Please try again.', variant: 'destructive' });
    } finally {
      setBusyType(null);
    }
  };

  const chooseSource = async (type: AssetType, source: string) => {
    setBusyType(type);
    try {
      const response = await fetch(`${API_BASE}/api/admin/theme/assets/${encodeURIComponent(systemId)}`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ [type]: source }),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok || result.applied?.[type] !== source) throw new Error(result.error || 'That source is no longer available.');
      changed();
      await refresh();
      toast({ title: `${ASSETS.find(asset => asset.type === type)?.label} updated`, description: `${sourceLabel(source)} is active for ${systemName}.` });
    } catch (cause) {
      toast({ title: 'Could not change source', description: cause instanceof Error ? cause.message : 'Please try again.', variant: 'destructive' });
      await refresh();
    } finally {
      setBusyType(null);
    }
  };

  const readyCount = assets ? ASSETS.filter(asset => assets[asset.type] && activeUrl(assets[asset.type])).length : 0;
  const uploadCount = assets ? ASSETS.reduce((sum, asset) => sum + (assets[asset.type]?.uploadedFiles?.length || 0), 0) : 0;

  return (
    <section className="overflow-hidden rounded-lg border border-border bg-card/60" aria-label={`${systemName} media library`}>
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-border/70 px-4 py-3">
        <div>
          <h3 className="text-sm font-semibold">{systemName} artwork</h3>
          <p className="mt-0.5 text-xs text-muted-foreground">Choose the artwork your players see. Downloaded and original files stay available when you upload your own.</p>
        </div>
        <div className="flex items-center gap-2 text-[11px] text-muted-foreground">
          {assets && <span className="font-mono tabular-nums">{readyCount}/4 active · {uploadCount} upload{uploadCount === 1 ? '' : 's'}</span>}
          <Button type="button" variant="ghost" size="sm" className="h-7 px-2" onClick={() => void refresh()} aria-label="Refresh media library"><RefreshCw className="h-3.5 w-3.5" /></Button>
        </div>
      </header>
      {loading && <p role="status" className="flex items-center gap-2 px-4 py-8 text-xs text-muted-foreground"><LoaderCircle className="h-4 w-4 animate-spin" />Loading this system's media…</p>}
      {error && <p role="alert" className="px-4 py-3 text-xs text-destructive">{error}</p>}
      {!loading && assets && <div className="grid gap-3 p-3 md:grid-cols-2">
        {ASSETS.map(({ type, label, description, accept, format, icon: Icon }) => {
          const info = assets[type];
          if (!info) return null;
          const url = activeUrl(info);
          const uploaded = info.uploadedFiles || [];
          const choices = [
            ...(info.bundled ? [{ value: 'bundled', label: 'Original' }] : []),
            ...(info.scraped ? [{ value: 'scraped', label: 'Downloaded' }] : []),
            ...uploaded.map((file, index) => ({ value: `uploaded:${file.filename}`, label: file.label || `My upload ${index + 1}` })),
            ...(type === 'corners' ? [{ value: 'none', label: 'None' }] : []),
          ];
          return <article key={type} className="min-w-0 overflow-hidden rounded-md border border-border/80 bg-background/50">
            <div className="relative flex aspect-[16/7] items-center justify-center overflow-hidden bg-[radial-gradient(circle_at_top,hsl(var(--muted)/0.8),hsl(var(--background)))]">
              {url && type !== 'videos' && <img src={withCacheBust(url, revision)} alt={`${systemName} ${label.toLowerCase()} preview`} loading="lazy" decoding="async" className={`h-full w-full ${type === 'backgrounds' ? 'object-cover' : 'object-contain p-4'}`} />}
              {url && type === 'videos' && (videoOpen ? <video key={withCacheBust(url, revision)} src={withCacheBust(url, revision)} controls autoPlay muted playsInline preload="metadata" className="h-full w-full object-contain" /> : <Button type="button" variant="outline" size="sm" className="z-10" onClick={() => setVideoOpen(true)}><Play className="mr-1.5 h-3.5 w-3.5" />Play preview</Button>)}
              {!url && <div className="flex flex-col items-center gap-2 px-3 text-center text-muted-foreground"><Icon className="h-7 w-7 opacity-50" /><span className="text-xs">No {label.toLowerCase()} selected</span></div>}
              <span className={`absolute left-2 top-2 rounded border px-2 py-0.5 text-[10px] font-medium backdrop-blur-sm ${url ? 'border-primary/40 bg-background/80 text-primary' : 'border-border bg-background/80 text-muted-foreground'}`}>{sourceLabel(info.active)}</span>
            </div>
            <div className="space-y-2 border-t border-border/70 p-3">
              <div className="flex items-start gap-2">
                <Icon className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
                <div className="min-w-0 flex-1"><h4 className="text-xs font-semibold">{label}</h4><p className="mt-0.5 text-[11px] text-muted-foreground">{description}</p></div>
                {url && <Check className="h-3.5 w-3.5 text-emerald-400" />}
              </div>
              <div className="flex flex-wrap gap-2">
                <Select value={choices.some(choice => choice.value === info.active) ? info.active : undefined} onValueChange={value => void chooseSource(type, value)} disabled={busyType !== null || choices.length === 0}>
                  <SelectTrigger className="h-8 min-w-32 flex-1 text-xs" aria-label={`${label} source`}><SelectValue placeholder="Choose source" /></SelectTrigger>
                  <SelectContent>{choices.map(choice => <SelectItem key={choice.value} value={choice.value}>{choice.label}</SelectItem>)}</SelectContent>
                </Select>
                <input ref={node => { inputs.current[type] = node; }} type="file" accept={accept} className="sr-only" aria-label={`Upload ${label.toLowerCase()} file`} onChange={event => { const file = event.target.files?.[0]; if (file) void upload(type, file); event.target.value = ''; }} />
                <Button type="button" variant="outline" size="sm" className="h-8" disabled={busyType !== null} onClick={() => inputs.current[type]?.click()}>
                  {busyType === type ? <LoaderCircle className="mr-1.5 h-3.5 w-3.5 animate-spin" /> : <Upload className="mr-1.5 h-3.5 w-3.5" />}Upload
                </Button>
              </div>
              <p className="text-[10px] text-muted-foreground">{format} · up to 14 MB. Uploads activate immediately.</p>
            </div>
          </article>;
        })}
      </div>}
      <footer className="flex flex-wrap items-center justify-between gap-2 border-t border-border/70 px-4 py-2 text-[11px] text-muted-foreground">
        <span>Downloads never replace your selected uploads. Video previews load only when played.</span>
        {onEditLayout && <Button type="button" variant="link" size="sm" className="h-6 px-0 text-xs" onClick={onEditLayout}>Fine-tune placement</Button>}
      </footer>
    </section>
  );
}
