import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AdminAuthProvider } from '@/lib/admin-auth';
import { ADMIN_RETRO_PHRASES } from '@/lib/retroPhrases';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function requestPath(input: RequestInfo | URL): string {
  const raw = input instanceof Request ? input.url : String(input);
  return new URL(raw, window.location.origin).pathname;
}

beforeEach(() => {
  vi.spyOn(Math, 'random').mockReturnValue(0);
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('AdminAuthProvider management login', () => {
  it('keeps the Retro Paradise scene while checking the admin session', () => {
    vi.stubGlobal('fetch', vi.fn(() => new Promise(() => {})));
    render(<AdminAuthProvider><div>Console</div></AdminAuthProvider>);
    expect(screen.getByRole('status')).toHaveTextContent('Opening management console');
    expect(screen.getByAltText('EmuHub')).toHaveAttribute('src', '/retro-paradise-lockup.webp');
    expect(screen.getByRole('main')).toHaveClass('retro-login-scene');
    expect(screen.queryByText('Console')).not.toBeInTheDocument();
  });

  it('renders the EmuHub login presentation and opens the authenticated console with a same-origin POST', async () => {
    let loginRequest: { input: RequestInfo | URL; init?: RequestInit } | null = null;
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const path = requestPath(input);
      if (path === '/api/admin/accounts/bootstrap') {
        return jsonResponse({ bootstrapRequired: false });
      }
      if (path === '/api/admin/accounts/session') return jsonResponse({ error: 'Not authenticated' }, 401);
      if (path === '/api/admin/accounts/refresh') return jsonResponse({ error: 'No refresh session' }, 401);
      if (path === '/api/admin/accounts/login') {
        loginRequest = { input, init };
        return jsonResponse({
          user: {
            id: 'admin-1',
            username: 'gr33k',
            nickname: 'Retro Admin',
            role: 'admin',
            status: 'active',
          },
        });
      }
      throw new Error(`Unexpected request: ${path}`);
    });
    vi.stubGlobal('fetch', fetchMock);

    const { container } = render(
      <AdminAuthProvider>
        <div>Authenticated management console</div>
      </AdminAuthProvider>,
    );

    expect(await screen.findByRole('heading', { name: 'Welcome to Retro Paradise' })).toBeInTheDocument();
    expect(screen.getByText(ADMIN_RETRO_PHRASES[0])).toBeVisible();
    expect(ADMIN_RETRO_PHRASES.filter((phrase) => screen.queryAllByText(phrase).length > 0)).toEqual([ADMIN_RETRO_PHRASES[0]]);
    expect(screen.getByRole('heading', { name: 'Sign in to EmuHub' })).toBeInTheDocument();
    expect(screen.getByRole('img', { name: 'EmuHub' })).toHaveAttribute('src', '/retro-paradise-lockup.webp');

    expect(container).not.toHaveTextContent(/HttpOnly/i);
    expect(container).not.toHaveTextContent(/same-origin mutation/i);
    expect(container).not.toHaveTextContent(/Secure management plane/i);
    expect(container).not.toHaveTextContent(/Your library/i);

    const username = screen.getByLabelText('Username');
    const password = screen.getByLabelText('Password');
    const submit = screen.getByRole('button', { name: 'Sign in to EmuHub' });
    expect(username).toHaveAttribute('autocomplete', 'username');
    expect(password).toHaveAttribute('type', 'password');
    expect(password).toHaveAttribute('autocomplete', 'current-password');
    expect(submit).toBeDisabled();

    fireEvent.click(screen.getByRole('button', { name: 'Show password' }));
    expect(password).toHaveAttribute('type', 'text');
    expect(screen.getByRole('button', { name: 'Hide password' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Hide password' }));
    expect(password).toHaveAttribute('type', 'password');

    fireEvent.change(username, { target: { value: '  gr33k  ' } });
    fireEvent.change(password, { target: { value: 'correct horse battery staple' } });
    expect(submit).toBeEnabled();
    fireEvent.click(submit);

    expect(await screen.findByText('Authenticated management console')).toBeInTheDocument();
    expect(loginRequest).not.toBeNull();
    const recorded = loginRequest as unknown as { input: RequestInfo | URL; init?: RequestInit };
    expect(requestPath(recorded.input)).toBe('/api/admin/accounts/login');
    expect(new URL(String(recorded.input), window.location.origin).origin).toBe(window.location.origin);
    expect(recorded.init).toMatchObject({
      method: 'POST',
      cache: 'no-store',
      credentials: 'same-origin',
    });
    expect(new Headers(recorded.init?.headers).get('Content-Type')).toBe('application/json');
    expect(JSON.parse(String(recorded.init?.body))).toEqual({
      username: 'gr33k',
      password: 'correct horse battery staple',
      deviceName: 'EmuHub Management Console',
    });
  });

  it('keeps first-administrator setup visibly separate and blocks mismatched passwords', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const path = requestPath(input);
      if (path === '/api/admin/accounts/bootstrap') {
        return jsonResponse({
          bootstrapRequired: true,
          bootstrapTokenFile: '/config/secrets/account-bootstrap.token',
        });
      }
      throw new Error(`Unexpected request: ${path}`);
    });
    vi.stubGlobal('fetch', fetchMock);

    render(
      <AdminAuthProvider>
        <div>Authenticated management console</div>
      </AdminAuthProvider>,
    );

    expect(await screen.findByRole('heading', { name: 'Set up EmuHub' })).toBeInTheDocument();
    expect(screen.getByLabelText('One-time setup code')).toBeInTheDocument();
    expect(screen.getByText('/config/secrets/account-bootstrap.token')).toBeInTheDocument();
    expect(screen.getByLabelText('Display name')).toBeInTheDocument();
    expect(screen.getByLabelText('Confirm password')).toBeInTheDocument();

    const createButton = screen.getByRole('button', { name: 'Create administrator' });
    fireEvent.change(screen.getByLabelText('One-time setup code'), { target: { value: 'one-time-token' } });
    fireEvent.change(screen.getByLabelText('Username'), { target: { value: 'first-admin' } });
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'long-password' } });
    fireEvent.change(screen.getByLabelText('Confirm password'), { target: { value: 'different-password' } });

    expect(screen.getByText('Passwords do not match.')).toBeInTheDocument();
    expect(createButton).toBeDisabled();

    fireEvent.change(screen.getByLabelText('Confirm password'), { target: { value: 'long-password' } });
    await waitFor(() => expect(screen.queryByText('Passwords do not match.')).not.toBeInTheDocument());
    expect(createButton).toBeEnabled();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
