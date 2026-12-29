import test from 'node:test';
import assert from 'node:assert/strict';
import { createTable, legalCards, passCards, startHand } from '../public/js/engine/table.js';
import { autoCard, choosePass, choosePlay, getAdaptiveRead, moonPower, thinkTime } from '../public/js/engine/bot.js';
import { setLang } from '../public/js/i18n.js';
import { afterHand, answer, comings, greetings, impatient, isCzech, onBroken, onPass, onTrick, smallTalk } from '../public/js/engine/chat.js';
import { onCheer, onIdle, onJoin, onJoke, onPressure, onResult, onTrick as trickFaces, onWords, throwBack, throwing } from '../public/js/engine/reactions.js';
import { invitation, isLocal, isOnline, onlineNow, roomNews, weekBoard, person, tableOf, tablesAt } from '../public/js/engine/people.js';
import { readFileSync } from 'node:fs';
import { HANDLES, PERSONALITIES, ROSTER, TEMPERS } from '../public/js/data/players.js';
import { applyOp, newState, sanitizeState } from '../public/js/save.js';
import { cards, playHand, rng } from './helpers.js';

const hero = { name: 'Hero', country: 'CZ' };
const NOW = Date.UTC(2026, 11, 28, 19);
const table4 = (seed, o = {}) => createTable({ mode: 'quick', tier: 1, stack: 2000, hero, lineup: HANDLES.slice(0, 3), random: rng(seed), now: NOW, ...o });
const many = (f, n = 200) => Array.from({ length: n }, f).flat();
const clean = m => assert.ok(m.text && !/[{}]|undefined/.test(m.text) && m.delay > 0, JSON.stringify(m));

/** Play cash hands with a strategy in your seat. Returns points won per hand. */
function play({ hands, seed, tier = 1, me, quick = false, lineup, stay = 50, onHand = () => {}, onEvent = () => {} }) {
  const r = rng(seed);
  let net = 0, t;
  for (let h = 0; h < hands; h++) {
    if (h % stay === 0) t = createTable({ mode: 'quick', tier, stack: 4000, hero, lineup: lineup || [], random: r, now: NOW });
    t.players[0].stack = 4000;
    const info = playHand(t, { r, me, quick, now: NOW, onEvent: (kind, e) => onEvent(t, kind, e, r) });
    onHand(t, info, r);
    net += (t.players[0].stack - 4000) / t.point;
  }
  return net / hands;
}

test('opponents always play and pass by the rules', () => {
  let moves = 0;
  play({ hands: 40, seed: 5, onEvent(t, kind, e) {
    if (kind !== 'move') return;
    moves++;
    assert.ok(legalCards(t, e.seat).some(c => c.id === e.move.id));
  } });
  assert.ok(moves > 1000);
});

test('they see the obvious', () => {
  const t = table4(2);
  startHand(t, { random: rng(2), now: NOW });
  const at = (over) => Object.assign(t, { phase: 'play', pass: 0, tricks: 5, broken: true, queen: null, seen: [] }, over);
  Object.assign(t.players[1], { trait: person(HANDLES.find(n => person(n).trait.iq > 0.9)).trait, plan: null });
  // The queen goes on somebody else's trick as soon as she can.
  t.players[0].hand = cards('2c 3c 4d'); t.players[2].hand = cards('5c 6c 9d'); t.players[3].hand = cards('7c 8c Td');
  t.players[1].hand = cards('Qs 3h 2d');
  at({ turn: 1, trick: [{ seat: 0, card: cards('Kc')[0] }] });
  assert.equal(choosePlay(t, 1).id, '12s');
  assert.ok(moonPower(cards('Ah Kh Qh Jh Th 9h 8h As Ks Qs Ac Kc Ad')) > moonPower(cards('2h 3h 4h 5c 6c 7c 8d 9d Td 2s 3s 4s 5s')));
});

test('mindless strategies lose to the bots', () => {
  const high = t => legalCards(t, 0).slice().sort((a, b) => b.r - a.r)[0].id;
  const won = play({ hands: 90, seed: 11, tier: 3, me: high });
  assert.ok(won < -2.5, `always the highest card: ${won.toFixed(1)} points a hand`);
});

