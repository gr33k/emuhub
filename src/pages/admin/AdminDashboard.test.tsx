// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import AdminDashboard from '@/pages/admin/AdminDashboard';

vi.mock('@/components/PlatformIcon', () => ({
  default: ({ systemId, className }: { systemId: string; className?: string }) => (
    <span data-testid={`platform-icon-${systemId}`} className={className} aria-hidden="true">{systemId}</span>
  ),
}));

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function requestPath(input: RequestInfo | URL): string {
  const raw = input instanceof Request ? input.url : String(input);
  return new URL(raw, 'http://emuhub.test').pathname;
}

interface TestSystem {
  id: string;
  name: string;
  gameCount: number;
  hasConfig: boolean;
}

interface UpdateResponse {
  body: unknown;
  status?: number;
}

interface FetchOptions {
  imageUpdate?: Record<string, string>;
  systems?: TestSystem[];
  archiveOnlySystems?: Array<{ id: string; archiveCount: number }>;
  mediaFiles?: Record<string, Record<'logos' | 'backgrounds' | 'corners' | 'videos', number>>;
  coreStatus?: Record<string, { core: string; present: boolean; source: 'cdn' | 'extra' }>;
  activeJob?: unknown;
  retroAchievements?: Record<string, unknown>;
  updateResponses?: UpdateResponse[];
  updateCoreResponse?: UpdateResponse;
}

const defaultSystems: TestSystem[] = [
  { id: 'snes', name: 'SNES', gameCount: 1247, hasConfig: true },
  { id: 'gamecube', name: 'GameCube', gameCount: 556, hasConfig: false },
];

function createFetch(options: FetchOptions = {}) {
  const systems = options.systems || defaultSystems;
  let updateCheckIndex = 0;
  return vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const path = requestPath(input);
    if (path === '/api/admin/image-update') return jsonResponse(options.imageUpdate ?? { status: 'current' });
    if (path === '/api/admin/dashboard-bootstrap') {
      return jsonResponse({
        systems,
        archiveOnlySystems: options.archiveOnlySystems || [],
        coreStatus: options.coreStatus || Object.fromEntries(systems.map((system) => [system.id, { core: `${system.id}-core`, present: true, source: 'cdn' }])),
        setupDone: true,
        activeJob: options.activeJob ?? null,
      });
    }
    if (path === '/api/admin/settings') {
      return jsonResponse({
        coreChannel: 'stable',
        remoteAccess: { policy: 'auth_required' },
        retroachievements: {
          webApiKeyConfigured: true,
          runtimeEnabled: false,
          runtimeCoreReady: true,
          runtimeAvailable: false,
          ...(options.retroAchievements || {}),
        },
      });
    }
    if (path === '/api/admin/accounts/bootstrap') {
      return jsonResponse({ bootstrapRequired: false, userCount: 2, activeAdminCount: 1 });
    }
    if (path === '/api/admin/accounts/users') {
      return jsonResponse({ users: [
        { id: 'admin-1', username: 'admin', nickname: 'EmuHub Admin', role: 'admin', status: 'active' },
        { id: 'player-1', username: 'alex', nickname: 'Alex Morgan', role: 'player', status: 'active' },
      ] });
    }
    if (path === '/api/admin/extra-cores/check-updates') {
      const responses = options.updateResponses || [{ body: { success: true, updates: {} } }];
      const response = responses[Math.min(updateCheckIndex, responses.length - 1)];
      updateCheckIndex += 1;
      return jsonResponse(response.body, response.status || 200);
    }
    if (path === '/api/admin/media-storage') {
      return jsonResponse({
        systems: Object.fromEntries(systems.map((system) => [system.id, 1024])),
        mediaFiles: options.mediaFiles || Object.fromEntries(systems.map((system) => [system.id, {
          logos: system.gameCount,
          backgrounds: system.gameCount,
          corners: system.gameCount,
          videos: system.gameCount,
        }])),
      });
    }
    if (path === '/api/admin/update-cores') {
      const response = options.updateCoreResponse || { body: { error: 'Update intentionally stopped by test' }, status: 503 };
      return jsonResponse(response.body, response.status || 200);
    }
    if (path.includes('/dismiss')) return jsonResponse({ ok: true });
    throw new Error(`Unexpected request: ${path} (${init?.method || 'GET'})`);
  });
}

class FakeEventSource {
  onmessage: ((event: MessageEvent) => void) | null = null;
  onerror: (() => void) | null = null;
  readonly url: string;

  constructor(url: string | URL) {
    this.url = String(url);
  }

  close() {}
}

