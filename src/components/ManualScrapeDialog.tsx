import { useState, useCallback, useEffect } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Search, Download, Check, X, Loader2, SearchX } from 'lucide-react';
import { toast } from '@/hooks/use-toast';
import { getAllSystems } from '@/config/systems';
import SystemSelectLabel from '@/components/SystemSelectLabel';

const API_BASE = import.meta.env.VITE_API_BASE || '';

interface SearchResult {
  id: string;
  title: string;
  system: string;
  systemId: string;
  thumbnail: string;
  year: string;
}

interface ManualScrapeDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  systemId: string;
  gameName: string;
  gameTitle: string;
  onComplete: () => void;
}

const MANUAL_SCRAPE_EXTRA_SYSTEMS = [
  { id: 'ss:136', name: 'Win 3.x (ScreenScraper only)' },
  { id: 'ss:137', name: 'Win 9x (ScreenScraper only)' },
  { id: 'ss:138', name: 'Windows (ScreenScraper only)' },
];

const SYSTEM_OPTIONS = [
  ...getAllSystems().map(s => ({ id: s.id, name: s.name })),
  ...MANUAL_SCRAPE_EXTRA_SYSTEMS,
].sort((a, b) => a.name.localeCompare(b.name));

export default function ManualScrapeDialog({ open, onOpenChange, systemId, gameName, gameTitle, onComplete }: ManualScrapeDialogProps) {
  const [query, setQuery] = useState(gameTitle);
  const [selectedSystem, setSelectedSystem] = useState(systemId);
  const [results, setResults] = useState<SearchResult[]>([]);
  const [searching, setSearching] = useState(false);
  const [downloading, setDownloading] = useState<string | null>(null);
  const [downloaded, setDownloaded] = useState<string | null>(null);
  const [searchedOnce, setSearchedOnce] = useState(false);

  // Reset state when dialog opens with new game
  useEffect(() => {
    if (open) {
      setQuery(gameTitle);
      setSelectedSystem(systemId);
      setResults([]);
      setSearchedOnce(false);
      setDownloaded(null);
    }
  }, [open, gameTitle, systemId]);

  const handleSearch = useCallback(async () => {
    if (!query.trim()) return;
    setSearching(true);
    setResults([]);
    setDownloaded(null);
    setSearchedOnce(false);
    try {
      const res = await fetch(`${API_BASE}/api/admin/search-game`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ systemId: selectedSystem, query: query.trim() }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Search failed');
      setResults(data.results || []);
      setSearchedOnce(true);
    } catch (err) {
      toast({ title: 'Search failed', description: err instanceof Error ? err.message : 'Unknown error', variant: 'destructive' });
      setSearchedOnce(true);
    } finally {
      setSearching(false);
    }
  }, [query, selectedSystem]);

  const handleSelect = useCallback(async (result: SearchResult) => {
    setDownloading(result.id);
    try {
      const boxArtStyle = localStorage.getItem('screenscraper_box_art_style') || '3d';
      const res = await fetch(`${API_BASE}/api/admin/scrape-game-by-id`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          systemId,
          gameName,
          gameId: result.id,
          boxArtStyle,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Download failed');

      const r = data.results || {};
      const ok = Object.values(r).filter(v => v === 'ok').length;
      const failed = Object.values(r).filter(v => v === 'fail' || v === 'not_found').length;

      setDownloaded(result.id);
      toast({
        title: 'Media downloaded',
        description: `${ok} media file(s) saved${failed > 0 ? `, ${failed} not available` : ''}.`,
      });
      onComplete();
    } catch (err) {
      toast({ title: 'Download failed', description: err instanceof Error ? err.message : 'Unknown error', variant: 'destructive' });
    } finally {
      setDownloading(null);
    }
  }, [systemId, gameName, onComplete]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle className="text-base">Manual Scrape — {gameTitle}</DialogTitle>
        </DialogHeader>

        <div className="space-y-2">
          <Select value={selectedSystem} onValueChange={setSelectedSystem}>
            <SelectTrigger className="h-9 text-sm">
              {selectedSystem ? (
                selectedSystem.startsWith('ss:') ? (
                  <span className="truncate">{SYSTEM_OPTIONS.find((system) => system.id === selectedSystem)?.name || selectedSystem}</span>
                ) : (
                  <SystemSelectLabel
                    systemId={selectedSystem}
                    label={SYSTEM_OPTIONS.find((system) => system.id === selectedSystem)?.name || selectedSystem}
                    iconClassName="w-8 h-8"
                  />
                )
              ) : (
                <SelectValue placeholder="Select platform…" />
              )}
            </SelectTrigger>
            <SelectContent>
              {SYSTEM_OPTIONS.map((s) => (
                <SelectItem key={s.id} value={s.id}>
                  {s.id.startsWith('ss:') ? s.name : <SystemSelectLabel systemId={s.id} label={s.name} iconClassName="w-8 h-8" />}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          <div className="flex gap-2">
            <Input
              value={query}
              onChange={e => setQuery(e.target.value)}
              placeholder="Search game name…"
              className="h-9 text-sm"
              onKeyDown={e => e.key === 'Enter' && handleSearch()}
            />
            <Button size="sm" aria-label="Search ScreenScraper" onClick={handleSearch} disabled={searching} className="h-9 px-3">
              {searching ? <Loader2 className="w-4 h-4 animate-spin" /> : <Search className="w-4 h-4" />}
            </Button>
          </div>
        </div>

        {results.length > 0 && (
          <div className="max-h-[350px] overflow-y-auto space-y-1 mt-2">
            {results.map(r => (
              <div
                key={r.id}
                className="flex items-center gap-3 p-2 rounded-md border border-border hover:bg-muted/40 transition-colors"
              >
                {r.thumbnail ? (
                  <img src={r.thumbnail} alt="" loading="lazy" decoding="async" className="w-12 h-12 object-contain rounded bg-muted shrink-0" />
                ) : (
                  <div className="w-12 h-12 rounded bg-muted shrink-0" />
                )}
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium truncate">{r.title}</p>
                  <p className="text-xs text-muted-foreground truncate">
                    {r.system}{r.year ? ` · ${r.year}` : ''}
                  </p>
                </div>
                <Button
                  size="sm"
                  variant={downloaded === r.id ? 'default' : 'outline'}
                  className="h-8 px-2 shrink-0"
                  aria-label={`Download media for ${r.title}`}
                  disabled={downloading !== null}
                  onClick={() => handleSelect(r)}
                >
                  {downloading === r.id ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : downloaded === r.id ? (
                    <Check className="w-3.5 h-3.5" />
                  ) : (
                    <Download className="w-3.5 h-3.5" />
                  )}
                </Button>
              </div>
            ))}
          </div>
        )}

        {searchedOnce && results.length === 0 && !searching && (
          <div className="flex flex-col items-center justify-center py-8 text-sm text-muted-foreground gap-2">
            <SearchX className="w-8 h-8 text-muted-foreground/50" />
            <p className="font-medium">No Results Found</p>
            <p className="text-xs text-center max-w-[280px]">
              Try a different search term or change the platform above.
            </p>
          </div>
        )}

        {searching && (
          <div className="flex items-center justify-center py-8 text-sm text-muted-foreground gap-2">
            <Loader2 className="w-4 h-4 animate-spin" />
            Searching ScreenScraper…
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
