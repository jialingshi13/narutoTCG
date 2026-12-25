import { useRef, type MouseEvent, type PointerEvent } from "react";

const LONG_PRESS_MS = 450;
const MOVE_CANCEL_PX = 10;

type LongPressOptions = {
  onLongPress: () => void;
  onRelease?: () => void;
  delay?: number;
};

/**
 * Mouse and touch long-press. A completed press suppresses the following click
 * so deck-add / battle-menu actions do not fire after viewing a large card.
 */
export function useLongPress({ onLongPress, onRelease, delay = LONG_PRESS_MS }: LongPressOptions) {
  const timer = useRef<number | null>(null);
  const origin = useRef<{ x: number; y: number } | null>(null);
  const pressed = useRef(false);
  const suppressClick = useRef(false);

  function clearTimer() {
    if (timer.current !== null) {
      window.clearTimeout(timer.current);
      timer.current = null;
    }
  }

  function endPress() {
    clearTimer();
    origin.current = null;
    if (pressed.current) {
      pressed.current = false;
      onRelease?.();
    }
  }

  return {
    onPointerDown(e: PointerEvent<HTMLElement>) {
      if (e.pointerType === "mouse" && e.button !== 0) return;
      pressed.current = false;
      suppressClick.current = false;
      origin.current = { x: e.clientX, y: e.clientY };
      clearTimer();
      // Mouse capture swallows mouseleave and can freeze hover. Touch still needs it.
      if (e.pointerType !== "mouse") {
        try {
          e.currentTarget.setPointerCapture(e.pointerId);
        } catch {
          /* capture is best-effort */
        }
      }
      timer.current = window.setTimeout(() => {
        timer.current = null;
        pressed.current = true;
        suppressClick.current = true;
        onLongPress();
      }, delay);
    },
    onPointerMove(e: PointerEvent<HTMLElement>) {
      if (!origin.current || pressed.current) return;
      const dx = e.clientX - origin.current.x;
      const dy = e.clientY - origin.current.y;
      if (dx * dx + dy * dy > MOVE_CANCEL_PX * MOVE_CANCEL_PX) {
        clearTimer();
        origin.current = null;
      }
    },
    onPointerUp: endPress,
    onPointerCancel: endPress,
    onClick(e: MouseEvent<HTMLElement>) {
      if (!suppressClick.current) return;
      e.preventDefault();
      e.stopPropagation();
      suppressClick.current = false;
    }
  };
}
