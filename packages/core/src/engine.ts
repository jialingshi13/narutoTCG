import { getScript } from "@naruto/scripts";
import type { CardScript, ScriptApi, ScriptCard } from "@naruto/scripts";
import { getCard, sharesColor } from "./catalog";
import { shuffle } from "./rng";
import type {
  AttackState,
  CardInstance,
  GameMessage,
  GameOptions,
  GameResponse,
  GameState,
  LegalAction,
  PlayerAction,
  PlayerId,
  PlayerState
} from "./types";

const CHAR_LIMIT = 5;
const SUPPORT_LIMIT = 5;

function other(player: PlayerId): PlayerId {
  return player === 0 ? 1 : 0;
}

function cloneState(state: GameState): GameState {
  return structuredClone(state);
}

export class Duel {
  state: GameState;
  private waiting: ((response: GameResponse) => void) | null = null;
  private chain: Promise<void> = Promise.resolve();
  private busy = false;

  constructor(options: GameOptions) {
    this.state = createInitialState(options);
  }

  private async untilPaused() {
    while (this.busy && !this.state.pending && this.state.winner === null) {
      await new Promise((resolve) => setTimeout(resolve, 0));
    }
  }

  getMessages(): GameMessage[] {
    return this.state.messages;
  }

  process(): "awaiting" | "continue" | "end" {
    if (this.state.winner !== null) return "end";
    if (this.state.pending) return "awaiting";
    return "continue";
  }

  async setResponse(response: GameResponse): Promise<void> {
    if (this.waiting) {
      const resolve = this.waiting;
      this.waiting = null;
      resolve(response);
      await this.untilPaused();
      return;
    }
    if (response.type === "action") {
      this.busy = true;
      this.chain = this.applyAction(response.action).finally(() => {
        this.busy = false;
      });
      await this.untilPaused();
    }
  }

  async start(): Promise<void> {
    this.busy = true;
    this.chain = this.runSetup().finally(() => {
      this.busy = false;
    });
    await this.untilPaused();
  }

  legalActions(player: PlayerId): LegalAction[] {
    const state = this.state;
    if (state.pending || state.winner !== null) return [];
    const actions: LegalAction[] = [];
    const me = state.players[player];

    if (state.attack) {
      if (state.attack.cutInPlayer !== player) return [];
      for (const card of [...me.hand, ...me.supports]) {
        const script = getScript(card.cardId);
        if (!script.support) continue;
        if (!this.canUseSupport(player, card, card.faceDown ? "support" : "hand", true)) continue;
        actions.push({
          action: { type: "activateSupport", iid: card.iid, from: card.faceDown ? "support" : "hand" },
          label: `發動支援：${getCard(card.cardId).name}`
        });
      }
      actions.push({ action: { type: "passCutIn" }, label: "不發動支援" });
      return actions;
    }

    if (state.phase !== "main" || state.turnPlayer !== player) return [];

    if (!me.summon.rested && me.characters.length < CHAR_LIMIT) {
      for (const card of me.hand) {
        const def = getCard(card.cardId);
        if (def.type === "character" && this.canPlayColor(player, def.id)) {
          actions.push({ action: { type: "summon", iid: card.iid }, label: `登場：${def.name}` });
        }
      }
    }

    for (const card of me.hand) {
      const def = getCard(card.cardId);
      if (def.type === "ex" && me.characters.length < CHAR_LIMIT && this.exTributes(player, card).length > 0) {
        actions.push({
          action: { type: "summonEx", iid: card.iid, tributeIids: this.exTributes(player, card)[0] },
          label: `EX登場：${def.name}`
        });
      }
      if (def.supportCost && me.supports.length < SUPPORT_LIMIT) {
        actions.push({ action: { type: "setSupport", iid: card.iid }, label: `蓋放支援：${def.name}` });
      }
    }

    for (const card of [...me.hand, ...me.supports, ...me.characters, me.leader]) {
      const script = getScript(card.cardId);
      if (script.support && this.canUseSupport(player, card, me.supports.includes(card) ? "support" : me.hand.includes(card) ? "hand" : "hand", false)) {
        if (me.hand.includes(card) || me.supports.includes(card)) {
          actions.push({
            action: { type: "activateSupport", iid: card.iid, from: me.supports.includes(card) ? "support" : "hand" },
            label: `發動支援：${getCard(card.cardId).name}`
          });
        }
      }
      if (script.activateMain && (card === me.leader || me.characters.includes(card))) {
        if (this.canActivateMain(player, card, script)) {
          actions.push({ action: { type: "activateMain", iid: card.iid }, label: `主起動：${getCard(card.cardId).name}` });
        }
      }
    }

    if (getScript(me.leader.cardId).recovery && !me.leader.rested && this.playerTurnNumber(player) >= 2 && me.cannotFlipChakraUntilTurn < state.turn) {
      actions.push({ action: { type: "recover" }, label: "回復：翻回全部卓羅" });
    }

    const canAttackTurn = this.playerTurnNumber(player) >= 2;
    if (canAttackTurn) {
      const attackers = [me.leader, ...me.characters];
      for (const attacker of attackers) {
        if (!this.canAttack(player, attacker)) continue;
        actions.push({
          action: { type: "attack", attackerIid: attacker.iid, target: { kind: "leader" } },
          label: `攻擊對方領袖：${getCard(attacker.cardId).name}`
        });
        for (const target of state.players[other(player)].characters) {
          if (!target.rested) continue;
          actions.push({
            action: { type: "attack", attackerIid: attacker.iid, target: { kind: "character", iid: target.iid } },
            label: `攻擊 ${getCard(target.cardId).name}`
          });
        }
      }
    }

    actions.push({ action: { type: "endTurn" }, label: "結束回合" });
    return actions;
  }

