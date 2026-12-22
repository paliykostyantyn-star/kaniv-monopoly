import { describe, expect, it } from 'vitest';
import { actingPlayer, computeRent, holdFine, netWorth, reduce, restFor, taskFor } from '../src/engine';
import { POS, edit, err, give, game, ok, topCard, withDice } from './helpers';

describe('створення гри', () => {
  it('роздає стартові гроші та колоди по 16 карток', () => {
    const s = game(3);
    expect(s.players.map((p) => p.cash)).toEqual([1500, 1500, 1500]);
    expect(s.decks.chance).toHaveLength(16);
    expect(s.decks.chest).toHaveLength(16);
    expect(s.config.board).toHaveLength(40);
  });
  it('той самий seed дає ту саму партію', () => {
    const a = ok(game(2, { seed: 5 }), { type: 'ROLL', player: 0 });
    const b = ok(game(2, { seed: 5 }), { type: 'ROLL', player: 0 });
    expect(a.dice).toEqual(b.dice);
  });
  it('відхиляє неправильну кількість гравців', () => {
    expect(() => game(1)).toThrow();
    expect(() => game(7)).toThrow();
  });
});

describe('хід і купівля', () => {
  it('кидок рухає фішку і пропонує купити вільне поле', () => {
    let s = withDice(game(), 1, 2); // 1+3 -> поле 4 «Вітрячок»
    s = ok(s, { type: 'ROLL', player: 0 });
    expect(s.players[0].pos).toBe(POS.vitriachok);
    expect(s.phase).toBe('await_buy');
    s = ok(s, { type: 'BUY', player: 0 });
    expect(s.players[0].cash).toBe(1500 - 60);
    expect(s.props[POS.vitriachok].owner).toBe(0);
    expect(s.phase).toBe('post_roll');
  });
  it('не дає ходити не в свою чергу і кидати двічі', () => {
    let s = game();
    expect(err(s, { type: 'ROLL', player: 1 })).toMatch(/не ваш хід/);
    s = ok(withDice(s, 1, 2), { type: 'ROLL', player: 0 });
    expect(err(s, { type: 'ROLL', player: 0 })).toBeTruthy();
  });
  it('END_TURN передає хід', () => {
    let s = withDice(game(), 1, 2);
    s = ok(s, { type: 'ROLL', player: 0 });
    s = ok(s, { type: 'BUY', player: 0 });
    s = ok(s, { type: 'END_TURN', player: 0 });
    expect(s.current).toBe(1);
    expect(s.phase).toBe('await_roll');
  });
  it('не дозволяє купити, коли немає грошей', () => {
    let s = edit(withDice(game(), 1, 2), (d) => { d.players[0].cash = 10; });
    s = ok(s, { type: 'ROLL', player: 0 });
    expect(err(s, { type: 'BUY', player: 0 })).toMatch(/Недостатньо/);
  });
});

describe('прохід «Старту» та податки', () => {
  it('дає 200 за прохід', () => {
    let s = edit(withDice(game(), 1, 2), (d) => { d.players[0].pos = 39; }); // 39+3 -> 2
    s = ok(s, { type: 'ROLL', player: 0 });
    expect(s.players[0].pos).toBe(2);
    expect(s.players[0].cash).toBe(1700);
  });
  it('стягує податок', () => {
    let s = edit(withDice(game(), 1, 3), (d) => { d.players[0].pos = 1; }); // 1+4 -> 5
    s = ok(s, { type: 'ROLL', player: 0 });
    expect(s.players[0].cash).toBe(1300);
  });
});

