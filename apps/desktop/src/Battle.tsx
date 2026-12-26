import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  tryGetCard,
  type CardInstance,
  type GameResponse,
  type GameState,
  type LegalAction,
  type PlayerAction,
  type PlayerId
} from "@naruto/core";
import { assetUrl } from "./assets";
import { HoverDetail, type CardBackKind } from "./CardDetail";
import { CardMenu, actionIid, entriesFor, type MenuEntry } from "./CardMenu";
import { CardZoom, type ZoomCard } from "./CardZoom";
import { playSfx, sfxForAction, sfxForLog } from "./audio";
import { setHoverTarget } from "./hoverBus";
import { cardName, localizeActionLabel, localizeLog, localizeName, localizePrompt, t, useLocale } from "./i18n";
import { backUrlFor, playmatUrl, type SkinSettings } from "./skins";
import { useCardMotion } from "./useCardMotion";
import { useLongPress } from "./useLongPress";

type Anchor = { left: number; top: number; right: number; bottom: number; width: number; height: number };

type MenuState = {
  iid: string;
  title: string;
  subtitle: string;
  entries: MenuEntry[];
  anchor: Anchor;
};

function anchorOf(el: Element): Anchor {
  const r = el.getBoundingClientRect();
  return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height };
}

export function Battle({
  view,
  viewer,
  legal,
  waitingText,
  skins,
  onRespond
}: {
  view: GameState;
  viewer: PlayerId;
  legal: LegalAction[];
  waitingText?: string;
  skins: SkinSettings;
  onRespond: (response: GameResponse) => void;
}) {
  const { locale } = useLocale();
  const [picked, setPicked] = useState<string[]>([]);
  const [attacker, setAttacker] = useState<string | null>(null);
  const [menu, setMenu] = useState<MenuState | null>(null);
  const [zoom, setZoom] = useState<ZoomCard | null>(null);
  const [logOpen, setLogOpen] = useState(false);
  const [shake, setShake] = useState<string | null>(null);
  const [flash, setFlash] = useState<string | null>(null);
  const lastLog = useRef(0);
  const lastWinner = useRef<number | null>(null);

  const opponent: PlayerId = viewer === 0 ? 1 : 0;
  const actor: PlayerId = view.pending?.player ?? (view.attack ? view.attack.cutInPlayer : view.turnPlayer);
  const myTurn = actor === viewer && view.winner === null;
  const me = view.players[viewer];
  const leaderName = cardName(me.leaderId, locale);
  const phaseKey =
    view.phase === "setup"
      ? "phaseSetup"
      : view.phase === "mulligan"
        ? "phaseMulligan"
        : view.phase === "refresh"
          ? "phaseRefresh"
          : view.phase === "draw"
            ? "phaseDraw"
            : view.phase === "main"
              ? "phaseMain"
              : "phaseEnd";
  const phaseText = view.attack ? t(locale, "cutIn") : t(locale, phaseKey);

  const motionRev = `${view.turn}:${view.phase}:${view.messages.length}:${view.players
    .map((p) => `${p.hand.length},${p.characters.length},${p.supports.length},${p.trash.length},${p.life}`)
    .join("|")}`;
  useCardMotion(true, motionRev);

  useEffect(() => {
    setMenu(null);
    setHoverTarget(null);
  }, [view.turn, view.phase, view.attack?.attackerIid, view.pending?.player]);

  useEffect(() => {
    const latest = view.messages[view.messages.length - 1];
    if (!latest || latest.t <= lastLog.current) return;
    lastLog.current = latest.t;
    if (latest.type !== "win") sfxForLog(latest.type, latest.text);
  }, [view.messages]);

  useEffect(() => {
    if (view.winner === null || lastWinner.current === view.winner) return;
    lastWinner.current = view.winner;
    playSfx(view.winner === viewer ? "win" : "lose");
  }, [view.winner, viewer]);

  const attackActions = useMemo(
    () =>
      legal.filter((item) => item.action.type === "attack") as {
        action: Extract<PlayerAction, { type: "attack" }>;
        label: string;
      }[],
    [legal]
  );

  const attackTargets = useMemo(() => {
    if (!attacker) return new Set<string>();
    return new Set(
      attackActions
        .filter((item) => item.action.attackerIid === attacker)
        .map((item) => (item.action.target.kind === "leader" ? view.players[opponent].leader.iid : item.action.target.iid))
    );
  }, [attacker, attackActions, opponent, view.players]);

  const nameOf = useCallback(
    (iid: string) => {
      for (const player of view.players) {
        const all = [player.leader, ...player.characters, ...player.supports, ...player.hand, ...player.trash];
        const hit = all.find((card) => card.iid === iid);
        if (hit && hit.cardId !== "hidden") return cardName(hit.cardId, locale);
      }
      return iid;
    },
    [view.players, locale]
  );

  const displayName = useCallback((raw: string) => localizeName(raw, locale), [locale]);

  function run(action: PlayerAction) {
    setAttacker(null);
    setMenu(null);
    sfxForAction(action.type);
    onRespond({ type: "action", action });
  }

  function openMenuFor(iid: string, el: Element) {
    const entries = entriesFor(iid, legal, nameOf, locale);
    if (entries.length === 0) {
      setShake(iid);
      window.setTimeout(() => setShake(null), 320);
      return;
    }
    const card = findInstance(view, iid);
    const def = card && card.cardId !== "hidden" ? tryGetCard(card.cardId) : null;
    setMenu({
      iid,
      title: def ? cardName(def, locale) : t(locale, "faceDown"),
      subtitle: def ? `${def.id}・${def.type === "leader" ? t(locale, "typeLeader") : def.type === "ex" ? "EX" : t(locale, "typeCharacter")}` : t(locale, "faceDownCard"),
      entries,
      anchor: anchorOf(el)
    });
  }

  function clickOwnCard(iid: string) {
    if (!myTurn || view.pending) return;
    const el = document.querySelector(`[data-iid="${iid}"]`);
    if (!el) return;
    if (menu?.iid === iid) {
      setMenu(null);
      return;
    }
    openMenuFor(iid, el);
  }

  function clickTarget(iid: string) {
    if (!attacker) return;
    const hit = attackActions.find((item) => {
      if (item.action.attackerIid !== attacker) return false;
      if (item.action.target.kind === "leader") return view.players[opponent].leader.iid === iid;
      return item.action.target.iid === iid;
    });
    if (hit) {
      setFlash(iid);
      window.setTimeout(() => setFlash(null), 460);
      run(hit.action);
    }
  }

  const matUrl = assetUrl(playmatUrl(skins));
  const meHand = view.players[viewer].hand;

  const hoverProps = (card: CardInstance, backKind: CardBackKind = "character", hidden?: boolean) => ({
    onHover: (el: Element | null) => {
      if (zoom) return;
      if (!el) {
        setHoverTarget(null);
        return;
      }
      const isBack = hidden || card.cardId === "hidden";
      setHoverTarget({
        anchor: anchorOf(el),
        cardId: isBack ? undefined : card.cardId,
        backKind
      });
    },
    onZoom: () => {
      setHoverTarget(null);
      const isBack = hidden || card.cardId === "hidden";
      if (isBack) {
        setZoom({ src: assetUrl(backUrlFor(skins, backKind)), alt: t(locale, "cardBackAlt") });
        return;
      }
      const def = tryGetCard(card.cardId);
      if (!def) return;
      setZoom({ src: assetUrl(def.image), alt: cardName(def, locale) });
    },
    onZoomEnd: () => setZoom(null)
  });

  return (
    <section className="duel">
      <div className="playArea">
        <div
          className="mat"
          style={matUrl ? { backgroundImage: `linear-gradient(rgba(7,22,28,0.58), rgba(7,22,28,0.66)), url(${matUrl})` } : undefined}
        >
          <div className="phaseChip">
            {leaderName}・{phaseText}
          </div>
          {view.winner !== null && <div className="banner">{view.winner === viewer ? t(locale, "win") : t(locale, "lose")}</div>}
          <Half
            view={view}
            player={opponent}
            mirror
            skins={skins}
            selected={attacker}
            targets={attackTargets}
            flash={flash}
            shake={shake}
            onCard={clickTarget}
            hoverProps={hoverProps}
          />
          <div className="midline">
            {view.attack ? (
              t(locale, "attackCutIn")
            ) : !view.pending && myTurn ? (
              <div className="phaseBar">
                {legal
                  .filter(
                    (item) =>
                      item.action.type === "passCutIn" ||
                      item.action.type === "endTurn" ||
                      item.action.type === "recover"
                  )
                  .map((item) => (
                    <button
                      key={item.label}
                      className={item.action.type === "endTurn" ? "primary" : undefined}
                      onClick={() => run(item.action)}
                    >
                      {localizeActionLabel(item.label, locale, displayName)}
                    </button>
                  ))}
                {attacker && <button onClick={() => setAttacker(null)}>{t(locale, "cancelAttack")}</button>}
              </div>
            ) : (
              "　"
            )}
          </div>
          <Half
            view={view}
            player={viewer}
            hideHand
            skins={skins}
            selected={attacker}
            targets={new Set()}
            flash={null}
            shake={shake}
            onCard={clickOwnCard}
            hoverProps={hoverProps}
            onRecover={() => {
              const recover = legal.find((item) => item.action.type === "recover");
              if (recover) run(recover.action);
            }}
          />
          {view.attack && (
            <AttackLine
              from={view.attack.attackerIid}
              to={
                view.attack.target.kind === "leader"
                  ? view.players[view.attack.attackerPlayer === 0 ? 1 : 0].leader.iid
                  : view.attack.target.iid
              }
            />
          )}
          {attacker && !view.pending && (
            <div className="centerHint">
              <span>{t(locale, "pickTarget")}</span>
              <button className="tiny" onClick={() => setAttacker(null)}>{t(locale, "cancelAttack")}</button>
            </div>
          )}
          {view.pending && view.pending.player === viewer && (
            <div className="centerPrompt">
              <h3>{localizePrompt(view.pending.prompt, locale)}</h3>
              {view.pending.kind === "mulligan" && (
                <>
                  <button onClick={() => onRespond({ type: "mulligan", redraw: false })}>{t(locale, "keepHand")}</button>
                  <button onClick={() => onRespond({ type: "mulligan", redraw: true })}>{t(locale, "redraw")}</button>
                </>
              )}
              {view.pending.kind === "optional" && (
                <>
                  <button onClick={() => onRespond({ type: "optional", accept: true })}>{t(locale, "activate")}</button>
                  <button onClick={() => onRespond({ type: "optional", accept: false })}>{t(locale, "decline")}</button>
                </>
              )}
              {view.pending.kind === "selectCards" && (
                <div>
                  {view.pending.options.map((opt) => (
                    <label key={opt.iid}>
                      <input
                        type="checkbox"
                        checked={picked.includes(opt.iid)}
                        onChange={(e) => {
                          setPicked((cur) =>
                            e.target.checked ? [...cur, opt.iid].slice(0, view.pending!.max) : cur.filter((id) => id !== opt.iid)
                          );
                        }}
                      />
                      {displayName(opt.label)}
                    </label>
                  ))}
                  <button
                    disabled={picked.length < view.pending.min}
                    onClick={() => {
                      onRespond({ type: "select", iids: picked });
                      setPicked([]);
                    }}
                  >
                    {t(locale, "confirm")}
                  </button>
                </div>
              )}
            </div>
          )}
          {view.attack && myTurn && !view.pending && (
            <div className="centerPrompt">
              <h3>{t(locale, "cutIn")}</h3>
              {legal
                .filter((item) => item.action.type === "passCutIn" || item.action.type === "activateSupport")
                .map((item) => (
                  <button key={item.label} onClick={() => run(item.action)}>
                    {localizeActionLabel(item.label, locale, displayName)}
                  </button>
                ))}
            </div>
          )}
        </div>

        <div className="handDock" data-zone="hand">
          <div className="handDockHead">
            <span>{t(locale, "hand", { n: meHand.length })}</span>
            <span className="handDockHint">{t(locale, "handHint")}</span>
          </div>
          <div className="handDockBody">
            {meHand.map((card) => (
              <CardFace
                key={card.iid}
                card={card}
                skins={skins}
                size="hand"
                hidden={card.cardId === "hidden"}
                shaking={shake === card.iid}
                onClick={() => clickOwnCard(card.iid)}
                {...hoverProps(card)}
              />
            ))}
            {meHand.length === 0 && <div className="handEmpty">{t(locale, "noHand")}</div>}
          </div>
        </div>
      </div>

      <button
        className={logOpen ? "logToggle open" : "logToggle"}
        onClick={() => setLogOpen((v) => !v)}
        aria-expanded={logOpen}
      >
        {t(locale, "log")}
      </button>

      <aside className={logOpen ? "sidepanel open" : "sidepanel"}>
        <div className="sidepanelHead">
          <span>{t(locale, "turn", { n: view.turn })}</span>
          <span>{myTurn ? t(locale, "yourAction") : t(locale, "waiting")}</span>
          <button className="tiny" onClick={() => setLogOpen(false)}>{t(locale, "close")}</button>
        </div>
        {waitingText && <p className="wait">{waitingText}</p>}
        {view.pending && view.pending.player !== viewer && <p className="wait">{t(locale, "foeChoosing")}</p>}
        <ol className="log">
          {view.messages.slice(-24).map((msg) => (
            <li key={msg.t}>{localizeLog(msg.text, locale, displayName)}</li>
          ))}
        </ol>
      </aside>
      {logOpen && <div className="drawerShade" onPointerDown={() => setLogOpen(false)} />}

      <HoverDetail skins={skins} />
      <CardZoom card={zoom} onClose={() => setZoom(null)} />

      {menu && (
        <CardMenu
          anchor={menu.anchor}
          title={menu.title}
          subtitle={menu.subtitle}
          entries={menu.entries}
          onPick={run}
          onCancel={() => setMenu(null)}
          cancelLabel={t(locale, "cancel")}
        />
      )}
    </section>
  );
}