  visibleState(viewer: PlayerId | "all") {
    const state = cloneState(this.state);
    if (viewer === "all") return state;
    for (const player of state.players) {
      if (player.id === viewer) continue;
      player.hand = player.hand.map((card) => ({ ...card, cardId: "hidden", faceDown: true }));
      player.supports = player.supports.map((card) => (card.faceDown ? { ...card, cardId: "hidden" } : card));
      player.deck = player.deck.map((card) => ({ ...card, cardId: "hidden", faceDown: true }));
    }
    return state;
  }

  private log(type: string, text: string, data?: Record<string, unknown>) {
    this.state.messages.push({ t: this.state.messages.length, type, text, data });
  }

  private playerTurnNumber(player: PlayerId): number {
    if (this.state.turn === 0) return 0;
    const first = this.state.firstPlayer;
    if (player === first) return Math.ceil(this.state.turn / 2);
    return Math.floor(this.state.turn / 2);
  }

  private async runSetup() {
    this.log("setup", "對局開始");
    for (const player of this.state.players) {
      this.draw(player.id, 5, false);
    }
    for (const pid of [this.state.firstPlayer, other(this.state.firstPlayer)] as PlayerId[]) {
      const redraw = await this.askMulligan(pid);
      if (redraw) {
        const player = this.state.players[pid];
        player.deck.push(...player.hand);
        player.hand = [];
        const shuffled = shuffle(player.deck, this.state.rngState);
        player.deck = shuffled.items;
        this.state.rngState = shuffled.rngState;
        this.draw(pid, 5, false);
        this.log("mulligan", `玩家${pid + 1} 重抽起手`);
      }
      playerMulliganDone(this.state, pid);
    }
    this.state.started = true;
    await this.beginTurn();
  }

  private async beginTurn() {
    this.state.turn += 1;
    this.state.turnPlayer = this.state.turn % 2 === 1 ? this.state.firstPlayer : other(this.state.firstPlayer);
    const player = this.state.players[this.state.turnPlayer];
    player.oncePerTurn = {};
    this.state.phase = "refresh";
    this.refresh(player);
    this.log("phase", `玩家${player.id + 1} Refresh`);
    this.state.phase = "draw";
    const drawCount = this.state.turn === 1 ? 1 : 2;
    this.draw(player.id, drawCount, true);
    this.log("phase", `玩家${player.id + 1} 抽 ${drawCount} 張`);
    this.state.phase = "main";
    this.log("phase", `玩家${player.id + 1} Main`);
  }

  private refresh(player: PlayerState) {
    player.leader.rested = false;
    player.summon.rested = false;
    for (const card of player.characters) card.rested = false;
  }

