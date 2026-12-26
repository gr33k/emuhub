import {
  useCallback,
  useDeferredValue,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  AlertCircle,
  Check,
  Database,
  Download,
  ExternalLink,
  Gamepad2,
  Library,
  Loader2,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { toast } from 'sonner';
import PlatformIcon from '@/components/PlatformIcon';
import { LogoReadabilityHalo } from '@/components/LogoReadabilityHalo';
import SystemSelectLabel from '@/components/SystemSelectLabel';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { ScrollArea } from '@/components/ui/scroll-area';
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Textarea } from '@/components/ui/textarea';
import { assetUrl } from '@/config/api';
import { SYSTEMS } from '@/config/systems';
import { cn } from '@/lib/utils';
import { formatLaunchDisplayTitle, getGameDisplayTitle } from '@/lib/gamePresentation';

const API_BASE = import.meta.env.VITE_API_BASE || '';
const MAX_VISIBLE_LIBRARY_GAMES = 60;
const MAX_VISIBLE_ONLINE_RESULTS = 40;

interface CheatCatalogStatus {
  ready?: boolean;
  source: string;
  sourceRepo?: string;
  lastUpdatedAt: string | null;
  folderCount?: number;
  fileCount: number;
  cachedFileCount: number;
  error?: string | null;
}

interface ManagedCheat {
  id: string;
  title: string;
  detail: string;
  code: string;
  enabled: boolean;
  source: string;
  deletable?: boolean;
}

interface CheatMatch {
  folderName: string;
  fileName: string;
  title: string;
  matchedVariant: string;
}

interface CheatQueryResponse {
  match: CheatMatch | null;
  cheats: ManagedCheat[];
}

interface LibraryIndexItem {
  systemId: string;
  systemName: string;
  gameKey: string;
  title: string;
  displayTitle: string;
  displayFileName: string;
  releaseTags: string[];
}

interface LibrarySystem {
  id: string;
  name: string;
  gameCount: number;
}

interface OnlineCheatSearchResult {
  id: string;
  provider: string;
  gameId: string;
  title: string;
  version: string;
  url: string;
  codeCount: number;
  matchedVariant?: string;
}

interface OnlineCheatSearchResponse {
  provider: string;
  query: string;
  supported: boolean;
  results: OnlineCheatSearchResult[];
}

interface OnlineCheatGameResponse {
  provider: string;
  game: OnlineCheatSearchResult;
  cheats: ManagedCheat[];
}

interface CatalogUpdateResponse extends Partial<CheatCatalogStatus> {
  status?: CheatCatalogStatus;
}

type WorkspaceTab = 'attached' | 'gamehacking' | 'manual';
type CheatSourceKey = 'libretro' | 'gamehacking' | 'manual' | 'other';

const SOURCE_PRESENTATION: Record<CheatSourceKey, {
  label: string;
  dotClassName: string;
  badgeClassName: string;
}> = {
  libretro: {
    label: 'Libretro',
    dotClassName: 'bg-sky-400',
    badgeClassName: 'border-sky-400/25 bg-sky-400/5 text-sky-300',
  },
  gamehacking: {
    label: 'GameHacking',
    dotClassName: 'bg-violet-400',
    badgeClassName: 'border-violet-400/25 bg-violet-400/5 text-violet-300',
  },
  manual: {
    label: 'Custom',
    dotClassName: 'bg-amber-400',
    badgeClassName: 'border-amber-400/25 bg-amber-400/5 text-amber-300',
  },
  other: {
    label: 'Other',
    dotClassName: 'bg-slate-400',
    badgeClassName: 'border-slate-400/25 bg-slate-400/5 text-slate-300',
  },
};

const PRIMARY_CHEAT_SOURCES: CheatSourceKey[] = ['libretro', 'gamehacking', 'manual'];

function cheatSourceKey(source: string | null | undefined): CheatSourceKey {
  const normalized = String(source || '').trim().toLowerCase();
  if (normalized.includes('gamehacking')) return 'gamehacking';
  if (normalized === 'custom' || normalized.includes('manual')) return 'manual';
  if (normalized.includes('libretro')) return 'libretro';
  return 'other';
}

function isAbortError(error: unknown): boolean {
  return error instanceof DOMException && error.name === 'AbortError';
}

function getResponseError(data: unknown): string | null {
  if (!data || typeof data !== 'object' || !('error' in data)) return null;
  const value = (data as { error?: unknown }).error;
  return typeof value === 'string' && value.trim() ? value : null;
}

