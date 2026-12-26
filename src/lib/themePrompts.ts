export type ThemePromptKind = 'background' | 'logo' | 'video';

export interface ThemePromptInput {
  kind: ThemePromptKind;
  systemId: string;
  systemName: string;
  releaseYear: string;
  market: string;
  room: string;
  featuredGames: string;
  hasReference: boolean;
}

const MARKETS: Record<string, string> = {
  amstradcpc: 'United Kingdom',
  fds: 'Japan',
  msx: 'Japan',
  msx2: 'Japan',
  pc88: 'Japan',
  pce: 'Japan',
  pcecd: 'Japan',
  supergrafx: 'Japan',
  segaSG: 'Japan',
  x1: 'Japan',
  zx81: 'United Kingdom',
  zxspectrum: 'United Kingdom',
};

const GAME_CUES: Record<string, string> = {
  arcade: 'Pac-Man, Donkey Kong, Street Fighter II, Galaga',
  nes: 'Super Mario Bros., The Legend of Zelda, Metroid',
  fds: 'The Legend of Zelda, Metroid, Castlevania',
  snes: 'Super Mario World, The Legend of Zelda: A Link to the Past, Donkey Kong Country',
  gb: 'Tetris, Pokémon Red and Blue, Super Mario Land',
  gbc: 'Pokémon Gold and Silver, The Legend of Zelda: Link’s Awakening DX',
  gba: 'Metroid Fusion, Advance Wars, Pokémon Ruby and Sapphire',
  n64: 'Super Mario 64, The Legend of Zelda: Ocarina of Time, GoldenEye 007',
  zxspectrum: 'Manic Miner, Jet Set Willy, Knight Lore',
  c64: 'The Last Ninja, Impossible Mission, Boulder Dash',
  amiga: 'The Secret of Monkey Island, Lemmings, Speedball 2',
  '3do': 'Road Rash, The Need for Speed, Gex',
  segaMD: 'Sonic the Hedgehog, Streets of Rage, Golden Axe',
  dreamcast: 'Sonic Adventure, Crazy Taxi, Shenmue',
  psx: 'Final Fantasy VII, Metal Gear Solid, Crash Bandicoot',
  ps2: 'Grand Theft Auto: San Andreas, Shadow of the Colossus, God of War',
  ps3: 'The Last of Us, Uncharted 2, LittleBigPlanet',
  psp: 'Lumines, Wipeout Pure, God of War: Chains of Olympus',
  xbox360: 'Halo 3, Gears of War, Forza Motorsport 3',
  switch: 'The Legend of Zelda: Breath of the Wild, Super Mario Odyssey, Mario Kart 8 Deluxe',
};

const COMPUTER_SYSTEMS = new Set([
  'amstradcpc', 'amiga', 'c64', 'c128', 'dos', 'msx', 'msx2', 'pc88', 'pet',
  'plus4', 'vic20', 'x1', 'x68000', 'zx81', 'zxspectrum',
]);

export function suggestThemePromptContext(systemId: string, releaseYear?: number | null, region?: string) {
  const regionCode = String(region || '').toLowerCase();
  const market = regionCode === 'jp' || regionCode === 'japan' ? 'Japan'
    : regionCode === 'us' || regionCode === 'usa' ? 'United States'
      : regionCode === 'uk' ? 'United Kingdom'
        : regionCode === 'eu' || regionCode === 'europe' ? 'Europe'
          : MARKETS[systemId] || 'United States';
  const year = systemId === 'nes' && market === 'United States' ? 1985 : releaseYear;
  const room = systemId === 'arcade'
    ? 'a lively, neon-lit arcade bar'
    : systemId === '3do'
      ? 'a slightly luxurious early-1990s living room'
      : COMPUTER_SYSTEMS.has(systemId)
        ? 'an enthusiast’s bedroom desk setup'
        : year && year >= 2006
          ? 'a stylish, lived-in gaming living room with a high-quality TV and sound setup'
          : 'an era-appropriate bedroom or living room';
  return {
    releaseYear: year ? String(year) : '',
    market,
    room,
    featuredGames: GAME_CUES[systemId] || '',
  };
}

