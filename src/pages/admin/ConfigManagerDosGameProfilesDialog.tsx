import { memo, useCallback, useEffect, useMemo, useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Textarea } from '@/components/ui/textarea';
import { toast } from '@/hooks/use-toast';
import { Disc3, Gamepad2, RefreshCw, Save, Search, SlidersHorizontal, Sparkles, Volume2 } from 'lucide-react';
import { getRuntimeShaderPresetDisplayName, getRuntimeShaderPresetValue, getRuntimeShaderPresets, normalizeRuntimeShaderSelection } from '@/config/shaders';

const API_BASE = import.meta.env.VITE_API_BASE || '';
const INHERIT_VALUE = '__inherit__';
const CUSTOM_VALUE = '__custom__';

export interface CoreVariants {
  threaded?: boolean;
  nonThreaded?: boolean;
  threadOnly?: boolean;
}

export interface AvailableCoreOption {
  value: string;
  label: string;
  isDefault: boolean;
  variants?: CoreVariants;
}

type DosLaunchBehavior = 'auto_when_clear' | 'always_auto' | 'prefer_menu';
type DosOpticalStartupStyle = 'selected_family_only' | 'startup_mount_set';
type DosMt32Behavior = 'auto_when_indicated' | 'always_prefer_mt32' | 'disabled';
type DosAudioBehavior = 'prefer_mt32_then_gus_then_sb16' | 'prefer_gus_then_sb16' | 'prefer_sb16' | 'manual_only';
type DosSblasterType = 'sb16' | 'sbpro2' | 'sbpro' | 'sb2' | 'sb1' | 'gameblaster' | 'none';
type DosLaneHint = 'non-cd' | 'single-cd' | 'multi-cd';
type InheritBooleanValue = 'inherit' | 'enabled' | 'disabled';

interface DosProfileIndexItem {
  gameKey: string;
  title: string;
  sourceFile: string;
  romExtension: string;
  hasCustomProfile: boolean;
}

interface DosBootMediaOption {
  path: string;
  label: string;
}

export interface DosGameProfilePayload {
  preferred_core?: string;
  preferred_shader?: string;
  webgl2_enabled?: boolean;
  vsync_enabled?: boolean;
  dos_default_boot_media?: string;
  dos_launch_behavior?: DosLaunchBehavior;
  dos_optical_startup_style?: DosOpticalStartupStyle;
  dos_mt32_behavior?: DosMt32Behavior;
  dos_audio_behavior?: DosAudioBehavior;
  dos_soundblaster_type?: DosSblasterType;
  dos_cpu_core?: string;
  dos_cpu_type?: string;
  dos_cycles?: string;
  dos_memory_size?: string;
  dos_menu_time?: string;
  dos_conf?: string;
}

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

interface DosPresetOption {
  value: string;
  label: string;
}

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

