const MAX_PLAY_ROUTES = 512;
const MAX_PLAY_DAYS = 31;
const PLAY_ANALYTICS_VERSION = 1;
const UNSAFE_SEGMENT_NAMES = new Set(['__proto__', 'constructor', 'prototype']);
const ROUTE_TEMPLATE_SEGMENTS = new Set([':system', ':systemid', ':game', ':gameid', ':gamekey']);

function isRecord(value) {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function positiveCount(value) {
  const count = Number(value);
  return Number.isSafeInteger(count) && count > 0 ? count : 0;
}

function safeIso(value, fallback = '') {
  const time = Date.parse(String(value || ''));
  return Number.isFinite(time) ? new Date(time).toISOString() : fallback;
}

function safePlaySegment(value, maximum) {
  const segment = String(value || '').normalize('NFC').trim();
  if (
    !segment
    || segment.length > maximum
    || UNSAFE_SEGMENT_NAMES.has(segment.toLowerCase())
    || segment === '.'
    || segment === '..'
    || /[\u0000-\u001f\u007f/\\]/.test(segment)
  ) return '';
  if (ROUTE_TEMPLATE_SEGMENTS.has(segment.toLowerCase())) return '';
  return segment;
}

function parsePlayRoute(pathValue) {
  let pathname;
  try {
    pathname = new URL(String(pathValue || ''), 'https://emuhub.local').pathname;
  } catch {
    return null;
  }
  const parts = pathname.split('/').filter(Boolean);
  if (parts.length !== 3 || parts[0].toLowerCase() !== 'play') return null;
  let systemId;
  let gameKey;
  try {
    systemId = safePlaySegment(decodeURIComponent(parts[1]), 64);
    gameKey = safePlaySegment(decodeURIComponent(parts[2]), 256);
  } catch {
    return null;
  }
  if (!systemId || !gameKey) return null;
  return {
    systemId,
    gameKey,
    key: `${encodeURIComponent(systemId)}/${encodeURIComponent(gameKey)}`,
  };
}

function normalizePlayAnalytics(value, now = new Date()) {
  const source = isRecord(value) ? value : {};
  const routes = {};
  let rejectedRouteViews = 0;
  if (isRecord(source.routes)) {
    for (const [key, rawEntry] of Object.entries(source.routes)) {
      if (!isRecord(rawEntry)) continue;
      const views = positiveCount(rawEntry.views);
      const systemId = safePlaySegment(rawEntry.systemId, 64);
      const gameKey = safePlaySegment(rawEntry.gameKey, 256);
      if (!systemId || !gameKey || !views) {
        rejectedRouteViews += views;
        continue;
      }
      const normalizedKey = `${encodeURIComponent(systemId)}/${encodeURIComponent(gameKey)}`;
      routes[normalizedKey] = {
        systemId,
        gameKey,
        views,
        lastSeen: safeIso(rawEntry.lastSeen),
      };
    }
  }

  const days = {};
  if (isRecord(source.days)) {
    for (const [day, rawEntry] of Object.entries(source.days)) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !isRecord(rawEntry)) continue;
      const systems = {};
      if (isRecord(rawEntry.systems)) {
        for (const [systemIdValue, countValue] of Object.entries(rawEntry.systems)) {
          const systemId = safePlaySegment(systemIdValue, 64);
          const count = positiveCount(countValue);
          if (systemId && count) systems[systemId] = count;
        }
      }
      const views = isRecord(rawEntry.systems)
        ? Object.values(systems).reduce((total, count) => total + count, 0)
        : positiveCount(rawEntry.views);
      if (views) days[day] = { views, systems };
    }
  }

  return {
    version: PLAY_ANALYTICS_VERSION,
    totalViews: Math.max(0, positiveCount(source.totalViews) - rejectedRouteViews),
    routes,
    days,
    migratedAt: safeIso(source.migratedAt),
    updatedAt: safeIso(source.updatedAt),
    createdAt: safeIso(source.createdAt, now.toISOString()),
  };
}

