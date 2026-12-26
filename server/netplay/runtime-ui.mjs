// Only the isolated Netplay page installs these restrictions.
export const lockedSettings = [
  'retroarch_core', 'ejs_threads', 'webgl2Enabled', 'vsync', 'fastForward', 'ff-ratio',
  'slowMotion', 'sm-ratio', 'rewindEnabled', 'rewind-granularity', 'save-state-slot',
  'save-state-location', 'save-save-interval', 'keyboardInput', 'altKeyboardInput',
];
export function standardControls(core) {
  const controls = Object.fromEntries([0, 1, 2, 3].map(port => [port,
    Object.fromEntries(Array.from({ length: 30 }, (_, key) => [key, { value: '', value2: '' }]))]));
  const keyboard = ['z', 'a', 'shift', 'enter', 'up arrow', 'down arrow', 'left arrow', 'right arrow', 'x', 's', core === 'fbneo' ? 'd' : 'q', core === 'fbneo' ? 'c' : 'w'];
  const pad = ['BUTTON_2', 'BUTTON_4', 'SELECT', 'START', 'DPAD_UP', 'DPAD_DOWN', 'DPAD_LEFT', 'DPAD_RIGHT', 'BUTTON_1', 'BUTTON_3', 'LEFT_TOP_SHOULDER', 'RIGHT_TOP_SHOULDER', 'LEFT_BOTTOM_SHOULDER', 'RIGHT_BOTTOM_SHOULDER', 'LEFT_STICK', 'RIGHT_STICK', 'LEFT_STICK_X:+1', 'LEFT_STICK_X:-1', 'LEFT_STICK_Y:+1', 'LEFT_STICK_Y:-1', 'RIGHT_STICK_X:+1', 'RIGHT_STICK_X:-1', 'RIGHT_STICK_Y:+1', 'RIGHT_STICK_Y:-1'];
  for (let key = 0; key < pad.length; key++) controls[0][key] = { value: keyboard[key] || '', value2: pad[key] };
  return controls;
}
export function installColecoKeypad(doc, manager) {
  const buttons = new Map([[1, 1], [2, 9], [3, 10], [4, 11], [5, 12], [6, 13], [7, 14], [8, 15], [9, 18], [0, 16]]);
  const held = new Map();
  const buttonFor = code => {
    const match = /^(?:Digit|Numpad)([0-9])$/.exec(code);
    return match ? buttons.get(Number(match[1])) : undefined;
  };
  const release = code => {
    const state = held.get(code);
    if (!state) return false;
    if (state.timer) clearTimeout(state.timer);
    held.delete(code);
    manager.simulateInput(0, state.button, 0);
    return true;
  };
  const keydown = event => {
    const button = buttonFor(event.code);
    if (button === undefined || held.has(event.code) || event.altKey || event.ctrlKey || event.metaKey ||
        doc.querySelector('dialog[open]') || event.target.closest?.('input, textarea, select, [contenteditable="true"]')) return;
    held.set(event.code, { button, pressedAt: Date.now(), timer: null });
    manager.simulateInput(0, button, button >= 16 ? 0x7fff : 1);
    event.preventDefault();
  };
  const keyup = event => {
    const state = held.get(event.code);
    if (!state) return;
    const remaining = Math.max(0, 200 - (Date.now() - state.pressedAt));
    if (remaining && !state.timer) state.timer = setTimeout(() => release(event.code), remaining);
    else if (!remaining) release(event.code);
    event.preventDefault();
  };
  const clear = () => { for (const code of held.keys()) release(code); };
  doc.addEventListener('keydown', keydown, true);
  doc.addEventListener('keyup', keyup, true);
  doc.defaultView?.addEventListener('blur', clear);
  return () => {
    clear();
    doc.removeEventListener('keydown', keydown, true);
    doc.removeEventListener('keyup', keyup, true);
    doc.defaultView?.removeEventListener('blur', clear);
  };
}
export function attachRuntimeUI(emu, { onExit }) {
  emu.on('exit', onExit);
  const setup = emu.setupSettingsMenu;
  emu.setupSettingsMenu = function (...args) {
    const coreKeys = (this.gameManager.getCoreOptions() || '').split('\n').map(line => line.split(/[;|]/)[0]).filter(Boolean);
    this.config.hideSettings = [...new Set([...lockedSettings, ...coreKeys, ...(this.config.hideSettings || [])])];
    return setup.apply(this, args);
  };
}

// Exit is final, unlike a transient disconnect. Release membership even after a core error.
export function createSessionExit({ stop, clearPlayer, release, returnToLobby, report }) {
  let pending;
  return () => {
    if (pending) return pending;
    pending = Promise.resolve().then(async () => {
      try { stop(); } catch { /* Continue server cleanup even after a core error. */ }
      clearPlayer();
      try { await release(); returnToLobby(); }
      catch (error) { pending = undefined; report(error); }
    });
    return pending;
  };
}
