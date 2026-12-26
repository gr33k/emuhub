const assert = require('node:assert/strict');
const test = require('node:test');
const { checkWebShaderConfig, markWebShaderUserChoice } = require('./web-shader-config-check');

test('repairs known-safe missing Web shader and renderer defaults', () => {
  const neo = { defaults: { preferred_shader: 'none', crt_enabled: true } };
  const result = checkWebShaderConfig('neogeoaes', neo);
  assert.deepEqual(result.changed, ['preferred_shader', 'webgl2_enabled']);
  assert.equal(result.config.defaults.preferred_shader, 'crt-aperture.glslp');
  assert.equal(result.config.defaults.webgl2_enabled, true);
  assert.equal(neo.defaults.preferred_shader, 'none');
  assert.equal(checkWebShaderConfig('supergrafx', { defaults: { preferred_shader: 'none' } }).config.defaults.preferred_shader, 'crt-easymode.glslp');
});

test('does not override an explicit user choice or unrelated systems', () => {
  const selectedNone = { defaults: { preferred_shader: 'none', _preferred_shader_user_set: true } };
  const result = checkWebShaderConfig('neogeoaes', selectedNone);
  assert.deepEqual(result.changed, []);
  assert.deepEqual(result.issues.map(issue => issue.code), ['USER_DISABLED_SHADER']);
  assert.deepEqual(checkWebShaderConfig('pce', { defaults: { preferred_shader: 'none' } }).changed, []);
});

test('records later admin choices and refuses to undo an explicit renderer choice', () => {
  const before = { defaults: { preferred_shader: 'crt-aperture.glslp', webgl2_enabled: true } };
  const after = { defaults: { preferred_shader: 'none', webgl2_enabled: false } };
  markWebShaderUserChoice(before, after);
  assert.equal(after.defaults._preferred_shader_user_set, true);
  assert.equal(after.defaults._webgl2_user_set, true);
  assert.deepEqual(checkWebShaderConfig('neogeoaes', after).changed, []);
});

test('preserves the CD-i preset without reporting that its renderer suppresses it', () => {
  const config = {
    defaults: { preferred_shader: 'crt-aperture.glslp' },
    items: { game: { preferred_shader: 'none' } },
  };
  const result = checkWebShaderConfig('cdi', config);
  assert.equal(result.config, config);
  assert.deepEqual(result.changed, []);
  assert.deepEqual(result.issues, []);
});

test('reports the currently suppressed VIC-20 shader lane', () => {
  const result = checkWebShaderConfig('vic20', {
    defaults: { preferred_shader: 'crt-aperture.glslp' }, items: {},
  });
  assert.equal(result.issues[0]?.code, 'RUNTIME_SUPPRESSES_SHADER');
  const gameOverride = checkWebShaderConfig('vic20', {
    defaults: { preferred_shader: 'none' },
    items: { game: { preferred_shader: 'crt-aperture.glslp' } },
  });
  assert.equal(gameOverride.issues[0]?.code, 'RUNTIME_SUPPRESSES_SHADER');
});

test('only TyrQuake CRT Aperture and its alias are verified at startup', () => {
  for (const shader of ['crt-aperture', 'crt-aperture.glslp']) {
    assert.deepEqual(checkWebShaderConfig('quake', {
      defaults: { preferred_core: 'tyrquake', preferred_shader: shader }, items: {},
    }).issues, []);
  }
  const result = checkWebShaderConfig('quake', {
    defaults: { preferred_core: 'tyrquake', preferred_shader: 'crt-easymode.glslp' }, items: {},
  });
  assert.equal(result.issues[0]?.code, 'RUNTIME_SHADER_UNVERIFIED');
  assert.match(result.issues[0]?.detail, /has not been verified/);
});

test('distinguishes base Quake II from expansions without repairing their settings', () => {
  const config = {
    defaults: { preferred_core: 'quake2', preferred_shader: 'soft-crt' },
    items: {
      base: { type: 'game', preferred_core: 'vitaquake2' },
      expansion: { type: 'game', emulator: 'vitaquake2-xatrix' },
    },
  };
  const result = checkWebShaderConfig('quake2', config);
  assert.equal(result.config, config);
  assert.deepEqual(result.changed, []);
  assert.deepEqual(result.issues.map(issue => issue.code), [
    'RUNTIME_SUPPRESSES_SHADER',
  ]);
  config.items.expansion.preferred_shader = 'none';
  assert.deepEqual(checkWebShaderConfig('quake2', config).issues, []);
  config.items.base.preferred_shader = 'none';
  config.items.expansion.preferred_shader = 'crt-easymode.glslp';
  assert.deepEqual(checkWebShaderConfig('quake2', config).issues.map(issue => issue.code), ['RUNTIME_SUPPRESSES_SHADER']);
});

test('only the base Quake II CRT Easymode preset and its aliases are verified', () => {
  for (const shader of ['soft-crt', 'crt-easymode', 'crt-easymode.glslp']) {
    assert.deepEqual(checkWebShaderConfig('quake2', {
      defaults: { preferred_shader: shader, preferred_core: 'vitaquake2' }, items: {},
    }).issues, []);
  }
  assert.deepEqual(checkWebShaderConfig('quake2', {
    defaults: { preferred_shader: 'soft-crt', preferred_core: 'vitaquake2' },
    items: { custom: { preferred_shader: 'crt-aperture.glslp' } },
  }).issues.map(issue => issue.code), ['RUNTIME_SHADER_UNVERIFIED']);
});

test('does not report disabled Quake games or treat folders as games', () => {
  for (const systemId of ['quake', 'quake2']) {
    const result = checkWebShaderConfig(systemId, {
      defaults: { preferred_shader: 'crt-aperture.glslp' },
      items: { off: { type: 'game', preferred_shader: 'none' }, folder: { type: 'folder' } },
    });
    assert.deepEqual(result.changed, []);
    assert.deepEqual(result.issues, []);
  }
});

test('retains an unverified warning when the Quake II default core is unresolved', () => {
  const result = checkWebShaderConfig('quake2', {
    defaults: { preferred_core: 'quake2', preferred_shader: 'soft-crt' },
  });
  assert.deepEqual(result.issues.map(issue => issue.code), ['RUNTIME_SHADER_UNVERIFIED']);
});

test('does not flag the restored C64 runtime shader lane', () => {
  const result = checkWebShaderConfig('c64', {
    defaults: { preferred_shader: 'crt-easymode.glslp' }, items: {},
  });
  assert.deepEqual(result.changed, []);
  assert.deepEqual(result.issues, []);
});
