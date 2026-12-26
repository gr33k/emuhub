const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const publicDir = path.join(__dirname, '../public');
const source = fs.readFileSync(path.join(publicDir, 'emuhub-dedicated-loader-artwork.js'), 'utf8');
const dedicatedSystems = ['3do', 'cdi', 'dreamcast', 'emulator', 'pcecd', 'pcfx', 'quake', 'segacd'];

function runLoader(mode, lane = 'web', hint = null) {
  const state = { css: '', wallpaper: '', callbacks: [] };
  const document = {
    documentElement: { style: { setProperty(_name, value) { state.wallpaper = value; } } },
    createElement() { return { textContent: '' }; },
    head: { appendChild(style) { state.css = style.textContent; } },
    addEventListener(_name, callback) { state.callbacks.push(callback); },
  };
  const window = {
    location: { search: `?system=gamecube&game=zelda-collectors-edition&clientCoreLane=${lane}`, origin: 'http://localhost' },
    localStorage: { getItem() { return mode; } },
    sessionStorage: { getItem() { return hint ? JSON.stringify(hint) : null; } },
  };
  vm.runInNewContext(source, { document, window, URLSearchParams, URL });
  return state;
}

test('shared loader script parses and is inlined once by each dedicated document', () => {
  new Function(source);
  for (const system of dedicatedSystems) {
    const html = fs.readFileSync(path.join(publicDir, `${system}-player.html`), 'utf8');
    assert.equal(html.split(source).length - 1, 1, system);
    assert.doesNotMatch(html, /src="\/emuhub-dedicated-loader-artwork\.js"/);
  }
});

test('theme mode replaces only the status overlay background', () => {
  const result = runLoader('theme');
  assert.equal(result.wallpaper, 'url("/retro-paradise-backdrop.webp")');
  assert.match(result.css, /#status \{/);
  assert.doesNotMatch(result.css, /#emulator-container/);
});

test('system and game modes use system/game wallpaper with fallbacks', () => {
  const system = runLoader('system');
  assert.equal(system.wallpaper, 'url("/data/main/backgrounds/gamecube.png"), url("/retro-paradise-backdrop.webp")');
  const game = runLoader('game', 'web', { systemId: 'gamecube', gameKey: 'zelda-collectors-edition', hasBackground: true });
  assert.equal(game.wallpaper, 'url("/data/gamecube/backgrounds/zelda-collectors-edition.png"), url("/data/main/backgrounds/gamecube.png"), url("/retro-paradise-backdrop.webp")');
  assert.equal(runLoader('game-clean', 'web', null).wallpaper, system.wallpaper);
});

test('explicit native lanes are unchanged', () => {
  const result = runLoader('game', 'ios');
  assert.equal(result.css, '');
  assert.equal(result.wallpaper, '');
  assert.equal(result.callbacks.length, 0);
});
