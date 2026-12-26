export const PLAYER_RETRO_PHRASES = [
  "Insert coin. Pick a system. Press start.", "The classics never left.",
  "One more run. One more high score.", "Continue where you left off.",
  "Memory cards packed. Save slot ready.", "Your couch co-op cabinet is standing by.",
  "Player one has entered the backlog.", "CRT glow optional. Nostalgia included.",
  "Save slot warm. Continue screen waiting.", "Pocket full of quarters. Zero continues spent.",
  "Cartridge dust optional. Good taste required.", "High-score table is listening.",
  "Boss fight can wait. Favorites first.", "Loading screen wisdom: one more stage.",
  "Side quest unlocked: organize the classics.", "Memory card mounted. Snacks recommended.",
  "Press start when the couch is ready.", "Arcade lights on. Library doors open.",
  "Your next favorite is probably hiding in 1994.", "No rental late fees in this timeline.",
  "Save early. Save often. Save stylishly.", "Leaderboard dreams start at the login screen.",
  "Old pixels. Fresh profile.", "The cabinet remembers your initials.",
  "Tonight's quest: beat the backlog boss.", "Warm up the CRT in your imagination.",
  "The attract screen saved you a seat.", "Retro night is now accepting players.",
  "Favorites loaded like a secret character.", "Checkpoint reached. Profile ready.",
  "Achievement status is standing by.", "The couch co-op treaty remains intact.",
  "Insert nostalgia. Eject boredom.",
] as const;

export const ADMIN_RETRO_PHRASES = [
  "Cabinet open. Controls calibrated.", "Operator mode: audit logs on deck.",
  "DIP switches set to responsible.", "Maintenance cart inserted. Save before tinkering.",
  "Core lanes aligned. Boss door unlocked.", "CRT warmed. Control room online.",
  "High-score initials: ADM.", "Patch notes are in attract mode.",
  "Stage select: settings, cores, logs.", "EEPROM wisdom: backup first.",
  "No quarters needed for uptime.", "The admin key has entered the dungeon.",
  "Control panel lit. Tiny buttons behaving.", "Config goblins contained for now.",
  "Rollback slot ready. Proceed with style.", "LAN party rules: document the weird stuff.",
  "Boss fight avoided: restart count zero.", "Diagnostics cabinet is accepting tokens.",
  "Core updater is stretching politely.", "Pixel janitor shift begins now.",
  "Logs loaded. Gremlins marked on the map.", "Settings saved like a perfect password screen.",
  "Maintenance window? More like bonus stage.", "Ship it when the lights stay green.",
  "Admin console: mostly magic, heavily backed up.", "The control deck remembers your last run.",
  "Quartermaster online. Inventory looks sane.", "Do not poke production without notes.",
  "Attract mode says: verify, then celebrate.", "The save point is before the dangerous button.",
] as const;

export function chooseRetroPhrase(pool: "player" | "admin" | "all" = "all") {
  const phrases = pool === "player"
    ? PLAYER_RETRO_PHRASES
    : pool === "admin"
      ? ADMIN_RETRO_PHRASES
      : [...PLAYER_RETRO_PHRASES, ...ADMIN_RETRO_PHRASES];
  return phrases[Math.floor(Math.random() * phrases.length)];
}

let loadingPhrase = "";

export function getSessionLoadingPhrase() {
  if (!loadingPhrase) loadingPhrase = chooseRetroPhrase("all");
  return loadingPhrase;
}
