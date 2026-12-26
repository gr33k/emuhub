function listVisibleCheatGames(systemId, systemName, config, hiddenGames = new Set()) {
  const items = config?.items && typeof config.items === 'object' ? config.items : {};
  const entries = [];
  for (const [gameKey, item] of Object.entries(items)) {
    if (!gameKey || hiddenGames.has(gameKey) || item?.type === 'menu') continue;
    if (item?.cloneof && items[item.cloneof]) continue;
    const title = String(item?.title || gameKey).trim();
    if (title) entries.push({ systemId, systemName, gameKey, title });
  }
  entries.sort((a, b) => a.title.localeCompare(b.title) || a.gameKey.localeCompare(b.gameKey));
  return entries;
}

module.exports = { listVisibleCheatGames };
