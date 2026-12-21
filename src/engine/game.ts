import boardData from '../data/board.json';
import cardsData from '../data/cards.json';
import { randInt, shuffle } from './rng';
import type {
  Auction,
  Action, Card, CardEffect, Config, DeckName, GameEvent, GameState, OwnableSq,
  Player, ReduceResult, Square, StreetSq, TradeSide,
} from './types';

class RuleError extends Error {}
function fail(msg: string): never { throw new RuleError(msg); }

// ───────────────────────── Конфігурація та створення гри ─────────────────────────

export function defaultConfig(overrides: Partial<Config> = {}): Config {
  const b = boardData as unknown as {
    startCash: number; salary: number; jailFine: number;
    mortgageInterestPercent: number; board: Square[];
  };
  const c = cardsData as unknown as { chance: Card[]; chest: Card[] };
  return {
    startCash: b.startCash, salary: b.salary, jailFine: b.jailFine,
    mortgageInterestPercent: b.mortgageInterestPercent, maxJailTurns: 3,
    quickMode: false, board: b.board, cards: { chance: c.chance, chest: c.chest },
    ...overrides,
  };
}

export interface NewGameOptions {
  seed?: number;
  botFlags?: boolean[];
  config?: Partial<Config>;
}

export function createGame(names: string[], opts: NewGameOptions = {}): GameState {
  if (names.length < 2 || names.length > 6) throw new Error('Потрібно від 2 до 6 гравців');
  const config = defaultConfig(opts.config);
  const s: GameState = {
    config,
    players: names.map((name, id): Player => ({
      id, name, isBot: !!opts.botFlags?.[id], cash: config.startCash, pos: 1,
      inJail: false, jailTurns: 0, holdNeed: 0, holdTask: null, jailCards: [], bankrupt: false,
    })),
    current: 0, phase: 'await_roll', dice: null, doublesCount: 0, extraRoll: false,
    pendingBuy: null, pendingMove: null, props: {},
    decks: { chance: [], chest: [] }, debts: [], auction: null, trade: null,
    rng: (opts.seed ?? 1) >>> 0, turn: 1, winner: null, log: [], seq: 0,
  };
  s.decks.chance = shuffle(s, config.cards.chance.map((_, i) => i));
  s.decks.chest = shuffle(s, config.cards.chest.map((_, i) => i));
  if (config.quickMode) {
    const pool = shuffle(s, ownable(s).map((q) => q.pos));
    for (const p of s.players) {
      for (let k = 0; k < 2; k++) {
        s.props[pool.pop() as number] = { owner: p.id, houses: 0, mortgaged: false };
      }
    }
  }
  return s;
}

// ───────────────────────── Допоміжні запити ─────────────────────────

const sq = (s: GameState, pos: number): Square => s.config.board[pos - 1];
export const squareAt = sq;
const isOwnable = (q: Square): q is OwnableSq =>
  q.type === 'street' || q.type === 'transport' || q.type === 'utility';
const ownable = (s: GameState): OwnableSq[] => s.config.board.filter(isOwnable);
const alive = (s: GameState): Player[] => s.players.filter((p) => !p.bankrupt);
export const groupOf = (s: GameState, color: string): StreetSq[] =>
  s.config.board.filter((q): q is StreetSq => q.type === 'street' && q.color === color);

export function ownedBy(s: GameState, pid: number): number[] {
  return Object.keys(s.props).map(Number).filter((pos) => s.props[pos].owner === pid)
    .sort((a, b) => a - b);
}

/** Чи має гравець увесь набір кольору. */
export function ownsFullSet(s: GameState, pid: number, color: string): boolean {
  return groupOf(s, color).every((q) => s.props[q.pos]?.owner === pid);
}

/** Будувати можна лише маючи увесь набір кольору (у будь-якому режимі). */
function canBuildOnSet(s: GameState, pid: number, color: string): boolean {
  return ownsFullSet(s, pid, color);
}

export function netWorth(s: GameState, pid: number): number {
  const p = s.players[pid];
  let total = p.cash;
  for (const pos of ownedBy(s, pid)) {
    const q = sq(s, pos) as OwnableSq;
    const ps = s.props[pos];
    total += ps.mortgaged ? q.mortgage : q.price;
    if (q.type === 'street') total += ps.houses * q.houseCost;
  }
  return total;
}

