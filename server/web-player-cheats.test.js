const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const projectRoot = path.resolve(__dirname, '..');
const helperSource = fs.readFileSync(path.join(projectRoot, 'public/emuhub-player-cheats.js'), 'utf8');
const serverSource = fs.readFileSync(path.join(projectRoot, 'server/server.js'), 'utf8');
const playerDocuments = [
  'emulator-player.html',
  '3do-player.html',
  'segacd-player.html',
  'cdi-player.html',
  'pcecd-player.html',
  'quake-player.html',
  'pcfx-player.html',
  'dreamcast-player.html',
  'dolphin-player.html',
];

function createRuntime(fetchImpl, search = '') {
  const runtime = {
    URLSearchParams,
    fetch: fetchImpl,
    location: { search },
    setTimeout(callback) { callback(); return 1; },
  };
  runtime.window = runtime;
  vm.runInNewContext(helperSource, runtime, { filename: 'emuhub-player-cheats.js' });
  return runtime;
}

test('web-player route resolves the configured game and enforces effective cheat preferences', () => {
  assert.match(serverSource, /server\.get\('\/api\/player\/cheats'/);
  assert.match(serverSource, /resolveAccountRuntimeGame\(req\.query\?\.systemId, req\.query\?\.gameKey\)/);
  assert.match(serverSource, /buildRemoteEffectivePreferences\(auth,/);
  assert.match(serverSource, /preferences\.effective\?\.\['gameplay\.cheatsEnabled'\] === true/);
  assert.match(serverSource, /fetchRemoteCheatsForGame\(CONFIG_DIR,/);
  assert.match(serverSource, /bootstrapCatalog: false/);
  assert.match(serverSource, /enabled: false,[\s\S]{0,260}cheats: \[\]/);
  assert.match(
    serverSource,
    /slugifyRemoteGameId\(candidate\) === normalized[\s\S]{0,180}slugifyRemoteGameId\(title\) === normalized/,
    'player slugs must resolve exact configured display titles as well as raw file keys',
  );
});

test('every EmulatorJS document starts the shared embedded cheat loader', () => {
  for (const fileName of playerDocuments) {
    const source = fs.readFileSync(path.join(projectRoot, 'public', fileName), 'utf8');
    assert.match(source, /<script src="\/emuhub-player-cheats\.js"><\/script>/, fileName);
    assert.match(source, /EmuHubPlayerCheats\?\.load\(\{ systemId, gameKey: gameSlug \}\)/, fileName);
    assert.ok(
      source.indexOf('EmuHubPlayerCheats?.load') < source.indexOf('emulatorjs/loader.js'),
      `${fileName} must start catalog loading before EmulatorJS`,
    );
  }
});

test('attached database cheats become permanent EmulatorJS switches and preserve manual entries', async () => {
  const runtime = createRuntime(async () => ({
    ok: true,
    async json() {
      return {
        enabled: true,
        game: { systemId: 'nes', gameKey: 'Legend of Zelda, The (USA) (Rev A)' },
        cheats: [
          { id: 'one', title: 'Infinite Bombs', code: 'SZNZVOVK', source: 'gamehacking' },
          { id: 'two', title: 'Start With 8 Hearts', code: 'YYKPOYZZ', source: 'gamehacking' },
          { id: 'two', title: 'Duplicate ID', code: 'IGNORED', source: 'gamehacking' },
          { id: 'placeholder', title: 'Needs value ??', code: 'ABCD??', source: 'custom' },
        ],
      };
    },
  }));
  runtime.EJS_emulator = {
    started: true,
    gameManager: {},
    cheats: [
      { desc: 'Infinite Bombs', code: 'SZNZVOVK', checked: true, is_permanent: true },
      { desc: 'My manual cheat', code: 'MANUAL', checked: false, is_permanent: false },
      { desc: 'Stale catalog cheat', code: 'STALE', checked: true, is_permanent: true },
    ],
    allSettings: {},
    settings: {},
    updateCheatUI() { this.updated = true; },
    saveSettings() { this.saved = true; },
  };

  const result = await runtime.EmuHubPlayerCheats.load({ systemId: 'nes', gameKey: 'legend-of-zelda' });

  assert.equal(result.enabled, true);
  assert.equal(result.count, 2);
  assert.deepEqual(Array.from(runtime.EJS_cheats, (entry) => Array.from(entry)), [
    ['Infinite Bombs', 'SZNZVOVK'],
    ['Start With 8 Hearts', 'YYKPOYZZ'],
  ]);
  assert.equal(runtime.EJS_emulator.cheats.length, 3);
  assert.equal(runtime.EJS_emulator.cheats[0].checked, true);
  assert.equal(runtime.EJS_emulator.cheats[0].is_permanent, true);
  assert.equal(runtime.EJS_emulator.cheats[2].desc, 'My manual cheat');
  assert.equal(runtime.EJS_emulator.cheats.some((entry) => entry.code === 'STALE'), false);
  assert.equal(runtime.EJS_emulator.updated, true);
  assert.equal(runtime.EJS_emulator.saved, true);
});

test('disabled cheat policy clears catalog and manual runtime entries without an error response', async () => {
  const runtime = createRuntime(async () => ({
    ok: true,
    async json() { return { enabled: false, cheats: [] }; },
  }));
  runtime.EJS_emulator = {
    started: true,
    gameManager: {},
    cheats: [{ desc: 'Manual', code: 'CODE', checked: true, is_permanent: false }],
    updateCheatUI() { this.updated = true; },
    saveSettings() { this.saved = true; },
  };

  const result = await runtime.EmuHubPlayerCheats.load({ systemId: 'snes', gameKey: 'test-game' });

  assert.equal(result.enabled, false);
  assert.deepEqual(Array.from(runtime.EJS_cheats), []);
  assert.deepEqual(Array.from(runtime.EJS_emulator.cheats), []);
  assert.equal(runtime.EJS_emulator.updated, true);
});

test('native remote sessions stay on the existing iOS cheat bridge', async () => {
  let requests = 0;
  const runtime = createRuntime(async () => {
    requests += 1;
    return { ok: true, async json() { return {}; } };
  }, '?remoteSession=session-1&remoteLaunchToken=token-1');

  const result = await runtime.EmuHubPlayerCheats.load({ systemId: 'nes', gameKey: 'game' });

  assert.equal(result.skipped, 'remote-session');
  assert.equal(requests, 0);
});

test('catalog synchronization waits for the real EmulatorJS start boundary', async () => {
  const runtime = createRuntime(async () => ({
    ok: true,
    async json() {
      return {
        enabled: true,
        cheats: [{ id: 'one', title: 'Infinite lives', code: 'AAAAAA' }],
      };
    },
  }));
  let updates = 0;
  runtime.EJS_emulator = {
    started: false,
    gameManager: {},
    cheats: [],
    allSettings: {},
    settings: {},
    updateCheatUI() { updates += 1; },
  };

  const result = await runtime.EmuHubPlayerCheats.load({ systemId: 'nes', gameKey: 'test-game' });

  assert.equal(result.enabled, true);
  assert.equal(updates, 0);
  assert.equal(runtime.__emuhubPlayerCheats.runtimeSynchronized, false);
});

test('an unsupported native cheat callback cannot escape as an uncaught runtime error', async () => {
  const runtime = createRuntime(async () => ({
    ok: true,
    async json() {
      return {
        enabled: true,
        cheats: [{ id: 'one', title: 'Infinite lives', code: 'AAAAAA' }],
      };
    },
  }));
  runtime.EJS_emulator = {
    started: true,
    gameManager: {},
    cheats: [],
    allSettings: {},
    settings: {},
    updateCheatUI() { throw new WebAssembly.RuntimeError('function signature mismatch'); },
  };

  const result = await runtime.EmuHubPlayerCheats.load({ systemId: 'nes', gameKey: 'test-game' });

  assert.equal(result.enabled, true);
  assert.equal(runtime.__emuhubPlayerCheats.runtimeSynchronized, false);
});

test('Hardcore suppression clears existing cheats and wins a late catalog race', async () => {
  let resolveCatalog;
  const runtime = createRuntime(() => new Promise((resolve) => { resolveCatalog = resolve; }));
  runtime.EJS_emulator = {
    started: true,
    gameManager: {},
    cheats: [{ desc: 'Manual', code: 'CODE', checked: true }],
    allSettings: { cheats: [{ desc: 'Manual', code: 'CODE', checked: true }] },
    settings: { cheats: [{ desc: 'Manual', code: 'CODE', checked: true }] },
    updateCheatUI() { this.updated = true; },
    saveSettings() { this.saved = true; },
  };

  const pendingLoad = runtime.EmuHubPlayerCheats.load({ systemId: 'nes', gameKey: 'test-game' });
  const suppressed = runtime.EmuHubPlayerCheats.disableForHardcore();
  assert.equal(suppressed.enabled, false);
  assert.equal(suppressed.hardcoreSuppressed, true);
  assert.deepEqual(Array.from(runtime.EJS_emulator.cheats), []);

  resolveCatalog({
    ok: true,
    async json() {
      return {
        enabled: true,
        cheats: [{ id: 'one', title: 'Infinite lives', code: 'AAAAAA' }],
      };
    },
  });
  const result = await pendingLoad;
  assert.equal(result.enabled, false);
  assert.equal(result.hardcoreSuppressed, true);
  assert.equal(result.count, 1);
  assert.deepEqual(Array.from(runtime.EJS_cheats), []);
  assert.deepEqual(Array.from(runtime.EJS_emulator.cheats), []);
});

test('the shared player applies Hardcore suppression before EmulatorJS starts', () => {
  for (const fileName of ['emulator-player.html', '3do-player.html', 'segacd-player.html', 'pcecd-player.html', 'pcfx-player.html']) {
    const source = fs.readFileSync(path.join(projectRoot, 'public', fileName), 'utf8');
    assert.match(source, /retroAchievementsCanarySession\.mode === 'hardcore'/, fileName);
    assert.match(source, /EmuHubPlayerCheats\?\.disableForHardcore\?\.\(\)/, fileName);
  }
});
