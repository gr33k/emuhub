import { useEffect, useState } from 'react';
import { Copy, Download, ExternalLink, Sparkles } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { toast } from '@/hooks/use-toast';
import { buildThemePrompt, suggestThemePromptContext, type ThemePromptKind } from '@/lib/themePrompts';

const API_BASE = import.meta.env.VITE_API_BASE || '';
const KINDS: Array<{ kind: ThemePromptKind; label: string }> = [
  { kind: 'background', label: 'Background' },
  { kind: 'logo', label: 'Wheel logo' },
  { kind: 'video', label: 'Video' },
];
const ASSET_TYPE: Record<ThemePromptKind, string> = {
  background: 'backgrounds',
  logo: 'logos',
  video: 'videos',
};

interface ThemePromptGeneratorProps {
  systemId: string;
  systemName: string;
  logoRegion?: string;
  availableReferences: Record<string, boolean>;
  onDownloadReference: (type: string) => void;
}

export default function ThemePromptGenerator({
  systemId,
  systemName,
  logoRegion,
  availableReferences,
  onDownloadReference,
}: ThemePromptGeneratorProps) {
  const initial = suggestThemePromptContext(systemId, null, logoRegion);
  const [open, setOpen] = useState(false);
  const [kind, setKind] = useState<ThemePromptKind>('background');
  const [releaseYear, setReleaseYear] = useState(initial.releaseYear);
  const [market, setMarket] = useState(initial.market);
  const [room, setRoom] = useState(initial.room);
  const [featuredGames, setFeaturedGames] = useState(initial.featuredGames);
  const hasReference = availableReferences[ASSET_TYPE[kind]] === true;

  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    fetch(`${API_BASE}/api/systems`, { signal: controller.signal })
      .then((response) => response.ok ? response.json() : [])
      .then((systems: Array<{ id: string; firstReleaseYear?: number | null }>) => {
        const year = systems.find((system) => system.id === systemId)?.firstReleaseYear;
        if (!year) return;
        const suggested = suggestThemePromptContext(systemId, year, logoRegion);
        setReleaseYear((current) => current || suggested.releaseYear);
        setRoom((current) => current === initial.room ? suggested.room : current);
      })
      .catch(() => {});
    return () => controller.abort();
  }, [open, systemId, logoRegion, initial.room]);

  const prompt = buildThemePrompt({
    kind,
    systemId,
    systemName,
    releaseYear,
    market,
    room,
    featuredGames,
    hasReference,
  });

  const copyPrompt = async () => {
    try {
      await navigator.clipboard.writeText(prompt);
      toast({ title: 'Prompt copied', description: 'Paste it into ChatGPT or another image/video tool.' });
    } catch {
      toast({ title: 'Clipboard unavailable', description: 'Select and copy the prompt below instead.', variant: 'destructive' });
    }
  };

  return (
    <>
      <Button type="button" variant="outline" size="sm" className="h-8 gap-1.5 text-xs" onClick={() => setOpen(true)}>
        <Sparkles className="h-3.5 w-3.5" /> Create prompt
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[90vh] max-w-3xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Make art for {systemName}</DialogTitle>
            <DialogDescription>
              Build a copyable prompt for a background, wheel logo, or system video. Nothing is generated or uploaded automatically.
            </DialogDescription>
          </DialogHeader>

          <div className="flex flex-wrap gap-2" role="group" aria-label="Prompt type">
            {KINDS.map((option) => (
              <Button
                key={option.kind}
                type="button"
                size="sm"
                variant={kind === option.kind ? 'default' : 'outline'}
                onClick={() => setKind(option.kind)}
                aria-pressed={kind === option.kind}
              >
                {option.label}
              </Button>
            ))}
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="theme-prompt-year">Release era / year</Label>
              <Input id="theme-prompt-year" value={releaseYear} onChange={(event) => setReleaseYear(event.target.value)} placeholder="e.g. 1985 or mid-1980s" />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="theme-prompt-market">Market / country</Label>
              <Input id="theme-prompt-market" value={market} onChange={(event) => setMarket(event.target.value)} placeholder="e.g. Japan, United Kingdom, United States" />
            </div>
            {kind === 'background' && (
              <div className="space-y-1.5 sm:col-span-2">
                <Label htmlFor="theme-prompt-room">Room and mood</Label>
                <Input id="theme-prompt-room" value={room} onChange={(event) => setRoom(event.target.value)} placeholder="e.g. lived-in 1990s bedroom" />
              </div>
            )}
            {kind !== 'logo' && (
              <div className="space-y-1.5 sm:col-span-2">
                <Label htmlFor="theme-prompt-games">Featured games or characters</Label>
                <Input id="theme-prompt-games" value={featuredGames} onChange={(event) => setFeaturedGames(event.target.value)} placeholder="Optional: games you want represented" />
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border/70 bg-muted/30 p-3 text-xs">
            <span className="text-muted-foreground">
              {hasReference
                ? 'For a closer match, download the current asset and attach it with the prompt.'
                : 'No current asset is available for this type. Add a hardware or style reference if you have one.'}
            </span>
            {hasReference && (
              <Button type="button" variant="outline" size="sm" className="h-7 gap-1.5 text-xs" onClick={() => onDownloadReference(ASSET_TYPE[kind])}>
                <Download className="h-3.5 w-3.5" /> Download reference
              </Button>
            )}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="theme-generated-prompt">Your prompt</Label>
            <Textarea id="theme-generated-prompt" readOnly value={prompt} className="min-h-64 resize-y font-mono text-xs leading-relaxed" />
          </div>
          <div className="flex flex-wrap items-center justify-end gap-2">
            <Button type="button" variant="outline" size="sm" onClick={() => window.open('https://chatgpt.com/', '_blank', 'noopener,noreferrer')}>
              <ExternalLink className="mr-1.5 h-3.5 w-3.5" /> Open ChatGPT
            </Button>
            <Button type="button" size="sm" onClick={copyPrompt}>
              <Copy className="mr-1.5 h-3.5 w-3.5" /> Copy prompt
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