export function computeRent(s: GameState, pos: number, diceSum: number, factor = 1, utilityMultiplier?: number): number {
  const q = sq(s, pos) as OwnableSq;
  const ps = s.props[pos];
  if (!ps || ps.mortgaged) return 0;
  if (q.type === 'street') {
    if (ps.houses > 0) return q.rent[ps.houses];
    return q.rent[0] * (ownsFullSet(s, ps.owner, q.color) ? 2 : 1);
  }
  if (q.type === 'transport') {
    const n = ownedBy(s, ps.owner).filter((x) => sq(s, x).type === 'transport').length;
    return q.rent[n - 1] * factor;
  }
  const n = ownedBy(s, ps.owner).filter((x) => sq(s, x).type === 'utility').length;
  return (utilityMultiplier ?? q.rentMultipliers[n - 1]) * diceSum;
}

// ───────────────────────── Головна функція ─────────────────────────

export function reduce(prev: GameState, action: Action): ReduceResult {
  const s = structuredClone(prev);
  const events: GameEvent[] = [];
  const ev = (e: GameEvent) => { events.push(e); s.log.push(e); s.seq = (s.seq ?? 0) + 1; if (s.log.length > 300) s.log.shift(); };
  try {
    apply(s, action, ev);
  } catch (e) {
    if (e instanceof RuleError) return { state: prev, error: e.message, events: [] };
    throw e;
  }
  return { state: s, events };
}

type Ev = (e: GameEvent) => void;

function apply(s: GameState, a: Action, ev: Ev): void {
  if (a.type === 'END_BY_TIME') return endByTime(s, ev);
  if (s.phase === 'game_over') fail('Гру завершено');
  const p = s.players[a.player];
  if (!p || p.bankrupt) fail('Невірний гравець');
  if (s.trade && !a.type.startsWith('TRADE_')) fail('Спершу відповідь на обмін');

  switch (a.type) {
    case 'ROLL': return roll(s, p, ev);
    case 'BUY': return buy(s, p, ev);
    case 'DECLINE': return decline(s, p, ev);
    case 'BID': return bid(s, p, a.amount, ev);
    case 'PASS': return passAuction(s, p, ev);
    case 'END_TURN':
      mustBeCurrent(s, p);
      if (s.phase === 'await_roll' && p.inJail) return skipTurn(s, p, ev);
      if (s.phase !== 'post_roll') fail('Хід ще не завершено');
      return nextPlayer(s, ev);
    case 'BUILD': return build(s, p, a.pos, ev);
    case 'SELL_BUILDING': return sellBuilding(s, p, a.pos, ev);
    case 'MORTGAGE': return mortgage(s, p, a.pos, ev);
    case 'UNMORTGAGE': return unmortgage(s, p, a.pos, ev);
    case 'JAIL_PAY': return jailPay(s, p, ev);
    case 'JAIL_CARD': return jailCard(s, p, ev);
    case 'PAY_DEBT': return payDebt(s, p, ev);
    case 'BANKRUPT': return declareBankrupt(s, p, ev);
    case 'TRADE_OFFER': return tradeOffer(s, p, a.to, a.give, a.get, ev);
    case 'TRADE_ACCEPT': return tradeAccept(s, p, ev);
    case 'TRADE_REJECT': case 'TRADE_CANCEL': return tradeEnd(s, p, a.type, ev);
  }
}

const mustBeCurrent = (s: GameState, p: Player) => {
  if (s.current !== p.id) fail('Зараз не ваш хід');
};
const freePhase = (s: GameState) => s.phase === 'await_roll' || s.phase === 'post_roll';

// ───────────────────────── Хід, рух, клітинки ─────────────────────────

function rollDice(s: GameState): [number, number] {
  return [randInt(s, 6) + 1, randInt(s, 6) + 1];
}

