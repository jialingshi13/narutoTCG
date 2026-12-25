import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { tryGetCard, type LegalAction, type PlayerAction } from "@naruto/core";
import { t, type Locale } from "./i18n";

export type MenuEntry = {
  key: string;
  label: string;
  hint?: string;
  action: PlayerAction;
};

const GAP = 8;
const MARGIN = 10;

/**
 * Explicit action chooser for one card. Built from the engine's `legalActions`, so the
 * menu only ever offers moves that are currently valid. It always renders - even for a
 * single option - and always ends with 取消.
 */
export function CardMenu({
  anchor,
  title,
  subtitle,
  entries,
  onPick,
  onCancel,
  cancelLabel = "取消"
}: {
  anchor: { left: number; top: number; right: number; bottom: number; width: number; height: number };
  title: string;
  subtitle?: string;
  entries: MenuEntry[];
  onPick: (action: PlayerAction) => void;
  onCancel: () => void;
  cancelLabel?: string;
}) {
  const ref = useRef<HTMLDivElement | null>(null);
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);
  const [active, setActive] = useState(0);

  useLayoutEffect(() => {
    if (!ref.current) return;
    const box = ref.current.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;

    let left = anchor.left + anchor.width / 2 - box.width / 2;
    left = Math.max(MARGIN, Math.min(left, vw - box.width - MARGIN));

    // below the card if there is room, otherwise above it
    let top = anchor.bottom + GAP;
    if (top + box.height > vh - MARGIN) top = anchor.top - GAP - box.height;
    top = Math.max(MARGIN, Math.min(top, vh - box.height - MARGIN));

    setPos({ left, top });
  }, [anchor, entries.length]);

  useEffect(() => {
    setActive(0);
  }, [title]);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") {
        e.preventDefault();
        onCancel();
        return;
      }
      if (e.key === "ArrowDown") {
        e.preventDefault();
        setActive((i) => Math.min(i + 1, entries.length - 1));
      }
      if (e.key === "ArrowUp") {
        e.preventDefault();
        setActive((i) => Math.max(i - 1, 0));
      }
      if (e.key === "Enter") {
        e.preventDefault();
        const pick = entries[active];
        if (pick) onPick(pick.action);
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [entries, active, onCancel, onPick]);

  return (
    <div className="cardMenuShade" onPointerDown={onCancel}>
      <div
        ref={ref}
        className="cardMenu"
        role="menu"
        style={pos ? { left: pos.left, top: pos.top, visibility: "visible" } : { left: 0, top: 0, visibility: "hidden" }}
        onPointerDown={(e) => e.stopPropagation()}
      >
        <div className="cardMenuHead">
          <strong>{title}</strong>
          {subtitle && <small>{subtitle}</small>}
        </div>
        <div className="cardMenuList">
          {entries.map((entry, index) => (
            <button
              key={entry.key}
              type="button"
              role="menuitem"
              className={index === active ? "cardMenuPick active" : "cardMenuPick"}
              onPointerEnter={() => setActive(index)}
              onClick={() => onPick(entry.action)}
            >
              <span>{entry.label}</span>
              {entry.hint && <small>{entry.hint}</small>}
            </button>
          ))}
          <button type="button" role="menuitem" className="cardMenuPick cancel" onClick={onCancel}>
            <span>{cancelLabel}</span>
            <small>Esc</small>
          </button>
        </div>
      </div>
    </div>
  );
}

/** Turn the engine's raw legal actions for one card into readable menu entries. */
export function entriesFor(iid: string, legal: LegalAction[], nameOf: (id: string) => string, locale: Locale = "zh-Hant"): MenuEntry[] {
  const related = legal.filter((item) => actionIid(item.action) === iid);
  const entries: MenuEntry[] = [];
  const seen = new Set<string>();

  const push = (key: string, label: string, action: PlayerAction, hint?: string) => {
    if (seen.has(key)) return;
    seen.add(key);
    entries.push({ key, label, hint, action });
  };

  for (const item of related) {
    const a = item.action;
    switch (a.type) {
      case "summon":
        push("summon", t(locale, "summonNinja"), a, t(locale, "summonHint"));
        break;
      case "summonEx":
        push(
          "summonEx",
          t(locale, "summonEx"),
          a,
          t(locale, "tribute", { names: a.tributeIids.map((id) => nameOf(id)).join("、") })
        );
        break;
      case "setSupport":
        push("setSupport", t(locale, "setSupport"), a, t(locale, "setSupportHint"));
        break;
      case "activateSupport":
        push("activateSupport", t(locale, "activateSupport"), a, a.from === "support" ? t(locale, "fromSupport") : t(locale, "fromHand"));
        break;
      case "activateMain":
        push("activateMain", t(locale, "activateMain"), a);
        break;
      case "recover":
        push("recover", t(locale, "recoverChakra"), a);
        break;
      case "attack": {
        const targetLabel = a.target.kind === "leader" ? t(locale, "foeLeader") : `${t(locale, "typeCharacter")} ${nameOf(a.target.iid)}`;
        push(`attack:${targetLabel}`, t(locale, "attack"), a, targetLabel);
        break;
      }
      case "passCutIn":
        push("passCutIn", t(locale, "passSupport"), a);
        break;
      default:
        break;
    }
  }
  return entries;
}

export function actionIid(action: PlayerAction): string | null {
  if (action.type === "attack") return action.attackerIid;
  if ("iid" in action) return action.iid;
  return null;
}

export function describeCard(id: string): { name: string; type: string } {
  const def = tryGetCard(id);
  return { name: def?.name ?? id, type: def?.type ?? "" };
}
