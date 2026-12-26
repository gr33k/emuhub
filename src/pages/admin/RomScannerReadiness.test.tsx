// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import RomScanner from './RomScanner';

vi.mock('@/hooks/use-toast', () => ({ useToast: () => ({ toast: vi.fn() }) }));
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

it('keeps Overview as the default and loads readiness only when selected', async () => {
  const fetchMock = vi.fn(async (url: string) => ({
    ok: true,
    json: async () => url.includes('/api/config/scummvm')
      ? { items: { Example: { title: 'Example', source_file: 'Example.zip' } } }
      : url.includes('/api/admin/scanner-bootstrap')
        ? { scan: { success: true, results: [] }, systems: [], coreStatus: {}, bios: {} }
        : { success: true, results: [], scummvmPrepared: null },
  }));
  vi.stubGlobal('fetch', fetchMock);
  render(<RomScanner />);
  expect(screen.getByRole('heading', { name: 'ROM Scanner' })).toBeInTheDocument();
  expect(screen.getByRole('tablist', { name: 'ROM Scanner sections' })).toHaveClass('right-0');
  expect(screen.getByRole('tab', { name: 'Overview' })).toHaveAttribute('data-state', 'active');
  expect(await screen.findByText('No scan results yet. Scan all systems or choose a system above.')).toBeInTheDocument();
  expect(fetchMock.mock.calls.some(([url]) => String(url).includes('/api/config/scummvm'))).toBe(false);
  const readinessTab = screen.getByRole('tab', { name: 'Game readiness' });
  readinessTab.focus();
  fireEvent.keyDown(readinessTab, { key: 'Enter' });
  expect(await screen.findByText('Example.zip')).toBeInTheDocument();
  expect(screen.getByRole('heading', { name: 'ROM Scanner' })).toBeInTheDocument();
  expect(screen.getByRole('tablist', { name: 'ROM Scanner sections' })).toHaveClass('right-0');
  expect(screen.getByRole('tab', { name: 'Overview' })).toHaveAttribute('data-state', 'inactive');
  expect(screen.queryByText('No scan results yet. Scan all systems or choose a system above.')).not.toBeInTheDocument();
  expect(fetchMock.mock.calls.some(([url]) => String(url).includes('/api/config/scummvm'))).toBe(true);
});

it('summarizes the saved Overview scan beside results without fetching readiness', async () => {
  const results = [
    { systemId: 'scummvm', systemName: 'ScummVM', romCount: 4, configGenerated: true, errors: [] },
    { systemId: '3ds', systemName: 'Nintendo 3DS', romCount: 2, configGenerated: true, errors: [] },
    { systemId: 'switch2', systemName: 'Nintendo Switch 2', romCount: 0, archiveCount: 3, configGenerated: false, errors: [] },
  ];
  const fetchMock = vi.fn(async (url: string) => ({
    ok: true,
    json: async () => url.includes('/api/admin/scanner-bootstrap')
      ? { scan: { success: true, results }, systems: [], coreStatus: {}, bios: {} }
      : { success: true, results },
  }));
  vi.stubGlobal('fetch', fetchMock);
  render(<RomScanner />);
  const overview = screen.getByRole('complementary', { name: 'Scanner overview' });
  expect(await within(overview).findByText('6')).toBeInTheDocument();
  expect(within(overview).getByText('3 NUP packages · Native play unverified')).toBeInTheDocument();
  expect(within(overview).getByText('Not in saved scan')).toBeInTheDocument();
  expect(fetchMock.mock.calls.some(([url]) => String(url).includes('/api/config/scummvm'))).toBe(false);
  fireEvent.click(within(overview).getByRole('button', { name: /View game readiness/i }));
  expect(screen.getByRole('tab', { name: 'Game readiness' })).toHaveAttribute('data-state', 'active');
});

