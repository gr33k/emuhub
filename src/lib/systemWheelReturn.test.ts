import { describe, expect, it } from 'vitest';
import {
  FAVORITES_SYSTEM_ID,
  buildFavoritesSystemReturnState,
  parseSystemWheelReturnState,
  resolveInitialSystemId,
} from '@/lib/systemWheelReturn';

describe('Favorites system-wheel return state', () => {
  it('carries the synthetic system and current count for immediate wheel restoration', () => {
    expect(buildFavoritesSystemReturnState(4)).toEqual({
      selectedSystemId: FAVORITES_SYSTEM_ID,
      favoriteCount: 4,
    });
  });

  it('normalizes invalid counts and rejects unrelated route state', () => {
    expect(buildFavoritesSystemReturnState(-2).favoriteCount).toBe(0);
    expect(parseSystemWheelReturnState({ selectedSystemId: FAVORITES_SYSTEM_ID, favoriteCount: 4 })).toEqual({
      selectedSystemId: FAVORITES_SYSTEM_ID,
      favoriteCount: 4,
    });
    expect(parseSystemWheelReturnState({ selectedSystemId: 'nes', favoriteCount: 4 })).toBeNull();
    expect(parseSystemWheelReturnState({ selectedSystemId: FAVORITES_SYSTEM_ID, favoriteCount: 'many' })).toBeNull();
  });
});

describe('Initial system selection', () => {
  const systems = ['3do', 'amiga', 'arcade', 'n64'];

  it('starts a fresh frontend session on Arcade instead of the alphabetic first system', () => {
    expect(resolveInitialSystemId(systems)).toBe('arcade');
  });

  it('preserves explicit admin defaults and valid session restoration', () => {
    expect(resolveInitialSystemId(systems, { configuredDefault: 'n64' })).toBe('n64');
    expect(resolveInitialSystemId(systems, { lastSystem: 'amiga', configuredDefault: 'n64' })).toBe('amiga');
    expect(resolveInitialSystemId(systems, { lastSystem: FAVORITES_SYSTEM_ID, favoriteCount: 2 })).toBe(FAVORITES_SYSTEM_ID);
  });

  it('falls back safely when Arcade is unavailable', () => {
    expect(resolveInitialSystemId(['nes', 'snes'])).toBe('nes');
    expect(resolveInitialSystemId([])).toBeNull();
  });
});
