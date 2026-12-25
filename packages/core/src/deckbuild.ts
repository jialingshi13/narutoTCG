import { CARD_LIST, CARD_MAP, cardColors, getCard, sharesColor } from "./catalog";
import type { CardDef } from "./types";

/**
 * Deck construction rules.
 *
 * The printed rules are not fully public yet (see docs/rules-baseline.md), so this
 * module keeps the real limits as the target and exposes a relaxed test profile:
 * the card pool is far below 50, so a strict 50/4 build would be unplayable.
 */
export const DECK_RULES = {
  /** Main deck size in the full game. */
  officialSize: 50,
  /** Max copies of one card id in the full game. */
  officialCopies: 4,
  /** Minimum a test-build deck must have to be legal for play. */
  minSize: 10,
  /** Copies allowed per card id in the test build. */
  testCopies: 4,
  /** The deck editor shows the 50/4 target but accepts anything >= minSize. */
  allowShortDecks: true
} as const;

export type DeckCard = { id: string; count: number };

export type Deck = {
  name: string;
  leaderId: string;
  cards: DeckCard[];
  /** Which ruleset the deck was built under. */
  profile: "test" | "official";
  updatedAt: number;
};

export type DeckIssueLevel = "error" | "warning";

export type DeckIssue = {
  level: DeckIssueLevel;
  /** Machine-readable tag, used for grouping in the UI. */
  code:
    | "unknown-card"
    | "no-leader"
    | "bad-leader"
    | "off-colour"
    | "too-many-copies"
    | "too-few-cards"
    | "too-many-cards"
    | "ex-limit";
  message: string;
  cardId?: string;
};

/** Cards that may legally sit in the main deck. */
export function isMainDeckCard(card: CardDef): boolean {
  return card.type !== "chakra" && card.type !== "summon" && card.type !== "leader";
}

/** Every card the editor may offer, grouped for the pool list. */
export function poolCards(): CardDef[] {
  return CARD_LIST.filter(isMainDeckCard);
}

/** Leaders available to build around. */
export function leaderCards(): CardDef[] {
  return CARD_LIST.filter((card) => card.type === "leader");
}

export function totalCount(deck: Deck): number {
  return deck.cards.reduce((sum, entry) => sum + entry.count, 0);
}

/** Expand a deck into the flat id list the engine's GameOptions expects. */
export function deckToCardIds(deck: Deck): string[] {
  const ids: string[] = [];
  for (const entry of deck.cards) {
    for (let i = 0; i < entry.count; i += 1) ids.push(entry.id);
  }
  return ids;
}

/** Build a Deck from a flat id list (used to wrap the built-in TEST_DECKS). */
export function deckFromIds(name: string, leaderId: string, ids: string[], profile: Deck["profile"] = "test"): Deck {
  const counts = new Map<string, number>();
  for (const id of ids) counts.set(id, (counts.get(id) ?? 0) + 1);
  return {
    name,
    leaderId,
    cards: [...counts.entries()].map(([id, count]) => ({ id, count })),
    profile,
    updatedAt: Date.now()
  };
}

/** How many copies of `cardId` the deck currently holds. */
export function countOf(deck: Deck, cardId: string): number {
  return deck.cards.find((entry) => entry.id === cardId)?.count ?? 0;
}

/** Add one copy, returning a new deck (immutable so React state stays predictable). */
export function addCard(deck: Deck, cardId: string): Deck {
  const card = CARD_MAP[cardId];
  if (!card || !isMainDeckCard(card)) return deck;
  const limit = deck.profile === "official" ? DECK_RULES.officialCopies : DECK_RULES.testCopies;
  const current = countOf(deck, cardId);
  if (current >= limit) return deck;
  const cards = deck.cards.map((entry) => (entry.id === cardId ? { ...entry, count: entry.count + 1 } : entry));
  if (current === 0) cards.push({ id: cardId, count: 1 });
  return { ...deck, cards, updatedAt: Date.now() };
}

/** Remove one copy; drops the row at zero. */
export function removeCard(deck: Deck, cardId: string): Deck {
  const cards: DeckCard[] = [];
  for (const entry of deck.cards) {
    if (entry.id !== cardId) {
      cards.push(entry);
      continue;
    }
    if (entry.count > 1) cards.push({ ...entry, count: entry.count - 1 });
  }
  return { ...deck, cards, updatedAt: Date.now() };
}

/** Set an exact count (clamped to the copy limit); 0 removes the row. */
export function setCount(deck: Deck, cardId: string, count: number): Deck {
  const limit = deck.profile === "official" ? DECK_RULES.officialCopies : DECK_RULES.testCopies;
  const next = Math.max(0, Math.min(Math.floor(count), limit));
  const cards = deck.cards.filter((entry) => entry.id !== cardId);
  if (next > 0) cards.push({ id: cardId, count: next });
  return { ...deck, cards, updatedAt: Date.now() };
}

export function setLeader(deck: Deck, leaderId: string): Deck {
  return { ...deck, leaderId, updatedAt: Date.now() };
}

/**
 * Validate a deck. Errors block play; warnings are advisory (e.g. the test build
 * being short of the official 50).
 */
