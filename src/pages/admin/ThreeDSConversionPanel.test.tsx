// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import { afterEach, describe, expect, it, vi } from 'vitest';
import ThreeDSConversionPanel from '@/pages/admin/ThreeDSConversionPanel';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('3DS preparation choices', () => {
  it('does not show a false empty inventory while the first status request is pending', async () => {
    let finishRequest!: (value: { ok: boolean; json: () => Promise<unknown> }) => void;
    const fetchMock = vi.fn(() => new Promise<{ ok: boolean; json: () => Promise<unknown> }>(resolve => { finishRequest = resolve; }));
    vi.stubGlobal('fetch', fetchMock);

    render(<ThreeDSConversionPanel scanVersion={null} />);
    expect(screen.getByText('Checking 3DS files…')).toBeInTheDocument();
    expect(screen.queryByText('0/0 ready')).not.toBeInTheDocument();
    expect(screen.queryByText('Scan Nintendo 3DS games first.')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Prepare pending (0)' })).toBeDisabled();

    finishRequest({
      ok: true,
      json: async () => ({ success: true, games: [{ gameKey: 'game', title: 'Ready title', sourceFile: 'Ready.3ds', state: 'ready' }], job: { status: 'idle', completed: 0, total: 0 } }),
    });
    expect(await screen.findByText('1/1 ready')).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('does not prepare a detected GBA Virtual Console package in bulk or individually', async () => {
    const games = [
      { gameKey: 'gba-vc', title: 'GBA VC', sourceFile: 'GBA VC.cia', state: 'unsupported', message: 'GBA Virtual Console titles cannot run in this core.' },
      { gameKey: 'compressed', title: 'Compressed title', sourceFile: 'Compressed.zcia', state: 'unsupported', message: 'Compressed format is not prepared for browser play.' },
      { gameKey: 'native-3ds', title: 'Native 3DS', sourceFile: 'Native.cia', state: 'package' },
    ];
    const fetchMock = vi.fn(async (_url: string, options?: RequestInit) => ({
      ok: true,
      json: async () => options?.method === 'POST'
        ? { success: true, job: { status: 'idle', completed: 0, total: 1 } }
        : { success: true, games, job: { status: 'idle', completed: 0, total: 0 } },
    }));
    vi.stubGlobal('fetch', fetchMock);

    render(<ThreeDSConversionPanel scanVersion={null} />);
    expect(await screen.findByText('Game files')).toBeInTheDocument();
    fireEvent.click(screen.getByText('Game files'));
    expect(screen.getByText('GBA VC')).toBeInTheDocument();
    expect(screen.getByText('GBA Virtual Console titles cannot run in this core.')).toBeInTheDocument();
    expect(screen.getByText('Compressed title')).toBeInTheDocument();
    expect(screen.getByText('Unsupported format')).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: 'Prepare', exact: true })).toHaveLength(1);

    fireEvent.click(screen.getByRole('button', { name: 'Prepare pending (1)' }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledWith(
      expect.stringContaining('/api/admin/3ds-decryption'),
      expect.objectContaining({ method: 'POST' }),
    ));
    const post = fetchMock.mock.calls.find(([, options]) => options?.method === 'POST');
    expect(JSON.parse(String(post?.[1]?.body))).toEqual({ gameKeys: ['native-3ds'] });
  });
});
