const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const html = fs.readFileSync(path.join(__dirname, '../public/dolphin-player.html'), 'utf8');
const artworkScript = [...html.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/g)]
  .map((match) => match[1])
  .find((source) => source.includes("'--emuhub-loader-wallpaper'"));

function resolveArtwork(mode, hint, system = 'gamecube', options = {}) {
  const style = {};
  const document = {
    documentElement: {
      dataset: {},
      style: { setProperty(name, value) { style[name] = value; } },
    },
  };
  const window = {
    location: {
      search: options.search ?? `?system=${system}&game=zelda-collectors-edition`,
      pathname: '/dolphin-player.html',
      hash: '',
    },
    history: {
      state: options.state || null,
      replaceState(state, _title, path) {
        this.state = state;
        window.location.search = '';
        window.location.pathname = path;
      },
    },
    localStorage: { getItem() { return mode; } },
    sessionStorage: { getItem() { return hint ? JSON.stringify(hint) : null; } },
  };
  vm.runInNewContext(artworkScript, { document, window, URLSearchParams });
  return {
    mode: document.documentElement.dataset.emuhubLoaderArtworkMode,
    layers: style['--emuhub-loader-wallpaper'],
    search: window.location.search,
    launchSearch: window.__emuhubDolphinLaunchSearch,
    state: window.history.state,
  };
}

test('Dolphin loader uses the saved theme wallpaper', () => {
  const result = resolveArtwork(null, null);
  assert.equal(result.mode, 'theme');
  assert.equal(result.layers, 'url("/retro-paradise-backdrop.webp")');
});

test('GameCube keeps a clean Web URL while refresh restores the same launch', () => {
  const first = resolveArtwork('game', null);
  assert.equal(first.search, '');
  assert.equal(first.state.emuhubDolphinLaunchSearch, first.launchSearch);
  const refreshed = resolveArtwork('game', null, 'gamecube', { search: '', state: first.state });
  assert.equal(refreshed.search, '');
  assert.equal(refreshed.launchSearch, first.launchSearch);
  assert.equal(refreshed.layers, first.layers);
});

test('Wii and native Dolphin lanes retain their existing launch URL', () => {
  assert.notEqual(resolveArtwork('theme', null, 'wii').search, '');
  assert.notEqual(resolveArtwork('theme', null, 'gamecube', {
    search: '?system=gamecube&game=zelda-collectors-edition&clientCoreLane=ios',
  }).search, '');
  assert.match(html, /new URL\(`\$\{window\.location\.pathname\}\$\{window\.__emuhubDolphinLaunchSearch/);
});

test('system mode selects system art with theme fallback', () => {
  const result = resolveArtwork('system', null);
  assert.equal(result.mode, 'system');
  assert.match(result.layers, /^url\("\/data\/main\/backgrounds\/gamecube\.png"\), url\("\/retro-paradise-backdrop\.webp"\)$/);
});

test('game modes use a matching saved game backdrop and preserve fallbacks', () => {
  const hint = { systemId: 'gamecube', gameKey: 'zelda-collectors-edition', hasBackground: true };
  for (const mode of ['game', 'game-clean']) {
    const result = resolveArtwork(mode, hint);
    assert.equal(result.mode, mode);
    assert.match(result.layers, /^url\("\/data\/gamecube\/backgrounds\/zelda-collectors-edition\.png"\), url\("\/data\/main\/backgrounds\/gamecube\.png"\), url\("\/retro-paradise-backdrop\.webp"\)$/);
  }
});

test('stale game hints and unknown systems fall back safely', () => {
  assert.equal(resolveArtwork('game', { systemId: 'wii', gameKey: 'other', hasBackground: true }).layers,
    'url("/data/main/backgrounds/gamecube.png"), url("/retro-paradise-backdrop.webp")');
  assert.equal(resolveArtwork('system', null, 'other').layers, 'url("/retro-paradise-backdrop.webp")');
});

test('dedicated loader does not flash the brand fallback before game art', () => {
  const loaderCss = html.split('#emuhub-launch-loader {')[1].split('}')[0];
  assert.match(loaderCss, /var\(--emuhub-loader-wallpaper/);
  assert.doesNotMatch(loaderCss, /rgba\(2, 6, 23, 0\.9[79]\)/);
  assert.match(html, /class="emuhub-status-art-wrap" hidden/);
  assert.match(html, /statusLogoEl\.onload = \(\) => \{ statusArtWrapEl\.hidden = false; \}/);
  assert.match(html, /if \(!requestedLaunchLogos\.length\) \{\s*setLaunchArt\(/);
});