test('a regular is always the same person', () => {
  assert.deepEqual(person('kuba_cz'), person('kuba_cz'));
  assert.equal(person('kuba_cz').country, 'CZ');
  assert.ok(HANDLES.length >= 800 && new Set(HANDLES.map(n => n.toLowerCase())).size === HANDLES.length);
  assert.ok(new Set([...ROSTER.values()].map(r => r.country)).size >= 30);
  for (const n of HANDLES) assert.ok(/^[\w]{2,20}$/.test(n) && Number.isFinite(person(n).utc), n);
});

/** What you'd recognise someone by. */
const identity = n => {
  const p = person(n);
  return [p.country, p.trait.id, p.voice.tone, p.female ? 'f' : '-', p.avatar, p.stake, p.since, p.trait.onTilt, p.hour.toFixed(2)].join(' ');
};

test('nobody ever changes: notes about people stay true', () => {
  const styles = new Set(PERSONALITIES.map(p => p.id)), tempers = new Set(TEMPERS.map(p => p.id));
  const combos = new Set();
  for (const [n, r] of ROSTER) {
    assert.ok(styles.has(r.style) && tempers.has(r.temper), n);
    combos.add(`${r.style} ${r.temper}`);
  }
  assert.equal(combos.size, styles.size * tempers.size);
  // If this fails, a regular became someone else: undo that rather than editing the snapshot. New people are just added to it.
  const frozen = JSON.parse(readFileSync(new URL('./regulars.snapshot.json', import.meta.url)));
  assert.ok(Object.keys(frozen).length >= 800);
  assert.deepEqual(Object.fromEntries(Object.keys(frozen).map(n => [n, ROSTER.has(n) ? identity(n) : 'gone'])), frozen);
});

test('the room is never empty, and nobody sits in two places', () => {
  for (let h = 0; h < 24 * 8; h += 3) {
    const now = NOW + h * 3600e3;
    assert.ok(onlineNow(now).length >= 45);
    const all = [0, 1, 2, 3].flatMap(tier => {
      const tables = tablesAt(tier, now);
      assert.ok(tables.length >= 2);
      for (const t of tables) assert.ok(t.players.length >= 1 && t.players.length < t.size);
      return tables.flatMap(t => t.players);
    });
    assert.equal(new Set(all).size, all.length);
    assert.ok(isOnline(all[0], now) && tableOf(all[0], now).players.includes(all[0]));
  }
});

test('styles show in how they play', () => {
  // The same seat, dealt the same cards, played by two kinds of people.
  const of = id => HANDLES.filter(n => person(n).trait.id === id).slice(0, 3);
  const moons = lineup => { const tries = new Set(); play({ hands: 80, seed: 4, lineup, stay: 4, onEvent: (t, kind, e) => { if (kind === 'move' && e.move.reason === 'moon') tries.add(`${t.id} ${t.handNum} ${e.seat}`); } }); return tries.size; };
  assert.ok(of('maniac').length === 3 && of('nit').length === 3);
  const wild = moons(of('maniac')), careful = moons(of('nit'));
  assert.ok(wild > careful * 3, `${wild} ${careful}`);
});

test('they work you out, the clever ones faster', () => {
  const t = table4(6), bot = t.players[1];
  bot.trait = { ...bot.trait, iq: 1 };
  bot.met = 200;
  const read = history => { t.history = history; return getAdaptiveRead(t, bot).summary; };
  const at = o => ({ hands: 200, points: 1300, clean: 40, queens: 50, moons: 0, tries: 2, ...o });
  assert.equal(read({ hands: 0, points: 0, clean: 0, queens: 0, moons: 0, tries: 0 }), 'Still working you out');
  assert.match(read(at({ moons: 25, tries: 40 })), /moon/);
  assert.notEqual(read(at({ points: 700, clean: 90 })), read(at({ points: 2300, clean: 5 })));
});

