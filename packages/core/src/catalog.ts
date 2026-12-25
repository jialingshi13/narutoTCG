import cardsJson from "@naruto/data/cards.json";
import type { CardDef } from "./types";

const catalog = cardsJson as { cards: CardDef[] };

export const CARD_LIST: CardDef[] = catalog.cards;

export const CARD_MAP: Record<string, CardDef> = Object.fromEntries(
  CARD_LIST.map((card) => [card.id, card])
);

export function getCard(id: string): CardDef {
  const card = CARD_MAP[id];
  if (!card) throw new Error(`Unknown card ${id}`);
  return card;
}

/** UI-safe lookup: hover and render paths must not throw on a missing id. */
export function tryGetCard(id: string | undefined | null): CardDef | null {
  if (!id || id === "hidden") return null;
  return CARD_MAP[id] ?? null;
}

export const COLOR_TRAITS = ["風", "火", "雷", "水", "土"];

export function cardColors(card: CardDef): string[] {
  return (card.colors ?? card.traits ?? []).filter((trait) => COLOR_TRAITS.includes(trait));
}

export function sharesColor(leader: CardDef, card: CardDef): boolean {
  const leaderColors = cardColors(leader);
  const colors = cardColors(card);
  if (colors.length === 0) return true;
  return colors.some((color) => leaderColors.includes(color));
}
