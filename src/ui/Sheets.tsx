import { useState } from 'react';
import type { ReactNode } from 'react';
import { REST_CARDS, REST_PERIOD, TASKS, TASK_PERIOD, netWorth, ownedBy, reduce, restChangesIn, restFor, squareAt, taskChangesIn, taskFor } from '../engine';
import type { Action, GameState, OwnableSq, TradeSide } from '../engine';
import { COLORS, PLAYER_COLORS, cardArt, fieldArt } from './art';
import { logText } from './logText';
import { PhotosContext, useMe } from './ctx';
import { useContext } from 'react';
import { Avatar } from './bits';
import { PhotoPick } from './Menu';
import { fieldPhotoStore, sketchFromFile, useStore } from './media';
import type { ChangeEvent } from 'react';

const Art = ({ pos, className = 'thumb' }: { pos: number; className?: string }) => {
  useStore(fieldPhotoStore);
  return <img className={className} src={fieldArt(pos)} alt="" draggable={false} />;
};

export function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  return (
    <div className="overlay" onClick={onClose}>
      <div className="sheet" onClick={(e) => e.stopPropagation()}>
        <header><h2>{title}</h2><button className="x" onClick={onClose} aria-label="Закрити">✕</button></header>
        <div className="sheet-body">{children}</div>
      </div>
    </div>
  );
}

export function Modal({ children, onClose }: { children: ReactNode; onClose?: () => void }) {
  return (
    <div className="overlay center-modal" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>{children}</div>
    </div>
  );
}

const can = (g: GameState, a: Action) => !reduce(g, a).error;

/* ---------- Майно ---------- */
export function PropertiesSheet({ game, apply, onClose }: { game: GameState; apply: (a: Action) => boolean; onClose: () => void }) {
  const HUMAN = useMe();
  const mine = ownedBy(game, HUMAN);
  const run = (a: Action) => apply(a);
  return (
    <Sheet title="Моє майно" onClose={onClose}>
      <p className="muted">Готівка: <b>{game.players[HUMAN].cash} тис. ₴</b></p>
      {mine.length === 0 && <p className="muted">Поки що немає жодного поля.</p>}
      {mine.map((pos) => {
        const q = squareAt(game, pos) as OwnableSq;
        const ps = game.props[pos];
        const street = q.type === 'street';
        const bBuild: Action = { type: 'BUILD', player: HUMAN, pos };
        const bSell: Action = { type: 'SELL_BUILDING', player: HUMAN, pos };
        const bMort: Action = { type: 'MORTGAGE', player: HUMAN, pos };
        const bUn: Action = { type: 'UNMORTGAGE', player: HUMAN, pos };
        return (
          <div className="prow" key={pos}>
            <span className="dot" style={{ borderColor: street ? COLORS[q.color] : '#d2d2d7' }}><Art pos={pos} /></span>
            <div className="pname">
              <b>{q.name}</b>
              <small>{ps.mortgaged ? 'в заставі' : street ? (ps.houses >= 5 ? 'готель' : `будинків: ${ps.houses}`) : ''}</small>
            </div>
            <div className="pbtns">
              {street && <button disabled={!can(game, bBuild)} onClick={() => run(bBuild)}>＋ {q.houseCost}</button>}
              {street && ps.houses > 0 && <button disabled={!can(game, bSell)} onClick={() => run(bSell)}>−</button>}
              {ps.mortgaged
                ? <button disabled={!can(game, bUn)} onClick={() => run(bUn)}>Викупити</button>
                : <button disabled={!can(game, bMort)} onClick={() => run(bMort)}>Застава +{q.mortgage}</button>}
            </div>
          </div>
        );
      })}
    </Sheet>
  );
}

/* ---------- Обмін ---------- */
const empty = (): TradeSide => ({ cash: 0, props: [], jailCards: 0 });

