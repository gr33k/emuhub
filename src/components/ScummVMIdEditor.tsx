import { useState, useEffect, useMemo, useRef } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Check, ChevronsUpDown, Pencil, RotateCcw } from 'lucide-react';
import { toast } from '@/hooks/use-toast';
import { cn } from '@/lib/utils';

const API_BASE = import.meta.env.VITE_API_BASE || '';

interface ScummVMGame {
  name: string;
  id: string;
  support: string;
}

interface ScummVMIdEditorProps {
  gameName: string;
  currentId: string;
  isOverride: boolean;
  onUpdated: () => void;
}

// Shared cache for official IDs
let _officialIdsCache: ScummVMGame[] | null = null;
let _officialIdsFetching = false;
const _officialIdsCallbacks: Array<(games: ScummVMGame[]) => void> = [];

function fetchOfficialIds(): Promise<ScummVMGame[]> {
  if (_officialIdsCache) return Promise.resolve(_officialIdsCache);
  return new Promise((resolve) => {
    _officialIdsCallbacks.push(resolve);
    if (_officialIdsFetching) return;
    _officialIdsFetching = true;
    fetch(`${API_BASE}/api/admin/scummvm-official-ids`)
      .then(r => r.json())
      .then(data => {
        _officialIdsCache = data.games || [];
        _officialIdsFetching = false;
        while (_officialIdsCallbacks.length) _officialIdsCallbacks.shift()!(_officialIdsCache!);
      })
      .catch(() => {
        _officialIdsFetching = false;
        while (_officialIdsCallbacks.length) _officialIdsCallbacks.shift()!([]);
      });
  });
}

export default function ScummVMIdEditor({ gameName, currentId, isOverride, onUpdated }: ScummVMIdEditorProps) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [officialIds, setOfficialIds] = useState<ScummVMGame[]>([]);
  const [saving, setSaving] = useState(false);
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (open && officialIds.length === 0) {
      fetchOfficialIds().then(setOfficialIds);
    }
  }, [open]);

  const filtered = useMemo(() => {
    if (!search) return officialIds.slice(0, 100);
    const q = search.toLowerCase();
    return officialIds
      .filter(g => g.id.toLowerCase().includes(q) || g.name.toLowerCase().includes(q))
      .slice(0, 100);
  }, [officialIds, search]);

  const saveOverride = async (newId: string) => {
    setSaving(true);
    try {
      const res = await fetch(`${API_BASE}/api/admin/scummvm-id-override`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ gameName, gameId: newId }),
      });
      if (!res.ok) throw new Error('Failed');
      toast({ title: 'ScummVM ID updated', description: `${gameName} → ${newId}` });
      setOpen(false);
      onUpdated();
    } catch {
      toast({ title: 'Failed to save', variant: 'destructive' });
    } finally {
      setSaving(false);
    }
  };

  const removeOverride = async () => {
    setSaving(true);
    try {
      const res = await fetch(`${API_BASE}/api/admin/scummvm-id-override`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ gameName, gameId: '' }),
      });
      if (!res.ok) throw new Error('Failed');
      toast({ title: 'Override removed', description: `${gameName} will use auto-detected ID` });
      setOpen(false);
      onUpdated();
    } catch {
      toast({ title: 'Failed to remove override', variant: 'destructive' });
    } finally {
      setSaving(false);
    }
  };

  const supportColor = (support: string) => {
    switch (support.toLowerCase()) {
      case 'excellent': return 'text-green-500';
      case 'good': return 'text-blue-400';
      case 'bugged': return 'text-yellow-500';
      case 'broken': return 'text-destructive';
      default: return 'text-muted-foreground';
    }
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          className={cn(
            'inline-flex items-center gap-1 text-[10px] font-mono px-1.5 py-0.5 rounded transition-colors max-w-[180px]',
            currentId
              ? isOverride
                ? 'bg-primary/15 text-primary hover:bg-primary/25 border border-primary/30'
                : 'bg-muted text-muted-foreground hover:bg-muted/80'
              : 'bg-destructive/10 text-destructive hover:bg-destructive/20'
          )}
          title={currentId ? `ScummVM ID: ${currentId}${isOverride ? ' (manual override)' : ' (auto-detected)'}` : 'No ScummVM ID detected — click to set'}
        >
          <span className="truncate">{currentId || 'no ID'}</span>
          <Pencil className="w-2.5 h-2.5 shrink-0 opacity-60" />
        </button>
      </PopoverTrigger>
      <PopoverContent className="w-[340px] p-0" align="start" side="bottom">
        <div className="p-2 border-b border-border space-y-1.5">
          <div className="flex items-center gap-2">
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by game name or ID…"
              className="h-7 text-xs"
              autoFocus
            />
            {isOverride && (
              <Button
                variant="ghost"
                size="sm"
                className="h-7 px-2 text-[10px] shrink-0"
                onClick={removeOverride}
                disabled={saving}
                title="Remove manual override and use auto-detected ID"
              >
                <RotateCcw className="w-3 h-3" />
              </Button>
            )}
          </div>
          {currentId && (
            <p className="text-[10px] text-muted-foreground">
              Current: <span className="font-mono font-medium text-foreground">{currentId}</span>
              {isOverride ? ' (override)' : ' (detected)'}
            </p>
          )}
          {isOverride && (
            <Button
              variant="destructive"
              size="sm"
              className="w-full h-7 text-xs"
              onClick={removeOverride}
              disabled={saving}
            >
              <RotateCcw className="w-3 h-3 mr-1" />
              Remove Override — Use Auto-Detected ID
            </Button>
          )}
        </div>
        <div ref={listRef} className="max-h-[240px] overflow-y-auto">
          {filtered.length === 0 && (
            <div className="p-3 text-center text-xs text-muted-foreground">
              {officialIds.length === 0 ? 'Loading ScummVM game list…' : 'No matches found'}
            </div>
          )}
          {/* Allow manual entry if search looks like an ID */}
          {search && search.includes(':') && !filtered.some(g => g.id === search) && (
            <button
              className="w-full flex items-center gap-2 px-3 py-1.5 text-xs hover:bg-muted/50 text-left border-b border-border/30"
              onClick={() => saveOverride(search)}
              disabled={saving}
            >
              <ChevronsUpDown className="w-3 h-3 text-muted-foreground shrink-0" />
              <span className="font-mono text-primary">{search}</span>
              <span className="text-muted-foreground ml-auto text-[10px]">custom</span>
            </button>
          )}
          {filtered.map((game) => (
            <button
              key={game.id}
              className={cn(
                'w-full flex items-center gap-2 px-3 py-1.5 text-xs hover:bg-muted/50 text-left',
                game.id === currentId && 'bg-primary/10'
              )}
              onClick={() => saveOverride(game.id)}
              disabled={saving}
            >
              {game.id === currentId ? (
                <Check className="w-3 h-3 text-primary shrink-0" />
              ) : (
                <div className="w-3 h-3 shrink-0" />
              )}
              <div className="min-w-0 flex-1">
                <div className="truncate text-foreground">{game.name}</div>
                <div className="font-mono text-[10px] text-muted-foreground">{game.id}</div>
              </div>
              <span className={cn('text-[10px] shrink-0', supportColor(game.support))}>
                {game.support}
              </span>
            </button>
          ))}
        </div>
      </PopoverContent>
    </Popover>
  );
}
