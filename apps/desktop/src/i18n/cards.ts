import { CARD_LIST, tryGetCard, type CardDef } from "@naruto/core";
import type { Locale } from "./locale";

type CardLoc = { name: string; text: string };

/**
 * Display names follow widely used public translations, not the Hong Kong
 * card-list spellings stored in cards.json (those stay as engine keys).
 *
 * Sources: NARUTO official English cards, Taiwan Wikipedia / common TW usage
 * (漩渦鳴人, 波風湊), mainland usage (漩涡鸣人, 波风水门).
 */
const NAMES: Record<string, Record<Locale, string>> = {
  "卓羅卡": { "zh-Hant": "查克拉卡", "zh-Hans": "查克拉卡", en: "Chakra Card" },
  "登場卡": { "zh-Hant": "登場卡", "zh-Hans": "登场卡", en: "Summon Card" },
  "渦卷鳴門": { "zh-Hant": "漩渦鳴人", "zh-Hans": "漩涡鸣人", en: "Naruto Uzumaki" },
  "內輪佐助": { "zh-Hant": "宇智波佐助", "zh-Hans": "宇智波佐助", en: "Sasuke Uchiha" },
  "我愛羅": { "zh-Hant": "我愛羅", "zh-Hans": "我爱罗", en: "Gaara" },
  "畑鹿驚": { "zh-Hant": "旗木卡卡西", "zh-Hans": "旗木卡卡西", en: "Kakashi Hatake" },
  "蝦蟆文太": { "zh-Hant": "蛤蟆文太", "zh-Hans": "蛤蟆文太", en: "Gamabunta" },
  "自來也": { "zh-Hant": "自來也", "zh-Hans": "自来也", en: "Jiraiya" },
  "波風皆人": { "zh-Hant": "波風湊", "zh-Hans": "波风水门", en: "Minato Namikaze" },
  "奈良鹿丸": { "zh-Hant": "奈良鹿丸", "zh-Hans": "奈良鹿丸", en: "Shikamaru Nara" },
  "香燐": { "zh-Hant": "香燐", "zh-Hans": "香磷", en: "Karin" },
  "山中伊諾": { "zh-Hant": "山中井野", "zh-Hans": "山中井野", en: "Ino Yamanaka" },
  "內輪鼬太知": { "zh-Hant": "宇智波鼬", "zh-Hans": "宇智波鼬", en: "Itachi Uchiha" },
  "內輪止水": { "zh-Hant": "宇智波止水", "zh-Hans": "宇智波止水", en: "Shisui Uchiha" },
  "重吾": { "zh-Hant": "重吾", "zh-Hans": "重吾", en: "Jugo" },
  "鬼燈水月": { "zh-Hant": "鬼燈水月", "zh-Hans": "鬼灯水月", en: "Suigetsu Hozuki" },
  "萬蛇": { "zh-Hant": "萬蛇", "zh-Hans": "万蛇", en: "Manda" },
  "大蛇丸": { "zh-Hant": "大蛇丸", "zh-Hans": "大蛇丸", en: "Orochimaru" }
};

