import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  CARD_MAP,
  DECK_RULES,
  addCard,
  cardColors,
  countOf,
  isMainDeckCard,
  leaderCards,
  playablePool,
  poolCards,
  removeCard,
  setCount,
  setLeader,
  sharesColor,
  type CardDef,
  type Deck,
  type DeckIssue
} from "@naruto/core";
import { deleteDeck, downloadDeck, libraryStats, readDeckFile, upsertDeck, type DeckLibrary } from "./deckStore";
import { assetUrl } from "./assets";
import { CardZoom, type ZoomCard } from "./CardZoom";
import { builtinDeckName, cardName, cardSearchBlob, cardText, colorLabel, t, useLocale, type Locale } from "./i18n";
import { useLongPress } from "./useLongPress";
const SORTS = [
  { id: "id", labelKey: "sortId" },
  { id: "name", labelKey: "sortName" },
  { id: "pow", labelKey: "pow" },
  { id: "hp", labelKey: "hp" }
] as const;

function typeLabel(type: string, locale: Locale): string {
  if (type === "leader") return t(locale, "typeLeader");
  if (type === "ex") return t(locale, "typeExShort");
  if (type === "chakra") return t(locale, "typeChakra");
  if (type === "summon") return t(locale, "typeSummon");
  return t(locale, "typeCharacter");
}

function issueText(issue: DeckIssue, locale: Locale): string {
  const name = issue.cardId ? cardName(issue.cardId, locale) : "";
  if (issue.code === "no-leader") return t(locale, "issueNoLeader");
  if (issue.code === "unknown-card" && !issue.cardId) return t(locale, "issueUnknown", { id: "" });
  if (issue.code === "unknown-card" && issue.message.includes("未知")) return t(locale, "issueUnknown", { id: issue.cardId ?? "" });
  if (issue.code === "unknown-card") return t(locale, "issueNotMain", { name, id: issue.cardId ?? "" });
  if (issue.code === "bad-leader" && issue.message.includes("顏色")) {
    const leaderName = issue.message.replace(/^領袖 /, "").replace(/ 沒有顏色.*$/, "");
    return t(locale, "issueNoColor", { name: cardNameByRaw(leaderName, locale) });
  }
  if (issue.code === "bad-leader") return t(locale, "issueBadLeader", { name: name || issue.message });
  if (issue.code === "too-many-copies") {
    const m = issue.message.match(/放了 (\d+) 張，上限 (\d+)/);
    return t(locale, "issueCopies", { name, n: m?.[1] ?? "", limit: m?.[2] ?? "" });
  }
  if (issue.code === "off-colour") {
    const card = issue.cardId ? CARD_MAP[issue.cardId] : undefined;
    const colors = (card ? cardColors(card) : []).map((c) => colorLabel(c, locale)).join("／");
    return t(locale, "issueOffColor", { name, id: issue.cardId ?? "", colors, leader: "" });
  }
  if (issue.code === "too-few-cards") {
    const m = issue.message.match(/主牌 (\d+) 張/);
    const n = m?.[1] ?? "";
    return issue.level === "error"
      ? t(locale, "issueFewOfficial", { n, need: DECK_RULES.officialSize })
      : t(locale, "issueFewTest", { n, need: DECK_RULES.minSize });
  }
  if (issue.code === "too-many-cards") {
    const m = issue.message.match(/主牌 (\d+) 張/);
    return t(locale, "issueMany", { n: m?.[1] ?? "", need: DECK_RULES.officialSize });
  }
  return issue.message;
}

function cardNameByRaw(raw: string, locale: Locale): string {
  const hit = Object.values(CARD_MAP).find((card) => card.name === raw);
  return hit ? cardName(hit, locale) : raw;
}

type SortId = (typeof SORTS)[number]["id"];

