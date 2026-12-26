// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import RomScanner from './RomScanner';
import { readFileSync } from 'node:fs';
import { parse } from 'postcss';

vi.mock('@/hooks/use-toast', () => ({ useToast: () => ({ toast: vi.fn() }) }));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it('shows saved results before slower scanner status finishes', async () => {
  let finishBootstrap!: (value: unknown) => void;
  const bootstrap = new Promise(resolve => { finishBootstrap = resolve; });
  const fetchMock = vi.fn((url: string) => {
    if (url.endsWith('/api/admin/scan-results')) {
      return Promise.resolve({
        ok: true,
        json: async () => ({ success: true, timestamp: '2026-10-19T00:00:00.000Z', results: [
          { systemId: 'snes', systemName: 'Super Nintendo', romCount: 12, configGenerated: true, errors: [] },
        ] }),
      });
    }
    return bootstrap;
  });
  vi.stubGlobal('fetch', fetchMock);
  render(<RomScanner />);
  expect(screen.getByText('Loading saved scan results…')).toBeInTheDocument();
  const summary = screen.getByRole('complementary', { name: 'Scanner overview' });
  expect(within(summary).getAllByText('Loading saved scan…')).toHaveLength(4);
  expect(await screen.findByText('Last scan: 1 system(s), 12 ROMs')).toBeInTheDocument();
  expect(within(summary).getByText('1')).toBeInTheDocument();
  expect(screen.getByRole('region', { name: 'System scan results' })).toHaveTextContent('SNES');
  expect(fetchMock.mock.calls.map(([url]) => String(url)).filter(url => /scan-results|scanner-bootstrap/.test(url))).toEqual([
    expect.stringContaining('/api/admin/scan-results'),
    expect.stringContaining('/api/admin/scanner-bootstrap'),
  ]);
  finishBootstrap({ ok: true, json: async () => ({ coreStatus: {}, bios: {} }) });
});

it('does not inspect Switch images until its readiness action is selected', async () => {
  const refreshPath = '/api/admin/switch-preflight?refresh=1&stream=1';
  const cachedPath = '/api/admin/switch-preflight?cached=1';
  const fetchMock = vi.fn(async (url: string) => {
    if (url === cachedPath) return { ok: true, json: async () => ({ success: true, cached: false }) };
    if (url === refreshPath) return {
      ok: true,
      body: new ReadableStream({ start(controller) {
        controller.enqueue(new TextEncoder().encode('event: result\ndata: {"success":true,"keyReady":true,"games":[]}\n\n'));
        controller.close();
      } }),
    };
    return { ok: true, json: async () => ({ success: true, scan: { success: true, results: [] }, results: [], coreStatus: {}, bios: {} }) };
  });
  const preflightRequests = () => fetchMock.mock.calls.map(([url]) => url).filter(url => url.includes('/api/admin/switch-preflight'));
  vi.stubGlobal('fetch', fetchMock);
  render(<RomScanner />);
  await screen.findByText('No scan results yet. Scan all systems or choose a system above.');
  expect(preflightRequests()).toEqual([]);
  const readiness = screen.getByRole('tab', { name: 'Game readiness' });
  readiness.focus();
  fireEvent.keyDown(readiness, { key: 'Enter' });
  fireEvent.click(await screen.findByRole('button', { name: 'Switch', exact: true }));
  const scan = await screen.findByRole('button', { name: 'Scan / Prepare' });
  await waitFor(() => expect(scan).toBeEnabled());
  expect(preflightRequests()).toEqual([cachedPath]);
  fireEvent.click(scan);
  await waitFor(() => expect(screen.getByRole('button', { name: 'Scan / Prepare' })).toBeEnabled());
  expect(preflightRequests()).toEqual([cachedPath, refreshPath]);
});

