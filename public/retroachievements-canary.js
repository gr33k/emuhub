const DEFAULT_MODE = 'softcore';
const ACHIEVEMENT_MODES = new Set(['softcore', 'hardcore']);
const LAUNCH_ENDPOINT = '/api/remote/retroachievements/launch';
const CONNECT_PROXY_PATH = '/api/ra';
const EVENT_ENDPOINT = '/api/ra/events';
const REQUEST_TIMEOUT_MS = 8000;
const EVENT_POLL_INTERVAL_MS = 750;
const EVENT_POLL_TIMEOUT_MS = 5000;
const STARTUP_WATCHDOG_MS = 30_000;
const LARGE_MEDIA_PREFLIGHT_TIMEOUT_MS = 120_000;
const CONFIG_PATCH_MARKER = '__emuhubRetroAchievementsCanaryConfigV1';
const CORE_DELIVERY_PATCH_MARKER = '__emuhubRetroAchievementsCoreDeliveryV1';
const ISOLATED_CORE_ID_PATTERN = /^[A-Za-z0-9_-]+-ra-casual$/;
const CORE_BUILD_REVISION_PATTERN = /^[A-Za-z0-9._-]{1,180}$/;
const MEDIA_ORIGIN = 'https://media.retroachievements.org';
const OPT_IN_SYSTEMS = new Set(['supergrafx', 'neogeoaes', 'colecovision']);

function launchCredentialHeaders() {
  const query = new URLSearchParams(globalThis.location?.search || '');
  const sessionId = String(query.get('remoteSession') || '').trim();
  const launchToken = String(query.get('remoteLaunchToken') || '').trim();
  if (!sessionId || !launchToken) return {};
  return {
    'X-EmuHub-Remote-Session': sessionId,
    'X-EmuHub-Launch-Token': launchToken,
  };
}

