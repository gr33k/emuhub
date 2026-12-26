// Opt-in mobile artwork; input uses the same API as the stock touch pad.
export const RETROPAD = Object.freeze({
  b: 0, y: 1, select: 2, start: 3, up: 4, down: 5, left: 6, right: 7,
  a: 8, x: 9, l1: 10, r1: 11, l2: 12, r2: 13, l3: 14, r3: 15,
  primary: 8, secondary: 0,
});
const AXES = { left: [16, 17, 18, 19], right: [20, 21, 22, 23] };

export function inputForBinding(binding, system) {
  // This Flycast artifact exposes standard-gamepad order, not RetroPad order.
  if (system === 'dreamcast') return ({ b: 0, a: 1, y: 2, x: 3, l1: 4, r1: 5,
    l2: 6, r2: 7, select: 8, start: 9, l3: 10, r3: 11, up: 12, down: 13, left: 14, right: 15 })[binding];
  return RETROPAD[binding];
}

export function axisValues(stick, x, y) {
  const ids = AXES[stick];
  if (!ids) return [];
  const clamp = n => Math.round(Math.min(1, Math.max(0, n)) * 32767);
  return [[ids[0], clamp(x)], [ids[1], clamp(-x)], [ids[2], clamp(y)], [ids[3], clamp(-y)]];
}

// Multiple fingers can hold an action; releasing one must not cancel another.
export function createInputLedger(send) {
  const owners = new Map();
  let last = new Map();
  const flush = () => {
    const next = new Map();
    for (const actions of owners.values()) for (const [index, value] of actions) next.set(index, Math.max(next.get(index) || 0, value));
    for (const index of new Set([...last.keys(), ...next.keys()])) {
      const value = next.get(index) || 0;
      if (value !== (last.get(index) || 0)) send(index, value);
    }
    last = next;
  };
  return {
    set(owner, actions) { owners.set(owner, actions); flush(); },
    release(owner) { owners.delete(owner); flush(); },
    clear() { owners.clear(); flush(); },
  };
}

export function artworkLayout(width, height, layouts) {
  const fit = (name, maxWidth, maxHeight) => {
    const [w, h] = layouts[name].size;
    const [x, y, vw, vh] = layouts[name].visible || [0, 0, 1, 1];
    let left = x * w, top = y * h, right = (x + vw) * w, bottom = (y + vh) * h;
    // Some approved controls extend into transparent margins. Never crop them.
    for (const element of layouts[name].elements) {
      const r = controlGeometry(element, { x: 0, y: 0, width: w, height: h });
      const angle = element.rotation || 0;
      const rw = Math.abs(Math.cos(angle)) * r.width + Math.abs(Math.sin(angle)) * r.height;
      const rh = Math.abs(Math.sin(angle)) * r.width + Math.abs(Math.cos(angle)) * r.height;
      left = Math.min(left, r.x + (r.width - rw) / 2); right = Math.max(right, r.x + (r.width + rw) / 2);
      top = Math.min(top, r.y + (r.height - rh) / 2); bottom = Math.max(bottom, r.y + (r.height + rh) / 2);
    }
    const scale = Math.min(maxWidth / (right - left), maxHeight / (bottom - top));
    return { width: (right - left) * scale, height: (bottom - top) * scale,
      image: { x: -left * scale, y: -top * scale, width: w * scale, height: h * scale } };
  };
  if (height >= width) {
    // Use the full phone width when possible, reserving a usable game viewport.
    const size = fit('portrait', width, height - Math.min(width * 0.75, height * 0.44));
    return { portrait: { ...size, x: (width - size.width) / 2, y: height - size.height }, bottom: size.height, side: 0 };
  }
  const left = fit('left', width * 0.24, height);
  const right = fit('right', width * 0.24, height);
  return { left: { ...left, x: 0, y: (height - left.height) / 2 },
    right: { ...right, x: width - right.width, y: (height - right.height) / 2 },
    bottom: 0, side: Math.max(left.width, right.width) };
}

export function elementActions(element, system, x = 0, y = 0) {
  if (element.kind === 'button') {
    const input = inputForBinding(element.binding, system);
    return Number.isInteger(input) ? [[input, 1]] : [];
  }
  if (element.kind === 'axisButton') return axisValues(element.stick, ...element.axis);
  if (element.kind === 'analog') return axisValues(element.stick, x, y);
  if (element.kind === 'dpad') {
    const [up, down, left, right] = element.directions;
    const held = [y < -0.25 && up, y > 0.25 && down, x < -0.25 && left, x > 0.25 && right].filter(Boolean);
    return held.map(binding => [inputForBinding(binding, system), 1]).filter(([input]) => Number.isInteger(input));
  }
  return [];
}

