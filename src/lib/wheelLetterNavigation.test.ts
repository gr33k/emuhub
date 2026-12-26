import { expect, it } from 'vitest';
import { buildWheelLetterStarts, wheelLetterDestination } from './wheelLetterNavigation';

it('jumps alphabetically even when pretty titles do not match catalog order', () => {
  const starts = buildWheelLetterStarts([
    { label: '$100,000 Pyramid', navigationLabel: '$100,000 Pyramid (1988)' },
    { label: "'Nam 1965", navigationLabel: "'Nam 1965" },
    { label: 'The 5th Fleet', navigationLabel: '5th Fleet, The (1994)' },
    { label: 'Zelda', navigationLabel: 'Zelda' },
    { label: 'Atlantis', navigationLabel: 'Atlantis' },
    { label: 'Mario', navigationLabel: 'Mario' },
    { label: 'Another A', navigationLabel: 'Another A' },
  ]);
  expect(wheelLetterDestination(starts, '$100,000 Pyramid', 1)).toBe(4);
  expect(wheelLetterDestination(starts, 'Atlantis', 1)).toBe(5);
  expect(wheelLetterDestination(starts, 'Mario', 1)).toBe(1);
  expect(wheelLetterDestination(starts, 'Zelda', 1)).toBe(0);
  expect(wheelLetterDestination(starts, 'Atlantis', -1)).toBe(0);
  expect(wheelLetterDestination(starts, '$100,000 Pyramid', -1)).toBe(3);
});

it('creates only one destination per letter in a 7,200-item catalog', () => {
  const starts = buildWheelLetterStarts(Array.from({ length: 7200 }, (_, index) => ({
    label: 'Display title', navigationLabel: `${String.fromCharCode(65 + index % 26)} ${index}`,
  })));
  expect(starts).toHaveLength(26);
  expect(wheelLetterDestination(starts, 'A game', 1)).toBe(1);
  expect(wheelLetterDestination(starts, 'Z game', 1)).toBe(0);
});
