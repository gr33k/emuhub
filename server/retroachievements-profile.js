const API_BASE = 'https://retroachievements.org/API';
const DEFAULT_CACHE_TTL_MS = 5 * 60 * 1000;
const DEFAULT_CATALOG_CACHE_TTL_MS = 6 * 60 * 60 * 1000;
const REQUEST_TIMEOUT_MS = 10_000;
const { buildRetroAchievementsMediaUrl } = require('./retroachievements-media');

class RetroAchievementsProfileError extends Error {
  constructor(message, code = 'RA_PROFILE_UNAVAILABLE', statusCode = 502) {
    super(message);
    this.name = 'RetroAchievementsProfileError';
    this.code = code;
    this.statusCode = statusCode;
  }
}

function boundedText(value, maximum = 240) {
  return String(value ?? '').replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, maximum);
}

function positiveInteger(value) {
  const number = Number(value);
  return Number.isSafeInteger(number) && number >= 0 ? number : 0;
}

function providerImage(value) {
  return buildRetroAchievementsMediaUrl(boundedText(value, 512));
}

function normalizeGame(row = {}) {
  return {
    gameId: positiveInteger(row.GameID ?? row.ID),
    title: boundedText(row.Title || row.GameTitle || 'Unknown game'),
    consoleName: boundedText(row.ConsoleName || row.Console || 'Unknown system', 100),
    imageIcon: providerImage(row.ImageIcon || row.BadgeName),
    achievementsAwarded: positiveInteger(row.NumAwarded ?? row.AchievementsAwarded),
    achievementsAwardedHardcore: positiveInteger(row.NumAwardedHardcore),
    achievementsTotal: positiveInteger(row.MaxPossible ?? row.NumAchievements ?? row.AchievementsTotal),
    pointsAwarded: positiveInteger(row.PointsAwarded),
    pointsTotal: positiveInteger(row.MaxPossibleScore ?? row.PointsTotal),
    mostRecentAwardedAt: boundedText(row.MostRecentAwardedDate || row.Date || '', 64),
  };
}

function normalizeRecent(row = {}) {
  return {
    achievementId: positiveInteger(row.AchievementID ?? row.ID),
    gameId: positiveInteger(row.GameID),
    gameTitle: boundedText(row.GameTitle || row.Title || 'Unknown game'),
    title: boundedText(row.Title || row.AchievementTitle || 'Achievement unlocked'),
    description: boundedText(row.Description || '', 500),
    points: positiveInteger(row.Points),
    badgeUrl: providerImage(row.BadgeURL || row.BadgeName),
    awardedAt: boundedText(row.Date || row.DateAwarded || '', 64),
    hardcore: row.HardcoreMode === 1 || row.HardcoreMode === true,
  };
}

function normalizeAchievement(row = {}, id = '') {
  return {
    id: positiveInteger(row.ID ?? id),
    title: boundedText(row.Title || 'Achievement'),
    description: boundedText(row.Description || '', 500),
    points: positiveInteger(row.Points),
    badgeUrl: providerImage(row.BadgeURL || row.BadgeName),
    unlockedAt: boundedText(row.DateEarned || '', 64),
    unlockedHardcoreAt: boundedText(row.DateEarnedHardcore || '', 64),
    unlocked: Boolean(row.DateEarned || row.DateEarnedHardcore),
  };
}

function normalizeSystem(row = {}) {
  return {
    id: positiveInteger(row.ID),
    name: boundedText(row.Name || 'Unknown system', 100),
  };
}

function normalizeCatalogGame(row = {}) {
  return {
    gameId: positiveInteger(row.ID ?? row.GameID),
    title: boundedText(row.Title || 'Unknown game'),
    consoleId: positiveInteger(row.ConsoleID),
    consoleName: boundedText(row.ConsoleName || 'Unknown system', 100),
    imageIcon: providerImage(row.ImageIcon),
    achievementsTotal: positiveInteger(row.NumAchievements),
    pointsTotal: positiveInteger(row.Points),
  };
}

