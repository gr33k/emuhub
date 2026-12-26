import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import DisplaySettings from './DisplaySettings';

const savedWheel = {
  baseSize: 90,
  selectedZoom: 170,
  wheelOffset: 7,
  defaultSystem: 'gba',
  systemSortMode: 'manufacturer',
  showBetaSystems: true,
  showNativeSystems: true,
  showPlatformOverlay: false,
  showDiscBadge: true,
};

const fetchMock = vi.fn();
const toastMock = vi.hoisted(() => vi.fn());
vi.mock('@/hooks/use-toast', () => ({ toast: toastMock }));

function response(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

function posts() {
  return fetchMock.mock.calls
    .filter(([, options]) => options?.method === 'POST')
    .map(([url, options]) => ({ url, body: JSON.parse(options.body) }));
}

async function loadDisplay() {
  const view = render(<DisplaySettings />);
  await screen.findByText('90%');
  return view;
}

beforeEach(() => {
  vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} });
  Object.defineProperty(Element.prototype, 'scrollIntoView', { configurable: true, value: vi.fn() });
  fetchMock.mockReset().mockImplementation(async (url, options) => {
    if (options?.method === 'POST') return response({});
    return response(String(url).endsWith('wheel-settings') ? savedWheel : { style: '3d' });
  });
  toastMock.mockReset();
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  cleanup();
  vi.clearAllTimers();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('compact frontend display settings', () => {
  it('loads every saved control without changing settings or nesting cards', async () => {
    const { container } = await loadDisplay();
    expect(screen.getByRole('slider', { name: 'Base logo size' })).toHaveAttribute('aria-valuenow', '90');
    expect(screen.getByRole('slider', { name: 'Selected logo zoom' })).toHaveAttribute('aria-valuenow', '170');
    expect(screen.getByRole('slider', { name: 'Wheel offset from right' })).toHaveAttribute('aria-valuenow', '7');
    expect(screen.getByRole('combobox', { name: 'System order' })).toHaveTextContent('Manufacturer, then alphabetical');
    expect(screen.getByRole('combobox', { name: 'Default system' })).toHaveTextContent('Game Boy Advance');
    expect(screen.getByRole('switch', { name: 'Show ScummVM platform overlay' })).toHaveAttribute('aria-checked', 'false');
    expect(screen.getByRole('switch', { name: 'Show disc number badges' })).toHaveAttribute('aria-checked', 'true');
    expect(screen.getByRole('switch', { name: 'Show beta systems on the web wheel' })).toHaveAttribute('aria-checked', 'true');
    expect(screen.getByRole('switch', { name: 'Show native systems on the web wheel' })).toHaveAttribute('aria-checked', 'true');
    expect(screen.getByRole('button', { name: '3D Rendered' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('status')).toHaveTextContent('Changes save automatically');
    expect(posts()).toEqual([]);
    expect(container.querySelectorAll('[data-display-row]')).toHaveLength(10);
    for (const row of container.querySelectorAll('[data-display-row]')) {
      expect(row).toHaveClass('px-3.5', 'py-2.5', 'sm:grid-cols-[minmax(0,1fr)_minmax(0,18rem)]');
    }
    expect(container.querySelector('.rounded-xl, .shadow-sm')).toBeNull();
    expect(screen.queryByRole('heading', { name: 'Display Settings' })).not.toBeInTheDocument();
  });

  it.each([
    ['Base logo size', 50, 150, { baseSize: 95, selectedZoom: 170 }],
    ['Selected logo zoom', 100, 200, { baseSize: 90, selectedZoom: 175 }],
    ['Wheel offset from right', 0, 30, { wheelOffset: 8 }],
  ] as const)('keeps %s keyboard input, limits and debounced save contract', async (label, min, max, body) => {
    await loadDisplay();
    vi.useFakeTimers();
    const slider = screen.getByRole('slider', { name: label });
    expect(slider).toHaveAttribute('aria-valuemin', String(min));
    expect(slider).toHaveAttribute('aria-valuemax', String(max));
    fireEvent.keyDown(slider, { key: 'ArrowRight' });
    expect(posts()).toEqual([]);
    await act(() => vi.advanceTimersByTimeAsync(500));
    expect(posts()).toEqual([{ url: '/api/admin/theme/wheel-settings', body }]);
  });

  it.each([
    ['Show beta systems on the web wheel', { showBetaSystems: false }],
    ['Show native systems on the web wheel', { showNativeSystems: false }],
    ['Show ScummVM platform overlay', { showPlatformOverlay: true }],
    ['Show disc number badges', { showDiscBadge: false }],
  ] as const)('preserves the %s setting', async (label, body) => {
    await loadDisplay();
    vi.useFakeTimers();
    fireEvent.click(screen.getByRole('switch', { name: label }));
    await act(() => vi.advanceTimersByTimeAsync(500));
    expect(posts()).toEqual([{ url: '/api/admin/theme/wheel-settings', body }]);
  });

  it('keeps offset changes when another control is adjusted before the debounce fires', async () => {
    await loadDisplay();
    vi.useFakeTimers();
    fireEvent.keyDown(screen.getByRole('slider', { name: 'Wheel offset from right' }), { key: 'ArrowRight' });
    fireEvent.click(screen.getByRole('switch', { name: 'Show beta systems on the web wheel' }));
    await act(() => vi.advanceTimersByTimeAsync(500));
    expect(posts()).toEqual([{ url: '/api/admin/theme/wheel-settings', body: { wheelOffset: 8, showBetaSystems: false } }]);
  });

  it('does not report a successful save when the server rejects the change', async () => {
    await loadDisplay();
    fetchMock.mockResolvedValueOnce(response({}, 403));
    vi.useFakeTimers();
    fireEvent.keyDown(screen.getByRole('slider', { name: 'Wheel offset from right' }), { key: 'ArrowRight' });
    await act(() => vi.advanceTimersByTimeAsync(500));
    expect(toastMock).toHaveBeenCalledWith({ title: 'Failed to save wheel settings', variant: 'destructive' });
    expect(toastMock).not.toHaveBeenCalledWith({ title: 'Wheel settings saved' });
  });

  it.each([
    ['System order', 'Alphabetical', { systemSortMode: 'alphabetical' }],
    ['Default system', 'First in list', { defaultSystem: '' }],
    ['Default system', 'Arcade (MAME)', { defaultSystem: 'arcade' }],
  ] as const)('preserves %s selection and its stored value', async (label, option, body) => {
    await loadDisplay();
    fireEvent.keyDown(screen.getByRole('combobox', { name: label }), { key: 'Enter' });
    const item = await screen.findByRole('option', { name: (name) => name.includes(option) });
    vi.useFakeTimers();
    fireEvent.click(item);
    await act(() => vi.advanceTimersByTimeAsync(500));
    expect(posts()).toEqual([{ url: '/api/admin/theme/wheel-settings', body }]);
  });

  it('switches box art through the existing endpoint and marks the active style', async () => {
    await loadDisplay();
    fireEvent.click(screen.getByRole('button', { name: '2D Flat' }));
    await screen.findByRole('button', { name: '2D Flat', pressed: true });
    expect(posts()).toEqual([{ url: '/api/admin/box-art-style', body: { style: '2d' } }]);
    expect(screen.getByRole('button', { name: '2D Flat' })).toBeDisabled();
    expect(screen.getByRole('button', { name: '3D Rendered' })).toBeEnabled();
  });

  it('keeps the old box art choice if switching fails', async () => {
    await loadDisplay();
    fetchMock.mockResolvedValueOnce(response({}, 500));
    fireEvent.click(screen.getByRole('button', { name: '2D Flat' }));
    await act(async () => {});
    expect(toastMock).toHaveBeenCalledWith({ title: 'Failed to switch box art style', variant: 'destructive' });
    expect(screen.getByRole('button', { name: '3D Rendered' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: '2D Flat' })).toBeEnabled();
  });
});
