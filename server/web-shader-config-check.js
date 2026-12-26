const WEB_SHADER_DEFAULTS = Object.freeze({
  neogeoaes: Object.freeze({ shader: 'crt-aperture.glslp', webgl2: true }),
  supergrafx: Object.freeze({ shader: 'crt-easymode.glslp', webgl2: true }),
});

const WEB_SHADER_RUNTIME_BLOCKS = Object.freeze({
  vic20: 'VIC-20',
});

const QUAKE2_EXPANSION_CORES = new Set(['vitaquake2-xatrix', 'vitaquake2-rogue', 'vitaquake2-zaero']);
const QUAKE_VERIFIED_PRESET_IDS = new Set(['crt-aperture', 'crt-aperture.glslp']);
const QUAKE2_VERIFIED_PRESET_IDS = new Set(['soft-crt', 'crt-easymode', 'crt-easymode.glslp']);

function shaderIsOff(value) {
  return !value || ['none', 'disabled', 'off'].includes(String(value).trim().toLowerCase());
}

function checkQuakeShaderLanes(systemId, config) {
  const games = Object.values(config.items || {}).filter(item => item && (!item.type || item.type === 'game'));
  const defaults = config.defaults;
  const targets = (games.length ? games : [{}])
    .filter(game => !shaderIsOff(game.preferred_shader || defaults.preferred_shader));
  if (!targets.length) return [];
  const lanes = targets.map(game => ({
    core: String(game.preferred_core || game.emulator || defaults.preferred_core || defaults.emulator || systemId).trim().toLowerCase(),
    shader: String(game.preferred_shader || defaults.preferred_shader).trim().toLowerCase(),
  }));
  if (systemId === 'quake') {
    return lanes.some(({ core, shader }) => core !== 'tyrquake' || !QUAKE_VERIFIED_PRESET_IDS.has(shader)) ? [{
      systemId,
      code: 'RUNTIME_SHADER_UNVERIFIED',
      detail: 'CRT Aperture was verified on the TyrQuake Web core at launch. Another core or preset is selected here and has not been verified. Your setting was kept.',
    }] : [];
  }

  const issues = [];
  if (lanes.some(({ core, shader }) => !QUAKE2_EXPANSION_CORES.has(core)
    && (core !== 'vitaquake2' || !QUAKE2_VERIFIED_PRESET_IDS.has(shader)))) {
    issues.push({
      systemId,
      code: 'RUNTIME_SHADER_UNVERIFIED',
      detail: 'CRT Easymode was verified on the base VitaQuake II Web core. Another core or preset is selected here and has not been verified. Your setting was kept.',
    });
  }
  if (lanes.some(({ core }) => QUAKE2_EXPANSION_CORES.has(core))) {
    issues.push({
      systemId,
      code: 'RUNTIME_SUPPRESSES_SHADER',
      detail: 'The Quake II expansion cores do not apply gameplay shaders on Web. Your saved settings were kept.',
    });
  }
  return issues;
}

function markWebShaderUserChoice(previous, next) {
  if (!next?.defaults || typeof next.defaults !== 'object') return next;
  const before = previous?.defaults || {};
  if (before._preferred_shader_user_set === true) next.defaults._preferred_shader_user_set = true;
  if (before._webgl2_user_set === true) next.defaults._webgl2_user_set = true;
  if (String(before.preferred_shader || 'none') !== String(next.defaults.preferred_shader || 'none')) {
    next.defaults._preferred_shader_user_set = true;
  }
  if (Boolean(before.webgl2_enabled) !== Boolean(next.defaults.webgl2_enabled)) {
    next.defaults._webgl2_user_set = true;
  }
  return next;
}

function checkWebShaderConfig(systemId, config) {
  if (!config?.defaults || typeof config.defaults !== 'object') {
    return { config, changed: [], issues: [{ systemId, code: 'MISSING_DEFAULTS' }] };
  }
  const defaults = config.defaults;
  const recommended = WEB_SHADER_DEFAULTS[systemId];
  const changed = [];
  const issues = [];
  const next = { ...config, defaults: { ...defaults } };
  if (recommended && shaderIsOff(defaults.preferred_shader)) {
    if (defaults._preferred_shader_user_set === true) {
      issues.push({ systemId, code: 'USER_DISABLED_SHADER' });
    } else {
      next.defaults.preferred_shader = recommended.shader;
      changed.push('preferred_shader');
    }
  }
  if (recommended && !shaderIsOff(next.defaults.preferred_shader)
    && next.defaults.preferred_shader === recommended.shader
    && recommended.webgl2 && next.defaults.webgl2_enabled !== true) {
    if (defaults._webgl2_user_set === true) {
      issues.push({ systemId, code: 'USER_DISABLED_WEBGL2' });
    } else {
      next.defaults.webgl2_enabled = true;
      changed.push('webgl2_enabled');
    }
  }
  const runtimeBlock = WEB_SHADER_RUNTIME_BLOCKS[systemId];
  const hasRequestedShader = runtimeBlock && (!shaderIsOff(next.defaults.preferred_shader)
    || Object.values(config.items || {}).some((game) => !shaderIsOff(game?.preferred_shader)));
  if (hasRequestedShader) {
    issues.push({
      systemId,
      code: 'RUNTIME_SUPPRESSES_SHADER',
      detail: `${runtimeBlock} Web gameplay ignores the saved shader. The preset is retained and its file is checked, but Check Configuration cannot repair a player renderer. Keep this warning until a playable game proves the shader works in a normal launch.`,
    });
  }
  if (systemId === 'quake' || systemId === 'quake2') {
    issues.push(...checkQuakeShaderLanes(systemId, next));
  }
  return { config: changed.length ? next : config, changed, issues };
}

module.exports = { WEB_SHADER_DEFAULTS, checkWebShaderConfig, markWebShaderUserChoice };
