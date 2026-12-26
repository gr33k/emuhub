'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const root = path.resolve(__dirname, '..');
const serverSource = fs.readFileSync(path.join(root, 'server', 'server.js'), 'utf8');
const dashboardSource = fs.readFileSync(path.join(root, 'src', 'pages', 'admin', 'AdminDashboard.tsx'), 'utf8');
const configManagerSource = fs.readFileSync(path.join(root, 'src', 'pages', 'admin', 'ConfigManager.tsx'), 'utf8');
const adminLayoutSource = fs.readFileSync(path.join(root, 'src', 'components', 'AdminLayout.tsx'), 'utf8');
const appSource = fs.readFileSync(path.join(root, 'src', 'App.tsx'), 'utf8');
const mediaScraperSource = fs.readFileSync(path.join(root, 'src', 'pages', 'admin', 'MediaScraper.tsx'), 'utf8');
const mediaIndexSource = fs.readFileSync(path.join(root, 'server', 'media-storage-index.js'), 'utf8');
const retroAchievementsStatusCacheSource = fs.readFileSync(
  path.join(root, 'server', 'retroachievements-runtime-status-cache.js'),
  'utf8',
);

function sourceBetween(source, startMarker, endMarker) {
  const start = source.indexOf(startMarker);
  const end = source.indexOf(endMarker, start + startMarker.length);
  assert.notEqual(start, -1, `Missing source marker: ${startMarker}`);
  assert.notEqual(end, -1, `Missing source marker: ${endMarker}`);
  return source.slice(start, end);
}