class RetroAchievementsProfileClient {
  constructor({
    fetchImpl = globalThis.fetch,
    now = () => Date.now(),
    cacheTtlMs = DEFAULT_CACHE_TTL_MS,
    catalogCacheTtlMs = DEFAULT_CATALOG_CACHE_TTL_MS,
  } = {}) {
    if (typeof fetchImpl !== 'function') throw new TypeError('fetchImpl is required');
    this.fetchImpl = fetchImpl;
    this.now = now;
    this.cacheTtlMs = cacheTtlMs;
    this.catalogCacheTtlMs = catalogCacheTtlMs;
    this.cache = new Map();
  }

  async getSystems({ apiUsername, apiKey }) {
    const cacheKey = 'catalog:systems';
    const cached = this._cached(cacheKey);
    if (cached) return cached;
    const payload = await this._request('API_GetConsoleIDs.php', { a: 1, g: 1 }, apiUsername, apiKey);
    const value = (Array.isArray(payload) ? payload : [])
      .map(normalizeSystem)
      .filter((system) => system.id > 0 && system.name)
      .sort((left, right) => left.name.localeCompare(right.name));
    this._store(cacheKey, value, this.catalogCacheTtlMs);
    return value;
  }

  async searchGames({ apiUsername, apiKey, consoleId, query }) {
    const normalizedConsoleId = positiveInteger(consoleId);
    const normalizedQuery = boundedText(query, 80);
    if (!normalizedConsoleId || normalizedQuery.length < 2) {
      throw new RetroAchievementsProfileError('Choose a system and enter at least two characters', 'RA_PROFILE_SEARCH_INVALID', 400);
    }
    const systems = await this.getSystems({ apiUsername, apiKey });
    const system = systems.find((entry) => entry.id === normalizedConsoleId);
    if (!system) throw new RetroAchievementsProfileError('Invalid RetroAchievements system', 'RA_PROFILE_SYSTEM_INVALID', 400);

    const cacheKey = `catalog:games:${normalizedConsoleId}`;
    let catalog = this._cached(cacheKey);
    if (!catalog) {
      const payload = await this._request('API_GetGameList.php', {
        i: normalizedConsoleId,
        f: 1,
      }, apiUsername, apiKey);
      catalog = (Array.isArray(payload) ? payload : [])
        .map(normalizeCatalogGame)
        .filter((game) => game.gameId > 0 && game.achievementsTotal > 0);
      this._store(cacheKey, catalog, this.catalogCacheTtlMs);
    }

    const needle = normalizedQuery.toLocaleLowerCase();
    const results = catalog
      .filter((game) => game.title.toLocaleLowerCase().includes(needle))
      .sort((left, right) => {
        const leftTitle = left.title.toLocaleLowerCase();
        const rightTitle = right.title.toLocaleLowerCase();
        const leftRank = leftTitle === needle ? 0 : leftTitle.startsWith(needle) ? 1 : 2;
        const rightRank = rightTitle === needle ? 0 : rightTitle.startsWith(needle) ? 1 : 2;
        return leftRank - rightRank || left.title.localeCompare(right.title);
      })
      .slice(0, 25);
    return {
      consoleId: system.id,
      consoleName: system.name,
      query: normalizedQuery,
      results,
    };
  }

