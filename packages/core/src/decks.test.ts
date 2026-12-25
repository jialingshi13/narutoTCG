import assert from "node:assert/strict";
import { test } from "node:test";
import { cardColors, CARD_MAP, getCard, sharesColor } from "./catalog";
import { deckFromIds, isPlayable, validateDeck } from "./deckbuild";
import { TEST_DECKS } from "./decks";

/**
 * A card of an off-colour can never be summoned, so it would clog the hand for the whole
 * game. These assertions keep every test deck playable.
 */
for (const [key, deck] of Object.entries(TEST_DECKS)) {
  test(`test deck "${key}" only contains cards its leader can play`, () => {
    const leader = getCard(deck.leaderId);
    assert.ok(cardColors(leader).length > 0, `${deck.leaderId} has no colour`);

    const offenders = deck.cards.filter((cardId) => {
      const card = getCard(cardId);
      if (card.type === "ex") return false; // EX cards are tributed in, colour-exempt
      return !sharesColor(leader, card);
    });

    assert.deepEqual(
      offenders,
      [],
      `deck "${key}" (leader ${leader.name} ${cardColors(leader).join("/")}) holds off-colour cards: ${offenders
        .map((id) => `${id} ${getCard(id).name} ${cardColors(getCard(id)).join("/")}`)
        .join(", ")}`
    );
  });

  test(`test deck "${key}" only references cards that exist`, () => {
    for (const cardId of deck.cards) {
      assert.ok(CARD_MAP[cardId], `deck "${key}" references unknown card ${cardId}`);
    }
  });

  // The editor enforces these same rules, so a built-in deck must pass them too -
  // otherwise the first thing a user sees in the deck builder is a wall of red errors.
  test(`test deck "${key}" passes the deck builder's own validation`, () => {
    const built = deckFromIds(deck.name, deck.leaderId, deck.cards);
    const issues = validateDeck(built);
    const errors = issues.filter((i) => i.level === "error");
    assert.deepEqual(errors.map((i) => i.message), [], `deck "${key}" has construction errors`);
    assert.equal(isPlayable(built), true);
  });

  test(`test deck "${key}" respects the per-card copy limit`, () => {
    const counts = new Map<string, number>();
    for (const id of deck.cards) counts.set(id, (counts.get(id) ?? 0) + 1);
    for (const [id, count] of counts) {
      assert.ok(count <= 4, `deck "${key}" has ${count} copies of ${id}, limit is 4`);
    }
  });
}

test("promo cards are playable characters with explicit no-effect text", () => {
  for (const id of ["P-001", "P-002", "P-003", "P-004"]) {
    const card = getCard(id);
    assert.equal(card.type, "character");
    assert.equal(card.dmg, 3);
    assert.equal(card.pow, 6);
    assert.equal(card.hp, 6);
    assert.match(card.text, /效果未收錄/);
    assert.match(card.image, /\.webp$/);
  }
});

test("every card image is a webp under cards/", () => {
  for (const card of Object.values(CARD_MAP)) {
    assert.match(card.image, /^cards\/.+\.webp$/, `${card.id} image is ${card.image}`);
  }
});
