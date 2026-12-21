import { useState } from 'react';
import { reduce, squareAt } from '../engine';
import type { Action, GameState, OwnableSq } from '../engine';
import { useMe } from './ctx';
import { Die } from './bits';
import { logText } from './logText';

export interface PlacingInfo { sum: number; hint: boolean; targetName: string }
interface Props {
  game: GameState; who: number | null; apply: (a: Action) => boolean;
  openProps: () => void; openTrade: () => void;
  placing: PlacingInfo | null; onHint: () => void; onAuto: () => void;
}

export default function ActionBar({ game, who, apply, openProps, openTrade, placing, onHint, onAuto }: Props) {
  const HUMAN = useMe();
  const [confirmBankrupt, setConfirmBankrupt] = useState(false);
  const me = game.players[HUMAN];
  const mine = who === HUMAN;
  const act = (a: Action) => () => { apply(a); };
  const P = HUMAN;
  const last = [...game.log].reverse().find((e) => logText(game, e));
  const ticker = (
    <div className="ticker">
      {game.dice && <span className="dice-mini"><Die n={game.dice[0]} /><Die n={game.dice[1]} /></span>}
      <span>{last ? logText(game, last) : 'Гра починається'}</span>
    </div>
  );
  const extra = (
    <div className="row small">
      <button onClick={openProps}>Майно</button>
      <button onClick={openTrade} disabled={game.players.filter((p) => !p.bankrupt).length < 2 || !!game.trade}>Обмін</button>
    </div>
  );

  if (placing && mine) {
    return (
      <div className="bar">
        <div className="ticker">{game.dice && <span className="dice-mini"><Die n={game.dice[0]} /><Die n={game.dice[1]} /></span>}</div>
        <p className="wait">Випало {placing.sum}. Перетягніть свою фішку на потрібне поле.</p>
        {placing.hint && <p className="hintline">Потрібне поле: «{placing.targetName}»</p>}
        <div className="row">
          <button className="soft" onClick={onHint} disabled={placing.hint}>Підказка</button>
          <button className="soft" onClick={onAuto}>Перейти автоматично</button>
        </div>
      </div>
    );
  }
  if (me.bankrupt) return <div className="bar">{ticker}<p className="wait">Ви збанкрутували. Спостерігаєте за грою…</p></div>;
  if (!mine || who === null) {
    return (
      <div className="bar">{ticker}
        <p className="wait">{who !== null ? `Думає ${game.players[who].name}…` : '…'}</p>
        {extra}
      </div>
    );
  }

  const sq = (pos: number) => squareAt(game, pos) as OwnableSq;
  switch (game.phase) {
    case 'await_roll':
      return (
        <div className="bar">{ticker}
          <div className="row">
            {me.inJail && <button onClick={act({ type: 'JAIL_PAY', player: P })} disabled={!!reduce(game, { type: 'JAIL_PAY', player: P }).error}>Штраф {game.config.jailFine}</button>}
            {me.inJail && me.jailCards.length > 0 && <button onClick={act({ type: 'JAIL_CARD', player: P })}>Картка виходу</button>}
            <button className="primary" onClick={act({ type: 'ROLL', player: P })}>Кинути кубики</button>
          </div>
          {extra}
        </div>
      );
    case 'await_buy': {
      const q = sq(game.pendingBuy!);
      return (
        <div className="bar">{ticker}
          <p className="wait">«{q.name}» — {q.price} тис. ₴</p>
          <div className="row">
            <button className="primary" disabled={me.cash < q.price} onClick={act({ type: 'BUY', player: P })}>Купити</button>
            <button onClick={act({ type: 'DECLINE', player: P })}>Аукціон</button>
          </div>
          {extra}
        </div>
      );
    }
    case 'auction': {
      const a = game.auction!;
      const q = sq(a.pos);
      const bid = (d: number): Action => ({ type: 'BID', player: P, amount: a.highBid + d });
      return (
        <div className="bar">{ticker}
          <p className="wait">Аукціон «{q.name}»: {a.highBid} тис. ₴{a.highBidder !== null ? ` (${game.players[a.highBidder].name})` : ''}</p>
          <div className="row">
            {[5, 10, 50].map((d) => (
              <button key={d} className="primary" disabled={me.cash < a.highBid + d} onClick={act(bid(d))}>+{d}</button>
            ))}
            <button onClick={act({ type: 'PASS', player: P })}>Пас</button>
          </div>
        </div>
      );
    }
    case 'debt': {
      const d = game.debts[0];
      return (
        <div className="bar">{ticker}
          <p className="wait warn">Борг {d.amount} тис. ₴{d.creditor === 'bank' ? '' : ` → ${game.players[d.creditor].name}`}</p>
          <div className="row">
            <button className="primary" disabled={me.cash < d.amount} onClick={act({ type: 'PAY_DEBT', player: P })}>Сплатити</button>
            <button onClick={openProps}>Майно</button>
            {confirmBankrupt
              ? <button className="danger" onClick={act({ type: 'BANKRUPT', player: P })}>Точно здатись?</button>
              : <button onClick={() => setConfirmBankrupt(true)}>Банкрутство</button>}
          </div>
        </div>
      );
    }
    case 'post_roll':
      return (
        <div className="bar">{ticker}
          <div className="row">
            <button className="primary" onClick={act({ type: 'END_TURN', player: P })}>Завершити хід</button>
          </div>
          {extra}
        </div>
      );
    default:
      return <div className="bar" />;
  }
}
