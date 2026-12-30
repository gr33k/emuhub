(() => {
  'use strict';

  const SESSION_ENDPOINT = '/api/remote/saves/runtime/session';
  const LATEST_ENDPOINT = '/api/remote/saves/runtime/latest';
  const WRITE_ENDPOINT = '/api/remote/saves/runtime';
  const TICKET_HEADER = 'X-EmuHub-Save-Ticket';
  const BASE_REVISION_HEADER = 'X-EmuHub-Base-Revision';
  const LAUNCH_TOKEN_HEADER = 'X-EmuHub-Launch-Token';
  const REMOTE_SESSION_HEADER = 'X-EmuHub-Remote-Session';
  const REQUEST_TIMEOUT_MS = 2500;
  const SAVE_INTERVAL_MS = 60_000;
  const CAP32_CLOUD_PAUSED = 'Cloud saves temporarily unavailable for Amstrad CPC';
  const CAP32_PLUS_SHA256 = '1994bc5fafdd7722a2b98efa7c7e0868deb02b51be42d72317f76d1d0851014a';
  const CAP32_PLUS_ARCHIVE = `/emulatorjs/cores/cap32-web-plus-${CAP32_PLUS_SHA256}.data`;

  const state = {
    enabled: false,
    blocked: false,
    context: null,
    launchSessionId: '',
    launchToken: '',
    ticket: '',
    ticketExpiresAt: 0,
    baseRevision: 0,
    lastHash: '',
    initialBuffer: null,
    targetKind: 'battery',
    queue: Promise.resolve(),
    intervalId: 0,
    emulator: null,
    pill: null,
    statusText: null,
    statusDot: null,
    cap32PlusRequested: false,
    cdiSlot: '',
    cdiPath: '',
    cdiAcknowledged: null,
    cdiClosing: false,
  };

  function sameCdi() {
    return state.context?.systemId === 'cdi' && state.context.coreId === 'same_cdi';
  }

  function equalBytes(left, right) {
    return left?.length === 8192 && right?.length === 8192 && left.every((byte, i) => byte === right[i]);
  }

  // SAME timekpr.cpp: MK48T08 offsets 0x1ff9..0x1fff are the running clock.
  // Compare progress without clock ticks; transfers and readbacks always use the whole chip.
  function sameCdiProgress(left, right) {
    return left?.length === 8192 && right?.length === 8192
      && left.subarray(0, 0x1ff9).every((byte, i) => byte === right[i]);
  }

  function normalizeContext(input = {}) {
    return {
      systemId: String(input.systemId || '').trim(),
      gameKey: String(input.gameKey || '').trim(),
      title: String(input.title || input.gameKey || '').trim(),
      coreId: String(input.coreId || '').trim(),
    };
  }

  function setLaunchCredentials(sessionId, launchToken) {
    state.launchSessionId = String(sessionId || '').trim();
    state.launchToken = String(launchToken || '').trim();
  }

  function loadLaunchCredentialsFromLocation() {
    const query = new URLSearchParams(window.location.search);
    setLaunchCredentials(query.get('remoteSession'), query.get('remoteLaunchToken'));
  }

  function launchCredentialHeaders() {
    if (!state.launchSessionId || !state.launchToken) return {};
    return {
      [REMOTE_SESSION_HEADER]: state.launchSessionId,
      [LAUNCH_TOKEN_HEADER]: state.launchToken,
    };
  }

  function installStyles() {
    if (document.getElementById('emuhub-save-sync-style')) return;
    const style = document.createElement('style');
    style.id = 'emuhub-save-sync-style';
    style.textContent = `
      #emuhub-save-sync {
        position: fixed;
        top: max(10px, env(safe-area-inset-top));
        right: max(10px, env(safe-area-inset-right));
        z-index: 2147483200;
        display: inline-flex;
        align-items: center;
        gap: 6px;
        min-height: 27px;
        padding: 0 9px;
        border: 1px solid rgba(148, 163, 184, .24);
        border-radius: 999px;
        color: #e5eefc;
        background: linear-gradient(135deg, rgba(8, 15, 30, .92), rgba(15, 23, 42, .86));
        box-shadow: 0 12px 35px rgba(0, 0, 0, .34), inset 0 1px rgba(255, 255, 255, .05);
        backdrop-filter: blur(16px) saturate(135%);
        -webkit-backdrop-filter: blur(16px) saturate(135%);
        font: 600 10px/1 Inter, ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
        letter-spacing: .01em;
        cursor: pointer;
        transition: opacity .18s ease, transform .18s ease, border-color .18s ease;
      }
      #emuhub-save-sync:hover { transform: translateY(-1px); border-color: rgba(96, 165, 250, .45); }
      #emuhub-save-sync:focus-visible { outline: 2px solid #60a5fa; outline-offset: 3px; }
      #emuhub-save-sync .emuhub-save-dot {
        width: 6px;
        height: 6px;
        flex: 0 0 auto;
        border-radius: 999px;
        background: #60a5fa;
        box-shadow: 0 0 0 3px rgba(96, 165, 250, .13), 0 0 10px rgba(96, 165, 250, .6);
      }
      #emuhub-save-sync[data-state="saving"] .emuhub-save-dot {
        background: #f59e0b;
        box-shadow: 0 0 0 4px rgba(245, 158, 11, .13), 0 0 14px rgba(245, 158, 11, .65);
        animation: emuhub-save-pulse .9s ease-in-out infinite alternate;
      }
      #emuhub-save-sync[data-state="synced"] .emuhub-save-dot {
        background: #34d399;
        box-shadow: 0 0 0 4px rgba(52, 211, 153, .13), 0 0 14px rgba(52, 211, 153, .6);
      }
      #emuhub-save-sync[data-state="conflict"] .emuhub-save-dot,
      #emuhub-save-sync[data-state="error"] .emuhub-save-dot {
        background: #fb7185;
        box-shadow: 0 0 0 4px rgba(251, 113, 133, .13), 0 0 14px rgba(251, 113, 133, .6);
      }
      #emuhub-save-sync .emuhub-save-label { display: none; }
      #emuhub-save-sync .emuhub-save-status { color: #f8fafc; }
      /* Follow EmulatorJS's own idle, tap and pause behavior, not a second timer. */
      body:has(.ejs_menu_bar_hidden) #emuhub-save-sync[data-routine="true"] { display: none; }
      html[data-emuhub-host-chrome-hidden="true"] #emuhub-save-sync,
      :fullscreen #emuhub-save-sync,
      :-webkit-full-screen #emuhub-save-sync { display: none !important; }
      @keyframes emuhub-save-pulse { to { opacity: .45; transform: scale(.75); } }
      @media (max-width: 700px) {
        #emuhub-save-sync { top: max(8px, env(safe-area-inset-top)); right: max(8px, env(safe-area-inset-right)); }
      }
    `;
    document.head.appendChild(style);
  }

  function ensurePill() {
    if (state.pill?.isConnected) return state.pill;
    installStyles();
    const pill = document.createElement('button');
    pill.id = 'emuhub-save-sync';
    pill.type = 'button';
    pill.dataset.state = 'ready';
    pill.setAttribute('aria-label', 'Open EmuHub save profile');
    pill.innerHTML = '<span class="emuhub-save-dot" aria-hidden="true"></span><span class="emuhub-save-label">Cloud save</span><span class="emuhub-save-status" aria-live="polite">Ready</span>';
    pill.addEventListener('click', () => {
      window.open('/profile?tab=saves', '_blank', 'noopener,noreferrer');
    });
    document.body.appendChild(pill);
    state.pill = pill;
    state.statusText = pill.querySelector('.emuhub-save-status');
    state.statusDot = pill.querySelector('.emuhub-save-dot');
    return pill;
  }

  function setStatus(kind, text, title = '') {
    if (!state.enabled && kind !== 'error') return;
    const pill = ensurePill();
    pill.dataset.state = kind;
    pill.dataset.routine = String(!state.blocked && kind !== 'error' && kind !== 'conflict');
    if (state.statusText) state.statusText.textContent = text;
    pill.title = title || `EmuHub cloud save: ${text}`;
  }

  async function fetchWithTimeout(url, init = {}, timeoutMs = REQUEST_TIMEOUT_MS) {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), timeoutMs);
    try {
      return await fetch(url, {
        credentials: 'same-origin',
        cache: 'no-store',
        ...init,
        signal: controller.signal,
      });
    } finally {
      window.clearTimeout(timer);
    }
  }

  // The same-origin player shell owns the modal. Never send a save ticket to the parent.
  async function chooseBeforePlay(payload, reopen) {
    const frame = window.frameElement;
    const current = payload.latest;
    const conflict = payload.conflicts[0];
    const stopped = () => Object.assign(new Error('Review your saves in Profile before playing.'), { stopLaunch: true });
    if (!frame || !current?.id || !conflict?.id || !payload.ticket) throw stopped();
    const keep = await new Promise(resolve => {
      const event = new CustomEvent('emuhub-save-choice', {
        cancelable: true, bubbles: true, detail: { current, conflict, answer: resolve },
      });
      if (frame.dispatchEvent(event)) resolve('unavailable');
    }).catch(() => { throw stopped(); });
    if (keep === null) throw Object.assign(stopped(), { cancelled: true });
    if (!['current', 'conflict'].includes(keep) || !frame.isConnected) throw stopped();
    try {
      const response = await fetchWithTimeout('/api/remote/saves/versions/' + encodeURIComponent(conflict.id) + '/resolve', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', [TICKET_HEADER]: payload.ticket },
        body: JSON.stringify({ expectedCurrentId: current.id, keep }),
      }, 10000);
      if (!response.ok) throw stopped();
      const chosen = keep === 'current' ? current : conflict;
      const result = await response.json();
      if (!result.version?.id || result.version.sha256 !== chosen.sha256) throw stopped();
      if (!await reopen(result.version.id)) throw stopped();
      return true;
    } catch (error) {
      throw error?.stopLaunch ? error : stopped();
    }
  }

  async function createSession({ hydrate = false, expectedId = '' } = {}) {
    const response = await fetchWithTimeout(SESSION_ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...launchCredentialHeaders() },
      body: JSON.stringify(state.cap32PlusRequested ? { ...state.context, cap32Plus: true } : state.context),
    });
    if (!response.ok) return false;
    const payload = await response.json();
    if (sameCdi()) {
      if (payload.enabled === false) return false;
      if (!/^[a-f0-9]{32}$/.test(payload.cdiSlot) || (state.cdiSlot && state.cdiSlot !== payload.cdiSlot)
        || payload.target?.kind !== 'battery' || payload.target?.coreId !== 'same_cdi'
        || payload.target.maxBytes !== 8192 || !Array.isArray(payload.conflicts)
        || (payload.latest !== null && (!Number.isSafeInteger(payload.latest?.revision)
          || payload.latest.revision <= 0 || !/^[a-f0-9]{64}$/.test(payload.latest.sha256)))) {
        throw new Error('Invalid CD-i cloud slot or changed profile');
      }
      state.cdiSlot = payload.cdiSlot;
    }
    if (expectedId && payload.latest?.id !== expectedId) return false;
    if (hydrate && payload.conflicts?.length) {
      return chooseBeforePlay(payload, id => createSession({ hydrate: true, expectedId: id }));
    }
    if (state.cap32PlusRequested && (payload.cap32Plus?.format !== 'cap32-web-plus-v1' ||
        payload.cap32Plus?.archiveUrl !== CAP32_PLUS_ARCHIVE || payload.target?.kind !== 'state')) return false;
    if (!/^[A-Za-z0-9_-]{43}$/.test(String(payload.ticket || ''))) return false;
    state.ticket = payload.ticket;
    state.ticketExpiresAt = Date.parse(payload.expiresAt || '') || 0;
    state.targetKind = String(payload.target?.kind || 'battery');
    // Renewing a ticket does not load another device's save into this runtime.
    // Advance the local base only when restoring or acknowledging a write.
    if (hydrate) {
      state.baseRevision = Number.isSafeInteger(payload.latest?.revision) ? payload.latest.revision : 0;
      state.lastHash = typeof payload.latest?.sha256 === 'string' ? payload.latest.sha256 : '';
    }
    if (hydrate && payload.latest) {
      const latestResponse = await fetchWithTimeout(LATEST_ENDPOINT, {
        headers: { [TICKET_HEADER]: state.ticket },
      }, 5000);
      if (!latestResponse.ok) {
        if (state.cap32PlusRequested && latestResponse.status === 409) {
          const payload = await latestResponse.json().catch(() => null);
          if (payload?.code === 'SAVE_SYNC_CAP32_LEGACY_PROTECTED') {
            const error = new Error('The earlier revision is preserved in Profile. This game can continue without automatic saves.');
            error.code = payload.code;
            throw error;
          }
        }
        throw new Error(`Latest save could not be loaded (${latestResponse.status})`);
      }
      const bytes = new Uint8Array(await latestResponse.arrayBuffer());
      if (sameCdi()) {
        const hash = await digest(bytes);
        if (bytes.length !== 8192 || (hash && hash !== state.lastHash)
          || latestResponse.headers.get('X-EmuHub-Save-SHA256') !== state.lastHash
          || latestResponse.headers.get('X-EmuHub-Save-Revision') !== String(state.baseRevision)) {
          throw new Error('CD-i save changed during restore');
        }
      }
      if (expectedId && latestResponse.headers.get('X-EmuHub-Save-SHA256') !== payload.latest.sha256) return false;
      const maxBytes = Number(payload.target?.maxBytes || 0);
      if (!bytes.length || !maxBytes || bytes.length > maxBytes) throw new Error('Latest save failed client size validation');
      state.initialBuffer = bytes;
    }
    return true;
  }

  async function ensureFreshTicket() {
    if (state.ticket && state.ticketExpiresAt - Date.now() > 60_000) return true;
    return createSession({ hydrate: false });
  }

  async function digest(bytes) {
    if (!globalThis.crypto?.subtle) return '';
    const view = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
    const hash = await globalThis.crypto.subtle.digest('SHA-256', view);
    return Array.from(new Uint8Array(hash), (value) => value.toString(16).padStart(2, '0')).join('');
  }

  function ensureFsPath(FS, filePath) {
    const segments = String(filePath || '').split('/');
    let current = '';
    for (const segment of segments.slice(0, -1)) {
      if (!segment) continue;
      current += `/${segment}`;
      if (!FS.analyzePath(current).exists) FS.mkdir(current);
    }
  }

  // MAME opens the clock chip during callMain, before the usual EJS start hook.
  // Give the mounted CHD a profile-specific basename without touching the original disc or local saves.
  function installCdiRuntime(emulator) {
    const start = emulator.startGame;
    emulator.startGame = function (...args) {
      const manager = this.gameManager;
      const fs = manager?.FS;
      try {
        if (this.getCore() !== 'same_cdi' || typeof manager.Module?._eh_nvram !== 'function'
          || !/^[^/\\\0]+\.chd$/i.test(this.fileName)) throw new Error('Unsupported CD-i runtime');
        const name = 'eh-' + state.cdiSlot;
        const path = '/data/saves/SAME_CDI/same_cdi/nvram/' + name + '/cdimono1/mk48t08';
        const read = file => fs.analyzePath(file).exists ? fs.readFile(file) : null;
        const local = read(path);
        const remote = state.initialBuffer;
        if (local && !sameCdiProgress(local, remote) && (!remote || !sameCdiProgress(local, read(path + '.synced')))) {
          throw new Error('Unsynced CD-i save preserved on this device');
        }
        fs.rename('/' + this.fileName, '/' + name + '.chd');
        this.fileName = name + '.chd';
        if (remote) {
          ensureFsPath(fs, path);
          fs.writeFile(path, remote);
          if (!equalBytes(read(path), remote)) throw new Error('CD-i save readback failed');
          fs.writeFile(path + '.synced', remote);
        }
        state.initialBuffer = null;
        state.cdiAcknowledged = remote;
        state.cdiPath = path;
      } catch (error) {
        state.blocked = true;
        setStatus('error', 'Restore stopped', error.message);
        this.startGameError(error.message);
        return;
      }
      return start.apply(this, args);
    };
  }

  function hydrateRuntime() {
    if (!state.initialBuffer || !state.emulator?.gameManager) return;
    try {
      const manager = state.emulator.gameManager;
      if (state.targetKind === 'state') {
        manager.loadState(state.initialBuffer);
        state.initialBuffer = null;
        setStatus('synced', 'Restored', 'The latest server state was restored when gameplay started.');
        return;
      }
      const targetPath = String(manager.getSaveFilePath?.() || '');
      if (!targetPath.startsWith('/data/saves/') || targetPath.includes('..')) {
        throw new Error('Runtime returned an unsafe save path');
      }
      ensureFsPath(manager.FS, targetPath);
      if (manager.FS.analyzePath(targetPath).exists) manager.FS.unlink(targetPath);
      manager.FS.writeFile(targetPath, state.initialBuffer);
      manager.loadSaveFiles();
      state.initialBuffer = null;
      setStatus('synced', 'Restored', 'The latest server save was restored before the first gameplay frame.');
    } catch (error) {
      state.blocked = true;
      setStatus('error', 'Restore failed', error instanceof Error ? error.message : 'The server save could not be restored.');
      console.warn('[EmuHub Save Sync] Restore failed; uploads are blocked to protect the server copy:', error);
    }
  }

  async function upload(bytes, retry = true) {
    if (!state.enabled || state.blocked || !bytes) return;
    const view = bytes instanceof Uint8Array
      ? new Uint8Array(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength))
      : new Uint8Array(bytes);
    if (!view.length) return;
    if (sameCdi() && (view.length !== 8192 || sameCdiProgress(view, state.cdiAcknowledged))) return;
    const nextHash = sameCdi() ? '' : await digest(view);
    if (nextHash && nextHash === state.lastHash) return;
    if (!await ensureFreshTicket()) throw new Error('Save session could not be renewed');
    setStatus('saving', 'Saving…');
    const response = await fetchWithTimeout(WRITE_ENDPOINT, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/octet-stream',
        [TICKET_HEADER]: state.ticket,
        [BASE_REVISION_HEADER]: String(state.baseRevision || 0),
      },
      body: view,
      keepalive: view.byteLength <= 64 * 1024,
    }, 10_000);
    if (response.status === 401 && retry) {
      state.ticket = '';
      state.ticketExpiresAt = 0;
      return upload(view, false);
    }
    const payload = await response.json().catch(() => ({}));
    if (response.status === 410 && ['SAVE_SYNC_RESET', 'SAVE_SYNC_DISABLED'].includes(payload.code)) {
      state.blocked = true;
      const reset = payload.code === 'SAVE_SYNC_RESET';
      setStatus(
        'ready',
        reset ? 'Scores reset' : 'Save off',
        reset
          ? 'Stored Arcade scores were reset. Relaunch the game before saving again.'
          : 'Automatic saves were disabled. Relaunch after they are enabled.',
      );
      return;
    }
    if (response.status === 409 && payload.code === 'SAVE_SYNC_CONFLICT') {
      state.blocked = true;
      if (payload.version?.status === 'history') {
        setStatus('ready', 'Saved to History', 'A newer save is active. Sync paused. Reopen the game to continue from the current save.');
      } else {
        setStatus('conflict', 'Conflict saved', 'Both copies were preserved. Open Profile to review the conflict.');
      }
      return;
    }
    if (!response.ok) throw new Error(payload.error || `Save upload failed (${response.status})`);
    if (sameCdi() && (!Number.isSafeInteger(payload.version?.revision) || payload.version.revision < 1
      || !/^[a-f0-9]{64}$/.test(payload.version.sha256))) throw new Error('Invalid CD-i save acknowledgement');
    state.baseRevision = Number(payload.version?.revision || state.baseRevision || 0);
    state.lastHash = String(payload.version?.sha256 || nextHash || '');
    if (sameCdi()) {
      state.cdiAcknowledged = view;
      const fs = state.emulator.gameManager.FS;
      if (fs.analyzePath(state.cdiPath).exists) fs.writeFile(state.cdiPath + '.synced', view);
    }
    setStatus('synced', payload.deduplicated ? 'Up to date' : 'Synced');
  }

  function queueUpload(bytes) {
    if (!bytes || state.blocked) return;
    const copy = bytes instanceof Uint8Array
      ? new Uint8Array(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength))
      : new Uint8Array(bytes);
    state.queue = state.queue
      .catch(() => {})
      .then(() => upload(copy))
      .catch((error) => {
        setStatus('error', 'Sync paused', error instanceof Error ? error.message : 'Automatic save sync failed.');
        console.warn('[EmuHub Save Sync] Upload paused:', error);
      });
  }

  function captureNow() {
    if (!state.enabled || state.blocked || !state.emulator?.started || !state.emulator.gameManager) return;
    try {
      if (sameCdi()) {
        if (!state.cdiPath || state.cdiClosing) return;
        const manager = state.emulator.gameManager;
        manager.Module._eh_nvram();
        const bytes = manager.FS.readFile(state.cdiPath);
        if (bytes.length !== 8192) throw new Error('Invalid CD-i NVRAM size');
        queueUpload(bytes);
        return bytes;
      }
      if (state.targetKind === 'state') {
        queueUpload(state.emulator.gameManager.getState());
        return;
      }
      state.emulator.gameManager.saveSaveFiles();
    } catch (error) {
      console.warn('[EmuHub Save Sync] Runtime save capture failed:', error);
    }
  }

  async function flushCdi() {
    if (!sameCdi() || !state.enabled || !state.emulator?.started) return true;
    const finalBytes = captureNow();
    if (!finalBytes) return false;
    state.cdiClosing = true;
    await state.queue;
    const synced = sameCdiProgress(finalBytes, state.cdiAcknowledged);
    if (!synced) state.cdiClosing = false;
    return synced;
  }

  function attachRuntimeHooks() {
    state.emulator = window.EJS_emulator || null;
    if (!state.emulator) {
      state.blocked = true;
      setStatus('error', 'Runtime unavailable');
      return;
    }
    if (sameCdi()) {
      installCdiRuntime(state.emulator);
    } else if (state.targetKind === 'state') {
      state.emulator.on('saveState', (payload) => queueUpload(payload?.state));
    } else {
      state.emulator.on('saveSaveFiles', queueUpload);
    }
    state.emulator.on('exit', captureNow);
    const startButton = document.querySelector('.ejs_start_button');
    if (startButton instanceof HTMLElement) {
      startButton.click();
    } else {
      state.blocked = true;
      setStatus('error', 'Start blocked', 'EmulatorJS did not expose its start control.');
    }
  }

  function installLifecycleHooks() {
    window.EJS_startOnLoaded = false;
    const previousReady = window.EJS_ready;
    window.EJS_ready = (...args) => {
      try { previousReady?.(...args); } catch (error) { console.warn('[EmuHub Player] Existing ready hook failed:', error); }
      attachRuntimeHooks();
    };

    const previousGameStart = window.EJS_onGameStart;
    window.EJS_onGameStart = (...args) => {
      hydrateRuntime();
      try { previousGameStart?.(...args); } catch (error) { console.warn('[EmuHub Player] Existing start hook failed:', error); }
      if (state.intervalId) window.clearInterval(state.intervalId);
      state.intervalId = window.setInterval(captureNow, sameCdi() ? 15000 : SAVE_INTERVAL_MS);
      if (!state.blocked) setStatus('synced', state.baseRevision > 0 ? 'Restored' : 'Ready');
    };

    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') captureNow();
    }, { passive: true });
    window.addEventListener('pagehide', captureNow, { passive: true });
  }

  async function prepare(input) {
    const context = normalizeContext(input);
    const cap32 = context.systemId === 'amstradcpc' && context.coreId === 'cap32';
    if (cap32 && typeof input?.selectCap32PlusArchive !== 'function') {
      state.context = context;
      state.enabled = false;
      state.blocked = true;
      state.initialBuffer = null;
      state.ticket = '';
      state.ticketExpiresAt = 0;
      if (state.intervalId) window.clearInterval(state.intervalId);
      state.intervalId = 0;
      setStatus('error', CAP32_CLOUD_PAUSED,
        'Existing Amstrad CPC cloud revisions are preserved. Restore and upload are paused until gameplay restore is qualified.');
      return { enabled: false, blocked: true, reason: 'CAP32_CLOUD_UNQUALIFIED' };
    }
    if (state.enabled) return { enabled: true };
    state.cap32PlusRequested = cap32;
    state.context = context;
    if (!state.launchSessionId || !state.launchToken) loadLaunchCredentialsFromLocation();
    if (!state.context.systemId || !state.context.gameKey || !state.context.coreId) return { enabled: false };
    try {
      const enabled = await createSession({ hydrate: true });
      if (!enabled) {
        if (cap32) setStatus('error', CAP32_CLOUD_PAUSED);
        return { enabled: false };
      }
      if (cap32) {
        const archive = await fetchWithTimeout(CAP32_PLUS_ARCHIVE, {}, 15_000);
        if (!archive.ok) throw new Error('Qualified cap32 archive is unavailable');
        const bytes = await archive.arrayBuffer();
        if (bytes.byteLength !== 4146304 || await digest(bytes) !== CAP32_PLUS_SHA256) {
          throw new Error('Qualified cap32 archive failed validation');
        }
        input.selectCap32PlusArchive(URL.createObjectURL(new Blob([bytes], { type: 'application/octet-stream' })));
      }
      state.enabled = true;
      ensurePill();
      setStatus('ready', state.baseRevision > 0 ? 'Preparing restore…' : 'Ready');
      installLifecycleHooks();
      return { enabled: true, latestRevision: state.baseRevision };
    } catch (error) {
      state.enabled = false;
      state.blocked = true;
      if (error?.stopLaunch) return { enabled: false, stopLaunch: true, cancelled: !!error.cancelled };
      if (sameCdi() && state.cdiSlot) {
        setStatus('error', 'Restore stopped', 'Could not verify the CD-i save. Reopen the game.');
        return { enabled: false, stopLaunch: true };
      }
      if (cap32) {
        state.ticket = '';
        state.ticketExpiresAt = 0;
        state.initialBuffer = null;
        if (error?.code === 'SAVE_SYNC_CAP32_LEGACY_PROTECTED') {
          setStatus('error', 'Older cloud save kept', error.message);
        } else {
          setStatus('error', CAP32_CLOUD_PAUSED);
        }
      }
      console.warn('[EmuHub Save Sync] Automatic save sync is unavailable for this launch:', error);
      return { enabled: false };
    }
  }

  loadLaunchCredentialsFromLocation();
  window.EmuHubSaveSync = Object.freeze({ prepare, setLaunchCredentials, chooseBeforePlay, flushCdi });
})();
