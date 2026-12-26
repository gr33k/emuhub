import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  isDesktopNativeClient,
  isDesktopNativeSystem,
  launchDesktopNativeGame,
  quitDesktopApp,
  toggleDesktopFullscreen,
} from './desktopNativeBridge';

const originalUserAgent = navigator.userAgent;

afterEach(() => {
  Object.defineProperty(navigator, 'userAgent', { configurable: true, value: originalUserAgent });
  delete (window as Window & { __TAURI__?: unknown }).__TAURI__;
  vi.unstubAllGlobals();
});

describe('desktop native bridge', () => {
  it('keeps native-only systems explicit', () => {
    expect(isDesktopNativeSystem('psp')).toBe(true);
    expect(isDesktopNativeSystem('PS3')).toBe(true);
    expect(isDesktopNativeSystem('Xbox')).toBe(true);
    expect(isDesktopNativeSystem('3ds')).toBe(true);
    expect(isDesktopNativeSystem('nes')).toBe(false);
    expect(isDesktopNativeSystem('snes')).toBe(false);
  });

  it('keeps ordinary NES hosted and requires an explicit Windows RetroArch choice', async () => {
    Object.defineProperty(navigator, 'userAgent', {
      configurable: true,
      value: 'Mozilla/5.0 EmuHubDesktopWindows/0.1 WebView2',
    });
    const invoke = vi.fn();
    (window as Window & { __TAURI__?: { core?: { invoke?: typeof invoke } } }).__TAURI__ = {
      core: { invoke },
    };
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);

    await expect(launchDesktopNativeGame({ systemId: 'nes', gameKey: '1942' }))
      .rejects.toThrow(/not assigned to a desktop-native lane/i);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(invoke).not.toHaveBeenCalled();
  });

  it('rejects a mismatched RetroArch session and ends its lease', async () => {
    Object.defineProperty(navigator, 'userAgent', {
      configurable: true,
      value: 'Mozilla/5.0 EmuHubDesktopWindows/0.1 WebView2',
    });
    const invoke = vi.fn();
    (window as Window & { __TAURI__?: { core?: { invoke?: typeof invoke } } }).__TAURI__ = {
      core: { invoke },
    };
    const fetchMock = vi.fn()
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          session: { id: 'session-nes', expiresAt: '2026-10-08T10:00:00.000Z' },
          launchToken: 'A'.repeat(32),
          streamToken: 'B'.repeat(32),
          provider: 'ppsspp',
          game: { systemId: 'nes', gameKey: '1942', title: '1942' },
          content: { url: '/api/desktop-native/session/session-nes/content', filename: '1942.nes', bytes: 40976, revision: 'revision-nes' },
        }),
      })
      .mockResolvedValueOnce({ ok: true });
    vi.stubGlobal('fetch', fetchMock);

    await expect(launchDesktopNativeGame({ systemId: 'nes', gameKey: '1942', nativeProvider: 'retroarch' }))
      .rejects.toThrow(/did not assign the requested RetroArch provider/i);
    expect(invoke).not.toHaveBeenCalled();
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(String(fetchMock.mock.calls[1][0])).toContain('/api/remote/sessions/session-nes/end');
  });

  it('keeps 3DS native launch on Windows even when a Mac desktop broker is present', async () => {
    Object.defineProperty(navigator, 'userAgent', {
      configurable: true,
      value: 'Mozilla/5.0 EmuHubDesktopMacOS/0.1 WebKit',
    });
    const invoke = vi.fn();
    (window as Window & { __TAURI__?: { core?: { invoke?: typeof invoke } } }).__TAURI__ = {
      core: { invoke },
    };
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);

    await expect(launchDesktopNativeGame({ systemId: '3ds', gameKey: 'game' }))
      .rejects.toThrow(/Windows only/i);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(invoke).not.toHaveBeenCalled();
  });

  it('recognizes the platform-specific desktop user agent', () => {
    Object.defineProperty(navigator, 'userAgent', {
      configurable: true,
      value: 'Mozilla/5.0 EmuHubDesktopWindows/0.1 WebView2',
    });
    expect(isDesktopNativeClient()).toBe(true);
  });

  it('uses the Windows broker for fullscreen', async () => {
    Object.defineProperty(navigator, 'userAgent', {
      configurable: true,
      value: 'Mozilla/5.0 EmuHubDesktopWindows/0.1 WebView2',
    });
    const invoke = vi.fn().mockResolvedValue(true);
    (window as Window & { __TAURI__?: { core?: { invoke?: typeof invoke } } }).__TAURI__ = {
      core: { invoke },
    };
    await expect(toggleDesktopFullscreen()).resolves.toBe(true);
    expect(invoke).toHaveBeenCalledWith('toggle_portal_fullscreen');
  });

  it('sends Quit EmuHub to the Windows broker', async () => {
    Object.defineProperty(navigator, 'userAgent', {
      configurable: true,
      value: 'Mozilla/5.0 EmuHubDesktopWindows/0.1 WebView2',
    });
    const invoke = vi.fn().mockResolvedValue(undefined);
    (window as Window & { __TAURI__?: { core?: { invoke?: typeof invoke } } }).__TAURI__ = {
      core: { invoke },
    };

    await expect(quitDesktopApp()).resolves.toBeUndefined();
    expect(invoke).toHaveBeenCalledWith('quit_desktop_app');
  });

  it('fails closed instead of falling back to hosted WASM when the broker is unavailable', async () => {
    Object.defineProperty(navigator, 'userAgent', {
      configurable: true,
      value: 'Mozilla/5.0 EmuHubDesktopWindows/0.1 WebView2',
    });
    await expect(launchDesktopNativeGame({ systemId: 'psp', gameKey: 'game' }))
      .rejects.toThrow(/native broker is unavailable/i);
  });

  it('preserves native broker string errors for the player UI', async () => {
    Object.defineProperty(navigator, 'userAgent', {
      configurable: true,
      value: 'Mozilla/5.0 EmuHubDesktopWindows/0.1 WebView2',
    });
    const invoke = vi.fn().mockRejectedValue('The native game transfer failed.');
    (window as Window & { __TAURI__?: { core?: { invoke?: typeof invoke } } }).__TAURI__ = {
      core: { invoke },
    };
    const fetchMock = vi.fn()
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          session: { id: 'session-1', expiresAt: '2026-08-30T10:00:00.000Z' },
          launchToken: 'A'.repeat(32),
          streamToken: 'B'.repeat(32),
          provider: 'ppsspp',
          game: { systemId: 'psp', gameKey: 'game', title: 'Game' },
          content: {
            url: '/api/desktop-native/session/session-1/content',
            filename: 'game.cso',
            bytes: 1024,
            revision: 'revision-1',
            modifiedAt: '2026-08-30T09:00:00.000Z',
          },
        }),
      })
      .mockResolvedValueOnce({ ok: true });
    vi.stubGlobal('fetch', fetchMock);

    await expect(launchDesktopNativeGame({ systemId: 'psp', gameKey: 'game' }))
      .rejects.toThrow('The native game transfer failed.');
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(JSON.parse(fetchMock.mock.calls[1][1].body)).toMatchObject({
      launchToken: 'A'.repeat(32),
      streamToken: 'B'.repeat(32),
    });
  });

  it('uses account refresh handling before requesting another native session', async () => {
    Object.defineProperty(navigator, 'userAgent', {
      configurable: true,
      value: 'Mozilla/5.0 EmuHubDesktopWindows/0.1 WebView2',
    });
    const invoke = vi.fn().mockResolvedValue({ launched: true, provider: 'vita3k', exitCode: 0, cached: true });
    (window as Window & { __TAURI__?: { core?: { invoke?: typeof invoke } } }).__TAURI__ = {
      core: { invoke },
    };
    const accountFetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        session: { id: 'session-2', expiresAt: '2026-10-08T10:00:00.000Z' },
        launchToken: 'A'.repeat(32),
        streamToken: 'B'.repeat(32),
        provider: 'vita3k',
        accountId: 'account-1',
        game: { systemId: 'vita', gameKey: 'Adventure Time', title: 'Adventure Time' },
        content: { url: '/api/desktop-native/session/session-2/content', filename: 'game.vpk', bytes: 1024, revision: 'revision-2' },
      }),
    });
    const fetchMock = vi.fn().mockResolvedValue({ ok: true });
    vi.stubGlobal('fetch', fetchMock);

    await expect(launchDesktopNativeGame({ systemId: 'vita', gameKey: 'Adventure Time', accountFetch }))
      .resolves.toMatchObject({ launched: true, provider: 'vita3k' });
    expect(accountFetch).toHaveBeenCalledWith('/api/desktop-native/session', expect.objectContaining({ method: 'POST' }));
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(String(fetchMock.mock.calls[0][0])).toContain('/api/remote/sessions/session-2/end');
  });
});
