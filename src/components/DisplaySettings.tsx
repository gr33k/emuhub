import { useState, useCallback, useEffect, useRef, type ReactNode } from 'react';
import { Switch } from '@/components/ui/switch';
import { Button } from '@/components/ui/button';
import { Slider } from '@/components/ui/slider';
import { Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectTrigger, SelectValue } from '@/components/ui/select';
import { LoaderCircle } from 'lucide-react';
import { toast } from '@/hooks/use-toast';
import { getAllSystems } from '@/config/systems';
import SystemSelectLabel from '@/components/SystemSelectLabel';
import { WHEEL_SETTINGS_UPDATED_EVENT } from '@/lib/wheelSettings';
import { DEFAULT_SYSTEM_SORT_MODE, normalizeSystemSortMode, type SystemSortMode } from '@/lib/systemOrder';

const API_BASE = import.meta.env.VITE_API_BASE || '';

function DisplayRow({ label, description, children }: { label: string; description: string; children: ReactNode }) {
  return (
    <div data-display-row className="grid min-h-[58px] gap-2 px-3.5 py-2.5 sm:grid-cols-[minmax(0,1fr)_minmax(0,18rem)] sm:items-center sm:gap-6">
      <div className="min-w-0">
        <p className="text-xs font-semibold">{label}</p>
        <p className="mt-0.5 text-[11px] leading-4 text-muted-foreground">{description}</p>
      </div>
      <div className="flex min-w-0 items-center gap-3 sm:justify-end">{children}</div>
    </div>
  );
}

