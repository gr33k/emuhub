import { expect, it } from 'vitest';
import { findWheelReturnIndex } from './wheelReturnSelection';

const items: Record<string, { title: string; cloneof?: string }> = {
  '10 Yard Fight (USA)': { title: '10 Yard Fight' },
  'Zelda II - The Adventure of Link (USA)': { title: 'Zelda II The Adventure of Link' },
  'Zelda II - The Adventure of Link (Japan)': { title: 'Zelda II The Adventure of Link', cloneof: 'Zelda II - The Adventure of Link (USA)' },
};
const gameKeys = ['10 Yard Fight (USA)', 'Zelda II - The Adventure of Link (USA)'];

it('returns to the exact selected game from a direct-link slug', () => {
  expect(findWheelReturnIndex(items, gameKeys, 'zelda-ii-the-adventure-of-link')).toBe(1);
  expect(findWheelReturnIndex(items, gameKeys, 'Zelda II - The Adventure of Link (USA)')).toBe(1);
});

it('returns a filtered clone to its visible parent', () => {
  expect(findWheelReturnIndex(items, gameKeys, 'Zelda II - The Adventure of Link (Japan)')).toBe(1);
});

it('ignores unknown or malformed requests', () => {
  expect(findWheelReturnIndex(items, gameKeys, 'missing-game')).toBe(-1);
  expect(findWheelReturnIndex(items, gameKeys, '%')).toBe(-1);
});