test('close decisions take longer than obvious ones', () => {
  const r = rng(3), t = table4(3);
  const avg = hard => many(() => thinkTime(t, t.players[1], { id: '2c', reason: 'play', hard }, r), 300).reduce((a, b) => a + b) / 300;
  assert.ok(avg(1) > avg(0) * 1.2);
});

test('someone thinking too long gets nudged by name, never by themselves', () => {
  const r = rng(12), t = table4(12);
  const slow = t.players[2];
  let named = 0;
  for (let i = 0; i < 3000; i++) for (const m of impatient(t, slow, r)) {
    assert.ok(m.seat !== 0 && m.seat !== slow.id && !/hero/i.test(m.text), m.text);
    named += m.text.toLowerCase().includes(slow.name.toLowerCase());
  }
  assert.ok(named > 5);
  assert.equal(t.players[0].name, 'Hero');
});

test('opponents mostly act fast, sometimes think, and never outlast clock and time bank', () => {
  const r = rng(21), ms = [];
  play({ hands: 60, seed: 21, onEvent: (t, kind, e) => { if (kind === 'move') ms.push(thinkTime(t, t.players[e.seat], e.move, r)); } });
  ms.sort((a, b) => a - b);
  const share = s => ms.filter(x => x > s * 1000).length / ms.length;
  assert.ok(ms[ms.length >> 1] < 1800, `${ms[ms.length >> 1]}`);
  assert.ok(share(8) < 0.04, `${share(8)}`);
  assert.ok(ms.at(-1) <= 28000);
});

test('faces and throws come from people who are there, at the right moments', () => {
  let faces = 0, throws = 0;
  const here = (t, seat) => { const p = t.players[seat]; assert.ok(p && !p.gone && !p.isHero, `${seat}`); };
  play({ hands: 400, seed: 31, quick: true,
    onEvent(t, kind, e, r) {
      if (kind !== 'trick') return;
      for (const f of trickFaces(t, e, r)) { here(t, f.seat); assert.ok(f.emoji && f.delay > 0); faces++; }
    },
    onHand(t, info, r) {
      for (const f of onResult(t, r)) { here(t, f.seat); assert.ok(f.emoji && f.delay > 0); faces++; }
      const x = throwing(t, r);
      if (x) { here(t, x.from); if (x.to) here(t, x.to); assert.notEqual(x.from, x.to); throws++; }
    } });
  assert.ok(faces > 400 && faces < 400 * 6, `${faces}`);
  assert.ok(throws > 5 && throws < 160, `${throws}`);
});

test('the queen gets lines from the right people', () => {
  const r = rng(77), t = table4(77), [, giver, victim, other] = t.players;
  startHand(t, { random: () => 0.5, now: NOW });
  t.queen = { by: 1, to: 2 };
  victim.got = cards('Qs');
  const said = f => many(f, 2500), res = { seat: 2, points: 13, queen: true };
  const out = said(() => onTrick(t, res, r)), by = key => out.filter(m => m.key === key);
  assert.ok(by('gaveQueen').length && by('gaveQueen').every(m => m.seat === giver.id));
  assert.ok(by('queenFrom').some(m => m.text.toLowerCase().includes(giver.name.toLowerCase())) && by('queenFrom').every(m => m.seat === victim.id));
  assert.ok(by('gotQueen').length && by('gotQueen').every(m => m.seat === victim.id));
  assert.ok(by('queenWatch').length && by('queenWatch').every(m => m.seat === other.id && !/hero/i.test(m.text)));
  // Someone who was given her earlier enjoys paying it back.
  assert.ok(said(() => { giver.grudge = 2; return onTrick(t, res, r); }).some(m => m.key === 'revenge' && m.seat === giver.id));
  do { giver.grudge = 2; } while (!onTrick(t, res, r).some(m => m.key === 'revenge'));
  assert.equal(giver.grudge, -1, 'once is enough');
});

