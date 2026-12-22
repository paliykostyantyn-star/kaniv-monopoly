import type { GameEvent, GameState } from '../engine';

const n = (v: unknown) => Number(v);
const money = (v: unknown) => `${n(v)} тис. ₴`;

export function logText(s: GameState, e: GameEvent): string {
  const name = (i: unknown) => s.players[n(i)]?.name ?? '?';
  const sq = (pos: unknown) => s.config.board[n(pos) - 1]?.name ?? '';
  switch (e.type) {
    case 'turn': return `Хід гравця ${name(e.player)}`;
    case 'roll': {
      const d = e.dice as [number, number];
      return `${name(e.player)} кинув ${d[0]} + ${d[1]} = ${d[0] + d[1]}`;
    }
    case 'move': return `${name(e.player)} → «${sq(e.to)}»`;
    case 'receive': return `${name(e.player)} отримав ${money(e.amount)}`;
    case 'pay': return `${name(e.from)} заплатив ${money(e.amount)}${e.to === 'bank' ? '' : ` гравцю ${name(e.to)}`}`;
    case 'rent': return `${name(e.player)} платить оренду ${money(e.amount)} гравцю ${name(e.owner)}`;
    case 'debt': return `${name(e.debtor)} має борг ${money(e.amount)}`;
    case 'buy': return `${name(e.player)} купив «${sq(e.pos)}» за ${money(e.price)}`;
    case 'auction_start': return `Аукціон: «${sq(e.pos)}»`;
    case 'bid': return `${name(e.player)} ставить ${money(e.amount)}`;
    case 'auction_pass': return `${name(e.player)} пасує`;
    case 'auction_won': return `${name(e.player)} виграв «${sq(e.pos)}» за ${money(e.price)}`;
    case 'auction_unsold': return `«${sq(e.pos)}» залишилось непроданим`;
    case 'build': return `${name(e.player)} будує на «${sq(e.pos)}» (${n(e.houses) >= 5 ? 'готель' : `будинків: ${n(e.houses)}`})`;
    case 'sell_building': return `${name(e.player)} продає будівлю на «${sq(e.pos)}»`;
    case 'mortgage': return `${name(e.player)} заставив «${sq(e.pos)}» (+${money(e.amount)})`;
    case 'unmortgage': return `${name(e.player)} викупив «${sq(e.pos)}» (−${money(e.amount)})`;
    case 'jail_in': return e.task ? `${name(e.player)} на бабусиному городі: «${String(e.task)}» (пропуск ходів: ${n(e.need)} або штраф ${n(e.need) * 50})` : `${name(e.player)} у Маминому городі (2 ходи або штраф 100)`;
    case 'skip_turn': return `${name(e.player)} пропускає хід${n(e.left) > 0 ? ` (ще ${n(e.left)})` : ''}`;
    case 'auction_bonus': return `${name(e.player)} отримує ${money(e.amount)} — 25% надбавки за лот`;
    case 'jail_out': return `${name(e.player)} виходить з города (${({ fine: 'штраф', card: 'картка', served: 'відпрацював' } as Record<string, string>)[String(e.how)] ?? ''})`;
    case 'rest': return `${name(e.player)} відпочиває: «${String(e.card)}»`;
    case 'card': return `${name(e.player)}: ${String(e.text)}`;
    case 'trade_offer': return `${name(e.from)} пропонує обмін гравцю ${name(e.to)}`;
    case 'trade_done': return `Обмін між ${name(e.from)} і ${name(e.to)} відбувся`;
    case 'trade_cancelled': return `Обмін скасовано`;
    case 'bankrupt': return `${name(e.player)} збанкрутував`;
    case 'game_over': return `Гру завершено. Переможець: ${name(e.winner)}`;
    default: return '';
  }
}
