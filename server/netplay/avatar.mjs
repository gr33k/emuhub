export function playerAvatar(doc, player = {}) {
  const frame = doc.createElement('span'); frame.setAttribute('aria-hidden', 'true');
  Object.assign(frame.style, { display: 'inline-grid', position: 'relative', gridTemplateColumns: 'repeat(5, 1fr)', gap: '1px', padding: '4px', width: '30px', height: '30px', flexShrink: '0', background: '#0c131c', border: '1px solid #37424d', borderRadius: '4px', overflow: 'hidden', verticalAlign: 'middle' });
  let seed = 0; for (const char of String(player.avatarSeed || player.name || 'guest')) seed = (Math.imul(seed, 31) + char.charCodeAt(0)) >>> 0;
  const color = ['#62d8e4', '#f2ad25', '#8bd67d', '#fa8291', '#97b6fa'][seed % 5];
  for (let y = 0; y < 5; y++) for (let x = 0; x < 5; x++) {
    const pixel = doc.createElement('i');
    const bit = y * 3 + Math.min(x, 4 - x);
    pixel.style.background = ((seed >>> bit) & 1) || (y === 1 && x === 2) ? color : 'transparent'; frame.append(pixel);
  }
  if (/^\/api\/remote\/avatar\/[a-zA-Z0-9%_-]{1,200}$/.test(player.avatarUrl || '')) {
    const image = doc.createElement('img'); image.src = player.avatarUrl; image.alt = ''; image.loading = 'lazy';
    Object.assign(image.style, { position: 'absolute', inset: '0', width: '100%', height: '100%', objectFit: 'cover' });
    image.onerror = () => image.remove(); frame.append(image);
  }
  return frame;
}
