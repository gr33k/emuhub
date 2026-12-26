import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { JSDOM } from 'jsdom';
import { mountNetplayLobby } from './lobby-ui.mjs';

function fixture(t) {
  const html = fs.readFileSync(new URL('./qualification.html', import.meta.url), 'utf8');
  const dom = new JSDOM(html, { url: 'https://emuhub.tv/api/netplay/qualification' });
  const previous = new Map();
  for (const [key, value] of Object.entries({ document: dom.window.document, window: dom.window,
    requestAnimationFrame: () => 1, cancelAnimationFrame: () => {} })) {
    previous.set(key, Object.getOwnPropertyDescriptor(globalThis, key));
    Object.defineProperty(globalThis, key, { value, configurable: true });
  }
  dom.window.HTMLElement.prototype.getClientRects = () => [{}];
  let playing = false; const ui = mountNetplayLobby({ isPlaying: () => playing });
  const $ = id => dom.window.document.getElementById(id);
  t.after(() => {
    dom.window.dispatchEvent(new dom.window.Event('pagehide')); dom.window.close();
    for (const [key, descriptor] of previous) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor); else delete globalThis[key];
    }
  });
  return { $, ui, dom, play: () => { playing = true; } };
}

test('lobby preserves functional controls, selected privacy and invitation visibility', t => {
  const { $, ui, dom } = fixture(t);
  for (const id of ['host', 'visibility', 'rooms', 'active', 'requests', 'invite', 'copy', 'connect', 'disconnect', 'end', 'confirm']) {
    assert.equal(dom.window.document.querySelectorAll(`#${id}`).length, 1, id);
  }
  dom.window.document.querySelector('[data-visibility=private]').click();
  assert.equal($('visibility').value, 'private');
  ui.update({ hasRoom: true, rooms: 1, requests: 2 });
  assert.equal($('np-invite-tools').hidden, false); assert.equal($('np-no-rooms').hidden, true);
  assert.equal($('np-request-count').textContent, '2');
  ui.selectTab('room'); assert.equal($('np-room').hidden, false); assert.equal($('np-games').hidden, true);
  assert.equal($('np-tab-invites'), null); assert.equal($('copy').textContent, 'Copy invite link');
  assert.equal($('host').closest('[role=tabpanel]').id, 'np-host');
  assert.equal($('rooms').closest('[role=tabpanel]').id, 'np-games');
});
test('keyboard stays in the overlay and cannot close it before a game exists', t => {
  const { $, dom, play } = fixture(t);
  const key = value => dom.window.document.activeElement.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: value, code: value, bubbles: true }));
  key('ArrowRight'); assert.equal(dom.window.document.activeElement.id, 'np-tab-host');
  key('Enter'); assert.equal($('np-host').hidden, false);
  key('Escape'); assert.equal($('np-lobby').hidden, false);
  play(); key('Escape'); assert.equal($('np-lobby').hidden, true); assert.equal($('game').inert, false);
  dom.window.document.activeElement.dispatchEvent(new dom.window.KeyboardEvent('keyup', { key: 'Escape', code: 'Escape', bubbles: true }));
  assert.equal($('np-lobby').hidden, true); assert.equal(dom.window.document.activeElement.id, 'game');
  key('Escape'); assert.equal($('np-lobby').hidden, false); assert.equal($('game').inert, true);
});

test('embedded lobby never hides the ancestor containing the game canvas', t => {
  const { $, ui, dom, play } = fixture(t);
  dom.window.document.documentElement.classList.add('np-embedded');
  const main = $('game').closest('main');
  const assertVisibleSurface = () => {
    assert.notEqual(dom.window.getComputedStyle(main).display, 'none');
    assert.notEqual(dom.window.getComputedStyle($('game')).display, 'none');
  };
  assertVisibleSurface();
  play(); ui.show(false); assertVisibleSurface();
  ui.show(true); assertVisibleSurface();
  assert.equal($('game').inert, true);
});
test('room names and status are text, never executable markup', t => {
  const { $, ui, dom } = fixture(t);
  ui.room({ host: { name: '<img src=x onerror=alert(1)>' }, owner: true, members: [{ name: 'Guest' }] });
  assert.equal(dom.window.document.querySelector('.np-seats img'), null);
  assert.match(dom.window.document.querySelector('.np-seats').textContent, /<img/);
  ui.message('<script>bad()</script>'); assert.equal($('np-status').children.length, 0);
});