const CANARY_LANES = Object.freeze({
  snes: Object.freeze({ systemId: 'snes', coreId: 'snes9x-ra-casual', standardCoreLabel: 'SNES', standardCoreIds: Object.freeze(['snes', 'snes9x']) }),
  segaMD: Object.freeze({ systemId: 'segaMD', coreId: 'genesis-plus-gx-ra-casual', standardCoreLabel: 'Genesis / Mega Drive', standardCoreIds: Object.freeze(['segaMD', 'genesis_plus_gx']) }),
  segaCD: Object.freeze({ systemId: 'segaCD', coreId: 'genesis-plus-gx-ra-casual', standardCoreLabel: 'Sega CD', standardCoreIds: Object.freeze(['segaCD', 'picodrive', 'genesis_plus_gx']), preflightTimeoutMs: LARGE_MEDIA_PREFLIGHT_TIMEOUT_MS }),
  segaGG: Object.freeze({ systemId: 'segaGG', coreId: 'genesis-plus-gx-ra-casual', standardCoreLabel: 'Game Gear', standardCoreIds: Object.freeze(['segaGG', 'segagg', 'genesis_plus_gx', 'gearsystem']) }),
  segaMS: Object.freeze({ systemId: 'segaMS', coreId: 'genesis-plus-gx-ra-casual', standardCoreLabel: 'Master System', standardCoreIds: Object.freeze(['segaMS', 'segams', 'smsplus', 'genesis_plus_gx', 'gearsystem']) }),
  segaSG: Object.freeze({ systemId: 'segaSG', coreId: 'genesis-plus-gx-ra-casual', standardCoreLabel: 'SG-1000', standardCoreIds: Object.freeze(['segaSG', 'segasg', 'segaMS', 'segams', 'genesis_plus_gx', 'gearsystem']) }),
  gb: Object.freeze({ systemId: 'gb', coreId: 'gambatte-ra-casual', standardCoreLabel: 'Game Boy', standardCoreIds: Object.freeze(['gb', 'gambatte']) }),
  gbc: Object.freeze({ systemId: 'gbc', coreId: 'gambatte-ra-casual', standardCoreLabel: 'Game Boy Color', standardCoreIds: Object.freeze(['gbc', 'gb', 'gambatte']) }),
  gba: Object.freeze({ systemId: 'gba', coreId: 'mgba-ra-casual', standardCoreLabel: 'Game Boy Advance', standardCoreIds: Object.freeze(['gba', 'mgba']) }),
  nes: Object.freeze({ systemId: 'nes', coreId: 'fceumm-ra-casual', standardCoreLabel: 'NES', standardCoreIds: Object.freeze(['nes', 'nestopia', 'fceumm', 'fceumm-ra-casual']) }),
  fds: Object.freeze({ systemId: 'fds', coreId: 'mesen-ra-casual', standardCoreLabel: 'Famicom Disk System', standardCoreIds: Object.freeze(['fds', 'mesen', 'mesen-ra-casual']) }),
  atari2600: Object.freeze({ systemId: 'atari2600', coreId: 'stella2014-ra-casual', standardCoreLabel: 'Atari 2600', standardCoreIds: Object.freeze(['atari2600', 'stella', 'stella2014']) }),
  atari7800: Object.freeze({ systemId: 'atari7800', coreId: 'prosystem-ra-casual', standardCoreLabel: 'Atari 7800', standardCoreIds: Object.freeze(['atari7800', 'prosystem']) }),
  channelf: Object.freeze({ systemId: 'channelf', coreId: 'freechaf-ra-casual', standardCoreLabel: 'Channel F', standardCoreIds: Object.freeze(['channelf', 'freechaf']) }),
  intv: Object.freeze({ systemId: 'intv', coreId: 'freeintv-ra-casual', standardCoreLabel: 'Intellivision', standardCoreIds: Object.freeze(['intv', 'freeintv']) }),
  lynx: Object.freeze({ systemId: 'lynx', coreId: 'handy-ra-casual', standardCoreLabel: 'Atari Lynx', standardCoreIds: Object.freeze(['lynx', 'handy', 'mednafen_lynx']) }),
  ngp: Object.freeze({ systemId: 'ngp', coreId: 'mednafen_ngp-ra-casual', standardCoreLabel: 'Neo Geo Pocket', standardCoreIds: Object.freeze(['ngp', 'mednafen_ngp']) }),
  odyssey2: Object.freeze({ systemId: 'odyssey2', coreId: 'o2em-ra-casual', standardCoreLabel: 'Odyssey 2', standardCoreIds: Object.freeze(['odyssey2', 'o2em']) }),
  vectrex: Object.freeze({ systemId: 'vectrex', coreId: 'vecx-ra-casual', standardCoreLabel: 'Vectrex', standardCoreIds: Object.freeze(['vectrex', 'vecx']) }),
  vb: Object.freeze({ systemId: 'vb', coreId: 'beetle_vb-ra-casual', standardCoreLabel: 'Virtual Boy', standardCoreIds: Object.freeze(['vb', 'beetle_vb', 'mednafen_vb']) }),
  ws: Object.freeze({ systemId: 'ws', coreId: 'mednafen_wswan-ra-casual', standardCoreLabel: 'WonderSwan', standardCoreIds: Object.freeze(['ws', 'mednafen_wswan']) }),
  sega32x: Object.freeze({ systemId: 'sega32x', coreId: 'picodrive-ra-casual', standardCoreLabel: '32X', standardCoreIds: Object.freeze(['sega32x', 'picodrive']) }),
  '3do': Object.freeze({ systemId: '3do', coreId: 'opera-ra-casual', standardCoreLabel: '3DO', standardCoreIds: Object.freeze(['3do', 'opera']), preflightTimeoutMs: LARGE_MEDIA_PREFLIGHT_TIMEOUT_MS }),
  amstradcpc: Object.freeze({ systemId: 'amstradcpc', coreId: 'cap32-ra-casual', standardCoreLabel: 'Amstrad CPC', standardCoreIds: Object.freeze(['amstradcpc', 'cap32']) }),
  arduboy: Object.freeze({ systemId: 'arduboy', coreId: 'ardens', standardCoreLabel: 'Arduboy', standardCoreIds: Object.freeze(['arduboy', 'ardens', 'arduous']), eventTransport: 'broker-poll', threadMode: 'preserve' }),
  jaguar: Object.freeze({ systemId: 'jaguar', coreId: 'virtualjaguar-ra-casual', standardCoreLabel: 'Atari Jaguar', standardCoreIds: Object.freeze(['jaguar', 'virtualjaguar']) }),
  colecovision: Object.freeze({ systemId: 'colecovision', coreId: 'gearcoleco-ra-casual', standardCoreLabel: 'ColecoVision', standardCoreIds: Object.freeze(['colecovision', 'coleco', 'gearcoleco', 'bluemsx']) }),
  msx: Object.freeze({ systemId: 'msx', coreId: 'bluemsx-ra-casual', standardCoreLabel: 'MSX', standardCoreIds: Object.freeze(['msx', 'bluemsx', 'fmsx']) }),
  msx2: Object.freeze({ systemId: 'msx2', coreId: 'bluemsx-ra-casual', standardCoreLabel: 'MSX2', standardCoreIds: Object.freeze(['msx2', 'bluemsx', 'fmsx']) }),
  pokemini: Object.freeze({ systemId: 'pokemini', coreId: 'pokemini-ra-casual', standardCoreLabel: 'Pokémon Mini', standardCoreIds: Object.freeze(['pokemini']) }),
  neocd: Object.freeze({ systemId: 'neocd', coreId: 'neocd-ra-casual', standardCoreLabel: 'Neo Geo CD', standardCoreIds: Object.freeze(['neocd']), preflightTimeoutMs: LARGE_MEDIA_PREFLIGHT_TIMEOUT_MS }),
  pc88: Object.freeze({ systemId: 'pc88', coreId: 'quasi88-ra-casual', standardCoreLabel: 'PC-8800', standardCoreIds: Object.freeze(['pc88', 'quasi88']) }),
  pce: Object.freeze({ systemId: 'pce', coreId: 'mednafen_pce_fast-ra-casual', standardCoreLabel: 'PC Engine / TurboGrafx-16', standardCoreIds: Object.freeze(['pce', 'mednafen_pce', 'mednafen_pce_fast']) }),
  supergrafx: Object.freeze({ systemId: 'supergrafx', coreId: 'mednafen_supergrafx-ra-casual', standardCoreLabel: 'SuperGrafx', standardCoreIds: Object.freeze(['supergrafx', 'pce', 'mednafen_pce', 'geargrafx']) }),
  neogeoaes: Object.freeze({ systemId: 'neogeoaes', coreId: 'fbneo_neogeo-ra-casual', standardCoreLabel: 'Neo Geo AES', standardCoreIds: Object.freeze(['neogeoaes', 'fbneo', 'fbalpha2012_neogeo']) }),
  pcecd: Object.freeze({ systemId: 'pcecd', coreId: 'mednafen_pce_fast-ra-casual', standardCoreLabel: 'PC Engine CD / TurboGrafx-CD', standardCoreIds: Object.freeze(['pcecd', 'pce', 'mednafen_pce', 'mednafen_pce_fast']), preflightTimeoutMs: LARGE_MEDIA_PREFLIGHT_TIMEOUT_MS }),
  pcfx: Object.freeze({ systemId: 'pcfx', coreId: 'mednafen_pcfx-ra-casual', standardCoreLabel: 'PC-FX', standardCoreIds: Object.freeze(['pcfx', 'mednafen_pcfx']), preflightTimeoutMs: LARGE_MEDIA_PREFLIGHT_TIMEOUT_MS }),
  segaSaturn: Object.freeze({ systemId: 'segaSaturn', coreId: 'yabause', standardCoreLabel: 'Sega Saturn', standardCoreIds: Object.freeze(['segaSaturn', 'yabause', 'mednafen_saturn']), eventTransport: 'broker-poll', threadMode: 'preserve', preflightTimeoutMs: LARGE_MEDIA_PREFLIGHT_TIMEOUT_MS }),
  arcade: Object.freeze({
    systemId: 'arcade',
    coreId: 'fbneo',
    standardCoreLabel: 'FinalBurn Neo',
    standardCoreIds: Object.freeze([
      'arcade',
      'mame2003_plus',
      'mame2003',
      'mame2000',
      'fbneo',
      'fbalpha2012',
      'fbalpha2012_neogeo',
      'fbalpha2012_cps1',
      'fbalpha2012_cps2',
    ]),
    eventTransport: 'broker-poll',
    threadMode: 'preserve',
  }),
  n64: Object.freeze({ systemId: 'n64', coreId: 'mupen64plus_next-ra-casual', standardCoreLabel: 'Nintendo 64', standardCoreIds: Object.freeze(['n64', 'mupen64plus_next', 'parallel_n64']), eventTransport: 'broker-poll', threadMode: 'preserve' }),
  nds: Object.freeze({ systemId: 'nds', coreId: 'melonds', standardCoreLabel: 'Nintendo DS', standardCoreIds: Object.freeze(['nds', 'melonds']), eventTransport: 'broker-poll', threadMode: 'preserve' }),
  psx: Object.freeze({ systemId: 'psx', coreId: 'beetle-psx-ra-casual', standardCoreLabel: 'PlayStation', standardCoreIds: Object.freeze(['psx', 'pcsx_rearmed', 'mednafen_psx_hw']), eventTransport: 'broker-poll', threadMode: 'preserve', preflightTimeoutMs: LARGE_MEDIA_PREFLIGHT_TIMEOUT_MS }),
  psp: Object.freeze({ systemId: 'psp', coreId: 'ppsspp', standardCoreLabel: 'PSP', standardCoreIds: Object.freeze(['psp', 'ppsspp']), eventTransport: 'broker-poll', threadMode: 'required', preflightTimeoutMs: LARGE_MEDIA_PREFLIGHT_TIMEOUT_MS }),
  dreamcast: Object.freeze({ systemId: 'dreamcast', coreId: 'flycast', standardCoreLabel: 'Dreamcast', standardCoreIds: Object.freeze(['dreamcast', 'flycast']), eventTransport: 'broker-poll', threadMode: 'preserve', preflightTimeoutMs: LARGE_MEDIA_PREFLIGHT_TIMEOUT_MS }),
});
const ALTERNATE_CANARY_LANES = Object.freeze({
  'parallel_n64-ra-casual': Object.freeze({
    ...CANARY_LANES.n64,
    coreId: 'parallel_n64-ra-casual',
    threadMode: 'disabled',
  }),
});

