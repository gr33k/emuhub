// @vitest-environment jsdom

import { afterEach, describe, expect, it, vi } from 'vitest';

// This browser module is deliberately served directly to the generic player.
import {
  RETROACHIEVEMENTS_CANARY,
  buildRetroArchConfigLines,
  buildStandardCoreFallbackUrl,
  createRetroAchievementsOverlay,
  installRetroAchievementsCoreArchiveRevision,
  isRetroAchievementsCanaryEligibleCore,
  prepareRetroAchievementsCoreArchiveDelivery,
  prepareRetroAchievementsCanary,
  validateLaunchBootstrap,
} from '../../public/retroachievements-canary.js';

const ORIGIN = 'https://emuhub.example';
const TICKET = 'abcdefghijklmnopqrstuv';
const BUILD_START = 'emuhub-ra-0123456789ab-delivery2';

function validCoreReport() {
  return {
    buildStart: BUILD_START,
    core: 'snes9x-ra-casual',
  };
}

function validPayload(overrides: Record<string, unknown> = {}) {
  return {
    enabled: true,
    systemId: 'snes',
    coreId: 'snes9x-ra-casual',
    mode: 'softcore',
    username: 'Player_One',
    launchTicket: TICKET,
    apiHost: `${ORIGIN}/api/ra`,
    eventTransport: 'runtime-native',
    threadMode: 'disabled',
    ...overrides,
  };
}

afterEach(() => {
  document.getElementById('emuhub-ra-canary')?.remove();
  document.getElementById('emuhub-ra-canary-style')?.remove();
  vi.restoreAllMocks();
});