function findInstance(view: GameState, iid: string): CardInstance | null {
  for (const player of view.players) {
    const all = [player.leader, ...player.characters, ...player.supports, ...player.hand, ...player.trash, player.summon];
    const hit = all.find((card) => card.iid === iid);
    if (hit) return hit;
  }
  return null;
}

type HoverProps = (card: CardInstance, backKind?: CardBackKind, hidden?: boolean) => {
  onHover: (el: Element | null) => void;
  onZoom: () => void;
  onZoomEnd: () => void;
};

function Half({
  view,
  player,
  mirror,
  hideHand,
  skins,
  selected,
  targets,
  flash,
  shake,
  onCard,
  onRecover,
  hoverProps
}: {
  view: GameState;
  player: PlayerId;
  mirror?: boolean;
  hideHand?: boolean;
  skins: SkinSettings;
  selected: string | null;
  targets: Set<string>;
  flash: string | null;
  shake: string | null;
  onCard: (iid: string) => void;
  onRecover?: () => void;
  hoverProps: HoverProps;
}) {
  const { locale } = useLocale();
  const p = view.players[player];
  const leaderCard = p.leader.cardId === "hidden" ? p.leaderId : p.leader.cardId;
  const trashTop = p.trash[p.trash.length - 1];
  const exclusionTop = p.exclusion[p.exclusion.length - 1];
  const deckTop = p.deck[0];

  const piles = (
    <div className="piles">
      <Zone label={t(locale, "trash", { n: p.trash.length })} zone="trash">
        {trashTop ? (
          <CardFace card={trashTop} skins={skins} shaking={shake === trashTop.iid} onClick={() => onCard(trashTop.iid)} {...hoverProps(trashTop)} />
        ) : (
          <EmptySlot />
        )}
      </Zone>
      <Zone label={t(locale, "exclusion", { n: p.exclusion.length })} zone="exclusion">
        {exclusionTop ? (
          <CardFace card={exclusionTop} skins={skins} {...hoverProps(exclusionTop)} />
        ) : (
          <EmptySlot />
        )}
      </Zone>
    </div>
  );

  const command = (
    <div className="command">
      {mirror && (
        <Zone label={t(locale, "deckPile", { n: p.deck.length })} zone="deck">
          {deckTop ? (
            <CardFace card={{ ...deckTop, rested: false }} skins={skins} hidden backKind="character" {...hoverProps(deckTop, "character", true)} />
          ) : (
            <EmptySlot />
          )}
        </Zone>
      )}
      <Zone label={`LIFE ${p.life}`} zone="life">
        <CardFace
          card={p.leader}
          cardId={leaderCard}
          skins={skins}
          backKind="leader"
          selected={selected === p.leader.iid}
          target={targets.has(p.leader.iid)}
          flash={flash === p.leader.iid}
          shaking={shake === p.leader.iid}
          onClick={() => onCard(p.leader.iid)}
          {...hoverProps(p.leader, "leader")}
        />
        {onRecover && <button className="tiny" onClick={onRecover}>{t(locale, "recover")}</button>}
      </Zone>
      {!mirror && (
        <Zone label={t(locale, "deckPile", { n: p.deck.length })} zone="deck">
          {deckTop ? (
            <CardFace card={{ ...deckTop, rested: false }} skins={skins} hidden backKind="character" {...hoverProps(deckTop, "character", true)} />
          ) : (
            <EmptySlot />
          )}
        </Zone>
      )}
    </div>
  );

  const characters = (
    <Zone label={t(locale, "characters")} row zone="characters">
      {p.characters.map((card) => {
        const def = card.cardId === "hidden" ? null : tryGetCard(card.cardId);
        return (
          <CardFace
            key={card.iid}
            card={card}
            skins={skins}
            selected={selected === card.iid}
            target={targets.has(card.iid)}
            flash={flash === card.iid}
            shaking={shake === card.iid}
            note={def ? `HP ${Math.max(0, (def.hp ?? 0) - card.damage)}` : ""}
            onClick={() => onCard(card.iid)}
            {...hoverProps(card)}
          />
        );
      })}
    </Zone>
  );

  const supports = (
    <Zone label={t(locale, "supports")} row zone="supports">
      {p.supports.map((card) => (
        <CardFace
          key={card.iid}
          card={card}
          skins={skins}
          hidden={card.faceDown || card.cardId === "hidden"}
          shaking={shake === card.iid}
          onClick={() => onCard(card.iid)}
          {...hoverProps(card, "character", card.faceDown || card.cardId === "hidden")}
        />
      ))}
    </Zone>
  );

  const chakra = (
    <Zone label={t(locale, "typeChakra")} row zone="chakra">
      {mirror && <CardFace card={p.summon} skins={skins} backKind="summon" {...hoverProps(p.summon, "summon")} />}
      {p.chakra.map((card) => (
        <CardFace
          key={card.iid}
          card={{ ...card, rested: card.faceDown }}
          skins={skins}
          hidden
          backKind="chakra"
          {...hoverProps(card, "chakra", true)}
        />
      ))}
      {!mirror && <CardFace card={p.summon} skins={skins} backKind="summon" {...hoverProps(p.summon, "summon")} />}
    </Zone>
  );

  const hand = (
    <Zone label={t(locale, "hand", { n: p.hand.length })} row zone="hand">
      {p.hand.map((card) => (
        <CardFace
          key={card.iid}
          card={card}
          skins={skins}
          hidden={card.cardId === "hidden"}
          onClick={() => onCard(card.iid)}
          {...hoverProps(card, "character", card.cardId === "hidden")}
        />
      ))}
    </Zone>
  );

  return (
    <div className={`half ${mirror ? "opp" : "self"}`}>
      {mirror ? command : piles}
      <div className="field">
        {mirror ? (
          <>
            {hand}
            {chakra}
            {supports}
            {characters}
          </>
        ) : hideHand ? (
          <>
            {characters}
            {supports}
            {chakra}
          </>
        ) : (
          <>
            {characters}
            {supports}
            {chakra}
            {hand}
          </>
        )}
      </div>
      {mirror ? piles : command}
    </div>
  );
}

