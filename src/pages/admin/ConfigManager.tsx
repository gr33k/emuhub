import { lazy, memo, Suspense, useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { FileJson, RefreshCw, Save, Info, Gamepad2, Search } from 'lucide-react';
import { toast } from '@/hooks/use-toast';
import PlatformIcon from '@/components/PlatformIcon';
import { PLATFORM_ICONS } from '@/config/platformIcons';
import { getAllSystems, isBetaCore, SYSTEMS } from '@/config/systems';
import { getRuntimeShaderPresetDisplayName, getRuntimeShaderPresetValue, getRuntimeShaderPresets, normalizeRuntimeShaderSelection } from '@/config/shaders';
import type { AvailableCoreOption, CoreVariants, DosGameProfilePayload } from './ConfigManagerDosGameProfilesDialog';
import type { FdsLanguageLabelMode } from '@/lib/fdsLanguageBadge';
import ConfigManagerDesktopNativePanel from './ConfigManagerDesktopNativePanel';

const API_BASE = import.meta.env.VITE_API_BASE || '';
const ADMIN_CONFIG_CACHE_TTL_MS = 5 * 60 * 1000;
const ADMIN_CONFIG_CACHE_PREFIX = 'emuhub-admin-config-cache:';
const NATIVE_DESKTOP_SYSTEM_IDS = ['ps2', 'ps3', 'xbox', 'xbox360', 'wiiu', 'vita', 'switch'];
const NATIVE_CATALOG_ONLY_SYSTEM_IDS = ['switch2'];
const NATIVE_DISPLAY_ONLY_SYSTEM_IDS = ['gamecube', 'wii', 'psp', '3ds', 'nes'];

const DosGameProfilesDialog = lazy(() => import('./ConfigManagerDosGameProfilesDialog'));

interface SystemSummary {
  id: string;
  name: string;
}

export function visibleConfigSystems(systems: SystemSummary[]): SystemSummary[] {
  return systems.filter((system) => system.id !== 'neogeo');
}

export function visibleConfigSystemId(systemId: string): string {
  return systemId === 'neogeo' ? 'neogeoaes' : systemId;
}

interface ExtraCore {
  id: string;
  name: string;
  enabled: boolean;
  isDefault: boolean;
  downloaded?: boolean;
  systemIds?: string[];
  variants?: CoreVariants;
}

type DosLaunchBehavior = 'auto_when_clear' | 'always_auto' | 'prefer_menu';
type DosMt32Behavior = 'auto_when_indicated' | 'always_prefer_mt32' | 'disabled';
type DosAudioBehavior = 'prefer_mt32_then_gus_then_sb16' | 'prefer_gus_then_sb16' | 'prefer_sb16' | 'manual_only';
type NeoGeoMode = 'AES';
type DosSblasterType = 'sb16' | 'sbpro2' | 'sbpro' | 'sb2' | 'sb1' | 'gameblaster' | 'none';
type AmigaWHDLoadMode = 'files' | 'hdfs' | 'disabled';

interface CDNCoreStatus {
  systemId: string | null;
  coreName: string;
  variants?: CoreVariants;
}

let cachedSystems: SystemSummary[] | null = null;
let cachedExtraCores: ExtraCore[] | null = null;
let cachedCoreVariants: Record<string, CoreVariants> | null = null;
const cachedConfigs = new Map<string, string>();
const prefetchedSystemIcons = new Set<string>();

function loadAdminCache<T>(key: string): T | null {
  if (typeof window === 'undefined') return null;
  try {
    const storage = key === 'systems' ? window.localStorage : window.sessionStorage;
    const raw = storage.getItem(`${ADMIN_CONFIG_CACHE_PREFIX}${key}`)
      || (key === 'systems' ? window.sessionStorage.getItem(`${ADMIN_CONFIG_CACHE_PREFIX}${key}`) : null);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { expiresAt?: number; value?: T };
    if (!parsed?.expiresAt || parsed.expiresAt < Date.now()) {
      storage.removeItem(`${ADMIN_CONFIG_CACHE_PREFIX}${key}`);
      return null;
    }
    return parsed.value ?? null;
  } catch {
    return null;
  }
}

function saveAdminCache<T>(key: string, value: T): void {
  if (typeof window === 'undefined') return;
  try {
    const storage = key === 'systems' ? window.localStorage : window.sessionStorage;
    storage.setItem(
      `${ADMIN_CONFIG_CACHE_PREFIX}${key}`,
      JSON.stringify({
        expiresAt: Date.now() + ADMIN_CONFIG_CACHE_TTL_MS,
        value,
      }),
    );
  } catch {
    // Ignore sessionStorage write failures and keep the in-memory path.
  }
}

function applyConfigSnapshot(
  configText: string,
  systemId: string,
  setters: {
    setEditorValue: (value: string) => void;
    setPreferredCore: (value: string) => void;
    setPreferredBios: (value: string) => void;
    setThreadsEnabled: (value: boolean) => void;
    setPreferredShader: (value: string) => void;
    setWebgl2Enabled: (value: boolean) => void;
    setVsyncEnabled: (value: boolean) => void;
    setAmigaWHDLoadMode: (value: AmigaWHDLoadMode) => void;
    setNeoGeoMode: (value: NeoGeoMode) => void;
    setDosLaunchBehavior: (value: DosLaunchBehavior) => void;
    setDosMt32Behavior: (value: DosMt32Behavior) => void;
    setDosAudioBehavior: (value: DosAudioBehavior) => void;
    setDosSblasterType: (value: DosSblasterType) => void;
    setFdsLanguageLabelMode: (value: FdsLanguageLabelMode) => void;
    setLoadedConfigSystem: (value: string) => void;
  },
): boolean {
  try {
    const parsed = JSON.parse(configText);
    setters.setEditorValue(configText);
    setters.setPreferredCore(parsed?.defaults?.preferred_core || '');
    setters.setPreferredBios(parsed?.defaults?.preferred_bios || parsed?.defaults?.bios || '');
    setters.setThreadsEnabled(parsed?.defaults?.threads === true);
    setters.setPreferredShader(normalizeRuntimeShaderSelection(parsed?.defaults?.preferred_shader || 'none'));
    setters.setWebgl2Enabled(parsed?.defaults?.webgl2_enabled === true);
    setters.setVsyncEnabled(parsed?.defaults?.vsync_enabled !== false);
    setters.setAmigaWHDLoadMode((parsed?.defaults?.core_options?.amiga_whdload_mode as AmigaWHDLoadMode) || 'files');
    setters.setNeoGeoMode('AES');
    setters.setDosLaunchBehavior((parsed?.defaults?.dos_launch_behavior as DosLaunchBehavior) || 'auto_when_clear');
    setters.setDosMt32Behavior((parsed?.defaults?.dos_mt32_behavior as DosMt32Behavior) || 'auto_when_indicated');
    setters.setDosAudioBehavior((parsed?.defaults?.dos_audio_behavior as DosAudioBehavior) || 'prefer_mt32_then_gus_then_sb16');
    setters.setDosSblasterType((parsed?.defaults?.dos_soundblaster_type as DosSblasterType) || 'sb16');
    setters.setFdsLanguageLabelMode((parsed?.defaults?.fds_language_label_mode as FdsLanguageLabelMode) || 'english');
    setters.setLoadedConfigSystem(systemId);
    return true;
  } catch {
    return false;
  }
}

function normalizeCoreLabel(value: string): string {
  return String(value || '')
    .toLowerCase()
    .replace(/[_\-\s()]/g, '');
}

function extraCoreDisplayName(core: ExtraCore): string {
  const name = core.name || core.id;
  const displayName = normalizeCoreLabel(name) === normalizeCoreLabel(core.id) ? core.id : name;
  return core.id === 'dosbox_core' && !/experimental/i.test(displayName)
    ? `${displayName} (experimental backup)`
    : displayName;
}

/** Build list of available cores for a system from our registry + enabled extra cores */
function getAvailableCores(
  systemId: string,
  enabledExtraCores: ExtraCore[] = [],
  variantMap: Record<string, CoreVariants> = {},
): AvailableCoreOption[] {
  const sys = SYSTEMS[systemId];
  if (!sys) return [];

  const labelForCore = (coreId: string, label: string) => {
    const variants = variantMap[coreId];
    const roleLabel = coreId === 'dosbox_core' && !/experimental/i.test(label)
      ? `${label} (experimental backup)`
      : label;
    const baseLabel = isBetaCore(coreId) && !/\bbeta\b/i.test(roleLabel)
      ? `${roleLabel} (Beta)`
      : roleLabel;
    if (variants?.threadOnly) return `${baseLabel} (threaded only)`;
    if (variants?.threaded && variants?.nonThreaded) return `${baseLabel} (threaded + non-threaded)`;
    return baseLabel;
  };

  const cores: AvailableCoreOption[] = [
    { value: sys.retroarchCore, label: labelForCore(sys.retroarchCore, `${sys.retroarchCore} (default)`), isDefault: true, variants: variantMap[sys.retroarchCore] },
  ];

  if (sys.altCores) {
    for (const alt of sys.altCores) {
      cores.push({ value: alt, label: labelForCore(alt, alt), isDefault: false, variants: variantMap[alt] });
    }
  }

  // Add enabled extra cores that are also downloaded, compatible with this system, and aren't already listed
  const existingIds = new Set(cores.map(c => c.value));
  for (const extra of enabledExtraCores) {
    if (extra.enabled && !extra.isDefault && extra.downloaded !== false && !existingIds.has(extra.id)) {
      // Only show extra cores that are compatible with the selected system
      const isCompatible = extra.systemIds && extra.systemIds.length > 0
        ? extra.systemIds.includes(systemId)
        : false;
      if (isCompatible) {
        cores.push({ value: extra.id, label: labelForCore(extra.id, `${extraCoreDisplayName(extra)} (extra)`), isDefault: false, variants: extra.variants || variantMap[extra.id] });
      }
    }
  }

  return cores;
}

function ConfigRow({
  label,
  description,
  children,
}: {
  label: string;
  description: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex min-h-[58px] flex-col justify-between gap-2 px-3 py-2.5 sm:flex-row sm:items-center sm:gap-5">
      <div className="min-w-0">
        <p className="text-xs font-semibold">{label}</p>
        <p className="mt-0.5 text-[11px] leading-4 text-muted-foreground">{description}</p>
      </div>
      <div className="w-full shrink-0 sm:w-auto">{children}</div>
    </div>
  );
}

function ConfigPaneLoading({ label }: { label: string }) {
  return (
    <div role="status" aria-live="polite" className="space-y-2.5">
      <div className="flex h-11 items-center gap-2.5 rounded-md border border-border bg-background/25 px-3 text-xs text-muted-foreground">
        <RefreshCw className="h-3.5 w-3.5 animate-spin text-cyan-300" />
        Loading {label} settings...
      </div>
      {[3, 3].map((rowCount, sectionIndex) => (
        <div key={sectionIndex} className="overflow-hidden rounded-lg border border-border bg-background/20">
          <div className="h-10 border-b border-border/70 bg-muted/[0.08]" />
          {Array.from({ length: rowCount }, (_, rowIndex) => (
            <div key={rowIndex} className="flex h-[58px] items-center justify-between border-b border-border/50 px-3 last:border-b-0">
              <div className="space-y-2">
                <div className="h-2.5 w-28 animate-pulse rounded-sm bg-muted" />
                <div className="h-2 w-52 max-w-[45vw] animate-pulse rounded-sm bg-muted/60" />
              </div>
              <div className="h-8 w-40 animate-pulse rounded-md bg-muted/60" />
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}

const CorePreferencesPanel = memo(function CorePreferencesPanel({
  selectedSystem,
  selectedLabel,
  availableCores,
  preferredCore,
  onCoreChange,
}: {
  selectedSystem: string;
  selectedLabel: string;
  availableCores: { value: string; label: string; isDefault: boolean; variants?: CoreVariants }[];
  preferredCore: string;
  onCoreChange: (value: string) => void;
}) {
  const hasMultipleCores = availableCores.length > 1;
  const activeCore = availableCores.find((core) => core.value === (preferredCore || availableCores[0]?.value)) || availableCores[0];
  const betaCore = isBetaCore(activeCore?.value || '');

  if (!selectedSystem) return null;

  return (
    <>
      <ConfigRow label="Emulator" description={`Choose the emulator used for ${selectedLabel} games.`}>
        {hasMultipleCores ? (
          <Select value={preferredCore || availableCores[0]?.value || ''} onValueChange={onCoreChange}>
            <SelectTrigger className="h-8 w-full text-xs sm:w-80"><SelectValue /></SelectTrigger>
            <SelectContent><SelectGroup><SelectLabel>Available emulators</SelectLabel>{availableCores.map((core) => <SelectItem key={core.value} value={core.value}>{core.label}</SelectItem>)}</SelectGroup></SelectContent>
          </Select>
        ) : (
          <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground"><Info className="h-3.5 w-3.5" />{availableCores[0]?.label || 'Not available'}</span>
        )}
      </ConfigRow>
      {betaCore && <div className="border-t border-border/60 px-3 py-2 text-[11px] text-amber-300">Beta emulator. Compatibility is still being finalized.</div>}
    </>
  );
});

/** BIOS Preference Panel — for systems with multiple BIOS files */
const BiosPreferencePanel = memo(function BiosPreferencePanel({
  selectedSystem,
  selectedLabel,
  preferredBios,
  onBiosChange,
}: {
  selectedSystem: string;
  selectedLabel: string;
  preferredBios: string;
  onBiosChange: (value: string) => void;
}) {
  const sys = selectedSystem ? SYSTEMS[selectedSystem] : null;
  const biosFiles = sys?.biosFiles || [];

  if (selectedSystem === 'dos') return null;
  if (!selectedSystem || biosFiles.length < 2) return null;

  const requiredBios = biosFiles.filter(b => b.required);
  const optionalBios = biosFiles.filter(b => !b.required);

  if (requiredBios.length < 2 && optionalBios.length === 0) return null;

  return (
    <ConfigRow label="Firmware (BIOS)" description={`Preferred firmware for ${selectedLabel}.`}>
        <Select value={preferredBios || biosFiles[0]?.filename || ''} onValueChange={onBiosChange}>
          <SelectTrigger className="h-8 w-full text-xs sm:w-80">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectGroup>
              <SelectLabel>Available BIOS files</SelectLabel>
              {biosFiles.map((b) => (
                <SelectItem key={b.filename} value={b.filename}>
                  {b.filename} — {b.description}{b.required ? '' : ' (optional)'}
                </SelectItem>
              ))}
            </SelectGroup>
          </SelectContent>
        </Select>
    </ConfigRow>
  );
});

const ShaderPreferencePanel = memo(function ShaderPreferencePanel({
  selectedSystem,
  selectedLabel,
  preferredShader,
  onShaderChange,
}: {
  selectedSystem: string;
  selectedLabel: string;
  preferredShader: string;
  onShaderChange: (value: string) => void;
}) {
  const shaderOptions = useMemo(() => getRuntimeShaderPresets(selectedSystem), [selectedSystem]);

  if (!selectedSystem) return null;

  return (
    <ConfigRow label="Gameplay shader" description={`Visual filter used when ${selectedLabel} games start.`}>
        <Select value={preferredShader || 'none'} onValueChange={onShaderChange}>
          <SelectTrigger className="h-8 w-full text-xs sm:w-80">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectGroup>
              <SelectLabel>Gameplay shaders</SelectLabel>
              {shaderOptions.map((preset) => (
                <SelectItem key={preset.id} value={getRuntimeShaderPresetValue(preset)}>
                  {getRuntimeShaderPresetDisplayName(preset)}
                </SelectItem>
              ))}
            </SelectGroup>
          </SelectContent>
        </Select>
    </ConfigRow>
  );
});

const AMIGA_WHDLOAD_MODE_OPTIONS: { value: AmigaWHDLoadMode; label: string; description: string }[] = [
  {
    value: 'files',
    label: 'Files (current default)',
    description: 'Use PUAE files-mode WHDLoad handling for Amiga ZIP installs. This is the current live floor for the ZIP or WHDLoad lane.',
  },
  {
    value: 'hdfs',
    label: 'HDFs',
    description: 'Ask PUAE to stage Amiga ZIP installs through HDF-style handling. Keep this for bounded compatibility testing only.',
  },
  {
    value: 'disabled',
    label: 'Disabled',
    description: 'Disable PUAE WHDLoad helper handling for Amiga ZIP installs. ADF and grouped multi-disk ADF launches are unaffected.',
  },
];

const AmigaCoreOptionsPanel = memo(function AmigaCoreOptionsPanel({
  selectedSystem,
  amigaWHDLoadMode,
  onAmigaWHDLoadModeChange,
}: {
  selectedSystem: string;
  amigaWHDLoadMode: AmigaWHDLoadMode;
  onAmigaWHDLoadModeChange: (value: AmigaWHDLoadMode) => void;
}) {
  if (selectedSystem !== 'amiga') return null;
  const modeOption = AMIGA_WHDLOAD_MODE_OPTIONS.find((option) => option.value === amigaWHDLoadMode) || AMIGA_WHDLOAD_MODE_OPTIONS[0];

  return (
    <ConfigRow label="WHDLoad ZIP mode" description={modeOption.description}>
          <Select value={amigaWHDLoadMode} onValueChange={(value) => onAmigaWHDLoadModeChange(value as AmigaWHDLoadMode)}>
            <SelectTrigger className="h-8 w-full text-xs sm:w-80">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectGroup>
                <SelectLabel>WHDLoad handling</SelectLabel>
                {AMIGA_WHDLOAD_MODE_OPTIONS.map((option) => (
                  <SelectItem key={option.value} value={option.value}>
                    {option.label}
                  </SelectItem>
                ))}
              </SelectGroup>
            </SelectContent>
          </Select>
    </ConfigRow>
  );
});

const NeoGeoModePanel = memo(function NeoGeoModePanel({
  selectedSystem,
}: {
  selectedSystem: string;
}) {
  if (selectedSystem !== 'neogeoaes') return null;
  return (
    <ConfigRow label="Hardware mode" description="Neo Geo uses the AES home-console BIOS and matching game mode.">
      <span className="text-sm text-foreground">AES home console</span>
    </ConfigRow>
  );
});

const FDS_LANGUAGE_LABEL_OPTIONS: { value: FdsLanguageLabelMode; label: string; description: string }[] = [
  {
    value: 'none',
    label: 'No language labels',
    description: 'Keep the FDS wheel clean and show no language watermark on either version.',
  },
  {
    value: 'english',
    label: 'English translations only',
    description: 'Show an English Translation watermark on translated dumps while leaving Japanese originals unmarked.',
  },
  {
    value: 'both',
    label: 'English and Japanese',
    description: 'Label translated dumps as English Translation and Japanese originals as Japanese.',
  },
];

const FdsLanguageLabelsPanel = memo(function FdsLanguageLabelsPanel({
  selectedSystem,
  mode,
  onModeChange,
}: {
  selectedSystem: string;
  mode: FdsLanguageLabelMode;
  onModeChange: (value: FdsLanguageLabelMode) => void;
}) {
  if (selectedSystem !== 'fds') return null;
  const selectedOption = FDS_LANGUAGE_LABEL_OPTIONS.find((option) => option.value === mode)
    || FDS_LANGUAGE_LABEL_OPTIONS[1];

  return (
    <ConfigRow label="Language labels" description={selectedOption.description}>
          <Select value={mode} onValueChange={(value) => onModeChange(value as FdsLanguageLabelMode)}>
            <SelectTrigger className="h-8 w-full text-xs sm:w-80" aria-label="FDS language watermark">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectGroup>
                <SelectLabel>Language labels</SelectLabel>
                {FDS_LANGUAGE_LABEL_OPTIONS.map((option) => (
                  <SelectItem key={option.value} value={option.value}>
                    {option.label}
                  </SelectItem>
                ))}
              </SelectGroup>
            </SelectContent>
          </Select>
    </ConfigRow>
  );
});

const WebglPreferencePanel = memo(function WebglPreferencePanel({
  selectedSystem,
  selectedLabel,
  webgl2Enabled,
  onToggle,
}: {
  selectedSystem: string;
  selectedLabel: string;
  webgl2Enabled: boolean;
  onToggle: (checked: boolean) => void;
}) {
  if (!selectedSystem) return null;

  return (
    <ConfigRow label="Renderer" description={`Prefer the newer renderer for ${selectedLabel} where supported.`}>
      <div className="flex items-center justify-end gap-2"><span className="text-xs text-muted-foreground">WebGL 2</span><Switch checked={webgl2Enabled} onCheckedChange={onToggle} aria-label="Prefer WebGL2" /></div>
    </ConfigRow>
  );
});

const VsyncPreferencePanel = memo(function VsyncPreferencePanel({
  selectedSystem,
  vsyncEnabled,
  onToggle,
}: {
  selectedSystem: string;
  vsyncEnabled: boolean;
  onToggle: (checked: boolean) => void;
}) {
  if (!selectedSystem) return null;

  const nativeDesktopAlsoConfigured = NATIVE_DISPLAY_ONLY_SYSTEM_IDS.includes(selectedSystem);

  return (
    <ConfigRow
      label={nativeDesktopAlsoConfigured ? 'Browser VSync' : 'VSync'}
      description={nativeDesktopAlsoConfigured ? 'Reduce visible tearing in the browser player.' : 'Reduce visible tearing during gameplay.'}
    >
      <Switch checked={vsyncEnabled} onCheckedChange={onToggle} aria-label={nativeDesktopAlsoConfigured ? 'Enable browser VSync by default' : 'Enable VSync by default'} />
    </ConfigRow>
  );
});

const JsonEditorPanel = memo(function JsonEditorPanel({
  selectedLabel,
  editorValue,
  onChange,
}: {
  selectedLabel: string;
  editorValue: string;
  onChange: (value: string) => void;
}) {
  if (!selectedLabel && !editorValue) {
    return (
      <div className="flex min-h-32 items-center justify-center rounded-md border border-dashed border-border p-6 text-center">
        <div className="max-w-sm space-y-2">
          <div className="mx-auto flex h-8 w-8 items-center justify-center rounded-md bg-muted text-muted-foreground">
            <FileJson className="h-5 w-5" />
          </div>
          <p className="text-sm font-medium">No system config selected</p>
          <p className="text-xs leading-relaxed text-muted-foreground">
            Choose a system above to load its guided preferences and advanced JSON.
          </p>
        </div>
      </div>
    );
  }

  return (
    <Textarea
      value={editorValue}
      onChange={(event) => onChange(event.target.value)}
      placeholder="Select a system to load its config"
      className="min-h-72 font-mono text-xs"
      aria-label={`Advanced JSON for ${selectedLabel || 'selected system'}`}
    />
  );
});

const DOS_LAUNCH_BEHAVIOR_OPTIONS: { value: DosLaunchBehavior; label: string; description: string }[] = [
  {
    value: 'auto_when_clear',
    label: 'Auto-launch when clear',
    description: 'Generate DOSBOX.BAT only when the best launch target is obvious. Otherwise keep the DOSBox Pure start menu.',
  },
  {
    value: 'always_auto',
    label: 'Always auto-launch',
    description: 'Always synthesize a DOSBOX.BAT launcher, even when the best target is only heuristic.',
  },
  {
    value: 'prefer_menu',
    label: 'Prefer start menu',
    description: 'Only synthesize a launcher for the titles that clearly need one. Leave the DOSBox Pure start menu visible for the rest.',
  },
];

const DOS_MT32_BEHAVIOR_OPTIONS: { value: DosMt32Behavior; label: string; description: string }[] = [
  {
    value: 'auto_when_indicated',
    label: 'Auto when indicated',
    description: 'Expose MT-32 ROMs and automatically prefer them only when the package strongly indicates MT-32 usage.',
  },
  {
    value: 'always_prefer_mt32',
    label: 'Always prefer MT-32',
    description: 'Always ask DOSBox Pure to prefer MT-32 when the ROMs are available.',
  },
  {
    value: 'disabled',
    label: 'Disabled',
    description: 'Do not auto-prefer MT-32. Leave MIDI selection entirely manual.',
  },
];

const DOS_AUDIO_BEHAVIOR_OPTIONS: { value: DosAudioBehavior; label: string; description: string }[] = [
  {
    value: 'prefer_mt32_then_gus_then_sb16',
    label: 'MT-32, then GUS, then SB16',
    description: 'Prefer MT-32 when ROMs are present, otherwise prefer a Gravis Ultrasound branch when the package exposes one, then fall back to SoundBlaster.',
  },
  {
    value: 'prefer_gus_then_sb16',
    label: 'GUS, then SB16',
    description: 'Skip MT-32 auto-selection and prefer a Gravis Ultrasound branch when available, otherwise fall back to SoundBlaster.',
  },
  {
    value: 'prefer_sb16',
    label: 'SoundBlaster only',
    description: 'Do not auto-select MT-32 or GUS. Prefer SoundBlaster-style startup branches and DOSBox Pure SoundBlaster emulation.',
  },
  {
    value: 'manual_only',
    label: 'Manual / package menu',
    description: 'Do not auto-pick an audio branch. Leave package-specific sound menus and startup scripts alone.',
  },
];

const DOS_SBLASTER_TYPE_OPTIONS: { value: DosSblasterType; label: string; description: string }[] = [
  { value: 'sb16', label: 'SoundBlaster 16', description: 'Best general default for late DOS games.' },
  { value: 'sbpro2', label: 'SoundBlaster Pro 2', description: 'Stereo Pro option for some older titles.' },
  { value: 'sbpro', label: 'SoundBlaster Pro', description: 'Earlier Pro compatibility mode.' },
  { value: 'sb2', label: 'SoundBlaster 2.0', description: 'Older compatibility target for early DOS games.' },
  { value: 'sb1', label: 'SoundBlaster 1.0', description: 'Use only for very picky early titles.' },
  { value: 'gameblaster', label: 'GameBlaster', description: 'CMS / GameBlaster compatibility mode.' },
  { value: 'none', label: 'None', description: 'Disable SoundBlaster emulation.' },
];

const DOS_PROFILE_PATCH_KEYS: Array<keyof DosGameProfilePayload> = [
  'preferred_core',
  'preferred_shader',
  'webgl2_enabled',
  'vsync_enabled',
  'dos_default_boot_media',
  'dos_launch_behavior',
  'dos_optical_startup_style',
  'dos_mt32_behavior',
  'dos_audio_behavior',
  'dos_soundblaster_type',
  'dos_cpu_core',
  'dos_cpu_type',
  'dos_cycles',
  'dos_memory_size',
  'dos_menu_time',
  'dos_conf',
];

const DosLaunchPanel = memo(function DosLaunchPanel({
  selectedSystem,
  dosLaunchBehavior,
  dosMt32Behavior,
  dosAudioBehavior,
  dosSblasterType,
  availableCores,
  onProfileSaved,
  onDosLaunchBehaviorChange,
  onDosMt32BehaviorChange,
  onDosAudioBehaviorChange,
  onDosSblasterTypeChange,
}: {
  selectedSystem: string;
  dosLaunchBehavior: DosLaunchBehavior;
  dosMt32Behavior: DosMt32Behavior;
  dosAudioBehavior: DosAudioBehavior;
  dosSblasterType: DosSblasterType;
  availableCores: AvailableCoreOption[];
  onProfileSaved: (gameKey: string, profile: DosGameProfilePayload) => Promise<void> | void;
  onDosLaunchBehaviorChange: (value: DosLaunchBehavior) => void;
  onDosMt32BehaviorChange: (value: DosMt32Behavior) => void;
  onDosAudioBehaviorChange: (value: DosAudioBehavior) => void;
  onDosSblasterTypeChange: (value: DosSblasterType) => void;
}) {
  const [profilesOpen, setProfilesOpen] = useState(false);
  if (selectedSystem !== 'dos') return null;

  const launchOption = DOS_LAUNCH_BEHAVIOR_OPTIONS.find((option) => option.value === dosLaunchBehavior) || DOS_LAUNCH_BEHAVIOR_OPTIONS[0];
  const mt32Option = DOS_MT32_BEHAVIOR_OPTIONS.find((option) => option.value === dosMt32Behavior) || DOS_MT32_BEHAVIOR_OPTIONS[0];
  const audioOption = DOS_AUDIO_BEHAVIOR_OPTIONS.find((option) => option.value === dosAudioBehavior) || DOS_AUDIO_BEHAVIOR_OPTIONS[0];
  const sblasterOption = DOS_SBLASTER_TYPE_OPTIONS.find((option) => option.value === dosSblasterType) || DOS_SBLASTER_TYPE_OPTIONS[0];

  return (
    <div className="divide-y divide-border/60">
      <div className="flex flex-col justify-between gap-2 px-3 py-2.5 sm:flex-row sm:items-center">
        <div><p className="text-xs font-semibold">DOS game settings</p><p className="mt-0.5 text-[11px] text-muted-foreground">Override DOS defaults for one game.</p></div>
        <Button variant="outline" size="sm" className="h-8" onClick={() => setProfilesOpen(true)}><Gamepad2 className="mr-1.5 h-3.5 w-3.5" />Manage game settings</Button>
      </div>
      <ConfigRow label="Start behavior" description="Choose how DOS games open by default.">
          <Select value={launchOption.value} onValueChange={(value) => onDosLaunchBehaviorChange(value as DosLaunchBehavior)}>
            <SelectTrigger className="h-8 w-full text-xs sm:w-80">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectGroup>
                <SelectLabel>Launch behavior</SelectLabel>
                {DOS_LAUNCH_BEHAVIOR_OPTIONS.map((option) => (
                  <SelectItem key={option.value} value={option.value}>
                    {option.label}
                  </SelectItem>
                ))}
              </SelectGroup>
            </SelectContent>
          </Select>
      </ConfigRow>
      <ConfigRow label="Music and MIDI" description="Choose when compatible games use MT-32 audio.">
          <Select value={mt32Option.value} onValueChange={(value) => onDosMt32BehaviorChange(value as DosMt32Behavior)}>
            <SelectTrigger className="h-8 w-full text-xs sm:w-80">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectGroup>
                <SelectLabel>MT-32 behavior</SelectLabel>
                {DOS_MT32_BEHAVIOR_OPTIONS.map((option) => (
                  <SelectItem key={option.value} value={option.value}>
                    {option.label}
                  </SelectItem>
                ))}
              </SelectGroup>
            </SelectContent>
          </Select>
      </ConfigRow>
      <ConfigRow label="Audio priority" description="Select the default sound-device order.">
          <Select value={audioOption.value} onValueChange={(value) => onDosAudioBehaviorChange(value as DosAudioBehavior)}>
            <SelectTrigger className="h-8 w-full text-xs sm:w-80">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectGroup>
                <SelectLabel>Audio priority</SelectLabel>
                {DOS_AUDIO_BEHAVIOR_OPTIONS.map((option) => (
                  <SelectItem key={option.value} value={option.value}>
                    {option.label}
                  </SelectItem>
                ))}
              </SelectGroup>
            </SelectContent>
          </Select>
      </ConfigRow>
      <ConfigRow label="SoundBlaster model" description="Default SoundBlaster device for compatible games.">
          <Select value={sblasterOption.value} onValueChange={(value) => onDosSblasterTypeChange(value as DosSblasterType)}>
            <SelectTrigger className="h-8 w-full text-xs sm:w-80">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectGroup>
                <SelectLabel>SoundBlaster type</SelectLabel>
                {DOS_SBLASTER_TYPE_OPTIONS.map((option) => (
                  <SelectItem key={option.value} value={option.value}>
                    {option.label}
                  </SelectItem>
                ))}
              </SelectGroup>
            </SelectContent>
          </Select>
      </ConfigRow>
      <Suspense fallback={null}>
        {profilesOpen ? (
          <DosGameProfilesDialog
            open={profilesOpen}
            onOpenChange={setProfilesOpen}
            availableCores={availableCores}
            onProfileSaved={onProfileSaved}
          />
        ) : null}
      </Suspense>
    </div>
  );
});

export default function ConfigManager() {
  const systemRegistry = useMemo(() => getAllSystems(), []);
  const systemRegistryById = useMemo(
    () => Object.fromEntries(systemRegistry.map((system) => [system.id, system])),
    [systemRegistry],
  );
  const [searchParams, setSearchParams] = useSearchParams();
  const [systems, setSystems] = useState<SystemSummary[]>(() => visibleConfigSystems(cachedSystems || loadAdminCache<SystemSummary[]>('systems') || systemRegistry));
  const [systemsLoading, setSystemsLoading] = useState(!cachedSystems && !loadAdminCache<SystemSummary[]>('systems'));
  const [systemsLoadError, setSystemsLoadError] = useState(false);
  const [selectedSystem, setSelectedSystem] = useState(visibleConfigSystemId(searchParams.get('system') || systems[0]?.id || ''));
  const [systemSearch, setSystemSearch] = useState('');
  const [editorValue, setEditorValue] = useState('');
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [preferredCore, setPreferredCore] = useState<string>('');
  const [threadsEnabled, setThreadsEnabled] = useState(false);
  const [preferredBios, setPreferredBios] = useState<string>('');
  const [preferredShader, setPreferredShader] = useState<string>('none');
  const [webgl2Enabled, setWebgl2Enabled] = useState(false);
  const [vsyncEnabled, setVsyncEnabled] = useState(true);
  const [amigaWHDLoadMode, setAmigaWHDLoadMode] = useState<AmigaWHDLoadMode>('files');
  const [neoGeoMode, setNeoGeoMode] = useState<NeoGeoMode>('AES');
  const [dosLaunchBehavior, setDosLaunchBehavior] = useState<DosLaunchBehavior>('auto_when_clear');
  const [dosMt32Behavior, setDosMt32Behavior] = useState<DosMt32Behavior>('auto_when_indicated');
  const [dosAudioBehavior, setDosAudioBehavior] = useState<DosAudioBehavior>('prefer_mt32_then_gus_then_sb16');
  const [dosSblasterType, setDosSblasterType] = useState<DosSblasterType>('sb16');
  const [fdsLanguageLabelMode, setFdsLanguageLabelMode] = useState<FdsLanguageLabelMode>('english');
  const [loadedConfigSystem, setLoadedConfigSystem] = useState('');
  const [extraCores, setExtraCores] = useState<ExtraCore[]>([]);
  const [coreVariants, setCoreVariants] = useState<Record<string, CoreVariants>>({});
  const [desktopRefreshKey, setDesktopRefreshKey] = useState(0);
  const loadRequestRef = useRef(0);
  const loadAbortRef = useRef<AbortController | null>(null);
  const initialSystemParamRef = useRef(visibleConfigSystemId(searchParams.get('system') || ''));
  const deferredSystemSearch = useDeferredValue(systemSearch);
  const applySnapshot = useCallback((configText: string, systemId: string) => applyConfigSnapshot(configText, systemId, {
    setEditorValue,
    setPreferredCore,
    setPreferredBios,
    setThreadsEnabled,
    setPreferredShader,
    setWebgl2Enabled,
    setVsyncEnabled,
    setAmigaWHDLoadMode,
    setNeoGeoMode,
    setDosLaunchBehavior,
    setDosMt32Behavior,
    setDosAudioBehavior,
    setDosSblasterType,
    setFdsLanguageLabelMode,
    setLoadedConfigSystem,
  }), []);

  // Fetch enabled extra cores
  useEffect(() => {
    const bootstrappedExtraCores = cachedExtraCores || loadAdminCache<ExtraCore[]>('extra-cores');
    const bootstrappedCoreVariants = cachedCoreVariants || loadAdminCache<Record<string, CoreVariants>>('core-variants');
    if (bootstrappedExtraCores) {
      cachedExtraCores = bootstrappedExtraCores;
      setExtraCores(bootstrappedExtraCores);
    }
    if (bootstrappedCoreVariants) {
      cachedCoreVariants = bootstrappedCoreVariants;
      setCoreVariants(bootstrappedCoreVariants);
    }

    let cancelled = false;
    const controller = new AbortController();
    const mergeVariants = (variants: Record<string, CoreVariants>) => {
      if (cancelled || Object.keys(variants).length === 0) return;
      setCoreVariants((current) => {
        const next = { ...current, ...variants };
        cachedCoreVariants = next;
        saveAdminCache('core-variants', next);
        return next;
      });
    };

    void fetch(`${API_BASE}/api/admin/extra-cores`, { cache: 'no-store', signal: controller.signal })
      .then((response) => response.ok ? response.json() : null)
      .then((data) => {
        if (cancelled || !data) return;
        const cores = data?.success ? data.cores : data;
        const enabledExtras = Array.isArray(cores) ? cores.filter((c: ExtraCore) => c.enabled) : [];
        cachedExtraCores = enabledExtras;
        setExtraCores(enabledExtras);
        saveAdminCache('extra-cores', enabledExtras);
        const variants: Record<string, CoreVariants> = {};
        for (const core of enabledExtras) {
          if (core.id && core.variants) variants[core.id] = core.variants;
        }
        mergeVariants(variants);
      })
      .catch(() => {});

    void fetch(`${API_BASE}/api/admin/cdn-core-status`, { cache: 'no-store', signal: controller.signal })
      .then((response) => response.ok ? response.json() : null)
      .then((status) => {
        if (cancelled || !status?.success || !Array.isArray(status.cores)) return;
        const variants: Record<string, CoreVariants> = {};
        for (const core of status.cores as CDNCoreStatus[]) {
          if (core.coreName && core.variants) variants[core.coreName] = core.variants;
        }
        mergeVariants(variants);
      })
      .catch(() => {});

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, []);

  const selectedLabel = useMemo(
    () => systems.find((system) => system.id === selectedSystem)?.name || systemRegistryById[selectedSystem]?.name || selectedSystem,
    [selectedSystem, systemRegistryById, systems],
  );
  const filteredSystems = useMemo(() => {
    const query = deferredSystemSearch.trim().toLowerCase();
    if (!query) return systems;
    return systems.filter((system) => (
      system.name.toLowerCase().includes(query) || system.id.toLowerCase().includes(query)
    ));
  }, [deferredSystemSearch, systems]);

  useEffect(() => {
    let cancelled = false;
    const pending = systems.slice(12)
      .map((system) => PLATFORM_ICONS[system.id])
      .filter((url): url is string => Boolean(url) && !prefetchedSystemIcons.has(url));
    if (pending.length === 0) return;
    const prefetch = async () => {
      const worker = async () => {
        while (!cancelled && pending.length > 0) {
          const url = pending.shift();
          if (!url || prefetchedSystemIcons.has(url)) continue;
          prefetchedSystemIcons.add(url);
          await new Promise<void>((resolve) => {
            const icon = new Image();
            const done = () => {
              window.clearTimeout(timeout);
              icon.onload = icon.onerror = null;
              resolve();
            };
            const timeout = window.setTimeout(done, 5000);
            icon.onload = icon.onerror = done;
            icon.src = url;
          });
        }
      };
      await Promise.all(Array.from({ length: 4 }, worker));
    };
    const idle = window.requestIdleCallback?.(() => { void prefetch(); });
    if (idle === undefined) void prefetch();
    return () => {
      cancelled = true;
      if (idle !== undefined) window.cancelIdleCallback(idle);
    };
  }, [systems]);

  const availableCores = useMemo(() => getAvailableCores(selectedSystem, extraCores, coreVariants), [selectedSystem, extraCores, coreVariants]);
  const systemDef = selectedSystem ? SYSTEMS[selectedSystem] : null;
  const selectedCoreId = preferredCore || availableCores[0]?.value || systemDef?.retroarchCore || '';
  const selectedCoreVariants = selectedCoreId ? coreVariants[selectedCoreId] : undefined;
  const supportsThreads = Boolean(selectedCoreVariants?.threaded || selectedCoreVariants?.threadOnly);

  useEffect(() => {
    let cancelled = false;
    const controller = new AbortController();
    const bootstrappedSystems = cachedSystems || loadAdminCache<SystemSummary[]>('systems');
    if (bootstrappedSystems) {
      const visibleSystems = visibleConfigSystems(bootstrappedSystems);
      cachedSystems = visibleSystems;
      setSystems(visibleSystems);
      setSelectedSystem((current) => visibleConfigSystemId(current) || initialSystemParamRef.current || visibleSystems[0]?.id || '');
    }

    fetch(`${API_BASE}/api/systems`, { cache: 'no-store', signal: controller.signal })
      .then((res) => {
        if (!res.ok) throw new Error(`Server returned ${res.status}`);
        return res.json();
      })
      .then((data) => {
        if (cancelled) return;
        const configuredSystems = Array.isArray(data)
          ? data
              .map((system: SystemSummary) => ({
                ...system,
                name: systemRegistryById[system.id]?.name || system.name || system.id,
              }))
          : [];
        const nativeSystems = [...NATIVE_DESKTOP_SYSTEM_IDS, ...NATIVE_CATALOG_ONLY_SYSTEM_IDS]
          .filter((id) => systemRegistryById[id] && !configuredSystems.some((system: SystemSummary) => system.id === id))
          .map((id) => ({ id, name: systemRegistryById[id].name }));
        const friendlySystems = visibleConfigSystems([...configuredSystems, ...nativeSystems])
          .sort((a: SystemSummary, b: SystemSummary) => a.name.localeCompare(b.name));
        cachedSystems = friendlySystems;
        setSystems(friendlySystems);
        setSystemsLoading(false);
        setSystemsLoadError(false);
        saveAdminCache('systems', friendlySystems);
        setSelectedSystem((current) => {
          if (current && friendlySystems.some((system: SystemSummary) => system.id === current)) return current;
          const querySystem = initialSystemParamRef.current;
          if (querySystem && friendlySystems.some((system: SystemSummary) => system.id === querySystem)) return querySystem;
          const next = friendlySystems[0]?.id || '';
          if (next) setSearchParams({ system: next });
          return next;
        });
      })
      .catch((error) => {
        if (!cancelled && (error as { name?: string })?.name !== 'AbortError') {
          setSystemsLoadError(true);
        }
        if (!cancelled) setSystemsLoading(false);
      });
    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [setSearchParams, systemRegistryById]);

  const loadConfig = useCallback(async (systemId: string) => {
    if (!systemId) return;
    if (NATIVE_DESKTOP_SYSTEM_IDS.includes(systemId) || NATIVE_CATALOG_ONLY_SYSTEM_IDS.includes(systemId)) {
      loadAbortRef.current?.abort();
      loadRequestRef.current += 1;
      setEditorValue('');
      setLoadedConfigSystem(systemId);
      setLoadError('');
      setLoading(false);
      setDirty(false);
      setDesktopRefreshKey((current) => current + 1);
      return;
    }
    loadAbortRef.current?.abort();
    const controller = new AbortController();
    loadAbortRef.current = controller;
    const requestId = ++loadRequestRef.current;
    const cachedConfig = cachedConfigs.get(systemId) || loadAdminCache<string>(`config:${systemId}`);
    const hydratedFromCache = cachedConfig ? applySnapshot(cachedConfig, systemId) : false;
    if (hydratedFromCache) setDirty(false);
    if (cachedConfig) cachedConfigs.set(systemId, cachedConfig);
    if (!hydratedFromCache) {
      setEditorValue('');
      setLoadedConfigSystem('');
    }
    setLoadError('');
    setLoading(true);
    try {
      const res = await fetch(`${API_BASE}/api/config/${systemId}`, { cache: 'no-store', signal: controller.signal });
      if (!res.ok) throw new Error(`Server returned ${res.status}`);
      const data = await res.json();
      if (loadRequestRef.current !== requestId) return;
      const text = JSON.stringify(data, null, 2);
      cachedConfigs.set(systemId, text);
      saveAdminCache(`config:${systemId}`, text);
      applySnapshot(text, systemId);
      setDirty(false);
    } catch (error) {
      if (loadRequestRef.current !== requestId || (error as { name?: string })?.name === 'AbortError') return;
      if (!hydratedFromCache) {
        setEditorValue('');
        setLoadedConfigSystem('');
      }
      const message = error instanceof Error ? error.message : 'Unknown error';
      setLoadError(message);
      toast({
        title: 'Failed to load config',
        description: message,
        variant: 'destructive',
      });
    } finally {
      if (loadRequestRef.current === requestId) setLoading(false);
    }
  }, [applySnapshot]);

  useEffect(() => () => {
    loadRequestRef.current += 1;
    loadAbortRef.current?.abort();
  }, []);

  useEffect(() => {
    if (selectedSystem) {
      loadConfig(selectedSystem);
    }
  }, [loadConfig, selectedSystem]);

  const saveConfig = useCallback(async () => {
    if (!selectedSystem) return;
    setSaving(true);
    try {
      const parsed = JSON.parse(editorValue);
      parsed.defaults = parsed.defaults || {};
      if (preferredCore) {
        parsed.defaults.preferred_core = preferredCore;
      } else if (parsed.defaults) {
        delete parsed.defaults.preferred_core;
      }
      if (preferredBios) {
        parsed.defaults.bios = preferredBios;
        parsed.defaults.preferred_bios = preferredBios;
      } else {
        delete parsed.defaults.bios;
        delete parsed.defaults.preferred_bios;
      }
      const effectiveThreads = Boolean(selectedCoreVariants?.threadOnly || (supportsThreads && threadsEnabled));
      if (supportsThreads || selectedCoreVariants?.threadOnly) {
        parsed.defaults.threads = effectiveThreads;
      } else {
        delete parsed.defaults.threads;
      }
      if (preferredShader && preferredShader !== 'none') {
        parsed.defaults.preferred_shader = normalizeRuntimeShaderSelection(preferredShader);
      } else {
        delete parsed.defaults.preferred_shader;
      }
      if (webgl2Enabled) {
        parsed.defaults.webgl2_enabled = true;
      } else {
        delete parsed.defaults.webgl2_enabled;
      }
      if (vsyncEnabled) {
        delete parsed.defaults.vsync_enabled;
      } else {
        parsed.defaults.vsync_enabled = false;
      }
      if (selectedSystem === 'amiga') {
        parsed.defaults.core_options = parsed.defaults.core_options && typeof parsed.defaults.core_options === 'object'
          ? parsed.defaults.core_options
          : {};
        parsed.defaults.core_options.amiga_whdload_mode = amigaWHDLoadMode;
      } else if (parsed.defaults.core_options && typeof parsed.defaults.core_options === 'object') {
        delete parsed.defaults.core_options.amiga_whdload_mode;
        if (Object.keys(parsed.defaults.core_options).length === 0) {
          delete parsed.defaults.core_options;
        }
      }
      if (selectedSystem === 'neogeoaes') {
        parsed.defaults.core_options = parsed.defaults.core_options && typeof parsed.defaults.core_options === 'object'
          ? parsed.defaults.core_options : {};
        parsed.defaults.core_options['fbneo-neogeo-mode'] = neoGeoMode;
      }
      if (selectedSystem === 'dos') {
        parsed.defaults.dos_launch_behavior = dosLaunchBehavior;
        parsed.defaults.dos_mt32_behavior = dosMt32Behavior;
        parsed.defaults.dos_audio_behavior = dosAudioBehavior;
        parsed.defaults.dos_soundblaster_type = dosSblasterType;
      } else {
        delete parsed.defaults.dos_launch_behavior;
        delete parsed.defaults.dos_mt32_behavior;
        delete parsed.defaults.dos_audio_behavior;
        delete parsed.defaults.dos_soundblaster_type;
      }
      if (selectedSystem === 'fds') {
        parsed.defaults.fds_language_label_mode = fdsLanguageLabelMode;
      } else {
        delete parsed.defaults.fds_language_label_mode;
      }
      setEditorValue(JSON.stringify(parsed, null, 2));
      const res = await fetch(`${API_BASE}/api/admin/config/${selectedSystem}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(parsed),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data?.error || `Server returned ${res.status}`);
      }
      cachedConfigs.delete(selectedSystem);
      await loadConfig(selectedSystem);
      setDirty(false);
      toast({ title: 'Config saved', description: `${selectedLabel} config updated.` });
    } catch (error) {
      toast({
        title: 'Save failed',
        description: error instanceof Error ? error.message : 'Unknown error',
        variant: 'destructive',
      });
    } finally {
      setSaving(false);
    }
  }, [editorValue, selectedLabel, selectedSystem, preferredCore, preferredBios, preferredShader, webgl2Enabled, vsyncEnabled, amigaWHDLoadMode, neoGeoMode, dosLaunchBehavior, dosMt32Behavior, dosAudioBehavior, dosSblasterType, fdsLanguageLabelMode, threadsEnabled, selectedCoreVariants?.threadOnly, supportsThreads, loadConfig]);

  const handleCoreChange = useCallback((value: string) => {
    setPreferredCore(value === availableCores[0]?.value ? '' : value);
    setDirty(true);
    const nextVariants = coreVariants[value];
    if (nextVariants?.threadOnly) {
      setThreadsEnabled(true);
    } else if (!nextVariants?.threaded) {
      setThreadsEnabled(false);
    }
  }, [availableCores, coreVariants]);

  const handleThreadsToggle = useCallback((checked: boolean) => {
    setThreadsEnabled(checked);
    setDirty(true);
  }, []);

  const handleWebgl2Toggle = useCallback((checked: boolean) => {
    setWebgl2Enabled(checked);
    setDirty(true);
  }, []);

  const handleVsyncToggle = useCallback((checked: boolean) => {
    setVsyncEnabled(checked);
    setDirty(true);
  }, []);

  const handleDosProfileSaved = useCallback(async (gameKey: string, profile: DosGameProfilePayload) => {
    setDirty(true);
    setEditorValue((current) => {
      try {
        const parsed = JSON.parse(current || '{}');
        parsed.items = parsed.items && typeof parsed.items === 'object' ? parsed.items : {};
        parsed.items[gameKey] = parsed.items[gameKey] && typeof parsed.items[gameKey] === 'object'
          ? parsed.items[gameKey]
          : { title: gameKey };
        for (const key of DOS_PROFILE_PATCH_KEYS) {
          delete parsed.items[gameKey][key];
        }
        Object.assign(parsed.items[gameKey], profile);
        const nextValue = JSON.stringify(parsed, null, 2);
        cachedConfigs.set('dos', nextValue);
        saveAdminCache('config:dos', nextValue);
        return nextValue;
      } catch {
        return current;
      }
    });
  }, []);

  return (
    <div className="w-full min-w-0 space-y-4">
      <header>
        <h1 className="text-2xl font-bold tracking-tight">Emulator settings</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Choose a system and set its emulator, firmware, video, and startup defaults.
        </p>
      </header>

      <section className="grid min-h-[600px] overflow-hidden rounded-lg border border-border bg-card/80 md:h-[calc(100dvh-10rem)] md:min-h-[38rem] md:grid-cols-[17rem_minmax(0,1fr)]">
        <aside className="grid min-h-0 grid-rows-[44px_57px_minmax(0,1fr)] border-b border-border bg-background/20 md:border-b-0 md:border-r">
          <div className="flex items-center justify-between border-b border-border/70 px-3">
            <h2 className="text-xs font-semibold">Systems</h2>
            <span className="text-[10px] tabular-nums text-muted-foreground">{systemsLoading ? 'Loading...' : `${systems.length} systems`}</span>
          </div>
          <label className="relative border-b border-border/70 p-2.5">
            <Search className="pointer-events-none absolute left-5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={systemSearch}
              onChange={(event) => setSystemSearch(event.target.value)}
              placeholder="Search systems"
              aria-label="Search systems"
              className="h-8 pl-8 text-xs"
            />
          </label>
          <nav className="min-h-0 max-h-72 overflow-y-auto md:max-h-none" aria-label="Emulator systems">
            {systemsLoadError ? <p role="status" className="border-b border-border/45 px-2.5 py-2 text-[11px] text-amber-300">Live inventory unavailable; showing known systems.</p> : null}
            {filteredSystems.length ? filteredSystems.map((system, index) => (
              <button
                key={system.id}
                type="button"
                onClick={() => {
                  setDirty(false);
                  setSelectedSystem(system.id);
                  setSearchParams({ system: system.id });
                }}
                aria-current={selectedSystem === system.id ? 'page' : undefined}
                className={`grid min-h-12 w-full grid-cols-[2rem_minmax(0,1fr)] items-center gap-2 border-l-2 border-b border-border/45 px-2.5 text-left text-xs transition-colors hover:bg-muted/45 ${
                  selectedSystem === system.id
                    ? 'border-l-primary bg-primary/[0.07] text-primary'
                    : 'border-l-transparent text-muted-foreground hover:text-foreground'
                }`}
              >
                <PlatformIcon systemId={system.id} className="size-7 object-contain" loading={index < 12 ? 'eager' : 'lazy'} />
                <span className="min-w-0 truncate font-medium">{system.name}</span>
              </button>
            )) : (
              <p className="px-2 py-5 text-center text-[11px] text-muted-foreground">{systemsLoading ? 'Loading systems...' : 'No systems match this search.'}</p>
            )}
          </nav>
        </aside>

        <div className="grid min-h-0 grid-rows-[62px_minmax(0,1fr)]">
          <header className="flex min-w-0 items-center justify-between gap-3 border-b border-border px-3">
            <div className="flex min-w-0 items-center gap-2.5">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-border bg-background/60">
                {selectedSystem ? <PlatformIcon systemId={selectedSystem} className="h-7 w-7" /> : <Gamepad2 className="h-4 w-4 text-muted-foreground" />}
              </span>
              <div className="min-w-0">
                <h2 className="truncate text-sm font-semibold">{selectedLabel || 'Choose a system'}</h2>
                <p className="mt-0.5 truncate text-[10px] text-muted-foreground">
                  {selectedSystem === 'switch2' ? 'Native beta · client-managed settings' : selectedSystem ? `Shared defaults for every ${selectedLabel} game.` : 'Select a system to begin.'}
                </p>
              </div>
            </div>
            <div className={selectedSystem === 'switch2' ? 'hidden' : 'flex shrink-0 items-center gap-1.5'}>
              <span className={`mr-1 hidden items-center gap-1.5 text-[10px] sm:flex ${dirty ? 'text-amber-300' : 'text-muted-foreground'}`}>
                <span className={`h-1.5 w-1.5 rounded-full ${loading ? 'bg-muted-foreground' : dirty ? 'bg-amber-400' : loadedConfigSystem === selectedSystem && selectedSystem ? 'bg-emerald-400' : 'bg-muted-foreground'}`} />
                {loading ? 'Loading' : dirty ? 'Unsaved changes' : loadedConfigSystem === selectedSystem && selectedSystem ? 'Saved' : 'Waiting'}
              </span>
              <Button
                variant="outline"
                size="sm"
                className="h-8 px-2.5"
                onClick={() => selectedSystem && loadConfig(selectedSystem)}
                disabled={loading || !selectedSystem}
              >
                <RefreshCw className={`mr-1.5 h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
                Reload
              </Button>
              <Button
                size="sm"
                className="h-8 px-2.5"
                onClick={saveConfig}
                disabled={saving || loading || !selectedSystem || !editorValue || loadedConfigSystem !== selectedSystem}
              >
                <Save className="mr-1.5 h-3.5 w-3.5" />
                {saving ? 'Saving...' : 'Save changes'}
              </Button>
            </div>
          </header>

          <div className="min-h-0 overflow-y-auto p-2.5">
            {selectedSystem && loading && loadedConfigSystem !== selectedSystem ? (
              <ConfigPaneLoading label={selectedLabel || selectedSystem} />
            ) : selectedSystem && loadError && loadedConfigSystem !== selectedSystem ? (
              <div role="alert" className="flex min-h-64 items-center justify-center text-center">
                <div className="max-w-sm">
                  <p className="text-xs font-semibold text-red-300">Could not load {selectedLabel || selectedSystem} settings</p>
                  <p className="mt-1 text-[11px] text-muted-foreground">{loadError}</p>
                  <Button variant="outline" size="sm" className="mt-3 h-8" onClick={() => void loadConfig(selectedSystem)}>
                    <RefreshCw className="mr-1.5 h-3.5 w-3.5" />
                    Try again
                  </Button>
                </div>
              </div>
            ) : selectedSystem ? (
              NATIVE_DESKTOP_SYSTEM_IDS.includes(selectedSystem) ? (
                <ConfigManagerDesktopNativePanel key={`${selectedSystem}:${desktopRefreshKey}`} systemId={selectedSystem} />
              ) : NATIVE_CATALOG_ONLY_SYSTEM_IDS.includes(selectedSystem) ? (
                <section className="space-y-3 rounded-lg border border-border bg-background/25 p-4">
                  <div className="flex items-center gap-3">
                    <PlatformIcon systemId={selectedSystem} className="h-8 w-8 object-contain" />
                    <div>
                      <h3 className="text-sm font-semibold">Nintendo Switch 2</h3>
                      <p className="text-xs text-amber-300">Native beta · direct NUP</p>
                    </div>
                  </div>
                  <p className="text-xs leading-5 text-muted-foreground">The PS5 native beta loads NUP packages directly, so no server-side conversion is required. Runtime settings remain client-managed, and individual game compatibility varies. This page does not imply Windows support.</p>
                  <a className="inline-flex text-xs font-medium text-primary underline-offset-4 hover:underline" href="https://github.com/gr33k/EglantinePS5" target="_blank" rel="noopener noreferrer">Provider source and development status</a>
                </section>
              ) : <div className="space-y-2.5">
                <section className="overflow-hidden rounded-lg border border-border bg-background/25">
                  <header className="flex min-h-10 items-center justify-between border-b border-border/70 px-3">
                    <div>
                      <h3 className="text-xs font-semibold">Common defaults</h3>
                      <p className="mt-0.5 text-[10px] text-muted-foreground">Emulator and firmware used by default.</p>
                    </div>
                    <span className="text-[10px] text-muted-foreground">System defaults</span>
                  </header>
                  <div className="divide-y divide-border/60">
                    <CorePreferencesPanel
                      selectedSystem={selectedSystem}
                      selectedLabel={selectedLabel}
                      availableCores={availableCores}
                      preferredCore={preferredCore}
                      onCoreChange={handleCoreChange}
                    />
                    <BiosPreferencePanel
                      selectedSystem={selectedSystem}
                      selectedLabel={selectedLabel}
                      preferredBios={preferredBios}
                      onBiosChange={(value) => {
                        setPreferredBios(value);
                        setDirty(true);
                      }}
                    />
                    <AmigaCoreOptionsPanel
                      selectedSystem={selectedSystem}
                      amigaWHDLoadMode={amigaWHDLoadMode}
                      onAmigaWHDLoadModeChange={(value) => {
                        setAmigaWHDLoadMode(value);
                        setDirty(true);
                      }}
                    />
                    <NeoGeoModePanel
                      selectedSystem={selectedSystem}
                    />
                    <FdsLanguageLabelsPanel
                      selectedSystem={selectedSystem}
                      mode={fdsLanguageLabelMode}
                      onModeChange={(value) => {
                        setFdsLanguageLabelMode(value);
                        setDirty(true);
                      }}
                    />
                    <DosLaunchPanel
                      selectedSystem={selectedSystem}
                      dosLaunchBehavior={dosLaunchBehavior}
                      dosMt32Behavior={dosMt32Behavior}
                      dosAudioBehavior={dosAudioBehavior}
                      dosSblasterType={dosSblasterType}
                      availableCores={availableCores}
                      onProfileSaved={handleDosProfileSaved}
                      onDosLaunchBehaviorChange={(value) => { setDosLaunchBehavior(value); setDirty(true); }}
                      onDosMt32BehaviorChange={(value) => { setDosMt32Behavior(value); setDirty(true); }}
                      onDosAudioBehaviorChange={(value) => { setDosAudioBehavior(value); setDirty(true); }}
                      onDosSblasterTypeChange={(value) => { setDosSblasterType(value); setDirty(true); }}
                    />
                  </div>
                </section>

                <section className="overflow-hidden rounded-lg border border-border bg-background/25">
                  <header className="min-h-10 border-b border-border/70 px-3 py-2">
                    <h3 className="text-xs font-semibold">Web player video and output</h3>
                    <p className="mt-0.5 text-[10px] text-muted-foreground">Browser-player display defaults for this system.</p>
                  </header>
                  <div className="divide-y divide-border/60">
                    <ShaderPreferencePanel
                      selectedSystem={selectedSystem}
                      selectedLabel={selectedLabel}
                      preferredShader={preferredShader}
                      onShaderChange={(value) => {
                        setPreferredShader(normalizeRuntimeShaderSelection(value));
                        setDirty(true);
                      }}
                    />
                    <WebglPreferencePanel
                      selectedSystem={selectedSystem}
                      selectedLabel={selectedLabel}
                      webgl2Enabled={webgl2Enabled}
                      onToggle={handleWebgl2Toggle}
                    />
                    <VsyncPreferencePanel
                      selectedSystem={selectedSystem}
                      vsyncEnabled={vsyncEnabled}
                      onToggle={handleVsyncToggle}
                    />
                  </div>
                </section>

                {NATIVE_DISPLAY_ONLY_SYSTEM_IDS.includes(selectedSystem) ? (
                  <ConfigManagerDesktopNativePanel key={`${selectedSystem}:${desktopRefreshKey}`} systemId={selectedSystem} />
                ) : null}

                <details className="overflow-hidden rounded-lg border border-border bg-background/20">
                  <summary className="flex min-h-10 cursor-pointer list-none items-center gap-2 px-3 text-[11px] font-medium text-muted-foreground [&::-webkit-details-marker]:hidden">
                    <FileJson className="h-3.5 w-3.5" />
                    Advanced details
                  </summary>
                  <div className="space-y-2.5 border-t border-border/70 p-2.5">
                    <div className="grid gap-2 sm:grid-cols-2">
                      <div className="flex h-9 items-center justify-between rounded-md border border-border/70 px-2.5 text-[10px] text-muted-foreground">
                        <span>Config file</span><strong className="font-semibold text-foreground">{selectedSystem}.json</strong>
                      </div>
                      <div className="flex h-9 items-center justify-between rounded-md border border-border/70 px-2.5 text-[10px] text-muted-foreground">
                        <span>Threaded mode</span><strong className="font-semibold text-foreground">{selectedCoreVariants?.threadOnly ? 'Required' : supportsThreads ? (threadsEnabled ? 'On' : 'Off') : 'Automatic'}</strong>
                      </div>
                    </div>
                    {supportsThreads ? (
                      <div className="overflow-hidden rounded-md border border-border/70">
                        <ConfigRow label="Threaded mode" description="Use only when the selected emulator supports it.">
                          <Switch
                            checked={Boolean(selectedCoreVariants?.threadOnly || threadsEnabled)}
                            disabled={selectedCoreVariants?.threadOnly}
                            onCheckedChange={handleThreadsToggle}
                            aria-label="Enable threaded emulator mode"
                          />
                        </ConfigRow>
                      </div>
                    ) : null}
                    <JsonEditorPanel
                      selectedLabel={selectedLabel}
                      editorValue={editorValue}
                      onChange={(value) => {
                        setEditorValue(value);
                        setDirty(true);
                      }}
                    />
                  </div>
                </details>
              </div>
            ) : (
              <div className="flex min-h-64 items-center justify-center text-center">
                <div>
                  <Gamepad2 className="mx-auto h-6 w-6 text-muted-foreground" />
                  <p className="mt-2 text-xs font-medium">Choose a system</p>
                  <p className="mt-1 text-[11px] text-muted-foreground">Its shared emulator settings will appear here.</p>
                </div>
              </div>
            )}
          </div>
        </div>
      </section>
    </div>
  );
}
