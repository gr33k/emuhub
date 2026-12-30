import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import AdminSettings from '@/pages/admin/AdminSettings';
import { AdminAuthContext } from '@/lib/admin-auth-context';

function jsonResponse(body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  });
}

beforeEach(() => {
  localStorage.clear();
  vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} });
  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
    const path = new URL(String(input), 'http://emuhub.test').pathname;
    if (path === '/api/admin/accounts/household') return jsonResponse({
      settings: { pickerEnabled: true, nativeLanEasyLogin: false }, easyLoginBlocker: null, profiles: [],
    });
    if (path === '/api/admin/settings') {
      return jsonResponse({
        touchpadStyle: 'system-artwork',
        _netplayConfigured: true,
        netplay: { webEnabled: true, nativeEnabled: false },
        retroachievements: {
          webApiKeyConfigured: true,
          runtimeEnabled: true,
          runtimeCoreReady: true,
          runtimeAvailable: true,
        },
      });
    }
    if (path === '/api/admin/theme/optimize-existing-wallpapers-active') return jsonResponse({});
    return jsonResponse({});
  }));
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  localStorage.clear();
});

describe('AdminSettings section deep links', () => {
  it('shows PS5 LAN pairing beside Accounts policy and waits for unsaved policy edits', async () => {
    render(<AdminAuthContext.Provider value={{
      user: { id: 'owner', username: 'owner', nickname: 'Owner', role: 'admin', status: 'active' },
      refreshSession: async () => true, signOut: async () => {},
    }}>
      <MemoryRouter initialEntries={['/settings?tab=users']}><AdminSettings /></MemoryRouter>
    </AdminAuthContext.Provider>);
    expect(await screen.findByRole('heading', { name: 'PS5 LAN pairing' })).toBeVisible();
    expect(await screen.findByRole('switch', { name: 'Password-free PS5 pairing' })).not.toBeChecked();
    fireEvent.click(screen.getByRole('switch', { name: /Require PS5 sign-in/ }));
    expect(screen.getByText('Save your settings before editing PS5 pairing.')).toBeVisible();
    expect(screen.queryByRole('switch', { name: 'Password-free PS5 pairing' })).toBeNull();
  });

  it('saves separate Web and native Netplay preferences without the server setup flag', async () => {
    render(<MemoryRouter initialEntries={['/settings?tab=frontend']}><AdminSettings /></MemoryRouter>);
    const web = await screen.findByRole('switch', { name: 'Web Player Netplay', checked: true });
    const native = screen.getByRole('switch', { name: 'Native client Netplay', checked: false });
    fireEvent.click(web);
    expect(native).not.toBeChecked();
    fireEvent.click(native);
    expect(web).not.toBeChecked();
    fireEvent.click(screen.getByRole('button', { name: 'Save settings' }));
    expect(await screen.findByText('All changes saved')).toBeVisible();
    const post = vi.mocked(fetch).mock.calls.find(([url, init]) =>
      url === '/api/admin/settings' && init?.method === 'POST');
    const body = JSON.parse(String(post?.[1]?.body));
    expect(body.netplay).toEqual({ webEnabled: false, nativeEnabled: true });
    expect(body).not.toHaveProperty('_netplayConfigured');
  });

  it('keeps the Credentials tab focused on account fields, not internal developer notes', async () => {
    render(<MemoryRouter initialEntries={['/settings?tab=credentials']}><AdminSettings /></MemoryRouter>);
    expect(await screen.findByRole('heading', { name: 'ScreenScraper.fr' })).toBeVisible();
    expect(screen.getByText('Enter your ScreenScraper.fr password.')).toBeVisible();
    expect(screen.queryByText('Advanced details')).not.toBeInTheDocument();
    expect(screen.queryByText(/Developer identification/)).not.toBeInTheDocument();
  });

  it('restores System Artwork from saved settings and offers a lightweight preview', async () => {
    render(<MemoryRouter initialEntries={['/settings?tab=frontend']}><AdminSettings /></MemoryRouter>);
    expect(await screen.findByText('Touch Control Style')).toBeVisible();
    expect(await screen.findByText('System Artwork', { exact: true })).toBeVisible();
    expect(screen.getByRole('link', { name: 'Preview' })).toHaveAttribute('href', '/controller-art-preview.html');
  });
  it('lets the subfolder system list expand with the page instead of an inner scroller', async () => {
    const { container } = render(
      <MemoryRouter initialEntries={['/settings?tab=library']}><AdminSettings /></MemoryRouter>,
    );
    expect(await screen.findByText('Scan Subfolders for Specific Systems')).toBeInTheDocument();
    const list = container.querySelector('[data-subfolder-system-list]');
    expect(list).toBeInTheDocument();
    expect(list).not.toHaveClass('max-h-48', 'overflow-y-auto');
    expect(within(list as HTMLElement).getByRole('button', { name: 'Neo Geo' })).toBeInTheDocument();
    expect(list).toHaveTextContent('Neo Geo CD');
    expect(list).not.toHaveTextContent('Neo Geo MVS');
  });

  it('opens RetroAchievements management directly from the achievements query tab', async () => {
    render(
      <MemoryRouter initialEntries={['/settings?tab=achievements']}>
        <AdminSettings />
      </MemoryRouter>,
    );

    expect(screen.getByRole('tab', { name: 'Achievements' })).toHaveAttribute('data-state', 'active');
    expect(await screen.findByRole('heading', { name: 'RetroAchievements' })).toBeVisible();
    expect(screen.getByLabelText('Enable qualified RetroAchievements runtimes')).toBeVisible();
    const options = within(screen.getByRole('group', { name: 'Achievement popups' }));
    expect(options.getByText('Detailed')).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(options.getByText('Compact'));
    expect(options.getByText('Compact')).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(options.getByText('Off'));
    expect(options.getByText('Off')).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByLabelText('Enable qualified RetroAchievements runtimes')).toHaveAttribute('aria-checked', 'true');
    expect(screen.queryByRole('heading', { name: 'ScreenScraper.fr' })).not.toBeInTheDocument();
  });

  it('keeps native display controls in Configs, not the emulator package settings', async () => {
    render(
      <MemoryRouter initialEntries={['/settings?tab=cores']}><AdminSettings /></MemoryRouter>,
    );
    expect(await screen.findByText('Core Release Lane')).toBeVisible();
    expect(screen.queryByText('PlayStation 2 Desktop')).not.toBeInTheDocument();
    expect(screen.queryByText('PlayStation 3 Desktop')).not.toBeInTheDocument();
    expect(screen.queryByText('Xbox Desktop')).not.toBeInTheDocument();
  });
});
