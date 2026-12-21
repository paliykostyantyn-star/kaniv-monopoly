import { useCallback, useEffect, useRef, useState } from 'react';
import type { ChatMsg, ClientMsg, RoomView } from '../../worker/protocol';

const KEY = 'kaniv:key';
const ROOM = 'kaniv:room';
const MYNAME = 'kaniv:myname';

/** Ключ браузера: це і є «акаунт» гравця. Без реєстрації. Зберігається в цьому браузері. */
export function getKey(): string {
  try {
    let k = localStorage.getItem(KEY);
    if (!k || k.length < 8) { k = crypto.randomUUID(); localStorage.setItem(KEY, k); }
    return k;
  } catch { return (window as unknown as { __k?: string }).__k ??= crypto.randomUUID(); }
}
export const savedRoom = (): string | null => { try { return localStorage.getItem(ROOM); } catch { return null; } };
export const saveRoom = (code: string | null) => { try { code ? localStorage.setItem(ROOM, code) : localStorage.removeItem(ROOM); } catch { /* */ } };
export const myName = (): string => { try { return localStorage.getItem(MYNAME) ?? ''; } catch { return ''; } };
export const saveMyName = (n: string) => { try { localStorage.setItem(MYNAME, n); } catch { /* */ } };

export const normCode = (s: string) => s.toUpperCase().replace(/[^A-Z2-9]/g, '').slice(0, 5);
export const inviteLink = (code: string) => `${location.origin}/?room=${code}`;

/** Достає код кімнати з адреси ?room=XXXXX. */
export function codeFromUrl(): string | null {
  const c = normCode(new URLSearchParams(location.search).get('room') ?? '');
  return c.length === 5 ? c : null;
}
export function setUrlCode(code: string | null) {
  const u = new URL(location.href);
  if (code) u.searchParams.set('room', code); else u.searchParams.delete('room');
  history.replaceState(null, '', u.pathname + u.search);
}

export async function createRoom(): Promise<string> {
  const r = await fetch('/api/room', { method: 'POST' });
  if (!r.ok) throw new Error('Не вдалося створити кімнату. Перевірте інтернет і спробуйте ще раз.');
  const j = await r.json() as { code?: string };
  if (!j.code) throw new Error('Не вдалося створити кімнату.');
  return j.code;
}

export interface RoomConn {
  view: RoomView | null;
  photos: Record<string, string>;
  chat: ChatMsg[];
  connected: boolean;
  notFound: boolean;
  offset: number;                       // serverNow − Date.now()
  send: (m: ClientMsg) => void;
  error: { message: string; n: number } | null;
}

/** З'єднання з кімнатою: автоматичне перепідключення, ключ браузера, фото окремо від стану. */
export function useRoom(code: string): RoomConn {
  const [view, setView] = useState<RoomView | null>(null);
  const [photos, setPhotos] = useState<Record<string, string>>({});
  const [chat, setChat] = useState<ChatMsg[]>([]);
  const [connected, setConnected] = useState(false);
  const [notFound, setNotFound] = useState(false);
  const [error, setError] = useState<RoomConn['error']>(null);
  const [offset, setOffset] = useState(0);
  const ws = useRef<WebSocket | null>(null);
  const photoVer = useRef(-1);

  useEffect(() => {
    let closed = false;
    let retry = 0;
    let timer: number | undefined;
    let ping: number | undefined;
    const key = getKey();

    const connect = () => {
      if (closed) return;
      const proto = location.protocol === 'https:' ? 'wss' : 'ws';
      const s = new WebSocket(`${proto}://${location.host}/ws/${code}?key=${encodeURIComponent(key)}`);
      ws.current = s;
      s.onopen = () => { retry = 0; setConnected(true); };
      s.onmessage = (e) => {
        let m: any;
        try { m = JSON.parse(e.data); } catch { return; }
        if (m.t === 'state') {
          if (m.photos) { setPhotos(m.photos); photoVer.current = m.photoVer; }
          if (m.chat) setChat(m.chat);
          setView(m);
          setOffset(m.serverNow - Date.now());
        } else if (m.t === 'error') {
          setError((p) => ({ message: m.message, n: (p?.n ?? 0) + 1 }));
        }
      };
      s.onclose = () => {
        setConnected(false);
        if (closed) return;
        // Кімнату могли видалити — перевіряємо, перш ніж ще раз пробувати
        fetch(`/api/room/${code}`).then((r) => r.json()).then((j: { exists?: boolean }) => {
          if (j.exists === false) setNotFound(true);
        }).catch(() => { /* офлайн: просто пробуємо знову */ });
        const delay = Math.min(8000, 700 * 2 ** retry++);
        timer = window.setTimeout(connect, delay);
      };
      s.onerror = () => { try { s.close(); } catch { /* */ } };
    };

    fetch(`/api/room/${code}`).then((r) => r.json()).then((j: { exists?: boolean }) => {
      if (j.exists === false) { setNotFound(true); return; }
      connect();
    }).catch(() => connect());

    ping = window.setInterval(() => { if (ws.current?.readyState === 1) ws.current.send('{"t":"ping"}'); }, 25000);
    const onVisible = () => { if (document.visibilityState === 'visible' && ws.current && ws.current.readyState > 1) { clearTimeout(timer); retry = 0; connect(); } };
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('online', onVisible);
    return () => {
      closed = true; clearTimeout(timer); clearInterval(ping);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('online', onVisible);
      try { ws.current?.close(); } catch { /* */ }
    };
  }, [code]);

  const send = useCallback((m: ClientMsg) => {
    if (ws.current?.readyState === 1) ws.current.send(JSON.stringify(m));
  }, []);

  return { view, photos, chat, connected, notFound, offset, send, error };
}
