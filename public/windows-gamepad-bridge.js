// Windows-only controller bridge for dedicated hosted player documents.
// Keep the SN30 mapping and Player 1 assignment in sync with emulator-player.html.
(() => {
  const clientCoreLane = String(new URLSearchParams(location.search).get('clientCoreLane') || 'web').trim().toLowerCase();
  if (clientCoreLane !== 'desktop-windows') return;
  function installWindowsSn30ProNormalization() {
    if (
      clientCoreLane !== 'desktop-windows'
      || navigator.__emuhubWindowsSn30ProNormalized
      || typeof navigator.getGamepads !== 'function'
    ) {
      return false;
    }
    const rawPadPattern = /\bvendor:\s*2dc8\b.*\bproduct:\s*6101\b/i;
    const standardToRawButton = Object.freeze([
      1, 0, 4, 3,
      6, 7, 8, 9,
      10, 11, 13, 14,
    ]);
    // WebView2 exposes this Bluetooth SN30 Pro's D-pad as hat axis 9.
    // The measured neutral value is 3.29; cardinal values are -1, -0.43,
    // 0.14, and 0.71, with the other values representing diagonals.
    const hatDirections = Object.freeze([
      [-1, true, false, false, false],
      [-0.71, true, false, false, true],
      [-0.43, false, false, false, true],
      [-0.14, false, true, false, true],
      [0.14, false, true, false, false],
      [0.43, false, true, true, false],
      [0.71, false, false, true, false],
      [1, true, false, true, false],
    ]);
    const originalGetGamepads = navigator.getGamepads.bind(navigator);
    const readButton = (button) => {
      const value = Math.max(0, Math.min(1, Number(button?.value) || 0));
      return {
        pressed: Boolean(button?.pressed) || value > 0.5,
        touched: Boolean(button?.touched) || value > 0,
        value,
      };
    };
    const syntheticButton = (pressed) => ({
      pressed,
      touched: pressed,
      value: pressed ? 1 : 0,
    });
    const normalizePad = (gamepad) => {
      if (
        !gamepad
        || String(gamepad.mapping || '').toLowerCase() === 'standard'
        || !rawPadPattern.test(String(gamepad.id || ''))
        || gamepad.buttons?.length !== 16
        || gamepad.axes?.length !== 10
      ) {
        return gamepad;
      }
      const rawButtons = Array.from(gamepad.buttons);
      const rawAxes = Array.from(gamepad.axes, (value) => Number(value) || 0);
      const hat = Number(rawAxes[9]);
      const nearestHat = hatDirections.reduce((closest, candidate) =>
        Math.abs(candidate[0] - hat) < Math.abs(closest[0] - hat) ? candidate : closest);
      const dpad = Math.abs(nearestHat[0] - hat) <= 0.15
        ? nearestHat.slice(1)
        : [false, false, false, false];
      const buttons = standardToRawButton.map((rawIndex) => readButton(rawButtons[rawIndex]));
      buttons.push(...dpad.map(syntheticButton), readButton(rawButtons[2]));
      return {
        id: String(gamepad.id || ''),
        index: Number(gamepad.index) || 0,
        connected: gamepad.connected !== false,
        mapping: 'standard',
        timestamp: Number(gamepad.timestamp) || 0,
        axes: rawAxes.slice(0, 4),
        buttons,
        vibrationActuator: gamepad.vibrationActuator || null,
      };
    };
    try {
      Object.defineProperty(navigator, 'getGamepads', {
        configurable: true,
        value: () => Array.from(originalGetGamepads())
          // WebView2 also exposes a UPS as a zero-button gamepad. EmulatorJS
          // assigns players by array position, so leave only usable pads.
          .filter((gamepad) => gamepad && gamepad.buttons?.length > 0)
          .map((gamepad, playerIndex) => {
            const normalized = normalizePad(gamepad);
            return normalized.index === playerIndex
              ? normalized
              : {
                id: normalized.id,
                index: playerIndex,
                connected: normalized.connected,
                mapping: normalized.mapping,
                timestamp: normalized.timestamp,
                axes: normalized.axes,
                buttons: normalized.buttons,
                vibrationActuator: normalized.vibrationActuator || null,
              };
          }),
      });
      Object.defineProperty(navigator, '__emuhubWindowsSn30ProNormalized', {
        configurable: true,
        value: true,
      });
      console.log('[EmuHub Player] Installed Windows SN30 Pro mapping');
      return true;
    } catch (error) {
      console.warn('[EmuHub Player] Windows SN30 Pro mapping failed:', error);
      return false;
    }
  }

  installWindowsSn30ProNormalization();

  // EmulatorJS can detect a controller but leave Player 1 set to "Not
  // Connected". In that state the EmuHub hotkey still works while the
  // game receives no input. Keep the selection current on Windows so a
  // pad connected after launch becomes Player 1 without restarting.
  function assignWindowsGamepadPlayerOne() {
    if (clientCoreLane !== 'desktop-windows') return false;
    const emulator = window.EJS_emulator;
    const select = emulator?.controlMenu?.querySelector('.ejs_gamepad_dropdown[index="0"]');
    if (!select || typeof navigator.getGamepads !== 'function') return false;
    const pads = Array.from(navigator.getGamepads() || []).filter((pad) => pad?.connected && pad.buttons?.length);
    if (!pads.length) return false;
    const available = new Set(pads.map((pad) => `${pad.id}_${pad.index}`));
    const current = String(select.value || '');
    if (available.has(current)) return true;
    const next = Array.from(select.options || []).find((option) => available.has(option.value));
    if (!next) return false;
    select.value = next.value;
    select.dispatchEvent(new Event('change', { bubbles: true }));
    console.log('[EmuHub Player] Assigned Windows gamepad to Player 1:', next.value);
    return true;
  }

  if (clientCoreLane === 'desktop-windows') {
    window.setInterval(assignWindowsGamepadPlayerOne, 750);
    window.addEventListener('gamepadconnected', () => window.setTimeout(assignWindowsGamepadPlayerOne, 250));
    window.addEventListener('gamepaddisconnected', () => window.setTimeout(assignWindowsGamepadPlayerOne, 250));
  }

})();
