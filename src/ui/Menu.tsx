import { useState } from 'react';
import type { ChangeEvent } from 'react';
import { Avatar } from './bits';
import { BOT_NAMES } from './art';
import { avatarFromFile, avatarStore } from './media';
import type { Session, Settings } from './useSession';

export interface OnlineProps {
  busy: boolean; error: string | null; savedRoom: string | null;
  onInvite: () => void; onJoin: (code: string) => void; onContinue: (code: string) => void;
}
interface Props { saved: Session | null; onStart: (s: Settings) => void; onResume: (s: Session) => void; online: OnlineProps }

const loadNames = (): string[] => {
  try {
    const n = JSON.parse(localStorage.getItem('kaniv:names') || 'null');
    if (Array.isArray(n) && n.length >= 2 && n.length <= 6) return n.map(String);
  } catch { /* ignore */ }
  return ['', BOT_NAMES[0], BOT_NAMES[1]];
};

/** Кружок з фото: натискання відкриває камеру або галерею телефона. */
export function PhotoPick({ idx, name, size = 52, onPhoto }: { idx: number; name: string; size?: number; onPhoto?: (dataUrl: string) => void }) {
  const onFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f) return;
    const d = await avatarFromFile(f);
    if (onPhoto) onPhoto(d); else avatarStore.set(`p${idx}`, d);
  };
  return (
    <label className="photopick" title="Додати фото">
      <Avatar idx={idx} name={name || '?'} size={size} />
      <span className="cam" aria-hidden>＋</span>
      <input type="file" accept="image/*" hidden onChange={onFile} />
    </label>
  );
}

export default function Menu({ saved, onStart, onResume, online }: Props) {
  const [code, setCode] = useState('');
  const [names, setNames] = useState<string[]>(loadNames);
  const [quick, setQuick] = useState(false);
  const [timer, setTimer] = useState(true);
  const [drag, setDrag] = useState(true);

  const setName = (i: number, v: string) => setNames(names.map((n, k) => (k === i ? v : n)));
  const addPlayer = () => setNames([...names, BOT_NAMES[(names.length - 1) % BOT_NAMES.length]]);
  const removePlayer = (i: number) => {
    setNames(names.filter((_, k) => k !== i));
  };
  const bulk = async (e: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []).slice(0, names.length);
    e.target.value = '';
    for (let i = 0; i < files.length; i++) avatarStore.set(`p${i}`, await avatarFromFile(files[i]));
  };

  return (
    <div className="menu">
      <p className="eyebrow">Настільна гра</p>
      <h1>Канівська монополія</h1>
      <p className="lead">Купуйте Канів, будуйте й торгуйтесь. Проти комп'ютера, без реєстрації.</p>

      {saved && <button className="primary wide big" onClick={() => onResume(saved)}>Продовжити збережену гру</button>}

      <section className="card">
        <div className="card-head">
          <h2>Гравці</h2>
          <label className="link">
            Фото для всіх
            <input type="file" accept="image/*" multiple hidden onChange={bulk} />
          </label>
        </div>
        {names.map((n, i) => (
          <div className="prow2" key={i}>
            <PhotoPick idx={i} name={n || (i === 0 ? 'Ви' : '')} />
            <input
              value={n}
              maxLength={16}
              placeholder={i === 0 ? 'Ваше ім’я' : 'Ім’я суперника'}
              onChange={(e) => setName(i, e.target.value)}
            />
            <span className="tag">{i === 0 ? 'ви' : 'бот'}</span>
            {i >= 2 ? <button className="icon-btn" onClick={() => removePlayer(i)} aria-label="Прибрати">−</button> : <span className="icon-btn ph" />}
          </div>
        ))}
        {names.length < 6 && <button className="link-btn" onClick={addPlayer}>+ Додати суперника</button>}
        <p className="hint">Торкніться кружка, щоб зробити фото або вибрати з галереї.</p>
      </section>

      <section className="card">
        <label className="switch-row">
          <span><b>Швидка гра</b><small>45 хвилин, кожен отримує по 2 поля. Будувати — лише з повним набором.</small></span>
          <input type="checkbox" checked={quick} onChange={(e) => setQuick(e.target.checked)} />
        </label>
        <label className="switch-row">
          <span><b>Таймер ходу</b><small>60 секунд на хід.</small></span>
          <input type="checkbox" checked={timer} onChange={(e) => setTimer(e.target.checked)} />
        </label>
        <label className="switch-row">
          <span><b>Переносити фішку самому</b><small>Після кидка перетягніть свою фішку на потрібне поле. Помилку гра не пропустить.</small></span>
          <input type="checkbox" checked={drag} onChange={(e) => setDrag(e.target.checked)} />
        </label>
      </section>

      <button className="primary wide big" onClick={() => {
        localStorage.setItem('kaniv:names', JSON.stringify(names));
        onStart({ names, quick, timer, drag });
      }}>Нова гра</button>

      <section className="card online">
        <div className="card-head"><h2>Грати з друзями</h2></div>
        <p className="hint" style={{ marginTop: 0 }}>Створіть кімнату й надішліть другу посилання. Реєстрація не потрібна.</p>
        {online.savedRoom && <button className="primary wide" onClick={() => online.onContinue(online.savedRoom!)}>Продовжити онлайн-гру ({online.savedRoom})</button>}
        <button className="wide soft" disabled={online.busy} onClick={online.onInvite}>{online.busy ? 'Створюємо кімнату…' : 'Запросити друга на гру'}</button>
        <div className="joinrow">
          <input value={code} maxLength={5} placeholder="Код кімнати" autoCapitalize="characters" autoCorrect="off"
            onChange={(e) => setCode(e.target.value.toUpperCase())} onKeyDown={(e) => e.key === 'Enter' && online.onJoin(code)} />
          <button onClick={() => online.onJoin(code)} disabled={code.trim().length < 5}>Приєднатись за кодом</button>
        </div>
        {online.error && <p className="hint warn">{online.error}</p>}
      </section>
    </div>
  );
}
