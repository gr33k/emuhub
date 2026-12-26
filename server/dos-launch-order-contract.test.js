'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
const { stripTypeScriptTypes } = require('node:module');

const serverSource = fs.readFileSync(path.join(__dirname, 'server.js'), 'utf8');

function sourceBetween(startNeedle, endNeedle) {
  const start = serverSource.indexOf(startNeedle);
  const end = serverSource.indexOf(endNeedle, start + startNeedle.length);
  assert.ok(start >= 0, `Missing source marker: ${startNeedle}`);
  assert.ok(end > start, `Missing source marker: ${endNeedle}`);
  return serverSource.slice(start, end);
}

function createAudioBranchSelector() {
  const source = sourceBetween(
    'function extractDosBranchBlocks(batchText)',
    'function detectDosDirectAudioMode(scriptText',
  );
  const context = vm.createContext({ DOS_DEFAULT_AUDIO_BEHAVIOR: 'prefer_mt32_then_gus_then_sb16' });
  vm.runInContext(`${source}\nthis.selectBranch = extractDosPreferredAudioBranch;`, context);
  return context.selectBranch;
}

const MULTI_AUDIO_BATCH = `@ECHO OFF
IF ERRORLEVEL 3 GOTO SB16
IF ERRORLEVEL 2 GOTO GUS
IF ERRORLEVEL 1 GOTO MT32
:MT32
COPY .\\MT32\\*.* .\\
CONFIG -set "mididevice=mt32"
GAME.EXE
GOTO END
:GUS
SET ULTRADIR=C:\\ULTRASND
COPY .\\GUS\\*.* .\\
GAME.EXE
GOTO END
:SB16
COPY .\\SB16\\*.* .\\
CONFIG -set "sbtype=sb16"
GAME.EXE
:END`;

test('DOS audio policy falls back MT-32 to GUS to SoundBlaster 16', () => {
  const selectBranch = createAudioBranchSelector();
  assert.equal(selectBranch(MULTI_AUDIO_BATCH, {
    behavior: 'prefer_mt32_then_gus_then_sb16',
    mt32Available: true,
    gusAvailable: true,
  }).mode, 'mt32');
  assert.equal(selectBranch(MULTI_AUDIO_BATCH, {
    behavior: 'prefer_mt32_then_gus_then_sb16',
    mt32Available: false,
    gusAvailable: true,
  }).mode, 'gus');
  assert.equal(selectBranch(MULTI_AUDIO_BATCH, {
    behavior: 'prefer_mt32_then_gus_then_sb16',
    mt32Available: false,
    gusAvailable: false,
  }).mode, 'sb16');
});

test('explicit DOS audio policies still override the automatic preference', () => {
  const selectBranch = createAudioBranchSelector();
  assert.equal(selectBranch(MULTI_AUDIO_BATCH, {
    behavior: 'prefer_gus_then_sb16',
    mt32Available: true,
    gusAvailable: true,
  }).mode, 'gus');
  assert.equal(selectBranch(MULTI_AUDIO_BATCH, {
    behavior: 'prefer_sb16',
    mt32Available: true,
    gusAvailable: true,
  }).mode, 'sb16');
  assert.equal(selectBranch(MULTI_AUDIO_BATCH, {
    behavior: 'manual_only',
    mt32Available: true,
    gusAvailable: true,
  }), null);
});

test('saved DOS game settings override compatibility defaults', () => {
  const source = sourceBetween(
    'function getResolvedDosConfig(gameKey = \'\')',
    'function normalizeDosFallbackStageValue(',
  );
  const context = vm.createContext({
    getDosConfigDefaults: () => ({ preferred_shader: 'default', dos_optical_startup_style: 'auto' }),
    getConfiguredGameEntry: () => ({ preferred_shader: 'crt-easymode.glslp', dos_optical_startup_style: 'startup_mount_set' }),
    pickDosGameProfileOverrides: (game) => game,
    getForcedDosGameProfileOverrides: () => ({ preferred_shader: 'disabled', dos_optical_startup_style: 'selected_family_only' }),
    sanitizeDosProfileOverrides: (profile) => profile,
  });
  vm.runInContext(`${source}\nthis.resolve = getResolvedDosConfig;`, context);
  const resolved = context.resolve('Command and Conquer - Red Alert (1997)');
  assert.equal(resolved.preferred_shader, 'crt-easymode.glslp');
  assert.equal(resolved.dos_optical_startup_style, 'startup_mount_set');
});

