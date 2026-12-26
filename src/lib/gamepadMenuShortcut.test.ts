import { beforeEach, describe, expect, it } from 'vitest';
import {
  isAnyGamepadMenuShortcutPressed,
  isPadMenuShortcutPressed,
  readMenuShortcutPreference,
  writeMenuShortcutPreference,
} from '@/lib/gamepadMenuShortcut';

function pad(id: string, mapping: string, pressed: number[], count = 18) {
  return {
    id, mapping, connected: true,
    buttons: Array.from({ length: count }, (_, index) => ({ pressed: pressed.includes(index), value: pressed.includes(index) ? 1 : 0 })),
  };
}

describe('per-controller player menu shortcut', () => {
  beforeEach(() => localStorage.clear());

  it('uses Home or Select+Start on a standard controller, keeping Start alone in the game', () => {
    const id = 'Xbox Wireless Controller';
    expect(isAnyGamepadMenuShortcutPressed([pad(id, 'standard', [16])])).toBe(true);
    expect(isAnyGamepadMenuShortcutPressed([pad(id, 'standard', [8, 9])])).toBe(true);
    expect(isAnyGamepadMenuShortcutPressed([pad(id, 'standard', [9])])).toBe(false);
  });

  it('uses the physically measured Windows Bluetooth SN30 Pro positions', () => {
    const id = 'Bluetooth Wireless Controller (Vendor: 2dc8 Product: 6101)';
    expect(isAnyGamepadMenuShortcutPressed([pad(id, '', [2], 16)])).toBe(true);
    expect(isAnyGamepadMenuShortcutPressed([pad(id, '', [10, 11], 16)])).toBe(true);
    expect(isAnyGamepadMenuShortcutPressed([pad(id, '', [11], 16)])).toBe(false);
  });

  it('supports a selected shortcut or a recorded button for a generic raw pad', () => {
    const id = 'Generic USB Controller';
    writeMenuShortcutPreference(id, { shortcut: 'custom', customButton: 7 });
    expect(readMenuShortcutPreference(id)).toEqual({ shortcut: 'custom', customButton: 7 });
    expect(isAnyGamepadMenuShortcutPressed([pad(id, '', [7], 12)])).toBe(true);
    expect(isAnyGamepadMenuShortcutPressed([pad(id, '', [8], 12)])).toBe(false);
    expect(isPadMenuShortcutPressed(pad(id, '', [7], 12), { shortcut: 'off' })).toBe(false);
  });
});
