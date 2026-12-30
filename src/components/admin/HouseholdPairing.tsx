import { useEffect, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { API_BASE } from '@/config/api';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog';

type Profile = {
  id: string; username: string; nickname: string; status: string;
  mustChangePassword: boolean; householdVisible: boolean;
};
type Household = {
  settings: { pickerEnabled: boolean; nativeLanEasyLogin: boolean };
  profiles: Profile[];
  easyLoginBlocker: string | null;
};
type Change = { path: string; body: object; title: string; detail: string };
const endpoint = API_BASE + '/api/admin/accounts/household';
const label = (p: Profile) => p.nickname && p.nickname !== p.username
  ? p.nickname + ' (@' + p.username + ')' : p.username;
const eligible = (p: Profile) => p.status === 'active' && !p.mustChangePassword;

export default function HouseholdPairing({ policyPending }: { policyPending: boolean }) {
  const [data, setData] = useState<Household>();
  const [error, setError] = useState('');
  const [change, setChange] = useState<Change>();
  const [busy, setBusy] = useState(false);
  const [refresh, setRefresh] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setChange(undefined);
    setData(undefined);
    if (policyPending) return;
    fetch(endpoint, { cache: 'no-store', credentials: 'same-origin', signal: controller.signal })
      .then(async response => {
        if (!response.ok) throw new Error();
        const result = await response.json();
        if (!Array.isArray(result.profiles) || typeof result.settings?.pickerEnabled !== 'boolean'
          || typeof result.settings?.nativeLanEasyLogin !== 'boolean' || !('easyLoginBlocker' in result)) {
          throw new Error();
        }
        if (!controller.signal.aborted) setData(result);
      })
      .catch(() => {
        if (!controller.signal.aborted) setError('Could not load pairing settings. Check your Admin session and refresh.');
      });
    return () => controller.abort();
  }, [policyPending, refresh]);

  async function apply(edit: Change) {
    setBusy(true);
    setError('');
    try {
      const response = await fetch(endpoint + edit.path, {
        method: 'PUT', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(edit.body),
      });
      if (!response.ok) {
        const detail = await response.json().catch(() => null);
        setError(detail?.error || 'Pairing change rejected. Check your Admin session.');
      }
    } catch {
      setError('Could not confirm this change. Check the current settings before trying again.');
    } finally {
      setBusy(false);
      setRefresh(n => n + 1);
    }
  }

  if (policyPending) return <p className="p-3 text-xs">Save your settings before editing PS5 pairing.</p>;
  const players = data?.profiles.filter(p => eligible(p) && p.householdVisible) ?? [];
  const easy = data?.settings.nativeLanEasyLogin ?? false;
  const picker = data?.settings.pickerEnabled ?? false;
  const blocker = data?.easyLoginBlocker;
  return (
    <>
      <div className="flex items-center justify-between gap-3 p-3 text-xs text-muted-foreground">
        <p>Changes apply on confirmation. Only use password-free pairing on a trusted home network.</p>
        <Button variant="ghost" size="sm" disabled={busy} aria-label="Refresh household players"
          onClick={() => { setError(''); setRefresh(n => n + 1); }}>
          <RefreshCw className="h-4 w-4" />
        </Button>
      </div>
      {error && <p role="alert" className="p-3 text-xs text-destructive">{error}</p>}
      {!data && !error && <p role="status" className="p-3 text-xs">Loading household players...</p>}
      {data && <div className="space-y-3 p-3 text-xs">
        <label className="flex items-center justify-between gap-3">
          <span>Household player picker
            <span className="mt-1 block text-muted-foreground">Used by all paired native clients. This does not enable password-free pairing.</span>
          </span>
          <Switch aria-label="Household player picker" checked={picker} disabled={busy || easy}
            onCheckedChange={enabled => setChange({
              path: '/settings', body: { pickerEnabled: enabled, nativeLanEasyLogin: false },
              title: enabled ? 'Enable the household picker?' : 'Disable the household picker?',
              detail: enabled ? 'Approved native devices can choose their assigned players again.'
                : 'This stops household sign-in for all paired native clients. It does not delete registrations.',
            })} />
        </label>
        <label className="flex items-center justify-between gap-3">
          <span>Password-free PS5 pairing
            <span className="mt-1 block text-muted-foreground">New PS5 registrations over direct LAN HTTPS get every eligible player. Existing devices keep their original grants.</span>
          </span>
          <Switch aria-label="Password-free PS5 pairing" checked={easy} disabled={busy || (!easy && !!blocker)}
            onCheckedChange={enabled => setChange({
              path: '/settings', body: enabled
                ? { nativeLanEasyLogin: true, expectedPlayerIds: players.map(p => p.id) }
                : { nativeLanEasyLogin: false },
              title: enabled ? 'Allow password-free pairing?' : 'Stop password-free pairing?',
              detail: enabled
                ? 'Any device on the trusted LAN identifying as a PS5 can register without a code or password and play as these players, including access to their saves: ' + players.map(label).join(', ') + '. No Admin access.'
                : 'New devices will need credentials or a pairing code. Already paired devices keep their access.',
            })} />
        </label>
        {blocker && <p className="text-amber-400">{easy ? 'Pairing paused. ' : ''}{blocker}</p>}
        <details className="rounded-md border border-border/60 bg-muted/15">
          <summary className="cursor-pointer p-2.5 font-medium">Household players ({players.length} eligible)</summary>
          <div className="max-h-56 divide-y divide-border/50 overflow-auto px-2.5">
            {!data.profiles.length && <p className="pb-2">Create a player account first.</p>}
            {data.profiles.map(p => (
              <label key={p.id} className="flex items-center justify-between gap-3 py-2">
                <span className="min-w-0 break-words">{label(p)}
                  {!eligible(p) && <span className="ml-2 text-muted-foreground">{p.status === 'active' ? 'Password change required' : 'Inactive'}</span>}
                </span>
                <Switch aria-label={'Show ' + label(p)} checked={p.householdVisible}
                  disabled={busy || (!p.householdVisible && (!eligible(p) || (easy && players.length >= 16)))}
                  onCheckedChange={visible => setChange({
                    path: '/profiles/' + encodeURIComponent(p.id), body: { visible },
                    title: (visible ? 'Show ' : 'Hide ') + label(p) + '?',
                    detail: visible ? 'This restores access on devices previously approved for this player and includes them in future password-free registrations. It does not add them to other devices.'
                      : 'This stops household access to this player on all paired devices. Their saves and account stay intact.',
                  })} />
              </label>
            ))}
          </div>
        </details>
        <p className="text-muted-foreground">Seeing only one avatar? Password pairing links one account. Use a fresh pairing for multiple players. Turning this off does not revoke devices.</p>
      </div>}
      <AlertDialog open={!!change} onOpenChange={open => { if (!open) setChange(undefined); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{change?.title}</AlertDialogTitle>
            <AlertDialogDescription className="max-h-[50vh] overflow-auto break-words">{change?.detail}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction disabled={busy} onClick={() => { if (change) void apply(change); }}>Confirm</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