it('keeps named Switch 2 NUPs in Game readiness without a duplicate tools tab', async () => {
  const fetchMock = vi.fn(async (url: string) => ({
    ok: true,
    json: async () => url.includes('/api/admin/scanner-bootstrap')
        ? { scan: { success: true, results: [] }, systems: [], coreStatus: {}, bios: {} }
        : url.includes('/api/admin/scan-results')
          ? { success: true, results: [{ systemId: 'switch2', archiveCount: 2, errors: [], packages: [
            { title: 'Wonder', sourceFile: 'Wonder.nup', titleId: '010015100B514000', sourceValidation: { state: 'valid' }, preparation: 'nup-only', launch: 'not-launchable' },
            { title: 'Broken', sourceFile: 'Broken.nup', titleId: '0400380020056000', sourceValidation: { state: 'invalid', reason: 'NUP_TOC_BOUNDS_INVALID' }, preparation: 'nup-only', launch: 'not-launchable' },
          ] }] }
          : { success: true, results: [], games: [], items: {} },
  }));
  vi.stubGlobal('fetch', fetchMock);
  render(<RomScanner />);
  expect(await screen.findByRole('heading', { name: 'ROM Scanner' })).toBeInTheDocument();
  expect(fetchMock.mock.calls.some(([url]) => String(url).includes('/api/admin/switch2-preparations'))).toBe(false);
  expect(screen.queryByRole('tab', { name: 'Preparation tools' })).not.toBeInTheDocument();
  const readiness = screen.getByRole('tab', { name: 'Game readiness' });
  readiness.focus();
  fireEvent.keyDown(readiness, { key: 'Enter' });
  const switch2 = await screen.findByRole('button', { name: 'Switch 2' });
  switch2.focus();
  fireEvent.click(switch2);
  const list = await screen.findByRole('region', { name: 'Game readiness list' });
  const validRow = within(within(list).getByRole('row', { name: /Wonder\.nup/ }));
  const invalidRow = within(within(list).getByRole('row', { name: /Broken\.nup/ }));
  expect(validRow.getByText('Ready')).toBeInTheDocument();
  expect(validRow.getByText('Direct NUP')).toBeInTheDocument();
  expect(invalidRow.getByText('Not ready')).toBeInTheDocument();
  expect(invalidRow.getByText(/package table is malformed or incomplete/i)).toBeInTheDocument();
  expect(screen.getByText(/native gameplay is tested separately/i)).toBeInTheDocument();
  expect(within(list).queryByRole('button', { name: /play/i })).not.toBeInTheDocument();
  expect(within(list).queryByText('Native launch unverified')).not.toBeInTheDocument();
  expect(fetchMock.mock.calls.some(([url]) => String(url).includes('/api/admin/switch2-preparations'))).toBe(false);
});

it('shows a selected system before an unrelated catalog finishes loading', async () => {
  const never = new Promise<unknown>(() => {});
  const fetchMock = vi.fn(async (url: string) => ({
    ok: true,
    json: async () => url.includes('/api/admin/scanner-bootstrap')
      ? { scan: { success: true, results: [] }, systems: [], coreStatus: {}, bios: {} }
      : url.includes('/api/config/3ds') ? never
        : url.includes('/api/admin/scan-results')
          ? { success: true, results: [{ systemId: 'switch2', archiveCount: 1, errors: [], packages: [{ title: 'Wonder', sourceFile: 'Wonder.nup' }] }] }
          : { success: true, results: [], games: [], items: {} },
  }));
  vi.stubGlobal('fetch', fetchMock);
  render(<RomScanner />);
  const readiness = screen.getByRole('tab', { name: 'Game readiness' });
  readiness.focus();
  fireEvent.keyDown(readiness, { key: 'Enter' });
  const switch2 = await screen.findByRole('button', { name: 'Switch 2' });
  fireEvent.click(switch2);
  const list = await screen.findByRole('region', { name: 'Game readiness list' });
  expect(await within(list).findByText('Wonder')).toBeInTheDocument();
  expect(screen.queryByText('Loading readiness…')).not.toBeInTheDocument();
});
