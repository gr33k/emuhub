const crypto = require('crypto');

const MAX_IMAGE_BYTES = 1_500_000;
const PREVIEW_TTL_MS = 10 * 60 * 1000;
const MAX_PREVIEWS = 400;

function isScreenScraperMediaUrl(value) {
  try {
    const url = new URL(value);
    return url.protocol === 'https:'
      && !url.username
      && !url.password
      && (!url.port || url.port === '443')
      && (url.hostname === 'screenscraper.fr' || url.hostname.endsWith('.screenscraper.fr'));
  } catch {
    return false;
  }
}

function imageMimeType(bytes) {
  if (bytes.length >= 8 && bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) return 'image/png';
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'image/jpeg';
  if (bytes.length >= 12 && bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WEBP') return 'image/webp';
  return null;
}

function createScreenScraperPreviewStore({ fetchImpl = fetch, now = Date.now } = {}) {
  const previews = new Map();

  function add(mediaUrl) {
    if (!isScreenScraperMediaUrl(mediaUrl)) return '';
    const currentTime = now();
    for (const [token, entry] of previews) {
      if (entry.expiresAt <= currentTime) previews.delete(token);
    }
    while (previews.size >= MAX_PREVIEWS) previews.delete(previews.keys().next().value);
    const token = crypto.randomBytes(18).toString('base64url');
    previews.set(token, { mediaUrl, expiresAt: currentTime + PREVIEW_TTL_MS });
    return `/api/admin/screenscraper-preview/${token}`;
  }

  async function get(token) {
    if (!/^[A-Za-z0-9_-]{24}$/.test(token || '')) return null;
    const entry = previews.get(token);
    if (!entry || entry.expiresAt <= now()) {
      previews.delete(token);
      return null;
    }

    const response = await fetchImpl(entry.mediaUrl, {
      headers: { 'User-Agent': 'EmuHub/1.0' },
      redirect: 'error',
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok || !response.body) return null;
    const declaredSize = Number(response.headers.get('content-length'));
    if (Number.isFinite(declaredSize) && declaredSize > MAX_IMAGE_BYTES) {
      await response.body.cancel();
      return null;
    }

    const reader = response.body.getReader();
    const chunks = [];
    let size = 0;
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        size += value.byteLength;
        if (size > MAX_IMAGE_BYTES) return null;
        chunks.push(Buffer.from(value));
      }
    } finally {
      if (size > MAX_IMAGE_BYTES) await reader.cancel().catch(() => {});
      reader.releaseLock();
    }
    const bytes = Buffer.concat(chunks, size);
    const mimeType = imageMimeType(bytes);
    return mimeType ? { bytes, mimeType } : null;
  }

  return { add, get };
}

module.exports = { createScreenScraperPreviewStore, isScreenScraperMediaUrl };