  private draw(player: PlayerId, n: number, loseIfEmpty: boolean) {
    const p = this.state.players[player];
    for (let i = 0; i < n; i += 1) {
      const card = p.deck.shift();
      if (!card) {
        if (loseIfEmpty) this.win(other(player), `玩家${player + 1} 牌庫抽空`);
        return;
      }
      p.hand.push(card);
    }
  }

  private win(player: PlayerId, reason: string) {
    this.state.winner = player;
    this.state.phase = "over";
    this.log("win", `玩家${player + 1} 勝利：${reason}`);
  }

  private checkLife() {
    for (const player of this.state.players) {
      if (player.life <= 0) this.win(other(player.id), `玩家${player.id + 1} LIFE 歸零`);
    }
  }

  private async applyAction(action: PlayerAction) {
    if (this.state.pending || this.state.winner !== null) return;
    const player = this.state.attack ? this.state.attack.cutInPlayer : this.state.turnPlayer;
    const legal = this.legalActions(player).some((item) => sameAction(item.action, action));
    if (!legal && action.type !== "summonEx") {
      this.log("illegal", "非法操作");
      return;
    }

    if (action.type === "summon") await this.summonFromHand(player, action.iid, true);
    if (action.type === "summonEx") await this.summonEx(player, action.iid, action.tributeIids);
    if (action.type === "setSupport") this.setSupport(player, action.iid);
    if (action.type === "activateSupport") await this.activateSupport(player, action.iid, action.from);
    if (action.type === "activateMain") await this.activateMain(player, action.iid);
    if (action.type === "recover") this.recover(player);
    if (action.type === "attack") await this.startAttack(player, action.attackerIid, action.target);
    if (action.type === "passCutIn") await this.passCutIn();
    if (action.type === "endTurn") await this.endTurn();
  }

  private canPlayColor(player: PlayerId, cardId: string) {
    return sharesColor(getCard(this.state.players[player].leaderId), getCard(cardId));
  }

  private findAnywhere(iid: string): { card: CardInstance; player: PlayerState; zone: keyof PlayerState } | null {
    for (const player of this.state.players) {
      const zones: (keyof PlayerState)[] = ["hand", "characters", "supports", "trash", "exclusion", "deck"];
      for (const zone of zones) {
        const list = player[zone] as CardInstance[];
        const card = list.find((item) => item.iid === iid);
        if (card) return { card, player, zone };
      }
      if (player.leader.iid === iid) return { card: player.leader, player, zone: "leader" };
    }
    return null;
  }

  private currentPow(card: CardInstance): number {
    const def = getCard(card.cardId);
    return Math.max(0, ((def.pow ?? 0) + card.powMod) * card.powMul);
  }

  private currentDmg(card: CardInstance): number {
    const def = getCard(card.cardId);
    return Math.max(0, (def.dmg ?? 0) + card.dmgMod);
  }

  private hasRush(player: PlayerId, card: CardInstance): boolean {
    const script = getScript(card.cardId);
    if (script.rush) return true;
    if (card.rushUntilTurn >= this.state.turn) return true;
    if (script.continuousRush) {
      return script.continuousRush(this.makeApi(player, card));
    }
    return false;
  }

  private canAttack(player: PlayerId, card: CardInstance) {
    if (card.rested) return false;
    if (card.cannotAttackUntilTurn >= this.state.turn) return false;
    if (card.iid !== this.state.players[player].leader.iid && card.summonedOnTurn === this.state.turn && !this.hasRush(player, card)) {
      return false;
    }
    return true;
  }

  private canActivateMain(player: PlayerId, card: CardInstance, script: CardScript) {
    if (this.state.turnPlayer !== player) return false;
    if (card.rested && card.iid !== this.state.players[player].leader.iid) return false;
    const key = `${card.iid}:main`;
    if ((card.cardId === "ST01-001" || card.cardId === "N-012" || card.cardId === "ST02-001" || card.cardId === "ST03-001" || card.cardId === "N-011") && this.state.players[player].oncePerTurn[key]) {
      return false;
    }
    if (card.cardId === "N-001" || card.cardId === "ST01-001") return this.readyChakra(player) >= 1 && this.state.players[player].characters.length > 0;
    if (card.cardId === "ST02-001" || card.cardId === "ST03-001") return this.readyChakra(player) >= 1;
    if (card.cardId === "N-011") {
      // Simplified for this test build: the printed card also needs 秋道長治, which is
      // not in the card pool, so only 奈良鹿丸 is required here.
      return this.state.players[player].characters.some((c) => getCard(c.cardId).name === "奈良鹿丸");
    }
    return true;
  }

