import { describe, expect, it } from 'vitest';
import { buildGameRouteSlug, findGameKeyFromSlug } from './slug';

describe('public game launcher URLs', () => {
  it('uses the friendly title instead of dump metadata and aliases', () => {
    const key = 'Samurai Shodown (1994)(SNK)(Jp-US)[!][Samurai Spirits]';
    const items = {
      [key]: { title: 'Samurai Shodown[!][Samurai Spirits]' },
    };
    expect(buildGameRouteSlug(key, items[key].title, items)).toBe('samurai-shodown');
  });

  it('uses clean stable ordinals when friendly titles collide', () => {
    const first = 'Example Game (USA)';
    const second = 'Example Game (Europe)';
    const items = {
      [first]: { title: 'Example Game' },
      [second]: { title: 'Example Game' },
    };
    expect(buildGameRouteSlug(second, items[second].title, items)).toBe('example-game');
    expect(buildGameRouteSlug(first, items[first].title, items)).toBe('example-game-2');
    expect(findGameKeyFromSlug(items, 'example-game')).toBe(second);
    expect(findGameKeyFromSlug(items, 'example-game-2')).toBe(first);
  });

  it('never emits encoded spaces or catalog punctuation', () => {
    const slug = buildGameRouteSlug("Circuit's Edge (1990)", "Circuit's Edge");
    expect(slug).toBe('circuit-s-edge');
    expect(slug).not.toMatch(/%|\s/);
  });
});
