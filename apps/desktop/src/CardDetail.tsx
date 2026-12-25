import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { tryGetCard, type CardDef } from "@naruto/core";
import { backUrlFor, type SkinSettings } from "./skins";
import { assetUrl } from "./assets";
import { bindHover } from "./hoverBus";
import { cardName, cardText, colorLabel, t, traitLabel, useLocale } from "./i18n";

export type CardBackKind = "character" | "leader" | "chakra" | "summon";

/** What the hover panel should describe: a real card, or a face-down back. */
export type DetailTarget = {
  /** Viewport rect of the card being described, used to place the panel. */
  anchor: { left: number; top: number; right: number; bottom: number; width: number; height: number };
  cardId?: string;
  backKind?: CardBackKind;
};

const GAP = 14;
const MARGIN = 10;
/** How long the panel survives after the pointer leaves a card. */
const HIDE_DELAY = 160;

/**
 * Isolated hover host. Battle never stores the hover target, so sweeping the
 * cursor across cards cannot re-render the board or retrigger FLIP motion.
 */
export function HoverDetail({ skins }: { skins: SkinSettings }) {
  const [target, setTarget] = useState<DetailTarget | null>(null);
  useEffect(() => bindHover(setTarget), []);
  return <CardDetail target={target} skins={skins} />;
}

/**
 * Detail panel shown on hover (and on long-press for touch).
 *
 * Two things matter for this to not flicker:
 *  1. The panel element stays mounted and only its *contents* change.
 *  2. Hiding is debounced, and the panel ignores the pointer entirely.
 */
export function CardDetail({
  target,
  skins
}: {
  target: DetailTarget | null;
  skins: SkinSettings;
}) {
  const { locale } = useLocale();
  const ref = useRef<HTMLDivElement | null>(null);
  const [shown, setShown] = useState<DetailTarget | null>(target);
  const hideTimer = useRef<number | null>(null);

  useEffect(() => {
    if (target) {
      if (hideTimer.current !== null) {
        window.clearTimeout(hideTimer.current);
        hideTimer.current = null;
      }
      setShown(target);
      return;
    }
    if (hideTimer.current !== null) window.clearTimeout(hideTimer.current);
    hideTimer.current = window.setTimeout(() => {
      hideTimer.current = null;
      setShown(null);
    }, HIDE_DELAY);
    return () => {
      if (hideTimer.current !== null) {
        window.clearTimeout(hideTimer.current);
        hideTimer.current = null;
      }
    };
  }, [target]);

  const active = target !== null;
  const data = target ?? shown;

  const def: CardDef | null = data?.cardId ? tryGetCard(data.cardId) : null;

  useLayoutEffect(() => {
    if (!ref.current || !data) return;
    const box = ref.current.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const { anchor } = data;

    let left = anchor.right + GAP;
    if (left + box.width > vw - MARGIN) left = anchor.left - GAP - box.width;
    if (left < MARGIN) left = Math.max(MARGIN, Math.min(anchor.left, vw - box.width - MARGIN));

    let top = anchor.top + anchor.height / 2 - box.height / 2;
    top = Math.max(MARGIN, Math.min(top, vh - box.height - MARGIN));

    ref.current.style.transform = `translate3d(${Math.round(left)}px, ${Math.round(top)}px, 0)`;
  }, [data, locale]);

  const backKind = data?.backKind ?? "character";

  return (
    <div
      ref={ref}
      className={active ? "cardDetail visible" : "cardDetail"}
      role="tooltip"
      aria-hidden={!active}
      style={{ left: 0, top: 0 }}
    >
      {data ? (
        def ? (
          <CardBody def={def} />
        ) : (
          <BackBody kind={backKind} skins={skins} />
        )
      ) : null}
    </div>
  );
}

function CardBody({ def }: { def: CardDef }) {
  const { locale } = useLocale();
  const colors = (def.colors ?? []).filter((c) => c !== "特");
  const name = cardName(def, locale);
  return (
    <>
      <div className="cdHead">
        <img className="cdArt" src={assetUrl(def.image)} alt={name} />
        <div className="cdHeadText">
          <strong className="cdName">{name}</strong>
          <span className="cdId">{def.id}</span>
          <span className="cdType">{typeLabel(def.type, locale)}</span>
        </div>
      </div>

      <div className="cdStats">
        {def.life !== undefined && <Stat label="LIFE" value={def.life} tone="life" />}
        {def.dmg !== undefined && <Stat label="DMG" value={def.dmg} tone="dmg" />}
        {def.pow !== undefined && <Stat label="POW" value={def.pow} tone="pow" />}
        {def.hp !== undefined && <Stat label="HP" value={def.hp} tone="hp" />}
        {def.supportCost !== undefined && <Stat label={t(locale, "cost")} value={def.supportCost} tone="cost" />}
      </div>

      {colors.length > 0 && (
        <div className="cdRow">
          <span className="cdKey">{t(locale, "color")}</span>
          <span className="cdVal">{colors.map((c) => colorLabel(c, locale)).join("・")}</span>
        </div>
      )}

      {def.traits && def.traits.length > 0 && (
        <div className="cdRow">
          <span className="cdKey">{t(locale, "traits")}</span>
          <span className="cdVal">{def.traits.map((trait) => traitLabel(trait, locale)).join("／")}</span>
        </div>
      )}

      <p className="cdText">{cardText(def, locale)}</p>
    </>
  );
}

function BackBody({ kind, skins }: { kind: CardBackKind; skins: SkinSettings }) {
  const { locale } = useLocale();
  const labelKey = {
    character: "backCharacter",
    leader: "backLeader",
    chakra: "backChakra",
    summon: "backSummon"
  }[kind];
  const noteKey = {
    character: "backNoteCharacter",
    leader: "backNoteLeader",
    chakra: "backNoteChakra",
    summon: "backNoteSummon"
  }[kind];
  return (
    <>
      <div className="cdHead">
        <img className="cdArt" src={assetUrl(backUrlFor(skins, kind))} alt={t(locale, labelKey)} />
        <div className="cdHeadText">
          <strong className="cdName">{t(locale, "faceDown")}</strong>
          <span className="cdType">{t(locale, labelKey)}</span>
        </div>
      </div>
      <p className="cdText">{t(locale, noteKey)}</p>
    </>
  );
}

function typeLabel(type: string, locale: ReturnType<typeof useLocale>["locale"]): string {
  if (type === "leader") return t(locale, "typeLeader");
  if (type === "ex") return t(locale, "typeEx");
  if (type === "chakra") return t(locale, "typeChakra");
  if (type === "summon") return t(locale, "typeSummon");
  return t(locale, "typeCharacter");
}

function Stat({ label, value, tone }: { label: string; value: number; tone: string }) {
  return (
    <span className={`cdStat cdStat-${tone}`}>
      <em>{label}</em>
      <b>{value}</b>
    </span>
  );
}