export function validateDeck(deck: Deck): DeckIssue[] {
  const issues: DeckIssue[] = [];
  const leader = CARD_MAP[deck.leaderId];

  if (!leader) {
    issues.push({ level: "error", code: "no-leader", message: "尚未選擇領袖。" });
    return issues;
  }
  if (leader.type !== "leader") {
    issues.push({ level: "error", code: "bad-leader", message: `${leader.name} 不是領袖卡。` });
  }
  if (cardColors(leader).length === 0) {
    issues.push({ level: "error", code: "bad-leader", message: `領袖 ${leader.name} 沒有顏色，無法構築。` });
  }

  const limit = deck.profile === "official" ? DECK_RULES.officialCopies : DECK_RULES.testCopies;
  let total = 0;

  for (const entry of deck.cards) {
    const card = CARD_MAP[entry.id];
    if (!card) {
      issues.push({ level: "error", code: "unknown-card", message: `未知卡號 ${entry.id}。`, cardId: entry.id });
      continue;
    }
    if (!isMainDeckCard(card)) {
      issues.push({
        level: "error",
        code: "unknown-card",
        message: `${card.name}（${card.id}）不能放入主牌組。`,
        cardId: entry.id
      });
      continue;
    }
    total += entry.count;

    if (entry.count > limit) {
      issues.push({
        level: "error",
        code: "too-many-copies",
        message: `${card.name} 放了 ${entry.count} 張，上限 ${limit} 張。`,
        cardId: entry.id
      });
    }
    if (card.type !== "ex" && !sharesColor(leader, card)) {
      const colours = cardColors(card).join("／");
      issues.push({
        level: "error",
        code: "off-colour",
        message: `${card.name}（${card.id}）顏色 ${colours} 與領袖 ${cardColors(leader).join("／")} 不符，永遠無法登場。`,
        cardId: entry.id
      });
    }
  }

  const target = deck.profile === "official" ? DECK_RULES.officialSize : DECK_RULES.minSize;
  if (total < target) {
    issues.push({
      level: deck.profile === "official" ? "error" : "warning",
      code: "too-few-cards",
      message:
        deck.profile === "official"
          ? `主牌 ${total} 張，正式構築需要 ${DECK_RULES.officialSize} 張。`
          : `主牌 ${total} 張，測試構築至少 ${DECK_RULES.minSize} 張。`
    });
  }
  if (deck.profile === "official" && total > DECK_RULES.officialSize) {
    issues.push({
      level: "error",
      code: "too-many-cards",
      message: `主牌 ${total} 張，超過正式上限 ${DECK_RULES.officialSize} 張。`
    });
  }

  return issues;
}

export function isPlayable(deck: Deck): boolean {
  return validateDeck(deck).every((issue) => issue.level !== "error");
}

/** Cards in the pool the current leader may legally use. */
export function playablePool(leaderId: string): CardDef[] {
  const leader = CARD_MAP[leaderId];
  if (!leader) return poolCards();
  return poolCards().filter((card) => card.type === "ex" || sharesColor(leader, card));
}

/** Keep the engine's GameOptions shape, but read from a Deck. */
export function toGameDeckSpec(deck: Deck): { leaderId: string; cards: string[] } {
  return { leaderId: deck.leaderId, cards: deckToCardIds(deck) };
}

/**
 * ygopro-compatible text form: one section per zone, `#` comments, card ids per line.
 * This project has no passcodes, so ids are written as-is; unknown lines are ignored
 * on read so a real .ydk file never crashes the importer.
 */
export function deckToYdk(deck: Deck): string {
  const lines: string[] = ["#created by naruto-tcg-sim", "#main"];
  for (const entry of deck.cards) {
    for (let i = 0; i < entry.count; i += 1) lines.push(entry.id);
  }
  lines.push("#extra", "#side", `#leader ${deck.leaderId}`, `#name ${deck.name}`);
  return lines.join("\n") + "\n";
}

export function deckFromYdk(text: string, fallbackLeader: string): Deck | null {
  const ids: string[] = [];
  let leader = "";
  let name = "";
  let inMain = false;

  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    if (line.startsWith("#leader ")) {
      leader = line.slice(8).trim();
      continue;
    }
    if (line.startsWith("#name ")) {
      name = line.slice(6).trim();
      continue;
    }
    if (line === "#main") {
      inMain = true;
      continue;
    }
    if (line.startsWith("#extra") || line.startsWith("#side")) {
      inMain = false;
      continue;
    }
    if (line.startsWith("#") || line.startsWith("!")) continue;
    if (!inMain) continue;
    if (CARD_MAP[line] && isMainDeckCard(CARD_MAP[line])) ids.push(line);
  }

  if (ids.length === 0) return null;
  const leaderId = CARD_MAP[leader]?.type === "leader" ? leader : fallbackLeader;
  return deckFromIds(name || "匯入牌組", leaderId, ids);
}

/** Small deterministic hash so storage keys stay stable across renames. */
export function deckKey(deck: Deck): string {
  return `${deck.leaderId}:${deck.cards
    .map((entry) => `${entry.id}x${entry.count}`)
    .sort()
    .join(",")}`;
}

/** True when every card in the deck is one the leader can actually play. */
export function coloursOk(deck: Deck): boolean {
  const leader = getCard(deck.leaderId);
  return deck.cards.every((entry) => {
    const card = CARD_MAP[entry.id];
    if (!card) return false;
    if (card.type === "ex") return true;
    return sharesColor(leader, card);
  });
}
