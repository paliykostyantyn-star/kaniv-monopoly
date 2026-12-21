import { describe, expect, it } from 'vitest';
import { actingPlayer, createGame, reduce } from '../src/engine';
import { botDecide, timeoutAction } from '../src/bot/bot';
import { POS, edit, give, game, ok, withDice } from './helpers';

function botGame(seed: number, players: number, quick: boolean, maxSteps = 6000) {
  let s = createGame(Array.from({ length: players }, (_, i) => `B${i}`), { seed, config: { quickMode: quick } });
  let steps = 0;
  while (s.phase !== 'game_over' && steps < maxSteps) {
    if (quick && steps === 2500) { s = reduce(s, { type: 'END_BY_TIME' } as never).state; break; }
    const who = actingPlayer(s)!;
    const a = botDecide(s, who, who % 2 ? 'easy' : 'normal');
    const r = reduce(s, a);
    if (r.error) throw new Error(`seed ${seed}: бот ${who} зробив заборонене ${a.type}: ${r.error} (фаза ${s.phase})`);
    s = r.state;
    steps++;
  }
  return { s, steps };
}

describe('боти', () => {
  it('ніколи не роблять заборонених дій і більшість партій завершується', () => {
    let finished = 0; const total = 40;
    for (let seed = 1; seed <= total; seed++) {
      const { s } = botGame(seed, 2 + (seed % 5), seed % 4 === 0);
      if (s.phase === 'game_over') finished++;
    }
    console.log(`бот проти бота: завершено ${finished} із ${total}`);
    expect(finished).toBeGreaterThan(total * 0.9);
  }, 180000);

  it('бот купує поле, яке добиває його набір, навіть без запасу', () => {
    let s = give(game(2), 0, 2);
    s = edit(withDice(s, 1, 2), (d) => { d.players[0].cash = 70; });
    s = ok(s, { type: 'ROLL', player: 0 }); // поле 4 «Вітрячок»
    expect(botDecide(s, 0).type).toBe('BUY');
  });

  it('бот не купує, якщо після покупки не лишається запасу', () => {
    let s = edit(withDice(game(2), 1, 2), (d) => { d.players[0].cash = 100; });
    s = ok(s, { type: 'ROLL', player: 0 });
    expect(botDecide(s, 0).type).toBe('DECLINE');
  });

  it('бот приймає вигідний обмін і відхиляє явно програшний', () => {
    let s = give(game(2), 0, 2); // у людини «Біляші»
    s = give(s, 1, 4);           // у бота «Вітрячок»
    const good = ok(s, {
      type: 'TRADE_OFFER', player: 0, to: 1,
      give: { cash: 300, props: [], jailCards: 0 }, get: { cash: 0, props: [], jailCards: 0 },
    });
    expect(botDecide(good, 1).type).toBe('TRADE_ACCEPT');
    const bad = ok(s, {
      type: 'TRADE_OFFER', player: 0, to: 1,
      give: { cash: 1, props: [], jailCards: 0 }, get: { cash: 0, props: [4], jailCards: 0 },
    });
    expect(botDecide(bad, 1).type).toBe('TRADE_REJECT');
  });

  it('timeoutAction завжди повертає законну дію', () => {
    let s = game(3);
    for (let i = 0; i < 400 && s.phase !== 'game_over'; i++) {
      const a = timeoutAction(s)!;
      const r = reduce(s, a);
      expect(r.error).toBeUndefined();
      s = r.state;
    }
    expect(POS.go).toBe(1);
  });
});