export function artworkInputLabels(layouts, system) {
  const labels = new Map();
  for (const layout of Object.values(layouts)) for (const element of layout.elements) {
    for (const [index, value] of elementActions(element, system)) {
      if (value) labels.set(index, element.label || element.id);
    }
    element.directions?.forEach((binding, index) => labels.set(inputForBinding(binding, system), ['Up', 'Down', 'Left', 'Right'][index]));
  }
  return labels;
}

export function controlGeometry(element, image) {
  const [x, y, w, h] = element.frame;
  const rect = { x: image.x + x * image.width, y: image.y + y * image.height, width: w * image.width, height: h * image.height };
  if (element.shape === 'circle') {
    const diameter = Math.min(rect.width, rect.height);
    rect.x += (rect.width - diameter) / 2;
    rect.y += (rect.height - diameter) / 2;
    rect.width = rect.height = diameter;
  }
  return rect;
}

// One path defines both visible feedback and browser hit testing at every size.
export function controlPath(element, w, h) {
  const polygon = points => `M${points.map(([x, y]) => `${x},${y}`).join('L')}Z`;
  const circle = (cx, cy, r) => `M${cx - r},${cy}a${r},${r} 0 1,0 ${r * 2},0a${r},${r} 0 1,0 ${-r * 2},0Z`;
  const short = Math.min(w, h);
  if (element.shape === 'circle') return circle(w / 2, h / 2, short / 2);
  if (element.shape === 'dPadCross') {
    const arm = short * 0.36;
    const l = (w - arm) / 2, r = (w + arm) / 2, t = (h - arm) / 2, b = (h + arm) / 2;
    return polygon([[l, 0], [r, 0], [r, t], [w, t], [w, b], [r, b], [r, h], [l, h], [l, b], [0, b], [0, t], [l, t]]);
  }
  if (element.shape === 'directionalCluster') {
    const d = short * 0.38, dx = (w - d) * 0.45, dy = (h - d) * 0.45;
    return [[w / 2, h / 2 - dy], [w / 2 - dx, h / 2], [w / 2 + dx, h / 2], [w / 2, h / 2 + dy]]
      .map(([x, y]) => circle(x, y, d / 2)).join('');
  }
  if (element.shape === 'triangle') return polygon([[0, 0], [w, h / 2], [0, h]]);
  if (element.shape === 'octagon') return polygon([[.28, 0], [.72, 0], [1, .28], [1, .72], [.72, 1], [.28, 1], [0, .72], [0, .28]].map(([x, y]) => [x * w, y * h]));
  if (element.shape === 'contour' && element.points?.length >= 3) {
    const points = element.points.map(([x, y]) => [x * w, y * h]);
    let path = `M${points[0].join(',')}`;
    points.forEach((p, i) => {
      const prev = points[(i + points.length - 1) % points.length];
      const next = points[(i + 1) % points.length], after = points[(i + 2) % points.length];
      path += `C${p[0] + (next[0] - prev[0]) / 6},${p[1] + (next[1] - prev[1]) / 6} ${next[0] - (after[0] - p[0]) / 6},${next[1] - (after[1] - p[1]) / 6} ${next.join(',')}`;
    });
    return `${path}Z`;
  }
  const r = short * (element.shape === 'pill' ? 0.5 : element.shape === 'key' ? 0.14 : 0.2);
  return `M${r},0H${w - r}Q${w},0 ${w},${r}V${h - r}Q${w},${h} ${w - r},${h}H${r}Q0,${h} 0,${h - r}V${r}Q0,0 ${r},0Z`;
}

