import { useCallback, useEffect, useMemo, useState, type ChangeEvent, type FormEvent } from "react";
import { AchievementPopups, playerPopupStyle, type PlayerPopupStyle, type PopupStyle } from "@/components/AchievementPopups";
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  Clock3,
  Cloud,
  Download,
  Gamepad2,
  Gauge,
  HardDrive,
  History,
  Keyboard,
  Laptop,
  Link2,
  Loader2,
  LockKeyhole,
  LogOut,
  Monitor,
  Play,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  ShieldCheck,
  SlidersHorizontal,
  Smartphone,
  Star,
  Trophy,
  Trash2,
  UserRound,
  Volume2,
  Zap,
} from "lucide-react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { toast } from "sonner";
import { AccountPageShell } from "@/components/account/AccountPageShell";
import { SaveChoice, saveSource, type SaveDecision } from "@/components/SaveChoice";
import { WebOsUpdatePanel } from "@/components/WebOsUpdatePanel";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Slider } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useAccount, type AccountUser } from "@/lib/account";
import { buildLaunchRouteState } from "@/lib/launchArt";
import { getClientRuntimeProfile } from "@/lib/clientPerformance";
import { isWebNativeOnlySystem } from "@/lib/webNativeOnly";
import { formatLaunchDisplayTitle } from "@/lib/gamePresentation";
import {
  getClientPerformanceProfile,
  getWebOsGameplayQuality,
  setWebOsGameplayQuality,
  type WebOsGameplayQuality,
} from "@/lib/clientPerformance";
import { normalizeRuntimeShaderPreference, RUNTIME_SHADER_PREFERENCES } from "@/lib/runtimeShaders";
import { readWebLoaderArtworkMode, storeWebLoaderArtworkMode, type WebLoaderArtworkMode } from "@/lib/webLoaderArtwork";
import {
  readyRetroAchievementsSystems,
  retroAchievementsSupportLabel,
  type RetroAchievementsSupportMatrix,
} from "@/lib/retroachievementsSupport";

interface Favorite {
  systemId: string;
  gameKey: string;
  title: string;
  systemName?: string;
  logoUrl?: string;
}

interface SaveEntry {
  sourceClient?: string;
  status?: string;
  current?: boolean;
  id: string;
  systemId: string;
  gameKey: string;
  fileName: string;
  title?: string;
  coreId?: string;
  kind?: string;
  revision?: number;
  versionCount?: number;
  conflictCount?: number;
  sha256?: string;
  size?: number;
  sizeBytes?: number;
  createdAt?: string;
  updatedAt?: string;
  modifiedAt?: string;
  downloadUrl: string;
}

interface SaveInventory {
  automaticSyncEnabled: boolean;
  globalEnabled?: boolean;
  userEnabled?: boolean;
  manualUploadEnabled: boolean;
  quotaBytes?: number;
  retentionPerGame?: number;
  supportedTargets: unknown[];
}

interface DeviceSession {
  id: string;
  name: string;
  platform?: string;
  clientId?: string;
  createdAt?: string;
  lastSeenAt?: string;
  revokedAt?: string;
  current?: boolean;
  activeCredentialCount?: number;
}

interface ProfileUser extends AccountUser {
  status?: "active" | "disabled";
  mustChangePassword?: boolean;
}

type PendingDeviceRevocation =
  | { kind: "device"; device: DeviceSession }
  | { kind: "others" };

interface RetroAchievementsStatus {
  popupDefault?: PopupStyle;
  linked: boolean;
  username?: string;
  linkedAt?: string;
  runtimeEnabled?: boolean;
  runtimeAvailable?: boolean;
  runtimeCoreReady?: boolean;
  runtimeCoreStatus?: string;
  secureTransport?: boolean;
  secureTransportRequired?: boolean;
  mode?: string;
  supportMatrix?: RetroAchievementsSupportMatrix;
}

interface RetroAchievementProgressGame {
  gameId: number;
  title: string;
  consoleName: string;
  imageIcon?: string;
  achievementsAwarded: number;
  achievementsTotal: number;
  pointsAwarded?: number;
  pointsTotal?: number;
  mostRecentAwardedAt?: string;
}

interface RetroAchievementRecent {
  achievementId: number;
  gameId: number;
  gameTitle: string;
  title: string;
  description?: string;
  points: number;
  badgeUrl?: string;
  awardedAt?: string;
}

interface RetroAchievementsProgress {
  username: string;
  points: number;
  softcorePoints?: number;
  truePoints: number;
  games: RetroAchievementProgressGame[];
  recent: RetroAchievementRecent[];
  totalGames: number;
  runtimeQualification?: string;
}

interface RetroAchievementDefinition {
  id: number;
  title: string;
  description?: string;
  points: number;
  badgeUrl?: string;
  unlocked: boolean;
  unlockedAt?: string;
}

interface RetroAchievementGameDetails {
  gameId: number;
  title: string;
  consoleName: string;
  unlocked: number;
  total: number;
  achievements: RetroAchievementDefinition[];
}

interface RetroAchievementCatalogSystem {
  id: number;
  name: string;
}

interface RetroAchievementCatalogGame {
  gameId: number;
  title: string;
  consoleId: number;
  consoleName: string;
  imageIcon?: string;
  achievementsTotal: number;
  pointsTotal: number;
}

function RetroAchievementsArtwork({
  src,
  alt,
  imageClassName,
  fallbackClassName,
}: {
  src?: string;
  alt: string;
  imageClassName: string;
  fallbackClassName: string;
}) {
  const [failedSrc, setFailedSrc] = useState("");
  if (!src || failedSrc === src) {
    return (
      <span role="img" aria-label={`${alt} unavailable`} className={fallbackClassName}>
        <Trophy aria-hidden="true" className="h-full w-full" />
      </span>
    );
  }
  return (
    <img
      src={src}
      alt={alt}
      className={imageClassName}
      loading="lazy"
      onError={() => setFailedSrc(src)}
    />
  );
}

interface PlayerPreferences {
  achievementMode: "softcore" | "hardcore";
  popupStyle: PlayerPopupStyle;
  cloudSavesEnabled: boolean;
  audioVolume: number;
  keyboardMode: "raw" | "retropad";
  controlsProfile: string;
  cheatsEnabled: boolean;
  fastForwardRate: number;
  rewindEnabled: boolean;
  aspectRatio: string;
  shader: string;
  shaderEnabled: boolean;
}

const DEFAULT_PLAYER_PREFERENCES: PlayerPreferences = {
  achievementMode: "softcore",
  popupStyle: "inherit",
  cloudSavesEnabled: true,
  audioVolume: 0.8,
  keyboardMode: "raw",
  controlsProfile: "automatic",
  cheatsEnabled: false,
  fastForwardRate: 2,
  rewindEnabled: false,
  aspectRatio: "core",
  shader: "crt-easymode.glslp",
  shaderEnabled: false,
};

const DEFAULT_SAVE_INVENTORY: SaveInventory = {
  automaticSyncEnabled: false,
  manualUploadEnabled: false,
  supportedTargets: [],
};

const PROFILE_TABS = new Set(["overview", "security", "preferences", "favorites", "saves", "achievements", "connections"]);

function readPlayerPreferences(values: Record<string, unknown> | undefined): PlayerPreferences {
  const source = values || {};
  const audioVolume = Number(source["audio.volume"]);
  const fastForwardRate = Number(source["gameplay.fastForwardRate"]);
  const keyboardMode = source["controls.keyboardMode"] === "retropad" ? "retropad" : "raw";
  return {
    achievementMode: source["achievements.mode"] === "hardcore" ? "hardcore" : "softcore",
    popupStyle: playerPopupStyle(source["achievements.popupStyle"]),
    cloudSavesEnabled: source["cloudSaves.enabled"] !== false,
    audioVolume: Number.isFinite(audioVolume) ? Math.max(0, Math.min(1, audioVolume)) : DEFAULT_PLAYER_PREFERENCES.audioVolume,
    keyboardMode,
    controlsProfile: typeof source["controls.profile"] === "string" ? source["controls.profile"] : DEFAULT_PLAYER_PREFERENCES.controlsProfile,
    cheatsEnabled: typeof source["gameplay.cheatsEnabled"] === "boolean" ? source["gameplay.cheatsEnabled"] : DEFAULT_PLAYER_PREFERENCES.cheatsEnabled,
    fastForwardRate: Number.isFinite(fastForwardRate) ? Math.max(1, Math.min(10, fastForwardRate)) : DEFAULT_PLAYER_PREFERENCES.fastForwardRate,
    rewindEnabled: typeof source["gameplay.rewindEnabled"] === "boolean" ? source["gameplay.rewindEnabled"] : DEFAULT_PLAYER_PREFERENCES.rewindEnabled,
    aspectRatio: typeof source["video.aspectRatio"] === "string" ? source["video.aspectRatio"] : DEFAULT_PLAYER_PREFERENCES.aspectRatio,
    shader: normalizeRuntimeShaderPreference(source["video.shader"], DEFAULT_PLAYER_PREFERENCES.shader),
    shaderEnabled: typeof source["video.shaderEnabled"] === "boolean" ? source["video.shaderEnabled"] : DEFAULT_PLAYER_PREFERENCES.shaderEnabled,
  };
}