export function TradeSheet({ game, apply, onClose }: { game: GameState; apply: (a: Action) => boolean; onClose: () => void }) {
  const HUMAN = useMe();
  const others = game.players.filter((p) => p.id !== HUMAN && !p.bankrupt);
  const [to, setTo] = useState(others[0]?.id ?? -1);
  const [give, setGive] = useState<TradeSide>(empty());
  const [get, setGet] = useState<TradeSide>(empty());
  const toggle = (side: TradeSide, set: (s: TradeSide) => void, pos: number) =>
    set({ ...side, props: side.props.includes(pos) ? side.props.filter((x) => x !== pos) : [...side.props, pos] });
  const step = (side: TradeSide, set: (s: TradeSide) => void, d: number, max: number) =>
    set({ ...side, cash: Math.max(0, Math.min(max, side.cash + d)) });
  if (to < 0) return <Sheet title="Обмін" onClose={onClose}><p className="muted">Немає з ким обмінюватись.</p></Sheet>;

  const list = (owner: number, side: TradeSide, set: (s: TradeSide) => void) => (
    <div className="chips">
      {ownedBy(game, owner).length === 0 && <small className="muted">немає полів</small>}
      {ownedBy(game, owner).map((pos) => (
        <button key={pos} className={`chip${side.props.includes(pos) ? ' on' : ''}`} onClick={() => toggle(side, set, pos)}>
          <Art pos={pos} className="mini" /> {squareAt(game, pos).name}
        </button>
      ))}
    </div>
  );
  const cashRow = (side: TradeSide, set: (s: TradeSide) => void, max: number) => (
    <div className="cashrow">
      <button onClick={() => step(side, set, -10, max)}>−10</button>
      <b>{side.cash} тис. ₴</b>
      <button onClick={() => step(side, set, 10, max)}>+10</button>
    </div>
  );
  const offer: Action = { type: 'TRADE_OFFER', player: HUMAN, to, give, get };
  return (
    <Sheet title="Обмін" onClose={onClose}>
      <div className="chips">
        {others.map((p) => (
          <button key={p.id} className={`chip${to === p.id ? ' on' : ''}`}
            onClick={() => { setTo(p.id); setGet(empty()); }}>{p.name}</button>
        ))}
      </div>
      <h3>Я віддаю</h3>
      {list(HUMAN, give, setGive)}
      {cashRow(give, setGive, game.players[HUMAN].cash)}
      <h3>Хочу отримати від {game.players[to].name}</h3>
      {list(to, get, setGet)}
      {cashRow(get, setGet, game.players[to].cash)}
      <button className="primary wide" onClick={() => { if (apply(offer)) onClose(); }}>Запропонувати</button>
    </Sheet>
  );
}

/* ---------- Пропозиція обміну від бота ---------- */
export function IncomingTrade({ game, apply }: { game: GameState; apply: (a: Action) => boolean }) {
  const HUMAN = useMe();
  const t = game.trade!;
  const side = (s: TradeSide) => [
    ...s.props.map((p) => squareAt(game, p).name),
    ...(s.cash ? [`${s.cash} тис. ₴`] : []),
    ...(s.jailCards ? [`картка виходу: ${s.jailCards}`] : []),
  ].join(', ') || 'нічого';
  return (
    <Modal>
      <h2>Пропозиція обміну</h2>
      <p><b>{game.players[t.from].name}</b> віддає: {side(t.give)}</p>
      <p>і просить у вас: {side(t.get)}</p>
      <div className="row">
        <button className="primary" onClick={() => apply({ type: 'TRADE_ACCEPT', player: HUMAN })}>Прийняти</button>
        <button onClick={() => apply({ type: 'TRADE_REJECT', player: HUMAN })}>Відхилити</button>
      </div>
    </Modal>
  );
}

/* ---------- Журнал ---------- */
export function LogSheet({ game, onClose }: { game: GameState; onClose: () => void }) {
  const lines = game.log.map((e) => logText(game, e)).filter(Boolean).slice(-80).reverse();
  return (
    <Sheet title="Журнал" onClose={onClose}>
      {lines.map((l, i) => <p className="logline" key={i}>{l}</p>)}
    </Sheet>
  );
}

