import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const playerSource = readFileSync(resolve(process.cwd(), 'public', 'emulator-player.html'), 'utf8');

describe('ScummVM player contract', () => {
  it('keeps native menus and account save sync on the direct-core lane without CSS game filters', () => {
    expect(playerSource).toContain("case 'global-menu':");
    expect(playerSource).toContain("case 'virtual-keyboard':");
    expect(playerSource).toContain("case 'sync-saves':");
    expect(playerSource).not.toContain('emuhub-scummvm-crt-overlay');
    expect(playerSource).not.toContain('emuhub_scummvm_visual_filter');
    expect(playerSource).toContain('createScummVMPlayerToolGamepadBridge');
    expect(playerSource).toContain('runtime.playerTools?.pulse?.(9)');
    expect(playerSource).toContain('runtime.playerTools?.pulse?.(8)');
    expect(playerSource).toContain("format: SCUMMVM_SAVE_BUNDLE_FORMAT");
    expect(playerSource).toContain("files,");
  });

  it('hashes stable save content instead of creating a new revision from a timestamp', () => {
    const encoderStart = playerSource.indexOf('function encodeScummVMSaveBundle');
    const restoreStart = playerSource.indexOf('function restoreScummVMSaveBundle');
    expect(encoderStart).toBeGreaterThan(-1);
    expect(restoreStart).toBeGreaterThan(encoderStart);
    const encoderSource = playerSource.slice(encoderStart, restoreStart);
    expect(encoderSource).not.toContain('createdAt');
  });
});
