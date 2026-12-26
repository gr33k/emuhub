const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const player = fs.readFileSync(path.join(__dirname, '..', 'public', 'emulator-player.html'), 'utf8');
const parentPlayer = fs.readFileSync(path.join(__dirname, '..', 'src', 'pages', 'EmulatorPlayer.tsx'), 'utf8');
const segaCdPlayer = fs.readFileSync(path.join(__dirname, '..', 'public', 'segacd-player.html'), 'utf8');
const threeDoPlayer = fs.readFileSync(path.join(__dirname, '..', 'public', '3do-player.html'), 'utf8');
const pceCdPlayer = fs.readFileSync(path.join(__dirname, '..', 'public', 'pcecd-player.html'), 'utf8');
const pcfxPlayer = fs.readFileSync(path.join(__dirname, '..', 'public', 'pcfx-player.html'), 'utf8');
const canary = fs.readFileSync(path.join(__dirname, '..', 'public', 'retroachievements-canary.js'), 'utf8');
const server = fs.readFileSync(path.join(__dirname, 'server.js'), 'utf8');
const segaReadiness = fs.readFileSync(path.join(__dirname, 'retroachievements-sega-core-readiness.js'), 'utf8');
const stockReadiness = fs.readFileSync(path.join(__dirname, 'retroachievements-stock-core-readiness.js'), 'utf8');

test('localhost does not start a separate EmulatorJS CDN version check on launch', () => {
  const patch = server.slice(server.indexOf('function patchLocalEmulatorUpdateCheck('), server.indexOf('function repairEmulatorJsRuntime('));
  const apply = require('node:vm').runInNewContext(patch + '\npatchLocalEmulatorUpdateCheck');
  for (const original of [
    'if (this.debug || (window.location && ["localhost", "127.0.0.1"].includes(location.hostname))) this.checkForUpdates();',
    '(this.debug||window.location&&["localhost","127.0.0.1"].includes(location.hostname))&&this.checkForUpdates()',
  ]) {
    const result = apply(original);
    assert.equal(apply(result), result);
    for (const debug of [false, true]) {
      let count = 0;
      require('node:vm').runInNewContext(result, { debug, checkForUpdates: () => count++ });
      assert.equal(count, Number(debug));
    }
  }
  assert.equal(apply('manual.checkForUpdates()'), 'manual.checkForUpdates()');
});

test('optional Web achievements require HTTPS and keep normal opt-outs distinct from errors', async () => {
  const encoded = Buffer.from(canary).toString('base64');
  const { prepareRetroAchievementsCanary: prepare } = await import('data:text/javascript;base64,' + encoded);
  const input = { systemId: 'snes', gameKey: 'fixture', requestedThreaded: true };
  const plain = await prepare({ ...input, origin: 'http://example.test', fetchImpl: assert.fail });
  assert.equal(plain.reason, 'https-required');
  for (const reason of ['not-linked', 'runtime-disabled']) {
    const result = await prepare({ ...input, origin: 'https://example.test', fetchImpl: async (url, options) => {
      assert.equal(url, '/api/remote/retroachievements/launch');
      assert.equal(options.headers['X-EmuHub-RA-Optional'], '1');
      return { ok: true, json: async () => ({ enabled: false, reason }) };
    } });
    assert.deepEqual(result, { active: false, reason });
  }
  const rejected = await prepare({ ...input, origin: 'https://example.test',
    fetchImpl: async () => ({ ok: false, status: 403 }) });
  assert.equal(rejected.reason, 'launch-http-403');
});

test('player observes screen wake lock refusal without granting permission or changing the core promise', async () => {
  const observe = player.slice(player.indexOf('function observePlayerWakeLock('), player.indexOf('observePlayerWakeLock(navigator.'));
  const install = require('node:vm').runInNewContext(observe + '\nobservePlayerWakeLock');
  const refusal = Object.assign(new Error('denied'), { name: 'NotAllowedError' });
  const pending = Promise.reject(refusal);
  const api = { request: () => pending };
  install(api);
  const result = api.request('screen');
  assert.equal(result, pending);
  await new Promise(resolve => setImmediate(resolve));
  await assert.rejects(result, error => error === refusal);
});

