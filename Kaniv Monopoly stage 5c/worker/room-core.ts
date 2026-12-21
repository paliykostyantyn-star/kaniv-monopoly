// Чиста логіка кімнати: без мережі й сховища, щоб її можна було тестувати.
// Durable Object (worker/index.ts) лише зберігає RoomData і передає сюди повідомлення.
import { actingPlayer, createGame, reduce } from '../src/engine';
import type { Action, GameState } from '../src/engine';
import { botDecide, timeoutAction } from '../src/bot/bot';
import type { ChatMsg, ClientMsg, MemberView, RoomView } from './protocol';

const BOT_NAMES = ['Тарас', 'Оксана', 'Богдан', 'Соломія', 'Левко'];
export const MAX_PLAYERS = 6;
export const TURN_MS = 60_000;
export const QUICK_MS = 45 * 60_000;
export const BOT_MS = 700;
export const FAST_BOT_MS = 100;
export const ABSENT_MS = 15_000;
export const EXPIRE_MS = 12 * 3600_000;
export const LOG_TAIL = 60;
export const LOG_KEEP = 200;
export const MAX_PHOTO = 40_000;
export const CHAT_KEEP = 60;
export const CHAT_MAX = 200;
export const CHAT_GAP_MS = 600;
/** Скільки мс чекати ботам після ходу фішки, щоб гравці встигли побачити рух (крок ≈ 260 мс). */
export const STEP_MS = 260;

export interface Member {
  uid: string;            // публічний id (для чату); на відміну від key не секретний
  key: string;            // секретний ключ браузера; ніколи не передається іншим
  name: string;
  photo: string | null;
  isBot: boolean;
  connected: boolean;
  absentSince: number | null;
}

export interface RoomData {
  code: string;
  mode: 'lobby' | 'playing' | 'over';
  hostKey: string | null;
  members: Member[];
  settings: { quick: boolean; timer: boolean };
  game: GameState | null;
  deadline: number | null;
  deadlineKey: string;
  endsAt: number | null;
  botAt: number;
  touched: number;
  version: number;
  photoVer: number;
  chat: ChatMsg[];
  chatVer: number;
  chatSeq: number;
}

export interface Clock { now(): number }
export interface Rand { next(): number }

export type Out = { to: string | 'all'; msg: unknown };

const cleanName = (s: unknown, fallback: string) => {
  const t = typeof s === 'string' ? s.replace(/\s+/g, ' ').trim().slice(0, 16) : '';
  return t || fallback;
};
const okPhoto = (p: unknown): p is string =>
  typeof p === 'string' && p.startsWith('data:image/jpeg;base64,') && p.length <= MAX_PHOTO && /^[A-Za-z0-9+/=,:;\-a-z]*$/.test(p);

const int = (v: unknown) => typeof v === 'number' && Number.isInteger(v);
const side = (v: any) => {
  if (!v || typeof v !== 'object') return null;
  const props = Array.isArray(v.props) ? v.props : [];
  if (!int(v.cash) || !int(v.jailCards) || v.cash < 0 || v.jailCards < 0) return null;
  if (!props.every((x: unknown) => int(x))) return null;
  return { cash: v.cash as number, jailCards: v.jailCards as number, props: props as number[] };
};

/** Перевіряє дію від клієнта й повертає чистий об'єкт Action (або текст помилки). */
export function sanitizeAction(a: any, seat: number): Action | string {
  if (!a || typeof a !== 'object' || typeof a.type !== 'string') return 'Невірна дія';
  if (a.type === 'END_BY_TIME') return 'Невірна дія';
  if (a.player !== seat) return 'Це не ваш гравець';
  const p = seat;
  switch (a.type) {
    case 'ROLL': case 'BUY': case 'DECLINE': case 'PASS': case 'END_TURN':
    case 'JAIL_PAY': case 'JAIL_CARD': case 'PAY_DEBT': case 'BANKRUPT':
    case 'TRADE_ACCEPT': case 'TRADE_REJECT': case 'TRADE_CANCEL':
      return { type: a.type, player: p };
    case 'BID':
      if (!int(a.amount) || a.amount < 0 || a.amount > 1e6) return 'Невірна ставка';
      return { type: 'BID', player: p, amount: a.amount };
    case 'BUILD': case 'SELL_BUILDING': case 'MORTGAGE': case 'UNMORTGAGE':
      if (!int(a.pos) || a.pos < 1 || a.pos > 40) return 'Невірне поле';
      return { type: a.type, player: p, pos: a.pos };
    case 'TRADE_OFFER': {
      const give = side(a.give), get = side(a.get);
      if (!give || !get || !int(a.to)) return 'Невірна пропозиція';
      return { type: 'TRADE_OFFER', player: p, to: a.to, give, get };
    }
  }
  return 'Невідома дія';
}

