import { test } from 'node:test';
import assert from 'node:assert/strict';
import { configurePresentation, loadPresentation, presentationPreferences } from './presentation.mjs';

test('system/game/account presentation defaults apply without importing gameplay settings', async () => {
  const preferences = await loadPresentation({ systemId: 'nes', gameId: 'A & B (USA)' }, async (url, options) => {
    assert.equal(new URL(url, 'https://emuhub.tv').searchParams.get('gameKey'), 'A & B (USA)');
    assert.equal(options.credentials, 'same-origin');
    return { ok: true, json: async () => ({ effective: { 'video.shaderEnabled': true, 'video.shader': 'crt-aperture.glslp', 'audio.volume': 0.35, 'video.aspectRatio': '4:3', 'gameplay.cheatsEnabled': true, 'gameplay.rewindEnabled': true } }) };
  });
  assert.deepEqual(preferences, { shader: 'crt-aperture.glslp', volume: 0.35, aspect: '4:3' });
  const emu = { config: { shaders: { 'crt-aperture.glslp': 'shader' }, defaultOptions: { shader: preferences.shader } } };
  assert.equal(configurePresentation(emu, preferences), true);
  assert.equal(emu.retroarchOpts[0].default, '0');
  assert.equal(emu.config.hideSettings.includes('shader'), false);
});
test('disabled shaders and invalid values cannot enable other features', () => {
  assert.deepEqual(presentationPreferences({ 'audio.volume': 100, 'video.aspectRatio': 'bad', 'video.shader': 'crt', 'video.shaderEnabled': false }), { volume: 1, aspect: 'core', shader: 'disabled' });
  const emu = { config: { shaders: {}, defaultOptions: { shader: 'unavailable' } } };
  assert.equal(configurePresentation(emu, { aspect: 'core', shader: 'unavailable' }), false);
  assert.equal(emu.config.defaultOptions.shader, 'disabled');
});
