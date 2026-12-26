import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';

const root = resolve(import.meta.dirname, '..');
const playerSource = readFileSync(resolve(root, 'public', 'emulator-player.html'), 'utf8');
const wrapperSource = readFileSync(resolve(root, 'src', 'pages', 'EmulatorPlayer.tsx'), 'utf8');

test('Wolf3D shader activation keeps the working shader path and mutes only its notification', () => {
  assert.match(playerSource, /if \(systemId === 'wolf3d'\) \{/);
  assert.match(playerSource, /writeRuntimeShaderAlias\(emulator, shaderName\);/);
  assert.match(playerSource, /const toggleShader = emulator\?\.gameManager\?\.functions\?\.toggleShader;\s*if \(typeof toggleShader === 'function'\) \{\s*toggleShader\(1\);/);
});

test('Wolf3D quiet config is lane-local and does not disable shader rendering', () => {
  const quietRetroArchConfig = playerSource.slice(
    playerSource.indexOf('const QUIET_RETROARCH_CONFIG_LINES = ['),
    playerSource.indexOf('const SCUMMVM_RETROARCH_INPUT_CONFIG = ['),
  );
  assert.match(playerSource, /function armWolf3dGameManagerRetroArchPatch\(\) \{/);
  assert.match(playerSource, /installWolf3dGameManagerRetroArchPatch\('constructor-assignment'\);/);
  assert.match(playerSource, /armWolf3dGameManagerRetroArchPatch\(\);/);
  assert.match(quietRetroArchConfig, /'video_font_enable = "false"'/);
  assert.doesNotMatch(quietRetroArchConfig, /video_shader_enable\s*=\s*"false"/);
  assert.match(wrapperSource, /v405-quake-shader-sublanes/);
});
