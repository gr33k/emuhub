const crypto = require('node:crypto');
const REVIEWED_AT = '2026-10-25';

const OFFICIAL_SOURCES = Object.freeze([
  'https://docs.retroachievements.org/general/emulator-support-and-issues.html',
  'https://docs.retroachievements.org/developer-docs/unsupported-emulators-and-cores.html',
]);

function entry(systemId, name, coreId, coreName, qualification, note = '') {
  return Object.freeze({ systemId, name, coreId, coreName, qualification, note });
}

// Keep this list synchronized with docs/emulators/retroachievements-qualification-matrix.md.
// "qualified" means EmuHub has completed its own earning-lane acceptance gate.
// Other states describe official provider compatibility, not an enabled runtime.
const SUPPORT_ENTRIES = Object.freeze([
  entry('snes', 'SNES', 'snes9x-ra-casual', 'Snes9x', 'qualified', 'Production regression floor.'),
  entry('segaMD', 'Genesis / Mega Drive', 'genesis-plus-gx-ra-casual', 'Genesis Plus GX', 'qualified', 'Shared isolated Sega artifact.'),
  entry('segaCD', 'Sega CD', 'genesis-plus-gx-ra-casual', 'Genesis Plus GX', 'qualified', 'Shared isolated Sega lane passed official Sonic CD identification and provider progress.'),
  entry('segaGG', 'Game Gear', 'genesis-plus-gx-ra-casual', 'Genesis Plus GX', 'qualified', 'Official Aladdin identification and 1/25 progress proof.'),
  entry('segaMS', 'Master System', 'genesis-plus-gx-ra-casual', 'Genesis Plus GX', 'qualified', 'Official Sonic identification and 1/24 progress proof.'),
  entry('segaSG', 'SG-1000', 'genesis-plus-gx-ra-casual', 'Genesis Plus GX', 'qualified', 'Official Zaxxon identification, progress, and event-toast proof.'),
  entry('gb', 'Game Boy', 'gambatte-ra-casual', 'Gambatte', 'qualified', 'Official Super Mario Land identification and live title-screen proof.'),
  entry('gbc', 'Game Boy Color', 'gambatte-ra-casual', 'Gambatte', 'qualified', "Official Link's Awakening DX identification, 1/111 progress, and gameplay proof."),
  entry('gba', 'Game Boy Advance', 'mgba-ra-casual', 'mGBA', 'qualified', 'Official Mario Kart: Super Circuit identification, 1/95 progress, and gameplay proof.'),
  entry('nes', 'NES / Famicom', 'fceumm-ra-casual', 'FCEUmm', 'qualified', 'Official Super Mario Bros. 3 identification and 1/90 progress proof; cartridge media only. FDS is isolated in its own Mesen lane.'),
  entry('fds', 'Famicom Disk System', 'mesen-ra-casual', 'Mesen', 'qualified', 'Official game 5183 reaches real FDS content; disksys.rom BIOS is verified, local FDS media is mounted, and mapped input, state, saves, and cheat APIs pass.'),

  entry('sega32x', '32X', 'picodrive-ra-casual', 'PicoDrive', 'qualified', 'PicoDrive companion reaches real content with configured shader and input; provider caveats remain game-specific.'),
  entry('3do', '3DO', 'opera-ra-casual', 'Opera', 'qualified', 'Gex reaches real content with verified BIOS, configured shader, mapped input, state, save, and cheat APIs.'),
  entry('amstradcpc', 'Amstrad CPC', 'cap32-ra-casual', 'Caprice32', 'qualified', 'Caprice32 companion reaches real content with configured shader, input, state, save, and cheat APIs; CrocoDS is excluded.'),
  entry('arcade', 'Arcade', 'fbneo', 'FinalBurn Neo', 'qualified', 'Exact named/CRC FBNeo sets auto-route for achievements. Avenging Spirit identifies as game 11989 and passes content, shader, state, cheat, and input proof.'),
  entry('arduboy', 'Arduboy', 'ardens', 'Ardens', 'qualified', 'Ardens identifies Catacombs as game 13862 and boots with real shader and cheat APIs. Browser-locking Arduous and Arduboy FX remain excluded.'),
  entry('atari2600', 'Atari 2600', 'stella2014-ra-casual', 'Stella 2014', 'qualified', 'Asteroids identifies as game 11687 and passes gameplay, shader, input, state, save, and cheat proof.'),
  entry('atari7800', 'Atari 7800', 'prosystem-ra-casual', 'ProSystem', 'qualified', 'Asteroids identifies as game 13357 and passes gameplay, shader, input, state, save, and cheat proof.'),
  entry('jaguar', 'Atari Jaguar', 'virtualjaguar-ra-casual', 'Virtual Jaguar', 'qualified', 'Alien vs Predator reaches real content with shader, mapped input, and cheat APIs. The core has no working state serializer; Jaguar CD is excluded.'),
  entry('lynx', 'Atari Lynx', 'handy-ra-casual', 'Handy', 'qualified', 'Blue Lightning identifies as game 11484 and passes title, LCD shader, input, state, save, and cheat proof.'),
  entry('dreamcast', 'Dreamcast', 'flycast', 'Flycast', 'qualified', 'Crazy Taxi identifies as game 3399 and passes GD-ROM hashing, gameplay, shader, input, VMU save, state, and cheat proof.'),
  entry('channelf', 'Fairchild Channel F', 'freechaf-ra-casual', 'FreeChaF', 'qualified', 'Bowling identifies as game 20213 and passes gameplay, shader, input, state, save, and cheat proof.'),
  entry('intv', 'Intellivision', 'freeintv-ra-casual', 'FreeIntv', 'qualified', 'Astrosmash identifies as game 8283 and passes gameplay, shader, input, state, save, and cheat proof; reset and Intellivoice caveats remain.'),
  entry('colecovision', 'ColecoVision', 'gearcoleco-ra-casual', 'Gearcoleco', 'qualified', 'Linked-player Donkey Kong Jr uses the source-pinned Gearcoleco achievement core: real provider set popup and moving gameplay passed on the clean Web route. Other Coleco titles remain on standard Gearcoleco; an award and ordinary-player browser pass remain unobserved.'),
  entry('msx', 'MSX', 'bluemsx-ra-casual', 'blueMSX', 'qualified', "King's Valley reaches real content with machine profile, shader, keyboard/gamepad bridge, save path, and cheat APIs; blueMSX state capture is unavailable."),
  entry('msx2', 'MSX2', 'bluemsx-ra-casual', 'blueMSX', 'qualified', 'Metal Gear reaches real content with the MSX2 profile, shader, keyboard/gamepad bridge, save path, and cheat APIs; blueMSX state capture is unavailable.'),
  entry('neogeoaes', 'Neo Geo', 'fbneo_neogeo-ra-casual', 'FinalBurn Neo', 'qualified', 'Ordinary linked-player Metal Slug earned a provider-side award; the exact mslug set is source-hash gated. Other Neo Geo sets remain per-game unqualified.'),
  entry('neocd', 'Neo Geo CD', 'neocd-ra-casual', 'NeoCD', 'qualified', '2020 Super Baseball identifies as game 23823 and passes disc gameplay, shader, input, state, save, and cheat proof.'),
  entry('ngp', 'Neo Geo Pocket / Color', 'mednafen_ngp-ra-casual', 'Beetle NeoPop', 'qualified', 'Sonic Pocket Adventure identifies as game 11719 and passes title, LCD shader, input, state, save, and cheat proof.'),
  entry('n64', 'Nintendo 64', 'mupen64plus_next-ra-casual', 'Mupen64Plus-Next', 'qualified', 'The isolated earning lane preserves standard Mupen play and provider game 10003.'),
  entry('nds', 'Nintendo DS', 'melonds', 'melonDS', 'qualified', 'Stock artifacts reach Mario Kart DS with real LCD shader, mapped input, state save/load, save path, and cheat proof; provider game 12711. DeSmuME 2015 is excluded.'),
  entry('odyssey2', 'Odyssey 2 / Videopac', 'o2em-ra-casual', 'O2EM', 'qualified', '4 in 1 Row identifies as game 17305 and passes BIOS, content, shader, input, state, save, and cheat proof.'),
  entry('pce', 'PC Engine / TurboGrafx-16', 'mednafen_pce_fast-ra-casual', 'Beetle PCE Fast', 'qualified', 'Aero Blasters reaches real content with configured shader, mapped input, state, save, cloud-session, and cheat APIs.'),
  entry('supergrafx', 'NEC SuperGrafx', 'mednafen_supergrafx-ra-casual', 'Beetle SuperGrafx', 'qualified', 'Ordinary linked-player 1941 earned a provider-side award on the isolated SuperGrafx core; other game sets remain pinned and must be verified individually.'),
  entry('pcecd', 'PC Engine CD / TurboGrafx-CD', 'mednafen_pce_fast-ra-casual', 'Beetle PCE Fast', 'qualified', 'Dracula X identifies 1 of 77 targets and passes opening content, root BIOS, shader, input, state, save, cloud, and cheat proof.'),
  entry('pc88', 'PC-8000 / 8800', 'quasi88-ra-casual', 'QUASI88', 'qualified', '177 identifies as game 1000035104 and passes curated media, gameplay, keyboard input, shader, state, save, and cheat proof.'),
  entry('pcfx', 'PC-FX', 'mednafen_pcfx-ra-casual', 'Beetle PC-FX', 'qualified', 'Aa! Megami Sama reaches real content with shader, mapped input, state, save, cloud-session, and cheat APIs; its larger disc explains the longer start.'),
  entry('psx', 'PlayStation', 'beetle-psx-ra-casual', 'Beetle PSX (software)', 'qualified', 'Ordinary play remains on PCSX ReARMed. ESPN Extreme Games identifies as provider game 12575; the isolated companion reaches real content with a real shader, mapped input, 16 MiB state serialization, battery save, and cheat APIs.'),
  entry('ps2', 'PlayStation 2', 'ps2-standalone', 'PCSX2 / ARMSX2', 'standalone_gap', 'PCSX2 and ARMSX2 can earn achievements, but EmuHub native integration is unqualified. The browser Play! core is not supported.'),
  entry('psp', 'PSP', 'ppsspp', 'PPSSPP', 'qualified', 'Coded Arms reaches real gameplay with the configured PSP LCD shader, mapped input, state, save, and cheat APIs. Street Fighter Alpha 3 Max identifies as game 2970.'),
  entry('pokemini', 'Pokémon Mini', 'pokemini-ra-casual', 'PokeMini', 'qualified', 'Pokémon Party Mini reaches real content with mapped input, state, save, and cheat APIs.'),
  entry('segaSaturn', 'Saturn', 'yabause', 'Yabause', 'qualified', 'The working Yabause normal and threaded artifacts include the RetroAchievements runtime. Saturn keeps its proven ZIP/CUE launch path; Alien Trilogy matches provider game 9811.'),
  entry('vectrex', 'Vectrex', 'vecx-ra-casual', 'vecx', 'qualified', 'Armor Attack identifies as game 4465 and passes title, shader, input, state, save, and cheat proof.'),
  entry('vb', 'Virtual Boy', 'beetle_vb-ra-casual', 'Beetle VB', 'qualified', '3D Tetris identifies as game 12719 and passes content, input, state, save, and cheat proof; shaders remain user-selectable.'),
  entry('ws', 'WonderSwan / Color', 'mednafen_wswan-ra-casual', 'Beetle Cygne', 'qualified', 'Final Fantasy identifies as game 15580 and passes title, LCD shader, input, state, save, and cheat proof.'),

  entry('gamecube', 'GameCube', 'dolphin-standalone', 'Standalone Dolphin', 'standalone_gap', 'Standalone Dolphin 2407-68 or newer is required with Dual Core disabled; the browser libretro Dolphin/Ishiiruka cores are rejected.'),
  entry('wii', 'Wii', 'dolphin-standalone', 'Standalone Dolphin', 'standalone_gap', 'Standalone Dolphin 2603a or newer is required with Dual Core disabled; the browser libretro Dolphin core is rejected.'),
]);

