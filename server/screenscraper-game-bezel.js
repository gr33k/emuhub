'use strict';

const BEZEL_TYPES = {
  '16-9': new Set(['bezel-16-9', 'bezel16-9']),
  '4-3': new Set(['bezel-4-3', 'bezel4-3']),
};

function gameBezelCandidates(medias, format, preferredRegion = 'us') {
  const allowed = BEZEL_TYPES[format];
  if (!allowed) return [];
  const regions = [...new Set([preferredRegion, 'wor', 'us', 'eu', 'jp', 'ss', 'ame'])];
  const seen = new Set();
  return (Array.isArray(medias) ? medias : [])
    .filter(media => media && typeof media.url === 'string' && media.url)
    .map(media => ({
      ...media,
      normalizedType: String(media.type || media.media || '').trim().toLowerCase(),
      normalizedRegion: String(media.region || '').trim().toLowerCase(),
    }))
    .filter(media => allowed.has(media.normalizedType))
    .sort((a, b) => {
      const index = region => regions.includes(region) ? regions.indexOf(region) : regions.length;
      return index(a.normalizedRegion) - index(b.normalizedRegion);
    })
    .filter(media => {
      if (seen.has(media.url)) return false;
      seen.add(media.url);
      return true;
    })
    .slice(0, 3);
}

function plausibleBezelDimensions(dimensions, format) {
  if (!dimensions || dimensions.width < 640 || dimensions.height < 360) return false;
  const ratio = format === '16-9' ? 16 / 9 : format === '4-3' ? 4 / 3 : 0;
  return ratio > 0 && Math.abs(dimensions.width / dimensions.height - ratio) < 0.08;
}

module.exports = { BEZEL_TYPES, gameBezelCandidates, plausibleBezelDimensions };
