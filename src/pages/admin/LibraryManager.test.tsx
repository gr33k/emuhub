// @vitest-environment jsdom

import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import LibraryManager from '@/pages/admin/LibraryManager';

vi.mock('@/config/systems', () => ({
  getAllSystems: () => [{ id: 'nes', name: 'NES' }, { id: 'switch2', name: 'Nintendo Switch 2' }],
  getSystemsByCategory: () => [],
}));

vi.mock('@/components/PlatformIcon', () => ({
  default: ({ systemId, className }: { systemId: string; className?: string }) => <span aria-hidden="true" className={className} data-testid={`platform-${systemId}`}>{systemId}</span>,
}));

vi.mock('@/components/SystemSelectLabel', () => ({
  default: ({ label }: { label: string }) => <span>{label}</span>,
}));

vi.mock('@/components/ManualScrapeDialog', () => ({
  default: ({ onComplete }: { onComplete: () => void }) => <button onClick={onComplete}>Complete scrape</button>,
}));

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function requestPath(input: RequestInfo | URL): string {
  return String(input).replace(/^https?:\/\/[^/]+/, '');
}

async function chooseNes() {
  const trigger = screen.getByRole('combobox');
  fireEvent.pointerDown(trigger, { button: 0, ctrlKey: false, pointerId: 1, pointerType: 'mouse' });
  const options = await screen.findAllByRole('option');
  const nes = options.find((option) => option.textContent?.startsWith('NES'));
  if (!nes) throw new Error('NES option not found');
  fireEvent.click(nes);
}

beforeAll(() => {
  if (!Element.prototype.scrollIntoView) Element.prototype.scrollIntoView = vi.fn();
  if (!HTMLElement.prototype.hasPointerCapture) HTMLElement.prototype.hasPointerCapture = () => false;
  if (!HTMLElement.prototype.setPointerCapture) HTMLElement.prototype.setPointerCapture = () => undefined;
  if (!HTMLElement.prototype.releasePointerCapture) HTMLElement.prototype.releasePointerCapture = () => undefined;
});

beforeEach(() => {
  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const path = requestPath(input);
    if (path === '/api/admin/media-storage') {
      return jsonResponse({ systems: { nes: 1024 }, displayNames: { nes: 'NES' } });
    }
    if (path === '/api/admin/media-list/nes') {
      return jsonResponse({
        systemId: 'nes',
        systemName: 'NES',
        totalSize: 1024,
        games: [
          { name: 'metroid', title: 'Metroid', hasLogo: true, hasBackground: true, hasCorner: true, hasVideo: true, favorite: true },
          { name: 'zelda', title: 'The Legend of Zelda', hasLogo: true, hasBackground: true, hasCorner: true, hasVideo: true, favorite: false },
        ],
      });
    }
    if (path === '/api/admin/media-list/switch2') {
      return jsonResponse({ systemId: 'switch2', systemName: 'Nintendo Switch 2', totalSize: 0, games: [] });
    }
    if (path === '/api/admin/scan-results') {
      return jsonResponse({ success: true, results: [{ systemId: 'switch2', packages: [
        { sourceFile: 'Splatoon Raiders [0400380020056000].nup', title: 'Splatoon Raiders' },
        { sourceFile: 'Star Fox [0400E88025B1A000].nup', title: 'Star Fox' },
      ] }] });
    }
    if (path === '/api/admin/hidden-games/nes') return jsonResponse({ games: [] });
    if (path === '/api/admin/library/favorites' && init?.method === 'POST') {
      return jsonResponse({ enabled: true, favoriteCount: 2 });
    }
    return jsonResponse({});
  }));
});