describe('RetroAchievements launch contract', () => {
  it('accepts an isolated same-origin achievement lane', () => {
    expect(validateLaunchBootstrap(validPayload(), ORIGIN)).toEqual({
      popupStyle: 'detailed',
      systemId: 'snes',
      coreId: 'snes9x-ra-casual',
      mode: 'softcore',
      username: 'Player_One',
      launchTicket: TICKET,
      apiHost: `${ORIGIN}/api/ra`,
      eventTransport: 'runtime-native',
      threadMode: 'disabled',
    });
  });

  it('accepts Hardcore only as a signed launch mode', () => {
    expect(validateLaunchBootstrap(validPayload({ mode: 'hardcore' }), ORIGIN)).toMatchObject({
      mode: 'hardcore',
      systemId: 'snes',
      coreId: 'snes9x-ra-casual',
    });
  });

  it.each([
    ['segaMD', 'genesis-plus-gx-ra-casual'],
    ['segaCD', 'genesis-plus-gx-ra-casual'],
    ['sega32x', 'picodrive-ra-casual'],
    ['3do', 'opera-ra-casual'],
    ['amstradcpc', 'cap32-ra-casual'],
    ['jaguar', 'virtualjaguar-ra-casual'],
    ['colecovision', 'gearcoleco-ra-casual'],
    ['msx', 'bluemsx-ra-casual'],
    ['msx2', 'bluemsx-ra-casual'],
    ['pokemini', 'pokemini-ra-casual'],
  ])('accepts the qualified %s lane', (systemId, coreId) => {
    expect(validateLaunchBootstrap(validPayload({ systemId, coreId }), ORIGIN)).toMatchObject({
      systemId,
      coreId,
      mode: 'softcore',
    });
  });

  it.each([
    ['arduboy', 'ardens', 'preserve'],
    ['arcade', 'fbneo', 'preserve'],
    ['n64', 'mupen64plus_next-ra-casual', 'preserve'],
    ['nds', 'melonds', 'preserve'],
    ['psp', 'ppsspp', 'required'],
    ['dreamcast', 'flycast', 'preserve'],
  ])('accepts the stock %s lane with broker events', (systemId, coreId, threadMode) => {
    expect(validateLaunchBootstrap(validPayload({
      systemId,
      coreId,
      eventTransport: 'broker-poll',
      threadMode,
    }), ORIGIN)).toMatchObject({
      systemId,
      coreId,
      eventTransport: 'broker-poll',
      threadMode,
    });
  });

  it.each([
    ['wrong system', { systemId: 'nes' }],
    ['wrong core', { coreId: 'snes' }],
    ['unknown mode', { mode: 'practice' }],
    ['configuration quote', { username: 'bad"name' }],
    ['configuration slash', { username: 'bad\\name' }],
    ['oversized username', { username: 'x'.repeat(32) }],
    ['malformed ticket', { launchTicket: 'not a ticket' }],
    ['oversized ticket', { launchTicket: 'a'.repeat(43) }],
    ['cross-origin proxy', { apiHost: 'https://retroachievements.org/api/ra' }],
    ['proxy path drift', { apiHost: `${ORIGIN}/api/ra/dorequest.php` }],
    ['event transport drift', { eventTransport: 'broker-poll' }],
    ['thread mode drift', { threadMode: 'preserve' }],
  ])('rejects %s', (_label, override) => {
    expect(() => validateLaunchBootstrap(validPayload(override), ORIGIN)).toThrow();
  });

  it('creates a Casual configuration and never emits a password field', () => {
    const lines = buildRetroArchConfigLines(validateLaunchBootstrap(validPayload(), ORIGIN));
    expect(lines).toContain('cheevos_enable = "true"');
    expect(lines).toContain(`cheevos_token = "${TICKET}"`);
    expect(lines).toContain(`cheevos_custom_host = "${ORIGIN}/api/ra"`);
    expect(lines).toContain('cheevos_hardcore_mode_enable = "false"');
    expect(lines).toContain('cheevos_test_unofficial = "false"');
    expect(lines).toContain('cheevos_visibility_summary = "2"');
    expect(lines).toContain('menu_enable_widgets = "false"');
    expect(lines).toContain('video_font_enable = "false"');
    expect(lines).toContain('cheevos_visibility_achievement_unlock = "false"');
    expect(lines.join('\n')).not.toMatch(/password/i);
  });

  it('creates a Hardcore configuration that disables emulator assists', () => {
    const lines = buildRetroArchConfigLines(validateLaunchBootstrap(validPayload({ mode: 'hardcore' }), ORIGIN));
    expect(lines).toContain('cheevos_hardcore_mode_enable = "true"');
    expect(lines).toContain('rewind_enable = "false"');
    expect(lines).toContain('input_load_state = "nul"');
    expect(lines).toContain('input_rewind = "nul"');
    expect(lines).toContain('input_slowmotion = "nul"');
    expect(lines).toContain('input_frame_advance = "nul"');
    expect(lines).toContain('input_cheat_toggle = "nul"');
  });
});

