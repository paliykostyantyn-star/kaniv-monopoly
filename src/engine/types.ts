// Типи рушія «Канівської монополії». Усі суми — у тис. ₴. Позиції полів 1..40 (як у документі).

export type Color =
  | 'brown' | 'lightblue' | 'pink' | 'orange' | 'red' | 'yellow' | 'green' | 'blue';

export interface StreetSq {
  pos: number; type: 'street'; name: string; color: Color;
  price: number; rent: number[]; houseCost: number; mortgage: number;
}
export interface TransportSq {
  pos: number; type: 'transport'; name: string; price: number; rent: number[]; mortgage: number;
}
export interface UtilitySq {
  pos: number; type: 'utility'; name: string; price: number; rentMultipliers: number[]; mortgage: number;
}
export interface OtherSq {
  pos: number;
  type: 'go' | 'chest' | 'chance' | 'tax' | 'jail' | 'parking' | 'gotojail';
  name: string; amount?: number;
}
export type Square = StreetSq | TransportSq | UtilitySq | OtherSq;
export type OwnableSq = StreetSq | TransportSq | UtilitySq;

export interface CardEffect {
  cash?: number;
  moveTo?: number;
  moveBy?: number;
  moveToNearest?: 'utility' | 'transport';
  rentFactor?: number;
  rentMultiplier?: number;
  getOutOfJail?: boolean;
  goToJail?: boolean;
  repairs?: [number, number];
  payEach?: number;
  receiveEach?: number;
}
export interface Card { id: string; text: string; effect: CardEffect }
export type DeckName = 'chance' | 'chest';

export interface Config {
  startCash: number;
  salary: number;
  jailFine: number;
  mortgageInterestPercent: number;
  maxJailTurns: number;
  /** Швидкий режим: кожен отримує по 2 випадкові поля; будівництво — лише з повним набором. */
  quickMode: boolean;
  board: Square[];
  cards: Record<DeckName, Card[]>;
}

export interface PropState { owner: number; houses: number; mortgaged: boolean }
export interface JailCard { deck: DeckName; idx: number }

export interface Player {
  id: number; name: string; isBot: boolean;
  cash: number; pos: number;
  /** inJail — «на городі»: у Маминому городі або на завданні бабусі. */
  inJail: boolean;
  /** Скільки ходів уже пропущено. */
  jailTurns: number;
  /** Скільки ходів треба пропустити (1 або 2) і назва завдання (null — Мамин город). */
  holdNeed: number; holdTask: string | null;
  jailCards: JailCard[];
  bankrupt: boolean;
}

export interface Debt { debtor: number; creditor: number | 'bank'; amount: number }
export interface Auction {
  pos: number; order: number[]; active: number[]; turn: number;
  highBid: number; highBidder: number | null;
  /** Початкова (номінальна) ціна лота й той, хто виставив його на аукціон. */
  start: number; seller: number;
}
export interface TradeSide { cash: number; props: number[]; jailCards: number }
export interface Trade { from: number; to: number; give: TradeSide; get: TradeSide }

export type Phase =
  | 'await_roll' | 'await_buy' | 'auction' | 'debt' | 'post_roll' | 'game_over';

export interface GameState {
  config: Config;
  players: Player[];
  current: number;
  phase: Phase;
  dice: [number, number] | null;
  doublesCount: number;
  extraRoll: boolean;
  pendingBuy: number | null;
  pendingMove: number | null;
  props: Record<number, PropState>;
  decks: Record<DeckName, number[]>;
  debts: Debt[];
  auction: Auction | null;
  trade: Trade | null;
  rng: number;
  /** Зерно порядку карток динамічних полів («Бабусин город», «Рибалка»); немає в старих збереженнях. */
  fieldSeed?: number;
  turn: number;
  winner: number | null;
  log: GameEvent[];
  /** Скільки подій було всього (журнал обрізається, а лічильник — ні). */
  seq?: number;
}

export type GameEvent = { type: string; [k: string]: unknown };

export type Action =
  | { type: 'ROLL'; player: number }
  | { type: 'BUY'; player: number }
  | { type: 'DECLINE'; player: number }
  | { type: 'BID'; player: number; amount: number }
  | { type: 'PASS'; player: number }
  | { type: 'END_TURN'; player: number }
  | { type: 'BUILD'; player: number; pos: number }
  | { type: 'SELL_BUILDING'; player: number; pos: number }
  | { type: 'MORTGAGE'; player: number; pos: number }
  | { type: 'UNMORTGAGE'; player: number; pos: number }
  | { type: 'JAIL_PAY'; player: number }
  | { type: 'JAIL_CARD'; player: number }
  | { type: 'PAY_DEBT'; player: number }
  | { type: 'BANKRUPT'; player: number }
  | { type: 'TRADE_OFFER'; player: number; to: number; give: TradeSide; get: TradeSide }
  | { type: 'TRADE_ACCEPT'; player: number }
  | { type: 'TRADE_REJECT'; player: number }
  | { type: 'TRADE_CANCEL'; player: number }
  | { type: 'END_BY_TIME' };

export interface ReduceResult { state: GameState; error?: string; events: GameEvent[] }
