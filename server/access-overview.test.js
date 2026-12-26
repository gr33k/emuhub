const assert = require('node:assert/strict');
const test = require('node:test');

const {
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
} = require('./access-overview');

test('native history counts retained records by platform, without account or device details', () => {
  const seen = '2026-12-19T00:00:00.000Z';
  const ps = { clientId: 'ps5-native', id: 'secret', activeCredentialCount: 4, lastSeenAt: seen };
  const summary = summarizeNativeClients([ps, { ...ps, lastSeenAt: 'bad' },
    { ...ps, revokedAt: seen }, { ...ps, clientId: 'web' }, { ...ps, clientId: 'management' },
    { ...ps, activeCredentialCount: 0 }, { ...ps, clientId: 'ios' }]);
  assert.deepEqual(summary.map(row => row.platform).sort(), [
    'Android', 'Fire TV', 'LG webOS', 'PS5', 'Windows', 'iOS', 'macOS',
  ]);
  assert.deepEqual(summary.filter(row => row.count), [
    { platform: 'PS5', count: 4, lastSeen: seen },
    { platform: 'iOS', count: 1, lastSeen: seen },
  ]);
});

test('game rankings merge raw keys and known slugs within a system only', () => {
  let play;
  for (const route of ['nes/mario', 'nes/Mario%20USA', 'snes/mario', 'nes/shared']) {
    play = recordPlayView(play, '/play/' + route);
  }
  const items = [
    { systemId: 'nes', gameKey: 'Mario USA', title: 'Mario', systemName: 'NES' },
    { systemId: 'snes', gameKey: 'Mario', title: 'Mario', systemName: 'SNES' },
    { systemId: 'nes', gameKey: 'A', title: 'SHARED', systemName: 'NES' },
    { systemId: 'nes', gameKey: 'B', title: 'Shared', systemName: 'NES' },
  ];
  const data = summarizePlayTraffic(play, items, { slugify: s => s.toLowerCase() });
  assert.equal(data.uniqueGames, 3);
  assert.equal(data.uniqueSystems, 2);
  assert.equal(data.topGames[0].views, 2);
  assert.equal(data.topGames[0].systemName, 'NES');
  assert.ok(data.topGames.some(g => g.systemName === 'SNES' && g.title === 'Mario'));
  assert.ok(data.topGames.some(g => g.gameKey === 'shared'));
});

test('play route parsing accepts only exact safe game routes', () => {
  assert.deepEqual(parsePlayRoute('/play/snes/chrono-trigger?returnTo=favorites'), {
    systemId: 'snes',
    gameKey: 'chrono-trigger',
    key: 'snes/chrono-trigger',
  });
  assert.equal(parsePlayRoute('/play/snes'), null);
  assert.equal(parsePlayRoute('/play/snes/chrono-trigger/extra'), null);
  assert.equal(parsePlayRoute('/play/%2e%2e/chrono-trigger'), null);
  assert.equal(parsePlayRoute('/play/__proto__/chrono-trigger'), null);
  assert.equal(parsePlayRoute('/api/play/snes/chrono-trigger'), null);
  assert.equal(parsePlayRoute('/play/:systemId/:gameId'), null);
  assert.equal(parsePlayRoute('/play/:SYSTEMID/:GAMEID'), null);
});

test('stored route templates are removed before access summaries are produced', () => {
  const normalized = normalizePlayAnalytics({
    totalViews: 9,
    routes: {
      '%3AsystemId/%3AgameId': { systemId: ':systemId', gameKey: ':gameId', views: 6 },
      'snes/chrono-trigger': { systemId: 'snes', gameKey: 'chrono-trigger', views: 3 },
    },
    days: {
      '2026-08-23': { views: 9, systems: { ':systemId': 6, snes: 3 } },
    },
  });
  assert.deepEqual(Object.keys(normalized.routes), ['snes/chrono-trigger']);
  assert.deepEqual(normalized.days['2026-08-23'].systems, { snes: 3 });
  assert.equal(normalized.days['2026-08-23'].views, 3);
  assert.equal(normalized.totalViews, 3);
});

