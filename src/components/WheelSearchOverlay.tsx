import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { cn } from '@/lib/utils';
import { readStandardGamepadState, webOsClientMenuOwnsInput } from '@/lib/gamepadInput';
import type { WheelSearchOrigin, WheelSearchScope } from '@/lib/wheelSearch';
import type { SystemListItem } from '@/config/api';

type KeyDef = {
  id: string;
  label: string;
  type: 'char' | 'space' | 'backspace' | 'clear' | 'scope' | 'search';
  value?: string;
};

const KEY_ROWS: KeyDef[][] = [
  ['Q', 'W', 'E', 'R', 'T', 'Y', 'U', 'I', 'O', 'P'].map((value) => ({ id: value, label: value, type: 'char', value })),
  ['A', 'S', 'D', 'F', 'G', 'H', 'J', 'K', 'L'].map((value) => ({ id: value, label: value, type: 'char', value })),
  ['Z', 'X', 'C', 'V', 'B', 'N', 'M'].map((value) => ({ id: value, label: value, type: 'char', value })),
  [
    { id: 'space', label: 'SPACE', type: 'space' },
    { id: 'backspace', label: 'BACK', type: 'backspace' },
    { id: 'clear', label: 'CLEAR', type: 'clear' },
    { id: 'scope', label: 'SCOPE', type: 'scope' },
    { id: 'search', label: 'SEARCH', type: 'search' },
  ],
];

type OverlayProps = {
  open: boolean;
  query: string;
  scope: WheelSearchScope;
  systemId: string;
  origin: WheelSearchOrigin;
  systemName?: string;
  systemOptions: SystemListItem[];
  onClose: () => void;
  onSubmit: () => void;
  onQueryChange: (value: string) => void;
  onScopeChange: (scope: WheelSearchScope) => void;
  onSystemChange: (systemId: string) => void;
};

function getScopeLabel(origin: WheelSearchOrigin, systemName?: string) {
  if (origin === 'system-wheel') {
    return `ALL SYSTEMS / ${systemName || 'SELECTED SYSTEM'}`;
  }
  return `${systemName || 'CURRENT SYSTEM'} / ALL SYSTEMS`;
}