test('generic player loads the isolated RetroAchievements canary for every registered lane', () => {
  assert.match(
    player,
    /'snes', 'segaMD', 'segaCD', 'segaGG', 'segaMS', 'segaSG',[\s\S]{0,260}'atari2600', 'atari7800', 'channelf'/,
  );
  assert.match(
    player,
    /'sega32x', '3do', 'amstradcpc', 'arduboy', 'jaguar',[\s\S]{0,180}'colecovision', 'msx', 'msx2', 'pokemini', 'neocd', 'pc88',[\s\S]{0,60}'pce', 'pcecd', 'pcfx'/,
  );
  assert.match(
    canary,
    /segaCD: Object\.freeze\(\{[\s\S]{0,120}coreId: 'genesis-plus-gx-ra-casual'[\s\S]{0,180}standardCoreIds: Object\.freeze\(\['segaCD', 'picodrive', 'genesis_plus_gx'\]\)/,
  );
  assert.match(player, /isRetroAchievementsCanaryEligibleCore/);
});

test('Coleco Web forwards the opt-in only to its exact tested achievement game', () => {
  assert.match(parentPlayer, /systemId === 'supergrafx' \|\| systemId === 'neogeoaes' \|\| systemId === 'colecovision'/);
  assert.match(parentPlayer, /raCanary === systemId\) \{\s*query\.set\('raCanary', systemId\)/);
  assert.match(player, /const colecoRaCanaryRequested = clientCoreLane === 'web'[\s\S]{0,240}gameKey === 'Donkey Kong Jr \(USA, Europe\)'[\s\S]{0,120}sourceFile === 'Donkey Kong Jr \(USA, Europe\)\.col'/);
  assert.match(player, /clientCoreLane === 'web' && systemId === 'colecovision' && !colecoRaCanaryRequested/);
});

test('ordinary Web Neo Geo requests achievements only for the verified Metal Slug archive', () => {
  assert.match(player, /const neoGeoMslugRaRequested = clientCoreLane === 'web'[\s\S]{0,180}systemId === 'neogeoaes'[\s\S]{0,120}gameKey === 'mslug'[\s\S]{0,100}sourceFile === 'mslug\.zip'/);
  assert.match(player, /\|\| colecoRaCanaryRequested\s*\|\| neoGeoMslugRaRequested/);
});

test('Neo Geo achievement ZIP stays intact for new and upgraded EmulatorJS loaders', () => {
  for (const [variant, input] of [
    ['Source', '                if (["arcade", "mame"].includes(this.getCore(true))) {'],
    ['Minified', 'const i=i=>{if(["arcade","mame"].includes(this.getCore(!0)))'],
  ]) {
    const start = server.indexOf('function patchEmulatorJsArcadeMultiZip' + variant + '(');
    const end = server.indexOf('\nfunction ', start + 1);
    assert.ok(start >= 0 && end > start);
    const patch = new Function('return ' + server.slice(start, end))();
    const fresh = patch(input);
    assert.ok(fresh.changed);
    assert.ok(fresh.content.includes('"fbneo_neogeo-ra-casual"'));
    const previous = fresh.content.replace(/"fbneo_neogeo-ra-casual", ?/, '');
    assert.deepEqual(patch(previous), fresh);
    assert.deepEqual(patch(fresh.content), { changed: false, content: fresh.content });
    assert.deepEqual(patch('unrelated'), { changed: false, content: 'unrelated' });
  }
});

test('ordinary Web launches select only matching tested achievement games and files', () => {
  const start = player.indexOf('const colecoRaCanaryRequested');
  const end = player.indexOf('const retroAchievementsStandardCore =', start);
  assert.ok(start >= 0 && end > start);
  const optedIn = new Function('clientCoreLane', 'systemId', 'gameKey', 'sourceFile', 'params',
    player.slice(start, end) + 'return raCanaryOptIn;');
  const params = new URLSearchParams();
  for (const [system, key, extension] of [
    ['colecovision', 'Donkey Kong Jr (USA, Europe)', '.col'],
    ['neogeoaes', 'mslug', '.zip'],
    ['supergrafx', '1941 - Counter Attack (Japan)', '.zip'],
  ]) {
    assert.equal(optedIn('web', system, key, key + extension, params), true);
    assert.equal(optedIn('web', system, key, 'other' + extension, params), false);
    assert.equal(optedIn('web', system, 'other', key + extension, params), false);
    assert.equal(optedIn('desktop-windows', system, key, key + extension, params), false);
  }
  assert.ok(player.includes("&& !(clientCoreLane === 'web' && systemId === 'colecovision' && !colecoRaCanaryRequested)"));
  assert.ok(player.includes("&& !(clientCoreLane === 'web' && (systemId === 'msx' || systemId === 'msx2'))"));
});

test('PlayStation achievements use the isolated software-rendered Beetle lane in both browser flavors', () => {
  assert.match(canary, /psx: Object\.freeze\(\{ systemId: 'psx', coreId: 'beetle-psx-ra-casual'/);
  assert.match(canary, /psx: Object\.freeze\(\{[\s\S]{0,260}standardCoreIds: Object\.freeze\(\['psx', 'pcsx_rearmed', 'mednafen_psx_hw'\]\)/);
  assert.match(player, /psx: Object\.freeze\(\{[\s\S]{0,120}coreIds: \['psx', 'pcsx_rearmed', 'mednafen_psx_hw', 'beetle-psx-ra-casual'\]/);
  assert.match(segaReadiness, /psx: Object\.freeze\(\{[\s\S]{0,120}coreId: 'beetle-psx-ra-casual'/);
  assert.match(segaReadiness, /psx: Object\.freeze\(\{[\s\S]{0,520}artifactFlavors: Object\.freeze\(\['wasm', 'thread-wasm'\]\)/);
  assert.match(segaReadiness, /psx: Object\.freeze\(\{[\s\S]{0,760}eventTransport: 'broker-poll',[\s\S]{0,80}threadMode: 'preserve'/);
  assert.match(server, /\(lane\.artifactFlavors \|\| \['wasm'\]\)[\s\S]{0,120}`\$\{lane\.coreId\}-\$\{flavor\}\.data`/);
  assert.match(canary, /psx: Object\.freeze\(\{[^\n]+preflightTimeoutMs: LARGE_MEDIA_PREFLIGHT_TIMEOUT_MS/);
  assert.doesNotMatch(canary, /psx: Object\.freeze\(\{[^\n]+runtimeQualified: false/);
});

test('Nintendo 64 achievements use an isolated Mupen lane without replacing standard play', () => {
  assert.match(canary, /n64: Object\.freeze\(\{ systemId: 'n64', coreId: 'mupen64plus_next-ra-casual'/);
  assert.match(canary, /n64: Object\.freeze\(\{[^\n]+standardCoreIds: Object\.freeze\(\['n64', 'mupen64plus_next', 'parallel_n64'\]\)/);
  assert.match(segaReadiness, /n64: Object\.freeze\(\{[\s\S]{0,120}coreId: 'mupen64plus_next-ra-casual'/);
  assert.match(segaReadiness, /n64: Object\.freeze\(\{[\s\S]{0,520}artifactFlavors: Object\.freeze\(\['wasm', 'thread-wasm'\]\)/);
  assert.match(player, /n64: Object\.freeze\(\{[\s\S]{0,180}coreIds: \['n64', 'mupen64plus_next', 'mupen64plus_next-ra-casual', 'parallel_n64', 'parallel_n64-ra-casual'\]/);
});

test('large optical achievement lanes keep a bounded long-media preflight', () => {
  assert.match(canary, /const LARGE_MEDIA_PREFLIGHT_TIMEOUT_MS = 120_000/);
  for (const systemId of ['segaCD', '3do', 'neocd', 'pcecd', 'pcfx', 'psx', 'psp', 'dreamcast']) {
    const key = systemId === '3do' ? "'3do'" : systemId;
    assert.match(
      canary,
      new RegExp(`${key}: Object\\.freeze\\(\\{[^\\n]+preflightTimeoutMs: LARGE_MEDIA_PREFLIGHT_TIMEOUT_MS`),
      systemId,
    );
  }
  assert.match(canary, /Math\.min\(effectiveTimeoutMs, LARGE_MEDIA_PREFLIGHT_TIMEOUT_MS\)/);
});

test('handheld achievement lanes preserve each normal wrapper and use isolated canaries', () => {
  for (const [systemId, coreId] of Object.entries({ gb: 'gambatte-ra-casual', gbc: 'gambatte-ra-casual', gba: 'mgba-ra-casual' })) {
    assert.match(canary, new RegExp(`${systemId}: Object\\.freeze\\(\\{ systemId: '${systemId}', coreId: '${coreId}'`));
  }
  assert.match(canary, /gb: Object\.freeze\(\{[\s\S]{0,220}standardCoreIds: Object\.freeze\(\['gb', 'gambatte'\]\)/);
  assert.match(canary, /gbc: Object\.freeze\(\{[\s\S]{0,240}standardCoreIds: Object\.freeze\(\['gbc', 'gb', 'gambatte'\]\)/);
  assert.match(canary, /gba: Object\.freeze\(\{[\s\S]{0,220}standardCoreIds: Object\.freeze\(\['gba', 'mgba'\]\)/);
  assert.match(server, /SEGA_RA_LANES\[systemId\][\s\S]{0,160}ADDITIONAL_RA_LANES\[systemId\]/);
});

test('NES achievements use isolated FCEUmm only for cartridge images', () => {
  assert.match(canary, /nes: Object\.freeze\(\{ systemId: 'nes', coreId: 'fceumm-ra-casual'/);
  assert.match(canary, /lane\.systemId === 'nes' && !\/\\\.\(\?:nes\|unif\|unf\)\$\/i/);
  assert.match(canary, /standardCoreIds: Object\.freeze\(\['nes', 'nestopia', 'fceumm', 'fceumm-ra-casual'\]\)/);
  assert.match(segaReadiness, /const NES_RA_LANES = Object\.freeze/);
});

test('FDS achievements use an isolated Mesen lane with its BIOS, controls, shaders, and disk defaults', () => {
  assert.match(canary, /fds: Object\.freeze\(\{ systemId: 'fds', coreId: 'mesen-ra-casual'/);
  assert.match(canary, /standardCoreIds: Object\.freeze\(\['fds', 'mesen', 'mesen-ra-casual'\]\)/);
  assert.match(segaReadiness, /fds: Object\.freeze\(\{[\s\S]{0,180}coreId: 'mesen-ra-casual'[\s\S]{0,180}consoleId: 81/);
  assert.match(player, /fds: Object\.freeze\(\{[\s\S]{0,120}coreIds: \['mesen', 'mesen-ra-casual'\]/);
  assert.match(player, /fds: Object\.freeze\(\{[\s\S]{0,720}mesen_fdsautoinsertdisk: 'enabled'[\s\S]{0,320}mesen_fdsfastforwardload: 'disabled'/);
  assert.match(player, /CONTROL_SCHEME_BY_SYSTEM = \{[\s\S]{0,80}fds: 'nes'/);
  assert.match(player, /const FDS_PLAYER_0_CONTROLS = \{[\s\S]{0,420}LEFT_TOP_SHOULDER[\s\S]{0,120}RIGHT_TOP_SHOULDER/);
  assert.match(player, /if \(systemId === 'fds'\) \{\s*return FDS_CONTROLS;/);
  assert.match(player, /const migrateFdsDiskControls = \(reason\) => \{[\s\S]{0,1400}fillMissingControl\(10, 81, 'LEFT_TOP_SHOULDER'\);[\s\S]{0,120}fillMissingControl\(11, 69, 'RIGHT_TOP_SHOULDER'\);/);
  assert.match(player, /window\.EJS_system = systemId === 'fds'\s*\? 'nes'/);
  assert.match(server, /fds: \[[\s\S]{0,180}filename: 'disksys\.rom'[\s\S]{0,160}required: true/);
  assert.match(server, /systemId === 'fds' && presentCount > 0[\s\S]{0,80}return true/);
  assert.match(server, /function ensureFdsMesenCoreAlias\(\)[\s\S]{0,500}mesen-wasm\.data/);
  assert.match(server, /if \(systemId === 'fds'\) ensureFdsMesenCoreAlias\(\)/);
});

test('second-wave achievement cores retain their system-specific launch contracts', () => {
  const expectedLanes = {
    sega32x: 'picodrive-ra-casual',
    '3do': 'opera-ra-casual',
    amstradcpc: 'cap32-ra-casual',
    jaguar: 'virtualjaguar-ra-casual',
    colecovision: 'bluemsx-ra-casual',
    msx: 'bluemsx-ra-casual',
    msx2: 'bluemsx-ra-casual',
    pokemini: 'pokemini-ra-casual',
  };
  for (const [systemId, coreId] of Object.entries(expectedLanes)) {
    const webCore = systemId === 'colecovision' ? 'gearcoleco-ra-casual' : coreId;
    assert.match(canary, new RegExp(`${systemId === '3do' ? "'3do'" : systemId}: Object\\.freeze\\(\\{ systemId: '${systemId}', coreId: '${webCore}'`));
    assert.match(segaReadiness, new RegExp(`systemId: '${systemId}'[\\s\\S]{0,100}coreId: '${coreId}'`));
  }
  assert.match(canary, /arduboy: Object\.freeze\(\{ systemId: 'arduboy', coreId: 'ardens'/);
  assert.match(canary, /arduboy: Object\.freeze\(\{[\s\S]{0,260}eventTransport: 'broker-poll'[\s\S]{0,60}threadMode: 'preserve'/);
  assert.match(stockReadiness, /arduboy: lane\(\{[\s\S]{0,120}coreId: 'ardens'[\s\S]{0,180}artifactFlavors: \['wasm'\]/);
  assert.doesNotMatch(segaReadiness, /coreId: 'arduous-ra-casual'/);
  assert.doesNotMatch(player, /coreIds: \['ardens', 'arduous', 'arduous-ra-casual'\]/);
  assert.match(player, /coreIds: \['opera', 'opera-ra-casual'\]/);
  assert.match(player, /coreIds: \['crocods', 'cap32', 'cap32-ra-casual'\]/);
  assert.match(player, /coreIds: \['bluemsx', 'bluemsx-ra-casual', 'fmsx'\]/);
  assert.match(player, /systemId === 'colecovision' && window\.EJS_core === 'bluemsx-ra-casual'[\s\S]{0,100}'\/api\/bios-bundle\/colecovision'/);
  assert.match(server, /systemId === 'colecovision' \|\| systemId === 'msx' \|\| systemId === 'msx2'/);
});

test('third-wave NeoCD and PC-88 lanes remain isolated from their working normal cores', () => {
  for (const [systemId, coreId] of Object.entries({
    neocd: 'neocd-ra-casual',
    pc88: 'quasi88-ra-casual',
  })) {
    assert.match(canary, new RegExp(`${systemId}: Object\\.freeze\\(\\{ systemId: '${systemId}', coreId: '${coreId}'`));
    assert.match(segaReadiness, new RegExp(`systemId: '${systemId}'[\\s\\S]{0,100}coreId: '${coreId}'`));
  }
  assert.match(player, /neocd: Object\.freeze\(\{[\s\S]{0,80}coreIds: \['neocd', 'neocd-ra-casual'\]/);
  assert.match(player, /pc88: Object\.freeze\(\{[\s\S]{0,80}coreIds: \['quasi88', 'quasi88-ra-casual'\]/);
  assert.match(server, /__EMUHUB_PC88_RA_CORE_LAUNCH_FINAL_V5__/);
  assert.match(server, /\["quasi88","quasi88-ra-casual"\]\.includes\(this\.getCore\(\)\)/);
});

test('NEC achievement companions remain isolated from normal update lanes', () => {
  for (const [systemId, coreId] of Object.entries({
    pce: 'mednafen_pce_fast-ra-casual',
    pcecd: 'mednafen_pce_fast-ra-casual',
    pcfx: 'mednafen_pcfx-ra-casual',
  })) {
    assert.match(canary, new RegExp(`${systemId}: Object\\.freeze\\(\\{ systemId: '${systemId}', coreId: '${coreId}'`));
    assert.match(segaReadiness, new RegExp(`systemId: '${systemId}'[\\s\\S]{0,100}coreId: '${coreId}'`));
  }
  assert.match(player, /pce: Object\.freeze\(\{[\s\S]{0,140}coreIds: \['pce', 'mednafen_pce', 'mednafen_pce_fast', 'geargrafx', 'mednafen_pce_fast-ra-casual'\]/);
  assert.match(player, /pcecd: Object\.freeze\(\{[\s\S]{0,160}coreIds: \['pce', 'pcecd', 'mednafen_pce', 'mednafen_pce_fast', 'geargrafx', 'mednafen_pce_fast-ra-casual'\]/);
  assert.match(player, /pcfx: Object\.freeze\(\{[\s\S]{0,100}coreIds: \['mednafen_pcfx', 'mednafen_pcfx-ra-casual'\]/);
  assert.match(player, /systemId === 'pce' && launchCore === 'mednafen_pce_fast-ra-casual'/);
  assert.match(player, /systemId === 'pcecd' && launchCore === 'mednafen_pce_fast-ra-casual'[\s\S]{0,80}\? 'pce'/);
  assert.match(player, /const pceRetroAchievementsCompanion = systemId === 'pce'\s*&& launchCore === 'mednafen_pce_fast-ra-casual'/);
  assert.match(player, /const forceShaderWebgl2 = shouldForceShaderWebgl2\(systemId, runtimeShader, launchLane\.policy\)\s*\|\| pceRetroAchievementsCompanion/);
});

test('dedicated optical players preserve achievement fallback and cloud-save preparation', () => {
  assert.match(threeDoPlayer, /<script src="\/emuhub-save-sync\.js"><\/script>/);
  assert.match(threeDoPlayer, /systemId === '3do'[\s\S]{0,180}launchCore === 'opera'/);
  assert.match(threeDoPlayer, /launchCore = retroAchievementsCanarySession\.coreId/);
  assert.match(threeDoPlayer, /launchCore === 'opera-ra-casual'/);
  assert.match(threeDoPlayer, /schedule3doRetroAchievementsConfigPatch\('before-loader'\)/);
  assert.match(
    threeDoPlayer,
    /else if \(systemId === '3do'\) \{\s*\/\/ Opera resolves[\s\S]{0,300}mountExternalBundle\(mountedSystemBundleUrl, '\/'\);\s*\} else \{/,
  );
  assert.doesNotMatch(
    threeDoPlayer,
    /else if \(systemId === '3do'\) \{[\s\S]{0,420}\/home\/web_user\/retroarch\/userdata\/system\//,
  );
  assert.match(threeDoPlayer, /EmuHubSaveSync\?\.prepare[\s\S]{0,220}coreId: window\.EJS_core/);
  assert.match(segaCdPlayer, /<script src="\/emuhub-save-sync\.js"><\/script>/);
  assert.match(segaCdPlayer, /launchCore === 'picodrive-ra-casual'[\s\S]{0,120}window\.EJS_system = systemId/);
  assert.match(segaCdPlayer, /EmuHubSaveSync\?\.prepare[\s\S]{0,220}coreId: window\.EJS_core/);
  assert.match(pceCdPlayer, /<script src="\/emuhub-save-sync\.js"><\/script>/);
  assert.match(pceCdPlayer, /systemId === 'pcecd'[\s\S]{0,120}launchCore === 'mednafen_pce_fast'/);
  assert.match(pceCdPlayer, /launchCore = retroAchievementsCanarySession\.coreId/);
  assert.match(pceCdPlayer, /window\.EJS_system = launchCore === 'mednafen_pce_fast-ra-casual' \? 'pce' : systemId/);
  assert.match(pceCdPlayer, /const isThreadedSystem = retroAchievementsCanarySession\?\.active[\s\S]{0,100}\? false/);
  assert.match(
    pceCdPlayer,
    /mountExternalBundle\(mountedSystemBundleUrl, systemBundleMountPath\);[\s\S]{0,520}systemId === 'pcecd' && launchCore === 'mednafen_pce_fast-ra-casual'[\s\S]{0,120}mountExternalBundle\(mountedSystemBundleUrl, '\/'\)/,
  );
  assert.match(pceCdPlayer, /scheduleNecRetroAchievementsConfigPatch\('loader-pending'\)/);
  assert.match(pceCdPlayer, /EmuHubSaveSync\?\.prepare[\s\S]{0,220}coreId: window\.EJS_core/);
  assert.match(pcfxPlayer, /<script src="\/emuhub-save-sync\.js"><\/script>/);
  assert.match(pcfxPlayer, /systemId === 'pcfx'[\s\S]{0,120}launchCore === 'mednafen_pcfx'/);
  assert.match(pcfxPlayer, /launchCore = retroAchievementsCanarySession\.coreId/);
  assert.match(pcfxPlayer, /launchCore === 'mednafen_pcfx-ra-casual'[\s\S]{0,420}window\.EJS_system = systemId/);
  assert.match(pcfxPlayer, /const isThreadedSystem = retroAchievementsCanarySession\?\.active[\s\S]{0,100}\? false/);
  assert.match(pcfxPlayer, /scheduleNecRetroAchievementsConfigPatch\('loader-pending'\)/);
  assert.match(pcfxPlayer, /EmuHubSaveSync\?\.prepare[\s\S]{0,220}coreId: window\.EJS_core/);
});

test('Sega CD achievement lane remains fail-closed and isolated from explicit core launches', () => {
  assert.match(player, /&& !explicitCoreOverride/);
  assert.match(player, /params\.get\('raFallback'\) !== '1'/);
  assert.match(player, /launchCore = retroAchievementsCanarySession\.coreId/);
  const mountBlockStart = player.indexOf('if (usesMountedSystemBundle) {');
  const mountBlockEnd = player.indexOf("if (systemId === 'amiga' && window.__emuhubAmigaNeedsSystemBundle)", mountBlockStart);
  assert.notEqual(mountBlockStart, -1);
  assert.notEqual(mountBlockEnd, -1);
  const mountBlock = player.slice(mountBlockStart, mountBlockEnd);
  assert.match(
    mountBlock,
    /if \(systemId === 'segaCD' && retroAchievementsCanarySession\?\.active\)[\s\S]{0,360}mountExternalBundle\(mountedSystemBundleUrl, '\/'\)/,
  );
  assert.doesNotMatch(mountBlock, /systemId === 'segaSaturn'/);
  assert.match(
    segaCdPlayer,
    /systemId === 'segaCD'[\s\S]{0,220}retroAchievementsCanarySession\?\.active[\s\S]{0,260}mountExternalBundle\(mountedSystemBundleUrl, '\/'\)/,
  );
});

test('shared Sega canary artifact caches readiness separately for all five systems', () => {
  for (const systemId of ['segaMD', 'segaCD', 'segaGG', 'segaMS', 'segaSG']) {
    assert.match(segaReadiness, new RegExp(`${systemId}: Object\\.freeze`));
  }
  assert.match(segaReadiness, /const cacheKey = `\$\{lane\.systemId\}\\0\$\{artifactFlavors\.map\(\(flavor\) => filePaths\[flavor\]\)\.join\('\\0'\)\}`/);
  assert.match(segaReadiness, /cache\.get\(cacheKey\)/);
  assert.doesNotMatch(segaReadiness, /cache\.get\(filePath\)/);
});

test('remote native players authenticate achievement launch with their exact signed session', () => {
  assert.match(canary, /X-EmuHub-Remote-Session/);
  assert.match(canary, /X-EmuHub-Launch-Token/);
  assert.match(canary, /\.\.\.launchCredentialHeaders\(\)/);
  assert.match(server, /verifyRemoteLaunchToken\(CONFIG_DIR, launchToken, launchSessionId/);
  assert.match(server, /code: 'RA_SESSION_MISMATCH'/);
});

test('achievement runtime sync is profile-scoped, optional, and enabled by default', () => {
  const accountStore = fs.readFileSync(path.join(__dirname, 'account-store.js'), 'utf8');
  assert.match(accountStore, /'achievements\.syncEnabled': true/);
  assert.match(server, /\['achievements\.syncEnabled'\] === false/);
  assert.match(server, /reason: 'profile-disabled'/);
});

test('qualified optical lanes keep the generic unqualified fail-closed guard', () => {
  assert.match(canary, /segaSaturn: Object\.freeze\(\{[^\n]+preflightTimeoutMs: LARGE_MEDIA_PREFLIGHT_TIMEOUT_MS/);
  assert.doesNotMatch(canary, /segaSaturn: Object\.freeze\(\{[^\n]+runtimeQualified: false/);
  assert.match(canary, /lane\.runtimeQualified === false/);
  assert.match(canary, /disabledSession\('runtime-unqualified'\)/);
  assert.match(
    server,
    /if \(!colecoCanary && !isRetroAchievementsCanaryLaunchAllowed\(\{[\s\S]{0,550}\}\)\) \{\s*return res\.json\(\{ enabled: false, reason: 'runtime-unqualified' \}\);\s*\}/,
  );
  assert.match(server, /if \(systemId === 'colecovision' && !colecoCanary\) \{\s*return res\.json\(\{ enabled: false, reason: 'runtime-unqualified' \}\);/);
  assert.match(server, /if \(colecoCanary && !isPinnedColecoCanaryReady\(game, ROMS_DIR, EMULATORJS_CORES_DIR\)\)/);
  assert.match(server,
    /colecoCanary\s*\? \{ systemId: 'colecovision', coreId: 'gearcoleco-ra-casual' \}/,
  );
});

test('isolated achievement core delivery revisions bypass stale browser and IndexedDB caches', () => {
  assert.match(canary, /const CORE_DELIVERY_PATCH_MARKER = '__emuhubRetroAchievementsCoreDeliveryV1'/);
  assert.match(canary, /ISOLATED_CORE_ID_PATTERN = \/\^\[A-Za-z0-9_-\]\+-ra-casual\$\//);
  assert.match(canary, /\/emulatorjs\/cores\/reports\/\$\{encodeURIComponent\(config\.coreId\)\}\.json/);
  assert.match(canary, /cache: 'no-store'/);
  assert.match(canary, /parsed\.searchParams\.set\('corev', revision\)/);
  assert.match(canary, /installRetroAchievementsCoreArchiveRevision\(\{[\s\S]{0,120}coreId: config\.coreId,[\s\S]{0,120}buildStart/);
  assert.match(canary, /export async function prepareRetroAchievementsCoreArchiveDelivery/);
  assert.match(
    player,
    /\/-ra-casual\$\/i\.test\(launchCore\)[\s\S]{0,360}prepareRetroAchievementsCoreArchiveDelivery[\s\S]{0,160}coreId: launchCore/,
  );
  assert.match(server, /const RETROACHIEVEMENTS_CORE_DELIVERY_REVISION = 2/);
  assert.match(server, /`emuhub-ra-\$\{hash\}-delivery\$\{RETROACHIEVEMENTS_CORE_DELIVERY_REVISION\}`/);
});