describe('оренда', () => {
  const land = (s: ReturnType<typeof game>, d1: number, d2: number, from: number) =>
    ok(edit(withDice(s, d1, d2), (d) => { d.current = 1; d.players[1].pos = from; }), { type: 'ROLL', player: 1 });

  it('оренда «Біляші Межиріч»: одне поле — 2, набір — 4, будинок — 10', () => {
    let s = give(game(), 0, POS.bilyashi);
    expect(computeRent(s, POS.bilyashi, 7)).toBe(2);
    s = give(s, 0, POS.vitriachok);
    expect(computeRent(s, POS.bilyashi, 7)).toBe(4);
    s = edit(s, (d) => { d.props[POS.bilyashi].houses = 1; });
    expect(computeRent(s, POS.bilyashi, 7)).toBe(10);
    s = edit(s, (d) => { d.props[POS.bilyashi].houses = 5; });
    expect(computeRent(s, POS.bilyashi, 7)).toBe(250);
  });
  it('транспорт: 25/50/100/200 за кількість', () => {
    let s = give(game(), 0, POS.riverStation);
    expect(computeRent(s, POS.riverStation, 7)).toBe(25);
    s = give(s, 0, POS.autoStation, POS.myronivka);
    expect(computeRent(s, POS.riverStation, 7)).toBe(100);
    s = give(s, 0, POS.airport);
    expect(computeRent(s, POS.riverStation, 7)).toBe(200);
  });
  it('комунальні: 4× або 10× від кубиків', () => {
    let s = give(game(), 0, POS.kanivEnergo);
    expect(computeRent(s, POS.kanivEnergo, 8)).toBe(32);
    s = give(s, 0, POS.pumping);
    expect(computeRent(s, POS.kanivEnergo, 8)).toBe(80);
  });
  it('заставлене поле оренди не дає', () => {
    const s = edit(give(game(), 0, POS.bilyashi), (d) => { d.props[POS.bilyashi].mortgaged = true; });
    expect(computeRent(s, POS.bilyashi, 7)).toBe(0);
  });
  it('гравець реально платить оренду при потраплянні', () => {
    // гравець 1 з поля 1 кидає 1+2 і потрапляє на «Вітрячок» (поле 4)
    const s0 = give(game(), 0, POS.vitriachok);
    const s = land(s0, 1, 2, 1);
    expect(s.players[1].cash).toBe(1500 - 4);
    expect(s.players[0].cash).toBe(1500 + 4);
    expect(s.phase).toBe('post_roll');
  });
});

