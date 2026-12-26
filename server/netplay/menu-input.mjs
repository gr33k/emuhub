// Installed only on the isolated Netplay player, never on single-player cores.
export function gatePlayerInput(manager) {
  const original = manager.simulateInput;
  let blocked = false;
  const send = (player, key, value) => original.call(manager, player, key, value);
  manager.simulateInput = (player, key, value) => {
    // State load, rewind and speed hotkeys cannot disrupt a synchronized room.
    if (key >= 24) return;
    if (!blocked || value === 0) return send(player, key, value);
  };
  return {
    block(value) {
      blocked = value;
      if (value) for (let port = 0; port < 4; port++) {
        for (let key = 0; key < 24; key++) send(port, key, 0);
      }
    },
    restore() { manager.simulateInput = original; },
  };
}

export function controllerMenuAction(pad) {
  if (!pad || pad.mapping !== 'standard') return '';
  const pressed = index => pad.buttons[index]?.pressed === true;
  if (pressed(8) && pressed(9)) return 'menu';
  if (pressed(1)) return 'back';
  if (pressed(0)) return 'confirm';
  if (pressed(12) || pad.axes[1] < -0.6) return 'previous';
  if (pressed(13) || pad.axes[1] > 0.6) return 'next';
  if (pressed(14) || pad.axes[0] < -0.6) return 'previous';
  if (pressed(15) || pad.axes[0] > 0.6) return 'next';
  return '';
}
