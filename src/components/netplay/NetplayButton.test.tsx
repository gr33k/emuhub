import { act, cleanup, fireEvent, render } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { NetplayButton } from './NetplayButton';

const navigate = vi.hoisted(() => vi.fn());
vi.mock('react-router-dom', () => ({ useNavigate: () => navigate }));
vi.mock('@/lib/clientPerformance', () => ({ getClientRuntimeProfile: () => ({ family: 'web' }) }));
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.useRealTimers(); navigate.mockClear(); });

it('opens the integrated lobby without requesting netplay in the background', () => {
  const fetch = vi.spyOn(window, 'fetch');
  const { getByRole } = render(<NetplayButton />);
  expect(fetch).not.toHaveBeenCalled();
  fireEvent.click(getByRole('button', { name: /Netplay/ }));
  expect(navigate).toHaveBeenCalledWith('/netplay');
});

it('carries the active wheel game through mouse and keyboard entry with a star-sized graphic', () => {
  const { getByRole } = render(<NetplayButton systemId="nes" gameId="Super Mario Bros. 3 (USA) (Rev A)" />);
  const button = getByRole('button', { name: 'Netplay' });
  expect(button).toHaveClass('h-10', 'w-10');
  expect(button.querySelector('img')).toHaveAttribute('width', '28');
  fireEvent.click(button);
  const url = new URL(navigate.mock.calls[0][0], 'https://emuhub.tv');
  expect(url.searchParams.get('system')).toBe('nes');
  expect(url.searchParams.get('game')).toBe('Super Mario Bros. 3 (USA) (Rev A)');
  fireEvent.keyDown(window, { key: 'n' });
  expect(navigate.mock.calls[1][0]).toBe(navigate.mock.calls[0][0]);
});

it('matches the account control height on the system wheel without enlarging the game-wheel button', () => {
  const { getByRole } = render(<NetplayButton accountBar />);
  expect(getByRole('button', { name: 'Netplay' })).toHaveClass('h-11', 'w-11');
});

it('supports N without intercepting typed text or disabled search', () => {
  const { getByRole, rerender } = render(<><NetplayButton /><input aria-label="Search" /></>);
  fireEvent.keyDown(getByRole('textbox'), { key: 'n' });
  expect(navigate).not.toHaveBeenCalled();
  fireEvent.keyDown(window, { key: 'n' });
  expect(navigate).toHaveBeenCalledTimes(1);
  rerender(<NetplayButton enabled={false} />);
  fireEvent.keyDown(window, { key: 'n' });
  expect(navigate).toHaveBeenCalledTimes(1);
});

it('requires a released controller before X opens Netplay and cleans up polling', () => {
  vi.useFakeTimers();
  let pressed = true;
  const getPads = vi.fn(() => [{ connected: true, axes: [0, 0], buttons: Array.from({ length: 17 }, (_, index) => ({ pressed: index === 2 && pressed, value: index === 2 && pressed ? 1 : 0 })) }]);
  Object.defineProperty(navigator, 'getGamepads', { configurable: true, value: getPads });
  const { unmount } = render(<NetplayButton />);
  act(() => vi.advanceTimersByTime(80));
  expect(navigate).not.toHaveBeenCalled();
  pressed = false; act(() => vi.advanceTimersByTime(80));
  pressed = true; act(() => vi.advanceTimersByTime(240));
  expect(navigate).toHaveBeenCalledTimes(1);
  unmount(); getPads.mockClear(); act(() => vi.advanceTimersByTime(1000));
  expect(getPads).not.toHaveBeenCalled();
});
