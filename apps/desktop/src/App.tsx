import { useEffect, useMemo, useRef, useState } from "react";
import {
  CARD_LIST,
  TEST_DECKS,
  createGame,
  playAiUntil,
  toGameDeckSpec,
  type Deck,
  type Duel,
  type GameResponse,
  type GameState,
  type LegalAction,
  type PlayerId
} from "@naruto/core";
import { assetUrl } from "./assets";
import { AudioPanel } from "./AudioPanel";
import { initBgmLibrary, playSfx, setBgmScene, unlockAudio } from "./audio";
import { Battle } from "./Battle";
import { CardZoom, type ZoomCard } from "./CardZoom";
import { DeckBuilder } from "./DeckBuilder";
import { LanguageSwitch } from "./LanguageSwitch";
import { builtinDeckName, cardName, t, useLocale } from "./i18n";
import { useLongPress } from "./useLongPress";
import { loadLibrary, saveLibrary, type DeckLibrary } from "./deckStore";
import { isTauri, lanDisconnect, lanHostStart, lanJoin, lanLocalIp, lanSend, onLanMessage, onLanStatus } from "./lan";
import {
  CARD_BACKS,
  ENTRY_BACKGROUNDS,
  PLAYMATS,
  entryBgUrl,
  entryBlurPx,
  loadSkins,
  readImageFile,
  saveSkins,
  type CardBackId,
  type PlaymatId,
  type SkinSettings
} from "./skins";

type Screen = "menu" | "cards" | "rules" | "deck" | "look" | "ai" | "host" | "join" | "battle";
type MatchMode = "ai" | "lan-host" | "lan-guest";

function deckId(deck: Deck | undefined): string {
  return deck ? ((deck as Deck & { id?: string }).id ?? "") : "";
}

function guestSpecFromKey(key?: string): { leaderId: string; cards: string[] } {
  const entry = key ? TEST_DECKS[key as keyof typeof TEST_DECKS] : undefined;
  const fallback = TEST_DECKS.sasuke;
  const deck = entry ?? fallback;
  return { leaderId: deck.leaderId, cards: [...deck.cards] };
}

const PROMO_GALLERY = ["01", "03", "04", "05", "06", "08", "09", "10", "11", "12"];

type Snapshot = {
  type: "snapshot";
  state: GameState;
  legal: LegalAction[];
  you: PlayerId;
};

const PLAYMAT_KEYS: Record<string, string> = {
  classic: "skinClassic",
  vs: "skinVs",
  arriving: "skin2027",
  keyvisual: "skinKey",
  custom: "skinCustom"
};

const BACK_KEYS: Record<string, string> = {
  official: "backOfficial",
  leader: "backLeaderSkin",
  chakra: "backChakraSkin",
  summon: "backSummonSkin",
  custom: "backCustom"
};

