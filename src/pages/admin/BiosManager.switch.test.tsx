import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import BiosManager from './BiosManager';

const fetchMock = vi.fn();

beforeEach(() => {
  fetchMock.mockReset();
  let allowed = false;
  fetchMock.mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
    if (String(input).endsWith('/api/admin/switch-firmware/ps5')) {
      return Response.json({ devices: [{ id: 'device-12345678', name: 'Living room', allowed }] });
    }
    if (String(input).endsWith('/api/admin/switch-firmware/ps5/device-12345678') && init?.method === 'PUT') {
      allowed = JSON.parse(String(init.body)).allowed;
      return Response.json({ allowed });
    }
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

it('links the Switch panel to public PS5 firmware help and distinguishes server inventory from readiness', async () => {
  render(<BiosManager />);
  fireEvent.click(await screen.findByRole('button', { name: /Nintendo Switch/i }));
  const link = await screen.findByRole('link', { name: 'PS5 Switch firmware setup' });
  expect(link).toHaveAttribute('href', 'https://github.com/gr33k/emuhub/wiki/PS5-Switch-Firmware');
  expect(link).toHaveAttribute('rel', 'noopener noreferrer');
  expect(screen.getByText('22.5.0.zip')).toBeVisible();
  expect(screen.getByText(/MD5 is for comparison only/)).toBeVisible();
  expect(screen.getByText(/not whether the PS5 is ready/)).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: /Xbox 360/i }));
  expect(link).not.toBeInTheDocument();
});

it('allows and revokes firmware access for a specific paired console', async () => {
  render(<BiosManager />);
  fireEvent.click(await screen.findByRole('button', { name: /Nintendo Switch/i }));
  const box = await screen.findByRole('checkbox', { name: /Living room/ });
  expect(box).not.toBeChecked();
  fireEvent.click(box);
  await waitFor(() => expect(box).toBeChecked());
  fireEvent.click(box);
  await waitFor(() => expect(box).not.toBeChecked());
  expect(fetchMock).toHaveBeenCalledWith('/api/admin/switch-firmware/ps5/device-12345678',
    expect.objectContaining({ method: 'PUT', body: '{"allowed":false}' }));
});

it('shows private Switch assets and sends key uploads to the protected endpoint', async () => {
  const { container } = render(<BiosManager />);
  fireEvent.click(await screen.findByRole('button', { name: /Nintendo Switch/i }));
  expect(await screen.findByRole('heading', { name: 'Nintendo Switch' })).toBeVisible();
  expect(screen.getByText(/Automatic setup covers firmware only, not personal key files/)).toBeVisible();
  expect(screen.getByText(/Keys and firmware are not included in public BIOS bundles/)).toBeVisible();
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
