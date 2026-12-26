const BETA_WEB_SYSTEMS = new Set([
  'dreamcast', 'gamecube', 'ps2', 'ps3', 'psp', 'switch',
  'vita', 'wii', 'wiiu', 'xbox', 'xbox360',
]);

export function summarizeNetplaySystems(configured, games) {
  const counts = new Map();
  for (const game of games || []) {
    if (game.available === false) continue;
    counts.set(game.systemId, (counts.get(game.systemId) || 0) + 1);
  }
  const systems = new Map();
  for (const entry of configured || []) {
    if (!entry?.id || entry.id === 'main' || BETA_WEB_SYSTEMS.has(entry.id)
      || !Number.isSafeInteger(entry.gameCount) || entry.gameCount < 1) continue;
    systems.set(entry.id, {
      id: entry.id,
      name: String(entry.name || entry.id).slice(0, 100),
      gameCount: entry.gameCount,
      netplayGameCount: counts.get(entry.id) || 0,
      ...(entry.id === 'n64' ? { unavailableReason: 'The N64 core does not support synchronized RetroArch Netplay. Streamed-host play needs a separate implementation.' } : {}),
    });
  }
  for (const game of games || []) {
    if (systems.has(game.systemId) || BETA_WEB_SYSTEMS.has(game.systemId)) continue;
    systems.set(game.systemId, {
      id: game.systemId,
      name: game.systemId,
      gameCount: (games || []).filter(item => item.systemId === game.systemId).length,
      netplayGameCount: counts.get(game.systemId) || 0,
    });
  }
  return [...systems.values()].sort((a, b) => a.name.localeCompare(b.name));
}
