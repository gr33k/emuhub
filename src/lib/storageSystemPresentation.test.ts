import { describe, expect, it } from 'vitest';
import { storageSystemLabel } from './storageSystemPresentation';

describe('storageSystemLabel', () => {
  it('names legacy media buckets without treating them as active systems', () => {
    expect(storageSystemLabel('thomson', 'thomson')).toBe('Thomson MO/TO Computers');
    expect(storageSystemLabel('ps2-disc', 'ps2-disc')).toBe('PlayStation 2 Disc Media');
    expect(storageSystemLabel('fbneo', 'fbneo')).toBe('Arcade (FinalBurn Neo)');
  });

  it('prefers a region-specific API or catalog label', () => {
    expect(storageSystemLabel('pce', 'PC Engine', 'TurboGrafx-16')).toBe('PC Engine');
    expect(storageSystemLabel('nes', 'nes', 'NES')).toBe('NES');
  });
});
