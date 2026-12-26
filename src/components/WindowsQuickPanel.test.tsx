import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import '@/test/setup';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, expect, it, vi } from 'vitest';
import { WindowsQuickPanel } from './WindowsQuickPanel';

const quitDesktopApp = vi.hoisted(() => vi.fn(() => Promise.resolve()));
vi.mock('@/lib/desktopNativeBridge', () => ({
  openDesktopSettings: vi.fn(),
  quitDesktopApp,
}));
vi.mock('@/lib/account', () => ({
  useAccount: () => ({ accountFetch: vi.fn(), user: null }),
}));

afterEach(() => { cleanup(); quitDesktopApp.mockClear(); });

it('keeps the menu toggle usable and requires an explicit Yes before quitting', async () => {
  render(<MemoryRouter><WindowsQuickPanel /></MemoryRouter>);

  fireEvent.click(screen.getByRole('button', { name: 'Open desktop panel' }));
  expect(screen.getByRole('button', { name: 'Close desktop panel' })).toHaveAttribute('aria-expanded', 'true');
  fireEvent.click(screen.getByRole('button', { name: 'Close desktop panel' }));
  expect(screen.queryByRole('button', { name: 'Quit EmuHub' })).not.toBeInTheDocument();

  fireEvent.click(screen.getByRole('button', { name: 'Open desktop panel' }));
  fireEvent.click(screen.getByRole('button', { name: 'Quit EmuHub' }));
  expect(screen.getByRole('alertdialog')).toBeInTheDocument();
  expect(quitDesktopApp).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'No, stay here' }));
  expect(quitDesktopApp).not.toHaveBeenCalled();

  fireEvent.click(screen.getByRole('button', { name: 'Quit EmuHub' }));
  fireEvent.click(screen.getByRole('button', { name: 'Yes, quit' }));
  await waitFor(() => expect(quitDesktopApp).toHaveBeenCalledTimes(1));
});
