import { useCallback, useEffect, useRef, useState } from 'react';
import { actingPlayer, createGame, reduce } from '../engine';
import type { Action, GameState } from '../engine';
import { botDecide, timeoutAction } from '../bot/bot';
import boardData from '../data/board.json';
import { BOT_NAMES } from './art';

export interface Settings { names: string[]; quick: boolean; timer: boolean; drag?: boolean }
export interface Session { game: GameState; settings: Settings; endsAt: number | null }

const KEY = 'kaniv:v1';
export const HUMAN = 0;
export const TURN_SECONDS: number = boardData.turnTimerSeconds;
const QUICK_MS = boardData.quickModeMinutes * 60 * 1000;

export const loadSaved = (): Session | null => {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return null;
    const s = JSON.parse(raw) as Session;
    return s.game && s.game.phase !== 'game_over' ? s : null;
  } catch { return null; }
};
const save = (s: Session | null) => {
  try {
    if (!s || s.game.phase === 'game_over') localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, JSON.stringify({ ...s, game: { ...s.game, log: s.game.log.slice(-300) } }));
  } catch { /* сховище недоступне — гра працює й без збереження */ }
};

export function useSession() {
  const [session, setSessionState] = useState<Session | null>(null);
  const ref = useRef<Session | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [paused, setPaused] = useState(false);           // відкрито вікно картки — боти й таймер чекають
  const [now, setNow] = useState(Date.now());
  const [deadline, setDeadline] = useState<number | null>(null);

  const setSession = (s: Session | null) => { ref.current = s; setSessionState(s); save(s); };

  const showToast = useCallback((m: string) => {
    setToast(m);
    window.setTimeout(() => setToast((t) => (t === m ? null : t)), 2200);
  }, []);

  const apply = useCallback((a: Action): boolean => {
    const cur = ref.current;
    if (!cur) return false;
    const r = reduce(cur.game, a);
    if (r.error) { showToast(r.error); return false; }
    setSession({ ...cur, game: r.state });
    return true;
  }, [showToast]);

  const start = useCallback((settings: Settings) => {
    const names = settings.names.map((n, i) => n.trim() || (i === 0 ? 'Гравець' : BOT_NAMES[(i - 1) % BOT_NAMES.length]));
    const game = createGame(names, {
      seed: (Math.random() * 2 ** 31) >>> 0,
      botFlags: names.map((_, i) => i !== HUMAN),
      config: { quickMode: settings.quick },
    });
    setSession({ game, settings, endsAt: settings.quick ? Date.now() + QUICK_MS : null });
    setPaused(false);
  }, []);

  const resume = useCallback((s: Session) => { setSession(s); setPaused(false); }, []);
  const quit = useCallback(() => { setSession(null); setPaused(false); setDeadline(null); }, []);

  const game = session?.game ?? null;
  const who = game ? actingPlayer(game) : null;
  const over = !game || game.phase === 'game_over';
  const key = game ? `${game.turn}|${game.phase}|${who}|${game.trade ? 1 : 0}|${game.auction?.highBid ?? ''}` : '';

  // Хід ботів
  useEffect(() => {
    if (!session || over || paused || who === null || !session.game.players[who].isBot) return;
    const humanAlive = !session.game.players[HUMAN].bankrupt;
    const t = window.setTimeout(() => {
      const cur = ref.current;
      if (!cur) return;
      const w = actingPlayer(cur.game);
      if (w === null || !cur.game.players[w].isBot) return;
      apply(botDecide(cur.game, w, w % 2 ? 'easy' : 'normal'));
    }, humanAlive ? 650 : 100);
    return () => window.clearTimeout(t);
  }, [session, over, paused, who, apply]);

  // Таймер ходу людини
  useEffect(() => {
    const on = !!session && !over && !paused && session.settings.timer && who === HUMAN;
    setDeadline(on ? Date.now() + TURN_SECONDS * 1000 : null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, paused, over]);

  // Годинник
  useEffect(() => {
    if (!session || over) return;
    const id = window.setInterval(() => setNow(Date.now()), 250);
    return () => window.clearInterval(id);
  }, [!!session, over]);

  useEffect(() => {
    const cur = ref.current;
    if (!cur || over) return;
    if (deadline !== null && now >= deadline) {
      setDeadline(null);
      const a = timeoutAction(cur.game);
      if (a) { showToast('Час вийшов — хід зроблено автоматично'); apply(a); }
    } else if (cur.endsAt !== null && now >= cur.endsAt) {
      apply({ type: 'END_BY_TIME' });
    }
  }, [now, deadline, over, apply, showToast]);

  return {
    session, game, who, paused, setPaused, getGame: () => ref.current?.game ?? null, toast, showToast, apply, start, resume, quit, now,
    secondsLeft: deadline !== null ? Math.min(TURN_SECONDS, Math.max(0, Math.ceil((deadline - now) / 1000))) : null,
    quickLeft: session?.endsAt ? Math.max(0, Math.ceil((session.endsAt - now) / 1000)) : null,
  };
}
