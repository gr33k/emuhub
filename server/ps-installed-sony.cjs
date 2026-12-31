'use strict';

// Only public game product IDs. Neither a title search nor a concept page identifies an edition.
const regions = new Map([
  ['UP', 'en-us'], ['EP', 'en-gb'], ['JP', 'ja-jp'], ['HP', 'en-hk'], ['KP', 'ko-kr'],
]);

function productFor(id, value) {
  const parts = typeof value === 'string' &&
    /^([A-Z]{2})\d{4}-((?:CUSA|PPSA)\d{5})_\d{2}-[A-Z0-9_]{16}$/.exec(value);
  return parts && parts[2] === id && regions.has(parts[1]) ? value : null;
}

function linkedProduct(id, websites) {
  const ids = new Set();
  if (Array.isArray(websites)) {
    for (const site of websites) {
      const match = typeof site?.url === 'string' &&
        /^https:\/\/store\.playstation\.com\/(?:[a-z]{2}-[a-z]{2}\/)?product\/([A-Z0-9_-]{36})\/?$/.exec(site.url);
      if (match && productFor(id, match[1])) ids.add(match[1]);
    }
  }
  return ids.size === 1 ? [...ids][0] : null;
}

function mediaFor(html, product, title, fold) {
  const key = 'Product:' + product;
  const images = {};
  for (const [, attributes, body] of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)) {
    if (!/\btype=["']application\/json["']/i.test(attributes) || !body.includes(key)) continue;
    let entry;
    try {
      entry = JSON.parse(body)?.cache?.[key];
    } catch {
      continue;
    }
    const media = entry?.personalizedMeta?.media;
    if (!Array.isArray(media) || !media.length) continue;
    if (entry.id !== product || typeof entry.name !== 'string' || fold(entry.name) !== fold(title)) return null;
    for (const item of media) {
      if (item?.type !== 'IMAGE' || typeof item.url !== 'string') continue;
      const role = item.role === 'LOGO' ? 'logo' : item.role === 'SCREENSHOT' ? 'screenshot' : null;
      if (!role || images[role]) continue;
      // Extract a static image path only. Never fetch a supplied host, query or redirect.
      const path = /^https:\/\/image\.api\.playstation\.com\/((?:vulcan|cdn|gs2-sec)\/(?:[a-zA-Z0-9_-]+\/)*[a-zA-Z0-9_-]+\.(?:png|jpe?g))$/i.exec(item.url)?.[1];
      if (!path || path.length > 512 || (role === 'logo' && !/\.png$/i.test(path))) continue;
      images[role] = path;
    }
  }
  if (images.logo && images.logo === images.screenshot) return null;
  return images;
}

async function sonyImages(wanted, product, fold, read) {
  if (!productFor(wanted.id, product)) return null;
  const locale = regions.get(product.slice(0, 2));
  const html = await read('https://store.playstation.com/' + locale + '/product/' + product, 3 * 1024 ** 2);
  return mediaFor(html.toString('utf8'), product, wanted.title, fold);
}

module.exports = { productFor, linkedProduct, sonyImages };
