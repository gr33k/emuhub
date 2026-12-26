const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const root = path.resolve(__dirname, '..');
const read = (relativePath) => fs.readFileSync(path.join(root, relativePath), 'utf8');
const serverSource = read('server/server.js');
const apiSource = read('src/config/api.ts');
const emulatorPlayerSource = read('src/pages/EmulatorPlayer.tsx');

const playerDocuments = [
  'public/emulator-player.html',
  'public/3do-player.html',
  'public/cdi-player.html',
  'public/dreamcast-player.html',
  'public/pcecd-player.html',
  'public/pcfx-player.html',
  'public/quake-player.html',
  'public/segacd-player.html',
];

test('launch config endpoint returns one current visible game without caching', () => {
  assert.match(serverSource, /async function handleGetLaunchConfig\(req, res\)/);
  assert.match(serverSource, /server\.get\('\/api\/launch-config\/:system\/:gameId'/);
  assert.match(serverSource, /res\.setHeader\('Cache-Control', 'no-store'\)/);
  assert.match(serverSource, /const hiddenGames = loadHiddenGames\(systemId\)/);
  assert.match(serverSource, /display_items: 1/);
  assert.match(serverSource, /items: \{ \[resolvedGameKey\]: candidateItems\[resolvedGameKey\] \}/);
  assert.match(serverSource, /resolved_game_key: resolvedGameKey/);
  assert.match(serverSource, /systemId === 'wii' \? \{ webNativeOnly: true \} : \{\}/);
});

test('React launch uses the narrow endpoint and preserves the full config fallback', () => {
  assert.match(apiSource, /export async function fetchLaunchSystemConfig/);
  assert.match(apiSource, /\/api\/launch-config\/\$\{encodeURIComponent\(systemId\)\}\/\$\{encodeURIComponent\(gameId\)\}/);
  assert.match(apiSource, /return fetchSystemConfig\(systemId, \{ forceRefresh: true \}\)/);
  assert.match(emulatorPlayerSource, /fetchLaunchSystemConfig\(systemId, gameId, routeLaunchGameKey\)/);
  assert.match(emulatorPlayerSource, /config\.resolved_game_key[\s\S]*findGameKeyFromSlug/);
});

test('complex player documents request only their selected game', () => {
  for (const relativePath of playerDocuments) {
    const source = read(relativePath);
    assert.match(source, /async function fetchSystemConfig\(systemId, gameKey\)/, relativePath);
    assert.match(source, /\/api\/launch-config\/\$\{encodeURIComponent\(systemId\)\}/, relativePath);
    assert.match(source, /\/api\/config\/\$\{encodeURIComponent\(systemId\)\}/, relativePath);
    assert.match(source, /fetchSystemConfig\(systemId, gameSlug\)/, relativePath);
  }
});