export function App() {
  const { locale } = useLocale();
  const [screen, setScreen] = useState<Screen>("menu");
  const [library, setLibrary] = useState<DeckLibrary>(() => loadLibrary());
  const [myDeckId, setMyDeckId] = useState<string>("");
  const [foeDeckId, setFoeDeckId] = useState<string>("");
  const [joinIp, setJoinIp] = useState("127.0.0.1");
  const [localIp, setLocalIp] = useState("");
  const [status, setStatus] = useState("");
  const [mode, setMode] = useState<MatchMode>("ai");
  const [duel, setDuel] = useState<Duel | null>(null);
  const [guestView, setGuestView] = useState<Snapshot | null>(null);
  const [tick, setTick] = useState(0);
  const [skins, setSkins] = useState<SkinSettings>(() => loadSkins());
  const [entryRatio, setEntryRatio] = useState("1024 / 518");
  const entrySrc = entryBgUrl(skins);
  const entryHasImage = Boolean(entrySrc);
  const entryBlur = entryBlurPx(skins);
  const [lookReturn, setLookReturn] = useState<Screen>("menu");
  const [zoom, setZoom] = useState<ZoomCard | null>(null);
  const desktop = isTauri();

  function updateSkins(next: SkinSettings) {
    setSkins(next);
    saveSkins(next);
  }
  const duelRef = useRef<Duel | null>(null);
  const modeRef = useRef<MatchMode>("ai");
  const libraryRef = useRef<DeckLibrary>(library);
  const myDeckIdRef = useRef<string>("");
  const lanHandlerRef = useRef<(raw: string) => Promise<void>>(async () => {});
  const localeRef = useRef(locale);
  localeRef.current = locale;

  const refresh = () => setTick((n) => n + 1);
  duelRef.current = duel;
  modeRef.current = mode;
  libraryRef.current = library;

  const decks = library.decks;
  const myDeck = decks.find((d) => deckId(d) === myDeckId) ?? decks.find((d) => deckId(d) === library.activeId) ?? decks[0];
  const foeDeck = decks.find((d) => deckId(d) === foeDeckId) ?? decks.find((d) => deckId(d) !== deckId(myDeck ?? decks[0])) ?? decks[0];
  myDeckIdRef.current = myDeck ? deckId(myDeck) : "";

  function deckLabel(deck: Deck) {
    return builtinDeckName(deckId(deck), locale, deck.name);
  }

  function updateLibrary(updater: DeckLibrary | ((prev: DeckLibrary) => DeckLibrary)) {
    setLibrary((prev) => {
      const next = typeof updater === "function" ? updater(prev) : updater;
      saveLibrary(next);
      return next;
    });
  }

  useEffect(() => {
    void initBgmLibrary();
    const unlock = () => {
      void unlockAudio();
    };
    const onClick = (event: MouseEvent) => {
      const target = event.target as HTMLElement | null;
      if (target?.closest("button, .cardTile, .dbPoolCard, .skinPick")) playSfx("click");
    };
    window.addEventListener("pointerdown", unlock);
    window.addEventListener("click", onClick);
    return () => {
      window.removeEventListener("pointerdown", unlock);
      window.removeEventListener("click", onClick);
    };
  }, []);

  useEffect(() => {
    const fromBattle = screen === "look" && lookReturn === "battle";
    const fromDeck = screen === "look" && lookReturn === "deck";
    if (screen === "battle" || fromBattle) setBgmScene("battle");
    else if (screen === "deck" || fromDeck) setBgmScene("deck");
    else setBgmScene("menu");
  }, [screen, lookReturn]);

  useEffect(() => {
    if (!isTauri()) return;
    lanLocalIp().then(setLocalIp).catch(() => setLocalIp(""));
    let unlistenMsg: (() => void) | undefined;
    let unlistenStatus: (() => void) | undefined;
    onLanMessage((raw) => {
      void lanHandlerRef.current(raw).catch((err) => setStatus(t(localeRef.current, "handleFail", { err: String(err) })));
    }).then((fn) => { unlistenMsg = fn; });
    onLanStatus((text) => setStatus(text)).then((fn) => { unlistenStatus = fn; });
    return () => {
      unlistenMsg?.();
      unlistenStatus?.();
    };
  }, []);

  async function handleLanMessage(raw: string) {
    const msg = JSON.parse(raw) as
      | Snapshot
      | { type: "join"; deckKey?: string; deck?: { leaderId: string; cards: string[] } }
      | { type: "response"; response: GameResponse };
    if (modeRef.current === "lan-guest") {
      if (msg.type === "snapshot") {
        setGuestView(msg);
        setScreen("battle");
      }
      return;
    }
    if (modeRef.current !== "lan-host") return;
    if (msg.type === "join") {
      await beginHostGame(msg.deck ?? guestSpecFromKey(msg.deckKey));
      return;
    }
    if (msg.type === "response" && duelRef.current) {
      const current = duelRef.current;
      await current.setResponse(msg.response);
      refresh();
      try {
        await pushSnapshot(current);
        setStatus("");
      } catch (err) {
        setStatus(t(localeRef.current, "syncFail", { err: String(err) }));
      }
    }
  }

  async function pushSnapshot(current: Duel) {
    const actor = current.state.pending?.player ?? (current.state.attack ? current.state.attack.cutInPlayer : current.state.turnPlayer);
    const snapshot: Snapshot = {
      type: "snapshot",
      state: current.visibleState(1),
      legal: actor === 1 && !current.state.pending ? current.legalActions(1) : current.state.pending?.player === 1 ? [] : [],
      you: 1
    };
    if (current.state.pending?.player === 1) snapshot.legal = [];
    await lanSend(snapshot);
  }

  async function runAi(current: Duel) {
    await playAiUntil(current, 1, 80);
    refresh();
  }

  async function startAi() {
    if (!myDeck || !foeDeck) return;
    const next = createGame({
      seed: Date.now() % 100000,
      firstPlayer: 0,
      testMode: true,
      decks: [toGameDeckSpec(myDeck), toGameDeckSpec(foeDeck)]
    });
    setMode("ai");
    setDuel(next);
    setGuestView(null);
    setScreen("battle");
    await next.start();
    await runAi(next);
  }

  async function startHost() {
    if (!isTauri()) {
      setStatus(t(locale, "lanDesktopOnly"));
      return;
    }
    setMode("lan-host");
    setStatus(t(locale, "waitingFoe"));
    await lanHostStart();
    const ip = await lanLocalIp();
    setLocalIp(ip);
    setScreen("host");
  }

  async function beginHostGame(guestSpec: { leaderId: string; cards: string[] }) {
    const hostDeck = libraryRef.current.decks.find((d) => deckId(d) === myDeckIdRef.current);
    if (!hostDeck) return;
    const next = createGame({
      seed: Date.now() % 100000,
      firstPlayer: 0,
      testMode: true,
      decks: [toGameDeckSpec(hostDeck), guestSpec]
    });
    setDuel(next);
    setScreen("battle");
    await next.start();
    refresh();
    await pushSnapshot(next);
  }

  async function startJoin() {
    if (!isTauri()) {
      setStatus(t(locale, "lanDesktopOnly"));
      return;
    }
    if (!myDeck) {
      setStatus(t(locale, "pickDeckFirst"));
      return;
    }
    setMode("lan-guest");
    setStatus(t(locale, "connecting"));
    await lanJoin(joinIp);
    await lanSend({ type: "join", deck: toGameDeckSpec(myDeck) });
    setScreen("join");
  }

  async function respond(response: GameResponse) {
    if (mode === "lan-guest") {
      await lanSend({ type: "response", response });
      return;
    }
    if (!duel) return;
    await duel.setResponse(response);
    refresh();
    if (mode === "ai") await runAi(duel);
    if (mode === "lan-host") {
      try {
        await pushSnapshot(duel);
      } catch (err) {
        setStatus(t(locale, "syncFail", { err: String(err) }));
      }
    }
  }

  lanHandlerRef.current = handleLanMessage;

  async function leaveBattle() {
    await lanDisconnect();
    setDuel(null);
    setGuestView(null);
    setScreen("menu");
    setStatus("");
  }

  const battleView = useMemo(() => {
    if (mode === "lan-guest") return guestView;
    if (!duel) return null;
    const viewer: PlayerId = 0;
    const actor = duel.state.pending?.player ?? (duel.state.attack ? duel.state.attack.cutInPlayer : duel.state.turnPlayer);
    return {
      type: "snapshot" as const,
      state: duel.visibleState(viewer),
      legal: actor === viewer && !duel.state.pending ? duel.legalActions(viewer) : [],
      you: viewer
    };
  }, [duel, guestView, mode, tick]);

  return (
    <div className={screen === "battle" ? "app battleApp" : screen === "menu" ? `app entryApp${entryHasImage ? " entryHasImage" : " entrySolid"}` : "app"}>
      {screen !== "battle" && (
        <header>
          <div className="brandRow">
            <img className="brandLogo" src={assetUrl("brand/logo.webp")} alt="NARUTO CARD GAME" />
            <h1>{t(locale, "appTitle")}</h1>
            <LanguageSwitch />
          </div>
          <nav>
            <button className={screen === "menu" || screen === "ai" || screen === "host" || screen === "join" ? "navOn" : undefined} onClick={() => setScreen("menu")}>{t(locale, "navMenu")}</button>
            <button className={screen === "deck" ? "navOn" : undefined} onClick={() => setScreen("deck")}>{t(locale, "navDeck")}</button>
            <button className={screen === "cards" ? "navOn" : undefined} onClick={() => setScreen("cards")}>{t(locale, "navCards")}</button>
            <button className={screen === "look" ? "navOn" : undefined} onClick={() => { setLookReturn(screen); setScreen("look"); }}>{t(locale, "navLook")}</button>
            <button className={screen === "rules" ? "navOn" : undefined} onClick={() => setScreen("rules")}>{t(locale, "navRules")}</button>
          </nav>
        </header>
      )}

      {screen === "menu" && (
        <div className="entryStage">
          <div
            className={entryHasImage ? `entryBackdrop${entryBlur <= 0 ? " sharp" : ""}` : "entryBackdrop solid"}
            aria-hidden="true"
            style={{
              ["--entry-image" as string]: entryHasImage ? `url("${entrySrc}")` : "none",
              ["--entry-ratio" as string]: entryRatio,
              ["--entry-blur" as string]: `${entryBlur}px`,
              ["--entry-fill-blur" as string]: `${Math.round(entryBlur * 4.5 * 10) / 10}px`
            }}
          >
            {entryHasImage && (
              <img
                src={entrySrc}
                alt=""
                onLoad={(e) => {
                  const img = e.currentTarget;
                  if (img.naturalWidth && img.naturalHeight) {
                    setEntryRatio(`${img.naturalWidth} / ${img.naturalHeight}`);
                  }
                }}
              />
            )}
          </div>
          <section className="sheet menuGrid">
            <h2>{t(locale, "match")}</h2>
            <label>{t(locale, "myDeck")}
              <select value={myDeck ? deckId(myDeck) : ""} onChange={(e) => setMyDeckId(e.target.value)}>
                {decks.map((deck) => (
                  <option key={deckId(deck)} value={deckId(deck)}>
                    {deckLabel(deck)}（{t(locale, "cardsCount", { n: deck.cards.reduce((s, c) => s + c.count, 0) })}）
                  </option>
                ))}
              </select>
            </label>
            <div className="menuActions">
              <button className="primary" onClick={() => setScreen("ai")}>{t(locale, "vsAi")}</button>
              <button className="primary" onClick={startHost} disabled={!desktop}>{t(locale, "hostRoom")}</button>
              <button className="primary" onClick={() => setScreen("join")} disabled={!desktop}>{t(locale, "joinRoom")}</button>
              <button onClick={() => setScreen("deck")}>{t(locale, "deckEditor")}</button>
            </div>
            {status && <p>{status}</p>}
          </section>
        </div>
      )}

      {screen === "ai" && (
        <section className="sheet">
          <h2>{t(locale, "vsAi")}</h2>
          <label>{t(locale, "myDeck")}
            <select value={myDeck ? deckId(myDeck) : ""} onChange={(e) => setMyDeckId(e.target.value)}>
              {decks.map((deck) => (
                <option key={deckId(deck)} value={deckId(deck)}>{deckLabel(deck)}</option>
              ))}
            </select>
          </label>
          <label>{t(locale, "foeDeck")}
            <select value={foeDeck ? deckId(foeDeck) : ""} onChange={(e) => setFoeDeckId(e.target.value)}>
              {decks.map((deck) => (
                <option key={deckId(deck)} value={deckId(deck)}>{deckLabel(deck)}</option>
              ))}
            </select>
          </label>
          <button className="primary" onClick={startAi}>{t(locale, "startMatch")}</button>
        </section>
      )}

      {screen === "host" && (
        <section className="sheet">
          <h2>{t(locale, "lanRoom")}</h2>
          <p>{t(locale, "localIp", { ip: localIp || t(locale, "reading") })}</p>
          <p>{status || t(locale, "waitingFoe")}</p>
          <button onClick={leaveBattle}>{t(locale, "cancel")}</button>
        </section>
      )}

      {screen === "join" && (
        <section className="sheet">
          <h2>{t(locale, "joinRoom")}</h2>
          <label>{t(locale, "hostIp")}
            <input value={joinIp} onChange={(e) => setJoinIp(e.target.value)} />
          </label>
          <button className="primary" onClick={startJoin}>{t(locale, "connect")}</button>
          <p>{status}</p>
        </section>
      )}

      {screen === "deck" && (
        <DeckBuilder
          library={library}
          onChange={updateLibrary}
          onPlay={(deck) => {
            setMyDeckId(deckId(deck));
            setScreen("ai");
          }}
          onBack={() => setScreen("menu")}
        />
      )}

      {screen === "cards" && (
        <>
          <section className="grid">
            {CARD_LIST.filter((card) => card.type !== "chakra" && card.type !== "summon").map((card) => (
              <ZoomTile
                key={card.id}
                src={assetUrl(card.image)}
                alt={cardName(card, locale)}
                caption={`${card.id} ${cardName(card, locale)}`}
                onZoom={setZoom}
              />
            ))}
          </section>
          <section className="sheet">
            <h2>{t(locale, "promoGallery")}</h2>
            <div className="promoGrid">
              {PROMO_GALLERY.map((n) => (
                <ZoomTile
                  key={n}
                  src={assetUrl(`promo/card${n}.webp`)}
                  alt={t(locale, "promoAlt", { n })}
                  onZoom={setZoom}
                />
              ))}
            </div>
          </section>
        </>
      )}

      {screen === "look" && (
        <section className="sheet lookPanel">
          <button onClick={() => setScreen(lookReturn === "look" ? "menu" : lookReturn)}>{t(locale, "back")}</button>
          <h2>{t(locale, "lookTitle")}</h2>
          <AudioPanel />
          <h3>{t(locale, "entryBg")}</h3>
          <div className="skinGrid">
            {ENTRY_BACKGROUNDS.map((item) => (
              <button
                key={item.id}
                className={skins.entryBg === item.id ? "skinPick entryPick selected" : "skinPick entryPick"}
                onClick={() => updateSkins({ ...skins, entryBg: item.id })}
              >
                {item.src ? <img src={item.src} alt={t(locale, item.titleKey)} /> : <div className="entrySolidSwatch" />}
                <span>{t(locale, item.titleKey)}</span>
              </button>
            ))}
          </div>
          <label className="audioRow">
            <span>{t(locale, "entryBlur")}</span>
            <input
              type="range"
              min={0}
              max={100}
              value={skins.entryBlur}
              onChange={(e) => updateSkins({ ...skins, entryBlur: Number(e.target.value) })}
            />
            <em>{skins.entryBlur}</em>
          </label>
          <label>{t(locale, "uploadEntryBg")}
            <input
              type="file"
              accept="image/*"
              onChange={async (e) => {
                const file = e.target.files?.[0];
                if (!file) return;
                const customEntryBg = await readImageFile(file);
                updateSkins({ ...skins, entryBg: "custom", customEntryBg });
              }}
            />
          </label>
          {skins.customEntryBg && (
            <button className={skins.entryBg === "custom" ? "skinPick entryPick selected" : "skinPick entryPick"} onClick={() => updateSkins({ ...skins, entryBg: "custom" })}>
              <img src={skins.customEntryBg} alt={t(locale, "customEntryBg")} />
              <span>{t(locale, "useCustomEntryBg")}</span>
            </button>
          )}
          <h3>{t(locale, "playmat")}</h3>
          <div className="skinGrid">
            {PLAYMATS.filter((item) => item.id !== "custom").map((item) => (
              <button
                key={item.id}
                className={skins.playmat === item.id ? "skinPick selected" : "skinPick"}
                onClick={() => updateSkins({ ...skins, playmat: item.id })}
              >
                {item.src ? <img src={item.src} alt={t(locale, PLAYMAT_KEYS[item.id] ?? "playmat")} /> : <div className="classicSwatch" />}
                <span>{t(locale, PLAYMAT_KEYS[item.id] ?? "playmat")}</span>
              </button>
            ))}
          </div>
          <label>{t(locale, "uploadPlaymat")}
            <input
              type="file"
              accept="image/*"
              onChange={async (e) => {
                const file = e.target.files?.[0];
                if (!file) return;
                const customPlaymat = await readImageFile(file);
                updateSkins({ ...skins, playmat: "custom" as PlaymatId, customPlaymat });
              }}
            />
          </label>
          {skins.customPlaymat && (
            <button className={skins.playmat === "custom" ? "skinPick selected" : "skinPick"} onClick={() => updateSkins({ ...skins, playmat: "custom" })}>
              <img src={skins.customPlaymat} alt={t(locale, "customPlaymat")} />
              <span>{t(locale, "useCustomPlaymat")}</span>
            </button>
          )}
          <h3>{t(locale, "cardBack")}</h3>
          <div className="skinGrid backs">
            {CARD_BACKS.filter((item) => item.id !== "custom").map((item) => (
              <button
                key={item.id}
                className={skins.cardBack === item.id ? "skinPick selected" : "skinPick"}
                onClick={() => updateSkins({ ...skins, cardBack: item.id })}
              >
                <img src={item.src} alt={t(locale, BACK_KEYS[item.id] ?? "cardBack")} />
                <span>{t(locale, BACK_KEYS[item.id] ?? "cardBack")}</span>
              </button>
            ))}
          </div>
          <label>{t(locale, "uploadBack")}
            <input
              type="file"
              accept="image/*"
              onChange={async (e) => {
                const file = e.target.files?.[0];
                if (!file) return;
                const customCardBack = await readImageFile(file);
                updateSkins({ ...skins, cardBack: "custom" as CardBackId, customCardBack });
              }}
            />
          </label>
          {skins.customCardBack && (
            <button className={skins.cardBack === "custom" ? "skinPick selected" : "skinPick"} onClick={() => updateSkins({ ...skins, cardBack: "custom" })}>
              <img src={skins.customCardBack} alt={t(locale, "customBack")} />
              <span>{t(locale, "useCustomBack")}</span>
            </button>
          )}
        </section>
      )}

      {screen === "rules" && <pre className="sheet rulesSheet">{t(locale, "rulesBody")}</pre>}

      {screen === "battle" && battleView && (
        <>
          <div className="battleBar">
            <button onClick={leaveBattle}>{t(locale, "backToMenu")}</button>
            <button onClick={() => { setLookReturn(screen); setScreen("look"); }}>{t(locale, "navLook")}</button>
            <span>{mode === "ai" ? t(locale, "vsAi") : t(locale, "lanMatch")}</span>
            <LanguageSwitch />
          </div>
          <Battle
            view={battleView.state}
            viewer={battleView.you}
            legal={battleView.legal}
            waitingText={status || (mode === "ai" && battleView.state.turnPlayer === 1 ? t(locale, "aiThinking") : undefined)}
            skins={skins}
            onRespond={respond}
          />
        </>
      )}
      {screen !== "battle" && <CardZoom card={zoom} onClose={() => setZoom(null)} />}
    </div>
  );
}

function ZoomTile({
  src,
  alt,
  caption,
  onZoom
}: {
  src: string;
  alt: string;
  caption?: string;
  onZoom: (card: ZoomCard | null) => void;
}) {
  const press = useLongPress({
    onLongPress: () => onZoom({ src, alt }),
    onRelease: () => onZoom(null)
  });
  return (
    <article className="cardTile" {...press}>
      <img src={src} alt={alt} draggable={false} />
      {caption && <strong>{caption}</strong>}
    </article>
  );
}
