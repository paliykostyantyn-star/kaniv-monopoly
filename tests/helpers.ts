import { createGame, reduce } from '../src/engine';
import { randInt } from '../src/engine/rng';
import type { Action, GameState, NewGameOptions } from '../src/engine';

export const POS = {
  go: 1, bilyashi: 2, chest1: 3, vitriachok: 4, tax: 5, riverStation: 6, snizhynka: 7, chance1: 8,
  abazhur: 9, berezhyna: 10, jail: 11, shoTam: 12, kanivEnergo: 13, domovyi: 14, comfort: 15,
  autoStation: 16, kharat: 17, chest2: 18, kniazha: 19, riverwood: 20, parking: 21, maslo: 22,
  chance2: 23, tsukerochka: 24, pyvo: 25, myronivka: 26, magnit: 27, mechanical: 28, pumping: 29,
  beton: 30, gotojail: 31, borysfen: 32, granit: 33, chest3: 34, dynastia: 35, airport: 36,
  chance3: 37, veres: 38, luxury: 39, mhp: 40,
};

export function game(n = 2, opts: NewGameOptions = {}): GameState {
  return createGame(Array.from({ length: n }, (_, i) => `P${i}`), { seed: 7, ...opts });
}

/** Змінює стан напряму (для побудови сценаріїв). */
export function edit(s: GameState, fn: (d: GameState) => void): GameState {
  const c = structuredClone(s);
  fn(c);
  return c;
}

/** Підбирає стан генератора так, щоб наступний кидок дав задані кубики. */
export function withDice(s: GameState, d1: number, d2: number): GameState {
  for (let seed = 1; seed < 500000; seed++) {
    const t = { rng: seed };
    if (randInt(t, 6) + 1 === d1 && randInt(t, 6) + 1 === d2) return edit(s, (x) => { x.rng = seed; });
  }
  throw new Error('кубики не знайдено');
}

export function ok(s: GameState, a: Action): GameState {
  const r = reduce(s, a);
  if (r.error) throw new Error(`Неочікувана помилка правил: ${r.error} (${a.type})`);
  return r.state;
}

export function err(s: GameState, a: Action): string {
  const r = reduce(s, a);
  if (!r.error) throw new Error(`Очікувалась помилка для ${a.type}`);
  return r.error;
}

export function give(s: GameState, pid: number, ...positions: number[]): GameState {
  return edit(s, (d) => { for (const p of positions) d.props[p] = { owner: pid, houses: 0, mortgaged: false }; });
}

/** Ставить карту першою в колоді. */
export function topCard(s: GameState, deck: 'chance' | 'chest', cardId: string): GameState {
  return edit(s, (d) => {
    const idx = d.config.cards[deck].findIndex((c) => c.id === cardId);
    d.decks[deck] = [idx, ...d.decks[deck].filter((i) => i !== idx)];
  });
}
