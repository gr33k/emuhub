'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const detectorPromise = import('../scripts/core-audit-smoke.mjs')
  .then(({ detectRetroArchOzoneMenu }) => detectRetroArchOzoneMenu);

function makePixels(width, height, color) {
  const pixels = Buffer.alloc(width * height * 3);
  for (let index = 0; index < pixels.length; index += 3) {
    pixels[index] = color[0];
    pixels[index + 1] = color[1];
    pixels[index + 2] = color[2];
  }
  return pixels;
}

function paintPixel(pixels, width, height, x, y, color) {
  const safeX = Math.max(0, Math.min(width - 1, Math.round(x)));
  const safeY = Math.max(0, Math.min(height - 1, Math.round(y)));
  const index = ((safeY * width) + safeX) * 3;
  pixels[index] = color[0];
  pixels[index + 1] = color[1];
  pixels[index + 2] = color[2];
}

test('RetroArch Ozone main menu geometry is rejected as gameplay', async () => {
  const detectRetroArchOzoneMenu = await detectorPromise;
  const width = 720;
  const height = 450;
  const pixels = makePixels(width, height, [45, 45, 45]);
  const lightGray = [205, 205, 205];
  const cyan = [15, 170, 220];

  for (let x = width * 0.03; x <= width * 0.97; x += 1) {
    paintPixel(pixels, width, height, x, height * 0.113, lightGray);
    paintPixel(pixels, width, height, x, height * 0.899, lightGray);
  }
  for (let x = width * 0.365; x <= width * 0.97; x += 1) {
    paintPixel(pixels, width, height, x, height * 0.136, cyan);
    paintPixel(pixels, width, height, x, height * 0.208, cyan);
  }
  for (let y = height * 0.136; y <= height * 0.208; y += 1) {
    paintPixel(pixels, width, height, width * 0.365, y, cyan);
    paintPixel(pixels, width, height, width * 0.97, y, cyan);
  }
  for (const yRatio of [0.17, 0.247, 0.324, 0.4, 0.478, 0.556]) {
    paintPixel(pixels, width, height, width * 0.067, height * yRatio, [0, 0, 0]);
  }

  const result = detectRetroArchOzoneMenu(pixels, width, height, 3);
  assert.equal(result.detected, true);
  assert.equal(result.score, 5);
});

test('ordinary dark game frames do not match the complete menu geometry', async () => {
  const detectRetroArchOzoneMenu = await detectorPromise;
  const width = 720;
  const height = 450;
  const pixels = makePixels(width, height, [8, 16, 24]);
  const result = detectRetroArchOzoneMenu(pixels, width, height, 3);
  assert.equal(result.detected, false);
  assert.ok(result.score < 5);
});
