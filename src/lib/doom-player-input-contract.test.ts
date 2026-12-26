import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const source = readFileSync(resolve(process.cwd(), 'public', 'emulator-player.html'), 'utf8');

describe('PrBoom input device selection', () => {
  it('selects RetroKeyboard/Mouse only for Doom keyboard mode', () => {
    expect(source).toContain("if (systemId === 'doom') {\n            lines.push(`input_libretro_device_p1 = \"${requestedKeyboardMode === 'retropad' ? '1' : '3'}\"`);");
    expect(source).toContain("const device = requestedKeyboardMode === 'retropad' ? 1 : 3;\n        [0, 100, 300, 750, 1500, 3000]");
    expect(source).toContain("if (systemId !== 'doom') return;");
  });

  it('applies the selected device after startup without changing Quake II', () => {
    expect(source).toContain("const existingDoomReady = window.EJS_ready;");
    expect(source).toContain("const existingDoomOnGameStart = window.EJS_onGameStart;");
    expect(source).toContain("if (systemId !== 'quake2') return false;");
    expect(source).toContain("scheduleQuake2RuntimeControllerDevice('game-start');");
  });
});
