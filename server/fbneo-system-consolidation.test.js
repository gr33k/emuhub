'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const repoRoot = path.join(__dirname, '..');

function read(relativePath) {
  return fs.readFileSync(path.join(repoRoot, relativePath), 'utf8');
}

function sourceBlock(source, startNeedle, endNeedle) {
  const start = source.indexOf(startNeedle);
  const end = source.indexOf(endNeedle, start);
  assert.notEqual(start, -1, `${startNeedle} is present`);
  assert.notEqual(end, -1, `${endNeedle} follows ${startNeedle}`);
  return source.slice(start, end);
}

test('FBNeo remains an Arcade core without registering a duplicate frontend system', () => {
  const systems = read('src/config/systems.ts');
  const server = read('server/server.js');

  assert.match(
    systems,
    /arcade:\s*\{[\s\S]*?altCores:\s*\[[^\]]*'fbneo'/,
    'Arcade retains FBNeo as an alternate core',
  );
  assert.doesNotMatch(
    systems,
    /\n\s*fbneo:\s*\{\s*\n\s*id:\s*'fbneo'/,
    'the frontend registry has no standalone FBNeo system',
  );

  const coreMap = sourceBlock(server, 'const CORE_MAP = {', '// EmulatorJS system IDs');
  const ejsSystems = sourceBlock(server, 'const EJS_SYSTEM_IDS = {', 'const SYSTEM_ID_ALIASES');
  const composeCategories = sourceBlock(server, 'const SYSTEM_CATEGORIES = {', '// Human-friendly names');
  const composeMeta = sourceBlock(server, 'const COMPOSE_SYSTEM_META = {', 'function hasRomsOnDisk');

  assert.doesNotMatch(coreMap, /\bfbneo:\s*'fbneo'/);
  assert.doesNotMatch(ejsSystems, /\bfbneo:\s*'arcade'/);
  assert.match(composeCategories, /arcade:\s*\{\s*label:\s*'Arcade',\s*ids:\s*\['arcade'\]\s*\}/);
  assert.doesNotMatch(composeMeta, /\n\s*fbneo:\s*\{/);
  assert.match(server, /REMOVED_SYSTEM_IDS = new Set\(\[[^\]]*'fbneo'/);
  assert.match(server, /'Final Burn Neo': 'arcade', 'FBNeo': 'arcade'/);
  assert.match(
    server,
    /const ARCADE_COMPATIBILITY_CORES = new Set\(\[[\s\S]*?'fbneo'/,
    'CRC/DAT routing still recognizes FBNeo',
  );
});

test('scanner-adjacent registries, theme defaults, and Compose expose only Arcade', () => {
  const platformIcons = read('src/config/platformIcons.ts');
  const controls = read('server/remote-control-profiles.js');
  const manifest = JSON.parse(read('public/default-theme/manifest.json'));
  const compose = read('docker-compose.yml');

  // An icon alias is not a selectable system. Check the system registry itself.
  assert.match(platformIcons, /'arcade'/);
  assert.doesNotMatch(read('src/config/systems.ts'), /^\s*['"]?fbneo['"]?:\s*\{/m);
  assert.doesNotMatch(controls, /'arcade-six':\s*\[[^\]]*'fbneo'/);
  assert.equal(manifest.systems.fbneo, undefined);
  assert.doesNotMatch(compose, /\/roms\/fbneo/);
  assert.match(compose, /\/roms\/arcade:ro/);
});

test('account services use Arcade plus the FBNeo core without a standalone FBNeo namespace', () => {
  const saveSync = read('server/save-sync.js');
  const achievements = read('server/retroachievements-support-matrix.js');

  assert.doesNotMatch(saveSync, /\n\s*fbneo:\s*Object\.freeze\(\{/);
  assert.match(
    saveSync,
    /\n\s*arcade:\s*Object\.freeze\(\{\s*cores:\s*Object\.freeze\(\[[\s\S]*?'mame2003_plus'[\s\S]*?'fbneo'[\s\S]*?'mame2000'/,
  );
  assert.doesNotMatch(achievements, /entry\('fbneo'/);
  assert.match(achievements, /entry\('arcade', 'Arcade', 'fbneo', 'FinalBurn Neo'/);
});
