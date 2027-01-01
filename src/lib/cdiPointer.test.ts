import { afterEach, expect, it, vi } from 'vitest';
import { attachCdiPointer, CDI_STICK_KEY, readCdiStick, type CdiStick } from './cdiPointer';

const cleanup: (() => void)[] = [];
afterEach(() => {
  cleanup.splice(0).forEach(release => release());
  localStorage.removeItem(CDI_STICK_KEY);
});

function connect(stick: CdiStick = 'left', core = 'same_cdi') {
  const send = vi.fn((_port: number, _button: number, _value: number) => {});
  const emulator = { getCore: () => core, paused: false, gameManager: { simulateInput: send } };
  const frame = Object.assign(new EventTarget(), { document, EJS_emulator: emulator });
  const detach = attachCdiPointer(frame as unknown as Window, stick);
  if (detach) cleanup.push(detach);
  return { emulator, frame, send, input: emulator.gameManager.simulateInput, detach,
    directions: () => send.mock.calls.filter(([, button]) => button >= 4 && button <= 7) };
}

it('defaults to left, restores valid choices and rejects unknown values', () => {
  expect(readCdiStick()).toBe('left');
  for (const stick of ['right','off','left']) {
    localStorage.setItem(CDI_STICK_KEY, stick);
    expect(readCdiStick()).toBe(stick);
  }
  localStorage.setItem(CDI_STICK_KEY, 'bad');
  expect(readCdiStick()).toBe('left');
});

it.each(['left','right'] as const)('maps %s diagonals without noise, repeats or a stuck direction', stick => {
  const { input, directions, frame } = connect(stick);
  const first = stick === 'left' ? 16 : 20;
  input(0, first, 5000);
  input(0, first, 20000);
  input(0, first, 10500);
  input(0, first + 3, 32000);
  input(0, first, 0);
  frame.dispatchEvent(new Event('gamepaddisconnected'));
  expect(directions()).toEqual([[0,7,1],[0,4,1],[0,7,0],[0,4,0]]);
});

it('preserves D-pad holds in either order and releases on cleanup', () => {
  const { input, directions, detach, emulator, send } = connect();
  input(0, 6, 1);
  input(0, 17, 32767);
  input(0, 6, 0);
  expect(directions()).toEqual([[0,6,1]]);
  input(0, 17, 0);
  input(0, 18, 32767);
  input(0, 5, 1);
  input(0, 18, 0);
  expect(directions()).toEqual([[0,6,1],[0,6,0],[0,5,1]]);
  input(0, 5, 0);
  input(0, 16, 32767);
  detach?.();
  expect(directions().slice(-3)).toEqual([[0,5,0],[0,7,1],[0,7,0]]);
  expect(emulator.gameManager.simulateInput).toBe(send);
});

it('ignores pause, other stick and second player; leaves click and analog inputs intact', () => {
  const { input, emulator, directions, send } = connect();
  input(1, 16, 32767);
  input(0, 21, 32767);
  input(0, 8, 1);
  emulator.paused = true;
  input(0, 17, 32767);
  expect(directions()).toEqual([]);
  expect(send.mock.calls).toEqual([[1,16,32767],[0,21,32767],[0,8,1],[0,17,32767]]);
});

it('does not patch Off or other cores', () => {
  expect(connect('off').detach).toBeUndefined();
  expect(connect('left', 'zcdi').detach).toBeUndefined();
});
