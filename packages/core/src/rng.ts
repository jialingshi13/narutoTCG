export function nextRng(state: number): { state: number; value: number } {
  let t = (state + 0x6d2b79f5) | 0;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return { state: t, value: ((t ^ (t >>> 14)) >>> 0) / 4294967296 };
}

export function shuffle<T>(items: T[], rngState: number): { items: T[]; rngState: number } {
  const next = items.slice();
  let state = rngState;
  for (let i = next.length - 1; i > 0; i -= 1) {
    const roll = nextRng(state);
    state = roll.state;
    const j = Math.floor(roll.value * (i + 1));
    [next[i], next[j]] = [next[j], next[i]];
  }
  return { items: next, rngState: state };
}
