const RETROACHIEVEMENTS_MEDIA_ORIGIN = 'https://media.retroachievements.org';
const RETROACHIEVEMENTS_MEDIA_ROUTE = '/api/remote/retroachievements/media';
const REQUEST_TIMEOUT_MS = 10_000;
const MAX_IMAGE_BYTES = 2 * 1024 * 1024;
const ALLOWED_MEDIA_HOSTS = new Set([
  'retroachievements.org',
  'www.retroachievements.org',
  'media.retroachievements.org',
]);
const ALLOWED_MEDIA_PATH = /^\/(?:Badge|Images|UserPic)\/[A-Za-z0-9_.-]+\.(?:gif|jpe?g|png|webp)$/i;
const ALLOWED_CONTENT_TYPES = new Set([
  'image/gif',
  'image/jpeg',
  'image/png',
  'image/webp',
]);

class RetroAchievementsMediaError extends Error {
  constructor(message, code = 'RA_MEDIA_UNAVAILABLE', statusCode = 502) {
    super(message);
    this.name = 'RetroAchievementsMediaError';
    this.code = code;
    this.statusCode = statusCode;
  }
}

function normalizeRetroAchievementsMediaPath(value) {
  const raw = String(value ?? '').trim();
  if (!raw || raw.length > 512) return '';

  let pathname = raw;
  if (/^https:\/\//i.test(raw)) {
    try {
      const url = new URL(raw);
      if (!ALLOWED_MEDIA_HOSTS.has(url.hostname.toLowerCase()) || url.username || url.password || url.search || url.hash) return '';
      pathname = url.pathname;
    } catch {
      return '';
    }
  } else if (/^[A-Za-z0-9_-]{1,120}$/.test(raw)) {
    pathname = `/Badge/${raw}.png`;
  }

  return ALLOWED_MEDIA_PATH.test(pathname) ? pathname : '';
}

function buildRetroAchievementsMediaUrl(value) {
  const pathname = normalizeRetroAchievementsMediaPath(value);
  return pathname ? `${RETROACHIEVEMENTS_MEDIA_ROUTE}?path=${encodeURIComponent(pathname)}` : '';
}

class RetroAchievementsMediaClient {
  constructor({ fetchImpl = globalThis.fetch } = {}) {
    if (typeof fetchImpl !== 'function') throw new TypeError('fetchImpl is required');
    this.fetchImpl = fetchImpl;
  }

  async get(pathname) {
    const normalizedPath = normalizeRetroAchievementsMediaPath(pathname);
    if (!normalizedPath) {
      throw new RetroAchievementsMediaError('Invalid RetroAchievements artwork path', 'RA_MEDIA_INVALID', 400);
    }

    let response;
    try {
      response = await this.fetchImpl(`${RETROACHIEVEMENTS_MEDIA_ORIGIN}${normalizedPath}`, {
        headers: { 'User-Agent': 'EmuHub/1.0 (achievement artwork)' },
        redirect: 'error',
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
    } catch {
      throw new RetroAchievementsMediaError('RetroAchievements artwork did not respond in time');
    }

    if (!response.ok) {
      const statusCode = response.status === 404 ? 404 : 502;
      throw new RetroAchievementsMediaError(
        response.status === 404 ? 'RetroAchievements artwork was not found' : `RetroAchievements artwork returned HTTP ${response.status}`,
        response.status === 404 ? 'RA_MEDIA_NOT_FOUND' : 'RA_MEDIA_UNAVAILABLE',
        statusCode,
      );
    }

    const contentType = String(response.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
    if (!ALLOWED_CONTENT_TYPES.has(contentType)) {
      throw new RetroAchievementsMediaError('RetroAchievements returned an unsupported artwork type', 'RA_MEDIA_INVALID_TYPE', 502);
    }

    const declaredLength = Number(response.headers.get('content-length') || 0);
    if (Number.isFinite(declaredLength) && declaredLength > MAX_IMAGE_BYTES) {
      throw new RetroAchievementsMediaError('RetroAchievements artwork exceeds the size limit', 'RA_MEDIA_TOO_LARGE', 413);
    }

    const body = Buffer.from(await response.arrayBuffer());
    if (body.length === 0 || body.length > MAX_IMAGE_BYTES) {
      throw new RetroAchievementsMediaError(
        body.length === 0 ? 'RetroAchievements returned empty artwork' : 'RetroAchievements artwork exceeds the size limit',
        body.length === 0 ? 'RA_MEDIA_EMPTY' : 'RA_MEDIA_TOO_LARGE',
        body.length === 0 ? 502 : 413,
      );
    }

    return {
      body,
      contentType,
      cacheControl: normalizedPath.startsWith('/UserPic/')
        ? 'private, max-age=300'
        : 'private, max-age=86400, stale-while-revalidate=604800',
    };
  }
}

module.exports = {
  RetroAchievementsMediaClient,
  RetroAchievementsMediaError,
  buildRetroAchievementsMediaUrl,
  normalizeRetroAchievementsMediaPath,
};
