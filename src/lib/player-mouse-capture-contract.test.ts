import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const hostSource = readFileSync(resolve(process.cwd(), 'src', 'pages', 'EmulatorPlayer.tsx'), 'utf8');
const sharedPlayerSource = readFileSync(resolve(process.cwd(), 'public', 'emulator-player.html'), 'utf8');
const quakePlayerSource = readFileSync(resolve(process.cwd(), 'public', 'quake-player.html'), 'utf8');

describe('computer mouse capture preference', () => {
  it('lives in the native player context menu and is forced off in gamepad mode', () => {
    expect(hostSource).toContain("Mouse capture: Off (Gamepad)");
    expect(hostSource).toContain("keyboardMode === 'raw' && mouseCapturePreferred");
    expect(hostSource).toContain("type: 'mouse-capture-preference'");
    expect(hostSource).toContain("if (isKeyboardToggleSystem && !e.shiftKey) return;");
  });

  it.each([
    ['shared player', sharedPlayerSource],
    ['Quake player', quakePlayerSource],
  ])('%s releases pointer lock when capture is disabled', (_label, source) => {
    expect(source).toContain("params.get('mouseCapture') !== '0'");
    expect(source).toContain("data.type !== 'mouse-capture-preference'");
    expect(source).toContain('if (!isMouseCaptureEnabled() && document.pointerLockElement)');
  });
});