export default function DisplaySettings() {
  const allSystems = getAllSystems();
  const [boxArtStyle, setBoxArtStyle] = useState<'2d' | '3d'>('3d');
  const [switchingBoxArt, setSwitchingBoxArt] = useState(false);
  const [wheelBaseSize, setWheelBaseSize] = useState(100);
  const [wheelSelectedZoom, setWheelSelectedZoom] = useState(115);
  const [defaultSystem, setDefaultSystem] = useState('');
  const [wheelSaving, setWheelSaving] = useState(false);
  const [showPlatformOverlay, setShowPlatformOverlay] = useState(true);
  const [showDiscBadge, setShowDiscBadge] = useState(true);
  const [showBetaSystems, setShowBetaSystems] = useState(true);
  const [showNativeSystems, setShowNativeSystems] = useState(true);
  const [wheelOffset, setWheelOffset] = useState(0);
  const [systemSortMode, setSystemSortMode] = useState<SystemSortMode>(DEFAULT_SYSTEM_SORT_MODE);
  const wheelSaveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingWheelSettings = useRef<Record<string, boolean | number | string>>({});

  useEffect(() => {
    fetch(`${API_BASE}/api/admin/box-art-style`)
      .then(r => r.json())
      .then(d => setBoxArtStyle(d.style || '3d'))
      .catch(() => {});
    fetch(`${API_BASE}/api/admin/theme/wheel-settings`)
      .then(r => r.json())
      .then(d => {
        setWheelBaseSize(d.baseSize ?? 100);
        setWheelSelectedZoom(d.selectedZoom ?? 115);
        setDefaultSystem(d.defaultSystem ?? '');
        setShowPlatformOverlay(d.showPlatformOverlay !== false);
        setShowDiscBadge(d.showDiscBadge !== false);
        setShowBetaSystems(d.showBetaSystems !== false);
        setShowNativeSystems(d.showNativeSystems !== false);
        setWheelOffset(d.wheelOffset ?? 0);
        setSystemSortMode(normalizeSystemSortMode(d.systemSortMode));
      })
      .catch(() => {});
  }, []);

  const handleBoxArtSwitch = useCallback(async (style: '2d' | '3d') => {
    setSwitchingBoxArt(true);
    try {
      const res = await fetch(`${API_BASE}/api/admin/box-art-style`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ style }),
      });
      if (!res.ok) throw new Error(`${res.status}`);
      const data = await res.json();
      setBoxArtStyle(style);
      const detailParts = [
        `${data.activePlatformSwaps ?? 0} active platform corners switched`,
        `${data.platformStyleAvailable ?? 0} platform style caches refreshed`,
      ];
      if ((data.perGameSystemsUpdated ?? 0) > 0) {
        detailParts.push(`${data.perGameSystemsUpdated} per-game systems refreshed`);
      }
      if ((data.missingPlatformStyle ?? 0) > 0) {
        detailParts.push(`${data.missingPlatformStyle} systems missing ${style.toUpperCase()} platform art`);
      }
      toast({
        title: `Box art switched to ${style.toUpperCase()}`,
        description: `${detailParts.join(' • ')}.`,
      });
    } catch {
      toast({ title: 'Failed to switch box art style', variant: 'destructive' });
    } finally {
      setSwitchingBoxArt(false);
    }
  }, []);

  const saveWheelSettings = useCallback((overrides: Record<string, boolean | number | string>) => {
    Object.assign(pendingWheelSettings.current, overrides);
    if (wheelSaveTimer.current) clearTimeout(wheelSaveTimer.current);
    wheelSaveTimer.current = setTimeout(async () => {
      const changes = pendingWheelSettings.current;
      pendingWheelSettings.current = {};
      setWheelSaving(true);
      try {
        const response = await fetch(`${API_BASE}/api/admin/theme/wheel-settings`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(changes),
        });
        if (!response.ok) throw new Error(`Wheel settings: ${response.status}`);
        window.dispatchEvent(new Event(WHEEL_SETTINGS_UPDATED_EVENT));
        toast({ title: 'Wheel settings saved' });
      } catch {
        toast({ title: 'Failed to save wheel settings', variant: 'destructive' });
      } finally {
        setWheelSaving(false);
      }
    }, 500);
  }, []);

  return (
    <div data-display-settings className="divide-y divide-border/60">
      <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2">
        <h3 className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Wheel presentation</h3>
        <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground" role="status">
          {wheelSaving && <LoaderCircle className="size-3 animate-spin" />}
          {wheelSaving ? 'Saving...' : 'Changes save automatically'}
        </div>
      </div>

      <DisplayRow label="Base logo size" description="Logo size before selection.">
        <Slider
          thumbLabel="Base logo size"
          value={[wheelBaseSize]}
          min={50}
          max={150}
          step={5}
          onValueChange={([v]) => {
            setWheelBaseSize(v);
            saveWheelSettings({ baseSize: v, selectedZoom: wheelSelectedZoom });
          }}
        />
        <span className="w-12 shrink-0 text-right font-mono text-xs tabular-nums">{wheelBaseSize}%</span>
      </DisplayRow>

      <DisplayRow label="Selected logo zoom" description="Enlarge the selected system or game logo.">
        <Slider
          thumbLabel="Selected logo zoom"
          value={[wheelSelectedZoom]}
          min={100}
          max={200}
          step={5}
          onValueChange={([v]) => {
            setWheelSelectedZoom(v);
            saveWheelSettings({ baseSize: wheelBaseSize, selectedZoom: v });
          }}
        />
        <span className="w-12 shrink-0 text-right font-mono text-xs tabular-nums">{wheelSelectedZoom}%</span>
      </DisplayRow>

      <DisplayRow label="Wheel position" description="Distance from the right edge of the screen.">
        <Slider
          thumbLabel="Wheel offset from right"
          value={[wheelOffset]}
          min={0}
          max={30}
          step={1}
          onValueChange={([v]) => {
            setWheelOffset(v);
            saveWheelSettings({ wheelOffset: v });
          }}
        />
        <span className="w-12 shrink-0 text-right font-mono text-xs tabular-nums">{wheelOffset}vw</span>
      </DisplayRow>

      <DisplayRow label="System order" description="Favorites and Arcade stay first; choose how other systems are grouped.">
        <Select value={systemSortMode} onValueChange={(value: SystemSortMode) => {
          setSystemSortMode(value);
          saveWheelSettings({ systemSortMode: value });
        }}>
          <SelectTrigger className="h-8 text-xs" aria-label="System order">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectGroup>
              <SelectItem value="manufacturer_year">Manufacturer, then release order</SelectItem>
              <SelectItem value="alphabetical">Alphabetical</SelectItem>
              <SelectItem value="manufacturer_alpha">Manufacturer, then alphabetical</SelectItem>
              <SelectItem value="release_year">Release year</SelectItem>
            </SelectGroup>
          </SelectContent>
        </Select>
      </DisplayRow>

      <DisplayRow label="Default system" description="First system for new visitors; returning players keep their place.">
        <Select value={defaultSystem || '_first'} onValueChange={(value) => {
          const nextSystem = value === '_first' ? '' : value;
          setDefaultSystem(nextSystem);
          saveWheelSettings({ defaultSystem: nextSystem });
        }}>
          <SelectTrigger className="h-8 text-xs" aria-label="Default system">
            <SelectValue placeholder="First in list">
              {defaultSystem ? (
                <SystemSelectLabel
                  systemId={defaultSystem}
                  label={allSystems.find((system) => system.id === defaultSystem)?.name || defaultSystem}
                  iconClassName="size-5 shrink-0"
                />
              ) : 'First in list'}
            </SelectValue>
          </SelectTrigger>
          <SelectContent>
            <SelectGroup>
              <SelectLabel>Wheel start</SelectLabel>
              <SelectItem value="_first">First in list</SelectItem>
            </SelectGroup>
            <SelectGroup>
              <SelectLabel>Specific system</SelectLabel>
              {[...allSystems].sort((a, b) => a.name.localeCompare(b.name)).map((system) => (
                <SelectItem key={system.id} value={system.id}>
                  <SystemSelectLabel systemId={system.id} label={system.name} iconClassName="size-5 shrink-0" />
                </SelectItem>
              ))}
            </SelectGroup>
          </SelectContent>
        </Select>
      </DisplayRow>

      <DisplayRow label="Beta systems on Web" description="Show beta systems in the browser wheel with a Beta stamp.">
        <Switch
          checked={showBetaSystems}
          onCheckedChange={(checked) => {
            setShowBetaSystems(checked);
            saveWheelSettings({ showBetaSystems: checked });
          }}
          aria-label="Show beta systems on the web wheel"
        />
      </DisplayRow>

      <DisplayRow label="Native systems on Web" description="Show browse-only native systems with a Native stamp. Games still require a supported native client.">
        <Switch
          checked={showNativeSystems}
          onCheckedChange={(checked) => {
            setShowNativeSystems(checked);
            saveWheelSettings({ showNativeSystems: checked });
          }}
          aria-label="Show native systems on the web wheel"
        />
      </DisplayRow>

      <h3 className="px-3.5 py-2 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Game art & labels</h3>

      <DisplayRow label="Platform overlay" description="Show the platform on ScummVM logos, such as DOS or Amiga.">
        <Switch
          checked={showPlatformOverlay}
          onCheckedChange={(checked) => {
            setShowPlatformOverlay(checked);
            saveWheelSettings({ showPlatformOverlay: checked });
          }}
          aria-label="Show ScummVM platform overlay"
        />
      </DisplayRow>

      <DisplayRow label="Disc number badge" description="Show disc numbers or letters for multi-disc games.">
        <Switch
          checked={showDiscBadge}
          onCheckedChange={(checked) => {
            setShowDiscBadge(checked);
            saveWheelSettings({ showDiscBadge: checked });
          }}
          aria-label="Show disc number badges"
        />
      </DisplayRow>

      <DisplayRow label="Game box art style" description="Use saved flat covers or 3D boxes for game corner art.">
        {switchingBoxArt && <LoaderCircle className="size-3.5 animate-spin text-muted-foreground" aria-label="Switching box art" />}
        <div className="flex gap-2" role="group" aria-label="Game box art style">
          <Button
            variant={boxArtStyle === '2d' ? 'default' : 'outline'}
            size="sm"
            className="h-8 text-xs"
            aria-pressed={boxArtStyle === '2d'}
            onClick={() => handleBoxArtSwitch('2d')}
            disabled={switchingBoxArt || boxArtStyle === '2d'}
          >
            2D Flat
          </Button>
          <Button
            variant={boxArtStyle === '3d' ? 'default' : 'outline'}
            size="sm"
            className="h-8 text-xs"
            aria-pressed={boxArtStyle === '3d'}
            onClick={() => handleBoxArtSwitch('3d')}
            disabled={switchingBoxArt || boxArtStyle === '3d'}
          >
            3D Rendered
          </Button>
        </div>
      </DisplayRow>
    </div>
  );
}
