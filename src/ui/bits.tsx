import { useContext, useEffect, useRef } from 'react';
import { PLAYER_COLORS } from './art';
import { avatarStore, useStore } from './media';
import { PhotosContext } from './ctx';
import { rollBuzz } from './haptics';

/** Аватар гравця: фото, а якщо його немає — кольоровий кружок з першою літерою імені. */
export function Avatar({ idx, name, size = 36, ring = true }: { idx: number; name: string; size?: number; ring?: boolean }) {
  const local = useStore(avatarStore);
  const ctx = useContext(PhotosContext);
  const photo = (ctx.photos ?? local)[`p${idx}`];
  const color = PLAYER_COLORS[idx % PLAYER_COLORS.length];
  return (
    <span
      className="avatar"
      style={{
        width: size, height: size, fontSize: size * 0.46,
        background: photo ? `center/cover url(${photo})` : color,
        boxShadow: ring ? `0 0 0 ${Math.max(2, size * 0.07)}px ${color}` : undefined,
      }}
      aria-label={name}
    >
      {photo ? '' : (name.trim()[0] ?? '?').toUpperCase()}
    </span>
  );
}

const PIPS: Record<number, number[]> = {
  1: [4], 2: [0, 8], 3: [0, 4, 8], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8],
};
export function Die({ n }: { n: number }) {
  return (
    <span className="die" aria-label={String(n)}>
      {Array.from({ length: 9 }, (_, i) => <i key={i} className={PIPS[n]?.includes(i) ? 'on' : ''} />)}
    </span>
  );
}

/** Об'ємна фішка: фото на «монеті» з блиском, краєм і тінню на полі. */
export function Pawn({ idx, name, size }: { idx: number; name: string; size: number }) {
  return (
    <span className="pawn" style={{ width: size, height: size, ['--pc' as string]: PLAYER_COLORS[idx % PLAYER_COLORS.length] }}>
      <Avatar idx={idx} name={name} size={size} />
    </span>
  );
}

// ───────── Великі 3D-кубики ─────────
/** Куди повернути куб, щоб до глядача була гранню n (протилежні грані дають 7). */
const FACE: Record<number, string> = {
  1: 'rotateY(0deg)', 6: 'rotateY(180deg)', 2: 'rotateY(-90deg)', 5: 'rotateY(90deg)', 3: 'rotateX(-90deg)', 4: 'rotateX(90deg)',
};
const TILT = 'rotateX(-22deg) rotateY(28deg)';
const finalOf = (n: number) => `${TILT} ${FACE[n] ?? FACE[1]}`;

function Cube({ n, rollId, size, order }: { n: number; rollId: number; size: number; order: number }) {
  const ref = useRef<HTMLSpanElement>(null);
  const last = useRef<number>(rollId);
  const final = finalOf(n);
  // Новий кидок: куб підкидається й обертається, потім лягає потрібною гранню
  useEffect(() => {
    const el = ref.current;
    if (!el || last.current === rollId) return;
    last.current = rollId;
    const a = 540 + order * 180, b = 720 - order * 90;
    el.animate([
      { transform: `translateY(0) rotateX(${a}deg) rotateY(${-b}deg) rotateZ(90deg) ${final}`, offset: 0 },
      { transform: `translateY(-${size * 0.9}px) rotateX(${a / 2}deg) rotateY(${-b / 2}deg) rotateZ(40deg) ${final}`, offset: 0.4 },
      { transform: `translateY(0) rotateX(20deg) rotateY(-10deg) rotateZ(0deg) ${final}`, offset: 0.72 },
      { transform: `translateY(-${size * 0.18}px) ${final}`, offset: 0.86 },
      { transform: `translateY(0) ${final}`, offset: 1 },
    ], { duration: 1000 + order * 120, easing: 'cubic-bezier(.3,.6,.4,1)' });
  }, [rollId, final, size, order]);
  const half = size / 2;
  return (
    <span className="cube-wrap" style={{ width: size, height: size, perspective: size * 4 }}>
      <span className="cube-shadow" style={{ width: size * 0.9 }} />
      <span className="cube" ref={ref} style={{ width: size, height: size, transform: final }}>
        {[1, 2, 3, 4, 5, 6].map((f) => (
          <span key={f} className="cface" style={{ transform: `${FACE[f]} translateZ(${half}px)` }}>
            {Array.from({ length: 9 }, (_, i) => <i key={i} className={PIPS[f].includes(i) ? 'on' : ''} />)}
          </span>
        ))}
      </span>
    </span>
  );
}

/**
 * Лоток із двома великими кубиками. Якщо зараз ваша черга кидати — торкніться кубиків
 * (або проведіть по них пальцем), і вони покотяться.
 */
export function DiceTray({ dice, rollId, rollable, onRoll }: {
  dice: [number, number] | null; rollId: number; rollable: boolean; onRoll: () => void;
}) {
  const start = useRef<{ x: number; y: number } | null>(null);
  const vals: [number, number] = dice ?? [5, 3];
  const trigger = () => { if (rollable) { rollBuzz(); onRoll(); } };
  return (
    <div
      className={`dicetray${rollable ? ' rollable' : ''}`}
      role={rollable ? 'button' : undefined}
      aria-label={rollable ? 'Кинути кубики' : 'Кубики'}
      onPointerDown={(e) => { start.current = { x: e.clientX, y: e.clientY }; }}
      onPointerUp={(e) => {
        const s = start.current; start.current = null;
        if (!s) return;
        // тап або короткий свайп по кубиках
        if (Math.hypot(e.clientX - s.x, e.clientY - s.y) < 120) trigger();
      }}
    >
      <Cube n={vals[0]} rollId={rollId} size={64} order={0} />
      <Cube n={vals[1]} rollId={rollId} size={64} order={1} />
      {rollable && <span className="dicehint">Торкніться кубиків</span>}
    </div>
  );
}