export const RETROACHIEVEMENTS_CANARY = Object.freeze({
  ...CANARY_LANES.snes,
  mode: DEFAULT_MODE,
  artifactPath: `/emulatorjs/cores/${CANARY_LANES.snes.coreId}-wasm.data`,
  launchEndpoint: LAUNCH_ENDPOINT,
  proxyPath: CONNECT_PROXY_PATH,
  lanes: CANARY_LANES,
});

const UTF8_ENCODER = new TextEncoder();
const SAFE_TICKET = /^[A-Za-z0-9_-]{20,31}$/;
const UNSAFE_CONFIG_TEXT = /[\u0000-\u001f\u007f"\\]/;
const STARTUP_FATAL_EVENTS = new Set([
  'login-failed',
  'game-unidentified',
  'game-load-failed',
  'core-memory-unavailable',
]);

export function isRetroAchievementsCanaryEligibleCore({
  systemId,
  coreId,
  romExtension = '',
  canaryOptIn = false,
} = {}) {
  const lane = CANARY_LANES[String(systemId || '')];
  const normalizedCore = String(coreId || '').trim();
  if (!lane || lane.runtimeQualified === false || !lane.standardCoreIds.includes(normalizedCore)) return false;
  if (OPT_IN_SYSTEMS.has(lane.systemId) && canaryOptIn !== true) return false;
  if (lane.systemId === 'nes' && !/\.(?:nes|unif|unf)$/i.test(String(romExtension || ''))) return false;
  return true;
}

function utf8Length(value) {
  return UTF8_ENCODER.encode(String(value || '')).byteLength;
}

function cleanDisplayText(value, maximum = 120) {
  return String(value ?? '')
    .replace(/[\u0000-\u001f\u007f]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maximum);
}

function normalizeCount(value, maximum = 1_000_000_000) {
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return 0;
  return Math.max(0, Math.min(maximum, Math.trunc(parsed)));
}

function expectedApiHost(origin) {
  const originUrl = new URL(String(origin || ''));
  if (!/^https?:$/.test(originUrl.protocol) || originUrl.username || originUrl.password) {
    throw new TypeError('RetroAchievements requires an HTTP(S) EmuHub origin');
  }
  if (originUrl.pathname !== '/' || originUrl.search || originUrl.hash) {
    throw new TypeError('RetroAchievements received an invalid EmuHub origin');
  }
  return new URL(CONNECT_PROXY_PATH, originUrl.origin).toString();
}

export function installRetroAchievementsCoreArchiveRevision({
  coreId,
  buildStart,
  target = globalThis,
} = {}) {
  const normalizedCoreId = String(coreId || '').trim();
  const normalizedBuildStart = String(buildStart || '').trim();
  const XhrCtor = target?.XMLHttpRequest;
  if (
    !ISOLATED_CORE_ID_PATTERN.test(normalizedCoreId)
    || !CORE_BUILD_REVISION_PATTERN.test(normalizedBuildStart)
    || typeof XhrCtor?.prototype?.open !== 'function'
  ) {
    return false;
  }

  let state = target[CORE_DELIVERY_PATCH_MARKER];
  if (!state) {
    const originalOpen = XhrCtor.prototype.open;
    state = {
      originalOpen,
      revisions: new Map(),
    };
    Object.defineProperty(target, CORE_DELIVERY_PATCH_MARKER, {
      configurable: false,
      enumerable: false,
      value: state,
      writable: false,
    });
    XhrCtor.prototype.open = function emuhubRevisionedRetroAchievementsCore(method, inputUrl, ...args) {
      let requestUrl = inputUrl;
      try {
        const pageHref = String(target.location?.href || target.location?.origin || '');
        const pageOrigin = String(target.location?.origin || '');
        const parsed = new URL(String(inputUrl || ''), pageHref);
        const prefix = '/emulatorjs/cores/';
        if (
          pageOrigin
          && parsed.origin === pageOrigin
          && parsed.pathname.startsWith(prefix)
          && !parsed.pathname.slice(prefix.length).includes('/')
        ) {
          const fileName = decodeURIComponent(parsed.pathname.slice(prefix.length));
          for (const [candidateCoreId, revision] of state.revisions) {
            const allowedFiles = new Set([
              `${candidateCoreId}-wasm.data`,
              `${candidateCoreId}-thread-wasm.data`,
              `${candidateCoreId}-thread-legacy-wasm.data`,
              `${candidateCoreId}-legacy-wasm.data`,
            ]);
            if (!allowedFiles.has(fileName)) continue;
            parsed.searchParams.set('corev', revision);
            requestUrl = parsed.toString();
            break;
          }
        }
      } catch {
        // Preserve EmulatorJS's original request when the URL cannot be parsed.
      }
      return originalOpen.call(this, method, requestUrl, ...args);
    };
  }

  state.revisions.set(normalizedCoreId, normalizedBuildStart);
  return true;
}

export async function prepareRetroAchievementsCoreArchiveDelivery({
  coreId,
  fetchImpl = globalThis.fetch?.bind(globalThis),
  target = globalThis,
} = {}) {
  const normalizedCoreId = String(coreId || '').trim();
  if (!ISOLATED_CORE_ID_PATTERN.test(normalizedCoreId) || typeof fetchImpl !== 'function') {
    return false;
  }
  if (target?.[CORE_DELIVERY_PATCH_MARKER]?.revisions?.has(normalizedCoreId)) {
    return true;
  }
  try {
    const response = await fetchImpl(
      `/emulatorjs/cores/reports/${encodeURIComponent(normalizedCoreId)}.json`,
      {
        method: 'GET',
        cache: 'no-store',
        credentials: 'same-origin',
      },
    );
    if (!response?.ok) return false;
    const report = await response.json();
    return installRetroAchievementsCoreArchiveRevision({
      coreId: normalizedCoreId,
      buildStart: report?.buildStart,
      target,
    });
  } catch {
    return false;
  }
}

export function validateLaunchBootstrap(payload, origin) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    throw new TypeError('RetroAchievements launch response is not an object');
  }
  if (payload.enabled !== true) {
    throw new TypeError('RetroAchievements launch response is not enabled');
  }
  const primaryLane = CANARY_LANES[payload.systemId];
  const lane = payload.coreId === primaryLane?.coreId
    ? primaryLane
    : ALTERNATE_CANARY_LANES[payload.coreId];
  if (!lane || lane.systemId !== payload.systemId) {
    throw new TypeError('RetroAchievements launch response selected an unsupported lane');
  }
  if (!ACHIEVEMENT_MODES.has(payload.mode)) {
    throw new TypeError('RetroAchievements launch response selected an unsupported mode');
  }
  const expectedEventTransport = lane.eventTransport || 'runtime-native';
  if (payload.eventTransport !== expectedEventTransport) {
    throw new TypeError('RetroAchievements launch response selected an unsupported event transport');
  }
  const expectedThreadMode = lane.threadMode || 'disabled';
  if (payload.threadMode !== expectedThreadMode) {
    throw new TypeError('RetroAchievements launch response selected an unsupported thread mode');
  }

  const username = String(payload.username || '');
  if (
    !username
    || username !== username.trim()
    || utf8Length(username) > 31
    || UNSAFE_CONFIG_TEXT.test(username)
  ) {
    throw new TypeError('RetroAchievements username is unsafe for the runtime configuration');
  }

  const launchTicket = String(payload.launchTicket || '');
  if (!SAFE_TICKET.test(launchTicket)) {
    throw new TypeError('RetroAchievements launch ticket is malformed');
  }

  const requiredHost = expectedApiHost(origin);
  const apiHost = payload.apiHost === undefined || payload.apiHost === null || payload.apiHost === ''
    ? requiredHost
    : String(payload.apiHost);
  let parsedHost;
  try {
    parsedHost = new URL(apiHost);
  } catch {
    throw new TypeError('RetroAchievements API host is malformed');
  }
  if (
    apiHost !== requiredHost
    || parsedHost.toString() !== requiredHost
    || utf8Length(apiHost) > 63
  ) {
    throw new TypeError('RetroAchievements API host must use the same-origin EmuHub proxy');
  }

  return Object.freeze({
    systemId: lane.systemId,
    coreId: lane.coreId,
    mode: payload.mode,
    username,
    launchTicket,
    apiHost,
    eventTransport: expectedEventTransport,
    threadMode: expectedThreadMode,
  });
}