const RED_ALERT = 'Command and Conquer - Red Alert (1997)';
const RED_ALERT_MEMBERS = [
  'comconra/ASKECHO.COM',
  'comconra/cd/Red Alert Aftermath CD4.cue',
  'comconra/cd/Red Alert Aftermath CD4.img',
  'comconra/cd/Red Alert CD1.iso',
  'comconra/cd/Red Alert CD2.iso',
  'comconra/cd/Red Alert Counterstrike CD3.cue',
  'comconra/cd/Red Alert Counterstrike CD3.img',
  'comconra/REDALERT/RA.EXE',
  'comconra/REDALERT/GAME.DAT',
  'DOSBOX.BAT',
];
const SELECTED_ONLY_PROFILE = {
  preferred_core: 'dosbox_pure',
  dos_optical_startup_style: 'selected_family_only',
  dos_optical_preload_policy: 'selected_only',
  dos_optical_switch_mode: 'restart_required',
};

function getOriginalManifest(gameKey = RED_ALERT, bootMedia = './cd/Red Alert CD1.iso', profile = {}, source = 'original') {
  let route;
  const optical = sourceBetween('function isDosOpticalMediaEntry(', 'function shouldPreserveDosSingleRootInstallLayoutForImageBundle(');
  const policy = sourceBetween('function normalizeDosOpticalPreloadPolicy(', 'function buildDosAssetRevisionToken(');
  const handler = sourceBetween("  server.get('/api/dos-external-manifest/:gameKey'", "  server.get('/api/dos-iso-manifest/:gameKey'");
  vm.runInNewContext(optical + policy + handler, {
    path, URL,
    server: { get(_path, callback) { route = callback; } },
    canonicalizeDosGameKey: value => value,
    resolveDosArchiveSourceMode: (_key, mode) => mode,
    getDosArchivePath: () => '/fixture/original.zip',
    getDosNormalizedArchivePath: () => '/fixture/normalized.zip',
    getDosExternalManifestEntries: () => RED_ALERT_MEMBERS.slice(),
    getResolvedDosConfigForRequest: () => ({ ...SELECTED_ONLY_PROFILE, ...profile }),
    detectDosArchivePreferredAudioMode: () => 'sb16',
    isDosUltrasndSupportEntry: () => false,
    isDosMt32SupportEntry: () => false,
    isRedAlert1997DosKey: value => value === RED_ALERT,
    setDosLiveNoCacheHeaders() {},
  });
  return JSON.parse(JSON.stringify(route({ params: { gameKey }, query: { source, bootMedia } }, { json: value => value })));
}

test('Red Alert starts the selected Allied disc and defers the other three original disc families', () => {
  const manifest = getOriginalManifest();
  assert.deepEqual(manifest.entries.map(entry => entry.path), RED_ALERT_MEMBERS);
  assert.deepEqual(manifest.startupEntries.map(entry => entry.path), [
    'comconra/ASKECHO.COM', 'comconra/cd/Red Alert CD1.iso',
    'comconra/REDALERT/RA.EXE', 'comconra/REDALERT/GAME.DAT', 'DOSBOX.BAT',
  ]);
  assert.equal(manifest.selectedBootMedia, 'cd/Red Alert CD1.iso');
  assert.equal(manifest.preloadPolicy, 'selected_only');
  assert.equal(manifest.switchMode, 'restart_required');
  assert.deepEqual(manifest.backgroundFamilies, []);
  assert.equal(manifest.bootMediaOptions.length, 4);
  const switchDisc = manifest.switchFamilies.find(d => d.bootMedia === 'cd/Red Alert Aftermath CD4.cue');
  assert.deepEqual(switchDisc.entries.map(entry => entry.path), [
    'comconra/cd/Red Alert Aftermath CD4.cue', 'comconra/cd/Red Alert Aftermath CD4.img',
  ]);
  assert.ok(switchDisc.entries.every(entry => new URL(entry.url, 'http://test').searchParams.get('source') === 'original'));
  const batch = manifest.startupEntries.find(entry => entry.path === 'DOSBOX.BAT');
  assert.equal(new URL(batch.url, 'http://test').searchParams.get('bootMedia'), 'cd/Red Alert CD1.iso');
});

test('Red Alert accepts a CUE startup path and keeps its companion image', () => {
  const manifest = getOriginalManifest(RED_ALERT, '.\\cd\\Red Alert Counterstrike CD3.cue');
  const discs = manifest.startupEntries.filter(entry => entry.path.startsWith('comconra/cd/'));
  assert.deepEqual(discs.map(entry => entry.path), [
    'comconra/cd/Red Alert Counterstrike CD3.cue', 'comconra/cd/Red Alert Counterstrike CD3.img',
  ]);
  assert.equal(manifest.selectedBootMedia, 'cd/Red Alert Counterstrike CD3.cue');
});

