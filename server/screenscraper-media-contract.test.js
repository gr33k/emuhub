const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');
const serverSource = fs.readFileSync(path.join(root, 'server', 'server.js'), 'utf8');
const platformIconSource = fs.readFileSync(path.join(root, 'src', 'config', 'platformIcons.ts'), 'utf8');

test('platform videos use ScreenScraper video media endpoint', () => {
  const helperStart = serverSource.indexOf('function buildAuthenticatedScreenScraperSystemMediaUrl');
  const helperEnd = serverSource.indexOf('\nfunction resolvePlatformMediaDownloadUrl', helperStart);
  const helper = serverSource.slice(helperStart, helperEnd);

  assert.match(helper, /mediaVideoSysteme\.php/);
  assert.match(helper, /mediaSysteme\.php/);
  assert.match(helper, /\^video/);
  assert.match(serverSource, /\/api2\\\/mediaVideoSysteme\\\.php\$\/i/);
  assert.match(serverSource, /parsedUrl\.searchParams\.get\('media'\)/);
  assert.match(serverSource, /downloadPlatformAssetFromCandidates/);
  assert.match(serverSource, /\[publicSystemVideoUrl, downloadUrl, selectedMedia\.url\]/);
  assert.match(serverSource, /buildScreenScraperSystemMediaHeaders\(ssId\)/);
  assert.match(serverSource, /maxRetries:\s*3,\s*retryValidationErrors:\s*true/);
  assert.match(serverSource, /onCandidateError/);
  assert.match(serverSource, /redactSsUrl\(candidate\)/);
  assert.match(serverSource, /isVideo \? \[mp4Idx\] : \[pngIdx, jpegIdx, webpIdx\]/);
});

test('public system video fallback supplies the ScreenScraper system referer', () => {
  const helperStart = serverSource.indexOf('function buildPublicScreenScraperSystemVideoUrl');
  const helperEnd = serverSource.indexOf('\nfunction resolvePlatformMediaDownloadUrl', helperStart);
  const context = { encodeURIComponent };
  vm.runInNewContext(
    `${serverSource.slice(helperStart, helperEnd)}\n`
      + 'this.buildPublicScreenScraperSystemVideoUrl = buildPublicScreenScraperSystemVideoUrl;\n'
      + 'this.buildScreenScraperSystemMediaHeaders = buildScreenScraperSystemMediaHeaders;',
    context,
  );

  assert.equal(
    context.buildPublicScreenScraperSystemVideoUrl(58),
    'https://www.screenscraper.fr/medias/58/wheels/video.mp4',
  );
  assert.deepEqual(
    { ...context.buildScreenScraperSystemMediaHeaders(58) },
    { Referer: 'https://www.screenscraper.fr/systemeinfos.php?plateforme=58' },
  );
});

test('platform theme scrape covers Dreamcast and every critical asset lane', () => {
  const scrapeStart = serverSource.indexOf('async function runPlatformScrapeJob');
  const scrapeEnd = serverSource.indexOf('\nfunction normalizeScreenScraperSearchKey', scrapeStart);
  const scrapeSource = serverSource.slice(scrapeStart, scrapeEnd);

  assert.match(serverSource, /dreamcast:\s*23/);
  assert.match(scrapeSource, /assetKind:\s*'logo'[\s\S]*mediaTypes:\s*\['wheel-hd', 'wheel'\]/);
  assert.match(scrapeSource, /assetKind:\s*'corner'[\s\S]*\['photo', 'illustration'\]/);
  assert.match(scrapeSource, /assetKind:\s*'video'[\s\S]*\['video', 'video-normalized'\]/);
  assert.match(scrapeSource, /assetKind:\s*'background'[\s\S]*\['fanart', 'background', 'screenshot'\]/);
  assert.match(scrapeSource, /path\.join\(DATA_DIR, 'main', 'corners', cornerFile\)/);
  assert.match(scrapeSource, /path\.join\(DATA_DIR, sysId, 'corners', 'default\.png'\)/);
});

test('the single Neo Geo system uses the populated platform art catalog', () => {
  const helperStart = serverSource.indexOf('function getPlatformSsSystemIds');
  const helperEnd = serverSource.indexOf('\nmgmt.get(', helperStart);
  assert.ok(helperStart >= 0 && helperEnd > helperStart);
  assert.ok(/neogeoaes:\s*142/.test(serverSource));
  assert.doesNotMatch(serverSource, /\bneogeo:\s*142/);
  assert.ok(/const mergedSsIds = getPlatformSsSystemIds\(\)/.test(serverSource));

  const context = { loadCustomSsMap: () => ({}) };
  vm.runInNewContext(
    `const SS_SYSTEM_IDS = { neogeoaes: 142 };\n`
      + `${serverSource.slice(helperStart, helperEnd)}\n`
      + 'this.getPlatformSsSystemIds = getPlatformSsSystemIds;',
    context,
  );
  assert.equal(context.getPlatformSsSystemIds().neogeoaes, 142);
  context.loadCustomSsMap = () => ({ neogeo: 68 });
  assert.equal(context.getPlatformSsSystemIds().neogeo, undefined);
});

