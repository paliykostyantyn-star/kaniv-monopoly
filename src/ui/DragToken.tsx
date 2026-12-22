import { useRef, useState } from 'react';
import type { PointerEvent } from 'react';
import { Pawn } from './bits';
import { grab, tick } from './haptics';

const SIZE = 84;   // розмір фішки під пальцем, не залежить від масштабу поля
const LIFT = 70;   // фішка тримається над пальцем, щоб її було видно

/** Поле під точкою (центр фішки). */
const fieldAt = (x: number, y: number): number | null => {
  for (const el of document.elementsFromPoint(x, y)) {
    const c = (el as HTMLElement).closest?.('[data-pos]') as HTMLElement | null;
    if (c) return Number(c.dataset.pos);
  }
  // «Магніт»: промахнулись (щілина, центр дошки, край) — беремо найближче поле, якщо воно зовсім поруч
  let best: number | null = null, bd = Infinity, bw = 0;
  document.querySelectorAll<HTMLElement>('.board [data-pos]').forEach((el) => {
    const r = el.getBoundingClientRect();
    const dx = Math.max(r.left - x, 0, x - r.right), dy = Math.max(r.top - y, 0, y - r.bottom);
    const d = Math.hypot(dx, dy);
    if (d < bd) { bd = d; best = Number(el.dataset.pos); bw = r.width; }
  });
  return best !== null && bd <= bw * 0.6 ? best : null;
};

interface Props {
  x: number; y: number;          // де фішка стоїть у вікні камери
  idx: number; name: string;
  animate: boolean;
  label?: string | null;         // назва поля під фішкою
  onHover: (pos: number | null) => void;
  onDrop: (pos: number | null) => void;
}

export default function DragToken({ x, y, idx, name, animate, label, onHover, onDrop }: Props) {
  const [drag, setDrag] = useState<{ x: number; y: number } | null>(null);
  const lastPos = useRef<number | null>(null);
  const hoverAt = (x: number, y: number) => {
    const p = fieldAt(x, y);
    if (p !== lastPos.current) { lastPos.current = p; if (p !== null) tick(); }
    onHover(p);
  };

  const down = (e: PointerEvent<HTMLDivElement>) => {
    e.stopPropagation(); e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    setDrag({ x: e.clientX, y: e.clientY });
    grab(); lastPos.current = null;
    hoverAt(e.clientX, e.clientY - LIFT);
  };
  const move = (e: PointerEvent<HTMLDivElement>) => {
    if (!drag) return;
    setDrag({ x: e.clientX, y: e.clientY });
    hoverAt(e.clientX, e.clientY - LIFT);
  };
  const up = (e: PointerEvent<HTMLDivElement>) => {
    if (!drag) return;
    const pos = fieldAt(e.clientX, e.clientY - LIFT);
    setDrag(null); onHover(null);
    onDrop(pos);
  };

  const style = drag
    ? { position: 'fixed' as const, left: drag.x - SIZE / 2, top: drag.y - LIFT - SIZE / 2, transform: 'scale(1.12)' }
    : {
        position: 'absolute' as const, left: 0, top: 0,
        transform: `translate(${x - SIZE / 2}px, ${y - SIZE / 2}px)`,
        transition: animate ? 'transform .5s cubic-bezier(.22,.8,.3,1)' : 'none',
      };
  return (
    <div className={`dragtok${drag ? ' held' : ''}`} style={{ width: SIZE, height: SIZE, ...style }}
      onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
      <Pawn idx={idx} name={name} size={SIZE - 14} />
      {drag && label && <span className="dragtip">{label}</span>}
    </div>
  );
}
