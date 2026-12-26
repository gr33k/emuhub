import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Download, ExternalLink, ImagePlus, Loader2, Monitor, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import PlatformIcon from '@/components/PlatformIcon';

const API_BASE = import.meta.env.VITE_API_BASE || '';

const defaultModels: Record<string, string> = {
  nes: 'NES', snes: 'SNES', pce: 'PC Engine', pcecd: 'PC Engine CD',
};

interface FrameDesign {
  model?: string;
  provider: string;
  sha256: string;
  heightPercent: number | null;
}

interface BezelSystem {
  designs?: FrameDesign[];
  curvedDesigns?: FrameDesign[];
  flatProvider?: string;
  systemId: string;
  name: string;
  supported: boolean;
  supportsGeom: boolean;
  frame?: { url: string; model?: string; provider: string; style: 'flat' | 'geom'; generic: boolean; openings: unknown[] };
  enabled: boolean;
  webEnabled?: boolean;
  webFullscreen?: boolean;
  hasSystemBezel: boolean;
  systemBezelVersion: number;
  gameBezels: number;
}

export default function BezelManager() {
  const [enabled, setEnabled] = useState(true);
  const [webFullscreen, setWebFullscreen] = useState(true);
  const [webEnabled, setWebEnabled] = useState(true);
  const [gameOverrides, setGameOverrides] = useState(false);
  const [systems, setSystems] = useState<BezelSystem[]>([]);
  const [includeGeom, setIncludeGeom] = useState(false);
  const [selectedSystemId, setSelectedSystemId] = useState('');
  const [comparison, setComparison] = useState('');
  const [filter, setFilter] = useState('');
  const [busy, setBusy] = useState('');
  const [batchProgress, setBatchProgress] = useState({ completed: 0, total: 0 });
  const uploadRef = useRef<HTMLInputElement>(null);

  const load = useCallback(async () => {
    const response = await fetch(`${API_BASE}/api/admin/bezels`, { cache: 'no-store' });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || 'Bezel status could not be loaded');
    const nextSystems = Array.isArray(data.systems) ? data.systems : [];
    setEnabled(data.enabled !== false);
    setWebEnabled((data.webEnabled ?? data.enabled) !== false);
    setWebFullscreen(data.webFullscreen !== false);
    setGameOverrides(data.gameOverrides === true);
    setSystems(nextSystems);
    setSelectedSystemId((current) => current || nextSystems.find((system: BezelSystem) => system.supported)?.systemId || nextSystems[0]?.systemId || '');
  }, []);

  useEffect(() => {
    void load().catch((error) => {
      toast.error('Bezels could not be loaded', { description: error instanceof Error ? error.message : 'Unknown error' });
    });
  }, [load]);

  const selected = systems.find((system) => system.systemId === selectedSystemId) || null;
  const curved = includeGeom && selected?.supportsGeom;
  const designs = (curved ? selected?.curvedDesigns : selected?.designs) || [];
  const active = curved ? (selected?.frame?.style === 'geom' ? selected.frame.provider : null) : selected?.flatProvider;
  const comparing = Boolean(selected && comparison === selected.systemId && designs.length > 1);
  const missingSupportedSystems = useMemo(
    () => systems.filter((system) => system.supported && (!system.frame || (includeGeom && system.supportsGeom && system.frame.style !== 'geom'))),
    [systems, includeGeom],
  );
  const visibleSystems = useMemo(() => {
    const query = filter.trim().toLowerCase();
    if (!query) return systems;
    return systems.filter((system) => (
      system.name.toLowerCase().includes(query) || system.systemId.toLowerCase().includes(query)
    ));
  }, [filter, systems]);

  const saveSettings = useCallback(async (body: Record<string, unknown>) => {
    const response = await fetch(`${API_BASE}/api/admin/bezels/settings`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || 'Bezel setting could not be saved');
    await load();
  }, [load]);

  const downloadSystem = useCallback(async (provider?: string, model?: string) => {
    if (!selected) return;
    setBusy('download');
    try {
      const response = await fetch(`${API_BASE}/api/admin/bezels/download-system`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ provider, model, systemId: selected.systemId, geom: includeGeom && selected.supportsGeom }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || 'System bezel could not be downloaded');
      toast.success(`${selected.name}: ${data.frame.model || data.frame.provider} frame installed`);
      setComparison('');
      await load();
    } catch (error) {
      toast.error('Download failed', { description: error instanceof Error ? error.message : 'Unknown error' });
    } finally {
      setBusy('');
    }
  }, [load, selected, includeGeom]);

  const downloadAllSystems = useCallback(async () => {
    const targets = missingSupportedSystems;
    if (!targets.length) {
      toast.success('All supported system bezels are installed');
      return;
    }

    setBusy('download-all');
    setBatchProgress({ completed: 0, total: targets.length });
    const failures: string[] = [];
    let installed = 0;
    try {
      for (let index = 0; index < targets.length; index += 1) {
        const target = targets[index];
        const response = await fetch(`${API_BASE}/api/admin/bezels/download-system`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ systemId: target.systemId, model: target.frame?.model, provider: target.curvedDesigns?.some(d => d.provider === target.flatProvider && d.model === target.frame?.model) ? target.flatProvider : undefined, geom: includeGeom && target.supportsGeom }),
        });
        const data = await response.json().catch(() => ({}));
        if (!response.ok) {
          const message = data.error || `HTTP ${response.status}`;
          failures.push(`${target.name}: ${message}`);
          if (response.status === 401 || /rate.?limit/i.test(message)) break;
        } else {
          installed += 1;
        }
        setBatchProgress({ completed: index + 1, total: targets.length });
      }
      await load();
      if (failures.length) {
        toast.warning('System bezel download finished with warnings', {
          description: `${installed} installed, ${failures.length} failed. ${failures[0]}`,
        });
      } else {
        toast.success(`${targets.length} system bezels downloaded`);
      }
    } catch (error) {
      toast.error('Download all stopped', { description: error instanceof Error ? error.message : 'Unknown error' });
      await load().catch(() => {});
    } finally {
      setBusy('');
      setBatchProgress({ completed: 0, total: 0 });
    }
  }, [load, missingSupportedSystems, includeGeom]);

  const uploadSystem = useCallback(async (file: File) => {
    if (!selected) return;
    setBusy('upload');
    try {
      const params = new URLSearchParams({
        systemId: selected.systemId,
        gameName: 'default',
        mediaType: 'bezels',
        filename: file.name,
      });
      const response = await fetch(`${API_BASE}/api/admin/media-upload-binary?${params.toString()}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/octet-stream' },
        body: file,
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || 'System bezel could not be uploaded');
      toast.success(`${selected.name} custom bezel uploaded`);
      await load();
    } catch (error) {
      toast.error('Upload failed', { description: error instanceof Error ? error.message : 'Unknown error' });
    } finally {
      setBusy('');
      if (uploadRef.current) uploadRef.current.value = '';
    }
  }, [load, selected]);

  const removeSystem = useCallback(async () => {
    if (!selected) return;
    setBusy('remove');
    try {
      const response = await fetch(`${API_BASE}/api/admin/bezels/${encodeURIComponent(selected.systemId)}/default`, {
        method: 'DELETE',
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || 'System bezel could not be removed');
      toast.success(`${selected.name} system bezel removed`);
      await load();
    } catch (error) {
      toast.error('Remove failed', { description: error instanceof Error ? error.message : 'Unknown error' });
    } finally {
      setBusy('');
    }
  }, [load, selected]);

  return (
    <div className="space-y-3">
      <section className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-card/60 px-3 py-2.5">
        <div>
          <h3 className="flex items-center gap-2 text-xs font-semibold"><Monitor className="h-3.5 w-3.5 text-cyan-400" />Player bezels</h3>
          <p className="mt-0.5 text-[10px] text-muted-foreground">Flat by default on Web and compatible native players. Installing a frame keeps the previous PNG.</p>
        </div>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          {([
            ['webEnabled', 'Web player', webEnabled],
            ['webFullscreen', 'Web fullscreen', webFullscreen],
            ['nativeEnabled', 'Native players', enabled],
          ] as const).map(([key, label, value]) => (
            <label key={key} className="flex items-center gap-2 text-xs">
              <span className="text-muted-foreground">{label}</span>
              <Switch checked={value} disabled={key === 'webFullscreen' && !webEnabled}
                onCheckedChange={checked => void saveSettings({ [key]: checked })
                  .catch(error => toast.error('Setting not saved', { description: error.message }))} />
            </label>
          ))}
          <label className="flex items-center gap-2 text-xs">
            <span className="text-muted-foreground">Per-game overrides</span>
            <Switch
              checked={gameOverrides}
              onCheckedChange={(checked) => {
                setGameOverrides(checked);
                void saveSettings({ gameOverrides: checked }).catch((error) => toast.error('Setting not saved', { description: error.message }));
              }}
            />
          </label>
          <label className="flex items-center gap-2 text-xs">
            <span className="text-muted-foreground">Include CRT Geom where available</span>
            <Switch checked={includeGeom} disabled={Boolean(busy)} onCheckedChange={setIncludeGeom} />
          </label>
          <Button
            type="button"
            variant="outline"
            className="h-8 px-2.5 text-[11px]"
            disabled={Boolean(busy) || missingSupportedSystems.length === 0}
            onClick={() => void downloadAllSystems()}
          >
            {busy === 'download-all' ? <Loader2 className="mr-1.5 size-3.5 animate-spin" /> : <Download className="mr-1.5 size-3.5" />}
            {busy === 'download-all'
              ? `Downloading ${batchProgress.completed}/${batchProgress.total}`
              : missingSupportedSystems.length
                ? `Install or replace (${missingSupportedSystems.length})`
                : 'All system bezels installed'}
          </Button>
        </div>
      </section>

      <section className="grid min-h-[34rem] overflow-hidden rounded-lg border border-border bg-card/50 lg:grid-cols-[18rem_minmax(0,1fr)]">
        <div className="border-b border-border lg:border-b-0 lg:border-r">
          <div className="border-b border-border p-2">
            <Input value={filter} onChange={(event) => setFilter(event.target.value)} placeholder="Filter systems..." className="h-8 text-xs" />
          </div>
          <div className="max-h-[36rem] overflow-y-auto">
            {visibleSystems.map((system) => (
              <button
                key={system.systemId}
                type="button"
                onClick={() => { setComparison(''); setSelectedSystemId(system.systemId); }}
                className={`flex h-11 w-full items-center gap-2 border-b border-border/50 px-3 text-left transition-colors ${selectedSystemId === system.systemId ? 'bg-primary/10 text-foreground' : 'text-muted-foreground hover:bg-muted/30 hover:text-foreground'}`}
              >
                <PlatformIcon systemId={system.systemId} className="size-6 shrink-0 object-contain" />
                <span className="min-w-0 flex-1 truncate text-xs font-medium">{system.name}</span>
                <span className={`size-1.5 rounded-full ${system.hasSystemBezel ? 'bg-emerald-400' : system.supported ? 'bg-amber-400/70' : 'bg-muted-foreground/30'}`} />
              </button>
            ))}
          </div>
        </div>

        <div className="flex min-w-0 flex-col">
          {selected ? (
            <>
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-3 py-2.5">
                <div className="flex min-w-0 items-center gap-2">
                  <PlatformIcon systemId={selected.systemId} className="size-7 shrink-0 object-contain" />
                  <div className="min-w-0">
                    <div className="truncate text-sm font-semibold">{selected.name}</div>
                    <div className="text-[10px] text-muted-foreground">{selected.gameBezels} game-specific bezel{selected.gameBezels === 1 ? '' : 's'}</div>
                    {selected.frame && <div className="text-[10px] text-muted-foreground">
                      {selected.frame.provider} · {selected.frame.model || defaultModels[selected.systemId] || (selected.frame.generic ? 'TV' : 'System')} · {selected.frame.style === 'geom' ? 'Flat + CRT Geom' : 'Flat'}
                      {selected.frame.openings.length > 1 && ' · Dual screen'}
                    </div>}
                  </div>
                </div>
                <label className="flex items-center gap-2 text-xs text-muted-foreground">
                  Enabled
                  <Switch
                    checked={selected.enabled}
                    onCheckedChange={(checked) => void saveSettings({ systemId: selected.systemId, systemEnabled: checked })}
                  />
                </label>
              </div>

              <div className="grid flex-1 gap-3 p-3 xl:grid-cols-[minmax(0,1fr)_15rem]">
                <div className="relative flex min-h-[24rem] items-center justify-center overflow-hidden rounded-md border border-border bg-black/80">
                  {comparing ? (
                    <div className={designs.length === 3 ? 'grid w-full gap-3 p-3 md:grid-cols-3' : 'grid w-full gap-3 p-3 md:grid-cols-2'}>
                      {designs.map(design => (
                        <button type="button" key={design.sha256} disabled={Boolean(busy)}
                          className="min-w-0 overflow-hidden rounded-md border border-border text-left hover:border-primary focus-visible:outline-primary disabled:opacity-60"
                          onClick={() => void downloadSystem(design.provider, design.model)}>
                          <img className="aspect-video w-full object-contain bg-zinc-900"
                            src={`${API_BASE}/api/admin/bezels/${encodeURIComponent(selected.systemId)}/preview/${design.sha256}`}
                            alt={`${design.model || defaultModels[selected.systemId] || ''} ${design.provider} frame preview`} />
                          <span className="flex flex-wrap items-baseline justify-between gap-1 px-3 pt-2 text-xs">
                            <strong>{design.model || defaultModels[selected.systemId] || design.provider}</strong>
                            {defaultModels[selected.systemId] && <span>{design.provider}</span>}
                            <span className="text-muted-foreground">{design.heightPercent ? `${design.heightPercent}% screen height` : 'Dual screen'}</span>
                          </span>
                          <span className="block px-3 pb-2 pt-1 text-xs text-primary">
                            {active === design.provider && selected.frame?.model === design.model ? 'Current design' : 'Use this design'}
                          </span>
                        </button>
                      ))}
                    </div>
                  ) : selected.hasSystemBezel ? (
                    <img
                      key={`${selected.systemId}-${selected.systemBezelVersion}`}
                      src={selected.frame ? API_BASE + selected.frame.url : `${API_BASE}/data/${encodeURIComponent(selected.systemId)}/bezels/default.png?v=${selected.systemBezelVersion}`}
                      alt={`${selected.name} system bezel`}
                      className="h-full w-full object-contain"
                    />
                  ) : (
                    <div className="px-6 text-center">
                      <ImagePlus className="mx-auto mb-3 size-8 text-muted-foreground/50" />
                      <p className="text-sm font-medium">No system bezel installed</p>
                      <p className="mt-1 text-xs text-muted-foreground">{selected.supported ? 'Install a system frame or upload a PNG.' : 'No matching frame. Upload a transparent PNG.'}</p>
                    </div>
                  )}
                </div>

                <div className="space-y-2 text-xs">
                  {designs.length > 1 && (
                    <Button type="button" variant="outline" className="h-8 w-full justify-start"
                      aria-expanded={comparing} disabled={Boolean(busy)}
                      onClick={() => setComparison(comparing ? '' : selected.systemId)}>
                      <Monitor className="mr-2 size-3.5" />
                      {comparing ? 'Show installed frame' : 'Compare designs'}
                    </Button>
                  )}
                  <Button className="h-8 w-full justify-start" disabled={!selected.supported || Boolean(busy)} onClick={() => void downloadSystem(designs.find(d => d.model === selected.frame?.model && d.provider === (active || selected.flatProvider))?.provider, selected.frame?.model)}>
                    {busy === 'download' ? <Loader2 className="mr-2 size-3.5 animate-spin" /> : <Download className="mr-2 size-3.5" />}
                    {selected.frame ? 'Update frame' : selected.hasSystemBezel ? 'Replace system bezel' : 'Install system bezel'}
                  </Button>
                  <Button variant="outline" className="h-8 w-full justify-start" disabled={Boolean(busy)} onClick={() => uploadRef.current?.click()}>
                    {busy === 'upload' ? <Loader2 className="mr-2 size-3.5 animate-spin" /> : <ImagePlus className="mr-2 size-3.5" />}
                    Upload custom PNG
                  </Button>
                  <Button variant="ghost" className="h-auto min-h-8 w-full min-w-0 justify-start whitespace-normal py-1.5 text-left text-xs leading-4 text-muted-foreground"
                    title={selected.frame ? 'Remove the fitted frame and restore the previous PNG if available' : 'Remove system bezel'} disabled={!selected.hasSystemBezel || Boolean(busy)} onClick={() => void removeSystem()}>
                    {busy === 'remove' ? <Loader2 className="mr-2 size-3.5 shrink-0 animate-spin" /> : <Trash2 className="mr-2 size-3.5 shrink-0" />}
                    {selected.frame ? 'Revert bezel' : 'Remove system bezel'}
                  </Button>
                  <div className="border-t border-border pt-3 text-[10px] leading-4 text-muted-foreground">
                    Select a design to use it. Previously downloaded designs stay available. CRT Geom needs a compatible player and shader.
                  </div>
                  <div className="flex gap-3 text-[10px] text-cyan-400">
                    <a href="https://github.com/Duimon/Retroarch-Overlays" target="_blank" rel="noreferrer" className="inline-flex items-center gap-1">Duimon <ExternalLink className="size-3" /></a>
                    <a href="https://github.com/batocera-linux/batocera-bezel" target="_blank" rel="noreferrer" className="inline-flex items-center gap-1">Batocera <ExternalLink className="size-3" /></a>
                  </div>
                </div>
              </div>
            </>
          ) : null}
        </div>
      </section>
      <input
        ref={uploadRef}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        className="hidden"
        onChange={(event) => {
          const file = event.target.files?.[0];
          if (file) void uploadSystem(file);
        }}
      />
    </div>
  );
}