function prunePlayAnalytics(play) {
  const routeEntries = Object.entries(play.routes)
    .sort(([, left], [, right]) => (
      right.views - left.views
      || Date.parse(right.lastSeen || 0) - Date.parse(left.lastSeen || 0)
    ))
    .slice(0, MAX_PLAY_ROUTES);
  play.routes = Object.fromEntries(routeEntries);

  const days = Object.entries(play.days)
    .sort(([left], [right]) => right.localeCompare(left))
    .slice(0, MAX_PLAY_DAYS);
  play.days = Object.fromEntries(days);
  return play;
}

function recordPlayView(playValue, pathValue, nowValue = new Date(), incrementValue = 1) {
  const now = nowValue instanceof Date ? nowValue : new Date(nowValue);
  if (Number.isNaN(now.getTime())) return normalizePlayAnalytics(playValue);
  const route = parsePlayRoute(pathValue);
  const play = normalizePlayAnalytics(playValue, now);
  if (!route) return play;
  const increment = Math.max(1, Math.min(1_000_000, positiveCount(incrementValue) || 1));

  const existing = play.routes[route.key];
  play.routes[route.key] = {
    systemId: route.systemId,
    gameKey: route.gameKey,
    views: positiveCount(existing?.views) + increment,
    lastSeen: now.toISOString(),
  };
  const day = now.toISOString().slice(0, 10);
  const dayEntry = play.days[day] || { views: 0, systems: {} };
  dayEntry.views = positiveCount(dayEntry.views) + increment;
  dayEntry.systems = isRecord(dayEntry.systems) ? { ...dayEntry.systems } : {};
  dayEntry.systems[route.systemId] = positiveCount(dayEntry.systems[route.systemId]) + increment;
  play.days[day] = dayEntry;
  play.totalViews = positiveCount(play.totalViews) + increment;
  play.updatedAt = now.toISOString();
  return prunePlayAnalytics(play);
}

function migrateLegacyPlayAnalytics(playValue, visitorsValue, nowValue = new Date()) {
  const now = nowValue instanceof Date ? nowValue : new Date(nowValue);
  let play = normalizePlayAnalytics(playValue, now);
  if (play.migratedAt) return play;
  const visitors = isRecord(visitorsValue) ? Object.values(visitorsValue) : [];
  for (const visitor of visitors) {
    if (!isRecord(visitor)) continue;
    const paths = Array.isArray(visitor.paths) ? visitor.paths : [];
    const uniquePaths = new Set([visitor.lastPath, ...paths].map(String).filter(Boolean));
    for (const pathValue of uniquePaths) {
      const count = positiveCount(visitor.pathHits?.[pathValue]) || 1;
      play = recordPlayView(play, pathValue, visitor.lastSeen || now, count);
    }
  }
  play.migratedAt = now.toISOString();
  return play;
}

const { nativePlatformNames } = require('./game-launches');

function summarizeNativeClients(devices) {
  const byPlatform = new Map([...nativePlatformNames.values()].map(platform => [
    platform, { platform, count: 0, lastSeen: null },
  ]));
  for (const device of devices) {
    const platform = nativePlatformNames.get(device?.clientId);
    if (!platform) continue;
    const current = byPlatform.get(platform);
    current.count += 1;
    const time = safeIso(device.lastSeenAt) || safeIso(device.createdAt);
    if (time && (!current.lastSeen || time > current.lastSeen)) current.lastSeen = time;
  }
  return [...byPlatform.values()].sort((a, b) => b.count - a.count || a.platform.localeCompare(b.platform));
}