/* ---------- Картка поля ---------- */
export function FieldModal({ game, pos, onClose }: { game: GameState; pos: number; onClose: () => void }) {
  const q = squareAt(game, pos);
  const ps = game.props[pos];
  return (
    <Modal onClose={onClose}>
      <div className="fieldhead">
        {q.type === 'street' && <i className="band" style={{ background: COLORS[q.color] }} />}
        {q.type === 'gotojail' || q.type === 'parking'
          ? <><img className="cardart" src={cardArt((q.type === 'gotojail' ? taskFor(game) : restFor(game)).id)} alt="" /><h2>{(q.type === 'gotojail' ? taskFor(game) : restFor(game)).name}</h2></>
          : <><Art pos={pos} className="big" /><h2>{q.name}</h2></>}
      </div>
      {'price' in q && (
        <>
          <p>Ціна: <b>{q.price} тис. ₴</b> · застава {q.mortgage}</p>
          {q.type === 'street' && (
            <table className="rent"><tbody>
              {['Оренда', '1 будинок', '2 будинки', '3 будинки', '4 будинки', 'Готель'].map((l, i) => (
                <tr key={l}><td>{l}</td><td>{q.rent[i]}</td></tr>
              ))}
              <tr><td>Будинок коштує</td><td>{q.houseCost}</td></tr>
            </tbody></table>
          )}
          {q.type === 'transport' && <p className="muted">Оренда: {q.rent.join(' / ')} (за 1–4 станції)</p>}
          {q.type === 'utility' && <p className="muted">Оренда: кидок × {q.rentMultipliers.join(' / × ')} (за 1–2 підприємства)</p>}
          <p>{ps ? <>Власник: <b style={{ color: PLAYER_COLORS[ps.owner] }}>{game.players[ps.owner].name}</b>{ps.mortgaged ? ' · в заставі' : ''}{ps.houses ? ` · будинків: ${ps.houses}` : ''}</> : 'Вільне — можна купити'}</p>
        </>
      )}
      {q.type === 'tax' && <p>Податок: <b>{q.amount} тис. ₴</b></p>}
      {q.type === 'go' && <p>Проходячи «Старт», отримуєте {game.config.salary} тис. ₴.</p>}
      {q.type === 'jail' && <p>Просто завітали — нічого не буде. Але сюди потрапляють після трьох дублів: пропустіть 2 ходи або заплатіть 100 (після першого пропуску — 50).</p>}
      {q.type === 'gotojail' && (() => { const k = taskFor(game); return <><p className="muted">{k.text}</p><p>Пропуск {k.turns} {k.turns === 1 ? 'ходу' : 'ходів'} або штраф {k.turns * 50}. Завдання змінюється кожні {TASK_PERIOD} ходів, ще {taskChangesIn(game)}. Бувають: {TASKS.map((x) => x.name).join(', ')}.</p></>; })()}
      {q.type === 'parking' && (() => { const k = restFor(game); return <><p className="muted">{k.text}</p><p>Нічого не платите й не отримуєте. Картка змінюється кожні {REST_PERIOD} ходів, ще {restChangesIn(game)}. Бувають: {REST_CARDS.map((x) => x.name).join(', ')}.</p></>; })()}
      {q.type !== 'gotojail' && q.type !== 'parking' && (
      <div className="row">
        <label className="btn soft">
          Своє фото поля
          <input type="file" accept="image/*" hidden onChange={async (e: ChangeEvent<HTMLInputElement>) => {
            const f = e.target.files?.[0]; e.target.value = '';
            if (f) fieldPhotoStore.set(String(pos), await sketchFromFile(f));
          }} />
        </label>
        {fieldPhotoStore.get()[String(pos)] && <button className="soft" onClick={() => fieldPhotoStore.set(String(pos), null)}>Повернути малюнок</button>}
      </div>
      )}
      <p className="hint">Фото автоматично стане олівцевим скетчем.</p>
      <button className="primary wide" onClick={onClose}>Готово</button>
    </Modal>
  );
}

/* ---------- Гравець ---------- */
export function PlayerSheet({ game, id, onClose }: { game: GameState; id: number; onClose: () => void }) {
  const HUMAN = useMe();
  const photosCtx = useContext(PhotosContext);
  const p = game.players[id];
  const props = ownedBy(game, id);
  return (
    <Sheet title={p.name} onClose={onClose}>
      <div className="plhead">
        {(!photosCtx.online || id === HUMAN) ? <PhotoPick idx={id} name={p.name} size={64} onPhoto={photosCtx.online ? photosCtx.setMyPhoto ?? undefined : undefined} /> : <Avatar idx={id} name={p.name} size={64} />}
        <div><b>{p.bankrupt ? 'банкрут' : `${p.cash} тис. ₴`}</b><small className="muted">капітал {p.bankrupt ? 0 : netWorth(game, id)} тис. ₴</small></div>
      </div>
      <p className="hint">Торкніться кружка, щоб змінити фото.</p>
      <h3>Майно ({props.length})</h3>
      <div className="chips">
        {props.length === 0 && <small className="muted">Поки що нічого</small>}
        {props.map((pos) => (
          <span key={pos} className="chip static"><Art pos={pos} className="mini" /> {squareAt(game, pos).name}</span>
        ))}
      </div>
    </Sheet>
  );
}

/* ---------- Кінець гри ---------- */
export function GameOver({ game, onNew }: { game: GameState; onNew: () => void }) {
  const rank = game.players.map((p) => ({ p, w: p.bankrupt ? -1 : netWorth(game, p.id) })).sort((a, b) => b.w - a.w);
  const win = game.winner !== null ? game.players[game.winner] : rank[0].p;
  return (
    <Modal>
      <h2>Перемагає {win.name}</h2>
      {rank.map(({ p, w }, i) => (
        <p key={p.id} className="rank"><span>{i + 1}</span><Avatar idx={p.id} name={p.name} size={30} /><b>{p.name}</b><em>{p.bankrupt ? 'банкрут' : `${w} тис. ₴`}</em></p>
      ))}
      <button className="primary wide" onClick={onNew}>Нова гра</button>
    </Modal>
  );
}