describe('дублі та в’язниця', () => {
  it('дубль дає ще один кидок тому самому гравцю', () => {
    // 1+1 → поле 3 («Скарбниця»); кладемо нешкідливу картку +50
    let s = withDice(topCard(game(), 'chest', 'cc04'), 1, 1);
    s = ok(s, { type: 'ROLL', player: 0 });
    expect(s.players[0].pos).toBe(POS.chest1);
    expect(s.players[0].cash).toBe(1550);
    expect(s.current).toBe(0);
    expect(s.phase).toBe('await_roll');
    expect(s.doublesCount).toBe(1);
  });
  it('три дублі поспіль — у в’язницю', () => {
    let s = edit(withDice(game(), 2, 2), (d) => { d.doublesCount = 2; });
    s = ok(s, { type: 'ROLL', player: 0 });
    expect(s.players[0].inJail).toBe(true);
    expect(s.players[0].pos).toBe(POS.jail);
    expect(s.phase).toBe('post_roll');
  });
  it('поле «До бабусі на город» дає завдання на місці, без 200 і без переходу на Мамин город', () => {
    let s = edit(withDice(game(), 3, 4), (d) => { d.players[0].pos = 24; }); // 24+7 = 31
    const task = taskFor(s);
    s = ok(s, { type: 'ROLL', player: 0 });
    expect(s.players[0].inJail).toBe(true);
    expect(s.players[0].pos).toBe(POS.gotojail);
    expect(s.players[0].holdTask).toBe(task.name);
    expect(s.players[0].holdNeed).toBe(task.turns);
    expect(s.players[0].cash).toBe(1500);
  });
  it('картки динамічних полів змінюються у випадковому порядку без повторів підряд', () => {
    const s = game();
    // завдання: кожні 20 ходів нова картка, у кожному колі з 6 — усі різні
    const seq: string[] = [];
    for (let slot = 0; slot < 24; slot++) {
      const a = taskFor({ ...s, turn: slot * 20 + 1 }).name;
      expect(taskFor({ ...s, turn: slot * 20 + 20 }).name).toBe(a);
      seq.push(a);
    }
    for (let c = 0; c < 4; c++) expect(new Set(seq.slice(c * 6, c * 6 + 6)).size).toBe(6);
    for (let i = 1; i < seq.length; i++) expect(seq[i]).not.toBe(seq[i - 1]);
    // «Рибалка»: кожні 10 ходів, коло з 4 карток
    const rs: string[] = [];
    for (let slot = 0; slot < 16; slot++) {
      const a = restFor({ ...s, turn: slot * 10 + 1 }).name;
      expect(restFor({ ...s, turn: slot * 10 + 10 }).name).toBe(a);
      rs.push(a);
    }
    for (let c = 0; c < 4; c++) expect(new Set(rs.slice(c * 4, c * 4 + 4)).size).toBe(4);
    for (let i = 1; i < rs.length; i++) expect(rs[i]).not.toBe(rs[i - 1]);
    // порядок залежить від зерна гри
    const other = { ...s, fieldSeed: (s.fieldSeed ?? 1) + 12345 };
    const o: string[] = [];
    for (let slot = 0; slot < 24; slot++) o.push(taskFor({ ...other, turn: slot * 20 + 1 }).name);
    expect(o).not.toEqual(seq);
  });
  it('картопля: пропуск 2 ходів або штраф 100, після першого пропуску штраф 50', () => {
    const g0 = game();
    let turn = 1;
    while (taskFor({ ...g0, turn }).name !== 'Копать картоплю') turn++;
    let s = edit(withDice(g0, 3, 4), (d) => { d.players[0].pos = 24; d.turn = turn; });
    s = ok(s, { type: 'ROLL', player: 0 });
    expect(s.players[0].holdTask).toBe('Копать картоплю');
    expect(s.players[0].holdNeed).toBe(2);
    expect(holdFine(s, s.players[0])).toBe(100);
  });
  it('зупинка на «Рибалці» нічого не коштує і показує картку', () => {
    let s = edit(withDice(game(), 3, 4), (d) => { d.players[0].pos = 14; }); // 14+7 = 21
    const r = reduce(s, { type: 'ROLL', player: 0 });
    expect(r.events.some((e) => e.type === 'rest' && e.card === restFor(s).name)).toBe(true);
    expect(r.state.players[0].cash).toBe(1500);
    expect(r.state.players[0].inJail).toBe(false);
  });
  it('на городі не можна кидати кубики', () => {
    expect(err(jailed(), { type: 'ROLL', player: 0 })).toMatch(/городі/);
  });
  const jailed = () => edit(game(), (d) => { d.players[0].inJail = true; d.players[0].pos = POS.jail; d.players[0].holdNeed = 2; });
  it('Мамин город: штраф 100, а після одного пропуску — 50', () => {
    expect(holdFine(jailed(), jailed().players[0])).toBe(100);
    let s = ok(jailed(), { type: 'JAIL_PAY', player: 0 });
    expect(s.players[0].cash).toBe(1400);
    expect(s.players[0].inJail).toBe(false);
    s = ok(edit(jailed(), (d) => { d.players[0].holdNeed = 2; }), { type: 'END_TURN', player: 0 });
    expect(s.current).toBe(1);
    expect(s.players[0].inJail).toBe(true);
    expect(s.players[0].jailTurns).toBe(1);
    expect(holdFine(s, s.players[0])).toBe(50);
    s = edit(s, (d) => { d.current = 0; d.phase = 'await_roll'; });
    s = ok(s, { type: 'JAIL_PAY', player: 0 });
    expect(s.players[0].cash).toBe(1450);
    expect(s.players[0].inJail).toBe(false);
  });
  it('Мамин город: два пропуски підряд — вихід без штрафу', () => {
    let s = edit(jailed(), (d) => { d.players[0].holdNeed = 2; });
    s = ok(s, { type: 'END_TURN', player: 0 });
    s = edit(s, (d) => { d.current = 0; d.phase = 'await_roll'; });
    s = ok(s, { type: 'END_TURN', player: 0 });
    expect(s.players[0].inJail).toBe(false);
    expect(s.players[0].cash).toBe(1500);
    // на наступний свій хід — нормальний кидок
    s = edit(s, (d) => { d.current = 0; d.phase = 'await_roll'; });
    s = ok(withDice(s, 1, 2), { type: 'ROLL', player: 0 });
    expect(s.players[0].pos).toBe(POS.jail + 3);
  });
  it('завдання на 1 хід: один пропуск і вільний; штраф 50', () => {
    let s = edit(jailed(), (d) => { d.players[0].holdNeed = 1; d.players[0].holdTask = 'Сінокос'; });
    expect(holdFine(s, s.players[0])).toBe(50);
    s = ok(s, { type: 'END_TURN', player: 0 });
    expect(s.players[0].inJail).toBe(false);
    expect(s.players[0].holdTask).toBeNull();
  });
  it('вихід карткою без штрафу', () => {
    const card = edit(jailed(), (d) => { d.players[0].jailCards = [{ deck: 'chest', idx: 0 }]; d.decks.chest = d.decks.chest.filter((i) => i !== 0); });
    const after = ok(card, { type: 'JAIL_CARD', player: 0 });
    expect(after.players[0].inJail).toBe(false);
    expect(after.players[0].cash).toBe(1500);
    expect(after.decks.chest).toContain(0);
  });
  it('гравець у в’язниці все одно отримує оренду', () => {
    let s = give(jailed(), 0, POS.vitriachok);
    s = edit(s, (d) => { d.current = 1; d.players[1].pos = 1; });
    s = ok(withDice(s, 1, 2), { type: 'ROLL', player: 1 });
    expect(s.players[1].cash).toBe(1496);
    expect(s.players[0].cash).toBe(1504);
  });
});