export function buildRetroArchConfigLines(config) {
  const validated = validateLaunchBootstrap({ enabled: true, ...config }, new URL(config.apiHost).origin);
  const lines = [
    'cheevos_enable = "true"',
    `cheevos_username = "${validated.username}"`,
    `cheevos_token = "${validated.launchTicket}"`,
    `cheevos_custom_host = "${validated.apiHost}"`,
    `cheevos_hardcore_mode_enable = "${validated.mode === 'hardcore' ? 'true' : 'false'}"`,
    'cheevos_test_unofficial = "false"',
    'cheevos_start_active = "false"',
    'cheevos_richpresence_enable = "true"',
    'cheevos_badges_enable = "false"',
    'cheevos_verbose_enable = "false"',
    'cheevos_unlock_sound_enable = "false"',
    'cheevos_visibility_account = "false"',
    'cheevos_visibility_achievement_unlock = "false"',
    'cheevos_visibility_mastery = "false"',
    'cheevos_visibility_lboard_start = "false"',
    'cheevos_visibility_lboard_submit = "false"',
    'cheevos_visibility_lboard_cancel = "false"',
    'cheevos_visibility_lboard_trackers = "false"',
    'cheevos_visibility_progress_tracker = "false"',
    'cheevos_challenge_indicators = "false"',
    // RetroArch enum: 0 = all games, 1 = games with achievements, 2 = off.
    // EmuHub owns the transient upper-right presentation, so the native
    // full-canvas startup placard must stay disabled.
    'cheevos_visibility_summary = "2"',
  ];
  if (validated.mode === 'hardcore') {
    lines.push(
      'rewind_enable = "false"',
      'input_load_state = "nul"',
      'input_rewind = "nul"',
      'input_slowmotion = "nul"',
      'input_frame_advance = "nul"',
      'input_cheat_index_plus = "nul"',
      'input_cheat_index_minus = "nul"',
      'input_cheat_toggle = "nul"',
    );
  }
  return lines;
}

function disabledSession(reason) {
  return Object.freeze({ active: false, reason });
}

function createActiveSession(config) {
  let configLines = buildRetroArchConfigLines(config);
  let overlay = null;
  let destroyed = false;
  let restoreNetworkBridge = null;
  let eventPollAbort = null;
  let eventPollTimer = 0;
  let eventSequence = 0;

  const stopEventPoller = () => {
    if (eventPollTimer) globalThis.clearTimeout(eventPollTimer);
    eventPollTimer = 0;
    eventPollAbort?.abort();
    eventPollAbort = null;
  };

  const startEventPoller = (eventTarget) => {
    if (
      destroyed
      || config.eventTransport !== 'broker-poll'
      || eventPollTimer
      || eventPollAbort
      || typeof config.fetchImpl !== 'function'
      || typeof eventTarget?.dispatchEvent !== 'function'
    ) return;
    const EventCtor = eventTarget.CustomEvent || globalThis.CustomEvent;
    if (typeof EventCtor !== 'function') return;

    const schedule = () => {
      if (destroyed) return;
      eventPollTimer = globalThis.setTimeout(poll, EVENT_POLL_INTERVAL_MS);
    };
    const poll = async () => {
      eventPollTimer = 0;
      if (destroyed) return;
      eventPollAbort = typeof AbortController === 'function' ? new AbortController() : null;
      const timeout = eventPollAbort
        ? globalThis.setTimeout(() => eventPollAbort?.abort(), EVENT_POLL_TIMEOUT_MS)
        : 0;
      try {
        const response = await config.fetchImpl(EVENT_ENDPOINT, {
          method: 'POST',
          cache: 'no-store',
          credentials: 'same-origin',
          headers: {
            Accept: 'application/json',
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            launchTicket: config.launchTicket,
            afterSequence: eventSequence,
          }),
          ...(eventPollAbort ? { signal: eventPollAbort.signal } : {}),
        });
        if (response?.ok) {
          const payload = await response.json();
          const events = Array.isArray(payload?.events) ? payload.events.slice(0, 64) : [];
          for (const event of events) {
            const sequence = Number(event?.sequence);
            if (!Number.isSafeInteger(sequence) || sequence <= eventSequence) continue;
            eventSequence = sequence;
            eventTarget.dispatchEvent(new EventCtor('emuhub:ra-event', {
              detail: { ...event, transport: 'broker-poll' },
            }));
          }
          const nextSequence = Number(payload?.nextSequence);
          if (Number.isSafeInteger(nextSequence) && nextSequence > eventSequence) {
            eventSequence = nextSequence;
          }
        }
      } catch {
        // Keep gameplay quiet during a transient network interruption. The
        // signed launch ticket remains bounded and the next poll resumes from
        // the last acknowledged sequence.
      } finally {
        if (timeout) globalThis.clearTimeout(timeout);
        eventPollAbort = null;
        schedule();
      }
    };
    schedule();
  };

  return Object.freeze({
    active: true,
    coreId: config.coreId,
    systemId: config.systemId,
    threadMode: config.threadMode,
    installNetworkBridge(target = globalThis) {
      if (destroyed || restoreNetworkBridge || typeof target?.fetch !== 'function') return Boolean(restoreNetworkBridge);
      const originalFetch = target.fetch.bind(target);
      target.fetch = (input, init) => {
        let url;
        try {
          url = new URL(typeof input === 'string' || input instanceof URL ? input : input?.url, target.location?.origin);
        } catch {
          return originalFetch(input, init);
        }
        if (url.origin !== MEDIA_ORIGIN || !/^\/(?:Badge|Images|UserPic)\/[A-Za-z0-9._-]+$/.test(url.pathname)) {
          return originalFetch(input, init);
        }
        const proxy = `/api/remote/retroachievements/media?path=${encodeURIComponent(url.pathname)}`;
        return originalFetch(proxy, init);
      };
      restoreNetworkBridge = () => { target.fetch = originalFetch; };
      return true;
    },
    mode: config.mode,
    installConfigPatch(GameManagerCtor, mergeConfigLines) {
      if (destroyed) return false;
      const prototype = GameManagerCtor?.prototype;
      if (!prototype || typeof prototype.getRetroArchCfg !== 'function') return false;
      if (prototype[CONFIG_PATCH_MARKER]) return true;
      const originalGetRetroArchCfg = prototype.getRetroArchCfg;
      prototype.getRetroArchCfg = function emuhubRetroAchievementsConfig(...args) {
        const baseConfig = String(originalGetRetroArchCfg.apply(this, args) || '');
        return mergeConfigLines(baseConfig, configLines);
      };
      Object.defineProperty(prototype, CONFIG_PATCH_MARKER, {
        configurable: false,
        enumerable: false,
        value: true,
        writable: false,
      });
      return true;
    },
    mountOverlay(options = {}) {
      if (destroyed) return null;
      overlay ||= createRetroAchievementsOverlay({
        ...options,
        mode: config.mode,
        systemId: config.systemId,
        username: config.username,
        standardCoreLabel: CANARY_LANES[config.systemId]?.standardCoreLabel || 'standard',
      });
      startEventPoller(options.eventTarget || globalThis);
      return overlay;
    },
    onGameStart() {
      overlay?.armStartupWatchdog();
    },
    destroy() {
      if (destroyed) return;
      destroyed = true;
      restoreNetworkBridge?.();
      restoreNetworkBridge = null;
      stopEventPoller();
      configLines = [];
      config.launchTicket = '';
      overlay?.destroy();
      overlay = null;
    },
  });
}

