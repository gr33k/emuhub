import { useEffect, useState } from 'react';
import { KeyRound, Loader2 } from 'lucide-react';
import { API_BASE } from '@/config/api';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog';

type CredentialStatus = {
  clientIdConfigured: boolean;
  clientSecretConfigured: boolean;
  ready: boolean;
};

const endpoint = `${API_BASE}/api/admin/igdb-credentials`;

export default function IgdbCredentialsSection() {
  const [status, setStatus] = useState<CredentialStatus | null>(null);
  const [clientId, setClientId] = useState('');
  const [clientSecret, setClientSecret] = useState('');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [confirmClear, setConfirmClear] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    fetch(endpoint, { cache: 'no-store', signal: controller.signal })
      .then(async response => {
        if (!response.ok) throw new Error('status');
        return response.json() as Promise<CredentialStatus>;
      })
      .then(setStatus)
      .catch(() => { if (!controller.signal.aborted) setNotice('Unable to load IGDB credential status.'); });
    return () => controller.abort();
  }, []);

  const draft = () => ({
    ...(clientId.trim() ? { clientId: clientId.trim() } : {}),
    ...(clientSecret.trim() ? { clientSecret: clientSecret.trim() } : {}),
  });

  async function request(method: 'PUT' | 'POST' | 'DELETE') {
    setBusy(true);
    setNotice('');
    const enteredValues = draft();
    try {
      const response = await fetch(method === 'POST' ? `${endpoint}/test` : endpoint, {
        method,
        headers: method === 'DELETE' ? undefined : { 'Content-Type': 'application/json' },
        body: method === 'DELETE' ? undefined : JSON.stringify(enteredValues),
      });
      if (!response.ok) throw new Error('request');
      if (method === 'POST') {
        setNotice(Object.keys(enteredValues).length
          ? 'IGDB connection verified. New entries were not saved.'
          : 'IGDB connection verified using saved credentials.');
      } else {
        setStatus(await response.json() as CredentialStatus);
        setClientId('');
        setClientSecret('');
        setNotice(method === 'DELETE' ? 'IGDB credentials cleared.' : 'IGDB credentials saved.');
      }
    } catch {
      setNotice(method === 'POST' ? 'IGDB connection failed. Check the credentials and try again.'
        : 'Unable to change IGDB credentials. Reload the status before retrying.');
    } finally {
      setBusy(false);
      setConfirmClear(false);
    }
  }

  return (
    <section className="overflow-hidden rounded-lg border border-border bg-card">
      <h2 className="flex h-10 items-center gap-2 border-b border-border px-3.5 text-sm font-semibold tracking-tight text-foreground">
        <KeyRound className="h-3.5 w-3.5 text-muted-foreground" />IGDB (Twitch)
      </h2>
      <div className="border-b border-border/60 px-3.5 py-3 text-xs text-muted-foreground">
        Connect a Twitch developer application to fill missing game artwork and metadata. Leave a field blank to keep its saved value.
      </div>
      <div className="flex min-h-[58px] flex-col gap-2 border-b border-border/60 px-3.5 py-2.5 sm:flex-row sm:items-center sm:justify-between sm:gap-5">
        <div><label htmlFor="igdb-client-id" className="text-xs font-semibold">Twitch / IGDB Client ID</label>
          <p className="mt-0.5 text-[11px] text-muted-foreground">{status?.clientIdConfigured ? 'Saved. Enter a new ID to replace it.' : 'No ID saved.'}</p></div>
        <Input id="igdb-client-id" value={clientId} onChange={event => setClientId(event.target.value)}
          autoComplete="off" spellCheck={false} placeholder={status?.clientIdConfigured ? 'ID saved — enter to replace' : 'Client ID'}
          className="h-8 w-full text-sm sm:w-72" />
      </div>
      <div className="flex min-h-[58px] flex-col gap-2 border-b border-border/60 px-3.5 py-2.5 sm:flex-row sm:items-center sm:justify-between sm:gap-5">
        <div><label htmlFor="igdb-client-secret" className="text-xs font-semibold">Twitch / IGDB Client Secret</label>
          <p className="mt-0.5 text-[11px] text-muted-foreground">{status?.clientSecretConfigured ? 'Saved. Enter a new secret to replace it.' : 'No secret saved.'}</p></div>
        <Input id="igdb-client-secret" type="password" value={clientSecret} onChange={event => setClientSecret(event.target.value)}
          autoComplete="new-password" spellCheck={false} placeholder={status?.clientSecretConfigured ? 'Secret saved — enter to replace' : 'Client Secret'}
          className="h-8 w-full text-sm sm:w-72" />
      </div>
      <div className="flex flex-wrap items-center gap-2 px-3.5 py-3">
        <Button type="button" size="sm" disabled={busy || !status || (!clientId.trim() && !clientSecret.trim())}
          onClick={() => void request('PUT')}>{busy && <Loader2 className="mr-2 h-3.5 w-3.5 animate-spin" />}Save IGDB credentials</Button>
        <Button type="button" size="sm" variant="outline" disabled={busy || !status}
          onClick={() => void request('POST')}>Test IGDB connection</Button>
        <Button type="button" size="sm" variant="outline" disabled={busy || !status?.ready}
          onClick={() => setConfirmClear(true)}>Clear IGDB credentials</Button>
        <span className="text-xs text-muted-foreground" role="status" aria-live="polite">{notice || (status?.ready ? 'Client ID and secret saved.' : 'Client ID and secret required.')}</span>
      </div>
      <AlertDialog open={confirmClear} onOpenChange={setConfirmClear}>
        <AlertDialogContent>
          <AlertDialogHeader><AlertDialogTitle>Clear IGDB credentials?</AlertDialogTitle>
            <AlertDialogDescription>This removes the saved Client ID and Client Secret. IGDB artwork lookups will stop until both are saved again.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter><AlertDialogCancel disabled={busy}>Keep credentials</AlertDialogCancel>
            <AlertDialogAction disabled={busy} onClick={event => { event.preventDefault(); void request('DELETE'); }}>Clear credentials</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  );
}