function bytesLabel(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

function dateTimeLabel(value?: string) {
  if (!value) return "Not recorded";
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? "Not recorded" : parsed.toLocaleString();
}

async function responseError(response: Response, fallback: string) {
  const data = await response.json().catch(() => ({}));
  return String(data.error || fallback);
}

function LibrarySearch({ label, value, change, count, total }: {
  label: string; value: string; change: (query: string) => void; count: number; total: number;
}) {
  return (
    <div className="flex items-center gap-3">
      <label className="relative min-w-0 flex-1">
        <Search className="pointer-events-none absolute left-3 top-2.5 size-4 text-cyan-200" />
        <Input type="search" aria-label={label} placeholder={label} value={value}
          onChange={event => change(event.target.value)} className="h-9 border-white/15 bg-[#050d1a] pl-9 text-sm" />
      </label>
      <span role="status" className="shrink-0 text-xs tabular-nums text-slate-300">{count} of {total}</span>
    </div>
  );
}

function matchesLibrarySearch(query: string, ...fields: (string | undefined)[]) {
  const text = fields.join(" ").toLowerCase();
  return query.toLowerCase().trim().split(/\s+/).every(word => text.includes(word));
}

export default function Profile() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { accountFetch, logout, refreshProfile, user } = useAccount();
  const accountUser = user as ProfileUser | null;
  const webosTvClient = getClientPerformanceProfile() === "webos-tv";
  const [webosGameplayQuality, setWebosGameplayQualityState] = useState<WebOsGameplayQuality>(
    () => getWebOsGameplayQuality(),
  );
  const [profile, setProfile] = useState<ProfileUser | null>(accountUser);
  const [favorites, setFavorites] = useState<Favorite[]>([]);
  const [saves, setSaves] = useState<SaveEntry[]>([]);
  const [saveInventory, setSaveInventory] = useState<SaveInventory>(DEFAULT_SAVE_INVENTORY);
  const [devices, setDevices] = useState<DeviceSession[]>([]);
  const [raStatus, setRaStatus] = useState<RetroAchievementsStatus>({ linked: false });
  const [raProgress, setRaProgress] = useState<RetroAchievementsProgress | null>(null);
  const [raProgressError, setRaProgressError] = useState("");
  const [loadingRaProgress, setLoadingRaProgress] = useState(false);
  const [raGameDetails, setRaGameDetails] = useState<Record<number, RetroAchievementGameDetails>>({});
  const [loadingRaGame, setLoadingRaGame] = useState<number | null>(null);
  const [raCatalogSystems, setRaCatalogSystems] = useState<RetroAchievementCatalogSystem[]>([]);
  const [raCatalogConsoleId, setRaCatalogConsoleId] = useState("3");
  const [raCatalogQuery, setRaCatalogQuery] = useState("");
  const [raCatalogResults, setRaCatalogResults] = useState<RetroAchievementCatalogGame[]>([]);
  const [raCatalogSearchLabel, setRaCatalogSearchLabel] = useState("");
  const [raCatalogError, setRaCatalogError] = useState("");
  const [loadingRaCatalog, setLoadingRaCatalog] = useState(false);
  const [raUsername, setRaUsername] = useState("");
  const [raPassword, setRaPassword] = useState("");
  const [linkingRetroAchievements, setLinkingRetroAchievements] = useState(false);
  const [unlinkingRetroAchievements, setUnlinkingRetroAchievements] = useState(false);
  const [confirmRetroAchievementsUnlink, setConfirmRetroAchievementsUnlink] = useState(false);
  const [savingAchievementMode, setSavingAchievementMode] = useState(false);
  const [savingPopupStyle, setSavingPopupStyle] = useState(false);
  const [nickname, setNickname] = useState(user?.nickname || "");
  const [preferences, setPreferences] = useState<PlayerPreferences>(DEFAULT_PLAYER_PREFERENCES);
  const [loaderArtworkMode, setLoaderArtworkMode] = useState<WebLoaderArtworkMode>(readWebLoaderArtworkMode);
  const requestedTab = searchParams.get("tab") || "overview";
  const [activeTab, setActiveTab] = useState(PROFILE_TABS.has(requestedTab) ? requestedTab : "overview");
  const [pendingRestore, setPendingRestore] = useState<{ entry: SaveEntry; version: SaveEntry } | null>(null);
  const [choice, setChoice] = useState<{ current: SaveEntry; conflict: SaveEntry } | null>(null);
  const [saveVersions, setSaveVersions] = useState<Record<string, SaveEntry[]>>({});
  const [loadingSaveVersions, setLoadingSaveVersions] = useState<string | null>(null);
  const [restoringSaveVersion, setRestoringSaveVersion] = useState<string | null>(null);
  const [pendingSaveDeletion, setPendingSaveDeletion] = useState<SaveEntry | null>(null);
  const [deletingSave, setDeletingSave] = useState(false);
  const [savingCloudSaves, setSavingCloudSaves] = useState(false);
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [passwordError, setPasswordError] = useState("");
  const [pendingDeviceRevocation, setPendingDeviceRevocation] = useState<PendingDeviceRevocation | null>(null);
  const [savingProfile, setSavingProfile] = useState(false);
  const [savingPreferences, setSavingPreferences] = useState(false);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [changingPassword, setChangingPassword] = useState(false);
  const [loadingDevices, setLoadingDevices] = useState(true);
  const [deviceError, setDeviceError] = useState("");
  const [revokingDevice, setRevokingDevice] = useState(false);
  const [loading, setLoading] = useState(true);
  const [favoriteSearch, setFavoriteSearch] = useState("");
  const [saveSearch, setSaveSearch] = useState("");
  const shownFavorites = favorites.filter(game => matchesLibrarySearch(favoriteSearch,
    game.title, game.gameKey, game.systemName, game.systemId));
  const shownSaves = saves.filter(save => matchesLibrarySearch(saveSearch,
    save.title, save.gameKey, save.systemId, save.coreId, save.kind, save.fileName));
  const [favoritesLoading, setFavoritesLoading] = useState(true);

  const loadAccountData = useCallback(async () => {
    const requestJson = async (path: string) => {
      try {
        const response = await accountFetch(path);
        const data = await response.json().catch(() => ({}));
        return { ok: response.ok, status: response.status, data };
      } catch (error) {
        return {
          ok: false,
          status: 0,
          data: { error: error instanceof Error ? error.message : "EmuHub could not be reached" },
        };
      }
    };

    setLoadingDevices(true);
    setFavoritesLoading(true);
    const favoriteRequest = requestJson("/api/remote/library/favorites").then((result) => {
      const data = result.data as { favorites?: Favorite[] };
      setFavorites(result.ok && Array.isArray(data.favorites) ? data.favorites : []);
      setFavoritesLoading(false);
    });
    const [profileResult, , saveResult, raResult, preferenceResult, deviceResult] = await Promise.all([
      requestJson("/api/remote/profile"),
      favoriteRequest,
      requestJson("/api/remote/saves"),
      requestJson("/api/remote/retroachievements"),
      requestJson("/api/remote/preferences"),
      requestJson("/api/remote/devices"),
    ]);

    const profileData = profileResult.data as { profile?: ProfileUser; user?: ProfileUser };
    const nextProfile = profileData.profile || profileData.user || accountUser;
    setProfile(nextProfile);
    setNickname(nextProfile?.nickname || "");

    const saveData = saveResult.data as Partial<SaveInventory> & { saves?: SaveEntry[] };
    setSaves(saveResult.ok && Array.isArray(saveData.saves) ? saveData.saves : []);
    setSaveInventory({
      automaticSyncEnabled: saveResult.ok && saveData.automaticSyncEnabled === true,
      globalEnabled: saveResult.ok && saveData.globalEnabled !== false,
      userEnabled: saveResult.ok && saveData.userEnabled !== false,
      manualUploadEnabled: saveResult.ok && saveData.manualUploadEnabled === true,
      quotaBytes: Number.isFinite(Number(saveData.quotaBytes)) ? Number(saveData.quotaBytes) : undefined,
      retentionPerGame: Number.isFinite(Number(saveData.retentionPerGame)) ? Number(saveData.retentionPerGame) : undefined,
      supportedTargets: saveResult.ok && Array.isArray(saveData.supportedTargets) ? saveData.supportedTargets : [],
    });

    const raData = raResult.data as { retroAchievements?: RetroAchievementsStatus; status?: RetroAchievementsStatus };
    const nextRaStatus: RetroAchievementsStatus = raResult.ok ? (raData.retroAchievements || raData.status || { linked: false }) : { linked: false };
    setRaStatus(nextRaStatus);

    const preferenceData = preferenceResult.data as { values?: Record<string, unknown> };
    const nextPreferences = readPlayerPreferences(preferenceResult.ok ? preferenceData.values : undefined);
    const preferenceMode = preferenceData.values?.["achievements.mode"];
    if (preferenceMode !== "softcore" && preferenceMode !== "hardcore" && nextRaStatus.mode === "hardcore") {
      nextPreferences.achievementMode = "hardcore";
    }
    setPreferences(nextPreferences);

    const deviceData = deviceResult.data as { devices?: DeviceSession[]; error?: string };
    if (deviceResult.ok && Array.isArray(deviceData.devices)) {
      setDevices(deviceData.devices);
      setDeviceError("");
    } else {
      setDevices([]);
      setDeviceError(String(deviceData.error || "Device sessions could not be loaded"));
    }
    setLoadingDevices(false);
  }, [accountFetch, accountUser]);

  useEffect(() => {
    if (!user) {
      navigate("/login", {
        replace: true,
        state: { from: `${window.location.pathname}${window.location.search}` },
      });
      return;
    }
    let cancelled = false;
    void loadAccountData().finally(() => {
      if (!cancelled) setLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, [loadAccountData, navigate, user]);

  useEffect(() => {
    if (profile?.mustChangePassword) return;
    const tab = searchParams.get("tab") || "overview";
    if (PROFILE_TABS.has(tab) && tab !== activeTab) setActiveTab(tab);
  }, [activeTab, profile?.mustChangePassword, searchParams]);

  useEffect(() => {
    if (!raStatus.linked) {
      setRaProgress(null);
      setRaProgressError("");
      return;
    }
    let cancelled = false;
    setLoadingRaProgress(true);
    void accountFetch("/api/remote/retroachievements/progress")
      .then(async (response) => {
        const body = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(body.error || "Achievement progress could not be loaded");
        if (!cancelled) {
          setRaProgress(body.progress || null);
          setRaProgressError("");
        }
      })
      .catch((error) => {
        if (!cancelled) setRaProgressError(error instanceof Error ? error.message : "Achievement progress could not be loaded");
      })
      .finally(() => {
        if (!cancelled) setLoadingRaProgress(false);
      });
    return () => { cancelled = true; };
  }, [accountFetch, raStatus.linked]);

  useEffect(() => {
    if (!raStatus.linked || activeTab !== "achievements" || raCatalogSystems.length > 0) return;
    let cancelled = false;
    void accountFetch("/api/remote/retroachievements/catalog/systems")
      .then(async (response) => {
        const body = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(body.error || "Achievement systems could not be loaded");
        const systems = Array.isArray(body.systems) ? body.systems : [];
        if (!cancelled) {
          setRaCatalogSystems(systems);
          if (!systems.some((system: RetroAchievementCatalogSystem) => String(system.id) === raCatalogConsoleId) && systems[0]) {
            setRaCatalogConsoleId(String(systems[0].id));
          }
        }
      })
      .catch((error) => {
        if (!cancelled) setRaCatalogError(error instanceof Error ? error.message : "Achievement systems could not be loaded");
      });
    return () => { cancelled = true; };
  }, [accountFetch, activeTab, raCatalogConsoleId, raCatalogSystems.length, raStatus.linked]);

  useEffect(() => {
    if (!profile?.mustChangePassword) return;
    setActiveTab("security");
    if (searchParams.get("tab") === "security") return;
    const next = new URLSearchParams(searchParams);
    next.set("tab", "security");
    setSearchParams(next, { replace: true });
  }, [profile?.mustChangePassword, searchParams, setSearchParams]);

  const initials = useMemo(() => {
    const source = profile?.nickname || profile?.username || "P";
    return source.slice(0, 2).toUpperCase();
  }, [profile]);

  const saveSummary = useMemo(() => saves.reduce((summary, entry) => ({
    totalBytes: summary.totalBytes + Number(entry.sizeBytes ?? entry.size ?? 0),
    versionCount: summary.versionCount + Math.max(1, Number(entry.versionCount || 1)),
    conflictCount: summary.conflictCount + Math.max(0, Number(entry.conflictCount || 0)),
  }), { totalBytes: 0, versionCount: 0, conflictCount: 0 }), [saves]);

  const achievementSummary = useMemo(() => {
    const games = raProgress?.games || [];
    return {
      unlocked: games.reduce((total, game) => total + Number(game.achievementsAwarded || 0), 0),
      available: games.reduce((total, game) => total + Number(game.achievementsTotal || 0), 0),
      completed: games.filter((game) => game.achievementsTotal > 0 && game.achievementsAwarded >= game.achievementsTotal).length,
    };
  }, [raProgress]);

  const achievementProgressByGameId = useMemo(
    () => new Map((raProgress?.games || []).map((game) => [game.gameId, game])),
    [raProgress],
  );

  const activeOtherDevices = useMemo(
    () => devices.filter((device) => !device.current && !device.revokedAt),
    [devices],
  );
  const activeEndpointCount = useMemo(
    () => devices.filter((device) => !device.revokedAt).length,
    [devices],
  );

  const handleProfileSave = async (event: FormEvent) => {
    event.preventDefault();
    setSavingProfile(true);
    try {
      const response = await accountFetch("/api/remote/profile", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ nickname: nickname.trim() }),
      });
      if (!response.ok) throw new Error("Profile could not be saved");
      const data = await response.json();
      setProfile(data.profile);
      await refreshProfile();
      toast.success("Profile saved");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Profile could not be saved");
    } finally {
      setSavingProfile(false);
    }
  };

  const handleAvatarUpload = async (event: ChangeEvent<HTMLInputElement>) => {
    const input = event.currentTarget;
    const file = input.files?.[0];
    input.value = "";
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) {
      toast.error("Avatar images must be 2 MB or smaller");
      return;
    }
    const allowedTypes = new Set(["image/jpeg", "image/png", "image/webp"]);
    if (file.type && !allowedTypes.has(file.type)) {
      toast.error("Choose a PNG, JPEG, or WebP image");
      return;
    }
    setUploadingAvatar(true);
    try {
      const response = await accountFetch("/api/remote/profile/avatar", {
        method: "PUT",
        headers: { "Content-Type": file.type || "application/octet-stream" },
        body: file,
      });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(body.error || "Avatar could not be uploaded");
      const nextProfile = body.profile as AccountUser;
      const avatarUrl = nextProfile.avatarUrl
        ? `${nextProfile.avatarUrl}${nextProfile.avatarUrl.includes("?") ? "&" : "?"}v=${Date.now()}`
        : "";
      setProfile({ ...nextProfile, avatarUrl });
      await refreshProfile();
      toast.success("Profile photo updated");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Avatar could not be uploaded");
    } finally {
      setUploadingAvatar(false);
    }
  };

  const handleSaveDownload = async (entry: SaveEntry) => {
    const response = await accountFetch(entry.downloadUrl);
    if (!response.ok) {
      toast.error("Save download failed");
      return;
    }
    const blob = await response.blob();
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = entry.fileName;
    anchor.click();
    URL.revokeObjectURL(url);
  };

  const handleSaveDelete = async () => {
    const entry = pendingSaveDeletion;
    if (!entry) return;
    setDeletingSave(true);
    try {
      const isVersionedSlot = entry.downloadUrl.includes("/api/remote/saves/versions/");
      const response = await accountFetch(entry.downloadUrl, {
        method: "DELETE",
        ...(isVersionedSlot ? {
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            systemId: entry.systemId,
            gameKey: entry.gameKey,
            coreId: entry.coreId,
          }),
        } : {}),
      });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(body.error || "Save data could not be deleted");
      setSaveVersions((current) => {
        const next = { ...current };
        delete next[entry.id];
        return next;
      });
      setPendingSaveDeletion(null);
      await loadAccountData();
      toast.success(`${entry.title || entry.gameKey} save data deleted`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Save data could not be deleted");
    } finally {
      setDeletingSave(false);
    }
  };

  const handlePreferencesSave = async (event: FormEvent) => {
    event.preventDefault();
    setSavingPreferences(true);
    try {
      const response = await accountFetch("/api/remote/preferences", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          "achievements.mode": preferences.achievementMode,
          "cloudSaves.enabled": preferences.cloudSavesEnabled,
          "audio.volume": preferences.audioVolume,
          "controls.keyboardMode": preferences.keyboardMode,
          "controls.profile": preferences.controlsProfile,
          "gameplay.cheatsEnabled": preferences.cheatsEnabled,
          "gameplay.fastForwardRate": preferences.fastForwardRate,
          "gameplay.rewindEnabled": preferences.rewindEnabled,
          "video.aspectRatio": preferences.aspectRatio,
          "video.shader": preferences.shader,
          "video.shaderEnabled": preferences.shaderEnabled,
        }),
      });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(body.error || "Preferences could not be saved");
      const savedPreferences = readPlayerPreferences(body.values);
      setPreferences(savedPreferences);
      storeWebLoaderArtworkMode(loaderArtworkMode);
      toast.success("Player preferences saved");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Preferences could not be saved");
    } finally {
      setSavingPreferences(false);
    }
  };

  const handlePopupChange = async (popupStyle: PlayerPopupStyle) => {
    if (popupStyle === preferences.popupStyle || savingPopupStyle) return;
    setSavingPopupStyle(true);
    try {
      const response = await accountFetch("/api/remote/preferences", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ "achievements.popupStyle": popupStyle }),
      });
      const body = await response.json();
      if (!response.ok || body.values?.["achievements.popupStyle"] !== popupStyle) throw new Error();
      setPreferences(current => ({ ...current, popupStyle }));
      toast.success("Achievement popups updated for your next game");
    } catch {
      toast.error("Achievement popup settings could not be saved");
    } finally {
      setSavingPopupStyle(false);
    }
  };

  const handleAchievementModeChange = async (mode: PlayerPreferences["achievementMode"]) => {
    if (mode === preferences.achievementMode || savingAchievementMode) return;
    setSavingAchievementMode(true);
    try {
      const response = await accountFetch("/api/remote/preferences", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ "achievements.mode": mode }),
      });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(body.error || "Achievement mode could not be saved");
      const savedMode = body.values?.["achievements.mode"] === "hardcore" ? "hardcore" : mode;
      setPreferences((current) => ({ ...current, achievementMode: savedMode }));
      setRaStatus((current) => ({ ...current, mode: savedMode }));
      toast.success(`${savedMode === "hardcore" ? "Hardcore" : "Casual"} mode will apply to your next game`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Achievement mode could not be saved");
    } finally {
      setSavingAchievementMode(false);
    }
  };

  const handleCloudSavesToggle = async (enabled: boolean) => {
    setSavingCloudSaves(true);
    try {
      const response = await accountFetch("/api/remote/preferences", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ "cloudSaves.enabled": enabled }),
      });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(body.error || "Cloud-save preference could not be saved");
      setPreferences((current) => ({ ...current, cloudSavesEnabled: enabled }));
      await loadAccountData();
      toast.success(enabled ? "Cloud saves enabled" : "Cloud saves disabled");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Cloud-save preference could not be saved");
    } finally {
      setSavingCloudSaves(false);
    }
  };

  const handleLoadSaveVersions = async (entry: SaveEntry) => {
    if (saveVersions[entry.id]) {
      setSaveVersions((current) => {
        const next = { ...current };
        delete next[entry.id];
        return next;
      });
      return;
    }
    setLoadingSaveVersions(entry.id);
    try {
      const response = await accountFetch(`/api/remote/saves/versions/${encodeURIComponent(entry.id)}/history`);
      const body = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(body.error || "Save history could not be loaded");
      setSaveVersions((current) => ({ ...current, [entry.id]: Array.isArray(body.versions) ? body.versions : [] }));
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Save history could not be loaded");
    } finally {
      setLoadingSaveVersions(null);
    }
  };

  const decideSave = async (keep: SaveDecision | null) => {
    setChoice(null);
    if (!keep || !choice) return;
    const { current, conflict } = choice;
    setRestoringSaveVersion(conflict.id);
    try {
      const response = await accountFetch(`/api/remote/saves/versions/${encodeURIComponent(conflict.id)}/resolve`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ expectedCurrentId: current.id, keep }),
      });
      if (!response.ok) throw new Error(response.status === 409 ? "The saves changed. Compare them again." : "Could not confirm your choice. Check History.");
      toast.success("Save selected. The other copy is in History.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Check your save history before playing.");
    } finally {
      setSaveVersions({});
      setRestoringSaveVersion(null);
      await loadAccountData();
    }
  };

  const handleRestoreSaveVersion = async (entry: SaveEntry, version: SaveEntry) => {
    setRestoringSaveVersion(version.id);
    try {
      const response = await accountFetch(`/api/remote/saves/versions/${encodeURIComponent(version.id)}/restore`, { method: "POST" });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(body.error || "Save version could not be restored");
      setSaveVersions((current) => {
        const next = { ...current };
        delete next[entry.id];
        return next;
      });
      await loadAccountData();
      toast.success(`Restored revision ${version.revision}`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Save version could not be restored");
    } finally {
      setRestoringSaveVersion(null);
    }
  };

  const handleTabChange = (tab: string) => {
    setActiveTab(tab);
    const next = new URLSearchParams(searchParams);
    if (tab === "overview") next.delete("tab");
    else next.set("tab", tab);
    setSearchParams(next, { replace: true });
  };

  const handleFavoriteLaunch = (favorite: Favorite) => {
    if (getClientRuntimeProfile().family === "web" && isWebNativeOnlySystem(favorite.systemId)) {
      toast.info("Native client required", {
        description: "This favorite is available on a supported native client, not in the Web player.",
        position: "bottom-right",
      });
      return;
    }
    navigate(`/play/${encodeURIComponent(favorite.systemId)}/${encodeURIComponent(favorite.gameKey)}`, {
      state: buildLaunchRouteState(favorite.systemId, favorite.gameKey, favorite.title || favorite.gameKey),
    });
  };

  const handleLoadAchievementGame = async (gameId: number) => {
    if (raGameDetails[gameId]) {
      setRaGameDetails((current) => {
        const next = { ...current };
        delete next[gameId];
        return next;
      });
      return;
    }
    setLoadingRaGame(gameId);
    try {
      const response = await accountFetch(`/api/remote/retroachievements/games/${gameId}`);
      const body = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(body.error || "Achievement targets could not be loaded");
      setRaGameDetails((current) => ({ ...current, [gameId]: body.game }));
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Achievement targets could not be loaded");
    } finally {
      setLoadingRaGame(null);
    }
  };

  const handleSearchAchievementCatalog = async (event: FormEvent) => {
    event.preventDefault();
    const query = raCatalogQuery.trim();
    if (query.length < 2) {
      setRaCatalogError("Enter at least two characters to search achievement sets.");
      return;
    }
    setLoadingRaCatalog(true);
    setRaCatalogError("");
    try {
      const params = new URLSearchParams({ consoleId: raCatalogConsoleId, q: query });
      const response = await accountFetch(`/api/remote/retroachievements/catalog/search?${params.toString()}`);
      const body = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(body.error || "Achievement sets could not be searched");
      const search = body.search || {};
      setRaCatalogResults(Array.isArray(search.results) ? search.results : []);
      setRaCatalogSearchLabel(`${search.consoleName || "Selected system"} · ${query}`);
    } catch (error) {
      setRaCatalogResults([]);
      setRaCatalogSearchLabel("");
      setRaCatalogError(error instanceof Error ? error.message : "Achievement sets could not be searched");
    } finally {
      setLoadingRaCatalog(false);
    }
  };

  const handlePasswordChange = async (event: FormEvent) => {
    event.preventDefault();
    setPasswordError("");
    const completingRequiredPasswordChange = profile?.mustChangePassword === true;
    if (newPassword.length < 10) {
      setPasswordError("The new password must be at least 10 characters.");
      return;
    }
    if (newPassword !== confirmPassword) {
      setPasswordError("The new passwords do not match.");
      return;
    }

    setChangingPassword(true);
    try {
      const response = await accountFetch("/api/remote/profile/password", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      if (!response.ok) throw new Error(await responseError(response, "Password could not be changed"));
      const body = await response.json().catch(() => ({})) as { user?: ProfileUser; profile?: ProfileUser };
      const nextProfile = body.user || body.profile || (profile ? { ...profile, mustChangePassword: false } : null);
      if (nextProfile) setProfile({ ...nextProfile, mustChangePassword: false });
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      await refreshProfile();
      if (completingRequiredPasswordChange) {
        toast.success("Password set. Welcome to EmuHub.");
        navigate("/", { replace: true });
      } else {
        await loadAccountData();
        toast.success("Password changed. Other device sessions were signed out.");
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : "Password could not be changed";
      setPasswordError(message);
      toast.error(message);
    } finally {
      setChangingPassword(false);
    }
  };

  const handleDeviceRevocation = async () => {
    const pending = pendingDeviceRevocation;
    if (!pending) return;
    setRevokingDevice(true);
    try {
      const path = pending.kind === "others"
        ? "/api/remote/devices/revoke-others"
        : `/api/remote/devices/${encodeURIComponent(pending.device.id)}/revoke`;
      const response = await accountFetch(path, { method: "POST" });
      if (!response.ok) throw new Error(await responseError(response, "Device session could not be revoked"));
      setPendingDeviceRevocation(null);
      await loadAccountData();
      toast.success(pending.kind === "others" ? "Other device sessions signed out" : `${pending.device.name || "Device"} signed out`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Device session could not be revoked");
    } finally {
      setRevokingDevice(false);
    }
  };

  const handleRetroAchievementsLink = async (event: FormEvent) => {
    event.preventDefault();
    const username = raUsername.trim();
    if (!username || !raPassword) {
      toast.error("Enter your RetroAchievements username and password");
      return;
    }
    if (raStatus.secureTransportRequired && !raStatus.secureTransport) {
      toast.error("Open EmuHub over HTTPS before linking RetroAchievements");
      return;
    }
    setLinkingRetroAchievements(true);
    try {
      const response = await accountFetch("/api/remote/retroachievements", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username, password: raPassword }),
      });
      if (!response.ok) throw new Error(await responseError(response, "RetroAchievements could not be linked"));
      setRaPassword("");
      await loadAccountData();
      toast.success("RetroAchievements connected securely");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "RetroAchievements could not be linked");
    } finally {
      setRaPassword("");
      setLinkingRetroAchievements(false);
    }
  };

  const handleRetroAchievementsUnlink = async () => {
    setUnlinkingRetroAchievements(true);
    try {
      const response = await accountFetch("/api/remote/retroachievements", { method: "DELETE" });
      if (!response.ok) throw new Error(await responseError(response, "RetroAchievements could not be disconnected"));
      setConfirmRetroAchievementsUnlink(false);
      setRaUsername("");
      setRaPassword("");
      await loadAccountData();
      toast.success("RetroAchievements disconnected");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "RetroAchievements could not be disconnected");
    } finally {
      setUnlinkingRetroAchievements(false);
    }
  };

  const handleLogout = async () => {
    await logout();
    navigate("/login", { replace: true });
  };

  return (
    <AccountPageShell contentClassName="player-profile py-5 sm:py-6">
      <section className="player-banner mb-4 flex flex-col gap-5 rounded-xl p-4 sm:p-6 md:flex-row md:items-center md:justify-between" aria-label="Player profile">
        <div className="flex min-w-0 items-center gap-4 sm:gap-5">
          <div className="group relative size-16 shrink-0 rounded-xl focus-within:ring-2 focus-within:ring-white sm:size-20">
            <Avatar className="size-full rounded-xl border-2 border-cyan-200 bg-[#132644]">
              <AvatarImage src={profile?.avatarUrl} alt="" className="object-cover" />
              <AvatarFallback className="rounded-none bg-[#132644] text-xl font-bold text-cyan-100">{initials}</AvatarFallback>
            </Avatar>
            <span className="pointer-events-none absolute -bottom-1 -right-1 grid size-7 place-items-center rounded-md border border-cyan-100 bg-[#58e8ff] text-[#071629] group-hover:bg-white">
              {uploadingAvatar ? <Loader2 className="size-4 animate-spin" /> : <Camera className="size-4" />}
            </span>
            <input
              type="file"
              accept="image/png,image/jpeg,image/webp"
              aria-label="Upload profile photo"
              title={profile?.mustChangePassword ? "Change your password before updating the photo" : "PNG, JPEG, or WebP up to 2 MB"}
              disabled={uploadingAvatar || profile?.mustChangePassword}
              onChange={handleAvatarUpload}
              className="absolute inset-0 size-full cursor-pointer opacity-0 disabled:cursor-not-allowed"
            />
          </div>
          <div className="min-w-0">
            <p className="portal-retro-heading uppercase text-cyan-200">Player profile</p>
            <h1 className="truncate text-2xl font-extrabold tracking-tight text-white sm:text-3xl">{profile?.nickname || profile?.username || "Profile"}</h1>
            <p className="mt-1 truncate text-sm text-slate-200">@{profile?.username} <span className="mx-1 text-cyan-300">/</span> <span className="capitalize">{profile?.role || "player"}</span></p>
          </div>
        </div>
        <div className="flex shrink-0 flex-wrap gap-3">
          <Button onClick={() => navigate('/help#core-controls')} className="h-10 flex-auto gap-2 border border-cyan-100 bg-[#58e8ff] px-3 font-bold text-[#05162d] shadow-[0_3px_0_#18728f] hover:bg-[#9bf3ff]">
            <Gamepad2 className="size-4" /> Controls guide
          </Button>
          <Button onClick={handleLogout} className="h-10 flex-auto gap-2 border border-[#8299be] bg-[#172942] px-3 font-semibold text-white shadow-[0_3px_0_#050c1b] hover:bg-[#293f60]">
            <LogOut className="size-4 text-rose-300" /> Sign out
          </Button>
        </div>
      </section>

      {profile?.mustChangePassword && (
        <Alert className="mb-4 border-amber-300/25 bg-amber-950/20 py-3 text-amber-50">
          <LockKeyhole className="h-4 w-4 text-amber-300" />
          <AlertTitle>Replace your temporary password</AlertTitle>
          <AlertDescription className="flex flex-col items-start gap-3 text-amber-100/80 sm:flex-row sm:items-center sm:justify-between">
            <span>Your account stays limited to Profile and Security until you confirm the temporary password and choose a private replacement.</span>
            <Button type="button" size="sm" onClick={() => setActiveTab("security")} className="shrink-0 bg-amber-300 text-amber-950 hover:bg-amber-200">
              Change password
            </Button>
          </AlertDescription>
        </Alert>
      )}

      <div className="min-w-0">
        <Tabs value={activeTab} onValueChange={handleTabChange} className="min-w-0">
          <TabsList className="player-tabs portal-surface sticky top-[4.75rem] z-20 mb-3 h-auto w-full justify-start gap-0.5 overflow-x-auto border border-white/8 bg-[#07101f]/95 p-1 shadow-[0_10px_28px_rgba(0,0,0,0.22)] backdrop-blur sm:top-[6.5rem]">
            <TabsTrigger value="overview" className="h-8 gap-1.5 px-2.5 text-xs data-[state=active]:bg-blue-600 data-[state=active]:text-white sm:px-3"><Gauge className="h-3.5 w-3.5" />Overview</TabsTrigger>
            <TabsTrigger value="security" className="h-8 gap-1.5 px-2.5 text-xs data-[state=active]:bg-blue-600 data-[state=active]:text-white sm:px-3"><LockKeyhole className="h-3.5 w-3.5" />Security{profile?.mustChangePassword && <span className="ml-1 size-1.5 rounded-full bg-amber-300" aria-label="Password change required" />}</TabsTrigger>
            <TabsTrigger disabled={profile?.mustChangePassword} value="preferences" className="h-8 gap-1.5 px-2.5 text-xs data-[state=active]:bg-blue-600 data-[state=active]:text-white sm:px-3"><SlidersHorizontal className="h-3.5 w-3.5" />Preferences</TabsTrigger>
            <TabsTrigger disabled={profile?.mustChangePassword} value="favorites" className="h-8 gap-1.5 px-2.5 text-xs data-[state=active]:bg-blue-600 data-[state=active]:text-white sm:px-3"><Star className="h-3.5 w-3.5" />Favorites</TabsTrigger>
            <TabsTrigger disabled={profile?.mustChangePassword} value="saves" className="h-8 gap-1.5 px-2.5 text-xs data-[state=active]:bg-blue-600 data-[state=active]:text-white sm:px-3"><Save className="h-3.5 w-3.5" />Saves</TabsTrigger>
            <TabsTrigger disabled={profile?.mustChangePassword} value="achievements" className="h-8 gap-1.5 px-2.5 text-xs data-[state=active]:bg-blue-600 data-[state=active]:text-white sm:px-3"><Trophy className="h-3.5 w-3.5" />Achievements</TabsTrigger>
            <TabsTrigger disabled={profile?.mustChangePassword} value="connections" className="h-8 gap-1.5 px-2.5 text-xs data-[state=active]:bg-blue-600 data-[state=active]:text-white sm:px-3"><Link2 className="h-3.5 w-3.5" />Connections</TabsTrigger>
          </TabsList>

          <TabsContent value="overview" className="mt-0 space-y-3">
            <div className="player-stats portal-surface grid grid-cols-2 overflow-hidden rounded-lg border sm:grid-cols-4">
              {[
                { tab: "favorites", icon: Star, color: "text-amber-300", label: "Favorites", count: favoritesLoading ? "—" : favorites.length },
                { tab: "saves", icon: Cloud, color: "text-cyan-300", label: "Cloud saves", count: loading ? "—" : saves.length },
                { tab: "achievements", icon: Trophy, color: "text-orange-300", label: "Achievements", count: !loading && raStatus.linked ? achievementSummary.unlocked : "—" },
                { tab: "security", icon: ShieldCheck, color: "text-emerald-300", label: "Signed-in devices", count: loading ? "—" : activeEndpointCount },
              ].map(({ tab, icon: Icon, color, label, count }) => (
                <button key={tab} type="button" disabled={profile?.mustChangePassword && tab !== "security"} onClick={() => handleTabChange(tab)}
                  className="flex items-center gap-3 px-3 py-4 text-left hover:bg-cyan-400/5 focus-visible:outline-offset-[-2px] disabled:opacity-50 sm:px-5">
                  <Icon className={`size-5 shrink-0 ${color}`} />
                  <span><strong className="block text-xl leading-tight text-white">{count}</strong><span className="text-xs text-slate-300">{label}</span></span>
                </button>
              ))}
            </div>
            <Card className="portal-surface border-white/10 bg-[#07101f] text-slate-100">
              <CardHeader className="p-4 pb-3">
                <CardTitle className="text-base">Public profile</CardTitle>
                <CardDescription className="text-slate-400">Change your display name without changing how you sign in.</CardDescription>
              </CardHeader>
              <CardContent className="px-4 pb-4">
                <form onSubmit={handleProfileSave} className="grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
                  <div className="space-y-2">
                    <Label htmlFor="profile-username">Username</Label>
                    <Input id="profile-username" value={profile?.username || ""} readOnly className="h-9 border-white/10 bg-slate-950/45 text-slate-400" />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="profile-nickname">Nickname</Label>
                    <Input id="profile-nickname" value={nickname} onChange={(event) => setNickname(event.target.value)} maxLength={80} disabled={profile?.mustChangePassword} className="h-9 border-white/12 bg-slate-950/70 focus-visible:border-blue-400 focus-visible:ring-blue-400/30" />
                  </div>
                  {profile?.mustChangePassword && <p className="text-xs text-amber-200 sm:col-span-2">Replace the temporary password in Security before editing profile details.</p>}
                  <Button type="submit" size="sm" disabled={savingProfile || loading || profile?.mustChangePassword} className="h-9 w-fit bg-blue-600 text-white hover:bg-blue-500">
                    {savingProfile ? "Saving…" : "Save profile"}
                  </Button>
                </form>
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="security" className="mt-0 flex flex-col gap-3">
            <Card className="portal-surface overflow-hidden border-white/10 bg-[#07101f] text-slate-100">
              <CardHeader className="border-b border-white/8 bg-[linear-gradient(115deg,rgba(37,99,235,0.1),transparent_54%)] p-4">
                <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-start">
                  <div className="flex items-start gap-3">
                    <div className="grid size-8 shrink-0 place-items-center rounded-md border border-blue-400/20 bg-blue-500/10 text-blue-200"><LockKeyhole className="h-4 w-4" /></div>
                    <div><CardTitle className="text-base">Change password</CardTitle><CardDescription className="mt-0.5 text-slate-400">Confirm the current password. A successful change signs out other devices.</CardDescription></div>
                  </div>
                  <Badge className={profile?.mustChangePassword ? "w-fit border border-amber-300/25 bg-amber-400/10 text-[10px] text-amber-100 hover:bg-amber-400/10" : "w-fit border border-emerald-300/20 bg-emerald-400/10 text-[10px] text-emerald-100 hover:bg-emerald-400/10"}>
                    {profile?.mustChangePassword ? "Change required" : "Password current"}
                  </Badge>
                </div>
              </CardHeader>
              <CardContent className="p-4">
                <form onSubmit={handlePasswordChange} className="flex max-w-2xl flex-col gap-3">
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div className="flex flex-col gap-2 sm:col-span-2">
                      <Label htmlFor="security-current-password">Current password</Label>
                      <Input
                        id="security-current-password"
                        type="password"
                        autoComplete="current-password"
                        value={currentPassword}
                        onChange={(event) => { setCurrentPassword(event.target.value); setPasswordError(""); }}
                        aria-invalid={Boolean(passwordError)}
                        className="h-9 border-white/12 bg-slate-950/70 focus-visible:border-blue-400 focus-visible:ring-blue-400/30"
                        required
                      />
                    </div>
                    <div className="flex flex-col gap-2">
                      <Label htmlFor="security-new-password">New password</Label>
                      <Input
                        id="security-new-password"
                        type="password"
                        autoComplete="new-password"
                        value={newPassword}
                        onChange={(event) => { setNewPassword(event.target.value); setPasswordError(""); }}
                        minLength={10}
                        aria-invalid={Boolean(passwordError)}
                        className="h-9 border-white/12 bg-slate-950/70 focus-visible:border-blue-400 focus-visible:ring-blue-400/30"
                        required
                      />
                    </div>
                    <div className="flex flex-col gap-2">
                      <Label htmlFor="security-confirm-password">Confirm new password</Label>
                      <Input
                        id="security-confirm-password"
                        type="password"
                        autoComplete="new-password"
                        value={confirmPassword}
                        onChange={(event) => { setConfirmPassword(event.target.value); setPasswordError(""); }}
                        minLength={10}
                        aria-invalid={Boolean(passwordError) || Boolean(confirmPassword && confirmPassword !== newPassword)}
                        className="h-9 border-white/12 bg-slate-950/70 focus-visible:border-blue-400 focus-visible:ring-blue-400/30"
                        required
                      />
                    </div>
                  </div>
                  <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
                    <div className="text-xs leading-5 text-slate-500">
                      <p>Use at least 10 characters and do not reuse the current password.</p>
                      {confirmPassword && confirmPassword !== newPassword && <p className="text-amber-200">The new passwords do not match.</p>}
                    </div>
                    <Button type="submit" size="sm" disabled={changingPassword || !currentPassword || newPassword.length < 10 || newPassword !== confirmPassword} className="shrink-0 bg-blue-600 text-white hover:bg-blue-500">
                      {changingPassword ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" />Changing…</> : "Change password"}
                    </Button>
                  </div>
                  {passwordError && (
                    <Alert variant="destructive" className="border-red-300/20 bg-red-950/20 text-red-100">
                      <AlertTriangle className="h-4 w-4" />
                      <AlertTitle>Password not changed</AlertTitle>
                      <AlertDescription className="text-red-100/75">{passwordError}</AlertDescription>
                    </Alert>
                  )}
                </form>
              </CardContent>
            </Card>

            <Card className="portal-surface overflow-hidden border-white/10 bg-[#07101f] text-slate-100">
              <CardHeader className="border-b border-white/8 p-4">
                <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-start">
                  <div className="flex items-start gap-3">
                    <div className="grid size-8 shrink-0 place-items-center rounded-md border border-cyan-400/20 bg-cyan-500/10 text-cyan-200"><Laptop className="h-4 w-4" /></div>
                    <div><CardTitle className="text-base">Signed-in devices</CardTitle><CardDescription className="mt-0.5 text-slate-400">Sign out any device you no longer use.</CardDescription></div>
                  </div>
                  <div className="flex shrink-0 gap-2">
                    <Button type="button" size="sm" variant="ghost" onClick={() => void loadAccountData()} disabled={loadingDevices} className="text-slate-300 hover:bg-white/5 hover:text-white" aria-label="Refresh device sessions">
                      <RefreshCw className={loadingDevices ? "animate-spin" : ""} /> Refresh
                    </Button>
                    <Button type="button" size="sm" variant="outline" onClick={() => setPendingDeviceRevocation({ kind: "others" })} disabled={!activeOtherDevices.length || profile?.mustChangePassword} className="border-white/12 text-slate-200 hover:bg-white/5">
                      Sign out other devices
                    </Button>
                  </div>
                </div>
              </CardHeader>
              <CardContent className="divide-y divide-white/10 px-4 py-1">
                {profile?.mustChangePassword ? (
                  <Alert className="border-amber-300/20 bg-amber-950/10 text-amber-100">
                    <LockKeyhole className="h-4 w-4" />
                    <AlertTitle>Sessions unlock after password replacement</AlertTitle>
                    <AlertDescription className="text-amber-100/75">Change the temporary password above, then EmuHub will load the current device list automatically.</AlertDescription>
                  </Alert>
                ) : loadingDevices ? (
                  <div className="flex items-center justify-center gap-3 rounded-lg border border-white/8 bg-slate-950/35 px-5 py-7 text-sm text-slate-400" role="status">
                    <Loader2 className="h-4 w-4 animate-spin text-blue-300" /> Loading device sessions…
                  </div>
                ) : deviceError ? (
                  <Alert variant="destructive" className="border-red-300/20 bg-red-950/20 text-red-100">
                    <AlertTriangle className="h-4 w-4" />
                    <AlertTitle>Device sessions unavailable</AlertTitle>
                    <AlertDescription className="flex flex-col items-start gap-3 text-red-100/75 sm:flex-row sm:items-center sm:justify-between">
                      <span>{deviceError}</span>
                      <Button type="button" size="sm" variant="outline" onClick={() => void loadAccountData()} className="border-red-200/20 bg-transparent text-red-50 hover:bg-red-500/10">Try again</Button>
                    </AlertDescription>
                  </Alert>
                ) : devices.length === 0 ? (
                  <div className="rounded-lg border border-dashed border-white/12 px-6 py-7 text-center">
                    <ShieldCheck className="mx-auto h-6 w-6 text-slate-600" />
                    <p className="mt-3 text-sm font-medium text-slate-300">No signed-in devices</p>
                    <p className="mt-1 text-xs text-slate-500">A browser or native client appears here while it remains signed in.</p>
                  </div>
                ) : devices.map((device) => {
                  const nativeDevice = device.clientId && device.clientId !== "web";
                  const DeviceIcon = nativeDevice || /ios|iphone|ipad|android/i.test(device.platform || "") ? Smartphone : Monitor;
                  return (
                    <div key={device.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-sm">
                      <div className="flex min-w-0 items-start gap-3">
                        <div className="grid size-8 shrink-0 place-items-center rounded-md bg-[#102940] text-cyan-200"><DeviceIcon className="h-4 w-4" /></div>
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <p className="truncate font-medium text-white">{device.name || "EmuHub device"}</p>
                            {device.current && <Badge className="border border-blue-300/20 bg-blue-400/10 text-blue-100 hover:bg-blue-400/10">Current</Badge>}
                            {device.revokedAt ? <Badge variant="secondary">Revoked</Badge> : <Badge className="border border-emerald-300/20 bg-emerald-400/10 text-emerald-100 hover:bg-emerald-400/10">Active</Badge>}
                          </div>
                          <p className="text-xs text-slate-400" title={`First sign-in ${dateTimeLabel(device.createdAt)}`}>
                            {device.platform || "Unknown platform"} · {nativeDevice ? device.clientId : "Web browser"}
                            <span className="ml-2 inline-flex items-center gap-1"><Clock3 className="size-3" />Last seen {dateTimeLabel(device.lastSeenAt)}</span>
                          </p>
                        </div>
                      </div>
                      {!device.current && !device.revokedAt && (
                        <Button type="button" size="sm" variant="outline" onClick={() => setPendingDeviceRevocation({ kind: "device", device })} className="shrink-0 border-white/12 text-slate-200 hover:bg-white/5">
                          Revoke session
                        </Button>
                      )}
                    </div>
                  );
                })}
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="preferences" className="mt-0">
            <form onSubmit={handlePreferencesSave} className="space-y-3">
              <Card className="portal-surface overflow-hidden border-white/10 bg-[#07101f] text-slate-100">
                <CardHeader className="border-b border-white/8 p-4">
                  <CardTitle className="text-base">Preferences</CardTitle>
                  <CardDescription className="text-slate-400">Account defaults apply when a system or game has no override.</CardDescription>
                </CardHeader>
                <CardContent className="grid gap-3 p-4 lg:grid-cols-2">


                  <section className="rounded-lg border border-cyan-400/20 bg-[#071423] p-3.5 lg:col-span-2" aria-labelledby="loader-artwork-heading">
                    <h3 id="loader-artwork-heading" className="portal-retro-heading text-white">Loading artwork</h3>
                    <p className="mt-1 text-xs text-slate-400">Choose the loading screen for this browser.</p>
                    <div className="mt-3 grid gap-2 sm:grid-cols-2 xl:grid-cols-4" role="group" aria-label="Web loading artwork">
                      {([
                        { id: "theme", label: "Retro Paradise", detail: "Signature wallpaper and game logo", image: "/retro-paradise-backdrop.webp" },
                        { id: "game", label: "Game artwork", detail: "Game backdrop with logo", image: "" },
                        { id: "game-clean", label: "Artwork only", detail: "Game backdrop without logo", image: "" },
                        { id: "system", label: "System wallpaper", detail: "Console scene without game logo", image: "/data/main/backgrounds/snes.png" },
                      ] as const).map((option) => (
                        <button
                          key={option.id}
                          type="button"
                          aria-pressed={loaderArtworkMode === option.id}
                          onClick={() => setLoaderArtworkMode(option.id)}
                          className={`overflow-hidden rounded-md border text-left transition ${loaderArtworkMode === option.id ? "border-cyan-300 bg-cyan-300/10" : "border-white/10 bg-black/20 hover:border-cyan-300/45"}`}
                        >
                          <span className="block h-16 bg-[#05071d] bg-cover bg-center" style={{ backgroundImage: option.image ? `linear-gradient(90deg, rgba(2,6,23,.1), rgba(2,6,23,.5)), url('${option.image}')` : "radial-gradient(circle at 72% 30%, #3a4d9b, transparent 38%), linear-gradient(135deg, #071423, #173053 55%, #8a3c49)" }} aria-hidden="true" />
                          <span className="block px-3 py-2.5">
                            <span className="block text-xs font-semibold text-white">{option.label}</span>
                            <span className="mt-0.5 block text-[11px] text-slate-400">{option.detail}</span>
                          </span>
                        </button>
                      ))}
                    </div>
                  </section>

                  <section className="rounded-lg border border-white/8 bg-slate-950/30 p-3.5" aria-labelledby="gameplay-preferences-heading">
                    <div className="flex items-center gap-2.5">
                      <div className="grid size-8 shrink-0 place-items-center rounded-md border border-blue-400/20 bg-blue-500/10 text-blue-200"><Gamepad2 className="h-4 w-4" /></div>
                      <div>
                        <h3 id="gameplay-preferences-heading" className="text-sm font-semibold text-white">Gameplay</h3>
                        <p className="text-xs text-slate-500">Controls and play assists</p>
                      </div>
                    </div>
                    <div className="mt-3 divide-y divide-white/8 border-t border-white/8">
                      <div className="space-y-2 py-3">
                        <Label className="flex items-center gap-2 text-slate-100"><Keyboard className="h-3.5 w-3.5 text-blue-300" />Keyboard mode</Label>
                        <Select value={preferences.keyboardMode} onValueChange={(value) => setPreferences((current) => ({ ...current, keyboardMode: value as PlayerPreferences["keyboardMode"] }))}>
                          <SelectTrigger aria-label="Keyboard mode" className="h-9 border-white/10 bg-slate-950/65"><SelectValue /></SelectTrigger>
                          <SelectContent><SelectItem value="raw">Real keyboard</SelectItem><SelectItem value="retropad">Gamepad-style keys</SelectItem></SelectContent>
                        </Select>
                        <p className="text-[11px] leading-4 text-slate-500">Raw keys suit computers; retropad maps keys to a virtual gamepad.</p>
                      </div>
                      <div className="space-y-2 py-3">
                        <Label className="text-slate-100">Controller profile</Label>
                        <Select value={preferences.controlsProfile} onValueChange={(value) => setPreferences((current) => ({ ...current, controlsProfile: value }))}>
                          <SelectTrigger aria-label="Controller profile" className="h-9 border-white/10 bg-slate-950/65"><SelectValue /></SelectTrigger>
                          <SelectContent><SelectItem value="automatic">Automatic</SelectItem><SelectItem value="8bitdo-standard">8BitDo standard</SelectItem><SelectItem value="modern-gamepad">Modern gamepad</SelectItem><SelectItem value="arcade-stick">Arcade stick</SelectItem><SelectItem value="keyboard-only">Keyboard only</SelectItem></SelectContent>
                        </Select>
                        <p className="text-[11px] leading-4 text-slate-500">8BitDo uses the browser standard layout in supported Bluetooth and USB modes; per-game remaps still take priority.</p>
                      </div>
                      <div className="flex items-center justify-between gap-4 py-3">
                        <div><Label className="text-slate-100">Cheats</Label><p className="mt-0.5 text-[11px] leading-4 text-slate-500">Allow configured cheats on compatible cores.</p></div>
                        <Switch checked={preferences.cheatsEnabled} onCheckedChange={(checked) => setPreferences((current) => ({ ...current, cheatsEnabled: checked }))} aria-label="Enable cheats" />
                      </div>
                      <div className="flex items-center justify-between gap-4 py-3">
                        <div><Label className="text-slate-100">Rewind</Label><p className="mt-0.5 text-[11px] leading-4 text-slate-500">Use rewind where the core supports it.</p></div>
                        <Switch checked={preferences.rewindEnabled} onCheckedChange={(checked) => setPreferences((current) => ({ ...current, rewindEnabled: checked }))} aria-label="Enable rewind" />
                      </div>
                      <div className="space-y-2 pt-3">
                        <div className="flex items-center justify-between"><Label className="flex items-center gap-2 text-slate-100"><Zap className="h-3.5 w-3.5 text-amber-300" />Fast-forward</Label><Badge className="border border-amber-300/20 bg-amber-400/10 text-[10px] text-amber-100 hover:bg-amber-400/10">{preferences.fastForwardRate.toFixed(1)}×</Badge></div>
                        <Slider min={1} max={10} step={0.5} value={[preferences.fastForwardRate]} onValueChange={([value]) => setPreferences((current) => ({ ...current, fastForwardRate: value }))} aria-label="Fast-forward rate" />
                        <p className="text-[11px] leading-4 text-slate-500">Actual speed still depends on the browser and core.</p>
                      </div>
                    </div>
                  </section>

                  <section className="rounded-lg border border-white/8 bg-slate-950/30 p-3.5" aria-labelledby="presentation-preferences-heading">
                    <div className="flex items-center gap-2.5">
                      <div className="grid size-8 shrink-0 place-items-center rounded-md border border-cyan-400/20 bg-cyan-500/10 text-cyan-200"><Monitor className="h-4 w-4" /></div>
                      <div>
                        <h3 id="presentation-preferences-heading" className="text-sm font-semibold text-white">Audio and video</h3>
                        <p className="text-xs text-slate-500">Default game presentation</p>
                      </div>
                    </div>
                    <div className="mt-3 divide-y divide-white/8 border-t border-white/8">
                      <div className="space-y-2 py-3">
                        <div className="flex items-center justify-between"><Label className="flex items-center gap-2 text-slate-100"><Volume2 className="h-3.5 w-3.5 text-cyan-300" />Volume</Label><Badge className="border border-cyan-300/20 bg-cyan-400/10 text-[10px] text-cyan-100 hover:bg-cyan-400/10">{Math.round(preferences.audioVolume * 100)}%</Badge></div>
                        <Slider min={0} max={1} step={0.05} value={[preferences.audioVolume]} onValueChange={([value]) => setPreferences((current) => ({ ...current, audioVolume: value }))} aria-label="Default volume" />
                      </div>
                      {webosTvClient ? (
                        <div className="space-y-2 py-3">
                          <Label className="flex items-center gap-2 text-slate-100"><Gauge className="h-3.5 w-3.5 text-cyan-300" />LG TV gameplay quality</Label>
                          <Select
                            value={webosGameplayQuality}
                            onValueChange={(value) => {
                              const next = setWebOsGameplayQuality(value as WebOsGameplayQuality);
                              setWebosGameplayQualityState(next);
                              toast.success("LG TV gameplay quality updated");
                            }}
                          >
                            <SelectTrigger aria-label="LG TV gameplay quality" className="h-9 border-white/10 bg-slate-950/65"><SelectValue /></SelectTrigger>
                            <SelectContent>
                              <SelectItem value="auto">Auto - highest playable</SelectItem>
                              <SelectItem value="quality">Quality - 1080p</SelectItem>
                              <SelectItem value="balanced">Balanced - 720p</SelectItem>
                              <SelectItem value="performance">Performance - 540p</SelectItem>
                            </SelectContent>
                          </Select>
                          <p className="text-[11px] leading-4 text-slate-500">Stored on this LG TV only. Menus remain 1080p; Auto lowers only heavier gameplay systems.</p>
                        </div>
                      ) : null}
                      <div className="space-y-2 py-3">
                        <Label className="text-slate-100">Aspect ratio</Label>
                        <Select value={preferences.aspectRatio} onValueChange={(value) => setPreferences((current) => ({ ...current, aspectRatio: value }))}>
                          <SelectTrigger className="h-9 border-white/10 bg-slate-950/65"><SelectValue /></SelectTrigger>
                          <SelectContent><SelectItem value="core">Core recommended</SelectItem><SelectItem value="4:3">4:3</SelectItem><SelectItem value="16:9">16:9</SelectItem><SelectItem value="pixel-perfect">Pixel perfect</SelectItem><SelectItem value="stretch">Fill screen</SelectItem></SelectContent>
                        </Select>
                        <p className="text-[11px] leading-4 text-slate-500">System and game display rules take priority.</p>
                      </div>
                      <div className="space-y-2 pt-3">
                        <div className="flex items-center justify-between gap-3"><Label className="text-slate-100">Gameplay shader</Label><Switch checked={preferences.shaderEnabled} onCheckedChange={(checked) => setPreferences((current) => ({ ...current, shaderEnabled: checked }))} aria-label="Enable gameplay shader" /></div>
                        <Select disabled={!preferences.shaderEnabled} value={preferences.shader} onValueChange={(value) => setPreferences((current) => ({ ...current, shader: value }))}>
                          <SelectTrigger className="h-9 border-white/10 bg-slate-950/65"><SelectValue /></SelectTrigger>
                          <SelectContent>
                            {(["CRT", "Scaling", "Handheld"] as const).map((group) => (
                              <SelectGroup key={group}>
                                <SelectLabel className="text-[10px] uppercase tracking-[0.14em] text-slate-500">{group}</SelectLabel>
                                {RUNTIME_SHADER_PREFERENCES.filter((shader) => shader.group === group).map((shader) => (
                                  <SelectItem key={shader.value} value={shader.value}>{shader.label}</SelectItem>
                                ))}
                              </SelectGroup>
                            ))}
                          </SelectContent>
                        </Select>
                        <p className="text-[11px] leading-4 text-slate-500">Initial real core shader where supported. Change or disable it any time in EmulatorJS Settings → Shaders; wheel effects stay in Themes.</p>
                      </div>
                    </div>
                  </section>
                  {webosTvClient ? <WebOsUpdatePanel /> : null}
                </CardContent>
              </Card>

              <div className="portal-surface sticky bottom-3 flex items-center justify-between gap-3 rounded-lg border border-blue-400/20 bg-[#07101f]/95 px-3.5 py-2.5 shadow-[0_14px_36px_rgba(0,0,0,0.4)] backdrop-blur-xl">
                <div className="flex min-w-0 items-center gap-2 text-xs text-slate-400"><Gauge className="h-3.5 w-3.5 shrink-0 text-blue-300" /><span>Saved to <strong className="font-medium text-slate-200">@{profile?.username}</strong></span></div>
                <Button type="submit" size="sm" disabled={savingPreferences || loading} className="portal-primary shrink-0 bg-blue-600 text-white hover:bg-blue-500">{savingPreferences ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" />Saving…</> : "Save preferences"}</Button>
              </div>
            </form>
          </TabsContent>

          <TabsContent value="favorites" className="mt-0">
            <Card className="portal-surface overflow-hidden border-white/10 bg-[#07101f] text-slate-100">
              <CardHeader className="border-b border-white/8 bg-[linear-gradient(115deg,rgba(6,182,212,0.10),transparent_58%)] p-4">
                <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-start">
                  <div>
                    <CardTitle className="text-base">Favorites</CardTitle>
                    <CardDescription className="mt-1 text-slate-400">Select a game to play or open the wheel.</CardDescription>
                  </div>
                  <Button size="sm" onClick={() => navigate("/favorites")} variant="outline" className="w-fit shrink-0 border-cyan-300/40 bg-[#123349] text-cyan-100 hover:bg-[#19506c]">
                    <Gamepad2 className="mr-2 h-4 w-4" />Open favorites wheel
                  </Button>
                </div>
              </CardHeader>
              <CardContent className="p-4">
                {favoritesLoading ? (
                  <div className="grid gap-2 sm:grid-cols-2" aria-label="Loading favorites">
                    {[0, 1, 2, 3].map((index) => <div key={index} className="h-[74px] animate-pulse rounded-lg border border-white/6 bg-white/[0.025]" />)}
                  </div>
                ) : favorites.length === 0 ? (
                  <div className="grid min-h-40 place-items-center rounded-xl border border-dashed border-cyan-400/15 bg-cyan-950/10 px-5 text-center">
                    <div>
                      <Star className="mx-auto h-6 w-6 text-cyan-300/70" />
                      <p className="mt-3 font-medium text-white">No favorites yet</p>
                      <p className="mt-1 text-sm text-slate-500">Add games from a system wheel and they will appear here on every signed-in client.</p>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-3">
                    <LibrarySearch label="Search favorites by game or system" value={favoriteSearch} change={setFavoriteSearch} count={shownFavorites.length} total={favorites.length} />
                    {!shownFavorites.length && <p className="py-4 text-center text-sm text-slate-400">No matching favorites</p>}
                    <div className="grid gap-1.5 sm:grid-cols-2 lg:grid-cols-3">
                      {shownFavorites.map((favorite) => {
                        const title = formatLaunchDisplayTitle(favorite.systemId, favorite.gameKey, { title: favorite.title });
                        const nativeOnWeb = getClientRuntimeProfile().family === "web" && isWebNativeOnlySystem(favorite.systemId);
                        return (
                          <button key={`${favorite.systemId}:${favorite.gameKey}`} type="button"
                            onClick={() => handleFavoriteLaunch(favorite)} title={title}
                            aria-label={`${nativeOnWeb ? "Native client required for" : "Play"} ${title}`}
                            className="group flex min-w-0 items-center gap-3 rounded-md border border-white/10 bg-[#0c192a] p-2 text-left hover:border-cyan-300/60 hover:bg-[#102a3e] focus-visible:ring-2 focus-visible:ring-cyan-300">
                            <span className="relative grid h-9 w-14 shrink-0 place-items-center rounded bg-[#040c18]">
                              <Star className="size-4 text-amber-300" />
                              {favorite.logoUrl && <img loading="lazy" decoding="async" src={favorite.logoUrl} alt="" className="absolute inset-0 size-full bg-[#040c18] object-contain p-0.5" onError={event => { event.currentTarget.hidden = true; }} />}
                            </span>
                            <span className="min-w-0 flex-1">
                              <span className="block truncate text-sm font-semibold text-slate-100">{title}</span>
                              <span className="block truncate text-[11px] font-medium uppercase tracking-wider text-cyan-200">{favorite.systemName || favorite.systemId}</span>
                            </span>
                            {nativeOnWeb ? <span className="text-xs text-amber-200">Native</span> : <Play className="mr-1 size-3.5 fill-current text-cyan-300 group-hover:text-white" />}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="saves" className="mt-0">
            <Card className="portal-surface overflow-hidden border-white/10 bg-[#07101f] text-slate-100">
              <CardHeader className="flex-row items-center justify-between gap-3 space-y-0 border-b border-white/10 bg-[#0c1d31] p-4">
                <div className="flex items-center gap-3">
                  <Cloud className="size-5 shrink-0 text-cyan-200" />
                  <div>
                    <CardTitle className="text-base">Cloud saves</CardTitle>
                    <CardDescription className="mt-0.5 text-xs text-slate-300">
                      {loading ? "Checking sync…" : saveInventory.globalEnabled === false
                        ? "Sync is off on this server. Your saves are still available to download."
                        : saveInventory.automaticSyncEnabled ? "Automatic sync enabled" : "Automatic sync off"}
                    </CardDescription>
                  </div>
                </div>
                <Switch
                  checked={saveInventory.userEnabled !== false && preferences.cloudSavesEnabled}
                  disabled={loading || saveInventory.globalEnabled === false || savingCloudSaves}
                  onCheckedChange={(enabled) => void handleCloudSavesToggle(enabled)}
                  aria-label="Enable cloud saves for this profile"
                />
              </CardHeader>
              <CardContent className="flex flex-col gap-3 p-4">
                <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-slate-300">
                  <span><strong className="text-white">{saves.length}</strong> current saves</span>
                  <span><strong className="text-white">{Math.max(0, saveSummary.versionCount - saves.length)}</strong> backups</span>
                  <span>Backup limit: {Math.max(0, (saveInventory.retentionPerGame ?? 3) - 1)} per game</span>
                  <span className="sm:ml-auto">{bytesLabel(saveSummary.totalBytes)} in current saves{saveInventory.quotaBytes ? <> · Quota: <strong className="text-white">{bytesLabel(saveInventory.quotaBytes)}</strong></> : null}</span>
                </div>

                {saveSummary.conflictCount > 0 && (
                  <Alert className="border-amber-300/20 bg-amber-950/10 p-3 text-amber-100">
                    <AlertTriangle className="h-4 w-4" />
                    <AlertTitle>{saveSummary.conflictCount} unresolved save {saveSummary.conflictCount === 1 ? "conflict" : "conflicts"}</AlertTitle>
                    <AlertDescription className="text-amber-100/75">Both copies are safe. Choose Review saves to compare them, or decide when you next play.</AlertDescription>
                  </Alert>
                )}

                {!saves.length ? (
                  <div className="rounded-lg border border-dashed border-white/12 px-6 py-7 text-center">
                    <HardDrive className="mx-auto h-7 w-7 text-slate-600" />
                    <p className="mt-3 text-sm font-medium text-slate-300">No synchronized saves yet</p>
                    <p className="mx-auto mt-1 max-w-lg text-xs leading-5 text-slate-500">A supported game creates its first revision after its save data changes. Unsupported systems remain download-only and are never presented as synchronized.</p>
                  </div>
                ) : (
                  <div className="space-y-3">
                    <LibrarySearch label="Search saves by game, system or core" value={saveSearch} change={setSaveSearch} count={shownSaves.length} total={saves.length} />
                    {!shownSaves.length && <p className="py-4 text-center text-sm text-slate-400">No matching saves</p>}
                    <div className="max-h-[38rem] divide-y divide-white/10 overflow-y-auto rounded-lg bg-[#060f1e]">
                      {shownSaves.map((entry) => {
                        const title = formatLaunchDisplayTitle(entry.systemId, entry.gameKey, { title: entry.title });
                        const versionCount = Math.max(1, Number(entry.versionCount || 1));
                        const older = saveVersions[entry.id]?.filter(version => version.id !== entry.id && !version.current);
                        const conflictCount = entry.conflictCount || 0;
                        return (
                          <article key={entry.id} className="px-3 py-2.5 hover:bg-white/[0.025]">
                            <div className="grid items-center gap-2 md:grid-cols-[minmax(0,1fr)_auto]">
                              <div className="min-w-0">
                                <div className="flex flex-wrap items-center gap-2">
                                  <h3 className="break-words text-sm font-semibold text-white">{title}</h3>
                                  {conflictCount > 0 && <Badge className="bg-amber-400/15 text-amber-200">{conflictCount} {conflictCount === 1 ? "conflict" : "conflicts"}</Badge>}
                                </div>
                                <details className="mt-0.5 text-xs text-slate-400">
                                  <summary className="cursor-pointer leading-5 hover:text-white">
                                    <span className="font-semibold uppercase text-cyan-200">{entry.systemId}</span> · {saveSource(entry.sourceClient)} · {entry.kind || "save"} · {bytesLabel(Number(entry.sizeBytes ?? entry.size ?? 0))} · {dateTimeLabel(entry.updatedAt || entry.modifiedAt || entry.createdAt)}
                                  </summary>
                                  <div className="break-all py-1 leading-5">
                                    {entry.coreId} · {entry.fileName} · <span>{entry.revision != null ? `Revision ${entry.revision}` : "Legacy save"}</span> · <span>{versionCount} {versionCount === 1 ? "version" : "versions"}</span>
                                    {entry.sha256 && <p className="font-mono">SHA-256 {entry.sha256}</p>}
                                  </div>
                                </details>
                              </div>
                              <div className="flex flex-wrap items-center gap-1">
                                {entry.revision != null && versionCount > 1 && (
                                  <Button type="button" size="sm" variant="ghost" onClick={() => void handleLoadSaveVersions(entry)}
                                    aria-expanded={Boolean(older)} disabled={loadingSaveVersions !== null} className="gap-1.5 px-2 text-xs text-cyan-200 hover:bg-cyan-400/10 hover:text-cyan-100">
                                    {loadingSaveVersions === entry.id ? <Loader2 className="size-4 animate-spin" /> : <History className="size-4" />}
                                    {older ? "Hide history" : conflictCount ? "Review saves" : `History (${versionCount - 1})`}
                                  </Button>
                                )}
                                <Button size="sm" variant="outline" onClick={() => handleSaveDownload(entry)} className="gap-1.5 border-white/10 bg-[#15243a] px-2 text-xs text-white hover:bg-[#213552] hover:text-white"><Download className="size-4" />Download current</Button>
                                <Button size="sm" variant="ghost" aria-label={`Delete ${title}`} title="Delete save" onClick={() => setPendingSaveDeletion(entry)} className="px-2 text-rose-300 hover:bg-rose-500/10 hover:text-rose-100"><Trash2 className="size-4" /></Button>
                              </div>
                            </div>
                            {older && (
                              <section aria-label={`Backups for ${title}`} className="mt-2 border-l-2 border-cyan-400/60 bg-[#0d1a2c] px-3">
                                <p className="py-2 text-xs font-semibold text-cyan-100">{older.length ? "Previous saves" : "No previous saves"}</p>
                                {older.map(version => (
                                  <div key={version.id} className="flex flex-wrap items-center justify-between gap-2 border-t border-white/10 py-1.5 text-xs text-slate-300">
                                    <span><strong className="text-white">Revision {version.revision}</strong> · {saveSource(version.sourceClient)} · {dateTimeLabel(version.createdAt || version.updatedAt)} · {bytesLabel(Number(version.sizeBytes ?? version.size ?? 0))}</span>
                                    <div className="flex gap-2">
                                      <Button size="sm" variant="ghost" onClick={() => handleSaveDownload(version)} className="h-8 gap-1.5 px-2 text-xs text-slate-200 hover:bg-white/10 hover:text-white"><Download className="size-3.5" />Download</Button>
                                      <Button size="sm" variant="outline" disabled={!saveInventory.automaticSyncEnabled || Boolean(restoringSaveVersion)}
                                        onClick={() => version.status === "conflict" ? setChoice({ current: entry, conflict: version }) : setPendingRestore({ entry, version })}
                                        className="h-8 gap-1.5 border-amber-300/20 bg-[#222235] px-2 text-xs text-amber-100 hover:bg-amber-400/10 hover:text-amber-100">
                                        {restoringSaveVersion === version.id ? <Loader2 className="size-3.5 animate-spin" /> : <RotateCcw className="size-3.5" />}
                                        {version.status === "conflict" ? "Compare saves" : "Restore"}
                                      </Button>
                                    </div>
                                  </div>
                                ))}
                              </section>
                            )}
                          </article>
                        );
                      })}
                    </div>
                  </div>
                )}
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="achievements" className="mt-0 space-y-3">
            <Card className="portal-surface overflow-hidden border-white/10 bg-[#07101f] text-slate-100">
              <CardHeader className="border-b border-white/8 bg-[linear-gradient(115deg,rgba(245,158,11,0.11),transparent_58%)] p-4">
                <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
                  <div className="flex items-start gap-3">
                    <Trophy className="mt-0.5 h-5 w-5 text-amber-300" />
                    <div><CardTitle className="text-base">RetroAchievements</CardTitle><CardDescription className="mt-0.5 text-slate-400">See what you've earned and what you can unlock next.</CardDescription></div>
                  </div>
                  {raStatus.linked && (
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge className="w-fit border border-amber-300/20 bg-amber-400/10 text-amber-100 hover:bg-amber-400/10">@{raStatus.username}</Badge>
                      <div role="group" aria-label="Achievement mode" className="inline-flex rounded-md border border-white/10 bg-slate-950/55 p-0.5">
                        {(["softcore", "hardcore"] as const).map((mode) => {
                          const selected = preferences.achievementMode === mode;
                          return (
                            <button
                              key={mode}
                              type="button"
                              aria-pressed={selected}
                              disabled={savingAchievementMode}
                              onClick={() => void handleAchievementModeChange(mode)}
                              className={`rounded px-2.5 py-1 text-[11px] font-medium transition-colors disabled:opacity-50 ${selected ? "bg-amber-400 text-slate-950" : "text-slate-400 hover:bg-white/5 hover:text-slate-100"}`}
                            >
                              {mode === "hardcore" ? "Hardcore" : "Casual"}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              </CardHeader>
              <CardContent className="space-y-4 p-4">
                {!loading && raStatus.linked && (
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h3 className="text-sm font-semibold">Achievement popups</h3>
                      <p className="text-xs text-slate-400">Server default: {raStatus.popupDefault ?? "detailed"}. Off hides popups, not progress.</p>
                    </div>
                    <AchievementPopups player value={preferences.popupStyle} disabled={savingPopupStyle} onChange={handlePopupChange} />
                  </div>
                )}
                {!loading && raStatus.linked && (
                  <div className="flex items-center gap-2 rounded-md border border-white/8 bg-slate-950/35 px-3 py-2 text-xs text-slate-400">
                    <ShieldCheck className={`h-4 w-4 shrink-0 ${preferences.achievementMode === "hardcore" ? "text-amber-300" : "text-cyan-300"}`} />
                    {preferences.achievementMode === "hardcore"
                      ? "Hardcore disables cheats, save-state loading, rewind, slow motion, and frame advance for new launches."
                      : "Casual keeps emulator assists available for new launches."}
                  </div>
                )}
                {loading ? (
                  <div className="flex items-center justify-center gap-3 rounded-xl border border-white/8 py-10 text-sm text-slate-400"><Loader2 className="h-4 w-4 animate-spin text-amber-300" />Loading account connection…</div>
                ) : !raStatus.linked ? (
                  <div className="rounded-xl border border-dashed border-amber-300/20 bg-amber-950/5 px-6 py-8 text-center">
                    <Trophy className="mx-auto h-8 w-8 text-amber-300/60" />
                    <p className="mt-3 font-medium text-white">Connect RetroAchievements to fill the cabinet</p>
                    <p className="mx-auto mt-1 max-w-lg text-xs leading-5 text-slate-500">EmuHub will show unlocked trophies, game completion, and every remaining target reported by RetroAchievements.</p>
                    <Button type="button" size="sm" onClick={() => handleTabChange("connections")} className="mt-4 bg-amber-500 text-slate-950 hover:bg-amber-400">Connect account</Button>
                  </div>
                ) : loadingRaProgress && !raProgress ? (
                  <div className="flex items-center justify-center gap-3 rounded-xl border border-white/8 py-10 text-sm text-slate-400"><Loader2 className="h-4 w-4 animate-spin text-amber-300" />Loading achievement cabinet…</div>
                ) : raProgressError ? (
                  <Alert className="border-amber-300/20 bg-amber-950/10 text-amber-100"><AlertTriangle className="h-4 w-4" /><AlertTitle>Achievement cabinet unavailable</AlertTitle><AlertDescription className="text-amber-100/70">{raProgressError}</AlertDescription></Alert>
                ) : raProgress ? (
                  <>
                    <div className="grid gap-3 sm:grid-cols-3">
                      <div className="rounded-lg border border-amber-300/15 bg-amber-400/[0.05] p-3"><p className="text-[11px] uppercase tracking-[0.14em] text-amber-100/55">Unlocked</p><p className="mt-1 text-2xl font-semibold text-white">{achievementSummary.unlocked}<span className="ml-1 text-sm font-normal text-slate-500">/ {achievementSummary.available}</span></p></div>
                      <div className="rounded-lg border border-white/8 bg-slate-950/35 p-3"><p className="text-[11px] uppercase tracking-[0.14em] text-slate-500">Completed games</p><p className="mt-1 text-2xl font-semibold text-white">{achievementSummary.completed}</p></div>
                      <div className="grid grid-cols-2 gap-3 rounded-lg border border-white/8 bg-slate-950/35 p-3">
                        <div><p className="text-[11px] uppercase tracking-[0.14em] text-slate-500">Softcore points</p><p className="mt-1 text-2xl font-semibold text-white">{(raProgress.softcorePoints ?? 0).toLocaleString()}</p></div>
                        <div><p className="text-[11px] uppercase tracking-[0.14em] text-slate-500">Hardcore points</p><p className="mt-1 text-2xl font-semibold text-white">{raProgress.points.toLocaleString()}</p></div>
                      </div>
                    </div>

                    {raStatus.supportMatrix && (
                      <details className="group overflow-hidden rounded-xl border border-white/8 bg-slate-950/30">
                        <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-4 py-3 text-sm font-medium text-slate-200 marker:hidden">
                          <span>Supported systems</span>
                          <span className="text-xs text-slate-500">{raStatus.supportMatrix.summary.ready} ready</span>
                        </summary>
                        <div className="max-h-80 overflow-y-auto border-t border-white/8 px-3 py-2">
                          <p className="px-1 pb-2 text-[11px] leading-4 text-slate-500">Browse any achievement set below. Earning is available only on systems marked Ready.</p>
                          {raStatus.supportMatrix.systems.map((system) => (
                            <div key={system.systemId} className="flex items-start justify-between gap-4 border-b border-white/5 px-1 py-2.5 last:border-0">
                              <div className="min-w-0">
                                <p className="truncate text-xs font-medium text-slate-200">{system.name}</p>
                                <p className="mt-0.5 truncate text-[11px] text-slate-500">{system.coreName}{system.note ? ` · ${system.note}` : ''}</p>
                              </div>
                              <Badge
                                variant="outline"
                                className={system.runtimeReady
                                  ? "shrink-0 border-emerald-400/25 bg-emerald-400/10 text-emerald-200"
                                  : system.artifactReady
                                    ? "shrink-0 border-sky-300/20 bg-sky-400/10 text-sky-200"
                                    : "shrink-0 border-white/10 text-slate-400"}
                              >
                                {retroAchievementsSupportLabel(system)}
                              </Badge>
                            </div>
                          ))}
                        </div>
                      </details>
                    )}

                    <section className="overflow-hidden rounded-xl border border-amber-300/15 bg-[linear-gradient(120deg,rgba(245,158,11,0.07),rgba(2,6,23,0.28)_58%)]">
                      <div className="border-b border-white/8 p-3.5">
                        <div className="flex items-start gap-3">
                          <Search className="mt-0.5 h-4 w-4 shrink-0 text-amber-300" />
                          <div><h3 className="text-sm font-semibold text-white">Explore achievement sets</h3><p className="mt-0.5 text-xs text-slate-400">Find games with achievements, including ones you haven't played.</p></div>
                        </div>
                        <form onSubmit={handleSearchAchievementCatalog} className="mt-3 grid gap-2 sm:grid-cols-[minmax(12rem,0.72fr)_minmax(14rem,1.28fr)_auto]">
                          <div>
                            <Label htmlFor="ra-catalog-system" className="sr-only">Achievement system</Label>
                            <Select value={raCatalogConsoleId} onValueChange={setRaCatalogConsoleId} disabled={raCatalogSystems.length === 0}>
                              <SelectTrigger id="ra-catalog-system" className="h-9 border-white/10 bg-slate-950/55 text-slate-200"><SelectValue placeholder="Choose a system" /></SelectTrigger>
                              <SelectContent>
                                <SelectGroup>
                                  <SelectLabel>RetroAchievements systems</SelectLabel>
                                  {raCatalogSystems.map((system) => <SelectItem key={system.id} value={String(system.id)}>{system.name}</SelectItem>)}
                                </SelectGroup>
                              </SelectContent>
                            </Select>
                          </div>
                          <div>
                            <Label htmlFor="ra-catalog-query" className="sr-only">Search achievement sets</Label>
                            <Input id="ra-catalog-query" value={raCatalogQuery} onChange={(event) => setRaCatalogQuery(event.target.value)} placeholder="Search games with achievements…" maxLength={80} className="h-9 border-white/10 bg-slate-950/55" />
                          </div>
                          <Button type="submit" size="sm" disabled={loadingRaCatalog || raCatalogSystems.length === 0} className="h-9 bg-amber-500 px-4 text-slate-950 hover:bg-amber-400">
                            {loadingRaCatalog ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Search className="mr-2 h-4 w-4" />}Search
                          </Button>
                        </form>
                        {raCatalogError && <p role="alert" className="mt-2 text-xs text-rose-300">{raCatalogError}</p>}
                      </div>
                      {raCatalogSearchLabel && (
                        <div className="p-3.5">
                          <div className="mb-2 flex items-center justify-between gap-3"><p className="truncate text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-500">{raCatalogSearchLabel}</p><Badge variant="outline" className="shrink-0 border-white/10 text-slate-400">{raCatalogResults.length} found</Badge></div>
                          {raCatalogResults.length === 0 ? (
                            <div className="rounded-lg border border-dashed border-white/10 px-4 py-5 text-center text-xs text-slate-500">No achievement sets matched this search.</div>
                          ) : (
                            <div className="grid max-h-[28rem] gap-2 overflow-y-auto pr-1">
                              {raCatalogResults.map((game) => {
                                const details = raGameDetails[game.gameId];
                                const progress = achievementProgressByGameId.get(game.gameId);
                                return (
                                  <div key={game.gameId} className="rounded-lg border border-white/8 bg-slate-950/40 p-3 [contain-intrinsic-size:auto_74px] [content-visibility:auto]">
                                    <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
                                      <div className="flex min-w-0 items-center gap-3">
                                        <RetroAchievementsArtwork src={game.imageIcon} alt={`${game.title} artwork`} imageClassName="h-10 w-10 shrink-0 rounded-md object-cover" fallbackClassName="h-7 w-7 shrink-0 text-slate-600" />
                                        <div className="min-w-0"><p className="truncate text-sm font-medium text-white">{game.title}</p><p className="truncate text-xs text-slate-500">{game.consoleName} · {game.achievementsTotal} targets · {game.pointsTotal} points</p><p className={`mt-0.5 text-[10px] font-medium uppercase tracking-[0.12em] ${progress ? "text-emerald-300/75" : "text-cyan-300/65"}`}>{progress ? `${progress.achievementsAwarded}/${progress.achievementsTotal} unlocked` : "No recorded progress"}</p></div>
                                      </div>
                                      <Button type="button" size="sm" variant="outline" disabled={loadingRaGame === game.gameId} onClick={() => void handleLoadAchievementGame(game.gameId)} className="shrink-0 border-amber-300/15 text-amber-100 hover:bg-amber-500/10">
                                        {loadingRaGame === game.gameId ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Trophy className="mr-2 h-4 w-4" />}{details ? "Hide targets" : "View targets"}
                                      </Button>
                                    </div>
                                    {details && (
                                      <div className="mt-3 grid gap-2 border-t border-white/8 pt-3 md:grid-cols-2">
                                        {details.achievements.map((achievement) => (
                                          <div key={achievement.id} className={`flex gap-2.5 rounded-md border p-2.5 ${achievement.unlocked ? "border-emerald-300/15 bg-emerald-400/[0.035]" : "border-white/8 bg-black/20"}`}>
                                            <RetroAchievementsArtwork src={achievement.badgeUrl} alt={`${achievement.title} badge`} imageClassName={`h-9 w-9 shrink-0 rounded object-cover ${achievement.unlocked ? "" : "grayscale opacity-45"}`} fallbackClassName={`h-6 w-6 shrink-0 ${achievement.unlocked ? "text-emerald-300" : "text-slate-600"}`} />
                                            <div className="min-w-0"><div className="flex items-center gap-2"><p className="truncate text-xs font-medium text-slate-100">{achievement.title}</p><span className="shrink-0 text-[10px] text-amber-200">{achievement.points} pts</span></div><p className="mt-0.5 line-clamp-2 text-[11px] leading-4 text-slate-500">{achievement.description || "No provider description."}</p></div>
                                          </div>
                                        ))}
                                      </div>
                                    )}
                                  </div>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      )}
                    </section>

                    {raProgress.recent.length > 0 && (
                      <section>
                        <h3 className="mb-2 text-xs font-semibold uppercase tracking-[0.16em] text-slate-500">Recent unlocks</h3>
                        <div className="grid gap-2 sm:grid-cols-2">
                          {raProgress.recent.slice(0, 6).map((achievement) => (
                            <div key={`${achievement.gameId}-${achievement.achievementId}-${achievement.awardedAt}`} className="flex gap-3 rounded-lg border border-amber-300/12 bg-amber-400/[0.035] p-3">
                              <RetroAchievementsArtwork src={achievement.badgeUrl} alt={`${achievement.title} badge`} imageClassName="h-11 w-11 shrink-0 rounded-md object-cover" fallbackClassName="h-8 w-8 shrink-0 text-amber-300" />
                              <div className="min-w-0"><p className="truncate text-sm font-medium text-white">{achievement.title}</p><p className="truncate text-xs text-slate-500">{achievement.gameTitle} · {achievement.points} points</p><p className="mt-1 text-[11px] text-slate-600">{dateTimeLabel(achievement.awardedAt)}</p></div>
                            </div>
                          ))}
                        </div>
                      </section>
                    )}

                    <section>
                      <h3 className="mb-2 text-xs font-semibold uppercase tracking-[0.16em] text-slate-500">Games and targets</h3>
                      {raProgress.games.length === 0 ? (
                        <div className="rounded-lg border border-dashed border-white/12 px-6 py-7 text-center text-sm text-slate-500">No provider game progress is recorded for this account yet.</div>
                      ) : (
                        <div className="grid max-h-[44rem] gap-2 overflow-y-auto pr-1">
                          {raProgress.games.map((game) => {
                            const details = raGameDetails[game.gameId];
                            const percentage = game.achievementsTotal > 0 ? Math.round((game.achievementsAwarded / game.achievementsTotal) * 100) : 0;
                            return (
                              <div key={game.gameId} className="rounded-lg border border-white/8 bg-slate-950/35 p-3 [contain-intrinsic-size:auto_80px] [content-visibility:auto]">
                                <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
                                  <div className="flex min-w-0 items-center gap-3">
                                    <RetroAchievementsArtwork src={game.imageIcon} alt={`${game.title} artwork`} imageClassName="h-10 w-10 shrink-0 rounded-md object-cover" fallbackClassName="h-7 w-7 shrink-0 text-slate-600" />
                                    <div className="min-w-0"><p className="truncate text-sm font-medium text-white">{game.title}</p><p className="truncate text-xs text-slate-500">{game.consoleName} · {game.achievementsAwarded}/{game.achievementsTotal} unlocked · {percentage}%</p></div>
                                  </div>
                                  <Button type="button" size="sm" variant="outline" disabled={loadingRaGame === game.gameId} onClick={() => void handleLoadAchievementGame(game.gameId)} className="shrink-0 border-amber-300/15 text-amber-100 hover:bg-amber-500/10">
                                    {loadingRaGame === game.gameId ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Trophy className="mr-2 h-4 w-4" />}{details ? "Hide targets" : "View targets"}
                                  </Button>
                                </div>
                                {details && (
                                  <div className="mt-3 grid gap-2 border-t border-white/8 pt-3 md:grid-cols-2">
                                    {details.achievements.map((achievement) => (
                                      <div key={achievement.id} className={`flex gap-2.5 rounded-md border p-2.5 ${achievement.unlocked ? "border-emerald-300/15 bg-emerald-400/[0.035]" : "border-white/8 bg-black/20"}`}>
                                        <RetroAchievementsArtwork src={achievement.badgeUrl} alt={`${achievement.title} badge`} imageClassName={`h-9 w-9 shrink-0 rounded object-cover ${achievement.unlocked ? "" : "grayscale opacity-45"}`} fallbackClassName={`h-6 w-6 shrink-0 ${achievement.unlocked ? "text-emerald-300" : "text-slate-600"}`} />
                                        <div className="min-w-0"><div className="flex items-center gap-2"><p className="truncate text-xs font-medium text-slate-100">{achievement.title}</p><span className="shrink-0 text-[10px] text-amber-200">{achievement.points} pts</span></div><p className="mt-0.5 line-clamp-2 text-[11px] leading-4 text-slate-500">{achievement.description || "No provider description."}</p></div>
                                      </div>
                                    ))}
                                  </div>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </section>
                  </>
                ) : null}
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="connections" className="mt-0">
            <Card className="portal-surface overflow-hidden border-white/10 bg-[#07101f] text-slate-100">
              <CardHeader className="border-b border-white/8 bg-[linear-gradient(115deg,rgba(139,92,246,0.08),transparent_58%)] p-4">
                <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-start">
                  <div className="flex items-start gap-3">
                    <div className="grid size-8 shrink-0 place-items-center rounded-md border border-violet-300/20 bg-violet-400/10 text-violet-100"><Link2 className="h-4 w-4" /></div>
                    <div><CardTitle className="text-base">RetroAchievements</CardTitle><CardDescription className="mt-0.5 max-w-2xl text-slate-400">Link your account to track achievements as you play.</CardDescription></div>
                  </div>
                  <Badge className="w-fit border border-violet-300/20 bg-violet-400/10 text-[10px] text-violet-100 hover:bg-violet-400/10">{preferences.achievementMode === "hardcore" ? "Hardcore mode" : "Casual mode"}</Badge>
                </div>
              </CardHeader>
              <CardContent className="p-4">
                {loading ? (
                  <div className="flex items-center justify-center gap-3 rounded-xl border border-white/8 py-10 text-sm text-slate-400"><Loader2 className="h-4 w-4 animate-spin text-violet-300" />Loading account connection…</div>
                ) : raStatus.linked ? (
                  <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-center">
                    <div className="rounded-lg border border-emerald-300/20 bg-[linear-gradient(135deg,rgba(16,185,129,0.10),rgba(15,23,42,0.28))] p-4">
                      <div className="flex flex-wrap items-center gap-2">
                        <CheckCircle2 className="h-5 w-5 text-emerald-300" />
                        <p className="font-semibold text-emerald-50">Connected as {raStatus.username}</p>
                        <Badge variant="outline" className="border-emerald-300/20 text-emerald-100">Token encrypted</Badge>
                      </div>
                      <p className="mt-2 text-sm text-slate-400">
                        {raStatus.runtimeAvailable
                          ? `${readyRetroAchievementsSystems(raStatus.supportMatrix).length || "Qualified"} achievement ${readyRetroAchievementsSystems(raStatus.supportMatrix).length === 1 ? "system is" : "systems are"} ready and will preflight automatically before supported launches.`
                          : raStatus.runtimeCoreReady
                            ? "Your account is ready. The administrator has not enabled achievement play yet."
                            : "Your account is linked. A qualified achievement core still needs to be installed by the administrator."}
                      </p>
                      {raStatus.linkedAt && <p className="mt-2 text-xs text-slate-500">Linked {dateTimeLabel(raStatus.linkedAt)}</p>}
                    </div>
                    <Button type="button" variant="outline" onClick={() => setConfirmRetroAchievementsUnlink(true)} className="border-white/12 text-slate-200 hover:bg-white/5">Disconnect account</Button>
                  </div>
                ) : raStatus.secureTransport ? (
                  <div className="grid gap-3 lg:grid-cols-[minmax(0,1.15fr)_minmax(17rem,0.85fr)]">
                    <form onSubmit={handleRetroAchievementsLink} className="space-y-3 rounded-lg border border-white/8 bg-slate-950/35 p-4">
                      <div><h3 className="font-semibold text-white">Secure account connection</h3><p className="mt-1 text-xs leading-5 text-slate-500">Use your RetroAchievements website credentials. The password is never written to EmuHub storage, logs, browser storage, or the player configuration.</p></div>
                      <div className="space-y-2"><Label htmlFor="ra-username" className="text-slate-200">Username</Label><Input id="ra-username" name="username" autoComplete="username" value={raUsername} onChange={(event) => setRaUsername(event.target.value)} maxLength={30} disabled={linkingRetroAchievements} className="border-white/10 bg-slate-950/55" /></div>
                      <div className="space-y-2"><Label htmlFor="ra-password" className="text-slate-200">Password</Label><Input id="ra-password" name="password" type="password" autoComplete="current-password" value={raPassword} onChange={(event) => setRaPassword(event.target.value)} disabled={linkingRetroAchievements} className="border-white/10 bg-slate-950/55" /></div>
                      <Button type="submit" disabled={linkingRetroAchievements} className="w-full sm:w-auto">
                        {linkingRetroAchievements ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" />Connecting securely…</> : <><Link2 className="mr-2 h-4 w-4" />Connect RetroAchievements</>}
                      </Button>
                    </form>
                    <div className="space-y-3">
                      <div className="rounded-lg border border-white/8 bg-slate-950/35 p-3"><div className="flex items-center gap-2 text-sm font-medium text-slate-200"><ShieldCheck className="h-4 w-4 text-cyan-300" />Protected exchange</div><p className="mt-1.5 text-xs leading-5 text-slate-500">HTTPS is verified, attempts are throttled, and the provider token is encrypted at rest.</p></div>
                      <div className="rounded-lg border border-white/8 bg-slate-950/35 p-3"><div className="flex items-center gap-2 text-sm font-medium text-slate-200"><Gamepad2 className="h-4 w-4 text-violet-300" />Runtime status</div><p className="mt-1.5 text-xs leading-5 text-slate-500">{raStatus.runtimeAvailable ? `${readyRetroAchievementsSystems(raStatus.supportMatrix).length || "Qualified"} achievement ${readyRetroAchievementsSystems(raStatus.supportMatrix).length === 1 ? "system" : "systems"} ready.` : raStatus.runtimeCoreReady ? "Qualified core validated; administrator enablement pending." : "No qualified achievement core is installed yet."}</p></div>
                    </div>
                  </div>
                ) : (
                  <Alert className="border-amber-300/20 bg-amber-950/10 text-amber-100">
                    <ShieldCheck className="h-4 w-4" />
                    <AlertTitle>HTTPS required before linking</AlertTitle>
                    <AlertDescription className="text-amber-100/75">Open this EmuHub profile through its HTTPS address or configured reverse-proxy URL. The credential form stays disabled on plain HTTP so your RetroAchievements password cannot cross the network unencrypted.</AlertDescription>
                  </Alert>
                )}
              </CardContent>
            </Card>
          </TabsContent>
        </Tabs>
      </div>

      <AlertDialog open={Boolean(pendingDeviceRevocation)} onOpenChange={(open) => { if (!open && !revokingDevice) setPendingDeviceRevocation(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {pendingDeviceRevocation?.kind === "others" ? "Sign out every other device?" : `Revoke ${pendingDeviceRevocation?.device.name || "this device"}?`}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {pendingDeviceRevocation?.kind === "others"
                ? `This ends ${activeOtherDevices.length} active ${activeOtherDevices.length === 1 ? "session" : "sessions"}. This browser stays signed in.`
                : "This device will need the username and password before it can access private EmuHub data again."}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={revokingDevice}>Keep sessions</AlertDialogCancel>
            <AlertDialogAction
              disabled={revokingDevice}
              onClick={(event) => { event.preventDefault(); void handleDeviceRevocation(); }}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              {revokingDevice ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" />Signing out…</> : "Sign out"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {choice && <SaveChoice {...choice} answer={decision => void decideSave(decision)} />}
      <AlertDialog open={Boolean(pendingRestore)} onOpenChange={open => { if (!open) setPendingRestore(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Restore revision {pendingRestore?.version.revision}?</AlertDialogTitle>
            <AlertDialogDescription>
              This replaces the current save for {pendingRestore?.entry.title || pendingRestore?.entry.gameKey}. Close the game on all devices first to avoid syncing over this change.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep current save</AlertDialogCancel>
            <AlertDialogAction onClick={() => { if (pendingRestore) void handleRestoreSaveVersion(pendingRestore.entry, pendingRestore.version); }}>Restore backup</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={Boolean(pendingSaveDeletion)} onOpenChange={(open) => { if (!open && !deletingSave) setPendingSaveDeletion(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete {pendingSaveDeletion?.title || pendingSaveDeletion?.gameKey || "this save"}?</AlertDialogTitle>
            <AlertDialogDescription>
              {Number.isFinite(Number(pendingSaveDeletion?.revision))
                ? `This permanently deletes the current cloud save plus all ${Math.max(1, Number(pendingSaveDeletion?.versionCount || 1))} retained revisions and conflicts for this game.`
                : "This permanently deletes this legacy cloud-save file."}
              {" "}Download the current copy first if you may need it later. This cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deletingSave}>Keep save</AlertDialogCancel>
            <AlertDialogAction
              disabled={deletingSave}
              onClick={(event) => { event.preventDefault(); void handleSaveDelete(); }}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              {deletingSave ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" />Deleting…</> : "Delete permanently"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={confirmRetroAchievementsUnlink} onOpenChange={(open) => { if (!unlinkingRetroAchievements) setConfirmRetroAchievementsUnlink(open); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Disconnect RetroAchievements?</AlertDialogTitle>
            <AlertDialogDescription>
              EmuHub will delete the encrypted provider token and revoke every active achievement launch ticket for this profile. Your RetroAchievements account and unlock history are not deleted.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={unlinkingRetroAchievements}>Keep connected</AlertDialogCancel>
            <AlertDialogAction
              disabled={unlinkingRetroAchievements}
              onClick={(event) => { event.preventDefault(); void handleRetroAchievementsUnlink(); }}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              {unlinkingRetroAchievements ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" />Disconnecting…</> : "Disconnect"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </AccountPageShell>
  );
}
