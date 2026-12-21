import {
  holdFine,
  actingPlayer, groupOf, netWorth, ownedBy, reduce, squareAt,
} from '../engine';
import type { Action, GameState, OwnableSq, TradeSide } from '../engine';

export type BotLevel = 'easy' | 'normal';

const legal = (s: GameState, a: Action) => !reduce(s, a).error;

/** Дешева детермінована «випадковість» без зміни стану гри. */
function noise(s: GameState, pid: number, salt = 0): number {
  let h = (s.turn * 73856093) ^ (pid * 19349663) ^ (salt * 83492791) ^ (s.log.length * 2654435761);
  h = (h ^ (h >>> 13)) >>> 0;
  return (h % 1000) / 1000;
}

const reserve = (level: BotLevel) => (level === 'easy' ? 40 : 100);

/** Скільки поле варте саме цьому гравцеві (тис. ₴). */
export function valueFor(s: GameState, pid: number, pos: number): number {
  const q = squareAt(s, pos) as OwnableSq;
  let v = q.price;
  if (q.type === 'street') {
    const g = groupOf(s, q.color);
    const mine = g.filter((x) => s.props[x.pos]?.owner === pid).length;
    const others = g.filter((x) => s.props[x.pos] && s.props[x.pos].owner !== pid);
    if (mine === g.length - 1 && !s.props[pos]) v *= 1.7;       // добиває мій набір
    else if (mine > 0) v *= 1.2;
    const ownerOfRest = others.length === g.length - 1 ? s.props[others[0].pos].owner : -1;
    if (ownerOfRest >= 0 && ownerOfRest !== pid && others.every((x) => s.props[x.pos].owner === ownerOfRest)) v *= 1.4; // блокую суперника
  } else {
    const same = ownedBy(s, pid).filter((x) => squareAt(s, x).type === q.type).length;
    v *= 1 + 0.2 * same;
  }
  return v;
}

function completesSet(s: GameState, pid: number, pos: number): boolean {
  const q = squareAt(s, pos);
  if (q.type !== 'street') return false;
  return groupOf(s, q.color).every((x) => x.pos === pos || s.props[x.pos]?.owner === pid);
}

export function botDecide(s: GameState, pid: number, level: BotLevel = 'normal'): Action {
  const p = s.players[pid];
  const res = reserve(level);

  // Відповідь на обмін
  if (s.trade && s.trade.to === pid) {
    return { type: evaluateTrade(s, pid, level) ? 'TRADE_ACCEPT' : 'TRADE_REJECT', player: pid };
  }
  if (s.trade && s.trade.from === pid) return { type: 'TRADE_CANCEL', player: pid };

  switch (s.phase) {
    case 'await_buy': {
      const pos = s.pendingBuy!;
      const q = squareAt(s, pos) as OwnableSq;
      if (p.cash < q.price) return { type: 'DECLINE', player: pid };
      if (completesSet(s, pid, pos)) return { type: 'BUY', player: pid };
      const lucky = level === 'easy' && noise(s, pid, 1) < 0.15;
      return p.cash - q.price >= res && !lucky ? { type: 'BUY', player: pid } : { type: 'DECLINE', player: pid };
    }
    case 'auction': {
      const a = s.auction!;
      const q = squareAt(s, a.pos) as OwnableSq;
      const worth = valueFor(s, pid, a.pos) * (level === 'easy' ? 1.0 : 0.95);
      const cap = Math.min(p.cash - (completesSet(s, pid, a.pos) ? 0 : res / 2), Math.floor(worth));
      const step = q.price >= 200 ? 10 : 5;
      const next = a.highBidder === null ? a.start : a.highBid + step;
      return next <= cap ? { type: 'BID', player: pid, amount: next } : { type: 'PASS', player: pid };
    }
    case 'debt':
      return raiseCash(s, pid);
    case 'await_roll': {
      if (p.inJail) {
        if (p.jailCards.length) return { type: 'JAIL_CARD', player: pid };
        const fine = holdFine(s, p);
        const unowned = 28 - Object.keys(s.props).length;
        // Ранні ходи, коли ще є що купувати, дорогі — платимо; інакше просто пропускаємо хід
        if (p.cash >= fine * 4 && unowned > 8) return { type: 'JAIL_PAY', player: pid };
        return { type: 'END_TURN', player: pid };
      }
      return { type: 'ROLL', player: pid };
    }
    case 'post_roll': {
      const m = manage(s, pid, level) ?? propose(s, pid, level);
      return m ?? { type: 'END_TURN', player: pid };
    }
    default:
      return { type: 'END_TURN', player: pid };
  }
}

