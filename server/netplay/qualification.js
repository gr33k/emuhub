import { isTemporaryRenewalFailure, refreshSessionAccess } from './session-renewal.mjs';
import { confirmSessionAction } from './session-dialog.mjs';
import { mountNetplayLobby } from './lobby-ui.mjs';
import { isOptionalUpdateFailure } from './startup-error.mjs';
import { attachRuntimeUI, createSessionExit, installColecoKeypad, lockedSettings, standardControls } from './runtime-ui.mjs';
import { installNetplayToolbar } from '../../public/emuhub-netplay-toolbar.mjs';
import { shouldAutoLaunch, showJoinNotice } from './join-flow.mjs';
import { playerAvatar } from './avatar.mjs';
import { configurePresentation, loadPresentation, presentationPreferences } from './presentation.mjs';
const $ = id => document.getElementById(id);
const prefix = '/api/netplay';
let roomId = new URLSearchParams(location.hash.slice(1)).get('room');
let role = roomId ? 'guest' : 'host'; let participantId; let room; let booted = false; let connecting = false;
let refreshing = false; let stopped = false; let frameTimer; let authTimer; let refreshTimer; let renewing = false; let wasConnected = false; const logs = [];
let coreReady = false; let starting = false; let frameGate;
let releaseColecoKeypad = () => {};
const embedded = new URLSearchParams(location.search).get('embedded') === '1' && window.parent !== window;
const notifyParent = type => { if (embedded) window.parent.postMessage({ type }, location.origin); };
let leaving = false;
async function exitLobby() {
  if (leaving) return;
  leaving = true;
  try {
    if ((booted || roomId) && !await confirmSessionAction($('confirm'), role === 'host' ? 'end' : 'leave')) return;
    if (roomId) await api(`/rooms/${roomId}/${role === 'host' ? 'end' : 'leave'}`, {});
    stopped = true; stopRuntime();
    if (embedded) notifyParent('emuhub-netplay-exit'); else location.assign('/');
  } catch (error) { fail(error); }
  finally { leaving = false; }
}
const lobby = mountNetplayLobby({ isPlaying: () => booted && !stopped, onExit: exitLobby });
function clearGameSurface() {
  const overlay = $('np-lobby');
  if (overlay) document.body.append(overlay);
  if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
  $('game').replaceChildren(); $('game').hidden = true;
}
const exitRuntime = createSessionExit({
  stop: () => { stopped = true; booted = false; coreReady = false; stopRuntime(); },
  clearPlayer: () => { clearGameSurface(); lobby.show(true); message('Leaving game...'); },
  release: async () => {
    if (!roomId) return;
    try { await api(`/rooms/${roomId}/${role === 'host' ? 'end' : 'leave'}`, {}); }
    catch (error) { if (error.status !== 404) throw error; }
    roomId = null; participantId = undefined; room = undefined;
  },
  returnToLobby: () => location.replace(location.pathname + location.search),
  report: error => { fail(error); $('error').append(button('Retry leaving', exitRuntime)); },
});
function note(text) { logs.push(`${new Date().toISOString().slice(11, 19)} ${String(text).slice(0, 500)}`); if (logs.length > 60) logs.shift(); $('log').textContent = logs.join('\n'); }
function message(text) { $('state').textContent = text; lobby.message(text); }
function fail(error) { $('error').textContent = error.message || 'Netplay request failed.'; }
function finishSession(text) {
  if (stopped) return;
  stopped = true; stopRuntime();
  booted = false; coreReady = false; clearGameSurface();
  $('active').hidden = true; $('rooms').replaceChildren();
  lobby.update({ hasRoom: false }); lobby.selectTab('games'); lobby.show(true);
  $('host').disabled = true; message(text);
  $('error').replaceChildren(button('Return to lobby', () => { location.assign(location.pathname + location.search); }));
}
function startupFailed(error) {
  if (isOptionalUpdateFailure(error)) { note('Optional runtime update check unavailable; using the pinned build.'); return; }
  if (!booted || stopped || coreReady) return;
  note(`Game startup failed: ${String(error?.message || error || 'Unknown error').slice(0, 300)}`);
  if (role === 'host' && roomId) void api(`/rooms/${roomId}/end`, {}).catch(() => {});
  finishSession('The game could not start. Return to the lobby to retry.');
}
window.addEventListener('error', event => startupFailed(event.error || event.message));
window.addEventListener('unhandledrejection', event => startupFailed(event.reason));
async function api(route, body) {
  const response = await fetch(prefix + route, { cache: 'no-store', credentials: 'same-origin', signal: AbortSignal.timeout(10000),
    ...(body === undefined ? {} : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }) });
  let result;
  try { result = await response.json(); }
  catch (error) {
    if (!response.ok) throw Object.assign(new Error(`Netplay request failed (${response.status})`), { status: response.status });
    throw error;
  }
  if (!response.ok) throw Object.assign(new Error(result.error || `Netplay request failed (${response.status})`), { status: response.status });
  return result;
}
async function loadLobbyStatus() {
  try { return await api('/status'); }
  catch (error) {
    if (error.status !== 401) throw error;
    await refreshSessionAccess();
    return api('/status');
  }
}
function button(text, callback) { const item = document.createElement('button'); item.textContent = text; item.onclick = () => Promise.resolve(callback()).catch(fail); return item; }
function row(title, detail) { const entry = document.createElement('div'); entry.className = 'row';
  const name = document.createElement('div'); name.className = 'room-name'; name.textContent = title;
  const secondary = document.createElement('small'); secondary.textContent = detail; name.append(secondary); entry.append(name); return entry; }
