import assert from "node:assert/strict";
import { test } from "node:test";
import { CARD_MAP, getCard } from "./catalog";
import {
  DECK_RULES,
  addCard,
  coloursOk,
  countOf,
  deckFromIds,
  deckFromYdk,
  deckToCardIds,
  deckToYdk,
  isMainDeckCard,
  isPlayable,
  playablePool,
  poolCards,
  removeCard,
  setCount,
  setLeader,
  validateDeck,
  type Deck
} from "./deckbuild";

const LEADER = "ST01-001"; // 渦卷鳴門, 風
const WIND_CHAR = "N-004"; // 渦卷鳴門, no colour
const FIRE_CHAR = "N-006"; // 自來也, 火 — off-colour for a wind leader
const EX_CARD = "N-005"; // 蝦蟆文太, EX, 水 — exempt from the colour rule

function base(): Deck {
  return deckFromIds("測試", LEADER, [WIND_CHAR, WIND_CHAR, WIND_CHAR]);
}

test("deckToCardIds expands counts, grouped by first appearance", () => {
  const deck = deckFromIds("d", LEADER, ["N-004", "N-008", "N-004"]);
  // deckFromIds folds duplicates into one row, so the expansion groups them
  assert.deepEqual(deckToCardIds(deck), ["N-004", "N-004", "N-008"]);
  assert.equal(deck.cards.length, 2);
});

test("addCard respects the per-card copy limit", () => {
  let deck = base();
  for (let i = 0; i < 10; i += 1) deck = addCard(deck, WIND_CHAR);
  assert.equal(countOf(deck, WIND_CHAR), DECK_RULES.testCopies);
});

test("addCard ignores cards that cannot go in a main deck", () => {
  let deck = base();
  for (const id of ["C-001", "S-001", "ST01-001"]) {
    const before = deckToCardIds(deck).length;
    deck = addCard(deck, id);
    assert.equal(deckToCardIds(deck).length, before, `${id} should not be addable`);
  }
});

test("addCard ignores unknown ids", () => {
  const deck = addCard(base(), "NOPE-999");
  assert.equal(countOf(deck, "NOPE-999"), 0);
});

test("removeCard drops the row at zero", () => {
  let deck = deckFromIds("d", LEADER, [WIND_CHAR]);
  deck = removeCard(deck, WIND_CHAR);
  assert.equal(countOf(deck, WIND_CHAR), 0);
  assert.equal(deck.cards.length, 0);
});

test("setCount clamps to the copy limit and to zero", () => {
  const deck = setCount(base(), WIND_CHAR, 99);
  assert.equal(countOf(deck, WIND_CHAR), DECK_RULES.testCopies);
  const cleared = setCount(deck, WIND_CHAR, -5);
  assert.equal(countOf(cleared, WIND_CHAR), 0);
});

test("off-colour cards are reported as errors", () => {
  const deck = deckFromIds("d", LEADER, [WIND_CHAR, FIRE_CHAR]);
  const issues = validateDeck(deck);
  const off = issues.filter((i) => i.code === "off-colour");
  assert.equal(off.length, 1);
  assert.equal(off[0].cardId, FIRE_CHAR);
  assert.equal(isPlayable(deck), false);
});

test("EX cards are exempt from the colour rule", () => {
  const deck = deckFromIds("d", LEADER, [WIND_CHAR, EX_CARD]);
  assert.equal(validateDeck(deck).filter((i) => i.code === "off-colour").length, 0);
});

test("a short test deck is a warning, not an error", () => {
  const deck = deckFromIds("d", LEADER, [WIND_CHAR, WIND_CHAR]);
  const issues = validateDeck(deck);
  assert.equal(issues.filter((i) => i.level === "error").length, 0);
  assert.equal(issues.filter((i) => i.code === "too-few-cards" && i.level === "warning").length, 1);
});

test("an official deck must hit 50 and may not exceed it", () => {
  const short = { ...deckFromIds("d", LEADER, [WIND_CHAR]), profile: "official" as const };
  assert.equal(validateDeck(short).filter((i) => i.code === "too-few-cards" && i.level === "error").length, 1);
});

