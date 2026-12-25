import assert from "node:assert/strict";
import { test } from "node:test";
import { createGame, playAiGame, TEST_DECKS } from "./index";

test("visible state hides opponent hand and deck", async () => {
  const duel = createGame({
    seed: 9,
    firstPlayer: 0,
    decks: [TEST_DECKS.naruto, TEST_DECKS.sasuke]
  });
  await duel.start();
  while (duel.state.pending?.kind === "mulligan") {
    await duel.setResponse({ type: "mulligan", redraw: false });
  }
  const view = duel.visibleState(0);
  assert.ok(view.players[1].hand.length > 0);
  assert.equal(view.players[1].hand.every((card) => card.cardId === "hidden"), true);
  assert.equal(view.players[1].deck.every((card) => card.cardId === "hidden"), true);
  assert.equal(view.players[0].hand.every((card) => card.cardId !== "hidden"), true);
  const hostView = duel.visibleState(1);
  assert.equal(hostView.players[0].hand.every((card) => card.cardId === "hidden"), true);
});

test("heuristic AI can finish a full game", async () => {
  const duel = createGame({
    seed: 21,
    firstPlayer: 0,
    decks: [TEST_DECKS.naruto, TEST_DECKS.sasuke]
  });
  const steps = await playAiGame(duel, 600);
  assert.ok(steps > 10, "AI should take multiple actions");
  assert.notEqual(duel.state.winner, null, "AI vs AI should reach a winner");
});