it('keeps prior rows visible while a full re-scan is starting', async () => {
  vi.stubGlobal('fetch', vi.fn((url: string, options?: RequestInit) => {
    if (url.endsWith('/api/admin/scan-roms') && options?.method === 'POST') {
      return new Promise(() => {});
    }
    if (url.endsWith('/api/admin/switch-ps5-preflight')) {
      return Promise.resolve({ ok: true, json: async () => ({ games: [] }) });
    }
    return Promise.resolve({
      ok: true,
      json: async () => ({
        success: true,
        scan: { success: true, timestamp: '2026-10-19T00:00:00.000Z', results: [
          { systemId: 'snes', systemName: 'SNES', romCount: 12, configGenerated: true, errors: [] },
        ] },
        timestamp: '2026-10-19T00:00:00.000Z',
        results: [{ systemId: 'snes', systemName: 'SNES', romCount: 12, configGenerated: true, errors: [] }],
        coreStatus: {}, bios: {},
      }),
    });
  }));
  render(<RomScanner />);
  const results = screen.getByRole('region', { name: 'System scan results' });
  expect(await within(results).findByText('SNES')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Re-Scan All Systems' }));
  expect(within(results).getByText('SNES')).toBeInTheDocument();
  expect(within(results).getByText(/showing previous results until each system finishes/i)).toBeInTheDocument();
});

it('renders saved scan results including native-only PS2, PS3, and Xbox without a page crash', async () => {
  vi.stubGlobal('fetch', vi.fn(async () => ({
    ok: true,
    json: async () => ({
      scan: {
        success: true,
        results: ['snes', 'ps2', 'ps3', 'xbox'].map(systemId => ({
          systemId, systemName: systemId, romCount: 12, configGenerated: true, errors: [],
        })),
      },
      coreStatus: { snes: { present: true }, ps2: { present: false }, ps3: { present: false }, xbox: { present: false } },
      bios: {},
    }),
  })));
  render(<RomScanner />);
  expect(await screen.findByText('Last scan: 4 system(s), 48 ROMs')).toBeInTheDocument();
  const table = screen.getByRole('table');
  expect(within(table).getAllByText('Native client Beta')).toHaveLength(3);
  expect(within(table).getByText('OK')).toBeInTheDocument();
  expect(within(table).getAllByRole('button', { name: /re-scan/i })).toHaveLength(4);
  expect(within(table).getAllByRole('columnheader')).toHaveLength(8);
  expect(table.querySelector('thead')?.className).not.toMatch(/\b(sticky|fixed)\b/);
  expect(screen.getByRole('region', { name: 'System scan results' })).toHaveAttribute('tabindex', '0');
});

it('keeps the results table beside the scan summary before and after a zero-result scan', async () => {
  vi.stubGlobal('fetch', vi.fn(async () => ({
    ok: true,
    json: async () => ({
      scan: { success: true, timestamp: '2026-10-19T00:00:00.000Z', results: [] },
      coreStatus: {}, bios: {},
    }),
  })));
  render(<RomScanner />);
  const results = screen.getByRole('region', { name: 'System scan results' });
  expect(results).toBeInTheDocument();
  expect(await within(results).findByText(/last scan found no systems or ROMs/i)).toBeInTheDocument();
  expect(within(results).getByRole('cell', { name: /last scan found no systems or ROMs/i })).toHaveAttribute('colspan', '8');
  expect(results.nextElementSibling).toHaveAttribute('aria-label', 'Scanner overview');
  expect(screen.getByRole('button', { name: 'Re-Scan All Systems' })).toBeInTheDocument();
});

it('shows only the AES-facing Neo Geo row while preserving the legacy scan snapshot', async () => {
  vi.stubGlobal('fetch', vi.fn(async () => ({
    ok: true,
    json: async () => ({
      scan: {
        success: true,
        timestamp: '2026-10-19T00:00:00.000Z',
        results: [
          { systemId: 'neogeo', systemName: 'Neo Geo MVS', romCount: 140, configGenerated: true, errors: [] },
          { systemId: 'neogeoaes', systemName: 'Neo Geo AES', romCount: 141, configGenerated: true, errors: [] },
        ],
      },
      coreStatus: {}, bios: {},
    }),
  })));
  render(<RomScanner />);
  expect(await screen.findByText('Last scan: 1 system(s), 141 ROMs')).toBeInTheDocument();
  const results = screen.getByRole('region', { name: 'System scan results' });
  expect(within(results).getByText('Neo Geo')).toBeInTheDocument();
  expect(within(results).queryByText('Neo Geo MVS')).not.toBeInTheDocument();
});

it('shows archive-only Xbox 360 beside the scan summary', async () => {
  vi.stubGlobal('fetch', vi.fn(async () => ({
    ok: true,
    json: async () => ({
      scan: {
        success: true,
        results: [{ systemId: 'xbox360', systemName: 'Xbox 360', romCount: 0, archiveCount: 47, configGenerated: false,
          errors: ['No launch-ready Xbox 360 ISO files were found.'] }],
      },
      coreStatus: {},
      bios: {},
    }),
  })));
  render(<RomScanner />);
  const archiveStatus = await screen.findByText('47 archives need ISO preparation');
  const row = archiveStatus.closest('tr');
  expect(row).not.toBeNull();
  expect(within(row as HTMLElement).getByText('Xbox 360')).toBeInTheDocument();
  const summary = screen.getByRole('complementary', { name: 'Scanner overview' });
  expect(summary.previousElementSibling).toBe(screen.getByRole('region', { name: 'System scan results' }));
});

it('scans a new system from the compact profile grid without scanning every system', async () => {
  const fetchMock = vi.fn(async (url: string, options?: RequestInit) => {
    if (url.endsWith('/api/admin/scan-roms/xbox')) {
      expect(options?.method).toBe('POST');
      return {
        ok: true,
        json: async () => ({
          success: true,
          romCount: 948,
          timestamp: '2026-09-20T00:00:00.000Z',
          results: [{ systemId: 'xbox', systemName: 'Xbox', romCount: 948, configGenerated: true, errors: [] }],
        }),
      };
    }
    return { ok: true, json: async () => ({ scan: { success: true, results: [] }, coreStatus: {}, bios: {} }) };
  });
  vi.stubGlobal('fetch', fetchMock);

  render(<RomScanner />);
  fireEvent.click(await screen.findByRole('button', { name: 'Scan Xbox' }));

  expect(await screen.findByText('Xbox re-scanned — 948 ROMs')).toBeInTheDocument();
  expect(fetchMock.mock.calls.some(([url]) => String(url).endsWith('/api/admin/scan-roms/xbox'))).toBe(true);
  expect(fetchMock.mock.calls.some(([url]) => String(url).endsWith('/api/admin/scan-roms'))).toBe(false);
});

it('preserves issue logs and ScummVM readiness details without triggering a scan', async () => {
  const scan = {
    success: true,
    results: [{ systemId: 'scummvm', systemName: 'ScummVM', romCount: 3, configGenerated: true, errors: ['Archive could not be read'] }],
    scummvmDetected: true,
    scummvmPrepared: {
      total: 3, alreadyOk: 1, injected: 0, failed: 1, undetected: [],
      compatible: ['Working.zip'], successfulGames: ['Working.zip'], failedFiles: ['Broken.zip'], mt32: null,
      incompatible: ['Missing data.zip'],
      compatibility: {
        Broken: { status: 'warning', reason: 'archive-unreadable', detail: 'Archive could not be read.' },
        'Missing data': { status: 'incompatible', reason: 'missing-game-data', detail: 'Required audio files are missing.' },
      },
    },
  };
  const fetchMock = vi.fn(async (url: string) => ({
    ok: true,
    json: async () => url.includes('/api/config/scummvm')
      ? { items: {
        Working: { title: 'Working', source_file: 'Working.zip' },
        Broken: { title: 'Broken', source_file: 'Broken.zip' },
        'Missing data': { title: 'Missing data', source_file: 'Missing data.zip' },
      } }
      : { ...scan, scan, coreStatus: { scummvm: { present: true } }, bios: {} },
  }));
  vi.stubGlobal('fetch', fetchMock);
  render(<RomScanner />);
  fireEvent.click(await screen.findByRole('button', { name: 'View Log' }));
  expect(screen.getByText('Archive could not be read')).toBeInTheDocument();
  expect(screen.getByText('Archive could not be read').closest('td')).toHaveAttribute('colspan', '8');
  const results = screen.getByRole('region', { name: 'System scan results' });
  expect(results.nextElementSibling).toHaveAttribute('aria-label', 'Scanner overview');
  const readiness = screen.getByRole('tab', { name: 'Game readiness' });
  readiness.focus();
  fireEvent.keyDown(readiness, { key: 'Enter' });
  fireEvent.click(await screen.findByRole('button', { name: 'ScummVM' }));
  const list = await screen.findByRole('region', { name: 'Game readiness list' });
  expect(within(list).getByText('Broken.zip')).toBeInTheDocument();
  expect(within(list).getByText('Missing data')).toBeInTheDocument();
  expect(within(list).getByText('Not supported')).toBeInTheDocument();
  expect(within(list).getByText('Required audio files are missing.')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Scan / Prepare' })).toBeInTheDocument();
  expect(fetchMock.mock.calls.some(([url]) => /\/api\/admin\/scan-(roms|scummvm)/.test(url))).toBe(false);
});

it('allows full-height page results and keeps the audit beside them at normal desktop widths', () => {
  const scannerCss = readFileSync('src/pages/admin/RomScanner.css', 'utf8');
  const css = parse(scannerCss);
  const results = css.nodes.find(node => node.type === 'rule' && node.selector === '.rom-scanner-results');
  expect(results?.toString()).toContain('max-height: none');
  expect(results?.toString()).toContain('overflow-x: auto');
  expect(results?.toString()).not.toContain('overscroll-behavior: contain');
  const desktop = css.nodes.find(node => node.type === 'atrule' && node.name === 'container' && node.params === 'rom-scanner (min-width: 67rem)');
  expect(desktop?.toString()).toContain('grid-template-columns: minmax(0, 1fr) clamp(17rem, 25cqw, 20rem)');
  expect(scannerCss).toContain('.rom-scanner-sidebar');
  expect(scannerCss).not.toContain('.rom-scanner-top-row');
  expect(desktop?.toString()).toContain('overflow: visible');
  expect(desktop?.toString()).not.toContain('position: sticky');
  expect(scannerCss).not.toContain('.rom-scanner-table thead');
  expect(scannerCss).not.toContain('100dvh - 24rem');
});
