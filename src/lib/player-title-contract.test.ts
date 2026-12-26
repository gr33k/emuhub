import { describe, expect, it } from 'vitest';
import { prettifyGameDisplayTitle } from '@/lib/playerTitle';

describe('player loading title', () => {
  it('preserves dotted game titles that are not filenames', () => {
    expect(prettifyGameDisplayTitle('A.E', 'A.E')).toBe('A.E');
  });

  it('still strips known archive extensions from filename-style titles', () => {
    expect(prettifyGameDisplayTitle('quake-ii.zip', 'quake-ii')).toBe('Quake II');
  });

  it('removes dump markers and repeated Neo Geo CD catalog titles', () => {
    expect(prettifyGameDisplayTitle('Samurai Shodown [!] Samurai Shodown', 'Samurai Shodown [!]')).toBe('Samurai Shodown');
  });

  it('removes trailing Neo Geo CD aliases from the friendly loader title', () => {
    expect(prettifyGameDisplayTitle('Samurai Shodown[!][Samurai Spirits]', 'Samurai Shodown (1994)(SNK)(Jp-US)[!][Samurai Spirits]')).toBe('Samurai Shodown');
  });
});
