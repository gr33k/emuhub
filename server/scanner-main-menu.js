function mergeSingleSystemMainMenu(mainConfig, systemId, systemName, options = {}) {
  if (!mainConfig || typeof mainConfig !== 'object' || Array.isArray(mainConfig)
    || !mainConfig.items || typeof mainConfig.items !== 'object' || Array.isArray(mainConfig.items)) {
    throw new Error('Existing main-menu config is invalid');
  }

  const items = { ...mainConfig.items };
  if (options.removed) {
    delete items[systemId];
  } else {
    const existing = items[systemId];
    if (existing && typeof existing === 'object' && !Array.isArray(existing)) {
      items[systemId] = existing.title === systemId
        ? { ...existing, title: systemName }
        : existing;
    } else {
      items[systemId] = {
        title: systemName,
        type: 'menu',
        has_logo: true,
        has_back: true,
        has_corner: Boolean(options.hasCorner),
        has_video: true,
      };
    }
  }

  return { ...mainConfig, items };
}

module.exports = { mergeSingleSystemMainMenu };
