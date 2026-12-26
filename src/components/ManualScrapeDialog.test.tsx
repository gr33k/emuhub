// @vitest-environment jsdom

import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import ManualScrapeDialog from './ManualScrapeDialog';

vi.mock('@/config/systems', () => ({
  getAllSystems: () => [{ id: 'switch', name: 'Nintendo Switch' }],
}));
vi.mock('@/components/SystemSelectLabel', () => ({
  default: ({ label }: { label: string }) => <span>{label}</span>,
}));
vi.mock('@/hooks/use-toast', () => ({ toast: vi.fn() }));

beforeEach(() => {
  localStorage.clear();
  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
    const url = String(input);
    if (url.endsWith('/api/admin/search-game')) {
      return new Response(JSON.stringify({ results: [{
        id: '123', title: 'Agent A', system: 'Switch', systemId: '225', thumbnail: '', year: '2022',
      }] }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }
    if (url.endsWith('/api/admin/scrape-game-by-id')) {
      return new Response(JSON.stringify({ results: { logos: 'ok' } }), {
        status: 200, headers: { 'Content-Type': 'application/json' },
      });
    }
    throw new Error(`Unexpected request: ${url}`);
  }));
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it('searches and downloads using server-managed credentials without a browser credential gate', async () => {
  const onComplete = vi.fn();
  render(<ManualScrapeDialog open onOpenChange={vi.fn()} systemId="switch"
    gameName="agent-a" gameTitle="Agent A" onComplete={onComplete} />);

  fireEvent.click(screen.getByRole('button', { name: 'Search ScreenScraper' }));
  expect(await screen.findByRole('button', { name: 'Download media for Agent A' })).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Download media for Agent A' }));

  await waitFor(() => expect(onComplete).toHaveBeenCalledOnce());
  const paths = vi.mocked(fetch).mock.calls.map(([input]) => String(input));
  expect(paths).toEqual(['/api/admin/search-game', '/api/admin/scrape-game-by-id']);
});