  private canUseSupport(player: PlayerId, card: CardInstance, from: "hand" | "support", duringAttack: boolean) {
    const script = getScript(card.cardId);
    if (!script.support) return false;
    if (this.readyChakra(player) < script.support.cost) return false;
    if (from === "hand" && this.state.turnPlayer !== player) return false;
    const timing = script.support.timing;
    if (duringAttack) {
      if (timing === "quick" || timing === "opponentAttack") {
        if (timing === "opponentAttack" && this.state.attack?.attackerPlayer === player) return false;
        return true;
      }
      return false;
    }
    if (this.state.attack) return false;
    if (timing === "ownMain") return this.state.turnPlayer === player;
    if (timing === "quick") return true;
    if (timing === "opponentAttack") return false;
    if (timing === "supportActivated") return false;
    return false;
  }

  private readyChakra(player: PlayerId) {
    return this.state.players[player].chakra.filter((card) => !card.faceDown).length;
  }

  private payChakra(player: PlayerId, n: number) {
    const ready = this.state.players[player].chakra.filter((card) => !card.faceDown);
    if (ready.length < n) return false;
    for (let i = 0; i < n; i += 1) ready[i].faceDown = true;
    return true;
  }

  private async summonFromHand(player: PlayerId, iid: string, useSummon: boolean) {
    const p = this.state.players[player];
    const idx = p.hand.findIndex((card) => card.iid === iid);
    if (idx < 0) return;
    if (p.characters.length >= CHAR_LIMIT) return;
    if (useSummon) p.summon.rested = true;
    const [card] = p.hand.splice(idx, 1);
    card.rested = false;
    card.faceDown = false;
    card.summonedOnTurn = this.state.turn;
    card.damage = 0;
    p.characters.push(card);
    this.log("summon", `玩家${player + 1} 登場 ${getCard(card.cardId).name}`);
    await this.runScript(player, card, "onSummon");
  }

  private exTributes(player: PlayerId, card: CardInstance): string[][] {
    const field = this.state.players[player].characters;
    if (card.cardId === "N-005") {
      return field.filter((c) => this.currentPow(c) >= 10).map((c) => [c.iid]);
    }
    if (card.cardId === "N-022") {
      return field.map((c) => [c.iid]);
    }
    if (card.cardId === "N-014") {
      const pairs: string[][] = [];
      for (const a of field) {
        for (const b of field) {
          if (a.iid === b.iid) continue;
          if (getCard(b.cardId).traits?.includes("鷹") || getCard(a.cardId).traits?.includes("鷹")) {
            const taka = getCard(a.cardId).traits?.includes("鷹") ? a : b;
            const otherCard = taka.iid === a.iid ? b : a;
            pairs.push([otherCard.iid, taka.iid]);
          }
        }
      }
      return pairs;
    }
    return [];
  }

  private async summonEx(player: PlayerId, iid: string, tributeIids: string[]) {
    const p = this.state.players[player];
    const card = p.hand.find((item) => item.iid === iid);
    if (!card) return;
    const options = this.exTributes(player, card);
    const tribute = options.find((item) => item.length === tributeIids.length && item.every((id) => tributeIids.includes(id))) ?? options[0];
    if (!tribute) return;
    for (const tributeId of tribute) this.ko(tributeId, false);
    await this.summonFromHand(player, iid, false);
  }

  private setSupport(player: PlayerId, iid: string) {
    const p = this.state.players[player];
    const idx = p.hand.findIndex((card) => card.iid === iid);
    if (idx < 0 || p.supports.length >= SUPPORT_LIMIT) return;
    const [card] = p.hand.splice(idx, 1);
    card.faceDown = true;
    p.supports.push(card);
    this.log("set", `玩家${player + 1} 蓋放支援`);
  }