test('media storage requests serve the background index without synchronous tree walks', () => {
  const route = sourceBetween(
    serverSource,
    "mgmt.get('/api/admin/media-storage'",
    '// Media list for a system',
  );
  assert.match(serverSource, /createMediaStorageIndex\(\{/);
  assert.match(route, /mediaStorageIndex\.getSnapshot\(\)/);
  assert.doesNotMatch(route, /readdirSync|statSync|getDirectorySizeRecursive/);
  assert.match(mediaIndexSource, /new Worker\(__filename/);
  assert.match(mediaIndexSource, /scan-media-inventory/);
});

test('dashboard mount leaves remote update checks user initiated', () => {
  const mountEffect = sourceBetween(
    dashboardSource,
    '// Show the last in-memory dashboard immediately',
    'const dismissConfigResults',
  );
  assert.doesNotMatch(mountEffect, /refreshUpdateAvailability\(\)/);
  assert.match(dashboardSource, /updateCheckState === 'idle'[\s\S]*'Check updates'/);
});

test('admin sections preload on intent and preserve the console while page chunks load', () => {
  assert.match(adminLayoutSource, /onPointerEnter=\{\(\) => preloadAdminPage\(item\.url\)\}/);
  assert.match(adminLayoutSource, /onFocus=\{\(\) => preloadAdminPage\(item\.url\)\}/);
  assert.match(appSource, /function AdminSectionLoadingFallback\(\)/);
  assert.match(appSource, /path="configs" element=\{adminSection\(<ConfigManager \/>\)\}/);
});

test('Configs cancels stale work and does not refetch the system list on each selection', () => {
  assert.match(configManagerSource, /const initialSystemParamRef = useRef/);
  assert.doesNotMatch(configManagerSource, /const selectedSystemParam =/);
  assert.match(configManagerSource, /loadAbortRef\.current\?\.abort\(\)/);
  assert.match(configManagerSource, /signal: controller\.signal/);
  assert.match(configManagerSource, /loadRequestRef\.current === requestId\) setLoading\(false\)/);
  assert.match(configManagerSource, /<ConfigPaneLoading label=/);
  assert.match(configManagerSource, /Could not load \{selectedLabel \|\| selectedSystem\} settings/);
  assert.doesNotMatch(configManagerSource, /Promise\.all\(\[\s*fetch\(`\$\{API_BASE\}\/api\/admin\/extra-cores/);
});

test('media scraper polling is bounded in the browser and on the server', () => {
  assert.match(serverSource, /MEDIA_SCRAPE_RESPONSE_RESULT_LIMIT = 250/);
  assert.match(serverSource, /gameResults: Array\.isArray\(job\.gameResults\)[\s\S]*slice\(-MEDIA_SCRAPE_RESPONSE_RESULT_LIMIT\)/);
  assert.match(serverSource, /res\.json\(mediaScrapeJobResponse\(job\)\)/);
  assert.match(mediaScraperSource, /pollInFlightRef/);
  assert.match(mediaScraperSource, /new AbortController\(\)/);
  assert.match(mediaScraperSource, /signal: controller\.signal/);
});

test('config summary metadata cache cannot replace the configured-system inventory', () => {
  const invalidation = sourceBetween(
    serverSource,
    'function invalidateConfigCache()',
    'function loadConfigSummaryDiskCache()',
  );
  const entryList = sourceBetween(
    serverSource,
    'function listConfigEntries()',
    'function getConfigSummary(entry)',
  );
  const summary = sourceBetween(
    serverSource,
    'function getConfigSummary(entry)',
    'async function getCoreStatusSnapshot',
  );
  assert.match(serverSource, /const CACHE_TTL = 60000/);
  assert.match(serverSource, /scheduleConfigSummaryDiskCachePersist\(\)/);
  assert.match(invalidation, /fs\.rmSync\(CONFIG_SUMMARY_CACHE_PATH, \{ force: true \}\)/);
  assert.match(entryList, /fs\.readdirSync\(root\)[\s\S]*definedSystemIds\.has\(id\)[\s\S]*isSystemMounted\(id\)/);
  assert.doesNotMatch(entryList, /_configSummaryCache|persistedEntries/);
  assert.match(summary, /if \(cached\?\.summary &&[\s\S]*\.\.\.cached\.summary[\s\S]*const stat = current \|\| fs\.statSync/);
  assert.doesNotMatch(summary, /persistConfigSummaryDiskCache\(\)/);
});

test('extra-core validity survives restarts and invalidates only with core changes', () => {
  const validity = sourceBetween(
    serverSource,
    '// --- Extra core validity cache',
    'function rebuildMainConfigFromRegisteredSystems()',
  );
  const configInvalidation = sourceBetween(
    serverSource,
    'function invalidateConfigCache()',
    'function loadConfigSummaryDiskCache()',
  );
  assert.match(validity, /EXTRA_CORE_VALIDITY_CACHE_PATH/);
  assert.match(validity, /loadExtraCoreValidityDiskCache\(\)[\s\S]*const cached = _extraCoreValidityCache\.get\(coreId\)/);
  assert.match(validity, /isShimmedCoreArchive\(dataFile, coreId\)[\s\S]*scheduleExtraCoreValidityDiskCachePersist\(\)/);
  assert.match(validity, /function invalidateExtraCoreValidityCache\(coreId\)/);
  assert.doesNotMatch(configInvalidation, /_extraCoreValidityCache\.clear\(\)/);
});

test('dashboard core status persists across management restarts', () => {
  const coreCache = sourceBetween(
    serverSource,
    'const CORE_STATUS_CACHE_PATH',
    'function invalidateConfigCache()',
  );
  const dashboard = sourceBetween(
    serverSource,
    "mgmt.get('/api/admin/dashboard-bootstrap'",
    '/**\n * GET /api/admin/initial-setup-stream',
  );
  const configInvalidation = sourceBetween(
    serverSource,
    'function invalidateConfigCache()',
    'function loadConfigSummaryDiskCache()',
  );
  assert.match(coreCache, /loadCoreStatusDiskCache/);
  assert.match(coreCache, /persistCoreStatusDiskCache/);
  assert.match(coreCache, /function invalidateCoreStatusCache\(\)/);
  assert.match(dashboard, /loadCoreStatusDiskCache\(\)[\s\S]*if \(_coreStatusCache\)[\s\S]*coreStatus = _coreStatusCache/);
  assert.match(dashboard, /scheduleCoreStatusDiskCachePersist\(\)/);
  assert.doesNotMatch(configInvalidation, /_coreStatusCache = null/);
  assert.match(serverSource, /downloadEmulatorJsRuntime[\s\S]*invalidateCoreStatusCache\(\)/);
});

test('admin settings moves RetroAchievements archive validation off the request thread', () => {
  const route = sourceBetween(
    serverSource,
    "mgmt.get('/api/admin/settings'",
    'function writePrivateJsonAtomic',
  );
  const sanitizer = sourceBetween(
    serverSource,
    'function sanitizeSettingsForClient',
    'function sanitizeFrontendSettingsForClient',
  );
  assert.match(route, /async \(req, res\)/);
  assert.match(route, /await getRetroAchievementsRuntimeStatus\(\)/);
  assert.doesNotMatch(sanitizer, /isAnyRetroAchievementsCanaryRuntimeReady\(\)|getRetroAchievementsRuntimeLanes\(\)|getRetroAchievementsSupportMatrix\(\)/);
  assert.match(retroAchievementsStatusCacheSource, /new Worker\(__filename/);
  assert.match(retroAchievementsStatusCacheSource, /activeRefresh/);
  assert.match(serverSource, /retroachievements-runtime-status-v3\.json/);
  assert.match(serverSource, /invalidateCoreStatusCache\(\)[\s\S]*invalidateRetroAchievementsRuntimeStatusCache\(\)/);
});

test('visitor analytics persistence never performs NAS writes on the request path', () => {
  const persistence = sourceBetween(
    serverSource,
    'function loadVisitorAnalytics(',
    'function loadBlockedVisitorIps',
  );
  assert.match(persistence, /visitorAnalyticsCache/);
  assert.match(persistence, /scheduleVisitorAnalyticsFlush\(\)/);
  assert.match(persistence, /fs\.promises\.writeFile/);
  assert.doesNotMatch(persistence, /writeFileSync|renameSync|mkdirSync/);
});

test('library media status uses directory indexes instead of per-game stat calls', () => {
  const route = sourceBetween(
    serverSource,
    "mgmt.get('/api/admin/media-list/:system'",
    "mgmt.post('/api/admin/library/favorites'",
  );
  assert.match(route, /const artIndex = await getArtIndex\(sysId\)/);
  assert.match(serverSource, /for \(const folder of \['logos', 'backgrounds', 'corners', 'videos', 'bezels'\]\)/);
  assert.match(route, /mediaStorageIndex\.getSnapshot\(\)/);
  assert.doesNotMatch(route, /existsSync\(path\.join\(DATA_DIR, sysId/);
  assert.doesNotMatch(route, /statSync/);
});

test('BIOS hashing streams files and persists reusable checksums', () => {
  const route = sourceBetween(
    serverSource,
    "mgmt.get('/api/admin/bios-status'",
    '// Clear all hidden games for a system',
  );
  assert.match(serverSource, /function computeFileMd5Async\(filePath\)/);
  assert.match(serverSource, /const BIOS_MD5_CACHE_PATH/);
  assert.match(route, /await computeFileMd5Async\(biosPath\)/);
  assert.doesNotMatch(route, /readFileSync\(biosPath\)/);
});

test('management boot skips shared frontend maintenance', () => {
  assert.match(serverSource, /const RUN_FRONTEND_BOOT_MAINTENANCE = SERVER_MODE === 'all' \|\| SERVER_MODE === 'frontend'/);
  assert.match(serverSource, /const LOG_SHARED_BOOT_INFO = RUN_FRONTEND_BOOT_MAINTENANCE/);
  const bootMaintenance = sourceBetween(
    serverSource,
    '// The frontend process exclusively owns shared startup maintenance.',
    '// Global error handler',
  );
  assert.match(
    bootMaintenance,
    /if \(RUN_FRONTEND_BOOT_MAINTENANCE\) \{[\s\S]*purgeRemovedSystemArtifacts\(\)[\s\S]*restoreBundledThemeDefaults\(\)[\s\S]*repairEmulatorJsRuntime[\s\S]*sanitizeCompressionHelpers[\s\S]*computeRuntimeRevision\(\)/,
  );
});

test('curated-list stats ignore stale hidden-game entries', () => {
  const route = sourceBetween(
    serverSource,
    "mgmt.get('/api/admin/curated-list/:system'",
    '// Apply a curated list',
  );
  assert.match(route, /configuredGameNames = new Set/);
  assert.match(route, /filter\(\(gameName\) => configuredGameNames\.has\(gameName\)\)\.length/);
  assert.match(route, /hidden: activeHiddenCount/);
  assert.match(route, /visible: totalGames - activeHiddenCount/);
});
