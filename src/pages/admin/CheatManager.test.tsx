import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import CheatManager from '@/pages/admin/CheatManager';

vi.mock('@/components/PlatformIcon', () => ({
  default: ({ systemId }: { systemId: string }) => <span aria-hidden="true">{systemId}</span>,
}));

vi.mock('@/components/SystemSelectLabel', () => ({
  default: ({ label }: { label: string }) => <span>{label}</span>,
}));

vi.mock('@/config/api', () => ({
  assetUrl: (systemId: string, type: string, filename = 'default.png') => {
    const folder = type === 'logo' ? 'logos' : type === 'corner' ? 'corners' : `${type}s`;
    return `/data/${encodeURIComponent(systemId)}/${folder}/${encodeURIComponent(filename)}`;
  },
}));

const LIBRARY_INDEX = [
  {
    systemId: 'nes',
    systemName: 'nes',
    gameKey: 'Legend of Zelda, The (USA) (Rev A)',
    title: 'The Legend of Zelda',
  },
  {
    systemId: 'nes',
    systemName: 'nes',
    gameKey: 'Metroid (USA)',
    title: 'Metroid',
  },
  {
    systemId: 'snes',
    systemName: 'snes',
    gameKey: 'Chrono Trigger (USA)',
    title: 'Chrono Trigger',
  },
  {
    systemId: 'n64',
    systemName: 'n64',
    gameKey: 'Another World (Europe) (Rev A) [!].zip',
    title: 'Another World[!]',
  },
  {
    systemId: 'ps2',
    systemName: 'PlayStation 2',
    gameKey: 'Metal Slug Anthology (USA)',
    title: 'Metal Slug Anthology',
  },
  {
    systemId: 'ps2', systemName: 'ps2',
    gameKey: 'Avatar.The.Last.Airbender.PS2', title: 'Avatar.The.Last.Airbender.PS2',
  },
  {
    systemId: 'ps3', systemName: 'PlayStation 3',
    gameKey: 'Example PS3 Game', title: 'Example PS3 Game',
  },
];

const CATALOG_STATUS = {
  source: 'libretro-database/cht',
  lastUpdatedAt: '2026-07-13T17:00:00.000Z',
  fileCount: 4021,
  cachedFileCount: 4021,
  cacheDir: '/config/remote-cheats',
};

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function requestPath(input: RequestInfo | URL): string {
  return String(input).replace(/^https?:\/\/[^/]+/, '');
}

function requestBody(init?: RequestInit): Record<string, unknown> {
  return JSON.parse(String(init?.body || '{}')) as Record<string, unknown>;
}

function libraryResponse(path: string): Response | null {
  if (path === '/api/admin/cheats/library') {
    return jsonResponse(['nes', 'snes', 'n64', 'ps2', 'ps3'].map((id) => ({
      id,
      name: LIBRARY_INDEX.find((game) => game.systemId === id)?.systemName || id,
      gameCount: LIBRARY_INDEX.filter((game) => game.systemId === id).length,
    })));
  }
  if (path.startsWith('/api/admin/cheats/library?system=')) {
    const systemId = decodeURIComponent(path.slice('/api/admin/cheats/library?system='.length));
    return jsonResponse(LIBRARY_INDEX.filter((game) => game.systemId === systemId));
  }
  return null;
}

function renderCheatManager() {
  return render(<CheatManager />);
}

async function chooseSystem(label: string) {
  const trigger = await screen.findByRole('combobox', { name: 'System' });
  fireEvent.pointerDown(trigger, { button: 0, ctrlKey: false, pointerId: 1, pointerType: 'mouse' });
  const options = await screen.findAllByRole('option');
  const option = options.find((candidate) => candidate.textContent?.startsWith(label));
  if (!option) throw new Error(`System option not found: ${label}`);
  fireEvent.click(option);
}

async function chooseLibraryGame(title: string) {
  const list = await screen.findByRole('listbox', { name: /games in/i });
  fireEvent.click(within(list).getByRole('option', { name: new RegExp(title, 'i') }));
}

beforeAll(() => {
  if (!Element.prototype.scrollIntoView) {
    Element.prototype.scrollIntoView = vi.fn();
  }
  if (!HTMLElement.prototype.hasPointerCapture) {
    HTMLElement.prototype.hasPointerCapture = () => false;
  }
  if (!HTMLElement.prototype.setPointerCapture) {
    HTMLElement.prototype.setPointerCapture = () => undefined;
  }
  if (!HTMLElement.prototype.releasePointerCapture) {
    HTMLElement.prototype.releasePointerCapture = () => undefined;
  }
});

