import { useState } from 'react';
import {
  CloudUpload,
  Expand,
  Gamepad2,
  Keyboard,
  LogOut,
  Menu,
  MousePointer2,
  SlidersHorizontal,
  X,
} from 'lucide-react';

export type ScummVMPlayerCommand =
  | 'global-menu'
  | 'game-menu'
  | 'virtual-keyboard'
  | 'sync-saves'
  | 'fullscreen';

export type ScummVMSaveSyncState = {
  status: 'idle' | 'restoring' | 'ready' | 'saving' | 'synced' | 'conflict' | 'error' | 'unavailable';
  message: string;
};

type ScummVMPlayerToolsProps = {
  syncState: ScummVMSaveSyncState;
  mouseCaptureEnabled: boolean;
  onCommand: (command: ScummVMPlayerCommand) => void;
  onMouseCaptureChange: (enabled: boolean) => void;
  onExit: () => void;
};

const SYNC_TONE: Record<ScummVMSaveSyncState['status'], string> = {
  idle: 'text-slate-400',
  restoring: 'text-amber-200',
  ready: 'text-blue-200',
  saving: 'text-amber-200',
  synced: 'text-emerald-200',
  conflict: 'text-rose-200',
  error: 'text-rose-200',
  unavailable: 'text-slate-400',
};