export class RoomCore {
  data: RoomData;
  /** true, якщо після виклику треба зберегти data. */
  dirty = false;
  private lastChat = new Map<string, number>();
  private movePause = 0;

  constructor(data: RoomData | null, private clock: Clock, private rand: Rand = { next: Math.random }) {
    this.data = data ?? {
      code: '', mode: 'lobby', hostKey: null, members: [],
      settings: { quick: false, timer: true }, game: null,
      deadline: null, deadlineKey: '', endsAt: null, botAt: 0,
      touched: clock.now(), version: 0, photoVer: 0, chat: [], chatVer: 0, chatSeq: 0,
    };
  }

  static create(code: string, clock: Clock, rand?: Rand) {
    const r = new RoomCore(null, clock, rand);
    r.data.code = code;
    r.touch();
    return r;
  }

  private newUid() { return Math.floor(this.rand.next() * 36 ** 6).toString(36).padStart(6, '0'); }
  private touch() { this.data.touched = this.clock.now(); this.data.version++; this.dirty = true; }
  private memberIdx(key: string) { return this.data.members.findIndex((m) => !m.isBot && m.key === key); }
  private humans() { return this.data.members.filter((m) => !m.isBot); }
  get expired() { return this.clock.now() - this.data.touched > EXPIRE_MS; }
  get anyConnected() { return this.data.members.some((m) => !m.isBot && m.connected); }

  // ───────────── Вхід і відключення ─────────────

  /** Виклик, коли сокет відкрився з відомим ключем: позначає присутність. */
  connect(key: string): Out[] {
    const i = this.memberIdx(key);
    if (i >= 0) {
      const m = this.data.members[i];
      m.connected = true; m.absentSince = null;
      this.touch();
    }
    return this.broadcast();
  }

  disconnect(key: string): Out[] {
    const i = this.memberIdx(key);
    if (i < 0) return [];
    const d = this.data;
    const m = d.members[i];
    m.connected = false;
    m.absentSince = this.clock.now();
    if (d.mode === 'lobby') this.afterLobbyLeave(i);
    this.touch();
    return this.broadcast();
  }

  private afterLobbyLeave(_i: number) {
    // У лобі від'єднаний гравець лишається місце на ABSENT_MS (оновлення сторінки), далі видаляється в tick.
  }

  private removeLobbyMember(i: number) {
    const d = this.data;
    d.photoVer++;
    const [gone] = d.members.splice(i, 1);
    if (gone.key === d.hostKey) {
      const next = d.members.find((m) => !m.isBot && m.connected) ?? d.members.find((m) => !m.isBot);
      d.hostKey = next ? next.key : null;
    }
  }

  // ───────────── Повідомлення від клієнта ─────────────

