import { DurableObject } from 'cloudflare:workers';
import { RoomCore } from './room-core';
import type { RoomData } from './room-core';

interface Env {
  ROOMS: DurableObjectNamespace<Room>;
  ASSETS: Fetcher;
}

const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // без O/0/I/1
const CODE_RE = /^[A-Z2-9]{5}$/;
const makeCode = () => {
  const b = crypto.getRandomValues(new Uint8Array(5));
  return Array.from(b, (x) => ALPHABET[x % ALPHABET.length]).join('');
};
const json = (o: unknown, status = 200) =>
  new Response(JSON.stringify(o), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const url = new URL(req.url);

    if (url.pathname === '/api/room' && req.method === 'POST') {
      for (let i = 0; i < 6; i++) {
        const code = makeCode();
        const stub = env.ROOMS.get(env.ROOMS.idFromName(code));
        if (await stub.init(code)) return json({ code });
      }
      return json({ error: 'Не вдалося створити кімнату, спробуйте ще раз' }, 503);
    }

    const m = url.pathname.match(/^\/api\/room\/([A-Za-z0-9]{5})$/);
    if (m && req.method === 'GET') {
      const code = m[1].toUpperCase();
      if (!CODE_RE.test(code)) return json({ exists: false });
      const stub = env.ROOMS.get(env.ROOMS.idFromName(code));
      return json(await stub.info());
    }

    const w = url.pathname.match(/^\/ws\/([A-Za-z0-9]{5})$/);
    if (w) {
      const code = w[1].toUpperCase();
      if (!CODE_RE.test(code)) return new Response('Кімнату не знайдено', { status: 404 });
      if (req.headers.get('Upgrade') !== 'websocket') return new Response('Потрібен WebSocket', { status: 426 });
      const stub = env.ROOMS.get(env.ROOMS.idFromName(code));
      return stub.fetch(req);
    }

    return new Response('Not found', { status: 404 });
  },
} satisfies ExportedHandler<Env>;

interface Attach { key: string; photoVer: number; chatVer: number }

/** Одна кімната = один Durable Object. Стан зберігається, тож переживає перезапуск. */
export class Room extends DurableObject<Env> {
  private core: RoomCore | null = null;

  private load(): RoomCore | null {
    if (this.core) return this.core;
    const data = this.ctx.storage.kv.get<RoomData>('room');
    if (!data) return null;
    this.core = new RoomCore(data, { now: () => Date.now() });
    return this.core;
  }

  private save(core: RoomCore) {
    if (core.dirty) { this.ctx.storage.kv.put('room', core.data); core.dirty = false; }
    const at = core.nextAlarm();
    if (at !== null) void this.ctx.storage.setAlarm(at);
  }

  async init(code: string): Promise<boolean> {
    if (this.load()) return false;
    this.core = RoomCore.create(code, { now: () => Date.now() });
    this.save(this.core);
    return true;
  }

  async info() {
    const c = this.load();
    if (!c) return { exists: false };
    return { exists: true, mode: c.data.mode, players: c.data.members.filter((m) => !m.isBot).length };
  }

  async fetch(req: Request): Promise<Response> {
    const core = this.load();
    if (!core) return new Response('Кімнату не знайдено', { status: 404 });
    const key = new URL(req.url).searchParams.get('key') ?? '';
    if (key.length < 8 || key.length > 64) return new Response('Невірний ключ', { status: 400 });

    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);
    this.ctx.acceptWebSocket(server);
    server.serializeAttachment({ key, photoVer: -1, chatVer: -1 } satisfies Attach);
    core.connect(key);
    this.dispatch(core, [{ to: 'all', msg: null }]);
    this.save(core);
    return new Response(null, { status: 101, webSocket: client });
  }

  async webSocketMessage(ws: WebSocket, message: string | ArrayBuffer) {
    const core = this.load();
    if (!core || typeof message !== 'string' || message.length > 120_000) return;
    const att = ws.deserializeAttachment() as Attach | null;
    if (!att) return;
    let data: unknown;
    try { data = JSON.parse(message); } catch { return; }
    const out = core.handle(att.key, data);
    this.dispatch(core, out);
    this.save(core);
  }

  async webSocketClose(ws: WebSocket) { this.gone(ws); }
  async webSocketError(ws: WebSocket) { this.gone(ws); }

  private gone(ws: WebSocket) {
    const core = this.load();
    const att = ws.deserializeAttachment() as Attach | null;
    if (!core || !att) return;
    // Інша вкладка з тим самим ключем ще може бути відкрита
    const still = this.ctx.getWebSockets().some((s) => s !== ws && (s.deserializeAttachment() as Attach | null)?.key === att.key && s.readyState === WebSocket.OPEN);
    if (still) return;
    const out = core.disconnect(att.key);
    this.dispatch(core, out);
    this.save(core);
  }

  async alarm() {
    const core = this.load();
    if (!core) return;
    if (core.expired) { await this.ctx.storage.deleteAll(); this.core = null; for (const s of this.ctx.getWebSockets()) s.close(1000, 'expired'); return; }
    const out = core.tick();
    this.dispatch(core, out);
    this.save(core);
  }

  /** Розсилає кожному сокету його власний вигляд; помилки — лише тому, кому вони адресовані. */
  private dispatch(core: RoomCore, outs: { to: string | 'all'; msg: unknown }[]) {
    if (outs.length === 0) return;
    const sockets = this.ctx.getWebSockets();
    for (const o of outs) {
      if (o.to === 'all' && o.msg === null) {
        for (const ws of sockets) {
          const att = ws.deserializeAttachment() as Attach | null;
          if (!att) continue;
          const view = core.viewFor(att.key, att.photoVer, att.chatVer);
          try { ws.send(JSON.stringify(view)); } catch { /* сокет закрито */ }
          if (view.photos || view.chat) ws.serializeAttachment({ key: att.key, photoVer: view.photos ? view.photoVer : att.photoVer, chatVer: view.chat ? view.chatVer : att.chatVer } satisfies Attach);
        }
      } else if (o.to !== 'all') {
        const payload = JSON.stringify(o.msg);
        for (const ws of sockets) {
          const att = ws.deserializeAttachment() as Attach | null;
          if (att?.key === o.to) { try { ws.send(payload); } catch { /* */ } }
        }
      }
    }
  }
}
