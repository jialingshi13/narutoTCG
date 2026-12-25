import { getCard } from "./catalog";
import type { Duel } from "./engine";
import type { GameResponse, LegalAction, PlayerAction, PlayerId } from "./types";

function other(player: PlayerId): PlayerId {
  return player === 0 ? 1 : 0;
}

function actorOf(duel: Duel): PlayerId {
  const state = duel.state;
  if (state.pending) return state.pending.player;
  if (state.attack) return state.attack.cutInPlayer;
  return state.turnPlayer;
}

function findCard(duel: Duel, iid: string) {
  for (const player of duel.state.players) {
    if (player.leader.iid === iid) return player.leader;
    const zones = [player.hand, player.characters, player.supports, player.trash, player.deck];
    for (const zone of zones) {
      const card = zone.find((item) => item.iid === iid);
      if (card) return card;
    }
  }
  return null;
}

function dmgOf(duel: Duel, iid: string): number {
  const card = findCard(duel, iid);
  if (!card || card.cardId === "hidden") return 0;
  return Math.max(0, (getCard(card.cardId).dmg ?? 0) + card.dmgMod);
}

function powOf(duel: Duel, iid: string): number {
  const card = findCard(duel, iid);
  if (!card || card.cardId === "hidden") return 0;
  return Math.max(0, ((getCard(card.cardId).pow ?? 0) + card.powMod) * card.powMul);
}

function hpLeft(duel: Duel, iid: string): number {
  const card = findCard(duel, iid);
  if (!card || card.cardId === "hidden") return 0;
  return Math.max(0, (getCard(card.cardId).hp ?? 0) - card.damage);
}

function pickPending(duel: Duel, player: PlayerId): GameResponse {
  const pending = duel.state.pending;
  if (!pending || pending.player !== player) {
    return { type: "optional", accept: false };
  }
  if (pending.kind === "mulligan") {
    const hand = duel.state.players[player].hand;
    const hasCharacter = hand.some((card) => {
      const type = getCard(card.cardId).type;
      return type === "character" || type === "ex";
    });
    return { type: "mulligan", redraw: !hasCharacter };
  }
  if (pending.kind === "optional") {
    return { type: "optional", accept: true };
  }
  const take = Math.max(pending.min, Math.min(pending.max, pending.options.length > 0 && pending.min === 0 ? 1 : pending.min));
  return { type: "select", iids: pending.options.slice(0, take).map((opt) => opt.iid) };
}

function scoreAction(duel: Duel, player: PlayerId, item: LegalAction): number {
  const action = item.action;
  const me = duel.state.players[player];
  const opp = duel.state.players[other(player)];
  const spent = me.chakra.filter((card) => card.faceDown).length;

  if (action.type === "attack" && action.target.kind === "leader") {
    const dmg = dmgOf(duel, action.attackerIid);
    if (dmg >= opp.life) return 1000 + dmg;
    return 420 + dmg * 8;
  }
  if (action.type === "attack" && action.target.kind === "character") {
    const pow = powOf(duel, action.attackerIid);
    const hp = hpLeft(duel, action.target.iid);
    if (pow >= hp) return 500 + pow;
    return 260 + pow;
  }
  if (action.type === "summon") {
    const card = me.hand.find((itemCard) => itemCard.iid === action.iid);
    const pow = card ? getCard(card.cardId).pow ?? 0 : 0;
    return 360 + pow;
  }
  if (action.type === "summonEx") return 380;
  if (action.type === "activateMain") return 300;
  if (action.type === "activateSupport") {
    if (duel.state.attack && duel.state.attack.attackerPlayer !== player) return 340;
    return 220;
  }
  if (action.type === "recover") {
    if (spent >= 2) return 280;
    if (spent >= 1 && me.characters.length === 0) return 200;
    return 40;
  }
  if (action.type === "setSupport") return 160;
  if (action.type === "passCutIn") return 80;
  if (action.type === "endTurn") return 10;
  return 50;
}

export function chooseAiAction(duel: Duel, player: PlayerId): PlayerAction | null {
  const actions = duel.legalActions(player);
  if (actions.length === 0) return null;
  let best = actions[0];
  let bestScore = scoreAction(duel, player, best);
  for (const item of actions.slice(1)) {
    const score = scoreAction(duel, player, item);
    if (score > bestScore) {
      best = item;
      bestScore = score;
    }
  }
  return best.action;
}

export function chooseAiResponse(duel: Duel, player: PlayerId): GameResponse | null {
  if (duel.state.winner !== null) return null;
  if (actorOf(duel) !== player) return null;
  if (duel.state.pending) return pickPending(duel, player);
  const action = chooseAiAction(duel, player);
  return action ? { type: "action", action } : null;
}

export async function stepAi(duel: Duel, player: PlayerId): Promise<boolean> {
  const response = chooseAiResponse(duel, player);
  if (!response) return false;
  await duel.setResponse(response);
  return true;
}

export async function playAiUntil(duel: Duel, aiPlayer: PlayerId, maxSteps = 80): Promise<number> {
  let steps = 0;
  while (steps < maxSteps && duel.state.winner === null) {
    const acted = await stepAi(duel, aiPlayer);
    if (!acted) break;
    steps += 1;
  }
  return steps;
}

export async function playAiGame(duel: Duel, maxSteps = 500): Promise<number> {
  await duel.start();
  let steps = 0;
  while (steps < maxSteps && duel.state.winner === null) {
    const actor = actorOf(duel);
    const acted = await stepAi(duel, actor);
    if (!acted) break;
    steps += 1;
  }
  return steps;
}