const TRAITS: Record<string, Record<Locale, string>> = {
  風: { "zh-Hant": "風", "zh-Hans": "风", en: "Wind" },
  火: { "zh-Hant": "火", "zh-Hans": "火", en: "Fire" },
  雷: { "zh-Hant": "雷", "zh-Hans": "雷", en: "Lightning" },
  水: { "zh-Hant": "水", "zh-Hans": "水", en: "Water" },
  土: { "zh-Hant": "土", "zh-Hans": "土", en: "Earth" },
  特: { "zh-Hant": "特", "zh-Hans": "特", en: "Special" },
  幻: { "zh-Hant": "幻", "zh-Hans": "幻", en: "Genjutsu" },
  木: { "zh-Hant": "木", "zh-Hans": "木", en: "Wood" },
  人柱力: { "zh-Hant": "人柱力", "zh-Hans": "人柱力", en: "Jinchuriki" },
  木之葉隱村: { "zh-Hant": "木葉忍者村", "zh-Hans": "木叶隐村", en: "Hidden Leaf Village" },
  木之葉忍村: { "zh-Hant": "木葉忍者村", "zh-Hans": "木叶隐村", en: "Hidden Leaf Village" },
  第七班: { "zh-Hant": "第七班", "zh-Hans": "第七班", en: "Team 7" },
  第十班: { "zh-Hant": "第十班", "zh-Hans": "第十班", en: "Team 10" },
  內輪一族: { "zh-Hant": "宇智波一族", "zh-Hans": "宇智波一族", en: "Uchiha Clan" },
  鷹: { "zh-Hant": "鷹", "zh-Hans": "鹰", en: "Taka" },
  砂隱村: { "zh-Hant": "砂隱村", "zh-Hans": "砂隐村", en: "Hidden Sand Village" },
  五影: { "zh-Hant": "五影", "zh-Hans": "五影", en: "Five Kage" },
  蝦蟆: { "zh-Hant": "蛤蟆", "zh-Hans": "蛤蟆", en: "Toad" },
  妙木山: { "zh-Hant": "妙木山", "zh-Hans": "妙木山", en: "Mount Myoboku" },
  傳說三忍: { "zh-Hant": "傳說三忍", "zh-Hans": "传说三忍", en: "Legendary Sannin" },
  叛忍: { "zh-Hant": "叛忍", "zh-Hans": "叛忍", en: "Rogue Ninja" },
  曉: { "zh-Hant": "曉", "zh-Hans": "晓", en: "Akatsuki" },
  蛇: { "zh-Hant": "蛇", "zh-Hans": "蛇", en: "Snake" },
  雨隱村: { "zh-Hant": "雨隱村", "zh-Hans": "雨隐村", en: "Hidden Rain Village" }
};

