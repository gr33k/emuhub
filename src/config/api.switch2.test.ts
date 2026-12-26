import { describe, expect, it } from 'vitest';
import { preserveEmptyWebSwitch2Catalog, type SystemConfig } from './api';

const incomplete = { defaults: { video_shader: 'none' } } as SystemConfig;

describe('pending Switch 2 web config', () => {
  it('gives the web wheel an empty catalog without altering saved defaults', () => {
    const result = preserveEmptyWebSwitch2Catalog('switch2', 'web', incomplete);
    expect(result.items).toEqual({});
    expect(result.webNativeOnly).toBe(true);
    expect(result.defaults).toBe(incomplete.defaults);
    expect(incomplete.items).toBeUndefined();
  });

  it('does not change the native-client response', () => {
    expect(preserveEmptyWebSwitch2Catalog('switch2', 'desktop', incomplete)).toBe(incomplete);
  });

  it('does not change another system or a populated Switch 2 catalog', () => {
    expect(preserveEmptyWebSwitch2Catalog('ps2', 'web', incomplete)).toBe(incomplete);
    const populated = { ...incomplete, items: { 'Test game': { title: 'Test game' } } } as SystemConfig;
    expect(preserveEmptyWebSwitch2Catalog('switch2', 'web', populated)).toBe(populated);
  });
});
