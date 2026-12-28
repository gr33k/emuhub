import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import '@/test/setup';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it } from 'vitest';
import Help from './Help';

afterEach(cleanup);

describe('System controls artwork', () => {
  it('loads only the selected system on the controls tab and preserves it across input views', async () => {
    render(<MemoryRouter><Help /></MemoryRouter>);
    expect(document.querySelector('.help-system-picture')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('tab', { name: 'System controls' }));
    expect(screen.getByRole('combobox', { name: 'System' })).toHaveTextContent('Game Boy');
    expect(screen.getByRole('combobox', { name: 'System' }).querySelector('img')).toHaveAttribute('src', '/default-theme/icons/gb.png');
    const picture = await screen.findByRole('img', { name: 'Game Boy' });
    expect(picture).toHaveAttribute('src', '/help-systems/gb.png');
    fireEvent.click(screen.getByRole('button', { name: 'Gamepad' }));
    expect(picture).toBeVisible();
    expect(screen.getByRole('img', { name: /8BitDo SN30 Pro button positions/ })).toBeVisible();
  });

  it('focuses the typed system before Enter and resets the prior core', async () => {
    const original = HTMLElement.prototype.scrollIntoView;
    HTMLElement.prototype.scrollIntoView = () => {};
    try {
      render(<MemoryRouter initialEntries={['/help?system=psx&core=pcsx_rearmed']}><Help /></MemoryRouter>);
      const picker = screen.getByRole('combobox', { name: 'System' });
      fireEvent.keyDown(picker, { key: 'Enter' });
      const gameBoy = await screen.findByRole('option', { name: 'Game Boy' });
      expect(gameBoy.querySelector('img')).toHaveAttribute('src', '/default-theme/icons/gb.png');
      for (const key of 'game boy') fireEvent.keyDown(document.activeElement!, { key });
      expect(gameBoy).toHaveFocus();
      fireEvent.keyDown(gameBoy, { key: 'Enter' });
      expect(picker).toHaveTextContent('Game Boy');
      expect(screen.getByRole('img', { name: 'Game Boy' })).toHaveAttribute('src', '/help-systems/gb.png');
      expect(screen.getByRole('combobox', { name: 'Core' })).not.toHaveValue('pcsx_rearmed');
    } finally {
      HTMLElement.prototype.scrollIntoView = original;
    }
  });

  it('uses the linked system and keeps its name when artwork is unavailable', async () => {
    render(<MemoryRouter initialEntries={['/help?system=psx']}><Help /></MemoryRouter>);
    const picture = await screen.findByRole('img', { name: 'PlayStation' });
    expect(picture).toHaveAttribute('src', '/default-theme/main/corners/psx.png');
    fireEvent.error(picture);
    expect(picture).not.toBeInTheDocument();
    expect(document.querySelector('.help-system-picture')).toHaveTextContent('PlayStation');
    expect(screen.getByRole('combobox', { name: 'System' })).toHaveTextContent('PlayStation');
    expect(screen.getByRole('combobox', { name: 'Core' })).toBeVisible();
  });

  it.each(['fds', 'lynx', 'segaGG', 'gb', 'gbc', 'gba', 'dreamcast'])('shows the %s device without wheel art', id => {
    render(<MemoryRouter initialEntries={['/help?system=' + id]}><Help /></MemoryRouter>);
    expect(document.querySelector('.help-system-corner')).toHaveAttribute('src', '/help-systems/' + id + '.png');
  });

  it('shows the PC for DOOM without changing the selected system', async () => {
    render(<MemoryRouter initialEntries={['/help?system=doom']}><Help /></MemoryRouter>);
    expect(await screen.findByRole('img', { name: 'PC' })).toHaveAttribute('src', '/default-theme/main/corners/dos.png');
    expect(screen.getByRole('combobox', { name: 'System' })).toHaveTextContent('DOOM');
  });
});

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