test('Red Alert preserves the original contract for saved full-disc and unsupported selections', () => {
  const args = [RED_ALERT, './cd/Red Alert CD1.iso'];
  for (const result of [
    getOriginalManifest(...args, { dos_optical_startup_style: 'startup_mount_set' }),
    getOriginalManifest(...args, { dos_optical_preload_policy: 'block_on_all_discs' }),
    getOriginalManifest(...args, { dos_optical_preload_policy: 'background_preload' }),
    getOriginalManifest(...args, { dos_optical_switch_mode: 'live_swap' }),
    getOriginalManifest(...args, { preferred_core: 'dosbox_core' }),
    getOriginalManifest(...args, {}, 'normalized'),
    getOriginalManifest(RED_ALERT, './cd/unknown.iso'),
    getOriginalManifest(RED_ALERT, []),
    getOriginalManifest(RED_ALERT, ['./cd/Red Alert CD1.iso', './cd/Red Alert CD2.iso']),
    getOriginalManifest('Command and Conquer (1995)'),
    getOriginalManifest('11th Hour, The (1995)'),
  ]) {
    assert.deepEqual(Object.keys(result), ['entries']);
    assert.equal(result.entries.length, RED_ALERT_MEMBERS.length);
  }
});

test('the Red Alert disc picker uses the manifest choices, not the single selected boot query', async () => {
  const player = fs.readFileSync(path.join(__dirname, '../src/pages/EmulatorPlayer.tsx'), 'utf8');
  const start = player.indexOf('async function getDosManifestDiscPaths(');
  const end = player.indexOf('\n}\n', start) + 2;
  assert.ok(start >= 0 && end > start);
  const body = getOriginalManifest();
  const requests = [];
  let fail = false;
  const load = vm.runInNewContext(stripTypeScriptTypes(player.slice(start, end)) + '\ngetDosManifestDiscPaths', {
    URL,
    window: { location: { origin: 'http://fixture' } },
    async fetch(url) {
      requests.push(url);
      if (fail) throw Error('offline');
      return { ok: true, json: () => body };
    },
  });
  const manifestUrl = (title) => '/api/dos-external-manifest/' + encodeURIComponent(title) +
    '?source=original&bootMedia=cd%2FRed%20Alert%20CD1.iso';
  assert.deepEqual(Array.from(await load(manifestUrl('Command and Conquer (1995)'))), ['cd/Red Alert CD1.iso']);
  assert.equal(requests.length, 0);
  assert.deepEqual(Array.from(await load(manifestUrl(RED_ALERT))), [
    body.selectedBootMedia,
    ...body.bootMediaOptions.filter(value => value !== body.selectedBootMedia),
  ]);
  assert.equal(requests.length, 1);
  assert.deepEqual(Array.from(await load(manifestUrl(RED_ALERT).replace('source=original', 'source=normalized'))),
    ['cd/Red Alert CD1.iso']);
  assert.equal(requests.length, 1);
  fail = true;
  assert.deepEqual(Array.from(await load(manifestUrl(RED_ALERT))), ['cd/Red Alert CD1.iso']);
});

test('DOS launcher scoring preserves DOSBOX.BAT then RUN.BAT then START.BAT fallbacks', () => {
  const launcherSource = sourceBetween(
    'const runtimeHelpers = new Set([',
    'const startupTarget = bestLaunchCandidate?.name',
  );
  assert.match(launcherSource, /const hasDosboxBat = lowerNames\.includes\('dosbox\.bat'\);/);
  assert.match(launcherSource, /if \(!hasDosboxBat\) \{/);
  const runScore = Number(launcherSource.match(/baseName === 'run\.bat'\) score \+= (\d+)/)?.[1]);
  const startScore = Number(launcherSource.match(/baseName === 'start\.bat'\) score \+= (\d+)/)?.[1]);
  const runExeScore = Number(launcherSource.match(/baseName === 'run\.exe'\) score \+= (\d+)/)?.[1]);
  assert.ok(runScore > startScore, 'RUN.BAT must outrank START.BAT');
  assert.ok(startScore > runExeScore, 'START.BAT must outrank generic executable fallbacks');
  assert.match(launcherSource, /const launchCandidates = \[\.\.\.batchCandidates, \.\.\.execCandidates\]/);
});
