import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

beforeEach(() => {
  vi.resetModules();
  vi.useFakeTimers();
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({ wheelOffset: 7 }))));
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it('deduplicates concurrent settings requests and bypasses the browser HTTP cache', async () => {
  const { fetchWheelSettings } = await import('./wheelSettings');
  const first = fetchWheelSettings();
  expect(fetchWheelSettings()).toBe(first);
  expect(await first).toEqual({ wheelOffset: 7 });
  await fetchWheelSettings();
  expect(fetch).toHaveBeenCalledTimes(1);
  expect(fetch).toHaveBeenCalledWith('/api/wheel-settings', { cache: 'no-store' });
});

it('refreshes on returning to the frontend, without polling or applying a failed response', async () => {
  const { useWheelSettingsRefresh } = await import('./wheelSettings');
  const onSettings = vi.fn();
  const { unmount } = renderHook(() => useWheelSettingsRefresh(onSettings));
  await act(async () => {});
  expect(onSettings).toHaveBeenLastCalledWith({ wheelOffset: 7 });
  await act(() => vi.advanceTimersByTimeAsync(60_000));
  expect(fetch).toHaveBeenCalledTimes(1);
  vi.mocked(fetch).mockResolvedValueOnce(new Response(JSON.stringify({ wheelOffset: 12 })));
  await act(async () => { window.dispatchEvent(new Event('focus')); });
  expect(onSettings).toHaveBeenLastCalledWith({ wheelOffset: 12 });
  await act(() => vi.advanceTimersByTimeAsync(2000));
  vi.mocked(fetch).mockResolvedValueOnce(new Response('{}', { status: 503 }));
  await act(async () => { window.dispatchEvent(new Event('pageshow')); });
  expect(onSettings).toHaveBeenCalledTimes(2);
  unmount();
  await act(async () => { window.dispatchEvent(new Event('focus')); });
  expect(fetch).toHaveBeenCalledTimes(3);
});
