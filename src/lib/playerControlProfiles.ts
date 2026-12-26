import { SYSTEMS } from '@/config/systems';

export type PlayerControlVisual = 'computer' | 'nes' | 'standard' | 'sega-six' | 'arcade-six' | 'n64' | 'dual-analog';

export type PlayerControlProfile = {
  systemId: string;
  systemName: string;
  visual: PlayerControlVisual;
  primaryCore: string;
  cores: string[];
};

const TWO_BUTTON_SYSTEMS = new Set([
  'nes', 'fds', 'gb', 'gbc', 'gba', 'segaMS', 'segaGG', 'segaSG', 'pce', 'pcecd', 'supergrafx',
  'atari2600', 'atari5200', 'atari7800', 'lynx', 'colecovision', 'intv',
  'odyssey2', 'channelf', 'pokemini', 'gw', 'arduboy', 'tamagotchi',
]);

const SEGA_SIX_BUTTON_SYSTEMS = new Set(['segaMD', 'segaCD', 'sega32x']);
const FINALBURN_ARCADE_CORES = new Set([
  'fbneo',
  'fbalpha2012',
  'fbalpha2012_neogeo',
  'fbalpha2012_cps1',
  'fbalpha2012_cps2',
]);
const DUAL_ANALOG_SYSTEMS = new Set(['gamecube', 'wii', 'dreamcast', 'psx', 'psp', 'segaSaturn']);

export function resolvePlayerControlProfile(systemId = '', coreId = ''): PlayerControlProfile {
  const system = SYSTEMS[systemId];
  const normalizedCoreId = coreId.trim().toLowerCase();
  const cores = system
    ? Array.from(new Set([system.retroarchCore, ...(system.altCores || [])].filter(Boolean)))
    : [];
  let visual: PlayerControlVisual = 'standard';
  if (system?.category === 'computer') visual = 'computer';
  else if (SEGA_SIX_BUTTON_SYSTEMS.has(systemId)) visual = 'sega-six';
  else if (
    systemId === 'arcade' && FINALBURN_ARCADE_CORES.has(normalizedCoreId)
  ) visual = 'arcade-six';
  else if (systemId === 'n64') visual = 'n64';
  else if (DUAL_ANALOG_SYSTEMS.has(systemId)) visual = 'dual-analog';
  else if (TWO_BUTTON_SYSTEMS.has(systemId)) visual = 'nes';

  return {
    systemId,
    systemName: system?.name || systemId || 'EmuHub',
    visual,
    primaryCore: system?.retroarchCore || '',
    cores,
  };
}

export function listDeclaredPlayerControlLanes() {
  return Object.values(SYSTEMS).flatMap((system) => (
    [system.retroarchCore, ...(system.altCores || [])].map((coreId) => ({
      systemId: system.id,
      coreId,
      profile: resolvePlayerControlProfile(system.id, coreId),
    }))
  ));
}
