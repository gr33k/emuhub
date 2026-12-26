import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { VisitorWorldMap } from './AdminAccess';

const locations = {
  mappedHits: 200,
  mappedVisitors: 5,
  totalLocations: 2,
  countries: 2,
  hotspots: [
    {
      key: 'netherlands-amsterdam',
      label: 'Amsterdam, North Holland, Netherlands',
      country: 'Netherlands',
      region: 'North Holland',
      city: 'Amsterdam',
      latitude: 52.3676,
      longitude: 4.9041,
      hits: 132,
      visitors: 3,
    },
    {
      key: 'united-states-las-vegas',
      label: 'Las Vegas, Nevada, United States',
      country: 'United States',
      region: 'Nevada',
      city: 'Las Vegas',
      latitude: 36.1699,
      longitude: -115.1398,
      hits: 68,
      visitors: 2,
    },
  ],
};

describe('VisitorWorldMap', () => {
  it('renders country geometry and exposes precise hotspot details on hover, focus, and selection', () => {
    render(<VisitorWorldMap locations={locations} />);

    const land = screen.getByTestId('visitor-world-land');
    expect(land.getAttribute('d')?.length).toBeGreaterThan(1_000);
    expect(screen.getByText(/Natural Earth/)).toBeInTheDocument();

    const marker = screen.getByRole('button', { name: /Amsterdam.*132 requests.*3 unique visitors/i });
    const lasVegasMarker = screen.getByRole('button', { name: /Las Vegas.*68 requests.*2 unique visitors/i });
    const markerPoint = marker.getAttribute('transform')?.match(/translate\(([-\d.]+) ([-\d.]+)\)/);
    const lasVegasPoint = lasVegasMarker.getAttribute('transform')?.match(/translate\(([-\d.]+) ([-\d.]+)\)/);
    expect(Number(markerPoint?.[1])).toBeGreaterThan(480);
    expect(Number(markerPoint?.[2])).toBeLessThan(220);
    expect(Number(lasVegasPoint?.[1])).toBeLessThan(480);
    expect(Number(lasVegasPoint?.[2])).toBeLessThan(220);

    fireEvent.mouseEnter(marker);
    let details = screen.getByRole('status');
    expect(within(details).getByText('Amsterdam, North Holland, Netherlands')).toBeInTheDocument();
    expect(within(details).getByText('132')).toBeInTheDocument();
    expect(within(details).getByText('3')).toBeInTheDocument();
    expect(within(details).getByText('66%')).toBeInTheDocument();
    expect(within(details).getByText('52.3676°N, 4.9041°E')).toBeInTheDocument();

    fireEvent.mouseLeave(marker);
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
    fireEvent.focus(marker);
    expect(screen.getByRole('status')).toBeInTheDocument();
    fireEvent.click(marker);
    fireEvent.blur(marker);
    details = screen.getByRole('status');
    expect(within(details).getByText('Amsterdam, North Holland, Netherlands')).toBeInTheDocument();
    expect(marker).toHaveAttribute('aria-pressed', 'true');

    const map = screen.getByRole('group', { name: /World map with 2 approximate visitor locations/i });
    const initialViewBox = map.getAttribute('viewBox');
    expect(initialViewBox).toBe('0 0 960 440');
    expect(screen.getByRole('button', { name: 'Zoom out' })).toBeDisabled();

    fireEvent.click(screen.getByRole('button', { name: 'Zoom in' }));
    expect(map.getAttribute('viewBox')).not.toBe(initialViewBox);
    expect(map.getAttribute('viewBox')).toContain('640');
    expect(screen.getByRole('button', { name: /Reset map zoom, currently 150 percent/i })).toBeEnabled();

    fireEvent.click(screen.getByRole('button', { name: /Reset map zoom/i }));
    expect(map.getAttribute('viewBox')).toBe(initialViewBox);
    expect(screen.getByRole('button', { name: 'Zoom out' })).toBeDisabled();
  });

  it('supports bounded pointer and keyboard panning while shrinking visible markers as zoom increases', () => {
    render(<VisitorWorldMap locations={locations} />);

    const map = screen.getByRole('group', { name: /World map with 2 approximate visitor locations/i });
    const marker = screen.getByRole('button', { name: /Amsterdam.*132 requests.*3 unique visitors/i });
    const dot = screen.getByTestId('visitor-hotspot-dot-netherlands-amsterdam');
    const initialDotRadius = Number(dot.getAttribute('r'));
    const initialViewBox = map.getAttribute('viewBox');

    Object.defineProperty(map, 'getBoundingClientRect', {
      configurable: true,
      value: () => ({
        bottom: 440,
        height: 440,
        left: 0,
        right: 960,
        top: 0,
        width: 960,
        x: 0,
        y: 0,
        toJSON: () => ({}),
      }),
    });

    fireEvent.click(marker);
    fireEvent.click(screen.getByRole('button', { name: 'Zoom in' }));
    const zoomedDotRadius = Number(dot.getAttribute('r'));
    expect(zoomedDotRadius * 1.5).toBeLessThan(initialDotRadius);
    expect(screen.getByText(/Drag to pan/)).toBeInTheDocument();

    const beforePointerPan = map.getAttribute('viewBox')?.split(' ').map(Number) || [];
    fireEvent.pointerDown(map, { button: 0, clientX: 480, clientY: 220, pointerId: 7 });
    fireEvent.pointerMove(map, { clientX: 360, clientY: 220, pointerId: 7 });
    fireEvent.pointerUp(map, { clientX: 360, clientY: 220, pointerId: 7 });
    const afterPointerPan = map.getAttribute('viewBox')?.split(' ').map(Number) || [];
    expect(afterPointerPan[0]).toBeGreaterThan(beforePointerPan[0]);

    fireEvent.click(marker);
    expect(marker).toHaveAttribute('aria-pressed', 'true');

    fireEvent.keyDown(map, { key: 'ArrowLeft' });
    const afterKeyboardPan = map.getAttribute('viewBox')?.split(' ').map(Number) || [];
    expect(afterKeyboardPan[0]).toBeLessThan(afterPointerPan[0]);

    fireEvent.pointerDown(map, { button: 0, clientX: 480, clientY: 220, pointerId: 8 });
    fireEvent.pointerMove(map, { clientX: 5_000, clientY: 220, pointerId: 8 });
    fireEvent.pointerUp(map, { clientX: 5_000, clientY: 220, pointerId: 8 });
    expect(Number(map.getAttribute('viewBox')?.split(' ')[0])).toBe(0);

    fireEvent.keyDown(map, { key: '0' });
    expect(map.getAttribute('viewBox')).toBe(initialViewBox);
    expect(screen.getByText('Scroll to zoom')).toBeInTheDocument();
  });

  it('zooms toward the pointer with the mouse wheel and reaches the 500 percent ceiling', () => {
    render(<VisitorWorldMap locations={locations} />);

    const map = screen.getByRole('group', { name: /World map with 2 approximate visitor locations/i });
    Object.defineProperty(map, 'getBoundingClientRect', {
      configurable: true,
      value: () => ({
        bottom: 440,
        height: 440,
        left: 0,
        right: 960,
        top: 0,
        width: 960,
        x: 0,
        y: 0,
        toJSON: () => ({}),
      }),
    });

    const dispatchWheel = (deltaY: number) => {
      const wheelEvent = new WheelEvent('wheel', {
        bubbles: true,
        cancelable: true,
        clientX: 800,
        clientY: 220,
        deltaY,
      });
      act(() => { map.dispatchEvent(wheelEvent); });
      expect(wheelEvent.defaultPrevented).toBe(true);
    };
    dispatchWheel(-120);
    const pointerZoomViewBox = map.getAttribute('viewBox')?.split(' ').map(Number) || [];
    expect(pointerZoomViewBox[0]).toBeGreaterThan(0);
    expect(pointerZoomViewBox[2]).toBeCloseTo(768);
    expect(screen.getByRole('button', { name: /Reset map zoom, currently 125 percent/i })).toBeEnabled();

    for (let index = 0; index < 10; index += 1) {
      dispatchWheel(-120);
    }
    expect(screen.getByRole('button', { name: /Reset map zoom, currently 500 percent/i })).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Zoom in' })).toBeDisabled();

    fireEvent.wheel(map, { clientX: 800, clientY: 220, deltaY: 120 });
    expect(screen.getByRole('button', { name: /Reset map zoom, currently 400 percent/i })).toBeEnabled();
  });
});