test('play analytics counts page visits, preserves daily totals, and stays bounded', () => {
  let play = null;
  play = recordPlayView(play, '/play/snes/chrono-trigger', '2026-08-22T10:00:00.000Z');
  play = recordPlayView(play, '/play/snes/chrono-trigger', '2026-08-22T11:00:00.000Z', 3);
  play = recordPlayView(play, '/play/nes/metroid', '2026-08-23T11:00:00.000Z');
  assert.equal(play.totalViews, 5);
  assert.equal(play.routes['snes/chrono-trigger'].views, 4);
  assert.equal(play.days['2026-08-22'].views, 4);
  assert.equal(play.days['2026-08-23'].systems.nes, 1);

  for (let index = 0; index < MAX_PLAY_ROUTES + 20; index += 1) {
    play = recordPlayView(play, `/play/arcade/game-${index}`, '2026-08-23T12:00:00.000Z');
  }
  assert.equal(Object.keys(play.routes).length, MAX_PLAY_ROUTES);

  const oversized = normalizePlayAnalytics({
    days: Object.fromEntries(Array.from({ length: MAX_PLAY_DAYS + 10 }, (_value, index) => {
      const date = new Date(Date.UTC(2026, 7, 23 - index)).toISOString().slice(0, 10);
      return [date, { views: 1, systems: { snes: 1 } }];
    })),
  });
  const pruned = recordPlayView(oversized, '/play/snes/test', '2026-08-23T12:00:00.000Z');
  assert.ok(Object.keys(pruned.days).length <= MAX_PLAY_DAYS);
});

test('legacy visitor routes migrate once using their bounded request counts', () => {
  const visitors = {
    one: {
      lastSeen: '2026-08-22T10:00:00.000Z',
      lastPath: '/play/snes/chrono-trigger',
      paths: ['/play/snes/chrono-trigger', '/settings'],
      pathHits: { '/play/snes/chrono-trigger': 7 },
    },
  };
  const migrated = migrateLegacyPlayAnalytics(null, visitors, new Date('2026-08-23T00:00:00.000Z'));
  assert.equal(migrated.totalViews, 7);
  assert.equal(migrated.routes['snes/chrono-trigger'].views, 7);
  assert.ok(migrated.migratedAt);
  assert.deepEqual(
    migrateLegacyPlayAnalytics(migrated, {
      two: { lastPath: '/play/nes/metroid', lastSeen: '2026-08-23T01:00:00.000Z' },
    }),
    migrated,
  );
});

test('overview summaries resolve library names without exposing unknown metadata', () => {
  let play = recordPlayView(null, '/play/snes/chrono-trigger', '2026-08-23T10:00:00.000Z', 4);
  play = recordPlayView(play, '/play/arcade/19xx', '2026-08-23T11:00:00.000Z', 2);
  const summary = summarizePlayTraffic(play, [
    { systemId: 'snes', systemName: 'Super Nintendo', gameKey: 'chrono-trigger', title: 'Chrono Trigger' },
    { systemId: 'arcade', systemName: 'Arcade', gameKey: '19xx', title: '19XX: The War Against Destiny' },
  ], { now: new Date('2026-08-23T12:00:00.000Z') });
  assert.equal(summary.totalViews, 6);
  assert.equal(summary.uniqueGames, 2);
  assert.deepEqual(summary.topGames.map((entry) => entry.title), [
    'Chrono Trigger',
    '19XX: The War Against Destiny',
  ]);
  assert.deepEqual(summary.topSystems.map((entry) => [entry.name, entry.views]), [
    ['Super Nintendo', 4],
    ['Arcade', 2],
  ]);
  assert.equal(summary.timeline.length, 14);
});