describe('LibraryManager Switch 2 inventory', () => {
  async function chooseSwitch2() {
    const trigger = screen.getByRole('combobox');
    fireEvent.pointerDown(trigger, { button: 0, ctrlKey: false, pointerId: 1, pointerType: 'mouse' });
    const options = await screen.findAllByRole('option');
    const switch2 = options.find((option) => option.textContent?.startsWith('Nintendo Switch 2'));
    if (!switch2) throw new Error('Switch 2 option not found');
    fireEvent.click(switch2);
  }

  it('shows scanner-indexed NUPs without granting playable media rows', async () => {
    render(<LibraryManager />);
    await chooseSwitch2();
    const inventory = await screen.findByRole('region', { name: 'Switch 2 NUP inventory' });
    await waitFor(() => expect(inventory).toHaveTextContent('2 indexed'));
    expect(inventory).toHaveTextContent('Splatoon Raiders [0400380020056000].nup');
    expect(inventory).toHaveTextContent('Star Fox [0400E88025B1A000].nup');
    expect(screen.queryByText('No games found for this system.')).not.toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
  });

  it('shows an explicit scanner failure instead of claiming the library is empty', async () => {
    const originalFetch = vi.mocked(fetch).getMockImplementation();
    vi.mocked(fetch).mockImplementation((input: RequestInfo | URL, init?: RequestInit) =>
      requestPath(input) === '/api/admin/scan-results'
        ? Promise.resolve(jsonResponse({ error: 'unavailable' }, 503))
        : originalFetch!(input, init));
    render(<LibraryManager />);
    await chooseSwitch2();
    expect(await screen.findByText('Scanner inventory is unavailable. Check ROM Scanner and retry.')).toBeInTheDocument();
    expect(screen.queryByText('No games found for this system.')).not.toBeInTheDocument();
  });
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it('sorts the visible titles both ways', async () => {
  render(<LibraryManager />);
  await chooseNes();
  const header = await screen.findByRole('button', { name: 'Game A-Z' });
  const first = () => screen.getAllByRole('row')[1];
  expect(first()).toHaveTextContent('Metroid');
  fireEvent.click(header);
  expect(first()).toHaveTextContent('The Legend of Zelda');
  fireEvent.click(header);
  expect(first()).toHaveTextContent('Metroid');
});

describe('LibraryManager favorites', () => {
  it('keeps the game list mounted and scrolled during a post-scrape refresh', async () => {
    render(<LibraryManager />);
    await chooseNes();
    const table = await screen.findByRole('table');
    const scroller = table.parentElement as HTMLElement;
    scroller.scrollTop = 120;
    fireEvent.click(screen.getByRole('button', { name: 'Search ScreenScraper for Metroid' }));

    const originalFetch = vi.mocked(fetch).getMockImplementation();
    let finishRefresh: ((response: Response) => void) | undefined;
    vi.mocked(fetch).mockImplementation((input: RequestInfo | URL, init?: RequestInit) => {
      if (requestPath(input) === '/api/admin/media-list/nes') {
        return new Promise<Response>((resolve) => { finishRefresh = resolve; });
      }
      return originalFetch!(input, init);
    });

    fireEvent.click(screen.getByRole('button', { name: 'Complete scrape' }));
    expect(finishRefresh).toBeTypeOf('function');
    expect(screen.getByRole('table')).toBe(table);
    expect(scroller.scrollTop).toBe(120);
    finishRefresh!(await originalFetch!('/api/admin/media-list/nes'));
    await waitFor(() => expect(screen.getByRole('table')).toBe(table));
    expect(scroller.scrollTop).toBe(120);
  });

  it('opens on a searchable, scrollable system list and closes it on selection', async () => {
    const { container } = render(<LibraryManager />);
    const storage = await screen.findByRole('region', { name: 'Media storage by system' });
    expect(storage).toHaveClass('overflow-y-auto', 'overscroll-contain', '[scrollbar-gutter:stable]');
    fireEvent.change(screen.getByLabelText('Find a system'), { target: { value: 'nes' } });
    expect(screen.queryByTestId('platform-switch2')).toBeNull();
    fireEvent.click(screen.getByTestId('platform-nes'));
    expect(await screen.findByRole('table')).toBeInTheDocument();
    expect(storage).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Media storage/i }));
    expect(container.firstElementChild).toHaveClass('lg:overflow-y-auto');
    fireEvent.click(screen.getByRole('button', { name: 'Media size' }));
    expect(screen.getByRole('button', { name: 'Media size' })).toHaveAttribute('aria-pressed','true');
    const trigger = screen.getByRole('combobox');
    expect(trigger).toHaveClass('overflow-visible');
    fireEvent.pointerDown(trigger, { button: 0, ctrlKey: false, pointerId: 1, pointerType: 'mouse' });
    const option = (await screen.findAllByRole('option'))[0];
    expect(option).toHaveClass('mx-1', 'w-[calc(100%-0.5rem)]', 'pl-2', 'pr-8');
    fireEvent.click(option);
    expect(container.firstElementChild).toHaveClass('lg:overflow-hidden');
  });

  it('does not replace the active matrix with a late response from another system', async () => {
    const original = vi.mocked(fetch).getMockImplementation()!;
    let finish!: (value: Response) => void;
    vi.mocked(fetch).mockImplementation((input, init) => {
      if (requestPath(input) === '/api/admin/media-list/switch2') return new Promise(resolve => { finish = resolve; });
      return original(input, init);
    });
    render(<LibraryManager />);
    fireEvent.click(await screen.findByTestId('platform-switch2'));
    await waitFor(() => expect(finish).toBeTypeOf('function'));
    await chooseNes();
    await screen.findByRole('button', { name: 'Preview logo for Metroid' });
    finish(jsonResponse({ systemId: 'switch2', games: [{ name: 'wrong', title: 'Wrong game' }] }));
    await screen.findByRole('table');
    expect(screen.getByRole('button', { name: 'Preview logo for Metroid' })).toBeInTheDocument();
    expect(screen.queryByText('Wrong game')).toBeNull();
  });

  it('labels every media action for pointer and keyboard without starting a download', async () => {
    render(<LibraryManager />);
    await chooseNes();
    await screen.findByRole('table');
    for (const label of ['Upload logo','Upload box art','Upload screenshot','Upload video','Upload bezel','Download bezel','Search ScreenScraper']) {
      const button = screen.getByRole('button', { name: label + ' for Metroid' });
      fireEvent.mouseOver(button);
      expect(screen.getByRole('tooltip')).toHaveTextContent(label);
      fireEvent.mouseLeave(button);
      fireEvent.focus(button);
      expect(screen.getByRole('tooltip')).toHaveTextContent(label);
      fireEvent.keyDown(button, { key: 'Escape' });
      expect(screen.queryByRole('tooltip')).toBeNull();
    }
    expect(vi.mocked(fetch).mock.calls.some(([, init]) => init?.method === 'POST')).toBe(false);
  });

  it('reflects stored state and adds a game without reloading the list', async () => {
    render(<LibraryManager />);
    await chooseNes();

    expect(await screen.findByRole('button', { name: 'Remove Metroid from favorites' })).toHaveAttribute('aria-pressed', 'true');
    const addZelda = screen.getByRole('button', { name: 'Add The Legend of Zelda to favorites' });
    expect(addZelda).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(addZelda);

    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Remove The Legend of Zelda from favorites' })).toHaveAttribute('aria-pressed', 'true');
    });
    const favoriteCall = vi.mocked(fetch).mock.calls.find(([input, init]) => (
      requestPath(input) === '/api/admin/library/favorites' && init?.method === 'POST'
    ));
    expect(JSON.parse(String(favoriteCall?.[1]?.body))).toEqual({
      systemId: 'nes',
      gameKey: 'zelda',
      enabled: true,
    });
    expect(vi.mocked(fetch).mock.calls.filter(([input]) => requestPath(input) === '/api/admin/media-list/nes')).toHaveLength(1);
  });

  it('opens only requested media in one click preview and leaves missing media inert', async () => {
    render(<LibraryManager />);
    await chooseNes();

    const logoButton = await screen.findByRole('button', { name: 'Preview logo for Metroid' });
    expect(screen.queryByRole('img', { name: 'Logo for Metroid' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Preview bezel for Metroid' })).not.toBeInTheDocument();

    fireEvent.click(logoButton);
    expect(await screen.findByRole('img', { name: 'Logo for Metroid' })).toHaveAttribute('src', '/data/nes/logos/metroid.png');
    expect(logoButton).toHaveAttribute('aria-expanded', 'true');

    fireEvent.click(screen.getByRole('button', { name: 'Close media preview' }));
    await waitFor(() => expect(screen.queryByRole('img', { name: 'Logo for Metroid' })).not.toBeInTheDocument());

    fireEvent.click(screen.getByRole('button', { name: 'Preview video for Metroid' }));
    const video = await screen.findByLabelText('Video preview for Metroid');
    expect(video).toHaveAttribute('src', '/data/nes/videos/metroid.mp4');
    expect(video).toHaveAttribute('preload', 'metadata');
    expect(video).toHaveAttribute('controls');
  });

  it('restores the original star state when the server rejects an update', async () => {
    vi.mocked(fetch).mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
      const path = requestPath(input);
      if (path === '/api/admin/media-storage') {
        return jsonResponse({ systems: { nes: 1024 }, displayNames: { nes: 'NES' } });
      }
      if (path === '/api/admin/media-list/nes') {
        return jsonResponse({
          systemId: 'nes',
          systemName: 'NES',
          totalSize: 1024,
          games: [
            { name: 'zelda', title: 'The Legend of Zelda', hasLogo: true, hasBackground: true, hasCorner: true, hasVideo: true, favorite: false },
          ],
        });
      }
      if (path === '/api/admin/hidden-games/nes') return jsonResponse({ games: [] });
      if (path === '/api/admin/library/favorites' && init?.method === 'POST') {
        return jsonResponse({ error: 'Favorite update failed' }, 500);
      }
      return jsonResponse({});
    });

    render(<LibraryManager />);
    await chooseNes();
    fireEvent.click(await screen.findByRole('button', { name: 'Add The Legend of Zelda to favorites' }));

    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Add The Legend of Zelda to favorites' })).toHaveAttribute('aria-pressed', 'false');
    });
  });
});