test('a moon is noticed, stopped and talked about', () => {
  const r = rng(9), t = table4(9), said = f => many(f, 1500);
  startHand(t, { random: () => 0.5, now: NOW });
  t.players[1].got = cards('2h 3h 4h 5h 6h 7h 8h 9h Th');
  const watch = said(() => onTrick(t, { seat: 1, points: 4, queen: false }, r)).filter(m => m.key === 'moonWatch');
  assert.ok(watch.length && watch.every(m => m.seat > 1));
  t.players[2].got = cards('Jh');
  const stop = said(() => { t.watch = 1; return onTrick(t, { seat: 2, points: 1, queen: false }, r); });
  assert.ok(stop.length && stop.every(m => m.key === 'moonStopped' && m.seat === 2));

  const end = (points, winners, moon = -1) => { t.result = { points, moon, winners: winners.map(seat => ({ seat, amount: 100 })), pot: 100, queen: null }; const out = said(() => afterHand(t, r)); return key => out.filter(m => m.key === key); };
  let got = end([0, 26, 0, 0], [1], 1);
  assert.ok(got('moonShot').length && got('moonShot').every(m => m.seat === 1) && got('moonVictim').length && got('moonVictim').every(m => m.seat !== 1));
  got = end([3, 0, 22, 1], [1]);
  assert.ok(got('moonFailed').length && got('moonFailed').every(m => m.seat === 2));
  assert.ok(got('oneShort').length && got('oneShort').every(m => m.seat === 3) && got('cleanHand').length);
  assert.ok(end([13, 0, 0, 13], [1, 2])('chop').length);

  const gone = said(() => comings(t, [{ kind: 'leave', seat: 3, name: 'kuba_cz', why: 'done' }], {}, r)).filter(m => m.key === 'farewell');
  assert.ok(gone.length > 5 && gone.some(m => /kuba_cz/i.test(m.text)) && gone.every(m => !/hero/i.test(m.text)));
  assert.equal(said(() => comings(t, [{ kind: 'back', seat: 3, name: 'left_already' }], {}, r)).length, 0);
});

test('what they were dealt stays theirs until the hand is over', () => {
  const r = rng(14), t = table4(14, { lineup: ['mike_tx', 'emily_ldn', 'sarahK'] });
  t.passAt = 0;
  startHand(t, { random: () => 0.5, now: NOW });
  for (const p of t.players) passCards(t, p.id, p.isHero ? p.hand.slice(0, 3).map(c => c.id) : choosePass(t, p.id));
  const talk = many(() => [...onPass(t, r), ...onBroken(t, r)], 1500);
  assert.ok(talk.length > 5);
  talk.forEach(clean);
  assert.ok(many(() => answer(t, 'what did you have?', r).replies).every(m => m.text));
});

test('they wave, feel the pressure and show how your words land', () => {
  const r = rng(15), t = table4(15);
  t.players[3].stack = 10; t.players[3].dry = 0;
  assert.ok(many(() => onPressure(t, r)).every(f => f.seat === 3));
  for (const out of [many(() => onJoin(t, 2, r)), many(() => onCheer(t, r)), many(() => onWords(t, 2, 1, r)), many(() => onWords(t, 2, -2, r))]) assert.ok(out.length > 20 && out.every(f => f.seat && f.emoji && f.delay > 0));
  assert.equal(many(() => onWords(t, 2, 0, r)).length, 0);
  for (const [text, key] of [['any tips?', 'advice'], ['how old are you', 'age'], ['i love this game', 'love'], ["i'm the best", 'boast'], ['tell me a joke', 'joke'], ['im hungry', 'food'], ['jsem nejlepsi', 'boast'], ['rekni vtip', 'joke'], ['kolik ti je', 'age'], ['mam hlad', 'food'], ['nuda', 'boring']]) assert.ok(many(() => answer(table4(1), text, r).replies).some(m => m.key === key), text);
  assert.ok(many(() => answer(table4(1), 'how are you', r).replies).some(m => m.key === 'how'));
});