function roll(s: GameState, p: Player, ev: Ev): void {
  mustBeCurrent(s, p);
  if (s.phase !== 'await_roll') fail('Зараз не можна кидати кубики');
  if (p.inJail) fail('Ви на городі: пропустіть хід або заплатіть штраф');
  const d = rollDice(s);
  s.dice = d;
  const sum = d[0] + d[1];
  const dbl = d[0] === d[1];
  ev({ type: 'roll', player: p.id, dice: d });

  if (dbl) {
    s.doublesCount++;
    if (s.doublesCount >= 3) {
      s.doublesCount = 0; s.extraRoll = false;
      sendToJail(s, p, ev);
      return proceed(s, ev);
    }
    s.extraRoll = true;
  } else {
    s.doublesCount = 0; s.extraRoll = false;
  }
  moveAndLand(s, p, sum, ev);
  proceed(s, ev);
}

function moveAndLand(s: GameState, p: Player, steps: number, ev: Ev): void {
  const from = p.pos;
  const to = ((from - 1 + steps) % 40) + 1;
  if (to < from) payAndLog(s, p, s.config.salary, 'go', ev);
  p.pos = to;
  ev({ type: 'move', player: p.id, from, to });
  landOn(s, p, ev);
}

function moveForwardTo(s: GameState, p: Player, target: number, ev: Ev): void {
  if (target < p.pos) payAndLog(s, p, s.config.salary, 'go', ev);
  const from = p.pos;
  p.pos = target;
  ev({ type: 'move', player: p.id, from, to: target });
}

function payAndLog(s: GameState, p: Player, amount: number, reason: string, ev: Ev): void {
  p.cash += amount;
  ev({ type: 'receive', player: p.id, amount, reason });
}

function landOn(s: GameState, p: Player, ev: Ev, opts: { rentFactor?: number; utilityTen?: boolean } = {}): void {
  const q = sq(s, p.pos);
  switch (q.type) {
    case 'street': case 'transport': case 'utility': {
      const ps = s.props[p.pos];
      if (!ps) { s.pendingBuy = p.pos; return; }
      if (ps.owner === p.id || ps.mortgaged) return;
      let sum = s.dice ? s.dice[0] + s.dice[1] : 0;
      let mult: number | undefined;
      if (opts.utilityTen && q.type === 'utility') {
        const d = rollDice(s); s.dice = d; sum = d[0] + d[1]; mult = 10;
        ev({ type: 'roll', player: p.id, dice: d, reason: 'utility_card' });
      }
      const rent = computeRent(s, p.pos, sum, opts.rentFactor ?? 1, mult);
      ev({ type: 'rent', player: p.id, owner: ps.owner, pos: p.pos, amount: rent });
      charge(s, p.id, ps.owner, rent, ev);
      return;
    }
    case 'tax':
      charge(s, p.id, 'bank', q.amount ?? 0, ev);
      return;
    case 'chance': return drawCard(s, p, 'chance', ev);
    case 'chest': return drawCard(s, p, 'chest', ev);
    case 'gotojail': return sendToTask(s, p, ev);
    default: return;
  }
}

/** Мамин город: пропустити 2 ходи або заплатити 100 (після одного пропуску — 50). */
function sendToJail(s: GameState, p: Player, ev: Ev, announce = true): void {
  const jail = s.config.board.find((q) => q.type === 'jail')!;
  p.pos = jail.pos; p.inJail = true; p.jailTurns = 0; p.holdNeed = 2; p.holdTask = null;
  s.extraRoll = false; s.pendingBuy = null;
  if (announce) ev({ type: 'jail_in', player: p.id, task: null, need: 2 });
}

/** «До бабусі на город»: завдання змінюється кожні 20 ходів. */
export const TASKS: { name: string; turns: number }[] = [
  { name: 'Кропить жуків', turns: 1 },
  { name: 'Чистити гній', turns: 1 },
  { name: 'Сінокос', turns: 1 },
  { name: 'Рубать дрова', turns: 1 },
  { name: 'Полоть буряки', turns: 1 },
  { name: 'Копать картоплю', turns: 2 },
];
export const TASK_PERIOD = 20;
export const taskFor = (turn: number) => TASKS[Math.floor(Math.max(0, turn - 1) / TASK_PERIOD) % TASKS.length];
/** Скільки ходів лишилось до зміни завдання. */
export const taskChangesIn = (turn: number) => TASK_PERIOD - ((Math.max(0, turn - 1)) % TASK_PERIOD);
/** Штраф за вихід з города зараз: 50 за кожен ще не пропущений хід. */
export const holdFine = (s: GameState, p: Player) => s.config.jailFine * Math.max(1, p.holdNeed - p.jailTurns);

