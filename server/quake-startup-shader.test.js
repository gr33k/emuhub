import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const playerPath = process.env.QUAKE_PLAYER || new URL('../public/quake-player.html', import.meta.url);
const player = fs.readFileSync(playerPath, 'utf8');
const start = player.indexOf('function installQuakeStartupShaderBridge()');
const end = player.indexOf('function writeRuntimeRetroArchConfigFile(', start);
assert.ok(start >= 0 && end > start && player.includes('installQuakeStartupShaderBridge();'));

function setup({ systemId = 'quake', core = 'tyrquake', shader = 'crt-aperture.glslp', write = true, native = false, abort = false } = {}) {
  const window = { EJS_core: core, __emuhubStartupRuntimeShader: shader };
  const writes = [];
  const launches = [];
  const warnings = [];
  const emulator = {};
  const module = {
    ...(native ? { _shader_enable() {} } : {}),
    FS: { analyzePath: () => ({ exists: writes.length > 0 }) },
    callMain(argv) {
      assert.equal(this, module);
      launches.push([...argv]);
      if (abort) throw Error('guest abort');
      return 42;
    },
  };
  vm.runInNewContext(`${player.slice(start, end)}; installQuakeStartupShaderBridge();`, {
    window, systemId,
    console: { warn: (...args) => warnings.push(args) },
    getRuntimeRetroArchConfig: () => 'video_driver = "gl"',
    appendOrReplaceRetroArchConfigLines: (config, lines) => `${config}\n${lines.join('\n')}`,
    writeRuntimeShaderAlias: (owner, name) => {
      assert.equal(owner, emulator);
      if (write instanceof Error) throw write;
      if (write) writes.push(name);
      return write;
    },
  });
  class GameManager {
    getRetroArchCfg() { return 'unchanged_input = "true"'; }
  }
  window.EJS_GameManager = GameManager;
  const manager = Object.assign(new GameManager(), { Module: module, EJS: emulator });
  return { module, config: manager.getRetroArchCfg(), manager, writes, launches, window, warnings };
}

test('legacy TyrQuake stages the selected shader before one main call without changing content or input config', () => {
  const run = setup();
  assert.match(run.config, /unchanged_input = "true"\nvideo_driver = "gl"/);
  run.manager.getRetroArchCfg();
  assert.equal(run.module.callMain(['/Quake.zip']), 42);
  assert.deepEqual(run.writes, ['crt-aperture.glslp']);
  assert.deepEqual(run.launches, [['--set-shader', '/shader/shader.glslp', '/Quake.zip']]);
  assert.equal(run.window.__emuhubQuakeStartupShaderPath, '/shader/shader.glslp');
});

test('off, other systems, and native command-capable runtimes are unchanged', () => {
  for (const options of [{ shader: '' }, { shader: 'disabled' }, { systemId: 'quake2' }, { core: 'other' }, { native: true }]) {
    const run = setup(options);
    run.module.callMain(['/Quake.zip']);
    assert.equal(run.config, 'unchanged_input = "true"');
    assert.deepEqual(run.writes, []);
    assert.deepEqual(run.launches, [['/Quake.zip']]);
  }
});

test('no asset, an asset write failure, or a caller-provided preset never causes a second start', () => {
  for (const write of [false, Error('FS refused')]) {
    const run = setup({ write });
    run.module.callMain(['/Quake.zip']);
    assert.deepEqual(run.launches, [['/Quake.zip']]);
    assert.equal(run.window.__emuhubQuakeStartupShaderPath, undefined);
    assert.equal(run.warnings.length, Number(write instanceof Error));
  }
  const run = setup();
  run.module.callMain(['--set-shader', '/explicit.glslp', '/Quake.zip']);
  assert.deepEqual(run.launches, [['--set-shader', '/explicit.glslp', '/Quake.zip']]);
  assert.deepEqual(run.writes, []);
});

test('a guest abort propagates without retrying unshaded', () => {
  const run = setup({ abort: true });
  assert.throws(() => run.module.callMain(['/Quake.zip']), /guest abort/);
  assert.equal(run.launches.length, 1);
});
