import { expect, it } from 'vitest';
import { frameViewport, isHandheldBezel } from './frameViewport';
import { getRuntimeShaderPresets, getRuntimeShaderPresetValue } from '../config/shaders';

it('uses small trophies only while a handheld bezel is visible', () => {
  for (const system of ['gb', 'gbc', 'gba', 'nds', 'segaGG', 'lynx', 'ngp', 'ws', 'psp']) {
    expect(isHandheldBezel(system, true)).toBe(true);
    expect(isHandheldBezel(system, false)).toBe(false);
  }
  expect(isHandheldBezel('snes', true)).toBe(false);
  expect(isHandheldBezel('segaMD', true)).toBe(false);
});

const top = { x: 1296, y: 143, width: 1248, height: 920 };
const bottom = { ...top, y: 1107, height: 909 };
const ds = { url: '/data/nds/frame.png', width: 3840, height: 2160, openings: [top, bottom] };

it('fits both stacked DS screens and rejects invalid layouts', () => {
  const union = { ...ds, openings: [{ ...top, height: 1873 }] };
  expect(frameViewport(ds, 'nds')).toBeDefined();
  expect(frameViewport(ds, 'nds')).toEqual(frameViewport(union));
  expect(frameViewport(ds, 'gb')).toBeUndefined();
  for (const y of [0, 500, 1300, NaN]) {
    expect(frameViewport({ ...ds, openings: [top, { ...bottom, y }] }, 'nds')).toBeUndefined();
  }
});

it('ranks GBA presets first without losing shared native or Web choices', () => {
  const standard = getRuntimeShaderPresets().map(getRuntimeShaderPresetValue);
  const gba = getRuntimeShaderPresets('gba').map(getRuntimeShaderPresetValue);
  expect(gba.slice(0, 2)).toEqual(['none', 'gba-color.glslp']);
  expect(gba.sort()).toEqual(standard.sort());
});
