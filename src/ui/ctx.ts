import { createContext, useContext } from 'react';
import type { Action, GameState } from '../engine';

/** Номер мого місця за столом: 0 у грі проти ботів, довільний в онлайн-кімнаті. */
export const MeContext = createContext(0);
export const useMe = () => useContext(MeContext);

/** Звідки брати фото гравців. В онлайні — з сервера (photos), локально — з пам'яті браузера (null). */
export interface PhotosCtx {
  photos: Record<string, string> | null;
  online: boolean;
  setMyPhoto: ((dataUrl: string) => void) | null;
}
export const PhotosContext = createContext<PhotosCtx>({ photos: null, online: false, setMyPhoto: null });

/** Спільний інтерфейс керування грою: його дають і локальна гра, і онлайн-кімната. */
export interface Controller {
  game: GameState | null;
  who: number | null;
  me: number;
  online: boolean;
  drag: boolean;                       // чи просити гравця вручну переносити фішку
  apply: (a: Action) => boolean;
  getGame: () => GameState | null;
  secondsLeft: number | null;
  quickLeft: number | null;
  toast: string | null;
  showToast: (m: string) => void;
  setPaused: (p: boolean) => void;
  quit: () => void;
  chat?: ChatCtl;
  connected?: boolean;                 // лише онлайн: чи є зв'язок із сервером
}

export interface ChatItem { id: number; uid: string; name: string; text: string; at: number }
/** Чат кімнати (лише онлайн). */
export interface ChatCtl {
  messages: ChatItem[];
  unread: number;
  myUid: string | null;
  /** seat за uid — щоб показати аватар автора */
  seatOf: (uid: string) => number | null;
  send: (text: string) => void;
  markRead: () => void;
}
