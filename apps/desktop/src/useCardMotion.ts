import { useEffect, useLayoutEffect, useRef } from "react";

type Snapshot = { rect: DOMRect; zone: string };

const DURATION = 280;
const EASING = "cubic-bezier(.2,.8,.2,1)";

function prefersReducedMotion(): boolean {
  return typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches === true;
}

/** The nearest zone the card currently lives in, used to detect a zone change. */
function zoneOf(el: Element): string {
  return el.closest("[data-zone]")?.getAttribute("data-zone") ?? "";
}

/**
 * FLIP animation across re-renders. Call it with no dependency list from a component that
 * renders cards carrying `data-iid`; after every commit it compares each card's box with
 * the previous commit and, for cards that moved, plays a short translate so the motion
 * reads as continuous (hand -> field, field -> trash, deck -> hand).
 */
export function useCardMotion(enabled = true, revision?: string | number) {
  const previous = useRef<Map<string, Snapshot>>(new Map());

  useLayoutEffect(() => {
    const nodes = Array.from(document.querySelectorAll<HTMLElement>("[data-iid]"));
    const next = new Map<string, Snapshot>();

    if (!enabled || prefersReducedMotion()) {
      for (const node of nodes) {
        const iid = node.dataset.iid;
        if (!iid) continue;
        next.set(iid, { rect: node.getBoundingClientRect(), zone: zoneOf(node) });
      }
      previous.current = next;
      return;
    }

    for (const node of nodes) {
      const iid = node.dataset.iid;
      if (!iid) continue;
      const rect = node.getBoundingClientRect();
      const zone = zoneOf(node);
      next.set(iid, { rect, zone });

      const before = previous.current.get(iid);
      if (!before) continue;

      const dx = before.rect.left - rect.left;
      const dy = before.rect.top - rect.top;
      const resized = Math.abs(before.rect.width - rect.width) > 1 || Math.abs(before.rect.height - rect.height) > 1;
      const moved = Math.abs(dx) > 1 || Math.abs(dy) > 1;
      if (!moved && !resized) continue;

      // A card that changes zone gets the full travel animation; one that merely
      // reflows inside its zone gets a shorter, subtler nudge.
      const changedZone = before.zone !== zone;
      const frames: Keyframe[] = [];
      if (moved) frames.push({ transform: `translate(${dx}px, ${dy}px)` });
      if (resized) {
        frames[0] = {
          ...(frames[0] ?? {}),
          transform: `${frames[0]?.transform ?? ""} scale(${before.rect.width / rect.width || 1})`
        };
      }
      if (frames.length === 0) continue;
      frames.push({ transform: "translate(0, 0) scale(1)" });

      node.animate(frames, {
        duration: changedZone ? DURATION : DURATION * 0.6,
        easing: EASING,
        composite: "replace"
      });
    }

    previous.current = next;
  }, [enabled, revision]);
}

/** One-shot animation applied whenever `key` changes, e.g. a card entering play. */
export function usePulseOnChange(key: string | number, selector: string, animation: string, duration = 260) {
  const last = useRef(key);
  useEffect(() => {
    if (last.current === key) return;
    last.current = key;
    if (prefersReducedMotion()) return;
    const node = document.querySelector(selector);
    if (!node) return;
    node.animate(
      animation === "pulse"
        ? [{ transform: "scale(1)" }, { transform: "scale(1.14)" }, { transform: "scale(1)" }]
        : [{ opacity: 0.4 }, { opacity: 1 }],
      { duration, easing: "ease-out" }
    );
  }, [key, selector, animation, duration]);
}

export { prefersReducedMotion };