test('people answer each other, mention the day and throw things back', () => {
  let pairs = 0;
  play({ hands: 400, seed: 12, quick: true, onHand(t, info, r) {
    for (let k = 0; k < 4; k++) { // the same hand, talked about four ways
      const out = afterHand(structuredClone(t), r);
      out.forEach(clean);
      assert.ok(out.length <= 5);
      if (out.length > 1 && ['steam', 'heroWins', 'farewell'].includes(out.at(-1).key) && out.at(-1).seat !== out.at(-2).seat) pairs++;
    }
  } });
  assert.ok(pairs > 5, `${pairs}`);
  const r = rng(12);
  const keys = date => { const t = table4(4); return new Set(Array.from({ length: 6000 }, () => smallTalk(t, r, date)).flat().map(m => m.key)); };
  for (const [key, date] of [['xmas', [2026, 11, 24, 18]], ['newYear', [2026, 11, 31, 23]], ['friday', [2026, 5, 12, 20]], ['monday', [2026, 5, 15, 20]], ['weekend', [2026, 5, 13, 20]], ['morning', [2026, 5, 16, 8]], ['halloween', [2026, 9, 31, 20]], ['valentine', [2026, 1, 14, 20]], ['sunday', [2026, 5, 14, 20]], ['summer', [2026, 6, 14, 20]], ['lunch', [2026, 5, 16, 12]], ['', [2026, 5, 16, 20]]]) {
    const got = keys(new Date(...date));
    for (const k of ['xmas', 'newYear', 'friday', 'monday', 'weekend', 'morning', 'halloween', 'valentine', 'sunday', 'summer', 'lunch']) assert.equal(got.has(k), k === key, `${k} on ${date}`);
  }
  const back = Array.from({ length: 200 }, () => throwBack('🍅', r));
  assert.ok(back.some(Boolean) && back.some(x => !x) && !throwBack('🌹', () => 0));
  const t = table4(5), joker = HANDLES.find(n => person(n).voice.tone === 'joker');
  assert.ok(Array.from({ length: 50 }, () => onJoke(t, [{ name: joker, seat: 1, delay: 10 }], r)).flat().every(f => f.seat > 1 && f.emoji));
  t.players.forEach(p => { p.dry = 20; });
  assert.ok(Array.from({ length: 100 }, () => onIdle(t, r)).flat().length > 5);
  for (const [text, key] of [['are you winning?', 'winning'], ['please not the queen', 'plead'], ['who has the queen?', 'queen'], ['are you shooting the moon?', 'moon'], ['too easy', 'taunt'], ['jsi v plusu?', 'winning']]) assert.ok(Array.from({ length: 40 }, () => answer(table4(1), text, r).replies).flat().some(m => m.key === key), text);
});

test('Czechs and Slovaks answer in Czech, others say they only know English', () => {
  assert.ok(['ahoj', 'jak se mas', 'dobrá hra', 'proc jsi mi dal damu'].every(isCzech));
  assert.ok(!['hi all', 'nh', 'gg', 'ty', 'are you a bot?', 'to the moon', 'nice hand'].some(isCzech));
  const at = lineup => createTable({ mode: 'quick', tier: 1, stack: 2000, hero, lineup, random: rng(1), now: NOW });
  const said = (lineup, text, seed = 1) => { const r = rng(seed); return Array.from({ length: 60 }, () => answer(at(lineup), text, r).replies).flat(); };
  const cz = said(['kuba_cz', 'mike_tx'], 'ahoj');
  assert.ok(cz.filter(m => m.name === 'kuba_cz').length > 15);
  assert.ok(said(['mike_tx', 'emily_ldn'], 'jak se dneska mas').some(m => /english|czech|translate|no idea/i.test(m.text)));
  setLang('cs');
  try {
    assert.match(answer(at(['kuba_cz', 'honza_94']), 'jsi bot?', rng(4)).replies[0].text, /bot|jo/i);
    const r = rng(6);
    for (let i = 0; i < 400; i++) {
      const t = at(['kuba_cz', 'patrik_sk']);
      for (const m of [...greetings(t, {}, r), ...smallTalk(t, r), ...answer(t, 'co jsi mel?', r).replies]) assert.ok(m.text && !/[{}]|undefined/.test(m.text), m.text);
    }
    const locals = [0, 1, 2].flatMap(tier => tablesAt(tier, NOW).flatMap(t => t.players)).filter(isLocal).length;
    assert.ok(locals >= 20, `${locals} at the tables`);
  } finally { setLang('en'); }
});

