import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

import { PLATFORM_ICONS } from './platformIcons';

describe('platform icon registry', () => {
  it('includes the Famicom Disk System icon route', () => {
    expect(PLATFORM_ICONS.fds).toMatch(/\/api\/platform-icon\/fds$|\/default-theme\/icons\/fds\.png$/);
  });

  it('bundles the official 32x32 PlayStation 2 admin icon', () => {
    expect(PLATFORM_ICONS.ps2).toMatch(/\/api\/platform-icon\/ps2$|\/default-theme\/icons\/ps2\.png$/);

    const icon = fs.readFileSync(path.resolve('public/default-theme/icons/ps2.png'));
    expect(icon.subarray(1, 4).toString('ascii')).toBe('PNG');
    expect(icon.readUInt32BE(16)).toBe(32);
    expect(icon.readUInt32BE(20)).toBe(32);
  });

  it('bundles the official 32x32 SuperGrafx system icon', () => {
    expect(PLATFORM_ICONS.supergrafx).toMatch(/\/api\/platform-icon\/supergrafx|\/default-theme\/icons\/supergrafx\.png/);

    const icon = fs.readFileSync(path.resolve('public/default-theme/icons/supergrafx.png'));
    expect(icon.subarray(1, 4).toString('ascii')).toBe('PNG');
    expect(icon.readUInt32BE(16)).toBe(32);
    expect(icon.readUInt32BE(20)).toBe(32);
  });
});