function sendToTask(s: GameState, p: Player, ev: Ev): void {
  const field = s.config.board.find((q) => q.type === 'gotojail')!;
  const task = taskFor(s.turn);
  p.pos = field.pos; p.inJail = true; p.jailTurns = 0; p.holdNeed = task.turns; p.holdTask = task.name;
  s.extraRoll = false; s.pendingBuy = null;
  ev({ type: 'jail_in', player: p.id, task: task.name, need: task.turns });
}

function release(p: Player) { p.inJail = false; p.jailTurns = 0; p.holdNeed = 0; p.holdTask = null; }

function skipTurn(s: GameState, p: Player, ev: Ev): void {
  p.jailTurns++;
  const left = p.holdNeed - p.jailTurns;
  ev({ type: 'skip_turn', player: p.id, left: Math.max(0, left) });
  if (left <= 0) { release(p); ev({ type: 'jail_out', player: p.id, how: 'served' }); }
  nextPlayer(s, ev);
}

/** Що робити далі після будь-якого кроку: довести рух, борг, купівлю або завершити дію. */
function proceed(s: GameState, ev: Ev): void {
  if (s.pendingMove !== null && s.debts.length === 0) {
    const steps = s.pendingMove; s.pendingMove = null;
    moveAndLand(s, s.players[s.current], steps, ev);
  }
  if (s.debts.length > 0) { s.phase = 'debt'; return; }
  if (s.pendingBuy !== null) { s.phase = 'await_buy'; return; }
  settleTurn(s, ev);
}

function settleTurn(s: GameState, ev: Ev): void {
  if (checkWinner(s, ev)) return;
  const cur = s.players[s.current];
  if (cur.bankrupt) return nextPlayer(s, ev);
  if (s.extraRoll && !cur.inJail) { s.extraRoll = false; s.phase = 'await_roll'; return; }
  s.extraRoll = false;
  s.phase = 'post_roll';
}

function nextPlayer(s: GameState, ev: Ev): void {
  if (checkWinner(s, ev)) return;
  let i = s.current;
  do { i = (i + 1) % s.players.length; } while (s.players[i].bankrupt);
  s.current = i; s.doublesCount = 0; s.extraRoll = false;
  s.pendingBuy = null; s.pendingMove = null; s.dice = null;
  s.turn++; s.phase = 'await_roll';
  ev({ type: 'turn', player: i });
}

function checkWinner(s: GameState, ev: Ev): boolean {
  const a = alive(s);
  if (a.length === 1) {
    s.winner = a[0].id; s.phase = 'game_over';
    ev({ type: 'game_over', winner: a[0].id, reason: 'last_standing' });
    return true;
  }
  return false;
}

function endByTime(s: GameState, ev: Ev): void {
  if (s.phase === 'game_over') fail('Гру завершено');
  let best = -1; let bestWorth = -Infinity;
  for (const p of alive(s)) {
    const w = netWorth(s, p.id);
    if (w > bestWorth) { best = p.id; bestWorth = w; }
  }
  s.winner = best; s.phase = 'game_over';
  ev({ type: 'game_over', winner: best, reason: 'timer', worth: bestWorth });
}

// ───────────────────────── Гроші та борги ─────────────────────────

function charge(s: GameState, debtor: number, creditor: number | 'bank', amount: number, ev: Ev): void {
  if (amount <= 0) return;
  const d = s.players[debtor];
  if (d.cash >= amount) {
    d.cash -= amount;
    if (creditor !== 'bank') s.players[creditor].cash += amount;
    ev({ type: 'pay', from: debtor, to: creditor, amount });
  } else {
    s.debts.push({ debtor, creditor, amount });
    ev({ type: 'debt', debtor, creditor, amount });
  }
}

