import { useCallback, useEffect, useRef, useState } from 'react';
import type { GameEvent, GameState } from '../engine';
import type { Route } from './Tokens';
import { tick } from './haptics';

export const STEP_MS = 260;
const START_PAUSE = 450;   // стояти на місці перед початком руху
const END_PAUSE = 500;     // постояти на місці призначення
const ROUTE_KEEP = 4500;   // скільки маршрут лишається видимим після кінця руху

interface Job { pid: number; from: number; to: number; sum: number | null }

const forward = (from: number, to: number) => (((to - from) % 40) + 40) % 40;
/** Клітинки від from до to вперед по колу. */
const pathOf = (from: number, to: number) => {
  const out = [from];
  for (let p = from, n = forward(from, to); n > 0; n--) { p = p % 40 + 1; out.push(p); }
  return out;
};

/**
 * Показує рух фішок покроково: кожен хід гри (подія `move`) розкладається на кроки по одному полю.
 * `shown` — де фішки малюються зараз, `route` — маршрут останнього ходу, `busy` — триває рух.
 * Поки `blocked` (людина переносить фішку), черга стоїть.
 */
export function useStepper(game: GameState, blocked: boolean) {
  const [shown, setShown] = useState<number[]>(() => game.players.map((p) => p.pos));
  const [route, setRoute] = useState<Route | null>(null);
  const [busy, setBusy] = useState(false);
  const queue = useRef<Job[]>([]);
  const running = useRef(false);
  const timers = useRef<number[]>([]);
  const routeId = useRef(0);
  const blockedRef = useRef(blocked);
  blockedRef.current = blocked;
  const gameRef = useRef(game);
  gameRef.current = game;
  const after = (ms: number, fn: () => void) => { timers.current.push(window.setTimeout(fn, ms)); };

  const pump = useCallback(() => {
    if (running.current) return;
    if (blockedRef.current) return;
    const job = queue.current.shift();
    if (!job) { setBusy(false); return; }
    running.current = true;
    setBusy(true);
    const d = forward(job.from, job.to);
    const walk = job.sum !== null ? d >= 1 && d <= 12 : d >= 1 && d <= 12;
    const cells = walk ? pathOf(job.from, job.to) : [job.from, job.to];
    const id = ++routeId.current;
    setShown((s) => s.map((v, i) => (i === job.pid ? job.from : v)));
    setRoute({ id, pid: job.pid, cells, reached: 0, jump: !walk, sum: job.sum, done: false });
    const finish = () => {
      setRoute((r) => (r && r.id === id ? { ...r, done: true, reached: cells.length } : r));
      after(END_PAUSE, () => { running.current = false; pump(); });
      after(ROUTE_KEEP, () => setRoute((r) => (r && r.id === id ? null : r)));
    };
    if (!walk) {
      after(START_PAUSE, () => { setShown((s) => s.map((v, i) => (i === job.pid ? job.to : v))); finish(); });
      return;
    }
    cells.slice(1).forEach((pos, i) => {
      after(START_PAUSE + i * STEP_MS, () => {
        setShown((s) => s.map((v, k) => (k === job.pid ? pos : v)));
        setRoute((r) => (r && r.id === id ? { ...r, reached: i } : r));
        tick();
      });
    });
    after(START_PAUSE + (cells.length - 1) * STEP_MS, finish);
  }, []);

  /** Додати рухи з нових подій журналу. `skip` — події, які не треба показувати (людина ставить фішку сама). */
  const feed = useCallback((events: GameEvent[], skip?: (e: GameEvent, i: number) => boolean) => {
    let lastRoll: number | null = null;
    events.forEach((e, i) => {
      if (e.type === 'roll') { const dd = e.dice as [number, number]; lastRoll = dd[0] + dd[1]; }
      if (e.type !== 'move') return;
      if (skip?.(e, i)) { lastRoll = null; return; }
      const from = Number(e.from), to = Number(e.to);
      if (from === to) return;
      queue.current.push({ pid: Number(e.player), from, to, sum: lastRoll });
      lastRoll = null;
    });
    if (queue.current.length) { setBusy(true); pump(); }
  }, [pump]);

  /** Людина поставила фішку сама: ставимо її на місце й показуємо маршрут. */
  const place = useCallback((pid: number, from: number, to: number) => {
    setShown((s) => s.map((v, i) => (i === pid ? to : v)));
    const cells = forward(from, to) <= 12 ? pathOf(from, to) : [from, to];
    const id = ++routeId.current;
    setRoute({ id, pid, cells, reached: cells.length, jump: cells.length === 2 && forward(from, to) > 12, sum: null, done: true });
    after(ROUTE_KEEP, () => setRoute((r) => (r && r.id === id ? null : r)));
  }, []);

  // Коли людина закінчила перенесення — черга продовжується
  useEffect(() => { if (!blocked) pump(); }, [blocked, pump]);

  // Якщо стан розійшовся з показаним без подій (перепідключення, банкрутство) — вирівнюємо,
  // але з невеликою затримкою, щоб не випередити події, які ще мають потрапити в чергу
  useEffect(() => {
    const t = window.setTimeout(() => {
      if (running.current || queue.current.length || blockedRef.current) return;
      const target = gameRef.current.players.map((p) => p.pos);
      setShown((s) => (target.length !== s.length || target.some((v, i) => v !== s[i]) ? target : s));
    }, 700);
    return () => clearTimeout(t);
  }, [game.players, busy, blocked]);

  useEffect(() => () => { timers.current.forEach(clearTimeout); }, []);

  return { shown, route, busy: busy || running.current || queue.current.length > 0, feed, place };
}
