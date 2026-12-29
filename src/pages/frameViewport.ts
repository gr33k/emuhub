const handhelds = new Set([
  'gb', 'gbc', 'gba', 'nds', '3ds', 'pokemini', 'segaGG', 'lynx', 'ngp', 'ws',
  'psp', 'vita', 'arduboy', 'gw', 'tamagotchi', 'switch', 'switch2',
]);

export function isHandheldBezel(system: string, visible: boolean) {
  return visible && handhelds.has(system);
}

// Coordinates are pixels in the unmodified overlay, not the browser viewport.
export interface PlayerFrame {
  url: string;
  width: number;
  height: number;
  openings: { x: number; y: number; width: number; height: number }[];
}

export function frameViewport(frame: PlayerFrame, system?: string) {
  const { width, height, openings } = frame;
  if (!Array.isArray(openings) || !(openings.length === 1 || (system === 'nds' && openings.length === 2))
    || !Number.isSafeInteger(width) || !Number.isSafeInteger(height)
    || width < 640 || width > 4096 || width * 9 !== height * 16) return;
  for (const rect of openings) {
    if (!rect || ![rect.x, rect.y, rect.width, rect.height].every(Number.isSafeInteger)
      || rect.x < 0 || rect.y < 0 || rect.width <= 0 || rect.height <= 0
      || rect.x + rect.width > width || rect.y + rect.height > height) return;
  }
  const [top, bottom] = openings;
  // melonDS renders both screens on one surface. Keep the hinge behind it.
  if (bottom && (bottom.x !== top.x || bottom.width !== top.width || bottom.y < top.y + top.height)) return;
  const box = bottom ? { ...top, height: bottom.y + bottom.height - top.y } : top;

  // Use the same contain scale as the surrounding image on any aspect ratio.
  const scale = (px: number) => `min(${100 * px / width}vw, ${100 * px / height}vh)`;
  return {
    position: 'absolute' as const,
    left: `calc(50% - ${scale(width / 2)} + ${scale(box.x)})`,
    top: `calc(50% - ${scale(height / 2)} + ${scale(box.y)})`,
    width: scale(box.width),
    height: scale(box.height),
    zIndex: 1,
  };
}