const SUPPORT_MATRIX_SIGNATURE = crypto.createHash('sha256')
  .update(JSON.stringify(SUPPORT_ENTRIES))
  .digest('hex');

const SUPPORT_ENTRY_BY_SYSTEM = new Map(
  SUPPORT_ENTRIES.map((item) => [item.systemId, item]),
);

function isRetroAchievementsRuntimeQualified(systemId) {
  return SUPPORT_ENTRY_BY_SYSTEM.get(String(systemId || ''))?.qualification === 'qualified';
}

function isRetroAchievementsCanaryLaunchAllowed({
  systemId, canaryOptIn, role, superGrafxPlayerEnabled, gameKey,
  launchAuthenticated, neoGeoCookieAuth, neoGeoOrdinaryMslugEnabled,
} = {}) {
  if (systemId === 'supergrafx') return canaryOptIn === true
    && (role === 'admin' || (role === 'player' && superGrafxPlayerEnabled === '1'));
  if (systemId === 'neogeoaes') {
    if (canaryOptIn !== true) return false;
    if (role === 'admin') return true;
    return role === 'player' && gameKey === 'mslug'
      && (launchAuthenticated === true || neoGeoCookieAuth === true)
      && neoGeoOrdinaryMslugEnabled === true;
  }
  return isRetroAchievementsRuntimeQualified(systemId);
}

