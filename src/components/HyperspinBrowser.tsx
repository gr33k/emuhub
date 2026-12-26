import { useState, useCallback, useEffect, useMemo, useRef } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from '@/components/ui/dialog';
import { Badge } from '@/components/ui/badge';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Breadcrumb, BreadcrumbList, BreadcrumbItem, BreadcrumbLink, BreadcrumbPage, BreadcrumbSeparator } from '@/components/ui/breadcrumb';
import { Checkbox } from '@/components/ui/checkbox';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Progress } from '@/components/ui/progress';
import {
  ExternalLink, Download, ChevronLeft, ChevronRight, LoaderCircle,
  Star, FolderOpen, Palette, Package, CheckCircle2, Timer, XCircle,
  Film, FileImage, ZoomIn, RefreshCw, AlertTriangle
} from 'lucide-react';
import { toast } from '@/hooks/use-toast';
import { SYSTEMS } from '@/config/systems';

const API_BASE = import.meta.env.VITE_API_BASE || '';

interface HyperspinTheme {
  id: string;
  slug: string;
  name: string;
  author: string;
  thumbnail: string | null;
  fileUrl: string;
  downloadUrl: string;
  downloads: number;
  rating: number;
}

interface ThemeDetail {
  title: string;
  description: string;
  screenshots: string[];
  tags: string[];
  version: string;
  author: string;
  fileSize: string;
  changelog: string;
}

interface ExtractionReport {
  systems: string[];
  unmappedSystems: string[];
  assets: { backgrounds: number; logos: number; videos: number; corners: number };
  perSystem?: Record<string, { backgrounds: number; logos: number; videos: number; corners: number }>;
  totalInstalled: number;
  error?: string;
}

interface DownloadableFile {
  id: string;
  name: string;
  url: string;
  size: string;
  directBinary?: boolean;
  sourceUrl?: string;
}

interface Pagination {
  currentPage: number;
  totalPages: number;
  totalFiles: number;
}

interface Subcategory {
  url: string;
  id: string;
  slug: string;
  label: string;
  count?: number;
}

interface BreadcrumbEntry {
  label: string;
  categoryId?: string;
  subcatUrl?: string;
}

interface ManifestFile {
  id: string;
  name: string;
  relPath: string;
  type: 'image' | 'video';
  size: number;
  sizeLabel: string;
  thumbnail: string | null;
  previewUrl?: string | null;
  suggestedSystem: string;
  suggestedType: string;
  groupKey: string;
}

interface PreviewGroup {
  key: string;
  label: string;
  kind: string;
  dirPath?: string;
  manifest: ManifestFile[];
  unsupportedSamples: string[];
  error?: string;
}

interface GalleryMapping {
  relPath: string;
  system: string;
  assetType: string;
  selected: boolean;
  groupKey: string;
}

interface ThemeAuditCategory {
  id: string;
  label: string;
  browseOk: boolean;
  sourceUrl: string;
  items: number;
  subcategories: number;
  warning?: string;
  sampleImports?: Array<{
    theme: string;
    fileUrl: string;
    ok: boolean;
    files: number;
    countdown: number;
    warning?: string;
  }>;
}

interface ThemeAuditResult {
  ranAt: string;
  authenticated: boolean;
  summary: {
    totalCategories: number;
    browseFailures: number;
    importWarnings: number;
    importChecks: number;
  };
  categories: ThemeAuditCategory[];
}

const CATEGORIES = [
  { id: 'main-menu', label: 'Main Menu Themes', icon: '🏠' },
  { id: 'main-menu-wheels', label: 'Main Menu Wheels', icon: '🎡' },
  { id: 'unified', label: 'Unified Themes', icon: '🌐' },
  { id: 'universal', label: 'Universal Themes', icon: '🎨' },
  { id: 'console', label: 'Console Systems', icon: '🎮' },
  { id: 'arcade', label: 'Arcade Systems', icon: '🕹️' },
  { id: 'handheld', label: 'Handheld Systems', icon: '📱' },
  { id: 'computer', label: 'Computer Systems', icon: '💻' },
];

const ASSET_TYPES = [
  { value: 'background', label: 'Background / Wallpaper' },
  { value: 'logo', label: 'Wheel Logo' },
  { value: 'video', label: 'Video' },
];

// Build sorted system list from SYSTEMS registry
const ALL_SYSTEMS = Object.values(SYSTEMS)
  .map(s => ({ value: s.id, label: s.name }))
  .sort((a, b) => a.label.localeCompare(b.label));

