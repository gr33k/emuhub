'use strict';

// Only exact public product IDs can identify an edition. A concept is not a product.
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

function linkedConcept(websites) {
  const ids = new Set();
  for (const site of Array.isArray(websites) ? websites : []) {
    const id = typeof site?.url === 'string' &&
      /^https:\/\/store\.playstation\.com\/(?:[a-z]{2}-[a-z]{2}\/)?concept\/([1-9]\d{0,11})\/?$/.exec(site.url)?.[1];
    if (id) ids.add(id);
  }
  return ids.size === 1 ? [...ids][0] : null;
}

// Only relax labels after the product serial is independently bound.
function editionMatches(title, storeTitle, fold, year) {
  const left = fold(title);
  const right = fold(storeTitle.replace(/\s+PS[45](?:\s*&\s*PS[45])?$/i, ''));
  return !!left && !!right && (left === right || right === left + 'standardedition' ||
    right === left + 'consoleedition' || left === right + 'enhancededition' ||
    (Number.isInteger(year) && right === left + year));
}

function entries(html) {
  const rows = [];
  for (const [, attributes, body] of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)) {
    if (!/\btype=["']application\/json["']/i.test(attributes)) continue;
    let cache;
    try { cache = JSON.parse(body)?.cache; } catch { continue; }
    for (const [key, row] of Object.entries(cache || {})) {
      if (key.startsWith('Product:') || key.startsWith('Concept:')) rows.push([key, row]);
    }
  }
  return rows;
}

function imagesFor(row) {
  const images = {};
  const media = row?.personalizedMeta?.media;
  for (const item of Array.isArray(media) ? media : []) {
    if (item?.type !== 'IMAGE' || typeof item.url !== 'string') continue;
    const role = item.role === 'LOGO' ? 'logo' : item.role === 'SCREENSHOT' ? 'screenshot' : null;
    if (!role) continue;
    const path = /^https:\/\/image\.api\.playstation\.com\/((?:vulcan|cdn|gs2-sec)\/(?:[a-zA-Z0-9_-]+\/)*[a-zA-Z0-9_-]+\.(?:png|jpe?g))$/i.exec(item.url)?.[1];
    if (!path || path.length > 512 || (role === 'logo' && !/\.png$/i.test(path))) continue;
    const list = images[role] ||= [];
    if (list.length < 3 && !list.includes(item.url)) list.push(item.url);
  }
  if (images.logo?.some(url => images.screenshot?.includes(url))) return null;
  return images;
}

function choose(rows, wanted, fold, year, product = null) {
  const matches = new Map();
  for (const [key, row] of rows) {
    if (!key.startsWith('Product:') || key !== 'Product:' + row?.id ||
        !productFor(wanted.id, row.id) || (product && product !== row.id) ||
        typeof row.name !== 'string' || !editionMatches(wanted.title, row.name, fold, year)) continue;
    const media = imagesFor(row);
    if (media && Object.keys(media).length) matches.set(key, media);
  }
  return matches.size === 1 ? [...matches.values()][0] : null;
}

async function sonyImages(wanted, product, fold, read, year) {
  if (!productFor(wanted.id, product)) return null;
  const locale = regions.get(product.slice(0, 2));
  const html = await read('https://store.playstation.com/' + locale + '/product/' + product, 3 * 1024 ** 2);
  return choose(entries(html.toString('utf8')), wanted, fold, year, product);
}

// A delisted game may have no product, or the two storefronts may list only
// different territories. Permit a shared title wordmark only, never game stills.
function sharedMark(rows, concept, wanted, fold, year) {
  if (!Number.isInteger(year) || !fold(wanted.title)) return null;
  const marks = new Set();
  for (const [key, row] of rows) {
    if (key !== 'Concept:' + concept || String(row?.id) !== concept || !row.name) continue;
    if (fold(row.name) !== fold(wanted.title)) return null;
    for (const url of imagesFor(row)?.logo || []) marks.add(url);
  }
  if (marks.size !== 1) return null;
  const [url] = marks;
  const products = rows.filter(([key]) => key.startsWith('Product:'));
  if (!products.length) return url;
  const prefix = wanted.system === 'ps4' ? 'CUSA' : 'PPSA';
  const linked = products.some(([key, row]) => key === 'Product:' + row?.id &&
    typeof row?.id === 'string' && row.id.slice(7,11) === prefix &&
    fold(row.name) === fold(wanted.title) + year && imagesFor(row)?.logo?.includes(url));
  return linked ? url : null;
}

async function conceptImages(wanted, concept, fold, read, year) {
  if (!/^[1-9]\d{0,11}$/.test(concept)) return null;
  const marks = [];
  for (const locale of ['en-us', 'en-gb']) {
    const html = await read('https://store.playstation.com/' + locale + '/concept/' + concept, 3 * 1024 ** 2);
    const rows = entries(html.toString('utf8'));
    if (!rows.some(([key]) => key === 'Concept:' + concept)) continue;
    const match = choose(rows, wanted, fold, year);
    if (match) return match;
    marks.push(sharedMark(rows, concept, wanted, fold, year));
  }
  return marks.length === 2 && marks[0] && marks[0] === marks[1] ? {logo:[marks[0]]} : null;
}

module.exports = { productFor, linkedProduct, linkedConcept, sonyImages, conceptImages };
