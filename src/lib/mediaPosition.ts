import type { CSSProperties } from 'react';

const DEFAULT_VIDEO_POSITION = 'left:11.5vw;top:31.5vh;width:36vw;height:43vh;';

/** Parses linuxserver-style video_position CSS into a React style object. */
export function parsePositionStyle(css?: string): CSSProperties {
  const source = css || DEFAULT_VIDEO_POSITION;
  const style: Record<string, string> = {};

  source.split(';').forEach((pair) => {
    const [key, value] = pair.split(':').map((s) => s.trim());
    if (!key || !value) return;

    const camelKey = key.replace(/-([a-z])/g, (_, c) => c.toUpperCase());
    style[camelKey] = value;
  });

  return style;
}

function resolveViewportLength(
  value: CSSProperties['width'],
  viewportWidth: number,
  viewportHeight: number,
): number | null {
  const source = String(value || '').trim().toLowerCase();
  const numeric = Number.parseFloat(source);
  if (!Number.isFinite(numeric) || numeric <= 0) return null;
  if (source.endsWith('vw')) return viewportWidth * numeric / 100;
  if (source.endsWith('vh')) return viewportHeight * numeric / 100;
  if (source.endsWith('px')) return numeric;
  if (source.endsWith('%')) return numeric;
  return null;
}

export function resolveVideoPositionAspect(
  css?: string,
  viewportWidth = 1920,
  viewportHeight = 1080,
): number | null {
  if (!Number.isFinite(viewportWidth) || viewportWidth <= 0) return null;
  if (!Number.isFinite(viewportHeight) || viewportHeight <= 0) return null;
  const position = parsePositionStyle(css);
  const width = resolveViewportLength(position.width, viewportWidth, viewportHeight);
  const height = resolveViewportLength(position.height, viewportWidth, viewportHeight);
  if (!width || !height) return null;
  const aspect = width / height;
  return aspect >= 0.5 && aspect <= 3 ? aspect : null;
}

type VideoPositionSources = {
  savedLayoutPosition?: string;
  itemPosition?: string;
  defaultPosition?: string;
  themePosition?: string;
};

/** The Layout Editor is authoritative; imported theme metadata is fallback. */
export function resolveVideoPosition({
  savedLayoutPosition,
  itemPosition,
  defaultPosition,
  themePosition,
}: VideoPositionSources): string | undefined {
  return savedLayoutPosition || itemPosition || defaultPosition || themePosition;
}
