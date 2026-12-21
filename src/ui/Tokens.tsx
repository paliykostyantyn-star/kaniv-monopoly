import { Pawn } from './bits';
import { PLAYER_COLORS } from './art';
import { CELL, BOARD, cellCenter } from './geom';
import type { GameState } from '../engine';

export interface Route { id: number; pid: number; cells: number[]; reached: number; jump: boolean; sum: number | null; done: boolean }

const BASE = CELL * 0.58;      // розмір звичайної фішки на дошці
const ACTIVE = 1.36;            // у скільки разів збільшується фішка того, хто ходить

/**
 * Шар фішок над дошкою. Фішки лежать поза клітинками, тому вільно пересуваються,
 * а активна (чий хід) збільшена, підсвічена й завжди зверху.
 */
export function TokenLayer({ game, shown, hideId }: { game: GameState; shown: number[]; hideId: number | null }) {
  const alive = game.players.filter((p) => !p.bankrupt && p.id !== hideId);
  // Скільки фішок стоїть на одному полі — щоб розвести їх убік
  const byPos = new Map<number, number[]>();
  for (const p of alive) {
    const pos = shown[p.id] ?? p.pos;
    byPos.set(pos, [...(byPos.get(pos) ?? []), p.id]);
  }
  return (
    <div className="tokenlayer" style={{ width: BOARD, height: BOARD }}>
      {alive.map((p) => {
        const pos = shown[p.id] ?? p.pos;
        const mates = byPos.get(pos)!;
        const active = p.id === game.current && game.phase !== 'game_over';
        const others = mates.filter((id) => id !== game.current);
        const k = active ? -1 : others.indexOf(p.id);
        const n = others.length;
        // неактивні стоять по колу навколо центру; активна — посередині й велика
        const ang = (k / Math.max(1, n)) * Math.PI * 2 - Math.PI / 2;
        const spread = mates.length > 1 ? CELL * 0.3 : 0;
        const c = cellCenter(pos);
        const x = c.x + (active ? 0 : Math.cos(ang) * spread) - BASE / 2;
        const y = c.y + (active ? -CELL * 0.1 : Math.sin(ang) * spread * 0.8) - BASE / 2;
        const color = PLAYER_COLORS[p.id % PLAYER_COLORS.length];
        return (
          <div key={p.id} className={`tok${active ? ' active' : ''}`}
            style={{ width: BASE, height: BASE, transform: `translate(${x}px, ${y}px) scale(${active ? ACTIVE : 1})`, zIndex: active ? 10 : 5, ['--pc' as string]: color }}>
            <span className="halo" />
            <span className="bob"><Pawn idx={p.id} name={p.name} size={BASE} /></span>
          </div>
        );
      })}
    </div>
  );
}

/** Маршрут ходу: тонка лінія в кольорі гравця, крапки-кроки, початок і кінець та підпис. */
export function RouteLayer({ route, names }: { route: Route | null; names: string[] }) {
  if (!route || route.cells.length < 2) return null;
  const color = PLAYER_COLORS[route.pid % PLAYER_COLORS.length];
  const pts = route.cells.map(cellCenter);
  const last = pts[pts.length - 1], first = pts[0];
  const steps = route.cells.length - 1;
  const word = steps === 1 ? 'крок' : steps < 5 ? 'кроки' : 'кроків';
  const label = route.jump ? `${names[route.pid]} · переміщення` : `${names[route.pid]} · ${steps} ${word}`;
  const w = 24 + label.length * 11.5;
  const line = pts.map((q) => `${q.x},${q.y}`).join(' ');
  return (
    <svg className={`route${route.done ? ' done' : ''}`} width={BOARD} height={BOARD} viewBox={`0 0 ${BOARD} ${BOARD}`}>
      <polyline points={line} fill="none" stroke="#fff" strokeWidth={13} strokeLinecap="round" strokeLinejoin="round" opacity={0.9} />
      <polyline points={line} fill="none" stroke={color} strokeWidth={6} strokeLinecap="round" strokeLinejoin="round" strokeDasharray={route.jump ? '1 14' : undefined} />
      {!route.jump && pts.slice(1, -1).map((q, i) => (
        <circle key={i} cx={q.x} cy={q.y} r={i < route.reached ? 8 : 5} fill={i < route.reached ? color : '#fff'} stroke="#fff" strokeWidth={i < route.reached ? 3 : 0} />
      ))}
      <circle cx={first.x} cy={first.y} r={13} fill="#fff" stroke={color} strokeWidth={5} />
      <circle className="endpulse" cx={last.x} cy={last.y} r={17} fill={color} />
      <circle cx={last.x} cy={last.y} r={14} fill={color} stroke="#fff" strokeWidth={4} />
      <g transform={`translate(${last.x - w / 2}, ${last.y + 58})`}>
        <rect className="lbl-bg" width={w} height={40} rx={20} />
        <text className="lbl-t" x={w / 2} y={27} textAnchor="middle">{label}</text>
      </g>
    </svg>
  );
}
