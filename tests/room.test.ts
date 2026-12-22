import { describe, expect, it } from 'vitest';
import { RoomCore, ABSENT_MS, TURN_MS, QUICK_MS, sanitizeAction } from '../worker/room-core';
import { actingPlayer } from '../src/engine';

const mk = () => {
  const clock = { t: 1_000_000, now() { return this.t; } };
  let r = 0.37;
  const rand = { next: () => (r = (r * 9301 + 49297) % 233280 / 233280) };
  const room = RoomCore.create('ABCDE', clock, rand);
  return { clock, room };
};
const K1 = 'key-host-0001', K2 = 'key-friend-02', K3 = 'key-third-003';
const jpeg = (n = 100) => 'data:image/jpeg;base64,' + 'A'.repeat(n);
const errOf = (o: any[]) => o.find((x) => x.msg && x.msg.t === 'error')?.msg.message as string | undefined;

function lobby2() {
  const c = mk();
  c.room.handle(K1, { t: 'join', name: 'Іван' });
  c.room.handle(K2, { t: 'join', name: 'Марія', photo: jpeg() });
  return c;
}
function started() {
  const c = lobby2();
  c.room.handle(K1, { t: 'start' });
  return c;
}

describe('кімната: лобі', () => {
  it('перший гравець — господар, друг приєднується без реєстрації', () => {
    const { room } = lobby2();
    const v = room.viewFor(K2);
    expect(v.mode).toBe('lobby');
    expect(v.members.map((m) => m.name)).toEqual(['Іван', 'Марія']);
    expect(v.members[0].host).toBe(true);
    expect(v.you).toBe(1);
    expect(v.isHost).toBe(false);
    expect(room.viewFor(K1).isHost).toBe(true);
  });
  it('ключі не потрапляють у вигляд для клієнта', () => {
    const { room } = lobby2();
    expect(JSON.stringify(room.viewFor(K1))).not.toContain(K2);
  });
  it('стороння людина без входу має you=null', () => {
    const { room } = lobby2();
    expect(room.viewFor('stranger-key-1').you).toBeNull();
  });
  it('не більше 6 місць', () => {
    const { room } = lobby2();
    for (let i = 0; i < 4; i++) room.handle(K1, { t: 'addBot' });
    expect(room.data.members.length).toBe(6);
    expect(errOf(room.handle(K1, { t: 'addBot' }))).toMatch(/6/);
    expect(errOf(room.handle(K3, { t: 'join', name: 'Хтось' }))).toMatch(/6/);
  });
  it('старт — лише господар і лише від 2 гравців', () => {
    const c = mk();
    c.room.handle(K1, { t: 'join', name: 'Іван' });
    expect(errOf(c.room.handle(K1, { t: 'start' }))).toMatch(/2/);
    c.room.handle(K2, { t: 'join', name: 'Марія' });
    expect(errOf(c.room.handle(K2, { t: 'start' }))).toMatch(/господар/);
    c.room.handle(K1, { t: 'start' });
    expect(c.room.data.mode).toBe('playing');
  });
  it('налаштування змінює лише господар', () => {
    const { room } = lobby2();
    expect(errOf(room.handle(K2, { t: 'settings', quick: true }))).toBeTruthy();
    room.handle(K1, { t: 'settings', quick: true, timer: false });
    expect(room.data.settings).toEqual({ quick: true, timer: false });
  });
  it('ім’я обрізається, фото перевіряється', () => {
    const c = mk();
    c.room.handle(K1, { t: 'join', name: '   Дуже дуже довге імʼя гравця   ' });
    expect(c.room.data.members[0].name.length).toBeLessThanOrEqual(16);
    expect(errOf(c.room.handle(K1, { t: 'photo', photo: 'http://evil/x.png' }))).toBeTruthy();
    expect(errOf(c.room.handle(K1, { t: 'photo', photo: jpeg(60_000) }))).toBeTruthy();
    expect(errOf(c.room.handle(K1, { t: 'photo', photo: jpeg(500) }))).toBeUndefined();
    expect(c.room.viewFor(K1).photos?.p0).toBeTruthy();
  });
  it('фото надсилаються лише коли змінились', () => {
    const { room } = lobby2();
    const v = room.viewFor(K1);
    expect(room.viewFor(K1, v.photoVer).photos).toBeUndefined();
  });
  it('господар, що вийшов із лобі, передає керування', () => {
    const { room } = lobby2();
    room.handle(K1, { t: 'leave' });
    expect(room.data.hostKey).toBe(K2);
    expect(room.data.members.length).toBe(1);
  });
  it('оновлення сторінки в лобі не губить місце, а довге відсутнє — звільняє', () => {
    const { room, clock } = lobby2();
    room.disconnect(K2);
    clock.t += 5000; room.tick();
    expect(room.data.members.length).toBe(2);
    room.connect(K2);
    expect(room.viewFor(K2).you).toBe(1);
    room.disconnect(K2);
    clock.t += ABSENT_MS + 10; room.tick();
    expect(room.data.members.length).toBe(1);
  });
  it('відключені на момент старту люди не потрапляють у гру', () => {
    const c = lobby2();
    c.room.handle(K3, { t: 'join', name: 'Третій' });
    c.room.data.members[2].connected = false;
    c.room.handle(K1, { t: 'start' });
    expect(c.room.data.game!.players.length).toBe(2);
  });
});