  private async activateSupport(player: PlayerId, iid: string, from: "hand" | "support") {
    const p = this.state.players[player];
    const list = from === "hand" ? p.hand : p.supports;
    const card = list.find((item) => item.iid === iid);
    const script = getScript(card?.cardId ?? "");
    if (!card || !script.support) return;
    if (!this.payChakra(player, script.support.cost)) return;
    card.faceDown = false;
    this.state.lastSupport = { player, iid, negated: false };
    this.log("support", `玩家${player + 1} 發動支援 ${getCard(card.cardId).name}`);
    await this.openSupportActivatedWindow(player);
    if (this.state.lastSupport?.negated) {
      this.sendSupportToTrash(player, card, from);
      if (this.state.attack) await this.continueCutInAfterSupport();
      return;
    }
    await script.support.operation(this.makeApi(player, card));
    if (!script.support.summonSelf) this.sendSupportToTrash(player, card, from);
    this.checkLife();
    this.cleanupKo();
    if (this.state.attack) await this.continueCutInAfterSupport();
  }

  private sendSupportToTrash(player: PlayerId, card: CardInstance, from: "hand" | "support") {
    const p = this.state.players[player];
    const list = from === "hand" ? p.hand : p.supports;
    const idx = list.findIndex((item) => item.iid === card.iid);
    if (idx >= 0) list.splice(idx, 1);
    if (!p.characters.some((item) => item.iid === card.iid) && !p.trash.some((item) => item.iid === card.iid)) {
      p.trash.push(card);
    }
  }

  private async openSupportActivatedWindow(activator: PlayerId) {
    const defender = other(activator);
    const p = this.state.players[defender];
    for (const card of [...p.supports, ...(this.state.turnPlayer === defender ? p.hand : [])]) {
      const script = getScript(card.cardId);
      if (script.support?.timing !== "supportActivated") continue;
      if (this.readyChakra(defender) < script.support.cost) continue;
      const accept = await this.askOptional(defender, `是否發動 ${getCard(card.cardId).name} 無效該支援？`);
      if (!accept) continue;
      if (!this.payChakra(defender, script.support.cost)) continue;
      await script.support.operation(this.makeApi(defender, card));
      this.sendSupportToTrash(defender, card, p.supports.includes(card) ? "support" : "hand");
      break;
    }
  }

  private async activateMain(player: PlayerId, iid: string) {
    const found = this.findAnywhere(iid);
    if (!found) return;
    const script = getScript(found.card.cardId);
    if (!script.activateMain) return;
    this.state.players[player].oncePerTurn[`${iid}:main`] = this.state.turn;
    await script.activateMain(this.makeApi(player, found.card));
    this.cleanupKo();
  }

  private recover(player: PlayerId) {
    const p = this.state.players[player];
    p.leader.rested = true;
    for (const card of p.chakra) card.faceDown = false;
    this.log("recover", `玩家${player + 1} 回復卓羅`);
  }

  private async startAttack(player: PlayerId, attackerIid: string, target: AttackState["target"]) {
    const found = this.findAnywhere(attackerIid);
    if (!found) return;
    found.card.rested = true;
    this.state.attack = {
      attackerIid,
      attackerPlayer: player,
      target,
      cancelled: false,
      cutInPlayer: other(player),
      consecutivePasses: 0
    };
    this.log("attack", `玩家${player + 1} 攻擊宣言`);
    await this.runScript(player, found.card, "whenAttacking");
    this.cleanupKo();
  }

  private async passCutIn() {
    if (!this.state.attack) return;
    this.state.attack.consecutivePasses += 1;
    if (this.state.attack.consecutivePasses >= 2) {
      await this.resolveAttack();
      return;
    }
    this.state.attack.cutInPlayer = other(this.state.attack.cutInPlayer);
  }

  private async continueCutInAfterSupport() {
    if (!this.state.attack) return;
    if (this.state.attack.cancelled) {
      this.state.attack = null;
      return;
    }
    this.state.attack.consecutivePasses = 0;
    this.state.attack.cutInPlayer = other(this.state.attack.cutInPlayer);
  }

