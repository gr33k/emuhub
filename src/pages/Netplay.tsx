import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { RefreshCw } from 'lucide-react';
import emblem from '@/assets/netplay-emblem.png';
import { useAccount } from '@/lib/account';

export default function Netplay() {
  const { accountFetch, user } = useAccount();
  const userId = user?.id;
  const location = useLocation();
  const navigate = useNavigate();
  const frame = useRef<HTMLIFrameElement>(null);
  const [attempt, setAttempt] = useState(0);
  const [admitted, setAdmitted] = useState(false);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState('');
  const room = new URLSearchParams(location.hash.slice(1)).get('room');
  const invitation = room && /^[a-zA-Z0-9_-]{1,96}$/.test(room) ? `#room=${room}` : '';
  const selection = new URLSearchParams(location.search);
  const parameters = new URLSearchParams({ embedded: '1' });
  for (const key of ['system', 'game']) {
    const value = selection.get(key);
    if (value && value.length <= 256) parameters.set(key, value);
  }

  useEffect(() => {
    if (!userId) return;
    let cancelled = false;
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 15000);
    setAdmitted(false); setReady(false); setError('');
    void accountFetch('/api/netplay/status', { signal: controller.signal })
      .then(async response => {
        const body = await response.json();
        if (!response.ok || body.enabled !== true) throw new Error(body.error || 'Netplay is not enabled on this EmuHub.');
        if (!cancelled) setAdmitted(true);
      })
      .catch(reason => {
        if (!cancelled) setError(reason?.name === 'AbortError' ? 'The lobby took too long to respond. Please retry.' : reason.message || 'Netplay is unavailable.');
      })
      .finally(() => window.clearTimeout(timeout));
    return () => { cancelled = true; controller.abort(); window.clearTimeout(timeout); };
  }, [accountFetch, attempt, userId]);

  useEffect(() => {
    if (!admitted) return;
    const timeout = window.setTimeout(() => setError('The lobby did not finish opening. Please retry.'), 20000);
    const receive = (event: MessageEvent) => {
      if (event.origin !== window.location.origin || event.source !== frame.current?.contentWindow) return;
      if (event.data?.type === 'emuhub-netplay-ready') { window.clearTimeout(timeout); setReady(true); frame.current?.focus(); }
      if (event.data?.type === 'emuhub-netplay-exit') navigate('/');
      if (event.data?.type === 'emuhub-netplay-error') { window.clearTimeout(timeout); setError('Netplay could not open. Retry or sign in again.'); }
    };
    window.addEventListener('message', receive);
    return () => { window.clearTimeout(timeout); window.removeEventListener('message', receive); };
  }, [admitted, navigate]);

  return (
    <main className="fixed inset-0 bg-[#0c0f14] text-slate-100" aria-label="EmuHub Netplay">
      {(!user || !ready || error) && (
        <section className="absolute inset-0 grid place-content-center gap-4 bg-[radial-gradient(ellipse_at_top,#152834,transparent_65%)] px-6 text-center">
          <img src={emblem} width="48" height="48" alt="" className="mx-auto h-12 w-12" />
          <h1 className="text-2xl font-semibold tracking-widest">NETPLAY</h1>
          <p role={error ? 'alert' : 'status'} className="max-w-sm text-sm text-slate-400">{!user ? 'Sign in to join the early-access lobby.' : error || 'Opening player lobby...'}</p>
          <div className="flex justify-center gap-5 text-sm text-cyan-200">
            {!user && <Link to="/login" state={{ from: `/netplay${location.search || ''}${invitation}` }}>Sign in</Link>}
            {error && <button onClick={() => { setAdmitted(false); setAttempt(value => value + 1); }} className="inline-flex items-center gap-2"><RefreshCw className="h-4 w-4" />Retry</button>}
            <Link to="/">Back to EmuHub</Link>
          </div>
        </section>
      )}
      {admitted && !error && <iframe ref={frame} key={attempt} title="EmuHub player lobby"
        src={`/api/netplay/qualification?${parameters}${invitation}`} allow="autoplay; fullscreen; gamepad; clipboard-write" allowFullScreen
        className={`absolute inset-0 h-full w-full border-0 ${ready ? '' : 'invisible'}`} />}
    </main>
  );
}
