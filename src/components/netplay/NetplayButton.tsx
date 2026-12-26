import { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import emblem from '@/assets/netplay-emblem.png';
import { getClientRuntimeProfile } from '@/lib/clientPerformance';
import { readStandardGamepadState } from '@/lib/gamepadInput';

export function NetplayButton({ enabled = true, systemId, gameId, accountBar = false }: { enabled?: boolean; systemId?: string; gameId?: string; accountBar?: boolean }) {
  const navigate = useNavigate();
  const query = new URLSearchParams();
  if (systemId) query.set('system', systemId);
  if (gameId) query.set('game', gameId);
  const destination = `/netplay${query.size ? `?${query}` : ''}`;
  const supported = getClientRuntimeProfile().family === 'web';
  useEffect(() => {
    if (!supported || !enabled) return;
    const key = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (event.repeat || event.ctrlKey || event.metaKey || event.altKey || target?.closest?.('input,textarea,select,[contenteditable="true"]')) return;
      if (event.key.toLowerCase() === 'n') {
        event.preventDefault();
        navigate(destination);
      }
    };
    let armed = false;
    const timer = window.setInterval(() => {
      if (document.hidden) { armed = false; return; }
      const state = readStandardGamepadState(navigator.getGamepads?.());
      if (!Object.values(state).some(Boolean)) armed = true;
      if (armed && state.west) { armed = false; navigate(destination); }
    }, 80);
    window.addEventListener('keydown', key);
    return () => { window.clearInterval(timer); window.removeEventListener('keydown', key); };
  }, [destination, enabled, navigate, supported]);
  if (!supported) return null;
  return (
    <button type="button" disabled={!enabled} onClick={() => navigate(destination)} aria-label="Netplay"
      onKeyDown={event => event.stopPropagation()}
      title="Netplay: N or X / Square on gamepad"
      className={`group relative inline-flex ${accountBar ? 'h-11 w-11' : 'h-10 w-10'} shrink-0 items-center justify-center rounded-md border border-white/15 bg-black/40 backdrop-blur-sm transition-[background-color,border-color] hover:border-cyan-300/60 hover:bg-black/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300 disabled:opacity-40`}>
      <img src={emblem} width="28" height="28" alt="" draggable={false} className="h-7 w-7 object-contain" />
      <span className="pointer-events-none absolute right-0 top-full mt-2 whitespace-nowrap rounded border border-white/15 bg-[#0c1017] px-2 py-1 text-xs text-cyan-100 opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100">Netplay <span className="ml-2 text-white/45">N / X</span></span>
    </button>
  );
}