const DOS_OPTICAL_STARTUP_STYLE_OPTIONS: { value: DosOpticalStartupStyle; label: string; description: string }[] = [
  {
    value: 'selected_family_only',
    label: 'Selected disc family only',
    description: 'Only eager-stage the chosen boot disc family. Use this for simpler single-disc style boots when auto detection is too broad.',
  },
  {
    value: 'startup_mount_set',
    label: 'Startup mount set',
    description: 'Eager-stage every optical image that the startup DOSBOX.BAT mounts at boot. Use this for titles like C&C/Red Alert that need a multi-disc startup mount set.',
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

const DOS_CPU_CORE_OPTIONS: DosPresetOption[] = [
  { value: 'Auto', label: 'Auto' },
  { value: 'Normal (interpreter)', label: 'Normal (interpreter)' },
  { value: 'Simple', label: 'Simple' },
  { value: 'Dynamic (fastest)', label: 'Dynamic (fastest)' },
];

const DOS_CPU_TYPE_OPTIONS: DosPresetOption[] = [
  { value: 'auto', label: 'auto' },
  { value: '386', label: '386' },
  { value: '386_slow', label: '386_slow' },
  { value: '386_prefetch', label: '386_prefetch' },
  { value: '486_slow', label: '486_slow' },
  { value: '486_prefetch', label: '486_prefetch' },
  { value: 'pentium_slow', label: 'pentium_slow' },
];

const DOS_CYCLES_OPTIONS: DosPresetOption[] = [
  { value: 'AUTO', label: 'AUTO' },
  { value: 'MAX - Emulate as many instructions as possible', label: 'MAX - Emulate as many instructions as possible' },
  { value: 'fixed 8000', label: 'fixed 8000' },
  { value: 'fixed 12000', label: 'fixed 12000' },
  { value: 'fixed 16000', label: 'fixed 16000' },
  { value: 'fixed 20000', label: 'fixed 20000' },
  { value: 'fixed 30000', label: 'fixed 30000' },
];

const DOS_MEMORY_SIZE_OPTIONS: DosPresetOption[] = [
  { value: '8 MB', label: '8 MB' },
  { value: '16 MB', label: '16 MB' },
  { value: '24 MB', label: '24 MB' },
  { value: '32 MB', label: '32 MB' },
  { value: '64 MB', label: '64 MB' },
];

const DOS_MENU_TIME_OPTIONS: DosPresetOption[] = [
  { value: 'disabled', label: 'disabled' },
  { value: '0 seconds', label: '0 seconds' },
  { value: '3 seconds', label: '3 seconds' },
  { value: '5 seconds', label: '5 seconds' },
  { value: '10 seconds', label: '10 seconds' },
];

const DOS_CONF_OPTIONS: DosPresetOption[] = [
  { value: 'on', label: 'on' },
  { value: 'off', label: 'off' },
  { value: 'inside', label: 'inside' },
];

interface DosProfileResponse {
  gameKey: string;
  title: string;
  sourceFile: string;
  romExtension: string;
  profile: DosGameProfilePayload;
  effective: DosGameProfilePayload;
  detection: {
    archiveSizeBytes: number;
    hasOpticalMedia: boolean;
    laneHint: DosLaneHint;
    bootMediaOptions: DosBootMediaOption[];
  };
}

interface DosGameProfileFormState {
  preferred_core: string;
  preferred_shader: string;
  webgl2_enabled: InheritBooleanValue;
  vsync_enabled: InheritBooleanValue;
  dos_default_boot_media: string;
  dos_launch_behavior: string;
  dos_optical_startup_style: string;
  dos_mt32_behavior: string;
  dos_audio_behavior: string;
  dos_soundblaster_type: string;
  dos_cpu_core: string;
  dos_cpu_type: string;
  dos_cycles: string;
  dos_memory_size: string;
  dos_menu_time: string;
  dos_conf: string;
}

function createDosGameProfileFormState(profile: DosGameProfilePayload = {}): DosGameProfileFormState {
  return {
    preferred_core: profile.preferred_core || INHERIT_VALUE,
    preferred_shader: profile.preferred_shader || INHERIT_VALUE,
    webgl2_enabled:
      profile.webgl2_enabled === true
        ? 'enabled'
        : profile.webgl2_enabled === false
          ? 'disabled'
          : 'inherit',
    vsync_enabled:
      profile.vsync_enabled === true
        ? 'enabled'
        : profile.vsync_enabled === false
          ? 'disabled'
          : 'inherit',
    dos_default_boot_media: profile.dos_default_boot_media || INHERIT_VALUE,
    dos_launch_behavior: profile.dos_launch_behavior || INHERIT_VALUE,
    dos_optical_startup_style: profile.dos_optical_startup_style || INHERIT_VALUE,
    dos_mt32_behavior: profile.dos_mt32_behavior || INHERIT_VALUE,
    dos_audio_behavior: profile.dos_audio_behavior || INHERIT_VALUE,
    dos_soundblaster_type: profile.dos_soundblaster_type || INHERIT_VALUE,
    dos_cpu_core: profile.dos_cpu_core || '',
    dos_cpu_type: profile.dos_cpu_type || '',
    dos_cycles: profile.dos_cycles || '',
    dos_memory_size: profile.dos_memory_size || '',
    dos_menu_time: profile.dos_menu_time || '',
    dos_conf: profile.dos_conf || '',
  };
}

function normalizeDosFormFieldValue(key: keyof DosGameProfilePayload, value: unknown): string | boolean | undefined {
  if (key === 'webgl2_enabled' || key === 'vsync_enabled') {
    if (value === true || value === 'enabled') return true;
    if (value === false || value === 'disabled') return false;
    return undefined;
  }
  const normalized = String(value || '').trim();
  if (!normalized || normalized === INHERIT_VALUE) return undefined;
  return normalized;
}

function hasOwnDosProfileValue(profile: DosGameProfilePayload, key: keyof DosGameProfilePayload): boolean {
  return Object.prototype.hasOwnProperty.call(profile || {}, key);
}

function buildDosGameProfilePayload(
  form: DosGameProfileFormState,
  originalProfile: DosGameProfilePayload = {},
  effectiveProfile: DosGameProfilePayload = {},
): DosGameProfilePayload {
  const payload: DosGameProfilePayload = {};
  const nextValues: Record<keyof DosGameProfilePayload, unknown> = {
    preferred_core: form.preferred_core,
    preferred_shader: normalizeRuntimeShaderSelection(form.preferred_shader),
    webgl2_enabled: form.webgl2_enabled,
    vsync_enabled: form.vsync_enabled,
    dos_default_boot_media: form.dos_default_boot_media,
    dos_launch_behavior: form.dos_launch_behavior,
    dos_optical_startup_style: form.dos_optical_startup_style,
    dos_mt32_behavior: form.dos_mt32_behavior,
    dos_audio_behavior: form.dos_audio_behavior,
    dos_soundblaster_type: form.dos_soundblaster_type,
    dos_cpu_core: form.dos_cpu_core,
    dos_cpu_type: form.dos_cpu_type,
    dos_cycles: form.dos_cycles,
    dos_memory_size: form.dos_memory_size,
    dos_menu_time: form.dos_menu_time,
    dos_conf: form.dos_conf,
  };

  for (const key of DOS_PROFILE_PATCH_KEYS) {
    const normalizedCurrent = normalizeDosFormFieldValue(key, nextValues[key]);
    if (normalizedCurrent === undefined) continue;
    if (hasOwnDosProfileValue(originalProfile, key)) {
      (payload as Record<string, unknown>)[key] = normalizedCurrent;
      continue;
    }
    const normalizedEffective = normalizeDosFormFieldValue(key, effectiveProfile[key]);
    if (normalizedCurrent === normalizedEffective) continue;
    (payload as Record<string, unknown>)[key] = normalizedCurrent;
  }
  return payload;
}

function getDosPresetSelectValue(currentValue: string, options: DosPresetOption[]): string {
  if (!currentValue || currentValue === INHERIT_VALUE) return INHERIT_VALUE;
  return options.some((option) => option.value === currentValue) ? currentValue : CUSTOM_VALUE;
}

function getEffectiveLabel(value: unknown, fallback: string): string {
  if (value === true) return 'enabled';
  if (value === false) return 'disabled';
  const normalized = String(value || '').trim();
  return normalized || fallback;
}

function getDosLaneHintLabel(laneHint: DosLaneHint): string {
  if (laneHint === 'multi-cd') return 'Multi-CD';
  if (laneHint === 'single-cd') return 'Single CD';
  return 'Non-CD';
}

function formatBytes(bytes = 0): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return 'Unknown size';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let value = bytes;
  let index = 0;
  while (value >= 1024 && index < units.length - 1) {
    value /= 1024;
    index += 1;
  }
  return `${value >= 10 || index === 0 ? value.toFixed(0) : value.toFixed(1)} ${units[index]}`;
}

function DosGameProfilesDialog({
  open,
  onOpenChange,
  availableCores,
  onProfileSaved,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  availableCores: AvailableCoreOption[];
  onProfileSaved: (gameKey: string, profile: DosGameProfilePayload) => Promise<void> | void;
}) {
  const shaderOptions = useMemo(() => getRuntimeShaderPresets(), []);
  const [games, setGames] = useState<DosProfileIndexItem[]>([]);
  const [gamesLoading, setGamesLoading] = useState(false);
  const [gamesQuery, setGamesQuery] = useState('');
  const [selectedGameKey, setSelectedGameKey] = useState('');
  const [profileLoading, setProfileLoading] = useState(false);
  const [profileSaving, setProfileSaving] = useState(false);
  const [profileData, setProfileData] = useState<DosProfileResponse | null>(null);
  const [formState, setFormState] = useState<DosGameProfileFormState>(() => createDosGameProfileFormState());
  const [advancedJson, setAdvancedJson] = useState('{}');

  const filteredGames = useMemo(() => {
    const query = gamesQuery.trim().toLowerCase();
    if (!query) return games;
    return games.filter((game) => {
      const haystack = `${game.title} ${game.gameKey} ${game.sourceFile}`.toLowerCase();
      return haystack.includes(query);
    });
  }, [games, gamesQuery]);

  const loadIndex = useCallback(async () => {
    setGamesLoading(true);
    try {
      const res = await fetch(`${API_BASE}/api/admin/dos-config/index`, { cache: 'no-store' });
      if (!res.ok) throw new Error(`Server returned ${res.status}`);
      const data = await res.json();
      const nextGames = Array.isArray(data?.games) ? data.games : [];
      setGames(nextGames);
      setSelectedGameKey((current) => {
        if (current && nextGames.some((game: DosProfileIndexItem) => game.gameKey === current)) return current;
        return nextGames[0]?.gameKey || '';
      });
    } catch (error) {
      toast({
        title: 'Failed to load DOS game profiles',
        description: error instanceof Error ? error.message : 'Unknown error',
        variant: 'destructive',
      });
    } finally {
      setGamesLoading(false);
    }
  }, []);

  const loadProfile = useCallback(async (gameKey: string) => {
    if (!gameKey) return;
    setProfileLoading(true);
    try {
      const res = await fetch(`${API_BASE}/api/admin/dos-config/profile/${encodeURIComponent(gameKey)}`, { cache: 'no-store' });
      if (!res.ok) throw new Error(`Server returned ${res.status}`);
      const data: DosProfileResponse = await res.json();
      setProfileData(data);
      const nextForm = createDosGameProfileFormState(data.effective || {});
      setFormState(nextForm);
      setAdvancedJson(JSON.stringify(data.effective || {}, null, 2));
    } catch (error) {
      setProfileData(null);
      toast({
        title: 'Failed to load DOS profile',
        description: error instanceof Error ? error.message : 'Unknown error',
        variant: 'destructive',
      });
    } finally {
      setProfileLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!open) return;
    void loadIndex();
  }, [open, loadIndex]);

  useEffect(() => {
    if (!open || !selectedGameKey) return;
    void loadProfile(selectedGameKey);
  }, [open, selectedGameKey, loadProfile]);

  const handleFieldChange = useCallback(<K extends keyof DosGameProfileFormState>(key: K, value: DosGameProfileFormState[K]) => {
    setFormState((current) => {
      const next = {
        ...current,
        [key]: value,
      };
      setAdvancedJson(
        JSON.stringify(
          buildDosGameProfilePayload(next, profileData?.profile || {}, profileData?.effective || {}),
          null,
          2,
        ),
      );
      return next;
    });
  }, [profileData?.effective, profileData?.profile]);

  const applyAdvancedJson = useCallback(() => {
    try {
      const parsed = JSON.parse(advancedJson);
      const nextForm = createDosGameProfileFormState(parsed || {});
      setFormState(nextForm);
      setAdvancedJson(
        JSON.stringify(
          buildDosGameProfilePayload(nextForm, profileData?.profile || {}, profileData?.effective || {}),
          null,
          2,
        ),
      );
      toast({ title: 'Advanced JSON applied', description: 'Structured controls now reflect the override JSON.' });
    } catch (error) {
      toast({
        title: 'Invalid override JSON',
        description: error instanceof Error ? error.message : 'Could not parse JSON',
        variant: 'destructive',
      });
    }
  }, [advancedJson, profileData?.effective, profileData?.profile]);

  const handleSave = useCallback(async () => {
    if (!selectedGameKey) return;
    setProfileSaving(true);
    try {
      const payload = buildDosGameProfilePayload(
        formState,
        profileData?.profile || {},
        profileData?.effective || {},
      );
      const res = await fetch(`${API_BASE}/api/admin/dos-config/profile/${encodeURIComponent(selectedGameKey)}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ profile: payload }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data?.error || `Server returned ${res.status}`);
      }
      await loadIndex();
      await loadProfile(selectedGameKey);
      await onProfileSaved(selectedGameKey, payload);
      toast({ title: 'DOS profile saved', description: `${profileData?.title || selectedGameKey} updated.` });
    } catch (error) {
      toast({
        title: 'Failed to save DOS profile',
        description: error instanceof Error ? error.message : 'Unknown error',
        variant: 'destructive',
      });
    } finally {
      setProfileSaving(false);
    }
  }, [formState, loadIndex, loadProfile, onProfileSaved, profileData?.effective, profileData?.profile, profileData?.title, selectedGameKey]);

  const effectiveSummary = profileData?.effective || {};
  const originalProfile = profileData?.profile || {};

  const renderRuntimePresetField = useCallback((
    key: keyof DosGameProfileFormState,
    label: string,
    options: DosPresetOption[],
    inheritFallback: string,
    customPlaceholder: string,
    description: string,
  ) => {
    const currentValue = String(formState[key] || '');
    const selectValue = getDosPresetSelectValue(currentValue, options);
    const effectiveValue = getEffectiveLabel((effectiveSummary as Record<string, unknown>)[key as string], inheritFallback);
    const hasExplicitOverride = Object.prototype.hasOwnProperty.call(originalProfile, key);

    return (
      <div className="space-y-2">
        <label className="text-sm font-medium">{label}</label>
        <Select
          value={selectValue}
          onValueChange={(value) => {
            if (value === INHERIT_VALUE) {
              handleFieldChange(key, '' as DosGameProfileFormState[typeof key]);
              return;
            }
            if (value === CUSTOM_VALUE) {
              if (!currentValue || options.some((option) => option.value === currentValue)) {
                handleFieldChange(key, '' as DosGameProfileFormState[typeof key]);
              }
              return;
            }
            handleFieldChange(key, value as DosGameProfileFormState[typeof key]);
          }}
        >
          <SelectTrigger><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value={INHERIT_VALUE}>Inherit current effective: {effectiveValue}</SelectItem>
            {options.map((option) => (
              <SelectItem key={option.value} value={option.value}>{option.label}</SelectItem>
            ))}
            <SelectItem value={CUSTOM_VALUE}>Custom…</SelectItem>
          </SelectContent>
        </Select>
        {selectValue === CUSTOM_VALUE ? (
          <Input
            value={currentValue}
            onChange={(event) => handleFieldChange(key, event.target.value as DosGameProfileFormState[typeof key])}
            placeholder={customPlaceholder}
          />
        ) : null}
        <p className="text-xs text-muted-foreground">
          {description} Current effective value: {effectiveValue}.{hasExplicitOverride ? ' This game already has an explicit override for this field.' : ''}
        </p>
      </div>
    );
  }, [effectiveSummary, formState, handleFieldChange, originalProfile]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-7xl p-0 overflow-hidden">
        <div className="border-b border-border bg-gradient-to-r from-slate-950 via-slate-900 to-slate-950 px-6 py-5 text-slate-50">
          <DialogHeader className="space-y-2 text-left">
            <DialogTitle className="flex items-center gap-2 text-xl">
              <Sparkles className="h-5 w-5 text-amber-300" />
              DOS Game Profiles
            </DialogTitle>
            <DialogDescription className="max-w-3xl text-slate-300">
              Tune launch heuristics, default discs, audio branches, and DOSBox Pure runtime knobs per DOS title without burying the main config file in one giant manual edit. These values override the global DOS Launch Adapter defaults for the selected title only.
            </DialogDescription>
          </DialogHeader>
        </div>

        <div className="grid h-[78vh] grid-cols-1 lg:grid-cols-[380px_minmax(0,1fr)]">
          <div className="border-b border-border bg-slate-950/40 lg:border-b-0 lg:border-r">
            <div className="border-b border-border px-4 py-4">
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  value={gamesQuery}
                  onChange={(event) => setGamesQuery(event.target.value)}
                  placeholder="Search DOS games"
                  className="pl-9"
                />
              </div>
              <p className="mt-2 text-xs text-muted-foreground">
                Badge means this title has saved per-game DOS overrides.
              </p>
            </div>
            <ScrollArea className="h-[calc(78vh-81px)]">
              <div className="space-y-1 p-2">
                {gamesLoading ? (
                  <div className="px-3 py-6 text-sm text-muted-foreground">Loading DOS games…</div>
                ) : filteredGames.length ? (
                  filteredGames.map((game) => {
                    const active = game.gameKey === selectedGameKey;
                    return (
                      <button
                        key={game.gameKey}
                        type="button"
                        onClick={() => setSelectedGameKey(game.gameKey)}
                        className={`w-full rounded-xl border px-3 py-3 text-left transition-colors ${active ? 'border-primary/40 bg-primary/10 shadow-sm' : 'border-transparent hover:border-border hover:bg-accent/40'}`}
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <div className="truncate text-sm font-medium">{game.title}</div>
                            <div className="truncate text-xs text-muted-foreground">{game.sourceFile || game.gameKey}</div>
                          </div>
                          {game.hasCustomProfile ? (
                            <Badge variant="secondary" className="shrink-0 whitespace-nowrap rounded-full">Overrides</Badge>
                          ) : null}
                        </div>
                      </button>
                    );
                  })
                ) : (
                  <div className="px-3 py-6 text-sm text-muted-foreground">No DOS games match this search.</div>
                )}
              </div>
            </ScrollArea>
          </div>

          <div className="min-h-0 bg-background">
            {profileLoading || !profileData ? (
              <div className="flex h-full items-center justify-center text-sm text-muted-foreground">
                {profileLoading ? 'Loading DOS profile…' : 'Select a DOS game to edit its profile.'}
              </div>
            ) : (
              <div className="flex h-full flex-col">
                <div className="border-b border-border px-6 py-5">
                  <div className="flex flex-wrap items-start justify-between gap-4">
                    <div className="space-y-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-xl font-semibold">{profileData.title}</h3>
                        <Badge variant="outline" className="rounded-full">{getDosLaneHintLabel(profileData.detection.laneHint)}</Badge>
                        {profileData.detection.hasOpticalMedia ? (
                          <Badge variant="secondary" className="rounded-full">Optical</Badge>
                        ) : null}
                        {Object.keys(profileData.profile || {}).length ? (
                          <Badge className="rounded-full bg-emerald-600 hover:bg-emerald-600">Overrides active</Badge>
                        ) : null}
                      </div>
                      <div className="text-sm text-muted-foreground">{profileData.sourceFile || profileData.gameKey}</div>
                      <div className="flex flex-wrap gap-4 text-xs text-muted-foreground">
                        <span>Archive size: {formatBytes(profileData.detection.archiveSizeBytes)}</span>
                        <span>Boot media choices: {profileData.detection.bootMediaOptions.length || 0}</span>
                      </div>
                    </div>
                    <div className="flex gap-2">
                      <Button variant="outline" onClick={() => void loadProfile(profileData.gameKey)} disabled={profileSaving}>
                        <RefreshCw className="mr-2 h-4 w-4" />
                        Reload Profile
                      </Button>
                      <Button onClick={() => void handleSave()} disabled={profileSaving}>
                        <Save className="mr-2 h-4 w-4" />
                        {profileSaving ? 'Saving…' : 'Save Profile'}
                      </Button>
                    </div>
                  </div>
                </div>

                <div className="min-h-0 flex-1 px-6 py-5">
                  <Tabs defaultValue="profile" className="flex h-full flex-col">
                    <TabsList className="w-fit">
                      <TabsTrigger value="profile">Profile</TabsTrigger>
                      <TabsTrigger value="advanced">Advanced</TabsTrigger>
                    </TabsList>

                    <TabsContent value="profile" className="mt-5 min-h-0 flex-1">
                      <ScrollArea className="h-[calc(78vh-230px)] pr-4">
                        <div className="space-y-6">
                          <section className="rounded-2xl border border-amber-500/20 bg-amber-500/5 p-5">
                            <div className="flex items-start gap-3">
                              <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
                              <div className="space-y-1">
                                <h4 className="text-sm font-semibold">Per-game override layer</h4>
                                <p className="text-xs text-muted-foreground">
                                  These settings only affect <span className="font-medium text-foreground">{profileData.title}</span>. Leave a field on <span className="font-medium text-foreground">Inherit</span> to keep the global DOS Launch Adapter default. Use <span className="font-medium text-foreground">Custom…</span> only when the preset dropdown options are not enough.
                                </p>
                              </div>
                            </div>
                          </section>

                          <section className="rounded-2xl border border-border bg-card p-5">
                            <div className="mb-4 flex items-center gap-2">
                              <Disc3 className="h-4 w-4 text-primary" />
                              <h4 className="text-sm font-semibold">Launch And Disc Defaults</h4>
                            </div>
                            <div className="grid gap-4 md:grid-cols-2">
                              <div className="space-y-2">
                                <label className="text-sm font-medium">Default boot media</label>
                                <Select value={formState.dos_default_boot_media} onValueChange={(value) => handleFieldChange('dos_default_boot_media', value)}>
                                  <SelectTrigger><SelectValue /></SelectTrigger>
                                  <SelectContent>
                                    <SelectItem value={INHERIT_VALUE}>Auto / inherit</SelectItem>
                                    {profileData.detection.bootMediaOptions.map((option) => (
                                      <SelectItem key={option.path} value={option.path}>{option.label}</SelectItem>
                                    ))}
                                  </SelectContent>
                                </Select>
                                <p className="text-xs text-muted-foreground">Overrides which disc/image is selected when the DOS title boots.</p>
                              </div>
                              <div className="space-y-2">
                                <label className="text-sm font-medium">Launch behavior</label>
                                <Select value={formState.dos_launch_behavior} onValueChange={(value) => handleFieldChange('dos_launch_behavior', value)}>
                                  <SelectTrigger><SelectValue /></SelectTrigger>
                                  <SelectContent>
                                    <SelectItem value={INHERIT_VALUE}>Inherit global default</SelectItem>
                                    {DOS_LAUNCH_BEHAVIOR_OPTIONS.map((option) => (
                                      <SelectItem key={option.value} value={option.value}>{option.label}</SelectItem>
                                    ))}
                                  </SelectContent>
                                </Select>
                                <p className="text-xs text-muted-foreground">Useful when a title needs menu-first behavior while the rest of DOS can auto-launch.</p>
                              </div>
                              <div className="space-y-2 md:col-span-2">
                                <label className="text-sm font-medium">Multi-ISO optical startup style</label>
                                <Select value={formState.dos_optical_startup_style} onValueChange={(value) => handleFieldChange('dos_optical_startup_style', value)}>
                                  <SelectTrigger><SelectValue /></SelectTrigger>
                                  <SelectContent>
                                    <SelectItem value={INHERIT_VALUE}>Auto detect from the game startup script</SelectItem>
                                    {DOS_OPTICAL_STARTUP_STYLE_OPTIONS.map((option) => (
                                      <SelectItem key={option.value} value={option.value}>{option.label}</SelectItem>
                                    ))}
                                  </SelectContent>
                                </Select>
                                <p className="text-xs text-muted-foreground">
                                  Controls how EmuHub eagerly stages multi-ISO optical media before DOSBox Pure starts. Leave this on auto unless a multi-disc game crashes with one staging style and works with the other.
                                </p>
                              </div>
                            </div>
                          </section>

                          <section className="rounded-2xl border border-border bg-card p-5">
                            <div className="mb-4 flex items-center gap-2">
                              <Volume2 className="h-4 w-4 text-primary" />
                              <h4 className="text-sm font-semibold">Audio And MIDI</h4>
                            </div>
                            <div className="grid gap-4 md:grid-cols-2">
                              <div className="space-y-2">
                                <label className="text-sm font-medium">MT-32 behavior</label>
                                <Select value={formState.dos_mt32_behavior} onValueChange={(value) => handleFieldChange('dos_mt32_behavior', value)}>
                                  <SelectTrigger><SelectValue /></SelectTrigger>
                                  <SelectContent>
                                    <SelectItem value={INHERIT_VALUE}>Inherit global default</SelectItem>
                                    {DOS_MT32_BEHAVIOR_OPTIONS.map((option) => (
                                      <SelectItem key={option.value} value={option.value}>{option.label}</SelectItem>
                                    ))}
                                  </SelectContent>
                                </Select>
                              </div>
                              <div className="space-y-2">
                                <label className="text-sm font-medium">Audio fallback behavior</label>
                                <Select value={formState.dos_audio_behavior} onValueChange={(value) => handleFieldChange('dos_audio_behavior', value)}>
                                  <SelectTrigger><SelectValue /></SelectTrigger>
                                  <SelectContent>
                                    <SelectItem value={INHERIT_VALUE}>Inherit global default</SelectItem>
                                    {DOS_AUDIO_BEHAVIOR_OPTIONS.map((option) => (
                                      <SelectItem key={option.value} value={option.value}>{option.label}</SelectItem>
                                    ))}
                                  </SelectContent>
                                </Select>
                              </div>
                              <div className="space-y-2">
                                <label className="text-sm font-medium">SoundBlaster fallback type</label>
                                <Select value={formState.dos_soundblaster_type} onValueChange={(value) => handleFieldChange('dos_soundblaster_type', value)}>
                                  <SelectTrigger><SelectValue /></SelectTrigger>
                                  <SelectContent>
                                    <SelectItem value={INHERIT_VALUE}>Inherit global default</SelectItem>
                                    {DOS_SBLASTER_TYPE_OPTIONS.map((option) => (
                                      <SelectItem key={option.value} value={option.value}>{option.label}</SelectItem>
                                    ))}
                                  </SelectContent>
                                </Select>
                              </div>
                            </div>
                          </section>

                          <section className="rounded-2xl border border-border bg-card p-5">
                            <div className="mb-4 flex items-center gap-2">
                              <SlidersHorizontal className="h-4 w-4 text-primary" />
                              <h4 className="text-sm font-semibold">DOSBox Pure Runtime</h4>
                            </div>
                            <div className="grid gap-4 md:grid-cols-2">
                              {renderRuntimePresetField('dos_cpu_core', 'CPU core', DOS_CPU_CORE_OPTIONS, 'default CPU core', 'Enter a custom DOSBox Pure CPU core value', 'Controls the DOSBox Pure CPU core strategy for this title.')}
                              {renderRuntimePresetField('dos_cpu_type', 'CPU type', DOS_CPU_TYPE_OPTIONS, 'default CPU type', 'Enter a custom DOSBox Pure CPU type value', 'Controls the emulated DOS CPU generation/speed profile.')}
                              {renderRuntimePresetField('dos_cycles', 'Cycles', DOS_CYCLES_OPTIONS, 'default cycles', 'Enter a custom DOSBox Pure cycles value', 'Controls the CPU cycles limit or automatic pacing mode.')}
                              {renderRuntimePresetField('dos_memory_size', 'Memory size', DOS_MEMORY_SIZE_OPTIONS, 'default memory', 'Enter a custom DOSBox Pure memory size value', 'Controls the memory size presented to the DOS game.')}
                              {renderRuntimePresetField('dos_menu_time', 'Menu time', DOS_MENU_TIME_OPTIONS, 'default menu time', 'Enter a custom DOSBox Pure menu time value', 'Controls how long DOSBox Pure keeps its startup menu visible before auto-start.')}
                              {renderRuntimePresetField('dos_conf', 'Conf mode', DOS_CONF_OPTIONS, 'default conf mode', 'Enter a custom DOSBox Pure conf mode', 'Controls how DOSBox Pure treats configuration files for this title.')}
                            </div>
                          </section>

                          <section className="rounded-2xl border border-border bg-card p-5">
                            <div className="mb-4 flex items-center gap-2">
                              <Gamepad2 className="h-4 w-4 text-primary" />
                              <h4 className="text-sm font-semibold">Per-Game Rendering And Core</h4>
                            </div>
                            <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
                              <div className="space-y-2">
                                <label className="text-sm font-medium">Preferred core</label>
                                <Select value={formState.preferred_core} onValueChange={(value) => handleFieldChange('preferred_core', value)}>
                                  <SelectTrigger><SelectValue /></SelectTrigger>
                                  <SelectContent>
                                    <SelectItem value={INHERIT_VALUE}>Inherit system default</SelectItem>
                                    {availableCores.map((core) => (
                                      <SelectItem key={core.value} value={core.value}>{core.label}</SelectItem>
                                    ))}
                                  </SelectContent>
                                </Select>
                              </div>
                              <div className="space-y-2">
                                <label className="text-sm font-medium">Shader</label>
                                <Select value={formState.preferred_shader} onValueChange={(value) => handleFieldChange('preferred_shader', value)}>
                                  <SelectTrigger><SelectValue /></SelectTrigger>
                                  <SelectContent>
                                    <SelectItem value={INHERIT_VALUE}>Inherit system default</SelectItem>
                                    {shaderOptions.map((preset) => {
                                      const shaderValue = getRuntimeShaderPresetValue(preset);
                                      return (
                                        <SelectItem key={preset.id} value={shaderValue}>
                                          {getRuntimeShaderPresetDisplayName(preset)}
                                        </SelectItem>
                                      );
                                    })}
                                  </SelectContent>
                                </Select>
                              </div>
                              <div className="space-y-2">
                                <label className="text-sm font-medium">WebGL2</label>
                                <Select value={formState.webgl2_enabled} onValueChange={(value) => handleFieldChange('webgl2_enabled', value as InheritBooleanValue)}>
                                  <SelectTrigger><SelectValue /></SelectTrigger>
                                  <SelectContent>
                                    <SelectItem value="inherit">Inherit system default</SelectItem>
                                    <SelectItem value="enabled">Enabled</SelectItem>
                                    <SelectItem value="disabled">Disabled</SelectItem>
                                  </SelectContent>
                                </Select>
                              </div>
                              <div className="space-y-2">
                                <label className="text-sm font-medium">VSync</label>
                                <Select value={formState.vsync_enabled} onValueChange={(value) => handleFieldChange('vsync_enabled', value as InheritBooleanValue)}>
                                  <SelectTrigger><SelectValue /></SelectTrigger>
                                  <SelectContent>
                                    <SelectItem value="inherit">Inherit system default</SelectItem>
                                    <SelectItem value="enabled">Enabled</SelectItem>
                                    <SelectItem value="disabled">Disabled</SelectItem>
                                  </SelectContent>
                                </Select>
                                <p className="text-xs text-muted-foreground">Disable when synchronized video disrupts a game's timing.</p>
                              </div>
                            </div>
                          </section>
                        </div>
                      </ScrollArea>
                    </TabsContent>

                    <TabsContent value="advanced" className="mt-5 min-h-0 flex-1">
                      <div className="h-[calc(78vh-230px)] overflow-y-auto pr-4">
                        <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_280px]">
                          <div className="rounded-2xl border border-border bg-card p-5">
                            <div className="mb-3">
                              <h4 className="text-sm font-semibold">Raw Override JSON</h4>
                              <p className="mt-1 text-xs text-muted-foreground">
                                This starts from the current effective DOS profile snapshot so you can tweak real working values instead of a blank sheet. Use the button below to sync it back into the friendly controls before saving.
                              </p>
                            </div>
                            <Textarea
                              value={advancedJson}
                              onChange={(event) => setAdvancedJson(event.target.value)}
                              className="min-h-[32rem] font-mono text-xs"
                            />
                            <div className="mt-3 flex justify-end">
                              <Button variant="outline" onClick={applyAdvancedJson}>Apply JSON To Form</Button>
                            </div>
                          </div>
                          <div className="rounded-2xl border border-border bg-card p-5">
                            <h4 className="text-sm font-semibold">Effective Runtime Snapshot</h4>
                            <div className="mt-4 space-y-3 text-sm">
                              <div className="rounded-xl bg-muted/60 p-3">
                                <div className="text-xs uppercase tracking-wide text-muted-foreground">Audio</div>
                                <div className="mt-1">{effectiveSummary.dos_audio_behavior || 'inherit'}</div>
                                <div className="text-xs text-muted-foreground">{effectiveSummary.dos_soundblaster_type || 'inherit'}</div>
                              </div>
                              <div className="rounded-xl bg-muted/60 p-3">
                                <div className="text-xs uppercase tracking-wide text-muted-foreground">Launch</div>
                                <div className="mt-1">{effectiveSummary.dos_launch_behavior || 'inherit'}</div>
                                <div className="text-xs text-muted-foreground">{effectiveSummary.dos_default_boot_media || 'auto'}</div>
                                <div className="text-xs text-muted-foreground">{effectiveSummary.dos_optical_startup_style || 'auto detect startup staging'}</div>
                              </div>
                              <div className="rounded-xl bg-muted/60 p-3">
                                <div className="text-xs uppercase tracking-wide text-muted-foreground">Runtime</div>
                                <div className="mt-1">{effectiveSummary.dos_cpu_core || 'default CPU core'}</div>
                                <div className="text-xs text-muted-foreground">{effectiveSummary.dos_cycles || 'default cycles'} / {effectiveSummary.dos_memory_size || 'default memory'}</div>
                              </div>
                              <div className="rounded-xl bg-muted/60 p-3">
                                <div className="text-xs uppercase tracking-wide text-muted-foreground">Rendering</div>
                                <div className="mt-1">{effectiveSummary.preferred_shader || 'inherit shader'}</div>
                                <div className="text-xs text-muted-foreground">WebGL2: {effectiveSummary.webgl2_enabled === true ? 'enabled' : effectiveSummary.webgl2_enabled === false ? 'disabled' : 'inherit'} · VSync: {effectiveSummary.vsync_enabled === true ? 'enabled' : effectiveSummary.vsync_enabled === false ? 'disabled' : 'inherit'}</div>
                              </div>
                            </div>
                          </div>
                        </div>
                      </div>
                    </TabsContent>
                  </Tabs>
                </div>
              </div>
            )}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

export default memo(DosGameProfilesDialog);