beforeEach(() => {
  Object.defineProperty(HTMLElement.prototype, 'hasPointerCapture', { configurable: true, value: () => false });
  Object.defineProperty(HTMLElement.prototype, 'setPointerCapture', { configurable: true, value: () => {} });
  Object.defineProperty(HTMLElement.prototype, 'releasePointerCapture', { configurable: true, value: () => {} });
  vi.stubGlobal('EventSource', FakeEventSource);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('AdminDashboard approved overview', () => {
  it('does not send a request when the admin cancels', async () => {
    const fetchMock = createFetch({ imageUpdate: {status:'available', installed:'v1.0.0', latest:'v1.0.1', challenge:'test'} });
    vi.stubGlobal('fetch', fetchMock);
    const prompt = vi.spyOn(window,'confirm').mockReturnValue(false);
    render(<MemoryRouter><AdminDashboard /></MemoryRouter>);
    fireEvent.click(await screen.findByText('Review update'));
    fireEvent.click(screen.getByText('Back up and update'));
    expect(prompt).toHaveBeenCalledOnce();
    expect(fetchMock.mock.calls.every(([, init]) => init?.method !== 'POST')).toBe(true);
  });

  it('shows image instructions without installing anything or polling core updates', async () => {
    const fetchMock = createFetch({ imageUpdate: {status:'available', installed:'v1.0.0-beta.9', latest:'v1.0.0-beta.10'} });
    vi.stubGlobal('fetch', fetchMock);
    render(<MemoryRouter><AdminDashboard /></MemoryRouter>);
    const notice = await screen.findByRole('region', { name: 'EmuHub update' });
    expect(notice).toHaveTextContent('v1.0.0-beta.9 → v1.0.0-beta.10');
    fireEvent.click(within(notice).getByText('How to update'));
    expect(notice).toHaveTextContent('sh emuhub.sh update');
    expect(notice).toHaveTextContent('docker compose pull frontend management');
    expect(within(notice).queryByRole('button')).toBeNull();
    expect(fetchMock.mock.calls.every(([url, init]) => !requestPath(url).includes('/update-cores') && (!init?.method || init.method === 'GET'))).toBe(true);
  });

  it.each(['unknown','current','unversioned'])('does not advertise an update for %s', async status => {
    vi.stubGlobal('fetch', createFetch({ imageUpdate: { status } }));
    render(<MemoryRouter><AdminDashboard /></MemoryRouter>);
    await screen.findByRole('heading', {name:'Emulator operations'});
    expect(screen.queryByText('EmuHub update available')).toBeNull();
  });
  it('keeps native-only achievement systems out of the Web readiness card', async () => {
    vi.stubGlobal('fetch', createFetch({
      retroAchievements: {
        supportMatrix: {
          systems: [
            { systemId: 'colecovision', name: 'ColecoVision', qualification: 'qualifying', runtimeReady: false },
            { systemId: 'neogeoaes', name: 'Neo Geo AES', qualification: 'qualifying', runtimeReady: false },
            { systemId: 'supergrafx', name: 'SuperGrafx', qualification: 'qualifying', runtimeReady: false },
            { systemId: 'ps2', name: 'PlayStation 2', qualification: 'standalone_gap', runtimeReady: false },
            { systemId: 'gamecube', name: 'GameCube', qualification: 'standalone_gap', runtimeReady: false },
            { systemId: 'wii', name: 'Wii', qualification: 'standalone_gap', runtimeReady: false },
          ],
          webSummary: { supported: 44, ready: 41, pending: 3, nativeFuture: 3 },
        },
      },
    }));

    render(<MemoryRouter><AdminDashboard /></MemoryRouter>);

    expect(await screen.findByText('41 of 44 ready')).toBeInTheDocument();
    expect(screen.getByText('2 award-proven pilots · 1 unresolved')).toBeInTheDocument();
    expect(screen.queryByText('Future native achievements')).not.toBeInTheDocument();
    expect(screen.getByText('Neo Geo AES · SuperGrafx')).toBeInTheDocument();
    expect(screen.getByText('ColecoVision')).toBeInTheDocument();
  });

  it('shows one Neo Geo cartridge system while retaining Neo Geo CD', async () => {
    vi.stubGlobal('fetch', createFetch({
      systems: [
        { id: 'neogeo', name: 'Neo Geo MVS', gameCount: 140, hasConfig: true },
        { id: 'neogeoaes', name: 'Neo Geo AES', gameCount: 141, hasConfig: true },
        { id: 'neocd', name: 'Neo Geo CD', gameCount: 68, hasConfig: true },
      ],
    }));

    render(<MemoryRouter><AdminDashboard /></MemoryRouter>);

    const table = await screen.findByRole('table', { name: 'Detected systems readiness' });
    expect(within(table).getByText('Neo Geo')).toBeInTheDocument();
    expect(screen.getByTestId('platform-icon-neogeoaes')).toBeInTheDocument();
    expect(within(table).getByText('Neo Geo CD')).toBeInTheDocument();
    expect(within(table).queryByText('Neo Geo MVS')).not.toBeInTheDocument();
    await waitFor(() => expect(screen.getByTitle('Supported profiles · 2 systems with games')).toBeInTheDocument());
  });

  it('shows native coverage independently of Web core installation and marks unknown systems unavailable', async () => {
    vi.stubGlobal('fetch', createFetch({
      systems: [
        { id: 'snes', name: 'SNES', gameCount: 12, hasConfig: true },
        { id: 'custom', name: 'Custom', gameCount: 3, hasConfig: true },
      ],
      coreStatus: { snes: { core: 'snes9x', present: false, source: 'cdn' } },
    }));

    render(<MemoryRouter><AdminDashboard /></MemoryRouter>);

    const table = await screen.findByRole('table', { name: 'Detected systems readiness' });
    const snes = within(table).getByRole('row', { name: /snes/i });
    expect(within(snes).getAllByRole('cell')[2]).toHaveTextContent('Missing');
    expect(within(snes).getAllByRole('cell')[3]).toHaveTextContent('Available');
    const custom = within(table).getByRole('row', { name: /custom/i });
    expect(within(custom).getAllByRole('cell')[3]).toHaveTextContent('Unavailable');
  });

  it('labels the PS2 catalog as a native-client Beta without claiming a browser core', async () => {
    vi.stubGlobal('fetch', createFetch({
      systems: [{ id: 'ps2', name: 'PlayStation 2', gameCount: 70, hasConfig: true }],
      coreStatus: { ps2: { core: 'play', present: false, source: 'extra' } },
    }));

    render(<MemoryRouter><AdminDashboard /></MemoryRouter>);

    const table = await screen.findByRole('table', { name: 'Detected systems readiness' });
    expect(within(table).getByText('PlayStation 2')).toBeInTheDocument();
    expect(within(table).getByText('70')).toBeInTheDocument();
    expect(within(table).getAllByText('Beta').length).toBeGreaterThan(0);
    expect(within(table).getByText('Native only')).toBeInTheDocument();
    expect(within(table).queryByText('Available')).not.toBeInTheDocument();
    expect(within(table).getAllByText('Beta').length).toBeGreaterThan(0);
  });

  it('shows Wii as native-only on Web even when a Dolphin core is installed', async () => {
    vi.stubGlobal('fetch', createFetch({
      systems: [{ id: 'wii', name: 'Nintendo Wii', gameCount: 3, hasConfig: true }],
      coreStatus: { wii: { core: 'dolphin', present: true, source: 'extra' } },
    }));

    render(<MemoryRouter><AdminDashboard /></MemoryRouter>);

    const table = await screen.findByRole('table', { name: 'Detected systems readiness' });
    const row = within(table).getByText('Nintendo Wii').closest('[role="row"]')!;
    expect(within(row).getByText('Native only')).toBeInTheDocument();
    expect(within(row).getAllByText('Beta')).toHaveLength(2);
    expect(within(row).queryByText('Available')).not.toBeInTheDocument();
    expect(screen.getByText('Runtime mappings').parentElement).toHaveTextContent('1 / 1');
  });

  it('counts the qualified Xbox native-client lane as ready', async () => {
    vi.stubGlobal('fetch', createFetch({
      systems: [{ id: 'xbox', name: 'Xbox', gameCount: 948, hasConfig: true }],
      coreStatus: { xbox: { core: 'xemu', present: false, source: 'extra' } },
    }));

    render(<MemoryRouter><AdminDashboard /></MemoryRouter>);

    const table = await screen.findByRole('table', { name: 'Detected systems readiness' });
    expect(within(table).getByText('Xbox')).toBeInTheDocument();
    expect(within(table).getByText('Native only')).toBeInTheDocument();
    expect(within(table).getAllByText('Beta').length).toBeGreaterThan(0);
    await waitFor(() => expect(screen.getByText('Runtime mappings').parentElement).toHaveTextContent('1 / 1'));
  });

  it('shows Xbox 360 archives without counting them as playable or ready', async () => {
    vi.stubGlobal('fetch', createFetch({
      systems: [{ id: 'snes', name: 'SNES', gameCount: 12, hasConfig: true }],
      archiveOnlySystems: [{ id: 'xbox360', archiveCount: 47 }],
    }));

    render(<MemoryRouter><AdminDashboard /></MemoryRouter>);

    const table = await screen.findByRole('table', { name: 'Detected systems readiness' });
    expect(within(table).getByText('Xbox 360')).toBeInTheDocument();
    expect(within(table).getByText('Archive only')).toBeInTheDocument();
    expect(within(table).getByText('Needs ISO')).toBeInTheDocument();
    const archiveNotice = screen.getByRole('region', { name: 'Archive-only systems' });
    expect(within(archiveNotice).getByText(/47 archives, 0 ready games/)).toBeInTheDocument();
    await waitFor(() => expect(screen.getByTitle('Supported profiles · 1 system with games')).toBeInTheDocument());
    expect(screen.getByText('Runtime mappings').parentElement).toHaveTextContent('1 / 1');
  });

  it('shows Switch 2 NUP inventory with the same native-beta row styling without claiming playable games', async () => {
    vi.stubGlobal('fetch', createFetch({
      systems: [{ id: 'nes', name: 'NES', gameCount: 12, hasConfig: true }],
      archiveOnlySystems: [{ id: 'switch2', archiveCount: 3 }],
    }));

    render(<MemoryRouter><AdminDashboard /></MemoryRouter>);

    const table = await screen.findByRole('table', { name: 'Detected systems readiness' });
    const row = within(table).getByText('Nintendo Switch 2').closest('[role="row"]')!;
    expect(within(table).getAllByRole('row')[2]).toBe(row);
    expect(within(row).getAllByText('Beta')).toHaveLength(2);
    expect(within(row).getByText('3')).toHaveAttribute('title', '3 indexed files; native gameplay has not been verified');
    expect(within(row).getByText('Native only')).toBeInTheDocument();
    expect(within(row).getByText('Catalog only')).toBeInTheDocument();
    expect(within(row).getByRole('link', { name: 'Open settings' })).toHaveAttribute('href', '/configs?system=switch2');
    expect(within(row).queryByText('Not offered')).not.toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Archive-only systems' })).not.toBeInTheDocument();
    expect(screen.getByText('Runtime mappings').parentElement).toHaveTextContent('1 / 1');
  });

  it('shows one Switch 2 row when the bootstrap includes both a zero-game profile and NUP inventory', async () => {
    vi.stubGlobal('fetch', createFetch({
      systems: [
        { id: 'nes', name: 'NES', gameCount: 12, hasConfig: true },
        { id: 'switch2', name: 'Nintendo Switch 2', gameCount: 0, hasConfig: true },
      ],
      archiveOnlySystems: [{ id: 'switch2', archiveCount: 5 }],
    }));

    render(<MemoryRouter><AdminDashboard /></MemoryRouter>);

    const table = await screen.findByRole('table', { name: 'Detected systems readiness' });
    const rows = within(table).getAllByRole('row');
    expect(rows).toHaveLength(3);
    const switch2 = within(table).getByText('Nintendo Switch 2').closest('[role="row"]')!;
    expect(within(switch2).getByText('5')).toHaveAttribute('title', '5 indexed files; native gameplay has not been verified');
    expect(within(switch2).getByText('Native only')).toBeInTheDocument();
    expect(within(switch2).getByText('Ready')).toBeInTheDocument();
    expect(within(switch2).getByRole('link', { name: 'Open settings' })).toHaveAttribute('href', '/configs?system=switch2');
    expect(within(table).queryByText('Not offered')).not.toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Archive-only systems' })).not.toBeInTheDocument();
  });

  it('keeps Needs setup for a real Switch 2 profile missing configuration', async () => {
    vi.stubGlobal('fetch', createFetch({
      systems: [{ id: 'switch2', name: 'Nintendo Switch 2', gameCount: 0, hasConfig: false }],
      archiveOnlySystems: [{ id: 'switch2', archiveCount: 5 }],
    }));

    render(<MemoryRouter><AdminDashboard /></MemoryRouter>);
    const table = await screen.findByRole('table', { name: 'Detected systems readiness' });
    const row = within(table).getByText('Nintendo Switch 2').closest('[role="row"]')!;
    expect(within(row).getByText('Needs setup')).toBeInTheDocument();
    expect(within(row).queryByText('Catalog only')).not.toBeInTheDocument();
  });

  it('classifies the new beta systems as native-client lanes rather than missing web cores', async () => {
    const systems = [
      { id: '3ds', name: 'Nintendo 3DS', gameCount: 2, hasConfig: true },
      { id: 'wiiu', name: 'Nintendo Wii U', gameCount: 713, hasConfig: true },
      { id: 'vita', name: 'PlayStation Vita', gameCount: 14, hasConfig: true },
    ];
    vi.stubGlobal('fetch', createFetch({
      systems,
      coreStatus: Object.fromEntries(systems.map((system) => [system.id, {
        core: `${system.id}-native`, present: false, source: 'extra' as const,
      }])),
    }));

    render(<MemoryRouter><AdminDashboard /></MemoryRouter>);

    const table = await screen.findByRole('table', { name: 'Detected systems readiness' });
    expect(within(table).getAllByText('Native only')).toHaveLength(3);
    expect(within(table).getAllByText('Beta').length).toBeGreaterThanOrEqual(3);
    expect(within(table).queryByText('Unmapped')).not.toBeInTheDocument();
    await waitFor(() => expect(screen.getByText('Runtime mappings').parentElement).toHaveTextContent('3 / 3'));
  });

  it('keeps a passing configuration check ready even when catalog fallback metrics are stale', async () => {
    vi.stubGlobal('fetch', createFetch({
      systems: [{ id: 'snes', name: 'SNES', gameCount: 12, hasConfig: false }],
      activeJob: {
        id: 'job-passed',
        status: 'done',
        mode: 'verify',
        steps: [
          { step: 'Verify directories', status: 'ok', detail: 'Ready' },
          { step: 'Validate configurations', status: 'ok', detail: 'Passed' },
        ],
        events: [],
      },
    }));

    render(<MemoryRouter><AdminDashboard /></MemoryRouter>);

    expect(await screen.findByRole('heading', { name: 'Emulator operations' })).toBeInTheDocument();
    expect(screen.getByText('2 checks passed')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Check core updates' })).toBeInTheDocument();
  });

  it('renders every detected system at the compact density and keeps sanitized player data', async () => {
    const systems: TestSystem[] = ['snes', 'gamecube', 'nes', 'genesis', 'psx', 'n64', 'gba', 'arcade']
      .map((id, index) => ({ id, name: id, gameCount: index + 1, hasConfig: true }));
    vi.stubGlobal('fetch', createFetch({ systems }));

    const { container } = render(<MemoryRouter><AdminDashboard /></MemoryRouter>);

    expect(await screen.findByText('EmuHub overview')).toBeInTheDocument();
    const table = await screen.findByRole('table', { name: 'Detected systems readiness' });
    await waitFor(() => expect(within(table).getAllByRole('row')).toHaveLength(9));
    const rows = within(table).getAllByRole('row');
    expect(rows[0]).toHaveClass('h-8');
    rows.slice(1).forEach((row) => expect(row).toHaveClass('h-9'));
    systems.forEach((system) => expect(screen.getByTestId(`platform-icon-${system.id}`)).toHaveClass('size-4'));
    expect(screen.queryByRole('link', { name: 'View all systems' })).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Detected systems' }).parentElement?.parentElement).toHaveClass('h-[52px]');
    expect(table.parentElement).not.toHaveClass('max-h-52');
    expect(within(table).getByText('arcade')).toBeInTheDocument();

    const setup = container.querySelector('[data-dashboard-section="setup-summary"]');
    const detectedSystems = container.querySelector('[data-dashboard-section="detected-systems"]');
    expect(setup?.compareDocumentPosition(detectedSystems as Node) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getByText('Saved')).toBeInTheDocument();
    expect(screen.getByText('Players')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Attention summary' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /systems without a web core/ })).toHaveAttribute('href', '/settings?tab=cores');
    expect(screen.getByText('Service setup')).toBeInTheDocument();
    expect(within(screen.getByRole('region', { name: 'RetroAchievements' })).getByText('Web achievement systems')).toBeInTheDocument();
    expect(screen.queryByText('Runtime proof')).not.toBeInTheDocument();
    expect(screen.queryByText('Compatibility overview')).not.toBeInTheDocument();
    expect(screen.queryByText(/Achievement play is ready for/i)).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Manage RetroAchievements' })).toHaveAttribute('href', '/settings?tab=achievements');
    expect(screen.queryByText(/unlock count/i)).not.toBeInTheDocument();
    expect(screen.getByText('100%')).toBeInTheDocument();
    expect(screen.getByTitle('Media coverage · 144 present · 0 missing')).toBeInTheDocument();

    const playerTrigger = screen.getByRole('button', { name: 'Choose player' });
    expect(playerTrigger).toHaveTextContent('All players');
    fireEvent.pointerDown(playerTrigger, { button: 0, ctrlKey: false, pointerType: 'mouse' });
    expect(await screen.findByText('Alex Morgan')).toBeInTheDocument();
  });

  it('reports total media coverage as present versus missing game assets', async () => {
    vi.stubGlobal('fetch', createFetch({
      systems: [{ id: 'snes', name: 'SNES', gameCount: 2, hasConfig: true }],
      mediaFiles: { snes: { logos: 2, backgrounds: 1, corners: 0, videos: 1 } },
    }));

    render(<MemoryRouter><AdminDashboard /></MemoryRouter>);

    expect(await screen.findByText('50%')).toBeInTheDocument();
    const mediaCoverageLabel = screen.getByTitle('Media coverage · 4 present · 4 missing');
    expect(mediaCoverageLabel).toHaveTextContent('Media coverage');
    expect(mediaCoverageLabel).toHaveClass('truncate');
    expect(screen.queryByText('Systems with media')).not.toBeInTheDocument();
  });

  it('renders media coverage without waiting for the Settings status lane', async () => {
    let resolveSettings: ((response: Response) => void) | null = null;
    const baseFetch = createFetch({
      systems: [{ id: 'snes', name: 'SNES', gameCount: 2, hasConfig: true }],
      mediaFiles: { snes: { logos: 2, backgrounds: 2, corners: 2, videos: 2 } },
    });
    const fetchMock = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      if (requestPath(input) === '/api/admin/settings') {
        return new Promise<Response>((resolve) => { resolveSettings = resolve; });
      }
      return baseFetch(input, init);
    });
    vi.stubGlobal('fetch', fetchMock);

    render(<MemoryRouter><AdminDashboard /></MemoryRouter>);

    expect(await screen.findByTitle('Media coverage · 8 present · 0 missing')).toBeInTheDocument();
    expect(resolveSettings).not.toBeNull();
  });

  it('renders systems and RetroAchievements without starting an update probe during mount', async () => {
    let resolveUpdateCheck: (() => void) | null = null;
    const baseFetch = createFetch();
    const fetchMock = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      if (requestPath(input) === '/api/admin/extra-cores/check-updates') {
        return new Promise<Response>((resolve) => {
          resolveUpdateCheck = () => resolve(jsonResponse({ success: true, updates: {} }));
        });
      }
      return baseFetch(input, init);
    });
    vi.stubGlobal('fetch', fetchMock);

    render(<MemoryRouter><AdminDashboard /></MemoryRouter>);

    const table = await screen.findByRole('table', { name: 'Detected systems readiness' });
    await waitFor(() => expect(within(table).getAllByRole('row')).toHaveLength(defaultSystems.length + 1));
    expect(await screen.findByText('Saved')).toBeInTheDocument();
    expect(screen.getByText('Players')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Check core updates' })).toBeInTheDocument();
    expect(fetchMock.mock.calls.some(([input]) => requestPath(input) === '/api/admin/extra-cores/check-updates')).toBe(false);

    fireEvent.click(screen.getByRole('button', { name: 'Check core updates' }));
    expect(screen.getByRole('button', { name: 'Checking core updates…' })).toBeInTheDocument();
    resolveUpdateCheck?.();
    expect(await screen.findByText('Up to date')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Check core updates' })).toBeInTheDocument();
  });

  it('derives Web readiness from legacy per-system status without counting standalone clients', async () => {
    vi.stubGlobal('fetch', createFetch({
      retroAchievements: {
        supportMatrix: {
          schema: 2,
          reviewedAt: '2026-08-28',
          officialSources: [],
          summary: { providerSupported: 5, artifactReady: 2, ready: 2, qualifying: 1, replacementRequired: 0, standaloneGap: 2 },
          systems: [
            { systemId: 'psx', name: 'PlayStation', qualification: 'qualified', artifactReady: true, runtimeReady: true },
            { systemId: 'segaSaturn', name: 'Saturn', qualification: 'qualified', artifactReady: true, runtimeReady: true },
            { systemId: 'colecovision', name: 'ColecoVision', qualification: 'qualifying', artifactReady: false, runtimeReady: false },
            { systemId: 'gamecube', name: 'GameCube', qualification: 'standalone_gap', artifactReady: false, runtimeReady: false },
            { systemId: 'wii', name: 'Wii', qualification: 'standalone_gap', artifactReady: false, runtimeReady: false },
          ],
          providerUnsupported: [],
          notInEmuHub: [],
        },
      },
    }));

    render(<MemoryRouter><AdminDashboard /></MemoryRouter>);

    const card = within(screen.getByRole('region', { name: 'RetroAchievements' }));
    expect(await card.findByText('2 of 3 ready')).toBeInTheDocument();
    fireEvent.click(card.getByText('0 award-proven pilots · 1 unresolved'));
    expect(card.getByText('ColecoVision')).toBeVisible();
    expect(card.getByText('Provider award not verified')).toBeVisible();
    expect(card.queryByText(/GameCube|Wii|Standalone Dolphin/)).not.toBeInTheDocument();
  });

  it('shows every available core update instead of truncating the list', async () => {
    const updateIds = ['ardens', 'bluemsx', 'dolphin', 'ecwolf', 'flycast', 'gearboy', 'mame2000', 'scummvm'];
    vi.stubGlobal('fetch', createFetch({
      updateResponses: [{ body: {
        success: true,
        cdn: { channel: 'stable', updateAvailable: true, availableVersion: '4.3.1', newCoreFamilies: ['new_alpha', 'new_beta'] },
        updates: Object.fromEntries(updateIds.map((coreId) => [coreId, { updateAvailable: true }])),
        summary: { updatesAvailable: 9, cdnUpdateAvailable: true, extraUpdatesAvailable: 8, checkFailed: 0 },
      } }],
    }));

    render(<MemoryRouter><AdminDashboard /></MemoryRouter>);
    fireEvent.click(await screen.findByRole('button', { name: 'Check core updates' }));
    fireEvent.click(screen.getByRole('button', { name: 'Details' }));

    expect(await screen.findByText(/Extra core updates \(8\)/)).toBeInTheDocument();
    updateIds.forEach((coreId) => expect(screen.getByText(/Extra core updates \(8\)/)).toHaveTextContent(coreId));
    expect(screen.getByText(/New CDN families \(2\)/)).toBeInTheDocument();
    expect(screen.getByText(/new_alpha · new_beta/)).toBeInTheDocument();
    expect(screen.queryByText(/\+\d+ more/)).not.toBeInTheDocument();
  });

  it('renders a compact completed core-update summary with explicit fallback-covered warnings', async () => {
    vi.stubGlobal('fetch', createFetch({
      activeJob: {
        id: 'job-update-warning',
        status: 'warning',
        mode: 'update-cores',
        steps: [
          { step: 'Refresh CDN cores', status: 'warn', detail: 'stable v4.2.3 — 183 refreshed, 0 current, 0 required families failed, 5 optional variants unavailable; RetroArch assets current' },
          { step: 'Refresh extra cores', status: 'ok', detail: '42 current, 10 refreshed, 0 checks failed, 0 not attempted, 0 refreshes failed' },
          { step: 'Update Cores summary', status: 'info', detail: 'CDN core variants refreshed: 183 • required CDN families failed: 0 • optional CDN variants unavailable: 5 • extra refreshed: 10 • extra refreshes failed: 0' },
        ],
        events: [{
          seq: 1,
          ts: 1,
          kind: 'step',
          message: '[warn] Refresh CDN cores — optional variants unavailable',
          issues: [{
            severity: 'warning',
            label: 'Optional CDN variants unavailable',
            detail: 'Another usable variant remains installed.',
            affected: ['ppsspp-wasm.data', 'ppsspp-legacy-wasm.data', 'ppsspp-thread-legacy-wasm.data', 'dosbox_pure-wasm.data', 'dosbox_pure-legacy-wasm.data'],
          }],
        }],
      },
    }));

    render(<MemoryRouter><AdminDashboard /></MemoryRouter>);
    fireEvent.click(await screen.findByRole('button', { name: 'Details' }));

    expect(screen.queryByLabelText('Operation stages')).not.toBeInTheDocument();
    expect(screen.getByLabelText('Attention needed')).toHaveTextContent('Affected: ppsspp-wasm.data, ppsspp-legacy-wasm.data, ppsspp-thread-legacy-wasm.data, dosbox_pure-wasm.data, dosbox_pure-legacy-wasm.data');
    expect(screen.getByRole('log', { name: 'Operation activity' })).toHaveClass('max-h-52');
  });

  it('treats a partial HTTP 200 update check as retryable and rechecks without updating cores', async () => {
    const fetchMock = createFetch({
      updateResponses: [
        { body: { success: false, partial: true, updates: { dolphin: { updateAvailable: true } }, summary: { checkFailed: 1 } } },
        { body: { success: true, updates: {} } },
      ],
    });
    vi.stubGlobal('fetch', fetchMock);
    render(<MemoryRouter><AdminDashboard /></MemoryRouter>);

    fireEvent.click(await screen.findByRole('button', { name: 'Check core updates' }));
    expect(await screen.findByRole('button', { name: 'Retry core check' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Retry core check' }));
    expect(await screen.findByText('Up to date')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Check core updates' }));
    await waitFor(() => expect(fetchMock.mock.calls.filter(([input]) => (
      requestPath(input) === '/api/admin/extra-cores/check-updates'
    ))).toHaveLength(3));

    const updateChecks = fetchMock.mock.calls.filter(([input]) => requestPath(input) === '/api/admin/extra-cores/check-updates');
    const updateMutations = fetchMock.mock.calls.filter(([input]) => requestPath(input) === '/api/admin/update-cores');
    expect(updateChecks).toHaveLength(3);
    expect(updateMutations).toHaveLength(0);
  });

  it('uses the contextual available-updates action to start the existing core refresh', async () => {
    const fetchMock = createFetch({
      updateResponses: [{ body: {
        success: true,
        cdn: { channel: 'stable', updateAvailable: true, availableVersion: '4.3.1', newCoreFamilies: ['new_core'] },
        updates: { dolphin: { updateAvailable: true }, pcsx2: { updateAvailable: true } },
        summary: { updatesAvailable: 3, cdnUpdateAvailable: true, extraUpdatesAvailable: 2, checkFailed: 0 },
      } }],
    });
    vi.stubGlobal('fetch', fetchMock);
    render(<MemoryRouter><AdminDashboard /></MemoryRouter>);

    fireEvent.click(await screen.findByRole('button', { name: 'Check core updates' }));
    const updateButton = await screen.findByRole('button', { name: 'Install core updates' });
    fireEvent.click(updateButton);
    await waitFor(() => expect(fetchMock.mock.calls.some(([input, init]) => (
      requestPath(input) === '/api/admin/update-cores' && init?.method === 'POST'
    ))).toBe(true));
    const request = fetchMock.mock.calls.find(([url]) => requestPath(url) === '/api/admin/update-cores');
    expect(JSON.parse(String(request?.[1]?.body))).toEqual({
      coreChannel: 'stable', coreIds: ['dolphin', 'pcsx2'], includeRuntime: true,
    });
  });

  it('requests only the available extra without a runtime refresh', async () => {
    const fetchMock = createFetch({
      updateResponses: [{ body: {
        success: true,
        cdn: { channel: 'stable', updateAvailable: false },
        updates: { fceumm: { updateAvailable: true }, pcsx2: { updateAvailable: false } },
        summary: { updatesAvailable: 1, cdnUpdateAvailable: false, extraUpdatesAvailable: 1, checkFailed: 0 },
      } }],
    });
    vi.stubGlobal('fetch', fetchMock);
    render(<MemoryRouter><AdminDashboard /></MemoryRouter>);
    fireEvent.click(await screen.findByRole('button', { name: 'Check core updates' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Install core updates' }));
    const request = fetchMock.mock.calls.find(([url]) => requestPath(url) === '/api/admin/update-cores');
    expect(JSON.parse(String(request?.[1]?.body))).toEqual({
      coreChannel: 'stable', coreIds: ['fceumm'], includeRuntime: false,
    });
  });

  it('shows warning steps and structured issues in Attention needed without opening raw activity', async () => {
    vi.stubGlobal('fetch', createFetch({
      activeJob: {
        id: 'job-warning',
        status: 'done',
        mode: 'verify',
        steps: [
          { step: 'Verify directories', status: 'ok' },
          { step: 'Check BIOS files', status: 'warn', detail: 'One required firmware file is missing' },
        ],
        events: [{
          seq: 1,
          ts: 1,
          kind: 'issue',
          message: 'Firmware validation warning',
          issues: { severity: 'warning', label: 'Missing required BIOS', detail: 'Add the expected firmware file', affected: ['PlayStation'] },
        }],
      },
    }));
    render(<MemoryRouter><AdminDashboard /></MemoryRouter>);

    const detailsButton = await screen.findByRole('button', { name: 'Details' });
    fireEvent.click(detailsButton);
    expect(await screen.findByLabelText('Attention needed')).toHaveTextContent('Missing required BIOS');
    expect(screen.getByLabelText('Attention needed')).toHaveTextContent('Affected: PlayStation');
    expect(screen.getByRole('log', { name: 'Operation activity' })).toHaveTextContent('Firmware validation warning');
  });

  it('dedupes transient transfers and shows exact known-byte progress without a fake completed phase', async () => {
    vi.stubGlobal('fetch', createFetch({
      activeJob: {
        id: 'job-transfer',
        status: 'running',
        mode: 'update-cores',
        steps: [],
        events: [
          { seq: 1, ts: 1, kind: 'progress', message: 'Downloading Dolphin', transient: true, transfer: { id: 'dolphin', label: 'Dolphin bundle', state: 'downloading', receivedBytes: 10, totalBytes: 100 } },
          { seq: 2, ts: 2, kind: 'progress', message: 'Downloading Dolphin', transient: true, transfer: { id: 'dolphin', label: 'Dolphin bundle', state: 'downloading', receivedBytes: 40, totalBytes: 100 } },
        ],
      },
    }));
    render(<MemoryRouter><AdminDashboard /></MemoryRouter>);

    const progress = await screen.findByRole('progressbar', { name: 'Operation progress' });
    expect(progress).toHaveAttribute('aria-valuenow', '0');
    expect(screen.getByText(/40 B \/ 100 B/)).toBeInTheDocument();
    expect(screen.getAllByRole('progressbar')).toHaveLength(1);
    expect(screen.queryByText('2 entries')).not.toBeInTheDocument();
  });
});
