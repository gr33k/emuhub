import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import AdminClients from './AdminClients';

afterEach(() => vi.unstubAllGlobals());

it('keeps all seven platforms in one aligned list and separates previews from verified downloads', async () => {
  const clients = ['windows', 'macos', 'ios', 'android', 'firetv', 'webos', 'ps5'].map(id => ({
    id, name: id, status: 'unavailable', sourceUrl: `https://github.com/gr33k/emuhub-${id}/releases`,
  }));
  Object.assign(clients[0], { status: 'available', latestVersion: 'v1', asset: { url: '/verified.exe' } });
  Object.assign(clients[1], { latestPrerelease: true, latestChannel: 'Beta', latestVersion: 'v2-beta', latestReleaseUrl: '/preview' });
  Object.assign(clients[2], { status: 'check_failed' });
  const fetch = vi.fn(async () => ({ ok: true, json: async () => ({ schemaVersion: 1, clients }) }));
  vi.stubGlobal('fetch', fetch);
  render(<AdminClients />);
  const list = within(await screen.findByRole('table', { name: 'Client releases' }));
  expect(list.getAllByRole('columnheader')).toHaveLength(5);
  expect(list.getAllByRole('rowheader')).toHaveLength(7);
  expect(list.getAllByRole('link', { name: 'Releases' })).toHaveLength(7);
  expect(list.getByRole('link', { name: 'Download' })).toHaveAttribute('href', '/verified.exe');
  const mac = within(list.getByText('macOS').closest('tr')!);
  expect(mac.getByRole('link', { name: 'v2-beta' })).toHaveAttribute('href', '/preview');
  expect(mac.getByText('Beta')).toBeInTheDocument();
  expect(mac.queryByText(/Download/)).toBeNull();
  expect(list.getByText('Check failed. Try again.')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Check releases' }));
  await waitFor(() => expect(fetch).toHaveBeenCalledWith(expect.stringContaining('client-releases?refresh=1'), expect.anything()));
});
