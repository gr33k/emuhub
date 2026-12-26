import { useState, useCallback, useEffect, useRef } from 'react';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { LoaderCircle, Check, Image, Film, CircleDot, Upload, Download, Trash2, Globe } from 'lucide-react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter, DialogClose } from '@/components/ui/dialog';
import { toast } from '@/hooks/use-toast';
import { getAllSystems } from '@/config/systems';
import PlatformIcon from '@/components/PlatformIcon';
import ThemePromptGenerator from '@/components/ThemePromptGenerator';
import { publishThemeMediaRevision, THEME_MEDIA_VERSION_KEY, withCacheBust } from '@/config/api';

const API_BASE = import.meta.env.VITE_API_BASE || '';

interface UploadedFile {
  filename: string;
  url: string;
}

interface AssetInfo {
  active: string;
  bundled: boolean;
  scraped: boolean;
  uploaded: boolean;
  uploadedFiles?: UploadedFile[];
  bundledUrl: string | null;
  scrapedUrl: string | null;
  uploadedUrl: string | null;
}

type AssetMap = Record<string, AssetInfo>;

function hasActiveAsset(info?: AssetInfo): boolean {
  if (!info) return false;
  if (info.active === 'bundled') return Boolean(info.bundledUrl);
  if (info.active === 'scraped') return Boolean(info.scrapedUrl);
  if (info.active.startsWith('uploaded:')) {
    return Boolean(info.uploadedFiles?.some((file) => `uploaded:${file.filename}` === info.active && file.url));
  }
  return false;
}

const ASSET_LABELS: Record<string, { label: string; icon: React.ReactNode; accept: string }> = {
  backgrounds: { label: 'Background', icon: <Image className="w-4 h-4" />, accept: 'image/png,image/jpeg,image/webp' },
  logos: { label: 'Wheel Logo', icon: <CircleDot className="w-4 h-4" />, accept: 'image/png' },
  videos: { label: 'Video', icon: <Film className="w-4 h-4" />, accept: 'video/mp4' },
};

const ASSET_DESCRIPTIONS: Record<string, string> = {
  backgrounds: 'Full-screen artwork behind the system wheel.',
  logos: 'Platform logo displayed in the system list.',
  videos: 'Looping platform video used on the frontend.',
};

const systemList = getAllSystems()
  .filter(s => s.id !== 'emulatorjs-cores')
  .sort((a, b) => a.name.localeCompare(b.name));

