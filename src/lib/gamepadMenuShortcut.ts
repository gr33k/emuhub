type ReadablePad = {
  id: string;
  mapping?: string;
  connected?: boolean;
  buttons?: ArrayLike<{ pressed?: boolean; value?: number } | null>;
};

export type MenuShortcut = 'auto' | 'home' | 'select-start' | 'custom' | 'off';
export interface MenuShortcutPreference {
  shortcut: MenuShortcut;
  customButton?: number;
}

const STORAGE_PREFIX = 'emuhub.player.menuShortcut.v1.';
const SN30_WINDOWS_RAW = /vendor:\s*2dc8\s+product:\s*6101/i;

function pressed(pad: ReadablePad, index: number): boolean {
  const button = pad.buttons?.[index];
  return Boolean(button?.pressed || Number(button?.value || 0) > 0.5);
}

function positions(pad: ReadablePad) {
  if (pad.mapping === 'standard') return { home: 16, select: 8, start: 9 };
  // Captured on the owner's Windows WebView2 SN30 Pro in Bluetooth mode.
  if (SN30_WINDOWS_RAW.test(pad.id)) return { home: 2, select: 10, start: 11 };
  return null;
}

export function menuShortcutStorageKey(id: string): string {
  return STORAGE_PREFIX + encodeURIComponent(id.trim());
}

export function readMenuShortcutPreference(id: string): MenuShortcutPreference {
  try {
    const value = JSON.parse(localStorage.getItem(menuShortcutStorageKey(id)) || '{}');
    if (['auto', 'home', 'select-start', 'custom', 'off'].includes(value.shortcut)) {
      return {
        shortcut: value.shortcut,
        customButton: Number.isInteger(value.customButton) && value.customButton >= 0 ? value.customButton : undefined,
      };
    }
  } catch { /* Storage may be blocked in private contexts. */ }
  return { shortcut: 'auto' };
}

export function writeMenuShortcutPreference(id: string, preference: MenuShortcutPreference): void {
  try {
    localStorage.setItem(menuShortcutStorageKey(id), JSON.stringify(preference));
    window.dispatchEvent(new CustomEvent('emuhub-menu-shortcut-change', { detail: id }));
  } catch { /* The current session can continue without persistence. */ }
}

export function isPadMenuShortcutPressed(pad: ReadablePad, preference: MenuShortcutPreference): boolean {
  if (pad.connected === false || preference.shortcut === 'off') return false;
  if (preference.shortcut === 'custom') {
    return preference.customButton !== undefined && pressed(pad, preference.customButton);
  }
  const layout = positions(pad);
  if (!layout) return false;
  const home = pressed(pad, layout.home);
  const selectStart = pressed(pad, layout.select) && pressed(pad, layout.start);
  if (preference.shortcut === 'home') return home;
  if (preference.shortcut === 'select-start') return selectStart;
  return home || selectStart;
}

export function isAnyGamepadMenuShortcutPressed(
  gamepads: ArrayLike<ReadablePad | null | undefined> | null | undefined,
): boolean {
  return Boolean(gamepads && Array.from(gamepads).some((pad) => pad
    && isPadMenuShortcutPressed(pad, readMenuShortcutPreference(pad.id))));
}