test('platform API calls use account pacing without fixed sleeps', () => {
  const scrapeStart = serverSource.indexOf('async function runPlatformScrapeJob');
  const scrapeEnd = serverSource.indexOf('\nfunction normalizeScreenScraperSearchKey', scrapeStart);
  const scrapeSource = serverSource.slice(scrapeStart, scrapeEnd);

  assert.match(scrapeSource, /getScreenScraperAccountLimits\(ssCreds\)/);
  assert.match(scrapeSource, /createScreenScraperRequestScheduler\(job, accountLimits\)/);
  assert.match(scrapeSource, /apiRequest\('systemesListe\.php'/);
  assert.match(scrapeSource, /apiRequest\('systemeInfos\.php'/);
  assert.match(scrapeSource, /apiRequest\('jeuInfos\.php'/);
  assert.doesNotMatch(scrapeSource, /setTimeout/);
});

test('clone API video links are converted to the canonical authenticated endpoint', () => {
  const helperStart = serverSource.indexOf('function normalizeScreenScraperRegion');
  const helperEnd = serverSource.indexOf('\nconst scrapeJobs', helperStart);
  const context = { URL };
  vm.runInNewContext(
    `${serverSource.slice(helperStart, helperEnd)}\nthis.resolvePlatformMediaDownloadUrl = resolvePlatformMediaDownloadUrl;`,
    context,
  );

  const result = context.resolvePlatformMediaDownloadUrl({
    selectedMedia: {
      normalizedType: 'video',
      url: 'https://neoclone.screenscraper.fr/api2/mediaVideoSysteme.php?systemeid=58&media=video',
    },
    assetKind: 'video',
    ssId: 58,
    ssCreds: {
      devId: 'dev-id',
      devPass: 'dev-pass',
      softname: 'EmuHub',
      user: 'user',
      pass: 'pass',
    },
    allowSystemMediaAuthFallback: true,
  });
  const resolved = new URL(result);

  assert.equal(resolved.hostname, 'api.screenscraper.fr');
  assert.equal(resolved.pathname, '/api2/mediaVideoSysteme.php');
  assert.equal(resolved.searchParams.get('systemeid'), '58');
  assert.equal(resolved.searchParams.get('media'), 'video');
  assert.equal(resolved.searchParams.get('softname'), 'EmuHub');
});

test('large optical images skip full-file hashing but still send size and basename', () => {
  assert.match(serverSource, /MEDIA_SCRAPE_HASH_LIMIT_BYTES = 64 \* 1024 \* 1024/);
  assert.match(serverSource, /size > MEDIA_SCRAPE_HASH_LIMIT_BYTES/);
  assert.match(serverSource, /romnom: path\.basename\(romFile\)/);
  assert.match(serverSource, /extraParams\.romtaille = romIdentity\.size/);
});

test('game scrape retries bounded title variants and merges successful media into current config', () => {
  assert.match(serverSource, /return flattenScreenScraperMedia\(gameData\?\.medias \|\| gameData\?\.media \|\| \{\}\)/);
  assert.match(serverSource, /title: prettifyRemoteGameTitle\(game\.title, name\)/);
  assert.match(serverSource, /exactMatch\?\.score >= 180/);
  assert.match(serverSource, /looksLikeDottedFilename = \/\(\?:\[a-z0-9\]\{1,\}\\\.\)\{2,\}\[a-z0-9\]\{1,\}\//);
  assert.match(serverSource, /existingGame\.title = existingPrettyTitle/);
  assert.match(serverSource, /queryWords\.slice\(0, Math\.min\(4, queryWords\.length - 2\)\)/);
  assert.match(serverSource, /\(\?:ps2\|playstation\\s\*2\)\\b\\s\*\$/i);
  assert.match(serverSource, /const batchResults = await Promise\.all\(batch\.map/);
  assert.match(serverSource, /persistMediaScrapeResults\(sysId, batchResults\)/);
  assert.match(serverSource, /resolveConfiguredGameKeyFromItems\(latestConfig\.items, result\.game\)/);
  assert.match(serverSource, /writeFileAtomic\(configPath, JSON\.stringify\(latestConfig, null, 2\)\)/);
});

test('title fallback searches punctuation and article variants for subtitle games', () => {
  const helperStart = serverSource.indexOf('function normalizeScreenScraperSearchKey');
  const helperEnd = serverSource.indexOf('\nfunction scoreScreenScraperGameMatch', helperStart);
  const context = {
    normalizeGameTitle: (value) => String(value || '').trim(),
  };
  vm.runInNewContext(
    `${serverSource.slice(helperStart, helperEnd)}\nthis.buildScreenScraperSearchVariants = buildScreenScraperSearchVariants;`,
    context,
  );

  const variants = [...context.buildScreenScraperSearchVariants('Tak 2 - The Staff of Dreams')];
  assert.ok(variants.includes('Tak 2: The Staff of Dreams'));
  assert.ok(variants.includes('Tak 2 The Staff of Dreams'));
  assert.ok(variants.includes('Tak 2 Staff of Dreams'));
});

test('remote game summaries recover valid media from stale false catalog flags', () => {
  assert.match(serverSource, /function hasValidatedRemoteGameAsset/);
  assert.match(serverSource, /if \(declaredValue !== false\) return true/);
  assert.match(serverSource, /isValidAssetFile\(filePath, path\.extname\(filename\)\.toLowerCase\(\)\)/);
  assert.match(serverSource, /const hasVideo = hasValidatedRemoteGameAsset/);
  assert.match(serverSource, /hasVideo \? buildRemoteAssetUrl/);
});

test('manual scrape resolves the configured key and uses the same atomic persistence path', () => {
  assert.match(serverSource, /const resolvedGameName = resolveConfiguredGameKeyFromItems/);
  assert.match(serverSource, /persistMediaScrapeResults\(systemId, \[\{/);
  assert.match(serverSource, /game: resolvedGameName/);
});

test('PlayStation 2 has the official bundled 32x32 ScreenScraper icon', () => {
  const icon = fs.readFileSync(path.join(root, 'public', 'default-theme', 'icons', 'ps2.png'));
  assert.match(platformIconSource, /'pokemini', 'ps2', 'ps3', 'psp'/);
  assert.equal(icon.subarray(1, 4).toString('ascii'), 'PNG');
  assert.equal(icon.readUInt32BE(16), 32);
  assert.equal(icon.readUInt32BE(20), 32);
  assert.equal(
    require('node:crypto').createHash('sha256').update(icon).digest('hex'),
    'ad46e6b63031b69c9b83d3fec44845a5ff20114120093fef73a58a16b1351e81',
  );
});

test('PlayStation 3 has the official ScreenScraper mark on a 32x32 transparent canvas', () => {
  const icon = fs.readFileSync(path.join(root, 'public', 'default-theme', 'icons', 'ps3.png'));
  assert.match(platformIconSource, /'pokemini', 'ps2', 'ps3', 'psp'/);
  assert.equal(icon.subarray(1, 4).toString('ascii'), 'PNG');
  assert.equal(icon.readUInt32BE(16), 32);
  assert.equal(icon.readUInt32BE(20), 32);
  assert.equal(
    require('node:crypto').createHash('sha256').update(icon).digest('hex'),
    'e2611c73681302a9bd348d7c8715d26f93ecb421ef18f1a5f8ca71e029d87acc',
  );
});

test('Xbox has the bundled 32x32 ScreenScraper platform icon', () => {
  const icon = fs.readFileSync(path.join(root, 'public', 'default-theme', 'icons', 'xbox.png'));
  assert.match(platformIconSource, /'xbox'/);
  assert.ok(/xbox:\s*32/.test(serverSource));
  assert.equal(icon.subarray(1, 4).toString('ascii'), 'PNG');
  assert.equal(icon.readUInt32BE(16), 32);
  assert.equal(icon.readUInt32BE(20), 32);
  assert.equal(
    require('node:crypto').createHash('sha256').update(icon).digest('hex'),
    'f5cae82aa4ed6e3fb0c5b47059eb71254660842ac0f88457f709c592c7011222',
  );
});

test('only the AES-backed Neo Geo icon is registered', () => {
  assert.doesNotMatch(platformIconSource, /'neogeo'/);
  assert.match(platformIconSource, /'neogeoaes'/);
  const icon = fs.readFileSync(path.join(root, 'public', 'default-theme', 'icons', 'neogeoaes.png'));
  assert.equal(icon.subarray(1, 4).toString('ascii'), 'PNG');
  assert.equal(icon.readUInt32BE(16), 32);
  assert.equal(icon.readUInt32BE(20), 32);
});
