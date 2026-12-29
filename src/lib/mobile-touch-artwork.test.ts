import { afterEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { artworkInputLabels, artworkLayout, axisValues, controlGeometry, controlPath, createInputLedger, elementActions, inputForBinding, mountArtwork, startMobileArtwork } from '../../public/emuhub-touch-controls.js';
import { calibrateArtwork, visibleAlphaBounds } from '../../scripts/lib/controller-art-geometry.mjs';

const geometry = JSON.parse(readFileSync('public/controller-art/geometry.json', 'utf8')).systems;
const layouts = (system = 'nes') => JSON.parse(readFileSync(`public/controller-art/${system}.json`, 'utf8'));
afterEach(() => { document.body.replaceChildren(); vi.unstubAllGlobals(); vi.restoreAllMocks(); vi.useRealTimers(); });

describe('mobile system artwork controls', () => {
  it('previews the current EmuHub lockup with the player input mapper', () => {
    const page = readFileSync('public/controller-art-preview.html', 'utf8');
    expect(page).toContain('src="/retro-paradise-lockup.webp"');
    expect(page).toContain("from '/emuhub-touch-controls.js");
    expect(page).not.toContain('/emuhub-logo.png');
  });
  it('keeps native N64 A/B and C axes in the matching EJS input slots', () => {
    const elements = geometry.n64.portrait.elements;
    expect(elementActions(elements.find(e => e.id === 'a'), 'n64')).toEqual([[0, 1]]);
    expect(elementActions(elements.find(e => e.id === 'b'), 'n64')).toEqual([[1, 1]]);
    expect(elementActions(elements.find(e => e.id === 'c-up'), 'n64')).toContainEqual([23, 32767]);
  });
  it('names the actual pressed direction rather than zero-valued companion axes', () => {
    const labels = artworkInputLabels(layouts('n64'), 'n64');
    expect(labels.get(23)).toBe('\u25b2');
    expect(labels.get(22)).toBe('\u25bc');
    expect(labels.get(4)).toBe('Up');
    expect(labels.get(7)).toBe('Right');
  });
  it('keeps the Saturn, Sega six-button, and PlayStation artwork bindings', () => {
    for (const system of ['segasaturn', 'segamd', 'psx']) {
      for (const element of geometry[system].portrait.elements.filter(e => e.kind === 'button')) {
        expect(elementActions(element, system)[0][0]).toBe(inputForBinding(element.binding, system));
      }
    }
    expect(inputForBinding('b', 'psx')).toBe(0);
    expect(inputForBinding('a', 'psx')).toBe(8);
    expect(inputForBinding('a', 'dreamcast')).toBe(1);
  });
  it('keeps diagonal movement, proportional analog travel, and clamps extremes', () => {
    expect(elementActions({ kind: 'dpad', directions: ['up', 'down', 'left', 'right'] }, 'nes', 1, -1)).toEqual([[4, 1], [7, 1]]);
    expect(axisValues('left', 0.5, -2)).toEqual([[16, 16384], [17, 0], [18, 0], [19, 32767]]);
  });
  it('retains another finger on shared controls and releases all held inputs', () => {
    const send = vi.fn();
    const ledger = createInputLedger(send);
    ledger.set(1, [[8, 1]]); ledger.set(2, [[8, 1], [7, 1]]);
    ledger.release(1);
    expect(send.mock.calls).toEqual([[8, 1], [7, 1]]);
    ledger.clear();
    expect(send.mock.calls.slice(-2)).toEqual([[8, 0], [7, 0]]);
  });
  it.each([[390, 844], [844, 390], [1024, 768], [360, 640]])('fits artwork and leaves a non-overlapping game area at %i x %i', (width, height) => {
    const data = layouts();
    const placement = artworkLayout(width, height, data);
    expect(width - 2 * placement.side).toBeGreaterThan(width * 0.5);
    expect(height - placement.bottom).toBeGreaterThanOrEqual(Math.min(width * 0.75, height * 0.44) - 0.01);
    for (const name of ['portrait', 'left', 'right']) {
      const p = placement[name];
      if (!p) continue;
      expect(p.x).toBeGreaterThanOrEqual(0); expect(p.y).toBeGreaterThanOrEqual(0);
      expect(p.x + p.width).toBeLessThanOrEqual(width + 0.01);
      expect(p.y + p.height).toBeLessThanOrEqual(height + 0.01);
      expect(p.image.width / p.image.height).toBeCloseTo(data[name].size[0] / data[name].size[1]);
    }
  });
  it('uses the full portrait width on short phones instead of an arbitrary 48% cap', () => {
    expect(artworkLayout(360, 640, layouts('gba')).portrait.width).toBeCloseTo(360);
    expect(artworkLayout(390, 844, layouts('gba')).portrait.width).toBeCloseTo(390);
    expect(artworkLayout(1424, 650, layouts('gba')).left.height).toBeCloseTo(650);
  });
  it('projects pixels and targets through the same transparent-margin crop', () => {
    const layout = artworkLayout(844, 390, layouts('gba'));
    const data = layouts('gba').right;
    const element = data.elements.find(e => e.id === 'a');
    const target = controlGeometry(element, layout.right.image);
    const image = layout.right.image;
    // Measured center of the visible A button in the 853 x 1844 source artwork.
    expect((target.x + target.width / 2 - image.x) / image.width).toBeCloseTo(574.5 / 853);
    expect((target.y + target.height / 2 - image.y) / image.height).toBeCloseTo(883 / 1844);
  });
  it('pins every GBA target to measured current-artwork pixels without altering bindings', () => {
    const calibration = JSON.parse(readFileSync('scripts/controller-art-calibration.json', 'utf8'));
    for (const [name, data] of Object.entries(layouts('gba')) as [string, any][]) {
      const measured = calibration[geometry.gba[name].image];
      expect(data.sourceSha256).toBe(measured.sourceSha256);
      for (const e of data.elements) {
        const original = geometry.gba[name].elements.find(g => g.id === e.id);
        expect(elementActions(e, 'gba', 1, -1)).toEqual(elementActions(original, 'gba', 1, -1));
        expect(e.frame).toEqual(measured.frames[e.id].map((n, i) => n / measured.measurementSize[i % 2]));
      }
    }
  });
  it('fails regeneration closed when calibrated artwork is replaced', () => {
    expect(() => calibrateArtwork({ sourceSha256: 'new', elements: [] }, { sourceSha256: 'old' })).toThrow('Artwork changed');
    const alpha = new Uint8Array(100);
    alpha[44] = 255; alpha[55] = 255;
    expect(visibleAlphaBounds(alpha, 10, 10)).toEqual([.3, .3, .4, .4]);
    expect(() => visibleAlphaBounds(new Uint8Array(100), 10, 10)).toThrow('fully transparent');
  });
  it('preserves cross-shaped D-pads, separated directional pads, and native curved contours', () => {
    expect(controlPath({ shape: 'dPadCross' }, 100, 100)).toBe('M32,0L68,0L68,32L100,32L100,68L68,68L68,100L32,100L32,68L0,68L0,32L32,32Z');
    expect(controlPath({ shape: 'directionalCluster' }, 100, 100).match(/M/g)).toHaveLength(4);
    expect(controlPath({ shape: 'contour', points: [[0, .5], [.5, 0], [1, .5], [.5, 1]] }, 100, 100)).toContain('C');
  });
  it('uses a single consistent image transform for every exported system and orientation', () => {
    for (const system of Object.keys(geometry)) {
      const data = layouts(system);
      for (const [width, height] of [[360, 640], [844, 390], [1424, 650]]) {
        const placement = artworkLayout(width, height, data);
        for (const role of ['portrait', 'left', 'right']) {
          if (!placement[role]) continue;
          for (const element of data[role].elements) {
            const rect = controlGeometry(element, placement[role].image);
            expect(Object.values(rect).every(Number.isFinite)).toBe(true);
            expect(rect.width).toBeGreaterThan(0); expect(rect.height).toBeGreaterThan(0);
            expect(controlPath(element, rect.width, rect.height)).not.toMatch(/NaN|undefined/);
            expect(placement[role].x + rect.x).toBeGreaterThanOrEqual(-0.01);
            expect(placement[role].y + rect.y).toBeGreaterThanOrEqual(-0.01);
            expect(placement[role].x + rect.x + rect.width).toBeLessThanOrEqual(width + 0.01);
            expect(placement[role].y + rect.y + rect.height).toBeLessThanOrEqual(height + 0.01);
          }
        }
      }
    }
  });
  it('does not fetch artwork/settings on desktop or in native clients', async () => {
    const fetch = vi.fn();
    await startMobileArtwork({ location: { search: '?system=nes' }, matchMedia: () => ({ matches: false }), fetch });
    await startMobileArtwork({ location: { search: '?system=nes&nativeControls=1' }, fetch });
    expect(fetch).not.toHaveBeenCalled();
  });
  it('keeps the default style opt-in and respects touch-disabled settings', async () => {
    for (const settings of [{ touchpadStyle: 'simple' }, { touchpadStyle: 'system-artwork', enableTouch: false }]) {
      const fetch = vi.fn(async () => ({ ok: true, json: async () => settings }));
      await startMobileArtwork({ location: { search: '?system=nes' }, matchMedia: () => ({ matches: true }), fetch });
      expect(fetch).toHaveBeenCalledTimes(1);
    }
  });
  it('mounts at reviewed coordinates, opens the normal menu, cancels held inputs, and restores the stock pad', async () => {
    const parent = document.createElement('div'); document.body.appendChild(parent);
    const pad = document.createElement('div'); parent.appendChild(pad);
    const stock = document.createElement('button'); pad.appendChild(stock);
    Object.defineProperties(parent, { clientWidth: { value: 390 }, clientHeight: { value: 844 } });
    vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} });
    vi.stubGlobal('Image', class { constructor() { const image = document.createElement('img'); image.decode = async () => {}; return image; } });
    const emulator = { elements: { parent }, virtualGamepad: pad, game: {}, gameManager: { simulateInput: vi.fn() }, menu: { toggle: vi.fn() } };
    const dispose = await mountArtwork(emulator, 'nes', layouts());
    expect(parent).toHaveClass('emuhub-system-artwork');
    const a = pad.querySelector('[data-control="a"]')!;
    const pointer = (target, type) => { const event = new MouseEvent(type, { bubbles: true, cancelable: true }); Object.defineProperty(event, 'pointerId', { value: 1 }); target.dispatchEvent(event); };
    pointer(a, 'pointerdown'); expect(emulator.gameManager.simulateInput).toHaveBeenLastCalledWith(0, 8, 1);
    window.dispatchEvent(new Event('blur')); expect(emulator.gameManager.simulateInput).toHaveBeenLastCalledWith(0, 8, 0);
    const menu = pad.querySelector('[data-control="emuhub-menu"]')!;
    pointer(menu, 'pointerdown'); pointer(menu, 'pointerup'); expect(emulator.menu.toggle).toHaveBeenCalledOnce();
    dispose(); expect(parent).not.toHaveClass('emuhub-system-artwork'); expect(pad.contains(stock)).toBe(true);
  });
  it('releases captured buttons outside their actual path and does not open a dragged-away menu', async () => {
    const parent = document.createElement('div'); document.body.appendChild(parent);
    const pad = document.createElement('div'); parent.appendChild(pad);
    Object.defineProperties(parent, { clientWidth: { value: 844 }, clientHeight: { value: 390 } });
    vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} });
    vi.stubGlobal('Image', class { constructor() { const image = document.createElement('img'); image.decode = async () => {}; return image; } });
    const emulator = { elements: { parent }, virtualGamepad: pad, game: {}, gameManager: { simulateInput: vi.fn() }, menu: { toggle: vi.fn() } };
    const dispose = await mountArtwork(emulator, 'gba', layouts('gba'));
    const a = pad.querySelector('[data-control="a"]')!;
    let hit: Element | null = a;
    Object.defineProperty(document, 'elementFromPoint', { configurable: true, value: () => hit });
    const pointer = (target, type) => { const e = new MouseEvent(type, { bubbles: true, cancelable: true }); Object.defineProperty(e, 'pointerId', { value: 1 }); target.dispatchEvent(e); };
    pointer(a, 'pointerdown'); expect(emulator.gameManager.simulateInput).toHaveBeenLastCalledWith(0, 8, 1);
    hit = parent; pointer(a, 'pointermove'); expect(emulator.gameManager.simulateInput).toHaveBeenLastCalledWith(0, 8, 0);
    const menu = pad.querySelector('[data-control="emuhub-menu"]')!;
    hit = menu; pointer(menu, 'pointerdown'); hit = parent; pointer(menu, 'pointerup');
    expect(emulator.menu.toggle).not.toHaveBeenCalled();
    dispose(); delete document.elementFromPoint;
  });
  it('leaves stock controls visible if an image fails or a native-only binding is unavailable', async () => {
    const parent = document.createElement('div'); const pad = document.createElement('div'); parent.appendChild(pad);
    Object.defineProperties(parent, { clientWidth: { value: 390 }, clientHeight: { value: 844 } });
    vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} });
    vi.stubGlobal('Image', class { constructor() { const image = document.createElement('img'); image.decode = async () => { throw Error('404'); }; return image; } });
    const emulator = { elements: { parent }, virtualGamepad: pad, game: {}, gameManager: { simulateInput: vi.fn() } };
    expect(await mountArtwork(emulator, 'nes', layouts())).toBeNull();
    expect(parent).not.toHaveClass('emuhub-system-artwork');
    expect(await mountArtwork(emulator, 'dos', layouts('dos'))).toBeNull();
    expect(emulator.gameManager.simulateInput).not.toHaveBeenCalled();
  });
  it('has the bootstrap in every player without changing runtime contracts', () => {
    for (const player of ['emulator', 'dolphin', '3do', 'cdi', 'pcfx', 'pcecd', 'dreamcast', 'quake', 'segacd']) {
      expect(readFileSync(`public/${player}-player.html`, 'utf8')).toContain('<script src="/emuhub-touch-bootstrap.js"></script>');
    }
    expect(readFileSync('server/server.js', 'utf8')).toContain("['simple', 'modern', 'n64', 'system-artwork']");
  });
});
