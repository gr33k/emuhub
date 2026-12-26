import { describe, expect, it } from 'vitest';
import { buildThemePrompt, suggestThemePromptContext } from './themePrompts';

describe('Theme Editor prompt generator', () => {
  it('suggests a bar for Arcade and regional rooms for NES and ZX Spectrum', () => {
    expect(suggestThemePromptContext('arcade').room).toContain('arcade bar');
    expect(suggestThemePromptContext('nes', 1983)).toMatchObject({ market: 'United States', releaseYear: '1985' });
    expect(suggestThemePromptContext('fds', 1986).market).toBe('Japan');
    expect(suggestThemePromptContext('zxspectrum', 1982).market).toBe('United Kingdom');
    expect(suggestThemePromptContext('nes', 1983, 'jp').releaseYear).toBe('1983');
  });

  it('protects the gameplay screen and wheel readability in background prompts', () => {
    const prompt = buildThemePrompt({
      kind: 'background', systemId: 'nes', systemName: 'NES', releaseYear: '1985',
      market: 'United States', room: 'a lived-in bedroom',
      featuredGames: 'Super Mario Bros., Metroid', hasReference: true,
    });
    expect(prompt).toContain('black, blank screen');
    expect(prompt).toContain('left of center');
    expect(prompt).toContain('moving system/game wheel');
    expect(prompt).toContain('CRT television');
    expect(prompt).toContain('Super Mario Bros., Metroid');
    expect(prompt).toContain('current EmuHub asset');
  });

  it('keeps modern displays flat and logo output transparent', () => {
    const input = {
      systemId: 'ps3', systemName: 'PlayStation 3', releaseYear: '2006',
      market: 'United States', room: 'a modern living room',
      featuredGames: '', hasReference: false,
    };
    expect(buildThemePrompt({ ...input, kind: 'background' })).toContain('flat-panel television');
    const logo = buildThemePrompt({ ...input, kind: 'logo' });
    expect(logo).toContain('transparent PNG');
    expect(logo).toContain('never invent a near-copy');
  });

  it('asks for real boot and gameplay footage instead of pretending it exists', () => {
    const prompt = buildThemePrompt({
      kind: 'video', systemId: 'zxspectrum', systemName: 'ZX Spectrum', releaseYear: '1982',
      market: 'United Kingdom', room: 'a bedroom desk', featuredGames: '', hasReference: false,
    });
    expect(prompt).toContain('if ZX Spectrum has a real boot/logo sequence');
    expect(prompt).toContain('Never fabricate an "official" boot animation');
    expect(prompt).toContain('shot list, timing, edit recipe');
  });
});
