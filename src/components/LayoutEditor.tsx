import { Fragment, useState, useEffect, useCallback, useRef, useMemo } from 'react';
import { Button } from '@/components/ui/button';
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectSeparator,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { Input } from '@/components/ui/input';
import { Slider } from '@/components/ui/slider';
import { Label } from '@/components/ui/label';
import { Save, RotateCcw, Move } from 'lucide-react';
import { toast } from '@/hooks/use-toast';
import { getAllSystems } from '@/config/systems';
import { getFrontendShaderPresets, normalizeFrontendShaderSelection } from '@/config/frontendShaders';
import SystemSelectLabel from '@/components/SystemSelectLabel';
import { publishThemeMediaRevision } from '@/config/api';

const API_BASE = import.meta.env.VITE_API_BASE || '';

interface LayoutValues {
  left: number;
  top: number;
  width: number;
  height: number;
}

function parseVideoPosition(css: string): LayoutValues {
  const vals: LayoutValues = { left: 11.5, top: 31.5, width: 36, height: 43 };
  css.split(';').forEach(pair => {
    const [k, v] = pair.split(':').map(s => s.trim());
    if (!k || !v) return;
    const num = parseFloat(v);
    if (isNaN(num)) return;
    if (k === 'left') vals.left = num;
    else if (k === 'top') vals.top = num;
    else if (k === 'width') vals.width = num;
    else if (k === 'height') vals.height = num;
  });
  return vals;
}

function toVideoPositionCss(v: LayoutValues): string {
  return `left:${v.left.toFixed(1)}vw;top:${v.top.toFixed(1)}vh;width:${v.width.toFixed(1)}vw;height:${v.height.toFixed(1)}vh;`;
}

/** L-shaped corner bracket — thin lines only, no filled square */
function CornerBracket({ corner, onMouseDown }: { corner: string; onMouseDown: (e: React.MouseEvent) => void }) {
  const arm = 14; // px length of each arm
  const thickness = 2; // px line thickness
  const isTop = corner.includes('n');
  const isLeft = corner.includes('w');
  const cursor = corner === 'nw' || corner === 'se' ? 'nwse-resize' : 'nesw-resize';

  return (
    <div
      className="absolute z-10"
      style={{
        ...(isTop ? { top: -1 } : { bottom: -1 }),
        ...(isLeft ? { left: -1 } : { right: -1 }),
        width: arm,
        height: arm,
        cursor,
      }}
      onMouseDown={onMouseDown}
    >
      {/* Horizontal arm */}
      <div
        className="absolute bg-primary"
        style={{
          height: thickness,
          width: arm,
          ...(isTop ? { top: 0 } : { bottom: 0 }),
          ...(isLeft ? { left: 0 } : { right: 0 }),
        }}
      />
      {/* Vertical arm */}
      <div
        className="absolute bg-primary"
        style={{
          width: thickness,
          height: arm,
          ...(isTop ? { top: 0 } : { bottom: 0 }),
          ...(isLeft ? { left: 0 } : { right: 0 }),
        }}
      />
    </div>
  );
}

/** Edge handle — thin bar along one side for single-axis resize */
function EdgeHandle({ edge, onMouseDown }: { edge: string; onMouseDown: (e: React.MouseEvent) => void }) {
  const isHorizontal = edge === 'n' || edge === 's';
  const cursor = isHorizontal ? 'ns-resize' : 'ew-resize';
  const hitSize = 8; // px clickable area

  return (
    <div
      className="absolute z-[9]"
      style={{
        cursor,
        ...(edge === 'n' ? { top: -hitSize / 2, left: '20%', right: '20%', height: hitSize } : {}),
        ...(edge === 's' ? { bottom: -hitSize / 2, left: '20%', right: '20%', height: hitSize } : {}),
        ...(edge === 'w' ? { left: -hitSize / 2, top: '20%', bottom: '20%', width: hitSize } : {}),
        ...(edge === 'e' ? { right: -hitSize / 2, top: '20%', bottom: '20%', width: hitSize } : {}),
      }}
      onMouseDown={onMouseDown}
    >
      {/* Visible line */}
      <div
        className="absolute bg-primary/60 hover:bg-primary transition-colors"
        style={{
          ...(isHorizontal
            ? { left: '10%', right: '10%', height: 2, top: '50%', transform: 'translateY(-50%)' }
            : { top: '10%', bottom: '10%', width: 2, left: '50%', transform: 'translateX(-50%)' }),
        }}
      />
    </div>
  );
}

