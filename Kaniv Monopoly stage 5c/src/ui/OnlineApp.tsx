import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ChangeEvent } from 'react';
import { actingPlayer } from '../engine';
import type { Action } from '../engine';
import GameScreen from './GameScreen';
import { Avatar } from './bits';
import { PhotosContext } from './ctx';
import type { ChatCtl, Controller, PhotosCtx } from './ctx';
import { ChatPanel } from './Chat';
import { avatarFromFile, avatarStore } from './media';
import { inviteLink, myName, saveMyName, saveRoom, setUrlCode, useRoom } from './online';

interface Props { code: string; creator?: boolean; onExit: () => void }

export default function OnlineApp({ code, creator, onExit }: Props) {
  const room = useRoom(code);
  const { view, connected } = room;
  const [toast, setToast] = useState<string | null>(null);
  const tt = useRef<number | undefined>(undefined);
  const showToast = useCallback((m: string) => {
    setToast(m); clearTimeout(tt.current); tt.current = window.setTimeout(() => setToast(null), 2600);
  }, []);
  useEffect(() => { if (room.error) showToast(room.error.message); }, [room.error, showToast]);

  // Той, хто створив кімнату, одразу сідає за стіл під своїм іменем і фото з головного екрана
  const autoJoined = useRef(false);
  useEffect(() => {
    if (!creator || autoJoined.current || !view || !connected || view.you !== null || view.mode !== 'lobby') return;
    autoJoined.current = true;
    let name = myName();
    if (!name) { try { name = String((JSON.parse(localStorage.getItem('kaniv:names') || '[]') as string[])[0] ?? ''); } catch { /* */ } }
    const photo = avatarStore.get()['p0'];
    room.send({ t: 'join', name: name.trim() || 'Господар', photo: photo?.startsWith('data:image/jpeg') ? photo : undefined });
  }, [creator, view, connected, room]);

  // Запам'ятовуємо кімнату, щоб на головній було «Продовжити онлайн-гру»
  useEffect(() => {
    if (!view) return;
    if (view.you !== null && view.mode !== 'over') saveRoom(code);
    if (view.mode === 'over') saveRoom(null);
  }, [view?.mode, view?.you, code]);

  // Чат: непрочитані рахуємо за id останнього прочитаного повідомлення
  const [readId, setReadId] = useState<number | null>(null);
  const myUid = view?.members.find((m) => m.me)?.uid ?? null;
  const lastId = room.chat.at(-1)?.id ?? 0;
  useEffect(() => { if (readId === null && view) setReadId(lastId); }, [view, readId, lastId]);
  const chatCtl: ChatCtl = useMemo(() => ({
    messages: room.chat,
    unread: readId === null ? 0 : room.chat.filter((m) => m.id > readId && m.uid !== myUid).length,
    myUid,
    seatOf: (uid) => view?.members.find((m) => m.uid === uid)?.seat ?? null,
    send: (text) => room.send({ t: 'chat', text }),
    markRead: () => setReadId(lastId),
  }), [room.chat, readId, myUid, view, lastId, room.send]);

  // Годинник для таймерів
  const [, setTick] = useState(0);
  useEffect(() => {
    if (view?.mode !== 'playing') return;
    const t = window.setInterval(() => setTick((x) => x + 1), 500);
    return () => clearInterval(t);
  }, [view?.mode]);

  const leave = useCallback(() => {
    if (view?.you !== null && view?.mode === 'lobby') { room.send({ t: 'leave' }); saveRoom(null); }
    if (view?.mode === 'over') saveRoom(null);
    setUrlCode(null);
    onExit();
  }, [view?.you, view?.mode, room, onExit]);

  const photosCtx: PhotosCtx = useMemo(() => ({
    photos: room.photos, online: true,
    setMyPhoto: (d: string) => room.send({ t: 'photo', photo: d }),
  }), [room.photos, room.send]);

  if (room.notFound) {
    return <Notice title="Кімнату не знайдено" text="Можливо, посилання застаріло (кімнати зникають за кілька годин без гри) або в коді помилка. Попросіть друга створити нову." onBack={leave} />;
  }
  if (!view) return <Notice title="Підключення…" text={connected ? 'Ще мить.' : 'З’єднуємось із кімнатою.'} />;

  if (view.you === null && view.mode !== 'lobby') {
    return <Notice title="Гра вже триває" text="Приєднатись до гри, яка почалась, можуть лише ті, хто був у кімнаті з самого початку." onBack={leave} />;
  }

  if (view.you === null) {
    return <PhotosContext.Provider value={photosCtx}><Join code={code} room={room} onBack={leave} /></PhotosContext.Provider>;
  }

  if (view.mode === 'lobby') {
    return <PhotosContext.Provider value={photosCtx}><Lobby code={code} room={room} onLeave={leave} toast={toast} chat={chatCtl} /></PhotosContext.Provider>;
  }

  const g = view.game!;
  const now = Date.now() + room.offset;
  const secondsLeft = view.deadline !== null && g.phase !== 'game_over' ? Math.max(0, Math.min(60, Math.ceil((view.deadline - now) / 1000))) : null;
  const quickLeft = view.endsAt !== null && g.phase !== 'game_over' ? Math.max(0, Math.ceil((view.endsAt - now) / 1000)) : null;
  const c: Controller = {
    game: g, who: actingPlayer(g), me: view.you!, online: true, drag: true,
    apply: (a: Action) => { room.send({ t: 'action', action: a }); return true; },
    getGame: () => g,
    secondsLeft, quickLeft, toast, showToast,
    setPaused: () => { /* в онлайні гра не ставиться на паузу */ },
    quit: leave, connected, chat: chatCtl,
  };
  return <PhotosContext.Provider value={photosCtx}><GameScreen c={c} /></PhotosContext.Provider>;
}

