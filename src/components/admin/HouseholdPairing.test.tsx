import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import HouseholdPairing from './HouseholdPairing';

const root = '/api/admin/accounts/household';
const home = {
  settings: { pickerEnabled: true, nativeLanEasyLogin: false }, easyLoginBlocker: null,
  profiles: ['Ada', 'Bo', 'Cleo', 'Drew'].map((username, i) => ({
    id: String(i), username, householdVisible: i !== 2, status: 'active', mustChangePassword: i === 3,
  })),
};
const response = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

it('lists only eligible players for approval, cancels without writes, then confirms a scoped update', async () => {
  const fetch = vi.fn().mockResolvedValueOnce(response(home)).mockResolvedValueOnce(response({}))
    .mockResolvedValueOnce(response({ ...home, settings: { ...home.settings, nativeLanEasyLogin: true } }));
  vi.stubGlobal('fetch', fetch);
  render(<HouseholdPairing policyPending={false} />);
  expect(await screen.findByText('Household players (2 eligible)')).toBeVisible();
  const toggle = () => screen.getByRole('switch', { name: 'Password-free PS5 pairing' });
  fireEvent.click(toggle());
  expect(screen.getByRole('alertdialog')).toHaveTextContent('Ada, Bo');
  expect(screen.getByRole('alertdialog')).not.toHaveTextContent(/Cleo|Drew/);
  fireEvent.click(screen.getByText('Cancel'));
  expect(fetch).toHaveBeenCalledTimes(1);
  fireEvent.click(toggle());
  fireEvent.click(screen.getByText('Confirm'));
  await waitFor(() => expect(toggle()).toBeChecked());
  expect(fetch.mock.calls[1][0]).toBe(root + '/settings');
  expect(fetch.mock.calls[1][1].method).toBe('PUT');
  expect(JSON.parse(fetch.mock.calls[1][1].body)).toEqual({ nativeLanEasyLogin: true, expectedPlayerIds: ['0', '1'] });
  expect(fetch).toHaveBeenCalledTimes(3);
});

it('requires saved policy and displays blockers without enabling enrollment', async () => {
  const fetch = vi.fn().mockResolvedValueOnce(response({ ...home, easyLoginBlocker: 'Require PS5 sign-in is on' }));
  vi.stubGlobal('fetch', fetch);
  const view = render(<HouseholdPairing policyPending />);
  expect(fetch).not.toHaveBeenCalled();
  view.rerender(<HouseholdPairing policyPending={false} />);
  expect(await screen.findByText('Require PS5 sign-in is on')).toBeVisible();
  expect(screen.getByRole('switch', { name: 'Password-free PS5 pairing' })).toBeDisabled();
});

it('changes only the chosen profile after confirmation and reloads eligibility', async () => {
  const fetch = vi.fn().mockResolvedValueOnce(response(home))
    .mockResolvedValueOnce(response({})).mockResolvedValueOnce(response({ ...home,
      profiles: home.profiles.map(p => ({ ...p, householdVisible: true })),
    }));
  vi.stubGlobal('fetch', fetch);
  render(<HouseholdPairing policyPending={false} />);
  fireEvent.click(await screen.findByText('Household players (2 eligible)'));
  fireEvent.click(screen.getByRole('switch', { name: 'Show Cleo' }));
  expect(fetch).toHaveBeenCalledTimes(1);
  fireEvent.click(screen.getByText('Confirm'));
  expect(await screen.findByText('Household players (3 eligible)')).toBeVisible();
  expect(fetch.mock.calls[1][0]).toBe(root + '/profiles/2');
  expect(JSON.parse(fetch.mock.calls[1][1].body)).toEqual({ visible: true });
});

it('rechecks rejected changes instead of showing success', async () => {
  const fetch = vi.fn().mockResolvedValueOnce(response(home))
    .mockResolvedValueOnce(response({ error: 'Players changed' }, 409)).mockResolvedValueOnce(response(home));
  vi.stubGlobal('fetch', fetch);
  render(<HouseholdPairing policyPending={false} />);
  fireEvent.click(await screen.findByRole('switch', { name: 'Password-free PS5 pairing' }));
  fireEvent.click(screen.getByText('Confirm'));
  expect(await screen.findByRole('alert')).toHaveTextContent('Players changed');
  expect(await screen.findByRole('switch', { name: 'Password-free PS5 pairing' })).not.toBeChecked();
});

it('can disable a paused registration policy without touching any grants', async () => {
  const fetch = vi.fn().mockResolvedValueOnce(response({ ...home,
    settings: { pickerEnabled: true, nativeLanEasyLogin: true }, easyLoginBlocker: 'Unavailable' }))
    .mockResolvedValueOnce(response({})).mockResolvedValueOnce(response(home));
  vi.stubGlobal('fetch', fetch);
  render(<HouseholdPairing policyPending={false} />);
  fireEvent.click(await screen.findByRole('switch', { name: 'Password-free PS5 pairing' }));
  fireEvent.click(screen.getByText('Confirm'));
  await waitFor(() => expect(fetch).toHaveBeenCalledTimes(3));
  expect(JSON.parse(fetch.mock.calls[1][1].body)).toEqual({ nativeLanEasyLogin: false });
});