async function requestJson<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${API_BASE}${path}`, init);
  const data: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    throw new Error(getResponseError(data) || `Server returned HTTP ${response.status}`);
  }
  return data as T;
}

function normalizeCheatResponse(data: CheatQueryResponse): CheatQueryResponse {
  return {
    match: data?.match || null,
    cheats: Array.isArray(data?.cheats) ? data.cheats : [],
  };
}

function selectionKey(game: Pick<LibraryIndexItem, 'systemId' | 'gameKey'>): string {
  return `${game.systemId}\u0000${game.gameKey}`;
}

function displayShortDate(value: string | null | undefined): string {
  if (!value) return 'Never';
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? 'Unknown'
    : date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

const ROM_FILE_EXTENSION = /\.(?:7z|bin|chd|cue|iso|m3u|nes|n64|rom|rvz|sfc|smc|v64|wad|wbfs|z64|zip)$/i;
const RELEASE_REGION_LABELS: Record<string, string> = {
  u: 'USA',
  us: 'USA',
  usa: 'USA',
  e: 'Europe',
  eu: 'Europe',
  eur: 'Europe',
  europe: 'Europe',
  j: 'Japan',
  jp: 'Japan',
  japan: 'Japan',
  world: 'World',
  australia: 'Australia',
  brazil: 'Brazil',
  canada: 'Canada',
  france: 'France',
  germany: 'Germany',
  italy: 'Italy',
  korea: 'Korea',
  spain: 'Spain',
};

function isRomNoiseToken(token: string): boolean {
  const value = token.trim().toLowerCase();
  return !value
    || value === '!'
    || /^(?:a|b|f|h|o|p|t|x)\d*(?:[+_-].*)?$/.test(value)
    || /^(?:bad|fixed|hack|overdump|pirate|trained|verified)(?:\s+dump)?$/.test(value);
}

function reorderTrailingArticle(value: string): string {
  const match = value.match(/^(.+),\s*(The|An|A)$/i);
  if (!match) return value;
  const article = match[2][0].toUpperCase() + match[2].slice(1).toLowerCase();
  return `${article} ${match[1]}`;
}

function cleanGameTitle(value: string): string {
  const withoutExtension = String(value || '').replace(ROM_FILE_EXTENSION, '');
  const withoutMetadata = withoutExtension
    .replace(/\[[^\]]*\]/g, ' ')
    .replace(/\([^)]*\)/g, ' ')
    .replace(/[_]+/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/[!._-]+$/g, '')
    .trim();
  return reorderTrailingArticle(withoutMetadata) || 'Untitled game';
}

function getReleaseTags(...values: string[]): string[] {
  const tags: string[] = [];
  for (const value of values) {
    for (const match of String(value || '').matchAll(/\(([^)]+)\)|\[([^\]]+)\]/g)) {
      const token = String(match[1] || match[2] || '').trim();
      if (isRomNoiseToken(token)) continue;
      const region = RELEASE_REGION_LABELS[token.toLowerCase()];
      const useful = region
        || (/^(?:rev(?:ision)?\s+\w+|v(?:ersion)?\s*\d[\w.-]*)$/i.test(token) ? token.replace(/^revision/i, 'Rev') : null);
      if (useful && !tags.includes(useful)) tags.push(useful);
    }
  }
  return tags.slice(0, 3);
}

function cleanGameFileName(value: string): string {
  return String(value || '')
    .replace(ROM_FILE_EXTENSION, '')
    .replace(/\[([^\]]*)\]/g, (full, token: string) => isRomNoiseToken(token) ? '' : full)
    .replace(/\s+/g, ' ')
    .trim();
}

function buildGamePresentation(title: string, gameKey: string, systemId: string) {
  return {
    displayTitle: formatLaunchDisplayTitle(systemId, gameKey, { title: getGameDisplayTitle(cleanGameTitle(title || gameKey), gameKey, systemId) }),
    displayFileName: cleanGameFileName(gameKey),
    releaseTags: getReleaseTags(gameKey, title),
  };
}

export default function CheatManager() {
  const [libraryIndex, setLibraryIndex] = useState<LibraryIndexItem[]>([]);
  const [systems, setSystems] = useState<LibrarySystem[]>([]);
  const [libraryLoading, setLibraryLoading] = useState(true);
  const [gamesLoading, setGamesLoading] = useState(false);
  const [libraryError, setLibraryError] = useState<string | null>(null);
  const [systemId, setSystemId] = useState('');
  const [gameSearch, setGameSearch] = useState('');
  const deferredGameSearch = useDeferredValue(gameSearch);
  const [selectedGame, setSelectedGame] = useState<LibraryIndexItem | null>(null);
  const [workspaceTab, setWorkspaceTab] = useState<WorkspaceTab>('attached');

  const [catalogStatus, setCatalogStatus] = useState<CheatCatalogStatus | null>(null);
  const [catalogLoading, setCatalogLoading] = useState(true);
  const [catalogUpdating, setCatalogUpdating] = useState(false);

  const [currentLoading, setCurrentLoading] = useState(false);
  const [currentError, setCurrentError] = useState<string | null>(null);
  const [currentResponse, setCurrentResponse] = useState<CheatQueryResponse | null>(null);

  const [manualTitle, setManualTitle] = useState('');
  const [manualCode, setManualCode] = useState('');
  const [manualDetail, setManualDetail] = useState('');
  const [manualAdding, setManualAdding] = useState(false);
  const [deleteCandidate, setDeleteCandidate] = useState<ManagedCheat | null>(null);
  const [deletingCheatId, setDeletingCheatId] = useState<string | null>(null);

  const [onlineQuery, setOnlineQuery] = useState('');
  const [onlineSearching, setOnlineSearching] = useState(false);
  const [onlineHasSearched, setOnlineHasSearched] = useState(false);
  const [onlineLoadingGame, setOnlineLoadingGame] = useState(false);
  const [onlineResults, setOnlineResults] = useState<OnlineCheatSearchResult[]>([]);
  const [selectedOnlineGame, setSelectedOnlineGame] = useState<OnlineCheatSearchResult | null>(null);
  const [onlineGameResponse, setOnlineGameResponse] = useState<OnlineCheatGameResponse | null>(null);
  const [onlineImporting, setOnlineImporting] = useState<Record<string, boolean>>({});
  const [onlineError, setOnlineError] = useState<string | null>(null);

  const libraryRequestRef = useRef<AbortController | null>(null);
  const gamesRequestRef = useRef<AbortController | null>(null);
  const gamesCacheRef = useRef(new Map<string, LibraryIndexItem[]>());
  const catalogRequestRef = useRef<AbortController | null>(null);
  const catalogUpdateRequestRef = useRef<AbortController | null>(null);
  const currentRequestRef = useRef<AbortController | null>(null);
  const onlineSearchRequestRef = useRef<AbortController | null>(null);
  const onlineGameRequestRef = useRef<AbortController | null>(null);
  const onlineImportRequestRef = useRef<AbortController | null>(null);
  const onlineImportBusyRef = useRef(false);
  const mutationRequestRef = useRef<AbortController | null>(null);
  const selectionVersionRef = useRef(0);

  const loadLibraryIndex = useCallback(async () => {
    libraryRequestRef.current?.abort();
    const controller = new AbortController();
    libraryRequestRef.current = controller;
    setLibraryLoading(true);
    setLibraryError(null);

    try {
      const data = await requestJson<unknown>('/api/admin/cheats/library', {
        cache: 'no-store',
        signal: controller.signal,
      });
      if (!Array.isArray(data)) throw new Error('The library systems response was not a list.');
      const rows = data.flatMap((entry): LibrarySystem[] => {
        if (!entry || typeof entry !== 'object') return [];
        const candidate = entry as Partial<LibrarySystem>;
        const id = String(candidate.id || '').trim();
        const gameCount = Number(candidate.gameCount || 0);
        if (!id || !Number.isFinite(gameCount) || gameCount < 1) return [];
        return [{
          id,
          name: String(SYSTEMS[id]?.name || candidate.name || id).trim(),
          gameCount,
        }];
      });
      if (!rows.some((system) => system.id === 'switch2')) {
        rows.push({ id: 'switch2', name: SYSTEMS.switch2.name, gameCount: 0 });
      }
      rows.sort((left, right) => left.name.localeCompare(right.name));
      if (!controller.signal.aborted) {
        setSystems(rows);
        setSystemId((current) => rows.some((system) => system.id === current) ? current : rows[0]?.id || '');
      }
    } catch (error) {
      if (!isAbortError(error)) {
        setLibraryError(error instanceof Error ? error.message : 'Failed to load the EmuHub library.');
      }
    } finally {
      if (libraryRequestRef.current === controller) {
        libraryRequestRef.current = null;
        setLibraryLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    gamesRequestRef.current?.abort();
    if (!systemId) {
      setLibraryIndex([]);
      setGamesLoading(false);
      return;
    }
    const cached = gamesCacheRef.current.get(systemId);
    if (cached) setLibraryIndex(cached);
    else setLibraryIndex([]);
    setGamesLoading(!cached);
    setLibraryError(null);
    const controller = new AbortController();
    gamesRequestRef.current = controller;
    void requestJson<Array<{ systemId: string; systemName: string; gameKey: string; title: string }>>(
      `/api/admin/cheats/library?system=${encodeURIComponent(systemId)}`,
      { cache: 'no-store', signal: controller.signal },
    ).then((entries) => {
      if (controller.signal.aborted) return;
      if (!Array.isArray(entries)) throw new Error('The library games response was not a list.');
      const games = entries.flatMap((entry): LibraryIndexItem[] => {
        const gameKey = String(entry?.gameKey || '').trim();
        const title = String(entry?.title || gameKey).trim();
        if (entry?.systemId !== systemId || !gameKey || !title) return [];
        return [{
          systemId,
          systemName: String(SYSTEMS[systemId]?.name || entry.systemName || systemId).trim(),
          gameKey,
          title,
          ...buildGamePresentation(title, gameKey, systemId),
        }];
      });
      gamesCacheRef.current.set(systemId, games);
      setLibraryIndex(games);
    }).catch((error: unknown) => {
      if (!isAbortError(error)) setLibraryError(error instanceof Error ? error.message : 'Failed to load games.');
    }).finally(() => {
      if (gamesRequestRef.current === controller) {
        gamesRequestRef.current = null;
        setGamesLoading(false);
      }
    });
    return () => controller.abort();
  }, [systemId, systems]);

  const loadCatalogStatus = useCallback(async () => {
    catalogRequestRef.current?.abort();
    const controller = new AbortController();
    catalogRequestRef.current = controller;
    setCatalogLoading(true);

    try {
      const data = await requestJson<CheatCatalogStatus>('/api/admin/cheats/catalog', {
        cache: 'no-store',
        signal: controller.signal,
      });
      if (!controller.signal.aborted) setCatalogStatus(data);
    } catch (error) {
      if (!isAbortError(error)) {
        toast.error('Cheat catalog status failed', {
          description: error instanceof Error ? error.message : 'Unknown error',
        });
      }
    } finally {
      if (catalogRequestRef.current === controller) {
        catalogRequestRef.current = null;
        setCatalogLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    void Promise.allSettled([loadLibraryIndex(), loadCatalogStatus()]);
    return () => {
      libraryRequestRef.current?.abort();
      gamesRequestRef.current?.abort();
      catalogRequestRef.current?.abort();
      catalogUpdateRequestRef.current?.abort();
      currentRequestRef.current?.abort();
      onlineSearchRequestRef.current?.abort();
      onlineGameRequestRef.current?.abort();
      onlineImportRequestRef.current?.abort();
      mutationRequestRef.current?.abort();
    };
  }, [loadCatalogStatus, loadLibraryIndex]);

  const selectedSystem = useMemo(
    () => systems.find((system) => system.id === systemId) || null,
    [systemId, systems],
  );

  const systemGames = useMemo(
    () => libraryIndex.filter((item) => item.systemId === systemId),
    [libraryIndex, systemId],
  );

  const gameMatches = useMemo(() => {
    const query = deferredGameSearch.trim().toLocaleLowerCase();
    const visible: LibraryIndexItem[] = [];
    let total = 0;
    for (const game of systemGames) {
      const matches = !query
        || game.displayTitle.toLocaleLowerCase().includes(query)
        || game.title.toLocaleLowerCase().includes(query)
        || game.gameKey.toLocaleLowerCase().includes(query);
      if (!matches) continue;
      total += 1;
      if (visible.length < MAX_VISIBLE_LIBRARY_GAMES) visible.push(game);
    }
    return { total, visible };
  }, [deferredGameSearch, systemGames]);

  const sourceCounts = useMemo(() => {
    const counts: Record<CheatSourceKey, number> = {
      libretro: 0,
      gamehacking: 0,
      manual: 0,
      other: 0,
    };
    for (const cheat of currentResponse?.cheats || []) {
      counts[cheatSourceKey(cheat.source)] += 1;
    }
    return counts;
  }, [currentResponse]);

  const cancelOnlineRequests = useCallback(() => {
    onlineSearchRequestRef.current?.abort();
    onlineGameRequestRef.current?.abort();
    setOnlineSearching(false);
    setOnlineLoadingGame(false);
  }, []);

  const resetOnlineState = useCallback((query = '') => {
    cancelOnlineRequests();
    onlineImportRequestRef.current?.abort();
    onlineImportBusyRef.current = false;
    setOnlineQuery(query);
    setOnlineHasSearched(false);
    setOnlineResults([]);
    setSelectedOnlineGame(null);
    setOnlineGameResponse(null);
    setOnlineImporting({});
    setOnlineError(null);
  }, [cancelOnlineRequests]);

  const clearSelectedGame = useCallback(() => {
    selectionVersionRef.current += 1;
    currentRequestRef.current?.abort();
    mutationRequestRef.current?.abort();
    setSelectedGame(null);
    setGameSearch('');
    setCurrentResponse(null);
    setCurrentError(null);
    setCurrentLoading(false);
    setDeleteCandidate(null);
    setDeletingCheatId(null);
    setWorkspaceTab('attached');
    resetOnlineState();
  }, [resetOnlineState]);

  const handleSystemChange = useCallback((value: string) => {
    selectionVersionRef.current += 1;
    currentRequestRef.current?.abort();
    mutationRequestRef.current?.abort();
    setSystemId(value);
    setSelectedGame(null);
    setGameSearch('');
    setCurrentResponse(null);
    setCurrentError(null);
    setCurrentLoading(false);
    setDeleteCandidate(null);
    setDeletingCheatId(null);
    setWorkspaceTab('attached');
    resetOnlineState();
  }, [resetOnlineState]);

  const handleGameSelect = useCallback((game: LibraryIndexItem) => {
    selectionVersionRef.current += 1;
    currentRequestRef.current?.abort();
    mutationRequestRef.current?.abort();
    setSelectedGame(game);
    setCurrentResponse(null);
    setCurrentError(null);
    setDeleteCandidate(null);
    setDeletingCheatId(null);
    setWorkspaceTab('attached');
    resetOnlineState(game.displayTitle);
  }, [resetOnlineState]);

  useEffect(() => {
    if (!selectedGame) return undefined;

    currentRequestRef.current?.abort();
    const controller = new AbortController();
    currentRequestRef.current = controller;
    const requestVersion = selectionVersionRef.current;
    setCurrentLoading(true);
    setCurrentError(null);

    void requestJson<CheatQueryResponse>('/api/admin/cheats/query', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        systemId: selectedGame.systemId,
        gameKey: selectedGame.gameKey,
        title: selectedGame.title,
      }),
      signal: controller.signal,
    }).then((data) => {
      if (!controller.signal.aborted && requestVersion === selectionVersionRef.current) {
        setCurrentResponse(normalizeCheatResponse(data));
      }
    }).catch((error: unknown) => {
      if (!isAbortError(error) && requestVersion === selectionVersionRef.current) {
        setCurrentError(error instanceof Error ? error.message : 'Failed to load attached cheats.');
      }
    }).finally(() => {
      if (currentRequestRef.current === controller) {
        currentRequestRef.current = null;
        setCurrentLoading(false);
      }
    });

    return () => controller.abort();
  }, [selectedGame]);

  const updateCatalog = useCallback(async () => {
    catalogUpdateRequestRef.current?.abort();
    const controller = new AbortController();
    catalogUpdateRequestRef.current = controller;
    setCatalogUpdating(true);

    try {
      const data = await requestJson<CatalogUpdateResponse>('/api/admin/cheats/catalog/update', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
        signal: controller.signal,
      });
      const nextStatus = data.status || data as CheatCatalogStatus;
      if (!controller.signal.aborted) {
        setCatalogStatus(nextStatus);
        toast.success('Cheat catalog refreshed', {
          description: `The shared catalog now tracks ${Number(nextStatus.fileCount || 0).toLocaleString()} files.`,
        });
      }
    } catch (error) {
      if (!isAbortError(error)) {
        toast.error('Cheat catalog refresh failed', {
          description: error instanceof Error ? error.message : 'Unknown error',
        });
      }
    } finally {
      if (catalogUpdateRequestRef.current === controller) {
        catalogUpdateRequestRef.current = null;
        setCatalogUpdating(false);
      }
    }
  }, []);

  const addManualCheat = useCallback(async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!selectedGame) return;
    const cheatTitle = manualTitle.trim();
    const code = manualCode.trim();
    const detail = manualDetail.trim();
    if (!cheatTitle || !code) {
      toast.error('Manual cheat details required', {
        description: 'Enter a cheat title and code before adding it.',
      });
      return;
    }

    mutationRequestRef.current?.abort();
    const controller = new AbortController();
    mutationRequestRef.current = controller;
    const requestVersion = selectionVersionRef.current;
    setManualAdding(true);
    try {
      const data = await requestJson<CheatQueryResponse>('/api/admin/cheats/custom', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          systemId: selectedGame.systemId,
          gameKey: selectedGame.gameKey,
          title: selectedGame.title,
          cheatTitle,
          code,
          detail,
        }),
        signal: controller.signal,
      });
      if (requestVersion === selectionVersionRef.current) {
        setCurrentResponse(normalizeCheatResponse(data));
        setManualTitle('');
        setManualCode('');
        setManualDetail('');
      }
      toast.success('Manual cheat added', {
        description: `${cheatTitle} is now attached to ${selectedGame.displayTitle}.`,
      });
    } catch (error) {
      if (!isAbortError(error)) {
        toast.error('Manual cheat add failed', {
          description: error instanceof Error ? error.message : 'Unknown error',
        });
      }
    } finally {
      if (mutationRequestRef.current === controller) {
        mutationRequestRef.current = null;
        setManualAdding(false);
      }
    }
  }, [manualCode, manualDetail, manualTitle, selectedGame]);

  const searchOnlineCheats = useCallback(async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!selectedGame) return;
    const query = onlineQuery.trim();
    if (!query) {
      toast.error('Search title required', {
        description: 'Enter a title to search on GameHacking.',
      });
      return;
    }

    onlineSearchRequestRef.current?.abort();
    onlineGameRequestRef.current?.abort();
    const controller = new AbortController();
    onlineSearchRequestRef.current = controller;
    const requestVersion = selectionVersionRef.current;
    setOnlineSearching(true);
    setOnlineHasSearched(true);
    setOnlineError(null);
    setOnlineResults([]);
    setSelectedOnlineGame(null);
    setOnlineGameResponse(null);

    try {
      const data = await requestJson<OnlineCheatSearchResponse>('/api/admin/cheats/search', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          systemId: selectedGame.systemId,
          gameKey: selectedGame.gameKey,
          title: selectedGame.title,
          query,
        }),
        signal: controller.signal,
      });
      if (controller.signal.aborted || requestVersion !== selectionVersionRef.current) return;
      const results = Array.isArray(data?.results) ? data.results : [];
      setOnlineResults(results.slice(0, MAX_VISIBLE_ONLINE_RESULTS));
      if (!data?.supported) {
        setOnlineError('GameHacking search is not available for this system yet.');
      }
    } catch (error) {
      if (!isAbortError(error) && requestVersion === selectionVersionRef.current) {
        const message = error instanceof Error ? error.message : 'Unknown error';
        setOnlineError(message);
        toast.error('GameHacking search failed', { description: message });
      }
    } finally {
      if (onlineSearchRequestRef.current === controller) {
        onlineSearchRequestRef.current = null;
        setOnlineSearching(false);
      }
    }
  }, [onlineQuery, selectedGame]);

  const loadOnlineGame = useCallback(async (result: OnlineCheatSearchResult) => {
    if (!selectedGame) return;
    onlineGameRequestRef.current?.abort();
    const controller = new AbortController();
    onlineGameRequestRef.current = controller;
    const requestVersion = selectionVersionRef.current;
    setOnlineLoadingGame(true);
    setOnlineError(null);
    setSelectedOnlineGame(result);
    setOnlineGameResponse(null);

    try {
      const data = await requestJson<OnlineCheatGameResponse>('/api/admin/cheats/search/game', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ provider: result.provider, gameId: result.gameId }),
        signal: controller.signal,
      });
      if (!controller.signal.aborted && requestVersion === selectionVersionRef.current) {
        setOnlineGameResponse({
          ...data,
          cheats: Array.isArray(data?.cheats) ? data.cheats : [],
        });
      }
    } catch (error) {
      if (!isAbortError(error) && requestVersion === selectionVersionRef.current) {
        const message = error instanceof Error ? error.message : 'Unknown error';
        setOnlineError(message);
        toast.error('Online cheat list failed', { description: message });
      }
    } finally {
      if (onlineGameRequestRef.current === controller) {
        onlineGameRequestRef.current = null;
        setOnlineLoadingGame(false);
      }
    }
  }, [selectedGame]);

  const importOnlineCheat = useCallback(async (cheat: ManagedCheat) => {
    if (!selectedGame || !selectedOnlineGame || onlineImportBusyRef.current) return;
    const controller = new AbortController();
    onlineImportRequestRef.current = controller;
    onlineImportBusyRef.current = true;
    const requestVersion = selectionVersionRef.current;
    setOnlineImporting((current) => ({ ...current, [cheat.id]: true }));
    setOnlineError(null);

    try {
      const data = await requestJson<CheatQueryResponse>('/api/admin/cheats/search/import', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          provider: selectedOnlineGame.provider,
          systemId: selectedGame.systemId,
          gameKey: selectedGame.gameKey,
          title: selectedGame.title,
          gameId: selectedOnlineGame.gameId,
          cheatId: cheat.id,
        }),
        signal: controller.signal,
      });
      if (!controller.signal.aborted && requestVersion === selectionVersionRef.current) {
        setCurrentResponse(normalizeCheatResponse(data));
      }
      toast.success('GameHacking cheat imported', {
        description: `${cheat.title} is now attached to ${selectedGame.displayTitle}.`,
      });
    } catch (error) {
      if (isAbortError(error)) return;
      const message = error instanceof Error ? error.message : 'Unknown error';
      if (requestVersion === selectionVersionRef.current) setOnlineError(message);
      toast.error('Online cheat import failed', { description: message });
    } finally {
      if (onlineImportRequestRef.current === controller) {
        onlineImportRequestRef.current = null;
        onlineImportBusyRef.current = false;
      }
      setOnlineImporting((current) => ({ ...current, [cheat.id]: false }));
    }
  }, [selectedGame, selectedOnlineGame]);

  const deleteCustomCheat = useCallback(async (cheat: ManagedCheat) => {
    if (!selectedGame || cheat.deletable !== true) return;
    mutationRequestRef.current?.abort();
    const controller = new AbortController();
    mutationRequestRef.current = controller;
    const requestVersion = selectionVersionRef.current;
    setDeletingCheatId(cheat.id);
    try {
      const data = await requestJson<CheatQueryResponse>('/api/admin/cheats/custom', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          systemId: selectedGame.systemId,
          gameKey: selectedGame.gameKey,
          title: selectedGame.title,
          cheatId: cheat.id,
        }),
        signal: controller.signal,
      });
      if (requestVersion === selectionVersionRef.current) {
        setCurrentResponse(normalizeCheatResponse(data));
        setDeleteCandidate(null);
      }
      toast.success('Cheat deleted', {
        description: `${cheat.title} was removed from ${selectedGame.displayTitle}.`,
      });
    } catch (error) {
      if (!isAbortError(error)) {
        toast.error('Cheat deletion failed', {
          description: error instanceof Error ? error.message : 'Unknown error',
        });
      }
    } finally {
      if (mutationRequestRef.current === controller) {
        mutationRequestRef.current = null;
        setDeletingCheatId(null);
      }
    }
  }, [selectedGame]);

  const selectedGameIdentity = selectedGame ? selectionKey(selectedGame) : '';
  const selectedGameStillExists = selectedGame
    ? libraryIndex.some((game) => selectionKey(game) === selectedGameIdentity)
    : true;

  useEffect(() => {
    if (!libraryLoading && !gamesLoading && !selectedGameStillExists) clearSelectedGame();
  }, [clearSelectedGame, gamesLoading, libraryLoading, selectedGameStillExists]);

  const cheatCount = currentResponse?.cheats.length || 0;
  const onlineImportBusy = Object.values(onlineImporting).some(Boolean);
  const catalogError = catalogStatus?.error || null;
  const visibleSourceKeys: CheatSourceKey[] = sourceCounts.other > 0
    ? [...PRIMARY_CHEAT_SOURCES, 'other']
    : PRIMARY_CHEAT_SOURCES;
  const selectedSystemShortName = selectedGame
    ? SYSTEMS[selectedGame.systemId]?.name || selectedGame.systemId
    : '';

  return (
    <div className="flex w-full max-w-none flex-col gap-4">
      <header className="admin-cheat-header flex flex-col gap-3">
        <div>
          <h1 className="text-2xl font-bold leading-tight tracking-tight">Game cheats</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Browse attached cheats, then add trusted codes to the selected game.
          </p>
        </div>
        <section
          aria-label="Cheat catalog summary"
          className="admin-cheat-summary grid w-full grid-cols-2 overflow-hidden rounded-lg border bg-card shadow-sm"
        >
          {catalogLoading && !catalogStatus ? (
            <div className="admin-cheat-loading col-span-2 flex min-h-16 items-center gap-3 px-3" role="status" aria-live="polite" aria-label="Loading catalog status">
              <Skeleton className="size-7 rounded-md" />
              <div className="space-y-1.5">
                <Skeleton className="h-2.5 w-20" />
                <Skeleton className="h-3 w-12" />
              </div>
            </div>
          ) : (
            <>
              <div
                className="flex min-h-16 min-w-0 items-center gap-2.5 px-3 py-2"
                title="Libretro catalog title files; individual code totals load with each selected game."
              >
                <div className={cn(
                  'flex size-7 items-center justify-center rounded-md border',
                  catalogError
                    ? 'border-destructive/25 bg-destructive/10 text-destructive'
                    : 'border-emerald-400/20 bg-emerald-400/5 text-emerald-400',
                )}>
                  {catalogError ? <AlertCircle className="size-3.5" aria-hidden="true" /> : <Check className="size-3.5" aria-hidden="true" />}
                </div>
                <div className="leading-tight">
                  <p className="text-[9px] font-medium uppercase tracking-wide text-muted-foreground">Catalog titles</p>
                  <p className="mt-1 text-sm font-semibold tabular-nums">{Number(catalogStatus?.fileCount || 0).toLocaleString()}</p>
                </div>
              </div>
              <div className="flex min-h-16 min-w-0 flex-col justify-center border-l px-3 py-2 leading-tight">
                <p className="text-[9px] font-medium uppercase tracking-wide text-muted-foreground">Last update</p>
                <p className="mt-1 text-xs font-semibold">{displayShortDate(catalogStatus?.lastUpdatedAt)}</p>
              </div>
              <div className="admin-cheat-sources col-span-2 flex min-h-16 min-w-0 flex-col justify-center border-t px-3 py-2 leading-tight">
                <p className="text-[9px] font-medium uppercase tracking-wide text-muted-foreground">Sources</p>
                <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[9px] text-muted-foreground">
                  {PRIMARY_CHEAT_SOURCES.map((sourceKey) => (
                    <span key={sourceKey} className="inline-flex items-center gap-1.5">
                      <span className={cn('size-1.5 rounded-full', SOURCE_PRESENTATION[sourceKey].dotClassName)} aria-hidden="true" />
                      {SOURCE_PRESENTATION[sourceKey].label}
                    </span>
                  ))}
                </div>
              </div>
            </>
          )}
          <div className="admin-cheat-update col-span-2 flex min-h-16 items-center border-t px-2">
            <Button type="button" variant="outline" size="sm" onClick={() => void updateCatalog()} disabled={catalogUpdating}>
              {catalogUpdating ? <Loader2 data-icon="inline-start" className="animate-spin" /> : <Download data-icon="inline-start" />}
              {catalogUpdating ? 'Updating…' : 'Update catalog'}
            </Button>
          </div>
        </section>
      </header>

      {catalogError ? (
        <Alert variant="destructive">
          <AlertCircle aria-hidden="true" />
          <AlertTitle>Catalog needs attention</AlertTitle>
          <AlertDescription>{catalogError}</AlertDescription>
        </Alert>
      ) : null}
      {systemId === 'switch' ? (
        <Alert>
          <AlertCircle aria-hidden="true" />
          <AlertTitle>Switch cheats are not active yet</AlertTitle>
          <AlertDescription>Games can appear in this library view, but the Windows Switch provider has not been qualified to apply EmuHub cheat codes. Do not expect saved codes to affect gameplay until that integration is tested.</AlertDescription>
        </Alert>
      ) : null}
      {systemId === 'switch2' ? (
        <Alert>
          <AlertCircle aria-hidden="true" />
          <AlertTitle>Switch 2 cheats are not active yet</AlertTitle>
          <AlertDescription>The Windows and PS5 native-beta providers have not been qualified to apply EmuHub cheat codes. Catalog entries are for browsing only until gameplay and cheat integration are verified.</AlertDescription>
        </Alert>
      ) : null}

      <section className="flex min-w-0 flex-col overflow-hidden rounded-lg border bg-card xl:grid xl:h-[45.5rem] xl:grid-cols-[18rem_minmax(0,1fr)_17rem]">
        <aside className="flex min-h-[36rem] min-w-0 flex-col border-b xl:min-h-0 xl:border-b-0 xl:border-r">
          <div className="space-y-3 border-b p-3">
            <div className="space-y-1.5">
              <Label htmlFor="cheat-system" className="text-[10px] font-medium text-muted-foreground">System</Label>
              <Select value={systemId} onValueChange={handleSystemChange} disabled={libraryLoading || systems.length === 0}>
                <SelectTrigger id="cheat-system" aria-label="System" className="h-9 text-xs">
                  {selectedSystem ? (
                    <SystemSelectLabel systemId={selectedSystem.id} label={selectedSystem.name} iconClassName="size-4" />
                  ) : (
                    <SelectValue placeholder={libraryLoading ? 'Loading systems…' : 'Choose a system'} />
                  )}
                </SelectTrigger>
                <SelectContent position="popper">
                  <SelectGroup>
                    <SelectLabel>Detected library systems and native beta</SelectLabel>
                    {systems.map((system) => (
                      <SelectItem key={system.id} value={system.id}>
                        <div className="flex min-w-0 items-center gap-3">
                          <SystemSelectLabel systemId={system.id} label={system.name} iconClassName="size-5" />
                          <span className="ml-auto font-mono text-[10px] text-muted-foreground">{system.gameCount.toLocaleString()}</span>
                        </div>
                      </SelectItem>
                    ))}
                  </SelectGroup>
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label htmlFor="cheat-game-search" className="sr-only">Game</Label>
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
                <Input
                  id="cheat-game-search"
                  type="search"
                  value={gameSearch}
                  onChange={(event) => setGameSearch(event.target.value)}
                  placeholder={systemId ? 'Search library games' : 'Choose a system first'}
                  disabled={!systemId}
                  className="h-9 pl-9 text-xs"
                  aria-describedby="cheat-game-search-summary"
                />
              </div>
            </div>
            <p id="cheat-game-search-summary" className="text-[10px] text-muted-foreground" aria-live="polite">
              {systemId
                ? gamesLoading && systemGames.length === 0
                  ? 'Loading games…'
                  : gameMatches.total === systemGames.length
                    ? `${systemGames.length.toLocaleString()} game${systemGames.length === 1 ? '' : 's'}`
                    : `${gameMatches.total.toLocaleString()} of ${systemGames.length.toLocaleString()} games`
                : `${systems.reduce((total, system) => total + system.gameCount, 0).toLocaleString()} games across ${systems.length.toLocaleString()} systems`}
            </p>
          </div>

          <div className="min-h-0 flex-1">
            {libraryError ? (
              <div className="p-3">
                <Alert variant="destructive">
                  <AlertCircle aria-hidden="true" />
                  <AlertTitle>Library index unavailable</AlertTitle>
                  <AlertDescription className="flex flex-col items-start gap-3">
                    <span>{libraryError}</span>
                    <Button type="button" variant="outline" size="sm" onClick={() => void loadLibraryIndex()}>
                      <RefreshCw data-icon="inline-start" />
                      Retry
                    </Button>
                  </AlertDescription>
                </Alert>
              </div>
            ) : (libraryLoading || gamesLoading) && libraryIndex.length === 0 ? (
              <div className="flex flex-col gap-2 p-3" role="status" aria-live="polite" aria-label="Loading library games">
                {[0, 1, 2, 3, 4, 5].map((item) => <Skeleton key={item} className="h-[4.25rem]" />)}
              </div>
            ) : systems.length === 0 || (systemId && libraryIndex.length === 0) ? (
              <EmptyPanel
                icon={Library}
                title={systemId === 'switch2' ? 'No qualified Switch 2 cheat targets' : 'No searchable games found'}
                description={systemId === 'switch2'
                  ? 'NUP inventory and private PS5 pilot rows are not public playable games. PS5 and Windows cheat execution remains unverified.'
                  : 'Scan or add games to the EmuHub library, then refresh this list.'}
              />
            ) : !systemId ? (
              <EmptyPanel icon={Library} title="Start with a system" description="Only systems with real, searchable library games appear here." />
            ) : gameMatches.visible.length === 0 ? (
              <EmptyPanel icon={Search} title="No library games match" description="Try a shorter title, region, or part of the ROM name." />
            ) : (
              <ScrollArea className="h-[28rem] xl:h-full">
                <div role="listbox" aria-label={`Games in ${selectedSystem?.name || systemId}`} className="divide-y px-3">
                  {gameMatches.visible.map((game) => {
                    const active = selectedGameIdentity === selectionKey(game);
                    const shortSystemName = SYSTEMS[game.systemId]?.name || game.systemId;
                    return (
                      <button
                        key={selectionKey(game)}
                        type="button"
                        role="option"
                        aria-selected={active}
                        title={game.displayFileName}
                        onClick={() => handleGameSelect(game)}
                        className={cn(
                          'my-1 flex w-full items-center gap-2.5 rounded-md border px-2 py-2 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                          active
                            ? 'border-accent bg-accent/5 ring-1 ring-accent/25'
                            : 'border-transparent hover:border-border hover:bg-muted/35',
                        )}
                      >
                        <GameArtwork game={game} className="h-12 w-14" decorative />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-xs font-semibold">{game.displayTitle}</span>
                          <span className="sr-only">{game.displayFileName}</span>
                          <span className="mt-1 flex min-w-0 items-center gap-1">
                            <span className="inline-flex rounded border border-border bg-background/50 px-1.5 py-0.5 text-[8px] font-medium uppercase tracking-wide text-muted-foreground">
                              {shortSystemName}
                            </span>
                            {game.releaseTags.slice(0, 1).map((tag) => (
                              <span key={tag} className="truncate rounded bg-muted/40 px-1.5 py-0.5 text-[8px] text-muted-foreground">{tag}</span>
                            ))}
                          </span>
                        </span>
                      </button>
                    );
                  })}
                </div>
                {gameMatches.total > MAX_VISIBLE_LIBRARY_GAMES ? (
                  <p className="border-t px-3 py-2 text-[10px] text-muted-foreground">
                    Showing {MAX_VISIBLE_LIBRARY_GAMES} matches. Keep typing to narrow the list.
                  </p>
                ) : null}
              </ScrollArea>
            )}
          </div>
        </aside>

        <section className="flex min-h-[42rem] min-w-0 flex-col border-b xl:min-h-0 xl:border-b-0 xl:border-r">
          <div className="flex h-[4.5rem] shrink-0 items-center gap-3 border-b px-4">
            {selectedGame ? (
              <SelectedGameWheelLogo key={selectedGameIdentity} game={selectedGame} />
            ) : (
              <div className="flex size-9 shrink-0 items-center justify-center rounded-md border bg-background/60">
                <Gamepad2 className="size-4 text-muted-foreground" aria-hidden="true" />
              </div>
            )}
            <div className="min-w-0 flex-1">
              <div className="flex min-w-0 items-center gap-2">
                <h2 className="truncate text-lg font-semibold">{selectedGame?.displayTitle || 'Choose a game'}</h2>
                {selectedGame ? (
                  <span className="shrink-0 rounded border border-border bg-muted/35 px-1.5 py-0.5 text-[9px] uppercase text-muted-foreground">
                    {selectedSystemShortName}
                  </span>
                ) : null}
                {selectedGame?.releaseTags.map((tag) => (
                  <span key={tag} className="shrink-0 rounded bg-muted/35 px-1.5 py-0.5 text-[9px] text-muted-foreground">{tag}</span>
                ))}
              </div>
              <p className="mt-1 truncate text-[10px] text-muted-foreground" title={selectedGame?.gameKey}>
                {selectedGame?.displayFileName || 'Select a library title to load its attached cheats.'}
              </p>
            </div>
          </div>

          <Tabs value={workspaceTab} onValueChange={(value) => setWorkspaceTab(value as WorkspaceTab)} className="flex min-h-0 flex-1 flex-col">
            <TabsList className="h-11 w-full shrink-0 justify-start rounded-none border-b bg-transparent px-4 py-0">
              <TabsTrigger
                value="attached"
                disabled={!selectedGame}
                className="relative h-full rounded-none bg-transparent px-1 text-xs shadow-none after:absolute after:inset-x-0 after:bottom-0 after:h-0.5 after:bg-transparent data-[state=active]:bg-transparent data-[state=active]:text-primary data-[state=active]:shadow-none data-[state=active]:after:bg-primary"
              >
                Attached
                {currentResponse ? <span className="ml-2 rounded bg-muted px-1.5 py-0.5 text-[9px] text-muted-foreground">{cheatCount}</span> : null}
              </TabsTrigger>
              <TabsTrigger
                value="gamehacking"
                disabled={!selectedGame}
                className="relative ml-6 h-full rounded-none bg-transparent px-1 text-xs shadow-none after:absolute after:inset-x-0 after:bottom-0 after:h-0.5 after:bg-transparent data-[state=active]:bg-transparent data-[state=active]:text-primary data-[state=active]:shadow-none data-[state=active]:after:bg-primary"
              >
                GameHacking
              </TabsTrigger>
              <TabsTrigger
                value="manual"
                disabled={!selectedGame}
                className="relative ml-6 h-full rounded-none bg-transparent px-1 text-xs shadow-none after:absolute after:inset-x-0 after:bottom-0 after:h-0.5 after:bg-transparent data-[state=active]:bg-transparent data-[state=active]:text-primary data-[state=active]:shadow-none data-[state=active]:after:bg-primary"
              >
                Manual code
              </TabsTrigger>
            </TabsList>

            <TabsContent value="attached" className="mt-0 min-h-0 flex-1 overflow-hidden">
              <div className="flex h-full min-h-0 flex-col">
                {!selectedGame ? (
                  <EmptyPanel icon={Sparkles} title="Select a game to load cheats" description="The attached list loads automatically from the exact library selection." />
                ) : currentLoading ? (
                  <div className="flex flex-col gap-2 p-4" role="status" aria-live="polite" aria-label="Loading attached cheats">
                    {[0, 1, 2, 3, 4, 5].map((item) => <Skeleton key={item} className="h-11" />)}
                  </div>
                ) : currentError ? (
                  <div className="p-4">
                    <Alert variant="destructive">
                      <AlertCircle aria-hidden="true" />
                      <AlertTitle>Attached cheats could not be loaded</AlertTitle>
                      <AlertDescription>{currentError}</AlertDescription>
                    </Alert>
                  </div>
                ) : currentResponse ? (
                  <>
                    <div className="flex min-h-11 shrink-0 flex-wrap items-center gap-2 border-b px-4 py-2">
                      {visibleSourceKeys.map((sourceKey) => (
                        <SourceCount key={sourceKey} sourceKey={sourceKey} count={sourceCounts[sourceKey]} />
                      ))}
                    </div>
                    {currentResponse.cheats.length > 0 ? (
                      <div className="flex min-h-0 flex-1 flex-col">
                        <div className="hidden shrink-0 grid-cols-[1.05fr_0.72fr_1.08fr_0.72fr_2rem] gap-3 border-b bg-background/20 px-3 py-2 text-[8px] font-medium uppercase tracking-[0.16em] text-muted-foreground sm:grid">
                          <span>Cheat</span>
                          <span>Source</span>
                          <span>Description</span>
                          <span>Code</span>
                          <span className="sr-only">Actions</span>
                        </div>
                        <ScrollArea className="min-h-0 flex-1">
                          <div className="divide-y">
                            {currentResponse.cheats.map((cheat) => (
                              <CheatTableRow
                                key={cheat.id}
                                cheat={cheat}
                                deleting={deletingCheatId === cheat.id}
                                onDelete={setDeleteCandidate}
                              />
                            ))}
                          </div>
                        </ScrollArea>
                      </div>
                    ) : (
                      <EmptyPanel icon={Database} title="No cheats are attached yet" description="Use GameHacking or add a manual code for this selected game." />
                    )}
                  </>
                ) : (
                  <EmptyPanel icon={Database} title="Loading game context" description="Attached cheats will appear here." />
                )}
              </div>
            </TabsContent>

            <TabsContent value="gamehacking" className="mt-0 min-h-0 flex-1 overflow-hidden">
              {selectedGame ? (
                <div className="flex h-full min-h-0 flex-col">
                  <form onSubmit={searchOnlineCheats} className="flex shrink-0 flex-col gap-3 border-b p-4 sm:flex-row sm:items-end">
                    <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                      <Label htmlFor="online-cheat-query" className="text-[10px] text-muted-foreground">Search title</Label>
                      <Input
                        id="online-cheat-query"
                        value={onlineQuery}
                        onChange={(event) => setOnlineQuery(event.target.value)}
                        placeholder="Search GameHacking by title"
                        autoComplete="off"
                        className="h-9 text-xs"
                      />
                    </div>
                    <Button type="submit" variant="outline" size="sm" disabled={onlineSearching || onlineLoadingGame}>
                      {onlineSearching ? <Loader2 data-icon="inline-start" className="animate-spin" /> : <Search data-icon="inline-start" />}
                      {onlineSearching ? 'Searching…' : 'Search'}
                    </Button>
                  </form>

                  {onlineError ? (
                    <Alert variant="destructive" className="m-3 mb-0">
                      <AlertCircle aria-hidden="true" />
                      <AlertTitle>GameHacking request failed</AlertTitle>
                      <AlertDescription>{onlineError}</AlertDescription>
                    </Alert>
                  ) : null}

                  {onlineSearching ? (
                    <div className="grid min-h-0 flex-1 grid-cols-2 gap-3 p-3" role="status" aria-live="polite" aria-label="Searching GameHacking">
                      <Skeleton className="h-full" />
                      <Skeleton className="h-full" />
                    </div>
                  ) : onlineHasSearched && onlineResults.length === 0 && !onlineError ? (
                    <EmptyPanel icon={Search} title="No GameHacking matches" description="Try removing region, revision, or punctuation from the search title." compact />
                  ) : onlineResults.length > 0 ? (
                    <div className="grid min-h-0 flex-1 grid-cols-[minmax(10rem,0.78fr)_minmax(0,1.22fr)] divide-x">
                      <section className="flex min-h-0 min-w-0 flex-col">
                        <div className="flex h-10 shrink-0 items-center justify-between gap-3 border-b bg-background/20 px-3">
                          <h3 className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">Matched games</h3>
                          <Badge variant="outline" className="h-5 px-1.5 text-[9px]">{onlineResults.length}</Badge>
                        </div>
                        <ScrollArea className="min-h-0 flex-1">
                          <div role="listbox" aria-label="GameHacking game matches" className="divide-y">
                            {onlineResults.map((result) => {
                              const active = selectedOnlineGame?.id === result.id;
                              const listedCount = Math.max(0, Number(result.codeCount) || 0);
                              return (
                                <button
                                  key={result.id}
                                  type="button"
                                  role="option"
                                  aria-selected={active}
                                  onClick={() => void loadOnlineGame(result)}
                                  className={cn(
                                    'flex w-full items-start gap-2 px-3 py-3 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring',
                                    active ? 'bg-primary/10' : 'hover:bg-muted/35',
                                  )}
                                >
                                  <div className="min-w-0 flex-1">
                                    <p className="text-xs font-medium">{result.title}</p>
                                    <p className="mt-1 text-[10px] text-muted-foreground">
                                      {result.version || 'Version not listed'} · {listedCount.toLocaleString()} listed code{listedCount === 1 ? '' : 's'}
                                    </p>
                                    {result.matchedVariant ? (
                                      <p className="mt-1 truncate text-[9px] text-muted-foreground">Matched: {result.matchedVariant}</p>
                                    ) : null}
                                  </div>
                                  {active ? <Check className="mt-0.5 size-3.5 shrink-0 text-primary" aria-hidden="true" /> : null}
                                </button>
                              );
                            })}
                          </div>
                        </ScrollArea>
                      </section>

                      <section className="flex min-h-0 min-w-0 flex-col">
                        {onlineLoadingGame ? (
                          <div className="flex flex-col gap-2 p-3" role="status" aria-live="polite" aria-label="Loading GameHacking cheats">
                            {[0, 1, 2, 3].map((item) => <Skeleton key={item} className="h-20" />)}
                          </div>
                        ) : onlineGameResponse ? (
                          <>
                            <div className="flex min-h-12 shrink-0 items-center justify-between gap-2 border-b bg-background/20 px-3 py-2">
                              <div className="min-w-0">
                                <h3 className="truncate text-xs font-semibold">{onlineGameResponse.game.title || selectedOnlineGame?.title}</h3>
                                <p className="mt-1 text-[9px] text-muted-foreground">
                                  {onlineGameResponse.cheats.length.toLocaleString()} importable cheat{onlineGameResponse.cheats.length === 1 ? '' : 's'}
                                </p>
                              </div>
                              {onlineGameResponse.game.url ? (
                                <Button type="button" variant="ghost" size="sm" asChild className="h-7 px-2 text-[10px]">
                                  <a href={onlineGameResponse.game.url} target="_blank" rel="noreferrer">
                                    Source
                                    <ExternalLink data-icon="inline-end" />
                                  </a>
                                </Button>
                              ) : null}
                            </div>
                            {onlineGameResponse.cheats.length > 0 ? (
                              <ScrollArea className="min-h-0 flex-1">
                                <div className="divide-y">
                                  {onlineGameResponse.cheats.map((cheat) => (
                                    <OnlineCheatRow
                                      key={cheat.id}
                                      cheat={cheat}
                                      importing={Boolean(onlineImporting[cheat.id])}
                                      importBlocked={onlineImportBusy}
                                      onImport={importOnlineCheat}
                                    />
                                  ))}
                                </div>
                              </ScrollArea>
                            ) : (
                              <EmptyPanel
                                icon={Database}
                                title="No importable codes found"
                                description={selectedOnlineGame?.codeCount
                                  ? 'The catalog lists codes, but this source page did not expose usable code lines. Open Source to inspect it, or add a manual code.'
                                  : 'This source page did not expose usable code lines. Try another match or add a manual code.'}
                                compact
                              />
                            )}
                          </>
                        ) : (
                          <EmptyPanel icon={Download} title="Choose a matched game" description="Review its extracted cheats before importing one." compact />
                        )}
                      </section>
                    </div>
                  ) : (
                    <EmptyPanel icon={Search} title="Search GameHacking" description={`The search is prefilled for ${selectedGame.displayTitle}.`} compact />
                  )}
                </div>
              ) : null}
            </TabsContent>

            <TabsContent value="manual" className="mt-0 min-h-0 flex-1 overflow-hidden">
              {selectedGame ? (
                <ScrollArea className="h-full">
                  <form onSubmit={addManualCheat} className="flex flex-col gap-4 p-5">
                    <div>
                      <h3 className="text-sm font-semibold">Add a manual code</h3>
                      <p className="mt-1 text-xs leading-5 text-muted-foreground">
                        Save a trusted code directly to {selectedGame.displayTitle}. Its library key is supplied automatically.
                      </p>
                    </div>
                    <div className="flex flex-col gap-1.5">
                      <Label htmlFor="manual-cheat-title" className="text-[10px] text-muted-foreground">Cheat title</Label>
                      <Input
                        id="manual-cheat-title"
                        value={manualTitle}
                        onChange={(event) => setManualTitle(event.target.value)}
                        placeholder="Infinite lives"
                        autoComplete="off"
                        required
                      />
                    </div>
                    <div className="flex flex-col gap-1.5">
                      <Label htmlFor="manual-cheat-code" className="text-[10px] text-muted-foreground">Cheat code</Label>
                      <Textarea
                        id="manual-cheat-code"
                        value={manualCode}
                        onChange={(event) => setManualCode(event.target.value)}
                        placeholder="Enter the complete code exactly as provided"
                        className="min-h-28 font-mono text-xs"
                        required
                      />
                    </div>
                    <div className="flex flex-col gap-1.5">
                      <Label htmlFor="manual-cheat-detail" className="text-[10px] text-muted-foreground">Notes (optional)</Label>
                      <Textarea
                        id="manual-cheat-detail"
                        value={manualDetail}
                        onChange={(event) => setManualDetail(event.target.value)}
                        placeholder="Version, region, author, or usage notes"
                        className="min-h-20 text-xs"
                      />
                    </div>
                    <Button type="submit" className="w-fit" disabled={manualAdding}>
                      {manualAdding ? <Loader2 data-icon="inline-start" className="animate-spin" /> : <Plus data-icon="inline-start" />}
                      {manualAdding ? 'Adding…' : 'Add manual cheat'}
                    </Button>
                  </form>
                </ScrollArea>
              ) : null}
            </TabsContent>
          </Tabs>
        </section>

        <aside className="min-w-0 bg-background/10">
          {selectedGame ? (
            <ScrollArea className="h-full">
              <div className="p-3">
                <GameArtwork key={selectedGameIdentity} game={selectedGame} className="aspect-[16/9] w-full" />
                <div
                  role="group"
                  aria-label="Selected game system"
                  className="mt-3 flex items-center gap-2 text-[10px] text-muted-foreground"
                >
                  <PlatformIcon systemId={selectedGame.systemId} className="size-4" />
                  <span className="rounded border border-border bg-muted/30 px-1.5 py-0.5 uppercase">{selectedSystemShortName}</span>
                </div>
                <h2 className="mt-4 text-lg font-semibold leading-tight">{selectedGame.displayTitle}</h2>
                <p className="mt-1 truncate text-[10px] text-muted-foreground" title={selectedGame.gameKey}>
                  {selectedGame.displayFileName}
                </p>
                {selectedGame.releaseTags.length > 0 ? (
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {selectedGame.releaseTags.map((tag) => (
                      <span key={tag} className="rounded bg-muted/40 px-1.5 py-0.5 text-[9px] text-muted-foreground">{tag}</span>
                    ))}
                  </div>
                ) : null}
                <p className="mt-2 text-xs text-muted-foreground">
                  {currentLoading
                    ? 'Loading attached cheats…'
                    : `${cheatCount.toLocaleString()} attached cheat${cheatCount === 1 ? '' : 's'}`}
                </p>

                <div className="my-4 border-t" />
                <p className="text-[9px] text-muted-foreground">Source breakdown</p>
                <div className="mt-3 space-y-3">
                  {visibleSourceKeys.map((sourceKey) => {
                    const source = SOURCE_PRESENTATION[sourceKey];
                    return (
                      <div key={sourceKey} className="flex items-center gap-2 text-[10px]">
                        <span className={cn('size-1.5 rounded-full', source.dotClassName)} aria-hidden="true" />
                        <span className="text-muted-foreground">{source.label}</span>
                        <span className="ml-auto font-mono font-medium">{sourceCounts[sourceKey].toLocaleString()}</span>
                      </div>
                    );
                  })}
                </div>

                <div className="mt-5 space-y-2">
                  <Button type="button" className="w-full" onClick={() => setWorkspaceTab('gamehacking')} aria-pressed={workspaceTab === 'gamehacking'}>
                    <Search data-icon="inline-start" />
                    Search GameHacking
                  </Button>
                  <Button type="button" variant="outline" className="w-full" onClick={() => setWorkspaceTab('manual')} aria-pressed={workspaceTab === 'manual'}>
                    <Plus data-icon="inline-start" />
                    Add manual code
                  </Button>
                </div>

                <section className="mt-3 rounded-md border bg-background/35" aria-labelledby="cheat-match-details-heading">
                  <h3 id="cheat-match-details-heading" className="border-b px-3 py-2.5 text-[10px] font-medium">
                    Match details
                  </h3>
                  <div className="space-y-2 px-3 py-3 text-[10px] leading-4 text-muted-foreground">
                    {currentLoading ? (
                      <p>Loading catalog match…</p>
                    ) : currentResponse?.match ? (
                      <>
                        <p><span className="text-foreground">Catalog matched:</span> {currentResponse.match.title || currentResponse.match.fileName}</p>
                        <p><span className="text-foreground">Variant:</span> {currentResponse.match.matchedVariant || 'Catalog title'}</p>
                      </>
                    ) : (
                      <p>No Libretro catalog match. Imported and manual cheats can still stay attached to this game.</p>
                    )}
                  </div>
                </section>
                <p className="mt-3 text-[9px] leading-4 text-muted-foreground">
                  Imports and manual codes stay attached to this game.
                </p>
              </div>
            </ScrollArea>
          ) : (
            <EmptyPanel icon={Gamepad2} title="No game selected" description="Choose a library game to see its artwork and source breakdown." compact />
          )}
        </aside>
      </section>
      <AlertDialog
        open={Boolean(deleteCandidate)}
        onOpenChange={(open) => {
          if (!open && !deletingCheatId) setDeleteCandidate(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete “{deleteCandidate?.title || 'this cheat'}”?</AlertDialogTitle>
            <AlertDialogDescription>
              This removes the administrator-added cheat from {selectedGame?.displayTitle || 'this game'} and from its in-game cheat list. This cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={Boolean(deletingCheatId)}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              disabled={!deleteCandidate || Boolean(deletingCheatId)}
              onClick={(event) => {
                event.preventDefault();
                if (deleteCandidate) void deleteCustomCheat(deleteCandidate);
              }}
            >
              {deletingCheatId ? <Loader2 className="animate-spin" aria-hidden="true" /> : <Trash2 aria-hidden="true" />}
              {deletingCheatId ? 'Deleting…' : 'Delete cheat'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function GameArtwork({
  game,
  className,
  decorative = false,
}: {
  game: LibraryIndexItem;
  className?: string;
  decorative?: boolean;
}) {
  const [failed, setFailed] = useState(false);
  const src = assetUrl(game.systemId, 'corner', `${game.gameKey}.png`);

  useEffect(() => setFailed(false), [src]);

  return (
    <span className={cn('relative flex shrink-0 items-center justify-center overflow-visible', className)}>
      {!failed ? (
        <img
          src={src}
          alt={decorative ? '' : `${game.displayTitle} box art`}
          className="block max-h-full max-w-full object-contain drop-shadow-[0_7px_12px_rgba(0,0,0,0.42)]"
          loading={decorative ? 'lazy' : 'eager'}
          onError={() => setFailed(true)}
        />
      ) : (
        <span className="flex size-10 items-center justify-center rounded-md border border-border/70 bg-muted/30" aria-hidden="true">
          <PlatformIcon systemId={game.systemId} className="size-6" />
        </span>
      )}
    </span>
  );
}

function SelectedGameWheelLogo({ game }: { game: LibraryIndexItem }) {
  const [failed, setFailed] = useState(false);
  const src = assetUrl(game.systemId, 'logo', `${game.gameKey}.png`);

  useEffect(() => setFailed(false), [src]);

  return (
    <LogoReadabilityHalo compact className="h-12 w-20">
      {!failed ? (
        <img
          src={src}
          alt={`${game.displayTitle} wheel logo`}
          className="relative z-10 block max-h-11 max-w-full object-contain drop-shadow-[0_0_2px_rgba(255,255,255,0.95)] drop-shadow-[0_0_8px_rgba(255,255,255,0.42)]"
          loading="eager"
          onError={() => setFailed(true)}
        />
      ) : (
        <span
          role="img"
          aria-label={`${game.displayTitle} system icon fallback`}
          className="flex size-9 items-center justify-center rounded-md border bg-background/60"
        >
          <PlatformIcon systemId={game.systemId} className="size-5" />
        </span>
      )}
    </LogoReadabilityHalo>
  );
}

function SourceCount({ sourceKey, count }: { sourceKey: CheatSourceKey; count: number }) {
  const source = SOURCE_PRESENTATION[sourceKey];
  return (
    <span className={cn('inline-flex h-6 items-center rounded border px-2 text-[9px] font-medium', source.badgeClassName)}>
      {source.label}
      <span className="ml-3 font-mono text-foreground">{count.toLocaleString()}</span>
    </span>
  );
}

function CheatTableRow({
  cheat,
  deleting,
  onDelete,
}: {
  cheat: ManagedCheat;
  deleting: boolean;
  onDelete: (cheat: ManagedCheat) => void;
}) {
  const sourceKey = cheatSourceKey(cheat.source);
  const detail = cheat.detail && cheat.detail !== cheat.code ? cheat.detail : '—';
  const canDelete = cheat.deletable === true;
  return (
    <article className="grid gap-2 px-3 py-3 text-xs [contain-intrinsic-size:0_44px] [content-visibility:auto] sm:grid-cols-[1.05fr_0.72fr_1.08fr_0.72fr_2rem] sm:items-center sm:gap-3 sm:py-2.5">
      <h3 className="min-w-0 font-medium sm:truncate" title={cheat.title || 'Untitled cheat'}>{cheat.title || 'Untitled cheat'}</h3>
      <div><SourceBadge sourceKey={sourceKey} /></div>
      <p className="min-w-0 text-[10px] leading-4 text-muted-foreground sm:truncate" title={detail}>{detail}</p>
      <pre className="min-w-0 whitespace-pre-wrap break-all font-mono text-[9px] leading-4 text-muted-foreground" title={cheat.code}>{cheat.code}</pre>
      <div className="flex justify-end">
        {canDelete ? (
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="size-8 text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
            aria-label={`Delete ${cheat.title || 'untitled cheat'}`}
            disabled={deleting}
            onClick={() => onDelete(cheat)}
          >
            {deleting ? <Loader2 className="animate-spin" aria-hidden="true" /> : <Trash2 aria-hidden="true" />}
          </Button>
        ) : null}
      </div>
    </article>
  );
}

function SourceBadge({ sourceKey }: { sourceKey: CheatSourceKey }) {
  const source = SOURCE_PRESENTATION[sourceKey];
  return (
    <span className={cn('inline-flex rounded border px-1.5 py-0.5 text-[8px] font-medium', source.badgeClassName)}>
      {source.label}
    </span>
  );
}

function EmptyPanel({
  icon: Icon,
  title,
  description,
  compact = false,
}: {
  icon: typeof Library;
  title: string;
  description: string;
  compact?: boolean;
}) {
  return (
    <div className={cn('flex flex-col items-center justify-center px-5 text-center', compact ? 'min-h-40 py-6' : 'min-h-72 py-10')}>
      <div className="flex size-10 items-center justify-center rounded-lg border bg-muted/40 text-muted-foreground">
        <Icon className="size-5" aria-hidden="true" />
      </div>
      <p className="mt-3 text-sm font-semibold">{title}</p>
      <p className="mt-1 max-w-md text-xs leading-5 text-muted-foreground">{description}</p>
    </div>
  );
}

function OnlineCheatRow({
  cheat,
  importing,
  importBlocked,
  onImport,
}: {
  cheat: ManagedCheat;
  importing: boolean;
  importBlocked: boolean;
  onImport: (cheat: ManagedCheat) => Promise<void>;
}) {
  return (
    <article className="p-3 [contain-intrinsic-size:0_112px] [content-visibility:auto]">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0 flex-1">
          <h4 className="text-sm font-medium">{cheat.title || 'Untitled cheat'}</h4>
          {cheat.detail && cheat.detail !== cheat.code ? (
            <p className="mt-1 text-xs leading-5 text-muted-foreground">{cheat.detail}</p>
          ) : null}
          <pre className="mt-2 overflow-x-auto whitespace-pre-wrap break-all rounded-md bg-muted/40 px-2.5 py-2 font-mono text-[10px] leading-5 text-foreground/80">
            {cheat.code}
          </pre>
        </div>
        <Button type="button" variant="outline" size="sm" onClick={() => void onImport(cheat)} disabled={importBlocked} className="shrink-0">
          {importing ? <Loader2 data-icon="inline-start" className="animate-spin" /> : <Download data-icon="inline-start" />}
          {importing ? 'Importing…' : 'Import'}
        </Button>
      </div>
    </article>
  );
}
