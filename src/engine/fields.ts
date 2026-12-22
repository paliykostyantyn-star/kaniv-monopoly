import type { GameState } from './types';

/** Картка динамічного поля: назва, малюнок (id), пояснення. */
export interface FieldCard { id: string; name: string; text: string; turns: number }

/** Поле 31: «Бабусин город» — завдання змінюється кожні 20 ходів у випадковому порядку. */
export const TASKS: FieldCard[] = [
  { id: 'bugs', name: 'Кропить жуків', turns: 1, text: 'Колорадські жуки не чекають. Беріть обприскувач і наводьте лад на грядках.' },
  { id: 'manure', name: 'Чистити гній', turns: 1, text: 'Тачка, вила і трохи терпіння. Робота не з приємних, зате корисна.' },
  { id: 'hay', name: 'Сінокос', turns: 1, text: 'Коса в руки, поки не збирається на дощ. Сіно саме в стіжок не складеться.' },
  { id: 'wood', name: 'Рубать дрова', turns: 1, text: 'Зима близько, а поліна самі не нарубаються. Сокира вже чекає на пеньку.' },
  { id: 'beets', name: 'Полоть буряки', turns: 1, text: 'Бур’ян росте швидше за буряк. Беріть сапку й виходьте на рядки.' },
  { id: 'potato', name: 'Копать картоплю', turns: 2, text: 'Найдовше завдання. Лопата, відро і два ходи на городі.' },
];
export const TASK_PERIOD = 20;

/** Поле 21: «Рибалка» — місце відпочинку, картка змінюється кожні 10 ходів. */
export const REST_CARDS: FieldCard[] = [
  { id: 'fish', name: 'Рибалка', turns: 0, text: 'Забудьте про справи: вудка, поплавок і тиша. Просто відпочиньте.' },
  { id: 'kum', name: 'В гостях у кума', turns: 0, text: 'Кум не відпустить без чарки й закуски. Посидіть, поговоріть про життя.' },
  { id: 'mushrooms', name: 'По гриби', turns: 0, text: 'Ранок, ліс і повний кошик. Прогуляйтеся й відпочиньте.' },
  { id: 'coffee', name: 'В магазин по каву', turns: 0, text: 'Заскочили по пачку кави та лишились на філіжанку. Хвилинка спокою.' },
];
export const REST_PERIOD = 10;

function mulberry(a: number) {
  return () => {
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Порядок карток у колі n: нове перемішування, перша картка ≠ останній з попереднього кола. */
function cycle(len: number, seed: number, n: number): number[] {
  const r = mulberry((seed + n * 7919) | 0);
  const a = Array.from({ length: len }, (_, i) => i);
  for (let i = len - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  if (n > 0) {
    const last = cycle(len, seed, n - 1)[len - 1];
    if (a[0] === last) { const k = 1 + Math.floor(r() * (len - 1)); [a[0], a[k]] = [a[k], a[0]]; }
  }
  return a;
}

type Seeded = Pick<GameState, 'turn'> & { fieldSeed?: number };

function pick(cards: FieldCard[], seed: number, period: number, turn: number) {
  const slot = Math.floor(Math.max(0, turn - 1) / period);
  const n = Math.floor(slot / cards.length);
  return cards[cycle(cards.length, seed, n)[slot % cards.length]];
}
const left = (period: number, turn: number) => period - (Math.max(0, turn - 1) % period);

export const taskFor = (s: Seeded): FieldCard => pick(TASKS, s.fieldSeed ?? 1, TASK_PERIOD, s.turn);
export const taskChangesIn = (s: Seeded): number => left(TASK_PERIOD, s.turn);
export const restFor = (s: Seeded): FieldCard => pick(REST_CARDS, ((s.fieldSeed ?? 1) ^ 0x5bd1e995) | 0, REST_PERIOD, s.turn);
export const restChangesIn = (s: Seeded): number => left(REST_PERIOD, s.turn);