beforeEach(() => {
  vi.stubGlobal('fetch', vi.fn());
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('CheatManager library-first workflow', () => {
  it('offers PlayStation 2 and 3 from the authenticated management library', async () => {
    const fetchMock = vi.mocked(fetch);
    fetchMock.mockImplementation(async (input) => {
      const path = requestPath(input);
      if (libraryResponse(path)) return libraryResponse(path)!;
      if (path === '/api/admin/cheats/catalog') return jsonResponse(CATALOG_STATUS);
      return jsonResponse({ error: 'Unexpected request' }, 404);
    });

    renderCheatManager();
    const trigger = await screen.findByRole('combobox', { name: 'System' });
    fireEvent.pointerDown(trigger, { button: 0, ctrlKey: false, pointerId: 1, pointerType: 'mouse' });

    const options = await screen.findAllByRole('option');
    expect(options.some((option) => option.textContent?.startsWith('PlayStation 2'))).toBe(true);
    expect(options.some((option) => option.textContent?.startsWith('PlayStation 3'))).toBe(true);
  });

  it('selects a real library game, auto-loads its exact key, and renders the attached count', async () => {
    const fetchMock = vi.mocked(fetch);
    fetchMock.mockImplementation(async (input, init) => {
      const path = requestPath(input);
      if (libraryResponse(path)) return libraryResponse(path)!;
      if (path === '/api/admin/cheats/catalog') return jsonResponse(CATALOG_STATUS);
      if (path === '/api/admin/cheats/query') {
        expect(requestBody(init)).toEqual({
          systemId: 'nes',
          gameKey: 'Legend of Zelda, The (USA) (Rev A)',
          title: 'The Legend of Zelda',
        });
        return jsonResponse({
          match: {
            folderName: 'Nintendo - Nintendo Entertainment System',
            fileName: 'Legend of Zelda, The (USA).cht',
            title: 'The Legend of Zelda',
            matchedVariant: 'Legend of Zelda, The',
          },
          cheats: [
            { id: 'health', title: 'Infinite health', detail: '', code: 'SXIOPO', enabled: false, source: 'libretro' },
            { id: 'rupees', title: 'Max rupees', detail: 'Game Genie', code: 'GZUXNGEI', enabled: false, source: 'custom' },
          ],
        });
      }
      throw new Error(`Unexpected request: ${path}`);
    });

    renderCheatManager();
    await chooseSystem('NES');
    await chooseLibraryGame('The Legend of Zelda');

    expect(await screen.findByText('Infinite health')).toBeInTheDocument();
    expect(screen.getByText('Max rupees')).toBeInTheDocument();
    expect(screen.getByText('2 attached cheats')).toBeInTheDocument();
    expect(screen.getByText(/Catalog matched:/)).toBeInTheDocument();
    expect(screen.getAllByText('Legend of Zelda, The (USA) (Rev A)').length).toBeGreaterThan(0);
    expect(screen.queryByText(/exact emuhub game title \/ key/i)).not.toBeInTheDocument();

    const inspectorSystem = screen.getByRole('group', { name: 'Selected game system' });
    expect(within(inspectorSystem).getAllByText('NES')).toHaveLength(1);

    const wheelLogo = screen.getByRole('img', { name: 'The Legend of Zelda wheel logo' });
    expect(wheelLogo.closest('[data-logo-readability-halo="compact"]')).not.toBeNull();
    expect(decodeURIComponent(new URL(wheelLogo.getAttribute('src') || '', 'http://localhost').pathname))
      .toBe('/data/nes/logos/Legend of Zelda, The (USA) (Rev A).png');
    expect(screen.queryByRole('img', { name: 'The Legend of Zelda system icon fallback' })).not.toBeInTheDocument();

    fireEvent.error(wheelLogo);
    expect(screen.getByRole('img', { name: 'The Legend of Zelda system icon fallback' })).toBeInTheDocument();
  });

  it('keeps a late response from an old game out of the newly selected game inventory', async () => {
    const fetchMock = vi.mocked(fetch);
    let resolveZelda: ((response: Response) => void) | null = null;

    fetchMock.mockImplementation((input, init) => {
      const path = requestPath(input);
      if (libraryResponse(path)) return Promise.resolve(libraryResponse(path)!);
      if (path === '/api/admin/cheats/catalog') return Promise.resolve(jsonResponse(CATALOG_STATUS));
      if (path === '/api/admin/cheats/query') {
        const body = requestBody(init);
        if (body.gameKey === 'Legend of Zelda, The (USA) (Rev A)') {
          return new Promise<Response>((resolve) => { resolveZelda = resolve; });
        }
        if (body.gameKey === 'Metroid (USA)') {
          return Promise.resolve(jsonResponse({
            match: null,
            cheats: [{ id: 'metroid', title: 'Metroid energy', detail: '', code: 'ENERGY', enabled: false, source: 'custom' }],
          }));
        }
      }
      return Promise.reject(new Error(`Unexpected request: ${path}`));
    });

    renderCheatManager();
    await chooseSystem('NES');
    await chooseLibraryGame('The Legend of Zelda');
    await waitFor(() => expect(resolveZelda).not.toBeNull());

    fireEvent.change(screen.getByLabelText('Game'), { target: { value: '' } });
    await chooseLibraryGame('Metroid');
    expect(await screen.findByText('Metroid energy')).toBeInTheDocument();

    resolveZelda?.(jsonResponse({
      match: null,
      cheats: [{ id: 'zelda', title: 'Late Zelda cheat', detail: '', code: 'STALE', enabled: false, source: 'custom' }],
    }));

    await waitFor(() => expect(screen.queryByText('Late Zelda cheat')).not.toBeInTheDocument());
    expect(screen.getByText('Metroid energy')).toBeInTheDocument();
  });

  it('prefills secondary GameHacking/manual tools and preserves the selected exact key in both payloads', async () => {
    const fetchMock = vi.mocked(fetch);
    const recordedBodies = new Map<string, Record<string, unknown>>();

    fetchMock.mockImplementation(async (input, init) => {
      const path = requestPath(input);
      if (libraryResponse(path)) return libraryResponse(path)!;
      if (path === '/api/admin/cheats/catalog') return jsonResponse(CATALOG_STATUS);
      if (path === '/api/admin/cheats/query') return jsonResponse({ match: null, cheats: [] });
      if (path === '/api/admin/cheats/search') {
        recordedBodies.set(path, requestBody(init));
        return jsonResponse({
          provider: 'gamehacking',
          query: 'The Legend of Zelda',
          supported: true,
          results: [{
            id: 'gamehacking-30102',
            provider: 'gamehacking',
            gameId: '30102',
            title: 'Legend of Zelda, The',
            version: 'USA',
            url: 'https://gamehacking.org/game/30102',
            codeCount: 1,
            matchedVariant: 'Legend of Zelda',
          }],
        });
      }
      if (path === '/api/admin/cheats/search/game') {
        return jsonResponse({
          provider: 'gamehacking',
          game: {
            id: 'gamehacking-30102',
            provider: 'gamehacking',
            gameId: '30102',
            title: 'Legend of Zelda, The',
            version: 'USA',
            url: 'https://gamehacking.org/game/30102',
            codeCount: 1,
            matchedVariant: 'Legend of Zelda',
          },
          cheats: [{ id: 'online-1', title: 'Online rupees', detail: '', code: 'RUPEES', enabled: false, source: 'gamehacking' }],
        });
      }
      if (path === '/api/admin/cheats/search/import') {
        recordedBodies.set(path, requestBody(init));
        return jsonResponse({
          match: null,
          cheats: [{ id: 'online-1', title: 'Online rupees', detail: '', code: 'RUPEES', enabled: false, source: 'gamehacking' }],
        });
      }
      if (path === '/api/admin/cheats/custom') {
        recordedBodies.set(path, requestBody(init));
        return jsonResponse({
          match: null,
          cheats: [{ id: 'manual-1', title: 'Manual lives', detail: 'USA only', code: 'LIVES', enabled: false, source: 'custom' }],
        });
      }
      throw new Error(`Unexpected request: ${path}`);
    });

    renderCheatManager();
    await chooseSystem('NES');
    await chooseLibraryGame('The Legend of Zelda');
    fireEvent.click(screen.getByRole('button', { name: 'Search GameHacking' }));
    expect(await screen.findByLabelText('Search title')).toHaveValue('The Legend of Zelda');

    fireEvent.click(screen.getByRole('button', { name: 'Search' }));
    const onlineMatches = await screen.findByRole('listbox', { name: 'GameHacking game matches' });
    fireEvent.click(within(onlineMatches).getByRole('option', { name: /Legend of Zelda, The/i }));
    fireEvent.click(await screen.findByRole('button', { name: 'Import' }));
    await waitFor(() => expect(recordedBodies.has('/api/admin/cheats/search/import')).toBe(true));

    expect(recordedBodies.get('/api/admin/cheats/search')).toMatchObject({
      systemId: 'nes',
      gameKey: 'Legend of Zelda, The (USA) (Rev A)',
      title: 'The Legend of Zelda',
      query: 'The Legend of Zelda',
    });
    expect(recordedBodies.get('/api/admin/cheats/search/import')).toMatchObject({
      systemId: 'nes',
      gameKey: 'Legend of Zelda, The (USA) (Rev A)',
      gameId: '30102',
      cheatId: 'online-1',
    });

    fireEvent.mouseDown(screen.getByRole('tab', { name: 'Manual code' }), { button: 0, ctrlKey: false });
    fireEvent.change(await screen.findByLabelText('Cheat title'), { target: { value: 'Manual lives' } });
    fireEvent.change(screen.getByLabelText('Cheat code'), { target: { value: 'LIVES' } });
    fireEvent.change(screen.getByLabelText('Notes (optional)'), { target: { value: 'USA only' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add manual cheat' }));

    await waitFor(() => expect(recordedBodies.get('/api/admin/cheats/custom')).toMatchObject({
      systemId: 'nes',
      gameKey: 'Legend of Zelda, The (USA) (Rev A)',
      title: 'The Legend of Zelda',
      cheatTitle: 'Manual lives',
      code: 'LIVES',
      detail: 'USA only',
    }));
  });

  it('distinguishes provider-listed codes from codes actually available to import', async () => {
    vi.mocked(fetch).mockImplementation(async (input) => {
      const path = requestPath(input);
      if (libraryResponse(path)) return libraryResponse(path)!;
      if (path === '/api/admin/cheats/catalog') return jsonResponse(CATALOG_STATUS);
      if (path === '/api/admin/cheats/query') return jsonResponse({ match: null, cheats: [] });
      if (path === '/api/admin/cheats/search') return jsonResponse({
        provider: 'gamehacking', query: 'The Legend of Zelda', supported: true,
        results: [{ id: 'gamehacking-30102', provider: 'gamehacking', gameId: '30102',
          title: 'Legend of Zelda, The', version: 'USA', codeCount: 4,
          url: 'https://gamehacking.org/game/30102' }],
      });
      if (path === '/api/admin/cheats/search/game') return jsonResponse({
        provider: 'gamehacking',
        game: { id: 'gamehacking-30102', title: 'Legend of Zelda, The',
          url: 'https://gamehacking.org/game/30102' },
        cheats: [],
      });
      throw new Error(`Unexpected request: ${path}`);
    });

    renderCheatManager();
    await chooseSystem('NES');
    await chooseLibraryGame('The Legend of Zelda');
    fireEvent.click(screen.getByRole('button', { name: 'Search GameHacking' }));
    fireEvent.click(screen.getByRole('button', { name: 'Search' }));
    const matches = await screen.findByRole('listbox', { name: 'GameHacking game matches' });
    expect(within(matches).getByText('USA · 4 listed codes')).toBeInTheDocument();
    fireEvent.click(within(matches).getByRole('option', { name: /Legend of Zelda, The/i }));
    expect(await screen.findByText('No importable codes found')).toBeInTheDocument();
    expect(screen.getByText(/catalog lists codes, but this source page did not expose usable code lines/i)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Source' })).toHaveAttribute('href', 'https://gamehacking.org/game/30102');
  });

  it('confirms deletion only for administrator-added cheats and refreshes the attached inventory', async () => {
    const fetchMock = vi.mocked(fetch);
    const deleteRequests: Array<{ method: string; body: Record<string, unknown> }> = [];
    const attachedCheats = [
      { id: 'libretro-0', title: 'Catalog lives', detail: '', code: 'CATALOG', enabled: false, source: 'libretro', deletable: false },
      { id: 'curated-z', title: 'Curated rupees', detail: '', code: 'CURATED', enabled: false, source: 'gamehacking', deletable: true },
      { id: 'custom-manual-uuid', title: 'Manual lives', detail: '', code: 'MANUAL', enabled: false, source: 'custom', deletable: true },
      { id: 'custom-imported-uuid', title: 'Imported health', detail: '', code: 'IMPORTED', enabled: false, source: 'gamehacking', deletable: true },
    ];

    fetchMock.mockImplementation(async (input, init) => {
      const path = requestPath(input);
      if (libraryResponse(path)) return libraryResponse(path)!;
      if (path === '/api/admin/cheats/catalog') return jsonResponse(CATALOG_STATUS);
      if (path === '/api/admin/cheats/query') return jsonResponse({ match: null, cheats: attachedCheats });
      if (path === '/api/admin/cheats/custom' && init?.method === 'DELETE') {
        deleteRequests.push({ method: init.method, body: requestBody(init) });
        return jsonResponse({
          match: null,
          cheats: attachedCheats.filter((cheat) => cheat.id !== 'custom-manual-uuid'),
        });
      }
      throw new Error(`Unexpected request: ${path}`);
    });

    renderCheatManager();
    await chooseSystem('NES');
    await chooseLibraryGame('The Legend of Zelda');

    expect(await screen.findByText('Catalog lives')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Delete Catalog lives' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Delete Curated rupees' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Delete Manual lives' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Delete Imported health' })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Delete Manual lives' }));
    const dialog = await screen.findByRole('alertdialog');
    expect(dialog).toHaveTextContent('Delete “Manual lives”?');
    expect(dialog).toHaveTextContent('This cannot be undone.');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    expect(deleteRequests).toHaveLength(0);

    fireEvent.click(screen.getByRole('button', { name: 'Delete Manual lives' }));
    fireEvent.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Delete cheat' }));

    await waitFor(() => expect(deleteRequests).toEqual([{
      method: 'DELETE',
      body: {
        systemId: 'nes',
        gameKey: 'Legend of Zelda, The (USA) (Rev A)',
        title: 'The Legend of Zelda',
        cheatId: 'custom-manual-uuid',
      },
    }]));
    await waitFor(() => expect(screen.queryByText('Manual lives')).not.toBeInTheDocument());
    expect(screen.getByText('Imported health')).toBeInTheDocument();
    expect(screen.getByText('3 attached cheats')).toBeInTheDocument();
  });

  it('labels loading feedback and gives recoverable error and empty-library states', async () => {
    const fetchMock = vi.mocked(fetch);
    let libraryCalls = 0;
    let resolveLibrary!: (response: Response) => void;
    let resolveCatalog!: (response: Response) => void;

    fetchMock.mockImplementation((input) => {
      const path = requestPath(input);
      if (path === '/api/admin/cheats/library') {
        libraryCalls += 1;
        if (libraryCalls === 1) {
          return new Promise<Response>((resolve) => { resolveLibrary = resolve; });
        }
        return Promise.resolve(jsonResponse([]));
      }
      if (path === '/api/admin/cheats/library?system=switch2') {
        return Promise.resolve(jsonResponse([]));
      }
      if (path === '/api/admin/cheats/catalog') {
        return new Promise<Response>((resolve) => { resolveCatalog = resolve; });
      }
      return Promise.reject(new Error(`Unexpected request: ${path}`));
    });

    renderCheatManager();
    expect(screen.getByRole('status', { name: 'Loading library games' })).toBeInTheDocument();
    expect(screen.getByRole('status', { name: 'Loading catalog status' })).toBeInTheDocument();

    await act(async () => {
      resolveCatalog(jsonResponse(CATALOG_STATUS));
      resolveLibrary(jsonResponse({ error: 'Library index is temporarily unavailable' }, 503));
    });

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Library index unavailable');
    expect(alert).toHaveTextContent('Library index is temporarily unavailable');
    fireEvent.click(within(alert).getByRole('button', { name: 'Retry' }));

    expect(await screen.findByText('No qualified Switch 2 cheat targets')).toBeInTheDocument();
    expect(screen.getByText(/NUP inventory and private PS5 pilot rows are not public playable games/)).toBeInTheDocument();
  });

  it('presents polished catalog facts, system names, ROM metadata, and permanently visible match details', async () => {
    const fetchMock = vi.mocked(fetch);

    fetchMock.mockImplementation(async (input, init) => {
      const path = requestPath(input);
      if (libraryResponse(path)) return libraryResponse(path)!;
      if (path === '/api/admin/cheats/catalog') return jsonResponse(CATALOG_STATUS);
      if (path === '/api/admin/cheats/query') {
        expect(requestBody(init)).toEqual({
          systemId: 'n64',
          gameKey: 'Another World (Europe) (Rev A) [!].zip',
          title: 'Another World[!]',
        });
        return jsonResponse({
          match: {
            folderName: 'Nintendo - Nintendo 64',
            fileName: 'Another World (Europe) (Rev A).cht',
            title: 'Another World',
            matchedVariant: 'Another World (Europe)',
          },
          cheats: [],
        });
      }
      throw new Error(`Unexpected request: ${path}`);
    });

    const { container } = renderCheatManager();

    const catalogSummary = await screen.findByRole('region', { name: 'Cheat catalog summary' });
    expect(within(catalogSummary).getByText('Catalog titles')).toBeInTheDocument();
    expect(within(catalogSummary).getByText('4,021')).toBeInTheDocument();
    expect(within(catalogSummary).getByText('Last update')).toBeInTheDocument();
    expect(within(catalogSummary).getByText('Jul 13')).toBeInTheDocument();
    expect(within(catalogSummary).getByText('Sources')).toBeInTheDocument();
    expect(within(catalogSummary).getByText('Libretro')).toBeInTheDocument();
    expect(within(catalogSummary).getByText('GameHacking')).toBeInTheDocument();
    expect(within(catalogSummary).getByText('Custom')).toBeInTheDocument();

    await chooseSystem('Nintendo 64');
    await chooseLibraryGame('Another World');

    const catalogMatchLabel = await screen.findByText(/Catalog matched:/);
    expect(catalogMatchLabel.parentElement).toHaveTextContent('Another World');
    expect(screen.getAllByRole('heading', { name: 'Another World' }).length).toBeGreaterThan(0);
    expect(screen.getAllByText('Another World (Europe) (Rev A)').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Europe').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Rev A').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Nintendo 64').length).toBeGreaterThan(0);
    expect(container).not.toHaveTextContent('[!]');
    const inspectorArtwork = screen.getByRole('img', { name: 'Another World box art' });
    expect(inspectorArtwork.parentElement).not.toHaveClass('border', 'rounded-md', 'bg-[#090d13]', 'p-1.5');

    const matchDetailsHeading = screen.getByRole('heading', { name: 'Match details' });
    const matchDetails = matchDetailsHeading.closest('section');
    expect(matchDetails).not.toBeNull();
    expect(matchDetails).toBeVisible();
    expect(within(matchDetails as HTMLElement).getByText(/Variant:/)).toBeVisible();
    expect(within(matchDetails as HTMLElement).queryByRole('button')).not.toBeInTheDocument();
    expect(container.querySelector('details')).not.toBeInTheDocument();
  });

  it('shows a friendly PS2 filename title while querying the original ROM key', async () => {
    vi.mocked(fetch).mockImplementation(async (input, init) => {
      const path = requestPath(input);
      if (libraryResponse(path)) return libraryResponse(path)!;
      if (path === '/api/admin/cheats/catalog') return jsonResponse(CATALOG_STATUS);
      if (path === '/api/admin/cheats/query') {
        expect(requestBody(init)).toMatchObject({ systemId: 'ps2', gameKey: 'Avatar.The.Last.Airbender.PS2', title: 'Avatar.The.Last.Airbender.PS2' });
        return jsonResponse({ match: null, cheats: [] });
      }
      throw new Error(`Unexpected request: ${path}`);
    });
    renderCheatManager();
    await chooseSystem('PlayStation 2');
    await chooseLibraryGame('Avatar The Last Airbender');
    expect((await screen.findAllByRole('heading', { name: 'Avatar The Last Airbender' })).length).toBeGreaterThan(0);
    const list = screen.getByRole('listbox', { name: 'Games in PlayStation 2' });
    expect(within(list).getByText('Avatar.The.Last.Airbender.PS2')).toHaveClass('sr-only');
  });
});
