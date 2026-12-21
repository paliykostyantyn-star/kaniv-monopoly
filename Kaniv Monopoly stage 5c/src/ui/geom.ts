import { gridCell } from './art';
import { GAP, PAD } from './Board';

export const CELL = 110;
export const BOARD = PAD * 2 + CELL * 11 + GAP * 10;

/** Центр поля на дошці в пікселях (масштаб 1). */
export const cellCenter = (pos: number) => {
  const { col, row } = gridCell(pos);
  return { x: PAD + (col - 0.5) * CELL + (col - 1) * GAP, y: PAD + (row - 0.5) * CELL + (row - 1) * GAP };
};