test('catalog preselects the exact wheel game, renders every filtered row and preserves unsupported selections', t => {
  const { $, ui, dom } = fixture(t);
  const games = Array.from({ length: 100 }, (_, index) => ({ id: `nes-${index}`, title: `Game ${index}`, systemId: 'nes', gameId: `Game ${index} (USA)` }));
  games.push({ id: 'arcade-mk2', title: 'Mortal Kombat II', systemId: 'arcade', gameId: 'mk2', core: 'fbneo' });
  ui.catalog(games, { canHost: true, system: 'arcade', game: 'mk2' });
  assert.equal(ui.selection(), 'arcade-mk2'); assert.equal($('np-game-title').textContent, 'Mortal Kombat II');
  assert.equal($('np-search').value, ''); assert.equal($('np-host').hidden, false);
  assert.equal($('host').disabled, false);
  ui.catalog(games, { canHost: true, system: 'nes', game: 'Missing game' });
  assert.equal(ui.selection(), undefined); assert.equal($('host').disabled, true);
  assert.match($('np-status').textContent, /not available/);
  $('np-search').value = ''; $('np-search').dispatchEvent(new dom.window.Event('input'));
  assert.equal($('np-library').querySelectorAll('button').length, 100);
  assert.equal($('np-library').textContent.includes('Show more games'), false);
  $('np-library').querySelector('button').click(); assert.equal(ui.selection(), 'nes-0');
  ui.update({ hasRoom: true }); assert.equal($('np-system').disabled, true);
  assert.equal($('np-library').querySelector('button').disabled, true);
});

test('hard-drive arcade entries stay out of the host list and cannot start a room', t => {
  const { $, ui, dom } = fixture(t);
  ui.catalog([{ id: 'drive', title: 'Killer Instinct', systemId: 'arcade', gameId: 'kinst', available: false }],
    { canHost: true, system: 'arcade', game: 'kinst' });
  assert.equal($('np-library').querySelectorAll('button').length, 0);
  assert.equal($('host').disabled, true);
  ui.update({ hasRoom: false });
  assert.equal($('np-system').querySelectorAll('option').length, 1);
  assert.match($('np-catalog-count').textContent, /0 games/);
  assert.match($('np-status').textContent, /not available/);
  assert.match(dom.window.document.querySelector('#np-library').textContent, /No Netplay games/);
});

test('systems without hostable builds stay out of the menu without redirecting a deep link', t => {
  const { $, ui, dom } = fixture(t);
  ui.catalog([{ id: 'nes-contra', title: 'Contra', systemId: 'nes', gameId: 'Contra' }], {
    canHost: true, system: 'n64', game: 'Mario Kart 64', systems: [
      { id: 'nes', name: 'NES', netplayGameCount: 1 },
      { id: 'n64', name: 'Nintendo 64', netplayGameCount: 0,
        unavailableReason: 'The N64 core does not support synchronized RetroArch Netplay. Streamed-host play needs a separate implementation.' },
      { id: 'snes', name: 'Super Nintendo', netplayGameCount: 0 },
      { id: 'segaMD', name: 'Sega Genesis', netplayGameCount: 0 },
    ],
  });
  assert.equal($('np-system').value, '');
  assert.equal($('host').disabled, true);
  assert.deepEqual([...$('np-system').options].map(option => option.value), ['', 'nes']);
  assert.match($('np-status').textContent, /Mario Kart 64 is not available/);
  assert.equal($('np-library').querySelectorAll('button').length, 1);
  $('np-system').value = 'nes'; $('np-system').dispatchEvent(new dom.window.Event('change'));
  assert.equal($('np-library').querySelectorAll('button').length, 1);
  ui.catalog([{ id: 'nes-contra', title: 'Contra', systemId: 'nes', gameId: 'Contra' }],
    { canHost: true, system: 'n64' });
  assert.equal(ui.selection(), undefined);
  assert.equal($('host').disabled, true);
  assert.match($('np-status').textContent, /Nintendo 64 is not available/);
});

test('returning from the lobby targets the replacement EmulatorJS parent, not a detached loader', t => {
  const { $, ui, dom, play } = fixture(t);
  const initial = $('game'); const replacement = initial.cloneNode(true); initial.replaceWith(replacement);
  play(); ui.attachPlayer({ simulateInput() {} });
  ui.show(false);
  assert.equal(replacement.inert, false);
  assert.equal(dom.window.document.activeElement, replacement);
  ui.show(true); assert.equal(replacement.inert, true);
});

test('support filter distinguishes tested multiplayer without hiding the full library or replacing a selection', t => {
  const { $, ui, dom } = fixture(t);
  const games = [
    { id: 'tested', systemId: 'nes', gameId: 'Contra', title: 'Contra', tested: true },
    { id: 'unknown', systemId: 'nes', gameId: 'Adventure', title: 'Adventure' },
    { id: 'arcade', systemId: 'arcade', gameId: 'mk2', title: 'Mortal Kombat II', tested: true },
  ];
  ui.catalog(games, { canHost: true, system: 'nes', game: 'Adventure' });
  assert.equal($('np-system').selectedOptions[0].textContent, 'NES (2)');
  assert.equal($('np-library').querySelectorAll('button').length, 2);
  $('np-support').value = 'tested'; $('np-support').dispatchEvent(new dom.window.Event('change'));
  assert.equal($('np-library').querySelectorAll('button').length, 1);
  assert.match($('np-library').textContent, /Contra/);
  assert.equal(ui.selection(), 'unknown');
  $('np-support').value = 'untested'; $('np-support').dispatchEvent(new dom.window.Event('change'));
  assert.match($('np-library').textContent, /Adventure/);
  $('np-system').value = 'arcade'; $('np-system').dispatchEvent(new dom.window.Event('change'));
  assert.equal($('np-library').querySelectorAll('button').length, 0);
  assert.match($('np-library').textContent, /No games match/);
});
