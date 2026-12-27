'use strict';
const { acquire } = require('./candidates.cjs');

const fold = value => String(value || '').normalize('NFKC').toLowerCase()
  .replace(/[^a-z0-9]+/g, ' ').trim();

async function acquireWithProviders(claim, clients) {
  const images = new Map();
  const providers = {
    screenScraper: {
      async search(title, systemId) {
        const rows = await clients.screenScraper.search(title, systemId);
        const exact = rows.filter(row => fold(row.title) === fold(title));
        if (exact.length !== 1) return rows;
        const detail = await clients.screenScraper.lookup(title, systemId);
        if (!detail || detail.gameId !== exact[0].gameId || detail.systemId !== 296 ||
            fold(detail.title) !== fold(title)) throw new Error('SCREENSCRAPER_DETAIL_CONFLICT');
        return [detail];
      },
    },
    steamGridDB: clients.steamGridDB,
    igdb: {
      async search(title, platform) {
        const rows = await clients.igdb.search(title, platform);
        const exact = rows.filter(row => fold(row.title) === fold(title) &&
          row.platform === 'Nintendo Switch 2');
        if (exact.length !== 1) return rows;
        const detail = await clients.igdb.lookup(title, platform);
        if (!detail || detail.gameId !== exact[0].gameId ||
            detail.platform !== platform || fold(detail.title) !== fold(title))
          throw new Error('IGDB_DETAIL_CONFLICT');
        return [detail];
      },
    },
    fetchImage: (asset, provider) => clients.fetchAsset(asset.url, provider),
    validateImage: async (raw, role) => {
      const decoded = await clients.validateImage(raw, role);
      images.set(role, decoded.bytes);
      return decoded;
    },
  };
  const candidate = await acquire(claim, providers);
  return { candidate, images };
}
module.exports = { acquireWithProviders };