export function ScummVMPlayerTools({
  syncState,
  mouseCaptureEnabled,
  onCommand,
  onMouseCaptureChange,
  onExit,
}: ScummVMPlayerToolsProps) {
  const [expanded, setExpanded] = useState(false);

  return (
    <aside className="absolute right-4 top-4 z-[80] w-[min(23rem,calc(100vw-2rem))] text-slate-100">
      <div className="flex justify-end">
        <button
          type="button"
          aria-label="Open ScummVM player tools"
          title="Player tools"
          aria-expanded={expanded}
          aria-controls="emuhub-scummvm-player-tools"
          onClick={() => setExpanded((current) => !current)}
          className="flex h-9 w-9 items-center justify-center rounded-lg border border-cyan-200/20 bg-slate-950/88 text-xs font-semibold shadow-xl backdrop-blur-md transition-colors hover:border-cyan-200/40 hover:bg-slate-900/94"
        >
          <SlidersHorizontal className="h-4 w-4 text-cyan-200" aria-hidden="true" />
          <span className="sr-only">Player tools</span>
        </button>
      </div>

      {expanded && (
        <section
          id="emuhub-scummvm-player-tools"
          aria-label="ScummVM player tools"
          className="mt-2 max-h-[calc(100vh-5rem)] overflow-y-auto rounded-2xl border border-white/12 bg-[#07101f]/96 p-4 shadow-2xl backdrop-blur-xl"
        >
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold text-white">ScummVM controls</h2>
              <p className="mt-1 text-[11px] leading-4 text-slate-400">Native game features stay inside the running core.</p>
            </div>
            <button
              type="button"
              aria-label="Close ScummVM player tools"
              onClick={() => setExpanded(false)}
              className="rounded-md p-1 text-slate-400 transition-colors hover:bg-white/5 hover:text-white"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>

          <div className="mt-4 grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => { setExpanded(false); onCommand('global-menu'); }}
              className="flex min-h-16 flex-col items-start justify-center rounded-xl border border-emerald-200/15 bg-emerald-300/[0.06] px-3 text-left transition-colors hover:border-emerald-200/30 hover:bg-emerald-300/[0.1]"
            >
              <Menu className="mb-1.5 h-4 w-4 text-emerald-200" aria-hidden="true" />
              <span className="text-xs font-semibold text-white">Save / Load</span>
              <span className="text-[10px] text-slate-400">Native ScummVM menu</span>
            </button>
            <button
              type="button"
              onClick={() => { setExpanded(false); onCommand('game-menu'); }}
              className="flex min-h-16 flex-col items-start justify-center rounded-xl border border-white/10 bg-white/[0.035] px-3 text-left transition-colors hover:border-white/20 hover:bg-white/[0.07]"
            >
              <Gamepad2 className="mb-1.5 h-4 w-4 text-blue-200" aria-hidden="true" />
              <span className="text-xs font-semibold text-white">Game menu</span>
              <span className="text-[10px] text-slate-400">F5 for supported games</span>
            </button>
            <button
              type="button"
              onClick={() => onCommand('virtual-keyboard')}
              className="flex min-h-16 flex-col items-start justify-center rounded-xl border border-white/10 bg-white/[0.035] px-3 text-left transition-colors hover:border-white/20 hover:bg-white/[0.07]"
            >
              <Keyboard className="mb-1.5 h-4 w-4 text-violet-200" aria-hidden="true" />
              <span className="text-xs font-semibold text-white">Virtual keyboard</span>
              <span className="text-[10px] text-slate-400">Text and special keys</span>
            </button>
            <button
              type="button"
              onClick={() => onMouseCaptureChange(!mouseCaptureEnabled)}
              className="flex min-h-16 flex-col items-start justify-center rounded-xl border border-white/10 bg-white/[0.035] px-3 text-left transition-colors hover:border-white/20 hover:bg-white/[0.07]"
            >
              <MousePointer2 className="mb-1.5 h-4 w-4 text-amber-200" aria-hidden="true" />
              <span className="text-xs font-semibold text-white">Mouse capture: {mouseCaptureEnabled ? 'On' : 'Off'}</span>
              <span className="text-[10px] text-slate-400">{mouseCaptureEnabled ? 'Escape releases capture' : 'Clicks stay uncaptured'}</span>
            </button>
          </div>

          <div className="mt-3 grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => onCommand('sync-saves')}
              className="flex items-center justify-center gap-2 rounded-lg border border-white/10 bg-white/[0.035] px-3 py-2 text-xs font-medium transition-colors hover:border-white/20 hover:bg-white/[0.07]"
            >
              <CloudUpload className="h-4 w-4 text-emerald-200" aria-hidden="true" />
              Sync saves now
            </button>
            <button
              type="button"
              onClick={() => onCommand('fullscreen')}
              className="flex items-center justify-center gap-2 rounded-lg border border-white/10 bg-white/[0.035] px-3 py-2 text-xs font-medium transition-colors hover:border-white/20 hover:bg-white/[0.07]"
            >
              <Expand className="h-4 w-4 text-blue-200" aria-hidden="true" />
              Fullscreen
            </button>
          </div>

          <button
            type="button"
            onClick={onExit}
            className="mt-3 flex w-full items-center justify-center gap-2 rounded-lg border border-rose-200/20 bg-rose-300/[0.07] px-3 py-2 text-xs font-medium text-rose-100 transition-colors hover:border-rose-200/40 hover:bg-rose-300/[0.12]"
          >
            <LogOut className="h-4 w-4" aria-hidden="true" />
            Exit to EmuHub
          </button>

          <p className={`mt-2 min-h-4 px-1 text-[10px] leading-4 ${SYNC_TONE[syncState.status]}`} aria-live="polite">
            {syncState.message || 'Save sync is preparing.'}
          </p>

          <div className="mt-3 rounded-xl border border-white/8 bg-white/[0.025] px-3 py-2.5 text-[10px] leading-4 text-slate-400">
            <p><span className="font-semibold text-slate-200">Customize controls:</span> Save / Load → Options → Keymaps.</p>
            <p className="mt-1">Gamepad: left stick/D-pad moves the cursor, A is Space, B is Enter, X opens the game menu, Y is Escape, L/R click, Select opens the virtual keyboard.</p>
            <p className="mt-1 text-slate-500">ScummVM supports native saves and remapping. Emulator save states, rewind, achievements, and cheats are not supported by this core.</p>
          </div>
        </section>
      )}
    </aside>
  );
}
