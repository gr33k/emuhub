const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');
const accessSource = fs.readFileSync(path.join(root, 'src/pages/admin/AdminAccess.tsx'), 'utf8');
const chartSource = fs.readFileSync(path.join(root, 'src/pages/admin/AdminAccessCharts.tsx'), 'utf8');
const serverSource = fs.readFileSync(path.join(root, 'server/server.js'), 'utf8');

test('Access uses the compact activity-first operational layout', () => {
  assert.match(accessSource, /useState<AccessTab>\('overview'\)/);
  assert.match(accessSource, /\/api\/admin\/access\/overview/);
  assert.match(chartSource, /Most visited game pages/);
  assert.match(accessSource, /Top games/);
  assert.match(accessSource, /game\.title.* - \{game\.systemName\}/);
  assert.match(accessSource, /Top systems/);
  assert.doesNotMatch(accessSource, /Registered players/);
  assert.match(accessSource, /Achievement activity/);
  assert.match(accessSource, /variant="security"/);
  assert.match(chartSource, /Targeted paths/);
  assert.match(accessSource, /grid-cols-\[minmax\(200px,1\.2fr\)_120px_70px/);
  assert.match(accessSource, /Play activity, player access, visitors, and frontend protection\./);
  assert.match(accessSource, /Connection details/);
  assert.match(accessSource, /iOS native/);
  assert.match(accessSource, /LG webOS/);
  assert.doesNotMatch(`${accessSource}\n${chartSource}`, /Requested paths/);
  assert.doesNotMatch(`${accessSource}\n${chartSource}`, /Visitor pulse/);
  assert.doesNotMatch(accessSource, /LAN and reverse-proxy safety/);
  assert.doesNotMatch(accessSource, /Confirm your proxy forwards/);
  assert.doesNotMatch(accessSource, /IP geolocation is informational/);
});

test('Access decisions come from the backend classifier summary', () => {
  assert.match(accessSource, /threat\?: VisitorThreat/);
  assert.match(serverSource, /summarizeFrontendVisitorThreat/);
  assert.match(serverSource, /threat: summarizeFrontendVisitorThreat\(visitor/);
  assert.match(serverSource, /privateAddress: isPrivateOrLocalIp\(visitor\.ip\)/);
  assert.match(serverSource, /automaticBlockedIpCount/);
  assert.match(serverSource, /classification\.severity === 'high'[\s\S]{0,100}!isPrivateOrLocalIp/);
});

test('Access overview remains bounded and lazy while achievement provider work runs in the background', () => {
  assert.match(serverSource, /getAdminAccessOverviewSummary/);
  assert.match(serverSource, /summarizePlayTraffic\(normalizePlayAnalytics\(store\.play\), _searchIndexCache \|\| \[\], \{ slugify: slugifyRemoteGameId \}\)/);
  assert.match(serverSource, /void refreshFrontendSearchIndex\(\)\.catch/);
  assert.doesNotMatch(serverSource.match(/function getAdminAccessOverviewSummary\(\) \{[\s\S]*?\n\}/)?.[0] || '', /buildFrontendSearchIndex\(\)/);
  assert.match(serverSource, /ADMIN_ACCESS_MAX_ACHIEVEMENT_PROFILES = 50/);
  assert.match(serverSource, /mapWithConcurrency\(selected, 3/);
  assert.match(serverSource, /adminAccessAchievementRefreshPromise = refreshAdminAccessAchievements/);
  assert.match(accessSource, /if \(activeTab === 'overview'\)/);
  assert.match(accessSource, /overviewLoadedAtRef\.current > 30000/);
  assert.match(accessSource, /visitorsLoadedAtRef\.current > 30000/);
  assert.match(accessSource, /Game names are finishing in the background/);
});

test('Access reads the shared analytics file fresh and labels the client coverage honestly', () => {
  assert.match(serverSource, /function loadVisitorAnalytics\(\{ fresh = false \} = \{\}\)/);
  assert.match(serverSource, /function getVisitorAnalyticsSummary[\s\S]*?loadVisitorAnalytics\(\{ fresh: true \}\)/);
  assert.match(serverSource, /function getAdminAccessOverviewSummary[\s\S]*?loadVisitorAnalytics\(\{ fresh: true \}\)/);
  assert.match(serverSource, /traffic: summarizeVisitorTraffic\(store\.visitors/);
  assert.match(accessSource, /LAN and WAN access activity/);
  assert.match(accessSource, /Native clients/);
  assert.doesNotMatch(accessSource, /Not measured/);
  assert.match(serverSource, /summarizeNativeClients\(listRemoteDevices\(CONFIG_DIR\)\)/);
  assert.match(accessSource, /not confirmed plays or unique people/);
});

test('admin fresh read observes a frontend write without discarding an unflushed local update', () => {
  const source = serverSource.match(/function loadVisitorAnalytics\(\{ fresh = false \} = \{\}\) \{[\s\S]*?\n\}/)?.[0];
  assert.ok(source, 'visitor analytics loader must remain testable');
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'emuhub-access-'));
  const file = path.join(directory, 'visitors.json');
  const stored = (hits) => JSON.stringify({ totalHits: hits, visitors: {}, play: {}, updatedAt: '2026-10-25T10:00:00.000Z' });
  try {
    fs.writeFileSync(file, stored(1));
    const load = vm.runInNewContext(`
      let visitorAnalyticsCache = null;
      let visitorAnalyticsDirty = false;
      let visitorAnalyticsWritePromise = null;
      ${source}
      ({ load: loadVisitorAnalytics, markDirty: () => { visitorAnalyticsDirty = true; } })
    `, { fs, VISITOR_ANALYTICS_PATH: file, migrateLegacyPlayAnalytics: (play) => play });
    assert.equal(load.load().totalHits, 1);
    fs.writeFileSync(file, stored(2));
    assert.equal(load.load().totalHits, 1);
    assert.equal(load.load({ fresh: true }).totalHits, 2);
    load.markDirty();
    fs.writeFileSync(file, stored(3));
    assert.equal(load.load({ fresh: true }).totalHits, 2);
  } finally {
    fs.rmSync(directory, { recursive: true, force: true });
  }
});
