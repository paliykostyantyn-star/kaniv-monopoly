import { netWorth, ownedBy, restFor, squareAt, taskFor } from '../engine';
import type { GameState, StreetSq } from '../engine';
import { Avatar, Die } from './bits';
import { COLORS, PLAYER_COLORS, cardArt, fieldArt, gridCell } from './art';
import { fieldPhotoStore, useStore } from './media';
import { useMe } from './ctx';

import { DEPTH, GAP, PAD } from './geom';

interface Props {
  game: GameState; cell: number;
  onCell: (pos: number) => void; onPlayer: (id: number) => void;
  placing: { from: number } | null;   // людина переносить фішку: показуємо її на старому місці (малює DragToken)
  hover: number | null;               // поле під фішкою, яку тягнуть
  pulse: number | null;               // підказка: поле, що блимає
}

/** Виноска власності: бульбашка з фото власника всередині поля, «хвостик» вказує на поле. */
function calloutAt(pos: number): { col: number; row: number; side: 'b' | 'l' | 't' | 'r'; edge: string } {
  const { col, row } = gridCell(pos);
  const r = (side: 'b' | 'l' | 't' | 'r', c: number, rw: number) => {
    // у внутрішніх кутах виноски двох сусідніх полів ділять одну клітинку: розводимо їх у різні боки
    const edge = (c === 2 || c === 10 ? (c === 2 ? ' el' : ' er') : '') + (rw === 2 || rw === 10 ? (rw === 2 ? ' et' : ' eb') : '');
    return { col: c, row: rw, side, edge };
  };
  if (row === 11) return r('b', col, 10);
  if (col === 1) return r('l', 2, row);
  if (row === 1) return r('t', col, 2);
  return r('r', 10, row);
}

export default function Board({ game, cell, onCell, onPlayer, placing, hover, pulse }: Props) {
  const HUMAN = useMe();
  useStore(fieldPhotoStore); // перемалювати, коли користувач замінить фото поля
  const size = PAD * 2 + DEPTH * 2 + cell * 9 + GAP * 10;
  const showName = cell >= 46;
  return (
    <div className="board" style={{ ['--cell' as string]: `${cell}px`, width: size, height: size, padding: PAD, gap: GAP, gridTemplateColumns: `${DEPTH}px repeat(9, ${cell}px) ${DEPTH}px`, gridTemplateRows: `${DEPTH}px repeat(9, ${cell}px) ${DEPTH}px` }}>
      {game.config.board.map((q) => {
        const { col, row } = gridCell(q.pos);
        const ps = game.props[q.pos];
        const price = 'price' in q ? q.price : q.type === 'tax' ? q.amount : null;
        const corner = [1, 11, 21, 31].includes(q.pos);
        // з якого боку дошки поле: смужка кольору завжди дивиться до центру
        const side = corner ? '' : row === 11 ? ' sb' : row === 1 ? ' st' : col === 1 ? ' sl' : ' sr';
        // динамічні поля: замість назви поля — поточна картка
        const dyn = q.type === 'gotojail' ? taskFor(game) : q.type === 'parking' ? restFor(game) : null;
        return (
          <button
            key={q.pos}
            data-pos={q.pos}
            className={`cell ${q.type}${corner ? ' corner' : ''}${side}${ps?.mortgaged ? ' mortgaged' : ''}${hover === q.pos ? ' hover' : ''}${pulse === q.pos ? ' pulse' : ''}`}
            style={{ gridColumn: col, gridRow: row, ['--own' as string]: ps ? PLAYER_COLORS[ps.owner] : 'transparent' }}
            onClick={() => onCell(q.pos)}
            aria-label={dyn ? dyn.name : q.name}
          >
            {q.type === 'street' && <i className="strip" style={{ background: COLORS[q.color] }} />}
            <span className="cbody">
              <img className="art" src={dyn ? cardArt(dyn.id) : fieldArt(q.pos)} alt="" draggable={false} loading="lazy" />
              {showName && <span className="nm">{dyn ? dyn.name : q.name}</span>}
              {dyn && q.type === 'gotojail' && <span className="task">{dyn.turns === 1 ? '1 хід / 50' : '2 ходи / 100'}</span>}
              {dyn && q.type === 'parking' && <span className="task rest">відпочинок</span>}
              {price !== null && <span className="pr">{price}</span>}
            </span>
            {ps && ps.houses > 0 && (
              <span className="hs">{ps.houses >= 5 ? <b className="hotel" /> : Array.from({ length: ps.houses }, (_, i) => <b key={i} />)}</span>
            )}
          </button>
        );
      })}

      {/* Виноски власності всередині поля */}
      {game.config.board.map((q) => {
        const ps = game.props[q.pos];
        if (!ps) return null;
        const owner = game.players[ps.owner];
        const { col, row, side, edge } = calloutAt(q.pos);
        return (
          <button
            key={`co${q.pos}`}
            className={`callout ${side}${edge}${ps.mortgaged ? ' mort' : ''}`}
            style={{ gridColumn: col, gridRow: row, ['--own' as string]: PLAYER_COLORS[ps.owner] }}
            onClick={() => onCell(q.pos)}
            aria-label={`${q.name}: власник ${owner.name}`}
          >
            <span className="bub"><Avatar idx={owner.id} name={owner.name} size={cell * 0.36} ring={false} /></span>
          </button>
        );
      })}

      <div className="center">
        <div className="center-top">
          <div className="logo">Канівська монополія</div>
          {game.dice && <div className="dice"><Die n={game.dice[0]} /><Die n={game.dice[1]} /></div>}
        </div>
        <div className="stats">
          {game.players.map((p) => {
            const owned = ownedBy(game, p.id);
            const houses = owned.reduce((n, pos) => n + (game.props[pos].houses >= 5 ? 5 : game.props[pos].houses), 0);
            return (
              <div key={p.id} className={`pcard${game.current === p.id ? ' active' : ''}${p.bankrupt ? ' dead' : ''}`}>
                <button className="phead" onClick={() => onPlayer(p.id)}>
                  <Avatar idx={p.id} name={p.name} size={cell * 0.62} />
                  <span className="ptxt">
                    <b>{p.name}</b>
                    <span className="cash">{p.bankrupt ? 'банкрут' : `${p.cash} тис. ₴`}</span>
                    <small>{p.bankrupt ? '' : `капітал ${netWorth(game, p.id)} · полів ${owned.length}${houses ? ` · будинків ${houses}` : ''}${p.inJail ? ' · на городі' : ''}`}</small>
                  </span>
                </button>
                <div className="own-chips">
                  {owned.map((pos) => {
                    const q = squareAt(game, pos);
                    const ps = game.props[pos];
                    return (
                      <button
                        key={pos}
                        className={`chipc${ps.mortgaged ? ' mort' : ''}`}
                        style={{ background: q.type === 'street' ? COLORS[(q as StreetSq).color] : '#8e8e93' }}
                        onClick={() => onCell(pos)}
                        aria-label={q.name}
                      >{ps.houses > 0 ? (ps.houses >= 5 ? 'Г' : ps.houses) : ''}</button>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