function humanizeGameKey(gameKey) {
  return String(gameKey || '')
    .replace(/[._-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/\b\w/g, (character) => character.toUpperCase());
}

function summarizePlayTraffic(playValue, libraryIndex = [], {
  now = new Date(),
  timelineDays = 14,
  slugify,
  topGameLimit = 8,
  topSystemLimit = 8,
} = {}) {
  const play = normalizePlayAnalytics(playValue, now);
  const library = new Map();
  const aliases = new Map();
  const systemNames = new Map();
  const requested = new Map();
  for (const { systemId, gameKey } of Object.values(play.routes)) {
    if (!requested.has(systemId)) requested.set(systemId, new Set());
    requested.get(systemId).add(gameKey);
  }
  for (const item of Array.isArray(libraryIndex) ? libraryIndex : []) {
    const wanted = requested.get(item?.systemId);
    if (!wanted) continue;
    const gameKey = safePlaySegment(item.gameKey, 256);
    if (!gameKey) continue;
    const { systemId } = item;
    const systemName = String(item.systemName || systemId).trim().slice(0, 120);
    systemNames.set(systemId, systemName);
    const title = String(item.title || gameKey).trim().slice(0, 240);
    const metadata = { title, systemName, gameKey };
    if (wanted.has(gameKey)) library.set(systemId + '\u0000' + gameKey, metadata);
    if (!slugify) continue;
    for (const slug of [slugify(gameKey), slugify(title)]) {
      if (!wanted.has(slug)) continue;
      const key = systemId + '\u0000' + slug;
      // Never pick an arbitrary edition when titles share a URL.
      if (!aliases.has(key)) aliases.set(key, metadata);
      else if (aliases.get(key)?.gameKey !== gameKey) aliases.set(key, null);
    }
  }

  const systems = new Map();
  const ranks = new Map();
  for (const entry of Object.values(play.routes)) {
    const key = entry.systemId + '\u0000' + entry.gameKey;
    const metadata = library.get(key) || aliases.get(key);
    const gameKey = metadata?.gameKey || entry.gameKey;
    const systemName = metadata?.systemName || systemNames.get(entry.systemId) || entry.systemId;
    const current = systems.get(entry.systemId) || {
      systemId: entry.systemId,
      name: systemName,
      views: 0,
    };
    current.views += entry.views;
    systems.set(entry.systemId, current);
    const rankKey = entry.systemId + '\u0000' + gameKey;
    const game = ranks.get(rankKey) || {
      systemId: entry.systemId, systemName, gameKey,
      title: metadata?.title || humanizeGameKey(gameKey), views: 0, lastSeen: '',
    };
    game.views += entry.views;
    if (entry.lastSeen > game.lastSeen) game.lastSeen = entry.lastSeen;
    ranks.set(rankKey, game);
  }
  const games = [...ranks.values()];

  const safeTimelineDays = Math.max(1, Math.min(MAX_PLAY_DAYS, Number(timelineDays) || 14));
  const timeline = [];
  const end = new Date(now);
  end.setUTCHours(0, 0, 0, 0);
  for (let index = safeTimelineDays - 1; index >= 0; index -= 1) {
    const date = new Date(end.getTime() - index * 86400000);
    const key = date.toISOString().slice(0, 10);
    timeline.push({
      date: key,
      label: date.toLocaleDateString([], { month: 'short', day: 'numeric', timeZone: 'UTC' }),
      views: positiveCount(play.days[key]?.views),
    });
  }

  const topGames = games
    .sort((left, right) => right.views - left.views || right.lastSeen.localeCompare(left.lastSeen))
    .slice(0, Math.max(1, Math.min(20, Number(topGameLimit) || 8)));
  const topSystems = [...systems.values()]
    .sort((left, right) => right.views - left.views || left.name.localeCompare(right.name))
    .slice(0, Math.max(1, Math.min(20, Number(topSystemLimit) || 8)));

  return {
    totalViews: play.totalViews,
    uniqueGames: games.length,
    uniqueSystems: systems.size,
    updatedAt: play.updatedAt || null,
    timeline,
    topGames,
    topSystems,
  };
}

function summarizeVisitorLocations(visitorsValue, { limit = 500 } = {}) {
  const visitors = Array.isArray(visitorsValue)
    ? visitorsValue
    : (isRecord(visitorsValue) ? Object.values(visitorsValue) : []);
  const locations = new Map();
  let mappedHits = 0;
  let mappedVisitors = 0;

  for (const visitor of visitors) {
    if (!isRecord(visitor) || !isRecord(visitor.geo)) continue;
    if (visitor.geo.status && visitor.geo.status !== 'ok') continue;
    const latitude = visitor.geo.latitude;
    const longitude = visitor.geo.longitude;
    if (
      !Number.isFinite(latitude)
      || !Number.isFinite(longitude)
      || latitude < -90
      || latitude > 90
      || longitude < -180
      || longitude > 180
    ) continue;
    const hits = positiveCount(visitor.hits) || 1;
    const country = String(visitor.geo.country || 'Unknown').trim().slice(0, 80) || 'Unknown';
    const region = String(visitor.geo.region || '').trim().slice(0, 120);
    const city = String(visitor.geo.city || '').trim().slice(0, 120);
    const key = [country, region, city, latitude.toFixed(4), longitude.toFixed(4)].join('\u0000');
    const current = locations.get(key) || {
      key,
      label: [city, region, country].filter(Boolean).join(', '),
      country,
      region,
      city,
      latitude: Number(latitude.toFixed(4)),
      longitude: Number(longitude.toFixed(4)),
      hits: 0,
      visitors: 0,
    };
    current.hits += hits;
    current.visitors += 1;
    locations.set(key, current);
    mappedHits += hits;
    mappedVisitors += 1;
  }

  const hotspots = [...locations.values()]
    .sort((left, right) => right.hits - left.hits || right.visitors - left.visitors || left.label.localeCompare(right.label))
    .slice(0, Math.max(1, Math.min(500, Number(limit) || 500)));

  return {
    mappedHits,
    mappedVisitors,
    countries: new Set([...locations.values()].map((location) => location.country)).size,
    totalLocations: locations.size,
    hotspots,
  };
}

function summarizeVisitorTraffic(visitorsValue, {
  isLocalIp = () => false,
  isProxyOnly = () => false,
  updatedAt = null,
} = {}) {
  const visitors = Array.isArray(visitorsValue)
    ? visitorsValue
    : (isRecord(visitorsValue) ? Object.values(visitorsValue) : []);
  const summary = {
    lan: { visitors: 0, requests: 0 },
    wan: { visitors: 0, requests: 0 },
    unknown: { visitors: 0, requests: 0 },
    updatedAt,
  };

  for (const visitor of visitors) {
    if (!isRecord(visitor) || isProxyOnly(visitor)) continue;
    const ip = String(visitor.ip || '').trim();
    const lane = !ip || ip === 'unknown' ? 'unknown' : (isLocalIp(ip) ? 'lan' : 'wan');
    summary[lane].visitors += 1;
    summary[lane].requests += positiveCount(visitor.hits);
  }

  return summary;
}

function summarizeRegisteredUsers(usersValue, linkedUserIdsValue, nowValue = new Date()) {
  const users = Array.isArray(usersValue) ? usersValue : [];
  const linkedUserIds = linkedUserIdsValue instanceof Set
    ? linkedUserIdsValue
    : new Set(Array.isArray(linkedUserIdsValue) ? linkedUserIdsValue : []);
  const now = nowValue instanceof Date ? nowValue : new Date(nowValue);
  const recentCutoff = now.getTime() - 30 * 86400000;
  const recentUsers = users
    .map((user) => ({
      id: String(user?.id || ''),
      username: String(user?.username || '').slice(0, 80),
      nickname: String(user?.nickname || '').slice(0, 80),
      role: String(user?.role || 'player').slice(0, 32),
      status: String(user?.status || 'active').slice(0, 32),
      lastLoginAt: safeIso(user?.lastLoginAt),
      createdAt: safeIso(user?.createdAt),
      achievementsLinked: linkedUserIds.has(String(user?.id || '')),
    }))
    .sort((left, right) => Date.parse(right.lastLoginAt || 0) - Date.parse(left.lastLoginAt || 0));

  return {
    registered: recentUsers.length,
    active: recentUsers.filter((user) => user.status === 'active').length,
    administrators: recentUsers.filter((user) => user.role === 'admin' && user.status === 'active').length,
    signedInRecently: recentUsers.filter((user) => Date.parse(user.lastLoginAt || 0) >= recentCutoff).length,
    neverSignedIn: recentUsers.filter((user) => !user.lastLoginAt).length,
    achievementsLinked: recentUsers.filter((user) => user.achievementsLinked).length,
    recentUsers: recentUsers.slice(0, 8),
  };
}

module.exports = {
  MAX_PLAY_DAYS,
  MAX_PLAY_ROUTES,
  migrateLegacyPlayAnalytics,
  normalizePlayAnalytics,
  parsePlayRoute,
  recordPlayView,
  summarizePlayTraffic,
  summarizeNativeClients,
  summarizeRegisteredUsers,
  summarizeVisitorTraffic,
  summarizeVisitorLocations,
};
