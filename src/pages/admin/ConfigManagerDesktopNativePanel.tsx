import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';

type DesktopSystem = 'ps2' | 'ps3' | 'xbox' | 'xbox360' | 'wiiu' | 'vita' | 'switch' | 'gamecube' | 'wii' | 'psp' | '3ds' | 'nes';
type DesktopSettings = Record<string, string | boolean>;

const DEFAULTS: Record<DesktopSystem, DesktopSettings> = {
  ps2: { resolutionScale: '3x', aspectRatio: '16:9', widescreenPatches: true, blendingAccuracy: 'high', fastBoot: true, vsync: 'default', anisotropicFilter: 'default' },
  ps3: { resolutionScale: '100', aspectRatio: '16:9', vsync: false, anisotropicFilter: 'default', writeColorBuffers: 'default' },
  xbox: { resolutionScale: '1x', displayAspect: 'auto', vsync: true, displayFit: 'default', volumeLimit: 'default' },
  xbox360: { renderer: 'any', resolutionScale: '1', vsync: 'on' },
  wiiu: { graphicsApi: 'vulkan', vsync: 'default', fullscreenScaling: 'keep-aspect', asyncShaderCompile: true },
  vita: { renderer: 'vulkan', resolutionMultiplier: '1', vsync: true },
  switch: { graphicsApi: 'vulkan', resolutionScale: '1', aspectRatio: 'default', vsync: 'default' },
  gamecube: { vsync: 'default', resolutionScale: 'default', antiAliasing: 'default' },
  wii: { vsync: 'default', resolutionScale: 'default', antiAliasing: 'default' },
  psp: { vsync: 'default', resolutionScale: 'default', antiAliasing: 'default' },
  '3ds': { vsync: 'default', resolutionScale: 'default' },
  nes: { vsync: 'default' },
};

const API_BASE = import.meta.env.VITE_API_BASE || '';

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex min-h-11 flex-wrap items-center justify-between gap-2 border-t border-border/60 px-3 py-1.5 first:border-t-0">
      <span className="text-xs text-foreground">{label}</span>
      {children}
    </div>
  );
}

function Choice({ label, value, options, onChange, disabled }: {
  label: string;
  value: string;
  options: [string, string][];
  onChange: (value: string) => void;
  disabled: boolean;
}) {
  return (
    <Select value={value} onValueChange={onChange} disabled={disabled}>
      <SelectTrigger aria-label={label} className="h-8 w-44 text-xs"><SelectValue /></SelectTrigger>
      <SelectContent>{options.map(([key, text]) => <SelectItem key={key} value={key}>{text}</SelectItem>)}</SelectContent>
    </Select>
  );
}