export function buildThemePrompt(input: ThemePromptInput): string {
  const system = input.systemName.trim() || input.systemId;
  const year = input.releaseYear.trim();
  const era = year ? `around ${year}` : `in the authentic launch era of ${system}`;
  const market = input.market.trim() || 'its principal launch market';
  const room = input.room.trim() || 'an era-appropriate enthusiast’s room';
  const games = input.featuredGames.trim();
  const gameDirection = games
    ? `Thematic cues: ${games}. Use subtle, recognizable colors, props, and poster motifs; reproduce official game art or wordmarks only if I supply reference material that I may use. Otherwise leave text illegible or omit it.`
    : 'Add restrained posters or props evoking well-known games for this system, but ask for references rather than inventing titles, characters, logos, or illegible AI text.';
  const reference = input.hasReference
    ? 'I will attach the current EmuHub asset as a quality and composition reference. Learn from its lighting and layout, but do not simply paste, trace, or copy it.'
    : 'I can attach a current EmuHub asset or official hardware reference if needed; ask for one before inventing exact branding or hardware details.';

  if (input.kind === 'background') {
    const display = year && Number(year) >= 2006
      ? 'a period-correct flat-panel television or monitor with a genuinely black, blank 16:9 screen'
      : 'a period-correct, mostly square 4:3 CRT television or monitor with subtle, realistic rounded glass corners and a genuinely black, blank screen';
    return [
      `Create one production-ready EmuHub system-wheel background for ${system}. Output a landscape 16:9 image, ideally 3840 × 2160 pixels (1920 × 1080 minimum).`,
      `Scene: ${room} in ${market}, ${era}. Make it feel owned by an enthusiastic fan, not a museum display. Match the culture, materials, furniture, lighting, and consumer electronics of that time and place. Expensive hardware may have a tasteful hint of luxury; modern PlayStation/Xbox-era rooms can have a striking TV and sound setup without looking like a showroom.`,
      `Composition: place ${display} left of center, roughly around the left-middle third of the frame. Keep the entire screen visible, nearly front-facing, unobstructed, reflection-free, and clear enough to receive an independently positioned video overlay. Use the attached reference for the precise screen placement if provided. The TV or monitor is part of the room, not a black rectangle pasted over a finished image.`,
      `Leave the right side and outer edges readable for the moving system/game wheel, names, logos, and interface elements. Use natural lighting and depth to lower visual clutter there, not an obvious empty panel or heavy artificial vignette. Keep important props away from crop-safe edges.`,
      `Hardware: depict the correct ${system} console/computer/cabinet and controller for this era and region, with believable scale, plugs, materials, button layout, and perspective. No warped plastic, floating cables, duplicate buttons, made-up hardware labels, or anachronistic devices. ${gameDirection}`,
      `Art direction: cinematic, photorealistic, richly detailed but controlled. The existing EmuHub arcade-bar and NES-room backgrounds are examples of atmosphere and display placement, not assets to duplicate. No people blocking the display, no gameplay on the screen, no added UI, no watermark. ${reference}`,
      'Before finalizing, check hardware accuracy, screen geometry, wheel legibility, clean black display, and safe 16:9 crop. Return the image, not a text mockup.',
    ].join('\n\n');
  }

  if (input.kind === 'logo') {
    return [
      `Create a polished EmuHub system-wheel logo for ${system}, reflecting its ${market} identity ${era}. Output a transparent PNG, ideally 2048 × 1024 pixels, with generous transparent padding and no scene or solid background.`,
      `Use the official ${system} wordmark only if I provide an authorized, accurate reference. Preserve its exact spelling, proportions, and letterforms; never invent a near-copy. If exact typography cannot be rendered reliably, produce a clean hardware-inspired emblem without text and tell me to composite the real wordmark separately.`,
      `Make it legible at small wheel sizes, with a clear silhouette, era-appropriate materials and restrained highlights. Keep all pixels inside an 8% safe margin. Avoid tiny slogans, character collages, fake controller buttons, random neon, drop-shadow haze, watermarks, and any rectangular background. ${reference}`,
      'Return the isolated transparent asset and verify alpha transparency, spelling, visual accuracy, and small-size readability.',
    ].join('\n\n');
  }

  return [
    `Plan and, if your video tools allow it, create a short looping EmuHub system-wheel video for ${system}. Deliver a clean 16:9 MP4 (H.264, 1920 × 1080, 30 or 60 fps), about 18–25 seconds, muted or with properly licensed audio only. The video will be placed inside the separate screen opening of the theme background, so do not bake in a TV frame, room, bezel, UI, or black bars.`,
    `Opening: if ${system} has a real boot/logo sequence and I supply footage I may use, start with a faithful, short excerpt. If it has no authentic boot or footage is unavailable, use a simple original ${system}-themed title transition instead. Never fabricate an "official" boot animation or inaccurate startup sound.`,
    `Then show 3–5 brief, recognizable gameplay clips${games ? ` from or inspired by ${games}` : ' from representative games I provide'}, with subtle 0.3–0.5 second dissolves and a gentle loop back to the first shot. Favor gameplay over menus. Keep pacing energetic but not frantic, and frame action so it remains readable in a smaller screen overlay.`,
    `Use only gameplay, boot footage, logos, and music that I own or have permission to use. Do not synthesize fake gameplay or invented characters and present them as genuine captures. If I have not provided source clips, return a precise shot list, timing, edit recipe, and asset checklist rather than pretending the final video contains authentic footage. ${reference}`,
    'Check a clean first frame, no long black lead-in, smooth crossfades, even loudness if audio is included, and a seamless loop.',
  ].join('\n\n');
}