const PROVIDER_UNSUPPORTED_SYSTEMS = Object.freeze([
  'Amiga',
  'Atari 5200',
  'Commodore 64',
  'Commodore 128',
  'Commodore PET',
  'Commodore Plus/4',
  'Commodore VIC-20',
  'DOS',
  'Game & Watch',
  'Philips CD-i',
  'Philips P2000',
  'PICO-8',
  'Sharp X1',
  'TIC-80',
  'ZX Spectrum',
  'ZX81',
]);

const NOT_IN_EMUHUB = Object.freeze([
  'Apple II',
  'Arcadia 2001',
  'Atari Jaguar CD',
  'Elektor TV Games Computer',
  'Interton VC 4000',
  'Mega Duck',
  'Nintendo DSi',
  'Uzebox',
  'WASM-4',
  'Watara Supervision',
]);

function buildRetroAchievementsSupportMatrix(runtimeLanes = {}) {
  const systems = SUPPORT_ENTRIES.map((item) => {
    const lane = runtimeLanes[item.systemId];
    const artifactReady = lane?.ready === true;
    const runtimeReady = item.qualification === 'qualified' && artifactReady;
    return {
      ...item,
      artifactReady,
      artifactStatus: String(lane?.status || ''),
      artifactReason: String(lane?.reason || ''),
      runtimeReady,
      runtimeStatus: item.qualification === 'qualified'
        ? String(lane?.status || (runtimeReady ? 'RA_CORE_READY' : 'RA_CORE_UNAVAILABLE'))
        : '',
    };
  });
  const summary = systems.reduce((result, item) => {
    result.providerSupported += 1;
    if (item.artifactReady) result.artifactReady += 1;
    if (item.runtimeReady) result.ready += 1;
    else if (item.qualification === 'qualifying') result.qualifying += 1;
    else if (item.qualification === 'replacement_required') result.replacementRequired += 1;
    else if (item.qualification === 'standalone_gap') result.standaloneGap += 1;
    return result;
  }, {
    providerSupported: 0,
    artifactReady: 0,
    ready: 0,
    qualifying: 0,
    replacementRequired: 0,
    standaloneGap: 0,
  });
  // The RA standalone mapping is narrower than general Web playback eligibility.
  const webSystems = systems.filter((item) => item.qualification !== 'standalone_gap');
  const webReady = webSystems.filter((item) => item.runtimeReady).length;
  return {
    schema: 2,
    reviewedAt: REVIEWED_AT,
    officialSources: [...OFFICIAL_SOURCES],
    summary,
    webSummary: {
      supported: webSystems.length,
      ready: webReady,
      pending: webSystems.length - webReady,
      nativeFuture: summary.standaloneGap,
    },
    systems,
    providerUnsupported: [...PROVIDER_UNSUPPORTED_SYSTEMS],
    notInEmuHub: [...NOT_IN_EMUHUB],
  };
}

module.exports = {
  NOT_IN_EMUHUB,
  OFFICIAL_SOURCES,
  PROVIDER_UNSUPPORTED_SYSTEMS,
  REVIEWED_AT,
  SUPPORT_ENTRIES,
  SUPPORT_MATRIX_SIGNATURE,
  buildRetroAchievementsSupportMatrix,
  isRetroAchievementsCanaryLaunchAllowed,
  isRetroAchievementsRuntimeQualified,
};