  private async resolveAttack() {
    const attack = this.state.attack;
    if (!attack) return;
    this.state.attack = null;
    if (attack.cancelled) return;
    const attacker = this.findAnywhere(attack.attackerIid)?.card;
    if (!attacker) return;
    if (attack.target.kind === "leader") {
      const defender = this.state.players[other(attack.attackerPlayer)];
      defender.life -= this.currentDmg(attacker);
      this.log("damage", `領袖受到 ${this.currentDmg(attacker)} 傷害，剩餘 LIFE ${defender.life}`);
    } else {
      const targetId = attack.target.iid;
      const target = this.findAnywhere(targetId)?.card;
      if (target) {
        target.damage += this.currentPow(attacker);
        const hp = getCard(target.cardId).hp ?? 0;
        this.log("damage", `${getCard(target.cardId).name} HP ${Math.max(0, hp - target.damage)}/${hp}`);
        if (target.damage >= hp) this.ko(target.iid);
      }
    }
    this.checkLife();
    this.cleanupKo();
  }

  private async endTurn() {
    this.state.phase = "end";
    for (const player of this.state.players) {
      for (const card of player.characters) {
        card.damage = 0;
        card.powMod = 0;
        card.dmgMod = 0;
        card.powMul = 1;
      }
      player.leader.powMod = 0;
      player.leader.dmgMod = 0;
    }
    this.log("phase", `玩家${this.state.turnPlayer + 1} End`);
    if (this.state.winner === null) await this.beginTurn();
  }

  private ko(iid: string, trigger = true) {
    const found = this.findAnywhere(iid);
    if (!found || found.zone === "leader") return;
    const list = found.player[found.zone] as CardInstance[];
    const idx = list.findIndex((card) => card.iid === iid);
    if (idx >= 0) list.splice(idx, 1);
    found.card.damage = 0;
    found.player.trash.push(found.card);
    if (trigger) this.log("ko", `${getCard(found.card.cardId).name} 被消滅`);
  }

  private cleanupKo() {
    for (const player of this.state.players) {
      for (const card of [...player.characters]) {
        const hp = getCard(card.cardId).hp ?? 0;
        if (card.damage >= hp) this.ko(card.iid);
      }
    }
  }

  private async runScript(player: PlayerId, card: CardInstance, key: "onSummon" | "whenAttacking") {
    const script = getScript(card.cardId);
    const fn = script[key];
    if (!fn) return;
    await fn(this.makeApi(player, card));
  }