export async function prepareRetroAchievementsCanary({
  fetchImpl = globalThis.fetch?.bind(globalThis),
  origin = globalThis.location?.origin,
  systemId,
  gameKey,
  launchId = '',
  fallbackRequested = false,
  explicitCore = '',
  requestedThreaded = false,
  canaryOptIn = false,
  timeoutMs = REQUEST_TIMEOUT_MS,
} = {}) {
  const lane = CANARY_LANES[systemId];
  if (lane?.runtimeQualified === false) {
    return disabledSession('runtime-unqualified');
  }
  if (OPT_IN_SYSTEMS.has(lane?.systemId) && canaryOptIn !== true) {
    return disabledSession('canary-opt-in-required');
  }
  if (
    !lane
    || fallbackRequested
    || String(explicitCore || '').trim()
    || typeof fetchImpl !== 'function'
  ) {
    return disabledSession('ineligible');
  }
  if (lane.threadMode === 'required' && requestedThreaded !== true) {
    return disabledSession('threads-required');
  }

  const normalizedGameKey = String(gameKey || '').trim().slice(0, 256);
  const normalizedLaunchId = String(launchId || '').trim().slice(0, 160);
  if (!normalizedGameKey) return disabledSession('missing-game');

  let hostOrigin;
  try {
    hostOrigin = new URL(String(origin || '')).origin;
    expectedApiHost(hostOrigin);
    if (new URL(hostOrigin).protocol !== 'https:') return disabledSession('https-required');
  } catch {
    return disabledSession('invalid-origin');
  }

  const controller = typeof AbortController === 'function' ? new AbortController() : null;
  const effectiveTimeoutMs = Math.max(
    Number.isFinite(timeoutMs) && timeoutMs > 0 ? timeoutMs : 0,
    Number.isFinite(lane.preflightTimeoutMs) ? lane.preflightTimeoutMs : 0,
  );
  const timer = controller && effectiveTimeoutMs > 0
    ? globalThis.setTimeout(() => controller.abort(), Math.min(effectiveTimeoutMs, LARGE_MEDIA_PREFLIGHT_TIMEOUT_MS))
    : null;
  try {
    const requestOptions = controller ? { signal: controller.signal } : {};
    const launchRequest = {
      ...requestOptions,
      method: 'POST',
      cache: 'no-store',
      credentials: 'same-origin',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
        'X-EmuHub-RA-Optional': '1',
        ...launchCredentialHeaders(),
        ...(lane.systemId === 'supergrafx' && canaryOptIn === true ? { 'X-EmuHub-RA-Canary': 'supergrafx-v1' } : {}),
        ...(lane.systemId === 'colecovision' && canaryOptIn === true ? { 'X-EmuHub-RA-Canary': 'colecovision-dkjr-v1' } : {}),
      },
      body: JSON.stringify({
        systemId: lane.systemId,
        gameKey: normalizedGameKey,
        launchId: normalizedLaunchId,
        canaryOptIn: OPT_IN_SYSTEMS.has(lane.systemId) && canaryOptIn === true,
        ...(lane.systemId === 'supergrafx' && canaryOptIn === true ? { canary: 'supergrafx-v1' } : {}),
        ...(lane.systemId === 'colecovision' && canaryOptIn === true ? { canary: 'colecovision-dkjr-v1' } : {}),
      }),
    };
    let launchResponse = await fetchImpl(LAUNCH_ENDPOINT, launchRequest);
    if (!launchResponse?.ok) {
      const status = Number(launchResponse?.status) || 0;
      return disabledSession(status > 0 ? `launch-http-${status}` : 'launch-unavailable');
    }
    let payload = await launchResponse.json();
    if (lane.systemId === 'colecovision' && payload?.reason === 'signed-out'
        && !Object.keys(launchCredentialHeaders()).length) {
      // A direct player URL may arrive after the short-lived access cookie expires.
      const refreshResponse = await fetchImpl('/api/remote/auth/refresh', {
        ...requestOptions,
        method: 'POST',
        cache: 'no-store',
        credentials: 'same-origin',
        headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
        body: '{}',
      });
      if (refreshResponse?.ok) {
        launchResponse = await fetchImpl(LAUNCH_ENDPOINT, launchRequest);
        if (!launchResponse?.ok) {
          const status = Number(launchResponse?.status) || 0;
          return disabledSession(status > 0 ? `launch-http-${status}` : 'launch-unavailable');
        }
        payload = await launchResponse.json();
      }
    }
    if (payload?.enabled !== true) {
      const reason = payload?.reason;
      return disabledSession(reason === 'not-linked' || reason === 'runtime-disabled' ? reason : 'not-enabled');
    }
    const config = validateLaunchBootstrap(payload, hostOrigin);
    if (config.systemId !== systemId) return disabledSession('launch-system-mismatch');
    // The server resolves per-game core overrides before artifact selection.
    const artifactFlavor = config.threadMode === 'required'
      || (config.threadMode === 'preserve' && requestedThreaded === true)
      ? 'thread-wasm'
      : 'wasm';
    const isolatedCore = ISOLATED_CORE_ID_PATTERN.test(config.coreId);
    const coreReportPath = `/emulatorjs/cores/reports/${encodeURIComponent(config.coreId)}.json`;
    const [artifactResponse, reportResponse] = await Promise.all([
      fetchImpl(`/emulatorjs/cores/${config.coreId}-${artifactFlavor}.data`, {
        ...requestOptions,
        method: 'HEAD',
        cache: 'no-store',
        credentials: 'same-origin',
      }),
      isolatedCore
        ? fetchImpl(coreReportPath, {
            ...requestOptions,
            method: 'GET',
            cache: 'no-store',
            credentials: 'same-origin',
          })
        : Promise.resolve(null),
    ]);

    if (!artifactResponse?.ok || (isolatedCore && !reportResponse?.ok)) {
      const failedResponse = !artifactResponse?.ok
        ? artifactResponse
        : reportResponse;
      const failedSurface = !artifactResponse?.ok
        ? 'artifact'
        : 'report';
      const status = Number.isSafeInteger(Number(failedResponse?.status)) ? Number(failedResponse.status) : 0;
      return disabledSession(status > 0 ? `${failedSurface}-http-${status}` : `${failedSurface}-unavailable`);
    }
    if (isolatedCore) {
      const report = await reportResponse.json();
      const buildStart = String(report?.buildStart || '').trim();
      if (!CORE_BUILD_REVISION_PATTERN.test(buildStart)) return disabledSession('report-invalid');
      installRetroAchievementsCoreArchiveRevision({
        coreId: config.coreId,
        buildStart,
      });
    }
    return createActiveSession({ ...config, fetchImpl });
  } catch (error) {
    return disabledSession(error?.name === 'AbortError' ? 'preflight-timeout' : 'preflight-failed');
  } finally {
    if (timer !== null) globalThis.clearTimeout(timer);
  }
}