describe('RetroAchievements canary preflight', () => {
  it('revisions only exact same-origin isolated core archive requests', () => {
    const calls: Array<[string, string]> = [];
    class FakeXMLHttpRequest {
      open(method: string, url: string) {
        calls.push([method, url]);
      }
    }
    const target = {
      location: {
        href: `${ORIGIN}/play/snes/chrono-trigger`,
        origin: ORIGIN,
      },
      XMLHttpRequest: FakeXMLHttpRequest,
    };
    expect(installRetroAchievementsCoreArchiveRevision({
      coreId: 'snes9x-ra-casual',
      buildStart: BUILD_START,
      target,
    })).toBe(true);

    new target.XMLHttpRequest().open('GET', '/emulatorjs/cores/snes9x-ra-casual-wasm.data');
    new target.XMLHttpRequest().open('GET', '/emulatorjs/cores/snes9x-wasm.data');
    new target.XMLHttpRequest().open('GET', 'https://cdn.example/snes9x-ra-casual-wasm.data');

    expect(calls).toEqual([
      ['GET', `${ORIGIN}/emulatorjs/cores/snes9x-ra-casual-wasm.data?corev=${BUILD_START}`],
      ['GET', '/emulatorjs/cores/snes9x-wasm.data'],
      ['GET', 'https://cdn.example/snes9x-ra-casual-wasm.data'],
    ]);
  });

  it('prepares explicit isolated-core delivery from its no-store report', async () => {
    const calls: Array<[string, string]> = [];
    class FakeXMLHttpRequest {
      open(method: string, url: string) {
        calls.push([method, url]);
      }
    }
    const target = {
      location: {
        href: `${ORIGIN}/emulator-player.html?system=segaSaturn`,
        origin: ORIGIN,
      },
      XMLHttpRequest: FakeXMLHttpRequest,
    };
    const fetchImpl = vi.fn(async () => ({
      ok: true,
      json: async () => ({
        buildStart: BUILD_START,
        core: 'mednafen_saturn-ra-casual',
      }),
    }));
    await expect(prepareRetroAchievementsCoreArchiveDelivery({
      coreId: 'mednafen_saturn-ra-casual',
      fetchImpl,
      target,
    })).resolves.toBe(true);
    expect(fetchImpl).toHaveBeenCalledWith(
      '/emulatorjs/cores/reports/mednafen_saturn-ra-casual.json',
      expect.objectContaining({ method: 'GET', cache: 'no-store', credentials: 'same-origin' }),
    );
    new target.XMLHttpRequest().open('GET', '/emulatorjs/cores/mednafen_saturn-ra-casual-wasm.data');
    expect(calls).toEqual([
      ['GET', `${ORIGIN}/emulatorjs/cores/mednafen_saturn-ra-casual-wasm.data?corev=${BUILD_START}`],
    ]);
  });

  it('does not make network calls for unsupported, explicit-core, or fallback launches', async () => {
    const fetchImpl = vi.fn();
    await expect(prepareRetroAchievementsCanary({ fetchImpl, origin: ORIGIN, systemId: 'c64', gameKey: 'Mario' }))
      .resolves.toMatchObject({ active: false, reason: 'ineligible' });
    await expect(prepareRetroAchievementsCanary({ fetchImpl, origin: ORIGIN, systemId: 'snes', gameKey: 'Mario', explicitCore: 'snes9x' }))
      .resolves.toMatchObject({ active: false, reason: 'ineligible' });
    await expect(prepareRetroAchievementsCanary({ fetchImpl, origin: ORIGIN, systemId: 'snes', gameKey: 'Mario', fallbackRequested: true }))
      .resolves.toMatchObject({ active: false, reason: 'ineligible' });
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it.each([
    ['psx', 'pcsx_rearmed', 'ESPN Extreme Games (USA)', '.chd'],
    ['segaSaturn', 'yabause', 'Shanghai - Triple Threat (USA)', '.zip'],
  ])('recognizes the qualified %s achievement lane from its standard core', (systemId, coreId, _gameKey, romExtension) => {
    expect(isRetroAchievementsCanaryEligibleCore({
      systemId,
      coreId,
      romExtension,
    })).toBe(true);
  });

  it('preflights the authenticated launch and isolated artifact in parallel', async () => {
    const fetchImpl = vi.fn(async (url: string, init: RequestInit) => {
      if (url === RETROACHIEVEMENTS_CANARY.launchEndpoint) {
        return { ok: true, json: async () => validPayload() };
      }
      if (url === RETROACHIEVEMENTS_CANARY.artifactPath && init.method === 'HEAD') {
        return { ok: true };
      }
      if (url === '/emulatorjs/cores/reports/snes9x-ra-casual.json' && init.method === 'GET') {
        return { ok: true, json: async () => validCoreReport() };
      }
      throw new Error(`Unexpected request: ${url}`);
    });

    const session = await prepareRetroAchievementsCanary({
      fetchImpl,
      origin: ORIGIN,
      systemId: 'snes',
      gameKey: 'Chrono Trigger (USA)',
      launchId: 'launch-123',
    });
    expect(session).toMatchObject({ active: true, coreId: 'snes9x-ra-casual', mode: 'softcore' });
    expect(fetchImpl).toHaveBeenCalledTimes(3);
    expect(fetchImpl).toHaveBeenCalledWith(
      '/api/remote/retroachievements/launch',
      expect.objectContaining({
        method: 'POST',
        cache: 'no-store',
        credentials: 'same-origin',
        body: JSON.stringify({
          systemId: 'snes',
          gameKey: 'Chrono Trigger (USA)',
          launchId: 'launch-123',
          canaryOptIn: false,
        }),
      }),
    );
    expect(fetchImpl).toHaveBeenCalledWith(
      '/emulatorjs/cores/snes9x-ra-casual-wasm.data',
      expect.objectContaining({ method: 'HEAD', credentials: 'same-origin' }),
    );
    expect(fetchImpl).toHaveBeenCalledWith(
      '/emulatorjs/cores/reports/snes9x-ra-casual.json',
      expect.objectContaining({ method: 'GET', cache: 'no-store', credentials: 'same-origin' }),
    );
    expect(Object.keys(session)).not.toContain('launchTicket');

    class GameManager {
      getRetroArchCfg() {
        return 'video_vsync = "true"';
      }
    }
    const merge = (base: string, extra: string[]) => `${base}\n${extra.join('\n')}`;
    expect(session.installConfigPatch(GameManager, merge)).toBe(true);
    const config = new GameManager().getRetroArchCfg();
    expect(config).toContain(`cheevos_token = "${TICKET}"`);
    expect(config).toContain('cheevos_hardcore_mode_enable = "false"');
    session.destroy();
  });

  it('preflights Sega CD against only its isolated Genesis Plus GX artifact', async () => {
    const payload = validPayload({ systemId: 'segaCD', coreId: 'genesis-plus-gx-ra-casual' });
    const fetchImpl = vi.fn(async (url: string, init: RequestInit) => {
      if (url === RETROACHIEVEMENTS_CANARY.launchEndpoint) return { ok: true, json: async () => payload };
      if (url === '/emulatorjs/cores/genesis-plus-gx-ra-casual-wasm.data' && init.method === 'HEAD') return { ok: true };
      if (url === '/emulatorjs/cores/reports/genesis-plus-gx-ra-casual.json' && init.method === 'GET') {
        return { ok: true, json: async () => ({ ...validCoreReport(), core: 'genesis-plus-gx-ra-casual' }) };
      }
      throw new Error(`Unexpected request: ${url}`);
    });
    await expect(prepareRetroAchievementsCanary({
      fetchImpl,
      origin: ORIGIN,
      systemId: 'segaCD',
      gameKey: 'Sonic CD (USA)',
    })).resolves.toMatchObject({ active: true, systemId: 'segaCD', coreId: 'genesis-plus-gx-ra-casual' });
  });

  it('uses the required threaded PSP artifact and polls broker events only after the overlay mounts', async () => {
    vi.useFakeTimers();
    const payload = validPayload({
      systemId: 'psp',
      coreId: 'ppsspp',
      eventTransport: 'broker-poll',
      threadMode: 'required',
    });
    const fetchImpl = vi.fn(async (url: string, init: RequestInit) => {
      if (url === RETROACHIEVEMENTS_CANARY.launchEndpoint) return { ok: true, json: async () => payload };
      if (url === '/emulatorjs/cores/ppsspp-thread-wasm.data' && init.method === 'HEAD') return { ok: true };
      if (url === '/api/ra/events' && init.method === 'POST') {
        return {
          ok: true,
          json: async () => ({
            nextSequence: 1,
            events: [{
              sequence: 1,
              type: 'game-loaded',
              title: 'Street Fighter Alpha 3 Max',
              total: 83,
            }],
          }),
        };
      }
      throw new Error(`Unexpected request: ${url}`);
    });
    const session = await prepareRetroAchievementsCanary({
      fetchImpl,
      origin: ORIGIN,
      systemId: 'psp',
      gameKey: 'Street Fighter Alpha 3 Max',
      requestedThreaded: true,
    });
    expect(session).toMatchObject({ active: true, coreId: 'ppsspp', threadMode: 'required' });
    expect(fetchImpl).toHaveBeenCalledTimes(2);

    const eventTarget = new EventTarget();
    const overlay = session.mountOverlay({ documentRef: document, eventTarget });
    await vi.advanceTimersByTimeAsync(750);
    expect(fetchImpl).toHaveBeenCalledWith(
      '/api/ra/events',
      expect.objectContaining({
        method: 'POST',
        credentials: 'same-origin',
        body: JSON.stringify({ launchTicket: TICKET, afterSequence: 0 }),
      }),
    );
    expect(overlay.element.textContent).toContain('83 achievements available');
    session.destroy();
    vi.useRealTimers();
  });

  it('does not select a thread-required stock lane when the current launch cannot use threads', async () => {
    const fetchImpl = vi.fn();
    await expect(prepareRetroAchievementsCanary({
      fetchImpl,
      origin: ORIGIN,
      systemId: 'psp',
      gameKey: 'Street Fighter Alpha 3 Max',
      requestedThreaded: false,
    })).resolves.toEqual({ active: false, reason: 'threads-required' });
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('preserves a requested threaded artifact for the isolated N64 lane', async () => {
    const payload = validPayload({
      systemId: 'n64',
      coreId: 'mupen64plus_next-ra-casual',
      eventTransport: 'broker-poll',
      threadMode: 'preserve',
    });
    const fetchImpl = vi.fn(async (url: string, init: RequestInit) => {
      if (url === RETROACHIEVEMENTS_CANARY.launchEndpoint) return { ok: true, json: async () => payload };
      if (url === '/emulatorjs/cores/mupen64plus_next-ra-casual-thread-wasm.data' && init.method === 'HEAD') return { ok: true };
      if (url === '/emulatorjs/cores/reports/mupen64plus_next-ra-casual.json' && init.method === 'GET') {
        return { ok: true, json: async () => ({ ...validCoreReport(), core: 'mupen64plus_next-ra-casual' }) };
      }
      throw new Error(`Unexpected request: ${url}`);
    });
    const session = await prepareRetroAchievementsCanary({
      fetchImpl,
      origin: ORIGIN,
      systemId: 'n64',
      gameKey: 'Super Mario 64',
      requestedThreaded: true,
    });
    expect(session).toMatchObject({ active: true, coreId: 'mupen64plus_next-ra-casual', threadMode: 'preserve' });
    session.destroy();
  });

  it('preflights the server-selected ParaLLEl companion without changing the normal N64 lane', async () => {
    const payload = validPayload({
      systemId: 'n64', coreId: 'parallel_n64-ra-casual',
      eventTransport: 'broker-poll', threadMode: 'disabled',
    });
    const fetchImpl = vi.fn(async (url: string, init: RequestInit) => {
      if (url === RETROACHIEVEMENTS_CANARY.launchEndpoint) return { ok: true, json: async () => payload };
      if (url === '/emulatorjs/cores/parallel_n64-ra-casual-wasm.data' && init.method === 'HEAD') return { ok: true };
      if (url === '/emulatorjs/cores/reports/parallel_n64-ra-casual.json' && init.method === 'GET') {
        return { ok: true, json: async () => ({ ...validCoreReport(), core: 'parallel_n64-ra-casual' }) };
      }
      throw new Error(`Unexpected request: ${url}`);
    });
    const session = await prepareRetroAchievementsCanary({
      fetchImpl, origin: ORIGIN, systemId: 'n64', gameKey: 'WWF No Mercy', requestedThreaded: true,
    });
    expect(session).toMatchObject({ active: true, coreId: 'parallel_n64-ra-casual', threadMode: 'disabled' });
    expect(fetchImpl).toHaveBeenCalledTimes(3);
    expect(() => validateLaunchBootstrap({ ...payload, systemId: 'snes' }, ORIGIN)).toThrow();
    expect(() => validateLaunchBootstrap({ ...payload, threadMode: 'preserve' }, ORIGIN)).toThrow();
    session.destroy();
  });

  it('fails closed when the launch endpoint, artifact, or response is invalid', async () => {
    const cases = [
      [{ ok: false, status: 401 }, { ok: true }, { ok: true, json: async () => validCoreReport() }, 'launch-http-401'],
      [{ ok: true, json: async () => validPayload() }, { ok: false, status: 404 }, { ok: true, json: async () => validCoreReport() }, 'artifact-http-404'],
      [{ ok: true, json: async () => validPayload() }, { ok: true }, { ok: false, status: 503 }, 'report-http-503'],
      [{ ok: true, json: async () => validPayload({ mode: 'practice' }) }, { ok: true }, { ok: true, json: async () => validCoreReport() }, 'preflight-failed'],
    ] as const;

    for (const [launchResponse, artifactResponse, reportResponse, reason] of cases) {
      const fetchImpl = vi.fn()
        .mockResolvedValueOnce(launchResponse)
        .mockResolvedValueOnce(artifactResponse)
        .mockResolvedValueOnce(reportResponse);
      await expect(prepareRetroAchievementsCanary({
        fetchImpl,
        origin: ORIGIN,
        systemId: 'snes',
        gameKey: 'Mario',
      })).resolves.toMatchObject({ active: false, reason });
    }
  });
});

describe('RetroAchievements overlay and fallback', () => {
  it('does not report unverified unlock counts for qualifying Neo Geo and SuperGrafx lanes', () => {
    for (const systemId of ['neogeoaes', 'supergrafx']) {
      const eventTarget = new EventTarget();
      const overlay = createRetroAchievementsOverlay({ documentRef: document, eventTarget, systemId });
      eventTarget.dispatchEvent(new CustomEvent('emuhub:ra-event', {
        detail: { type: 'game-loaded', title: 'Test game', value: 1, total: 21 },
      }));
      expect(overlay.element.textContent).toContain('Achievement set loaded');
      expect(overlay.element.textContent).not.toContain('achievements unlocked');
      overlay.destroy();
    }

    const eventTarget = new EventTarget();
    const overlay = createRetroAchievementsOverlay({ documentRef: document, eventTarget, systemId: 'snes' });
    eventTarget.dispatchEvent(new CustomEvent('emuhub:ra-event', {
      detail: { type: 'game-loaded', title: 'Test game', value: 1, total: 21 },
    }));
    expect(overlay.element.textContent).toContain('1/21 achievements unlocked');
    overlay.destroy();
  });

  it('labels Hardcore sessions without changing the compact notice layout', () => {
    const eventTarget = new EventTarget();
    const overlay = createRetroAchievementsOverlay({
      documentRef: document,
      eventTarget,
      mode: 'hardcore',
      username: 'Player_One',
    });
    expect(overlay.element.textContent).toContain('Hardcore mode');
    expect(overlay.element.textContent).not.toContain('Casual mode');
    overlay.destroy();
  });

  it('marks compact Fire TV notices for the right gameplay pillarbox', () => {
    const eventTarget = new EventTarget();
    const overlay = createRetroAchievementsOverlay({
      documentRef: document,
      eventTarget,
      placement: 'fire-tv-pillarbox',
    });
    expect(overlay.element.dataset.placement).toBe('fire-tv-pillarbox');
    expect(overlay.element.parentElement).toBe(document.body);
    overlay.destroy();
  });

  it('uses text-only event rendering and requests fallback for fatal startup events', () => {
    const eventTarget = new EventTarget();
    const onFatal = vi.fn();
    const overlay = createRetroAchievementsOverlay({
      documentRef: document,
      eventTarget,
      username: 'Player_One',
      onFatal,
    });
    expect(overlay.element.dataset.visible).toBe('false');

    eventTarget.dispatchEvent(new CustomEvent('emuhub:ra-event', {
      detail: {
        type: 'achievement-triggered',
        title: '<img src=x onerror=alert(1)>',
        value: 5,
      },
    }));
    expect(overlay.element.textContent).toContain('Trophy unlocked');
    expect(overlay.element.dataset.visible).toBe('true');
    expect(overlay.element.textContent).toContain('<img src=x onerror=alert(1)>');
    expect(overlay.element.querySelectorAll('img')).toHaveLength(0);
    expect(overlay.element.querySelectorAll('svg')).toHaveLength(1);

    eventTarget.dispatchEvent(new CustomEvent('emuhub:ra-event', {
      detail: { type: 'game-unidentified', message: 'unknown hash' },
    }));
    expect(onFatal).toHaveBeenCalledOnce();
    expect(onFatal).toHaveBeenCalledWith('game-unidentified');
    overlay.destroy();
  });

  it('hides ready and unlock notices after five seconds instead of restoring a permanent bubble', () => {
    vi.useFakeTimers();
    const eventTarget = new EventTarget();
    const overlay = createRetroAchievementsOverlay({ documentRef: document, eventTarget });

    eventTarget.dispatchEvent(new CustomEvent('emuhub:ra-event', {
      detail: { type: 'game-loaded', title: 'Super Mario World', value: 3, total: 90 },
    }));
    expect(overlay.element.dataset.visible).toBe('true');
    expect(overlay.element.textContent).toContain('3/90 achievements unlocked');

    vi.advanceTimersByTime(5000);
    expect(overlay.element.dataset.visible).toBe('false');

    eventTarget.dispatchEvent(new CustomEvent('emuhub:ra-event', {
      detail: { type: 'achievement-triggered', title: 'Giddy Up!', value: 1 },
    }));
    expect(overlay.element.dataset.visible).toBe('true');
    vi.advanceTimersByTime(5000);
    expect(overlay.element.dataset.visible).toBe('false');

    overlay.destroy();
    vi.useRealTimers();
  });

  it('does not show a redundant login notice before the game-ready notice', () => {
    const eventTarget = new EventTarget();
    const overlay = createRetroAchievementsOverlay({ documentRef: document, eventTarget, username: 'Player_One' });

    eventTarget.dispatchEvent(new CustomEvent('emuhub:ra-event', {
      detail: { type: 'login-success', title: 'Player_One' },
    }));
    expect(overlay.element.dataset.visible).toBe('false');

    eventTarget.dispatchEvent(new CustomEvent('emuhub:ra-event', {
      detail: { type: 'game-loaded', title: 'Super Mario World', value: 3, total: 90 },
    }));
    expect(overlay.element.dataset.visible).toBe('true');
    expect(overlay.element.textContent).toContain('Super Mario World');
    overlay.destroy();
  });

  it('suppresses duplicate native and broker notices for the same unlock', () => {
    const eventTarget = new EventTarget();
    const overlay = createRetroAchievementsOverlay({ documentRef: document, eventTarget });
    const detail = {
      type: 'achievement-triggered',
      title: 'Finish First',
      message: 'Win a race',
      value: 5,
    };
    eventTarget.dispatchEvent(new CustomEvent('emuhub:ra-event', { detail }));
    const firstText = overlay.element.textContent;
    eventTarget.dispatchEvent(new CustomEvent('emuhub:ra-event', {
      detail: { ...detail, transport: 'broker-poll', sequence: 1 },
    }));
    expect(overlay.element.textContent).toBe(firstText);
    overlay.destroy();
  });

  it('shows art for a verified award, queues the next one and drops repeats and late art', () => {
    vi.useFakeTimers();
    const eventTarget = new EventTarget();
    const overlay = createRetroAchievementsOverlay({ documentRef: document, eventTarget });
    const unlock = (achievementId: number, badgeUrl: string) => eventTarget.dispatchEvent(
      new CustomEvent('emuhub:ra-event', { detail: { type: 'achievement-triggered', achievementId,
        title: 'Award ' + achievementId, value: 5, message: 'Complete the stage', badgeUrl } }));
    const url = '/api/remote/retroachievements/media?path=%2FBadge%2F472220.png';
    const images = vi.spyOn(HTMLImageElement.prototype, 'src', 'set');
    unlock(1, url);
    const img = images.mock.contexts[0];
    if (!(img instanceof HTMLImageElement)) throw new Error('Expected a badge image');
    img.dispatchEvent(new Event('load'));
    expect(overlay.element.querySelector('img')).toBe(img);
    expect(overlay.element.textContent).toContain('Complete the stage');
    expect(overlay.element.textContent).toContain('+5 PTS');
    unlock(2, 'https://other.invalid/image.png');
    expect(overlay.element.textContent).toContain('Award 1');
    vi.advanceTimersByTime(5000);
    expect(overlay.element.textContent).toContain('Award 2');
    img.dispatchEvent(new Event('load'));
    expect(overlay.element.querySelector('img')).toBeNull();
    expect(images).toHaveBeenCalledTimes(1);
    unlock(1, url);
    vi.advanceTimersByTime(5000);
    expect(overlay.element.dataset.visible).toBe('false');
    overlay.destroy();
    vi.useRealTimers();
  });

  it('resolves a native callback without delaying the trophy and respects compact', async () => {
    const eventTarget = new EventTarget();
    const lookupAchievement = vi.fn(async () => ({ value: 5, message: 'Do a thing' }));
    const overlay = createRetroAchievementsOverlay({ documentRef: document, eventTarget, popupStyle: 'compact', lookupAchievement });
    eventTarget.dispatchEvent(new CustomEvent('emuhub:ra-event', { detail: { type: 'achievement-triggered', title: 'Pilot' } }));
    expect(overlay.element.textContent).toContain('Pilot');
    await Promise.resolve();
    expect(overlay.element.textContent).toContain('+5 PTS');
    expect(overlay.element.querySelector('.emuhub-ra-detail').hidden).toBe(true);
    expect(overlay.element.textContent).not.toContain('Do a thing');
    overlay.destroy();
  });

  it('keeps Off silent without disabling the ready event or watchdog logic', () => {
    vi.useFakeTimers();
    const eventTarget = new EventTarget();
    const lookupAchievement = vi.fn(), onFatal = vi.fn();
    const overlay = createRetroAchievementsOverlay({ documentRef: document, eventTarget, popupStyle: 'off', lookupAchievement, onFatal });
    overlay.armStartupWatchdog();
    for (const type of ['game-loaded', 'achievement-triggered', 'achievement-progress']) {
      eventTarget.dispatchEvent(new CustomEvent('emuhub:ra-event', { detail: { type, title: 'Test' } }));
      expect(overlay.element.dataset.visible).toBe('false');
    }
    vi.advanceTimersByTime(60000);
    expect(onFatal).not.toHaveBeenCalled();
    expect(lookupAchievement).not.toHaveBeenCalled();
    overlay.destroy();
    vi.useRealTimers();
  });

  it('marks fallback without preserving a core override or a credential', () => {
    const url = buildStandardCoreFallbackUrl(`${ORIGIN}/emulator-player.html?system=snes&game=Mario&core=snes9x-ra-casual`);
    const parsed = new URL(url);
    expect(parsed.searchParams.get('raFallback')).toBe('1');
    expect(parsed.searchParams.has('core')).toBe(false);
    expect(url).not.toContain(TICKET);
  });

  it('uses the native content core when a qualifying Sega lane falls back', () => {
    const url = buildStandardCoreFallbackUrl(
      `${ORIGIN}/emulator-player.html?system=segaGG&game=Aladdin&core=genesis-plus-gx-ra-casual`,
      { systemId: 'segaGG', reason: 'Core memory unavailable!' },
    );
    const parsed = new URL(url);
    expect(parsed.searchParams.get('raFallback')).toBe('1');
    expect(parsed.searchParams.get('core')).toBe('segaGG');
    expect(parsed.searchParams.get('raFailure')).toBe('core-memory-unavailable');
  });
});