describe('LibraryManager bulk media filter', () => {
  it('sends one validated batch and applies the result only after success', async () => {
    const originalFetch = vi.mocked(fetch).getMockImplementation()!;
    vi.mocked(fetch).mockImplementation((input: RequestInfo | URL, init?: RequestInit) => {
      if (requestPath(input) === '/api/admin/media-list/nes') {
        return Promise.resolve(jsonResponse({
          systemId: 'nes', games: [
            { name: 'missing-a', title: 'Missing A', hasLogo: false },
            { name: 'missing-b', title: 'Missing B', hasLogo: false },
          ],
        }));
      }
      if (requestPath(input) === '/api/admin/hide-games-batch') {
        return Promise.resolve(jsonResponse({ success: true, hidden: 2 }));
      }
      return originalFetch(input, init);
    });
    render(<LibraryManager />);
    await chooseNes();
    fireEvent.click(await screen.findByRole('button', { name: 'Hide Without Media' }));
    fireEvent.click(screen.getByRole('button', { name: 'Apply' }));
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Apply' })).not.toBeInTheDocument());
    const batch = vi.mocked(fetch).mock.calls.filter(([input]) => requestPath(input) === '/api/admin/hide-games-batch');
    expect(batch).toHaveLength(1);
    expect(JSON.parse(String(batch[0][1]?.body))).toEqual({ systemId: 'nes', gameNames: ['missing-a', 'missing-b'] });
    expect(vi.mocked(fetch).mock.calls.some(([input]) => requestPath(input) === '/api/admin/hide-game')).toBe(false);
  });

  it('keeps the filter open when the batch fails', async () => {
    const originalFetch = vi.mocked(fetch).getMockImplementation()!;
    vi.mocked(fetch).mockImplementation((input: RequestInfo | URL, init?: RequestInit) => {
      if (requestPath(input) === '/api/admin/media-list/nes') {
        return Promise.resolve(jsonResponse({
          systemId: 'nes', games: [{ name: 'missing-a', title: 'Missing A', hasLogo: false }],
        }));
      }
      if (requestPath(input) === '/api/admin/hide-games-batch') {
        return Promise.resolve(jsonResponse({ error: 'Write failed' }, 500));
      }
      return originalFetch(input, init);
    });
    render(<LibraryManager />);
    await chooseNes();
    fireEvent.click(await screen.findByRole('button', { name: 'Hide Without Media' }));
    fireEvent.click(screen.getByRole('button', { name: 'Apply' }));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Apply' })).toBeEnabled());
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeInTheDocument();
  });
});
