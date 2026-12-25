import type { DetailTarget } from "./CardDetail";

type Listener = (target: DetailTarget | null) => void;

let listener: Listener | null = null;

/** Hover updates stay inside the detail panel so the battle board does not re-render. */
export function bindHover(fn: Listener): () => void {
  listener = fn;
  return () => {
    if (listener === fn) listener = null;
  };
}

export function setHoverTarget(target: DetailTarget | null) {
  listener?.(target);
}
