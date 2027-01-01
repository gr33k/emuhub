export type CdiStick = 'left' | 'right' | 'off';
export const CDI_STICK_KEY = 'emuhub.web.cdi.pointerStick';

export function readCdiStick(): CdiStick {
  try {
    const value = localStorage.getItem(CDI_STICK_KEY);
    if (value === 'right' || value === 'off') return value;
  } catch { /* Session-only preference when storage is blocked. */ }
  return 'left';
}

type CdiEmulator = {
  getCore?: () => string;
  paused?: boolean;
  gameManager?: { simulateInput: (port: number, button: number, value: number) => void };
};

// EmulatorJS has already selected Player 1 and applied the user's bindings.
// Its stick half-axes are right, left, down, up; SAME moves via RetroPad 7..4.
export function attachCdiPointer(frame: Window & { EJS_emulator?: CdiEmulator }, stick: CdiStick) {
  const emulator = frame.EJS_emulator;
  const manager = emulator?.gameManager;
  if (stick === 'off' || emulator?.getCore?.() !== 'same_cdi' || typeof manager?.simulateInput !== 'function') return;

  const original = manager.simulateInput;
  const doc = frame.document;
  const first = stick === 'left' ? 16 : 20;
  const held = [false, false, false, false];
  const digital = [false, false, false, false];
  function release() {
    for (let i = 0; i < held.length; i++) {
      if (held[i] && !digital[i]) original.call(manager, 0, 7 - i, 0);
      held[i] = false;
    }
  }
  const input: typeof original = (port, button, value) => {
    if (port === 0 && button >= 4 && button <= 7) {
      const i = 7 - button;
      digital[i] = !!value;
      if (held[i]) return;
    }
    original.call(manager, port, button, value);
    const i = button - first;
    if (port !== 0 || i < 0 || i >= 4) return;
    // Separate press and release thresholds prevent chatter near the dead zone.
    const pressed = !emulator.paused && !doc.hidden && value >= 32767 * (held[i] ? 0.24 : 0.36);
    if (held[i] === pressed) return;
    held[i] = pressed;
    if (!digital[i]) original.call(manager, 0, 7 - i, Number(pressed));
  };
  manager.simulateInput = input;
  frame.addEventListener('gamepaddisconnected', release);
  doc.addEventListener('visibilitychange', release);
  window.addEventListener('blur', release);
  return () => {
    window.removeEventListener('blur', release);
    doc.removeEventListener('visibilitychange', release);
    frame.removeEventListener('gamepaddisconnected', release);
    if (manager.simulateInput === input) manager.simulateInput = original;
    release();
  };
}
