import assert from "node:assert/strict";
import { test } from "node:test";
import { createGame, TEST_DECKS } from "./index";

async function skipMulligan(duel: ReturnType<typeof createGame>) {
  await duel.start();
  while (duel.state.pending?.kind === "mulligan") {
    await duel.setResponse({ type: "mulligan", redraw: false });
  }
}

test("setup draws opening hands and enters main", async () => {
  const duel = createGame({
    seed: 7,
    firstPlayer: 0,
    decks: [TEST_DECKS.naruto, TEST_DECKS.sasuke]
  });
  await skipMulligan(duel);
  assert.equal(duel.state.phase, "main");
  assert.equal(duel.state.players[0].hand.length, 6);
  assert.equal(duel.state.players[1].hand.length, 5);
  assert.equal(duel.state.players[0].life, 20);
  assert.equal(duel.state.players[1].life, 22);
});

test("can summon, end turn, and attack leader", async () => {
  const duel = createGame({
    seed: 11,
    firstPlayer: 0,
    decks: [TEST_DECKS.naruto, TEST_DECKS.sasuke]
  });
  await skipMulligan(duel);

  const summon = duel.legalActions(0).find((item) => item.action.type === "summon");
  assert.ok(summon, "player 1 should be able to summon");
  await duel.setResponse({ type: "action", action: summon!.action });
  assert.equal(duel.state.players[0].characters.length, 1);

  await duel.setResponse({ type: "action", action: { type: "endTurn" } });
  assert.equal(duel.state.turnPlayer, 1);

  await duel.setResponse({ type: "action", action: { type: "endTurn" } });
  assert.equal(duel.state.turnPlayer, 0);
  assert.equal(duel.state.turn, 3);

  const attack = duel.legalActions(0).find((item) => item.action.type === "attack" && item.action.target.kind === "leader");
  assert.ok(attack, "summoned character or leader should be able to attack on later turn");
  await duel.setResponse({ type: "action", action: attack!.action });
  assert.ok(duel.state.attack);
  await duel.setResponse({ type: "action", action: { type: "passCutIn" } });
  await duel.setResponse({ type: "action", action: { type: "passCutIn" } });
  assert.equal(duel.state.attack, null);
  assert.ok(duel.state.players[1].life < 22);
});

test("recover flips chakra back up", async () => {
  const duel = createGame({
    seed: 3,
    firstPlayer: 0,
    decks: [TEST_DECKS.naruto, TEST_DECKS.sasuke]
  });
  await skipMulligan(duel);
  await duel.setResponse({ type: "action", action: { type: "endTurn" } });
  await duel.setResponse({ type: "action", action: { type: "endTurn" } });
  duel.state.players[0].chakra[0].faceDown = true;
  const recover = duel.legalActions(0).find((item) => item.action.type === "recover");
  assert.ok(recover);
  await duel.setResponse({ type: "action", action: { type: "recover" } });
  assert.equal(duel.state.players[0].chakra.every((card) => !card.faceDown), true);
  assert.equal(duel.state.players[0].leader.rested, true);
});