describe('картки', () => {
  const onChance = (s: ReturnType<typeof game>, id: string, d1 = 3, d2 = 4, from = 1) =>
    ok(edit(withDice(topCard(s, 'chance', id), d1, d2), (d) => { d.players[0].pos = from; }), { type: 'ROLL', player: 0 });

  it('«Шанс» → вперед на поле з проходом «Старту»', () => {
    const s = onChance(game(), 'ch02', 3, 4, 1); // 1+7 = 8 (Шанс) → на «Канівське Пиво» (25)
    expect(s.players[0].pos).toBe(POS.pyvo);
    expect(s.phase).toBe('await_buy');
    const t = onChance(game(), 'ch03', 3, 4, 1); // «Шо Там» 12 вперед, без проходу
    expect(t.players[0].cash).toBe(1500);
    expect(t.players[0].pos).toBe(POS.shoTam);
  });
  it('картка «Старт» дає 200 (1 раз)', () => {
    const s = ok(edit(withDice(topCard(game(), 'chance', 'ch01'), 3, 4), (d) => { d.players[0].pos = 1; }), { type: 'ROLL', player: 0 });
    expect(s.players[0].pos).toBe(1);
    expect(s.players[0].cash).toBe(1700);
  });
  it('найближче комунальне: власнику 10× нових кубиків', () => {
    let s = give(game(), 1, POS.kanivEnergo);
    s = onChance(s, 'ch04', 3, 4, 1);
    expect(s.players[0].pos).toBe(POS.kanivEnergo);
    const dice = s.dice!;
    expect(s.players[0].cash).toBe(1500 - 10 * (dice[0] + dice[1]));
  });
  it('найближчий транспорт: подвійна оренда', () => {
    const s = onChance(give(game(), 1, POS.autoStation), 'ch05', 3, 4, 1); // з 8 → 16
    expect(s.players[0].pos).toBe(POS.autoStation);
    expect(s.players[0].cash).toBe(1500 - 50);
  });
  it('штраф за сітку: 100', () => {
    expect(onChance(game(), 'ch12').players[0].cash).toBe(1400);
  });
  it('відступ на 3 поля із «Шансу 37» потрапляє на «Скарбницю»', () => {
    const s = onChance(topCard(game(), 'chest', 'cc04'), 'ch09', 6, 6, 25); // 25+12=37, потім 34
    expect(s.players[0].pos).toBe(34);
    expect(s.players[0].cash).toBe(1550);
  });
  it('«до бабусі» і картка звільнення зберігається у гравця', () => {
    const j = onChance(game(), 'ch10');
    expect(j.players[0].inJail).toBe(true);
    const k = onChance(game(), 'ch08');
    expect(k.players[0].jailCards).toHaveLength(1);
    expect(k.decks.chance).toHaveLength(15);
  });
  it('ремонт: 25 за будинок, 100 за готель', () => {
    let s = give(game(), 0, POS.bilyashi, POS.vitriachok);
    s = edit(s, (d) => { d.props[POS.bilyashi].houses = 2; d.props[POS.vitriachok].houses = 5; });
    expect(onChance(s, 'ch11').players[0].cash).toBe(1500 - 50 - 100);
  });
  it('усім по 50 і зі всіх по 10', () => {
    const a = onChance(game(3), 'ch14');
    expect(a.players.map((p) => p.cash)).toEqual([1400, 1550, 1550]);
    const c =ok(edit(withDice(topCard(game(3), 'chest', 'cc09'), 1, 1), (d) => { d.players[0].pos = 1; }), { type: 'ROLL', player: 0 });
    expect(c.players.map((p) => p.cash)).toEqual([1520, 1490, 1490]);
  });
});

