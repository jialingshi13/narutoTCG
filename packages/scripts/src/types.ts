export type PlayerId = 0 | 1;
export type SupportTiming = "ownMain" | "opponentAttack" | "supportActivated" | "quick";

export interface ScriptCard {
  iid: string;
  cardId: string;
  owner: PlayerId;
  name: string;
  type: string;
  traits: string[];
  rested: boolean;
}

export interface ScriptApi {
  turn: number;
  turnPlayer: PlayerId;
  controller: PlayerId;
  source: ScriptCard;
  log: (text: string) => void;
  getPow: (iid: string) => number;
  getDmg: (iid: string) => number;
  listCharacters: (player?: PlayerId) => ScriptCard[];
  listHand: (player: PlayerId) => ScriptCard[];
  listTrash: (player: PlayerId) => ScriptCard[];
  find: (iid: string) => ScriptCard | null;
  hasNameInPlay: (player: PlayerId, name: string) => boolean;
  draw: (player: PlayerId, n: number) => void;
  payChakra: (player: PlayerId, n: number) => boolean;
  readyChakra: (player: PlayerId) => number;
  flipAllChakraUp: (player: PlayerId) => void;
  addLife: (player: PlayerId, n: number) => void;
  damageLife: (player: PlayerId, n: number) => void;
  rest: (iid: string) => void;
  readySummon: (player: PlayerId) => void;
  summonCount: (player: PlayerId) => number;
  modifyPow: (iid: string, n: number) => void;
  modifyDmg: (iid: string, n: number) => void;
  multiplyPow: (iid: string, n: number) => void;
  grantRush: (iid: string) => void;
  ko: (iid: string) => void;
  bounce: (iid: string) => void;
  moveHandToDeckTop: (player: PlayerId, iid: string) => void;
  excludeFromHand: (player: PlayerId, iid: string) => void;
  revealTop: (player: PlayerId) => ScriptCard | null;
  summonFromHandOrSupport: (iid: string) => boolean;
  summonFromTrash: (iid: string) => boolean;
  summonRevealed: (player: PlayerId) => boolean;
  putTopToTrash: (player: PlayerId) => void;
  cancelAttack: () => void;
  negateLastSupport: () => void;
  lockChakraFlip: (player: PlayerId, untilTurn: number) => void;
  lockAttack: (iid: string, untilTurn: number) => void;
  grantSupportImmune: (iid: string) => void;
  choose: (player: PlayerId, prompt: string, options: ScriptCard[], min: number, max: number) => Promise<ScriptCard[]>;
  optional: (player: PlayerId, prompt: string) => Promise<boolean>;
}

export interface CardScript {
  id: string;
  rush?: boolean;
  activateMain?: (api: ScriptApi) => Promise<void> | void;
  recovery?: boolean;
  onSummon?: (api: ScriptApi) => Promise<void> | void;
  whenAttacking?: (api: ScriptApi) => Promise<void> | void;
  continuousRush?: (api: ScriptApi) => boolean;
  support?: {
    cost: number;
    timing: SupportTiming;
    summonSelf?: boolean;
    canActivate?: (api: ScriptApi) => boolean;
    operation: (api: ScriptApi) => Promise<void> | void;
  };
  exTribute?: (api: ScriptApi, field: ScriptCard[]) => ScriptCard[][] | null;
}
