// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ScummVMPlayerTools } from '@/components/player/ScummVMPlayerTools';

afterEach(() => {
  cleanup();
});

describe('ScummVMPlayerTools', () => {
  it('exposes native menus without claiming unsupported state or cheat support', () => {
    const onCommand = vi.fn();
    render(
      <ScummVMPlayerTools
        syncState={{ status: 'ready', message: 'Native saves ready.' }}
        mouseCaptureEnabled
        onCommand={onCommand}
        onMouseCaptureChange={() => {}}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: /player tools/i }));
    expect(screen.getByText(/save states, rewind, achievements, and cheats are not supported/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /save \/ load/i }));
    expect(onCommand).toHaveBeenCalledWith('global-menu');
    expect(screen.getByRole('button', { name: /player tools/i })).toHaveAttribute('aria-expanded', 'false');

    expect(screen.queryByText(/visual filter/i)).not.toBeInTheDocument();
  });

  it('routes keyboard, mouse, sync, and fullscreen controls through explicit commands', () => {
    const onCommand = vi.fn();
    const onMouseCaptureChange = vi.fn();
    render(
      <ScummVMPlayerTools
        syncState={{ status: 'synced', message: 'Native saves synced.' }}
        mouseCaptureEnabled
        onCommand={onCommand}
        onMouseCaptureChange={onMouseCaptureChange}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: /player tools/i }));
    fireEvent.click(screen.getByRole('button', { name: /virtual keyboard/i }));
    fireEvent.click(screen.getByRole('button', { name: /mouse capture/i }));
    fireEvent.click(screen.getByRole('button', { name: /sync saves now/i }));
    fireEvent.click(screen.getByRole('button', { name: /fullscreen/i }));
    expect(onMouseCaptureChange).toHaveBeenCalledWith(false);
    expect(onCommand.mock.calls.map(([command]) => command)).toEqual([
      'virtual-keyboard',
      'sync-saves',
      'fullscreen',
    ]);
  });
});
