import { cleanup, render } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { ArtLayers } from './ArtLayers';

vi.mock('@/lib/mediaCache', () => ({
  getCachedRenderableImageUrl: (src?: string) => src || '',
  isImageLoaded: () => true,
  loadRenderableImageUrl: async (src: string) => src,
  preloadImages: vi.fn(),
}));

afterEach(cleanup);

it('crops only explicitly opted-in portrait wallpaper', () => {
  const { container, rerender } = render(<ArtLayers backgroundSrc="/wallpaper.png" backgroundFit="cover" />);
  expect(container.querySelector('img')?.style.objectFit).toBe('cover');
  rerender(<ArtLayers backgroundSrc="/wallpaper.png" />);
  expect(container.querySelector('img')?.style.objectFit).toBe('fill');
});
