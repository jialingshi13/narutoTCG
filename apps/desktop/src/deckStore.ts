import {
  DECK_RULES,
  TEST_DECKS,
  deckFromIds,
  deckFromYdk,
  deckToYdk,
  validateDeck,
  type Deck
} from "@naruto/core";

const STORAGE_KEY = "naruto-tcg-decks";
const ACTIVE_KEY = "naruto-tcg-active-deck";

export type DeckLibrary = {
  decks: Deck[];
  activeId: string;
};

/** Stable id for a saved deck, independent of its contents. */
export function newDeckId(): string {
  return `d${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
}

type StoredDeck = Deck & { id: string };

type Stored = {
  decks: StoredDeck[];
  activeId: string;
};

/** The three built-in test decks, wrapped in the editable Deck shape. */
export function builtinDecks(): StoredDeck[] {
  return Object.entries(TEST_DECKS).map(([key, deck]) => ({
    ...deckFromIds(deck.name, deck.leaderId, deck.cards, "test"),
    id: `builtin:${key}`
  }));
}

export function emptyDeck(leaderId: string, name = "新牌組"): Deck {
  return {
    name,
    leaderId,
    cards: [],
    profile: "test",
    updatedAt: Date.now()
  };
}

function read(): Stored {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { decks: [], activeId: "" };
    const parsed = JSON.parse(raw) as Partial<Stored>;
    const decks = (parsed.decks ?? []).filter((d): d is StoredDeck => Boolean(d && d.id && d.leaderId && Array.isArray(d.cards)));
    return { decks, activeId: parsed.activeId ?? "" };
  } catch {
    return { decks: [], activeId: "" };
  }
}

function write(state: Stored) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    localStorage.setItem(ACTIVE_KEY, state.activeId);
  } catch {
    // storage full or blocked: the editor still works for this session
  }
}

export function loadLibrary(): DeckLibrary {
  const stored = read();
  const customs = stored.decks;
  // Built-ins are always present, and a custom deck shadows a built-in with the same id
  // only if the user actually saved over it (built-ins use the "builtin:" prefix).
  const byId = new Map<string, StoredDeck>();
  for (const deck of builtinDecks()) byId.set(deck.id, deck);
  for (const deck of customs) byId.set(deck.id, deck);
  const decks = [...byId.values()];
  const activeId = decks.some((d) => d.id === stored.activeId) ? stored.activeId : (decks[0]?.id ?? "");
  return { decks, activeId };
}

export function saveLibrary(library: DeckLibrary) {
  const stored: Stored = {
    decks: library.decks.filter((d): d is StoredDeck => Boolean((d as StoredDeck).id)),
    activeId: library.activeId
  };
  write(stored);
}

export function upsertDeck(library: DeckLibrary, id: string, deck: Deck): DeckLibrary {
  const exists = library.decks.some((d) => (d as StoredDeck).id === id);
  const decks = exists
    ? library.decks.map((d) => ((d as StoredDeck).id === id ? { ...deck, id } : d))
    : [...library.decks, { ...deck, id }];
  return { ...library, decks, activeId: library.activeId || id };
}

export function deleteDeck(library: DeckLibrary, id: string): DeckLibrary {
  if (id.startsWith("builtin:")) return library; // built-ins are read-only
  const decks = library.decks.filter((d) => (d as StoredDeck).id !== id);
  const activeId = library.activeId === id ? (decks[0] ? (decks[0] as StoredDeck).id : "") : library.activeId;
  return { decks, activeId };
}

export function duplicateDeck(library: DeckLibrary, id: string): { library: DeckLibrary; newId: string } {
  const source = library.decks.find((d) => (d as StoredDeck).id === id);
  if (!source) return { library, newId: id };
  const copyId = newDeckId();
  const copy: Deck = { ...source, name: `${source.name} 複本`, updatedAt: Date.now() };
  return { library: upsertDeck(library, copyId, copy), newId: copyId };
}

export function deckId(deck: Deck): string {
  return (deck as StoredDeck).id ?? "";
}

/** Export the deck as .ydk text and trigger a download. */
export function downloadDeck(deck: Deck) {
  const text = deckToYdk(deck);
  const blob = new Blob([text], { type: "text/plain;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `${deck.name.replace(/[\\/:*?"<>|]/g, "_") || "deck"}.ydk`;
  a.click();
  URL.revokeObjectURL(url);
}

/** Read a .ydk file the user picked. Returns null when nothing usable was found. */
export async function readDeckFile(file: File, fallbackLeader: string): Promise<Deck | null> {
  const text = await file.text();
  return deckFromYdk(text, fallbackLeader);
}

export function libraryStats(deck: Deck) {
  const issues = validateDeck(deck);
  const total = deck.cards.reduce((sum, entry) => sum + entry.count, 0);
  return {
    total,
    errors: issues.filter((i) => i.level === "error").length,
    warnings: issues.filter((i) => i.level === "warning").length,
    issues,
    target: deck.profile === "official" ? DECK_RULES.officialSize : DECK_RULES.minSize,
    limit: deck.profile === "official" ? DECK_RULES.officialCopies : DECK_RULES.testCopies
  };
}
