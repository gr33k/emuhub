import { describe, expect, it } from 'vitest';
import { isWebNativeOnlySystem } from './webNativeOnly';

describe('Web native-only catalog guard', () => {
  it.each(['3ds', 'ps2', 'ps3', 'vita', 'xbox', 'xbox360', 'wii', 'wiiu', 'switch', 'switch2'])(
    'blocks %s from Web launch routes',
    (systemId) => expect(isWebNativeOnlySystem(systemId)).toBe(true),
  );

  it('honors backend native-only status and leaves Web systems playable', () => {
    expect(isWebNativeOnlySystem('arcade')).toBe(false);
    expect(isWebNativeOnlySystem('msx')).toBe(false);
    expect(isWebNativeOnlySystem('arcade', true)).toBe(true);
  });
});
