import { describe, expect, it } from 'vitest';
import { getCircularNeighborIndexes } from './wheelNavigation';

describe('circular wheel navigation helpers', () => {
  it('prioritizes the selected item and balanced neighbors across list boundaries', () => {
    expect(getCircularNeighborIndexes(7, 0, 3)).toEqual([0, 6, 1, 5, 2, 4, 3]);
    expect(getCircularNeighborIndexes(2, 0, 3)).toEqual([0, 1]);
  });
});
