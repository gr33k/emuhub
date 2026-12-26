// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import MediaScraper from './MediaScraper';

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

it('shows quarantined Switch 2 art as review candidates, not saved media or failures', async () => {
  vi.stubGlobal('fetch', vi.fn(async (url: string) => ({
    ok: true,
    json: async () => String(url).includes('/api/admin/scrape-media-active')
      ? {
          id: 'job-1', status: 'done', progress: 100, total: 1, completed: 1, logs: [],
          gameResults: [{
            game: 'Yoshi and the Mysterious Book', system: 'switch2',
            previewStatus: 'preview-staged', previewRoles: ['artworkCandidate', 'background', 'corner', 'screenshot'],
            providerOptions: [{ provider: 'igdb', title: 'Yoshi and the Mysterious Book' }],
            logos: 'not_found', corners: 'not_found', backgrounds: 'not_found',
            videos: 'not_found', bezels: 'skip',
          }],
        }
      : { _credentialStatus: { screenscraper: true } },
  })));
  render(<MediaScraper />);
  const row = (await screen.findByText('Yoshi and the Mysterious Book')).closest('tr');
  expect(row).not.toBeNull();
  expect(within(row!).getByText('IGDB preview · review required')).toBeInTheDocument();
  expect(within(row!).getAllByTitle('Candidate staged; source review required before publishing')).toHaveLength(2);
  expect(within(row!).getAllByTitle('No matching media found')).toHaveLength(2);
  expect(screen.getByText('1 game · 1 preview')).toBeInTheDocument();
});

it('keeps scan results and live log in bounded, keyboard-scrollable regions', async () => {
  const games = Array.from({ length: 80 }, (_, index) => ({
    game: `Test game ${index + 1}`, system: 'nes',
    logos: 'ok', corners: 'skip', backgrounds: 'skip', videos: 'skip',
  }));
  vi.stubGlobal('fetch', vi.fn(async (url: string) => ({
    ok: true,
    json: async () => String(url).includes('/api/admin/scrape-media-active')
      ? {
          id: 'job-long', status: 'done', progress: 100, total: games.length, completed: games.length,
          gameResults: games,
          downloads: { logos: 128, backgrounds: 17, videos: 2 },
          logs: games.map(({ game }) => ({ timestamp: 0, level: 'info', message: `Checked ${game}` })),
        }
      : { _credentialStatus: { screenscraper: true } },
  })));
  render(<MediaScraper />);
  const results = screen.getByRole('region', { name: 'Scan results' });
  const log = screen.getByRole('region', { name: 'Live log' });
  await within(results).findByText('Test game 80');
  expect(screen.getByText('New downloads').parentElement).toHaveTextContent('Wheel Logo128Box Art0Screenshot17Video2Game Bezel0');
  expect(within(results).getAllByRole('row')).toHaveLength(81);
  expect(within(log).getByText(/Checked Test game 80/)).toBeInTheDocument();
  for (const pane of [results, log]) {
    expect(pane).toHaveAttribute('tabindex', '0');
    expect(pane).toHaveStyle({ minHeight: '12rem', height: '42vh', maxHeight: '28rem' });
  }
  expect(results).toHaveClass('overflow-auto');
  expect(log).toHaveClass('overflow-y-auto');
  expect(within(results).getByRole('columnheader', { name: 'Game' }).closest('thead')).toHaveClass('sticky');
});

it('shows the compact media icon, format, and size guide', () => {
  vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, json: async () => ({}) })));
  render(<MediaScraper />);
  const guide = screen.getByText('Media size & format').closest('details');
  expect(guide).toHaveAttribute('open');
  for (const type of ['Wheel Logo', 'Box Art', 'Screenshot', 'Video', 'Game Bezel']) {
    const label = within(guide!).getByText(type);
    expect(label.parentElement?.parentElement?.querySelector('svg')).not.toBeNull();
  }
  expect(within(guide!).getByText('400 × 200 px example')).toBeInTheDocument();
  expect(within(guide!).getByText('1920 × 1080 px example')).toBeInTheDocument();
  expect(within(guide!).getByText('MP4')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Start Scan' })).toBeInTheDocument();
});
