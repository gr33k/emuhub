import { expect, it } from 'vitest';
import { wheelWarmHorizon } from './wheelWarmHorizon';

it('prepares at most 420 web entries even with a 9,149-game library', () => {
  const keys = Array.from({ length: 9149 }, (_, i) => `Game ${i}`);
  for (const center of [0, 4000, 9148]) {
    const expected = keys.map((_, i) => i)
      .sort((a, b) => Math.abs(a - center) - Math.abs(b - center))
      .slice(0, 420).map(i => keys[i]);
    expect(wheelWarmHorizon(keys, center, 'web')).toEqual(expected);
  }
});

it('prepares only the 64 nearest Windows entries in a large game library', () => {
  const keys = Array.from({ length: 9149 }, (_, i) => `Game ${i}`);
  for (const center of [0, 4000, 9148]) {
    const expected = keys.map((_, i) => i)
      .sort((a, b) => Math.abs(a - center) - Math.abs(b - center))
      .slice(0, 64).map(i => keys[i]);
    expect(wheelWarmHorizon(keys, center, 'desktop-windows')).toEqual(expected);
  }
});

it('retains the entire short wheel and handles an empty library', () => {
  expect(wheelWarmHorizon(['A', 'B', 'C'], 1, 'web')).toEqual(['B', 'A', 'C']);
  expect(wheelWarmHorizon([], 0, 'web')).toEqual([]);
});

it('bounds invalid or fractional saved positions without an unbounded loop', () => {
  for (const center of [NaN, Infinity, -50]) {
    expect(wheelWarmHorizon(['A', 'B', 'C'], center, 'web')).toEqual(['A', 'B', 'C']);
  }
  expect(wheelWarmHorizon(['A', 'B', 'C'], 1.7, 'web')).toEqual(['B', 'A', 'C']);
  expect(wheelWarmHorizon(['A', 'B', 'C'], 500, 'web')).toEqual(['C', 'B', 'A']);
});

it.each(['ios', 'desktop-macos', 'webos', 'fire-tv', 'android'] as const)(
  'preserves the existing %s ordering and scope', family => {
    const keys = Array.from({ length: 500 }, (_, i) => `Game ${i}`);
    const expected = keys.map((_, i) => i)
      .sort((a, b) => Math.abs(a - 250) - Math.abs(b - 250))
      .map(i => keys[i]);
    expect(wheelWarmHorizon(keys, 250, family)).toEqual(expected);
  },
);