function getDownloadableExt(file: DownloadableFile) {
  const candidate = `${file.name || ''} ${file.url || ''}`.toLowerCase();
  const match = candidate.match(/\.([a-z0-9]{2,5})(?:$|[?#&)\]\s])/i);
  return match ? `.${match[1]}` : '';
}

function getDownloadableKind(file: DownloadableFile): 'archive' | 'image' | 'video' | 'other' {
  const ext = getDownloadableExt(file);
  if (ext === '.zip') return 'archive';
  if (['.png', '.jpg', '.jpeg', '.webp'].includes(ext)) return 'image';
  if (ext === '.mp4') return 'video';
  return 'other';
}

function sortByDownloadKind<T extends DownloadableFile>(files: T[]) {
  const kindOrder = { archive: 0, image: 1, video: 2, other: 3 } as const;
  return [...files].sort((a, b) => {
    const kindDelta = kindOrder[getDownloadableKind(a)] - kindOrder[getDownloadableKind(b)];
    if (kindDelta !== 0) return kindDelta;
    return a.name.localeCompare(b.name);
  });
}

export default function HyperspinBrowser() {
  const [category, setCategory] = useState('main-menu');
  const [page, setPage] = useState(1);
  const [themes, setThemes] = useState<HyperspinTheme[]>([]);
  const [pagination, setPagination] = useState<Pagination>({ currentPage: 1, totalPages: 1, totalFiles: 0 });
  const [subcategories, setSubcategories] = useState<Subcategory[]>([]);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [subcatUrl, setSubcatUrl] = useState<string | null>(null);
  const [breadcrumbs, setBreadcrumbs] = useState<BreadcrumbEntry[]>([]);
  const [searchQuery, setSearchQuery] = useState('');

  // Detail dialog
  const [selectedTheme, setSelectedTheme] = useState<HyperspinTheme | null>(null);
  const [detail, setDetail] = useState<ThemeDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [activeScreenshot, setActiveScreenshot] = useState(0);

  // File list dialog (step 2 of download)
  const [fileList, setFileList] = useState<DownloadableFile[]>([]);
  const [fileListOpen, setFileListOpen] = useState(false);
  const [selectedFiles, setSelectedFiles] = useState<Set<string>>(new Set());
  const [fileTypeFilter, setFileTypeFilter] = useState<'all' | 'archive' | 'image' | 'video'>('all');
  const [countdown, setCountdown] = useState(0);
  const [countdownRemaining, setCountdownRemaining] = useState(0);
  const [importing, setImporting] = useState<string | null>(null);
  const [downloadProgress, setDownloadProgress] = useState<string | null>(null);
  const [downloadPercent, setDownloadPercent] = useState<number | null>(null);
  const [downloadDialogOpen, setDownloadDialogOpen] = useState(false);
  const [auditLoading, setAuditLoading] = useState(false);
  const [auditResult, setAuditResult] = useState<ThemeAuditResult | null>(null);

  // Gallery picker
  const [galleryOpen, setGalleryOpen] = useState(false);
  const [galleryGroups, setGalleryGroups] = useState<PreviewGroup[]>([]);
  const [galleryMappings, setGalleryMappings] = useState<GalleryMapping[]>([]);
  const [galleryExtractDirs, setGalleryExtractDirs] = useState<Record<string, string>>({});
  const [galleryInstalling, setGalleryInstalling] = useState(false);
  const [bulkSystem, setBulkSystem] = useState(ALL_SYSTEMS[0]?.value || '');
  const [bulkAssetType, setBulkAssetType] = useState('background');
  const [collapsedGroups, setCollapsedGroups] = useState<Set<string>>(new Set());
  const [serverHasCredentials, setServerHasCredentials] = useState(false);

  // Lightbox preview (proper Dialog)
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const [lightboxUrl, setLightboxUrl] = useState<string | null>(null);
  const [lightboxType, setLightboxType] = useState<'image' | 'video'>('image');
  const [lightboxName, setLightboxName] = useState('');

  // Extraction results
  const [allResults, setAllResults] = useState<ExtractionReport[]>([]);

  // Abort controller for cancellation
  const abortRef = useRef<AbortController | null>(null);
  const countdownRef = useRef(0);
  const stagedDownloadSourcesRef = useRef<string[]>([]);

  const hasHsCredentials = serverHasCredentials;

  useEffect(() => {
    fetch(`${API_BASE}/api/admin/settings`, { cache: 'no-store' })
      .then((r) => r.ok ? r.json() : null)
      .then((data) => {
        setServerHasCredentials(Boolean(data?._credentialStatus?.hyperspin));
      })
      .catch(() => {});
  }, []);

  // Infer context system from breadcrumbs (e.g. "Atari Jaguar" → "jaguar")
  const contextSystem = useMemo(() => {
    if (breadcrumbs.length < 2) return null;
    const currentLabel = breadcrumbs[breadcrumbs.length - 1]?.label || '';
    const normalized = currentLabel.toLowerCase().replace(/[^a-z0-9]/g, '');
    for (const sys of Object.values(SYSTEMS)) {
      const sysNorm = sys.name.toLowerCase().replace(/[^a-z0-9]/g, '');
      if (sysNorm === normalized || normalized.includes(sysNorm) || sysNorm.includes(normalized)) {
        return sys.id;
      }
    }
    return null;
  }, [breadcrumbs]);

  // Countdown timer effect
  useEffect(() => {
    if (countdownRemaining <= 0) return;
    const timer = setInterval(() => {
      setCountdownRemaining(prev => {
        if (prev <= 1) { clearInterval(timer); return 0; }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(timer);
  }, [countdownRemaining]);

  useEffect(() => {
    countdownRef.current = countdownRemaining;
  }, [countdownRemaining]);

  const fetchThemes = useCallback(async (cat: string, pg: number, catUrl?: string | null) => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const params = new URLSearchParams();
      if (catUrl) params.set('catUrl', catUrl);
      else params.set('category', cat);
      params.set('page', String(pg));

      const res = await fetch(`${API_BASE}/api/admin/themes/browse?${params}`);
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.error || `Server returned ${res.status}`);
      }
      const data = await res.json();
      setThemes(data.items || []);
      setPagination(data.pagination || { currentPage: pg, totalPages: 1, totalFiles: 0 });
      setSubcategories(data.subcategories || []);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Server unreachable';
      setErrorMsg(msg);
      toast({ title: 'Failed to load themes', description: msg, variant: 'destructive' });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchThemes(category, page, subcatUrl);
  }, [category, page, subcatUrl, fetchThemes]);

  const handleCategoryChange = (val: string) => {
    setCategory(val);
    setPage(1);
    setSubcatUrl(null);
    setBreadcrumbs([]);
    setSearchQuery('');
  };

  const handleSubcategoryClick = (sub: Subcategory) => {
    setBreadcrumbs(prev => {
      if (prev.length === 0) {
        const topLabel = CATEGORIES.find(c => c.id === category)?.label || category;
        return [
          { label: topLabel, categoryId: category },
          { label: sub.label, subcatUrl: sub.url },
        ];
      }
      return [...prev, { label: sub.label, subcatUrl: sub.url }];
    });
    setSubcatUrl(sub.url);
    setPage(1);
  };

  const handleBreadcrumbClick = (index: number) => {
    const entry = breadcrumbs[index];
    if (index === 0 && entry.categoryId) {
      setSubcatUrl(null);
      setBreadcrumbs([]);
      setPage(1);
    } else {
      setSubcatUrl(entry.subcatUrl || null);
      setBreadcrumbs(breadcrumbs.slice(0, index + 1));
      setPage(1);
    }
  };

  const openDetail = async (theme: HyperspinTheme) => {
    setSelectedTheme(theme);
    setDetail(null);
    setAllResults([]);
    setActiveScreenshot(0);
    setDetailLoading(true);
    try {
      const res = await fetch(`${API_BASE}/api/admin/themes/detail?fileUrl=${encodeURIComponent(theme.fileUrl)}`);
      if (res.ok) setDetail(await res.json());
    } catch {
      setDetail(null);
    } finally {
      setDetailLoading(false);
    }
  };

  const runAudit = useCallback(async () => {
    setAuditLoading(true);
    try {
      const res = await fetch(`${API_BASE}/api/admin/themes/audit`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Audit failed');
      setAuditResult(data);
      toast({
        title: 'Theme audit complete',
        description: data.summary.browseFailures === 0
          ? `Checked ${data.summary.totalCategories} categories${data.authenticated ? ` and ${data.summary.importChecks} sample import pages` : ''}.`
          : `Found ${data.summary.browseFailures} category issue(s).`,
      });
    } catch (err) {
      toast({ title: 'Theme audit failed', description: err instanceof Error ? err.message : 'Unknown error', variant: 'destructive' });
    } finally {
      setAuditLoading(false);
    }
  }, []);

  // Step 1: Fetch file list from download page
  const startImport = useCallback(async (theme: HyperspinTheme) => {
    if (!hasHsCredentials) {
      toast({ title: 'Source account required', description: 'Configure Community Media in Settings first.', variant: 'destructive' });
      return;
    }
    setImporting(theme.id);
    setDownloadProgress('Fetching download page…');
    try {
      const res = await fetch(`${API_BASE}/api/admin/themes/import`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ fileUrl: theme.fileUrl, fileId: theme.id, fileName: theme.slug }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to parse download page');

      if (data.files && data.files.length > 0) {
        const supportedFiles = (data.files as DownloadableFile[]).filter((file) => getDownloadableKind(file) !== 'other');
        if (supportedFiles.length === 0) {
          throw new Error('No compatible PNG, JPG, WebP, MP4, or inspected ZIP package was found.');
        }
        const decoratedFiles = sortByDownloadKind(supportedFiles.map((file: DownloadableFile) => ({ ...file, sourceUrl: theme.fileUrl })));
        setFileList(decoratedFiles);
        setSelectedFiles(new Set(decoratedFiles.map((f: DownloadableFile) => f.id)));
        setFileTypeFilter('all');
        setCountdown(data.countdown || 0);
        countdownRef.current = data.countdown || 0;
        setCountdownRemaining(data.countdown || 0);
        setFileListOpen(true);
        setDownloadProgress(null);
      } else {
        throw new Error('No downloadable files found on the page');
      }
    } catch (err) {
      toast({ title: 'Import failed', description: err instanceof Error ? err.message : 'Unknown error', variant: 'destructive' });
      setDownloadProgress(null);
    } finally {
      setImporting(null);
    }
  }, [hasHsCredentials]);

  // Download a file with skipAutoExtract and get its path back
  const downloadFileRaw = useCallback(async (file: DownloadableFile, signal?: AbortSignal): Promise<{ zipPath?: string; retryAfter?: number } | null> => {
    setDownloadProgress(`Downloading ${file.name}…`);
    try {
      const res = await fetch(`${API_BASE}/api/admin/themes/import/file`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          downloadUrl: file.url,
          fileId: selectedTheme?.id || file.id,
          fileName: file.name,
          skipAutoExtract: true,
          sourceUrl: file.sourceUrl,
        }),
        signal,
      });
      const data = await res.json();

      if (res.status === 429 && data.retryAfter) {
        countdownRef.current = data.retryAfter;
        setCountdownRemaining(data.retryAfter);
        setCountdown(Math.max(countdownRef.current, data.retryAfter));
        toast({ title: 'Timer active', description: `Wait ${data.retryAfter}s before downloading. Timer started.` });
        return { retryAfter: data.retryAfter };
      }

      if (!res.ok) throw new Error(data.error || 'Download failed');
      return { zipPath: data.path };
    } catch (err) {
      if ((err as Error).name === 'AbortError') {
        toast({ title: 'Cancelled', description: 'Download was cancelled.' });
        return null;
      }
      toast({ title: 'Download failed', description: err instanceof Error ? err.message : 'Unknown', variant: 'destructive' });
      return null;
    } finally {
      setDownloadProgress(null);
    }
  }, [selectedTheme]);

  const waitForCountdown = useCallback(async (signal?: AbortSignal) => {
    while (countdownRef.current > 0) {
      if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');
      setDownloadProgress(`Waiting ${countdownRef.current}s for download timer…`);
      await new Promise((resolve) => setTimeout(resolve, 1000));
    }
  }, []);

  // Resolve _main suggestions to a real system
  const resolveSystem = useCallback((suggested: string) => {
    if (suggested && suggested !== '_main') return suggested;
    return contextSystem || ALL_SYSTEMS[0]?.value || '';
  }, [contextSystem]);

  // Download flow — downloads then opens gallery picker
  const downloadAndPreview = useCallback(async () => {
    const filesToDownload = fileList.filter(f => selectedFiles.has(f.id));
    setFileListOpen(false);
    setDownloadDialogOpen(true);
    setDownloadPercent(0);

    const controller = new AbortController();
    abortRef.current = controller;
    stagedDownloadSourcesRef.current = [];

    const downloadedSources: { path: string; name: string }[] = [];

    for (let index = 0; index < filesToDownload.length; index += 1) {
      const file = filesToDownload[index];
      if (controller.signal.aborted) break;

      let downloaded = false;
      let attempts = 0;
      while (!downloaded && attempts < 2 && !controller.signal.aborted) {
        attempts += 1;
        await waitForCountdown(controller.signal);
        const result = await downloadFileRaw(file, controller.signal);
        if (result?.retryAfter) continue;
        if (!result?.zipPath) break;
        downloadedSources.push({ path: result.zipPath, name: file.name });
        stagedDownloadSourcesRef.current.push(result.zipPath);
        setDownloadPercent(Math.round(((index + 1) / Math.max(filesToDownload.length, 1)) * 80));
        downloaded = true;
      }
    }

    if (downloadedSources.length === 0) {
      setDownloadProgress(null);
      setDownloadPercent(null);
      setDownloadDialogOpen(false);
      abortRef.current = null;
      return;
    }

    // Single batch preview call covering all downloads
    setDownloadProgress('Extracting & analyzing…');
    setDownloadPercent(90);
    try {
      const previewRes = await fetch(`${API_BASE}/api/admin/themes/import/preview`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sources: downloadedSources,
          contextSystem: contextSystem || undefined,
        }),
        signal: controller.signal,
      });
      const ctype = previewRes.headers.get('content-type') || '';
      if (!ctype.includes('application/json')) {
        throw new Error(`Server returned ${previewRes.status} (non-JSON response)`);
      }
      const previewData = await previewRes.json();
      if (!previewRes.ok) throw new Error(previewData.error || 'Preview failed');
      stagedDownloadSourcesRef.current = [];

      const groups: PreviewGroup[] = previewData.groups || [];
      const allManifest: ManifestFile[] = groups.flatMap(g => g.manifest || []);

      if (allManifest.length === 0) {
        const samples = groups.flatMap(g => g.unsupportedSamples || []).slice(0, 5);
        const errors = (previewData.errors || [])
          .map((entry: { source?: string; error?: string }) => `${entry.source || 'Media source'}: ${entry.error || 'Preview failed'}`)
          .join('; ');
        void fetch(`${API_BASE}/api/admin/themes/import/cleanup`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ extractDirs: previewData.extractDirs || {} }),
        }).catch(() => undefined);
        toast({
          title: 'No usable media',
          description: errors
            ? `Errors: ${errors}`
            : samples.length
              ? `Only unsupported file types found: ${samples.join(', ')}. EmuHub supports PNG/JPG/WEBP images and MP4 videos.`
              : 'The download contained no compatible media files.',
          variant: 'destructive',
        });
      } else {
        setGalleryGroups(groups);
        setGalleryExtractDirs(previewData.extractDirs || {});
        setCollapsedGroups(new Set());
        setGalleryMappings(allManifest.map((f) => ({
          relPath: f.relPath,
          system: resolveSystem(f.suggestedSystem),
          assetType: ASSET_TYPES.some((type) => type.value === f.suggestedType)
            ? f.suggestedType
            : (f.type === 'video' ? 'video' : 'background'),
          selected: true,
          groupKey: f.groupKey,
        })));
        setGalleryOpen(true);
      }
    } catch (err) {
      if ((err as Error).name !== 'AbortError') {
        toast({ title: 'Preview failed', description: err instanceof Error ? err.message : 'Unknown', variant: 'destructive' });
      }
    } finally {
      setDownloadProgress(null);
      setDownloadPercent(null);
      setDownloadDialogOpen(false);
      abortRef.current = null;
    }
  }, [fileList, selectedFiles, downloadFileRaw, contextSystem, resolveSystem, waitForCountdown]);

  const cleanupStagedMedia = useCallback(() => {
    const sources = [...stagedDownloadSourcesRef.current];
    const extractDirs = { ...galleryExtractDirs };
    stagedDownloadSourcesRef.current = [];
    setGalleryExtractDirs({});
    if (sources.length === 0 && Object.keys(extractDirs).length === 0) return;
    void fetch(`${API_BASE}/api/admin/themes/import/cleanup`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sources, extractDirs }),
    }).catch(() => undefined);
  }, [galleryExtractDirs]);

  // Install selected gallery items
  const installGalleryItems = useCallback(async () => {
    const selected = galleryMappings.filter(m => m.selected && m.system);
    if (selected.length === 0) return;

    setGalleryInstalling(true);
    try {
      const res = await fetch(`${API_BASE}/api/admin/themes/import/install-mapped`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          extractDirs: galleryExtractDirs,
          mappings: selected.map(m => ({
            relPath: m.relPath,
            system: m.system,
            assetType: m.assetType,
            groupKey: m.groupKey,
          })),
          themeSlug: selectedTheme?.slug || 'import',
          themeName: selectedTheme?.name || selectedTheme?.slug || 'HyperSpin-FE import',
        }),
      });
      const ctype = res.headers.get('content-type') || '';
      if (!ctype.includes('application/json')) {
        throw new Error(`Server returned ${res.status}`);
      }
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Install failed');

      setAllResults(prev => [...prev, {
        systems: data.systems || [],
        unmappedSystems: [],
        assets: data.assets || { backgrounds: 0, logos: 0, videos: 0, corners: 0 },
        perSystem: data.perSystem,
        totalInstalled: data.totalInstalled || 0,
      }]);
      toast({ title: 'Installed', description: `${data.totalInstalled} assets installed. View them in Theme Editor.` });
      stagedDownloadSourcesRef.current = [];
      setGalleryExtractDirs({});
      setGalleryOpen(false);
    } catch (err) {
      toast({ title: 'Install failed', description: err instanceof Error ? err.message : 'Unknown', variant: 'destructive' });
    } finally {
      setGalleryInstalling(false);
    }
  }, [galleryMappings, galleryExtractDirs, selectedTheme]);

  const cancelDownload = useCallback(() => {
    abortRef.current?.abort();
    abortRef.current = null;
    setDownloadProgress(null);
    setDownloadPercent(null);
    setDownloadDialogOpen(false);
    setGalleryOpen(false);
    setFileListOpen(false);
    cleanupStagedMedia();
  }, [cleanupStagedMedia]);

  // Gallery helpers
  const toggleGalleryItem = (index: number) => {
    setGalleryMappings(prev => prev.map((m, i) => i === index ? { ...m, selected: !m.selected } : m));
  };

  const toggleSelectAll = (checked: boolean) => {
    setGalleryMappings(prev => prev.map(m => ({ ...m, selected: checked })));
  };

  const updateGalleryMapping = (index: number, field: 'system' | 'assetType', value: string) => {
    setGalleryMappings(prev => prev.map((m, i) => i === index ? { ...m, [field]: value } : m));
  };

  const applyBulkSystem = () => {
    setGalleryMappings(prev => prev.map(m => m.selected ? { ...m, system: bulkSystem } : m));
  };

  const applyBulkAssetType = () => {
    setGalleryMappings(prev => prev.map(m => m.selected ? { ...m, assetType: bulkAssetType } : m));
  };

  const openLightbox = (file: ManifestFile) => {
    const url = file.previewUrl || file.thumbnail;
    if (url) {
      setLightboxUrl(url);
      setLightboxType(file.type === 'video' ? 'video' : 'image');
      setLightboxName(file.name);
      setLightboxOpen(true);
    }
  };

  const closeLightbox = useCallback(() => {
    setLightboxOpen(false);
    setLightboxUrl(null);
  }, []);

  // Escape closes only the lightbox (when open)
  useEffect(() => {
    if (!lightboxOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        e.preventDefault();
        closeLightbox();
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [lightboxOpen, closeLightbox]);

  const toggleGroupCollapsed = (key: string) => {
    setCollapsedGroups(prev => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const queryLower = searchQuery.trim().toLowerCase();
  const filteredThemes = queryLower
    ? themes.filter(t =>
        t.name.toLowerCase().includes(queryLower) ||
        t.author.toLowerCase().includes(queryLower)
      )
    : themes;
  const filteredSubcategories = queryLower
    ? subcategories.filter(s => s.label.toLowerCase().includes(queryLower))
    : subcategories;

  const activeCatLabel = CATEGORIES.find(c => c.id === category)?.label || '';

  const totalExtracted = allResults.reduce((sum, r) => sum + (r.totalInstalled || 0), 0);
  const detailScreenshots = detail?.screenshots?.filter(Boolean) || [];
  const previewScreenshots = detailScreenshots.length > 0
    ? detailScreenshots
    : (selectedTheme?.thumbnail ? [selectedTheme.thumbnail] : []);

  const selectedGalleryCount = galleryMappings.filter(m => m.selected).length;
  const filteredFileList = fileTypeFilter === 'all'
    ? fileList
    : fileList.filter((file) => getDownloadableKind(file) === fileTypeFilter);
  const allVisibleSelected = filteredFileList.length > 0 && filteredFileList.every((file) => selectedFiles.has(file.id));

  return (
    <div className="space-y-3">
      <section className="flex flex-col justify-between gap-2 rounded-lg border border-border bg-card/60 px-3 py-2.5 sm:flex-row sm:items-center">
        <div className="flex items-center gap-2.5">
          <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-500" />
          <div>
            <p className="text-xs font-semibold">Compatible media only</p>
            <p className="mt-0.5 text-[10px] text-muted-foreground">Only PNG, JPG, WebP, MP4, and inspected ZIP packages can be previewed or installed.</p>
          </div>
        </div>
        <span className={`text-[10px] ${hasHsCredentials ? 'text-muted-foreground' : 'text-destructive'}`}>
          {hasHsCredentials ? 'Source account ready' : 'Configure the source account in Settings'}
        </span>
      </section>

      <details className="overflow-hidden rounded-lg border border-border bg-card/40">
        <summary className="flex h-9 cursor-pointer list-none items-center justify-between px-3 text-[10px] font-medium text-muted-foreground [&::-webkit-details-marker]:hidden">
          <span>Advanced source audit</span>
          <a href="https://hyperspin-fe.com/files/category/2-hypermedia/" target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 hover:text-foreground" onClick={(event) => event.stopPropagation()}>
            HyperSpin-FE <ExternalLink className="h-3 w-3" />
          </a>
        </summary>
        <div className="space-y-3 border-t border-border/70 p-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-xs font-medium">Source audit</h3>
            <p className="text-[10px] text-muted-foreground">Check source categories and sample download pages for compatible media.</p>
          </div>
          <Button variant="outline" size="sm" onClick={runAudit} disabled={auditLoading}>
            {auditLoading ? <LoaderCircle className="w-3.5 h-3.5 mr-1.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5 mr-1.5" />}
            Run Audit
          </Button>
        </div>
        {auditResult && (
          <div className="space-y-3">
            <div className="flex flex-wrap gap-2 text-xs">
              <Badge variant={auditResult.summary.browseFailures === 0 ? 'secondary' : 'destructive'}>
                Browse failures: {auditResult.summary.browseFailures}
              </Badge>
              <Badge variant={auditResult.summary.importWarnings === 0 ? 'secondary' : 'outline'}>
                Import warnings: {auditResult.summary.importWarnings}
              </Badge>
              <Badge variant="outline">
                {auditResult.authenticated ? `${auditResult.summary.importChecks} import checks` : 'Browse-only audit'}
              </Badge>
            </div>
            <ScrollArea className="max-h-48 rounded-md border border-border">
              <div className="p-3 space-y-2">
                {auditResult.categories.map((category) => (
                  <div key={category.id} className="rounded-md border border-border p-2.5 space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-medium">{category.label}</span>
                      <span className={`text-xs ${category.browseOk ? 'text-emerald-600' : 'text-destructive'}`}>
                        {category.browseOk ? 'Browse OK' : 'Browse issue'}
                      </span>
                    </div>
                    <div className="text-xs text-muted-foreground">
                      {category.items} items, {category.subcategories} subcategories
                    </div>
                    {category.warning && (
                      <div className="text-xs text-destructive">{category.warning}</div>
                    )}
                    {category.sampleImports && category.sampleImports.length > 0 && (
                      <div className="space-y-1">
                        {category.sampleImports.map((sample) => (
                          <div key={`${category.id}-${sample.fileUrl}`} className="text-xs text-muted-foreground flex items-center gap-2">
                            {sample.ok ? <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" /> : <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0" />}
                            <span className="truncate">
                              {sample.theme}: {sample.files} option{sample.files === 1 ? '' : 's'}{sample.countdown > 0 ? `, ${sample.countdown}s timer` : ''}
                              {sample.warning ? `, ${sample.warning}` : ''}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </ScrollArea>
          </div>
        )}
        </div>
      </details>

      <div className="flex flex-col gap-3 rounded-lg border border-border bg-card/30 p-2.5 md:flex-row">
        {/* Category Sidebar */}
        <div className="grid shrink-0 auto-rows-min content-start grid-cols-2 gap-1 self-start md:w-48 md:grid-cols-1">
          {CATEGORIES.map(cat => (
            <button
              key={cat.id}
              onClick={() => handleCategoryChange(cat.id)}
              className={`flex h-9 w-full items-center gap-2 rounded-md border px-2.5 text-left text-xs transition-colors ${
                category === cat.id
                  ? 'bg-primary/10 text-primary font-medium border border-primary/20'
                  : 'text-muted-foreground hover:bg-muted/50 hover:text-foreground'
              }`}
            >
              <span className="text-sm">{cat.icon}</span>
              <span className="truncate">{cat.label}</span>
            </button>
          ))}
        </div>

        {/* Main Content */}
        <div className="min-w-0 flex-1 space-y-3">
          {/* Search + Breadcrumbs */}
          <div className="space-y-3">
            <div className="flex items-center gap-3">
              <h3 className="text-sm font-medium">{activeCatLabel}</h3>
              <div className="flex-1">
                <input
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search source media"
                  className="h-8 w-full max-w-xs rounded-md border border-border bg-background px-3 text-xs"
                />
              </div>
            </div>

            {breadcrumbs.length > 0 && (
              <Breadcrumb>
                <BreadcrumbList>
                  {breadcrumbs.map((crumb, i) => (
                    <BreadcrumbItem key={i}>
                      {i > 0 && <BreadcrumbSeparator />}
                      {i < breadcrumbs.length - 1 ? (
                        <BreadcrumbLink href="#" onClick={(e) => { e.preventDefault(); handleBreadcrumbClick(i); }}>
                          {crumb.label}
                        </BreadcrumbLink>
                      ) : (
                        <BreadcrumbPage>{crumb.label}</BreadcrumbPage>
                      )}
                    </BreadcrumbItem>
                  ))}
                </BreadcrumbList>
              </Breadcrumb>
            )}
          </div>

          {/* Source categories */}
          {filteredSubcategories.length > 0 && !loading && (
            <div className="grid grid-cols-2 gap-1.5 lg:grid-cols-3">
              {filteredSubcategories.map(sub => (
                <button
                  key={sub.id}
                  onClick={() => handleSubcategoryClick(sub)}
                  className="group flex h-10 items-center gap-2 rounded-md border border-border bg-card px-2.5 text-left transition-colors hover:border-primary/40 hover:bg-muted/50"
                >
                  <FolderOpen className="h-3.5 w-3.5 shrink-0 text-primary" />
                  <span className="min-w-0 flex-1 truncate text-[11px] font-medium">{sub.label}</span>
                  {sub.count != null ? <span className="text-[9px] text-muted-foreground">{sub.count}</span> : null}
                </button>
              ))}
            </div>
          )}

          {/* Loading */}
          {loading && (
            <div className="flex items-center justify-center py-16 gap-3 text-muted-foreground">
              <LoaderCircle className="w-5 h-5 animate-spin" />
              <span className="text-sm">Loading…</span>
            </div>
          )}

          {/* Count + pagination */}
          {!loading && themes.length > 0 && (
            <div className="flex items-center justify-between">
              <span className="text-xs text-muted-foreground">
                {pagination.totalFiles > 0 ? `${pagination.totalFiles} files` : `${filteredThemes.length} shown`}
              </span>
              {pagination.totalPages > 1 && (
                <div className="flex items-center gap-2">
                  <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage(p => p - 1)} className="h-7 w-7 p-0">
                    <ChevronLeft className="w-4 h-4" />
                  </Button>
                  <span className="text-xs text-muted-foreground tabular-nums">
                    {pagination.currentPage} / {pagination.totalPages}
                  </span>
                  <Button variant="outline" size="sm" disabled={page >= pagination.totalPages} onClick={() => setPage(p => p + 1)} className="h-7 w-7 p-0">
                    <ChevronRight className="w-4 h-4" />
                  </Button>
                </div>
              )}
            </div>
          )}

          {/* Compact source catalog */}
          {!loading && filteredThemes.length > 0 && (
            <div className="divide-y divide-border/70 overflow-hidden rounded-md border border-border">
              {filteredThemes.map((theme) => (
                <button
                  key={theme.id}
                  onClick={() => openDetail(theme)}
                  className="group grid min-h-[62px] w-full grid-cols-[70px_minmax(0,1fr)_auto] items-center gap-2.5 bg-card/40 px-2 py-2 text-left transition-colors hover:bg-muted/45 sm:grid-cols-[70px_minmax(0,1fr)_110px_auto]"
                >
                  {theme.thumbnail ? (
                    <div className="h-[45px] w-[70px] overflow-hidden rounded bg-muted">
                      <img
                        src={theme.thumbnail}
                        alt={theme.name}
                        className="h-full w-full object-cover"
                        loading="lazy"
                        referrerPolicy="no-referrer"
                        onError={(event) => { event.currentTarget.style.display = 'none'; }}
                      />
                    </div>
                  ) : (
                    <div className="flex h-[45px] w-[70px] items-center justify-center rounded bg-muted/50">
                      <Palette className="h-4 w-4 text-muted-foreground/30" />
                    </div>
                  )}
                  <div className="min-w-0">
                    <h4 className="truncate text-[11px] font-semibold">{theme.name}</h4>
                    <p className="mt-1 truncate text-[9px] text-muted-foreground">{theme.author || 'Community source'}</p>
                  </div>
                  <span className="hidden text-[10px] text-muted-foreground sm:block">Compatibility checked before download</span>
                  <span className="flex items-center gap-1 text-[10px] text-muted-foreground"><Download className="h-3 w-3" />{theme.downloads}</span>
                </button>
              ))}
            </div>
          )}

          {/* Empty / Error */}
          {!loading && themes.length === 0 && subcategories.length === 0 && (
            <div className="text-center py-12 text-muted-foreground">
              <Palette className="w-8 h-8 mx-auto mb-3 opacity-50" />
              <p className="text-sm">{errorMsg || 'No source media found in this category'}</p>
              {errorMsg && (
                <Button variant="outline" size="sm" className="mt-3" onClick={() => fetchThemes(category, page, subcatUrl)}>
                  Retry
                </Button>
              )}
            </div>
          )}

          {/* Bottom pagination */}
          {!loading && pagination.totalPages > 1 && (
            <div className="flex items-center justify-center gap-2 pt-2">
              <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage(p => p - 1)}>
                <ChevronLeft className="w-4 h-4 mr-1" /> Previous
              </Button>
              <span className="text-sm text-muted-foreground tabular-nums px-3">
                Page {pagination.currentPage} of {pagination.totalPages}
              </span>
              <Button variant="outline" size="sm" disabled={page >= pagination.totalPages} onClick={() => setPage(p => p + 1)}>
                Next <ChevronRight className="w-4 h-4 ml-1" />
              </Button>
            </div>
          )}
        </div>
      </div>

      {/* ─── Theme Detail Dialog ─── */}
      <Dialog open={!!selectedTheme} onOpenChange={(open) => { if (!open) { setSelectedTheme(null); setAllResults([]); } }}>
        <DialogContent
          className="overflow-hidden flex flex-col p-0 gap-0"
          style={{
            width: 'min(94vw, 980px)',
            maxWidth: 'min(94vw, 980px)',
            height: 'min(calc(100vh - 2rem), 900px)',
            maxHeight: 'calc(100vh - 2rem)',
          }}
        >
          <DialogHeader className="px-5 pt-5 pb-0 shrink-0">
            <DialogTitle className="text-base leading-tight pr-8">
              {selectedTheme?.name}
            </DialogTitle>
            <DialogDescription className="sr-only">
              Review source details and compatible media before installation.
            </DialogDescription>
          </DialogHeader>

          <div className="flex-1 min-h-0 overflow-y-auto">
            <div className="px-5 pb-4 space-y-4">
              {/* Screenshots carousel — centered and always backed by listing thumbnail */}
              {previewScreenshots.length > 0 && (
                <div className="space-y-2">
                  <div className="rounded-lg overflow-hidden bg-muted border border-border h-[clamp(220px,42vh,420px)] flex items-center justify-center">
                    <img
                      src={previewScreenshots[Math.min(activeScreenshot, previewScreenshots.length - 1)]}
                      alt={`Screenshot ${activeScreenshot + 1}`}
                      className="max-w-full max-h-full object-contain object-center mx-auto block"
                      referrerPolicy="no-referrer"
                    />
                  </div>
                  {previewScreenshots.length > 1 && (
                    <div className="w-full overflow-x-auto rounded-md">
                      <div className="flex gap-1.5 pb-2 min-w-max">
                        {previewScreenshots.map((ss, i) => (
                          <button
                            key={i}
                            onClick={() => setActiveScreenshot(i)}
                            className={`shrink-0 w-20 h-12 rounded border overflow-hidden ${
                              i === activeScreenshot ? 'border-primary ring-1 ring-primary/30' : 'border-border opacity-60 hover:opacity-100'
                            }`}
                          >
                            <img src={ss} alt="" className="w-full h-full object-cover" loading="lazy" referrerPolicy="no-referrer" />
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {detailLoading && (
                <div className="flex items-center gap-2 py-6 justify-center text-muted-foreground">
                  <LoaderCircle className="w-4 h-4 animate-spin" />
                  <span className="text-sm">Loading details…</span>
                </div>
              )}

              {/* Meta row */}
              {(detail || selectedTheme) && (
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
                  <span className="text-muted-foreground">
                    by <span className="text-foreground font-medium">{detail?.author || selectedTheme?.author}</span>
                  </span>
                  {detail?.version && <Badge variant="secondary" className="text-[10px] h-5">v{detail.version}</Badge>}
                  {selectedTheme && selectedTheme.rating > 0 && (
                    <span className="flex items-center gap-0.5 text-xs">
                      {Array.from({ length: 5 }, (_, i) => (
                        <Star key={i} className={`w-3 h-3 ${i < selectedTheme.rating ? 'fill-yellow-500 text-yellow-500' : 'text-muted-foreground/30'}`} />
                      ))}
                    </span>
                  )}
                  {selectedTheme && (
                    <span className="flex items-center gap-1 text-xs text-muted-foreground">
                      <Download className="w-3 h-3" /> {selectedTheme.downloads}
                    </span>
                  )}
                  {detail?.fileSize && <span className="text-xs text-muted-foreground">{detail.fileSize}</span>}
                </div>
              )}

              {/* Tags */}
              {detail && detail.tags.length > 0 && (
                <div className="flex flex-wrap gap-1">
                  {detail.tags.map(tag => (
                    <Badge key={tag} variant="outline" className="text-[10px] h-5">{tag}</Badge>
                  ))}
                </div>
              )}

              {/* Description */}
              {detail?.description && (
                <div className="border-t border-border pt-3 space-y-2">
                  <p className="text-xs font-medium text-foreground">Description</p>
                  <div className="max-h-56 overflow-y-auto rounded-md border border-border bg-muted/20">
                    <div className="p-3 text-sm text-muted-foreground whitespace-pre-line leading-relaxed">
                      {detail.description}
                      {detail.changelog ? `\n\nChangelog\n${detail.changelog}` : ''}
                    </div>
                  </div>
                </div>
              )}

              {/* Combined extraction results */}
              {allResults.length > 0 && (
                <div className="rounded-lg border border-primary/30 bg-primary/5 p-3 space-y-2">
                  <div className="flex items-center gap-2 text-sm font-medium text-primary">
                    <CheckCircle2 className="w-4 h-4" />
                    Installed {totalExtracted} assets total
                  </div>
                  {allResults.map((r, i) => (
                    <div key={i} className="space-y-1">
                      <div className="grid grid-cols-2 gap-1 text-xs text-muted-foreground">
                        {r.assets.backgrounds > 0 && <span>🖼️ {r.assets.backgrounds} background{r.assets.backgrounds > 1 ? 's' : ''}</span>}
                        {r.assets.logos > 0 && <span>🎡 {r.assets.logos} wheel logo{r.assets.logos > 1 ? 's' : ''}</span>}
                        {r.assets.videos > 0 && <span>🎬 {r.assets.videos} video{r.assets.videos > 1 ? 's' : ''}</span>}
                        {r.assets.corners > 0 && <span>📐 {r.assets.corners} corner art</span>}
                      </div>
                      {r.perSystem && Object.keys(r.perSystem).length > 0 && (
                        <div className="text-[11px] text-muted-foreground/70 pl-1">
                          {Object.entries(r.perSystem).map(([sys, counts]) => {
                            const parts: string[] = [];
                            if (counts.backgrounds > 0) parts.push(`${counts.backgrounds} bg`);
                            if (counts.logos > 0) parts.push(`${counts.logos} logo`);
                            if (counts.videos > 0) parts.push(`${counts.videos} vid`);
                            if (counts.corners > 0) parts.push(`${counts.corners} corner`);
                            const sysLabel = SYSTEMS[sys]?.name || sys;
                            return <div key={sys}>{sysLabel}: {parts.join(', ')}</div>;
                          })}
                        </div>
                      )}
                    </div>
                  ))}
                  <p className="text-xs text-muted-foreground">
                    Go to <span className="text-primary">Theme Editor</span> to select these assets.
                  </p>
                </div>
              )}
            </div>
          </div>

          {/* Sticky footer — always visible */}
          <div className="shrink-0 border-t border-border px-5 py-3 flex gap-2 bg-background">
            <Button
              className="flex-1"
              disabled={!!importing || !hasHsCredentials || !!downloadProgress}
              onClick={() => selectedTheme && startImport(selectedTheme)}
            >
              {importing === selectedTheme?.id ? (
                <><LoaderCircle className="w-4 h-4 mr-2 animate-spin" /> Fetching files…</>
              ) : (
                <><Download className="w-4 h-4 mr-2" /> Review compatible files</>
              )}
            </Button>
            <Button variant="outline" asChild>
              <a href={selectedTheme?.fileUrl} target="_blank" rel="noopener noreferrer">
                <ExternalLink className="w-4 h-4 mr-2" /> View source
              </a>
            </Button>
          </div>

          {!hasHsCredentials && (
            <p className="text-xs text-destructive px-5 pb-3">
              Configure Community Media in Settings to enable downloads.
            </p>
          )}
        </DialogContent>
      </Dialog>

      {/* ─── File List Dialog (Step 2) ─── */}
      <Dialog open={fileListOpen} onOpenChange={setFileListOpen}>
        <DialogContent className="max-w-lg max-h-[80vh] overflow-hidden flex flex-col p-0">
          <DialogHeader className="px-5 pt-5 pb-3 shrink-0">
            <DialogTitle className="text-base">Select files to download</DialogTitle>
            <DialogDescription className="text-xs">
              Choose compatible media or an inspected ZIP package to preview before installation.
            </DialogDescription>
          </DialogHeader>

          <ScrollArea className="flex-1 min-h-0">
            <div className="px-5 pb-3 space-y-3">
              {countdown > 0 && (
                <div className="rounded-md border border-amber-500/30 bg-amber-500/5 p-2 text-xs text-amber-600 flex items-center gap-2">
                  <Timer className="w-3.5 h-3.5" />
                  Free account: {countdown}s download timer per file
                </div>
              )}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap gap-1.5">
                  {[
                    { value: 'all', label: `All (${fileList.length})` },
                    { value: 'archive', label: `ZIP packages (${fileList.filter((file) => getDownloadableKind(file) === 'archive').length})` },
                    { value: 'image', label: `Images (${fileList.filter((file) => getDownloadableKind(file) === 'image').length})` },
                    { value: 'video', label: `Videos (${fileList.filter((file) => getDownloadableKind(file) === 'video').length})` },
                  ].map((option) => (
                    <Button
                      key={option.value}
                      type="button"
                      variant={fileTypeFilter === option.value ? 'secondary' : 'outline'}
                      size="sm"
                      className="h-7 px-2 text-[11px]"
                      onClick={() => setFileTypeFilter(option.value as typeof fileTypeFilter)}
                    >
                      {option.label}
                    </Button>
                  ))}
                </div>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="h-7 px-2 text-xs"
                  onClick={() => {
                    setSelectedFiles((prev) => {
                      const next = new Set(prev);
                      if (allVisibleSelected) {
                        filteredFileList.forEach((file) => next.delete(file.id));
                      } else {
                        filteredFileList.forEach((file) => next.add(file.id));
                      }
                      return next;
                    });
                  }}
                >
                  {allVisibleSelected ? 'Unselect all' : 'Select all'}
                </Button>
              </div>
              <div className="space-y-2">
                {filteredFileList.map((file, index) => {
                  const kind = getDownloadableKind(file);
                  const previousKind = index > 0 ? getDownloadableKind(filteredFileList[index - 1]) : null;
                  const showKindHeader = index === 0 || previousKind !== kind;
                  return (
                    <div key={file.id} className="space-y-2">
                      {showKindHeader && (
                        <div className="flex items-center gap-2 pt-1">
                          <div className="h-px flex-1 bg-border" />
                          <Badge variant="secondary" className="h-5 text-[10px] uppercase tracking-wide">
                            {kind === 'archive' ? 'Inspected ZIP packages' : kind === 'image' ? 'Images' : kind === 'video' ? 'Videos' : 'Other'}
                          </Badge>
                          <div className="h-px flex-1 bg-border" />
                        </div>
                      )}
                      <label className="flex items-start gap-3 rounded-md border border-border p-3 hover:bg-muted/50 cursor-pointer">
                        <Checkbox
                          checked={selectedFiles.has(file.id)}
                          onCheckedChange={(checked) => {
                            setSelectedFiles(prev => {
                              const next = new Set(prev);
                              if (checked) next.add(file.id);
                              else next.delete(file.id);
                              return next;
                            });
                          }}
                          className="mt-0.5"
                        />
                        <div className="flex-1 min-w-0">
                          <p className="text-sm font-medium leading-tight">{file.name}</p>
                          <div className="flex flex-wrap items-center gap-2 mt-0.5">
                            {file.size && <p className="text-xs text-muted-foreground">{file.size}</p>}
                            <Badge variant="outline" className="h-5 text-[10px]">
                              {kind}
                            </Badge>
                          </div>
                        </div>
                      </label>
                    </div>
                  );
                })}
                {filteredFileList.length === 0 && (
                  <div className="rounded-md border border-dashed border-border p-4 text-sm text-muted-foreground text-center">
                    No files match this filter.
                  </div>
                )}
              </div>
            </div>
          </ScrollArea>

          {/* Sticky footer */}
          <div className="shrink-0 border-t border-border px-5 py-3 flex items-center justify-end gap-2 bg-background">
            <Button variant="outline" size="sm" onClick={() => setFileListOpen(false)}>Cancel</Button>
            <Button size="sm" onClick={downloadAndPreview} disabled={selectedFiles.size === 0}>
              <Download className="w-3.5 h-3.5 mr-1.5" /> Download ({selectedFiles.size})
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* ─── Gallery Picker Dialog ─── */}
      <Dialog open={galleryOpen} onOpenChange={(open) => { if (!open) { cancelDownload(); closeLightbox(); } }}>
        <DialogContent
          className="p-0 flex flex-col overflow-hidden gap-0"
          style={{
            width: 'min(96vw, 900px)',
            maxWidth: 'min(96vw, 900px)',
            height: 'min(calc(100vh - 2rem), 800px)',
            maxHeight: 'calc(100vh - 2rem)',
          }}
        >
          <DialogHeader className="px-5 pt-5 pb-3 shrink-0 border-b border-border">
            <DialogTitle className="text-base">
              Select & Assign Media ({galleryMappings.length} files across {galleryGroups.length} source{galleryGroups.length !== 1 ? 's' : ''})
            </DialogTitle>
            <DialogDescription className="sr-only">
              Review extracted media previews, adjust the destination system and asset type, then install the selected items.
            </DialogDescription>
            {/* Bulk controls */}
            <div className="flex flex-wrap items-end gap-2 pt-2">
              <div className="flex items-center gap-1.5">
                <Checkbox
                  checked={selectedGalleryCount === galleryMappings.length && galleryMappings.length > 0}
                  onCheckedChange={(checked) => toggleSelectAll(!!checked)}
                />
                <span className="text-xs text-muted-foreground">
                  {selectedGalleryCount}/{galleryMappings.length} selected
                </span>
              </div>
              <div className="flex items-center gap-1.5">
                <Select value={bulkSystem} onValueChange={setBulkSystem}>
                  <SelectTrigger className="h-7 text-xs w-[140px]">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {ALL_SYSTEMS.map(s => (
                      <SelectItem key={s.value} value={s.value}>{s.label}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <Button variant="outline" size="sm" className="h-7 text-xs px-2" onClick={applyBulkSystem}>
                  Apply System
                </Button>
              </div>
              <div className="flex items-center gap-1.5">
                <Select value={bulkAssetType} onValueChange={setBulkAssetType}>
                  <SelectTrigger className="h-7 text-xs w-[140px]">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {ASSET_TYPES.map(t => (
                      <SelectItem key={t.value} value={t.value}>{t.label}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <Button variant="outline" size="sm" className="h-7 text-xs px-2" onClick={applyBulkAssetType}>
                  Apply Type
                </Button>
              </div>
            </div>
          </DialogHeader>

          <div className="flex-1 min-h-0 overflow-y-auto">
            <div className="px-5 py-3 space-y-4">
              {(() => {
                let runningIndex = 0;
                return galleryGroups.map((group) => {
                  const isCollapsed = collapsedGroups.has(group.key);
                  const groupStartIndex = runningIndex;
                  const groupItems = group.manifest || [];
                  runningIndex += groupItems.length;
                  const groupSelectedCount = groupItems.reduce(
                    (n, _, i) => n + (galleryMappings[groupStartIndex + i]?.selected ? 1 : 0),
                    0
                  );
                  return (
                    <div key={group.key} className="rounded-lg border border-border overflow-hidden">
                      <button
                        type="button"
                        onClick={() => toggleGroupCollapsed(group.key)}
                        className={`w-full flex items-center gap-2 px-3 py-2 transition-colors text-left ${
                          group.kind === 'archive' ? 'bg-amber-500/10 hover:bg-amber-500/15 border-b border-amber-500/20' : 'bg-muted/40 hover:bg-muted/60'
                        }`}
                      >
                        <Package className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
                        <div className="flex-1 min-w-0">
                          <div className="text-xs font-medium truncate flex items-center gap-2">
                            <span className="truncate">{group.label}</span>
                            <Badge variant="outline" className="h-5 text-[10px] uppercase tracking-wide">
                              {group.kind}
                            </Badge>
                          </div>
                          <div className="text-[10px] text-muted-foreground">
                            {groupItems.length} file{groupItems.length !== 1 ? 's' : ''} · {groupSelectedCount} selected
                            {group.unsupportedSamples?.length ? ` · ${group.unsupportedSamples.length} unsupported skipped` : ''}
                          </div>
                        </div>
                        <ChevronRight className={`w-4 h-4 text-muted-foreground transition-transform ${isCollapsed ? '' : 'rotate-90'}`} />
                      </button>

                      {!isCollapsed && (
                        <div className="p-2 space-y-2">
                          {group.error && (
                            <div className="text-xs text-destructive px-2 py-1.5 bg-destructive/10 rounded">
                              {group.error}
                            </div>
                          )}
                          {groupItems.length === 0 && !group.error && (
                            <div className="text-xs text-muted-foreground px-2 py-1.5">
                              No compatible media in this source.
                              {group.unsupportedSamples?.length ? ` Found: ${group.unsupportedSamples.join(', ')}` : ''}
                            </div>
                          )}
                          {groupItems.map((file, i) => {
                            const index = groupStartIndex + i;
                            const mapping = galleryMappings[index];
                            if (!mapping) return null;
                            return (
                              <div
                                key={file.id}
                                className={`flex items-start gap-3 rounded-lg border p-2.5 transition-colors ${
                                  mapping.selected ? 'border-primary/30 bg-primary/5' : 'border-border opacity-60'
                                }`}
                              >
                                <Checkbox
                                  checked={mapping.selected}
                                  onCheckedChange={() => toggleGalleryItem(index)}
                                  className="mt-1 shrink-0"
                                />

                                <button
                                  type="button"
                                  onClick={() => openLightbox(file)}
                                  className="w-16 h-12 rounded border border-border bg-muted overflow-hidden shrink-0 flex items-center justify-center relative group/thumb cursor-pointer hover:border-primary/50"
                                >
                                  {file.thumbnail ? (
                                    <>
                                      <img src={file.thumbnail} alt={file.name} className="w-full h-full object-cover" />
                                      <div className="absolute inset-0 bg-foreground/40 opacity-0 group-hover/thumb:opacity-100 transition-opacity flex items-center justify-center">
                                        <ZoomIn className="w-4 h-4 text-background" />
                                      </div>
                                    </>
                                  ) : file.type === 'video' ? (
                                    <Film className="w-5 h-5 text-muted-foreground/50" />
                                  ) : (
                                    <FileImage className="w-5 h-5 text-muted-foreground/50" />
                                  )}
                                </button>

                                <div className="flex-1 min-w-0 space-y-1.5">
                                  <div className="flex items-center gap-2">
                                    <span className="text-xs font-medium truncate">{file.name}</span>
                                    <span className="text-[10px] text-muted-foreground shrink-0">{file.sizeLabel}</span>
                                  </div>
                                  <div className="flex items-center gap-2 flex-wrap">
                                    <Select
                                      value={mapping.system}
                                      onValueChange={(v) => updateGalleryMapping(index, 'system', v)}
                                    >
                                      <SelectTrigger className="h-6 text-[11px] w-[140px]">
                                        <SelectValue />
                                      </SelectTrigger>
                                      <SelectContent>
                                        {ALL_SYSTEMS.map(s => (
                                          <SelectItem key={s.value} value={s.value}>{s.label}</SelectItem>
                                        ))}
                                      </SelectContent>
                                    </Select>
                                    <Select
                                      value={mapping.assetType}
                                      onValueChange={(v) => updateGalleryMapping(index, 'assetType', v)}
                                    >
                                      <SelectTrigger className="h-6 text-[11px] w-[140px]">
                                        <SelectValue />
                                      </SelectTrigger>
                                      <SelectContent>
                                        {ASSET_TYPES.map(t => (
                                          <SelectItem key={t.value} value={t.value}>{t.label}</SelectItem>
                                        ))}
                                      </SelectContent>
                                    </Select>
                                  </div>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                });
              })()}

              {galleryMappings.length === 0 && (
                <div className="text-sm text-muted-foreground text-center py-8">
                  No media files were found in any download.
                </div>
              )}
            </div>
          </div>

          <div className="shrink-0 border-t border-border px-5 py-3 flex items-center justify-between gap-2 bg-background">
            <Button variant="ghost" size="sm" onClick={() => setGalleryOpen(false)}>
              Cancel
            </Button>
            <Button
              size="sm"
              disabled={selectedGalleryCount === 0 || galleryInstalling}
              onClick={installGalleryItems}
            >
              {galleryInstalling ? (
                <><LoaderCircle className="w-3.5 h-3.5 mr-1.5 animate-spin" /> Installing…</>
              ) : (
                <><Download className="w-3.5 h-3.5 mr-1.5" /> Install {selectedGalleryCount} Selected</>
              )}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* ─── Lightbox Preview Dialog (proper Radix dialog with X + Escape) ─── */}
      <Dialog
        open={lightboxOpen}
        onOpenChange={(open) => { if (!open) closeLightbox(); }}
      >
        <DialogContent
          className="p-0 overflow-hidden border-0 bg-background/95 backdrop-blur"
          style={{
            width: 'min(96vw, 1400px)',
            maxWidth: 'min(96vw, 1400px)',
            maxHeight: 'calc(100vh - 2rem)',
          }}
          onEscapeKeyDown={(e) => { e.preventDefault(); closeLightbox(); }}
        >
          <DialogHeader className="px-5 pt-4 pb-2">
            <DialogTitle className="text-sm font-medium truncate pr-8">
              {lightboxName || 'Preview'}
            </DialogTitle>
            <DialogDescription className="sr-only">
              Enlarged preview of the selected image or video file.
            </DialogDescription>
          </DialogHeader>
          <div className="px-5 pb-5 flex items-center justify-center" style={{ maxHeight: 'calc(100vh - 6rem)' }}>
            {lightboxUrl && lightboxType === 'video' ? (
              <video
                src={lightboxUrl}
                controls
                autoPlay
                className="max-w-full rounded-lg"
                style={{ maxHeight: 'calc(100vh - 8rem)' }}
              />
            ) : lightboxUrl ? (
              <img
                src={lightboxUrl}
                alt={lightboxName || 'Preview'}
                className="max-w-full object-contain rounded-lg"
                style={{ maxHeight: 'calc(100vh - 8rem)' }}
              />
            ) : null}
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={downloadDialogOpen} onOpenChange={(open) => { if (!open) cancelDownload(); }}>
        <DialogContent className="max-w-md w-[min(92vw,28rem)] p-0 overflow-hidden">
          <DialogHeader className="px-5 pt-5 pb-3">
            <DialogTitle className="text-base">Downloading Theme Media</DialogTitle>
            <DialogDescription>
              Downloads stay centered here while files are fetched, timer delays are counted down, and preview extraction finishes.
            </DialogDescription>
          </DialogHeader>
          <div className="px-5 pb-5 space-y-4">
            <div className="rounded-lg border border-border bg-muted/40 p-4 space-y-3">
              <div className="flex items-center gap-3">
                <LoaderCircle className="w-4 h-4 animate-spin text-primary shrink-0" />
                <span className="text-sm flex-1">{downloadProgress || 'Preparing download…'}</span>
              </div>
              {downloadPercent != null && (
                <Progress value={downloadPercent} className="h-2" />
              )}
              {countdownRemaining > 0 && (
                <div className="text-xs text-amber-600 flex items-center gap-2">
                  <Timer className="w-3.5 h-3.5" />
                  Timer running: {countdownRemaining}s remaining
                </div>
              )}
            </div>
            <DialogFooter className="px-0">
              <Button variant="outline" onClick={cancelDownload}>
                <XCircle className="w-4 h-4 mr-2" /> Cancel
              </Button>
            </DialogFooter>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
