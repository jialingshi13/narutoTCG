function repeat(ids: string[], n: number): string[] {
  const out: string[] = [];
  for (let i = 0; i < n; i += 1) out.push(...ids);
  return out;
}

/**
 * Built-in test decks.
 *
 * Every deck must satisfy the same construction rules the editor enforces
 * (`validateDeck`): at most 4 copies of a card id, at least `DECK_RULES.minSize`
 * cards, and every non-EX card must share a colour with the leader - otherwise a
 * card can sit in hand forever and never be summoned. `decks.test.ts` and
 * `deckbuild.test.ts` both assert this.
 */
export const TEST_DECKS = {
  naruto: {
    name: "測試：鳴門",
    leaderId: "ST01-001",
    cards: repeat(["N-004", "N-007", "N-008", "N-011", "P-003", "P-004"], 4)
  },
  sasuke: {
    name: "測試：佐助",
    leaderId: "ST02-001",
    cards: repeat(["N-010", "N-013", "N-015", "N-016", "N-019", "P-002"], 4)
  },
  gaara: {
    name: "測試：我愛羅",
    leaderId: "ST03-001",
    cards: repeat(["N-004", "N-007", "N-008", "N-011", "P-001", "P-004"], 4)
  },
  promo: {
    name: "測試：宣傳卡",
    leaderId: "ST01-001",
    cards: repeat(["P-001", "P-002", "P-003", "P-004", "N-004", "N-008"], 4)
  }
} satisfies Record<string, { name: string; leaderId: string; cards: string[] }>;

export type TestDeckKey = keyof typeof TEST_DECKS;
