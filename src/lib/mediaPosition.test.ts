import { describe, expect, it } from 'vitest';
import { parsePositionStyle, resolveVideoPosition, resolveVideoPositionAspect } from './mediaPosition';

describe('media position', () => {
  it('parses saved viewport geometry', () => {
    expect(parsePositionStyle('left:10vw;top:20vh;width:30vw;height:40vh;')).toEqual({
      left: '10vw',
      top: '20vh',
      width: '30vw',
      height: '40vh',
    });
  });

  it('keeps Layout Editor geometry authoritative over stale item metadata', () => {
    expect(resolveVideoPosition({
      savedLayoutPosition: 'left:39vw;top:35vh;width:21vw;height:22vh;',
      itemPosition: 'left:5vw;top:5vh;width:50vw;height:50vh;',
      defaultPosition: 'left:11vw;top:31vh;width:36vw;height:43vh;',
      themePosition: 'left:2vw;top:2vh;width:20vw;height:20vh;',
    })).toBe('left:39vw;top:35vh;width:21vw;height:22vh;');
  });

  it('resolves the physical aspect of mixed vw and vh layout geometry', () => {
    expect(resolveVideoPositionAspect(
      'left:17.5vw;top:28.0vh;width:29.3vw;height:30.1vh;',
      1920,
      1080,
    )).toBeCloseTo(1.7303, 3);
  });

  it('falls back through item, defaults, and theme when no saved layout exists', () => {
    expect(resolveVideoPosition({
      itemPosition: 'left:5vw;top:5vh;width:50vw;height:50vh;',
      defaultPosition: 'left:11vw;top:31vh;width:36vw;height:43vh;',
      themePosition: 'left:2vw;top:2vh;width:20vw;height:20vh;',
    })).toBe('left:5vw;top:5vh;width:50vw;height:50vh;');
  });
});
