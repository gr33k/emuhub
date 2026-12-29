import { fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import AdminAccess from './AdminAccess';

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('AdminAccess visitors', () => {
  it('separates native client activity from LAN and WAN visits', async () => {
    vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} });
    vi.stubGlobal('fetch', vi.fn((url: string) => {
      if (url.endsWith('/api/admin/access/overview')) {
        return Promise.resolve({ ok: true, json: async () => ({
          generatedAt: '2026-10-25T10:01:00.000Z',
          launchRankings: ['all', 'web', 'native', 'ios', 'ps5-native'].map((id, i) => ({
            id, label: ['All clients', 'Web Player', 'All native clients', 'iOS', 'PS5'][i],
            count: i === 4 ? 0 : 1,
            network: { lan: i === 2 ? 1 : 0, wan: 0, unknown: i === 2 ? 0 : 1 },
            timeline: [{ date: '2026-10-25', active: i, lan: i, wan: 0, unknown: 0, launches: i === 4 ? 0 : 1 }],
            topSystems: i === 4 ? [] : [{ systemId: id, name: 'System ' + id, launches: 1 }],
            topGames: i === 4 ? [] : [{ title: 'Game ' + id, gameKey: 'same', systemName: 'Console ' + id, systemId: id, launches: 1 }],
          })),
          nativeClients: [
            { platform: 'PS5', count: 2, lastSeen: '2026-10-25T09:50:00.000Z' },
            { platform: 'iOS', count: 1, lastSeen: null },
          ],
          traffic: {
            lan: { visitors: 2, requests: 4 },
            wan: { visitors: 3, requests: 7 },
            unknown: { visitors: 0, requests: 0 },
            updatedAt: '2026-10-25T10:00:00.000Z',
          },
          play: {
            totalViews: 6, uniqueGames: 2, uniqueSystems: 2, timeline: [], topSystems: [],
            topGames: ['NES', 'supergrafx'].map((systemName) => ({
              title: 'A long game name that used to be clipped', gameKey: 'same', systemName, systemId: systemName.toLowerCase(), views: 3,
            })),
          },
          accounts: { available: true, registered: 0, active: 0, administrators: 0, signedInRecently: 0, neverSignedIn: 0, achievementsLinked: 0, recentUsers: [] },
          achievements: { state: 'empty', refreshing: false, linkedPlayers: 0, profilesLoaded: 0, profilesSkipped: 0, achievementsEarned: 0, achievementsAvailable: 0, completedGames: 0, providerPoints: 0, topPlayers: [], recentUnlocks: [] },
        }) });
      }
      return new Promise(() => {});
    }));

    render(<AdminAccess />);
    const panel = await screen.findByRole('region', { name: 'LAN and WAN access activity' });
    const filter = within(panel).getByRole('combobox', { name: 'Native platform' });
    expect(within(panel).getByText('iOS', { selector: 'span' })).toBeInTheDocument();
    expect(await screen.findByRole('group', { name: 'Confirmed starts by day' }, { timeout: 8000 })).toHaveTextContent('2026-10-25: 1');
    expect(within(panel).getByText('2 active today (UTC)')).toBeInTheDocument();
    fireEvent.change(filter, { target: { value: 'PS5' } });
    expect(within(panel).getByText('4 active today (UTC)')).toBeInTheDocument();
    expect(within(panel).getByRole('group', { name: 'Active registrations by day' })).toHaveTextContent('2026-10-25: 4');
    expect(within(panel).getByText('PS5', { selector: 'span' })).toBeInTheDocument();
    expect(within(panel).queryByText('iOS', { selector: 'span' })).toBeNull();
    expect(within(panel).getByText('LAN')).toBeInTheDocument();
    expect(within(panel).getByText('WAN')).toBeInTheDocument();
    expect(within(panel).getByRole('row', { name: 'LAN 2 4' })).toBeInTheDocument();
    expect(within(panel).getByRole('row', { name: 'WAN 3 7' })).toBeInTheDocument();
    expect(screen.getByText('Top games')).toBeInTheDocument();
    expect(screen.queryByText('Registered players')).not.toBeInTheDocument();
    const scope = screen.getByRole('combobox', { name: 'Launch client' });
    for (const id of ['all', 'web', 'native', 'ios']) {
      fireEvent.change(scope, { target: { value: id } });
      expect(screen.getByText('System ' + id)).toBeInTheDocument();
      if (id === 'native') expect(screen.getByText(/30 days: LAN 1/)).toBeInTheDocument();
      expect(screen.getByText('- Console ' + id).parentElement?.textContent).toBe('Game ' + id + ' - Console ' + id);
    }
    fireEvent.change(scope, { target: { value: 'ps5-native' } });
    expect(screen.getByText('No confirmed launches yet.')).toBeInTheDocument();
    expect(screen.queryByText('System ios')).toBeNull();
    expect(screen.queryByText('- NES')).toBeNull();
    const visits = await screen.findByRole('region', { name: 'Web page activity' });
    expect(within(visits).getAllByText('A long game name that used to be clipped')).toHaveLength(2);
    expect(within(visits).getByText('NES')).toBeInTheDocument();
    expect(within(visits).getByText('NEC SuperGrafx')).toBeInTheDocument();
    expect(within(screen.getByRole('region', { name: 'Game launches' })).queryByRole('list')).toBeNull();
    expect(filter).toHaveValue('PS5');
    expect(within(panel).getByRole('row', { name: /^PS5 0 2 / })).toBeInTheDocument();
  });

  it('renders a bounded first page while keeping every visitor available', async () => {
    const visitors = Array.from({ length: 103 }, (_, index) => ({
      id: String(index),
      ip: `203.0.113.${index}`,
      firstSeen: '2026-10-22T00:00:00.000Z',
      lastSeen: '2026-10-22T00:00:00.000Z',
      hits: 1,
      paths: ['/'],
    }));
    vi.stubGlobal('fetch', vi.fn((url: string) => {
      if (url.endsWith('/api/admin/visitors')) {
        return Promise.resolve({ ok: true, json: async () => ({
          visitors,
          totalHits: 103,
          locations: { hotspots: [], countries: 0, mappedHits: 0 },
          blockedIps: [],
        }) });
      }
      return new Promise(() => {});
    }));

    render(<AdminAccess />);
    fireEvent.mouseDown(screen.getByRole('tab', { name: 'Visitors' }), { button: 0, ctrlKey: false });

    expect(await screen.findByText('Showing 100 of 103 visitors')).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: /^203\.0\.113\./ })).toHaveLength(100);

    fireEvent.change(screen.getByPlaceholderText('Search IP, route, client, or location'), {
      target: { value: '203.0.113.102' },
    });
    expect(screen.queryByText('203.0.113.102')).toBeInTheDocument();
    fireEvent.change(screen.getByPlaceholderText('Search IP, route, client, or location'), {
      target: { value: '' },
    });
    expect(screen.getAllByRole('button', { name: /^203\.0\.113\./ })).toHaveLength(100);

    fireEvent.click(screen.getByRole('button', { name: 'Show 100 more' }));
    expect(screen.getAllByRole('button', { name: /^203\.0\.113\./ })).toHaveLength(103);
    expect(screen.queryByRole('button', { name: 'Show 100 more' })).not.toBeInTheDocument();
  });
});