function payDebt(s: GameState, p: Player, ev: Ev): void {
  const d = s.debts[0];
  if (s.phase !== 'debt' || !d || d.debtor !== p.id) fail('У вас немає боргу');
  if (p.cash < d.amount) fail('Недостатньо грошей: закладіть поля або продайте будинки');
  p.cash -= d.amount;
  if (d.creditor !== 'bank') s.players[d.creditor].cash += d.amount;
  ev({ type: 'pay', from: p.id, to: d.creditor, amount: d.amount });
  s.debts.shift();
  proceed(s, ev);
}

function declareBankrupt(s: GameState, p: Player, ev: Ev): void {
  const d = s.debts[0];
  if (s.phase !== 'debt' || !d || d.debtor !== p.id) fail('Банкрутство можливе лише при непосильному боргу');
  const to = d.creditor;
  for (const pos of ownedBy(s, p.id)) {
    if (to === 'bank') delete s.props[pos];
    else { s.props[pos].owner = to; s.props[pos].houses = 0; }
  }
  if (to !== 'bank') {
    s.players[to].cash += p.cash;
    s.players[to].jailCards.push(...p.jailCards);
  } else {
    for (const jc of p.jailCards) s.decks[jc.deck].push(jc.idx);
  }
  p.cash = 0; p.jailCards = []; p.bankrupt = true; p.inJail = false; p.holdNeed = 0; p.holdTask = null;
  s.debts = s.debts.filter((x) => x.debtor !== p.id && x.creditor !== p.id);
  ev({ type: 'bankrupt', player: p.id, creditor: to });
  if (p.id === s.current) { s.pendingBuy = null; s.pendingMove = null; s.extraRoll = false; }
  if (checkWinner(s, ev)) return;
  if (s.debts.length > 0) { s.phase = 'debt'; return; }
  proceed(s, ev);
}

// ───────────────────────── Купівля та аукціон ─────────────────────────

function buy(s: GameState, p: Player, ev: Ev): void {
  mustBeCurrent(s, p);
  if (s.phase !== 'await_buy' || s.pendingBuy === null) fail('Нічого купувати');
  const q = sq(s, s.pendingBuy) as OwnableSq;
  if (p.cash < q.price) fail('Недостатньо грошей');
  p.cash -= q.price;
  s.props[q.pos] = { owner: p.id, houses: 0, mortgaged: false };
  s.pendingBuy = null;
  ev({ type: 'buy', player: p.id, pos: q.pos, price: q.price });
  proceed(s, ev);
}

function decline(s: GameState, p: Player, ev: Ev): void {
  mustBeCurrent(s, p);
  if (s.phase !== 'await_buy' || s.pendingBuy === null) fail('Нічого купувати');
  const order = alive(s).map((x) => x.id);
  const start = order.indexOf(p.id);
  const rotated = [...order.slice(start), ...order.slice(0, start)];
  const lot = sq(s, s.pendingBuy) as OwnableSq;
  s.auction = { pos: s.pendingBuy, order: rotated, active: rotated.slice(), turn: rotated[0], highBid: 0, highBidder: null, start: lot.price, seller: p.id };
  s.pendingBuy = null; s.phase = 'auction';
  ev({ type: 'auction_start', pos: s.auction.pos });
}

function auctionOf(s: GameState, p: Player) {
  const a = s.auction;
  if (s.phase !== 'auction' || !a) fail('Аукціону немає');
  if (a!.turn !== p.id) fail('Зараз не ваша черга на аукціоні');
  return a!;
}

function bid(s: GameState, p: Player, amount: number, ev: Ev): void {
  const a = auctionOf(s, p);
  if (!Number.isInteger(amount)) fail('Ставка має бути цілим числом');
  if (a.highBidder === null ? amount < a.start : amount <= a.highBid) fail(a.highBidder === null ? `Аукціон починається з ${a.start}` : 'Ставка має бути вищою за поточну');
  if (amount > p.cash) fail('Недостатньо грошей');
  a.highBid = amount; a.highBidder = p.id;
  ev({ type: 'bid', player: p.id, amount });
  advanceAuction(s, p.id, ev);
}

