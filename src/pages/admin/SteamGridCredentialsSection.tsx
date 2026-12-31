import { useEffect, useState } from 'react';
import { KeyRound } from 'lucide-react';
import { API_BASE } from '@/config/api';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog';

const endpoint = `${API_BASE}/api/admin/steamgriddb-credentials`;

export default function SteamGridCredentialsSection() {
  const [saved, setSaved] = useState<boolean | null>(null);
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [confirm, setConfirm] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    fetch(endpoint, { cache: 'no-store', signal: controller.signal })
      .then(async response => {
        if (!response.ok) throw new Error();
        const { configured } = await response.json();
        if (typeof configured !== 'boolean') throw new Error();
        if (!controller.signal.aborted) setSaved(configured);
      })
      .catch(() => { if (!controller.signal.aborted) setNotice('Unable to read SteamGridDB key status.'); });
    return () => controller.abort();
  }, []);

  const key = draft.trim();
  const disabled = busy || saved === null;
  async function send(method: 'POST' | 'PUT' | 'DELETE') {
    setBusy(true);
    setNotice('');
    try {
      const response = await fetch(endpoint + (method === 'POST' ? '/test' : ''), {
        method, cache: 'no-store', redirect: 'error',
        headers: { 'Content-Type': 'application/json', 'X-EmuHub-Credentials': 'manage' },
        body: JSON.stringify(method !== 'DELETE' && key ? { apiKey: key } : {}),
      });
      if (!response.ok) throw new Error();
      const result = await response.json();
      if (method === 'POST') {
        if (result.verified !== true) throw new Error();
        setNotice(key ? 'Connection verified. New key not saved.' : 'Connection verified with the saved key.');
      } else {
        if (result.configured !== (method === 'PUT')) throw new Error();
        setSaved(result.configured);
        setDraft('');
        setNotice(method === 'PUT' ? 'SteamGridDB key saved.' : 'SteamGridDB key cleared.');
      }
    } catch {
      setNotice(method === 'POST' ? 'SteamGridDB test failed. Check your key and connection.'
        : 'Unable to update SteamGridDB. Reload to check the saved status.');
    } finally {
      setBusy(false);
      setConfirm(false);
    }
  }

  return (
    <section className="overflow-hidden rounded-lg border border-border bg-card">
      <h2 className="flex h-10 items-center gap-2 border-b border-border px-3.5 text-sm font-semibold tracking-tight text-foreground">
        <KeyRound className="h-3.5 w-3.5 text-muted-foreground" />SteamGridDB
      </h2>
      <div className="flex min-h-[58px] flex-col gap-2 border-b border-border/60 px-3.5 py-3 sm:flex-row sm:items-center sm:justify-between sm:gap-5">
        <div>
          <label htmlFor="steamgrid-key" className="text-xs font-semibold">SteamGridDB API key</label>
          <p className="mt-0.5 text-[11px] text-muted-foreground">
            {saved === null ? 'Checking saved status...' : saved ? 'Key saved. Leave blank to keep it.' : 'No key saved.'}
            {' '}Used to find missing wheel logos.
          </p>
        </div>
        <Input id="steamgrid-key" type="password" autoComplete="new-password" maxLength={128}
          disabled={disabled} value={draft} placeholder={saved ? 'Enter a replacement key' : 'API key'}
          onChange={event => { setDraft(event.target.value); setNotice(''); }} className="h-8 w-full text-sm sm:w-72" />
      </div>
      <div className="flex flex-wrap items-center gap-2 px-3.5 py-3">
        <Button type="button" size="sm" disabled={disabled || !key} onClick={() => send('PUT')}>Save key</Button>
        <Button type="button" size="sm" variant="outline" disabled={disabled || (!saved && !key)}
          onClick={() => send('POST')}>Test connection</Button>
        <Button type="button" size="sm" variant="outline" disabled={disabled || !saved}
          onClick={() => setConfirm(true)}>Clear key</Button>
        <span role="status" className="text-xs text-muted-foreground">{busy ? 'Working...' : notice}</span>
      </div>
      <AlertDialog open={confirm} onOpenChange={setConfirm}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Clear SteamGridDB key?</AlertDialogTitle>
            <AlertDialogDescription>New lookups will skip SteamGridDB. Existing artwork stays in place.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={busy}>Cancel</AlertDialogCancel>
            <AlertDialogAction disabled={busy} onClick={event => { event.preventDefault(); void send('DELETE'); }}>
              Clear saved key
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  );
}
