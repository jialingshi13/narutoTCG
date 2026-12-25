import type { CardScript, PlayerId, ScriptApi, ScriptCard } from "./types";

function empty(id: string): CardScript {
  return { id };
}

async function pickOne(api: ScriptApi, prompt: string, options: ScriptCard[]): Promise<ScriptCard | null> {
  if (options.length === 0) return null;
  const chosen = await api.choose(api.controller, prompt, options, 1, 1);
  return chosen[0] ?? null;
}

export const SCRIPTS: Record<string, CardScript> = {
  "C-001": empty("C-001"),
  "C-002": empty("C-002"),
  "C-003": empty("C-003"),
  "C-004": empty("C-004"),
  "C-005": empty("C-005"),
  "CP-001": empty("CP-001"),
  "S-001": empty("S-001"),
  "SP-001": empty("SP-001"),

  "N-001": {
    id: "N-001",
    recovery: true,
    async activateMain(api) {
      if (api.readyChakra(api.controller) < 1) return;
      const targets = api.listCharacters();
      const target = await pickOne(api, "選擇１張角色，本回合 POW+3", targets);
      if (!target) return;
      api.payChakra(api.controller, 1);
      api.modifyPow(target.iid, 3);
    }
  },

  "ST01-001": {
    id: "ST01-001",
    recovery: true,
    async activateMain(api) {
      if (api.readyChakra(api.controller) < 1) return;
      const targets = api.listCharacters();
      const target = await pickOne(api, "選擇１張角色，本回合 POW+3", targets);
      if (!target) return;
      api.payChakra(api.controller, 1);
      api.modifyPow(target.iid, 3);
    }
  },

  "N-012": {
    id: "N-012",
    recovery: true,
    async activateMain(api) {
      api.draw(api.controller, 1);
      const hand = api.listHand(api.controller);
      const card = await pickOne(api, "將１張手牌放置到牌庫上面", hand);
      if (card) api.moveHandToDeckTop(api.controller, card.iid);
    }
  },

  "ST02-001": {
    id: "ST02-001",
    recovery: true,
    async activateMain(api) {
      if (!api.payChakra(api.controller, 1)) return;
      api.draw(api.controller, 1);
      const hand = api.listHand(api.controller);
      const card = await pickOne(api, "將１張手牌除外", hand);
      if (card) api.excludeFromHand(api.controller, card.iid);
    }
  },

  "ST03-001": {
    id: "ST03-001",
    recovery: true,
    activateMain(api) {
      if (!api.payChakra(api.controller, 1)) return;
      if (api.summonCount(api.controller) <= 1) api.readySummon(api.controller);
    }
  },

  "K-039": {
    id: "K-039",
    support: {
      cost: 1,
      timing: "supportActivated",
      operation(api) {
        api.negateLastSupport();
        api.damageLife(api.controller, 2);
      }
    }
  },

  "N-004": {
    id: "N-004",
    support: {
      cost: 2,
      timing: "ownMain",
      operation(api) {
        for (const card of api.listCharacters()) api.ko(card.iid);
      }
    }
  },

  "N-015": {
    id: "N-015",
    support: {
      cost: 2,
      timing: "ownMain",
      operation(api) {
        for (const card of api.listCharacters()) api.ko(card.iid);
      }
    }
  },

  "N-005": {
    id: "N-005",
    async onSummon(api) {
      const names = ["渦卷鳴門", "自來也", "波風皆人"];
      const options = api.listTrash(api.controller).filter((card) => card.type !== "ex" && names.includes(card.name));
      if (options.length === 0) return;
      const chosen = await api.choose(api.controller, "從棄牌區選擇１張角色登場", options, 0, 1);
      if (chosen[0]) api.summonFromTrash(chosen[0].iid);
    }
  },

  "N-006": {
    id: "N-006",
    support: {
      cost: 2,
      timing: "opponentAttack",
      async operation(api) {
        const options = api.listCharacters().filter((card) => card.rested);
        const chosen = await api.choose(api.controller, "選擇最多２張休息狀態的角色消滅", options, 0, 2);
        for (const card of chosen) api.ko(card.iid);
      }
    }
  },

  "N-007": {
    id: "N-007",
    continuousRush(api) {
      return api.turnPlayer === api.controller && api.getPow(api.source.iid) >= 10;
    }
  },

  "N-008": {
    id: "N-008",
    support: {
      cost: 1,
      timing: "opponentAttack",
      summonSelf: true,
      operation(api) {
        api.summonFromHandOrSupport(api.source.iid);
        api.cancelAttack();
      }
    }
  },

  "N-010": {
    id: "N-010",
    support: {
      cost: 1,
      timing: "opponentAttack",
      summonSelf: true,
      operation(api) {
        api.summonFromHandOrSupport(api.source.iid);
        api.addLife(api.controller, 2);
      }
    }
  },

  "N-011": {
    id: "N-011",
    async activateMain(api) {
      // Simplified for this test build: the printed card also requires 秋道長治, which is
      // not in the card pool, so only 奈良鹿丸 is checked. See cards.json for the note.
      if (!api.hasNameInPlay(api.controller, "奈良鹿丸")) return;
      const names = ["山中伊諾", "奈良鹿丸"];
      for (const card of api.listCharacters(api.controller)) {
        if (!names.includes(card.name)) continue;
        api.grantRush(card.iid);
        api.modifyPow(card.iid, 5);
        api.modifyDmg(card.iid, 1);
      }
    }
  },

  "N-013": {
    id: "N-013",
    async onSummon(api) {
      const options = [
        ...api.listCharacters(),
        ...([0, 1] as PlayerId[]).map((pid) => api.find(`leader-${pid}`)).filter((card): card is ScriptCard => !!card)
      ];
      const target = await pickOne(api, "選擇１張領袖或角色", options);
      const revealed = api.revealTop(api.controller);
      if (target && revealed?.traits.includes("內輪一族")) {
        api.lockAttack(target.iid, api.turn + 1);
      }
      if (revealed) api.putTopToTrash(api.controller);
    }
  },

  "N-014": {
    id: "N-014",
    rush: true,
    async onSummon(api) {
      const target = await pickOne(api, "選擇１張角色消滅", api.listCharacters());
      if (target) api.ko(target.iid);
    }
  },

  "N-016": {
    id: "N-016",
    support: {
      cost: 1,
      timing: "supportActivated",
      operation(api) {
        api.negateLastSupport();
        api.lockChakraFlip(api.controller, api.turn + 2);
      }
    }
  },

  "N-019": {
    id: "N-019",
    whenAttacking(api) {
      const revealed = api.revealTop(api.controller);
      if (!revealed) return;
      const ok = revealed.type !== "ex" && (revealed.name === "內輪佐助" || revealed.traits.includes("鷹"));
      if (ok) api.summonRevealed(api.controller);
      else api.putTopToTrash(api.controller);
    }
  },

  "N-021": {
    id: "N-021",
    support: {
      cost: 1,
      timing: "quick",
      summonSelf: true,
      async operation(api) {
        const target = await pickOne(api, "選擇１張角色，本回合不受對手支援效果影響", api.listCharacters());
        api.summonFromHandOrSupport(api.source.iid);
        if (target) api.grantSupportImmune(target.iid);
      }
    }
  },

  "N-022": {
    id: "N-022",
    onSummon(api) {
      const revealed = api.revealTop(api.controller);
      if (!revealed) return;
      if (revealed.type !== "ex" && (revealed.type === "character" || revealed.type === "ex")) {
        if (revealed.type !== "ex") api.summonRevealed(api.controller);
      } else {
        api.putTopToTrash(api.controller);
      }
    }
  }
};

export function getScript(id: string): CardScript {
  return SCRIPTS[id] ?? empty(id);
}
