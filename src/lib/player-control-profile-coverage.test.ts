import { describe, expect, it } from 'vitest';
import { SYSTEMS } from '@/config/systems';
import { listDeclaredPlayerControlLanes, resolvePlayerControlProfile } from '@/lib/playerControlProfiles';
import { getHelpControlGuide } from '@/lib/helpControlGuide';

describe('all-system control help coverage', () => {
  it('assigns a graphical controls profile to every registered system', () => {
    for (const system of Object.values(SYSTEMS)) {
      const profile = resolvePlayerControlProfile(system.id);
      expect(profile.systemName).toBe(system.name);
      expect(profile.visual).toMatch(/^(computer|nes|standard|sega-six|arcade-six|n64|playstation|dual-analog)$/);
    }
  });

  it('inherits the system profile for every declared primary and alternate core', () => {
    const expectedLaneCount = Object.values(SYSTEMS)
      .reduce((total, system) => total + 1 + (system.altCores?.length || 0), 0);
    const lanes = listDeclaredPlayerControlLanes();
    expect(lanes).toHaveLength(expectedLaneCount);
    for (const lane of lanes) {
      expect(lane.coreId).toBeTruthy();
      expect(lane.profile.cores).toContain(lane.coreId);
    }
  });

  it('isolates the six-button arcade layout to FinalBurn lanes', () => {
    expect(resolvePlayerControlProfile('arcade', 'mame2003_plus').visual).toBe('standard');
    expect(resolvePlayerControlProfile('arcade', 'fbneo').visual).toBe('arcade-six');
    expect(resolvePlayerControlProfile('arcade', 'fbalpha2012_cps2').visual).toBe('arcade-six');
  });

  it('documents PlayStation face buttons for every PSX core lane', () => {
    for (const coreId of ['pcsx_rearmed', 'mednafen_psx_hw']) {
      const guide = getHelpControlGuide('psx', coreId);
      expect(guide.rows.find((row) => row.action === 'Cross / Circle')?.keyboard).toBe('Z / X');
    }
  });

  it('gives every declared core a public keyboard and gamepad guide', () => {
    for (const lane of listDeclaredPlayerControlLanes()) {
      const guide = getHelpControlGuide(lane.systemId, lane.coreId);
      expect(guide.systemName).toBe(lane.profile.systemName);
      expect(guide.coreId).toBe(lane.coreId);
      expect(guide.rows.length).toBeGreaterThan(0);
      for (const row of guide.rows) {
        expect(row.keyboard).toBeTruthy();
        expect(row.gamepad).toBeTruthy();
      }
    }
  });

  it('uses printed controller button names instead of compass jargon in public guides', () => {
    for (const lane of listDeclaredPlayerControlLanes()) {
      const buttons = getHelpControlGuide(lane.systemId, lane.coreId).rows.map((row) => row.gamepad).join(' ');
      expect(buttons).not.toMatch(/\b(south|east|west|north)\b/i);
    }
    expect(getHelpControlGuide('gb', 'gambatte').rows.find((row) => row.action === 'B')?.gamepad)
      .toContain('8BitDo B · Xbox A · PS ×');
  });

  it('documents the physically checked Wii pointer switch', () => {
    const guide = getHelpControlGuide('wii', 'dolphin');
    expect(guide.rows.find((row) => row.action === 'Switch pointer')).toEqual({
      action: 'Switch pointer', keyboard: 'M', gamepad: 'Click right stick (R3)',
    });
    expect(guide.notes.join(' ')).toContain('controller can connect after');
  });
});