const TEXTS: Record<string, Record<Locale, string>> = {
  "C-001": {
    "zh-Hant": "使用查克拉時，將此卡翻成背面。",
    "zh-Hans": "使用查克拉时，将此卡翻成背面。",
    en: "When using Chakra, turn this card face-down."
  },
  "S-001": {
    "zh-Hant": "將此卡轉為休息狀態，可以讓角色卡登場。",
    "zh-Hans": "将此卡转为休息状态，可以让角色卡登场。",
    en: "You may rest this card to summon a Character card."
  },
  "N-001": {
    "zh-Hant": "【主要階段發動】將自己1張查克拉卡翻成背面，並選擇1張角色：被選擇的卡在本回合中POW+3。\n【回復】第2回合之後，將此角色轉為休息狀態，並將自己全部查克拉卡翻成正面。",
    "zh-Hans": "【主要阶段发动】将自己1张查克拉卡翻成背面，并选择1张角色：被选择的卡在本回合中POW+3。\n【回复】第2回合之后，将此角色转为休息状态，并将自己全部查克拉卡翻成正面。",
    en: "Activate: Main Flip 1 of your CHAKRA face-down and choose 1 Character: The chosen card gets +3 power during this turn.\nRecovery If it is your second turn or later, rest this card and flip all of your CHAKRA face-up."
  },
  "N-012": {
    "zh-Hant": "【主要階段發動】【每回合1次】抽1張卡，然後將自己1張手牌放到牌庫上方。\n【回復】第2回合之後，將此角色轉為休息狀態，並將自己全部查克拉卡翻成正面。",
    "zh-Hans": "【主要阶段发动】【每回合1次】抽1张卡，然后将自己1张手牌放到牌库上方。\n【回复】第2回合之后，将此角色转为休息状态，并将自己全部查克拉卡翻成正面。",
    en: "Activate: Main Once Per Turn Draw 1 card and place 1 card from your hand on the top of your deck.\nRecovery If it is your second turn or later, rest this card and flip all of your CHAKRA face-up."
  },
  "ST01-001": {
    "zh-Hant": "【主要階段發動】【每回合1次】將自己1張查克拉卡翻成背面，並選擇1張角色：被選擇的卡在本回合中POW+3。\n【回復】第2回合之後，將此角色轉為休息狀態，並將自己全部查克拉卡翻成正面。",
    "zh-Hans": "【主要阶段发动】【每回合1次】将自己1张查克拉卡翻成背面，并选择1张角色：被选择的卡在本回合中POW+3。\n【回复】第2回合之后，将此角色转为休息状态，并将自己全部查克拉卡翻成正面。",
    en: "Activate: Main Once Per Turn Flip 1 of your CHAKRA cards face-down and choose 1 Character: The chosen card gets +3 Power during this turn.\nRecovery From your second turn or later, rest this card and flip all of your CHAKRA cards face-up."
  },
  "ST02-001": {
    "zh-Hant": "【主要階段發動】【每回合1次】將自己1張查克拉卡翻成背面：抽1張卡，然後除外1張手牌。\n【回復】第2回合之後，將此角色轉為休息狀態，並將自己全部查克拉卡翻成正面。",
    "zh-Hans": "【主要阶段发动】【每回合1次】将自己1张查克拉卡翻成背面：抽1张卡，然后除外1张手牌。\n【回复】第2回合之后，将此角色转为休息状态，并将自己全部查克拉卡翻成正面。",
    en: "Activate: Main Once Per Turn Flip 1 of your CHAKRA cards face-down: Draw 1 card, then exile 1 card from your hand.\nRecovery From your second turn or later, rest this card and flip all of your CHAKRA cards face-up."
  },
  "ST03-001": {
    "zh-Hant": "【主要階段發動】【每回合1次】將自己1張查克拉卡翻成背面：若自己的角色為1張或以下，將自己的登場卡轉為激活狀態。\n【回復】第2回合之後，將此角色轉為休息狀態，並將自己全部查克拉卡翻成正面。",
    "zh-Hans": "【主要阶段发动】【每回合1次】将自己1张查克拉卡翻成背面：若自己的角色为1张或以下，将自己的登场卡转为激活状态。\n【回复】第2回合之后，将此角色转为休息状态，并将自己全部查克拉卡翻成正面。",
    en: "Activate: Main Once Per Turn Flip 1 of your CHAKRA cards face-down: If you have 1 or fewer Characters, set your Summon card as active.\nRecovery From your second turn or later, rest this card and flip all of your CHAKRA cards face-up."
  },
  "K-039": {
    "zh-Hant": "【支援】雷切\n【支援發動時】使該卡無效。然後自己失去2點生命。",
    "zh-Hans": "【支援】雷切\n【支援发动时】使该卡无效。然后自己失去2点生命。",
    en: "SUPPORT Lightning Blade\nWhen a Support is Activated Negate that card. Then you take 2 damage."
  },
  "N-004": {
    "zh-Hant": "【支援】螺旋丸\n【自己的主要階段】消滅全部角色。",
    "zh-Hans": "【支援】螺旋丸\n【自己的主要阶段】消灭全部角色。",
    en: "SUPPORT Rasengan\nDuring Your Main Phase Destroy all Characters."
  },
  "N-005": {
    "zh-Hant": "此卡不能以通常方式登場。\n【登場條件】將自己1張POW10或以上的角色放置到棄牌區。\n【登場時】從自己棄牌區選擇1張非EX的「漩渦鳴人」、「自來也」或「波風湊」登場。",
    "zh-Hans": "此卡不能以通常方式登场。\n【登场条件】将自己1张POW10或以上的角色放置到弃牌区。\n【登场时】从自己弃牌区选择1张非EX的「漩涡鸣人」、「自来也」或「波风水门」登场。",
    en: "Cannot be summoned normally.\nSummon Requirements Place 1 of your Characters with 10 or more power in your trash.\nOn Summon Summon 1 non-EX [Naruto Uzumaki], [Jiraiya], or [Minato Namikaze] Character from your trash."
  },
  "N-006": {
    "zh-Hant": "【支援】火遁・炎彈\n【對手攻擊中】選擇最多2張休息狀態的角色：消滅被選擇的卡。",
    "zh-Hans": "【支援】火遁・炎弹\n【对手攻击中】选择最多2张休息状态的角色：消灭被选择的卡。",
    en: "SUPPORT Fire Style: Fireball Jutsu\nDuring Your Opponent's Attack Choose up to 2 rested Characters: Destroy the chosen cards."
  },
  "N-007": {
    "zh-Hant": "【自己的回合】若此角色POW為10或以上，此角色獲得【疾走】（登場回合即可攻擊）。",
    "zh-Hans": "【自己的回合】若此角色POW为10或以上，此角色获得【疾走】（登场回合即可攻击）。",
    en: "During Your Turn If this Character has 10 or more power, it gains Rush. (This card can attack on the turn it is summoned.)"
  },
  "N-008": {
    "zh-Hant": "【支援】影子模仿術\n【對手攻擊中】將此卡登場，並中止該攻擊。",
    "zh-Hans": "【支援】影子模仿术\n【对手攻击中】将此卡登场，并中止该攻击。",
    en: "SUPPORT Shadow Possession Jutsu\nDuring Your Opponent's Attack Summon this card and interrupt that attack."
  },
  "N-010": {
    "zh-Hant": "【支援】快點咬我！\n【對手攻擊中】將此卡登場，並回復2點生命。",
    "zh-Hans": "【支援】快点咬我！\n【对手攻击中】将此卡登场，并回复2点生命。",
    en: "SUPPORT Bite Me!\nDuring Your Opponent's Attack Summon this card and recover 2 life."
  },
  "N-011": {
    "zh-Hant": "【主要階段發動】【每回合1次】若自己場上有「奈良鹿丸」，自己全部「山中井野」與「奈良鹿丸」在本回合獲得【疾走】，並且POW+5／DMG+1。（本測試版簡化：原卡另需「秋道丁次」，卡池未收錄）",
    "zh-Hans": "【主要阶段发动】【每回合1次】若自己场上有「奈良鹿丸」，自己全部「山中井野」与「奈良鹿丸」在本回合获得【疾走】，并且POW+5／DMG+1。（本测试版简化：原卡另需「秋道丁次」，卡池未收录）",
    en: "Activate: Main Once Per Turn If you have [Shikamaru Nara] on the field, your [Ino Yamanaka] and [Shikamaru Nara] gain Rush and +5 power/+1 damage this turn. (Test build simplification: the printed card also needs Choji Akimichi, who is not in this pool.)"
  },
  "N-013": {
    "zh-Hant": "【登場時】選擇1張領袖或角色：公開自己牌庫最上方的卡。若公開的卡具有特徵《宇智波一族》，被選擇的卡在對手的下一個回合不能攻擊。",
    "zh-Hans": "【登场时】选择1张领袖或角色：公开自己牌库最上方的卡。若公开的卡具有特征《宇智波一族》，被选择的卡在对手的下一个回合不能攻击。",
    en: "On Summon Choose 1 Leader or Character: Reveal the top card of your deck. If it has the {Uchiha Clan} trait, the chosen card cannot attack during your opponent's next turn."
  },
  "N-014": {
    "zh-Hant": "此卡不能以通常方式登場。\n【登場條件】將自己1張角色及1張特徵《鷹》的角色放置到棄牌區。\n【疾走】\n【登場時】選擇1張角色：消滅被選擇的卡。",
    "zh-Hans": "此卡不能以通常方式登场。\n【登场条件】将自己1张角色及1张特征《鹰》的角色放置到弃牌区。\n【疾走】\n【登场时】选择1张角色：消灭被选择的卡。",
    en: "Cannot be summoned normally.\nSummon Requirements Place 1 of your Characters and 1 Character with the {Taka} trait in your trash.\nRush\nOn Summon Choose 1 Character: Destroy the chosen card."
  },
  "N-015": {
    "zh-Hant": "【支援】千鳥\n【自己的主要階段】消滅全部角色。",
    "zh-Hans": "【支援】千鸟\n【自己的主要阶段】消灭全部角色。",
    en: "SUPPORT Chidori\nDuring Your Main Phase Destroy all Characters."
  },
  "N-016": {
    "zh-Hant": "【支援】別天神\n【支援發動時】使該卡無效。然後直到自己的下一個回合結束，你不能將查克拉卡翻成正面。",
    "zh-Hans": "【支援】别天神\n【支援发动时】使该卡无效。然后直到自己的下一个回合结束，你不能将查克拉卡翻成正面。",
    en: "SUPPORT Kotoamatsukami\nWhen a Support is Activated Negate that card. Then, until the end of your next turn, you cannot flip your CHAKRA cards face-up."
  },
  "N-019": {
    "zh-Hant": "【攻擊時】從自己牌庫上方翻開1張卡。若翻開的是非EX的「宇智波佐助」或具有特徵《鷹》的卡，將其登場。",
    "zh-Hans": "【攻击时】从自己牌库上方翻开1张卡。若翻开的是非EX的「宇智波佐助」或具有特征《鹰》的卡，将其登场。",
    en: "When Attacking Reveal the top card of your deck. If it is a non-EX [Sasuke Uchiha] or a card with the {Taka} trait, summon it."
  },
  "N-021": {
    "zh-Hant": "【支援】水化\n【快速】選擇1張角色：將此卡登場，本回合中被選擇的卡不受對手支援效果影響。",
    "zh-Hans": "【支援】水化\n【快速】选择1张角色：将此卡登场，本回合中被选择的卡不受对手支援效果影响。",
    en: "SUPPORT Hydrification Technique\nQuick Choose 1 Character: Summon this card. During this turn, the chosen card is unaffected by your opponent's Support effects."
  },
  "N-022": {
    "zh-Hant": "此卡不能以通常方式登場。\n【登場條件】將自己1張角色放置到棄牌區。\n【登場時】從自己牌庫上方翻開1張卡。若翻開的不是EX角色，將其登場。",
    "zh-Hans": "此卡不能以通常方式登场。\n【登场条件】将自己1张角色放置到弃牌区。\n【登场时】从自己牌库上方翻开1张卡。若翻开的不是EX角色，将其登场。",
    en: "Cannot be summoned normally.\nSummon Requirements Place 1 of your Characters in your trash.\nOn Summon Reveal the top card of your deck. If it is not an EX Character, summon it."
  }
};