function Notice({ title, text, onBack }: { title: string; text: string; onBack?: () => void }) {
  return (
    <div className="menu center">
      <h1>{title}</h1>
      <p className="lead">{text}</p>
      {onBack && <button className="primary wide big" onClick={onBack}>На головну</button>}
    </div>
  );
}

/** Вхід за посиланням: ім'я й фото, без реєстрації. */
function Join({ code, room, onBack }: { code: string; room: ReturnType<typeof useRoom>; onBack: () => void }) {
  const [name, setName] = useState(myName());
  const [photo, setPhoto] = useState<string | null>(null);
  const onFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0]; e.target.value = '';
    if (f) setPhoto(await avatarFromFile(f));
  };
  const v = room.view!;
  const host = v.members.find((m) => m.host);
  return (
    <div className="menu">
      <p className="eyebrow">Запрошення до гри</p>
      <h1>Канівська монополія</h1>
      <p className="lead">{host ? `${host.name} кличе вас за стіл.` : 'Вас кличуть за стіл.'} Реєстрація не потрібна — лише ім’я.</p>
      <section className="card">
        <div className="prow2">
          <label className="photopick" title="Додати фото">
            <PhotoCircle photo={photo} name={name || '?'} size={64} />
            <span className="cam" aria-hidden>＋</span>
            <input type="file" accept="image/*" hidden onChange={onFile} />
          </label>
          <input value={name} maxLength={16} placeholder="Ваше ім’я" onChange={(e) => setName(e.target.value)} autoFocus />
        </div>
        <p className="hint">У кімнаті {code}: {v.members.map((m) => m.name).join(', ') || 'поки нікого'}. Місць: {v.members.length} із 6.</p>
      </section>
      <button className="primary wide big" disabled={!name.trim()} onClick={() => {
        saveMyName(name.trim());
        room.send({ t: 'join', name: name.trim(), photo: photo ?? undefined });
      }}>Приєднатись</button>
      <button className="wide soft" onClick={onBack}>Не зараз</button>
    </div>
  );
}

function PhotoCircle({ photo, name, size }: { photo: string | null; name: string; size: number }) {
  if (photo) return <img src={photo} alt="" width={size} height={size} style={{ borderRadius: '50%', objectFit: 'cover', width: size, height: size, display: 'block' }} />;
  return <Avatar idx={0} name={name} size={size} />;
}