function passAuction(s: GameState, p: Player, ev: Ev): void {
  const a = auctionOf(s, p);
  a.active = a.active.filter((x) => x !== p.id);
  ev({ type: 'auction_pass', player: p.id });
  advanceAuction(s, p.id, ev);
}

function advanceAuction(s: GameState, from: number, ev: Ev): void {
  const a = s.auction!;
  const candidates = a.active.filter((x) => x !== a.highBidder);
  if (candidates.length === 0) {
    if (a.highBidder !== null) {
      const w = s.players[a.highBidder];
      w.cash -= a.highBid;
      s.props[a.pos] = { owner: w.id, houses: 0, mortgaged: false };
      ev({ type: 'auction_won', player: w.id, pos: a.pos, price: a.highBid });
      // 25% надбавки понад номінал банк виплачує тому, хто виставив лот
      const bonus = Math.floor(Math.max(0, a.highBid - a.start) * 0.25);
      const seller = s.players[a.seller];
      if (bonus > 0 && seller && !seller.bankrupt) {
        seller.cash += bonus;
        ev({ type: 'auction_bonus', player: seller.id, amount: bonus });
      }
    } else {
      ev({ type: 'auction_unsold', pos: a.pos });
    }
    s.auction = null;
    return proceed(s, ev);
  }
  const n = a.order.length;
  let i = a.order.indexOf(from);
  for (let k = 0; k < n; k++) {
    i = (i + 1) % n;
    if (candidates.includes(a.order[i])) { a.turn = a.order[i]; return; }
  }
}

// ───────────────────────── Будівництво та застава ─────────────────────────

function actorForManage(s: GameState, p: Player, allowDebt: boolean): void {
  if (s.phase === 'debt' && allowDebt) {
    if (s.debts[0]?.debtor !== p.id) fail('Зараз не ваша черга');
    return;
  }
  mustBeCurrent(s, p);
  if (!freePhase(s)) fail('Зараз це неможливо');
}

function ownedProp(s: GameState, p: Player, pos: number) {
  const ps = s.props[pos];
  if (!ps || ps.owner !== p.id) fail('Це поле вам не належить');
  return ps!;
}

function build(s: GameState, p: Player, pos: number, ev: Ev): void {
  actorForManage(s, p, false);
  const ps = ownedProp(s, p, pos);
  const q = sq(s, pos);
  if (q.type !== 'street') fail('Тут не можна будувати');
  const street = q as StreetSq;
  if (!canBuildOnSet(s, p.id, street.color)) fail('Потрібен увесь набір кольору');
  const mine = groupOf(s, street.color).filter((g) => s.props[g.pos]?.owner === p.id);
  if (mine.some((g) => s.props[g.pos].mortgaged)) fail('У наборі є заставлене поле');
  if (ps.houses >= 5) fail('Уже готель');
  const min = Math.min(...mine.map((g) => s.props[g.pos].houses));
  if (ps.houses > min) fail('Будуйте рівномірно');
  if (p.cash < street.houseCost) fail('Недостатньо грошей');
  p.cash -= street.houseCost; ps.houses++;
  ev({ type: 'build', player: p.id, pos, houses: ps.houses });
}

function sellBuilding(s: GameState, p: Player, pos: number, ev: Ev): void {
  actorForManage(s, p, true);
  const ps = ownedProp(s, p, pos);
  const street = sq(s, pos) as StreetSq;
  if (street.type !== 'street' || ps.houses === 0) fail('Немає що продавати');
  const mine = groupOf(s, street.color).filter((g) => s.props[g.pos]?.owner === p.id);
  if (ps.houses < Math.max(...mine.map((g) => s.props[g.pos].houses))) fail('Продавайте рівномірно');
  ps.houses--; p.cash += street.houseCost / 2;
  ev({ type: 'sell_building', player: p.id, pos, houses: ps.houses });
}

