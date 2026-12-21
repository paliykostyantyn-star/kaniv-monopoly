import { gridCell } from './art';

export const GAP = 2;
export const PAD = 8;
/** Ширина клітинки вздовж краю дошки. */
export const CELL = 150;
/** Глибина клітинки (вглиб до центру). Кутові — квадрати DEPTH×DEPTH. */
export const DEPTH = 150;

/** Розмір колонки/рядка сітки: 1 і 11 — глибокі (кільце), решта — звичайні. */
const track = (i: number) => (i === 1 || i === 11 ? DEPTH : CELL);
export const BOARD = PAD * 2 + DEPTH * 2 + CELL * 9 + GAP * 10;

/** Лівий/верхній край колонки (рядка) i, 1..11. */
const start = (i: number) => {
  let s = PAD;
  for (let k = 1; k < i; k++) s += track(k) + GAP;
  return s;
};

/** Центр поля на дошці в пікселях (масштаб 1). */
export const cellCenter = (pos: number) => {
  const { col, row } = gridCell(pos);
  return { x: start(col) + track(col) / 2, y: start(row) + track(row) / 2 };
};
