import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import ThemePromptGenerator from './ThemePromptGenerator';

describe('Theme Editor prompt dialog', () => {
  beforeEach(() => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: true,
      json: async () => [{ id: 'nes', firstReleaseYear: 1983 }],
    }));
  });
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it('opens for the selected system and switches among all three prompt types', async () => {
    render(
      <ThemePromptGenerator
        systemId="nes"
        systemName="NES"
        availableReferences={{ backgrounds: true, logos: true, videos: true }}
        onDownloadReference={vi.fn()}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Create prompt' }));
    await waitFor(() => expect(screen.getByLabelText('Release era / year')).toHaveValue('1985'));
    expect((screen.getByLabelText('Your prompt') as HTMLTextAreaElement).value).toContain('left of center');
    fireEvent.click(screen.getByRole('button', { name: 'Wheel logo' }));
    expect((screen.getByLabelText('Your prompt') as HTMLTextAreaElement).value).toContain('transparent PNG');
    fireEvent.click(screen.getByRole('button', { name: 'Video' }));
    expect((screen.getByLabelText('Your prompt') as HTMLTextAreaElement).value).toContain('boot/logo sequence');
  });
});