function mortgage(s: GameState, p: Player, pos: number, ev: Ev): void {
  actorForManage(s, p, true);
  const ps = ownedProp(s, p, pos);
  const q = sq(s, pos) as OwnableSq;
  if (ps.mortgaged) fail('Уже заставлено');
  if (q.type === 'street' && groupOf(s, q.color).some((g) => (s.props[g.pos]?.houses ?? 0) > 0)) {
    fail('Спершу продайте будинки набору');
  }
  ps.mortgaged = true; p.cash += q.mortgage;
  ev({ type: 'mortgage', player: p.id, pos, amount: q.mortgage });
}

function unmortgage(s: GameState, p: Player, pos: number, ev: Ev): void {
  actorForManage(s, p, false);
  const ps = ownedProp(s, p, pos);
  const q = sq(s, pos) as OwnableSq;
  if (!ps.mortgaged) fail('Поле не заставлене');
  const cost = Math.ceil(q.mortgage * (1 + s.config.mortgageInterestPercent / 100));
  if (p.cash < cost) fail('Недостатньо грошей');
  p.cash -= cost; ps.mortgaged = false;
  ev({ type: 'unmortgage', player: p.id, pos, amount: cost });
}

// ───────────────────────── В'язниця ─────────────────────────

function jailPay(s: GameState, p: Player, ev: Ev): void {
  mustBeCurrent(s, p);
  if (s.phase !== 'await_roll' || !p.inJail) fail('Ви не на городі');
  const fine = holdFine(s, p);
  if (p.cash < fine) fail('Недостатньо грошей');
  p.cash -= fine; release(p);
  ev({ type: 'jail_out', player: p.id, how: 'fine', amount: fine });
}

function jailCard(s: GameState, p: Player, ev: Ev): void {
  mustBeCurrent(s, p);
  if (s.phase !== 'await_roll' || !p.inJail) fail('Ви не на городі');
  const c = p.jailCards.shift();
  if (!c) fail('Немає картки звільнення');
  s.decks[c!.deck].push(c!.idx);
  release(p);
  ev({ type: 'jail_out', player: p.id, how: 'card' });
}

// ───────────────────────── Картки ─────────────────────────

function drawCard(s: GameState, p: Player, deck: DeckName, ev: Ev): void {
  const idx = s.decks[deck].shift()!;
  const card = s.config.cards[deck][idx];
  ev({ type: 'card', player: p.id, deck, id: card.id, text: card.text });
  const e: CardEffect = card.effect;
  if (e.getOutOfJail) { p.jailCards.push({ deck, idx }); return; }
  s.decks[deck].push(idx);

  if (e.cash) {
    if (e.cash > 0) payAndLog(s, p, e.cash, 'card', ev);
    else charge(s, p.id, 'bank', -e.cash, ev);
  }
  if (e.repairs) {
    let cost = 0;
    for (const pos of ownedBy(s, p.id)) {
      const h = s.props[pos].houses;
      if (h === 5) cost += e.repairs[1]; else cost += h * e.repairs[0];
    }
    charge(s, p.id, 'bank', cost, ev);
  }
  if (e.payEach) for (const o of alive(s)) if (o.id !== p.id) charge(s, p.id, o.id, e.payEach, ev);
  if (e.receiveEach) for (const o of alive(s)) if (o.id !== p.id) charge(s, o.id, p.id, e.receiveEach, ev);
  if (e.goToJail) {
    const field = s.config.board.find((q) => q.type === 'gotojail')!;
    if (p.pos !== field.pos) ev({ type: 'move', player: p.id, from: p.pos, to: field.pos });
    return sendToTask(s, p, ev);
  }
  if (e.moveBy) {
    const from = p.pos;
    p.pos = ((p.pos - 1 + e.moveBy + 40) % 40) + 1;
    ev({ type: 'move', player: p.id, from, to: p.pos });
    return landOn(s, p, ev);
  }
  if (e.moveTo) {
    moveForwardTo(s, p, e.moveTo, ev);
    return landOn(s, p, ev);
  }
  if (e.moveToNearest) {
    let t = p.pos;
    do { t = (t % 40) + 1; } while (sq(s, t).type !== e.moveToNearest);
    moveForwardTo(s, p, t, ev);
    return landOn(s, p, ev, { rentFactor: e.rentFactor, utilityTen: e.moveToNearest === 'utility' });
  }
}

