import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import '@/test/setup';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it } from 'vitest';
import Help from './Help';

afterEach(cleanup);

describe('Help branding and project information', () => {
  it('uses the Retro Paradise lockup, project links, and independent-project credits', () => {
    render(<MemoryRouter><Help /></MemoryRouter>);

    expect(screen.getByRole('link', { name: 'EmuHub home' }).querySelector('img'))
      .toHaveAttribute('src', '/retro-paradise-lockup.webp');
    expect(screen.getByRole('tab', { name: 'Menu controls' }).querySelector('[data-help-glyph="pad"]'))
      .toBeInTheDocument();

    fireEvent.click(screen.getByRole('tab', { name: 'About' }));
    expect(screen.getByRole('heading', { name: 'Play Anywhere. Play Forever.' })).toBeVisible();

    expect(screen.getByRole('link', { name: /Project on GitHub/ }))
      .toHaveAttribute('href', 'https://github.com/gr33k/emuhub');
    expect(screen.getByRole('link', { name: /EmuHub.tv/ }))
      .toHaveAttribute('href', 'https://emuhub.tv/');
    expect(screen.getByRole('link', { name: /Guides & docs/ }))
      .toHaveAttribute('href', 'https://github.com/gr33k/emuhub/blob/main/docs/public-wiki/Home.md');
    expect(screen.getByRole('link', { name: /ScreenScraper.fr/ }))
      .toHaveAttribute('href', 'https://www.screenscraper.fr/');
    expect(screen.getByRole('link', { name: /EmulatorJS/ })).toBeVisible();
    expect(screen.getByRole('link', { name: /RetroAchievements/ })).toBeVisible();
    expect(screen.getByText(/No games, ROMs, disc images, BIOS, firmware/)).toBeVisible();
  });

  it('matches the browser game menu while retaining controller guidance', () => {
    render(<MemoryRouter><Help /></MemoryRouter>);
    expect(screen.getByRole('img', { name: /8BitDo SN30 Pro button positions/ })).toBeVisible();
    fireEvent.click(screen.getByRole('tab', { name: 'During a game' }));
    expect(screen.getByText('Resume game')).toBeVisible();
    expect(screen.getByText('Controls & settings')).toBeVisible();
    expect(screen.getByText('Toggle fullscreen')).toBeVisible();
    expect(screen.getByText('Exit to wheel')).toBeVisible();
    expect(screen.getByText(/In-game saves and memory-card saves are separate from save states/)).toBeVisible();
  });

  it('directs private beta reports to the administrator without soliciting files', () => {
    render(<MemoryRouter><Help /></MemoryRouter>);
    fireEvent.click(screen.getByRole('tab', { name: 'Account & app' }));
    expect(screen.getByText(/To report a beta issue, contact your EmuHub administrator/)).toBeVisible();
    expect(screen.queryByRole('link', { name: /Report a beta issue/ })).not.toBeInTheDocument();
    expect(screen.getByText(/Never attach game files, BIOS, or account secrets/)).toBeVisible();
  });
});