export default function ThemeEditor({ selectedSystem, onSystemChange }: { selectedSystem: string; onSystemChange: (systemId: string) => void }) {
  const [assets, setAssets] = useState<AssetMap | null>(null);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState<string | null>(null);
  const [uploading, setUploading] = useState<string | null>(null);
  const [cornerArtEnabled, setCornerArtEnabled] = useState<boolean | null>(null);
  const [savingCornerArt, setSavingCornerArt] = useState(false);
  const [deleteConfirm, setDeleteConfirm] = useState<{ type: string; source: string } | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [regionInfo, setRegionInfo] = useState<{ multiRegion: boolean; regions?: Record<string, string>; current?: string } | null>(null);
  const [switchingRegion, setSwitchingRegion] = useState(false);
  const fileInputRefs = useRef<Record<string, HTMLInputElement | null>>({});
  const cacheBustRef = useRef((() => {
    try { return localStorage.getItem(THEME_MEDIA_VERSION_KEY) || ''; } catch { return ''; }
  })());
  const bumpThemeMediaVersion = useCallback(() => {
    const revision = String(Date.now());
    cacheBustRef.current = revision;
    publishThemeMediaRevision(revision);
  }, []);

  const fetchAssets = useCallback(async (sysId: string) => {
    if (!sysId) return;
    setLoading(true);
    try {
      const res = await fetch(`${API_BASE}/api/admin/theme/assets/${sysId}`);
      if (!res.ok) throw new Error(`${res.status}`);
      setAssets(await res.json());
    } catch {
      toast({ title: 'Failed to load assets', variant: 'destructive' });
    } finally {
      setLoading(false);
    }
  }, []);

  const fetchRegionInfo = useCallback(async (sysId: string) => {
    try {
      const res = await fetch(`${API_BASE}/api/admin/theme/region/${sysId}`);
      if (!res.ok) return;
      setRegionInfo(await res.json());
    } catch {
      setRegionInfo(null);
    }
  }, []);

  useEffect(() => {
    fetchAssets(selectedSystem);
    fetchRegionInfo(selectedSystem);
  }, [selectedSystem, fetchAssets, fetchRegionInfo]);

  useEffect(() => {
    fetch(`${API_BASE}/api/admin/theme/corners/status`, { cache: 'no-store' })
      .then((res) => res.ok ? res.json() : Promise.reject(new Error(`${res.status}`)))
      .then((data) => setCornerArtEnabled(data.enabled !== false))
      .catch(() => setCornerArtEnabled(false));
  }, []);

  const handleSourceChange = useCallback(async (type: string, source: string) => {
    setSaving(type);
    try {
      const res = await fetch(`${API_BASE}/api/admin/theme/assets/${selectedSystem}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ [type]: source }),
      });
      if (!res.ok) throw new Error(`${res.status}`);
      setAssets(prev => {
        if (!prev) return prev;
        return { ...prev, [type]: { ...prev[type], active: source } };
      });
      bumpThemeMediaVersion();
      const label = source.startsWith('uploaded:') ? `Uploaded (${source.split(':')[1]})` : source;
      toast({ title: 'Asset updated', description: `${ASSET_LABELS[type]?.label} set to ${label}.` });
    } catch {
      toast({ title: 'Failed to update', variant: 'destructive' });
    } finally {
      setSaving(null);
    }
  }, [selectedSystem, bumpThemeMediaVersion]);

  const handleUpload = useCallback(async (type: string, file: File) => {
    setUploading(type);
    try {
      const reader = new FileReader();
      const base64 = await new Promise<string>((resolve, reject) => {
        reader.onload = () => resolve(reader.result as string);
        reader.onerror = reject;
        reader.readAsDataURL(file);
      });

      const res = await fetch(`${API_BASE}/api/admin/theme/upload/${selectedSystem}/${type}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ data: base64 }),
      });
      if (!res.ok) throw new Error(`${res.status}`);
      toast({ title: 'Uploaded', description: `${ASSET_LABELS[type]?.label} uploaded and activated` });
      bumpThemeMediaVersion();
      await fetchAssets(selectedSystem);
    } catch {
      toast({ title: 'Upload failed', variant: 'destructive' });
    } finally {
      setUploading(null);
    }
  }, [selectedSystem, fetchAssets, bumpThemeMediaVersion]);

  const handleDownload = useCallback((type: string) => {
    window.open(`${API_BASE}/api/admin/theme/download/${selectedSystem}/${type}`, '_blank');
  }, [selectedSystem]);

  const handleDelete = useCallback(async () => {
    if (!deleteConfirm) return;
    setDeleting(true);
    try {
      const res = await fetch(`${API_BASE}/api/admin/theme/assets/${selectedSystem}/${deleteConfirm.type}/${encodeURIComponent(deleteConfirm.source)}`, {
        method: 'DELETE',
      });
      if (!res.ok) throw new Error(`${res.status}`);
      const sourceLabel = deleteConfirm.source.startsWith('uploaded:') ? deleteConfirm.source.split(':')[1] : deleteConfirm.source;
      toast({ title: 'Deleted', description: `${ASSET_LABELS[deleteConfirm.type]?.label} (${sourceLabel}) removed` });
      bumpThemeMediaVersion();
      await fetchAssets(selectedSystem);
    } catch {
      toast({ title: 'Delete failed', variant: 'destructive' });
    } finally {
      setDeleting(false);
      setDeleteConfirm(null);
    }
  }, [deleteConfirm, selectedSystem, fetchAssets, bumpThemeMediaVersion]);

  const handleRegionChange = useCallback(async (region: string) => {
    setSwitchingRegion(true);
    try {
      const res = await fetch(`${API_BASE}/api/admin/theme/region/${selectedSystem}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ region }),
      });
      if (!res.ok) throw new Error(`${res.status}`);
      const data = await res.json();
      setRegionInfo(prev => prev ? { ...prev, current: region } : prev);
      bumpThemeMediaVersion();
      await fetchAssets(selectedSystem);
      toast({ title: 'Region updated', description: `Logo set to ${data.systemName} variant` });
    } catch {
      toast({ title: 'Failed to switch region', variant: 'destructive' });
    } finally {
      setSwitchingRegion(false);
    }
  }, [selectedSystem, fetchAssets, bumpThemeMediaVersion]);

  const handleCornerArtToggle = useCallback(async (enabled: boolean) => {
    setSavingCornerArt(true);
    try {
      const res = await fetch(`${API_BASE}/api/admin/theme/corners/status`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ enabled }),
      });
      if (!res.ok) throw new Error(`${res.status}`);
      setCornerArtEnabled(enabled);
      bumpThemeMediaVersion();
      toast({
        title: enabled ? 'Corner art enabled' : 'Corner art disabled',
        description: enabled ? 'Platform corner artwork can appear on the system wheel.' : 'System-wheel corner artwork is hidden. Game artwork is unchanged.',
      });
    } catch {
      toast({ title: 'Failed to update corner art', variant: 'destructive' });
    } finally {
      setSavingCornerArt(false);
    }
  }, [bumpThemeMediaVersion]);

  const cb = cacheBustRef.current;

  function renderPreview(type: string, url: string | null, label: string) {
    if (!url) return (
      <div className="w-full h-full flex items-center justify-center text-muted-foreground text-xs">
        No asset
      </div>
    );
    if (type === 'videos') {
      return <video src={withCacheBust(url, cb)} className="w-full h-full object-cover" muted autoPlay loop playsInline />;
    }
    return <img src={withCacheBust(url, cb)} alt={label} className="w-full h-full object-contain bg-black/80" loading="lazy" />;
  }

  return (
    <div className="space-y-3">
      <section className="overflow-hidden rounded-lg border border-border bg-card/60">
        <div className="flex flex-col gap-3 px-3 py-2.5 md:flex-row md:items-center md:justify-between">
          <div className="flex min-w-0 flex-col gap-2 sm:flex-row sm:items-center">
            <Select value={selectedSystem} onValueChange={onSystemChange}>
              <SelectTrigger className="h-8 w-full text-xs sm:w-64">
                <SelectValue>
                  <div className="flex items-center gap-2">
                    <PlatformIcon systemId={selectedSystem} className="h-6 w-6" />
                    <span>{systemList.find(s => s.id === selectedSystem)?.name}</span>
                  </div>
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                {systemList.map(s => (
                  <SelectItem key={s.id} value={s.id}>
                    <div className="flex items-center gap-2">
                      <PlatformIcon systemId={s.id} className="h-6 w-6" />
                      <span>{s.name}</span>
                    </div>
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <div className="min-w-0">
              <p className="truncate text-xs font-semibold">{systemList.find(s => s.id === selectedSystem)?.name} artwork</p>
              <p className="mt-0.5 truncate text-[10px] text-muted-foreground">Choose the active source for each frontend asset.</p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <ThemePromptGenerator
              key={`${selectedSystem}:${regionInfo?.current || ''}`}
              systemId={selectedSystem}
              systemName={systemList.find(s => s.id === selectedSystem)?.name || selectedSystem}
              logoRegion={regionInfo?.current}
              availableReferences={{
                backgrounds: hasActiveAsset(assets?.backgrounds),
                logos: hasActiveAsset(assets?.logos),
                videos: hasActiveAsset(assets?.videos),
              }}
              onDownloadReference={handleDownload}
            />
            <span className="flex items-center gap-1.5 text-[10px] text-muted-foreground">
              <span className={`h-1.5 w-1.5 rounded-full ${saving ? 'bg-amber-400' : 'bg-emerald-400'}`} />
              {saving ? 'Saving selection' : 'All selections saved'}
            </span>
          </div>
        </div>

        <div className="flex flex-col justify-between gap-2 border-t border-border/70 px-3 py-2 sm:flex-row sm:items-center">
          <div className="flex items-center gap-2.5">
            <span className={`h-1.5 w-1.5 rounded-full ${cornerArtEnabled ? 'bg-amber-400' : 'bg-emerald-400'}`} />
            <div>
              <p className="text-[11px] font-semibold">Platform corner art is {cornerArtEnabled ? 'enabled' : 'disabled'}</p>
              <p className="mt-0.5 text-[10px] text-muted-foreground">System-wheel corner artwork only. Game artwork is unchanged.</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            {savingCornerArt ? <LoaderCircle className="h-3.5 w-3.5 animate-spin text-muted-foreground" /> : null}
            <Switch
              checked={cornerArtEnabled === true}
              onCheckedChange={handleCornerArtToggle}
              disabled={cornerArtEnabled === null || savingCornerArt}
              aria-label="Show platform corner art"
            />
          </div>
        </div>

        {regionInfo?.multiRegion && regionInfo.regions ? (
          <div className="flex flex-wrap items-center gap-2 border-t border-border/70 px-3 py-2">
            <Globe className="h-3.5 w-3.5 text-muted-foreground" />
            <span className="mr-1 text-[11px] font-medium">Logo region</span>
            {Object.entries(regionInfo.regions).map(([key, label]) => (
              <Button
                key={key}
                variant={regionInfo.current === key ? 'default' : 'outline'}
                size="sm"
                className="h-7 text-[10px]"
                onClick={() => handleRegionChange(key)}
                disabled={switchingRegion || regionInfo.current === key}
              >
                {label} ({key.toUpperCase()})
              </Button>
            ))}
            {switchingRegion ? <LoaderCircle className="h-3.5 w-3.5 animate-spin text-muted-foreground" /> : null}
          </div>
        ) : null}
      </section>

      {loading && (
        <div className="flex items-center gap-2 py-6 text-muted-foreground">
          <LoaderCircle className="w-4 h-4 animate-spin" />
          <span className="text-sm">Loading assets…</span>
        </div>
      )}

      {!loading && assets && (
        <div className="space-y-3">
          {Object.entries(ASSET_LABELS).map(([type, { label, icon, accept }]) => {
            const info = assets[type];
            if (!info) return null;

            const uploadedFiles = info.uploadedFiles || [];

            // Keep source selection visual while limiting each preview to a compact column.
            const sources: Array<{ key: string; label: string; url: string | null; available: boolean; deletable: boolean }> = [];

            if (info.bundled) {
              sources.push({ key: 'bundled', label: 'Original', url: info.bundledUrl, available: true, deletable: false });
            }
            if (info.scraped) {
              sources.push({ key: 'scraped', label: 'Scraped', url: info.scrapedUrl, available: true, deletable: true });
            }
            // Each uploaded file gets its own card
            for (const uf of uploadedFiles) {
              const key = `uploaded:${uf.filename}`;
              // Show a friendly label with upload number
              const idx = uploadedFiles.indexOf(uf) + 1;
              const uploadLabel = uploadedFiles.length === 1 ? 'Uploaded' : `Upload #${idx}`;
              sources.push({ key, label: uploadLabel, url: uf.url, available: true, deletable: true });
            }
            return (
              <section key={type} className="overflow-hidden rounded-lg border border-border bg-card/50">
                <header className="flex min-h-11 items-center gap-2 border-b border-border/70 px-3 py-2">
                  <span className="text-muted-foreground">{icon}</span>
                  <div>
                    <h3 className="text-xs font-semibold">{label}</h3>
                    <p className="mt-0.5 text-[10px] text-muted-foreground">{ASSET_DESCRIPTIONS[type]}</p>
                  </div>
                  <div className="ml-auto flex items-center gap-2">
                    {uploading === type && <LoaderCircle className="w-3.5 h-3.5 animate-spin text-muted-foreground" />}

                    <Button
                      variant="ghost"
                      size="sm"
                      className="h-7 px-2 text-[10px]"
                      onClick={() => handleDownload(type)}
                      title="Download active asset"
                    >
                      <Download className="mr-1 h-3 w-3" /> Download active
                    </Button>

                    <input
                      ref={el => { fileInputRefs.current[type] = el; }}
                      type="file"
                      accept={accept}
                      className="hidden"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (file) handleUpload(type, file);
                        e.target.value = '';
                      }}
                    />
                    <Button
                      variant="outline"
                      size="sm"
                      className="h-7 text-[10px]"
                      onClick={() => fileInputRefs.current[type]?.click()}
                      disabled={!!uploading}
                    >
                      <Upload className="w-3 h-3 mr-1" />
                      Upload
                    </Button>
                  </div>
                </header>

                <RadioGroup
                  value={info.active}
                  onValueChange={(val) => handleSourceChange(type, val)}
                  className="grid gap-2 p-3 sm:grid-cols-2 xl:grid-cols-3"
                >
                  {sources.map(({ key, label: srcLabel, url, deletable }) => (
                    <Label
                      key={key}
                      htmlFor={`${type}-${key}`}
                      className={`relative min-w-0 cursor-pointer overflow-hidden rounded-md border transition-colors ${
                        info.active === key ? 'border-primary' : 'border-border hover:border-muted-foreground/40'
                      }`}
                    >
                      <div className="aspect-video bg-muted">
                        {key === 'none' ? (
                          <div className="w-full h-full flex items-center justify-center text-muted-foreground text-xs">
                            No corner art
                          </div>
                        ) : renderPreview(type, url, srcLabel)}
                      </div>
                      <div className="flex h-9 items-center gap-2 px-2">
                        <RadioGroupItem value={key} id={`${type}-${key}`} />
                        <span className="text-xs font-medium">{srcLabel}</span>
                        {info.active === key && <Check className="w-3 h-3 text-primary ml-auto" />}
                        {deletable && (
                          <Button
                            variant="ghost"
                            size="sm"
                            className="h-6 w-6 p-0 text-destructive hover:text-destructive ml-auto"
                            onClick={(e) => {
                              e.preventDefault();
                              e.stopPropagation();
                              setDeleteConfirm({ type, source: key });
                            }}
                            title={`Delete ${srcLabel}`}
                          >
                            <Trash2 className="w-3 h-3" />
                          </Button>
                        )}
                      </div>
                    </Label>
                  ))}
                </RadioGroup>

                {saving === type && (
                  <div className="flex items-center gap-1.5 border-t border-border/70 px-3 py-2 text-[10px] text-muted-foreground">
                    <LoaderCircle className="w-3 h-3 animate-spin" /> Saving…
                  </div>
                )}
              </section>
            );
          })}
        </div>
      )}

      {/* Delete confirmation dialog */}
      <Dialog open={!!deleteConfirm} onOpenChange={(open) => !open && setDeleteConfirm(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete Asset</DialogTitle>
            <DialogDescription>
              Are you sure you want to delete this {ASSET_LABELS[deleteConfirm?.type || '']?.label?.toLowerCase() || 'asset'}?
              {deleteConfirm?.source.startsWith('uploaded:') && (
                <> ({deleteConfirm.source.split(':')[1]})</>
              )}
              {' '}This will revert to the next available asset.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <DialogClose asChild>
              <Button variant="outline" size="sm">Cancel</Button>
            </DialogClose>
            <Button variant="destructive" size="sm" onClick={handleDelete} disabled={deleting}>
              {deleting ? <LoaderCircle className="w-3.5 h-3.5 animate-spin mr-1" /> : null}
              Delete
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
