import { describe, expect, it } from 'vitest';
import { getDiscBadge, parseDiscMarker } from '@/lib/discBadge';

describe('disc badge parsing', () => {
  it('recognizes normalized multi-disc source suffixes', () => {
    expect(parseDiscMarker('Final Fantasy VII (USA).disk1')).toBe('1');
    expect(getDiscBadge('Final Fantasy VIII (USA).disk4')).toBe('Disc 4');
  });

  it('preserves standard title markers', () => {
    expect(getDiscBadge('Metal Gear Solid (USA) (Disc 2)')).toBe('Disc 2');
    expect(getDiscBadge('Team Innocent - Disc B')).toBe('Disc B');
  });

  it('recognizes markers used across optical, ScummVM, and floppy collections', () => {
    expect(getDiscBadge('Panzer Dragoon Saga (USA) (Disc 3)')).toBe('Disc 3');
    expect(getDiscBadge('Blue Breaker (Japan) [CD2]')).toBe('Disc 2');
    expect(getDiscBadge('Riven - The Sequel to Myst.disk5')).toBe('Disc 5');
    expect(getDiscBadge('Game - Disk 4')).toBe('Disc 4');
  });

  it('recovers Dreamcast and other optical disc numbers from keys or source files', () => {
    const title = 'D2 v1.000[!]';
    const key = 'D2 v1.000 (2000)(Sega)(NTSC)(US)(Disc 4 of 4)[!]';
    const source = `${key}.chd`;
    expect(getDiscBadge(title) || getDiscBadge(key) || getDiscBadge(source)).toBe('Disc 4');
    expect(getDiscBadge('Night Trap (USA) (Disc 2).chd')).toBe('Disc 2');
    expect(getDiscBadge('Final Fantasy VII (Disc 3).bin')).toBe('Disc 3');
  });

  it('does not create badges for unnumbered titles', () => {
    expect(getDiscBadge('Discworld II - Missing Presumed...!?')).toBeNull();
    expect(getDiscBadge('Famicom Disk System')).toBeNull();
  });
});
