import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { isWebNativeOnlySystem } from './webNativeOnly';
import { getWebSystemStatusBadges, isSystemVisibleOnWebWheel } from './clientSystemAvailability';

const source = readFileSync(resolve(process.cwd(), 'src/pages/SystemWheel.tsx'), 'utf8');

describe('Web system-wheel native status', () => {
  it.each(['3ds', 'ps2', 'ps3', 'vita', 'xbox', 'xbox360', 'wiiu', 'switch', 'switch2'])(
    'uses the Native stamp and native visibility gate for %s',
    (id) => {
      const nativeOnly = isWebNativeOnlySystem(id, false);
      expect(getWebSystemStatusBadges(nativeOnly, true).badge).toBe('Native');
      expect(isSystemVisibleOnWebWheel(nativeOnly, true, false, true)).toBe(true);
      expect(isSystemVisibleOnWebWheel(nativeOnly, true, true, false)).toBe(false);
    },
  );

  it('shares the game-launch native-only rule for both Web wheel checks', () => {
    expect(source).toContain('isWebNativeOnlySystem(system.id, system.webNativeOnly === true)');
    expect(source).toContain('getWebSystemStatusBadges(isWebNativeOnlySystem(s.id, s.webNativeOnly === true)');
    expect(getWebSystemStatusBadges(isWebNativeOnlySystem('arcade', false), false).badge).toBeUndefined();
  });
});
