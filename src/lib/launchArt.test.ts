import { describe, expect, it, vi } from 'vitest';

vi.mock('@/config/api', () => ({
  assetUrl: (systemId: string, type: string, filename: string) => (
    `/data/${encodeURIComponent(systemId)}/${type}s/${encodeURIComponent(filename)}`
  ),
  gameLogoUrl: (systemId: string, key: string, game: { logo_revision?: string } = {}) => (
    `/data/${encodeURIComponent(systemId)}/logos/${encodeURIComponent(`${key}.png`)}`
      + (game.logo_revision ? `?v=${encodeURIComponent(game.logo_revision)}` : '')
  ),
}));
import {
  buildLaunchRouteState,
  readLaunchArt,
  readLaunchGameKey,
  resolveLaunchBootArt,
} from '@/lib/launchArt';

describe('launch art route handoff', () => {
  it('hands the selected game wheel logo to the player before config loading', () => {
    const state = buildLaunchRouteState('segaCD', 'Wonder Dog (USA)', 'Wonder Dog');
    const art = readLaunchArt(state, 'segaCD', 'wonder-dog-usa');

    expect(art?.title).toBe('Wonder Dog');
    expect(readLaunchGameKey(state, 'segaCD', 'wonder-dog-usa')).toBe('Wonder Dog (USA)');
    expect(art?.sources[0]).toContain('/data/segaCD/logos/Wonder%20Dog%20(USA).png');
    expect(art?.sources[1]).toContain('/data/main/logos/segaCD.png');
  });

  it('rejects stale navigation art for a different route', () => {
    const state = buildLaunchRouteState('nes', 'Metroid (USA)', 'Metroid');
    expect(readLaunchArt(state, 'nes', 'zelda-ii-the-adventure-of-link-usa')).toBeNull();
    expect(readLaunchGameKey(state, 'nes', 'zelda-ii-the-adventure-of-link-usa')).toBe('');
  });

  it('falls back directly to system art when a game has no wheel logo', () => {
    const state = buildLaunchRouteState('nes', 'Metroid (USA)', 'Metroid', false);
    expect(state.launchArt.sources).toHaveLength(1);
    expect(state.launchArt.sources[0]).toContain('/data/main/logos/nes.png');
  });

  it('resolves direct game routes to the pre-React wheel-art endpoint', () => {
    expect(resolveLaunchBootArt('/play/nes/10-yard-fight')).toEqual({
      source: '/api/launch-art/nes/10-yard-fight',
      fallbackSource: '/data/main/logos/nes.png',
    });
  });

  it('rejects malformed direct-route launch art paths', () => {
    expect(resolveLaunchBootArt('/play/../game')).toBeNull();
    expect(resolveLaunchBootArt('/play/nes/%2Fetc%2Fpasswd')).toBeNull();
    expect(resolveLaunchBootArt('/admin')).toBeNull();
  });
});
