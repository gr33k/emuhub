import { useCallback, useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Progress } from '@/components/ui/progress';
import PlatformIcon from '@/components/PlatformIcon';

const API_BASE = import.meta.env.VITE_API_BASE || '';

interface Game {
  gameKey: string;
  title: string;
  sourceFile: string;
  state: 'ready' | 'converted' | 'encrypted' | 'package' | 'unsupported' | 'failed';
  message?: string;
}
interface Job {
  status: string;
  completed: number;
  total: number;
  current?: string;
  results?: Array<{ sourceFile: string; state: string; message?: string }>;
}

export default function ThreeDSConversionPanel({ scanVersion }: { scanVersion: string | null }) {
  const [games, setGames] = useState<Game[]>([]);
  const [job, setJob] = useState<Job>({ status: 'idle', completed: 0, total: 0 });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [hasLoaded, setHasLoaded] = useState(false);
  const refresh = useCallback(async () => {
    try {
      const response = await fetch(`${API_BASE}/api/admin/3ds-decryption`, { cache: 'no-store' });
      const data = await response.json();
      if (!response.ok || !data.success) throw new Error(data.message || 'Could not load 3DS conversion status.');
      setGames(data.games || []);
      setJob(data.job || { status: 'idle', completed: 0, total: 0 });
      setError('');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setHasLoaded(true);
    }
  }, []);
  useEffect(() => { void refresh(); }, [refresh, scanVersion]);
  useEffect(() => {
    if (job.status !== 'running') return;
    const timer = window.setInterval(() => { void refresh(); }, 2000);
    return () => window.clearInterval(timer);
  }, [job.status, refresh]);
  const start = async (gameKeys?: string[]) => {
    setBusy(true);
    setError('');
    try {
      const response = await fetch(`${API_BASE}/api/admin/3ds-decryption`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(gameKeys ? { gameKeys } : {}),
      });
      const data = await response.json();
      if (!response.ok || !data.success) throw new Error(data.message || 'Could not start 3DS conversion.');
      await refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally { setBusy(false); }
  };
  const pending = games.filter(game => game.state === 'encrypted' || game.state === 'package');
  const pendingBatch = pending.slice(0, 256);
  const readyCount = games.filter(game => game.state === 'ready' || game.state === 'converted').length;
  const running = job.status === 'running';
  return (
    <section className="min-w-0 space-y-3 rounded-lg border border-border bg-muted/15 p-3 text-sm" aria-label="3DS conversion">
      <div className="flex items-center justify-between gap-2">
        <h3 className="flex items-center gap-2 font-medium"><PlatformIcon systemId="3ds" />3DS Prepare</h3>
        <span className="shrink-0 font-mono text-[10px] text-muted-foreground">{hasLoaded ? `${readyCount}/${games.length} ready` : 'Checking…'}</span>
      </div>
      <p className="text-xs leading-relaxed text-muted-foreground">Prepare supported 3DS backups for a launch attempt. Originals stay untouched; ready does not guarantee a game will run.</p>
      <Button type="button" size="sm" className="h-8 w-full" disabled={!hasLoaded || busy || running || pending.length === 0} onClick={() => void start(pendingBatch.map(game => game.gameKey))}>
        {pending.length > pendingBatch.length ? `Prepare next ${pendingBatch.length} of ${pending.length}` : `Prepare pending (${pending.length})`}
      </Button>
      {running && <div className="space-y-1 text-xs" role="status">
        <div>Converting {job.completed + 1} of {job.total}: {job.current || 'Preparing…'}</div>
        <Progress value={job.total ? Math.round((job.completed / job.total) * 100) : 0} className="h-2" />
      </div>}
      {job.status === 'interrupted' && <p className="text-xs text-amber-400">The previous job stopped with the server. Start the batch again to continue; verified copies are reused.</p>}
      {job.status === 'completed-with-errors' && <p className="text-xs text-amber-400">Some games could not be converted. Review the rows below and retry those titles.</p>}
      {error && <p className="text-xs text-destructive" role="alert">{error}</p>}
      {!hasLoaded && <p className="text-xs text-muted-foreground" role="status">Checking 3DS files…</p>}
      {hasLoaded && games.length === 0 && !error && <p className="text-xs text-muted-foreground">Scan Nintendo 3DS games first.</p>}
      {games.length > 0 && <details className="border-t border-border/60 pt-2 text-xs">
        <summary className="flex cursor-pointer justify-between gap-2 font-medium">Game files <span className="font-mono text-muted-foreground">{games.length}</span></summary>
        <div className="mt-2 max-h-64 space-y-1 overflow-y-auto">
        {games.map(game => {
          const failure = job.results?.find(result => result.sourceFile === game.sourceFile && result.state === 'failed');
          return <div key={game.gameKey} className="flex min-w-0 flex-wrap items-center gap-2 rounded border border-border/50 px-2 py-1.5">
            <span className="min-w-0 flex-1" title={game.sourceFile}>
              <span className="block truncate">{game.title}</span>
              {game.state === 'unsupported' && game.message && <span className="block text-[11px] text-muted-foreground">{game.message}</span>}
            </span>
            <span className="shrink-0 text-muted-foreground">{game.state === 'converted' ? 'Prepared' : game.state === 'ready' ? 'Ready' : game.state === 'encrypted' ? 'Encrypted' : game.state === 'package' ? `${game.sourceFile.split('.').pop()?.toUpperCase()} package` : game.state === 'unsupported' ? /GBA Virtual Console/i.test(game.message || '') ? 'GBA Virtual Console' : 'Unsupported format' : 'Check file'}</span>
            {(game.state === 'encrypted' || game.state === 'package' || (failure && game.state !== 'unsupported')) && <Button type="button" size="sm" variant="outline" className="h-7" disabled={busy || running} onClick={() => void start([game.gameKey])}>Prepare</Button>}
            {failure?.message && <span className="sr-only">{failure.message}</span>}
          </div>;
        })}
        </div>
      </details>}
      <details className="border-t border-border/60 pt-2 text-[11px] text-muted-foreground">
        <summary className="cursor-pointer font-medium">Formats and limitations</summary>
        <div className="mt-2 space-y-2 leading-relaxed">
          <p><strong className="text-foreground">Prepared here:</strong> encrypted .3ds/.cci cartridge images, single-content game .cia packages, and standalone .cxi/.app images. Decrypted cartridges and valid .3dsx homebrew need no conversion. Prepared copies keep the originals unchanged.</p>
          <p><strong className="text-foreground">Not ready in the browser path:</strong> multi-content, update, or DLC CIA installation; compressed .zcia/.zcci/.zcxi/.z3dsx; and .elf/.axf homebrew. Some of these work in newer native Azahar builds but are not qualified by this web preparation tool. GBA Virtual Console packages are explicitly rejected.</p>
          <p><strong className="text-foreground">Why a prepared game can still fail:</strong> this check verifies the file structure/decryption, not Azahar compatibility, required system content, browser memory/GPU behavior, or an actual first gameplay frame. Treat “Ready” as a launch candidate, not a playability pass.</p>
        </div>
      </details>
    </section>
  );
}