  private makeApi(controller: PlayerId, source: CardInstance): ScriptApi {
    const duel = this;
    const toScript = (card: CardInstance): ScriptCard => ({
      iid: card.iid,
      cardId: card.cardId,
      owner: card.owner,
      name: getCard(card.cardId).name,
      type: getCard(card.cardId).type,
      traits: getCard(card.cardId).traits ?? [],
      rested: card.rested
    });
    return {
      get turn() { return duel.state.turn; },
      get turnPlayer() { return duel.state.turnPlayer; },
      controller,
      source: toScript(source),
      log: (text) => duel.log("effect", text),
      getPow: (iid) => {
        const card = duel.findAnywhere(iid)?.card;
        return card ? duel.currentPow(card) : 0;
      },
      getDmg: (iid) => {
        const card = duel.findAnywhere(iid)?.card;
        return card ? duel.currentDmg(card) : 0;
      },
      listCharacters: (player) => {
        const players = player === undefined ? duel.state.players : [duel.state.players[player]];
        return players.flatMap((p) => p.characters.map(toScript));
      },
      listHand: (player) => duel.state.players[player].hand.map(toScript),
      listTrash: (player) => duel.state.players[player].trash.map(toScript),
      find: (iid) => {
        if (iid === "leader-0") return toScript(duel.state.players[0].leader);
        if (iid === "leader-1") return toScript(duel.state.players[1].leader);
        const found = duel.findAnywhere(iid);
        return found ? toScript(found.card) : null;
      },
      hasNameInPlay: (player, name) => duel.state.players[player].characters.some((card) => getCard(card.cardId).name === name),
      draw: (player, n) => duel.draw(player, n, true),
      payChakra: (player, n) => duel.payChakra(player, n),
      readyChakra: (player) => duel.readyChakra(player),
      flipAllChakraUp: (player) => {
        for (const card of duel.state.players[player].chakra) card.faceDown = false;
      },
      addLife: (player, n) => { duel.state.players[player].life += n; },
      damageLife: (player, n) => { duel.state.players[player].life -= n; duel.checkLife(); },
      rest: (iid) => { const card = duel.findAnywhere(iid)?.card; if (card) card.rested = true; },
      readySummon: (player) => { duel.state.players[player].summon.rested = false; },
      summonCount: (player) => duel.state.players[player].characters.length,
      modifyPow: (iid, n) => { const card = duel.findAnywhere(iid)?.card; if (card) card.powMod += n; },
      modifyDmg: (iid, n) => { const card = duel.findAnywhere(iid)?.card; if (card) card.dmgMod += n; },
      multiplyPow: (iid, n) => { const card = duel.findAnywhere(iid)?.card; if (card) card.powMul *= n; },
      grantRush: (iid) => { const card = duel.findAnywhere(iid)?.card; if (card) card.rushUntilTurn = duel.state.turn; },
      ko: (iid) => duel.ko(iid),
      bounce: (iid) => {
        const found = duel.findAnywhere(iid);
        if (!found || found.zone !== "characters") return;
        const list = found.player.characters;
        const idx = list.findIndex((card) => card.iid === iid);
        if (idx >= 0) list.splice(idx, 1);
        duel.state.players[found.card.owner].hand.push(found.card);
      },
      moveHandToDeckTop: (player, iid) => {
        const p = duel.state.players[player];
        const idx = p.hand.findIndex((card) => card.iid === iid);
        if (idx < 0) return;
        const [card] = p.hand.splice(idx, 1);
        p.deck.unshift(card);
      },
      excludeFromHand: (player, iid) => {
        const p = duel.state.players[player];
        const idx = p.hand.findIndex((card) => card.iid === iid);
        if (idx < 0) return;
        const [card] = p.hand.splice(idx, 1);
        p.exclusion.push(card);
      },
      revealTop: (player) => {
        const card = duel.state.players[player].deck[0];
        if (!card) return null;
        duel.log("reveal", `公開 ${getCard(card.cardId).name}`);
        return toScript(card);
      },
      summonFromHandOrSupport: (iid) => {
        const p = duel.state.players[controller];
        let from: "hand" | "support" | null = p.hand.some((c) => c.iid === iid) ? "hand" : p.supports.some((c) => c.iid === iid) ? "support" : null;
        if (!from || p.characters.length >= CHAR_LIMIT) return false;
        const list = from === "hand" ? p.hand : p.supports;
        const idx = list.findIndex((c) => c.iid === iid);
        const [card] = list.splice(idx, 1);
        card.faceDown = false;
        card.summonedOnTurn = duel.state.turn;
        p.characters.push(card);
        return true;
      },
      summonFromTrash: (iid) => {
        const p = duel.state.players[controller];
        const idx = p.trash.findIndex((c) => c.iid === iid);
        if (idx < 0 || p.characters.length >= CHAR_LIMIT) return false;
        const [card] = p.trash.splice(idx, 1);
        card.summonedOnTurn = duel.state.turn;
        card.damage = 0;
        p.characters.push(card);
        return true;
      },
      summonRevealed: (player) => {
        const p = duel.state.players[player];
        const card = p.deck.shift();
        if (!card || p.characters.length >= CHAR_LIMIT) {
          if (card) p.trash.push(card);
          return false;
        }
        card.summonedOnTurn = duel.state.turn;
        p.characters.push(card);
        return true;
      },
      putTopToTrash: (player) => {
        const p = duel.state.players[player];
        const card = p.deck.shift();
        if (card) p.trash.push(card);
      },
      cancelAttack: () => { if (duel.state.attack) duel.state.attack.cancelled = true; },
      negateLastSupport: () => { if (duel.state.lastSupport) duel.state.lastSupport.negated = true; },
      lockChakraFlip: (player, untilTurn) => { duel.state.players[player].cannotFlipChakraUntilTurn = untilTurn; },
      lockAttack: (iid, untilTurn) => { const card = duel.findAnywhere(iid)?.card; if (card) card.cannotAttackUntilTurn = untilTurn; },
      grantSupportImmune: (iid) => { const card = duel.findAnywhere(iid)?.card; if (card) card.supportImmuneUntilTurn = duel.state.turn; },
      choose: (player, prompt, options, min, max) => duel.askSelect(player, prompt, options, min, max),
      optional: (player, prompt) => duel.askOptional(player, prompt)
    };
  }

