import { useEffect, useMemo, useRef, useState } from 'react';
import Board from './Board';
import Camera from './Camera';
import DragToken from './DragToken';
import ActionBar from './ActionBar';
import { Avatar, DiceTray } from './bits';
import { FieldModal, GameOver, IncomingTrade, LogSheet, Modal, PlayerSheet, PropertiesSheet, Sheet, TradeSheet } from './Sheets';
import { MeContext } from './ctx';
import type { Controller } from './ctx';
import { BOARD, CELL, cellCenter } from './geom';
import { cardArt } from './art';
import { RouteLayer, TokenLayer } from './Tokens';
import { useStepper } from './useStepper';
import { bad, good } from './haptics';
import { ChatPanel } from './Chat';
import { squareAt } from '../engine';

type Sheetname = 'props' | 'trade' | 'log' | 'chat' | null;

interface Placing { from: number; to: number; sum: number; mistakes: number; hint: boolean }

const mmss = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

export default function GameScreen({ c }: { c: Controller }) {
  const me = c.me;
  const g = c.game!;
  const [sheet, setSheet] = useState<Sheetname>(null);
  const [field, setField] = useState<number | null>(null);
  const [playerId, setPlayerId] = useState<number | null>(null);
  const [card, setCard] = useState<string | null>(null);
  // картка динамічного поля («Бабусин город», «Рибалка»), на яке став гравець
  const [fcard, setFcard] = useState<{ id: string; name: string; text: string; rule: string } | null>(null);
  const [placing, setPlacing] = useState<Placing | null>(null);
  const [hover, setHover] = useState<number | null>(null);
  const [pulseOn, setPulseOn] = useState(false);
  // Ділянка дошки від старту фішки до цілі (з запасом) — камера показує її якомога більшою
  const frame = useMemo(() => {
    if (!placing) return null;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (let pos = placing.from, n = 0; n <= 14; n++) {
      const c = cellCenter(pos);
      x0 = Math.min(x0, c.x); x1 = Math.max(x1, c.x); y0 = Math.min(y0, c.y); y1 = Math.max(y1, c.y);
      if (pos === placing.to) break;
      pos = pos % 40 + 1;
    }
    const m = CELL * 1.1;
    return { x: x0 - m, y: y0 - m, w: x1 - x0 + 2 * m, h: y1 - y0 + 2 * m };
  }, [placing?.from, placing?.to]);
  const seenSeq = useRef<number | null>(null);
  const stepper = useStepper(g, !!placing);
  const cur = g.players[g.current];
  const curShown = stepper.shown[g.current] ?? cur?.pos ?? 1;
  const focus = useMemo(() => cellCenter(curShown), [curShown]);

  // Номер кидка кубиків: змінюється при кожному новому кидку (для анімації кубиків)
  const [rollId, setRollId] = useState(0);

  // Нові події: картка, кидок, рух фішок. Рахуємо за лічильником подій (seq), бо журнал обрізається.
  useEffect(() => {
    const seq = g.seq ?? g.log.length;
    if (seenSeq.current === null) { seenSeq.current = seq; return; }
    const n = Math.min(seq - seenSeq.current, g.log.length);
    seenSeq.current = seq;
    if (n <= 0) return;
    const fresh = g.log.slice(g.log.length - n);
    if (fresh.some((e) => e.type === 'roll')) setRollId((x) => x + 1);
    const mine = fresh.find((e) => e.type === 'card' && e.player === me);
    if (mine) setCard(String(mine.text));
    const dyn = fresh.find((e) => (e.type === 'rest' || (e.type === 'jail_in' && e.cardId)) && e.player === me);
    if (dyn) {
      const task = dyn.type === 'jail_in';
      setFcard({
        id: String(dyn.cardId), name: String(task ? dyn.task : dyn.card), text: String(dyn.text),
        rule: task ? `${dyn.need === 1 ? 'Пропуск 1 ходу' : 'Пропуск 2 ходів'} або штраф ${Number(dyn.need) * 50}` : 'Нічого не платите: просто відпочинок',
      });
    }

    // Перший рух людини після її кидка переносить вона сама (перетягуванням)
    let skipIdx = -1;
    if (c.drag) {
      const r = fresh.findIndex((e) => e.type === 'roll' && e.player === me && !e.reason);
      if (r >= 0) {
        const mvIdx = fresh.findIndex((e, i) => i > r && e.type === 'move' && e.player === me);
        const d = fresh[r].dice as [number, number];
        const mv = mvIdx >= 0 ? fresh[mvIdx] : null;
        if (mv && mv.from !== mv.to) {
          skipIdx = mvIdx;
          setPlacing({ from: Number(mv.from), to: Number(mv.to), sum: d[0] + d[1], mistakes: 0, hint: false });
        }
      }
    }
    stepper.feed(fresh, (_e, i) => i === skipIdx);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [g.seq, g.log.length]);

  const finishPlacing = () => {
    if (!placing) return;
    stepper.place(me, placing.from, placing.to);
    setPlacing(null); setPulseOn(false);
  };

  const onDrop = (pos: number | null) => {
    if (!placing || pos === null || pos === placing.from) return;
    if (pos === placing.to) { good(); finishPlacing(); return; }
    bad();
    const mistakes = placing.mistakes + 1;
    setPlacing({ ...placing, mistakes, hint: placing.hint || mistakes >= 2 });
    c.showToast(`Не те поле. Випало ${placing.sum}: порахуйте ще раз`);
  };

  useEffect(() => { setPulseOn(!!placing?.hint); }, [placing?.hint]);

  // Перенесення скасовується, якщо хід більше не мій (таймер, кінець гри)
  useEffect(() => {
    if (placing && (c.who !== me || g.phase === 'game_over')) finishPlacing();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [placing, g.phase, c.who, me]);

  // Поки йде перенесення, рух фішок або відкрита картка, локальні боти й таймер чекають
  useEffect(() => { c.setPaused(!!placing || !!card || !!fcard || stepper.busy); }, [placing, card, fcard, stepper.busy]);

  const incoming = g.trade && g.trade.to === me && g.phase !== 'game_over';
  const canRoll = g.phase === 'await_roll' && c.who === me && !placing && !stepper.busy && !g.trade;
  const chat = c.chat;
  useEffect(() => { if (sheet === 'chat') chat?.markRead(); }, [sheet, chat?.messages.length]);
  // Нове повідомлення від іншого гравця — коротка підказка, якщо чат закритий
  const lastChat = useRef<number | null>(null);
  useEffect(() => {
    const m = chat?.messages.at(-1);
    if (!chat || !m) return;
    if (lastChat.current === null) { lastChat.current = m.id; return; }
    if (m.id === lastChat.current) return;
    lastChat.current = m.id;
    if (m.uid !== chat.myUid && sheet !== 'chat') c.showToast(`${m.name}: ${m.text.slice(0, 60)}`);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chat?.messages.length]);

  return (
    <MeContext.Provider value={me}>
      <div className="app">
        <header className="top">
          <button className="icon" onClick={() => {
            const q = c.online
              ? 'Вийти з кімнати? За вас гратиме бот, а повернутись можна за тим самим посиланням.'
              : 'Вийти в меню? Гру буде збережено.';
            if (confirm(q)) c.quit();
          }} aria-label="Меню">‹ Меню</button>
          <span className="spacer" />
          {c.online && c.connected === false && <span className="pill hot">немає зв'язку</span>}
          {c.quickLeft !== null && <span className="pill">{mmss(c.quickLeft)}</span>}
          {c.secondsLeft !== null && !placing && <span className={`pill${c.secondsLeft <= 10 ? ' hot' : ''}`}>{c.secondsLeft} с</span>}
          <span className="turn">Хід {g.turn}</span>
          {chat && (
            <button className="icon chatbtn" onClick={() => setSheet('chat')} aria-label="Чат">
              Чат{chat.unread > 0 && <b className="badge">{chat.unread > 9 ? '9+' : chat.unread}</b>}
            </button>
          )}
          <button className="icon" onClick={() => setSheet('log')} aria-label="Журнал">Журнал</button>
        </header>

        <div className="players">
          {g.players.map((p) => (
            <button key={p.id} className={`pl${g.current === p.id ? ' active' : ''}${p.bankrupt ? ' dead' : ''}`} onClick={() => setPlayerId(p.id)}>
              <Avatar idx={p.id} name={p.name} size={34} />
              <span className="pl-t"><b>{p.name}{p.id === me && c.online ? ' (ви)' : ''}</b><small>{p.bankrupt ? 'банкрут' : `${p.cash}`}{p.inJail ? ' · город' : ''}</small></span>
            </button>
          ))}
        </div>

        <Camera
          size={BOARD}
          focus={focus}
          focusKey={`${cur?.id}:${curShown}`}
          fit={!!placing}
          frame={frame}
          overlay={(project, animate) => {
            if (!placing) return null;
            const p0 = cellCenter(placing.from);
            const p = project(p0.x, p0.y);
            return <DragToken x={p.x} y={p.y} idx={me} name={g.players[me].name} animate={animate} label={hover !== null && hover !== placing?.from ? squareAt(g, hover).name : null} onHover={setHover} onDrop={onDrop} />;
          }}
        >
          <Board
            game={g} cell={CELL} onCell={setField} onPlayer={setPlayerId}
            placing={placing ? { from: placing.from } : null}
            hover={hover} pulse={pulseOn && placing ? placing.to : null}
          />
          <RouteLayer route={stepper.route} names={g.players.map((p) => p.name)} />
          <TokenLayer game={g} shown={stepper.shown} hideId={placing ? me : null} />
        </Camera>

        <div className="dock">
          {!placing && (
            <DiceTray
              dice={g.dice} rollId={rollId} rollable={canRoll}
              onRoll={() => c.apply({ type: 'ROLL', player: me })}
            />
          )}
          <ActionBar
            game={g} who={c.who} apply={c.apply}
            openProps={() => setSheet('props')} openTrade={() => setSheet('trade')}
            placing={placing ? { sum: placing.sum, hint: placing.hint, targetName: squareAt(g, placing.to).name } : null}
            onHint={() => placing && setPlacing({ ...placing, hint: true })}
            onAuto={finishPlacing}
          />
        </div>

        {sheet === 'props' && <PropertiesSheet game={g} apply={c.apply} onClose={() => setSheet(null)} />}
        {sheet === 'trade' && <TradeSheet game={g} apply={c.apply} onClose={() => setSheet(null)} />}
        {sheet === 'log' && <LogSheet game={g} onClose={() => setSheet(null)} />}
        {sheet === 'chat' && chat && (
          <Sheet title="Чат" onClose={() => setSheet(null)}>
            <ChatPanel chat={chat} />
          </Sheet>
        )}
        {playerId !== null && <PlayerSheet game={g} id={playerId} onClose={() => setPlayerId(null)} />}
        {field !== null && <FieldModal game={g} pos={field} onClose={() => setField(null)} />}
        {incoming && <IncomingTrade game={g} apply={c.apply} />}
        {card && !placing && !stepper.busy && (
          <Modal>
            <h2>Картка</h2><p className="cardtext">{card}</p>
            <button className="primary wide" onClick={() => setCard(null)}>Зрозуміло</button>
          </Modal>
        )}
        {fcard && !placing && !card && !stepper.busy && (
          <Modal>
            <img className="cardart" src={cardArt(fcard.id)} alt="" />
            <h2 style={{ textAlign: 'center' }}>{fcard.name}</h2>
            <p className="cardtext" style={{ fontWeight: 600 }}>{fcard.rule}</p>
            <p className="cardtext muted">{fcard.text}</p>
            <button className="primary wide" onClick={() => setFcard(null)}>Зрозуміло</button>
          </Modal>
        )}
        {g.phase === 'game_over' && <GameOver game={g} onNew={c.quit} />}
        {c.toast && <div className="toast">{c.toast}</div>}
      </div>
    </MeContext.Provider>
  );
}