// ───────────────────────── Обмін ─────────────────────────

function sideOk(s: GameState, pid: number, side: TradeSide): void {
  const p = s.players[pid];
  if (side.cash < 0 || !Number.isInteger(side.cash) || side.cash > p.cash) fail('Недостатньо грошей для обміну');
  if (side.jailCards < 0 || side.jailCards > p.jailCards.length) fail('Немає стількох карток звільнення');
  for (const pos of side.props) {
    if (s.props[pos]?.owner !== pid) fail('Поле в обміні вам не належить');
    const q = sq(s, pos);
    if (q.type === 'street' && groupOf(s, q.color).some((g) => (s.props[g.pos]?.houses ?? 0) > 0)) {
      fail('Спершу продайте будинки набору');
    }
  }
}

function tradeOffer(s: GameState, p: Player, to: number, give: TradeSide, get: TradeSide, ev: Ev): void {
  mustBeCurrent(s, p);
  if (!freePhase(s)) fail('Зараз обмін неможливий');
  const o = s.players[to];
  if (!o || o.bankrupt || to === p.id) fail('Невірний співрозмовник');
  sideOk(s, p.id, give); sideOk(s, to, get);
  const empty = (x: TradeSide) => !x.cash && !x.props.length && !x.jailCards;
  if (empty(give) && empty(get)) fail('Порожній обмін');
  s.trade = { from: p.id, to, give, get };
  ev({ type: 'trade_offer', from: p.id, to });
}

function tradeAccept(s: GameState, p: Player, ev: Ev): void {
  const t = s.trade;
  if (!t || t.to !== p.id) fail('Вам не пропонували обмін');
  const tr = t!;
  sideOk(s, tr.from, tr.give); sideOk(s, tr.to, tr.get);
  const from = s.players[tr.from]; const to = s.players[tr.to];
  const interest = (pos: number) =>
    s.props[pos].mortgaged ? Math.ceil((sq(s, pos) as OwnableSq).mortgage * s.config.mortgageInterestPercent / 100) : 0;
  const feeTo = tr.give.props.reduce((a, x) => a + interest(x), 0);
  const feeFrom = tr.get.props.reduce((a, x) => a + interest(x), 0);
  if (to.cash + tr.give.cash - tr.get.cash < feeTo) fail('Не вистачає грошей на відсотки за заставлені поля');
  if (from.cash + tr.get.cash - tr.give.cash < feeFrom) fail('Не вистачає грошей на відсотки за заставлені поля');
  from.cash += tr.get.cash - tr.give.cash - feeFrom;
  to.cash += tr.give.cash - tr.get.cash - feeTo;
  for (const pos of tr.give.props) s.props[pos].owner = to.id;
  for (const pos of tr.get.props) s.props[pos].owner = from.id;
  from.jailCards.push(...to.jailCards.splice(0, tr.get.jailCards));
  to.jailCards.push(...from.jailCards.splice(0, tr.give.jailCards));
  s.trade = null;
  ev({ type: 'trade_done', from: from.id, to: to.id });
}

function tradeEnd(s: GameState, p: Player, kind: 'TRADE_REJECT' | 'TRADE_CANCEL', ev: Ev): void {
  const t = s.trade;
  if (!t) fail('Обміну немає');
  if (kind === 'TRADE_REJECT' && t!.to !== p.id) fail('Не ваша пропозиція');
  if (kind === 'TRADE_CANCEL' && t!.from !== p.id) fail('Не ваша пропозиція');
  s.trade = null;
  ev({ type: 'trade_cancelled', by: p.id });
}

// ───────────────────────── Для ботів / інтерфейсу ─────────────────────────

/** Хто зараз повинен діяти. */
/** Мінімально допустима ставка зараз. */
export const minBid = (a: Auction) => (a.highBidder === null ? a.start : a.highBid + 1);

export function actingPlayer(s: GameState): number | null {
  if (s.phase === 'game_over') return null;
  if (s.trade) return s.trade.to;
  if (s.phase === 'debt') return s.debts[0].debtor;
  if (s.phase === 'auction') return s.auction!.turn;
  return s.current;
}