/** Будівництво та викуп застави, поки лишається запас грошей. */
function manage(s: GameState, pid: number, level: BotLevel): Action | null {
  const p = s.players[pid];
  const res = reserve(level);
  const mortgaged = ownedBy(s, pid).filter((x) => s.props[x].mortgaged);
  for (const pos of mortgaged) {
    const q = squareAt(s, pos) as OwnableSq;
    const cost = Math.ceil(q.mortgage * (1 + s.config.mortgageInterestPercent / 100));
    const a: Action = { type: 'UNMORTGAGE', player: pid, pos };
    if (p.cash - cost >= res + 100 && legal(s, a)) return a;
  }
  const streets = ownedBy(s, pid)
    .map((x) => squareAt(s, x))
    .filter((q) => q.type === 'street')
    .sort((a, b) => (a as { houseCost: number }).houseCost - (b as { houseCost: number }).houseCost);
  for (const q of streets) {
    const cost = (q as { houseCost: number }).houseCost;
    const a: Action = { type: 'BUILD', player: pid, pos: q.pos };
    if (p.cash - cost >= res && legal(s, a)) return a;
  }
  return null;
}

const proposed = new Set<string>();

/** Пропозиція обміну: купити вулицю, яка добиває мій набір. Рідко, щоб не спамити. */
function propose(s: GameState, pid: number, level: BotLevel): Action | null {
  if (s.trade) return null;
  const key = `${s.turn}:${pid}:${s.rng}`;
  if (proposed.has(key)) return null;           // не більше однієї пропозиції за хід
  proposed.add(key);
  if (proposed.size > 5000) proposed.clear();
  const p = s.players[pid];
  for (const q of s.config.board) {
    if (q.type !== 'street') continue;
    const st = s.props[q.pos];
    if (!st || st.owner === pid || st.houses > 0 || s.players[st.owner].bankrupt) continue;
    if (!completesSet(s, pid, q.pos)) continue;
    const offer = Math.ceil(q.price * (level === 'easy' ? 2.0 : 2.4));
    if (p.cash - offer < reserve(level)) continue;
    const a: Action = {
      type: 'TRADE_OFFER', player: pid, to: st.owner,
      give: { cash: offer, props: [], jailCards: 0 }, get: { cash: 0, props: [q.pos], jailCards: 0 },
    };
    if (legal(s, a)) return a;
  }
  return null;
}

/** Збір грошей на борг: спершу продаж будинків, потім застава найменш цінних полів. */
function raiseCash(s: GameState, pid: number): Action {
  const p = s.players[pid];
  const d = s.debts[0];
  if (p.cash >= d.amount) return { type: 'PAY_DEBT', player: pid };
  const mine = ownedBy(s, pid);
  const byHouses = [...mine].sort((a, b) => s.props[b].houses - s.props[a].houses);
  for (const pos of byHouses) {
    const a: Action = { type: 'SELL_BUILDING', player: pid, pos };
    if (s.props[pos].houses > 0 && legal(s, a)) return a;
  }
  const cheapFirst = [...mine].sort((a, b) => valueFor(s, pid, a) - valueFor(s, pid, b));
  for (const pos of cheapFirst) {
    const a: Action = { type: 'MORTGAGE', player: pid, pos };
    if (!s.props[pos].mortgaged && legal(s, a)) return a;
  }
  return { type: 'BANKRUPT', player: pid };
}

function sideValue(s: GameState, receiver: number, side: TradeSide, incoming: boolean): number {
  let v = side.cash + side.jailCards * 50;
  for (const pos of side.props) {
    const q = squareAt(s, pos) as OwnableSq;
    const mort = s.props[pos].mortgaged;
    let base = incoming ? valueFor(s, receiver, pos) : q.price;
    if (!incoming && q.type === 'street') {
      // віддаючи поле, не хочу дарувати комусь повний набір
      const other = s.trade!.from === receiver ? s.trade!.to : s.trade!.from;
      if (completesSet(s, other, pos)) base *= 1.8;
    }
    v += mort ? base * 0.55 : base;
  }
  return v;
}

function evaluateTrade(s: GameState, pid: number, level: BotLevel): boolean {
  const t = s.trade!;
  const gain = sideValue(s, pid, t.give, true);   // що отримує бот (give пропонувача)
  const loss = sideValue(s, pid, t.get, false);   // що віддає бот
  if (gain <= 0) return false;
  return gain >= loss * (level === 'easy' ? 1.0 : 1.15);
}

/** Чия зараз черга, і яку дію вона зробить без участі людини (при закінченні часу). */
export function timeoutAction(s: GameState): Action | null {
  const who = actingPlayer(s);
  if (who === null) return null;
  if (s.trade) return s.trade.to === who ? { type: 'TRADE_REJECT', player: who } : { type: 'TRADE_CANCEL', player: who };
  switch (s.phase) {
    case 'await_roll': return s.players[who].inJail ? { type: 'END_TURN', player: who } : { type: 'ROLL', player: who };
    case 'await_buy': return { type: 'DECLINE', player: who };
    case 'auction': return { type: 'PASS', player: who };
    case 'debt': return raiseCash(s, who);
    case 'post_roll': return { type: 'END_TURN', player: who };
    default: return null;
  }
}

export { netWorth };