export async function mountArtwork(emulator, system, layouts, win = window) {
  const doc = win.document;
  const parent = emulator.elements?.parent;
  const pad = emulator.virtualGamepad;
  if (!parent || !pad || !emulator.gameManager?.simulateInput || !emulator.game) return null;
  const controls = Object.values(layouts).flatMap(layout => layout.elements);
  // Do not replace a working pad if a native-only binding has no web adapter.
  if (controls.some(e => (e.kind === 'button' && !Number.isInteger(inputForBinding(e.binding, system)))
    || (e.kind === 'dpad' && e.directions.some(b => !Number.isInteger(inputForBinding(b, system)))))) return null;
  const root = doc.createElement('div');
  root.className = 'emuhub-touch-art';
  root.setAttribute('aria-label', `${system} system artwork controls`);
  const ledger = createInputLedger((index, value) => {
    try { emulator.gameManager.simulateInput(0, index, value); } catch { /* Core may already be disposed on pagehide. */ }
  });
  let disposed = false;
  let generation = 0;
  const images = new Map();
  const pointerSets = new Set();
  const abort = new win.AbortController();
  const on = (target, type, listener) => target.addEventListener(type, listener, { signal: abort.signal });
  const release = () => {
    pointerSets.forEach(pointers => pointers.clear());
    ledger.clear();
    root.querySelectorAll('[data-pressed]').forEach(button => button.removeAttribute('data-pressed'));
  };
  const restore = () => {
    if (disposed) return;
    disposed = true;
    release();
    abort.abort();
    resizeObserver.disconnect();
    observer.disconnect();
    root.remove();
    parent.classList.remove('emuhub-system-artwork');
    parent.style.removeProperty('--eh-touch-bottom');
    parent.style.removeProperty('--eh-touch-side');
    parent.style.removeProperty('--eh-touch-top');
    emulator.handleResize?.();
  };
  const makePanel = (name, position) => {
    const data = layouts[name];
    const panel = doc.createElement('div');
    panel.className = 'emuhub-touch-panel';
    panel.dataset.layout = name;
    Object.assign(panel.style, { left: `${position.x}px`, top: `${position.y}px`, width: `${position.width}px`, height: `${position.height}px` });
    const image = images.get(name).cloneNode();
    image.alt = '';
    image.draggable = false;
    const projection = position.image;
    Object.assign(image.style, { left: `${projection.x}px`, top: `${projection.y}px`, width: `${projection.width}px`, height: `${projection.height}px` });
    panel.appendChild(image);
    for (const element of data.elements) {
      const button = doc.createElement('button');
      button.type = 'button';
      button.className = 'emuhub-touch-target';
      button.dataset.control = element.id;
      button.setAttribute('aria-label', element.label || element.id.replaceAll('-', ' '));
      const rect = controlGeometry(element, projection);
      Object.assign(button.style, { left: `${rect.x}px`, top: `${rect.y}px`, width: `${rect.width}px`, height: `${rect.height}px` });
      const path = controlPath(element, rect.width, rect.height);
      button.style.clipPath = `path('${path}')`;
      if (element.rotation) button.style.transform = `rotate(${element.rotation}rad)`;
      const outline = doc.createElementNS('http://www.w3.org/2000/svg', 'svg');
      outline.setAttribute('viewBox', `0 0 ${rect.width} ${rect.height}`);
      outline.setAttribute('aria-hidden', 'true');
      outline.classList.add('emuhub-touch-outline');
      const outlinePath = doc.createElementNS('http://www.w3.org/2000/svg', 'path');
      outlinePath.setAttribute('d', path);
      outline.appendChild(outlinePath);
      button.appendChild(outline);
      if (data.supplemental?.includes(element.id)) {
        button.classList.add('emuhub-touch-supplemental');
        button.textContent = element.label;
      }
      const pointers = new Set();
      pointerSets.add(pointers);
      const inside = event => {
        const hit = doc.elementFromPoint?.(event.clientX, event.clientY);
        return !doc.elementFromPoint || hit === button || button.contains(hit);
      };
      const update = event => {
        if (!pointers.has(event.pointerId)) return;
        if (!['dpad', 'analog'].includes(element.kind) && !inside(event)) {
          ledger.release(event.pointerId);
          button.removeAttribute('data-pressed');
          return;
        }
        button.dataset.pressed = 'true';
        const bounds = button.getBoundingClientRect();
        const x = Math.max(-1, Math.min(1, (event.clientX - bounds.left - bounds.width / 2) / (bounds.width * 0.38)));
        const y = Math.max(-1, Math.min(1, (event.clientY - bounds.top - bounds.height / 2) / (bounds.height * 0.38)));
        ledger.set(event.pointerId, elementActions(element, system, x, y));
      };
      button.addEventListener('pointerdown', event => {
        if (event.button > 0) return;
        event.preventDefault();
        pointers.add(event.pointerId);
        button.setPointerCapture?.(event.pointerId);
        button.dataset.pressed = 'true';
        update(event);
      });
      button.addEventListener('pointermove', update);
      const up = event => {
        if (!pointers.delete(event.pointerId)) return;
        ledger.release(event.pointerId);
        if (!pointers.size) button.removeAttribute('data-pressed');
        if (element.kind === 'menu' && event.type === 'pointerup' && inside(event)) { release(); emulator.menu?.toggle(); }
      };
      for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) button.addEventListener(type, up);
      button.addEventListener('contextmenu', event => event.preventDefault());
      button.addEventListener('keydown', event => {
        if (!['Enter', ' '].includes(event.key) || event.repeat) return;
        event.preventDefault();
        event.stopPropagation();
        if (element.kind === 'menu') { release(); emulator.menu?.toggle(); }
        else ledger.set(button, elementActions(element, system));
      });
      button.addEventListener('keyup', event => {
        if (!['Enter', ' '].includes(event.key)) return;
        event.preventDefault(); event.stopPropagation(); ledger.release(button);
      });
      button.addEventListener('blur', () => ledger.release(button));
      panel.appendChild(button);
    }
    return panel;
  };
  const render = async () => {
    const token = ++generation;
    release();
    const width = parent.clientWidth;
    const height = parent.clientHeight;
    if (!width || !height) return;
    if (!root.isConnected) pad.appendChild(root);
    const safeStyle = win.getComputedStyle(root);
    const safe = Object.fromEntries(['Top', 'Right', 'Bottom', 'Left'].map(side => [side.toLowerCase(), parseFloat(safeStyle[`padding${side}`]) || 0]));
    const placement = artworkLayout(width - safe.left - safe.right, height - safe.top - safe.bottom, layouts);
    const names = ['portrait', 'left', 'right'].filter(name => placement[name]);
    names.forEach(name => { placement[name].x += safe.left; placement[name].y += safe.top; });
    try {
      for (const name of names) {
        if (images.has(name)) continue;
        const image = new win.Image();
        image.src = `/controller-art/${layouts[name].image}`;
        await image.decode();
        images.set(name, image);
      }
      if (disposed || token !== generation) return;
      pointerSets.clear();
      root.replaceChildren(...names.map(name => makePanel(name, placement[name])));
      const classic = doc.createElement('button');
      classic.type = 'button';
      classic.className = 'emuhub-touch-classic';
      classic.textContent = 'Classic controls';
      classic.addEventListener('click', restore);
      root.appendChild(classic);
      const pressBindings = [...new Set(names.flatMap(name => layouts[name].elements.map(e => e.pressBinding).filter(Boolean)))];
      pressBindings.forEach((binding, index) => {
        const button = doc.createElement('button');
        button.type = 'button';
        button.className = 'emuhub-touch-stick-click';
        button.style.right = `${12 + index * 46}px`;
        button.textContent = binding.toUpperCase();
        button.addEventListener('pointerdown', e => { e.preventDefault(); button.setPointerCapture?.(e.pointerId); ledger.set(e.pointerId, [[inputForBinding(binding, system), 1]]); });
        ['pointerup', 'pointercancel', 'lostpointercapture'].forEach(type => button.addEventListener(type, e => ledger.release(e.pointerId)));
        root.appendChild(button);
      });
      parent.style.setProperty('--eh-touch-bottom', `${placement.bottom + safe.bottom}px`);
      parent.style.setProperty('--eh-touch-side', `${placement.side + Math.max(safe.left, safe.right)}px`);
      parent.style.setProperty('--eh-touch-top', `${safe.top}px`);
      pad.appendChild(root);
      parent.classList.toggle('emuhub-system-artwork', pad.style.display !== 'none');
      emulator.handleResize?.();
    } catch { restore(); }
  };
  on(win, 'blur', release);
  on(win, 'pagehide', restore);
  on(doc, 'visibilitychange', release);
  const observer = new win.MutationObserver(() => {
    if (pad.style.display === 'none' || !pad.isConnected) release();
    if (!disposed && root.isConnected) parent.classList.toggle('emuhub-system-artwork', pad.style.display !== 'none');
  });
  observer.observe(pad, { attributes: true, attributeFilter: ['style'] });
  const resizeObserver = new win.ResizeObserver(render);
  resizeObserver.observe(parent);
  await render();
  return disposed ? null : restore;
}

