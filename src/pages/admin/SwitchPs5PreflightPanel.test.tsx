import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import SwitchPs5PreflightPanel from './SwitchPs5PreflightPanel';
import { MemoryRouter } from 'react-router-dom';

vi.mock('@/components/PlatformIcon', () => ({ default: () => <span aria-hidden="true" /> }));

const fetchMock = vi.fn();
const games = [
  { gameKey: 'Owner Game', title: 'Owner Game', sourceFile: 'Owner Game.xci',
    status: 'NAS_NAMES_PRESENT', ncaHeaders: 2, keyAreaRequirements: 1,
    missingKeyAreaNames: 0, derivationUnverified: 0, rightsIdCount: 1,
    matchedTitleKeyNames: 1, missingTitleKeyNames: 0 },
  { gameKey: 'Blocked Game', title: 'Blocked Game', sourceFile: 'Blocked Game.nsp',
    status: 'MISSING_TITLE_KEYS', ncaHeaders: 1, keyAreaRequirements: 1,
    missingKeyAreaNames: 0, derivationUnverified: 0, rightsIdCount: 1,
    matchedTitleKeyNames: 0, missingTitleKeyNames: 1 },
];

beforeEach(() => {
  fetchMock.mockReset();
  fetchMock.mockImplementation(async (_url: string, init?: RequestInit) => {
    const body = init?.method === 'POST'
      ? { success: true, prepared: true, reportId: 'private-report.json' }
      : { success: true, catalogRows: 2, inspectedRows: 2, truncated: false,
          summary: { NAS_NAMES_PRESENT: 1, MISSING_TITLE_KEYS: 1 }, games };
    return new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } });
  });
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it('shows EmuHub coverage and saves exactly the selected passing report', async () => {
  render(<MemoryRouter><SwitchPs5PreflightPanel scanVersion={null} /></MemoryRouter>);
  expect(await screen.findByText(/Checked 2 of 2 games/)).toBeVisible();
  expect(screen.getByText(/cannot create missing keys/)).toBeVisible();
  const selection = screen.getByLabelText('Inspect a game');
  const prepare = screen.getByRole('button', { name: 'Save readiness report' });
  fireEvent.change(selection, { target: { value: 'Blocked Game' } });
  expect(prepare).toBeDisabled();
  expect(screen.getAllByText(/Add missing title.keys entries/).length).toBeGreaterThan(0);
  fireEvent.change(selection, { target: { value: 'Owner Game' } });
  fireEvent.click(prepare);
  await waitFor(() => expect(fetchMock).toHaveBeenCalledWith(
    '/api/admin/switch-preflight/selected',
    expect.objectContaining({ method: 'POST', body: JSON.stringify({ gameKey: 'Owner Game' }) }),
  ));
  expect(await screen.findByText(/Client installation, verified transfer and gameplay are separate steps/)).toBeVisible();
});

it('renders streamed progress results and separates unchecked games from key-name gaps', async () => {
  const payload = { success: true, catalogRows: 192, inspectedRows: 185, reusedRows: 180, truncated: true,
    summary: { NAS_NAMES_PRESENT: 82, MISSING_TITLE_KEYS: 84, MISSING_KEY_AREA_NAMES: 19 }, games };
  fetchMock.mockResolvedValueOnce(new Response(
    `event: progress\ndata: {"inspectedRows":185,"catalogRows":192}\n\nevent: result\ndata: ${JSON.stringify(payload)}\n\n`,
    { headers: { 'Content-Type': 'text/event-stream' } },
  ));
  render(<SwitchPs5PreflightPanel scanVersion={null} />);
  expect(await screen.findByText(/Checked 185 of 192 games/)).toBeVisible();
  expect(screen.getByText(/7 remain unchecked after the safety time limit/)).toBeVisible();
  expect(screen.getByText(/82 have the required key entries/)).toBeVisible();
  expect(screen.getByText(/180 unchanged results reused/)).toBeVisible();
  expect(screen.getByLabelText('Preflight status breakdown')).toHaveTextContent('Add missing title.keys entries: 84');
});

it('shows a load error and retries without claiming preparation', async () => {
  fetchMock.mockRejectedValueOnce(new Error('offline'));
  render(<SwitchPs5PreflightPanel scanVersion={null} />);
  expect(await screen.findByRole('alert')).toHaveTextContent('offline');
  fireEvent.click(screen.getByRole('button', { name: 'Rescan inventory' }));
  expect(await screen.findByText(/Checked 2 of 2 games/)).toBeVisible();
  expect(fetchMock).toHaveBeenCalledWith('/api/admin/switch-preflight?stream=1&refresh=1', expect.any(Object));
  expect(screen.queryByText(/Private readiness report saved/)).not.toBeInTheDocument();
});

it('requires uploaded prod.keys before offering game selection', async () => {
  fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({
    success: true, catalogRows: 2, inspectedRows: 0, truncated: false,
    keyReady: false, keyIssue: 'prod_keys_missing', summary: {}, games: [],
  }), { status: 200, headers: { 'Content-Type': 'application/json' } }));
  render(<MemoryRouter><SwitchPs5PreflightPanel scanVersion={null} /></MemoryRouter>);
  expect(await screen.findByText(/EmuHub needs a valid Switch prod.keys/)).toBeVisible();
  expect(screen.getByRole('link', { name: /Open BIOS Manager/ })).toHaveAttribute('href', '/bios');
  expect(screen.queryByLabelText('Inspect a game')).not.toBeInTheDocument();
});

it('explains a missing live route without blaming the keys', async () => {
  fetchMock.mockResolvedValueOnce(new Response('{}', { status: 404 }));
  render(<SwitchPs5PreflightPanel scanVersion={null} />);
  expect(await screen.findByRole('alert')).toHaveTextContent('does not include Switch preflight');
});

it('labels an embedded ticket as unverified and lets the owner save its private report', async () => {
  fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({
    success: true, catalogRows: 1, inspectedRows: 1, truncated: false,
    summary: { IMAGE_TICKET_PRESENT: 1 }, games: [{
      gameKey: 'Ticket Game', title: 'Ticket Game', sourceFile: 'Ticket Game.xci',
      status: 'IMAGE_TICKET_PRESENT', ncaHeaders: 1, keyAreaRequirements: 1,
      missingKeyAreaNames: 0, rightsIdCount: 1, matchedTitleKeyNames: 0,
      embeddedTicketRights: 1, missingTitleKeyNames: 0,
    }],
  }), { status: 200, headers: { 'Content-Type': 'application/json' } }));
  render(<MemoryRouter><SwitchPs5PreflightPanel scanVersion={null} /></MemoryRouter>);
  expect((await screen.findAllByText(/Matching game ticket found; launch unverified/)).length).toBeGreaterThanOrEqual(2);
  expect(screen.getByText(/1 have matching game tickets/)).toBeVisible();
  const button = screen.getByRole('button', { name: 'Save readiness report' });
  expect(button).toBeEnabled();
  fireEvent.click(button);
  await waitFor(() => expect(fetchMock).toHaveBeenCalledWith(
    '/api/admin/switch-preflight/selected',
    expect.objectContaining({ method: 'POST', body: JSON.stringify({ gameKey: 'Ticket Game' }) }),
  ));
});
