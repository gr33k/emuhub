// Measurements are tied to exact artwork bytes, never to a system name alone.
export function calibrateArtwork(layout, calibration) {
  if (!calibration) return;
  if (layout.sourceSha256 !== calibration.sourceSha256) throw Error(`Artwork changed; review calibration for ${layout.image}`);
  const [width, height] = calibration.measurementSize;
  for (const element of layout.elements) {
    const frame = calibration.frames[element.id];
    if (frame) element.frame = frame.map((n, i) => n / (i % 2 ? height : width));
    if (calibration.shapes?.[element.id]) element.shape = calibration.shapes[element.id];
  }
}

export function visibleAlphaBounds(alpha, width, height) {
  if (alpha.length !== width * height) throw Error('Unexpected artwork alpha size');
  let left = width, top = height, right = -1, bottom = -1;
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    if (alpha[y * width + x] < 16) continue;
    left = Math.min(left, x); right = Math.max(right, x);
    top = Math.min(top, y); bottom = Math.max(bottom, y);
  }
  if (right < left) throw Error('Artwork is fully transparent');
  // Retain a pixel of antialiasing, not the empty PNG border.
  left = Math.max(0, left - 1); top = Math.max(0, top - 1);
  right = Math.min(width - 1, right + 1); bottom = Math.min(height - 1, bottom + 1);
  return [left / width, top / height, (right - left + 1) / width, (bottom - top + 1) / height];
}
