import { getClientRuntimeProfile } from './clientPerformance';

const DESKTOP_NATIVE_SYSTEMS = new Set(['3ds', 'psp', 'ps2', 'ps3', 'gamecube', 'wii', 'xbox', 'xbox360', 'wiiu', 'vita', 'switch']);
const WINDOWS_ONLY_NATIVE_SYSTEMS = new Set(['3ds', 'xbox', 'xbox360', 'wiiu', 'vita', 'switch']);

type DesktopNativeProgress = {
  sessionId?: string;
  phase?: string;
  percent?: number;
  message?: string;
};

type DesktopNativeSession = {
  session: { id: string; expiresAt: string };
  launchToken: string;
  streamToken?: string;
  streamTokenExpiresAt?: string;
  provider: string;
  accountId: string;
  game: { systemId: string; gameKey: string; title: string };
  content: {
    url: string;
    streamUrl?: string;
    contentType?: 'file' | 'directory';
    entrypoint?: string;
    titleId?: string;
    filename: string;
    bytes: number;
    revision: string;
    modifiedAt: string;
  };
  preferences?: Record<string, unknown>;
  controlProfile?: Record<string, unknown>;
};

type DesktopNativeLaunchResult = {
  launched: boolean;
  provider: string;
  exitCode: number | null;
  cached: boolean;
};

type TauriGlobal = {
  core?: {
    invoke?: <T>(command: string, args?: Record<string, unknown>) => Promise<T>;
  };
  event?: {
    listen?: <T>(
      event: string,
      handler: (event: { payload: T }) => void,
    ) => Promise<() => void>;
  };
};

type DesktopWindow = Window & { __TAURI__?: TauriGlobal };

export function isDesktopNativeSystem(systemId = ''): boolean {
  return DESKTOP_NATIVE_SYSTEMS.has(String(systemId || '').trim().toLowerCase());
}

export function isDesktopNativeClient(): boolean {
  const family = getClientRuntimeProfile().family;
  return family === 'desktop-windows' || family === 'desktop-macos';
}

export function toggleDesktopFullscreen(): Promise<boolean> {
  if (getClientRuntimeProfile().family !== 'desktop-windows') {
    return Promise.reject(new Error('Desktop fullscreen is available in the Windows client.'));
  }
  const invoke = (window as DesktopWindow).__TAURI__?.core?.invoke;
  if (typeof invoke !== 'function') {
    return Promise.reject(new Error('The EmuHub desktop window is unavailable.'));
  }
  return invoke<boolean>('toggle_portal_fullscreen');
}

export function openDesktopSettings(): Promise<void> {
  if (getClientRuntimeProfile().family !== 'desktop-windows') {
    return Promise.reject(new Error('Desktop Settings are available in the Windows client.'));
  }
  const invoke = (window as DesktopWindow).__TAURI__?.core?.invoke;
  if (typeof invoke !== 'function') {
    return Promise.reject(new Error('The EmuHub desktop window is unavailable.'));
  }
  return invoke<void>('open_desktop_settings');
}

export function quitDesktopApp(): Promise<void> {
  if (getClientRuntimeProfile().family !== 'desktop-windows') {
    return Promise.reject(new Error('Quit EmuHub is available in the Windows client.'));
  }
  const invoke = (window as DesktopWindow).__TAURI__?.core?.invoke;
  if (typeof invoke !== 'function') {
    return Promise.reject(new Error('The EmuHub desktop window is unavailable.'));
  }
  return invoke<void>('quit_desktop_app');
}

async function endDesktopSession(sessionId: string, launchToken: string, streamToken = ''): Promise<void> {
  try {
    await fetch(`/api/remote/sessions/${encodeURIComponent(sessionId)}/end`, {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ launchToken, streamToken }),
      keepalive: true,
    });
  } catch {
    // The server also expires abandoned launch sessions automatically.
  }
}

function parseServerError(payload: unknown, fallback: string): Error {
  if (payload && typeof payload === 'object') {
    const record = payload as { error?: unknown; code?: unknown };
    const error = new Error(String(record.error || fallback));
    if (record.code) Object.assign(error, { code: String(record.code) });
    return error;
  }
  return new Error(fallback);
}

function parseNativeBrokerError(payload: unknown): Error {
  if (payload instanceof Error) return payload;
  const message = typeof payload === 'string' ? payload.trim() : '';
  return new Error(message || 'The desktop-native provider could not start.');
}

