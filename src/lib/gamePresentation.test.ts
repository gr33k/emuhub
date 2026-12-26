import { afterAll, describe, expect, it, vi } from 'vitest';
import { readFileSync, existsSync } from 'node:fs';
import { formatLaunchDisplayTitle, getGameDisplayTitle, getGameVariantTags } from './gamePresentation';
import { buildLaunchRouteState } from './launchArt';
import { SYSTEMS } from '@/config/systems';
import { PLATFORM_ICONS } from '@/config/platformIcons';

vi.hoisted(() => vi.stubEnv('VITE_API_BASE', 'https://emuhub.test'));
afterAll(() => vi.unstubAllEnvs());

describe('display-only game names', () => {
  it.each([
    ['Avatar.The.Last.Airbender.PS2', 'ps2', 'Avatar The Last Airbender'],
    ['Black.PS2.iso', 'ps2', 'Black'],
    ['GTA.Liberty.City.Stories.PS2', 'ps2', 'GTA Liberty City Stories'],
    ['Final Fantasy X-2 (USA).iso', 'ps2', 'Final Fantasy X-2'],
    ['Getaway, The - Black Monday (USA) (En,Fr,Es)', 'ps2', 'The Getaway - Black Monday'],
    ['Twisted Metal', 'ps3', 'Twisted Metal'],
    ['1949 - NBA 10 The Inside (US).iso', 'psp', 'NBA 10 The Inside'],
    ['A.E', 'x1', 'A.E'],
    ["A.J.'s World of Discovery (DOS, English).zip", 'scummvm', "A.J.'s World of Discovery"],
    ['A+M+O+K (USA)', 'segaSaturn', 'A+M+O+K'],
    ['quake-ii.zip', 'quake2', 'Quake II'],
  ])('formats %s without changing the identifier', (key, system, expected) => {
    expect(getGameDisplayTitle(key, key, system)).toBe(expected);
    const state = buildLaunchRouteState(system, key, key);
    expect(state.launchGameKey).toBe(key);
    expect(new URL(state.launchArt.sources[0]).pathname).toBe(`/data/${system}/logos/${encodeURIComponent(`${key}.png`)}`);
  });

  it('uses the saved logo revision without changing the direct launch key', () => {
    const key = 'Final Fantasy X-2 (USA).iso';
    const state = buildLaunchRouteState('ps2', key, key, true, { logo_revision: 'rev 2' });

    expect(state.launchGameKey).toBe(key);
    expect(state.launchArt.title).toBe('Final Fantasy X-2');
    const [logo, fallback] = state.launchArt.sources.map((source) => new URL(source));
    expect(logo.pathname).toBe(`/data/ps2/logos/${encodeURIComponent(`${key}.png`)}`);
    expect(logo.searchParams.get('v')).toBe('rev 2');
    expect(fallback.pathname).toBe('/data/main/logos/ps2.png');
  });

  it.each(['psx', 'ps2', 'ps3', 'segaSaturn', 'segaCD', 'pcecd', 'pcfx', 'cdi', '3do', 'neocd', 'gamecube', 'wii', 'dreamcast'])('retains raw-source disc tags for %s', system => {
    const game = { title: 'A Game', source_file: 'A Game (USA).disk2' };
    expect(formatLaunchDisplayTitle(system, 'A Game (USA)', game)).toBe('A Game (Disc 2)');
    expect(game.title).toBe('A Game');
    expect(game.source_file).toBe('A Game (USA).disk2');
  });

  it('combines ScummVM platform and collection disc tags once', () => {
    expect(formatLaunchDisplayTitle('scummvm', 'Riven (CD Windows)[2 of 2]', { title: 'Riven', platform: 'windows' })).toBe('Riven (Windows) (Disc 2)');
    expect(formatLaunchDisplayTitle('scummvm', 'Astro Chicken (Floppy DOS)', { title: 'Astro Chicken', platform: 'floppy_dos' })).toBe('Astro Chicken (Floppy DOS)');
    expect(formatLaunchDisplayTitle('pcfx', 'Team Innocent - Disc B', { title: 'Team Innocent Disc B' })).toBe('Team Innocent (Disc B)');
  });

  it('keeps configured FDS translation visibility and Sega CD variants', () => {
    const game = { title: 'Metroid', source_file: 'Metroid (Japan) (En).fds' };
    expect(formatLaunchDisplayTitle('fds', 'Metroid', game)).toBe('Metroid (English Translation)');
    expect(formatLaunchDisplayTitle('fds', 'Metroid', game, { fds_language_label_mode: 'none' })).toBe('Metroid');
    expect(getGameVariantTags('segaCD', 'Fahrenheit (32X) (Disc 1)')).toEqual(['32X', 'Disc 1']);
  });

  it('keeps every registered system in the shared icon map', () => {
    for (const [id, system] of Object.entries(SYSTEMS)) {
      expect(system.name, id).toBeTruthy();
      expect(PLATFORM_ICONS[id], id).toBeTruthy();
      expect(existsSync(`public/default-theme/icons/${id}.png`), id).toBe(true);
    }
    const server = readFileSync('server/server.js', 'utf8');
    expect(server).toContain('psx: 57, ps2: 58, ps3: 59, psp: 61');
    expect(SYSTEMS.ps2.name).toBe('PlayStation 2');
    expect(SYSTEMS.ps3.name).toBe('PlayStation 3');
    expect(SYSTEMS.ps3.releaseStatus).toBe('beta');
  });

  it('keeps the child Dolphin loader from overwriting the parent display title', () => {
    const source = readFileSync('public/dolphin-player.html', 'utf8');
    expect(source).toContain('statusTitleEl.textContent = requestedLaunchTitle || prettifyLaunchTitle');
    expect(source).toContain('const launchTitle = requestedLaunchTitle || prettifyLaunchTitle');
  });
});
