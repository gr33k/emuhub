import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Progress } from '@/components/ui/progress';
import PlatformIcon from '@/components/PlatformIcon';
import { Link } from 'react-router-dom';

const API_BASE = import.meta.env.VITE_API_BASE || '';
const ENDPOINT = `${API_BASE}/api/admin/switch-preflight`;

type Status = 'NAS_NAMES_PRESENT' | 'IMAGE_TICKET_PRESENT' | 'MISSING_KEY_AREA_NAMES' | 'MISSING_TITLE_KEYS'
  | 'TITLE_KEYS_UNKNOWN' | 'AMBIGUOUS_TITLE_KEYS' | 'DERIVATION_UNVERIFIED' | 'UNCLASSIFIED' | 'KEYS_UNAVAILABLE';

interface Game {
  gameKey: string;
  title: string;
  sourceFile: string;
  status: Status;
  reason?: string;
  ncaHeaders?: number;
  keyAreaRequirements?: number;
  missingKeyAreaNames?: number;
  derivationUnverified?: number;
  rightsIdCount?: number;
  matchedTitleKeyNames?: number;
  embeddedTicketRights?: number;
  missingTitleKeyNames?: number | null;
  ambiguousTitleKeyNames?: number;
}
interface Inventory {
  catalogRows: number;
  inspectedRows: number;
  reusedRows?: number;
  truncated: boolean;
  keyReady?: boolean;
  keyIssue?: string | null;
  summary: Record<string, number>;
  games: Game[];
  checkedAt?: string;
  retained?: boolean;
}
interface PreparedResult {
  gameKey: string;
  reportId: string;
}

const LABELS: Record<Status, string> = {
  NAS_NAMES_PRESENT: 'Required key entries found',
  IMAGE_TICKET_PRESENT: 'Matching game ticket found; launch unverified',
  MISSING_KEY_AREA_NAMES: 'Update prod.keys',
  MISSING_TITLE_KEYS: 'Add missing title.keys entries',
  TITLE_KEYS_UNKNOWN: 'Upload title.keys to check this game',
  AMBIGUOUS_TITLE_KEYS: 'Resolve duplicate title.keys entries',
  DERIVATION_UNVERIFIED: 'Key derivation needs validation',
  UNCLASSIFIED: 'Image could not be inspected',
  KEYS_UNAVAILABLE: 'EmuHub Switch keys unavailable',
};

const NEXT_STEPS: Record<Status, string> = {
  NAS_NAMES_PRESENT: 'The required key names are present in EmuHub. This is a readiness check, not proof of decryption, transfer, or gameplay.',
  IMAGE_TICKET_PRESENT: 'This NSP or XCI contains a common ticket matching the required rights. The installed core can import it. This does not prove decryption, transfer, or gameplay.',
  MISSING_KEY_AREA_NAMES: 'EmuHub prod.keys is missing a required key-area entry. Import your own current Switch keys in BIOS Manager, then rescan.',
  MISSING_TITLE_KEYS: 'EmuHub title.keys has no matching entry for this game. Import your own matching title keys in BIOS Manager, then rescan.',
  TITLE_KEYS_UNKNOWN: 'No title.keys file is available, so rights coverage cannot be checked. Import your own title.keys and rescan.',
  AMBIGUOUS_TITLE_KEYS: 'The same title-key name appears more than once. Resolve the duplicates in your private key file before continuing.',
  DERIVATION_UNVERIFIED: 'The scanner cannot establish key derivation from these headers. This game needs a deeper platform-specific check.',
  UNCLASSIFIED: 'This image could not be classified safely. Check its format and source file before retrying.',
  KEYS_UNAVAILABLE: 'Import your own valid Switch keys in BIOS Manager, then rescan.',
};

