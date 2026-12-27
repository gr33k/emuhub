import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { Eye, EyeOff, Loader2 } from 'lucide-react';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { RetroParadiseBrand } from '@/components/RetroParadiseBrand';
import { API_BASE } from '@/config/api';
import { AdminAuthContext, type AdminAccountUser } from '@/lib/admin-auth-context';
import { chooseRetroPhrase } from '@/lib/retroPhrases';

interface BootstrapState {
  bootstrapRequired: boolean;
  bootstrapTokenFile?: string;
}

// Fragments never travel in the GET request. Do not persist the proof in
// browser storage, the visible form or the current history entry.
function readFirstSetupLink() {
  if (typeof window === 'undefined' || !window.location.hash.startsWith('#setup=')) return '';
  const value = window.location.hash.slice(7);
  window.history.replaceState(window.history.state, '', window.location.pathname + window.location.search);
  return /^[bt]\.\d{13}\.[a-f0-9]{64}$/.test(value) ? value : '';
}
const firstSetupProof = readFirstSetupLink();

function pickRetroPhrase() { return chooseRetroPhrase('admin'); }

async function responseMessage(response: Response) {
  const data = await response.json().catch(() => ({}));
  return String(data.error || `Request failed (${response.status})`);
}

async function postJson(path: string, body: Record<string, unknown> = {}) {
  return fetch(`${API_BASE}${path}`, {
    method: 'POST',
    cache: 'no-store',
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

function BrandPanel() {
  const [retroPhrase] = useState(pickRetroPhrase);

  return (
    <section className="retro-login-hero" aria-label="EmuHub Retro Paradise">
      <RetroParadiseBrand phrase={retroPhrase} />
    </section>
  );
}

function AuthCard({
  bootstrap,
  busy,
  error,
  onLogin,
  onBootstrap,
  onRetry,
}: {
  bootstrap: BootstrapState;
  busy: boolean;
  error: string;
  onLogin: (username: string, password: string) => Promise<void>;
  onBootstrap: (values: { username: string; nickname: string; password: string; bootstrapToken: string }) => Promise<void>;
  onRetry: () => void;
}) {
  const [username, setUsername] = useState('');
  const [nickname, setNickname] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [bootstrapToken, setBootstrapToken] = useState(bootstrap.bootstrapRequired ? firstSetupProof : '');
  const [showPassword, setShowPassword] = useState(false);
  const setup = bootstrap.bootstrapRequired;

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (setup) {
      if (password !== confirmPassword) return;
      void onBootstrap({ username: username.trim(), nickname: nickname.trim(), password, bootstrapToken: bootstrapToken.trim() });
      return;
    }
    void onLogin(username.trim(), password);
  };

  return (
    <section className="retro-login-form-zone">
      <div className="retro-login-form-wrap">
        <div className="retro-login-form-card">
          <div className="pb-5">
            <h2 className="text-2xl font-semibold tracking-tight text-white">{setup ? 'Set up EmuHub' : 'Sign in to EmuHub'}</h2>
            <p className="mt-1.5 text-sm leading-5 text-slate-300">
              {setup ? 'Create the first administrator to open the management console.' : 'Use your administrator account to open the management console.'}
            </p>
          </div>

          <form onSubmit={submit} className="space-y-4">
            {setup && !firstSetupProof && (
              <div className="space-y-2">
                <Label htmlFor="admin-bootstrap-token" className="text-slate-200">One-time setup code</Label>
                <Input id="admin-bootstrap-token" value={bootstrapToken} onChange={(event) => setBootstrapToken(event.target.value)} autoComplete="off" spellCheck={false} className="h-11 border-white/25 bg-black/35 font-mono text-xs focus-visible:border-blue-400 focus-visible:ring-blue-400/30" required />
                <p className="text-[11px] leading-4 text-slate-300">Copy the setup code from <code className="text-slate-200">{bootstrap.bootstrapTokenFile || '/config/secrets/account-bootstrap.token'}</code> on the EmuHub server. It is removed when setup is complete.</p>
              </div>
            )}

            <div className={setup ? 'grid gap-4 sm:grid-cols-2' : 'space-y-4'}>
              <div className="space-y-2">
                <Label htmlFor="admin-username" className="text-slate-200">Username</Label>
                <Input id="admin-username" value={username} onChange={(event) => setUsername(event.target.value)} autoComplete="username" maxLength={80} className="h-11 border-white/25 bg-black/35 focus-visible:border-blue-400 focus-visible:ring-blue-400/30" required autoFocus />
              </div>
              {setup && (
                <div className="space-y-2">
                  <Label htmlFor="admin-nickname" className="text-slate-200">Display name</Label>
                <Input id="admin-nickname" value={nickname} onChange={(event) => setNickname(event.target.value)} autoComplete="nickname" maxLength={80} className="h-11 border-white/25 bg-black/35 focus-visible:border-blue-400 focus-visible:ring-blue-400/30" placeholder="Optional" />
                </div>
              )}
            </div>

            <div className="space-y-2">
              <Label htmlFor="admin-password" className="text-slate-200">Password</Label>
              <div className="relative">
                <Input id="admin-password" type={showPassword ? 'text' : 'password'} value={password} onChange={(event) => setPassword(event.target.value)} autoComplete={setup ? 'new-password' : 'current-password'} minLength={setup ? 10 : undefined} className="h-11 border-white/25 bg-black/35 pr-11 focus-visible:border-blue-400 focus-visible:ring-blue-400/30" required />
                <button type="button" onClick={() => setShowPassword(value => !value)} className="absolute right-3 top-1/2 -translate-y-1/2 rounded-md p-1 text-slate-500 transition hover:bg-white/5 hover:text-slate-200" aria-label={showPassword ? 'Hide password' : 'Show password'}>
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
              {setup && <p className="text-[11px] text-slate-300">Use at least 10 characters.</p>}
            </div>

            {setup && (
              <div className="space-y-2">
                <Label htmlFor="admin-password-confirm" className="text-slate-200">Confirm password</Label>
                <Input id="admin-password-confirm" type={showPassword ? 'text' : 'password'} value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} autoComplete="new-password" minLength={10} className="h-11 border-white/25 bg-black/35 focus-visible:border-blue-400 focus-visible:ring-blue-400/30" required />
                {confirmPassword && password !== confirmPassword && <p className="text-xs text-red-300">Passwords do not match.</p>}
              </div>
            )}

            {error && <Alert variant="destructive" className="border-red-400/20 bg-red-500/8"><AlertDescription>{error}</AlertDescription></Alert>}

            <Button type="submit" disabled={busy || !username.trim() || !password || (setup && (!bootstrapToken.trim() || password.length < 10 || password !== confirmPassword))} className="h-11 w-full bg-blue-600 font-semibold text-white shadow-[0_10px_30px_rgba(37,99,235,0.24)] hover:bg-blue-500 focus-visible:ring-blue-300 disabled:opacity-70">
              {busy ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" />{setup ? 'Creating administrator…' : 'Signing in…'}</> : setup ? 'Create administrator' : 'Sign in to EmuHub'}
            </Button>

            {error && <button type="button" onClick={onRetry} className="w-full text-xs text-slate-300 hover:text-white">Check server status again</button>}
          </form>
        </div>
      </div>
    </section>
  );
}

export function AdminAuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AdminAccountUser | null>(null);
  const [bootstrap, setBootstrap] = useState<BootstrapState>({ bootstrapRequired: false });
  const [checking, setChecking] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const refreshPromiseRef = useRef<Promise<boolean> | null>(null);
  const sessionGenerationRef = useRef(0);

  const readSession = useCallback(async () => {
    const response = await fetch(`${API_BASE}/api/admin/accounts/session`, { cache: 'no-store', credentials: 'same-origin' });
    if (!response.ok) return false;
    const data = await response.json();
    setUser(data.user as AdminAccountUser);
    return true;
  }, []);

  const refreshSession = useCallback(async () => {
    if (refreshPromiseRef.current) return refreshPromiseRef.current;
    const generation = sessionGenerationRef.current;
    const refreshPromise = (async () => {
      const response = await postJson('/api/admin/accounts/refresh');
      if (generation !== sessionGenerationRef.current) return false;
      if (!response.ok) {
        setUser(null);
        return false;
      }
      const data = await response.json();
      setUser(data.user as AdminAccountUser);
      return true;
    })();
    refreshPromiseRef.current = refreshPromise;
    try { return await refreshPromise; }
    finally {
      if (refreshPromiseRef.current === refreshPromise) refreshPromiseRef.current = null;
    }
  }, []);

  const check = useCallback(async () => {
    setChecking(true);
    setError('');
    try {
      const bootstrapResponse = await fetch(`${API_BASE}/api/admin/accounts/bootstrap`, { cache: 'no-store', credentials: 'same-origin' });
      if (!bootstrapResponse.ok) throw new Error(await responseMessage(bootstrapResponse));
      const nextBootstrap = await bootstrapResponse.json() as BootstrapState;
      setBootstrap(nextBootstrap);
      if (nextBootstrap.bootstrapRequired) {
        setUser(null);
        return;
      }
      if (await readSession()) return;
      await refreshSession();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Management authentication is unavailable');
      setUser(null);
    } finally {
      setChecking(false);
    }
  }, [readSession, refreshSession]);

  useEffect(() => { void check(); }, [check]);

  useEffect(() => {
    if (!user) return;
    const renew = () => { void refreshSession(); };
    const interval = window.setInterval(renew, 20 * 60 * 1000);
    window.addEventListener('focus', renew);
    return () => {
      window.clearInterval(interval);
      window.removeEventListener('focus', renew);
    };
  }, [refreshSession, user]);

  const login = async (username: string, password: string) => {
    const generation = ++sessionGenerationRef.current;
    setBusy(true);
    setError('');
    try {
      const response = await postJson('/api/admin/accounts/login', { username, password, deviceName: 'EmuHub Management Console' });
      if (!response.ok) throw new Error(await responseMessage(response));
      const data = await response.json();
      if (generation === sessionGenerationRef.current) setUser(data.user as AdminAccountUser);
    } catch (caught) {
      if (generation === sessionGenerationRef.current) setError(caught instanceof Error ? caught.message : 'Administrator sign-in failed');
    } finally {
      setBusy(false);
    }
  };

  const createFirstAdmin = async (values: { username: string; nickname: string; password: string; bootstrapToken: string }) => {
    const generation = ++sessionGenerationRef.current;
    setBusy(true);
    setError('');
    try {
      const response = await postJson('/api/admin/accounts/bootstrap', values);
      if (!response.ok) throw new Error(await responseMessage(response));
      setBootstrap({ bootstrapRequired: false });
      const loginResponse = await postJson('/api/admin/accounts/login', {
        username: values.username,
        password: values.password,
        deviceName: 'EmuHub Management Console',
      });
      if (!loginResponse.ok) throw new Error(await responseMessage(loginResponse));
      const data = await loginResponse.json();
      if (generation === sessionGenerationRef.current) setUser(data.user as AdminAccountUser);
    } catch (caught) {
      if (generation === sessionGenerationRef.current) setError(caught instanceof Error ? caught.message : 'First administrator setup failed');
    } finally {
      setBusy(false);
    }
  };

  const signOut = useCallback(async () => {
    sessionGenerationRef.current += 1;
    setUser(null);
    try { await postJson('/api/admin/accounts/logout'); } finally { setUser(null); }
  }, []);

  const value = useMemo(() => user ? { user, signOut, refreshSession } : null, [refreshSession, signOut, user]);

  if (checking) {
    return (
      <main className="retro-login-scene text-slate-100">
        <BrandPanel />
        <section role="status" aria-live="polite" className="retro-login-form-zone text-slate-300">
          <div className="retro-login-form-wrap text-center">
            <Loader2 className="mx-auto h-6 w-6 animate-spin text-blue-400" aria-hidden="true" />
            <p className="mt-4 text-sm">Opening management console…</p>
          </div>
        </section>
      </main>
    );
  }

  if (!user || !value) {
    return (
      <main className="retro-login-scene text-slate-100">
        <BrandPanel />
        <AuthCard bootstrap={bootstrap} busy={busy} error={error} onLogin={login} onBootstrap={createFirstAdmin} onRetry={() => void check()} />
      </main>
    );
  }

  return <AdminAuthContext.Provider value={value}>{children}</AdminAuthContext.Provider>;
}
