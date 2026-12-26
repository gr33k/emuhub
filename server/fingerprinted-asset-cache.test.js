const assert = require('node:assert/strict');
const test = require('node:test');
const { isFingerprintedBuildAsset } = require('./fingerprinted-asset-cache');

test('caches only fingerprinted frontend build assets', () => {
  for (const file of [
    '/assets/index-D0Al7Is_.js',
    '/assets/index-C-aARCNp.css',
    '/assets/retro-paradise-A1b2C3d4.webp',
    '/assets/press-start-Q1w2E3r4.woff2',
  ]) assert.equal(isFingerprintedBuildAsset(file), true, file);

  for (const file of [
    '/index.html',
    '/help',
    '/assets/index.js',
    '/assets/retro-paradise-lockup.webp',
    '/data/main/logos/snes.png',
    '/roms/snes/game.zip',
    '/emulatorjs/cores/snes9x.wasm',
    '/assets/admin/AdminDashboard-A1b2C3d4.js',
  ]) assert.equal(isFingerprintedBuildAsset(file), false, file);
});
