import { describe, expect, it } from 'vitest';
import { actingPlayer, createGame, holdFine, minBid, ownedBy, reduce } from '../src/engine';
import { nextRandom } from '../src/engine/rng';
import type { Action, GameState } from '../src/engine';

/** Перевірка правил-інваріантів, які мають діяти завжди. */
function checkInvariants(s: GameState): void {
  const bad = (m: string): never => { throw new Error('Інваріант порушено: ' + m); };
  for (const p of s.players) {
    if (p.cash < 0 || !Number.isInteger(p.cash)) bad(`гроші ${p.name}: ${p.cash}`);
    if (p.pos < 1 || p.pos > 40) bad(`позиція ${p.pos}`);
    if (p.inJail && p.pos !== 11 && p.pos !== 31) bad('на городі не на полі 11 чи 31');
    if (p.bankrupt && (ownedBy(s, p.id).length || p.cash)) bad('банкрут із майном');
  }
  for (const [pos, ps] of Object.entries(s.props)) {
    const q = s.config.board[Number(pos) - 1];
    if (!['street', 'transport', 'utility'].includes(q.type)) bad('власність на неналежному полі');
    if (s.players[ps.owner].bankrupt) bad('власник — банкрут');
    if (ps.houses < 0 || ps.houses > 5) bad('кількість будинків');
    if (q.type !== 'street' && ps.houses) bad('будинки на не-ділянці');
    if (ps.mortgaged && ps.houses) bad('будинки на заставленому');
  }
  for (const deck of ['chance', 'chest'] as const) {
    const held = s.players.flatMap((p) => p.jailCards.filter((c) => c.deck === deck).map((c) => c.idx));
    const all = [...s.decks[deck], ...held].sort((a, b) => a - b);
    if (all.length !== s.config.cards[deck].length || all.some((v, i) => v !== i)) bad(`колода ${deck}`);
  }
  if (s.phase === 'game_over' && s.winner === null) bad('немає переможця');
  if (s.phase === 'debt' && !s.debts.length) bad('фаза боргу без боргів');
  if (s.phase === 'await_buy' && s.pendingBuy === null) bad('купівля без поля');
  if (s.phase === 'auction' && !s.auction) bad('аукціон без даних');
  if (s.phase !== 'game_over' && s.players[s.current].bankrupt) bad('хід банкрута');
}

const pick = <T,>(r: { rng: number }, arr: T[]): T => arr[Math.floor(nextRandom(r) * arr.length)];

/** Простий випадковий гравець: пробує безпечні дії, інакше робить обов'язковий крок. */
function chooseAction(s: GameState, r: { rng: number }): Action {
  const who = actingPlayer(s)!;
  const p = s.players[who];
  const mine = ownedBy(s, who);
  const tryList: Action[] = [];

  switch (s.phase) {
    case 'await_buy':
      return p.cash >= (s.config.board[s.pendingBuy! - 1] as { price: number }).price && nextRandom(r) < 0.8
        ? { type: 'BUY', player: who } : { type: 'DECLINE', player: who };
    case 'auction': {
      const a = s.auction!;
      const price = (s.config.board[a.pos - 1] as { price: number }).price;
      const max = Math.min(p.cash, Math.floor(price * 1.6));
      const lo = minBid(a);
      if (max >= lo && nextRandom(r) < 0.6) {
        return { type: 'BID', player: who, amount: lo + Math.floor(nextRandom(r) * Math.max(1, max - lo)) };
      }
      return { type: 'PASS', player: who };
    }
    case 'debt': {
      const d = s.debts[0];
      if (p.cash >= d.amount) return { type: 'PAY_DEBT', player: who };
      for (const pos of mine) {
        const sell: Action = { type: 'SELL_BUILDING', player: who, pos };
        if (s.props[pos].houses > 0 && !reduce(s, sell).error) return sell;
      }
      for (const pos of mine) {
        const mort: Action = { type: 'MORTGAGE', player: who, pos };
        if (!s.props[pos].mortgaged && !reduce(s, mort).error) return mort;
      }
      return { type: 'BANKRUPT', player: who };
    }
    case 'await_roll':
      if (s.trade) break;
      if (p.inJail && p.cash >= holdFine(s, p) && nextRandom(r) < 0.4) return { type: 'JAIL_PAY', player: who };
      if (p.inJail && p.jailCards.length && nextRandom(r) < 0.5) return { type: 'JAIL_CARD', player: who };
      if (mine.length && nextRandom(r) < 0.3) tryList.push(randomManage(s, who, r));
      tryList.push(p.inJail ? { type: 'END_TURN', player: who } : { type: 'ROLL', player: who });
      break;
    case 'post_roll':
      if (s.trade) break;
      for (let i = 0; i < 2 && mine.length; i++) tryList.push(randomManage(s, who, r));
      if (nextRandom(r) < 0.2) tryList.push(randomTrade(s, who, r));
      tryList.push({ type: 'END_TURN', player: who });
      break;
  }
  if (s.trade) {
    return s.trade.to === who
      ? { type: nextRandom(r) < 0.5 ? 'TRADE_ACCEPT' : 'TRADE_REJECT', player: who }
      : { type: 'TRADE_CANCEL', player: who };
  }
  // перша дія зі списку, яка проходить правила (обов'язкова — остання)
  for (const a of tryList.slice(0, -1)) if (!reduce(s, a).error) return a;
  return tryList[tryList.length - 1];
}

