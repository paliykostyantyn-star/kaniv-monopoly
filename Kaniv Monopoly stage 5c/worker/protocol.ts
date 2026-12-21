// Повідомлення між клієнтом і сервером (спільні типи).
import type { Action, GameEvent, GameState } from '../src/engine/types';

export interface ChatMsg { id: number; uid: string; name: string; text: string; at: number }

export interface MemberView {
  seat: number;
  uid: string;
  name: string;
  isBot: boolean;
  connected: boolean;
  host: boolean;
  me: boolean;
}

export interface RoomView {
  t: 'state';
  code: string;
  mode: 'lobby' | 'playing' | 'over';
  members: MemberView[];
  settings: { quick: boolean; timer: boolean };
  /** Номер мого місця; null — якщо мене ще немає в кімнаті (потрібен вхід). */
  you: number | null;
  isHost: boolean;
  game: GameState | null;
  logTotal: number;
  serverNow: number;
  deadline: number | null;
  endsAt: number | null;
  version: number;
  chatVer: number;
  /** Історія чату (останні ~60). Надсилається лише коли змінилась. */
  chat?: ChatMsg[];
  photoVer: number;
  /** Лише коли змінились. Ключі p0, p1… за номером місця. */
  photos?: Record<string, string>;
}

export type ClientMsg =
  | { t: 'join'; name: string; photo?: string }
  | { t: 'start' }
  | { t: 'action'; action: Action }
  | { t: 'addBot' }
  | { t: 'removeSeat'; seat: number }
  | { t: 'settings'; quick?: boolean; timer?: boolean }
  | { t: 'photo'; photo: string }
  | { t: 'rename'; name: string }
  | { t: 'chat'; text: string }
  | { t: 'leave' }
  | { t: 'ping' };

export type ServerMsg = RoomView | { t: 'error'; message: string } | { t: 'pong' };

export type { GameEvent };