function Lobby({ code, room, onLeave, toast, chat }: { code: string; room: ReturnType<typeof useRoom>; onLeave: () => void; toast: string | null; chat: ChatCtl }) {
  const v = room.view!;
  const link = inviteLink(code);
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try { await navigator.clipboard.writeText(link); setCopied(true); setTimeout(() => setCopied(false), 1800); } catch { /* */ }
  };
  const share = async () => {
    const data = { title: 'Канівська монополія', text: 'Грай зі мною в Канівську монополію — без реєстрації:', url: link };
    if (navigator.share) { try { await navigator.share(data); return; } catch { /* скасовано */ } }
    copy();
  };
  const onFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0]; e.target.value = '';
    if (f) room.send({ t: 'photo', photo: await avatarFromFile(f) });
  };
  const humans = v.members.filter((m) => !m.isBot).length;
  return (
    <div className="menu">
      <p className="eyebrow">Кімната</p>
      <h1 className="roomcode">{code}</h1>
      <p className="lead">{v.isHost ? 'Надішліть другу посилання — він зайде без реєстрації.' : 'Чекаємо, поки господар почне гру.'}</p>

      <section className="card">
        <div className="invite">
          <input readOnly value={link} onFocus={(e) => e.currentTarget.select()} aria-label="Посилання-запрошення" />
        </div>
        <div className="row" style={{ marginTop: 10 }}>
          <button className="primary" onClick={share}>Поділитись</button>
          <button className="soft" onClick={copy}>{copied ? 'Скопійовано ✓' : 'Копіювати'}</button>
        </div>
        <p className="hint">Або назвіть код <b>{code}</b>: друг вводить його на головній у «Приєднатись за кодом».</p>
        {!room.connected && <p className="hint warn">Немає зв’язку — відновлюємо…</p>}
      </section>

      <section className="card">
        <div className="card-head"><h2>За столом {v.members.length} з 6</h2></div>
        {v.members.map((m) => (
          <div className="prow2" key={m.seat}>
            {m.me ? (
              <label className="photopick" title="Змінити фото">
                <Avatar idx={m.seat} name={m.name} size={52} />
                <span className="cam" aria-hidden>＋</span>
                <input type="file" accept="image/*" hidden onChange={onFile} />
              </label>
            ) : <Avatar idx={m.seat} name={m.name} size={52} />}
            {m.me
              ? <input className="pname-in" defaultValue={m.name} maxLength={16} aria-label="Ваше ім’я"
                  onBlur={(e) => { const n = e.target.value.trim(); if (n && n !== m.name) { saveMyName(n); room.send({ t: 'rename', name: n }); } }} />
              : <span className="pname">{m.name}</span>}
            <span className="tag">{m.isBot ? 'бот' : m.host ? 'господар' : m.connected ? 'онлайн' : 'вийшов'}</span>
            {v.isHost && !m.me ? <button className="icon-btn" onClick={() => room.send({ t: 'removeSeat', seat: m.seat })} aria-label="Прибрати">−</button> : <span className="icon-btn ph" />}
          </div>
        ))}
        {v.isHost && v.members.length < 6 && <button className="link-btn" onClick={() => room.send({ t: 'addBot' })}>+ Додати бота</button>}
      </section>

      {v.isHost ? (
        <>
          <section className="card">
            <label className="switch-row">
              <span><b>Швидка гра</b><small>45 хвилин, кожен отримує по 2 поля. Будувати — лише з повним набором.</small></span>
              <input type="checkbox" checked={v.settings.quick} onChange={(e) => room.send({ t: 'settings', quick: e.target.checked })} />
            </label>
            <label className="switch-row">
              <span><b>Таймер ходу</b><small>60 секунд на хід; якщо не встигли — хід робиться автоматично.</small></span>
              <input type="checkbox" checked={v.settings.timer} onChange={(e) => room.send({ t: 'settings', timer: e.target.checked })} />
            </label>
          </section>
          <button className="primary wide big" disabled={v.members.length < 2} onClick={() => room.send({ t: 'start' })}>
            {v.members.length < 2 ? 'Чекаємо друга…' : humans < 2 ? 'Почати з ботами' : 'Почати гру'}
          </button>
        </>
      ) : (
        <section className="card"><p className="hint" style={{ margin: 0 }}>Гра: {v.settings.quick ? 'швидка, 45 хвилин' : 'класична'}, таймер ходу {v.settings.timer ? 'увімкнено' : 'вимкнено'}.</p></section>
      )}
      <section className="card">
        <div className="card-head"><h2>Чат</h2></div>
        <ChatPanel chat={chat} compact />
      </section>
      <button className="wide soft" onClick={onLeave}>Вийти з кімнати</button>
      {toast && <div className="toast">{toast}</div>}
    </div>
  );
}
