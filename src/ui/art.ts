// Ілюстрації полів: олівцеві скетчі в public/art; користувач може замінити їх своїм фото (скетч з фото).
import { fieldPhotoStore } from './media';
export const fieldArt = (pos: number): string =>
  fieldPhotoStore.get()[String(pos)] ?? `${import.meta.env.BASE_URL}art/${String(pos).padStart(2, '0')}.webp`;

/** Малюнок картки динамічного поля («Бабусин город», «Рибалка»). */
export const cardArt = (id: string): string => `${import.meta.env.BASE_URL}art/card-${id}.webp`;

export const COLORS: Record<string, string> = {
  brown: '#a2845e', lightblue: '#64d2ff', pink: '#ff6482', orange: '#ff9f0a',
  red: '#ff453a', yellow: '#ffd60a', green: '#30d158', blue: '#0a84ff',
};
export const PLAYER_COLORS = ['#ff453a', '#0a84ff', '#30d158', '#ff9f0a', '#bf5af2', '#40c8e0'];
export const BOT_NAMES = ['Тарас', 'Оксана', 'Богдан', 'Соломія', 'Левко'];

/** Позиція 1..40 → клітинка сітки 11×11 (старт унизу праворуч, рух проти годинникової стрілки). */
export function gridCell(p: number): { col: number; row: number } {
  if (p <= 11) return { col: 12 - p, row: 11 };
  if (p <= 21) return { col: 1, row: 11 - (p - 11) };
  if (p <= 31) return { col: 1 + (p - 21), row: 1 };
  return { col: 11, row: 1 + (p - 31) };
}