  private askMulligan(player: PlayerId): Promise<boolean> {
    this.state.pending = {
      player,
      kind: "mulligan",
      prompt: "是否重抽起手？",
      min: 0,
      max: 1,
      options: [],
      resume: "mulligan"
    };
    return new Promise((resolve) => {
      this.waiting = (response) => {
        this.state.pending = null;
        resolve(response.type === "mulligan" ? response.redraw : false);
      };
    });
  }

  private askOptional(player: PlayerId, prompt: string): Promise<boolean> {
    this.state.pending = {
      player,
      kind: "optional",
      prompt,
      min: 0,
      max: 1,
      options: [],
      resume: "optional"
    };
    return new Promise((resolve) => {
      this.waiting = (response) => {
        this.state.pending = null;
        resolve(response.type === "optional" ? response.accept : false);
      };
    });
  }

  private askSelect(player: PlayerId, prompt: string, options: ScriptCard[], min: number, max: number): Promise<ScriptCard[]> {
    this.state.pending = {
      player,
      kind: "selectCards",
      prompt,
      min,
      max,
      options: options.map((card) => ({ iid: card.iid, label: card.name })),
      resume: "select"
    };
    return new Promise((resolve) => {
      this.waiting = (response) => {
        this.state.pending = null;
        const ids = response.type === "select" ? response.iids : [];
        resolve(options.filter((card) => ids.includes(card.iid)));
      };
    });
  }
}

function playerMulliganDone(state: GameState, pid: PlayerId) {
  state.players[pid].mulliganDone = true;
}

function sameAction(a: PlayerAction, b: PlayerAction) {
  return JSON.stringify(a) === JSON.stringify(b);
}

function makeInstance(cardId: string, owner: PlayerId, nextIid: { n: number }): CardInstance {
  nextIid.n += 1;
  return {
    iid: `c${nextIid.n}`,
    cardId,
    owner,
    rested: false,
    faceDown: false,
    damage: 0,
    summonedOnTurn: 0,
    cannotAttackUntilTurn: 0,
    powMod: 0,
    dmgMod: 0,
    powMul: 1,
    rushUntilTurn: 0,
    effectsNegated: false,
    supportImmuneUntilTurn: 0
  };
}

function createInitialState(options: GameOptions): GameState {
  const nextIid = { n: 0 };
  const firstPlayer = options.firstPlayer ?? 0;
  const players = [0, 1].map((id) => {
    const spec = options.decks[id as PlayerId];
    const owner = id as PlayerId;
    const leaderDef = getCard(spec.leaderId);
    const deckCards = spec.cards.map((cardId) => makeInstance(cardId, owner, nextIid));
    const shuffled = shuffle(deckCards, (options.seed ?? 1) + id * 97);
    const chakraId = spec.chakraId ?? "C-001";
    const summonId = spec.summonId ?? "S-001";
    const player: PlayerState = {
      id: owner,
      leaderId: spec.leaderId,
      life: (leaderDef.life ?? 20) + (owner === firstPlayer ? 0 : 2),
      deck: shuffled.items,
      hand: [],
      characters: [],
      supports: [],
      trash: [],
      exclusion: [],
      chakra: Array.from({ length: 5 }, () => makeInstance(chakraId, owner, nextIid)),
      summon: makeInstance(summonId, owner, nextIid),
      leader: { ...makeInstance(spec.leaderId, owner, nextIid), iid: `leader-${owner}` },
      mulliganDone: false,
      cannotFlipChakraUntilTurn: 0,
      oncePerTurn: {}
    };
    return player;
  }) as [PlayerState, PlayerState];

  return {
    options,
    players,
    firstPlayer,
    turnPlayer: firstPlayer,
    turn: 0,
    phase: "setup",
    winner: null,
    pending: null,
    attack: null,
    lastSupport: null,
    messages: [],
    nextIid: nextIid.n,
    rngState: options.seed ?? 1,
    started: false
  };
}

export function createGame(options: GameOptions) {
  return new Duel(options);
}
