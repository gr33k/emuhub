// @vitest-environment jsdom
import { afterEach, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import PlatformIcon from './PlatformIcon';

afterEach(cleanup);

it('uses the shared versioned PS3 icon and leaves other icons unfiltered', () => {
  render(<><PlatformIcon systemId="ps3" /><PlatformIcon systemId="snes" /></>);
  expect(screen.getByAltText('ps3').getAttribute('src')).toMatch(/ps3\.png\?v=screenscraper-59-console-20261002$/);
  expect(screen.getByAltText('snes').style.filter).toBe('');
});

it('improves contrast only for the two dark Quake marks', () => {
  render(<><PlatformIcon systemId="quake" /><PlatformIcon systemId="quake2" /></>);
  expect(screen.getByAltText('quake').style.filter).toContain('brightness(1.8)');
  expect(screen.getByAltText('quake2').style.filter).toContain('brightness(2.8)');
});

it('requests compact system icons before their rows scroll into view', () => {
  render(<PlatformIcon systemId="nes" />);
  expect(screen.getByAltText('nes')).toHaveAttribute('loading', 'eager');
  expect(screen.getByAltText('nes')).toHaveAttribute('decoding', 'async');
});

it('allows offscreen Admin list icons to load lazily without changing the default', () => {
  render(<><PlatformIcon systemId="nes" loading="lazy" /><PlatformIcon systemId="snes" /></>);
  expect(screen.getByAltText('nes')).toHaveAttribute('loading', 'lazy');
  expect(screen.getByAltText('snes')).toHaveAttribute('loading', 'eager');
});

it('falls back to bundled art after a failed icon request and resets for another system', () => {
  const { rerender } = render(<PlatformIcon systemId="ps3" />);
  fireEvent.error(screen.getByAltText('ps3'));
  expect(screen.getByAltText('ps3')).toHaveAttribute('src', '/default-theme/icons/ps3.png');
  rerender(<PlatformIcon systemId="switch" />);
  expect(screen.getByAltText('switch').getAttribute('src')).toContain('switch.png');
  fireEvent.error(screen.getByAltText('switch'));
  expect(screen.queryByAltText('switch')).toBeNull();
});