function installOverlayStyles(documentRef) {
  if (documentRef.getElementById('emuhub-ra-canary-style')) return;
  const style = documentRef.createElement('style');
  style.id = 'emuhub-ra-canary-style';
  style.textContent = `
    #emuhub-ra-canary {
      position: fixed;
      top: max(62px, calc(env(safe-area-inset-top) + 62px));
      right: max(14px, env(safe-area-inset-right));
      z-index: 2147483190;
      display: grid;
      grid-template-columns: 36px minmax(0, 1fr) auto;
      align-items: center;
      gap: 11px;
      width: min(344px, calc(100vw - 28px));
      min-height: 58px;
      box-sizing: border-box;
      padding: 10px 12px;
      overflow: hidden;
      pointer-events: none;
      color: #eef5ff;
      border: 1px solid rgba(96, 165, 250, .28);
      border-radius: 15px;
      background:
        radial-gradient(circle at 8% 20%, rgba(59, 130, 246, .22), transparent 34%),
        linear-gradient(135deg, rgba(5, 12, 28, .94), rgba(18, 13, 42, .91));
      box-shadow: 0 18px 52px rgba(0, 0, 0, .42), 0 0 32px rgba(59, 130, 246, .12), inset 0 1px rgba(255, 255, 255, .06);
      backdrop-filter: blur(18px) saturate(140%);
      -webkit-backdrop-filter: blur(18px) saturate(140%);
      font: 500 12px/1.3 Inter, ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
      opacity: 0;
      transform: translateY(-8px) scale(.98);
      visibility: hidden;
      transition: opacity .2s ease, transform .28s cubic-bezier(.22, 1, .36, 1), visibility 0s linear .28s;
    }
    #emuhub-ra-canary[data-visible="true"] {
      opacity: 1;
      transform: translateY(0) scale(1);
      visibility: visible;
      transition-delay: 0s;
    }
    #emuhub-ra-canary[data-placement="fire-tv-pillarbox"] {
      top: max(8px, env(safe-area-inset-top));
      right: max(8px, env(safe-area-inset-right));
      grid-template-columns: 24px minmax(0, 1fr);
      gap: 6px;
      width: min(108px, calc(100vw - 16px));
      min-height: 42px;
      padding: 6px;
      border-radius: 8px;
      background: rgba(5, 12, 28, .96);
      box-shadow: 0 8px 22px rgba(0, 0, 0, .36);
      backdrop-filter: none;
      -webkit-backdrop-filter: none;
      font-size: 10px;
      line-height: 1.15;
    }
    #emuhub-ra-canary[data-placement="fire-tv-pillarbox"] .emuhub-ra-logo-wrap {
      width: 24px;
      height: 24px;
      border-radius: 6px;
    }
    #emuhub-ra-canary[data-placement="fire-tv-pillarbox"] .emuhub-ra-trophy {
      width: 16px;
      height: 16px;
    }
    #emuhub-ra-canary[data-placement="fire-tv-pillarbox"] .emuhub-ra-dot {
      width: 6px;
      height: 6px;
      border-width: 1px;
    }
    #emuhub-ra-canary[data-placement="fire-tv-pillarbox"] .emuhub-ra-kicker {
      font-size: 7px;
      letter-spacing: 0;
    }
    #emuhub-ra-canary[data-placement="fire-tv-pillarbox"] .emuhub-ra-title {
      display: -webkit-box;
      margin-top: 1px;
      overflow: hidden;
      font-size: 10px;
      line-height: 1.15;
      text-overflow: clip;
      white-space: normal;
      -webkit-box-orient: vertical;
      -webkit-line-clamp: 2;
    }
    #emuhub-ra-canary[data-placement="fire-tv-pillarbox"] .emuhub-ra-detail,
    #emuhub-ra-canary[data-placement="fire-tv-pillarbox"] .emuhub-ra-mode {
      display: none;
    }
    #emuhub-ra-canary[data-placement="lg-webos"] {
      top: max(10px, env(safe-area-inset-top));
      right: max(10px, env(safe-area-inset-right));
      grid-template-columns: 32px minmax(0, 1fr);
      gap: 9px;
      width: min(240px, calc(100vw - 20px));
      min-height: 58px;
      padding: 8px 10px;
      border-radius: 8px;
      background: rgba(5, 12, 28, .96);
      box-shadow: 0 8px 22px rgba(0, 0, 0, .36);
      backdrop-filter: none;
      -webkit-backdrop-filter: none;
      transform: none;
      transition: opacity .12s linear, visibility 0s linear .12s;
    }
    #emuhub-ra-canary[data-placement="lg-webos"][data-visible="true"] {
      transform: none;
      transition-delay: 0s;
    }
    #emuhub-ra-canary[data-placement="lg-webos"] .emuhub-ra-logo-wrap {
      width: 32px;
      height: 32px;
      border-radius: 8px;
    }
    #emuhub-ra-canary[data-placement="lg-webos"] .emuhub-ra-trophy {
      width: 20px;
      height: 20px;
    }
    #emuhub-ra-canary[data-placement="lg-webos"] .emuhub-ra-mode {
      display: none;
    }
    #emuhub-ra-canary::after {
      content: "";
      position: absolute;
      inset: auto 0 0;
      height: 2px;
      transform: scaleX(var(--emuhub-ra-progress, 0));
      transform-origin: left;
      background: linear-gradient(90deg, #60a5fa, #a78bfa, #34d399);
      transition: transform .24s ease;
    }
    #emuhub-ra-canary[data-state="unlock"] {
      border-color: rgba(251, 191, 36, .52);
      background:
        radial-gradient(circle at 8% 20%, rgba(251, 191, 36, .24), transparent 36%),
        linear-gradient(135deg, rgba(24, 14, 4, .96), rgba(28, 18, 46, .92));
      box-shadow: 0 18px 52px rgba(0, 0, 0, .44), 0 0 34px rgba(245, 158, 11, .16), inset 0 1px rgba(255, 255, 255, .07);
    }
    #emuhub-ra-canary[data-state="warning"] { border-color: rgba(251, 191, 36, .4); }
    #emuhub-ra-canary[data-state="error"] { border-color: rgba(251, 113, 133, .46); }
    #emuhub-ra-canary .emuhub-ra-logo-wrap {
      position: relative;
      display: grid;
      width: 36px;
      height: 36px;
      place-items: center;
      border: 1px solid rgba(147, 197, 253, .2);
      border-radius: 11px;
      background: rgba(30, 64, 175, .16);
      box-shadow: inset 0 1px rgba(255, 255, 255, .05);
    }
    #emuhub-ra-canary .emuhub-ra-trophy { width: 22px; height: 22px; color: #93c5fd; filter: drop-shadow(0 0 9px rgba(96, 165, 250, .35)); }
    #emuhub-ra-canary[data-state="unlock"] .emuhub-ra-trophy { color: #fbbf24; filter: drop-shadow(0 0 10px rgba(251, 191, 36, .5)); }
    #emuhub-ra-canary .emuhub-ra-dot {
      position: absolute;
      right: -2px;
      bottom: -2px;
      width: 8px;
      height: 8px;
      border: 2px solid #081225;
      border-radius: 999px;
      background: #60a5fa;
      box-shadow: 0 0 11px rgba(96, 165, 250, .75);
    }
    #emuhub-ra-canary[data-state="unlock"] .emuhub-ra-dot { background: #34d399; box-shadow: 0 0 11px rgba(52, 211, 153, .8); }
    #emuhub-ra-canary[data-state="warning"] .emuhub-ra-dot { background: #fbbf24; box-shadow: 0 0 11px rgba(251, 191, 36, .75); }
    #emuhub-ra-canary[data-state="error"] .emuhub-ra-dot { background: #fb7185; box-shadow: 0 0 11px rgba(251, 113, 133, .75); }
    #emuhub-ra-canary .emuhub-ra-copy { display: flex; min-width: 0; flex-direction: column; }
    #emuhub-ra-canary .emuhub-ra-kicker { color: #93c5fd; font-size: 9px; font-weight: 800; letter-spacing: .14em; text-transform: uppercase; }
    #emuhub-ra-canary .emuhub-ra-title { margin-top: 2px; overflow: hidden; color: #f8fafc; font-size: 13px; font-weight: 700; text-overflow: ellipsis; white-space: nowrap; }
    #emuhub-ra-canary .emuhub-ra-detail { margin-top: 2px; overflow: hidden; color: #94a3b8; font-size: 10px; text-overflow: ellipsis; white-space: nowrap; }
    #emuhub-ra-canary .emuhub-ra-mode { align-self: start; padding: 4px 7px; color: #c4b5fd; border: 1px solid rgba(167, 139, 250, .22); border-radius: 999px; background: rgba(76, 29, 149, .16); font-size: 8px; font-weight: 800; letter-spacing: .1em; text-transform: uppercase; }
    @media (max-width: 700px) {
      #emuhub-ra-canary { top: max(52px, calc(env(safe-area-inset-top) + 52px)); right: max(9px, env(safe-area-inset-right)); width: min(310px, calc(100vw - 18px)); }
    }
    @media (prefers-reduced-motion: reduce) {
      #emuhub-ra-canary { transform: none; transition: opacity .01ms linear, visibility 0s linear .01ms; }
    }
  `;
  documentRef.head.appendChild(style);
}

