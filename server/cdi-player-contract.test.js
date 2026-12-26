const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const playerSource = fs.readFileSync(
  path.resolve(__dirname, '../public/cdi-player.html'),
  'utf8',
);
const wrapperSource = fs.readFileSync(
  path.resolve(__dirname, '../src/pages/EmulatorPlayer.tsx'),
  'utf8',
);

test('CD-i preserves its non-threaded core and bypasses generic startup shader retries', () => {
  assert.match(playerSource, /THREAD_DISABLED_BY_DEFAULT_SYSTEMS = new Set\(\['cdi'\]\)/);
  assert.match(
    playerSource,
    /const postBootRuntimeShader = \(systemId === 'msx' \|\| systemId === 'msx2'\)/,
  );
  assert.doesNotMatch(
    playerSource,
    /const postBootRuntimeShader = \([^\n]*systemId === 'cdi'/,
  );
});

test('CD-i selects the saved shader once after real frame progress', async () => {
  const selection = playerSource.match(
    /const cdiSavedShaderAttempts = new WeakSet\(\);[\s\S]*?\n {6}function scheduleCdiSavedShader\([^\n]+\n[\s\S]*?\n {6}\}/,
  );
  assert.ok(selection, 'expected dedicated saved-shader helper');
  for (const scenario of ['configured', 'disabled', 'stalled', 'other core', 'manual change', 'missing asset', 'replaced during fetch']) {
    const queue = [];
    const calls = [];
    let frame = 7;
    let finishCatalog;
    const prefs = { shader: 'disabled' };
    const shader = scenario === 'disabled' ? 'disabled' : 'crt-aperture.glslp';
    const emulator = {
      started: true,
      paused: false,
      allSettings: prefs,
      config: { shaders: { 'crt-aperture.glslp': {} } },
      gameManager: { functions: { getFrameNum: () => frame } },
      getCore: () => scenario === 'other core' ? 'fceumm' : 'same_cdi',
      changeSettingOption: (...args) => calls.push(args),
    };
    const window = { EJS_emulator: emulator, setTimeout: (cb) => queue.push(cb) };
    const context = vm.createContext({
      emulator, window, shader,
      document: { hidden: false },
      loadRuntimeShaderCatalog: () => new Promise((resolve) => { finishCatalog = resolve; }),
      ensureRuntimeShaderCatalog: () => true,
      installBinarySafeRuntimeShaderWriter: () => true,
      console: { info() {}, warn() {} },
    });
    vm.runInContext(`${selection[0]}\nscheduleCdiSavedShader(emulator, shader, 'canary');\nscheduleCdiSavedShader(emulator, shader, 'canary');`, context);
    queue.shift()?.();
    assert.deepEqual(calls, [], scenario);
    if (scenario !== 'stalled') frame = 132;
    if (scenario === 'manual change') prefs.shader = 'crt-zfast.glslp';
    queue.shift()?.();
    if (scenario === 'replaced during fetch') window.EJS_emulator = {};
    finishCatalog?.(scenario !== 'missing asset');
    await new Promise(setImmediate);
    const expected = ['configured', 'disabled'].includes(scenario) ? [['shader', shader, true]] : [];
    assert.deepEqual(calls, expected, scenario);
  }
});

test('CD-i uses a dedicated cache revision and rejects dim scanline-only readiness', () => {
  assert.match(wrapperSource, /v437-cdi-safe-no-postboot-shader/);
  assert.match(wrapperSource, /const paintedPixelFloor = systemId === 'cdi' \? 96 : 24/);
});

test('CD-i heals a persisted threaded selection before the core loads', () => {
  const game = 'Alice in Wonderland';
  const url = '/api/cd-launch/cdi/Alice%20in%20Wonderland%20(USA).chd';
  const keys = [
    `ejs-1-same_cdi-${game}-settings`,
    `ejs-1-same_cdi-${url}-settings`,
    'ejs-1-fceumm-Other title-settings',
  ];
  const initial = JSON.stringify({ settings: { ejs_threads: 'enabled', volume: 0.6 } });
  const storage = new Map(keys.map((key) => [key, initial]));
  const localStorage = {
    length: keys.length,
    key: (i) => keys[i],
    getItem: (key) => storage.get(key),
    setItem: (key, value) => storage.set(key, value),
  };
  const getHelper = (name) => {
    const match = playerSource.match(new RegExp(`^ {6}function ${name}\\([^\\n]*\\) \\{[\\s\\S]*?^ {6}\\}`, 'm'));
    assert.ok(match, `expected player helper ${name}`);
    return match[0];
  };
  const context = {
    window: { localStorage },
    console: { log() {}, warn() {} },
    normalizeStringLike: (value, fallback) => typeof value === 'string' ? value : fallback,
    game,
    url,
  };
  const helpers = ['normalizePersistedSettingsKeyToken', 'collectPersistedCoreSettingsKeys', 'syncPersistedThreadPreference'].map(getHelper);
  vm.runInNewContext([...helpers, "syncPersistedThreadPreference('same_cdi', game, url, false)"].join('\n'), context);
  assert.equal(storage.get(keys[0]), initial);
  vm.runInNewContext("syncPersistedThreadPreference('same_cdi', game, url, true)", context);
  for (const key of keys.slice(0, 2)) {
    assert.deepEqual(JSON.parse(storage.get(key)), { settings: { ejs_threads: 'disabled', volume: 0.6 } });
  }
  assert.equal(storage.get(keys[2]), initial);
  assert.match(playerSource, /if \(forceThreadsDisabledByPolicy\) \{\s*window\.EJS_defaultOptions = \{[\s\S]*?ejs_threads: 'disabled'/);
  assert.match(playerSource, /if \(forceThreadsDisabledByPolicy\) \{\s*syncPersistedThreadPreference\(\s*window\.EJS_core,\s*window\.EJS_gameName,\s*window\.EJS_gameUrl,\s*true,/);
});

test('CD-i offers one activation prompt only when the early frame count stalls', () => {
  const recovery = playerSource.match(
    /const cdiStartupRecoveryAttempts = new WeakSet\(\);[\s\S]*?\n {6}function scheduleCdiStartupActivation\([^\n]+\n[\s\S]*?\n {6}\}/,
  );
  assert.ok(recovery, 'expected startup recovery helper');
  assert.match(playerSource, /if \(systemId === 'cdi'\) \{\s*const previousOnGameStart[\s\S]*?scheduleCdiStartupActivation\(window\.EJS_emulator\)/);
  for (const scenario of ['stalled', 'advancing', 'paused', 'hidden', 'replaced', 'late', 'other core']) {
    const queue = [];
    const calls = [];
    let frame = scenario === 'late' ? 100 : 7;
    const emulator = {
      getCore: () => scenario === 'other core' ? 'fceumm' : 'same_cdi',
      started: true,
      paused: false,
      gameManager: { functions: { getFrameNum: () => frame } },
    };
    const window = { EJS_emulator: emulator, setTimeout: (cb) => queue.push(cb), clearTimeout() {} };
    let prompt;
    const document = {
      hidden: false,
      createElement: () => ({
        style: {},
        appendChild(child) { this.child = child; },
        addEventListener(_, handler) { this.click = handler; },
        remove() { this.isConnected = false; },
      }),
      body: { appendChild(element) { prompt = element; prompt.isConnected = true; } },
    };
    const context = vm.createContext({ emulator, window, document, notifyParentPlayerEvent: (event) => calls.push(event) });
    vm.runInContext(`${recovery[0]}\nscheduleCdiStartupActivation(emulator);\nscheduleCdiStartupActivation(emulator);`, context);
    queue.shift()?.();
    if (scenario === 'advancing') frame++;
    if (scenario === 'paused') emulator.paused = true;
    if (scenario === 'hidden') document.hidden = true;
    if (scenario === 'replaced') window.EJS_emulator = {};
    queue.shift()?.();
    if (scenario === 'stalled') {
      assert.equal(prompt.child.textContent, 'Click to start CD-i');
      assert.deepEqual(calls, ['cdi-activation-required']);
      frame++;
      prompt.child.click();
      assert.equal(prompt.isConnected, false);
      assert.deepEqual(calls, ['cdi-activation-required', 'game-started']);
    } else {
      assert.equal(prompt, undefined, scenario);
      assert.deepEqual(calls, [], scenario);
    }
  }
  assert.match(wrapperSource, /if \(data\.type === 'cdi-activation-required' && systemId === 'cdi'\) \{[\s\S]*?if \(event\.origin !== window\.location\.origin \|\| event\.source !== playerFrame\?\.contentWindow\) return;[\s\S]*?setPlayerRevealed\(true\)/);
});
