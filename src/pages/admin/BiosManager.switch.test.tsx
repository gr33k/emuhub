import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import BiosManager from './BiosManager';

const fetchMock = vi.fn();

beforeEach(() => {
  fetchMock.mockReset();
  fetchMock.mockImplementation(async (input: RequestInfo | URL) => {
    if (String(input).endsWith('/api/admin/bios-status')) {
      return new Response(JSON.stringify({ bios: { switch: [
        { filename: 'prod.keys', description: 'Private Switch console keys', md5: '', required: true, present: true, valid: true, actualMd5: null, clientOnly: true },
        { filename: 'title.keys', description: 'Optional title keys', md5: '', required: false, present: false, valid: null, actualMd5: null, clientOnly: true },
        { filename: 'switch-firmware.zip', description: 'Switch firmware ZIP', md5: '', required: true, present: false, valid: null, actualMd5: null, clientOnly: true },
      ] } }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }
    return new Response(JSON.stringify({ success: true }), { status: 200, headers: { 'Content-Type': 'application/json' } });
  });
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it('waits for BIOS status before selecting a system and keeps a manual selection on refresh', async () => {
  render(<BiosManager />);
  expect(screen.getByText('Checking BIOS files...')).toBeVisible();
  expect(screen.queryByRole('button', { name: /Xbox 360/i })).not.toBeInTheDocument();
  expect(await screen.findByRole('heading', { name: 'Nintendo Switch' })).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: /Xbox 360/i }));
  fireEvent.click(screen.getByRole('button', { name: 'Refresh' }));
  await screen.findByRole('button', { name: 'Refresh' });
  expect(screen.getByRole('heading', { name: /Xbox 360/i })).toBeVisible();
});

it('does not present Xbox 360 as a successful BIOS scan when loading fails', async () => {
  fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ error: 'Inventory unavailable' }), { status: 503 }));
  render(<BiosManager />);
  expect(await screen.findByText('Inventory unavailable')).toBeVisible();
  expect(screen.queryByRole('button', { name: /Xbox 360/i })).not.toBeInTheDocument();
});

it('shows private Switch assets and sends key uploads to the protected endpoint', async () => {
  const { container } = render(<BiosManager />);
  fireEvent.click(await screen.findByRole('button', { name: /Nintendo Switch/i }));
  expect(await screen.findByRole('heading', { name: 'Nintendo Switch' })).toBeVisible();
  expect(screen.getByText(/Private native-client assets.*Asset presence does not prove game compatibility/i)).toBeVisible();
  fireEvent.click(screen.getAllByRole('button', { name: 'Replace' })[0]);
  const input = container.querySelector('input[type="file"]') as HTMLInputElement;
  const file = new File(['header_key = aabbccddeeff00112233445566778899\n'], 'prod.keys');
  fireEvent.change(input, { target: { files: [file] } });
  await waitFor(() => expect(fetchMock).toHaveBeenCalledWith('/api/admin/switch-keys/prod.keys', expect.objectContaining({
    method: 'PUT',
    body: file,
  })));
});

it('uploads versioned Switch firmware through the private firmware endpoint', async () => {
  const { container } = render(<BiosManager />);
  fireEvent.click(await screen.findByRole('button', { name: /Nintendo Switch/i }));
  await screen.findByRole('heading', { name: 'Nintendo Switch' });
  fireEvent.click(screen.getAllByRole('button', { name: 'Upload' })[1]);
  const input = container.querySelector('input[type="file"]') as HTMLInputElement;
  const file = new File([new Uint8Array(1024 * 1024)], 'Firmware.22.5.0.zip');
  fireEvent.change(input, { target: { files: [file] } });
  await waitFor(() => expect(fetchMock).toHaveBeenCalledWith('/api/admin/switch-firmware', expect.objectContaining({
    method: 'PUT',
    headers: expect.objectContaining({ 'X-EmuHub-Firmware-Version': '22.5.0' }),
    body: file,
  })));
});
