const LOGO_STYLES = {
  wheel: ['wheel-hd', 'wheel'],
  carbon: ['wheel-carbon'],
  steel: ['wheel-steel'],
};
const OTHER_REGIONS = ['us', 'eu', 'jp', 'ss', 'ame'];

function gameLogoCandidates(medias, { style = 'wheel', preferredRegion = 'us' } = {}) {
  const types = LOGO_STYLES[style] || LOGO_STYLES.wheel;
  const regions = [...new Set([preferredRegion, 'wor', ...OTHER_REGIONS])];
  const entries = (Array.isArray(medias) ? medias : [])
    .filter((media) => media && typeof media.url === 'string' && media.url)
    .map((media) => ({
      ...media,
      normalizedType: String(media.type || media.media || '').trim().toLowerCase(),
      normalizedRegion: String(media.region || '').trim().toLowerCase(),
    }))
    .filter((media) => types.includes(media.normalizedType));

  entries.sort((a, b) => {
    const regionIndex = (region) => regions.includes(region) ? regions.indexOf(region) : regions.length;
    const regionOrder = regionIndex(a.normalizedRegion) - regionIndex(b.normalizedRegion);
    if (regionOrder) return regionOrder;
    return types.indexOf(a.normalizedType) - types.indexOf(b.normalizedType);
  });

  const seenUrls = new Set();
  return entries.filter((media) => {
    if (seenUrls.has(media.url)) return false;
    seenUrls.add(media.url);
    return true;
  }).slice(0, 4);
}

async function downloadGameLogo(medias, destPath, downloadFile, preferences = {}) {
  const candidates = gameLogoCandidates(medias, preferences);
  let lastError = null;
  let unavailable = 0;
  let retriedInvalidResponse = false;

  for (const media of candidates) {
    try {
      await downloadFile(media.url, destPath);
      return { found: true, mediaType: media.normalizedType, region: media.normalizedRegion };
    } catch (error) {
      let message = String(error?.message || '');
      if (message.startsWith('VALIDATION: ') && !message.includes('NOMEDIA') && !retriedInvalidResponse) {
        retriedInvalidResponse = true;
        await new Promise((resolve) => setTimeout(resolve, 500));
        try {
          await downloadFile(media.url, destPath);
          return { found: true, mediaType: media.normalizedType, region: media.normalizedRegion };
        } catch (retryError) {
          error = retryError;
          message = String(error?.message || '');
        }
      }
      if (/^HTTP (?:401|403|429|430|431|5\d\d)\b/.test(message)) throw error;
      if (/^HTTP 404\b|ScreenScraper reports NOMEDIA/.test(message)) {
        unavailable++;
        continue;
      }
      if (!message.startsWith('VALIDATION: ')) throw error;
      lastError = error;
    }
  }

  if (lastError) {
    throw new Error(`No valid game logo from ${candidates.length} ScreenScraper variant(s): ${lastError.message}`);
  }
  return { found: false, unavailable };
}

module.exports = { LOGO_STYLES, gameLogoCandidates, downloadGameLogo };
