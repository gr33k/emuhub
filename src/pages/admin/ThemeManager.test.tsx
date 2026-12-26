import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import ThemeManager from './ThemeManager';

vi.mock('@/components/ThemeEditor', () => ({
  default: ({ selectedSystem, onSystemChange }: { selectedSystem: string; onSystemChange: (id: string) => void }) => (
    <div>
      <span data-testid="theme-system">{selectedSystem}</span>
      <button onClick={() => onSystemChange('dos')}>Theme DOS</button>
    </div>
  ),
}));
vi.mock('@/components/LayoutEditor', () => ({
  default: ({ systemId, onSystemChange }: { systemId: string; onSystemChange: (id: string) => void }) => (
    <div>
      <span data-testid="layout-system">{systemId}</span>
      <button onClick={() => onSystemChange('nes')}>Layout NES</button>
    </div>
  ),
}));
vi.mock('@/components/PlatformScraper', () => ({
  default: ({ selectedSystem, onSystemChange, onEditLayout }: { selectedSystem: string; onSystemChange: (id: string) => void; onEditLayout: () => void }) => (
    <div>
      <span data-testid="platform-system">{selectedSystem}</span>
      <button onClick={() => onSystemChange('dos')}>Platform DOS</button>
      <button onClick={onEditLayout}>Edit platform layout</button>
    </div>
  ),
}));
vi.mock('@/components/BezelManager', () => ({ default: () => null }));

beforeEach(() => window.sessionStorage.clear());
afterEach(() => cleanup());

describe('theme system selection', () => {
  it('keeps Theme Editor and Layout Editor on the same system in both directions', () => {
    render(<ThemeManager />);
    fireEvent.click(screen.getByRole('button', { name: 'Theme DOS' }));
    fireEvent.mouseDown(screen.getByRole('tab', { name: 'Layout Editor' }), { button: 0 });
    expect(screen.getByTestId('layout-system')).toHaveTextContent('dos');
    fireEvent.click(screen.getByRole('button', { name: 'Layout NES' }));
    fireEvent.mouseDown(screen.getByRole('tab', { name: 'Theme Editor' }), { button: 0 });
    expect(screen.getByTestId('theme-system')).toHaveTextContent('nes');
    expect(window.sessionStorage.getItem('emuhub-theme-selected-system')).toBe('nes');
  });

  it('restores the last system when returning to Themes', () => {
    window.sessionStorage.setItem('emuhub-theme-selected-system', 'dos');
    render(<ThemeManager />);
    expect(screen.getByTestId('theme-system')).toHaveTextContent('dos');
  });

  it('shares the selected platform with Layout Editor and opens placement editing', () => {
    render(<ThemeManager />);
    fireEvent.mouseDown(screen.getByRole('tab', { name: 'Platform Media' }), { button: 0 });
    fireEvent.click(screen.getByRole('button', { name: 'Platform DOS' }));
    fireEvent.click(screen.getByRole('button', { name: 'Edit platform layout' }));
    expect(screen.getByTestId('layout-system')).toHaveTextContent('dos');
  });
});
