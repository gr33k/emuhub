import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import AdminClients from './AdminClients';

afterEach(() => vi.unstubAllGlobals());

it.each([false, true])('offers a verified beta independently of stable availability (%s)', async stable => {
  const version = 'v0.1.0-beta.1';
  const name = 'EmuHub-PS5-0.1.0-beta.1.pkg';
  const url = `https://github.com/gr33k/emuhub-ps5/releases/download/${version}/${name}`;
  const clients = [{
    id: 'ps5', latestChannel: 'Beta', latestPrerelease: true, latestVersion: version,
    status: stable ? 'available' : 'unavailable',
    asset: stable ? { url: '/stable.pkg' } : undefined,
    channels: { beta: { version, asset: { name, url, size: 42, sha256: 'a'.repeat(64) } } },
  }];
  vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, json: async () => ({ schemaVersion: 1, clients }) })));
  render(<AdminClients />);
  expect(await screen.findByRole('link', { name: 'Download beta' })).toHaveAttribute('href', url);
  const link = screen.queryByRole('link', { name: 'Download stable' });
  if (stable) expect(link).toHaveAttribute('href', '/stable.pkg');
  else expect(link).toBeNull();
});

it('keeps all seven platforms in one aligned list and separates previews from verified downloads', async () => {
  const clients = ['windows', 'macos', 'ios', 'android', 'firetv', 'webos', 'ps5'].map(id => ({
    repositoryUrl: `https://github.com/gr33k/emuhub-${id}`,
    id, name: id, status: 'unavailable', sourceUrl: `https://github.com/gr33k/emuhub-${id}/releases`,
  }));
  Object.assign(clients[0], { status: 'available', latestVersion: 'v1', asset: { url: '/verified.exe' } });
  Object.assign(clients[1], { latestPrerelease: true, latestChannel: 'Beta', latestVersion: 'v2-beta', latestReleaseUrl: '/preview' });
  Object.assign(clients[2], { status: 'check_failed' });
  Object.assign(clients[3], { visibility: 'private_or_unavailable' });
  Object.assign(clients[6], { latestPrerelease: true, latestChannel: 'Beta', latestVersion: 'v0.1.0-beta.1',
    latestReleaseUrl: clients[6].sourceUrl + '/tag/v0.1.0-beta.1' });
  const fetch = vi.fn(async () => ({ ok: true, json: async () => ({ schemaVersion: 1, clients }) }));
  vi.stubGlobal('fetch', fetch);
  render(<AdminClients />);
  const list = within(await screen.findByRole('table', { name: 'Client releases' }));
  expect(list.getAllByRole('columnheader')).toHaveLength(5);
  expect(list.getAllByRole('rowheader')).toHaveLength(7);
  expect(list.getAllByRole('link', { name: 'Releases' })).toHaveLength(7);
  for (const [i, row] of list.getAllByRole('rowheader').entries()) {
    expect(within(row).getByRole('link')).toHaveAttribute('href', clients[i].repositoryUrl);
    expect(within(row.closest('tr')!).getByRole('link', { name: 'Releases' })).toHaveAttribute('href', clients[i].sourceUrl);
  }
  expect(list.getByText('Private or unavailable')).toBeInTheDocument();
  expect(list.getByRole('link', { name: 'v0.1.0-beta.1' })).toHaveAttribute('href', clients[6].sourceUrl + '/tag/v0.1.0-beta.1');
  expect(list.getByRole('link', { name: 'Download' })).toHaveAttribute('href', '/verified.exe');
  const mac = within(list.getByText('macOS').closest('tr')!);
  expect(mac.getByRole('link', { name: 'v2-beta' })).toHaveAttribute('href', '/preview');
  expect(mac.getByText('Beta')).toBeInTheDocument();
  expect(mac.queryByText(/Download/)).toBeNull();
  expect(list.queryByText('Download beta')).toBeNull();
  expect(list.getByText('Check failed. Try again.')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Check releases' }));
  await waitFor(() => expect(fetch).toHaveBeenCalledWith(expect.stringContaining('client-releases?refresh=1'), expect.anything()));
});