function randomManage(s: GameState, who: number, r: { rng: number }): Action {
  const mine = ownedBy(s, who);
  const pos = pick(r, mine);
  const kind = pick(r, ['BUILD', 'BUILD', 'MORTGAGE', 'UNMORTGAGE', 'SELL_BUILDING'] as const);
  return { type: kind, player: who, pos };
}

function randomTrade(s: GameState, who: number, r: { rng: number }): Action {
  const others = s.players.filter((x) => !x.bankrupt && x.id !== who);
  const to = pick(r, others).id;
  const mine = ownedBy(s, who); const theirs = ownedBy(s, to);
  return {
    type: 'TRADE_OFFER', player: who, to,
    give: { cash: Math.floor(nextRandom(r) * 50), props: mine.length && nextRandom(r) < 0.5 ? [pick(r, mine)] : [], jailCards: 0 },
    get: { cash: Math.floor(nextRandom(r) * 50), props: theirs.length && nextRandom(r) < 0.5 ? [pick(r, theirs)] : [], jailCards: 0 },
  };
}

function playGame(seed: number, players: number, quick: boolean, maxSteps = 3000) {
  let s = createGame(Array.from({ length: players }, (_, i) => `P${i}`), { seed, config: { quickMode: quick } });
  const r = { rng: seed * 7919 + 13 };
  let steps = 0;
  while (s.phase !== 'game_over' && steps < maxSteps) {
    const a = chooseAction(s, r);
    const res = reduce(s, a);
    if (res.error) throw new Error(`Випадкова партія ${seed}: ${a.type} відхилено: ${res.error} (фаза ${s.phase})`);
    s = res.state;
    checkInvariants(s);
    steps++;
  }
  return { s, steps };
}

describe('випадкові повні партії', () => {
  it('сотні партій не ламають інваріанти й не зависають', () => {
    let finished = 0; let total = 0;
    for (let seed = 1; seed <= 40; seed++) {
      const players = 2 + (seed % 5);
      const { s } = playGame(seed, players, seed % 3 === 0);
      total++;
      if (s.phase === 'game_over') finished++;
    }
    console.log(`завершено партій: ${finished} із ${total}`);
    // більшість партій мусить дійти до кінця, а решту обмежує ліміт кроків
    expect(finished).toBeGreaterThan(total * 0.5);
  }, 120000);

  it('партія відтворюється за зерном і діями', () => {
    const a = playGame(42, 3, false, 400);
    const b = playGame(42, 3, false, 400);
    expect(JSON.stringify(a.s)).toBe(JSON.stringify(b.s));
  });
});