describe('будівництво, застава', () => {
  const brown = () => give(game(), 0, POS.bilyashi, POS.vitriachok);
  it('будує рівномірно та продає за півціни', () => {
    let s = ok(brown(), { type: 'BUILD', player: 0, pos: POS.bilyashi });
    expect(s.players[0].cash).toBe(1450);
    expect(err(s, { type: 'BUILD', player: 0, pos: POS.bilyashi })).toMatch(/рівномірно/);
    s = ok(s, { type: 'BUILD', player: 0, pos: POS.vitriachok });
    s = ok(s, { type: 'BUILD', player: 0, pos: POS.bilyashi }); // 2 і 1
    expect(err(s, { type: 'SELL_BUILDING', player: 0, pos: POS.vitriachok })).toMatch(/рівномірно/);
    s = ok(s, { type: 'SELL_BUILDING', player: 0, pos: POS.bilyashi });
    expect(s.props[POS.bilyashi].houses).toBe(1);
    expect(s.players[0].cash).toBe(1500 - 50 - 50 - 50 + 25);
  });
  it('без повного набору будувати не можна', () => {
    expect(err(give(game(), 0, POS.bilyashi), { type: 'BUILD', player: 0, pos: POS.bilyashi })).toMatch(/набір/);
  });
  it('застава дає гроші, викуп коштує +10%', () => {
    let s = give(game(), 0, POS.bilyashi);
    s = ok(s, { type: 'MORTGAGE', player: 0, pos: POS.bilyashi });
    expect(s.players[0].cash).toBe(1530);
    s = ok(s, { type: 'UNMORTGAGE', player: 0, pos: POS.bilyashi });
    expect(s.players[0].cash).toBe(1530 - 33);
  });
  it('не можна закласти набір із будинками', () => {
    const s = ok(brown(), { type: 'BUILD', player: 0, pos: POS.bilyashi });
    expect(err(s, { type: 'MORTGAGE', player: 0, pos: POS.vitriachok })).toMatch(/будинки/);
  });
  it('готель — максимум 5 рівнів', () => {
    let s = edit(brown(), (d) => { d.players[0].cash = 5000; });
    for (let i = 0; i < 5; i++) {
      s = ok(s, { type: 'BUILD', player: 0, pos: POS.bilyashi });
      s = ok(s, { type: 'BUILD', player: 0, pos: POS.vitriachok });
    }
    expect(s.props[POS.bilyashi].houses).toBe(5);
    expect(err(s, { type: 'BUILD', player: 0, pos: POS.bilyashi })).toMatch(/готель/);
  });
});

