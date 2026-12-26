import { act, cleanup, fireEvent, render } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { HyperspinWheel } from './HyperspinWheel';
import { isImageLoaded, preloadImages, preloadImagesAndWait } from '@/lib/mediaCache';
import { getWebSystemStatusBadges } from '@/lib/clientSystemAvailability';

vi.mock('@/lib/mediaCache', () => ({ isImageLoaded: vi.fn(() => true), loadImage: async () => true,
  preloadImages: vi.fn(), preloadImagesAndWait: vi.fn(async () => true) }));
const client = vi.hoisted(() => ({ family: 'web' }));
vi.mock('@/lib/clientPerformance', () => ({ getClientRuntimeProfile: () => client }));

beforeEach(() => {
  client.family = 'web';
  vi.mocked(isImageLoaded).mockReset().mockReturnValue(true);
  vi.mocked(preloadImagesAndWait).mockReset().mockResolvedValue(true);
  vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} });
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
});
afterEach(() => { cleanup(); vi.useRealTimers(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

const item = { id: 'arcade', label: 'Arcade', imageUrl: '/logo.png', subtitle: '100 games', badge: 'BETA', badgeTone: 'beta-stamp' as const };
const props = { items: [item], activeIndex: 0, onIndexChange: vi.fn(), onSelect: vi.fn(), enabled: false };

it('keeps visible Windows logos warm without queuing the distant catalog', async () => {
  client.family = 'desktop-windows';
  vi.useFakeTimers();
  const preload = vi.mocked(preloadImages);
  preload.mockClear();
  const items = Array.from({ length: 120 }, (_, index) => ({
    id: `game-${index}`, label: `Game ${index}`, imageUrl: `/logos/${index}.png`,
  }));
  render(<HyperspinWheel {...props} items={items} />);
  await act(async () => { await vi.advanceTimersByTimeAsync(100); });
  expect(preload.mock.calls.some(([, , priority]) => priority === 'urgent')).toBe(true);
  expect(preload.mock.calls.some(([, , priority]) => priority === 'idle')).toBe(false);
});

it('lets Windows scroll over the preview while leaving buttons outside wheel navigation', () => {
  client.family = 'desktop-windows';
  const changed = vi.fn();
  const { container } = render(
    <div className="wheel-screen">
      <div data-testid="preview" />
      <button type="button">Menu</button>
      <HyperspinWheel {...props} enabled onIndexChange={changed} items={[
        item, { ...item, id: 'atari', label: 'Atari' },
      ]} />
    </div>,
  );
  fireEvent.wheel(container.querySelector('button')!, { deltaY: 120 });
  expect(changed).not.toHaveBeenCalled();
  fireEvent.wheel(container.querySelector('[data-testid="preview"]')!, { deltaY: 120 });
  expect(changed).toHaveBeenCalledExactlyOnceWith(1);
});

it('keeps preview scrolling outside the wheel on other clients', () => {
  const changed = vi.fn();
  const { container } = render(
    <div className="wheel-screen">
      <div data-testid="preview" />
      <HyperspinWheel {...props} enabled onIndexChange={changed} items={[
        item, { ...item, id: 'atari', label: 'Atari' },
      ]} />
    </div>,
  );
  fireEvent.wheel(container.querySelector('[data-testid="preview"]')!, { deltaY: 120 });
  expect(changed).not.toHaveBeenCalled();
});

it.each(['ios', 'desktop-windows', 'desktop-macos', 'webos', 'fire-tv', 'android'])(
  'keeps the %s client on its existing letter navigation', family => {
    client.family = family;
    const onIndexChange = vi.fn();
    render(<HyperspinWheel {...props} enabled onIndexChange={onIndexChange} items={[
      { id: '1', label: 'Apple', navigationLabel: 'Apple' },
      { id: '2', label: 'Zebra', navigationLabel: 'Zebra' },
      { id: '3', label: 'Banana', navigationLabel: 'Banana' },
    ]} />);
    fireEvent.keyDown(window, { key: 'PageDown' });
    expect(onIndexChange).toHaveBeenCalledWith(1);
  },
);

it('never shows normalized counts or beta stamps at the unmeasured full-box position', () => {
  const { container, getByAltText, getByText } = render(<HyperspinWheel {...props} normalizeLogoSize />);
  const count = container.querySelector<HTMLElement>('[data-wheel-subtitle]')!;
  expect(count.style.visibility).toBe('hidden');
  expect(getByText('BETA').style.visibility).toBe('hidden');
  const logo = getByAltText('Arcade');
  for (const [key, value] of Object.entries({ complete: true, naturalWidth: 400, naturalHeight: 100, clientWidth: 280, clientHeight: 80 })) {
    Object.defineProperty(logo, key, { configurable: true, value });
  }
  fireEvent.load(logo);
  expect(count.style.visibility).toBe('');
  expect(count.dataset.logoRenderedWidth).toBe('280.0');
  expect(count.style.left).toContain('140px');
  expect(getByText('BETA').style.visibility).toBe('');
});

it.each([
  { label: 'Native', nativeOnly: true, beta: true },
  { label: 'Beta', nativeOnly: false, beta: true },
])('anchors the Web $label-only stamp at the measured lower-right artwork corner', ({ label, nativeOnly, beta }) => {
  const statusItem = { ...item, ...getWebSystemStatusBadges(nativeOnly, beta) };
  const { getByAltText, getByText, container } = render(
    <HyperspinWheel {...props} items={[statusItem]} normalizeLogoSize />,
  );
  expect(container.querySelector('[data-wheel-secondary-badge]')).toBeNull();
  const badge = getByText(label);
  expect(badge.style.visibility).toBe('hidden');
  const logo = getByAltText('Arcade');
  for (const [key, value] of Object.entries({ complete: true, naturalWidth: 400, naturalHeight: 100, clientWidth: 280, clientHeight: 80 })) {
    Object.defineProperty(logo, key, { configurable: true, value });
  }
  fireEvent.load(logo);
  expect(badge.style.visibility).toBe('');
  expect(badge.style.right).toContain('140px');
  expect(badge.style.bottom).toContain('35px');
  expect(badge.style.left).toBe('');
  expect(badge.style.top).toBe('');
});

it('keeps non-Web beta stamps at their existing position', () => {
  client.family = 'desktop-windows';
  const { getByAltText, getByText } = render(<HyperspinWheel {...props} normalizeLogoSize />);
  const logo = getByAltText('Arcade');
  for (const [key, value] of Object.entries({ complete: true, naturalWidth: 400, naturalHeight: 100, clientWidth: 280, clientHeight: 80 })) {
    Object.defineProperty(logo, key, { configurable: true, value });
  }
  fireEvent.load(logo);
  const badge = getByText('BETA');
  expect(badge.style.left).toContain('140px');
  expect(badge.style.top).toContain('35px');
  expect(badge.style.right).toBe('');
  expect(badge.style.bottom).toBe('');
});

it('keeps a Web beta stamp at the parent lower-right when logo normalization is off', () => {
  const { getByText } = render(<HyperspinWheel {...props} />);
  const badge = getByText('BETA');
  expect(badge.style.right).toBe('0px');
  expect(badge.style.bottom).toBe('0px');
  expect(badge.style.left).toBe('');
  expect(badge.style.top).toBe('');
});

it('anchors a ScummVM platform badge to the measured artwork corner', () => {
  const platform = { ...item, badge: 'DOS', badgeTone: undefined, badgePlacement: 'artwork-corner' as const };
  const { getByAltText, getByText } = render(<HyperspinWheel {...props} items={[platform]} normalizeLogoSize />);
  const badge = getByText('DOS');
  expect(badge.style.visibility).toBe('hidden');
  const logo = getByAltText('Arcade');
  for (const [key, value] of Object.entries({ complete: true, naturalWidth: 400, naturalHeight: 100, clientWidth: 280, clientHeight: 80 })) {
    Object.defineProperty(logo, key, { configurable: true, value });
  }
  fireEvent.load(logo);
  expect(badge.style.visibility).toBe('');
  expect(badge.style.right).toContain('140px');
  expect(badge.style.bottom).toContain('35px');
  expect(badge.style.right).toContain('0.5rem');
  expect(badge.style.bottom).toContain('0.5rem');
});

it.each(['ios', 'desktop-windows', 'desktop-macos', 'webos', 'fire-tv', 'android'])(
  'does not change the %s client badge position', family => {
    client.family = family;
    const platform = { ...item, badge: 'DOS', badgeTone: undefined, badgePlacement: 'artwork-corner' as const };
    const { getByAltText, getByText } = render(<HyperspinWheel {...props} items={[platform]} normalizeLogoSize />);
    const logo = getByAltText('Arcade');
    for (const [key, value] of Object.entries({ complete: true, naturalWidth: 400, naturalHeight: 100, clientWidth: 280, clientHeight: 80 })) {
      Object.defineProperty(logo, key, { configurable: true, value });
    }
    fireEvent.load(logo);
    const badge = getByText('DOS');
    expect(badge.style.right).toBe('');
    expect(badge.style.bottom).toBe('');
  },
);

it('keeps counts available for source-sized, text-only and failed logos', () => {
  const { container, getByAltText, rerender } = render(<HyperspinWheel {...props} />);
  const count = () => container.querySelector<HTMLElement>('[data-wheel-subtitle]')!;
  expect(count().style.visibility).toBe('');
  rerender(<HyperspinWheel {...props} normalizeLogoSize />);
  fireEvent.error(getByAltText('Arcade'));
  expect(count().style.visibility).toBe('');
  rerender(<HyperspinWheel {...props} items={[{ ...item, imageUrl: undefined }]} normalizeLogoSize />);
  expect(count().style.visibility).toBe('');
});

it('wraps long text-only and failed-logo titles inside the wheel footprint', () => {
  const label = 'Adventure Time: the Secret of the Nameless Kingdom';
  const textOnly = { ...item, label, imageUrl: undefined, subtitle: undefined };
  const { getByText, getByAltText, rerender } = render(
    <HyperspinWheel {...props} items={[textOnly]} />,
  );
  const assertWrapped = () => {
    const title = getByText(label);
    expect(title.style.maxWidth).toContain('vw');
    expect(title.style.whiteSpace).toBe('normal');
    expect(title.style.overflowWrap).toBe('anywhere');
    expect(title.style.textAlign).toBe('center');
  };
  assertWrapped();
  rerender(<HyperspinWheel {...props} items={[{ ...textOnly, imageUrl: '/missing.png' }]} />);
  fireEvent.error(getByAltText(label));
  assertWrapped();
});

it('changes selection and offset with already-decoded logos without a layout update loop', () => {
  vi.spyOn(HTMLImageElement.prototype, 'complete', 'get').mockReturnValue(true);
  vi.spyOn(HTMLImageElement.prototype, 'naturalWidth', 'get').mockReturnValue(400);
  vi.spyOn(HTMLImageElement.prototype, 'naturalHeight', 'get').mockReturnValue(100);
  vi.spyOn(HTMLImageElement.prototype, 'clientWidth', 'get').mockReturnValue(280);
  vi.spyOn(HTMLImageElement.prototype, 'clientHeight', 'get').mockReturnValue(80);
  const items = [item, { ...item, id: 'atari', label: 'Atari', imageUrl: '/atari.png' }, { ...item, id: 'pet', label: 'PET', imageUrl: '/pet.png' }];
  const { container, rerender } = render(<HyperspinWheel {...props} items={items} normalizeLogoSize />);
  for (const activeIndex of [1, 2, 0, 1, 2, 0]) {
    rerender(<HyperspinWheel {...props} items={items} activeIndex={activeIndex} normalizeLogoSize style={{ right: '3vw', width: '43vw' }} />);
    const count = container.querySelector<HTMLElement>('[data-wheel-subtitle]')!;
    expect(count.dataset.wheelSubtitle).toBe(items[activeIndex].id);
    expect(count.style.visibility).toBe('');
    expect(count.dataset.logoRenderedWidth).toBe('280.0');
  }
});

it('keeps the wheel above media at the configured position without an automatic transform', () => {
  const { container } = render(<HyperspinWheel {...props} selectedZoom={170} style={{ right: '7vw', width: '47vw' }} />);
  const wheel = container.querySelector<HTMLElement>('[data-hyperspin-wheel]')!;
  expect(wheel.style.transform).toBe('');
  expect(wheel.style.right).toBe('7vw');
  expect(wheel.style.width).toBe('47vw');
  expect(wheel.style.zIndex).toBe('');
  expect(wheel).toHaveClass('z-10');
  expect(wheel.style.getPropertyValue('--wheel-edge-shift')).toBe('');
});

it('does not repeat bulk logo warming for every move in a large game wheel', () => {
  const items = Array.from({ length: 720 }, (_, index) => ({
    id: `game-${index}`,
    label: `Game ${index}`,
    imageUrl: `/logos/game-${index}.png`,
  }));
  const preload = vi.mocked(preloadImages);
  preload.mockClear();
  const { rerender } = render(<HyperspinWheel {...props} items={items} />);
  const bulkCalls = () => preload.mock.calls.filter(([, limit, priority]) => limit === 320 && priority === 'idle').length;
  expect(bulkCalls()).toBe(1);
  for (const activeIndex of [10, 20, 30]) {
    rerender(<HyperspinWheel {...props} items={items} activeIndex={activeIndex} />);
  }
  expect(bulkCalls()).toBe(1);
  expect(preload.mock.calls.some(([, , priority]) => priority === 'urgent')).toBe(true);
});

it('primes real alphabet destinations before nearby rows and jumps to the next letter', () => {
  const items = Array.from({ length: 720 }, (_, index) => ({
    id: `game-${index}`, label: 'The pretty title', navigationLabel: `A game ${index}`,
    imageUrl: `/logos/${index}.png`, previewImageUrl: `/screens/${index}.png`,
  }));
  items[0].navigationLabel = '5th Fleet, The';
  items[1].navigationLabel = "'Nam 1965";
  items[600].navigationLabel = 'Z game';
  const changed = vi.fn();
  const preload = vi.mocked(preloadImages);
  preload.mockClear();
  render(<HyperspinWheel {...props} items={items} enabled onIndexChange={changed} />);
  const bulk = preload.mock.calls.find(([, limit, priority]) => limit === 320 && priority === 'idle')!;
  expect(bulk[0].slice(0, 8)).toEqual([
    '/logos/0.png', '/screens/0.png', '/logos/2.png', '/screens/2.png',
    '/logos/1.png', '/screens/1.png', '/logos/600.png', '/screens/600.png',
  ]);
  fireEvent.keyDown(window, { key: 'PageDown' });
  expect(changed).toHaveBeenCalledWith(2);
});

it.each([120, 816, 7200, 9149])('prepares the entire cold letter destination in a %i-game web wheel before changing selection', async size => {
  const items = Array.from({ length: size }, (_, index) => ({
    id: `game-${index}`, label: `${index < 60 ? 'A' : 'B'} game ${index}`,
    navigationLabel: `${index < 60 ? 'A' : 'B'} game ${index}`, imageUrl: `/logos/${index}.png`,
  }));
  const changed = vi.fn();
  vi.mocked(isImageLoaded).mockReturnValue(false);
  let ready!: (result: boolean) => void;
  vi.mocked(preloadImagesAndWait).mockReturnValue(new Promise(resolve => { ready = resolve; }));
  render(<HyperspinWheel {...props} items={items} enabled onIndexChange={changed} />);
  fireEvent.keyDown(window, { key: 'PageDown' });
  expect(changed).not.toHaveBeenCalled();
  const [urls, limit, timeout] = vi.mocked(preloadImagesAndWait).mock.calls[0];
  expect(urls[0]).toBe('/logos/60.png');
  expect(new Set(urls)).toEqual(new Set(Array.from({ length: 13 }, (_, index) => `/logos/${54 + index}.png`)));
  expect(limit).toBe(28);
  expect(timeout).toBe(5000);
  await act(async () => { ready(true); });
  expect(changed).toHaveBeenCalledExactlyOnceWith(60);
});

it('does not apply a stale prepared jump after another selection or an unmount', async () => {
  const items = [{ id: 'a', label: 'A', navigationLabel: 'A', imageUrl: '/a.png' },
    { id: 'b', label: 'B', navigationLabel: 'B', imageUrl: '/b.png' }];
  const changed = vi.fn();
  vi.mocked(isImageLoaded).mockReturnValue(false);
  let ready!: (result: boolean) => void;
  vi.mocked(preloadImagesAndWait).mockReturnValue(new Promise(resolve => { ready = resolve; }));
  const { rerender, unmount } = render(<HyperspinWheel {...props} items={items} enabled onIndexChange={changed} />);
  fireEvent.keyDown(window, { key: 'PageDown' });
  rerender(<HyperspinWheel {...props} items={items} activeIndex={1} enabled onIndexChange={changed} />);
  await act(async () => { ready(true); });
  expect(changed).not.toHaveBeenCalled();
  fireEvent.keyDown(window, { key: 'PageUp' });
  unmount();
  await act(async () => { ready(true); });
  expect(changed).not.toHaveBeenCalled();
});

it.each(['ios', 'desktop-windows', 'desktop-macos', 'webos', 'fire-tv', 'android'])(
  'does not impose web page preparation on %s', family => {
    client.family = family;
    vi.mocked(isImageLoaded).mockReturnValue(false);
    const changed = vi.fn();
    render(<HyperspinWheel {...props} enabled onIndexChange={changed} items={[
      { id: 'a', label: 'A', imageUrl: '/a.png' }, { id: 'b', label: 'B', imageUrl: '/b.png' },
    ]} />);
    fireEvent.keyDown(window, { key: 'PageDown' });
    expect(changed).toHaveBeenCalledWith(1);
    expect(preloadImagesAndWait).not.toHaveBeenCalled();
  },
);

it.each([120, 816])('warms real upcoming letter windows instead of fixed row offsets in a %i-game catalog', size => {
  vi.useFakeTimers();
  const perLetter = Math.floor(size / 8);
  const items = Array.from({ length: size }, (_, index) => ({
    id: String(index), label: `${String.fromCharCode(65 + Math.floor(index / perLetter))} ${index}`,
    navigationLabel: `${String.fromCharCode(65 + Math.floor(index / perLetter))} ${index}`,
    imageUrl: `/logo/${index}`,
  }));
  const preload = vi.mocked(preloadImages);
  preload.mockClear();
  render(<HyperspinWheel {...props} items={items} />);
  act(() => { vi.advanceTimersByTime(90); });
  const horizon = preload.mock.calls.find(([, limit, , options]) => limit === 110 && options?.replaceIdle)!;
  expect(horizon).toBeDefined();
  for (let index = perLetter * 3 - 6; index <= perLetter * 3 + 6; index++) {
    expect(horizon[0].slice(0, 110)).toContain(`/logo/${index}`);
  }
});
