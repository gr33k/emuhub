const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const assert = require('node:assert/strict');

const source = fs.readFileSync(path.join(__dirname, 'server.js'), 'utf8');
const playerSource = fs.readFileSync(path.join(__dirname, '../public/emulator-player.html'), 'utf8');
const modernZipWorkerSource = fs.readFileSync(path.join(__dirname, 'vendor/emulatorjs/extractzip-modern.js'), 'utf8');

test('Saturn canvas is centered and aspect-correct without cropping', () => {
  assert.match(playerSource, /body\[data-emuhub-system="segaSaturn"\] #emulator-container \.ejs_canvas_parent/);
  assert.match(playerSource, /width: min\(calc\(100vw - 16px\), calc\(133\.333vh - 21\.333px\)\) !important;/);
  assert.match(playerSource, /height: min\(calc\(100vh - 16px\), calc\(75vw - 12px\)\) !important;/);
  assert.match(playerSource, /aspect-ratio: 4 \/ 3 !important;/);
});

test('Saturn server configs default to the stable nonthreaded lane', () => {
  const helperStart = source.indexOf('function shouldDefaultThreadsForSystem');
  const helperEnd = source.indexOf('function applyThreadedCoreDefaultToExistingConfigs', helperStart);
  assert.notEqual(helperStart, -1);
  assert.notEqual(helperEnd, -1);
  const helper = source.slice(helperStart, helperEnd);

  assert.match(helper, /systemId === 'dreamcast' \|\| systemId === 'segaSaturn'/);
});

test('extra-core delivery keeps proxy caching disabled while allowing browser revalidation', () => {
  const routeStart = source.indexOf('async function serveExtraCoreDataFile');
  const routeEnd = source.indexOf('function serveDreamcastCoreOverrideDataFile', routeStart);
  assert.notEqual(routeStart, -1);
  assert.notEqual(routeEnd, -1);
  const route = source.slice(routeStart, routeEnd);

  assert.match(route, /Cache-Control', 'private, no-cache, must-revalidate'/);
  assert.match(route, /Surrogate-Control', 'no-store'/);
  assert.ok(
    route.includes('res.setHeader(\'ETag\', `"shimv${shimVersion}-${responseMetadata.hash}"`)'),
    'ETag includes shim compatibility and the cached content hash',
  );
  assert.match(route, /if \(req\.fresh\) return res\.status\(304\)\.end\(\)/);
  assert.match(route, /return res\.sendFile\(basePath\)/);
  assert.doesNotMatch(route, /res\.send\(fileBuffer\)/);
});

test('extra-core response metadata is reused until file size or mtime changes', () => {
  const helperStart = source.indexOf('function getExtraCoreResponseMetadata');
  const helperEnd = source.indexOf('async function serveExtraCoreDataFile', helperStart);
  assert.notEqual(helperStart, -1);
  assert.notEqual(helperEnd, -1);
  const helper = source.slice(helperStart, helperEnd);

  assert.match(helper, /const signature = `\$\{stat\.size\}:\$\{stat\.mtimeMs\}`/);
  assert.match(helper, /if \(cached\?\.signature === signature\) return cached/);
  assert.match(helper, /crypto\.createHash\('md5'\)\.update\(fs\.readFileSync\(filePath\)\)/);
  assert.match(helper, /extraCoreResponseMetadataCache\.size > 256/);
});

test('large dedicated core overrides use the same private revalidation policy', () => {
  for (const handler of [
    'serveDreamcastCoreOverrideDataFile',
    'serveDolphinCoreOverrideDataFile',
    'serve3doOverrideCoreDataFile',
  ]) {
    const start = source.indexOf(`function ${handler}`);
    const end = source.indexOf('\n}', start);
    assert.notEqual(start, -1, `${handler} is present`);
    const block = source.slice(start, end + 2);
    assert.match(
      block,
      /sendEmulatorJsRuntimeAssetDirect\(res, overridePath, \{ allowPrivateRevalidation: true \}\)/,
      `${handler} opts into browser revalidation`,
    );
  }
});

test('runtime repair is signature-gated and serialized across asset requests', () => {
  const helperStart = source.indexOf('function getEmulatorJsRuntimeFileSignature');
  const ensureStart = source.indexOf('async function ensureEmulatorJsRuntimeAvailable');
  const ensureEnd = source.indexOf('async function streamDownloadResponseToFile', ensureStart);
  assert.notEqual(helperStart, -1);
  assert.notEqual(ensureStart, -1);
  assert.notEqual(ensureEnd, -1);
  const helper = source.slice(helperStart, ensureStart);
  const ensure = source.slice(ensureStart, ensureEnd);

  assert.match(helper, /stat\.size/);
  assert.match(helper, /stat\.mtimeMs/);
  assert.match(ensure, /currentSignature === emulatorJsRuntimeValidatedSignature/);
  assert.match(ensure, /if \(emulatorJsRuntimeEnsurePromise\)/);
  assert.match(ensure, /await emulatorJsRuntimeEnsurePromise/);
  assert.match(ensure, /emulatorJsRuntimeValidatedSignature = getEmulatorJsRuntimeFileSignature\(\)/);
  assert.match(ensure, /finally \{\s*emulatorJsRuntimeEnsurePromise = null/);
});

test('boot repair seeds the runtime signature before launch assets are requested', () => {
  const bootStart = source.indexOf('// Keep local EmulatorJS runtime patches sticky');
  assert.notEqual(bootStart, -1);
  const boot = source.slice(bootStart);
  assert.match(
    boot,
    /if \(hasCompleteEmulatorJsRuntime\(\)\) \{\s*emulatorJsRuntimeValidatedSignature = getEmulatorJsRuntimeFileSignature\(\)/,
  );
});

test('critical EmulatorJS runtime assets revalidate privately instead of retransferring every launch', () => {
  const frontendStaticStart = source.indexOf("app.use('/emulatorjs', express.static");
  const managementStaticStart = source.indexOf("mgmt.use('/emulatorjs', express.static");
  assert.notEqual(frontendStaticStart, -1);
  assert.notEqual(managementStaticStart, -1);
  const staticRoutes = source.slice(frontendStaticStart, managementStaticStart);
  const criticalBlocks = [...staticRoutes.matchAll(
    /if \(isCriticalRuntimeAsset\) \{([\s\S]*?)\n    \}/g,
  )];
  assert.equal(criticalBlocks.length, 2, 'frontend and 3DO runtime routes both define critical-asset policy');
  for (const [, block] of criticalBlocks) {
    assert.match(block, /Cache-Control', 'private, no-cache, must-revalidate'/);
    assert.match(block, /Surrogate-Control', 'no-store'/);
    assert.match(block, /Vary', 'Accept-Encoding'/);
    assert.doesNotMatch(block, /Cache-Control'.*no-store/);
  }

  const managementRoutes = source.slice(managementStaticStart);
  const managementCriticalBlocks = [...managementRoutes.matchAll(
    /if \(isCriticalRuntimeAsset\) \{([\s\S]*?)\n    \}/g,
  )];
  assert.equal(managementCriticalBlocks.length, 2, 'management and 3DO runtime routes mirror the policy');
  for (const [, block] of managementCriticalBlocks) {
    assert.match(block, /Cache-Control', 'private, no-cache, must-revalidate'/);
    assert.match(block, /Surrogate-Control', 'no-store'/);
    assert.doesNotMatch(block, /Cache-Control'.*no-store/);
  }
});

test('BIOS bundles are cached on disk and invalidated by actual source file changes', () => {
  const helperStart = source.indexOf("const BIOS_BUNDLE_CACHE_VERSION = 'bios-bundle-v2-system-entry-policy'");
  const routeStart = source.indexOf("server.get('/api/bios-bundle/:system'", helperStart);
  const routeEnd = source.indexOf("server.get('/api/bios-bundle-flat/:system'", routeStart);
  assert.notEqual(helperStart, -1);
  assert.notEqual(routeStart, -1);
  assert.notEqual(routeEnd, -1);
  const helpers = source.slice(helperStart, routeStart);
  const route = source.slice(routeStart, routeEnd);

  assert.match(helpers, /path\.join\(DATA_DIR, '\.cache', 'bios-bundles'\)/);
  assert.match(helpers, /stat\.size/);
  assert.match(helpers, /Math\.floor\(stat\.mtimeMs\)/);
  assert.match(helpers, /metadata\.sourceSignature !== sourceSignature/);
  assert.match(helpers, /writeFileAtomic\(bundlePath, zipBuffer\)/);
  assert.match(helpers, /Cache-Control': 'private, no-cache, must-revalidate'/);
  assert.match(helpers, /if \(req\.fresh\) return res\.status\(304\)\.end\(\)/);
  assert.match(helpers, /return res\.sendFile\(bundlePath\)/);
  assert.match(route, /getCachedBiosBundle\(systemId, sourceSignature\)/);
  assert.match(route, /writeCachedBiosBundle\(systemId, zipBuffer\)/);
  assert.doesNotMatch(route, /res\.send\(zipBuffer\)/);
});

test('Saturn keeps the Yabause BIOS while exposing official Beetle Saturn region BIOS files', () => {
  const registryStart = source.indexOf('const BIOS_REGISTRY = {');
  const registryEnd = source.indexOf('const BIOS_DIR_ALIASES', registryStart);
  assert.notEqual(registryStart, -1);
  assert.notEqual(registryEnd, -1);
  const registry = source.slice(registryStart, registryEnd);

  assert.match(registry, /saturn_bios\.bin[\s\S]{0,180}af5828fdff51384f99b3c4926be27762[\s\S]{0,80}required: true/);
  assert.match(registry, /mpr-17933\.bin[\s\S]{0,180}3240872c70984b6cbfda1586cab68dbe[\s\S]{0,80}required: false/);
  assert.match(registry, /sega_101\.bin[\s\S]{0,180}85ec9ca47d8f6807718151cbcca8b964[\s\S]{0,80}required: false/);
});

test('Saturn BIOS bundles keep all three BIOS files without redundant path aliases', () => {
  const helperStart = source.indexOf('function getBiosBundleEntryNames');
  const helperEnd = source.indexOf('function resolveBiosEntryRequest', helperStart);
  const routeStart = source.indexOf("server.get('/api/bios-bundle/:system'");
  const routeEnd = source.indexOf("server.get('/api/bios-bundle-flat/:system'", routeStart);
  assert.notEqual(helperStart, -1);
  assert.notEqual(helperEnd, -1);
  assert.notEqual(routeStart, -1);
  assert.notEqual(routeEnd, -1);
  const helper = source.slice(helperStart, helperEnd);
  const route = source.slice(routeStart, routeEnd);

  assert.match(helper, /systemId === 'segaSaturn'\) return \[filename\]/);
  assert.match(helper, /return getSystemBiosEntryNames\(systemId, filename\)/);
  assert.match(route, /getBiosBundleEntryNames\(systemId, bios\.filename\)/);
});

test('stored ZIP runtime repair exposes large files as zero-copy views', () => {
  const helperStart = source.indexOf('function patchEmulatorJsStoredZipFastPathSource');
  const helperEnd = source.indexOf('function patchEmulatorJsQuake2StoredZipLaunchPathSource', helperStart);
  assert.notEqual(helperStart, -1);
  assert.notEqual(helperEnd, -1);
  const helper = source.slice(helperStart, helperEnd);

  assert.match(helper, /const fileData = data\.subarray\(fileDataStart, fileDataEnd\)/);
  assert.match(helper, /const k=t\.subarray\(f,y\)/);
  assert.match(helper, /legacyDecompressAnchor/);
  assert.match(helper, /if \(next === content\) next = content\.replace\(legacyDecompressAnchor, decompressReplacement\)/);
  assert.ok(helper.includes("'                const fileData = data.slice(fileDataStart, fileDataEnd);',\n      '                const fileData = data.subarray(fileDataStart, fileDataEnd);'"));
  assert.ok(helper.includes("migrated.replace('const k=t.slice(f,y);', 'const k=t.subarray(f,y);')"));
});

test('Saturn ZIP launches use an isolated native streaming worker with legacy fallback', () => {
  const helperStart = source.indexOf('function patchEmulatorJsSaturnModernZipWorkerSource');
  const helperEnd = source.indexOf('function patchEmulatorJsStoredZipFastPathSource', helperStart);
  assert.notEqual(helperStart, -1);
  assert.notEqual(helperEnd, -1);
  const helper = source.slice(helperStart, helperEnd);

  assert.match(helper, /typeof DecompressionStream === \"function\"/);
  assert.match(helper, /\[\"segasaturn\", \"yabause\", \"mednafen_saturn\", \"mednafen_saturn-ra-casual\"\]/);
  assert.match(helper, /extractzip-modern\.js\?v=emuhub-saturn-zip-v1/);
  assert.match(helper, /Archive extraction failed/);
  assert.match(source, /installEmuHubCompressionHelpers/);

  assert.match(modernZipWorkerSource, /new DecompressionStream\('deflate-raw'\)/);
  assert.match(modernZipWorkerSource, /postMessage\(\{ t: 4, current, total \}\)/);
  assert.match(modernZipWorkerSource, /\[output\.buffer\]/);
  assert.match(modernZipWorkerSource, /runLegacyWorker\(event\)/);
});

test('RetroAchievements core handoff re-resolves the Saturn media lane', () => {
  const laneStart = playerSource.indexOf('segaSaturn: Object.freeze({', playerSource.indexOf('const SYSTEM_LAUNCH_LANES'));
  const laneEnd = playerSource.indexOf('msx: Object.freeze({', laneStart);
  const handoffStart = playerSource.indexOf('if (launchLane.launchCore !== launchCore)');
  const fireTvStart = playerSource.indexOf('if (\n            enhancedFireTvPerformance', handoffStart);
  assert.notEqual(laneStart, -1);
  assert.notEqual(laneEnd, -1);
  assert.notEqual(handoffStart, -1);
  assert.notEqual(fireTvStart, -1);
  const lane = playerSource.slice(laneStart, laneEnd);
  const handoff = playerSource.slice(handoffStart, fireTvStart);

  assert.doesNotMatch(lane, /achievementCompanion/);
  assert.match(lane, /skipOpticalLaunchAdapter: true/);
  assert.match(lane, /saturnRawArchive: true/);
  assert.match(playerSource, /'segaSaturn\/mednafen_saturn-ra-casual'/);
  assert.match(handoff, /launchLane = resolveSystemLaunchLane\(systemId/);
  assert.match(handoff, /launchCore,/);
  assert.match(handoff, /preferredCore,/);
  assert.match(handoff, /romExt,/);
  assert.match(handoff, /sourceFile,/);
  assert.match(handoff, /Re-resolved launch lane after core handoff/);
});

test('Beetle Saturn uses cue-first ZIP delivery with its BIOS at the core-visible root', () => {
  const adapterStart = playerSource.indexOf('segaSaturn: {', playerSource.indexOf('const LAUNCH_ADAPTERS'));
  const adapterEnd = playerSource.indexOf('pcecd: {', adapterStart);
  assert.notEqual(adapterStart, -1);
  assert.notEqual(adapterEnd, -1);
  const adapter = playerSource.slice(adapterStart, adapterEnd);

  assert.match(adapter, /mountPath: launchCore === 'mednafen_saturn-ra-casual' \? '\/' : undefined/);
  assert.match(adapter, /encodeURIComponent\(titleKey\)\}\.zip/);
});

test('runtime optical selection explicitly boots Beetle Saturn from the cue descriptor', () => {
  const helperStart = source.indexOf('function minifiedOpticalCueFirstBlock');
  const helperEnd = source.indexOf('function minifiedSegaCdCueFirstBlock', helperStart);
  const sourcePatchStart = source.indexOf('function patchEmulatorJsOpticalCueFirstLaunchPathSource');
  const sourcePatchEnd = source.indexOf('function patchEmulatorJsOpticalCueFirstLaunchPathMinified', sourcePatchStart);
  const minifiedPatchStart = sourcePatchEnd;
  const minifiedPatchEnd = source.indexOf('function finalizeOpticalCueFirstLaunchSelection', minifiedPatchStart);
  assert.notEqual(helperStart, -1);
  assert.notEqual(helperEnd, -1);
  assert.notEqual(sourcePatchStart, -1);
  assert.notEqual(sourcePatchEnd, -1);
  assert.notEqual(minifiedPatchEnd, -1);
  const helper = source.slice(helperStart, helperEnd);
  const sourcePatch = source.slice(sourcePatchStart, sourcePatchEnd);
  const minifiedPatch = source.slice(minifiedPatchStart, minifiedPatchEnd);

  assert.match(helper, /\["mednafen_saturn","mednafen_saturn-ra-casual"\]\.includes\(__ehCore\).*?"segasaturn"===__ehSystem/);
  assert.match(sourcePatch, /\["mednafen_saturn", "mednafen_saturn-ra-casual"\]\.includes\(opticalCueCore\).*?opticalCueSystem === "segasaturn"/);
  assert.match(sourcePatch, /this\.fileName = supportedFile;/);
  assert.match(minifiedPatch, /const saturnCueCondition/);
  assert.match(minifiedPatch, /const defaultSelectionWithoutGdi/);
});

test('runtime repair removes stale Saturn streaming hooks from existing assets', () => {
  const readableStart = source.indexOf('function patchEmulatorJsDirectDolphinStreamSource');
  const helperStart = source.indexOf('function patchEmulatorJsDirectDolphinStreamMinified');
  const helperEnd = source.indexOf('function patchEmulatorJsCap32CprZipLaunchMinified', helperStart);
  const readable = source.slice(readableStart, helperStart);
  const helper = source.slice(helperStart, helperEnd);
  assert.match(helper, /next = next\.replace\(\/getDirectStreamTargetName/);
  assert.match(readable, /this\.shouldStreamSaturnStoredZip\(\)/);
  assert.match(readable, /Saturn store-only ZIP handoff/);
  assert.match(helper, /this\.shouldStreamSaturnStoredZip\(\)/);
  assert.match(helper, /Saturn store-only ZIP handoff/);
});

test('Arcade ROM archives revalidate after a ROM-set replacement without disabling caching globally', () => {
  const routeStart = source.indexOf("server.use('/roms', express.static");
  const routeEnd = source.indexOf('\n  const staticOptions', routeStart);
  assert.notEqual(routeStart, -1);
  assert.notEqual(routeEnd, -1);
  const route = source.slice(routeStart, routeEnd);

  assert.match(route, /path\.relative\(ROMS_DIR, filePath\)/);
  assert.match(route, /romSystemId === 'arcade'/);
  assert.match(route, /public, no-cache, must-revalidate/);
  assert.match(route, /public, max-age=3600/);
});

test('scanner refreshes preserve a game-specific versioned ROM URL used for core compatibility routing', () => {
  const mergeStart = source.indexOf('function mergeSavedItemWithFresh');
  const mergeEnd = source.indexOf('function mergeSavedConfigWithFresh', mergeStart);
  assert.notEqual(mergeStart, -1);
  assert.notEqual(mergeEnd, -1);
  const merge = source.slice(mergeStart, mergeEnd);

  assert.match(merge, /'preferred_core'/);
  assert.match(merge, /'url'/);
  assert.match(merge, /if \(savedItem\[key\] !== undefined\) merged\[key\] = savedItem\[key\]/);
});

test('PC-FX optical delivery treats the isolated achievement companion like the primary core', () => {
  assert.match(
    source,
    /\["mednafen_pcfx","mednafen_pcfx-ra-casual"\]\.includes\(__ehCore\)&&"pcfx"===__ehSystem/,
  );
  assert.match(
    source,
    /\["mednafen_pcfx","mednafen_pcfx-ra-casual"\]\.includes\(t\)\?\["cue","ccd","toc","m3u","exe","pbp","chd","img","bin","iso"\]/,
  );
});

test('Arcade compatibility routing is exact-DAT gated, stale-safe, and subordinate to manual choices', () => {
  const loadStart = source.indexOf('function loadArcadeCoreCompatibilityManifest');
  const applyEnd = source.indexOf('function mergeSavedItemWithFresh', loadStart);
  assert.notEqual(loadStart, -1);
  assert.notEqual(applyEnd, -1);
  const resolver = source.slice(loadStart, applyEnd);

  assert.match(resolver, /!\[1, 2, 3, 4\]\.includes\(Number\(parsed\?\.version\)\)/);
  assert.match(resolver, /'exact_named_crc_match'/);
  assert.match(resolver, /'exact_named_crc_or_runtime_verified_crc_equivalent_names'/);
  assert.match(resolver, /stat\.size === BigInt\(profile\.archive_size_bytes\)/);
  assert.match(resolver, /stat\.mtimeNs === BigInt\(profile\.archive_mtime_ns\)/);
  assert.match(resolver, /Array\.isArray\(profile\.archive_dependencies\)/);
  assert.match(resolver, /dependencyArchive !== String\(dependency\?\.archive \|\| ''\)/);
  assert.match(resolver, /dependencyStat\.mtimeNs === BigInt\(dependency\.archive_mtime_ns\)/);
  assert.match(resolver, /if \(profile\.runtime_verified !== true\) continue/);
  assert.match(resolver, /if \(item\.preferred_core && !priorCoreWasManaged\)/);
  assert.match(resolver, /ARCADE_COMPATIBILITY_CORES\.has\(preferredCore\)/);
  assert.match(resolver, /managed: true/);
  assert.match(resolver, /compatibility_match: String\(profile\.compatibility_match/);
  assert.match(resolver, /crc_name_aliases: profile\.crc_name_aliases/);
  assert.match(resolver, /function getArcadeRetroAchievementsCompatibilityProfile/);
  assert.match(resolver, /manifest\.ra_profiles\[archiveKey\]/);
  assert.match(resolver, /profile\.achievement_route !== true/);
  assert.match(resolver, /profile\.compatibility_match !== 'exact_named_crc'/);

  const mergeStart = applyEnd;
  const mergeEnd = source.indexOf('function mergeSavedConfigWithFresh', mergeStart);
  const merge = source.slice(mergeStart, mergeEnd);
  assert.match(merge, /savedArcadeProfileStillManaged/);
  assert.match(merge, /key === 'preferred_core' \|\| key === 'threads'/);
  assert.match(merge, /key === 'arcade_core_profile'/);
});

test('Arcade launch selection stays game-first without trying every core', () => {
  const assignmentStart = playerSource.indexOf('const explicitCoreOverride = normalizeStringLike(');
  const assignmentEnd = playerSource.indexOf('let launchCore = resolveLaunchCore', assignmentStart);
  assert.notEqual(assignmentStart, -1);
  assert.notEqual(assignmentEnd, -1);
  const assignment = playerSource.slice(assignmentStart, assignmentEnd);

  const explicitIndex = assignment.indexOf('explicitCoreOverride');
  const gameIndex = assignment.indexOf('game.preferred_core');
  const defaultsIndex = assignment.indexOf('defaults.preferred_core');
  assert.ok(explicitIndex >= 0 && explicitIndex < gameIndex, 'an explicit launch override wins');
  assert.ok(gameIndex < defaultsIndex, 'a verified per-game core wins over the Arcade default');

  const wrappersStart = playerSource.indexOf('const DEFAULT_SYSTEM_LAUNCH_CORES = {');
  const wrappersEnd = playerSource.indexOf('function resolveLaunchCore', wrappersStart);
  const wrappers = playerSource.slice(wrappersStart, wrappersEnd);
  assert.doesNotMatch(
    wrappers,
    /\barcade\s*:/,
    'Arcade alternates stay on the selected raw core instead of collapsing to one wrapper',
  );

  const resolverStart = source.indexOf('function applyArcadeCoreCompatibility');
  const resolverEnd = source.indexOf('function mergeSavedItemWithFresh', resolverStart);
  const resolver = source.slice(resolverStart, resolverEnd);
  assert.match(resolver, /const profile = manifest\.profiles\[archiveKey\]/);
  assert.doesNotMatch(resolver, /for \(const .* of ARCADE_COMPATIBILITY_CORES/);
  assert.doesNotMatch(resolver, /Promise\.any|Promise\.race/);
});

test('DOS GUS optimization preserves an extracted C:\\ULTRASND tree and only skips the duplicate inner ZIP', () => {
  const collectStart = source.indexOf('function normalizeDosUltrasndEntryName');
  const collectEnd = source.indexOf('function hasDosUltrasndSupport', collectStart);
  assert.notEqual(collectStart, -1);
  assert.notEqual(collectEnd, -1);
  const collect = source.slice(collectStart, collectEnd);

  assert.match(collect, /path\.join\(biosDir, 'ULTRASND'\)/);
  assert.match(collect, /collectFilesRecursive\(ultrasndDir\)/);
  assert.match(collect, /return `ULTRASND\/\$\{parts\.join\('\/'\)\}`/);
  assert.match(collect, /readZipEntries\(ultrasndZipPath\)/);

  const normalizedStart = source.indexOf('for (const supportEntry of collectDosUltrasndEntries())', collectEnd);
  const normalizedEnd = source.indexOf('// Preserve DOS support BIOS files', normalizedStart);
  assert.notEqual(normalizedStart, -1);
  assert.notEqual(normalizedEnd, -1);
  const normalized = source.slice(normalizedStart, normalizedEnd);
  assert.match(normalized, /zipEntries\.push\(\{\s*name: supportEntry\.name/);

  const biosStart = source.indexOf("server.get('/api/bios-bundle/:system'");
  const biosEnd = source.indexOf("server.get('/api/bios-bundle-flat/:system'", biosStart);
  assert.notEqual(biosStart, -1);
  assert.notEqual(biosEnd, -1);
  const bios = source.slice(biosStart, biosEnd);
  assert.match(bios, /if \(String\(bios\.filename \|\| ''\)\.toLowerCase\(\) !== 'ultrasnd\.zip'\)/);
  assert.match(bios, /if \(systemId === 'dos'\) \{\s*for \(const supportEntry of collectDosUltrasndEntries\(\)\)/);

  assert.match(source, /SET ULTRADIR=C:\\\\ULTRASND/);
  assert.match(source, /X-EmuHub-DOS-GUS/);
});

test('ScummVM does not rewrite an unchanged generated INI on every launch', () => {
  const helperStart = source.indexOf('async function ensureScummVMSystemFiles');
  const helperEnd = source.indexOf('async function ensureDolphinSystemBundle', helperStart);
  assert.notEqual(helperStart, -1);
  assert.notEqual(helperEnd, -1);
  const helper = source.slice(helperStart, helperEnd);

  assert.match(helper, /const existingIni = fs\.existsSync\(iniPath\)/);
  assert.match(helper, /if \(existingIni !== iniContent\)/);
  assert.match(helper, /writeFileAtomic\(iniPath, iniContent\)/);
  assert.doesNotMatch(helper, /fs\.writeFileSync\(iniPath/);
});
