'use strict';

const SHADER_ALIASES = Object.freeze({
  'soft-crt': 'crt-easymode.glslp',
  'crt-easymode': 'crt-easymode.glslp',
  'crt-geom': 'crt-geom.glslp',
});

const NATIVE_ONLY_SYSTEMS = new Set([
  '3ds', 'ps2', 'ps3', 'switch', 'switch2', 'vita', 'wii', 'wiiu', 'xbox', 'xbox360',
]);

function isRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function selectedShader(value) {
  const shader = String(value || '').trim();
  return shader && !['none', 'disabled', 'off'].includes(shader.toLowerCase()) ? shader : '';
}

function resolveShader(value, catalog) {
  const shader = selectedShader(value);
  if (!shader) return '';
  const candidate = SHADER_ALIASES[shader] || shader;
  if (catalog?.[candidate]) return candidate;
  if (!candidate.endsWith('.glslp') && catalog?.[`${candidate}.glslp`]) return `${candidate}.glslp`;
  return null;
}

function isSourceOnlySystemConfig(systemId, config) {
  return systemId === 'switch2' && isRecord(config?.defaults) && config.items === undefined;
}

function checkSystemConfig(systemId, config, { expectedEmulator, expectedCore, shaderCatalog } = {}) {
  const issues = [];
  const changed = [];
  if (!isRecord(config) || !isRecord(config.defaults) || !isRecord(config.items)) {
    return { config, changed, issues: [{ code: 'INVALID_CONFIG_SHAPE', detail: 'Expected defaults and items objects.' }] };
  }
  if (config.root !== systemId) {
    issues.push({ code: 'CONFIG_ROOT_MISMATCH', detail: `Config root is ${String(config.root)}; expected ${systemId}.` });
  }
  const next = { ...config, defaults: { ...config.defaults } };
  if (expectedEmulator && next.defaults.emulator !== expectedEmulator) {
    next.defaults.emulator = expectedEmulator;
    changed.push('defaults.emulator');
  }
  if (expectedCore && !String(next.defaults.preferred_core || '').trim()) {
    next.defaults.preferred_core = expectedCore;
    changed.push('defaults.preferred_core');
  }
  for (const key of ['webgl2_enabled', 'threads', 'vsync_enabled']) {
    const value = next.defaults[key];
    if (value === 'true' || value === 'false') {
      next.defaults[key] = value === 'true';
      changed.push(`defaults.${key}`);
    } else if (value !== undefined && value !== null && typeof value !== 'boolean') {
      issues.push({ code: 'INVALID_BOOLEAN_SETTING', detail: `${key} must be a boolean.` });
    }
  }
  if (next.defaults.core_options !== undefined && !isRecord(next.defaults.core_options)) {
    issues.push({ code: 'INVALID_CORE_OPTIONS', detail: 'defaults.core_options must be an object.' });
  }
  if (next.defaults.bios_files !== undefined && !Array.isArray(next.defaults.bios_files)) {
    issues.push({ code: 'INVALID_BIOS_FILES', detail: 'defaults.bios_files must be an array.' });
  }

  if (!NATIVE_ONLY_SYSTEMS.has(systemId) && shaderCatalog) {
    const shaders = new Map();
    const addShader = (value, location) => {
      const shader = selectedShader(value);
      if (shader && !shaders.has(shader)) shaders.set(shader, location);
    };
    addShader(next.defaults.preferred_shader, 'defaults');
    for (const [gameKey, game] of Object.entries(config.items)) {
      if (!isRecord(game)) {
        issues.push({ code: 'INVALID_GAME_ENTRY', detail: `Game entry ${gameKey} is not an object.` });
        continue;
      }
      addShader(game.preferred_shader, `game ${gameKey}`);
    }
    for (const [shader, location] of shaders) {
      if (resolveShader(shader, shaderCatalog) === null) {
        issues.push({ code: 'SHADER_NOT_INSTALLED', detail: `${location} selects ${shader}, which is absent from the installed Web shader catalog.` });
      }
    }
  }
  return { config: changed.length ? next : config, changed, issues };
}

module.exports = { checkSystemConfig, isSourceOnlySystemConfig, resolveShader, NATIVE_ONLY_SYSTEMS };
