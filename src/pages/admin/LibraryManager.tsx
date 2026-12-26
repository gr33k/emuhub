import { useState, useCallback, useDeferredValue, useEffect, useMemo, useRef } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { FolderOpen, Search, Upload, Image, Film, Package2, MonitorPlay, AlertCircle, Check, HardDrive, EyeOff, Download, X, Filter, ChevronDown, ChevronLeft, ChevronRight, ListFilter, Loader2, FileUp, Trash2, Star } from 'lucide-react';
import { Collapsible, CollapsibleTrigger, CollapsibleContent } from '@/components/ui/collapsible';
import { Checkbox } from '@/components/ui/checkbox';
import { toast } from 'sonner';
import ManualScrapeDialog from '@/components/ManualScrapeDialog';
import { getAllSystems, getSystemsByCategory } from '@/config/systems';
import ScummVMIdEditor from '@/components/ScummVMIdEditor';
import SystemSelectLabel from '@/components/SystemSelectLabel';
import PlatformIcon from '@/components/PlatformIcon';
import { storageSystemLabel } from '@/lib/storageSystemPresentation';
import * as PopoverPrimitive from '@radix-ui/react-popover';
import { Popover, PopoverContent } from '@/components/ui/popover';
import { formatLaunchDisplayTitle } from '@/lib/gamePresentation';
import { getFdsLanguageBadge, type FdsLanguageLabelMode } from '@/lib/fdsLanguageBadge';
import { mergeLegacyNeoGeoStorage } from './neoGeoStorageSummary';

const API_BASE = import.meta.env.VITE_API_BASE || '';

interface GameMedia {
  name: string;
  title: string;
  sourceFile?: string;
  hasLogo: boolean;
  hasBackground: boolean;
  hasCorner: boolean;
  hasVideo: boolean;
  hasBezel: boolean;
  favorite?: boolean;
  ps3Iso?: boolean;
  hidden?: boolean;
  scummvm_id?: string;
  scummvm_id_override?: boolean;
  compatibility?: CompatibilityIssue | null;
}

type MediaPreviewType = 'logo' | 'box' | 'screen' | 'video' | 'bezel';

interface MediaPreview {
  systemId: string;
  gameName: string;
  gameTitle: string;
  type: MediaPreviewType;
}

const PREVIEW_ASSETS: Record<MediaPreviewType, { label: string; folder: string; extension: string }> = {
  logo: { label: 'Logo', folder: 'logos', extension: 'png' },
  box: { label: 'Box art', folder: 'corners', extension: 'png' },
  screen: { label: 'Screenshot', folder: 'backgrounds', extension: 'png' },
  video: { label: 'Video', folder: 'videos', extension: 'mp4' },
  bezel: { label: 'Bezel', folder: 'bezels', extension: 'png' },
};

function previewAssetUrl(preview: MediaPreview, revision: number): string {
  const asset = PREVIEW_ASSETS[preview.type];
  const url = `${API_BASE}/data/${encodeURIComponent(preview.systemId)}/${asset.folder}/${encodeURIComponent(`${preview.gameName}.${asset.extension}`)}`;
  return revision ? `${url}?v=${revision}` : url;
}

interface HiddenGamesMap {
  [system: string]: Set<string>;
}

interface ScummVMCompatibility {
  status: 'compatible' | 'warning' | 'incompatible';
  reason?: string;
  detail?: string;
  gameId?: string;
  engine?: string;
  platform?: string;
}

interface CompatibilityIssue {
  gameName?: string;
  status: 'compatible' | 'warning' | 'incompatible';
  reason?: string;
  detail?: string;
  source?: string;
  autoHidden?: boolean;
}

interface SystemMediaInfo {
  systemId: string;
  systemName: string;
  games: GameMedia[];
  totalSize: number;
  fdsLanguageLabelMode?: FdsLanguageLabelMode;
}

interface Switch2Package {
  sourceFile: string;
  title: string;
  titleId?: string | null;
  duplicateTitleId?: boolean;
}

interface CompatibilityReportResponse {
  success: boolean;
  source?: string;
  report?: {
    generatedAt?: string | null;
    games?: Record<string, CompatibilityIssue>;
  };
}

interface CuratedListState {
  listId: string;
  listName: string | null;
  stats: { total: number; hidden: number; visible: number };
}

const CURATED_LISTS = [
  { id: 'aknf', name: 'All Killer No Filler', count: '~590' },
  { id: 'zr00da', name: "zr00da's Curated List", count: '~776' },
  { id: 'mame2003-working', name: 'All Working ROMs', count: '~4200' },
];

const ARCADE_SYSTEMS = new Set(['arcade']);
const LIBRARY_PAGE_SIZE = 200;

