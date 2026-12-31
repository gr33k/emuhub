'use strict';

// Only consider a Steam game linked by an exact, platform-qualified IGDB row.
// Never pass the console title, device, user or local IDs to the Steam endpoints.
function linkedApp(websites) {
  const apps = new Set();
  if (Array.isArray(websites)) {
    for (const site of websites) {
      const match = typeof site?.url === 'string' &&
        /^https:\/\/store\.steampowered\.com\/app\/([1-9]\d{0,8})(?:\/[A-Za-z0-9_-]*)?\/?$/.exec(site.url);
      if (match) apps.add(match[1]);
    }
  }
  return apps.size === 1 ? [...apps][0] : null;
}

async function steamImages(app, title, fold, read) {
  if (typeof app !== 'string' || !/^[1-9]\d{0,8}$/.test(app)) return null;
  const info = await read('https://store.steampowered.com/api/appdetails?appids=' + app + '&l=english', 2 * 1024 ** 2);
  const response = JSON.parse(info.toString('utf8'))?.[app];
  const game = response?.data;
  if (response?.success !== true || game?.steam_appid !== Number(app) || game.type !== 'game' ||
      typeof game.name !== 'string' || !fold(title) || fold(game.name) !== fold(title)) return null;
  const base = 'https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/' + app + '/';
  const images = {logo: base + 'logo.png'};
  if (Array.isArray(game.screenshots)) {
    for (const shot of game.screenshots) {
      const m = typeof shot?.path_full === 'string' &&
        /^https:\/\/shared\.(?:akamai|fastly)\.steamstatic\.com\/store_item_assets\/steam\/apps\/(\d+)\/(ss_[a-f0-9]{40}\.1920x1080\.jpg)(?:\?t=\d+)?$/.exec(shot.path_full);
      if (m && m[1] === app) {
        images.screenshot = base + m[2];
        break;
      }
    }
  }
  return images;
}

module.exports = { linkedApp, steamImages };