describe('борги та банкрутство', () => {
  const owing = () => {
    let s = give(game(), 1, POS.vitriachok);
    s = give(s, 0, POS.bilyashi, POS.abazhur);
    return edit(withDice(s, 1, 2), (d) => { d.players[0].cash = 2; });
  };
  it('неплатоспроможний гравець потрапляє у фазу боргу', () => {
    const s = ok(owing(), { type: 'ROLL', player: 0 }); // оренда 4 > 2
    expect(s.phase).toBe('debt');
    expect(actingPlayer(s)).toBe(0);
    expect(err(s, { type: 'PAY_DEBT', player: 0 })).toMatch(/Недостатньо/);
  });
  it('закладає поле й гасить борг, хід триває', () => {
    let s = ok(owing(), { type: 'ROLL', player: 0 });
    s = ok(s, { type: 'MORTGAGE', player: 0, pos: POS.bilyashi });
    s = ok(s, { type: 'PAY_DEBT', player: 0 });
    expect(s.phase).toBe('post_roll');
    expect(s.players[1].cash).toBe(1504);
  });
  it('банкрутство передає майно кредитору, лишається переможець', () => {
    let s = ok(owing(), { type: 'ROLL', player: 0 });
    s = ok(s, { type: 'BANKRUPT', player: 0 });
    expect(s.players[0].bankrupt).toBe(true);
    expect(s.props[POS.bilyashi].owner).toBe(1);
    expect(s.phase).toBe('game_over');
    expect(s.winner).toBe(1);
    expect(s.players[1].cash).toBe(1502);
  });
  it('банкрутство перед банком звільняє поля', () => {
    // гравець 0 з 1 тис. потрапляє на податок 200 (поле 5) і не може його сплатити навіть із заставою
    let s = edit(withDice(give(game(3), 0, POS.bilyashi), 1, 3), (d) => { d.players[0].cash = 1; });
    s = ok(s, { type: 'ROLL', player: 0 });
    expect(s.phase).toBe('debt');
    s = ok(s, { type: 'BANKRUPT', player: 0 });
    expect(s.players[0].bankrupt).toBe(true);
    expect(s.props[POS.bilyashi]).toBeUndefined();
    expect(s.phase).toBe('await_roll');
    expect(s.current).toBe(1);
    expect(s.winner).toBeNull();
  });
  it('гравці, що вибули, пропускаються', () => {
    let s = edit(game(3), (d) => { d.players[1].bankrupt = true; });
    s = ok(withDice(s, 1, 2), { type: 'ROLL', player: 0 });
    s = ok(s, { type: 'BUY', player: 0 });
    s = ok(s, { type: 'END_TURN', player: 0 });
    expect(s.current).toBe(2);
  });
});

describe('аукціон', () => {
  const start = () => ok(withDice(game(3), 1, 2), { type: 'ROLL', player: 0 });
  it('аукціон починається з номінальної ціни; найвища ставка виграє', () => {
    let s = ok(start(), { type: 'DECLINE', player: 0 });
    expect(s.phase).toBe('auction');
    expect(s.auction!.start).toBe(60);
    expect(err(s, { type: 'BID', player: 0, amount: 59 })).toMatch(/починається з 60/);
    s = ok(s, { type: 'BID', player: 0, amount: 60 });
    s = ok(s, { type: 'BID', player: 1, amount: 100 });
    expect(err(s, { type: 'BID', player: 2, amount: 90 })).toMatch(/вищою/);
    s = ok(s, { type: 'PASS', player: 2 });
    s = ok(s, { type: 'PASS', player: 0 });
    expect(s.phase).toBe('post_roll');
    expect(s.props[POS.vitriachok].owner).toBe(1);
    expect(s.players[1].cash).toBe(1400);
  });
  it('25% надбавки понад номінал дістається тому, хто виставив лот', () => {
    let s = ok(start(), { type: 'DECLINE', player: 0 });
    s = ok(s, { type: 'BID', player: 0, amount: 60 });
    s = ok(s, { type: 'BID', player: 1, amount: 160 });  // надбавка 100 → 25
    s = ok(s, { type: 'PASS', player: 2 });
    s = ok(s, { type: 'PASS', player: 0 });
    expect(s.players[1].cash).toBe(1340);
    expect(s.players[0].cash).toBe(1525);
  });
  it('без надбавки (ціна = номінал) продавець нічого не отримує', () => {
    let s = ok(start(), { type: 'DECLINE', player: 0 });
    s = ok(s, { type: 'BID', player: 0, amount: 60 });
    s = ok(s, { type: 'PASS', player: 1 });
    s = ok(s, { type: 'PASS', player: 2 });
    expect(s.props[POS.vitriachok].owner).toBe(0);
    expect(s.players[0].cash).toBe(1440);
  });
  it('якщо всі пасують — поле лишається вільним', () => {
    let s = ok(start(), { type: 'DECLINE', player: 0 });
    for (const p of [0, 1, 2]) s = ok(s, { type: 'PASS', player: p });
    expect(s.props[POS.vitriachok]).toBeUndefined();
    expect(s.phase).toBe('post_roll');
  });
  it('не дозволяє ставити більше, ніж є грошей', () => {
    const s = ok(start(), { type: 'DECLINE', player: 0 });
    expect(err(s, { type: 'BID', player: 0, amount: 99999 })).toMatch(/Недостатньо/);
  });
});

