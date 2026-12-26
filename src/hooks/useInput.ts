import { useEffect, useRef, useCallback } from 'react';

export interface InputActions {
  onUp: () => void;
  onDown: () => void;
  onSelect: () => void;
  onBack: () => void;
  onPageUp?: () => void;
  onPageDown?: () => void;
}

/**
 * Unified input hook — gamepad, keyboard, mouse wheel, touch swipe.
 * Attach to any wheel/list UI for consistent navigation.
 */
export function useInput(actions: InputActions, enabled = true) {
  const actionsRef = useRef(actions);
  actionsRef.current = actions;

  const gamepadInterval = useRef<number | null>(null);
  const touchStart = useRef<{ y: number; time: number } | null>(null);
  const wheelTargetRef = useRef<HTMLElement | null>(null);
  const gamepadArmed = useRef(false);
  const lastPressedState = useRef({
    up: false,
    down: false,
    right: false,
    left: false,
    l1: false,
    r1: false,
  });

  const disarmGamepadUntilNeutral = useCallback(() => {
    gamepadArmed.current = false;
    lastPressedState.current = {
      up: false,
      down: false,
      right: false,
      left: false,
      l1: false,
      r1: false,
    };
  }, []);

  // Keyboard
  useEffect(() => {
    if (!enabled) return;
    const handler = (e: KeyboardEvent) => {
      switch (e.key) {
        case 'ArrowUp':
          e.preventDefault();
          disarmGamepadUntilNeutral();
          actionsRef.current.onUp();
          break;
        case 'ArrowDown':
          e.preventDefault();
          disarmGamepadUntilNeutral();
          actionsRef.current.onDown();
          break;
        case 'ArrowRight':
        case 'Enter':
          e.preventDefault();
          disarmGamepadUntilNeutral();
          actionsRef.current.onSelect();
          break;
        case 'ArrowLeft':
        case 'Backspace':
        case 'Escape':
          e.preventDefault();
          disarmGamepadUntilNeutral();
          actionsRef.current.onBack();
          break;
        case 'PageUp':
          e.preventDefault();
          disarmGamepadUntilNeutral();
          actionsRef.current.onPageUp?.();
          break;
        case 'PageDown':
          e.preventDefault();
          disarmGamepadUntilNeutral();
          actionsRef.current.onPageDown?.();
          break;
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [disarmGamepadUntilNeutral, enabled]);

  // Gamepad polling
  useEffect(() => {
    if (!enabled) return;

    const DEAD_ZONE = 0.4;

    const poll = () => {
      const gamepads = navigator.getGamepads?.();
      if (!gamepads) return;
      let up = false;
      let down = false;
      let right = false;
      let left = false;
      let l1 = false;
      let r1 = false;

      for (const gp of gamepads) {
        if (!gp) continue;
        const axisY = gp.axes[1] ?? 0;
        up = up || !!gp.buttons[12]?.pressed || axisY < -DEAD_ZONE;
        down = down || !!gp.buttons[13]?.pressed || axisY > DEAD_ZONE;
        right = right || !!gp.buttons[15]?.pressed || !!gp.buttons[0]?.pressed;
        left = left || !!gp.buttons[14]?.pressed || !!gp.buttons[1]?.pressed;
        l1 = l1 || !!gp.buttons[4]?.pressed;
        r1 = r1 || !!gp.buttons[5]?.pressed;
      }

      const anyPressed = up || down || right || left || l1 || r1;
      if (!gamepadArmed.current) {
        if (!anyPressed) {
          gamepadArmed.current = true;
          lastPressedState.current = { up: false, down: false, right: false, left: false, l1: false, r1: false };
        }
        return;
      }

      const previous = lastPressedState.current;
      if (up && !previous.up) {
        disarmGamepadUntilNeutral();
        actionsRef.current.onUp();
      } else if (down && !previous.down) {
        disarmGamepadUntilNeutral();
        actionsRef.current.onDown();
      } else if (right && !previous.right) {
        disarmGamepadUntilNeutral();
        actionsRef.current.onSelect();
      } else if (left && !previous.left) {
        disarmGamepadUntilNeutral();
        actionsRef.current.onBack();
      } else if (l1 && !previous.l1) {
        disarmGamepadUntilNeutral();
        actionsRef.current.onPageUp?.();
      } else if (r1 && !previous.r1) {
        disarmGamepadUntilNeutral();
        actionsRef.current.onPageDown?.();
      }

      lastPressedState.current = { up, down, right, left, l1, r1 };
    };

    gamepadInterval.current = window.setInterval(poll, 16);
    return () => {
      if (gamepadInterval.current) clearInterval(gamepadInterval.current);
      disarmGamepadUntilNeutral();
    };
  }, [disarmGamepadUntilNeutral, enabled]);

  // Native wheel listener — added via ref to use { passive: false } safely
  const wheelRef = useCallback(
    (node: HTMLElement | null) => {
      // Cleanup previous
      if (wheelTargetRef.current) {
        wheelTargetRef.current.removeEventListener('wheel', handleNativeWheel as any);
      }
      wheelTargetRef.current = node;
      if (node && enabled) {
        node.addEventListener('wheel', handleNativeWheel as any, { passive: false });
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [enabled],
  );

  function handleNativeWheel(e: WheelEvent) {
    if (!enabled) return;
    e.preventDefault();
    if (e.deltaY < 0) actionsRef.current.onUp();
    else if (e.deltaY > 0) actionsRef.current.onDown();
  }

  // Touch swipe
  const onTouchStart = useCallback(
    (e: React.TouchEvent) => {
      if (!enabled) return;
      touchStart.current = { y: e.touches[0].clientY, time: Date.now() };
    },
    [enabled],
  );

  const onTouchMove = useCallback(
    (e: React.TouchEvent) => {
      if (!enabled) return;
      e.preventDefault();
    },
    [enabled],
  );

  const onTouchEnd = useCallback(
    (e: React.TouchEvent) => {
      if (!enabled || !touchStart.current) return;
      const dy = touchStart.current.y - e.changedTouches[0].clientY;
      const dt = Date.now() - touchStart.current.time;
      const threshold = 30;
      if (Math.abs(dy) > threshold && dt < 500) {
        if (dy > 0) actionsRef.current.onDown();
        else actionsRef.current.onUp();
      }
      touchStart.current = null;
    },
    [enabled],
  );

  return { wheelRef, onTouchStart, onTouchMove, onTouchEnd };
}