test('registered-player summary contains only public operational fields', () => {
  const users = [
    {
      id: 'user-1',
      username: 'player-one',
      nickname: 'Player One',
      role: 'player',
      status: 'active',
      lastLoginAt: '2026-08-20T10:00:00.000Z',
      createdAt: '2026-08-01T10:00:00.000Z',
      passwordHash: 'must-not-leak',
    },
    {
      id: 'user-2',
      username: 'admin',
      role: 'admin',
      status: 'active',
      lastLoginAt: null,
      createdAt: '2026-08-01T10:00:00.000Z',
    },
  ];
  const summary = summarizeRegisteredUsers(
    users,
    new Set(['user-1']),
    new Date('2026-08-23T10:00:00.000Z'),
  );
  assert.equal(summary.registered, 2);
  assert.equal(summary.administrators, 1);
  assert.equal(summary.signedInRecently, 1);
  assert.equal(summary.neverSignedIn, 1);
  assert.equal(summary.achievementsLinked, 1);
  assert.equal(Object.hasOwn(summary.recentUsers[0], 'passwordHash'), false);
});

test('visitor location summary retains detected coordinates and omits failed lookups', () => {
  const summary = summarizeVisitorLocations([
    { hits: 7, geo: { country: 'United States', region: 'California', city: 'Los Angeles', latitude: 34.0522, longitude: -118.2437 } },
    { hits: 3, geo: { country: 'United States', region: 'California', city: 'Los Angeles', latitude: 34.0499, longitude: -118.2401 } },
    { hits: 5, geo: { country: 'Japan', region: 'Tokyo', city: 'Tokyo', latitude: 35.6762, longitude: 139.6503 } },
    { hits: 99, geo: { country: 'Invalid', latitude: 120, longitude: 0 } },
    { hits: 13, geo: { status: 'error', country: 'Unknown', latitude: null, longitude: null } },
    { hits: 11, geo: { status: 'private', country: 'Unknown' } },
    { hits: 17, geo: { status: 'ok', country: 'Unknown', latitude: '0', longitude: '0' } },
  ]);
  assert.equal(summary.mappedHits, 15);
  assert.equal(summary.mappedVisitors, 3);
  assert.equal(summary.countries, 2);
  assert.equal(summary.totalLocations, 3);
  assert.equal(summary.hotspots[0].label, 'Los Angeles, California, United States');
  assert.equal(summary.hotspots[0].hits, 7);
  assert.equal(summary.hotspots[0].latitude, 34.0522);
  assert.equal(summary.hotspots[0].longitude, -118.2437);
  assert.equal(summary.hotspots[1].latitude, 35.6762);
  assert.equal(summary.hotspots[2].latitude, 34.0499);
});

test('visitor location summary bounds large maps without overstating plotted locations', () => {
  const visitors = Array.from({ length: 520 }, (_, index) => ({
    hits: 1,
    geo: { status: 'ok', country: 'United States', city: 'Test', latitude: 30 + index / 10000, longitude: -100 },
  }));
  const summary = summarizeVisitorLocations(visitors);
  assert.equal(summary.mappedVisitors, 520);
  assert.equal(summary.totalLocations, 520);
  assert.equal(summary.hotspots.length, 500);
});

test('traffic summary separates trusted LAN and WAN source IPs without inventing native activity', () => {
  const summary = summarizeVisitorTraffic([
    { ip: '192.168.10.20', hits: 4 },
    { ip: '203.0.113.20', hits: 7 },
    { ip: 'unknown', hits: 2 },
    { ip: '172.27.0.1', hits: 90 },
  ], {
    isLocalIp: (ip) => ip.startsWith('192.168.') || ip.startsWith('172.'),
    isProxyOnly: (visitor) => visitor.ip === '172.27.0.1',
    updatedAt: '2026-10-25T10:00:00.000Z',
  });
  assert.deepEqual(summary, {
    lan: { visitors: 1, requests: 4 },
    wan: { visitors: 1, requests: 7 },
    unknown: { visitors: 1, requests: 2 },
    updatedAt: '2026-10-25T10:00:00.000Z',
  });
});