export default function ConfigManagerDesktopNativePanel({ systemId }: { systemId: string }) {
  const desktopSystem = (['ps2', 'ps3', 'xbox', 'xbox360', 'wiiu', 'vita', 'switch', 'gamecube', 'wii', 'psp', '3ds', 'nes'] as const).find((id) => id === systemId);
  const [settings, setSettings] = useState<DesktopSettings | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [iosWiiULease, setIOSWiiULease] = useState<'loading' | 'enabled' | 'disabled' | 'unavailable'>('loading');

  useEffect(() => {
    if (!desktopSystem) return;
    const controller = new AbortController();
    setSettings(null);
    setError('');
    fetch(`${API_BASE}/api/admin/settings/desktop-native/${desktopSystem}`, { signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error(`Could not load desktop settings (${response.status})`);
        return response.json();
      })
      .then((data) => setSettings({ ...DEFAULTS[desktopSystem], ...data.settings }))
      .catch((cause) => {
        if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : 'Could not load desktop settings');
      });
    return () => controller.abort();
  }, [desktopSystem]);

  useEffect(() => {
    if (desktopSystem !== 'wiiu') return;
    const controller = new AbortController();
    setIOSWiiULease('loading');
    fetch(`${API_BASE}/api/admin/ios-wiiu-lease`, { signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error('Wii U lease status unavailable');
        return response.json();
      })
      .then((data) => setIOSWiiULease(data.enabled === true ? 'enabled' : 'disabled'))
      .catch(() => { if (!controller.signal.aborted) setIOSWiiULease('unavailable'); });
    return () => controller.abort();
  }, [desktopSystem]);

  if (!desktopSystem) return null;

  const update = async (key: string, value: string | boolean) => {
    if (!settings || saving) return;
    setSaving(true);
    setError('');
    try {
      const response = await fetch(`${API_BASE}/api/admin/settings/desktop-native/${desktopSystem}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ [key]: value }),
      });
      if (!response.ok) throw new Error(`Could not save desktop settings (${response.status})`);
      const data = await response.json();
      setSettings(data.settings);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not save desktop settings');
    } finally {
      setSaving(false);
    }
  };
  const select = (label: string, key: string, options: [string, string][]) => (
    <Row label={label}>
      <Choice label={label} value={String(settings?.[key] ?? '')} options={options} disabled={saving || !settings} onChange={(value) => void update(key, value)} />
    </Row>
  );
  const toggle = (label: string, key: string) => (
    <Row label={label}>
      <Switch aria-label={label} checked={settings?.[key] === true} disabled={saving || !settings} onCheckedChange={(value) => void update(key, value)} />
    </Row>
  );

  return (
    <>
    <section className="overflow-hidden rounded-lg border border-border bg-background/25">
      <header className="flex min-h-10 items-center justify-between border-b border-border/70 px-3">
        <div>
          <h3 className="text-xs font-semibold">Native desktop display</h3>
          <p className="mt-0.5 text-[10px] text-muted-foreground">Saved for the Windows desktop client. Installed-provider application is verified separately.</p>
        </div>
        <span className="text-[10px] text-muted-foreground">{saving ? 'Saving...' : 'Saves automatically'}</span>
      </header>
      {!settings && !error ? <p className="px-3 py-2 text-xs text-muted-foreground">Loading desktop settings...</p> : null}
      {error ? <p role="alert" className="px-3 py-2 text-xs text-red-300">{error}</p> : null}
      {settings && desktopSystem === 'ps2' ? <>
        {select('Internal resolution', 'resolutionScale', [['1x', 'Native (1x)'], ['2x', '2x'], ['3x', '3x (1080p)'], ['4x', '4x'], ['6x', '6x'], ['8x', '8x']])}
        {select('Aspect ratio', 'aspectRatio', [['4:3', 'Original (4:3)'], ['16:9', 'Widescreen (16:9)']])}
        {toggle('Widescreen patches', 'widescreenPatches')}
        {select('VSync', 'vsync', [['default', 'Emulator default'], ['on', 'On'], ['off', 'Off']])}
        <details className="border-t border-border/60 px-3 py-2 text-xs"><summary className="cursor-pointer text-muted-foreground">Advanced details</summary>
          {select('Blending accuracy', 'blendingAccuracy', [['basic', 'Basic'], ['medium', 'Medium'], ['high', 'High']])}
          {select('Anisotropic filtering', 'anisotropicFilter', [['default', 'Emulator default'], ['2', '2x'], ['4', '4x'], ['8', '8x'], ['16', '16x']])}
          {toggle('Fast boot', 'fastBoot')}
        </details>
      </> : null}
      {settings && desktopSystem === 'ps3' ? <>
        {select('Resolution scale', 'resolutionScale', [['100', 'Native (100%)'], ['150', '150%'], ['200', '200%']])}
        {select('Aspect ratio', 'aspectRatio', [['4:3', 'Original (4:3)'], ['16:9', 'Widescreen (16:9)']])}
        {toggle('VSync', 'vsync')}
        <details className="border-t border-border/60 px-3 py-2 text-xs"><summary className="cursor-pointer text-muted-foreground">Advanced details</summary>
          {select('Anisotropic filtering', 'anisotropicFilter', [['default', 'Emulator default'], ['2', '2x'], ['4', '4x'], ['8', '8x'], ['16', '16x']])}
          {select('Write color buffers', 'writeColorBuffers', [['default', 'Emulator default'], ['on', 'On'], ['off', 'Off']])}
        </details>
      </> : null}
      {settings && desktopSystem === 'xbox' ? <>
        {select('Internal resolution', 'resolutionScale', [['1x', 'Native (1x)'], ['2x', '2x'], ['3x', '3x'], ['4x', '4x']])}
        {select('Display aspect', 'displayAspect', [['auto', 'Auto'], ['4:3', 'Original (4:3)'], ['16:9', 'Wide frame (16:9)']])}
        {toggle('VSync', 'vsync')}
        <details className="border-t border-border/60 px-3 py-2 text-xs"><summary className="cursor-pointer text-muted-foreground">Advanced details</summary>
          {select('Display fit', 'displayFit', [['default', 'Emulator default'], ['scale', 'Scale'], ['center', 'Center'], ['stretch', 'Stretch']])}
          {select('Volume limit', 'volumeLimit', [['default', 'Emulator default'], ['100', '100%'], ['75', '75%'], ['50', '50%'], ['25', '25%']])}
        </details>
      </> : null}
      {settings && desktopSystem === 'xbox360' ? <>
        {select('Renderer', 'renderer', [['any', 'Auto (recommended)'], ['d3d12', 'Direct3D 12']])}
        {select('Internal resolution', 'resolutionScale', [['1', 'Native (1x)'], ['2', '2x'], ['3', '3x'], ['4', '4x']])}
        {select('VSync', 'vsync', [['default', 'Emulator default'], ['on', 'On'], ['off', 'Off']])}
      </> : null}
      {settings && desktopSystem === 'wiiu' ? <>
        {select('Graphics API', 'graphicsApi', [['vulkan', 'Vulkan'], ['opengl', 'OpenGL']])}
        {select('VSync', 'vsync', [['default', 'Emulator default'], ['on', 'On'], ['off', 'Off']])}
        <details className="border-t border-border/60 px-3 py-2 text-xs"><summary className="cursor-pointer text-muted-foreground">Advanced details</summary>
          {select('Fullscreen fit', 'fullscreenScaling', [['keep-aspect', 'Keep aspect ratio'], ['stretch', 'Stretch']])}
          {toggle('Asynchronous shader compilation', 'asyncShaderCompile')}
        </details>
      </> : null}
      {settings && desktopSystem === 'vita' ? <>
        {select('Resolution multiplier', 'resolutionMultiplier', [['1', 'Native (1x)'], ['2', '2x'], ['3', '3x'], ['4', '4x']])}
        {toggle('VSync', 'vsync')}
        <details className="border-t border-border/60 px-3 py-2 text-xs"><summary className="cursor-pointer text-muted-foreground">Advanced details</summary>
          {select('Renderer', 'renderer', [['vulkan', 'Vulkan'], ['opengl', 'OpenGL']])}
        </details>
      </> : null}
      {settings && desktopSystem === 'switch' ? <>
        <p className="border-b border-border/60 px-3 py-2 text-[11px] text-amber-200">Saved for the Windows Switch provider. Gameplay and application of these preferences are not yet qualified.</p>
        {select('Graphics API', 'graphicsApi', [['vulkan', 'Vulkan'], ['opengl', 'OpenGL']])}
        {select('Resolution scale', 'resolutionScale', [['1', 'Native (1x)'], ['2', '2x'], ['3', '3x'], ['4', '4x']])}
        {select('Aspect ratio', 'aspectRatio', [['default', 'Game default'], ['4:3', '4:3'], ['16:9', '16:9']])}
        {select('VSync', 'vsync', [['default', 'Emulator default'], ['on', 'On'], ['off', 'Off']])}
      </> : null}
      {settings && (desktopSystem === 'gamecube' || desktopSystem === 'wii') ? <>
        {select('Internal resolution', 'resolutionScale', [['default', 'Emulator default'], ['1', 'Native (1x)'], ['2', '2x'], ['3', '3x'], ['4', '4x'], ['6', '6x']])}
        {select('Anti-aliasing', 'antiAliasing', [['default', 'Emulator default'], ['1', 'Off'], ['2', '2x MSAA'], ['4', '4x MSAA'], ['8', '8x MSAA']])}
        {select('VSync', 'vsync', [['default', 'Emulator default'], ['on', 'On'], ['off', 'Off']])}
      </> : null}
      {settings && desktopSystem === 'psp' ? <>
        {select('Rendering resolution', 'resolutionScale', [['default', 'Emulator default'], ['1', 'Native (1x)'], ['2', '2x'], ['3', '3x'], ['4', '4x (1080p)'], ['6', '6x'], ['8', '8x (4K)']])}
        {select('Anti-aliasing', 'antiAliasing', [['default', 'Emulator default'], ['0', 'Off'], ['1', '2x MSAA'], ['2', '4x MSAA'], ['3', '8x MSAA']])}
        {select('VSync', 'vsync', [['default', 'Emulator default'], ['on', 'On'], ['off', 'Off']])}
      </> : null}
      {settings && desktopSystem === '3ds' ? <>
        {select('Internal resolution', 'resolutionScale', [['default', 'Emulator default'], ['1', 'Native (1x)'], ['2', '2x'], ['3', '3x'], ['4', '4x']])}
        {select('VSync', 'vsync', [['default', 'Emulator default'], ['on', 'On'], ['off', 'Off']])}
      </> : null}
      {settings && desktopSystem === 'nes' ? <>
        {select('VSync', 'vsync', [['default', 'Emulator default'], ['on', 'On'], ['off', 'Off']])}
      </> : null}
    </section>
    {desktopSystem === 'wiiu' ? (
      <section className="mt-3 overflow-hidden rounded-lg border border-border bg-background/25">
        <header className="border-b border-border/70 px-3 py-2">
          <h3 className="text-xs font-semibold">iOS Wii U sideload</h3>
          <p className="mt-0.5 text-[10px] text-muted-foreground">Separate from Windows display settings. Cemu gameplay is not yet qualified on iOS.</p>
        </header>
        <Row label="Verified WUA lease">
          <span aria-live="polite" className="text-xs text-muted-foreground">
            {iosWiiULease === 'enabled' ? 'Test lane enabled' : iosWiiULease === 'disabled' ? 'Off' : iosWiiULease === 'loading' ? 'Checking...' : 'Status unavailable'}
          </span>
        </Row>
        <p className="border-t border-border/60 px-3 py-2 text-[10px] text-muted-foreground">
          Signed-in sideload builds must explicitly request this lease. The frontend service setting <code>EMUHUB_IOS_WIIU_LEASE_ENABLED</code> controls the test lane; changing it requires a coordinated restart.
        </p>
      </section>
    ) : null}
    </>
  );
}
