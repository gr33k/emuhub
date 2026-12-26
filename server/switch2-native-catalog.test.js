'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { shouldExposeIOSPlayBetaSystem } = require('./ios-play-canary');

const root = path.resolve(__dirname, '..');
const read = (relativePath) => fs.readFileSync(path.join(root, relativePath), 'utf8');

test('Switch 2 has its own native-beta registry and ScreenScraper mapping', () => {
  const systems = read('src/config/systems.ts');
  const server = read('server/server.js');
  assert.match(systems, /switch2:\s*\{\s*id:\s*'switch2',\s*name:\s*'Nintendo Switch 2'/);
  assert.match(systems, /retroarchCore:\s*'eglantineps5'[\s\S]*?releaseStatus:\s*'beta',\s*nativeOnly:\s*true/);
  assert.match(server, /switch2:\s*296/);
  assert.match(server, /switch2:\s*new Set\(\['\.nsp', '\.xci'\]\)/);
  assert.match(server, /systemId === 'switch2' \? countSwitch2Packages\(romDir\)/);
  assert.match(server, /entry\.isFile\(\) && entry\.name\.toLowerCase\(\)\.endsWith\('\.nup'\)/);
  assert.equal(shouldExposeIOSPlayBetaSystem({ headers: { 'x-emuhub-client': 'ps5-native' } }, 'switch2'), true);
  assert.equal(shouldExposeIOSPlayBetaSystem({ headers: { 'x-emuhub-client': 'desktop-native' } }, 'switch2'), false);
});

test('Switch 2 art is bundled at expected wheel and admin sizes', () => {
  for (const [relativePath, width, height] of [
    ['public/default-theme/icons/switch2.png', 32, 32],
    ['public/default-theme/main/logos/switch2.png', 600, 300],
    ['public/default-theme/main/backgrounds/switch2.png', 1672, 941],
  ]) {
    const png = fs.readFileSync(path.join(root, relativePath));
    assert.equal(png.subarray(0, 8).toString('hex'), '89504e470d0a1a0a');
    assert.equal(png.readUInt32BE(16), width);
    assert.equal(png.readUInt32BE(20), height);
  }
  assert.match(read('src/config/platformIcons.ts'), /'switch2'/);
});

test('admin surfaces expose catalog state without desktop-provider controls', () => {
  const config = read('src/pages/admin/ConfigManager.tsx');
  assert.match(config, /NATIVE_CATALOG_ONLY_SYSTEM_IDS\s*=\s*\['switch2'\]/);
  assert.match(config, /Native beta . direct NUP/);
  assert.match(read('src/pages/admin/CheatManager.tsx'), /Switch 2 cheats are not active yet/);
  assert.match(read('src/pages/admin/RomScanner.tsx'), /Catalog only \/ PS5 beta/);
  assert.match(read('src/pages/admin/RomScanner.tsx'), /r\.systemId === 'switch2' && r\.romCount === 0 \? 'Catalog only \/ PS5 beta' : 'Native client Beta'/);
  assert.match(read('src/pages/admin/AdminDashboard.tsx'), /'switch2'/);
  assert.match(read('docker-compose.yml'), /\.\/roms\/switch2:\/roms\/switch2:ro/);
});