  async getProfile({ apiUsername, apiKey, playerUsername }) {
    const cacheKey = `profile:${playerUsername}`;
    const cached = this._cached(cacheKey);
    if (cached) return cached;
    const [profile, completion, recent] = await Promise.all([
      this._request('API_GetUserProfile.php', { u: playerUsername }, apiUsername, apiKey),
      this._request('API_GetUserCompletionProgress.php', { u: playerUsername, c: 100, o: 0 }, apiUsername, apiKey),
      this._request('API_GetUserRecentAchievements.php', { u: playerUsername, m: 43200 }, apiUsername, apiKey),
    ]);
    const gamesSource = Array.isArray(completion?.Results) ? completion.Results : [];
    const recentSource = Array.isArray(recent) ? recent : Array.isArray(recent?.Results) ? recent.Results : [];
    const value = {
      username: boundedText(profile?.User || playerUsername, 80),
      displayName: boundedText(profile?.User || playerUsername, 80),
      avatarUrl: providerImage(profile?.UserPic),
      memberSince: boundedText(profile?.MemberSince || '', 64),
      points: positiveInteger(profile?.TotalPoints ?? profile?.Points),
      softcorePoints: positiveInteger(profile?.TotalSoftcorePoints ?? profile?.SoftcorePoints),
      truePoints: positiveInteger(profile?.TotalTruePoints ?? profile?.TruePoints),
      motto: boundedText(profile?.Motto || '', 240),
      games: gamesSource.map(normalizeGame).filter((game) => game.gameId > 0),
      recent: recentSource.map(normalizeRecent).filter((achievement) => achievement.achievementId > 0),
      totalGames: positiveInteger(completion?.Total),
      runtimeQualification: 'Achievement earning is enabled only for systems whose installed core has passed the EmuHub qualification matrix.',
    };
    this._store(cacheKey, value);
    return value;
  }

  async getGame({ apiUsername, apiKey, playerUsername, gameId }) {
    const normalizedGameId = positiveInteger(gameId);
    if (!normalizedGameId) throw new RetroAchievementsProfileError('Invalid RetroAchievements game', 'RA_PROFILE_GAME_INVALID', 400);
    const cacheKey = `game:${playerUsername}:${normalizedGameId}`;
    const cached = this._cached(cacheKey);
    if (cached) return cached;
    const payload = await this._request('API_GetGameInfoAndUserProgress.php', {
      u: playerUsername,
      g: normalizedGameId,
      a: 1,
    }, apiUsername, apiKey);
    const achievements = payload?.Achievements && typeof payload.Achievements === 'object'
      ? Object.entries(payload.Achievements).map(([id, row]) => normalizeAchievement(row, id))
      : [];
    const value = {
      gameId: normalizedGameId,
      title: boundedText(payload?.Title || 'Unknown game'),
      consoleName: boundedText(payload?.ConsoleName || 'Unknown system', 100),
      imageIcon: providerImage(payload?.ImageIcon),
      achievements,
      unlocked: achievements.filter((entry) => entry.unlocked).length,
      total: achievements.length,
    };
    this._store(cacheKey, value);
    return value;
  }

  async _request(endpoint, params, apiUsername, apiKey) {
    const username = boundedText(apiUsername, 80);
    const key = String(apiKey || '').trim();
    if (!username || !key) throw new RetroAchievementsProfileError('RetroAchievements Web API credentials are not configured', 'RA_PROFILE_NOT_CONFIGURED', 503);
    const url = new URL(`${API_BASE}/${endpoint}`);
    url.searchParams.set('z', username);
    url.searchParams.set('y', key);
    for (const [name, value] of Object.entries(params)) url.searchParams.set(name, String(value));
    let response;
    try {
      response = await this.fetchImpl(url, {
        headers: { 'User-Agent': 'EmuHub/1.0 (achievement profile)' },
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
    } catch {
      throw new RetroAchievementsProfileError('RetroAchievements did not respond in time');
    }
    if (!response.ok) throw new RetroAchievementsProfileError(`RetroAchievements returned HTTP ${response.status}`);
    const payload = await response.json().catch(() => null);
    if (!payload || typeof payload !== 'object') throw new RetroAchievementsProfileError('RetroAchievements returned an invalid response');
    return payload;
  }

  _cached(key) {
    const cached = this.cache.get(key);
    if (!cached || cached.expiresAt <= this.now()) {
      this.cache.delete(key);
      return null;
    }
    return cached.value;
  }

  _store(key, value, ttlMs = this.cacheTtlMs) {
    while (this.cache.size >= 200) this.cache.delete(this.cache.keys().next().value);
    this.cache.set(key, { value, expiresAt: this.now() + ttlMs });
  }
}

module.exports = {
  RetroAchievementsProfileClient,
  RetroAchievementsProfileError,
};
