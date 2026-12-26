import { describe, expect, it } from 'vitest';
import { getFdsLanguageBadge, normalizeFdsLanguageLabelMode } from './fdsLanguageBadge';

describe('FDS language badges', () => {
  it('defaults to labeling English translations only', () => {
    expect(normalizeFdsLanguageLabelMode(undefined)).toBe('english');
    expect(getFdsLanguageBadge('fds', 'Metroid (Japan) (En) (1.1).fds', undefined)).toBe('English Translation');
    expect(getFdsLanguageBadge('fds', 'Metroid (Japan).fds', undefined)).toBeNull();
  });

  it('can hide every label or label both English translations and Japanese originals', () => {
    expect(getFdsLanguageBadge('fds', 'Metroid (Japan) (En) (1.1).fds', 'none')).toBeNull();
    expect(getFdsLanguageBadge('fds', 'Metroid (Japan) (En) (1.1).fds', 'both')).toBe('English Translation');
    expect(getFdsLanguageBadge('fds', 'Metroid (Japan).fds', 'both')).toBe('Japanese');
  });

  it('does not label another system or mistake an English word for a translation marker', () => {
    expect(getFdsLanguageBadge('nes', 'Metroid (Japan) (En).nes', 'both')).toBeNull();
    expect(getFdsLanguageBadge('fds', 'Michael English Daibouken (Japan).fds', 'english')).toBeNull();
  });
});
