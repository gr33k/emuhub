import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import IgdbCredentialsSection from '@/pages/admin/IgdbCredentialsSection';

const stored = { clientIdConfigured: true, clientSecretConfigured: true, ready: true };
const cleared = { clientIdConfigured: false, clientSecretConfigured: false, ready: false };
const response = (body: unknown) => new Response(JSON.stringify(body), { status: 200 });

afterEach(() => { cleanup(); vi.unstubAllGlobals(); localStorage.clear(); });

it('shows saved state without requesting or rendering either credential', async () => {
  const fetchMock = vi.fn(async () => response(stored));
  vi.stubGlobal('fetch', fetchMock);
  render(<IgdbCredentialsSection />);
  expect(await screen.findByText('Client ID and secret saved.')).toBeVisible();
  expect(screen.getByLabelText('Twitch / IGDB Client ID')).toHaveValue('');
  expect(screen.getByLabelText('Twitch / IGDB Client Secret')).toHaveAttribute('type', 'password');
  expect(screen.getByLabelText('Twitch / IGDB Client Secret')).toHaveValue('');
  expect(screen.getByText('Saved. Enter a new secret to replace it.')).toBeVisible();
  expect(fetchMock).toHaveBeenCalledWith(expect.stringContaining('/api/admin/igdb-credentials'), expect.objectContaining({ cache: 'no-store' }));
});

it('saves only entered fields, clears drafts, and tests without saving', async () => {
  const calls: Array<{ method: string; body: Record<string, string> }> = [];
  vi.stubGlobal('fetch', vi.fn(async (_url: string, options?: RequestInit) => {
    if (!options?.method) return response(stored);
    calls.push({ method: options.method, body: JSON.parse(String(options.body)) });
    return response(options.method === 'POST' ? { ok: true } : stored);
  }));
  render(<IgdbCredentialsSection />);
  await screen.findByText('Client ID and secret saved.');
  fireEvent.change(screen.getByLabelText('Twitch / IGDB Client ID'), { target: { value: 'replacement_id_1234567890' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save IGDB credentials' }));
  await screen.findByText('IGDB credentials saved.');
  expect(calls[0]).toEqual({ method: 'PUT', body: { clientId: 'replacement_id_1234567890' } });
  expect(screen.getByLabelText('Twitch / IGDB Client ID')).toHaveValue('');
  fireEvent.click(screen.getByRole('button', { name: 'Test IGDB connection' }));
  await screen.findByText('IGDB connection verified using saved credentials.');
  expect(calls[1]).toEqual({ method: 'POST', body: {} });
  expect(localStorage.length).toBe(0);
});

it('makes clear that entered test credentials have not been saved', async () => {
  const calls: Array<{ method: string; body: Record<string, string> }> = [];
  vi.stubGlobal('fetch', vi.fn(async (_url: string, options?: RequestInit) => {
    if (!options?.method) return response(stored);
    calls.push({ method: options.method, body: JSON.parse(String(options.body)) });
    return response({ ok: true });
  }));
  render(<IgdbCredentialsSection />);
  await screen.findByText('Client ID and secret saved.');
  fireEvent.change(screen.getByLabelText('Twitch / IGDB Client ID'), { target: { value: 'replacement_id_1234567890' } });
  fireEvent.click(screen.getByRole('button', { name: 'Test IGDB connection' }));
  await screen.findByText('IGDB connection verified. New entries were not saved.');
  expect(calls).toEqual([{ method: 'POST', body: { clientId: 'replacement_id_1234567890' } }]);
  expect(screen.getByLabelText('Twitch / IGDB Client ID')).toHaveValue('replacement_id_1234567890');
});

it('requires confirmation before clearing both saved credentials', async () => {
  const fetchMock = vi.fn(async (_url: string, options?: RequestInit) => response(options?.method === 'DELETE' ? cleared : stored));
  vi.stubGlobal('fetch', fetchMock);
  render(<IgdbCredentialsSection />);
  await screen.findByText('Client ID and secret saved.');
  fireEvent.click(screen.getByRole('button', { name: 'Clear IGDB credentials' }));
  expect(fetchMock).toHaveBeenCalledTimes(1);
  fireEvent.click(screen.getByRole('button', { name: 'Clear credentials' }));
  await screen.findByText('IGDB credentials cleared.');
  expect(fetchMock).toHaveBeenCalledWith(expect.any(String), expect.objectContaining({ method: 'DELETE' }));
  await waitFor(() => expect(screen.getByRole('button', { name: 'Clear IGDB credentials' })).toBeDisabled());
});
