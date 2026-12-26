'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
const { checkSystemConfig, isSourceOnlySystemConfig, resolveShader } = require('./system-config-check');

const shaderCatalog = {
  'crt-easymode.glslp': {},
  'crt-aperture.glslp': {},
  'crt-geom.glslp': {},
};

test('repairs only unambiguous system fields and preserves preferences', () => {
  const original = {
    root: 'arcade',
    defaults: {
      emulator: 'wrong', preferred_core: '', preferred_shader: 'crt-aperture.glslp',
      webgl2_enabled: 'true', _preferred_shader_user_set: true,
    },
    items: { game: { preferred_shader: 'disabled' } },
  };
  const result = checkSystemConfig('arcade', original, {
    expectedEmulator: 'arcade', expectedCore: 'mame2003_plus', shaderCatalog,
  });
  assert.deepEqual(result.changed, ['defaults.emulator', 'defaults.preferred_core', 'defaults.webgl2_enabled']);
  assert.deepEqual(result.issues, []);
  assert.equal(result.config.defaults._preferred_shader_user_set, true);
  assert.equal(original.defaults.emulator, 'wrong');
});

test('resolves installed shader aliases and reports unavailable presets', () => {
  assert.equal(resolveShader('soft-crt', shaderCatalog), 'crt-easymode.glslp');
  assert.equal(resolveShader('crt-geom', shaderCatalog), 'crt-geom.glslp');
  const result = checkSystemConfig('nes', {
    root: 'nes', defaults: { preferred_shader: 'missing.glslp' }, items: {},
  }, { shaderCatalog });
  assert.equal(result.issues[0].code, 'SHADER_NOT_INSTALLED');
});

test('does not misclassify native-only shader preferences', () => {
  const result = checkSystemConfig('3ds', {
    root: '3ds', defaults: { preferred_shader: 'native-shader' }, items: {},
  }, { shaderCatalog });
  assert.deepEqual(result.issues, []);
});

test('fails closed on malformed config and mismatched roots', () => {
  assert.equal(checkSystemConfig('nes', { defaults: {}, items: [] }).issues[0].code, 'INVALID_CONFIG_SHAPE');
  assert.equal(checkSystemConfig('nes', { root: 'snes', defaults: {}, items: {} }).issues[0].code, 'CONFIG_ROOT_MISMATCH');
});

test('recognizes only the Switch 2 theme-only native catalog stub', () => {
  const stub = { defaults: { video_position: 'left:25vw' } };
  assert.equal(isSourceOnlySystemConfig('switch2', stub), true);
  assert.equal(isSourceOnlySystemConfig('switch', stub), false);
  assert.equal(isSourceOnlySystemConfig('switch2', { defaults: {}, items: [] }), false);
});

test('scan merge keeps WebGL2 and explicit user shader choices', () => {
  const serverPath = process.env.EMUHUB_CONFIG_SERVER_SOURCE || path.join(__dirname, 'server.js');
  const source = fs.readFileSync(serverPath, 'utf8');
  const merge = source.match(/function mergeSavedConfigWithFresh\([\s\S]*?\nfunction enforceMsxDefaultFloor/);
  assert.ok(merge, 'config merge function must exist');
  const mergeSource = merge[0].slice(0, merge[0].lastIndexOf('\nfunction enforceMsxDefaultFloor'));
  const mergeConfigs = vm.runInNewContext(`${mergeSource}\nmergeSavedConfigWithFresh`, {
    enforceWolf3dDefaultFloor: (value) => value,
    enforceMsxDefaultFloor: (value) => value,
    shouldDefaultThreadsForSystem: () => false,
  });
  const saved = {
    root: 'neogeoaes', defaults: {
      preferred_shader: 'none', _preferred_shader_user_set: true,
      webgl2_enabled: false, _webgl2_user_set: true, threads: false,
    }, items: {},
  };
  const fresh = {
    root: 'neogeoaes', defaults: {
      preferred_shader: 'crt-aperture.glslp', webgl2_enabled: true, threads: true,
    }, items: {},
  };
  const merged = mergeConfigs(saved, fresh);
  assert.equal(merged.defaults.preferred_shader, 'none');
  assert.equal(merged.defaults._preferred_shader_user_set, true);
  assert.equal(merged.defaults.webgl2_enabled, false);
  assert.equal(merged.defaults._webgl2_user_set, true);
  assert.equal(merged.defaults.threads, false);
});