export default function SwitchPs5PreflightPanel({ scanVersion }: { scanVersion: string | null }) {
  const [inventory, setInventory] = useState<Inventory | null>(null);
  const [selectedKey, setSelectedKey] = useState('');
  const [prepared, setPrepared] = useState<PreparedResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [progress, setProgress] = useState({ inspectedRows: 0, catalogRows: 0 });
  const [preparing, setPreparing] = useState(false);
  const [error, setError] = useState('');
  const [refreshVersion, setRefreshVersion] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setProgress({ inspectedRows: 0, catalogRows: 0 });
    setError('');
    fetch(`${ENDPOINT}?stream=1${refreshVersion > 0 ? '&refresh=1' : ''}`, { cache: 'no-store', signal: controller.signal })
      .then(async response => {
        if (response.status === 404) throw new Error('This admin service does not include Switch preflight yet.');
        let data: Inventory & { success?: boolean; message?: string };
        if (!response.headers.get('Content-Type')?.includes('text/event-stream') || !response.body) {
          data = await response.json().catch(() => ({} as typeof data));
        } else {
          const reader = response.body.getReader();
          const decoder = new TextDecoder();
          let buffer = '';
          let result: typeof data | undefined;
          while (true) {
            const { done, value } = await reader.read();
            buffer += decoder.decode(value || new Uint8Array(), { stream: !done });
            const events = buffer.split('\n\n');
            buffer = events.pop() || '';
            for (const event of events) {
              const type = /^event: (.+)$/m.exec(event)?.[1];
              const payload = /^data: (.+)$/m.exec(event)?.[1];
              if (!payload) continue;
              const parsed = JSON.parse(payload);
              if (type === 'progress' && !controller.signal.aborted) setProgress(parsed);
              if (type === 'result') result = parsed;
              if (type === 'error') throw new Error(parsed.message || 'Could not load Switch preflight.');
            }
            if (done) break;
          }
          if (!result) throw new Error('Switch preflight ended without a result.');
          data = result;
        }
        if (!response.ok || !data.success) throw new Error(data.message || 'Could not load Switch preflight.');
        return data as Inventory;
      })
      .then(data => {
        if (controller.signal.aborted) return;
        setInventory(data);
        setSelectedKey(current => data.games.some(game => game.gameKey === current) ? current : data.games[0]?.gameKey || '');
        setPrepared(null);
      })
      .catch(cause => {
        if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : 'Could not load Switch preflight.');
      })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [scanVersion, refreshVersion]);

  const selected = inventory?.games.find(game => game.gameKey === selectedKey);
  const prepare = async () => {
    if (!selected || !['NAS_NAMES_PRESENT', 'IMAGE_TICKET_PRESENT'].includes(selected.status) || preparing) return;
    setPreparing(true);
    setPrepared(null);
    setError('');
    try {
      const response = await fetch(`${ENDPOINT}/selected`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ gameKey: selected.gameKey }),
      });
      const data = await response.json();
      if (!response.ok || !data.success || !data.prepared) {
        throw new Error(data.message || data.game?.status || 'Selected game preflight did not pass.');
      }
      setPrepared({ gameKey: selected.gameKey, reportId: data.reportId });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not save readiness report.');
    } finally {
      setPreparing(false);
    }
  };

  return (
    <section className="min-w-0 space-y-3 rounded-lg border border-border bg-muted/15 p-3 text-sm" aria-label="Switch preflight">
      <div className="flex items-center justify-between gap-2">
        <h3 className="flex items-center gap-2 font-medium"><PlatformIcon systemId="switch" />Switch game preflight</h3>
        <Button type="button" size="sm" variant="outline" disabled={loading || preparing}
          onClick={() => setRefreshVersion(current => current + 1)}>Rescan inventory</Button>
      </div>
      <p className="text-xs leading-relaxed text-muted-foreground">
        Checks XCI/NSP headers, private EmuHub Switch key names and embedded game tickets. Results stay here until you rescan.
        This check cannot create missing keys or verify keys installed on a client, decryption, transfer, or gameplay.
      </p>
      {loading && <div role="status" className="space-y-1 text-xs text-muted-foreground">
        <div>Checking Switch headers: {progress.inspectedRows} of {progress.catalogRows || '…'} games</div>
        <Progress value={progress.catalogRows ? Math.round(progress.inspectedRows / progress.catalogRows * 100) : 0} className="h-2" />
      </div>}
      {error && <p role="alert" className="text-xs text-destructive">{error}</p>}
      {inventory?.keyReady === false && (
        <div role="status" className="space-y-1 rounded border border-amber-500/30 bg-amber-500/5 p-2 text-xs">
          <p className="font-medium text-amber-300">EmuHub needs a valid Switch prod.keys to check these games.</p>
          <p className="text-muted-foreground">The private key file is missing or unreadable ({inventory.keyIssue || 'keys unavailable'}). {inventory.catalogRows} games remain unchecked. Some also need title.keys.</p>
          <Link to="/bios" className="inline-block font-medium text-primary underline underline-offset-2">Open BIOS Manager to upload Switch keys</Link>
        </div>
      )}
      {inventory?.keyReady !== false && inventory && <>
        <p className="text-xs text-muted-foreground">
          Checked {inventory.inspectedRows} of {inventory.catalogRows} games.
          {inventory.truncated ? ` ${inventory.catalogRows - inventory.inspectedRows} remain unchecked after the safety time limit; rescan to retry.` : ''}
          {' '}{inventory.summary.NAS_NAMES_PRESENT || 0} have the required key entries; {inventory.summary.IMAGE_TICKET_PRESENT || 0} have matching game tickets (neither verifies gameplay).
          {inventory.reusedRows ? ` ${inventory.reusedRows} unchanged results reused.` : ''}
          {inventory.checkedAt ? ` Last checked ${new Date(inventory.checkedAt).toLocaleString()}.` : ''}
        </p>
        <div className="flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-muted-foreground" aria-label="Preflight status breakdown">
          {Object.entries(inventory.summary).filter(([, count]) => count > 0).map(([status, count]) =>
            <span key={status}>{LABELS[status as Status] || status}: {count}</span>)}
        </div>
        {(inventory.summary.TITLE_KEYS_UNKNOWN || 0) > 0 && <p className="text-xs text-amber-300">{inventory.summary.TITLE_KEYS_UNKNOWN} games need title.keys to check rights coverage. Upload them in BIOS Manager, then refresh this inventory.</p>}
        {inventory.games.length > 0 && <>
        <label className="block text-xs" htmlFor="switch-ps5-selected-game">Inspect a game</label>
        <select id="switch-ps5-selected-game" className="w-full rounded border border-border bg-background p-2 text-xs"
          value={selectedKey} onChange={event => { setSelectedKey(event.target.value); setPrepared(null); }}>
          {inventory.games.map(game => <option key={game.gameKey} value={game.gameKey}>{game.title}</option>)}
        </select>
        {selected && <div className="space-y-1 rounded border border-border/60 p-2 text-xs">
          <p className="font-medium">{selected.title}: {LABELS[selected.status]}</p>
          <p className="break-all text-muted-foreground">{selected.sourceFile}</p>
          <p className="text-muted-foreground">{NEXT_STEPS[selected.status]}</p>
          {selected.ncaHeaders !== undefined && <p>Inspected {selected.ncaHeaders} content headers. EmuHub found {selected.matchedTitleKeyNames || 0} matching title-key entries and {selected.embeddedTicketRights || 0} matching game tickets.</p>}
          {!['NAS_NAMES_PRESENT', 'IMAGE_TICKET_PRESENT'].includes(selected.status) && <Link to="/bios" className="font-medium text-primary underline underline-offset-2">Review Switch keys in BIOS Manager</Link>}
        </div>}
        <Button type="button" size="sm" className="w-full" disabled={preparing || loading || !['NAS_NAMES_PRESENT', 'IMAGE_TICKET_PRESENT'].includes(selected?.status || '')}
          onClick={() => void prepare()}>
          {preparing ? 'Saving report…' : 'Save readiness report'}
        </Button>
        {prepared?.gameKey === selectedKey && <p role="status" className="text-xs text-amber-300">
          Private readiness report saved ({prepared.reportId}). Client installation, verified transfer and gameplay are separate steps.
        </p>}
        </>}
        <details className="border-t border-border/60 pt-2 text-xs">
          <summary className="cursor-pointer font-medium">All inventoried games ({inventory.games.length})</summary>
          <ul className="mt-2 max-h-64 space-y-1 overflow-y-auto">
            {inventory.games.map(game => <li key={game.gameKey} className="flex justify-between gap-2 border-b border-border/40 py-1">
              <span className="min-w-0 truncate">{game.title}</span>
              <span className="shrink-0 text-muted-foreground">{LABELS[game.status]}</span>
            </li>)}
          </ul>
        </details>
      </>}
    </section>
  );
}
