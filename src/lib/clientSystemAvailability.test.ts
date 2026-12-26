import { describe, expect, it } from 'vitest';
import { getWebSystemStatusBadges, isSystemVisibleOnWebWheel, isSystemVisibleToClient } from './clientSystemAvailability';

describe('client system availability', () => {
  it('keeps 3DS visible while per-game launch preflight guards unsupported files', () => {
    expect(isSystemVisibleToClient('3ds', 'web')).toBe(true);
    expect(isSystemVisibleToClient('3ds', 'desktop-windows')).toBe(true);
    expect(isSystemVisibleToClient('3ds', 'ios')).toBe(true);
    expect(isSystemVisibleToClient('nes', 'web')).toBe(true);
  });

  it('shows Xbox 360 as browse-only on Web without changing other native clients', () => {
    expect(isSystemVisibleToClient('xbox360', 'desktop-windows')).toBe(true);
    expect(isSystemVisibleToClient('xbox360', 'web')).toBe(true);
    expect(isSystemVisibleToClient('xbox360', 'desktop-macos')).toBe(false);
    expect(isSystemVisibleToClient('xbox360', 'ios')).toBe(false);
    expect(isSystemVisibleToClient('xbox', 'web')).toBe(true);
  });

  it('reserves PS4 and PS5 systems for the separate PS5 native client', () => {
    for (const family of ['web', 'desktop-windows', 'desktop-macos', 'ios', 'android', 'fire-tv', 'webos'] as const) {
      expect(isSystemVisibleToClient('ps4', family)).toBe(false);
      expect(isSystemVisibleToClient('ps5', family)).toBe(false);
    }
  });

  it('lets Web hide beta and native catalogs independently with Native precedence', () => {
    expect(isSystemVisibleOnWebWheel(false, false, false, false)).toBe(true);
    expect(isSystemVisibleOnWebWheel(false, true, false, true)).toBe(false);
    expect(isSystemVisibleOnWebWheel(false, true, true, false)).toBe(true);
    expect(isSystemVisibleOnWebWheel(true, true, false, true)).toBe(true);
    expect(isSystemVisibleOnWebWheel(true, true, true, false)).toBe(false);
  });

  it('shows one Web status stamp, with Native taking precedence over Beta', () => {
    expect(getWebSystemStatusBadges(true, true)).toEqual({
      badge: 'Native', badgeTone: 'beta-stamp',
    });
    expect(getWebSystemStatusBadges(true, false)).toEqual({
      badge: 'Native', badgeTone: 'beta-stamp',
    });
    expect(getWebSystemStatusBadges(false, true)).toEqual({ badge: 'Beta', badgeTone: 'beta-stamp' });
    expect(getWebSystemStatusBadges(false, false)).toEqual({});
  });

  it('shows the Switch beta catalog on every client', () => {
    expect(isSystemVisibleToClient('switch', 'desktop-windows')).toBe(true);
    expect(isSystemVisibleToClient('switch', 'ios')).toBe(true);
    expect(isSystemVisibleToClient('switch', 'web')).toBe(true);
    expect(isSystemVisibleToClient('switch', 'webos')).toBe(true);
  });

  it('keeps Switch 2 catalog visibility to Web and Windows; PS5 has a separate native lane', () => {
    expect(isSystemVisibleToClient('switch2', 'web')).toBe(true);
    expect(isSystemVisibleToClient('switch2', 'desktop-windows')).toBe(true);
    for (const family of ['desktop-macos', 'ios', 'android', 'fire-tv', 'webos'] as const) {
      expect(isSystemVisibleToClient('switch2', family)).toBe(false);
    }
  });
});
