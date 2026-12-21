import { useEffect, useRef, useState } from 'react';
import { Avatar } from './bits';
import type { ChatCtl } from './ctx';

const QUICK = ['👍', '😂', '😮', '😡', '🎲', '💰', 'Ваш хід!', 'Торгуймось?'];

const hhmm = (t: number) => new Date(t).toLocaleTimeString('uk-UA', { hour: '2-digit', minute: '2-digit' });

/** Переписка гравців: історія, поле вводу й кнопки швидких реакцій. */
export function ChatPanel({ chat, compact = false }: { chat: ChatCtl; compact?: boolean }) {
  const [text, setText] = useState('');
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => { const el = box.current; if (el) el.scrollTop = el.scrollHeight; }, [chat.messages.length]);
  const send = (t: string) => { const v = t.trim(); if (v) { chat.send(v); setText(''); } };
  return (
    <div className={`chat${compact ? ' compact' : ''}`}>
      <div className="chat-list" ref={box}>
        {chat.messages.length === 0 && <p className="hint" style={{ textAlign: 'center' }}>Поки тихо. Напишіть першим!</p>}
        {chat.messages.map((m) => {
          const mine = m.uid === chat.myUid;
          const seat = chat.seatOf(m.uid);
          return (
            <div key={m.id} className={`msg${mine ? ' mine' : ''}`}>
              {!mine && <Avatar idx={seat ?? 0} name={m.name} size={28} />}
              <div className="bubble">
                {!mine && <b>{m.name}</b>}
                <span>{m.text}</span>
                <small>{hhmm(m.at)}</small>
              </div>
            </div>
          );
        })}
      </div>
      <div className="quick">
        {QUICK.map((q) => <button key={q} className="soft" onClick={() => send(q)}>{q}</button>)}
      </div>
      <form className="chat-in" onSubmit={(e) => { e.preventDefault(); send(text); }}>
        <input value={text} maxLength={200} placeholder="Повідомлення…" onChange={(e) => setText(e.target.value)} enterKeyHint="send" />
        <button className="primary" type="submit" disabled={!text.trim()}>Надіслати</button>
      </form>
    </div>
  );
}