const PROMO_TEXT: Record<Locale, string> = {
  "zh-Hant": "【效果未收錄】官方宣傳卡圖未提供可辨識的效果文字，本測試版作為無效果角色使用。",
  "zh-Hans": "【效果未收录】官方宣传卡图未提供可辨识的效果文字，本测试版作为无效果角色使用。",
  en: "[Effect not recorded] The official promo art does not show readable effect text, so this test build treats the card as a vanilla Character."
};

const SHARED_IDS: Record<string, string> = {
  "C-002": "C-001",
  "C-003": "C-001",
  "C-004": "C-001",
  "C-005": "C-001",
  "CP-001": "C-001",
  "SP-001": "S-001"
};

export function localizeName(raw: string, locale: Locale): string {
  return NAMES[raw]?.[locale] ?? raw;
}

export function cardName(card: CardDef | string, locale: Locale): string {
  const def = typeof card === "string" ? tryGetCard(card) : card;
  if (!def) return typeof card === "string" ? card : "";
  return localizeName(def.name, locale);
}

export function cardText(card: CardDef, locale: Locale): string {
  if (card.id.startsWith("P-")) return PROMO_TEXT[locale];
  const key = SHARED_IDS[card.id] ?? card.id;
  return TEXTS[key]?.[locale] ?? card.text;
}

export function traitLabel(trait: string, locale: Locale): string {
  return TRAITS[trait]?.[locale] ?? trait;
}

export function colorLabel(color: string, locale: Locale): string {
  return traitLabel(color, locale);
}

export function cardSearchBlob(card: CardDef, locale: Locale): string {
  return [
    card.id,
    card.name,
    cardName(card, locale),
    cardText(card, locale),
    ...(card.traits ?? []).flatMap((trait) => [trait, traitLabel(trait, locale)])
  ]
    .join(" ")
    .toLowerCase();
}

/** Replace engine/HK names inside a sentence with the active locale's names. */
export function localizeEmbeddedNames(text: string, locale: Locale): string {
  let out = text;
  const names = Object.keys(NAMES).sort((a, b) => b.length - a.length);
  for (const hk of names) {
    if (out.includes(hk)) out = out.split(hk).join(NAMES[hk][locale]);
  }
  for (const card of CARD_LIST) {
    const shown = cardName(card, locale);
    if (card.name !== shown && out.includes(card.name)) out = out.split(card.name).join(shown);
  }
  return out;
}

export type { CardLoc };