async function join(id) {
  if (booted) { fail(new Error('End this session and reload before joining another room.')); return; }
  const request = await api(`/rooms/${id}/join`, {}); participantId = request.participantId;
  roomId = id; role = 'guest'; location.hash = `room=${id}`;
  lobby.selectTab('room');
  message(request.approved ? 'Approved. Starting your game...' : 'Waiting for the host to approve your request.');
  await refresh();
}
async function refresh() {
  if (refreshing || stopped) return; refreshing = true;
  try {
    const list = await api('/rooms');
    const focusedRoom = document.activeElement?.dataset?.room;
    $('rooms').replaceChildren();
    for (const item of list.rooms) {
      const entry = row(item.title, `${item.host.name} · ${item.players}/${item.capacity} players`);
      entry.prepend(playerAvatar(document, item.host));
      if (item.id !== roomId) {
        const joinButton = button('Request to join', () => join(item.id)); joinButton.dataset.room = item.id; entry.append(joinButton);
      }
      $('rooms').append(entry);
    }
    if (focusedRoom) [...$('rooms').querySelectorAll('button')].find(item => item.dataset.room === focusedRoom)?.focus();
    lobby.update({ hasRoom: Boolean(roomId), rooms: list.rooms.length });
    if (!roomId) return;
    room = await api(`/rooms/${roomId}`); $('active').hidden = false;
    lobby.room(room);
    $('room-info').textContent = `${room.title} · ${room.players}/${room.capacity} players`;
    $('invite').value = `${location.origin}/netplay#room=${room.id}`;
    if (role === 'host') participantId = room.participantId;
    else if (!participantId) {
      const participation = await api(`/rooms/${roomId}/participation`); participantId = participation.participantId;
      if (!participantId && !participation.requestId) message('The host declined the request, or it expired.');
      else if (participantId) message('Approved. Starting your game...');
    }
    const connected = booted && Boolean((window.EJS_emulator?.Module?._emuhub_netplay_status?.() || 0) & (role === 'host' ? 4 : 2));
    $('connect').disabled = !participantId || connecting || connected || (booted && !coreReady);
    $('connect').textContent = connected ? 'Connected' : booted ? 'Reconnect' : 'Connect';
    $('disconnect').hidden = role === 'host' || !booted;
    const focusedRequest = document.activeElement?.dataset?.request;
    const focusedDecision = document.activeElement?.dataset?.decision;
    $('end').hidden = role !== 'host'; $('requests').replaceChildren();
    if (role === 'host') for (const request of room.requests || []) {
      const entry = row(request.name, 'Wants to play');
      entry.prepend(playerAvatar(document, request));
      for (const [title, approve] of [['Allow', true], ['Deny', false]]) {
        const action = button(title, async () => { await api(`/rooms/${roomId}/requests/${request.id}/decision`, { approve }); await refresh(); });
        action.dataset.request = request.id; action.dataset.decision = title; entry.append(action);
      }
      $('requests').append(entry);
    }
    if (focusedRequest) [...$('requests').querySelectorAll('button')].find(item => item.dataset.request === focusedRequest && item.dataset.decision === focusedDecision)?.focus();
    if (role === 'host' && coreReady) showJoinNotice(document, room.requests || [], async (id, approve) => {
      await api(`/rooms/${roomId}/requests/${id}/decision`, { approve }); await refresh();
    });
    lobby.update({ hasRoom: true, rooms: list.rooms.length, requests: room.requests?.length || 0 });
    if (shouldAutoLaunch({ role, participantId, session: room.session, booted, starting, stopped })) void start().catch(fail);
  } catch (error) {
    fail(error);
    if (booted && roomId && /ended|expired|not enabled|Sign in/.test(error.message)) {
      finishSession('Room ended. Your normal single-player session is unchanged.');
    }
  } finally { refreshing = false; }
}
function stopRuntime() {
  clearInterval(frameTimer); clearInterval(authTimer); clearInterval(refreshTimer);
  releaseColecoKeypad(); releaseColecoKeypad = () => {};
  try { window.EJS_emulator?.Module?._emuhub_netplay_stop?.(); window.EJS_emulator?.pause(true); } catch {}
}
async function renewSession() {
  if (renewing || stopped) return;
  renewing = true;
  try {
    await refreshSessionAccess({ afterRefresh: async () => {
      if (!roomId || !participantId) return;
      const result = await api(`/rooms/${roomId}/participants/${participantId}/renew`, {});
      note(`Session access renewed (${result.connections} connections).`);
    }, shouldStop: () => stopped, onRetry: () => note('Refreshing session access. Retrying connection...') });
  } catch (error) {
    fail(error);
    finishSession(isTemporaryRenewalFailure(error) ? 'Connection interrupted. Return to the lobby to reconnect.' : 'Netplay access ended. Sign in again.');
  }
  finally { renewing = false; }
}
async function nativeConnect() {
  if (connecting || stopped || !coreReady) return; connecting = true;
  try {
    room = await api(`/rooms/${roomId}`);
    if (role !== 'host' && !room.session) throw new Error('The host has not connected yet. Try Connect again shortly.');
    const emu = window.EJS_emulator; const module = emu.Module;
    if (typeof module._emuhub_netplay_start !== 'function') throw new Error('The isolated Netplay build did not load.');
    if (module._emuhub_netplay_status() & 1) { message('Already connected.'); return; }
    emu.pause(true); message('Connecting players...');
    const start = module.cwrap('emuhub_netplay_start', 'number', ['number', 'string', 'string'], { async: true });
    const result = await start(role === 'host' ? 1 : 0, room.session || '', role === 'host' ? 'Host' : 'Guest');
    wasConnected = false;
    emu.play(true); if (!result) throw new Error('Connection failed. Your single-player core was not changed.');
    message(role === 'host' ? 'Hosting. Approve a player to begin.' : 'Connected as player 2.');
  } catch (error) {
    fail(error);
    try { window.EJS_emulator?.Module?._emuhub_netplay_stop?.(); window.EJS_emulator?.pause(true); } catch {}
    if (role === 'host') {
      if (roomId) void api(`/rooms/${roomId}/end`, {}).catch(() => {});
      finishSession('Multiplayer could not connect. Return to the lobby to retry.');
    } else {
      message('Connection failed. Reconnect to rejoin the host.'); lobby.show(true);
    }
  }
  finally { connecting = false; }
}
async function waitForCoreFrames(emu) {
  const deadline = performance.now() + 300000;
  while (!stopped && performance.now() < deadline) {
    if ((emu?.gameManager?.getFrameNum?.() ?? 0) >= 60) return true;
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  if (stopped) return false;
  throw new Error('The game did not draw frames before the Netplay connection timed out.');
}
async function start() {
  if (!participantId || connecting || starting || stopped) return;
  if (booted) {
    if (!coreReady) { message('Waiting for the game to start...'); return; }
    return nativeConnect();
  }
  starting = true;
  try {
  const candidate = await api(`/candidates/${room.candidateId}`);
  let preferences = presentationPreferences();
  try { preferences = await loadPresentation(candidate); } catch (error) { note(error.message); }
  const assets = `${prefix}/candidates/${candidate.id}/assets/`;
  const biosUrl = candidate.biosFile ? assets + encodeURIComponent(candidate.biosFile) : '';
  if (biosUrl) {
    const biosBytes = candidate.systemId === 'segaCD' ? 131072 : 8192;
    const response = await fetch(biosUrl, { method: 'HEAD', credentials: 'same-origin',
      cache: 'no-store', signal: AbortSignal.timeout(5000) });
    if (!response.ok || Number(response.headers.get('content-length')) !== biosBytes) {
      throw new Error(`The ${candidate.systemId === 'segaCD' ? 'Sega CD' : 'ColecoVision OS-7'} BIOS is unavailable for this Netplay game.`);
    }
  }
  booted = true; lobby.show(false); $('game').replaceChildren(); $('input-tools').hidden = false;
  message('Preparing your game...');
  if (typeof URL.createObjectURL !== 'function') { startupFailed(new Error('Browser object URLs are unavailable. Open a fresh browser tab.')); return; }
  const socketURL = `wss://${location.host}${prefix}/rooms/${roomId}/participants/${participantId}/relay`;
  // Observe only this test transport; never log URLs, identities or wire data.
  const NativeSocket = window.WebSocket;
  window.WebSocket = class extends NativeSocket {
    constructor(url, protocols) {
      super(url, protocols);
      if (String(url) !== socketURL) return;
      this.addEventListener('close', event => note(`Relay closed (${event.code}${event.wasClean ? ', clean' : ', interrupted'}).`));
      this.addEventListener('error', () => note('Relay transport error.'));
    }
  };
  Object.assign(window, { EJS_player: '#game', EJS_core: candidate.core, EJS_gameUrl: assets + encodeURIComponent(candidate.gameFile),
    EJS_biosUrl: biosUrl,
    EJS_gameName: candidate.title, EJS_pathtodata: assets + 'runtime/',
    EJS_startOnLoaded: true, EJS_DEBUG_XX: true, EJS_EXPERIMENTAL_NETPLAY: false,
    EJS_disableDatabases: true, EJS_disableLocalStorage: true, EJS_threads: false,
    EJS_hideSettings: lockedSettings,
    EJS_volume: preferences.volume,
    EJS_defaultControls: standardControls(candidate.core),
    EJS_controlScheme: candidate.systemId === 'arcade' ? 'arcade'
      : ['segaMD', 'segaCD'].includes(candidate.systemId) ? 'segaCD'
        : candidate.systemId === 'nes' ? 'nes' : '',
    EJS_defaultOptions: { webgl2: 'enabled', webgl2Enabled: 'enabled', shader: preferences.shader, rewindEnabled: false, fastForward: false },
    EJS_Buttons: { restart: false, playPause: false, saveState: false, loadState: false, quickSave: false,
      quickLoad: false, cheat: false, saveSavFiles: false, loadSavFiles: false, settings: true, gamepad: true, netplay: false },
    EJS_paths: { [`${candidate.core}-wasm.data`]: assets + 'core.data', [`${candidate.core}-legacy-wasm.data`]: assets + 'core.data', [`${candidate.core}.json`]: prefix + '/report.json' },
    EJS_ready: () => {
      const emu = window.EJS_emulator;
      if (!configurePresentation(emu, preferences)) note('Your selected shader is unavailable in this build; choose one in Settings.');
      attachRuntimeUI(emu, { onExit: exitRuntime });
      if (candidate.core === 'gearcoleco') releaseColecoKeypad = installColecoKeypad(document, emu.gameManager);
    },
    EJS_onGameStart: () => {
      if (stopped) { stopRuntime(); return; }
      if (frameGate) return;
      const emu = window.EJS_emulator;
      note('Waiting for playable core frames before connecting players.');
      frameGate = waitForCoreFrames(emu).then(ready => {
        if (!ready || stopped) return;
        coreReady = true; lobby.attachPlayer(emu.gameManager); note('Isolated core ready');
        installNetplayToolbar(document, { iconUrl: '/netplay-emblem.png', onOpen: () => lobby.show(true) });
        return nativeConnect();
      }).catch(startupFailed);
    } });
  let factory;
  Object.defineProperty(window, 'EJS_Runtime', { configurable: true, get: () => factory, set: value => {
    factory = options => value({ ...options, websocket: { url: socketURL, subprotocol: 'binary' } });
  } });
  for (const level of ['log', 'warn', 'error']) {
    const original = console[level].bind(console);
    console[level] = (...values) => {
      original(...values); const text = values.join(' '); if (/Netplay|desync/i.test(text)) note(text);
      if (level === 'error' && /URL\.createObjectURL|RuntimeError|Aborted\(/.test(text)) startupFailed(new Error(text.slice(0, 300)));
    };
  }
  const script = document.createElement('script'); script.src = assets + 'runtime/loader.js';
  script.onerror = () => startupFailed(new Error('Netplay runtime could not be downloaded.')); document.body.append(script);
  frameTimer = setInterval(() => {
    if (connecting || !coreReady) return; const emu = window.EJS_emulator; const module = emu?.Module;
    if (!module?._emuhub_netplay_status) return;
    const status = module._emuhub_netplay_status();
    if (role === 'guest') {
      if (status & 2) wasConnected = true;
      else if (wasConnected) {
        wasConnected = false; emu.pause(true);
        note('Guest disconnected; game paused to avoid unsynchronized play.');
        message('Disconnected. Reconnect to rejoin the host.');
        return;
      }
    }
    message(`${status & 2 ? 'Player 2 connected' : status & 4 ? 'Player 1 / Hosting' : 'Disconnected'} · Esc or Select + Start opens Netplay`);
    $('np-frame').textContent = `Frame ${emu.gameManager.getFrameNum()} / connection flags ${status}`;
  }, 1000);
  } finally { starting = false; }
}
$('host').onclick = async () => {
  try {
    if (booted || roomId) throw new Error('End your current room before hosting another.');
    const candidateId = lobby.selection();
    if (!candidateId) throw new Error('Choose a Netplay game first.');
    room = await api('/rooms', { visibility: $('visibility').value, candidateId }); roomId = room.id; role = 'host'; participantId = room.participantId;
    location.hash = `room=${roomId}`; lobby.selectTab('room'); await refresh(); await start();
  } catch (error) { fail(error); }
};
$('connect').onclick = () => start().catch(fail);
$('disconnect').onclick = () => {
  if (role === 'host' || !booted || connecting) return;
  window.EJS_emulator?.Module?._emuhub_netplay_stop?.();
  window.EJS_emulator?.pause(true); message('Disconnected. Reconnect to rejoin the host.');
};
$('copy').onclick = () => navigator.clipboard.writeText($('invite').value).then(() => message('Invitation copied.')).catch(fail);
$('end').onclick = async () => {
  if (!await confirmSessionAction($('confirm'), 'end')) return;
  try { await api(`/rooms/${roomId}/end`, {}); stopRuntime(); location.hash = ''; location.reload(); } catch (error) { fail(error); }
};
for (const item of document.querySelectorAll('[data-key]')) item.onclick = () => {
  const manager = window.EJS_emulator?.gameManager; if (!manager || connecting) return;
  const key = Number(item.dataset.key); manager.simulateInput(0, key, 1); setTimeout(() => manager.simulateInput(0, key, 0), key < 4 ? 100 : 400);
};
window.addEventListener('pagehide', () => {
  stopped = true; stopRuntime();
  if (roomId) void fetch(`${prefix}/rooms/${roomId}/${role === 'host' ? 'end' : 'leave'}`, {
    method: 'POST', credentials: 'same-origin', keepalive: true,
    headers: { 'Content-Type': 'application/json' }, body: '{}',
  }).catch(() => {});
});
try {
  authTimer = setInterval(() => { void renewSession(); }, 60000);
  const status = await loadLobbyStatus(); $('host').disabled = !status.canHost;
  message(status.canHost ? 'Host a game or join a friend. Single-player settings stay unchanged.' : 'Join a friend. An administrator hosts during early access.');
  const selection = new URLSearchParams(location.search);
  lobby.catalog(status.games || [status.candidate], { canHost: status.canHost, systems: status.systems,
    system: selection.get('system'), game: selection.get('game') });
  notifyParent('emuhub-netplay-ready');
  refreshTimer = setInterval(() => { if (!document.hidden) void refresh(); }, 3000);
  if (roomId) void join(roomId).catch(fail); else void refresh();
} catch (error) { fail(error); message('Netplay is unavailable.'); notifyParent('emuhub-netplay-error'); }
