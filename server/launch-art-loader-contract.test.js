const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const root = path.resolve(__dirname, '..');
const indexSource = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const serverSource = fs.readFileSync(path.join(root, 'server', 'server.js'), 'utf8');
const loadingSource = fs.readFileSync(
  path.join(root, 'src', 'components', 'EmuHubLoadingScreen.tsx'),
  'utf8',
);
const playerSource = fs.readFileSync(path.join(root, 'src', 'pages', 'EmulatorPlayer.tsx'), 'utf8');

test('direct game routes request wheel art before React starts', () => {
  assert.match(indexSource, /window\.__EMUHUB_BOOT_ART__/);
  assert.match(indexSource, /\/api\/launch-art\/\$\{encodeURIComponent\(systemId\)\}/);
  assert.match(indexSource, /preload\.fetchPriority = 'high'/);
});

test('both loading phases preserve branding and direct-route wheel art', () => {
  assert.match(indexSource, /id="emuhub-boot-logo"[^>]+src="\/retro-paradise-lockup\.webp"/);
  assert.match(indexSource, /id="emuhub-boot-game-logo"/);
  assert.match(loadingSource, /resolveLaunchBootArt\(window\.location\.pathname\)/);
  assert.match(loadingSource, /alt="EmuHub"/);
  assert.match(loadingSource, /alt="Selected game wheel logo"/);
  assert.match(playerSource, /src="\/retro-paradise-lockup\.webp"[\s\S]*?alt="EmuHub"[\s\S]*?loaderArtworkMode === 'theme' \|\| loaderArtworkMode === 'game'/);
  assert.match(playerSource, /src=\{launchArt\.sources\[0\]\}/);
});

test('launch-art endpoint validates paths and falls back without touching runtime lanes', () => {
  assert.match(serverSource, /server\.get\('\/api\/launch-art\/:system\/:gameId', handleGetLaunchArt\)/);
  assert.match(serverSource, /gameId\.includes\('\\\\'\)/);
  assert.match(serverSource, /resolveConfiguredGameKeyFromItems\(config\?\.items, gameId\)/);
  assert.match(serverSource, /resolveRemoteMainThemeAssetFilePath\('logos', `\$\{systemId\}\.png`\)/);
});
