import { describe, expect, it } from 'vitest';
import { assetUrl, gameLogoUrl, withCacheBust } from '@/config/api';

describe('per-game logo replacement revisions', () => {
  it('changes only the replaced logo cache key', () => {
    expect(gameLogoUrl('snes', 'Arcana (USA)', { logo_revision: 'fixed-image' }, 'theme-old'))
      .toBe(withCacheBust(assetUrl('snes', 'logo', 'Arcana (USA).png'), 'fixed-image'));
    expect(gameLogoUrl('snes', 'Other', {}, 'theme-old'))
      .toBe(withCacheBust(assetUrl('snes', 'logo', 'Other.png'), 'theme-old'));
    expect(withCacheBust(assetUrl('snes', 'background', 'Arcana (USA).png'), 'theme-old'))
      .toContain('v=theme-old');
  });
  it('preserves unversioned launch-art behavior for unchanged games', () => {
    expect(gameLogoUrl('nes', 'Game')).toBe(assetUrl('nes', 'logo', 'Game.png'));
    expect(gameLogoUrl('nes', 'Game', { logo_revision: null }, 'theme')).toContain('v=theme');
  });
});
