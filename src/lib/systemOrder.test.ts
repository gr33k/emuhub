import { describe, expect, it } from 'vitest';
import { normalizeSystemSortMode, sortSystemList } from './systemOrder';

describe('shared system order contract', () => {
  it('maps legacy saved modes without losing an explicit choice', () => {
    expect(normalizeSystemSortMode(undefined)).toBe('manufacturer_year');
    expect(normalizeSystemSortMode('alpha')).toBe('alphabetical');
    expect(normalizeSystemSortMode('manufacturer')).toBe('manufacturer_alpha');
  });

  it('pins Favorites and Arcade and respects server rank after filtering', () => {
    const systems = [
      { id: 'snes', name: 'SNES', orderIndex: { manufacturer_year: 5 } },
      { id: 'arcade', name: 'Arcade' },
      { id: 'segaSG', name: 'SG-1000', orderIndex: { manufacturer_year: 12 } },
      { id: 'favorites', name: 'Favorites' },
    ];
    expect(sortSystemList(systems, 'manufacturer_year').map((system) => system.id)).toEqual(['favorites', 'arcade', 'snes', 'segaSG']);
    expect(sortSystemList(systems.filter((system) => system.id !== 'snes'), 'manufacturer_year').map((system) => system.id)).toEqual(['favorites', 'arcade', 'segaSG']);
  });

  it('uses a safe pinned alphabetical fallback for an old cached response', () => {
    const systems = [
      { id: 'snes', name: 'SNES' },
      { id: 'arcade', name: 'Arcade' },
      { id: 'nes', name: 'NES' },
    ];
    expect(sortSystemList(systems, 'manufacturer_year').map((system) => system.id)).toEqual(['arcade', 'nes', 'snes']);
  });
});
