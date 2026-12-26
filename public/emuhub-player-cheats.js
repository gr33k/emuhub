(function installEmuHubPlayerCheats(global) {
  'use strict';

  if (!global || global.EmuHubPlayerCheats) return;

  const RETRY_DELAYS_MS = [100, 300, 800, 1600, 3000, 5000, 10_000, 20_000, 30_000];
  const pending = new Map();
  let hardcoreSuppressed = false;

  function cleanText(value, maxLength) {
    return String(value == null ? '' : value).trim().slice(0, maxLength);
  }

  function normalizeCheats(value) {
    if (!Array.isArray(value)) return [];
    const seen = new Set();
    const entries = [];
    for (const raw of value) {
      const id = cleanText(raw?.id, 240);
      const title = cleanText(raw?.title || raw?.name || id, 240);
      const code = cleanText(raw?.code || raw?.value, 4096);
      if (!title || !code || title.includes('??') || code.includes('??')) continue;
      const identity = id || `${title}\u0000${code}`;
      if (seen.has(identity)) continue;
      seen.add(identity);
      entries.push(Object.freeze({
        id: identity,
        title,
        code,
        detail: cleanText(raw?.detail || raw?.description, 1000),
        source: cleanText(raw?.source, 64),
      }));
    }
    return entries;
  }

  function entryKey(entry) {
    return `${cleanText(entry?.desc || entry?.title || entry?.name, 240)}\u0000${cleanText(entry?.code || entry?.value, 4096)}`;
  }

  function buildRuntimeEntries(emulator, attached, cheatsEnabled) {
    const existing = [
      ...(Array.isArray(emulator?.cheats) ? emulator.cheats : []),
      ...(Array.isArray(emulator?.allSettings?.cheats) ? emulator.allSettings.cheats : []),
      ...(Array.isArray(emulator?.settings?.cheats) ? emulator.settings.cheats : []),
    ];
    const existingByKey = new Map(existing.map((entry) => [entryKey(entry), entry]));
    const attachedKeys = new Set();
    const runtimeEntries = attached.map((entry) => {
      const key = `${entry.title}\u0000${entry.code}`;
      attachedKeys.add(key);
      const previous = existingByKey.get(key);
      return {
        desc: entry.title,
        code: entry.code,
        checked: previous?.checked === true || previous?.enabled === true,
        is_permanent: true,
        emuhub_id: entry.id,
        emuhub_source: entry.source,
        emuhub_detail: entry.detail,
      };
    });

    // Preserve cheats manually entered through EmulatorJS only while cheats
    // are enabled. Catalog-backed entries remain authoritative and refresh
    // from the database; disabling the account/game policy clears both kinds.
    if (cheatsEnabled) {
      for (const entry of existing) {
        const key = entryKey(entry);
        if (!key || attachedKeys.has(key) || entry?.is_permanent === true) continue;
        attachedKeys.add(key);
        runtimeEntries.push(entry);
      }
    }
    return runtimeEntries;
  }

  function syncLoadedRuntime(attached, cheatsEnabled) {
    const emulator = global.EJS_emulator;
    // EmulatorJS creates gameManager before the libretro core has finished
    // wiring its native callbacks. Calling setCheat during that window can
    // invoke an unready WASM function table and throw a signature-mismatch
    // RuntimeError. Only synchronize after the real game-start boundary.
    if (!emulator || emulator.started !== true || !emulator.gameManager || typeof emulator.updateCheatUI !== 'function') return false;
    const effectiveEnabled = cheatsEnabled === true && !hardcoreSuppressed;
    const runtimeEntries = buildRuntimeEntries(
      emulator,
      effectiveEnabled ? attached : [],
      effectiveEnabled,
    );
    emulator.cheats = runtimeEntries;
    emulator.allSettings = emulator.allSettings || {};
    emulator.settings = emulator.settings || {};
    emulator.allSettings.cheats = runtimeEntries;
    emulator.settings.cheats = runtimeEntries;
    const clientCoreLane = new URLSearchParams(global.location?.search || '').get('clientCoreLane') || '';
    if (!(clientCoreLane === 'lg-webos' && runtimeEntries.length === 0)) {
      try {
        emulator.updateCheatUI();
      } catch {
        // Some cores intentionally expose no functional cheat callback. Keep
        // the game running and leave the catalog available for a later retry
        // instead of surfacing an uncaught WASM RuntimeError.
        return false;
      }
    }
    if (typeof emulator.saveSettings === 'function') emulator.saveSettings();
    return true;
  }

  function scheduleRuntimeSync(attached, cheatsEnabled) {
    let synchronized = false;
    for (const delay of RETRY_DELAYS_MS) {
      global.setTimeout(() => {
        if (synchronized) return;
        synchronized = syncLoadedRuntime(attached, cheatsEnabled);
        if (synchronized) {
          global.__emuhubPlayerCheats = Object.freeze({
            ...(global.__emuhubPlayerCheats || {}),
            runtimeSynchronized: true,
          });
        }
      }, delay);
    }
  }

  function publishCatalog(payload) {
    const attached = normalizeCheats(payload?.cheats);
    const enabled = payload?.enabled === true && !hardcoreSuppressed;
    global.EJS_cheats = enabled ? attached.map((entry) => [entry.title, entry.code]) : [];
    global.__emuhubAttachedCheats = Object.freeze((enabled ? attached : []).slice());
    global.__emuhubPlayerCheats = Object.freeze({
      enabled,
      count: attached.length,
      hardcoreSuppressed,
      game: payload?.game || null,
      match: payload?.match || null,
      runtimeSynchronized: false,
    });
    scheduleRuntimeSync(attached, enabled);
    return global.__emuhubPlayerCheats;
  }

  function disableForHardcore() {
    hardcoreSuppressed = true;
    global.EJS_cheats = [];
    global.__emuhubAttachedCheats = Object.freeze([]);
    global.__emuhubPlayerCheats = Object.freeze({
      ...(global.__emuhubPlayerCheats || {}),
      enabled: false,
      hardcoreSuppressed: true,
      runtimeSynchronized: false,
    });
    scheduleRuntimeSync([], false);
    return global.__emuhubPlayerCheats;
  }

  async function load({ systemId, gameKey } = {}) {
    const normalizedSystemId = cleanText(systemId, 64);
    const normalizedGameKey = cleanText(gameKey, 512);
    const params = new URLSearchParams(global.location?.search || '');
    if (params.get('remoteSession') || params.get('remoteLaunchToken')) {
      return { enabled: false, count: 0, skipped: 'remote-session' };
    }
    if (!normalizedSystemId || !normalizedGameKey) {
      return { enabled: false, count: 0, skipped: 'missing-game' };
    }
    const requestKey = `${normalizedSystemId}:${normalizedGameKey}`;
    if (pending.has(requestKey)) return pending.get(requestKey);

    const request = fetch(
      `/api/player/cheats?systemId=${encodeURIComponent(normalizedSystemId)}&gameKey=${encodeURIComponent(normalizedGameKey)}`,
      { cache: 'no-store', credentials: 'same-origin' },
    )
      .then((response) => response.ok ? response.json() : null)
      .then((payload) => payload ? publishCatalog(payload) : { enabled: false, count: 0 })
      .catch(() => ({ enabled: false, count: 0 }));
    pending.set(requestKey, request);
    return request;
  }

  global.EmuHubPlayerCheats = Object.freeze({ disableForHardcore, load });
}(window));
