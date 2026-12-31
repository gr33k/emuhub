import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import SteamGridCredentialsSection from './SteamGridCredentialsSection';

afterEach(() => { cleanup(); vi.unstubAllGlobals(); localStorage.clear(); });

it('loads status only, masks the draft, tests without saving and confirms deletion', async () => {
  const request = vi.fn(async (_url: string, options: RequestInit) => Response.json(
    options.method === 'POST' ? { verified: true } : { configured: options.method !== 'DELETE' },
  ));
  vi.stubGlobal('fetch', request);
  render(<SteamGridCredentialsSection />);
  await screen.findByText(/Key saved. Leave blank/);
  const input = screen.getByLabelText('SteamGridDB API key');
  expect(input).toHaveAttribute('type', 'password');
  expect(input).toHaveValue('');
  fireEvent.click(screen.getByText('Test connection'));
  await screen.findByText(/verified with the saved key/);
  expect(request.mock.calls[1][1].body).toBe('{}');
  const draft = 'x'.repeat(32);
  fireEvent.change(input, { target: { value: draft } });
  fireEvent.click(screen.getByText('Test connection'));
  await screen.findByText(/New key not saved/);
  expect(input).toHaveValue(draft);
  expect(request.mock.calls[2][1].method).toBe('POST');
  fireEvent.click(screen.getByText('Save key'));
  await waitFor(() => expect(input).toHaveValue(''));
  expect(request.mock.calls[3][1].method).toBe('PUT');
  expect(JSON.stringify(localStorage)).not.toContain(draft);
  fireEvent.click(screen.getByText('Clear key'));
  fireEvent.click(screen.getByText('Cancel'));
  expect(request).toHaveBeenCalledTimes(4);
  fireEvent.click(screen.getByText('Clear key'));
  fireEvent.click(screen.getByText('Clear saved key'));
  await screen.findByText(/No key saved/);
  expect(request.mock.calls[4][1].method).toBe('DELETE');
});
