import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const hostSource = readFileSync(resolve(process.cwd(), 'src', 'pages', 'EmulatorPlayer.tsx'), 'utf8');
const dolphinSource = readFileSync(resolve(process.cwd(), 'public', 'dolphin-player.html'), 'utf8');

describe('all-core player controls discovery contract', () => {
  it('integrates Game controls into the native gamepad toolbar button', () => {
    expect(hostSource).toContain("frameDocument.querySelectorAll<HTMLButtonElement>('.ejs_menu_bar .ejs_menu_button')");
    expect(hostSource).toContain("controlsButton.dataset.emuhubIntegratedControls = 'true'");
    expect(hostSource).toContain("controlsButton.setAttribute('aria-label', 'Game controls')");
    expect(hostSource).toContain("controlsButton.title = 'Game controls: input mode, button mapping, and help'");
    expect(hostSource).toContain("controlsLabel.textContent = 'Game controls'");
    expect(hostSource).toContain('__emuhubControlsToolbarListenerDocument');
    expect(hostSource).toContain('__emuhubControlsToolbarListenerDocument !== frameDocument');
    expect(hostSource).toContain("frameDocument.addEventListener('click'");
    expect(hostSource).toContain('frameWindow.__emuhubOpenNativeControlMapping = () =>');
    expect(hostSource).toContain('onRequestControlMapping={openNativeControlMapping}');
    expect(hostSource).toContain('setControlsOpen(true)');
    expect(hostSource).not.toContain("controlsLink.textContent = 'Default controls'");
  });

  it('restores the controls entry on demand without observing the emulator subtree', () => {
    expect(hostSource).toContain('const ensureIntegratedControlsButton = () =>');
    expect(hostSource).toContain('const ensureContextMenuExtensions = () =>');
    expect(hostSource).toContain('frameWindow.__emuhubEnsureControlsAccess = () =>');
    expect(hostSource).toContain("frameDocument.addEventListener('contextmenu'");
    expect(hostSource).not.toContain("observer.observe(frameDocument.body, { childList: true, subtree: true })");
  });

  it('allows the fullscreen controls dialog only when explicitly opened from the player menu', () => {
    expect(hostSource).toContain('open={controlsOpen && (!hidePlayerChrome || menuControlsOpen)}');
    expect(hostSource).toMatch(/else if \(selection === 1\) \{\s*setMenuControlsOpen\(true\);\s*setControlsOpen\(true\);\s*setPlayerMenuOpen\(false\);/);
    expect(hostSource).toContain('if (!open) setMenuControlsOpen(false)');
    expect(hostSource).toContain('if (hidePlayerChrome) setControlsOpen(false)');
    expect(hostSource).toContain('const hideExitChrome = hideHostExitChrome');
    expect(hostSource).toContain('|| (!webosTvClient && (pointerCaptured || isFullscreen));');
    expect(hostSource).toContain('{!hideExitChrome && (');
  });

  it('gives FinalBurn a compact context-menu exit without adding playfield chrome', () => {
    expect(hostSource).toContain("exitItem.dataset.emuhubExitGame = 'true'");
    expect(hostSource).toContain("exitLink.textContent = 'Exit game'");
    expect(hostSource).toContain('if (isFinalBurnCore)');
    expect(hostSource).toContain('exitGame()');
  });

  it('provides the same controls discovery entry for ScummVM and direct Dolphin lanes', () => {
    expect(hostSource).toContain("menu.dataset.emuhubFallbackContextMenu = 'true'");
    expect(hostSource).toContain("systemId !== 'scummvm'");
    expect(dolphinSource).toContain('function installDolphinControlsHelp()');
    expect(dolphinSource).toContain("item.dataset.emuhubDefaultControls = 'true'");
    expect(dolphinSource).toContain("link.textContent = 'Default controls'");
    expect(dolphinSource).toContain('One gameplay layout shared by the Dolphin and Ishiiruka lanes.');
  });
});