describe('кімната: гра', () => {
  it('після старту гра створена, місця збігаються з гравцями', () => {
    const { room } = started();
    const g = room.data.game!;
    expect(g.players.map((p) => p.name)).toEqual(['Іван', 'Марія']);
    expect(g.players.every((p) => !p.isBot)).toBe(true);
    expect(room.viewFor(K2).you).toBe(1);
  });
  it('вигляд приховує rng і колоди', () => {
    const { room } = started();
    const g = room.viewFor(K1).game!;
    expect(g.rng).toBe(0);
    expect(g.decks.chance).toEqual([]);
    expect(room.data.game!.decks.chance.length).toBeGreaterThan(0);
  });
  it('дія не свого ходу відхиляється, своя — працює', () => {
    const { room } = started();
    const g0 = room.data.game!;
    const who = actingPlayer(g0)!;
    const other = 1 - who;
    const keys = [K1, K2];
    expect(errOf(room.handle(keys[other], { t: 'action', action: { type: 'ROLL', player: other } }))).toMatch(/не ваш хід/i);
    expect(room.data.game!.dice).toBeNull();
    expect(errOf(room.handle(keys[who], { t: 'action', action: { type: 'ROLL', player: who } }))).toBeUndefined();
    expect(room.data.game!.dice).not.toBeNull();
  });
  it('не можна діяти від імені іншого гравця', () => {
    const { room } = started();
    const who = actingPlayer(room.data.game!)!;
    const keys = [K1, K2];
    const other = 1 - who;
    expect(errOf(room.handle(keys[other], { t: 'action', action: { type: 'ROLL', player: who } }))).toMatch(/не ваш/i);
  });
  it('клієнт не може завершити гру за часом і не може слати сміття', () => {
    const { room } = started();
    expect(errOf(room.handle(K1, { t: 'action', action: { type: 'END_BY_TIME' } as any }))).toBeTruthy();
    expect(errOf(room.handle(K1, { t: 'action', action: { type: 'BID', player: 0, amount: -5 } as any }))).toBeTruthy();
    expect(errOf(room.handle(K1, { t: 'action', action: { type: 'BUILD', player: 0, pos: 99 } as any }))).toBeTruthy();
    expect(errOf(room.handle(K1, { t: 'action', action: null as any }))).toBeTruthy();
    expect(errOf(room.handle(K1, { t: 'bogus' } as any))).toBeTruthy();
    expect(room.data.mode).toBe('playing');
  });
  it('sanitizeAction відкидає чуже й нечисла', () => {
    expect(typeof sanitizeAction({ type: 'ROLL', player: 1 }, 0)).toBe('string');
    expect(typeof sanitizeAction({ type: 'TRADE_OFFER', player: 0, to: 1, give: { cash: 'x', props: [], jailCards: 0 }, get: { cash: 0, props: [], jailCards: 0 } }, 0)).toBe('string');
    expect(sanitizeAction({ type: 'ROLL', player: 0, evil: 1 }, 0)).toEqual({ type: 'ROLL', player: 0 });
  });
  it('таймер: після 60 с хід робиться автоматично', () => {
    const { room, clock } = started();
    const who = actingPlayer(room.data.game!)!;
    expect(room.data.deadline).toBe(clock.t + TURN_MS);
    clock.t += TURN_MS + 1;
    room.tick();
    expect(room.data.game!.dice).not.toBeNull();
    expect(room.data.game!.log.length).toBeGreaterThan(0);
    void who;
  });
  it('без таймера хід чекає', () => {
    const c = lobby2();
    c.room.handle(K1, { t: 'settings', timer: false });
    c.room.handle(K1, { t: 'start' });
    expect(c.room.data.deadline).toBeNull();
    c.clock.t += 10 * TURN_MS; c.room.tick();
    expect(c.room.data.game!.dice).toBeNull();
  });
  it('відсутній більше 15 с гравець: за нього грає бот; повернувся — керує сам', () => {
    const { room, clock } = started();
    const g = () => room.data.game!;
    // Нехай друг (місце 1) вийшов, а господар (0) на місці
    room.disconnect(K2);
    // Хід господаря — бот його не чіпає
    if (actingPlayer(g()) === 0) {
      clock.t += ABSENT_MS + 1000; room.tick();
      expect(g().dice).toBeNull();
      room.handle(K1, { t: 'action', action: { type: 'ROLL', player: 0 } });
    }
    // Тепер дійти до ходу друга
    let guard = 0;
    while (actingPlayer(g()) !== 1 && guard++ < 50) {
      const a = actingPlayer(g())!;
      const t = g().phase === 'await_buy' ? 'DECLINE' : g().phase === 'post_roll' ? 'END_TURN' : g().phase === 'await_roll' ? 'ROLL' : 'PASS';
      room.handle(K1, { t: 'action', action: { type: t, player: a } as any });
      if (guard > 40) break;
    }
    expect(actingPlayer(g())).toBe(1);
    const before = g().seq ?? 0;
    // бот чекає, поки відіграє анімація попереднього ходу (до кількох секунд): тікаємо, доки не діятиме
    for (let i = 0; i < 12 && (g().seq ?? 0) === before; i++) { clock.t += 1000; room.tick(); }
    expect((g().seq ?? 0)).toBeGreaterThan(before); // бот походив за відсутнього
    room.connect(K2);
    const who = actingPlayer(g());
    if (who === 1) {
      const seq = g().seq ?? 0;
      clock.t += 5000; room.tick();
      expect(g().seq ?? 0).toBe(seq);               // вернувся — бот більше не втручається
    }
  });
  it('якщо нікого немає онлайн, гра не крутиться сама', () => {
    const { room, clock } = started();
    room.disconnect(K1); room.disconnect(K2);
    const seq = room.data.game!.seq;
    clock.t += 10 * TURN_MS; room.tick();
    expect(room.data.game!.seq).toBe(seq);
  });
  it('бот за столом ходить сам', () => {
    const c = mk();
    c.room.handle(K1, { t: 'join', name: 'Іван' });
    c.room.handle(K1, { t: 'addBot' });
    c.room.handle(K1, { t: 'start' });
    let n = 0;
    for (let i = 0; i < 400 && c.room.data.mode === 'playing'; i++) {
      const g = c.room.data.game!;
      const who = actingPlayer(g)!;
      if (who === 0) {
        const t = g.phase === 'await_buy' ? 'DECLINE' : g.phase === 'post_roll' ? 'END_TURN' : g.phase === 'await_roll' ? 'ROLL' : g.phase === 'auction' ? 'PASS' : 'PAY_DEBT';
        c.room.handle(K1, { t: 'action', action: { type: t, player: 0 } as any });
      }
      c.clock.t += 800; c.room.tick(); n++;
    }
    expect(n).toBeGreaterThan(10);
    expect(c.room.data.game!.turn).toBeGreaterThan(3);
  });
  it('швидкий режим закінчується за часом', () => {
    const c = lobby2();
    c.room.handle(K1, { t: 'settings', quick: true });
    c.room.handle(K1, { t: 'start' });
    expect(c.room.data.endsAt).toBe(c.clock.t + QUICK_MS);
    c.clock.t += QUICK_MS + 1; c.room.tick();
    expect(c.room.data.mode).toBe('over');
    expect(c.room.data.game!.phase).toBe('game_over');
  });
  it('вхід у гру, що триває, чужому — відмова, свому — перепідключення', () => {
    const { room } = started();
    expect(errOf(room.handle(K3, { t: 'join', name: 'Хтось' }))).toMatch(/триває/);
    room.disconnect(K2);
    room.handle(K2, { t: 'join', name: 'Марія' });
    expect(room.viewFor(K2).you).toBe(1);
    expect(room.data.members[1].connected).toBe(true);
  });
  it('журнал обрізається, лічильник подій зростає', () => {
    const { room, clock } = started();
    for (let i = 0; i < 300 && room.data.mode === 'playing'; i++) { clock.t += TURN_MS + 1; room.tick(); }
    const v = room.viewFor(K1);
    expect(v.game!.log.length).toBeLessThanOrEqual(60);
    expect(v.logTotal).toBeGreaterThan(60);
    expect(room.data.game!.log.length).toBeLessThanOrEqual(200);
  });
  it('nextAlarm повертає майбутній час', () => {
    const { room, clock } = started();
    expect(room.nextAlarm()!).toBeGreaterThan(clock.t);
  });
});