export function createRetroAchievementsOverlay({
  username = '',
  mode = DEFAULT_MODE,
  systemId = '',
  documentRef = globalThis.document,
  eventTarget = globalThis,
  placement = 'game-overlay',
  onFatal = () => {},
  startupWatchdogMs = STARTUP_WATCHDOG_MS,
  standardCoreLabel = 'standard',
} = {}) {
  if (!documentRef?.body || typeof eventTarget?.addEventListener !== 'function') return null;
  const normalizedMode = ACHIEVEMENT_MODES.has(mode) ? mode : DEFAULT_MODE;
  const modeLabel = normalizedMode === 'hardcore' ? 'Hardcore' : 'Casual';
  installOverlayStyles(documentRef);
  documentRef.getElementById('emuhub-ra-canary')?.remove();

  const root = documentRef.createElement('section');
  root.id = 'emuhub-ra-canary';
  root.dataset.state = 'connecting';
  root.dataset.visible = 'false';
  root.dataset.placement = placement === 'fire-tv-pillarbox'
    ? 'fire-tv-pillarbox'
    : placement === 'lg-webos'
      ? 'lg-webos'
      : 'game-overlay';
  root.setAttribute('role', 'status');
  root.setAttribute('aria-live', 'polite');
  root.setAttribute('aria-label', 'RetroAchievements status');

  const logoWrap = documentRef.createElement('span');
  logoWrap.className = 'emuhub-ra-logo-wrap';
  logoWrap.setAttribute('aria-hidden', 'true');
  const trophy = documentRef.createElementNS('http://www.w3.org/2000/svg', 'svg');
  trophy.classList.add('emuhub-ra-trophy');
  trophy.setAttribute('viewBox', '0 0 24 24');
  trophy.setAttribute('fill', 'none');
  trophy.setAttribute('stroke', 'currentColor');
  trophy.setAttribute('stroke-width', '2');
  trophy.setAttribute('stroke-linecap', 'round');
  trophy.setAttribute('stroke-linejoin', 'round');
  trophy.innerHTML = '<path d="M8 21h8M12 17v4M7 4h10v4a5 5 0 0 1-10 0V4Z"/><path d="M7 6H4v1a4 4 0 0 0 4 4M17 6h3v1a4 4 0 0 1-4 4"/>';
  const dot = documentRef.createElement('span');
  dot.className = 'emuhub-ra-dot';
  logoWrap.append(trophy, dot);

  const copy = documentRef.createElement('span');
  copy.className = 'emuhub-ra-copy';
  const kicker = documentRef.createElement('span');
  kicker.className = 'emuhub-ra-kicker';
  kicker.textContent = 'RetroAchievements';
  const title = documentRef.createElement('span');
  title.className = 'emuhub-ra-title';
  title.textContent = 'Connecting securely…';
  const detail = documentRef.createElement('span');
  detail.className = 'emuhub-ra-detail';
  detail.textContent = `${cleanDisplayText(username, 31) || 'Player'} · ${modeLabel} mode`;
  copy.append(kicker, title, detail);

  const modeBadge = documentRef.createElement('span');
  modeBadge.className = 'emuhub-ra-mode';
  modeBadge.textContent = modeLabel;
  root.append(logoWrap, copy, modeBadge);
  documentRef.body.appendChild(root);

  let destroyed = false;
  let gameLoaded = false;
  let gameplayStarted = false;
  let fatalSent = false;
  let watchdogTimer = 0;
  let restoreTimer = 0;
  const recentEvents = new Map();
  const TOAST_VISIBLE_MS = 5000;
  const DUPLICATE_WINDOW_MS = 2500;

  const render = (state, nextTitle, nextDetail, progress = 0) => {
    if (destroyed) return;
    root.dataset.state = state;
    kicker.textContent = state === 'unlock' ? 'Trophy unlocked' : 'RetroAchievements';
    title.textContent = cleanDisplayText(nextTitle, 90) || 'RetroAchievements';
    detail.textContent = cleanDisplayText(nextDetail, 140) || `${modeLabel} mode`;
    const clampedProgress = Math.max(0, Math.min(100, Number(progress) || 0)) / 100;
    root.style.setProperty('--emuhub-ra-progress', String(clampedProgress));
  };

  const hide = () => {
    if (destroyed) return;
    root.dataset.visible = 'false';
  };

  const temporarilyRender = (state, nextTitle, nextDetail, progress = 0, visibleMs = TOAST_VISIBLE_MS) => {
    render(state, nextTitle, nextDetail, progress);
    root.dataset.visible = 'true';
    if (restoreTimer) globalThis.clearTimeout(restoreTimer);
    restoreTimer = globalThis.setTimeout(hide, Math.max(1000, Number(visibleMs) || TOAST_VISIBLE_MS));
  };

  const sendFatal = (reason) => {
    if (destroyed || fatalSent || gameLoaded) return;
    fatalSent = true;
    if (watchdogTimer) globalThis.clearTimeout(watchdogTimer);
    onFatal(cleanDisplayText(reason, 64) || 'startup-failed');
  };

  const handleEvent = (event) => {
    const payload = event?.detail && typeof event.detail === 'object' ? event.detail : {};
    const type = cleanDisplayText(payload.type, 64);
    const eventTitle = cleanDisplayText(payload.title, 90);
    const message = cleanDisplayText(payload.message, 140);
    const value = normalizeCount(payload.value);
    const total = normalizeCount(payload.total);
    const fatalDetail = gameplayStarted
      ? 'Game continues; achievements are unavailable for this run.'
      : `Returning to the standard ${cleanDisplayText(standardCoreLabel, 40)} core…`;
    const signature = JSON.stringify([type, eventTitle, message, value, total]);
    const now = Date.now();
    const seenAt = recentEvents.get(signature) || 0;
    if (seenAt && now - seenAt < DUPLICATE_WINDOW_MS) return;
    recentEvents.set(signature, now);
    if (recentEvents.size > 32) {
      for (const [key, timestamp] of recentEvents) {
        if (now - timestamp >= DUPLICATE_WINDOW_MS) recentEvents.delete(key);
        if (recentEvents.size <= 24) break;
      }
    }

    switch (type) {
      case 'login-success':
        // Connection is an implementation detail. Wait for game-loaded so a
        // successful launch produces one useful notice instead of two.
        break;
      case 'game-loaded': {
        gameLoaded = true;
        if (watchdogTimer) globalThis.clearTimeout(watchdogTimer);
        const summary = systemId === 'supergrafx' || systemId === 'neogeoaes' || systemId === 'colecovision'
          ? 'Achievement set loaded'
          : total > 0
            ? payload.value === undefined
              ? `${total} achievements available`
              : `${value}/${total} achievements unlocked`
            : 'Achievements active';
        temporarilyRender('ready', eventTitle || 'Achievements ready', `${summary} · ${modeLabel} mode`);
        break;
      }
      case 'achievement-triggered':
        temporarilyRender(
          'unlock',
          eventTitle || message || 'Achievement unlocked',
          `${value ? `+${value} points · ` : ''}Added to your trophy cabinet`,
          100,
        );
        break;
      case 'achievement-progress':
      case 'achievement-challenge-show':
        temporarilyRender('ready', eventTitle || 'Achievement progress', message || `${value}% complete`, value);
        break;
      case 'leaderboard-started':
        temporarilyRender('ready', 'Leaderboard attempt started', eventTitle || message || 'Good luck');
        break;
      case 'leaderboard-failed':
        temporarilyRender('warning', 'Leaderboard attempt ended', eventTitle || message || 'Try again');
        break;
      case 'leaderboard-scoreboard':
        temporarilyRender('unlock', eventTitle || 'Leaderboard submitted', message || (value ? `Rank #${value}` : 'Score accepted'));
        break;
      case 'leaderboard-tracker':
        temporarilyRender('ready', eventTitle || 'Leaderboard', message || 'Attempt in progress');
        break;
      case 'game-completed':
        temporarilyRender('unlock', 'Game mastered', eventTitle || 'Every core achievement is unlocked');
        break;
      case 'subset-completed':
        temporarilyRender('unlock', 'Achievement set completed', eventTitle || message || 'Set complete');
        break;
      case 'disconnected':
        temporarilyRender('warning', 'Progress pending', 'Connection interrupted · Unlocks will retry');
        break;
      case 'reconnected':
        temporarilyRender('ready', 'RetroAchievements reconnected', `Pending unlocks synchronized · ${modeLabel} mode`);
        break;
      case 'server-error':
        temporarilyRender('error', 'RetroAchievements service error', message || 'Achievement requests are temporarily unavailable');
        break;
      case 'login-failed':
        temporarilyRender('error', 'Secure sign-in failed', fatalDetail);
        break;
      case 'game-unidentified':
        temporarilyRender('warning', 'Game not recognized', fatalDetail);
        break;
      case 'game-load-failed':
      case 'core-memory-unavailable':
        temporarilyRender('error', 'Achievement runtime unavailable', fatalDetail);
        break;
      default:
        break;
    }

    if (STARTUP_FATAL_EVENTS.has(type)) sendFatal(type);
  };

  eventTarget.addEventListener('emuhub:ra-event', handleEvent);

  return Object.freeze({
    element: root,
    armStartupWatchdog() {
      gameplayStarted = true;
      if (destroyed || gameLoaded || fatalSent || watchdogTimer) return;
      watchdogTimer = globalThis.setTimeout(() => {
        temporarilyRender('warning', 'Achievement startup timed out', 'Game continues; achievements are unavailable for this run.');
        sendFatal('startup-timeout');
      }, Math.max(1000, Number(startupWatchdogMs) || STARTUP_WATCHDOG_MS));
    },
    destroy() {
      if (destroyed) return;
      destroyed = true;
      eventTarget.removeEventListener('emuhub:ra-event', handleEvent);
      if (watchdogTimer) globalThis.clearTimeout(watchdogTimer);
      if (restoreTimer) globalThis.clearTimeout(restoreTimer);
      recentEvents.clear();
      root.remove();
    },
  });
}

export function buildStandardCoreFallbackUrl(href, options = {}) {
  const url = new URL(String(href));
  const systemId = String(options.systemId || url.searchParams.get('system') || '').trim();
  const nativeFallbackCore = {
    segaGG: 'segaGG',
    segaMS: 'segaMS',
    segaSG: 'segaSG',
  }[systemId] || '';
  const reason = String(options.reason || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
  url.searchParams.set('raFallback', '1');
  if (nativeFallbackCore) url.searchParams.set('core', nativeFallbackCore);
  else url.searchParams.delete('core');
  if (reason) url.searchParams.set('raFailure', reason);
  else url.searchParams.delete('raFailure');
  return url.toString();
}
