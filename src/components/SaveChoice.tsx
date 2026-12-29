import { useEffect, useRef } from 'react';

interface Version {
  id: string;
  title?: string;
  gameKey: string;
  systemId: string;
  coreId?: string;
  kind?: string;
  revision?: number;
  sourceClient?: string;
  createdAt?: string;
  sizeBytes?: number;
}

export type SaveDecision = 'current' | 'conflict';
export type LaunchChoice = {
  current: Version;
  conflict: Version;
  answer: (choice: SaveDecision | null) => void;
};

const clients: Record<string, string> = {
  web: 'Web Player', 'ps5-native': 'PS5', 'desktop-windows': 'Windows', 'desktop-macos': 'Mac',
  ios: 'iPhone / iPad', android: 'Android', webos: 'LG webOS', firetv: 'Fire TV',
};

export function saveSource(client?: string) {
  return client && Object.prototype.hasOwnProperty.call(clients, client) ? clients[client] : 'Unknown device';
}

export function SaveChoice({ current, conflict, answer }: LaunchChoice) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = dialog.current!;
    el.showModal();
    return () => el.close();
  }, []);

  return (
    <dialog ref={dialog} aria-labelledby="save-choice-title" aria-describedby="save-choice-summary"
      onCancel={event => { event.preventDefault(); answer(null); }}
      className="m-auto max-h-[90dvh] w-[min(94vw,32rem)] overflow-auto rounded-xl border border-cyan-300/25 bg-[#091424] p-5 text-white shadow-2xl backdrop:bg-black/80">
      <p className="break-words text-sm font-medium text-cyan-200">{current.title || current.gameKey} · {current.systemId.toUpperCase()}</p>
      <h2 id="save-choice-title" className="my-2 text-xl font-bold">Which save do you want to use?</h2>
      <p id="save-choice-summary" className="mb-4 text-sm text-slate-300">The other copy goes to History, where you can download it. Times show when each save reached the server.</p>
      {(['current', 'conflict'] as const).map(key => {
        const save = key === 'current' ? current : conflict;
        const stamp = Date.parse(save.createdAt || '');
        return (
          <button key={key} type="button" onClick={() => answer(key)}
            className="mb-2 block w-full rounded-lg border border-white/15 bg-[#12233b] p-3 text-left hover:border-cyan-300 focus-visible:outline-cyan-300">
            <span className="flex flex-wrap justify-between gap-1 font-bold">{saveSource(save.sourceClient)}
              <span className="text-sm font-medium text-cyan-200">{key === 'current' ? 'Keep current' : 'Use this copy'}</span>
            </span>
            <span className="block text-sm">{Number.isFinite(stamp) ? new Date(stamp).toLocaleString() : 'Time unknown'}</span>
            <span className="block text-xs text-slate-300">Revision {save.revision} · {save.coreId} · {save.kind === 'battery' ? 'In-game save' : save.kind === 'state' ? 'Save state' : 'Game files'} · {save.sizeBytes?.toLocaleString()} bytes</span>
          </button>
        );
      })}
      <button type="button" autoFocus className="mt-1 block w-full rounded-md py-2 text-sm text-slate-200 hover:bg-white/10" onClick={() => answer(null)}>Cancel</button>
    </dialog>
  );
}
