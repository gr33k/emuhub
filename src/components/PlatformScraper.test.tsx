import { useState } from 'react';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import PlatformScraper from '@/components/PlatformScraper';

vi.mock('@/config/systems', () => ({
  getAllSystems: () => [
    { id: 'nes', name: 'NES' },
    { id: 'ps2', name: 'PlayStation 2', releaseStatus: 'beta' },
  ],
}));

vi.mock('@/components/SystemSelectLabel', () => ({
  default: ({ label }: { label: string }) => <span>{label}</span>,
}));

function jsonResponse(body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  });
}

function TestPlatformScraper() {
  const [selectedSystem, setSelectedSystem] = useState('nes');
  return <PlatformScraper selectedSystem={selectedSystem} onSystemChange={setSelectedSystem} />;
}

beforeEach(() => {
  localStorage.clear();
  Object.defineProperty(HTMLElement.prototype, 'hasPointerCapture', { configurable: true, value: () => false });
  Object.defineProperty(HTMLElement.prototype, 'setPointerCapture', { configurable: true, value: () => {} });
  Object.defineProperty(HTMLElement.prototype, 'releasePointerCapture', { configurable: true, value: () => {} });
  Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', { configurable: true, value: () => {} });
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('PlatformScraper targeting', () => {
  it('sends only PS2 when PlayStation 2 is selected', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const path = new URL(String(input), 'http://emuhub.test').pathname;
      if (path === '/api/admin/settings') {
        return jsonResponse({ _credentialStatus: { screenscraper: true } });
      }
      if (path.startsWith('/api/admin/theme/assets/')) return jsonResponse({});
      if (path === '/api/admin/scrape-platforms-active') return jsonResponse(null);
      if (path === '/api/admin/scrape-platforms' && init?.method === 'POST') {
        return jsonResponse({ jobId: 'ps2-platform-job' });
      }
      if (path === '/api/admin/scrape-platforms/ps2-platform-job') {
        return jsonResponse({ status: 'done', progress: 100, completed: 1, total: 1, current: 'PlayStation 2', logs: [], results: [] });
      }
      throw new Error(`Unexpected request: ${path}`);
    });
    vi.stubGlobal('fetch', fetchMock);

    render(<TestPlatformScraper />);

    const target = screen.getByRole('combobox', { name: 'Platforms' });
    fireEvent.pointerDown(target, { button: 0, ctrlKey: false, pointerType: 'mouse' });
    fireEvent.click(await screen.findByText('PlayStation 2 · Beta'));
    const scrapeButton = await screen.findByRole('button', { name: 'Download selected' });
    await waitFor(() => expect(scrapeButton).toBeEnabled());
    fireEvent.click(scrapeButton);

    await waitFor(() => {
      const request = fetchMock.mock.calls.find(([input, init]) => (
        new URL(String(input), 'http://emuhub.test').pathname === '/api/admin/scrape-platforms'
        && init?.method === 'POST'
      ));
      expect(request).toBeDefined();
      expect(JSON.parse(String(request?.[1]?.body))).toEqual({ systemIds: ['ps2'] });
    });
  });
});
