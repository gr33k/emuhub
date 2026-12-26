import { act, cleanup, fireEvent, render, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import Netplay from './Netplay';

const mocks = vi.hoisted(() => ({ accountFetch: vi.fn(), navigate: vi.fn(), search: '' }));
vi.mock('@/lib/account', () => ({ useAccount: () => ({ user: { id: 'player' }, accountFetch: mocks.accountFetch }) }));
vi.mock('react-router-dom', () => ({ useNavigate: () => mocks.navigate, useLocation: () => ({ hash: '#room=room-123', search: mocks.search }), Link: ({ children }: { children: React.ReactNode }) => <a>{children}</a> }));
afterEach(() => { cleanup(); vi.clearAllMocks(); mocks.search = ''; });

it('gates the embedded runtime on admission and accepts only its same-origin ready/exit messages', async () => {
  mocks.accountFetch.mockResolvedValue({ ok: true, json: async () => ({ enabled: true }) });
  const { getByTitle, getByText } = render(<Netplay />);
  const frame = await waitFor(() => getByTitle('EmuHub player lobby') as HTMLIFrameElement);
  await act(async () => {}); // Flush admission's message-listener effect before simulating the iframe.
  expect(frame.getAttribute('src')).toBe('/api/netplay/qualification?embedded=1#room=room-123');
  expect(frame).toHaveClass('invisible');
  fireEvent(window, new MessageEvent('message', { origin: 'https://untrusted.test', source: frame.contentWindow, data: { type: 'emuhub-netplay-ready' } }));
  expect(getByText('Opening player lobby...')).toBeTruthy();
  fireEvent(window, new MessageEvent('message', { origin: window.location.origin, source: frame.contentWindow, data: { type: 'emuhub-netplay-ready' } }));
  expect(frame).not.toHaveClass('invisible');
  fireEvent(window, new MessageEvent('message', { origin: window.location.origin, source: window, data: { type: 'emuhub-netplay-exit' } }));
  expect(mocks.navigate).not.toHaveBeenCalled();
  fireEvent(window, new MessageEvent('message', { origin: window.location.origin, source: frame.contentWindow, data: { type: 'emuhub-netplay-exit' } }));
  expect(mocks.navigate).toHaveBeenCalledWith('/');
});

it('shows service errors instead of mounting an unavailable core', async () => {
  mocks.accountFetch.mockResolvedValue({ ok: false, json: async () => ({ error: 'Netplay is not enabled.' }) });
  const { findByRole, queryByTitle } = render(<Netplay />);
  expect(await findByRole('alert')).toHaveTextContent('Netplay is not enabled.');
  expect(queryByTitle('EmuHub player lobby')).toBeNull();
});

it('preserves wheel selection into the isolated lobby without using untrusted frame parameters', async () => {
  mocks.search = '?system=arcade&game=mk2&embedded=evil';
  mocks.accountFetch.mockResolvedValue({ ok: true, json: async () => ({ enabled: true }) });
  const { getByTitle } = render(<Netplay />);
  const frame = await waitFor(() => getByTitle('EmuHub player lobby') as HTMLIFrameElement);
  expect(frame.getAttribute('src')).toBe('/api/netplay/qualification?embedded=1&system=arcade&game=mk2#room=room-123');
});