function Zone({ label, row, zone, children }: { label: string; row?: boolean; zone?: string; children: ReactNode }) {
  return (
    <div className={`zone ${row ? "row" : ""}`} data-zone={zone}>
      <span className="zoneLabel">{label}</span>
      <div className="zoneBody">{children}</div>
    </div>
  );
}

function EmptySlot() {
  return <div className="emptySlot" />;
}

function CardFace({
  card,
  cardId,
  hidden,
  selected,
  target,
  note,
  flash,
  shaking,
  skins,
  backKind = "character",
  size,
  onClick,
  onHover,
  onZoom,
  onZoomEnd
}: {
  card: CardInstance;
  cardId?: string;
  hidden?: boolean;
  selected?: boolean;
  target?: boolean;
  note?: string;
  flash?: boolean;
  shaking?: boolean;
  skins: SkinSettings;
  backKind?: CardBackKind;
  size?: "hand";
  onClick?: () => void;
  onHover?: (el: Element | null) => void;
  onZoom?: () => void;
  onZoomEnd?: () => void;
}) {
  const { locale } = useLocale();
  const id = cardId ?? card.cardId;
  const showBack = hidden || id === "hidden";
  const def = showBack ? null : tryGetCard(id);
  const backSrc = backUrlFor(skins, backKind);
  const press = useLongPress({
    onLongPress: () => {
      onHover?.(null);
      onZoom?.();
    },
    onRelease: () => onZoomEnd?.()
  });

  const classes = [
    "face",
    size === "hand" ? "handFace" : "",
    card.rested ? "rested" : "",
    selected ? "selected" : "",
    target ? "target" : "",
    flash ? "flash" : "",
    shaking ? "shake" : ""
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <button
      type="button"
      data-iid={card.iid}
      className={classes}
      onPointerEnter={(e) => {
        if (e.pointerType === "mouse" || e.pointerType === "pen") {
          playSfx("hover");
          onHover?.(e.currentTarget);
        }
      }}
      onPointerLeave={() => onHover?.(null)}
      {...press}
      onClick={(e) => {
        press.onClick(e);
        if (e.defaultPrevented) return;
        onClick?.();
      }}
    >
      {def ? <img src={assetUrl(def.image)} alt={cardName(def, locale)} draggable={false} /> : <img className="backImg" src={assetUrl(backSrc)} alt={t(locale, "cardBackAlt")} draggable={false} />}
      <small>
        {def ? cardName(def, locale) : t(locale, "faceDown")} {note ?? ""}
      </small>
    </button>
  );
}

function AttackLine({ from, to }: { from: string; to: string }) {
  const [line, setLine] = useState<{ x1: number; y1: number; x2: number; y2: number } | null>(null);
  useLayoutEffect(() => {
    const a = document.querySelector(`[data-iid="${from}"]`)?.getBoundingClientRect();
    const b = document.querySelector(`[data-iid="${to}"]`)?.getBoundingClientRect();
    const mat = document.querySelector(".mat")?.getBoundingClientRect();
    if (!a || !b || !mat) {
      setLine(null);
      return;
    }
    setLine({
      x1: a.left + a.width / 2 - mat.left,
      y1: a.top + a.height / 2 - mat.top,
      x2: b.left + b.width / 2 - mat.left,
      y2: b.top + b.height / 2 - mat.top
    });
  }, [from, to]);
  if (!line) return null;
  return (
    <svg className="attackLine">
      <line x1={line.x1} y1={line.y1} x2={line.x2} y2={line.y2} />
    </svg>
  );
}