describe('кімната: чат', () => {
  it('повідомлення бачать усі, історія лишається, довгі обрізаються', () => {
    const { room, clock } = lobby2();
    expect(errOf(room.handle(K2, { t: 'chat', text: '  Привіт!  ' }))).toBeUndefined();
    clock.t += 700;
    room.handle(K1, { t: 'chat', text: 'x'.repeat(500) });
    const v = room.viewFor(K1);
    expect(v.chat!.length).toBe(2);
    expect(v.chat![0]).toMatchObject({ name: 'Марія', text: 'Привіт!' });
    expect(v.chat![1].text.length).toBe(200);
    expect(room.viewFor(K1, -1, v.chatVer).chat).toBeUndefined();
  });
  it('не частіше разу на 0,6 с, порожні й чужі відхиляються', () => {
    const { room, clock } = lobby2();
    room.handle(K1, { t: 'chat', text: 'раз' });
    expect(errOf(room.handle(K1, { t: 'chat', text: 'два' }))).toMatch(/швидко/);
    clock.t += 700;
    expect(errOf(room.handle(K1, { t: 'chat', text: '   ' }))).toBeTruthy();
    expect(errOf(room.handle('stranger-key-1', { t: 'chat', text: 'я чужий' }))).toBeTruthy();
    expect(room.data.chat.length).toBe(1);
  });
  it('чат працює і під час гри, історія тримає не більше 60', () => {
    const { room, clock } = started();
    for (let i = 0; i < 80; i++) { clock.t += 700; room.handle(K1, { t: 'chat', text: 'm' + i }); }
    expect(room.data.chat.length).toBe(60);
    expect(room.data.chat.at(-1)!.text).toBe('m79');
  });
  it('після ходу фішки боти чекають, поки програється анімація', () => {
    const c = mk();
    c.room.handle(K1, { t: 'join', name: 'Іван' });
    c.room.handle(K1, { t: 'addBot' });
    c.room.handle(K1, { t: 'settings', timer: false });
    c.room.handle(K1, { t: 'start' });
    // Іван кидає — або ходить бот; дочекаємося кидка будь-кого й перевіримо паузу
    let seen = false;
    for (let i = 0; i < 60 && !seen; i++) {
      const g = c.room.data.game!;
      if (actingPlayer(g) === 0 && g.phase === 'await_roll') {
        c.room.handle(K1, { t: 'action', action: { type: 'ROLL', player: 0 } });
        seen = true;
        expect(c.room.data.botAt - c.clock.t).toBeGreaterThanOrEqual(900);
      } else { c.clock.t += 800; c.room.tick(); }
    }
    expect(seen).toBe(true);
  });
});

