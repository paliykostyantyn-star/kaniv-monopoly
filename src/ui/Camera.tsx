import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { PointerEvent, ReactNode } from 'react';

interface Cam { s: number; x: number; y: number }
interface Props {
  size: number;                    // розмір поля в пікселях при масштабі 1
  focus: { x: number; y: number }; // точка поля, за якою їде камера (фішка гравця)
  focusKey: string;                // змінюється, коли треба поїхати до focus
  fit?: boolean;                   // режим перенесення фішки
  /** У режимі fit: показати цю ділянку (в координатах поля) якомога більшою; без неї — все поле. */
  frame?: { x: number; y: number; w: number; h: number } | null;
  /** Шар поверх поля в координатах екрана (фішка, яку тягнуть). */
  overlay?: (project: (x: number, y: number) => { x: number; y: number }, animate: boolean) => ReactNode;
  children: ReactNode;
}

const MAX_S = 1.3;
const DEFAULT_S = 0.8;

/** Камера як у картах: перетягування одним пальцем, щипок двома, кнопки −/＋/⌖. */
export default function Camera({ size, focus, focusKey, fit = false, frame = null, overlay, children }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const [view, setView] = useState({ w: 360, h: 500 });
  const [cam, setCam] = useState<Cam | null>(null);
  const [anim, setAnim] = useState(true);
  const ptrs = useRef(new Map<number, { x: number; y: number }>());
  const drag = useRef({ moved: 0, startDist: 0, startS: 1, suppress: false });

  // у режимі «все поле» лишаємо відступ, щоб фішка на куті не обрізалась краєм екрана
  const fitS = (Math.min(view.w, view.h) - (fit ? 76 : 0)) / size;

  const clamp = useCallback((c: Cam): Cam => {
    const s = Math.min(MAX_S, Math.max(fitS, c.s));
    const bs = size * s;
    // дозволяємо відвести край поля до середини екрана, щоб фішку на краю можна було поставити в центр
    const lim = (v: number, vw: number) => {
      const m = vw / 2 - 40;
      return bs <= vw ? (vw - bs) / 2 : Math.min(m, Math.max(vw - bs - m, v));
    };
    return { s, x: lim(c.x, view.w), y: lim(c.y, view.h) };
  }, [fitS, size, view.w, view.h]);

  const centerOn = useCallback((p: { x: number; y: number }, s: number): Cam =>
    clamp({ s, x: view.w / 2 - p.x * s, y: view.h / 2 - p.y * s }), [clamp, view.w, view.h]);

  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setView({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el); setView({ w: el.clientWidth, h: el.clientHeight });
    return () => ro.disconnect();
  }, []);

  // Початкове положення і рух за фішкою
  useEffect(() => {
    if (!view.w || fit) return;
    setAnim(true);
    setCam((c) => centerOn(focus, c ? Math.max(c.s, fitS) : DEFAULT_S));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusKey, view.w, view.h]);

  // Увімкнули/вимкнули режим «все поле»
  useEffect(() => {
    if (!view.w) return;
    setAnim(true);
    setCam((c) => {
      if (!fit) return centerOn(focus, c && c.s > fitS * 1.15 ? c.s : DEFAULT_S);
      if (!frame) return centerOn({ x: size / 2, y: size / 2 }, fitS);
      const m = 28;
      const s = Math.max(fitS, Math.min(1.1, (view.w - 2 * m) / frame.w, (view.h - 2 * m) / frame.h));
      return centerOn({ x: frame.x + frame.w / 2, y: frame.y + frame.h / 2 }, s);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fit, frame?.x, frame?.y, frame?.w, frame?.h, view.w, view.h]);

  const zoomBy = (k: number) => {
    setAnim(true);
    setCam((c) => {
      if (!c) return c;
      const s = Math.min(MAX_S, Math.max(fitS, c.s * k));
      const bx = (view.w / 2 - c.x) / c.s, by = (view.h / 2 - c.y) / c.s;
      return clamp({ s, x: view.w / 2 - bx * s, y: view.h / 2 - by * s });
    });
  };
  const toggleFit = () => {
    setAnim(true);
    setCam((c) => (c && c.s > fitS * 1.15 ? centerOn(focus, fitS) : centerOn(focus, DEFAULT_S)));
  };

  const onDown = (e: PointerEvent) => {
    ptrs.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    drag.current.moved = 0;
    if (ptrs.current.size === 2 && cam) {
      const [a, b] = [...ptrs.current.values()];
      drag.current.startDist = Math.hypot(a.x - b.x, a.y - b.y) || 1;
      drag.current.startS = cam.s;
    }
  };
  const onMove = (e: PointerEvent) => {
    const prev = ptrs.current.get(e.pointerId);
    if (!prev || !cam) return;
    const cur = { x: e.clientX, y: e.clientY };
    const rect = box.current!.getBoundingClientRect();
    if (ptrs.current.size === 1) {
      drag.current.moved += Math.abs(cur.x - prev.x) + Math.abs(cur.y - prev.y);
      if (drag.current.moved > 8) {
        if (anim) setAnim(false);
        try { (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); } catch { /* ok */ }
        setCam(clamp({ ...cam, x: cam.x + cur.x - prev.x, y: cam.y + cur.y - prev.y }));
      }
      ptrs.current.set(e.pointerId, cur);
    } else if (ptrs.current.size === 2) {
      ptrs.current.set(e.pointerId, cur);
      const [a, b] = [...ptrs.current.values()];
      const dist = Math.hypot(a.x - b.x, a.y - b.y) || 1;
      const mx = (a.x + b.x) / 2 - rect.left, my = (a.y + b.y) / 2 - rect.top;
      const pmx = (prev.x + (a === cur ? b.x : a.x)) / 2 - rect.left;
      const pmy = (prev.y + (a === cur ? b.y : a.y)) / 2 - rect.top;
      const s = Math.min(MAX_S, Math.max(fitS, drag.current.startS * dist / drag.current.startDist));
      const bx = (pmx - cam.x) / cam.s, by = (pmy - cam.y) / cam.s;   // точка поля під пальцями
      drag.current.moved = 99;
      if (anim) setAnim(false);
      setCam(clamp({ s, x: mx - bx * s, y: my - by * s }));
    }
  };
  const onUp = (e: PointerEvent) => {
    ptrs.current.delete(e.pointerId);
    if (drag.current.moved > 8) {
      drag.current.suppress = true;
      window.setTimeout(() => { drag.current.suppress = false; }, 60);
    }
    if (ptrs.current.size === 1 && cam) drag.current.startS = cam.s;
  };

  return (
    <div
      className="viewport" ref={box}
      onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp}
      onClickCapture={(e) => { if (drag.current.suppress) { e.stopPropagation(); e.preventDefault(); } }}
      onWheel={(e) => zoomBy(e.deltaY < 0 ? 1.15 : 0.87)}
    >
      <div
        className="layer"
        style={{
          width: size, height: size,
          transform: cam ? `translate(${cam.x}px, ${cam.y}px) scale(${cam.s})` : 'scale(0.3)',
          transition: anim ? 'transform .5s cubic-bezier(.22,.8,.3,1)' : 'none',
        }}
      >
        {children}
      </div>
      {overlay && cam && (
        <div className="overlay-layer">
          {overlay((x, y) => ({ x: cam.x + x * cam.s, y: cam.y + y * cam.s }), anim)}
        </div>
      )}
      {!fit && <div className="zoom">
        <button onClick={() => zoomBy(1.3)} aria-label="Збільшити">＋</button>
        <button onClick={() => zoomBy(1 / 1.3)} aria-label="Зменшити">−</button>
        <button onClick={toggleFit} aria-label="Все поле / до фішки" className="fitbtn">⌖</button>
      </div>}
    </div>
  );
}