export function WheelSearchOverlay({
  open,
  query,
  scope,
  systemId,
  origin,
  systemName,
  systemOptions,
  onClose,
  onSubmit,
  onQueryChange,
  onScopeChange,
  onSystemChange,
}: OverlayProps) {
  const [activeRow, setActiveRow] = useState(0);
  const [activeCol, setActiveCol] = useState(0);
  const gamepadInterval = useRef<number | null>(null);
  const gamepadArmed = useRef(false);
  const lastPressedState = useRef({
    up: false,
    down: false,
    left: false,
    right: false,
    a: false,
    b: false,
    start: false,
    select: false,
    l1: false,
    r1: false,
  });

  const activeKey = KEY_ROWS[activeRow]?.[activeCol] || KEY_ROWS[0][0];
  const scopeLabel = useMemo(() => getScopeLabel(origin, systemName), [origin, systemName]);
  const resolvedSystemName = useMemo(() => {
    if (systemId) {
      const match = systemOptions.find((option) => option.id === systemId);
      if (match?.name) return match.name;
    }
    return systemName || 'Selected System';
  }, [systemId, systemName, systemOptions]);

  useEffect(() => {
    if (!open) return;
    setActiveRow(0);
    setActiveCol(0);
  }, [open]);

  const clampSelection = useCallback((nextRow: number, nextCol: number) => {
    const row = Math.max(0, Math.min(KEY_ROWS.length - 1, nextRow));
    const col = Math.max(0, Math.min(KEY_ROWS[row].length - 1, nextCol));
    setActiveRow(row);
    setActiveCol(col);
  }, []);

  const toggleScope = useCallback(() => {
    if (origin === 'system-wheel') {
      onScopeChange(scope === 'all' ? 'system' : 'all');
      return;
    }
    onScopeChange(scope === 'system' ? 'all' : 'system');
  }, [onScopeChange, origin, scope]);

  const activateKey = useCallback((key: KeyDef) => {
    if (key.type === 'char' && key.value) {
      onQueryChange(`${query}${key.value}`);
      return;
    }
    if (key.type === 'space') {
      onQueryChange(`${query} `);
      return;
    }
    if (key.type === 'backspace') {
      onQueryChange(query.slice(0, -1));
      return;
    }
    if (key.type === 'clear') {
      onQueryChange('');
      return;
    }
    if (key.type === 'scope') {
      toggleScope();
      return;
    }
    if (key.type === 'search') {
      onSubmit();
    }
  }, [onQueryChange, onSubmit, query, toggleScope]);

  useEffect(() => {
    if (!open) return;
    const handler = (event: KeyboardEvent) => {
      if (webOsClientMenuOwnsInput()) {
        event.preventDefault();
        return;
      }
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
        return;
      }
      if (!event.ctrlKey && !event.metaKey && !event.altKey && event.key.length === 1) {
        event.preventDefault();
        const nextChar = event.key === ' ' ? ' ' : event.key.toUpperCase();
        onQueryChange(`${query}${nextChar}`);
        return;
      }
      if (event.key === 'ArrowUp') {
        event.preventDefault();
        clampSelection(activeRow - 1, activeCol);
        return;
      }
      if (event.key === 'ArrowDown') {
        event.preventDefault();
        clampSelection(activeRow + 1, activeCol);
        return;
      }
      if (event.key === 'ArrowLeft') {
        event.preventDefault();
        clampSelection(activeRow, activeCol - 1);
        return;
      }
      if (event.key === 'ArrowRight') {
        event.preventDefault();
        clampSelection(activeRow, activeCol + 1);
        return;
      }
      if (event.key === 'Backspace') {
        event.preventDefault();
        onQueryChange(query.slice(0, -1));
        return;
      }
      if (event.key === 'PageUp' || event.key === 'PageDown') {
        event.preventDefault();
        toggleScope();
        return;
      }
      if (event.key === 'Enter') {
        event.preventDefault();
        onSubmit();
        return;
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [activeCol, activeRow, clampSelection, onClose, onQueryChange, onSubmit, query, toggleScope, open]);

  useEffect(() => {
    if (!open) return;
    const disarmUntilNeutral = () => {
      gamepadArmed.current = false;
      lastPressedState.current = {
        up: false,
        down: false,
        left: false,
        right: false,
        a: false,
        b: false,
        start: false,
        select: false,
        l1: false,
        r1: false,
      };
    };

    const poll = () => {
      if (webOsClientMenuOwnsInput()) {
        disarmUntilNeutral();
        return;
      }
      const gamepads = navigator.getGamepads?.();
      if (!gamepads) return;
      const state = readStandardGamepadState(gamepads);
      const { up, down, left, right, start, select, l1, r1 } = state;
      const a = state.confirm;
      const b = state.back;

      const anyPressed = up || down || left || right || a || b || start || select || l1 || r1;
      if (!gamepadArmed.current) {
        if (!anyPressed) {
          gamepadArmed.current = true;
        }
        return;
      }

      const prev = lastPressedState.current;
      if (up && !prev.up) {
        disarmUntilNeutral();
        clampSelection(activeRow - 1, activeCol);
      } else if (down && !prev.down) {
        disarmUntilNeutral();
        clampSelection(activeRow + 1, activeCol);
      } else if (left && !prev.left) {
        disarmUntilNeutral();
        clampSelection(activeRow, activeCol - 1);
      } else if (right && !prev.right) {
        disarmUntilNeutral();
        clampSelection(activeRow, activeCol + 1);
      } else if (a && !prev.a) {
        disarmUntilNeutral();
        activateKey(activeKey);
      } else if (b && !prev.b) {
        disarmUntilNeutral();
        onQueryChange(query.slice(0, -1));
      } else if (start && !prev.start) {
        disarmUntilNeutral();
        onSubmit();
      } else if (select && !prev.select) {
        disarmUntilNeutral();
        onClose();
      } else if ((l1 && !prev.l1) || (r1 && !prev.r1)) {
        disarmUntilNeutral();
        toggleScope();
      }

      lastPressedState.current = { up, down, left, right, a, b, start, select, l1, r1 };
    };

    gamepadInterval.current = window.setInterval(poll, 16);
    return () => {
      if (gamepadInterval.current) {
        window.clearInterval(gamepadInterval.current);
        gamepadInterval.current = null;
      }
      disarmUntilNeutral();
    };
  }, [activateKey, activeCol, activeKey, activeRow, clampSelection, onClose, onQueryChange, onSubmit, query, toggleScope, open]);

  if (!open) return null;

  return (
    <div className="absolute inset-0 z-40 flex items-center justify-center bg-black/80 backdrop-blur-md">
      <div className="w-[min(88vw,980px)] rounded-3xl border border-white/12 bg-black/85 px-6 py-6 text-white shadow-[0_24px_70px_rgba(0,0,0,0.55)]">
        <div className="mb-5 flex items-start justify-between gap-4">
          <div>
            <h2 className="text-sm font-semibold uppercase tracking-[0.28em] text-white/70">Search Library</h2>
            <p className="mt-2 text-xs uppercase tracking-[0.18em] text-white/40">
              Type directly · Enter searches · Escape or Select closes
            </p>
          </div>
          <div className="text-right">
            <div className="text-[10px] uppercase tracking-[0.22em] text-white/40">Scope</div>
            <div className="mt-1 text-sm font-medium text-white/80">
              {scope === 'all' ? 'ALL SYSTEMS' : resolvedSystemName}
            </div>
          </div>
        </div>

        <div className="mb-5 rounded-2xl border border-white/10 bg-white/[0.04] px-4 py-4">
          <div className="text-[10px] uppercase tracking-[0.22em] text-white/40">Query</div>
          <div className="mt-2 min-h-[2.2rem] text-2xl font-semibold tracking-[0.12em] text-white">
            {query || <span className="text-white/28">TYPE A TITLE</span>}
          </div>
        </div>

        <div className="mb-4 grid gap-3 rounded-2xl border border-white/10 bg-white/[0.03] px-4 py-4 md:grid-cols-2">
          <label className="block">
            <div className="text-[10px] uppercase tracking-[0.22em] text-white/40">Search Scope</div>
            <select
              value={scope}
              onChange={(event) => onScopeChange(event.target.value as WheelSearchScope)}
              className="mt-2 w-full rounded-xl border border-white/12 bg-black/45 px-3 py-3 text-sm font-medium text-white outline-none transition-colors hover:border-white/20 focus:border-white/30"
            >
              <option value="all">All Systems</option>
              <option value="system">Single System</option>
            </select>
          </label>
          <label className="block">
            <div className="text-[10px] uppercase tracking-[0.22em] text-white/40">Target System</div>
            <select
              value={systemId}
              onChange={(event) => onSystemChange(event.target.value)}
              className="mt-2 w-full rounded-xl border border-white/12 bg-black/45 px-3 py-3 text-sm font-medium text-white outline-none transition-colors hover:border-white/20 focus:border-white/30 disabled:cursor-not-allowed disabled:opacity-45"
              disabled={scope !== 'system' || systemOptions.length === 0}
            >
              {!systemOptions.length && (
                <option value={systemId || ''}>Loading systems...</option>
              )}
              {systemOptions.map((option) => (
                <option key={option.id} value={option.id}>
                  {option.name}
                </option>
              ))}
            </select>
          </label>
          <div className="md:col-span-2 text-[11px] uppercase tracking-[0.18em] text-white/50">
            {scope === 'all' ? 'ALL SYSTEMS' : scopeLabel}
          </div>
        </div>

        <div className="space-y-3">
          {KEY_ROWS.map((row, rowIndex) => (
            <div key={`row-${rowIndex}`} className="flex flex-wrap justify-center gap-3">
              {row.map((key, colIndex) => {
                const isActive = rowIndex === activeRow && colIndex === activeCol;
                const isWide = key.type === 'space' || key.type === 'search';
                return (
                  <button
                    key={key.id}
                    type="button"
                    onClick={() => activateKey(key)}
                    className={cn(
                      'rounded-2xl border px-4 py-3 text-sm font-semibold uppercase tracking-[0.18em] transition-all duration-150',
                      isWide ? 'min-w-[10.5rem]' : 'min-w-[4.35rem]',
                      isActive
                        ? 'border-primary bg-primary text-primary-foreground shadow-[0_0_0_1px_rgba(255,255,255,0.12),0_14px_36px_rgba(245,158,11,0.26)]'
                        : 'border-white/10 bg-white/[0.05] text-white/82 hover:border-white/20 hover:bg-white/[0.08]',
                    )}
                  >
                    {key.type === 'scope'
                      ? scope === 'all' ? 'ALL' : 'SYSTEM'
                      : key.label}
                  </button>
                );
              })}
            </div>
          ))}
        </div>

        <div className="mt-5 flex flex-wrap items-center justify-center gap-x-6 gap-y-2 text-[11px] uppercase tracking-[0.18em] text-white/42">
          <span>Keyboard Types Directly</span>
          <span>D-Pad / Arrows Move</span>
          <span>A Select</span>
          <span>Enter Search</span>
          <span>B / Backspace Delete</span>
          <span>L1/R1 Toggle Scope</span>
        </div>
      </div>
    </div>
  );
}