function formatBytes(bytes: number): string {
  if (bytes === 0) return '0 B';
  const k = 1024;
  const sizes = ['B', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return `${parseFloat((bytes / Math.pow(k, i)).toFixed(1))} ${sizes[i]}`;
}

export default function LibraryManager() {
  const allSystems = useMemo(() => getAllSystems(), []);
  const [selectedSystem, setSelectedSystem] = useState<string>('');
  const [systemMedia, setSystemMedia] = useState<SystemMediaInfo | null>(null);
  const [switch2Packages, setSwitch2Packages] = useState<Switch2Package[]>([]);
  const [switch2InventoryStatus, setSwitch2InventoryStatus] = useState<'idle' | 'loading' | 'ready' | 'error'>('idle');
  const [loading, setLoading] = useState(false);
  const [filterMissing, setFilterMissing] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const deferredSearchQuery = useDeferredValue(searchQuery);
  const [libraryPage, setLibraryPage] = useState(0);
  const [ascending, setAscending] = useState(true);
  const [uploading, setUploading] = useState<string | null>(null);
  const [storageSummary, setStorageSummary] = useState<Record<string, number>>({});
  const [storageDisplayNames, setStorageDisplayNames] = useState<Record<string, string>>({});
  const [storageLoading, setStorageLoading] = useState(true);
  const uploadRef = useRef<HTMLInputElement>(null);
  const [uploadTarget, setUploadTarget] = useState<{ game: string; type: string } | null>(null);
  const [hiddenGames, setHiddenGames] = useState<Set<string>>(new Set());
  const [scrapeTarget, setScrapeTarget] = useState<{ game: string; title: string } | null>(null);
  const [hideMediaTypes, setHideMediaTypes] = useState<Set<string>>(new Set(['logo']));
  const [showHideOptions, setShowHideOptions] = useState(false);
  const [hideMediaUpdating, setHideMediaUpdating] = useState(false);
  const [storageOpen, setStorageOpen] = useState(false);
  const [compatibilityOpen, setCompatibilityOpen] = useState(false);
  const [scummvmCompatibility, setScummvmCompatibility] = useState<Record<string, ScummVMCompatibility>>({});
  const [systemCompatibility, setSystemCompatibility] = useState<Record<string, CompatibilityIssue>>({});
  const [compatibilityLoading, setCompatibilityLoading] = useState(false);
  const [favoriteUpdating, setFavoriteUpdating] = useState<Set<string>>(() => new Set());
  const [bezelDownloading, setBezelDownloading] = useState<Set<string>>(() => new Set());
  const [mediaRevision, setMediaRevision] = useState(0);
  const [mediaPreview, setMediaPreview] = useState<MediaPreview | null>(null);
  const [previewUnavailable, setPreviewUnavailable] = useState(false);
  const previewAnchorRef = useRef<HTMLButtonElement | null>(null);

  const [curatedListState, setCuratedListState] = useState<CuratedListState | null>(null);
  const [curatedListLoading, setCuratedListLoading] = useState(false);
  const curatedFileRef = useRef<HTMLInputElement>(null);
  const systemControlsRef = useRef<HTMLDivElement>(null);

  const isMameSystem = ARCADE_SYSTEMS.has(selectedSystem);
  const blockedCompatibilityEntries = useMemo(
    () => Object.entries(systemCompatibility)
      .filter(([, entry]) => entry.status === 'incompatible')
      .sort(([a], [b]) => a.localeCompare(b)),
    [systemCompatibility],
  );

  useEffect(() => {
    setStorageLoading(true);
    fetch(`${API_BASE}/api/admin/media-storage`, { cache: 'no-store' })
      .then(r => r.json())
      .then(data => {
        setStorageSummary(data.systems || {});
        setStorageDisplayNames(data.displayNames || {});
      })
      .catch(() => {})
      .finally(() => setStorageLoading(false));
  }, []);

  const visibleStorageSummary = useMemo(() => mergeLegacyNeoGeoStorage(storageSummary), [storageSummary]);
  const totalStorage = useMemo(() =>
    Object.values(visibleStorageSummary).reduce((sum, s) => sum + s, 0),
    [visibleStorageSummary],
  );

  const sortedSystems = useMemo(() => {
    const entries = Object.entries(visibleStorageSummary).sort(([, a], [, b]) => b - a);
    const allIds = new Set(entries.map(([id]) => id));
    allSystems.forEach(s => { if (!allIds.has(s.id)) entries.push([s.id, 0]); });
    return entries;
  }, [visibleStorageSummary, allSystems]);

  const systemsWithData = useMemo(() => sortedSystems.filter(([, s]) => s > 0), [sortedSystems]);
  const systemsEmpty = useMemo(() => sortedSystems.filter(([, s]) => s === 0), [sortedSystems]);

  const loadSystemMedia = useCallback(async (sysId: string, silent = false) => {
    if (!sysId) return;
    if (!silent) setLoading(true);
    try {
      const res = await fetch(`${API_BASE}/api/admin/media-list/${sysId}`, { cache: 'no-store' });
      if (!res.ok) throw new Error(`Server returned ${res.status}`);
      const data = await res.json();
      setSystemMedia({ ...data, games: (data.games || []).map((game: GameMedia) => ({
        ...game,
        title: formatLaunchDisplayTitle(sysId, game.name, { title: game.title, source_file: game.sourceFile }),
      })) });
    } catch (err) {
      toast.error('Failed to load media', { description: err instanceof Error ? err.message : 'Unknown error' });
    } finally {
      if (!silent) setLoading(false);
    }
  }, []);

  const loadCuratedListState = useCallback(async (sysId: string) => {
    if (!ARCADE_SYSTEMS.has(sysId)) {
      setCuratedListState(null);
      return;
    }
    try {
      const res = await fetch(`${API_BASE}/api/admin/curated-list/${sysId}`, { cache: 'no-store' });
      const data = await res.json();
      setCuratedListState(data);
    } catch {
      setCuratedListState(null);
    }
  }, []);

  const loadCompatibility = useCallback(async (sysId: string) => {
    if (!sysId || (sysId !== 'scummvm' && sysId !== 'amstradcpc')) {
      setSystemCompatibility({});
      return;
    }
    setCompatibilityLoading(true);
    try {
      const res = await fetch(`${API_BASE}/api/admin/system-compatibility/${sysId}`, { cache: 'no-store' });
      const data: CompatibilityReportResponse = await res.json();
      setSystemCompatibility(data.report?.games || {});
    } catch {
      setSystemCompatibility({});
    } finally {
      setCompatibilityLoading(false);
    }
  }, []);

  useEffect(() => {
    if (selectedSystem) {
      setCompatibilityOpen(false);
      loadSystemMedia(selectedSystem);
      loadCuratedListState(selectedSystem);
      loadCompatibility(selectedSystem);
      fetch(`${API_BASE}/api/admin/hidden-games/${selectedSystem}`, { cache: 'no-store' })
        .then(r => r.json())
        .then(data => setHiddenGames(new Set(data.games || [])))
        .catch(() => setHiddenGames(new Set()));
      if (selectedSystem === 'scummvm') {
        fetch(`${API_BASE}/api/admin/scummvm-compatibility`, { cache: 'no-store' })
          .then(r => r.json())
          .then(data => setScummvmCompatibility(data.report?.games || {}))
          .catch(() => setScummvmCompatibility({}));
      } else {
        setScummvmCompatibility({});
      }
    }
  }, [selectedSystem, loadSystemMedia, loadCuratedListState, loadCompatibility]);

  useEffect(() => {
    if (selectedSystem !== 'switch2') {
      setSwitch2Packages([]);
      setSwitch2InventoryStatus('idle');
      return;
    }
    let active = true;
    setSwitch2InventoryStatus('loading');
    fetch(`${API_BASE}/api/admin/scan-results`, { cache: 'no-store' })
      .then((response) => response.ok ? response.json() : Promise.reject(new Error(`Scanner returned ${response.status}`)))
      .then((data: { results?: Array<{ systemId: string; packages?: Switch2Package[] }> }) => {
        if (!active) return;
        setSwitch2Packages(data.results?.find((entry) => entry.systemId === 'switch2')?.packages || []);
        setSwitch2InventoryStatus('ready');
      })
      .catch(() => {
        if (!active) return;
        setSwitch2Packages([]);
        setSwitch2InventoryStatus('error');
      });
    return () => { active = false; };
  }, [selectedSystem]);

  const filteredGames = useMemo(() => {
    if (!systemMedia) return [];
    let games = systemMedia.games;
    if (filterMissing) {
      games = games.filter(g => !g.hasLogo || !g.hasBackground || !g.hasCorner || !g.hasVideo);
    }
    if (deferredSearchQuery) {
      const q = deferredSearchQuery.toLowerCase();
      games = games.filter(g => g.name.toLowerCase().includes(q) || g.title.toLowerCase().includes(q));
    }
    const order = new Intl.Collator('en', { numeric: true, sensitivity: 'base' });
    return [...games].sort((a, b) => (ascending ? 1 : -1) * (
      order.compare(a.title || a.name, b.title || b.name) || order.compare(a.name, b.name)
    ));
  }, [systemMedia, filterMissing, deferredSearchQuery, ascending]);

  const libraryPageCount = Math.max(1, Math.ceil(filteredGames.length / LIBRARY_PAGE_SIZE));
  const activeLibraryPage = Math.min(libraryPage, libraryPageCount - 1);
  const visibleGames = useMemo(() => {
    const start = activeLibraryPage * LIBRARY_PAGE_SIZE;
    return filteredGames.slice(start, start + LIBRARY_PAGE_SIZE);
  }, [activeLibraryPage, filteredGames]);
  const activePreview = mediaPreview?.systemId === selectedSystem
    && visibleGames.some((game) => game.name === mediaPreview.gameName)
    ? mediaPreview : null;
  const activePreviewUrl = activePreview ? previewAssetUrl(activePreview, mediaRevision) : '';

  const handleUploadClick = (game: string, type: string) => {
    setUploadTarget({ game, type });
    uploadRef.current?.click();
  };

  const handleFileUpload = useCallback(async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !uploadTarget || !selectedSystem) return;

    setUploading(`${uploadTarget.game}-${uploadTarget.type}`);
    try {
      const params = new URLSearchParams({
        systemId: selectedSystem,
        gameName: uploadTarget.game,
        mediaType: uploadTarget.type,
        filename: file.name,
      });
      const res = await fetch(`${API_BASE}/api/admin/media-upload-binary?${params.toString()}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/octet-stream' },
        body: file,
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || `Server returned ${res.status}`);
      toast.success(`${uploadTarget.type} for ${uploadTarget.game} uploaded`);
      setMediaRevision(Date.now());
      loadSystemMedia(selectedSystem);
    } catch (err) {
      toast.error('Upload failed', { description: err instanceof Error ? err.message : 'Unknown error' });
    } finally {
      setUploading(null);
      if (uploadRef.current) uploadRef.current.value = '';
    }
  }, [uploadTarget, selectedSystem, loadSystemMedia]);

  const toggleHideGame = useCallback(async (gameName: string) => {
    if (!selectedSystem) return;
    const isCurrentlyHidden = hiddenGames.has(gameName);
    try {
      const res = await fetch(`${API_BASE}/api/admin/hide-game`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ systemId: selectedSystem, gameName, hidden: !isCurrentlyHidden }),
      });
      if (!res.ok) throw new Error('Failed');
      setHiddenGames(prev => {
        const next = new Set(prev);
        if (isCurrentlyHidden) next.delete(gameName); else next.add(gameName);
        return next;
      });
      toast.success(isCurrentlyHidden ? 'Game unhidden' : 'Game hidden');
    } catch {
      toast.error('Failed to update visibility');
    }
  }, [selectedSystem, hiddenGames]);

  const toggleFavorite = useCallback(async (game: GameMedia) => {
    if (!selectedSystem) return;
    const requestSystem = selectedSystem;
    const favoriteKey = `${requestSystem}:${game.name}`;
    const enabled = !game.favorite;
    setFavoriteUpdating((current) => new Set(current).add(favoriteKey));
    setSystemMedia((current) => {
      if (!current || current.systemId !== requestSystem) return current;
      return {
        ...current,
        games: current.games.map((candidate) => (
          candidate.name === game.name ? { ...candidate, favorite: enabled } : candidate
        )),
      };
    });

    try {
      const response = await fetch(`${API_BASE}/api/admin/library/favorites`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          systemId: requestSystem,
          gameKey: game.name,
          enabled,
        }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || 'Favorite could not be updated');
      toast.success(enabled ? 'Added to favorites' : 'Removed from favorites');
    } catch (error) {
      setSystemMedia((current) => {
        if (!current || current.systemId !== requestSystem) return current;
        return {
          ...current,
          games: current.games.map((candidate) => (
            candidate.name === game.name ? { ...candidate, favorite: !enabled } : candidate
          )),
        };
      });
      toast.error('Favorite could not be updated', {
        description: error instanceof Error ? error.message : 'Unknown error',
      });
    } finally {
      setFavoriteUpdating((current) => {
        const next = new Set(current);
        next.delete(favoriteKey);
        return next;
      });
    }
  }, [selectedSystem]);

  const downloadGameBezel = useCallback(async (game: GameMedia) => {
    if (!selectedSystem) return;
    const key = `${selectedSystem}:${game.name}`;
    setBezelDownloading((current) => new Set(current).add(key));
    try {
      const response = await fetch(`${API_BASE}/api/admin/bezels/download-game`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ systemId: selectedSystem, gameName: game.name }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || 'Game bezel could not be downloaded');
      toast.success('Game bezel downloaded', { description: data.matchedTitle || game.title });
      setMediaRevision(Date.now());
      await loadSystemMedia(selectedSystem);
    } catch (error) {
      toast.error('Game bezel not found', {
        description: error instanceof Error ? error.message : 'Unknown error',
      });
    } finally {
      setBezelDownloading((current) => {
        const next = new Set(current);
        next.delete(key);
        return next;
      });
    }
  }, [loadSystemMedia, selectedSystem]);

  const hideAllWithoutMedia = useCallback(async () => {
    if (!selectedSystem || !systemMedia) return;
    const gamesToHide = systemMedia.games.filter(g => {
      if (g.ps3Iso) return false;
      if (hideMediaTypes.has('logo') && !g.hasLogo) return true;
      if (hideMediaTypes.has('box') && !g.hasCorner) return true;
      if (hideMediaTypes.has('screen') && !g.hasBackground) return true;
      if (hideMediaTypes.has('video') && !g.hasVideo) return true;
      return false;
    });
    if (gamesToHide.length === 0) {
      toast.info('All games have the selected media types');
      return;
    }
    setHideMediaUpdating(true);
    try {
      const response = await fetch(`${API_BASE}/api/admin/hide-games-batch`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ systemId: selectedSystem, gameNames: gamesToHide.map((game) => game.name) }),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok || !result.success) throw new Error(result.error || 'Hide filter could not be saved');
      setHiddenGames(prev => {
        const next = new Set(prev);
        gamesToHide.forEach(g => next.add(g.name));
        return next;
      });
      toast.success(`${result.hidden} games hidden`);
      setShowHideOptions(false);
    } catch (error) {
      toast.error('Could not hide games', {
        description: error instanceof Error ? error.message : 'Unknown error',
      });
    } finally {
      setHideMediaUpdating(false);
    }
  }, [selectedSystem, systemMedia, hideMediaTypes]);

  const applyCuratedList = useCallback(async (listId: string, customList?: string[]) => {
    if (!selectedSystem) return;
    setCuratedListLoading(true);
    try {
      const res = await fetch(`${API_BASE}/api/admin/apply-curated-list`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ systemId: selectedSystem, listId, customList }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed');
      const [hiddenRes, curatedRes] = await Promise.all([
        fetch(`${API_BASE}/api/admin/hidden-games/${selectedSystem}`).then(r => r.json()),
        fetch(`${API_BASE}/api/admin/curated-list/${selectedSystem}`).then(r => r.json()),
      ]);
      setHiddenGames(new Set(hiddenRes.games || []));
      setCuratedListState(curatedRes);
      if (listId === 'none') {
        toast.success('Filter cleared — all games visible');
      } else {
        const listName = CURATED_LISTS.find(l => l.id === listId)?.name || 'Custom List';
        toast.success(`${listName} applied`, { description: `${data.stats.visible} visible, ${data.stats.hidden} hidden` });
      }
    } catch (err) {
      toast.error('Failed to apply list', { description: err instanceof Error ? err.message : 'Unknown error' });
    } finally {
      setCuratedListLoading(false);
    }
  }, [selectedSystem]);

  const handleCuratedFileUpload = useCallback(async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const res = await fetch(`${API_BASE}/api/admin/upload-curated-list`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ content: text }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to parse');
      await applyCuratedList('custom', data.names);
    } catch (err) {
      toast.error('Failed to upload list', { description: err instanceof Error ? err.message : 'Unknown error' });
    } finally {
      if (curatedFileRef.current) curatedFileRef.current.value = '';
    }
  }, [applyCuratedList]);

  const mediaStatusIcon = (game: GameMedia, type: MediaPreviewType, has: boolean) => {
    if (!has) return <X aria-label={`${PREVIEW_ASSETS[type].label} missing`} className="mx-auto size-3.5 text-destructive/50" />;
    const label = PREVIEW_ASSETS[type].label;
    return (
      <button
        type="button"
        aria-label={`Preview ${label.toLowerCase()} for ${game.title}`}
        aria-haspopup="dialog"
        aria-expanded={activePreview?.gameName === game.name && activePreview.type === type}
        title={`Preview ${label.toLowerCase()}`}
        className="inline-flex size-7 items-center justify-center rounded-full text-green-500 transition-colors hover:bg-green-500/10 hover:text-green-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-green-400"
        onClick={(event) => {
          if (activePreview?.gameName === game.name && activePreview.type === type) {
            setMediaPreview(null);
            return;
          }
          previewAnchorRef.current = event.currentTarget;
          setPreviewUnavailable(false);
          setMediaPreview({ systemId: selectedSystem, gameName: game.name, gameTitle: game.title, type });
        }}
      >
        <Check className="size-4" aria-hidden="true" />
      </button>
    );
  };

  const handleQuickSystemSelect = useCallback((sysId: string) => {
    setLibraryPage(0);
    setSelectedSystem(sysId);
    requestAnimationFrame(() => {
      systemControlsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    });
  }, []);

  const resolveStorageLabel = useCallback((sysId: string) => {
    const sys = allSystems.find((s) => s.id === sysId);
    const apiLabel = storageDisplayNames[sysId];
    return storageSystemLabel(sysId, apiLabel, sys?.name);
  }, [allSystems, storageDisplayNames]);

  return (
    <div className={`flex min-h-[calc(100dvh-7rem)] w-full min-w-0 flex-col gap-3 pb-2 lg:h-[calc(100dvh-7rem)] lg:min-h-0 ${(storageOpen || compatibilityOpen) ? 'lg:overflow-y-auto' : 'lg:overflow-hidden'}`}>
      <div>
        <h1 className="text-2xl font-bold tracking-tight" style={{ lineHeight: '1.1' }}>
          Library Manager
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">Manage game visibility and media across every system.</p>
      </div>

      <Collapsible open={storageOpen} onOpenChange={setStorageOpen} className="shrink-0 overflow-hidden rounded-lg border border-border bg-card">
        <CollapsibleTrigger className="flex w-full cursor-pointer items-center justify-between gap-4 px-4 py-3 transition-colors hover:bg-muted/30">
          <div className="flex min-w-0 items-center gap-3">
            <HardDrive className="size-5 shrink-0 text-primary" aria-hidden="true" />
            <div className="min-w-0 text-left">
              <h2 className="text-sm font-semibold text-foreground">Media Storage</h2>
              <p className="truncate text-[11px] text-muted-foreground">
                Compact system inventory; select a row to manage its media.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <Badge variant="outline" className="font-mono text-[10px] font-normal text-muted-foreground">
              {storageLoading ? '…' : formatBytes(totalStorage)} total
            </Badge>
            <ChevronDown className={`size-4 text-muted-foreground transition-transform ${storageOpen ? 'rotate-180' : ''}`} />
          </div>
        </CollapsibleTrigger>
        <CollapsibleContent>
          <div className="flex flex-col gap-3 border-t border-border bg-muted/10 p-3">
            {systemsWithData.length > 0 && (
              <div className="flex flex-col gap-2">
                <div className="flex items-center justify-between gap-3">
                  <p className="text-[10px] font-medium uppercase tracking-wider text-muted-foreground">Active systems · largest first</p>
                  <p className="text-[11px] font-mono text-muted-foreground">{systemsWithData.length} systems</p>
                </div>
                <div
                  aria-label="Media storage by system"
                  className="grid max-h-[clamp(20rem,46dvh,34rem)] scroll-pb-2 grid-cols-2 gap-px overflow-y-auto overscroll-contain rounded-md border border-border bg-border [scrollbar-gutter:stable] md:grid-cols-3 lg:grid-cols-4 2xl:max-h-none 2xl:grid-cols-6 2xl:overflow-visible"
                  role="region"
                >
                  {systemsWithData.map(([sysId, size]) => {
                    const pct = (size / totalStorage) * 100;
                    const isSelected = selectedSystem === sysId;
                    const storageLabel = resolveStorageLabel(sysId);
                    return (
                      <button
                        key={sysId}
                        type="button"
                        onClick={() => handleQuickSystemSelect(sysId)}
                        className={`group flex min-h-9 min-w-0 items-center gap-2 bg-card px-2 py-1.5 text-left transition-colors ${
                          isSelected
                            ? 'bg-primary/10 ring-1 ring-inset ring-primary/35'
                            : 'hover:bg-muted/50'
                        }`}
                        title={`${storageLabel}: ${formatBytes(size)} (${pct.toFixed(1)}%)${sysId === 'neogeoaes' && storageSummary.neogeo ? ' including legacy MVS media' : ''}`}
                      >
                        <PlatformIcon systemId={sysId} className="size-6 shrink-0 drop-shadow-[0_1px_3px_rgba(0,0,0,0.5)]" />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-baseline gap-2">
                            <p className="truncate text-xs font-medium text-foreground">{storageLabel}</p>
                            <span className="hidden truncate font-mono text-[9px] text-muted-foreground sm:inline">{sysId}</span>
                            {sysId === 'neogeoaes' && storageSummary.neogeo > 0 && (
                              <span className="hidden truncate text-[9px] text-muted-foreground xl:inline">includes legacy MVS media</span>
                            )}
                          </div>
                          <div className="mt-1 h-0.5 overflow-hidden rounded-full bg-muted">
                            <div className="h-full rounded-full bg-primary/80" style={{ width: `${Math.max(4, pct)}%` }} />
                          </div>
                        </div>
                        <div className="w-16 shrink-0 text-right">
                          <p className="font-mono text-[11px] font-medium text-foreground">{formatBytes(size)}</p>
                          <p className="font-mono text-[9px] text-muted-foreground">{pct.toFixed(1)}%</p>
                        </div>
                      </button>
                    );
                  })}
                  <div aria-hidden="true" className="h-2 bg-card lg:col-span-2 xl:col-span-3" data-storage-scroll-end />
                </div>
              </div>
            )}
            {systemsEmpty.length > 0 && (
              <div className="rounded-md border border-border/70 bg-background/30 p-2.5">
                <p className="mb-1.5 text-[9px] font-medium uppercase tracking-wider text-muted-foreground">
                  No media yet ({systemsEmpty.length})
                </p>
                <div className="flex flex-wrap gap-1">
                  {systemsEmpty.map(([sysId]) => {
                    return (
                      <button
                        key={sysId}
                        type="button"
                        onClick={() => handleQuickSystemSelect(sysId)}
                        className="max-w-28 cursor-pointer truncate rounded border border-border/60 bg-muted/40 px-1.5 py-0.5 text-[9px] text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                        title={resolveStorageLabel(sysId)}
                      >
                        {resolveStorageLabel(sysId)}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        </CollapsibleContent>
      </Collapsible>

      <div ref={systemControlsRef} className="flex gap-3 items-end flex-wrap scroll-mt-24">
        <div className="space-y-1.5 min-w-[200px]">
          <label className="text-sm font-medium">System</label>
          <Select
            value={selectedSystem}
            onValueChange={(value) => {
              setLibraryPage(0);
              setSelectedSystem(value);
            }}
          >
            <SelectTrigger className="h-10 overflow-visible px-2.5 focus:ring-inset focus:ring-offset-0">
              {selectedSystem ? (
                <SystemSelectLabel
                  systemId={selectedSystem}
                  label={`${allSystems.find((system) => system.id === selectedSystem)?.name || selectedSystem}${selectedSystem === 'ps2' ? ' · Beta' : ''}`}
                  iconClassName="size-6"
                />
              ) : (
                <SelectValue placeholder="Select a system" />
              )}
            </SelectTrigger>
            <SelectContent align="start" collisionPadding={12} className="min-w-[16rem]">
              {[...allSystems].sort((a, b) => a.name.localeCompare(b.name)).map((s) => (
                <SelectItem key={s.id} value={s.id} className="mx-1 w-[calc(100%-0.5rem)] pl-9 pr-3">
                  <SystemSelectLabel systemId={s.id} label={`${s.name}${s.releaseStatus === 'beta' ? ' · Beta' : ''}`} iconClassName="size-7" />
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1.5 flex-1 min-w-[200px]">
          <label className="text-sm font-medium">Search</label>
          <Input
            value={searchQuery}
            onChange={(e) => {
              setLibraryPage(0);
              setSearchQuery(e.target.value);
            }}
            placeholder="Filter by game name…"
            className="h-9 text-sm"
          />
        </div>
        <Button
          variant={filterMissing ? 'default' : 'outline'}
          size="sm"
          onClick={() => {
            setLibraryPage(0);
            setFilterMissing(!filterMissing);
          }}
          className="h-9"
        >
          <AlertCircle className="w-3.5 h-3.5 mr-1.5" />
          {filterMissing ? 'Showing Missing' : 'Missing Media'}
        </Button>
        <div className="relative">
          <Button
            variant="outline"
            size="sm"
            onClick={() => setShowHideOptions(!showHideOptions)}
            className="h-9"
          >
            <EyeOff className="w-3.5 h-3.5 mr-1.5" />
            Hide Without Media
          </Button>
          {showHideOptions && (
            <div className="absolute top-full left-0 mt-1 z-50 bg-popover border border-border rounded-lg shadow-lg p-3 space-y-3 min-w-[220px]">
              <p className="text-xs text-muted-foreground font-medium">Hide games missing:</p>
              {[
                { key: 'logo', label: 'Logo' },
                { key: 'box', label: 'Box Art' },
                { key: 'screen', label: 'Screenshot' },
                { key: 'video', label: 'Video' },
              ].map(({ key, label }) => (
                <label key={key} className="flex items-center gap-2 text-sm cursor-pointer">
                  <Checkbox
                    checked={hideMediaTypes.has(key)}
                    onCheckedChange={(checked) => {
                      setHideMediaTypes(prev => {
                        const next = new Set(prev);
                        if (checked) next.add(key); else next.delete(key);
                        return next;
                      });
                    }}
                  />
                  {label}
                </label>
              ))}
              <div className="flex gap-2 pt-1">
                <Button size="sm" className="h-7 text-xs flex-1" onClick={hideAllWithoutMedia} disabled={hideMediaTypes.size === 0 || hideMediaUpdating}>
                  {hideMediaUpdating ? 'Applying...' : 'Apply'}
                </Button>
                <Button size="sm" variant="outline" className="h-7 text-xs" onClick={() => setShowHideOptions(false)} disabled={hideMediaUpdating}>
                  Cancel
                </Button>
              </div>
            </div>
          )}
        </div>
      </div>

      {isMameSystem && selectedSystem && (
        <Card className="border-primary/20 bg-card/70">
          <CardHeader className="px-3 py-2.5">
            <CardTitle className="text-sm font-semibold flex items-center gap-2">
              <ListFilter className="w-4 h-4 text-primary" />
              Curated List Filter
              {curatedListState?.listId && curatedListState.listId !== 'none' && (
                <Badge variant="secondary" className="ml-auto text-[10px] font-normal">
                  Active
                </Badge>
              )}
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 px-3 pb-3">
            <div className="flex gap-3 items-end flex-wrap">
              <div className="space-y-1.5 flex-1 min-w-[240px]">
                <label className="text-xs text-muted-foreground">Apply a pre-built or custom list to filter your ROM set</label>
                <Select
                  value={curatedListState?.listId || 'none'}
                  onValueChange={(val) => {
                    if (val === 'upload') {
                      curatedFileRef.current?.click();
                    } else {
                      applyCuratedList(val);
                    }
                  }}
                  disabled={curatedListLoading}
                >
                  <SelectTrigger className="h-9">
                    <SelectValue placeholder="Select a curated list…" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">None (Show All)</SelectItem>
                    {CURATED_LISTS.map(list => (
                      <SelectItem key={list.id} value={list.id}>
                        {list.name} ({list.count})
                      </SelectItem>
                    ))}
                    <SelectItem value="upload">
                      <span className="flex items-center gap-1.5">
                        <FileUp className="w-3.5 h-3.5" />
                        Upload Custom List…
                      </span>
                    </SelectItem>
                  </SelectContent>
                </Select>
              </div>
              {curatedListLoading && (
                <div className="flex items-center gap-2 text-xs text-muted-foreground pb-1">
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  Applying…
                </div>
              )}
            </div>

            {curatedListState && curatedListState.listId !== 'none' && (
              <div className="flex items-center gap-3 rounded-md border border-primary/20 bg-primary/5 px-4 py-2.5">
                <Check className="w-4 h-4 text-primary shrink-0" />
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium text-foreground">
                    {curatedListState.listName || curatedListState.listId}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {curatedListState.stats.visible.toLocaleString()} visible · {curatedListState.stats.hidden.toLocaleString()} hidden
                    {curatedListState.stats.total > 0 && (
                      <span className="ml-1 text-muted-foreground/60">
                        of {curatedListState.stats.total.toLocaleString()} total
                      </span>
                    )}
                  </p>
                </div>
                <Button
                  variant="ghost"
                  size="sm"
                  className="h-7 text-xs text-destructive hover:text-destructive hover:bg-destructive/10"
                  onClick={() => applyCuratedList('none')}
                  disabled={curatedListLoading}
                >
                  <Trash2 className="w-3 h-3 mr-1" />
                  Clear
                </Button>
              </div>
            )}

            <p className="text-[10px] text-muted-foreground leading-relaxed">
              Curated lists hide games not in the selected set. You can upload your own <code className="text-[10px] bg-muted px-1 rounded">.txt</code> or <code className="text-[10px] bg-muted px-1 rounded">.csv</code> file with one ROM name per line (no extensions).
            </p>
          </CardContent>
        </Card>
      )}

      {(selectedSystem === 'scummvm' || selectedSystem === 'amstradcpc') && (
        <Collapsible className="shrink-0" open={compatibilityOpen} onOpenChange={setCompatibilityOpen}>
          <Card className="border-yellow-500/20 bg-gradient-to-br from-card to-yellow-500/[0.03]">
            <CollapsibleTrigger asChild>
              <button
                type="button"
                className="flex w-full items-center justify-between gap-3 px-3 py-2.5 text-left transition-colors hover:bg-muted/20"
              >
                <div className="min-w-0">
                  <div className="text-sm font-semibold flex items-center gap-2">
                    <AlertCircle className="w-4 h-4 text-yellow-500" />
                    Compatibility & Auto-Hide
                  </div>
                  <div className="mt-1 flex items-center gap-2 text-xs text-muted-foreground">
                    {compatibilityLoading ? (
                      <>
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        <span>Loading compatibility data…</span>
                      </>
                    ) : (
                      <>
                        <Badge variant="secondary">
                          {blockedCompatibilityEntries.length} blocked
                        </Badge>
                        <span>
                          {selectedSystem === 'scummvm'
                            ? 'Collapsed by default to keep the library screen clean.'
                            : 'Known broken holdouts stay tucked away until you need them.'}
                        </span>
                      </>
                    )}
                  </div>
                </div>
                <ChevronDown className={`h-4 w-4 shrink-0 text-muted-foreground transition-transform ${compatibilityOpen ? 'rotate-180' : ''}`} />
              </button>
            </CollapsibleTrigger>
            <CollapsibleContent>
              <CardContent className="space-y-2 px-3 pb-3 pt-0 text-xs">
                <p className="text-muted-foreground">
                  {selectedSystem === 'scummvm'
                    ? 'ScummVM compatibility audit and hidden-game decisions belong here in Library Manager, since this is where media and visibility are managed.'
                    : 'Known Amstrad core holdouts are tracked here so broken titles stay auto-hidden and clearly labeled in the library.'}
                </p>
                {blockedCompatibilityEntries.length > 0 && (
                  <div role="region" aria-label="Compatibility results" tabIndex={0} className="max-h-[40dvh] overflow-y-auto overscroll-contain space-y-2 rounded-md border border-border bg-background/40 p-3">
                    {blockedCompatibilityEntries.map(([gameName, entry]) => (
                      <div key={gameName} className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <div className="font-medium text-foreground">{entry.gameName || gameName}</div>
                          <div className="text-muted-foreground">{entry.detail || entry.reason}</div>
                        </div>
                        <Badge variant="destructive" className="shrink-0">
                          auto-hidden
                        </Badge>
                      </div>
                    ))}
                  </div>
                )}
                {blockedCompatibilityEntries.length === 0 && !compatibilityLoading && (
                  <div className="rounded-md border border-border bg-background/40 px-3 py-2 text-muted-foreground">
                    No blocked compatibility entries for this system right now.
                  </div>
                )}
              </CardContent>
            </CollapsibleContent>
          </Card>
        </Collapsible>
      )}

      <details className="group rounded-lg border border-border bg-muted/20 px-3 py-2 text-xs">
        <summary className="cursor-pointer list-none text-xs font-medium [&::-webkit-details-marker]:hidden">Media format reference <span className="ml-1 font-normal text-muted-foreground group-open:hidden">Show</span></summary>
        <div className="mt-2 grid grid-cols-2 gap-3 border-t border-border/60 pt-2 text-muted-foreground md:grid-cols-4">
          <div className="flex items-center gap-2"><Image className="w-3.5 h-3.5 text-primary shrink-0" /> <div><strong>Logo</strong><br/>PNG, ~400×150px</div></div>
          <div className="flex items-center gap-2"><Package2 className="w-3.5 h-3.5 text-primary shrink-0" /> <div><strong>Box Art</strong><br/>PNG/JPG, ~264×376px</div></div>
          <div className="flex items-center gap-2"><MonitorPlay className="w-3.5 h-3.5 text-primary shrink-0" /> <div><strong>Screenshot</strong><br/>PNG/JPG, ~640×480px</div></div>
          <div className="flex items-center gap-2"><Film className="w-3.5 h-3.5 text-primary shrink-0" /> <div><strong>Video</strong><br/>MP4, ~320×240, 15–30s</div></div>
        </div>
      </details>

      {loading && (
        <div className="flex items-center gap-2 text-sm text-muted-foreground">
          <div className="w-4 h-4 border-2 border-primary/30 border-t-primary rounded-full animate-spin" />
          Loading media…
        </div>
      )}

      {!loading && selectedSystem && filteredGames.length > 0 && (
        <div className="flex min-h-[24rem] flex-1 flex-col overflow-hidden rounded-lg border border-border">
          <div className="border-b border-border px-4 py-2 bg-muted/30 flex items-center justify-between">
            <span className="text-sm font-medium">{filteredGames.length} games</span>
            {systemMedia && <span className="text-xs text-muted-foreground">{formatBytes(systemMedia.totalSize)}</span>}
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto pr-4 [scrollbar-gutter:stable]">
            <table className="w-full text-xs">
              <thead className="sticky top-0 bg-muted/90 backdrop-blur-sm">
                <tr className="border-b border-border">
                  <th className="text-left px-3 py-2 font-medium text-muted-foreground" aria-sort={ascending ? 'ascending' : 'descending'}>
                    <button type="button" className="hover:text-foreground" onClick={() => {
                      setAscending(current => !current);
                      setLibraryPage(0);
                    }}>Game {ascending ? 'A-Z' : 'Z-A'}</button>
                  </th>
                  <th className="text-center w-16 py-2 font-medium text-muted-foreground">Logo</th>
                  <th className="text-center w-16 py-2 font-medium text-muted-foreground">Box</th>
                  <th className="text-center w-16 py-2 font-medium text-muted-foreground">Screen</th>
                  <th className="text-center w-16 py-2 font-medium text-muted-foreground">Video</th>
                  <th className="text-center w-16 py-2 font-medium text-muted-foreground">Bezel</th>
                  <th className="text-center w-36 py-2 font-medium text-muted-foreground">Actions</th>
                </tr>
              </thead>
              <tbody>
                {visibleGames.map((game) => (
                  <tr
                    key={game.name}
                    className={`border-b border-border/30 hover:bg-muted/20 ${game.compatibility?.status === 'incompatible' ? 'bg-destructive/5' : ''}`}
                  >
                    <td className="px-3 py-2 max-w-[300px]" title={game.title}>
                      <div className="flex items-start gap-1.5">
                        {!game.ps3Iso && <button
                          type="button"
                          aria-label={game.favorite ? `Remove ${game.title} from favorites` : `Add ${game.title} to favorites`}
                          aria-pressed={Boolean(game.favorite)}
                          disabled={favoriteUpdating.has(`${selectedSystem}:${game.name}`)}
                          onClick={() => void toggleFavorite(game)}
                          className={`flex size-4 shrink-0 items-center justify-center transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-amber-400/60 disabled:cursor-wait disabled:opacity-60 ${
                            game.favorite
                              ? 'text-amber-300 hover:text-amber-200'
                              : 'text-muted-foreground hover:text-amber-300'
                          }`}
                          title={game.favorite ? 'Remove from favorites' : 'Add to favorites'}
                        >
                          {favoriteUpdating.has(`${selectedSystem}:${game.name}`) ? (
                            <Loader2 className="size-3 animate-spin" />
                          ) : (
                            <Star className={`size-3 ${game.favorite ? 'fill-current' : ''}`} />
                          )}
                        </button>}
                        <div className="min-w-0 flex-1">
                          <div className="flex min-w-0 items-center gap-1.5">
                            <div className="truncate">{game.title}</div>
                            {game.ps3Iso && <span className="shrink-0 text-xs text-muted-foreground">PS3 ISO</span>}
                            {getFdsLanguageBadge(selectedSystem, game.sourceFile, systemMedia?.fdsLanguageLabelMode) && (
                              <Badge variant="secondary" className="shrink-0 text-[9px] uppercase tracking-[0.08em]">
                                {getFdsLanguageBadge(selectedSystem, game.sourceFile, systemMedia?.fdsLanguageLabelMode)}
                              </Badge>
                            )}
                          </div>
                          {game.compatibility && (
                            <div className="mt-1 flex items-center gap-1.5">
                              <Badge variant={game.compatibility.status === 'incompatible' ? 'destructive' : 'secondary'} className="text-[10px]">
                                {game.compatibility.status === 'incompatible' ? 'Known broken' : game.compatibility.status}
                              </Badge>
                              <span className="truncate text-[10px] text-muted-foreground" title={game.compatibility.detail || game.compatibility.reason || ''}>
                                {game.compatibility.reason || game.compatibility.detail}
                              </span>
                            </div>
                          )}
                          {selectedSystem === 'scummvm' && (
                            <div className="mt-0.5 flex items-center gap-1.5">
                              <ScummVMIdEditor
                                gameName={game.name}
                                currentId={game.scummvm_id || ''}
                                isOverride={game.scummvm_id_override || false}
                                onUpdated={() => loadSystemMedia(selectedSystem)}
                              />
                              {scummvmCompatibility[game.name] && (
                                <span className={`text-[10px] ${
                                  scummvmCompatibility[game.name].status === 'incompatible' ? 'text-destructive' :
                                  scummvmCompatibility[game.name].status === 'warning' ? 'text-yellow-500' :
                                  'text-green-500'
                                }`} title={scummvmCompatibility[game.name].detail || scummvmCompatibility[game.name].reason || ''}>
                                  {scummvmCompatibility[game.name].status === 'compatible' ? '✓' : scummvmCompatibility[game.name].status === 'warning' ? '⚠' : '✗'}
                                </span>
                              )}
                            </div>
                          )}
                        </div>
                      </div>
                    </td>
                    <td className="text-center w-16 py-1.5">{mediaStatusIcon(game, 'logo', game.hasLogo)}</td>
                    <td className="text-center w-16 py-1.5">{mediaStatusIcon(game, 'box', game.hasCorner)}</td>
                    <td className="text-center w-16 py-1.5">{mediaStatusIcon(game, 'screen', game.hasBackground)}</td>
                    <td className="text-center w-16 py-1.5">{mediaStatusIcon(game, 'video', game.hasVideo)}</td>
                    <td className="text-center w-16 py-1.5">{mediaStatusIcon(game, 'bezel', game.hasBezel)}</td>
                    <td className="text-center w-36 py-1.5">
                      <div className="flex items-center justify-center gap-1">
                        <button onClick={() => handleUploadClick(game.name, 'logos')} className="p-1 rounded hover:bg-muted" title="Upload/replace logo">
                          <Upload className="w-3 h-3 text-muted-foreground" />
                        </button>
                        <button onClick={() => handleUploadClick(game.name, 'corners')} className="p-1 rounded hover:bg-muted" title="Upload/replace box art">
                          <Package2 className="w-3 h-3 text-muted-foreground" />
                        </button>
                        <button onClick={() => handleUploadClick(game.name, 'backgrounds')} className="p-1 rounded hover:bg-muted" title="Upload/replace screenshot">
                          <MonitorPlay className="w-3 h-3 text-muted-foreground" />
                        </button>
                        <button onClick={() => handleUploadClick(game.name, 'videos')} className="p-1 rounded hover:bg-muted" title="Upload/replace video">
                          <Film className="w-3 h-3 text-muted-foreground" />
                        </button>
                        <button onClick={() => handleUploadClick(game.name, 'bezels')} className="p-1 rounded hover:bg-muted" title="Upload a custom per-game bezel (replaces this game's existing bezel)">
                          <Upload className="w-3 h-3 text-cyan-400/80" />
                        </button>
                        <button
                          onClick={() => void downloadGameBezel(game)}
                          disabled={bezelDownloading.has(`${selectedSystem}:${game.name}`)}
                          className="p-1 rounded hover:bg-muted disabled:cursor-wait disabled:opacity-50"
                          title="Optional: search The Bezel Project by game title and download a matching bezel"
                          aria-label={`Optional: search The Bezel Project for a matching bezel for ${game.title}`}
                        >
                          {bezelDownloading.has(`${selectedSystem}:${game.name}`)
                            ? <Loader2 className="w-3 h-3 animate-spin text-cyan-400" />
                            : <Download className="w-3 h-3 text-cyan-400/80" />}
                        </button>
                        <button className="p-1 rounded hover:bg-muted" title="Manual scrape — search ScreenScraper by name" aria-label={`Search ScreenScraper for ${game.title}`} onClick={() => setScrapeTarget({ game: game.name, title: game.title })}>
                          <Search className="w-3 h-3 text-muted-foreground" />
                        </button>
                        {!game.ps3Iso && <button
                          className={`p-1 rounded hover:bg-muted ${hiddenGames.has(game.name) ? 'bg-destructive/10' : ''} ${game.compatibility?.autoHidden ? 'opacity-60 cursor-not-allowed' : ''}`}
                          title={
                            game.compatibility?.autoHidden
                              ? 'Auto-hidden due to a known compatibility issue'
                              : hiddenGames.has(game.name)
                                ? 'Unhide this game'
                                : 'Hide this game from frontend'
                          }
                          onClick={() => {
                            if (game.compatibility?.autoHidden) return;
                            toggleHideGame(game.name);
                          }}
                        >
                          <EyeOff className={`w-3 h-3 ${hiddenGames.has(game.name) ? 'text-destructive' : 'text-muted-foreground'}`} />
                        </button>}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {libraryPageCount > 1 && (
            <div className="flex h-9 shrink-0 items-center justify-between border-t border-border bg-muted/20 px-3 text-[11px] text-muted-foreground">
              <span>
                {(activeLibraryPage * LIBRARY_PAGE_SIZE) + 1}-{Math.min((activeLibraryPage + 1) * LIBRARY_PAGE_SIZE, filteredGames.length)} of {filteredGames.length}
              </span>
              <div className="flex items-center gap-1">
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="h-7 px-2 text-xs"
                  disabled={activeLibraryPage === 0}
                  onClick={() => setLibraryPage((page) => Math.max(0, page - 1))}
                >
                  <ChevronLeft className="mr-1 size-3.5" />
                  Previous
                </Button>
                <span className="min-w-16 text-center font-mono">
                  {activeLibraryPage + 1} / {libraryPageCount}
                </span>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="h-7 px-2 text-xs"
                  disabled={activeLibraryPage >= libraryPageCount - 1}
                  onClick={() => setLibraryPage((page) => Math.min(libraryPageCount - 1, page + 1))}
                >
                  Next
                  <ChevronRight className="ml-1 size-3.5" />
                </Button>
              </div>
            </div>
          )}
        </div>
      )}

      {!loading && selectedSystem === 'switch2' && (
        <section className="rounded-xl border border-amber-500/25 bg-amber-500/5 p-4" aria-label="Switch 2 NUP inventory">
          <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-foreground">Switch 2 NUP inventory</h3>
              <p className="text-xs text-muted-foreground">Scanner-indexed packages. Game content and native play still need verification.</p>
            </div>
            <Badge variant="outline" className="border-amber-500/40 text-amber-300">{switch2Packages.length} indexed</Badge>
          </div>
          {switch2InventoryStatus === 'error' ? (
            <p className="text-sm text-amber-300">Scanner inventory is unavailable. Check ROM Scanner and retry.</p>
          ) : switch2InventoryStatus !== 'ready' ? (
            <p className="text-sm text-muted-foreground">Loading NUP inventory…</p>
          ) : switch2Packages.length === 0 ? (
            <p className="text-sm text-muted-foreground">No root NUP packages are indexed.</p>
          ) : (
            <div className="max-h-64 divide-y divide-border/60 overflow-y-auto rounded-lg border border-border/70 bg-background/40">
              {switch2Packages.map((item) => (
                <div key={item.sourceFile} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-xs">
                  <span className="min-w-0 break-all font-medium text-foreground">{item.sourceFile}</span>
                  <span className="shrink-0 text-amber-300">{item.duplicateTitleId ? 'Duplicate title ID' : 'Needs review'}</span>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {!loading && selectedSystem && selectedSystem !== 'switch2' && filteredGames.length === 0 && (
        <div className="text-center py-12 text-muted-foreground">
          <FolderOpen className="w-8 h-8 mx-auto mb-3 opacity-50" />
          <p className="text-sm">{filterMissing ? 'All games have complete media!' : 'No games found for this system.'}</p>
        </div>
      )}

      {!selectedSystem && (
        <div className="text-center py-12 text-muted-foreground">
          <FolderOpen className="w-8 h-8 mx-auto mb-3 opacity-50" />
          <p className="text-sm">Select a system to manage game media</p>
        </div>
      )}

      <Popover open={Boolean(activePreview)} onOpenChange={(open) => { if (!open) setMediaPreview(null); }}>
        <PopoverPrimitive.Anchor virtualRef={previewAnchorRef} />
        {activePreview && (
          <PopoverContent side="top" align="center" sideOffset={10} collisionPadding={12} className="w-[min(28rem,calc(100vw-2rem))] space-y-3 p-3">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="text-xs font-semibold text-foreground">{PREVIEW_ASSETS[activePreview.type].label} preview</p>
                <p className="truncate text-xs text-muted-foreground" title={activePreview.gameTitle}>{activePreview.gameTitle}</p>
              </div>
              <button type="button" aria-label="Close media preview" className="rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary" onClick={() => setMediaPreview(null)}>
                <X className="size-4" aria-hidden="true" />
              </button>
            </div>
            {previewUnavailable ? (
              <p role="status" className="rounded-md bg-muted/40 p-4 text-sm text-muted-foreground">This media could not be displayed. Check or replace the file in Library Manager.</p>
            ) : activePreview.type === 'video' ? (
              <video key={activePreviewUrl} src={activePreviewUrl} aria-label={`Video preview for ${activePreview.gameTitle}`} controls playsInline preload="metadata" className="aspect-video max-h-[50vh] w-full rounded bg-black object-contain" onError={() => setPreviewUnavailable(true)} />
            ) : (
              <img key={activePreviewUrl} src={activePreviewUrl} alt={`${PREVIEW_ASSETS[activePreview.type].label} for ${activePreview.gameTitle}`} className="max-h-[50vh] w-full rounded bg-muted/30 object-contain" onError={() => setPreviewUnavailable(true)} />
            )}
          </PopoverContent>
        )}
      </Popover>

      <input ref={uploadRef} type="file" className="hidden" onChange={handleFileUpload} accept="image/png,image/jpeg,video/mp4" />
      <input ref={curatedFileRef} type="file" className="hidden" onChange={handleCuratedFileUpload} accept=".txt,.csv,text/plain" />

      {scrapeTarget && (
        <ManualScrapeDialog
          open={!!scrapeTarget}
          onOpenChange={(open) => { if (!open) setScrapeTarget(null); }}
          systemId={selectedSystem}
          gameName={scrapeTarget.game}
          gameTitle={scrapeTarget.title}
          onComplete={() => {
            setMediaRevision(Date.now());
            loadSystemMedia(selectedSystem, true);
          }}
        />
      )}
    </div>
  );
}
