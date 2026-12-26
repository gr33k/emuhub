import { act, cleanup, render } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { VideoPlayer } from './VideoPlayer';

const media = vi.hoisted(() => ({ load: vi.fn<(src: string) => Promise<boolean>>() }));
const client = vi.hoisted(() => ({ family: 'web' }));
vi.mock('@/lib/mediaCache', () => ({
  isImageLoaded: (src: string) => src === '/old.png', loadImage: media.load,
  isVideoLoaded: () => false, loadVideo: async () => true,
}));
vi.mock('@/lib/clientPerformance', () => ({
  getClientRuntimeProfile: () => client,
  resolveClientMediaUrl: (src: string) => src,
}));
beforeEach(() => {
  client.family = 'web';
  vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined);
  vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {});
  vi.spyOn(HTMLMediaElement.prototype, 'load').mockImplementation(() => {});
  media.load.mockReset();
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

it('contains web portrait video without changing the default desktop fill', () => {
  const { container, rerender } = render(
    <VideoPlayer src="" active={false} contentFit="contain" positionStyle="left:8vw;top:18dvh;width:84vw;height:min(47.25vw, 27dvh);" />,
  );
  const video = container.querySelector('video')!;
  expect(video.style.objectFit).toBe('contain');
  expect(video.style.left).toBe('8vw');
  expect(video.style.width).toBe('84vw');
  rerender(<VideoPlayer src="" active={false} />);
  expect(container.querySelector('video')?.style.objectFit).toBe('fill');
});

it('holds a decoded screenshot until the new one loads and ignores stale completions', async () => {
  let finishNext!: (ok: boolean) => void;
  let finishLast!: (ok: boolean) => void;
  media.load.mockImplementation(src => new Promise(resolve => {
    if (src === '/next.png') finishNext = resolve;
    else finishLast = resolve;
  }));
  const props = { src: '/game.mp4', active: false, showPoster: true, retainPreviousPoster: true };
  const { container, rerender } = render(<VideoPlayer {...props} posterSrc="/old.png" />);
  const poster = () => container.querySelector('img')!;
  expect(poster().getAttribute('src')).toBe('/old.png');
  rerender(<VideoPlayer {...props} posterSrc="/next.png" />);
  expect(poster().getAttribute('src')).toBe('/old.png');
  expect(poster().style.opacity).toBe('1');
  rerender(<VideoPlayer {...props} posterSrc="/last.png" />);
  await act(async () => finishNext(true));
  expect(poster().getAttribute('src')).toBe('/old.png');
  await act(async () => finishLast(true));
  expect(poster().getAttribute('src')).toBe('/last.png');
});

it('does not erase the last valid screenshot when the next download fails', async () => {
  media.load.mockResolvedValue(false);
  const props = { src: '/game.mp4', active: false, showPoster: true, retainPreviousPoster: true };
  const { container, rerender } = render(<VideoPlayer {...props} posterSrc="/old.png" />);
  rerender(<VideoPlayer {...props} posterSrc="/missing.png" />);
  await act(async () => {});
  expect(container.querySelector('img')?.getAttribute('src')).toBe('/old.png');
});

it.each(['ios', 'desktop-windows', 'desktop-macos', 'webos', 'fire-tv', 'android'])(
  'does not change the existing poster handoff for the %s client', family => {
    client.family = family;
    media.load.mockImplementation(() => new Promise(() => {}));
    const props = { active: false, showPoster: true, retainPreviousPoster: true };
    const { container, rerender } = render(<VideoPlayer {...props} posterSrc="/old.png" />);
    rerender(<VideoPlayer {...props} posterSrc="/next.png" />);
    expect(container.querySelector('img')?.getAttribute('src')).toBe('/next.png');
  },
);