  handle(key: string, raw: unknown): Out[] {
    const msg = raw as ClientMsg;
    const d = this.data;
    const err = (message: string): Out[] => [{ to: key, msg: { t: 'error', message } }];
    if (!msg || typeof msg !== 'object' || typeof (msg as any).t !== 'string') return err('Невірне повідомлення');
    if (msg.t === 'ping') return [{ to: key, msg: { t: 'pong' } }];

    if (msg.t === 'join') return this.join(key, msg);
    const i = this.memberIdx(key);
    if (i < 0) return err('Спершу приєднайтесь до кімнати');
    const me = d.members[i];
    me.connected = true; me.absentSince = null;
    const isHost = d.hostKey === key;

    switch (msg.t) {
      case 'photo':
        if (!okPhoto(msg.photo)) return err('Фото завелике або невірного формату');
        me.photo = msg.photo; d.photoVer++; this.touch(); return this.broadcast();
      case 'rename':
        if (d.mode !== 'lobby') return err('Змінити ім’я можна лише в лобі');
        me.name = cleanName(msg.name, me.name); this.touch(); return this.broadcast();
      case 'chat': {
        const text = typeof msg.text === 'string' ? msg.text.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, CHAT_MAX) : '';
        if (!text) return err('Порожнє повідомлення');
        const now = this.clock.now();
        if (now - (this.lastChat.get(key) ?? 0) < CHAT_GAP_MS) return err('Надто швидко — зачекайте секунду');
        this.lastChat.set(key, now);
        d.chat.push({ id: ++d.chatSeq, uid: me.uid, name: me.name, text, at: now });
        if (d.chat.length > CHAT_KEEP) d.chat.splice(0, d.chat.length - CHAT_KEEP);
        d.chatVer++;
        this.touch(); return this.broadcast();
      }
      case 'leave':
        if (d.mode === 'lobby') this.removeLobbyMember(i);
        else { me.connected = false; me.absentSince = this.clock.now() - ABSENT_MS; }
        this.touch(); return this.broadcast();
      case 'settings':
        if (!isHost) return err('Налаштування змінює лише господар кімнати');
        if (d.mode !== 'lobby') return err('Гра вже триває');
        if (typeof msg.quick === 'boolean') d.settings.quick = msg.quick;
        if (typeof msg.timer === 'boolean') d.settings.timer = msg.timer;
        this.touch(); return this.broadcast();
      case 'addBot': {
        if (!isHost) return err('Лише господар додає ботів');
        if (d.mode !== 'lobby') return err('Гра вже триває');
        if (d.members.length >= MAX_PLAYERS) return err('За столом уже 6 гравців');
        const used = new Set(d.members.map((m) => m.name));
        const name = BOT_NAMES.find((n) => !used.has(n)) ?? `Бот ${d.members.length}`;
        d.photoVer++;
        d.members.push({ uid: this.newUid(), key: `bot${d.version}${d.members.length}`, name, photo: null, isBot: true, connected: true, absentSince: null });
        this.touch(); return this.broadcast();
      }
      case 'removeSeat': {
        if (!isHost) return err('Лише господар прибирає місця');
        if (d.mode !== 'lobby') return err('Гра вже триває');
        if (!int(msg.seat) || msg.seat < 0 || msg.seat >= d.members.length) return err('Немає такого місця');
        if (d.members[msg.seat].key === key) return err('Себе прибрати не можна');
        this.removeLobbyMember(msg.seat); this.touch(); return this.broadcast();
      }
      case 'start': {
        if (!isHost) return err('Лише господар починає гру');
        if (d.mode !== 'lobby') return err('Гра вже триває');
        // відключені люди не потрапляють за стіл
        d.members = d.members.filter((m) => m.isBot || m.connected);
        if (d.members.length < 2) return err('Для гри потрібно щонайменше 2 гравці — додайте бота або друга');
        this.startGame();
        return this.broadcast();
      }
      case 'action': {
        if (d.mode !== 'playing' || !d.game) return err('Гра ще не почалась');
        const seat = i; // місце = індекс у members
        const a = sanitizeAction(msg.action, seat);
        if (typeof a === 'string') return err(a);
        return this.applyAction(a, key);
      }
    }
    return err('Невідома команда');
  }

  private join(key: string, msg: { name: string; photo?: string }): Out[] {
    const d = this.data;
    const err = (message: string): Out[] => [{ to: key, msg: { t: 'error', message } }];
    if (typeof key !== 'string' || key.length < 8 || key.length > 64) return err('Невірний ключ');
    const i = this.memberIdx(key);
    if (i >= 0) {
      const m = d.members[i];
      m.connected = true; m.absentSince = null;
      if (msg.name && d.mode === 'lobby') m.name = cleanName(msg.name, m.name);
      if (okPhoto(msg.photo)) { m.photo = msg.photo; d.photoVer++; }
      this.touch(); return this.broadcast();
    }
    if (d.mode !== 'lobby') return err('Гра вже триває');
    if (d.members.length >= MAX_PLAYERS) return err('За столом уже 6 гравців');
    d.members.push({
      uid: this.newUid(), key, name: cleanName(msg.name, `Гравець ${d.members.length + 1}`),
      photo: okPhoto(msg.photo) ? msg.photo : null, isBot: false, connected: true, absentSince: null,
    });
    if (!d.hostKey) d.hostKey = key;
    d.photoVer++;
    this.touch();
    return this.broadcast();
  }

  private startGame() {
    const d = this.data;
    const names = d.members.map((m) => m.name);
    const seed = (this.rand.next() * 2 ** 31) >>> 0;
    // Випадковий порядок ходів: перетасувати місця (стабільно для сервера)
    d.game = createGame(names, {
      seed,
      botFlags: d.members.map((m) => m.isBot),
      config: { quickMode: d.settings.quick },
    });
    d.photoVer++;
    d.mode = 'playing';
    d.endsAt = d.settings.quick ? this.clock.now() + QUICK_MS : null;
    d.deadlineKey = '';
    d.deadline = null;
    d.botAt = this.clock.now() + BOT_MS;
    this.syncDeadline();
    this.touch();
  }

  private actingKey(g: GameState) {
    const who = actingPlayer(g);
    return `${g.turn}|${g.phase}|${who}|${g.trade ? 1 : 0}|${g.auction?.highBid ?? ''}|${g.players[g.current]?.pos}`;
  }

  /** Оновлює відлік часу на хід, коли змінився «хто діє». */
  private syncDeadline() {
    const d = this.data;
    const g = d.game;
    if (!g || g.phase === 'game_over') { d.deadline = null; d.deadlineKey = ''; return; }
    const k = this.actingKey(g);
    if (k !== d.deadlineKey) {
      d.deadlineKey = k;
      d.deadline = d.settings.timer ? this.clock.now() + TURN_MS : null;
    }
  }

  private applyAction(a: Action, _key: string): Out[] {
    const d = this.data;
    this.movePause = 0;
    const r = this.step(a);
    d.botAt = Math.max(d.botAt, this.clock.now() + this.movePause);
    if (r) return [{ to: _key, msg: { t: 'error', message: r } }];
    return this.broadcast();
  }

  /** Застосовує дію до гри. Повертає текст помилки або null. */
  private step(a: Action): string | null {
    const d = this.data;
    if (!d.game) return 'Немає гри';
    let res;
    try { res = reduce(d.game, a); } catch { return 'Помилка в правилах'; }
    if (res.error) return res.error;
    for (const e of res.events) {
      if (e.type !== 'move') continue;
      const dist = (((Number(e.to) - Number(e.from)) % 40) + 40) % 40;
      this.movePause = Math.max(this.movePause, dist >= 1 && dist <= 12 ? dist * STEP_MS + 900 : 1100);
    }
    d.game = res.state;
    if (d.game.log.length > LOG_KEEP) d.game.log = d.game.log.slice(-LOG_KEEP);
    if (d.game.phase === 'game_over') { d.mode = 'over'; d.deadline = null; }
    else this.syncDeadline();
    this.touch();
    return null;
  }

  // ───────────── Годинник: боти, таймер, відсутні ─────────────

  /** Робить усе, що настало за часом. Повертає що розіслати. */
  tick(): Out[] {
    const d = this.data;
    const now = this.clock.now();
    let changed = false;
    if (d.mode === 'lobby') {
      for (let i = d.members.length - 1; i >= 0; i--) {
        const m = d.members[i];
        if (!m.isBot && !m.connected && m.absentSince !== null && now - m.absentSince >= ABSENT_MS) { this.removeLobbyMember(i); changed = true; }
      }
    }
    if (d.mode === 'playing' && d.game && this.anyConnected) {
      if (d.endsAt !== null && now >= d.endsAt) {
        const r = this.step({ type: 'END_BY_TIME' });
        if (!r) changed = true;
      } else if (now >= d.botAt) {
        this.movePause = 0;
        const g = d.game;
        const who = actingPlayer(g);
        if (who !== null) {
          const m = d.members[who];
          const absent = !m.isBot && !m.connected && m.absentSince !== null && now - m.absentSince >= ABSENT_MS;
          if (m.isBot || absent) {
            const humansAlive = d.members.some((x, idx) => !x.isBot && !g.players[idx].bankrupt && x.connected);
            let a: Action | null = null;
            try { a = botDecide(g, who, 'normal'); } catch { a = null; }
            let err = a ? this.step(a) : 'нема дії';
            if (err) {
              const t = timeoutAction(g);
              err = t ? this.step(t) : 'нема дії';
            }
            d.botAt = now + (err ? 2000 : Math.max(humansAlive ? BOT_MS : FAST_BOT_MS, humansAlive ? this.movePause : 0));
            if (!err) changed = true;
          } else if (d.deadline !== null && now >= d.deadline) {
            const t = timeoutAction(g);
            const err = t ? this.step(t) : 'нема дії';
            d.botAt = now + Math.max(BOT_MS, this.movePause);
            if (!err) changed = true; else d.deadline = now + 5000;
          }
        }
      }
    }
    if (changed) { this.touch(); return this.broadcast(); }
    return [];
  }

  /** Коли наступного разу викликати tick (мс від епохи) або null, якщо будити не треба. */
  nextAlarm(): number | null {
    const d = this.data;
    const now = this.clock.now();
    const c: number[] = [];
    if (d.mode === 'lobby') {
      for (const m of d.members) if (!m.isBot && !m.connected && m.absentSince !== null) c.push(m.absentSince + ABSENT_MS);
    }
    if (d.mode === 'playing' && d.game && this.anyConnected) {
      c.push(Math.max(d.botAt, now + 50));
      if (d.deadline !== null) c.push(d.deadline);
      if (d.endsAt !== null) c.push(d.endsAt);
      for (const m of d.members) if (!m.isBot && !m.connected && m.absentSince !== null) c.push(m.absentSince + ABSENT_MS);
    }
    c.push(d.touched + EXPIRE_MS + 1000);
    const min = Math.min(...c);
    return Math.max(min, now + 50);
  }

  // ───────────── Вигляд для клієнта ─────────────

  private broadcast(): Out[] { return [{ to: 'all', msg: null }]; }

  /** sentPhotoVer — версія фото, яку цей клієнт уже має (фото важкі, шлемо лише коли змінились). */
  viewFor(key: string | null, sentPhotoVer = -1, sentChatVer = -1): RoomView {
    const d = this.data;
    const idx = key ? this.memberIdx(key) : -1;
    const g = d.game;
    const members: MemberView[] = d.members.map((m, seat) => ({
      seat, uid: m.uid, name: m.name, isBot: m.isBot, connected: m.isBot ? true : m.connected,
      host: !m.isBot && m.key === d.hostKey, me: seat === idx,
    }));
    const photos: Record<string, string> = {};
    d.members.forEach((m, seat) => { if (m.photo) photos[`p${seat}`] = m.photo; });
    let game: GameState | null = null;
    if (g) {
      game = { ...g, rng: 0, decks: { chance: [], chest: [] }, log: g.log.slice(-LOG_TAIL) };
    }
    return {
      t: 'state', code: d.code, mode: d.mode, members, settings: d.settings,
      you: idx >= 0 ? idx : null,
      isHost: idx >= 0 && d.members[idx].key === d.hostKey,
      game, logTotal: g?.seq ?? 0, serverNow: this.clock.now(),
      deadline: d.deadline, endsAt: d.endsAt, version: d.version, chatVer: d.chatVer, chat: d.chatVer === sentChatVer ? undefined : d.chat, photoVer: d.photoVer, photos: d.photoVer === sentPhotoVer ? undefined : photos,
    };
  }
}