test("too many copies is an error", () => {
  const deck: Deck = {
    name: "d",
    leaderId: LEADER,
    cards: [{ id: WIND_CHAR, count: DECK_RULES.officialCopies + 1 }],
    profile: "official",
    updatedAt: 0
  };
  assert.equal(validateDeck(deck).filter((i) => i.code === "too-many-copies").length, 1);
});

test("a missing or non-leader leader is an error", () => {
  const noLeader: Deck = { ...base(), leaderId: "" };
  assert.equal(validateDeck(noLeader).some((i) => i.code === "no-leader"), true);

  const wrongLeader: Deck = { ...base(), leaderId: WIND_CHAR };
  assert.equal(validateDeck(wrongLeader).some((i) => i.code === "bad-leader"), true);
});

test("setLeader keeps the deck object shape", () => {
  const deck = setLeader(base(), "ST02-001");
  assert.equal(deck.leaderId, "ST02-001");
  assert.equal(deck.cards.length, 1);
});

test("coloursOk matches validateDeck's off-colour findings", () => {
  assert.equal(coloursOk(deckFromIds("d", LEADER, [WIND_CHAR])), true);
  assert.equal(coloursOk(deckFromIds("d", LEADER, [WIND_CHAR, FIRE_CHAR])), false);
});

test(".ydk round-trips the main deck and leader", () => {
  const deck = deckFromIds("我的牌組", LEADER, ["N-004", "N-008", "N-008", "N-011"]);
  const text = deckToYdk(deck);
  const back = deckFromYdk(text, LEADER);
  assert.ok(back);
  assert.equal(back!.leaderId, LEADER);
  assert.equal(back!.name, "我的牌組");
  assert.deepEqual(deckToCardIds(back!).sort(), deckToCardIds(deck).sort());
});

test(".ydk import ignores unknown passcodes and non-main sections", () => {
  const text = [
    "#created by edopro",
    "#main",
    "N-004",
    "99999999",
    "C-001", // chakra: not a main deck card
    "#extra",
    "N-005",
    "#side",
    "N-008"
  ].join("\n");
  const deck = deckFromYdk(text, LEADER);
  assert.ok(deck);
  assert.deepEqual(deckToCardIds(deck!), ["N-004"]);
});

test(".ydk import returns null when there is nothing usable", () => {
  assert.equal(deckFromYdk("#main\n#extra\n", LEADER), null);
  assert.equal(deckFromYdk("", LEADER), null);
});

test(".ydk import falls back to the given leader when #leader is missing or wrong", () => {
  const noLeader = deckFromYdk("#main\nN-004\n", LEADER);
  assert.equal(noLeader!.leaderId, LEADER);

  const badLeader = deckFromYdk("#main\nN-004\n#leader N-004\n", LEADER);
  assert.equal(badLeader!.leaderId, LEADER, "a non-leader #leader must not be accepted");
});

test("isMainDeckCard excludes leader, chakra and summon", () => {
  assert.equal(isMainDeckCard(getCard("ST01-001")), false);
  assert.equal(isMainDeckCard(getCard("C-001")), false);
  assert.equal(isMainDeckCard(getCard("S-001")), false);
  assert.equal(isMainDeckCard(getCard(WIND_CHAR)), true);
});

test("every card id referenced by the rules exists", () => {
  for (const id of [LEADER, WIND_CHAR, FIRE_CHAR, EX_CARD]) {
    assert.ok(CARD_MAP[id], `${id} missing from the catalog`);
  }
});

test("poolCards offers every main-deck card, playablePool only the legal ones", () => {
  const all = poolCards();
  const legal = playablePool(LEADER);

  assert.ok(all.every(isMainDeckCard), "poolCards must not leak leader/chakra/summon cards");
  assert.ok(all.length > legal.length, "the unfiltered pool must be strictly larger");
  assert.ok(legal.every((card) => all.some((c) => c.id === card.id)), "playablePool is a subset");

  // The off-colour character is offered by the full pool but filtered from the playable one.
  assert.ok(all.some((card) => card.id === FIRE_CHAR));
  assert.ok(!legal.some((card) => card.id === FIRE_CHAR));
  // EX cards stay available regardless of colour.
  assert.ok(legal.some((card) => card.id === EX_CARD));
});