export async function launchDesktopNativeGame({
  systemId,
  gameKey,
  nativeProvider,
  returnTo = 'wheel',
  onProgress,
  accountFetch,
}: {
  systemId: string;
  gameKey: string;
  nativeProvider?: 'retroarch';
  returnTo?: 'wheel' | 'favorites';
  onProgress?: (progress: DesktopNativeProgress) => void;
  accountFetch?: (path: string, init?: RequestInit) => Promise<Response>;
}): Promise<DesktopNativeLaunchResult> {
  const retroarchNesCandidate = nativeProvider === 'retroarch'
    && systemId.toLowerCase() === 'nes'
    && getClientRuntimeProfile().family === 'desktop-windows';
  if (!isDesktopNativeClient() || (!isDesktopNativeSystem(systemId) && !retroarchNesCandidate)) {
    throw new Error('This game is not assigned to a desktop-native lane.');
  }
  if (WINDOWS_ONLY_NATIVE_SYSTEMS.has(systemId.toLowerCase())
    && getClientRuntimeProfile().family !== 'desktop-windows') {
    throw new Error('This native system is currently available in EmuHub Desktop for Windows only.');
  }

  const tauri = (window as DesktopWindow).__TAURI__;
  const invoke = tauri?.core?.invoke;
  if (typeof invoke !== 'function') {
    throw new Error('The EmuHub native broker is unavailable. Reopen this game from EmuHub Desktop.');
  }

  onProgress?.({ phase: 'lease', percent: 28, message: 'Requesting native game session…' });
  const sessionResponse = await (accountFetch || fetch)('/api/desktop-native/session', {
    method: 'POST',
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      'X-EmuHub-Client': 'desktop-native',
    },
    body: JSON.stringify({
      systemId,
      gameKey,
      deviceName: 'EmuHub Desktop',
    }),
  });
  const sessionPayload = await sessionResponse.json().catch(() => ({}));
  if (!sessionResponse.ok) {
    throw parseServerError(sessionPayload, 'The server could not prepare a native game session.');
  }
  const session = sessionPayload as DesktopNativeSession;
  if (!session.session?.id || !session.launchToken || !session.content?.url || !session.provider) {
    throw new Error('The server returned an incomplete native game session.');
  }
  if (retroarchNesCandidate && session.provider !== 'retroarch') {
    await endDesktopSession(session.session.id, session.launchToken, session.streamToken);
    throw new Error('The server did not assign the requested RetroArch provider.');
  }

  let unlisten: (() => void) | undefined;
  if (typeof tauri?.event?.listen === 'function') {
    unlisten = await tauri.event.listen<DesktopNativeProgress>(
      'desktop-native-progress',
      (event) => {
        if (event.payload?.sessionId && event.payload.sessionId !== session.session.id) return;
        onProgress?.(event.payload || {});
      },
    );
  }

  try {
    onProgress?.({
      sessionId: session.session.id,
      phase: 'staging',
      percent: 32,
      message: 'Preparing native game data…',
    });
    try {
      return await invoke<DesktopNativeLaunchResult>('launch_native_game', {
        request: {
          serverUrl: window.location.origin,
          sessionId: session.session.id,
          launchToken: session.launchToken,
          streamToken: session.streamToken || '',
          streamTokenExpiresAt: session.streamTokenExpiresAt || '',
          systemId: session.game.systemId,
          gameKey: session.game.gameKey,
          title: session.game.title,
          provider: session.provider,
          accountId: session.accountId || 'guest',
          contentUrl: new URL(session.content.url, window.location.origin).href,
          streamUrl: session.content.streamUrl
            ? new URL(session.content.streamUrl, window.location.origin).href
            : '',
          contentType: session.content.contentType || 'file',
          entrypoint: session.content.entrypoint || session.content.filename,
          titleId: session.content.titleId || '',
          contentFilename: session.content.filename,
          contentBytes: session.content.bytes,
          contentRevision: session.content.revision,
          returnTo,
          preferences: session.preferences || {},
          controlProfile: session.controlProfile || {},
        },
      });
    } catch (error) {
      throw parseNativeBrokerError(error);
    }
  } finally {
    unlisten?.();
    await endDesktopSession(session.session.id, session.launchToken, session.streamToken || '');
  }
}