describe('обмін', () => {
  const setup = () => {
    let s = give(game(), 0, POS.bilyashi);
    s = give(s, 1, POS.vitriachok);
    return s;
  };
  it('обмінює поля та гроші після згоди', () => {
    let s = ok(setup(), {
      type: 'TRADE_OFFER', player: 0, to: 1,
      give: { cash: 20, props: [POS.bilyashi], jailCards: 0 }, get: { cash: 0, props: [POS.vitriachok], jailCards: 0 },
    });
    expect(actingPlayer(s)).toBe(1);
    expect(err(s, { type: 'ROLL', player: 0 })).toMatch(/обмін/);
    s = ok(s, { type: 'TRADE_ACCEPT', player: 1 });
    expect(s.props[POS.bilyashi].owner).toBe(1);
    expect(s.props[POS.vitriachok].owner).toBe(0);
    expect(s.players[1].cash).toBe(1520);
    expect(s.players[0].cash).toBe(1480);
  });
  it('відмова та скасування закривають пропозицію', () => {
    const offer = ok(setup(), {
      type: 'TRADE_OFFER', player: 0, to: 1,
      give: { cash: 5, props: [], jailCards: 0 }, get: { cash: 0, props: [], jailCards: 0 },
    });
    expect(ok(offer, { type: 'TRADE_REJECT', player: 1 }).trade).toBeNull();
    expect(ok(offer, { type: 'TRADE_CANCEL', player: 0 }).trade).toBeNull();
  });
  it('не можна віддати чуже поле чи поле зі будинками набору', () => {
    expect(err(setup(), {
      type: 'TRADE_OFFER', player: 0, to: 1,
      give: { cash: 0, props: [POS.vitriachok], jailCards: 0 }, get: { cash: 0, props: [], jailCards: 0 },
    })).toMatch(/не належить/);
  });
});

describe('швидкий режим і таймер', () => {
  it('кожен отримує по 2 різні поля', () => {
    const s = game(3, { config: { quickMode: true } });
    for (const p of s.players) expect(Object.values(s.props).filter((x) => x.owner === p.id)).toHaveLength(2);
    expect(Object.keys(s.props)).toHaveLength(6);
  });
  it('навіть у швидкому режимі будувати можна лише з повним набором', () => {
    let s = edit(game(2, { config: { quickMode: true } }), (d) => { d.props = {}; });
    s = give(s, 0, POS.snizhynka, POS.abazhur); // 2 з 3 блакитних
    expect(err(s, { type: 'BUILD', player: 0, pos: POS.snizhynka })).toMatch(/набір/);
    s = give(s, 0, POS.berezhyna);
    s = ok(s, { type: 'BUILD', player: 0, pos: POS.snizhynka });
    expect(s.props[POS.snizhynka].houses).toBe(1);
  });
  it('завершення за таймером визначає переможця за капіталом', () => {
    let s = give(game(), 1, POS.mhp);
    s = ok(s, { type: 'END_BY_TIME' });
    expect(s.phase).toBe('game_over');
    expect(s.winner).toBe(1);
    expect(netWorth(s, 1)).toBe(1900);
  });
});