export async function startMobileArtwork(win = window) {
  const params = new URLSearchParams(win.location.search);
  if (params.get('nativeControls') === '1' || params.get('embeddedClient') || !win.matchMedia('(any-pointer: coarse)').matches) return;
  const system = (params.get('system') || '').toLowerCase();
  if (!system) return;
  try {
    const response = await win.fetch('/api/frontend/settings', { cache: 'no-store', signal: AbortSignal.timeout(5000) });
    if (!response.ok) return;
    const settings = await response.json();
    if (settings.touchpadStyle !== 'system-artwork' || settings.enableTouch === false) return;
    const manifestResponse = await win.fetch(`/controller-art/${encodeURIComponent(system)}.json`, { cache: 'no-cache', signal: AbortSignal.timeout(5000) });
    if (!manifestResponse.ok) return;
    const layouts = await manifestResponse.json();
    if (!['portrait', 'left', 'right'].every(name => layouts[name]?.size && layouts[name]?.image)) return;
    const css = win.document.createElement('link');
    css.rel = 'stylesheet';
    css.href = '/emuhub-touch-controls.css?v=2';
    win.document.head.appendChild(css);
    let attempts = 0;
    const timer = win.setInterval(async () => {
      const emulator = win.EJS_emulator;
      if (emulator?.started && emulator?.virtualGamepad) {
        win.clearInterval(timer);
        await mountArtwork(emulator, system, layouts, win);
      } else if (++attempts > 1800) win.clearInterval(timer);
    }, 1000);
    win.addEventListener('pagehide', () => win.clearInterval(timer), { once: true });
  } catch { /* Failed requests leave the stock controls untouched. */ }
}
