export type PlaymatId = "classic" | "vs" | "arriving" | "keyvisual" | "custom";
export type CardBackId = "official" | "leader" | "chakra" | "summon" | "custom";
export type EntryBgId = "solid" | "kurama" | "naruto" | "custom";

import { assetUrl } from "./assets";

export type SkinSettings = {
  playmat: PlaymatId;
  cardBack: CardBackId;
  customPlaymat: string;
  customCardBack: string;
  entryBg: EntryBgId;
  customEntryBg: string;
  entryBlur: number;
};

export const ENTRY_BACKGROUNDS: { id: Exclude<EntryBgId, "custom">; src: string; titleKey: string }[] = [
  { id: "solid", src: "", titleKey: "entryBgSolid" },
  { id: "kurama", src: assetUrl("ui/entry-kurama.jpg"), titleKey: "entryBgKurama" },
  { id: "naruto", src: assetUrl("ui/entry-naruto.png"), titleKey: "entryBgNaruto" }
];

export const PLAYMATS: { id: PlaymatId; name: string; src: string }[] = [
  { id: "classic", name: "經典綠墊", src: "" },
  { id: "vs", name: "官方桌墊：鳴門 vs 佐助", src: assetUrl("skins/playmat-vs.webp") },
  { id: "arriving", name: "官方桌墊：Arriving in 2027", src: assetUrl("skins/playmat-2027.webp") },
  { id: "keyvisual", name: "官方主視覺", src: assetUrl("skins/playmat-keyvisual.webp") },
  { id: "custom", name: "自訂桌布", src: "" }
];

export const CARD_BACKS: { id: CardBackId; name: string; src: string }[] = [
  { id: "official", name: "官方角色卡背", src: assetUrl("skins/back-character.png") },
  { id: "leader", name: "官方領袖卡背", src: assetUrl("skins/back-leader.png") },
  { id: "chakra", name: "官方卓羅卡背", src: assetUrl("skins/back-chakra.png") },
  { id: "summon", name: "官方登場卡背", src: assetUrl("skins/back-summon.png") },
  { id: "custom", name: "自訂卡背", src: "" }
];

export const TYPE_BACKS = {
  character: assetUrl("skins/back-character.png"),
  leader: assetUrl("skins/back-leader.png"),
  chakra: assetUrl("skins/back-chakra.png"),
  summon: assetUrl("skins/back-summon.png")
};

const STORAGE_KEY = "naruto-tcg-skins";

export const DEFAULT_SKINS: SkinSettings = {
  playmat: "vs",
  cardBack: "official",
  customPlaymat: "",
  customCardBack: "",
  entryBg: "solid",
  customEntryBg: "",
  entryBlur: 20
};

function clampBlur(value: unknown): number {
  const n = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(n)) return DEFAULT_SKINS.entryBlur;
  return Math.min(100, Math.max(0, Math.round(n)));
}

function parseEntryBg(value: unknown): EntryBgId {
  if (value === "solid" || value === "kurama" || value === "naruto" || value === "custom") return value;
  return "solid";
}

export function loadSkins(): SkinSettings {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_SKINS };
    const parsed = { ...DEFAULT_SKINS, ...JSON.parse(raw) as Partial<SkinSettings> };
    return {
      ...parsed,
      entryBg: parseEntryBg(parsed.entryBg),
      entryBlur: clampBlur(parsed.entryBlur)
    };
  } catch {
    return { ...DEFAULT_SKINS };
  }
}

export function saveSkins(settings: SkinSettings) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
}

export function entryBgUrl(settings: SkinSettings): string {
  if (settings.entryBg === "custom") return settings.customEntryBg;
  return ENTRY_BACKGROUNDS.find((item) => item.id === settings.entryBg)?.src ?? "";
}

export function entryBlurPx(settings: SkinSettings): number {
  return Math.round(clampBlur(settings.entryBlur) * 0.2 * 10) / 10;
}

export function playmatUrl(settings: SkinSettings): string {
  if (settings.playmat === "custom") return settings.customPlaymat;
  return PLAYMATS.find((item) => item.id === settings.playmat)?.src ?? "";
}

export function selectedBackUrl(settings: SkinSettings): string {
  if (settings.cardBack === "custom") return settings.customCardBack;
  return CARD_BACKS.find((item) => item.id === settings.cardBack)?.src ?? TYPE_BACKS.character;
}

export function backUrlFor(settings: SkinSettings, kind: "character" | "leader" | "chakra" | "summon"): string {
  if (settings.cardBack === "custom" && settings.customCardBack) return settings.customCardBack;
  if (settings.cardBack !== "official") return selectedBackUrl(settings);
  return TYPE_BACKS[kind];
}

export function readImageFile(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ""));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}