export function DeckBuilder({
  library,
  onChange,
  onPlay,
  onBack
}: {
  library: DeckLibrary;
  onChange: (updater: (prev: DeckLibrary) => DeckLibrary) => void;
  onPlay: (deck: Deck) => void;
  onBack: () => void;
}) {
  const [editingId, setEditingId] = useState<string>(library.activeId || "");
  const [query, setQuery] = useState("");
  const [typeFilter, setTypeFilter] = useState<"all" | "character" | "ex">("all");
  const [colourFilter, setColourFilter] = useState<string>("all");
  const [onlyPlayable, setOnlyPlayable] = useState(true);
  const [sort, setSort] = useState<SortId>("id");
  const [notice, setNotice] = useState("");
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [zoom, setZoom] = useState<ZoomCard | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);
  const { locale } = useLocale();

  // A pending delete confirmation must not carry over to another deck.
  useEffect(() => {
    setConfirmDelete(false);
  }, [editingId]);

  const editing = useMemo(() => {
    return library.decks.find((deck) => deckIdOf(deck) === editingId) ?? library.decks[0];
  }, [library.decks, editingId]);

  const stats = useMemo(() => (editing ? libraryStats(editing) : null), [editing]);

  const leader = editing ? CARD_MAP[editing.leaderId] : undefined;

  const pool = useMemo(() => {
    if (!editing) return [];
    const base = onlyPlayable ? playablePool(editing.leaderId) : poolCards();
    const q = query.trim().toLowerCase();
    let list = base.filter((card) => {
      if (typeFilter !== "all" && card.type !== typeFilter) return false;
      if (colourFilter !== "all" && !cardColors(card).includes(colourFilter)) return false;
      if (!q) return true;
      return cardSearchBlob(card, locale).includes(q) || cardText(card, locale).toLowerCase().includes(q);
    });
    const cmp: Record<SortId, (a: CardDef, b: CardDef) => number> = {
      id: (a, b) => a.id.localeCompare(b.id),
      name: (a, b) => cardName(a, locale).localeCompare(cardName(b, locale), locale === "en" ? "en" : "zh-Hant"),
      pow: (a, b) => (b.pow ?? 0) - (a.pow ?? 0) || cardName(a, locale).localeCompare(cardName(b, locale)),
      hp: (a, b) => (b.hp ?? 0) - (a.hp ?? 0) || cardName(a, locale).localeCompare(cardName(b, locale))
    };
    list = [...list].sort(cmp[sort]);
    return list;
  }, [editing, query, typeFilter, colourFilter, sort, onlyPlayable, locale]);

  const commit = useCallback(
    (mutate: (deck: Deck) => Deck) => {
      const id = deckIdOf(editing!);
      if (!id) return;
      // Use the functional form so several clicks in one tick all apply: a plain
      // `library` closure would drop every update but the last.
      onChange((prev) => {
        const current = prev.decks.find((d) => deckIdOf(d) === id);
        if (!current) return prev;
        return upsertDeck(prev, id, mutate(current));
      });
    },
    [editing, onChange]
  );

  if (!editing || !stats) {
    return (
      <section className="sheet">
        <button onClick={onBack}>{t(locale, "back")}</button>
        <p>{t(locale, "noDeck")}</p>
      </section>
    );
  }

  const isBuiltin = deckIdOf(editing).startsWith("builtin:");
  const overLimit = stats.total > stats.target && editing.profile === "official";

  function handleAdd(card: CardDef) {
    if (!editing) return;
    if (!isMainDeckCard(card)) return;
    if (card.type !== "ex" && leader && !sharesColor(leader, card)) {
      setNotice(t(locale, "colorMismatch", { name: cardName(card, locale) }));
      return;
    }
    const limit = editing.profile === "official" ? DECK_RULES.officialCopies : DECK_RULES.testCopies;
    if (countOf(editing, card.id) >= limit) {
      setNotice(t(locale, "copyLimit", { name: cardName(card, locale), n: limit }));
      return;
    }
    setNotice("");
    commit((deck) => addCard(deck, card.id));
  }

  function handleRemove(cardId: string) {
    commit((deck) => removeCard(deck, cardId));
  }

  function handleSetCount(cardId: string, value: number) {
    commit((deck) => setCount(deck, cardId, value));
  }

  function handleLeaderChange(leaderId: string) {
    if (!editing) return;
    const newLeader = CARD_MAP[leaderId];
    // Changing the leader can strand off-colour cards, so prune them and say so.
    const stranded = editing.cards.filter((entry) => {
      const card = CARD_MAP[entry.id];
      if (!card || card.type === "ex") return false;
      return !sharesColor(newLeader, card);
    });
    commit((deck) => {
      const moved = setLeader(deck, leaderId);
      if (stranded.length === 0) return moved;
      return { ...moved, cards: moved.cards.filter((entry) => !stranded.some((s) => s.id === entry.id)) };
    });
    setNotice(stranded.length > 0 ? t(locale, "pruned", { n: stranded.length }) : "");
  }

  function handleNew() {
    const firstLeader = leaderCards()[0];
    const id = `d${Date.now().toString(36)}`;
    const deck: Deck = {
      name: t(locale, "newDeck"),
      leaderId: firstLeader.id,
      cards: [],
      profile: "test",
      updatedAt: Date.now()
    };
    onChange((prev) => upsertDeck(prev, id, deck));
    setEditingId(id);
    setNotice(t(locale, "createdDeck"));
  }

  function handleDuplicate() {
    const id = deckIdOf(editing!);
    const copyId = `d${Date.now().toString(36)}`;
    onChange((prev) => {
      const source = prev.decks.find((d) => deckIdOf(d) === id);
      if (!source) return prev;
      return upsertDeck(prev, copyId, { ...source, name: `${source.name} ${t(locale, "copySuffix")}`, updatedAt: Date.now() });
    });
    setEditingId(copyId);
    setNotice(t(locale, "createdCopy"));
  }

  function handleDelete() {
    if (isBuiltin) return;
    const id = deckIdOf(editing!);
    onChange((prev) => deleteDeck(prev, id));
    setEditingId("");
    setNotice(t(locale, "deletedDeck"));
  }

  async function handleImport(file: File) {
    const deck = await readDeckFile(file, editing!.leaderId);
    if (!deck) {
      setNotice(t(locale, "importFail"));
      return;
    }
    const id = `d${Date.now().toString(36)}`;
    onChange((prev) => upsertDeck(prev, id, deck));
    setEditingId(id);
    setNotice(t(locale, "imported", { name: deck.name }));
  }

  const errors = stats.issues.filter((i) => i.level === "error");
  const warnings = stats.issues.filter((i) => i.level === "warning");

  return (
    <section className="deckBuilder">
      <div className="dbBar">
        <button onClick={onBack}>{t(locale, "back")}</button>
        <select
          value={deckIdOf(editing)}
          onChange={(e) => setEditingId(e.target.value)}
          aria-label={t(locale, "pickDeck")}
        >
          {library.decks.map((deck) => (
            <option key={deckIdOf(deck)} value={deckIdOf(deck)}>
              {builtinDeckName(deckIdOf(deck), locale, deck.name)}（{deck.cards.reduce((s, c) => s + c.count, 0)}）
            </option>
          ))}
        </select>
        <input
          className="dbName"
          value={editing.name}
          onChange={(e) => {
            const name = e.target.value;
            commit((deck) => ({ ...deck, name, updatedAt: Date.now() }));
          }}
          aria-label={t(locale, "deckName")}
        />
        <button onClick={handleNew}>{t(locale, "add")}</button>
        <button onClick={handleDuplicate}>{t(locale, "duplicate")}</button>
        <button onClick={() => downloadDeck(editing)}>{t(locale, "exportYdk")}</button>
        <button onClick={() => fileRef.current?.click()}>{t(locale, "importYdk")}</button>
        <input
          ref={fileRef}
          type="file"
          accept=".ydk,.txt,text/plain"
          hidden
          onChange={async (e) => {
            const file = e.target.files?.[0];
            e.target.value = "";
            if (file) await handleImport(file);
          }}
        />
        {!isBuiltin && (
          <button
            className={confirmDelete ? "danger" : undefined}
            onClick={() => {
              if (confirmDelete) {
                handleDelete();
                setConfirmDelete(false);
              } else {
                setConfirmDelete(true);
                setNotice(t(locale, "deleteHint", { name: editing.name }));
              }
            }}
          >
            {confirmDelete ? t(locale, "confirmDelete") : t(locale, "delete")}
          </button>
        )}
        <button className="primary" disabled={errors.length > 0} onClick={() => onPlay(editing)}>
          {t(locale, "playThisDeck")}
        </button>
      </div>

      {notice && <p className="dbNotice">{notice}</p>}

      <div className="dbBody">
        {/* ---------------------------------------------------------- left: pool */}
        <div className="dbPool">
          <div className="dbFilters">
            <input
              placeholder={t(locale, "searchCards")}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            <div className="dbFilterRow">
              <select value={typeFilter} onChange={(e) => setTypeFilter(e.target.value as typeof typeFilter)}>
                <option value="all">{t(locale, "allTypes")}</option>
                <option value="character">{t(locale, "typeCharacter")}</option>
                <option value="ex">EX</option>
              </select>
              <select value={colourFilter} onChange={(e) => setColourFilter(e.target.value)}>
                <option value="all">{t(locale, "allColors")}</option>
                {["風", "火", "雷", "水", "土"].map((c) => (
                  <option key={c} value={c}>{colorLabel(c, locale)}</option>
                ))}
              </select>
              <select value={sort} onChange={(e) => setSort(e.target.value as SortId)}>
                {SORTS.map((s) => (
                  <option key={s.id} value={s.id}>{t(locale, "sortBy", { label: s.labelKey === "pow" || s.labelKey === "hp" ? s.labelKey.toUpperCase() : t(locale, s.labelKey) })}</option>
                ))}
              </select>
              <label className="dbCheck">
                <input type="checkbox" checked={onlyPlayable} onChange={(e) => setOnlyPlayable(e.target.checked)} />
                {t(locale, "onlyPlayable")}
              </label>
            </div>
          </div>

          <div className="dbPoolGrid">
            {pool.map((card) => {
              const count = countOf(editing, card.id);
              const atLimit = count >= stats.limit;
              return (
                <PoolCard
                  key={card.id}
                  card={card}
                  count={count}
                  atLimit={atLimit}
                  onAdd={() => handleAdd(card)}
                  onRemove={() => handleRemove(card.id)}
                  onZoom={setZoom}
                  locale={locale}
                />
              );
            })}
            {pool.length === 0 && <p className="dbEmpty">{t(locale, "noMatch")}</p>}
          </div>
        </div>

        {/* --------------------------------------------------------- right: deck */}
        <div className="dbDeck">
          <div className="dbLeaderRow">
            <label>
              {t(locale, "leader")}
              <select value={editing.leaderId} onChange={(e) => handleLeaderChange(e.target.value)}>
                {leaderCards().map((card) => (
                  <option key={card.id} value={card.id}>
                    {cardName(card, locale)}（{card.id}）{cardColors(card).map((c) => colorLabel(c, locale)).join("／")}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <div className={`dbCount${overLimit ? " over" : ""}`}>
            <strong>{stats.total}</strong>
            <span>/ {stats.target}</span>
            {editing.profile === "test" && <em>{t(locale, "testBuild")}</em>}
          </div>

          <div className="dbDeckList">
            {editing.cards.length === 0 && <p className="dbEmpty">{t(locale, "emptyDeck")}</p>}
            {editing.cards.map((entry) => {
              const card = CARD_MAP[entry.id];
              if (!card) return null;
              const shown = cardName(card, locale);
              return (
                <div key={entry.id} className="dbRow">
                  <ZoomThumb src={assetUrl(card.image)} alt={shown} onZoom={setZoom} />
                  <div className="dbRowText">
                    <span className="dbRowName">{shown}</span>
                    <span className="dbRowMeta">
                      {card.id} · {typeLabel(card.type, locale)}
                      {card.dmg !== undefined && ` · DMG ${card.dmg}`}
                      {card.pow !== undefined && ` · POW ${card.pow}`}
                      {card.hp !== undefined && ` · HP ${card.hp}`}
                    </span>
                  </div>
                  <div className="dbRowCtrl">
                    <button onClick={() => handleRemove(entry.id)} aria-label={t(locale, "decrease")}>−</button>
                    <input
                      value={entry.count}
                      onChange={(e) => handleSetCount(entry.id, Number(e.target.value) || 0)}
                      aria-label={t(locale, "copies", { name: shown })}
                    />
                    <button onClick={() => handleAdd(card)} aria-label={t(locale, "increase")}>+</button>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="dbIssues">
            {errors.map((issue, i) => (
              <p key={`e${i}`} className="dbIssue error">✕ {issueText(issue, locale)}</p>
            ))}
            {warnings.map((issue, i) => (
              <p key={`w${i}`} className="dbIssue warn">! {issueText(issue, locale)}</p>
            ))}
            {errors.length === 0 && warnings.length === 0 && (
              <p className="dbIssue ok">✓ {t(locale, "legalDeck")}</p>
            )}
          </div>

        </div>
      </div>
      <CardZoom card={zoom} onClose={() => setZoom(null)} />
    </section>
  );
}

function PoolCard({
  card,
  count,
  atLimit,
  onAdd,
  onRemove,
  onZoom,
  locale
}: {
  card: CardDef;
  count: number;
  atLimit: boolean;
  onAdd: () => void;
  onRemove: () => void;
  onZoom: (card: ZoomCard | null) => void;
  locale: Locale;
}) {
  const shown = cardName(card, locale);
  const press = useLongPress({
    onLongPress: () => onZoom({ src: assetUrl(card.image), alt: shown }),
    onRelease: () => onZoom(null)
  });
  return (
    <button
      className={`dbPoolCard${count > 0 ? " inDeck" : ""}${atLimit ? " atLimit" : ""}`}
      title={`${shown} ${card.id}${count > 0 ? `（${t(locale, "inDeck", { n: count })}）` : ""}`}
      onContextMenu={(e) => {
        e.preventDefault();
        onRemove();
      }}
      {...press}
      onClick={(e) => {
        press.onClick(e);
        if (e.defaultPrevented) return;
        onAdd();
      }}
    >
      <img src={assetUrl(card.image)} alt={shown} draggable={false} />
      <span className="dbPoolName">{shown}</span>
      <span className="dbPoolMeta">
        {typeLabel(card.type, locale)}
        {card.dmg !== undefined && ` · D${card.dmg}`}
        {card.pow !== undefined && ` P${card.pow}`}
        {card.hp !== undefined && ` H${card.hp}`}
      </span>
      {count > 0 && <span className="dbPoolBadge">{count}</span>}
    </button>
  );
}

function ZoomThumb({
  src,
  alt,
  onZoom
}: {
  src: string;
  alt: string;
  onZoom: (card: ZoomCard | null) => void;
}) {
  const press = useLongPress({
    onLongPress: () => onZoom({ src, alt }),
    onRelease: () => onZoom(null)
  });
  return <img className="dbRowArt" src={src} alt={alt} draggable={false} {...press} />;
}

function deckIdOf(deck: Deck): string {
  return (deck as Deck & { id?: string }).id ?? "";
}
