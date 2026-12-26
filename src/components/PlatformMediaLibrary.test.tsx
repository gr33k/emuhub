// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import PlatformMediaLibrary from './PlatformMediaLibrary';

vi.mock('@/hooks/use-toast', () => ({ toast: vi.fn() }));

interface AssetInfo {
  active: string;
  bundled: boolean;
  scraped: boolean;
  uploadedFiles: Array<{ filename: string; url: string }>;
  bundledUrl: string | null;
  scrapedUrl: string | null;
}

const original: Record<string, AssetInfo> = {
  backgrounds: { active: 'bundled', bundled: true, scraped: true, uploadedFiles: [], bundledUrl: '/bundled/background.png', scrapedUrl: '/scraped/background.png' },
  logos: { active: 'bundled', bundled: true, scraped: false, uploadedFiles: [], bundledUrl: '/bundled/logo.png', scrapedUrl: null },
  corners: { active: 'none', bundled: false, scraped: false, uploadedFiles: [], bundledUrl: null, scrapedUrl: null },
  videos: { active: 'scraped', bundled: false, scraped: true, uploadedFiles: [], bundledUrl: null, scrapedUrl: '/scraped/video.mp4' },
};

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

it('shows active media, delays video loading, and changes the selected source', async () => {
  let selected = structuredClone(original);
  const fetchMock = vi.fn(async (_url: string, init?: RequestInit) => {
    if (init?.method === 'POST') {
      selected = { ...selected, backgrounds: { ...selected.backgrounds, active: 'scraped' } };
      return new Response(JSON.stringify({ success: true, applied: { backgrounds: 'scraped' } }), { status: 200 });
    }
    return new Response(JSON.stringify(selected), { status: 200 });
  });
  vi.stubGlobal('fetch', fetchMock);
  const { container } = render(<PlatformMediaLibrary systemId="nes" systemName="NES" />);
  expect(await screen.findByText('3/4 active · 0 uploads')).toBeInTheDocument();
  expect(screen.getByAltText('NES background preview')).toHaveAttribute('src', '/bundled/background.png');
  expect(container.querySelector('video')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Play preview' }));
  expect(container.querySelector('video')).toHaveAttribute('src', '/scraped/video.mp4');

  const source = screen.getByRole('combobox', { name: 'Background source' });
  fireEvent.pointerDown(source, { button: 0, ctrlKey: false, pointerType: 'mouse' });
  fireEvent.click(await screen.findByRole('option', { name: 'Downloaded' }));
  await waitFor(() => expect(fetchMock).toHaveBeenCalledWith('/api/admin/theme/assets/nes', expect.objectContaining({ method: 'POST' })));
  expect(await screen.findByAltText('NES background preview')).toHaveAttribute('src', expect.stringContaining('/scraped/background.png'));
});

it('uploads a custom wheel logo through the existing theme route and activates it', async () => {
  let selected = structuredClone(original);
  const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
    if (url === '/api/admin/theme/upload/nes/logos' && init?.method === 'POST') {
      selected = { ...selected, logos: { ...selected.logos, active: 'uploaded:nes_1.png', uploadedFiles: [{ filename: 'nes_1.png', url: '/data/uploaded/nes_1.png' }] } };
      return new Response(JSON.stringify({ success: true }), { status: 200 });
    }
    return new Response(JSON.stringify(selected), { status: 200 });
  });
  vi.stubGlobal('fetch', fetchMock);
  render(<PlatformMediaLibrary systemId="nes" systemName="NES" />);
  await screen.findByText('3/4 active · 0 uploads');
  const file = new File([new Uint8Array([137, 80, 78, 71])], 'my-logo.png', { type: 'image/png' });
  fireEvent.change(screen.getByLabelText('Upload wheel logo file'), { target: { files: [file] } });
  await waitFor(() => expect(fetchMock).toHaveBeenCalledWith('/api/admin/theme/upload/nes/logos', expect.objectContaining({ method: 'POST' })));
  expect(await screen.findByText('3/4 active · 1 upload')).toBeInTheDocument();
  expect(screen.getByAltText('NES wheel logo preview')).toHaveAttribute('src', expect.stringContaining('/data/uploaded/nes_1.png'));
});
