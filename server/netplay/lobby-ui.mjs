import { controllerMenuAction, gatePlayerInput } from './menu-input.mjs';
import { playerAvatar } from './avatar.mjs';

const fallbackSystemName = id => ({ nes: 'NES', arcade: 'Arcade', snes: 'Super Nintendo',
  segaMD: 'Mega Drive', segaCD: 'Sega CD', sega32x: 'Sega 32X', n64: 'Nintendo 64',
  psx: 'PlayStation', doom: 'Doom', quake: 'Quake', quake2: 'Quake II' })[id] || id;

export function mountNetplayLobby({ isPlaying, onExit }) {
  const $ = id => document.getElementById(id);
  let systemNames = new Map();
  const systemName = id => systemNames.get(id) || fallbackSystemName(id);
  const style = document.createElement('style');
  style.textContent = `
  body.np-shell{--bg:#0c0f14;--panel:#15191f;--line:#303944;--amber:#f2ad25;--cyan:#5ed5df;background:url('/netplay-arcade-background.webp') center/cover fixed,#090b10}
  .np-shell>header{height:58px;justify-content:space-between;padding:0 22px;background:transparent;border:0}
  .np-brand{display:flex;align-items:center;gap:18px}.np-brand img{width:100px;height:44px;object-fit:contain}.np-brand h1{font-size:16px;letter-spacing:.08em}
  .np-shell main{display:block;min-height:calc(100dvh - 58px)}.np-shell #playfield{padding:12px 16px}.np-shell #game{width:min(100%,calc((100dvh - 140px)*4/3));height:min(72vw,calc(100dvh - 140px));min-height:200px;background:transparent;border:0;border-radius:0}
  .np-shell #state{font-size:12px;min-height:18px;text-align:center}.np-shell #input-tools{display:none}
  .np-overlay{position:fixed;inset:58px 0 0;z-index:2147483000;display:grid;place-items:center;padding:20px;background:transparent}
  .np-dialog{width:min(900px,100%);max-height:100%;display:flex;flex-direction:column;background:linear-gradient(135deg,#19222bea,#0d131bf5);border:1px solid #4b5a69;border-top:2px solid var(--cyan);border-radius:6px;box-shadow:none;overflow:hidden}
  .np-heading{padding:18px 22px 14px;display:flex;align-items:center;justify-content:space-between;gap:16px;border-bottom:1px solid var(--line)}
  .np-heading h2{font-size:25px;line-height:1.1;letter-spacing:.1em;margin:5px 0;color:var(--text)}.np-eyebrow{font:11px monospace;letter-spacing:.16em;color:var(--cyan)}.np-heading p{margin:8px 0 0;font-size:13px;color:var(--muted)}
  .np-tabs{display:flex;gap:4px;padding:0 20px;border-bottom:1px solid var(--line);background:#10141a}.np-tabs button{border:0;border-bottom:2px solid transparent;border-radius:0;background:none;padding:13px 17px;color:var(--muted)}.np-tabs button[aria-selected=true]{border-bottom-color:var(--amber);color:var(--amber)}
  .np-content{overflow:auto;padding:18px 22px;min-height:260px}.np-content h2{font-size:11px;letter-spacing:.12em;margin:0 0 12px}.np-content .row{min-height:60px;padding:10px 0;gap:12px}.np-content .room-name{flex:1;min-width:0}.np-content .row small{font-size:12px;font-weight:normal;margin-top:4px}
  .np-game{display:flex;align-items:center;gap:16px;padding:14px 0;border-bottom:1px solid var(--line)}.np-game img{width:98px;height:44px;object-fit:contain}.np-game-title{flex:1}.np-game-title strong{display:block;font-size:17px}.np-game-title small{display:block;margin-top:5px;color:var(--muted);font:11px monospace;text-transform:uppercase;letter-spacing:.08em}
  .np-preferences{display:flex;align-items:center;gap:10px;flex-wrap:wrap;margin:16px 0 22px;font-size:12px;color:var(--muted)}.np-preferences select{max-width:100%;padding:7px 10px}.np-empty{padding:24px 0;color:var(--muted);font-size:13px;border-bottom:1px solid var(--line)}
  .np-shell button{border-radius:4px;min-height:34px}.np-shell button:hover{background:#232d36}.np-shell button.primary:hover{background:#ffc14e}.np-preferences button[aria-pressed=true]{border-color:#8b692f;color:var(--amber);background:#292319}.np-shell button:focus-visible,.np-shell select:focus-visible,.np-shell input:focus-visible,.np-shell summary:focus-visible{outline:2px solid var(--cyan);outline-offset:3px;box-shadow:0 0 0 5px #5ed5df13}
  .np-shell #active{margin:0}.np-shell #room-info{padding:12px 0;font-weight:bold}.np-shell #error:empty{display:none}.np-shell #error{margin:0;padding:10px 22px;background:#49331755;border-top:1px solid #79572c}
  .np-footer{display:flex;justify-content:space-between;gap:12px;padding:12px 22px;border-top:1px solid var(--line);font:11px monospace;color:var(--muted);background:#10141a}.np-footer kbd{font:inherit;color:var(--text)}.np-beta{font:10px monospace;letter-spacing:.1em;color:var(--amber);border-left:2px solid var(--amber);padding-left:8px}#np-status{font-size:12px;color:var(--cyan);padding:10px 22px;border-top:1px solid var(--line)}.np-seats{margin:10px 0}.np-seat{display:flex;gap:14px;padding:12px 0;border-top:1px solid var(--line);font-size:13px}.np-seat span{font:12px monospace;color:var(--amber)}.np-seat small{margin-left:auto;color:var(--muted)}
  .np-shell details{margin-top:20px;border-top:1px solid var(--line);padding-top:12px}.np-shell #log{max-height:100px}.np-invite-empty{font-size:13px;color:var(--muted);padding:18px 0}.np-shell #invite{font:12px monospace}.np-room-tools{display:flex;gap:8px;flex-wrap:wrap;margin:12px 0}.np-alert{color:var(--amber)}
  .np-dialog{width:min(940px,100%)}.np-heading{padding:14px 20px}.np-heading h2{font-size:22px;letter-spacing:.12em}.np-heading p{margin-top:5px}.np-content{padding:12px 20px;min-height:0}.np-game{padding:10px 0;min-height:64px}.np-game-title strong{font-size:16px}.np-preferences{margin:12px 0;gap:8px}.np-content .row{min-height:44px;padding:6px 0}.np-footer{padding:10px 20px}.np-empty{padding:14px 0}.np-catalog{margin:8px 0 14px;border-bottom:1px solid var(--line)}.np-catalog-bar{display:flex;gap:8px;align-items:center;padding:8px 0}.np-catalog-bar select{width:140px}.np-catalog-bar input{flex:1;min-width:0;margin:0}.np-catalog-bar input,.np-catalog-bar select{height:34px;padding:6px 10px;border-radius:4px}.np-library{max-height:min(48dvh,420px);overflow:auto;scrollbar-color:#465866 #10141a;border-top:1px solid var(--line)}.np-library button{width:100%;display:flex;align-items:center;gap:10px;text-align:left;background:none;border:0;border-bottom:1px solid #242c34;border-radius:0;padding:7px 10px;min-height:38px;font-size:13px}.np-library button[aria-pressed=true]{background:#20313a;border-left:2px solid var(--cyan);padding-left:8px}.np-library button:disabled{opacity:.5;cursor:not-allowed}.np-library button small{margin-left:auto;color:var(--muted);font:10px monospace;white-space:nowrap}.np-library button strong{font-weight:500;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.np-catalog-count{font:10px monospace;color:var(--muted);padding:6px 0;letter-spacing:.05em}.np-shell #np-game-title{font-family:inherit}.np-heading .np-eyebrow{display:flex;align-items:center;gap:8px}.np-heading .np-eyebrow:before{content:'';width:5px;height:5px;background:var(--cyan)}
  @media(max-width:600px){.np-overlay{padding:8px;align-items:start}.np-dialog{margin-top:4px}.np-content{padding:16px;min-height:230px}.np-heading{padding:16px}.np-heading h2{font-size:20px}.np-tabs{padding:0 6px}.np-tabs button{flex:1;padding:12px 8px}.np-footer{padding:12px 16px;flex-wrap:wrap}.np-brand img{width:80px}.np-brand{gap:12px}.np-shell>header{padding:0 12px}.np-game{gap:12px}.np-game img{width:76px}.np-game-title strong{font-size:15px}.np-preferences label{width:100%}}
  @media(prefers-reduced-motion:no-preference){.np-dialog{animation:np-arrive .16s ease-out}@keyframes np-arrive{from{opacity:0;transform:translateY(7px)}to{opacity:1;transform:none}}}
  .np-shell #game:fullscreen{width:100vw!important;height:100dvh!important;max-width:none!important;max-height:none!important;margin:0!important;padding:0!important;background:#000}
  .np-shell #game:fullscreen .np-overlay{inset:0;background:transparent}
  .np-heading .np-eyebrow{display:none}.np-heading h2{font:700 26px/1.1 "Trebuchet MS",sans-serif;letter-spacing:.08em;color:#ecf3fa;text-shadow:2px 2px 0 #172e40}
  .np-heading{background:linear-gradient(100deg,#223541aa,transparent)}.np-tabs{background:#090e15bb}.np-content{min-height:180px}.np-game img{width:114px;height:50px}
  .np-shell #np-menu{display:inline-flex;align-items:center;gap:7px;background:#0a101ccc;border:1px solid #51606b;padding:3px 9px;height:36px;font-size:12px}.np-shell #np-menu img{width:25px;height:25px;object-fit:contain}
  #np-request-count:not(:empty){display:inline-grid;place-items:center;min-width:22px;height:22px;background:var(--amber);color:#18130a;font-weight:bold;border-radius:3px;box-shadow:0 0 12px #f2ad2544}
  .np-shell #np-menu.np-alert{border-color:var(--amber)}.np-footer .np-beta{display:none}
  .np-catalog-bar #np-support{width:180px}.np-catalog-bar{flex-wrap:wrap}.np-catalog-bar input{min-width:160px}.np-footer .np-beta{display:inline;color:var(--muted);border:0;letter-spacing:.06em}
  .np-shell #empty{visibility:hidden}.np-shell:has(.np-overlay:not([hidden])) #state{visibility:hidden}
  `;
  document.head.append(style); document.body.classList.add('np-shell'); document.title = 'EmuHub Netplay';
  const header = document.querySelector('body>header');
  header.innerHTML = '<div class="np-brand"><a href="/" aria-label="Back to EmuHub"><img src="/emuhub-logo.png" alt="EmuHub"></a></div><button id="np-menu" aria-expanded="true" aria-controls="np-lobby"><img src="/netplay-emblem.png" alt="">Lobby <span id="np-request-count"></span></button>';
  if (onExit) header.querySelector('a').onclick = event => { event.preventDefault(); void onExit(); };
  const overlay = document.createElement('div'); overlay.id = 'np-lobby'; overlay.className = 'np-overlay';
  overlay.innerHTML = `<section class="np-dialog" role="dialog" aria-modal="true" aria-labelledby="np-title">
    <div class="np-heading"><div><span class="np-eyebrow">EMUHUB / MULTIPLAYER</span><h2 id="np-title">PLAYER LOBBY</h2><p>Find your next player two.</p></div><button id="np-close" aria-label="Return to game" hidden>Back to game</button></div>
    <nav class="np-tabs" role="tablist" aria-label="Netplay sections"><button role="tab" id="np-tab-games" aria-controls="np-games" aria-selected="true">Games</button><button role="tab" id="np-tab-host" aria-controls="np-host" aria-selected="false" tabindex="-1">Host Game</button><button role="tab" id="np-tab-room" aria-controls="np-room" aria-selected="false" tabindex="-1">Players</button></nav>
    <div class="np-content"><section id="np-games" role="tabpanel" aria-labelledby="np-tab-games"><h2>Join a game</h2><div id="np-no-rooms" class="np-empty">No games open yet. Choose Host Game to start one.</div></section>
    <section id="np-host" role="tabpanel" aria-labelledby="np-tab-host" hidden><div class="np-game"><img alt=""><div class="np-game-title"><strong id="np-game-title">Choose your game</strong><small>Available multiplayer games</small></div></div><div class="np-preferences"><label for="visibility">Who can find your room?</label></div></section>
    <section id="np-room" role="tabpanel" aria-labelledby="np-tab-room" hidden><p id="np-no-room" class="np-empty">Host or join a game to see players and requests.</p><div id="np-invites"><p id="np-invite-empty" class="np-invite-empty">A shareable link is available after joining a game.</p><div id="np-invite-tools" hidden></div></div></section></div>
    <div id="np-status" role="status">Checking account...</div><footer class="np-footer"><span><kbd>Arrows / D-pad</kbd> Move &nbsp; <kbd>Enter / A</kbd> Choose &nbsp; <kbd>Esc / B</kbd> Back</span><span class="np-beta">BETA</span></footer></section>`;
  document.body.append(overlay);
  const gamePanel = $('np-host'); const roomPanel = $('np-room');
  gamePanel.querySelector('.np-game img').onerror = event => { event.target.hidden = true; };
  gamePanel.querySelector('.np-game').append($('host'));
  const catalog = document.createElement('div'); catalog.className = 'np-catalog';
  catalog.innerHTML = '<div class="np-catalog-bar"><select id="np-system" aria-label="Netplay system"></select><select id="np-support" aria-label="Game support"><option value="all">All games</option><option value="tested">Tested two-player</option><option value="untested">Not yet tested</option></select><input id="np-search" type="search" placeholder="Find a game..." aria-label="Find a Netplay game" maxlength="100"></div><div id="np-library" class="np-library" aria-label="Games for the selected system"></div><div id="np-catalog-count" class="np-catalog-count" role="status"></div>';
  gamePanel.querySelector('.np-game').after(catalog);
  let catalogGames = []; let selectedId; let canHost = false; let inRoom = false;
  function chooseGame(item) {
    if (inRoom) return;
    selectedId = item?.id;
    $('host').disabled = !canHost || !item;
    $('np-game-title').textContent = item?.title || 'Choose your game';
    const logo = gamePanel.querySelector('.np-game img');
    logo.hidden = !item; if (item) logo.src = `/data/${encodeURIComponent(item.systemId)}/logos/${encodeURIComponent(item.gameId)}.png`;
    gamePanel.querySelector('.np-game-title small').textContent = item ? `${systemName(item.systemId)} / ${item.tested ? 'Tested two-player' : 'Multiplayer not yet verified'}` : 'Select a Netplay game';
  }
  function renderGames() {
    const needle = $('np-search').value.trim().toLowerCase();
    const support = $('np-support').value;
    const matches = catalogGames.filter(item => (! $('np-system').value || item.systemId === $('np-system').value) &&
      (support === 'all' || (item.tested === true) === (support === 'tested')) && `${item.title} ${item.gameId}`.toLowerCase().includes(needle));
    const list = $('np-library'); const rows = document.createDocumentFragment();
    for (const item of matches) {
      const option = document.createElement('button'); option.type = 'button';
      option.disabled = inRoom;
      option.setAttribute('aria-pressed', String(item.id === selectedId));
      const title = document.createElement('strong'); title.textContent = item.title;
      const detail = document.createElement('small'); detail.textContent = item.systemId === 'arcade' ? 'ARCADE' : (item.gameId.match(/\([^)]*\)/g) || [systemName(item.systemId)]).join(' ');
      option.append(title, detail); option.title = item.gameId;
      option.onclick = () => { chooseGame(item); const previous = list.querySelector('[aria-pressed=true]'); previous?.setAttribute('aria-pressed', 'false'); option.setAttribute('aria-pressed', 'true'); };
      rows.append(option);
    }
    if (!matches.length) {
      const empty = document.createElement('p'); empty.className = 'np-empty';
      empty.textContent = catalogGames.length
        ? 'No games match. Try All games or clear your search.'
        : 'No Netplay games are available for this account yet.';
      rows.append(empty);
    }
    list.replaceChildren(rows);
    $('np-catalog-count').textContent = `${matches.length} ${matches.length === 1 ? 'game' : 'games'} in library`;
  }
  $('np-search').oninput = renderGames;
  $('np-system').onchange = () => { $('np-search').value = ''; renderGames(); };
  $('np-support').onchange = renderGames;
  const visibility = $('visibility'); visibility.hidden = true;
  const visibilityGroup = gamePanel.querySelector('.np-preferences'); visibilityGroup.append(visibility);
  for (const [value, label] of [['instance', 'EmuHub players'], ['private', 'Invite only']]) {
    const choice = document.createElement('button'); choice.textContent = label; choice.dataset.visibility = value;
    choice.setAttribute('aria-pressed', String(value === visibility.value));
    choice.onclick = () => {
      visibility.value = value;
      for (const item of visibilityGroup.querySelectorAll('[data-visibility]')) item.setAttribute('aria-pressed', String(item === choice));
    };
    visibilityGroup.append(choice);
  }
  $('np-games').append($('rooms'));
  roomPanel.prepend($('active'));
  $('active').querySelector('h2').textContent = 'Players';
  const seats = document.createElement('div'); seats.className = 'np-seats'; $('room-info').after(seats);
  const invitation = $('np-invite-tools'); invitation.append($('invite'), $('copy'));
  $('copy').textContent = 'Copy invite link';
  const details = document.querySelector('aside>details'); if (details) {
    details.querySelector('summary').textContent = 'Compatibility & diagnostics';
    const counter = document.createElement('div'); counter.id = 'np-frame'; details.append(counter); roomPanel.append(details);
  }
  overlay.querySelector('.np-dialog').insertBefore($('error'), overlay.querySelector('.np-footer'));
  document.querySelector('aside').remove();
  let open = true; let gate; let waitingForRelease = false; let lastAction = ''; let lastAt = 0; let frame;
  // EmulatorJS replaces its parent element during startup. Resolve the live node, not the detached original.
  const gameElement = () => $('game'); const inputTools = $('input-tools');
  const releaseGate = () => gate?.block(open || waitingForRelease);
  function selectTab(name) {
    for (const id of ['games', 'host', 'room']) {
      const selected = id === name; $(`np-${id}`).hidden = !selected;
      $(`np-tab-${id}`).setAttribute('aria-selected', String(selected));
      $(`np-tab-${id}`).tabIndex = selected ? 0 : -1;
    }
  }
  function show(value) {
    if (!value && !isPlaying()) return;
    const game = gameElement();
    open = value; overlay.hidden = !value; game.inert = value && !game.contains(overlay); inputTools.inert = value;
    $('np-menu').setAttribute('aria-expanded', String(value));
    $('np-close').hidden = !isPlaying(); waitingForRelease = true; releaseGate();
    game.tabIndex = -1;
    (value ? overlay.querySelector('[role=tab][aria-selected=true]') : game).focus({ preventScroll: true });
  }
  $('np-menu').onclick = () => show(!open); $('np-close').onclick = () => show(false);
  document.addEventListener('fullscreenchange', () => {
    const game = gameElement();
    if (document.fullscreenElement === game) game.append(overlay); else document.body.append(overlay);
    game.inert = open && !game.contains(overlay);
  });
  for (const id of ['games', 'host', 'room']) $(`np-tab-${id}`).onclick = () => selectTab(id);
  const focusable = root => [...root.querySelectorAll('button:not(:disabled),select,input,summary,a[href]')].filter(el => el.getClientRects().length && !el.closest('[hidden]'));
  function action(value) {
    const modal = document.querySelector('dialog[open]');
    if (value === 'menu' && !modal) { show(!open); return; }
    if (!open && !modal) return;
    if (value === 'back') { if (modal) modal.querySelector('#cancel')?.click(); else if (!isPlaying() && onExit) void onExit(); else show(false); return; }
    const scope = modal || overlay;
    const controls = focusable(scope); if (!controls.length) return;
    const index = controls.indexOf(document.activeElement);
    if (value === 'confirm') {
      if (scope.contains(document.activeElement)) document.activeElement.click();
      return;
    }
    controls[(Math.max(0, index) + (value === 'previous' ? -1 : 1) + controls.length) % controls.length].focus();
  }
  function key(event) {
    if (document.querySelector('dialog[open]')) return;
    if (!open) { if (event.type === 'keydown' && event.code === 'Escape') { event.preventDefault(); event.stopImmediatePropagation(); show(true); } return; }
    // Stop game listeners while preserving native input/select keyboard behavior.
    event.stopImmediatePropagation();
    if (event.type !== 'keydown') return;
    if (event.key === 'Escape') { event.preventDefault(); action('back'); return; }
    if (['INPUT', 'SELECT'].includes(event.target.tagName) && event.key !== 'Tab') return;
    const mapped = { ArrowUp: 'previous', ArrowLeft: 'previous', ArrowDown: 'next', ArrowRight: 'next', Enter: 'confirm', ' ': 'confirm' }[event.key];
    if (mapped) { event.preventDefault(); action(mapped); }
    else if (event.key === 'Tab') { event.preventDefault(); action(event.shiftKey ? 'previous' : 'next'); }
  }
  window.addEventListener('keydown', key, true); window.addEventListener('keyup', key, true);
  function poll(time) {
    if (!document.hidden) {
      const pads = [...(navigator.getGamepads?.() || [])].filter(Boolean).slice(0, 4);
      const value = pads.map(controllerMenuAction).find(Boolean) || '';
      if (waitingForRelease && !pads.some(pad => pad.buttons.some(b => b.pressed) || pad.axes.some(a => Math.abs(a) > .6))) {
        waitingForRelease = false; releaseGate();
      }
      const repeat = ['previous', 'next'].includes(value) && time - lastAt > 230;
      if (value && !waitingForRelease && (value !== lastAction || repeat)) { action(value); lastAt = time; }
      lastAction = value;
    }
    frame = requestAnimationFrame(poll);
  }
  frame = requestAnimationFrame(poll); show(true);
  window.addEventListener('pagehide', () => { cancelAnimationFrame(frame); gate?.restore(); }, { once: true });
  return {
    show, selectTab,
    selection() { return selectedId; },
    catalog(games, options = {}) {
      catalogGames = games.filter(item => item.available !== false); canHost = options.canHost === true;
      const hostableSystems = new Set(catalogGames.map(item => item.systemId));
      const systems = Array.isArray(options.systems) && options.systems.length
        ? options.systems.filter(item => hostableSystems.has(item.id))
        : [...hostableSystems].map(id => ({ id, name: fallbackSystemName(id),
          netplayGameCount: catalogGames.filter(item => item.systemId === id).length }));
      systemNames = new Map(systems.map(item => [item.id, item.name]));
      const system = $('np-system'); system.replaceChildren();
      for (const [value, label] of [['', 'All systems'], ...systems.map(item => [item.id,
        `${item.name} (${item.netplayGameCount})`])]) {
        const option = document.createElement('option'); option.value = value; option.textContent = label; system.append(option);
      }
      const requestedSystemAvailable = !options.system || systems.some(item => item.id === options.system);
      if (requestedSystemAvailable && options.system) system.value = options.system;
      const selected = catalogGames.find(item => item.systemId === options.system && item.gameId === options.game);
      chooseGame(selected || (!options.game && requestedSystemAvailable
        ? catalogGames.find(item => !options.system || item.systemId === options.system) : undefined));
      $('np-search').value = '';
      if (options.game) selectTab('host');
      if (options.game && !selected) $('np-status').textContent = `${options.game} is not available for Netplay yet. Choose another game below.`;
      else if (!requestedSystemAvailable) $('np-status').textContent = `${fallbackSystemName(options.system)} is not available for Netplay yet. Choose another system below.`;
      renderGames();
    },
    message(text) { $('np-status').textContent = text; },
    room(value) {
      seats.replaceChildren();
      const players = [value.host, value.owner ? value.members?.[0] : value.player];
      const names = players.map(player => player?.name);
      for (let index = 0; index < 2; index++) {
        const row = document.createElement('div'); row.className = 'np-seat';
        const port = document.createElement('span'); port.textContent = `P${index + 1}`;
        const name = document.createElement('strong'); name.textContent = names[index] || 'Waiting for a player';
        const detail = document.createElement('small'); detail.textContent = index === 0 ? (value.hostConnected ? 'Host' : 'Host reconnecting') : names[index] ? (players[index]?.connected === false ? 'Reconnecting' : 'Player') : 'Open seat';
        row.style.alignItems = 'center'; row.append(port, playerAvatar(document, players[index]), name, detail); seats.append(row);
      }
    },
    attachPlayer(manager) {
      gate = gatePlayerInput(manager); releaseGate();
      const game = gameElement(); game.inert = open;
      if (!open) { game.tabIndex = -1; game.focus({ preventScroll: true }); }
    },
    update({ hasRoom, rooms = 0, requests = 0 }) {
      inRoom = hasRoom;
      if (hasRoom) $('host').disabled = true;
      $('np-system').disabled = hasRoom; $('np-search').disabled = hasRoom;
      for (const item of $('np-library').querySelectorAll('button')) item.disabled = hasRoom;
      for (const choice of visibilityGroup.querySelectorAll('[data-visibility]')) choice.disabled = hasRoom;
      $('np-no-rooms').hidden = rooms > 0; $('np-no-room').hidden = hasRoom;
      $('np-invite-empty').hidden = hasRoom; invitation.hidden = !hasRoom;
      $('np-close').hidden = !isPlaying();
      $('np-request-count').textContent = requests ? String(requests) : '';
      $('np-menu').classList.toggle('np-alert', requests > 0);
      $('np-tab-room').textContent = requests ? `Players (${requests})` : 'Players';
    },
  };
}