export default function LayoutEditor({ systemId, onSystemChange }: { systemId: string; onSystemChange: (systemId: string) => void }) {
  const allSystems = getAllSystems().filter((system) => system.id !== 'emulatorjs-cores');
  const [layout, setLayout] = useState<LayoutValues>({ left: 11.5, top: 31.5, width: 36, height: 43 });
  const [crtEnabled, setCrtEnabled] = useState(true);
  const [crtBorderRadius, setCrtBorderRadius] = useState(1.8);
  const [videoShader, setVideoShader] = useState('none');
  const [originalLayout, setOriginalLayout] = useState<LayoutValues>({ left: 11.5, top: 31.5, width: 36, height: 43 });
  const [originalCrt, setOriginalCrt] = useState(true);
  const [originalCrtRadius, setOriginalCrtRadius] = useState(1.8);
  const [originalVideoShader, setOriginalVideoShader] = useState('none');
  const [saving, setSaving] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [resizing, setResizing] = useState<string | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const dragStartRef = useRef<{ x: number; y: number; layout: LayoutValues } | null>(null);

  const hasChanges = useMemo(() => {
    return layout.left !== originalLayout.left || layout.top !== originalLayout.top ||
      layout.width !== originalLayout.width || layout.height !== originalLayout.height ||
      crtEnabled !== originalCrt || crtBorderRadius !== originalCrtRadius ||
      videoShader !== originalVideoShader;
  }, [layout, originalLayout, crtEnabled, originalCrt, crtBorderRadius, originalCrtRadius, videoShader, originalVideoShader]);

  const fetchLayout = useCallback(async (sysId: string) => {
    try {
      const res = await fetch(`${API_BASE}/api/admin/theme/layout/${sysId}`);
      if (!res.ok) throw new Error('Failed to fetch layout');
      const data = await res.json();
      const parsed = parseVideoPosition(data.video_position || '');
      setLayout(parsed);
      setOriginalLayout(parsed);
      setCrtEnabled(data.crt_enabled ?? true);
      setOriginalCrt(data.crt_enabled ?? true);
      setCrtBorderRadius(data.crt_border_radius ?? 1.8);
      setOriginalCrtRadius(data.crt_border_radius ?? 1.8);
      setVideoShader(normalizeFrontendShaderSelection(data.video_shader || 'none'));
      setOriginalVideoShader(normalizeFrontendShaderSelection(data.video_shader || 'none'));
    } catch {
      setLayout({ left: 11.5, top: 31.5, width: 36, height: 43 });
      setOriginalLayout({ left: 11.5, top: 31.5, width: 36, height: 43 });
      setVideoShader('none');
      setOriginalVideoShader('none');
    }
  }, []);

  useEffect(() => {
    if (systemId) fetchLayout(systemId);
  }, [systemId, fetchLayout]);

  const saveLayout = useCallback(async () => {
    setSaving(true);
    try {
      const res = await fetch(`${API_BASE}/api/admin/theme/layout/${systemId}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          video_position: toVideoPositionCss(layout),
          crt_enabled: crtEnabled,
          crt_border_radius: crtBorderRadius,
          video_shader: normalizeFrontendShaderSelection(videoShader),
        }),
      });
      if (!res.ok) throw new Error('Failed to save');
      const revision = String(Date.now());
      publishThemeMediaRevision(revision, { includeLayouts: true });
      setOriginalLayout({ ...layout });
      setOriginalCrt(crtEnabled);
      setOriginalCrtRadius(crtBorderRadius);
      setOriginalVideoShader(videoShader);
      toast({ title: 'Layout saved', description: `Video position, CRT, and shader settings saved for ${systemId}` });
    } catch (err) {
      toast({ title: 'Save failed', description: err instanceof Error ? err.message : 'Unknown error', variant: 'destructive' });
    } finally {
      setSaving(false);
    }
  }, [systemId, layout, crtEnabled, crtBorderRadius, videoShader]);

  const resetLayout = useCallback(() => {
    setLayout({ ...originalLayout });
    setCrtEnabled(originalCrt);
    setCrtBorderRadius(originalCrtRadius);
    setVideoShader(originalVideoShader);
  }, [originalLayout, originalCrt, originalCrtRadius, originalVideoShader]);

  // Drag handlers
  const handleMouseDown = useCallback((e: React.MouseEvent, type: 'drag' | string) => {
    e.preventDefault();
    e.stopPropagation();
    dragStartRef.current = { x: e.clientX, y: e.clientY, layout: { ...layout } };
    if (type === 'drag') setDragging(true);
    else setResizing(type);
  }, [layout]);

  useEffect(() => {
    if (!dragging && !resizing) return;

    const handleMouseMove = (e: MouseEvent) => {
      if (!dragStartRef.current || !containerRef.current) return;
      const rect = containerRef.current.getBoundingClientRect();
      const dx = ((e.clientX - dragStartRef.current.x) / rect.width) * 100;
      const dy = ((e.clientY - dragStartRef.current.y) / rect.height) * 100;
      const orig = dragStartRef.current.layout;

      if (dragging) {
        setLayout({
          ...orig,
          left: Math.max(0, Math.min(100 - orig.width, orig.left + dx)),
          top: Math.max(0, Math.min(100 - orig.height, orig.top + dy)),
        });
      } else if (resizing === 'se') {
        setLayout({ ...orig, width: Math.max(5, Math.min(100 - orig.left, orig.width + dx)), height: Math.max(5, Math.min(100 - orig.top, orig.height + dy)) });
      } else if (resizing === 'sw') {
        const newW = Math.max(5, orig.width - dx);
        setLayout({ ...orig, left: orig.left + (orig.width - newW), width: newW, height: Math.max(5, Math.min(100 - orig.top, orig.height + dy)) });
      } else if (resizing === 'ne') {
        const newH = Math.max(5, orig.height - dy);
        setLayout({ ...orig, top: orig.top + (orig.height - newH), width: Math.max(5, Math.min(100 - orig.left, orig.width + dx)), height: newH });
      } else if (resizing === 'nw') {
        const newW = Math.max(5, orig.width - dx);
        const newH = Math.max(5, orig.height - dy);
        setLayout({ left: orig.left + (orig.width - newW), top: orig.top + (orig.height - newH), width: newW, height: newH });
      } else if (resizing === 'n') {
        const newH = Math.max(5, orig.height - dy);
        setLayout({ ...orig, top: orig.top + (orig.height - newH), height: newH });
      } else if (resizing === 's') {
        setLayout({ ...orig, height: Math.max(5, Math.min(100 - orig.top, orig.height + dy)) });
      } else if (resizing === 'w') {
        const newW = Math.max(5, orig.width - dx);
        setLayout({ ...orig, left: orig.left + (orig.width - newW), width: newW });
      } else if (resizing === 'e') {
        setLayout({ ...orig, width: Math.max(5, Math.min(100 - orig.left, orig.width + dx)) });
      }
    };

    const handleMouseUp = () => {
      setDragging(false);
      setResizing(null);
      dragStartRef.current = null;
    };

    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseup', handleMouseUp);
    return () => {
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
    };
  }, [dragging, resizing]);

  const bgSrc = systemId ? `${API_BASE}/data/main/backgrounds/${systemId}.png?t=${Date.now()}` : '';
  const videoSrc = systemId ? `${API_BASE}/data/main/videos/${systemId}.mp4` : '';
  const frontendShaderOptions = useMemo(() => getFrontendShaderPresets(), []);
  const activeVideoShaderPreset = useMemo(
    () => frontendShaderOptions.find((preset) => preset.id === videoShader) || frontendShaderOptions[0],
    [frontendShaderOptions, videoShader],
  );
  const frontendShaderGroups = useMemo(() => [
    { label: 'Clean', presets: frontendShaderOptions.filter((preset) => preset.category === 'off' || preset.category === 'pixel') },
    { label: 'CRT', presets: frontendShaderOptions.filter((preset) => preset.category === 'crt') },
    { label: 'LCD & handheld', presets: frontendShaderOptions.filter((preset) => preset.category === 'lcd') },
  ], [frontendShaderOptions]);

  const crtRadiusStr = `${crtBorderRadius}%`;

  return (
    <div className="overflow-hidden rounded-lg border border-border bg-card/60">
      <header className="flex flex-col gap-2 border-b border-border px-3 py-2.5 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-xs font-semibold">Frontend video layout</h2>
          <p className="mt-0.5 text-[10px] text-muted-foreground">Position the platform video and preview its display treatment.</p>
        </div>
        <div className="flex items-center gap-1.5">
          <span className={`mr-1 flex items-center gap-1.5 text-[10px] ${hasChanges ? 'text-amber-300' : 'text-muted-foreground'}`}>
            <span className={`h-1.5 w-1.5 rounded-full ${hasChanges ? 'bg-amber-400' : 'bg-emerald-400'}`} />
            {hasChanges ? 'Unsaved changes' : 'Saved'}
          </span>
          <Button variant="outline" size="sm" className="h-8" onClick={resetLayout} disabled={!hasChanges}>
            <RotateCcw className="mr-1.5 h-3.5 w-3.5" /> Reset
          </Button>
          <Button size="sm" className="h-8" onClick={saveLayout} disabled={!hasChanges || saving}>
            <Save className="mr-1.5 h-3.5 w-3.5" /> {saving ? 'Saving...' : 'Save layout'}
          </Button>
        </div>
      </header>

      <div className="grid min-h-[540px] lg:h-[calc(100dvh-10rem)] lg:min-h-[38rem] lg:grid-cols-[270px_minmax(0,1fr)]">
        <aside className="divide-y divide-border/70 border-b border-border bg-background/20 lg:border-b-0 lg:border-r">
          <section className="p-3">
            <h3 className="text-[11px] font-semibold">System</h3>
            <p className="mt-0.5 text-[10px] text-muted-foreground">Layouts are saved separately for each platform.</p>
            <Select value={systemId} onValueChange={onSystemChange}>
              <SelectTrigger className="mt-2 h-8 text-xs">
                {systemId ? (
                  <SystemSelectLabel systemId={systemId} label={allSystems.find((system) => system.id === systemId)?.name || systemId} iconClassName="h-6 w-6" />
                ) : <SelectValue />}
              </SelectTrigger>
              <SelectContent>
                <SelectGroup>
                  <SelectLabel>Systems</SelectLabel>
                  {[...allSystems].sort((a, b) => a.name.localeCompare(b.name)).map((system) => (
                    <SelectItem key={system.id} value={system.id}>
                      <SystemSelectLabel systemId={system.id} label={system.name} iconClassName="h-6 w-6" />
                    </SelectItem>
                  ))}
                </SelectGroup>
              </SelectContent>
            </Select>
          </section>

          <section className="space-y-3 p-3">
            <div>
              <Label className="text-[11px] font-semibold">Display effect</Label>
              <Select value={videoShader} onValueChange={setVideoShader}>
                <SelectTrigger className="mt-1.5 h-8 text-xs"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {frontendShaderGroups.map((group, index) => (
                    <Fragment key={group.label}>
                      {index > 0 ? <SelectSeparator /> : null}
                      <SelectGroup>
                        <SelectLabel>{group.label}</SelectLabel>
                        {group.presets.map((preset) => <SelectItem key={preset.id} value={preset.id}>{preset.label}</SelectItem>)}
                      </SelectGroup>
                    </Fragment>
                  ))}
                </SelectContent>
              </Select>
              <p className="mt-1.5 text-[10px] leading-4 text-muted-foreground">{activeVideoShaderPreset.description}</p>
            </div>
            <div className="flex items-center justify-between gap-3">
              <div><p className="text-[11px] font-medium">CRT frame</p><p className="text-[10px] text-muted-foreground">Tube corners and vignette.</p></div>
              <Switch checked={crtEnabled} onCheckedChange={setCrtEnabled} aria-label="Enable CRT frame" />
            </div>
            <div>
              <div className="flex items-center justify-between">
                <Label className="text-[10px] text-muted-foreground">Corner radius</Label>
                <span className="text-[10px] tabular-nums text-muted-foreground">{crtBorderRadius.toFixed(1)}%</span>
              </div>
              <Slider className="mt-2" value={[crtBorderRadius]} min={0} max={10} step={0.1} onValueChange={(value) => setCrtBorderRadius(value[0] ?? 0)} disabled={!crtEnabled} />
            </div>
          </section>

          <section className="p-3">
            <h3 className="text-[11px] font-semibold">Position and size</h3>
            <p className="mt-0.5 text-[10px] text-muted-foreground">Drag the preview or enter exact values.</p>
            <div className="mt-2 grid grid-cols-2 gap-2">
              {[
                { key: 'left' as const, label: 'Left' },
                { key: 'top' as const, label: 'Top' },
                { key: 'width' as const, label: 'Width' },
                { key: 'height' as const, label: 'Height' },
              ].map(({ key, label }) => (
                <Label key={key} className="text-[9px] text-muted-foreground">
                  {label}
                  <Input
                    type="number"
                    step="0.5"
                    min="0"
                    max="100"
                    value={layout[key].toFixed(1)}
                    onChange={(event) => setLayout((current) => ({ ...current, [key]: parseFloat(event.target.value) || 0 }))}
                    className="mt-1 h-8 text-xs tabular-nums"
                  />
                </Label>
              ))}
            </div>
          </section>

          <details className="p-3">
            <summary className="cursor-pointer list-none text-[10px] font-medium text-muted-foreground [&::-webkit-details-marker]:hidden">Advanced details</summary>
            <code className="mt-2 block break-all rounded-md border border-border bg-background/70 p-2 text-[9px] leading-4 text-muted-foreground">{toVideoPositionCss(layout)}</code>
          </details>
        </aside>

        <section className="flex min-h-0 min-w-0 flex-col justify-center bg-background/10 p-3">
          <div ref={containerRef} className="relative w-full select-none overflow-hidden rounded-md border border-border bg-black" style={{ aspectRatio: '16/9' }}>
            <img src={bgSrc} alt="Background" className="absolute inset-0 h-full w-full" style={{ objectFit: 'fill' }} draggable={false} onError={(event) => { (event.target as HTMLImageElement).style.display = 'none'; }} />
            <div
              className="group absolute"
              style={{ left: `${layout.left}%`, top: `${layout.top}%`, width: `${layout.width}%`, height: `${layout.height}%`, cursor: dragging ? 'grabbing' : 'grab' }}
              onMouseDown={(event) => handleMouseDown(event, 'drag')}
            >
              <div className="absolute inset-0 overflow-hidden" style={crtEnabled ? { borderRadius: crtRadiusStr } : undefined}>
                <video
                  src={videoSrc}
                  className="pointer-events-none h-full w-full object-fill"
                  style={{
                    ...(crtEnabled ? { filter: 'contrast(1.1) brightness(0.95)' } : {}),
                    ...(activeVideoShaderPreset?.frontendFilter ? { filter: `${crtEnabled ? 'contrast(1.1) brightness(0.95) ' : ''}${activeVideoShaderPreset.frontendFilter}`.trim() } : {}),
                  }}
                  autoPlay muted loop playsInline
                />
                {activeVideoShaderPreset?.frontendOverlay ? (
                  <div className="pointer-events-none absolute inset-0" style={{ background: activeVideoShaderPreset.frontendOverlay, backgroundSize: activeVideoShaderPreset.frontendOverlaySize, mixBlendMode: activeVideoShaderPreset.frontendOverlayBlendMode || 'multiply', opacity: activeVideoShaderPreset.frontendOverlayOpacity ?? 0.85 }} />
                ) : null}
                {crtEnabled ? <div className="pointer-events-none absolute inset-0 opacity-30" style={{ backgroundImage: 'repeating-linear-gradient(0deg, transparent, transparent 1px, rgba(0,0,0,0.3) 1px, rgba(0,0,0,0.3) 2px)', backgroundSize: '100% 2px' }} /> : null}
                {crtEnabled ? <div className="pointer-events-none absolute inset-0" style={{ borderRadius: crtRadiusStr, boxShadow: 'inset 0 0 40px 10px rgba(0,0,0,0.5)', background: 'radial-gradient(ellipse at center, transparent 55%, rgba(0,0,0,0.45) 100%)' }} /> : null}
              </div>
              <div className="pointer-events-none absolute inset-0 border-2 border-primary/60" style={crtEnabled ? { borderRadius: crtRadiusStr } : undefined} />
              <div className="pointer-events-none absolute left-1 top-1 flex items-center gap-1 rounded bg-primary/80 px-1.5 py-0.5 text-[10px] font-medium text-primary-foreground opacity-0 transition-opacity group-hover:opacity-100"><Move className="h-3 w-3" /> Drag to move</div>
              {['nw', 'ne', 'sw', 'se'].map((corner) => <CornerBracket key={corner} corner={corner} onMouseDown={(event) => handleMouseDown(event, corner)} />)}
              {['n', 's', 'e', 'w'].map((edge) => <EdgeHandle key={edge} edge={edge} onMouseDown={(event) => handleMouseDown(event, edge)} />)}
            </div>
          </div>
          <footer className="mt-2 flex items-center justify-between gap-3 text-[10px] text-muted-foreground">
            <span>Preview uses current {allSystems.find((system) => system.id === systemId)?.name || systemId} artwork and video.</span>
            <span>Corner art off</span>
          </footer>
        </section>
      </div>
    </div>
  );
}