test('the room has news, a weekly ranking and invitations', () => {
  const kinds = new Set();
  for (let i = 0; i < 200; i++) {
    const n = roomNews(NOW + i * 12e3);
    if (n) { kinds.add(n.kind); assert.ok(n.name && (n.kind === 'sit' || n.amount > 0)); }
  }
  assert.deepEqual([...kinds].sort(), ['moon', 'pot', 'sit', 'tourney']);
  const thu = weekBoard(NOW + 3 * 864e5);
  assert.ok(thu.length > 200 && thu[0].net > 0 && thu.at(-1).net < 0);
  assert.ok(thu.every((x, i) => Number.isFinite(x.net) && (!i || x.net <= thu[i - 1].net)));
  const friends = Object.fromEntries(HANDLES.slice(0, 80).map(n => [n, { hands: 40, vibe: 1 }]));
  const got = Array.from({ length: 40 }, (_, i) => invitation(friends, NOW + i * 720e3)).filter(Boolean);
  assert.ok(got.length > 5 && got.every(g => g.table.players.includes(g.name)));
  assert.equal(invitation({ kuba_cz: { hands: 2, vibe: 0 }, sarahK: { hands: 90, vibe: -4 } }, NOW), null);
});

test('people come and go, seats refill, and the chat keeps up', () => {
  const kinds = {};
  let lines = 0;
  play({ hands: 1500, seed: 8, quick: true, stay: 500,
    onEvent(t, kind, e, r) { if (kind === 'trick') { const m = onTrick(t, e, r); m.forEach(clean); lines += m.length; } },
    onHand(t, info, r) {
      for (const e of info.events) kinds[e.kind] = (kinds[e.kind] || 0) + 1;
      assert.ok(t.players.every(p => p.isHero || !p.gone));
      const said = [...comings(t, info.events, {}, r), ...afterHand(t, r), ...smallTalk(t, r)];
      said.forEach(m => assert.ok(m.text && !/[{}]|undefined/.test(m.text), JSON.stringify(m)));
      lines += said.length;
    } });
  for (const k of ['join', 'leave', 'rebuy']) assert.ok(kinds[k] > 0, k);
  assert.ok(lines > 1500 && lines < 1500 * 5, `${lines} lines`);
});

test('typed messages get fitting answers', () => {
  const r = rng(5), t = createTable({ mode: 'quick', tier: 1, stack: 2000, hero, random: r, now: NOW });
  const bot = t.players.find(p => !p.isHero && !p.gone);
  assert.match(answer(t, 'are you a bot?', r).replies[0].text, /bot|yes/i);
  assert.ok(answer(t, 'you idiot', r).mood < 0);
  assert.ok(answer(t, 'nh sir', r).mood > 0);
  assert.equal(answer(t, `${bot.name} hello`, r).target, bot.id);
  assert.equal(answer({ ...t, players: t.players.map((p, i) => (i === 1 ? { ...p, name: 'FishFood42' } : p)) }, 'nh FishFood42', r).mood, 1);
  assert.ok(Array.isArray(greetings(t, { [bot.name]: { hands: 60, net: 5000 } }, r)));
});

test('regulars and your history with them are saved', () => {
  const s = newState();
  const rec = { net: 100, point: 5, with: ['kuba_cz', 'sarahK', '__proto__', 5], rival: { name: 'kuba_cz', d: 100 } };
  applyOp(s, { t: 'hand', ts: 9, m: 'quick', rec });
  applyOp(s, { t: 'vibe', name: 'sarahK', d: 99 });
  assert.equal(applyOp(s, { t: 'vibe', name: '__proto__', d: 1 }), false);
  assert.deepEqual(s.people, { kuba_cz: { hands: 1, net: 100, vibe: 0, ts: 9 }, sarahK: { hands: 1, net: 0, vibe: 10, ts: 9 } });
  assert.deepEqual(sanitizeState(JSON.parse(JSON.stringify(s))).people, s.people);
  assert.deepEqual(sanitizeState({ people: 'x' }).people, {});
});
