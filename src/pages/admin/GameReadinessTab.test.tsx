// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import GameReadinessTab from './GameReadinessTab';

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

function response(data: unknown) { return { ok: true, json: async () => data }; }

function mockReadinessApi(preflight: unknown = { success: true, games: [{ gameKey: 'switch', status: 'NAS_NAMES_PRESENT' }] }, threeDSState = 'ready', switch2Packages: unknown[] | null = null, cachedPreflight: unknown = { success: true, cached: false }) {
  const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
    if (url.endsWith('/api/admin/switch-preflight?cached=1')) return response(cachedPreflight);
    if (url.includes('/api/admin/switch-preflight?refresh=1&stream=1')) return {
      ok: true, body: new ReadableStream({ start(controller) {
        controller.enqueue(new TextEncoder().encode(`event: progress\ndata: ${JSON.stringify({ inspectedRows: 1, catalogRows: 1, gameTitle: 'Switch game' })}\n\nevent: result\ndata: ${JSON.stringify(preflight)}\n\n`));
        controller.close();
      } }),
    };
    if (url.endsWith('/api/admin/3ds-decryption') && init?.method === 'POST') return response({ success: true });
    if (url.endsWith('/api/admin/scan-scummvm') && init?.method === 'POST') return { ok: true, body: new ReadableStream({ start(controller) { controller.enqueue(new TextEncoder().encode('data: {"type":"done"}\n\n')); controller.close(); } }) };
    if (url.endsWith('/api/config/scummvm')) return response({ items: { scumm: { title: 'Scumm game', source_file: 'Scumm.zip' } } });
    if (url.endsWith('/api/config/3ds')) return response({ items: { three: { title: '3DS game', source_file: 'Three.3ds' } } });
    if (url.endsWith('/api/config/switch')) return response({ items: { switch: { title: 'Switch game', source_file: 'Switch.nsp' } } });
    if (url.endsWith('/api/admin/3ds-decryption')) return response({ success: true, games: [{ gameKey: 'three', state: threeDSState }], job: { status: 'completed', completed: 1, total: 1 } });
    if (url.endsWith('/api/admin/scan-results')) return response({
      success: true,
      results: [{ systemId: 'switch2', romCount: 0, archiveCount: switch2Packages?.length ?? 3, ...(switch2Packages ? { packages: switch2Packages } : {}) }],
      scummvmPrepared: { compatibility: { Scumm: { status: 'compatible' } } },
    });
    throw new Error(`Unexpected request: ${url}`);
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

it('opens the compact system matrix without automatic Switch preflight', async () => {
  const fetchMock = mockReadinessApi();
  render(<GameReadinessTab />);
  expect(await screen.findByText('Scumm.zip')).toBeInTheDocument();
  expect(screen.getByText('Three.3ds')).toBeInTheDocument();
  expect(screen.getByText('Switch.nsp')).toBeInTheDocument();
  expect(screen.getByText('3 indexed games · 3 NUP packages')).toBeInTheDocument();
  const headers = within(screen.getByRole('table')).getAllByRole('columnheader').map(node => node.textContent);
  expect(headers).toEqual(['#', 'System / game', 'Source file', 'Source / preparation']);
  expect(screen.getByText('Visible rows')).toBeInTheDocument();
  expect(screen.getAllByText('Not ready').length).toBeGreaterThan(0);
  expect(screen.getByRole('button', { name: 'All systems' })).toHaveAttribute('aria-pressed', 'true');
  expect(screen.getByRole('region', { name: 'Game readiness list' })).toBeInTheDocument();
  expect(screen.getByRole('complementary', { name: 'Readiness overview' })).toHaveTextContent('ScummVM');
  expect(screen.getByRole('complementary', { name: 'Readiness overview' })).toHaveTextContent('Switch 2');
  expect(screen.getByRole('complementary', { name: 'Readiness overview' })).not.toHaveTextContent('3 review');
  expect(screen.queryByRole('button', { name: /Show more/i })).not.toBeInTheDocument();
  expect(fetchMock.mock.calls.filter(([url]) => String(url).includes('/api/admin/switch-preflight')).map(([url]) => String(url))).toEqual(['/api/admin/switch-preflight?cached=1']);
  expect(fetchMock.mock.calls.filter(([url]) => String(url).includes('/api/admin/scan-results'))).toHaveLength(1);
});

it('shows each ready system in the summary before a slower system finishes', async () => {
  let finishThreeDS!: (value: unknown) => void;
  const threeDS = new Promise(resolve => { finishThreeDS = resolve; });
  vi.stubGlobal('fetch', vi.fn(async (url: string) => {
    if (url.endsWith('/api/config/scummvm')) return response({ items: { scumm: { title: 'Scumm game', source_file: 'Scumm.zip' } } });
    if (url.endsWith('/api/config/3ds')) return threeDS;
    if (url.endsWith('/api/config/switch')) return response({ items: {} });
    if (url.endsWith('/api/admin/3ds-decryption')) return response({ success: true, games: [] });
    if (url.endsWith('/api/admin/scan-results')) return response({ success: true, results: [{ systemId: 'switch2', archiveCount: 2 }], scummvmPrepared: { compatibility: { Scumm: { status: 'compatible' } } } });
    throw new Error(`Unexpected request: ${url}`);
  }));
  render(<GameReadinessTab />);
  const overview = screen.getByRole('complementary', { name: 'Readiness overview' });
  expect(await screen.findByText('Scumm.zip')).toBeInTheDocument();
  expect(within(overview).getByText('1 audit compatible')).toBeInTheDocument();
  expect(within(overview).getAllByText('Checking status…').length).toBeGreaterThan(0);
  finishThreeDS(response({ items: { three: { title: '3DS game', source_file: 'Three.3ds' } } }));
  expect(await screen.findByText('2 indexed games · 2 NUP packages')).toBeInTheDocument();
});

it('shows the live-style three-NUP count without inventing package names', async () => {
  mockReadinessApi();
  render(<GameReadinessTab />);
  await screen.findByText('3 indexed games · 3 NUP packages');
  fireEvent.click(screen.getByRole('button', { name: 'Switch 2' }));
  expect(await screen.findByText('3 NUP packages')).toBeInTheDocument();
  expect(screen.getByText(/Per-game source names are not available/)).toBeInTheDocument();
  expect(screen.getByText(/Package names await a per-file scanner response/)).toBeInTheDocument();
});

it('shows a root Switch 2 NUP as needing no server conversion while keeping native play separate', async () => {
  const fetchMock = mockReadinessApi(undefined, 'ready', [{ sourceFile: 'Test [010015100B514000].nup', title: 'Test', titleId: '010015100B514000', sourceValidation: { state: 'valid' }, preparation: 'nup-only', launch: 'not-launchable' }]);
  render(<GameReadinessTab />);
  await screen.findByText('3 indexed games · 1 NUP packages');
  fireEvent.click(screen.getByRole('button', { name: 'Switch 2' }));
  expect(within(screen.getByRole('row', { name: /Test \[010015100B514000\]\.nup/ })).getByText('Ready')).toBeInTheDocument();
  expect(screen.getByText('1 NUP packages')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Scan / Prepare' }));
  expect(fetchMock.mock.calls.filter(([url]) => String(url).endsWith('/api/admin/scan-results'))).toHaveLength(2);
});

it('starts Switch preflight only after an explicit click', async () => {
  const fetchMock = mockReadinessApi();
  render(<GameReadinessTab />);
  await screen.findByText('3 indexed games · 3 NUP packages');
  fireEvent.click(screen.getByRole('button', { name: 'Switch' }));
  await screen.findByText('Source unchecked', { selector: 'span' });
  expect(fetchMock.mock.calls.some(([url]) => String(url).includes('/api/admin/switch-preflight?cached=1'))).toBe(true);
  expect(fetchMock.mock.calls.some(([url]) => String(url).includes('/api/admin/switch-preflight?refresh=1'))).toBe(false);
  fireEvent.click(screen.getByRole('button', { name: 'Scan / Prepare' }));
  expect(await screen.findByText('Source check passed')).toBeInTheDocument();
  expect(screen.queryByText('Gameplay untested')).not.toBeInTheDocument();
  expect(screen.getByRole('complementary', { name: 'Readiness overview' })).toHaveTextContent('1 sources ready');
  expect(fetchMock.mock.calls.some(([url]) => String(url).includes('refresh=1&stream=1'))).toBe(true);
});

it('restores a saved Switch preflight after reload without starting a new scan', async () => {
  const fetchMock = mockReadinessApi(undefined, 'ready', null,
    { success: true, cached: true, games: [{ gameKey: 'switch', status: 'NAS_NAMES_PRESENT' }] });
  render(<GameReadinessTab />);
  await screen.findByText('3 indexed games · 3 NUP packages');
  fireEvent.click(screen.getByRole('button', { name: 'Switch' }));
  expect(within(screen.getByRole('row', { name: /Switch\.nsp/ })).getByText('Ready')).toBeInTheDocument();
  expect(fetchMock.mock.calls.some(([url]) => String(url).includes('refresh=1'))).toBe(false);
});

it('does not label Switch rows as preflight passed when keys are unavailable', async () => {
  mockReadinessApi({ success: true, keyReady: false, games: [] });
  render(<GameReadinessTab />);
  await screen.findByText('3 indexed games · 3 NUP packages');
  fireEvent.click(screen.getByRole('button', { name: 'Switch' }));
  await screen.findByText('Source unchecked', { selector: 'span' });
  fireEvent.click(screen.getByRole('button', { name: 'Scan / Prepare' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('Switch keys are unavailable');
  expect(screen.queryByText('Source check passed')).not.toBeInTheDocument();
});

it('shows the next step beside a Switch game with missing keys', async () => {
  mockReadinessApi({ success: true, games: [{ gameKey: 'switch', status: 'MISSING_TITLE_KEYS' }] });
  render(<GameReadinessTab />);
  await screen.findByText('3 indexed games · 3 NUP packages');
  fireEvent.click(screen.getByRole('button', { name: 'Switch' }));
  fireEvent.click(screen.getByRole('button', { name: 'Scan / Prepare' }));
  expect(await screen.findByText('Import matching title.keys in BIOS Manager, then recheck this game.')).toBeInTheDocument();
  expect(screen.getByText('Needs action')).toBeInTheDocument();
  expect(screen.getAllByText('Not ready').length).toBeGreaterThan(0);
  expect(screen.queryByText('MISSING_TITLE_KEYS')).not.toBeInTheDocument();
});

it('keeps the 3DS scan available with no prep candidates and rechecks status without preparing', async () => {
  const fetchMock = mockReadinessApi(undefined, 'unsupported');
  render(<GameReadinessTab />);
  await screen.findByText('3 indexed games · 3 NUP packages');
  fireEvent.click(screen.getByRole('button', { name: '3DS' }));
  const scan = screen.getByRole('button', { name: 'Scan / Prepare' });
  expect(scan).toBeEnabled();
  fetchMock.mockClear();
  fireEvent.click(scan);
  const row = await screen.findByRole('row', { name: /Three\.3ds/ });
  expect(within(row).getByText('Not ready')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Scan / Prepare' })).toBeEnabled();
  expect(fetchMock.mock.calls.filter(([url]) => url.endsWith('/api/admin/3ds-decryption')).length).toBeGreaterThanOrEqual(1);
  expect(fetchMock.mock.calls.every(([, init]) => !init?.method || init.method === 'GET')).toBe(true);
});

it('starts eligible 3DS preparation from the single scan action', async () => {
  const fetchMock = mockReadinessApi(undefined, 'encrypted');
  render(<GameReadinessTab />);
  await screen.findByText('3 indexed games · 3 NUP packages');
  fireEvent.click(screen.getByRole('button', { name: '3DS' }));
  fireEvent.click(screen.getByRole('button', { name: 'Scan / Prepare' }));
  await waitFor(() => expect(fetchMock.mock.calls.some(([url, init]) => String(url).endsWith('/api/admin/3ds-decryption') && init?.method === 'POST' && JSON.parse(String(init.body)).gameKeys[0] === 'three')).toBe(true));
  expect(screen.queryByText('Preparation tools')).not.toBeInTheDocument();
});

it('does not expose the obsolete Switch report action', async () => {
  const fetchMock = mockReadinessApi();
  render(<GameReadinessTab />);
  await screen.findByText('3 indexed games · 3 NUP packages');
  fireEvent.click(screen.getByRole('button', { name: 'Switch' }));
  await screen.findByText('Source unchecked', { selector: 'span' });
  fireEvent.click(screen.getByRole('button', { name: 'Scan / Prepare' }));
  expect(await screen.findByText('Source check passed')).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: /Save report/ })).not.toBeInTheDocument();
  expect(fetchMock.mock.calls.some(([url, init]) => String(url).includes('/switch-preflight/selected') && init?.method === 'POST')).toBe(false);
});

it('runs ScummVM audit from the matrix toolbar without opening another panel', async () => {
  const fetchMock = mockReadinessApi();
  render(<GameReadinessTab />);
  await screen.findByText('3 indexed games · 3 NUP packages');
  fireEvent.click(screen.getByRole('button', { name: 'ScummVM', exact: true }));
  fireEvent.click(await screen.findByRole('button', { name: 'Scan / Prepare' }));
  expect(fetchMock.mock.calls.some(([url, init]) => String(url).endsWith('/api/admin/scan-scummvm') && init?.method === 'POST')).toBe(true);
  expect(screen.queryByText('Open ScummVM tools')).not.toBeInTheDocument();
});
