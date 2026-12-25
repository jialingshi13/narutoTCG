export type PlayerId = 0 | 1;
export type CardType = "leader" | "character" | "ex" | "chakra" | "summon";
export type Phase = "setup" | "mulligan" | "refresh" | "draw" | "main" | "end" | "over";
export type SupportTiming = "ownMain" | "opponentAttack" | "supportActivated" | "quick";

export interface CardDef {
  id: string;
  name: string;
  type: CardType;
  rarity?: string;
  colors?: string[];
  traits?: string[];
  dmg?: number;
  pow?: number;
  hp?: number;
  life?: number;
  supportCost?: number;
  text: string;
  image: string;
}

export interface CardInstance {
  iid: string;
  cardId: string;
  owner: PlayerId;
  rested: boolean;
  faceDown: boolean;
  damage: number;
  summonedOnTurn: number;
  cannotAttackUntilTurn: number;
  powMod: number;
  dmgMod: number;
  powMul: number;
  rushUntilTurn: number;
  effectsNegated: boolean;
  supportImmuneUntilTurn: number;
}

export interface PlayerState {
  id: PlayerId;
  leaderId: string;
  life: number;
  deck: CardInstance[];
  hand: CardInstance[];
  characters: CardInstance[];
  supports: CardInstance[];
  trash: CardInstance[];
  exclusion: CardInstance[];
  chakra: CardInstance[];
  summon: CardInstance;
  leader: CardInstance;
  mulliganDone: boolean;
  cannotFlipChakraUntilTurn: number;
  oncePerTurn: Record<string, number>;
}

export interface AttackState {
  attackerIid: string;
  attackerPlayer: PlayerId;
  target: { kind: "leader" } | { kind: "character"; iid: string };
  cancelled: boolean;
  cutInPlayer: PlayerId;
  consecutivePasses: number;
}

export interface PendingChoice {
  player: PlayerId;
  kind: "mulligan" | "selectCards" | "optional" | "order";
  prompt: string;
  min: number;
  max: number;
  options: { iid: string; label: string }[];
  resume: string;
  payload?: Record<string, unknown>;
}

export interface GameMessage {
  t: number;
  type: string;
  text: string;
  data?: Record<string, unknown>;
}

export interface GameOptions {
  seed?: number;
  firstPlayer?: PlayerId;
  testMode?: boolean;
  decks: [
    { leaderId: string; cards: string[]; chakraId?: string; summonId?: string },
    { leaderId: string; cards: string[]; chakraId?: string; summonId?: string }
  ];
}

export interface GameState {
  options: GameOptions;
  players: [PlayerState, PlayerState];
  firstPlayer: PlayerId;
  turnPlayer: PlayerId;
  turn: number;
  phase: Phase;
  winner: PlayerId | null;
  pending: PendingChoice | null;
  attack: AttackState | null;
  lastSupport: { player: PlayerId; iid: string; negated: boolean } | null;
  messages: GameMessage[];
  nextIid: number;
  rngState: number;
  started: boolean;
}

export type GameResponse =
  | { type: "mulligan"; redraw: boolean }
  | { type: "select"; iids: string[] }
  | { type: "optional"; accept: boolean }
  | { type: "action"; action: PlayerAction };

export type PlayerAction =
  | { type: "summon"; iid: string }
  | { type: "summonEx"; iid: string; tributeIids: string[] }
  | { type: "setSupport"; iid: string }
  | { type: "activateSupport"; iid: string; from: "hand" | "support" }
  | { type: "activateMain"; iid: string }
  | { type: "recover" }
  | { type: "attack"; attackerIid: string; target: { kind: "leader" } | { kind: "character"; iid: string } }
  | { type: "passCutIn" }
  | { type: "endTurn" };

export interface LegalAction {
  action: PlayerAction;
  label: string;
}
