import test from 'node:test';
import assert from 'node:assert/strict';
import { EVENTS } from '../public/js/data/tiers.js';
import { HANDLES } from '../public/js/data/players.js';
import { payouts, playOthers, pressure, prizeFor, regroupTables, standings } from '../public/js/engine/field.js';
import { createTable, legalCards, quitField, regroup, startHand } from '../public/js/engine/table.js';
import { shuffledDeck } from '../public/js/engine/cards.js';
import { autoCard } from '../public/js/engine/bot.js';
import { playHand as play, rng } from './helpers.js';
import { applyOp, newState, sanitizeState } from '../public/js/save.js';

// Who's online depends on the clock, so pin it: the same seeds then give the same tournaments.
Date.now = () => Date.UTC(2026, 11, 1, 20);

const hero = { name: 'You', country: 'CZ' };
const start = (event, r) => createTable({ mode: 'tourney', event, hero, random: r });
const playHand = (t, r, me = autoCard) => play(t, { r, me, quick: true });

test('prizes add up to every buy-in and never rise further down', () => {
  for (let n = 7; n <= 800; n += 13) {
    const p = payouts(n, 200);
    assert.equal(p.reduce((a, b) => a + b, 0), n * 200, `${n}`);
    assert.ok(p.every((x, i) => x > 200 && (!i || x <= p[i - 1])), `${n}: ${p}`);
  }
});

test('whole tournaments: chips, seats and places always add up', () => {
  let cashed = 0;
  for (let seed = 1; seed <= 24; seed++) {
    const r = rng(seed), ev = EVENTS[seed % 3];
    let t = start(ev.id, r);
    const names = new Set(standings(t).map(p => p.name));
    assert.equal(names.size, ev.field);
    // Careful, clumsy and greedy heroes all have to get to the end.
    const me = [autoCard, x => legalCards(x, 0)[0].id, x => legalCards(x, 0).at(-1).id][Math.floor(seed / 3) % 3];
    for (let h = 0; !t.outcome; h++) {
      assert.ok(h < 600, 'never ends');
      if (r() < 0.3) t = JSON.parse(JSON.stringify(t)); // save and resume
      playHand(t, r, me);
      if (t.outcome) break;
      const all = standings(t);
      assert.equal(all.length, t.field.left);
      assert.equal(all.reduce((s, p) => s + p.stack, 0), ev.field * ev.stack);
      assert.equal(new Set(all.map(p => p.name)).size, all.length, 'nobody sits in two places');
      regroup(t, r);
      const sizes = [t.players.filter(p => !p.gone && !p.busted).length, ...t.field.tables.map(g => g.length)];
      assert.equal(sizes.length, Math.ceil(t.field.left / 4));
      assert.ok(Math.max(...sizes) <= 4 && sizes[0] === Math.max(...sizes), `${sizes}`);
    }
    const { finals, paid } = t.field;
    assert.deepEqual(finals.map(p => p.place), Array.from({ length: paid }, (_, i) => i + 1));
    assert.equal(t.outcome.prize, prizeFor(t.field, t.outcome.place));
    if (t.outcome.prize) { cashed++; assert.equal(finals[t.outcome.place - 1].name, null); }
  }
  assert.ok(cashed > 0 && cashed < 24, `${cashed}`);
});

test('whoever is out stays out, and your table is always full', () => {
  let out = 0, back = 0;
  for (let seed = 1; seed <= 60; seed++) {
    const r = rng(seed + 900), t = start(['club', 'national'][seed % 2], r), gone = new Set(), away = new Set();
    for (let h = 0; !t.outcome && h < 200; h++) {
      playHand(t, r);
      const busts = t.players.filter(p => !p.isHero && p.busted), before = new Set(t.players.filter(p => !p.gone && !p.busted && !p.isHero).map(p => p.name));
      for (const p of busts) { gone.add(p.name); assert.ok(p.place > t.field.left); }
      if (t.outcome) break;
      const news = regroup(t, r);
      const here = t.players.filter(p => !p.isHero && !p.gone && !p.busted);
      assert.ok(here.every(p => !gone.has(p.name)), 'came back from the dead');
      for (const name of before) if (!here.some(p => p.name === name)) away.add(name);
      for (const name of news.joined) assert.equal(news.back.includes(name), away.has(name), name);
      back += news.back.length;
      out += busts.length;
      assert.equal(here.length, 3);
    }
  }
  assert.ok(out && back, `${out} ${back}`);
});

test('leaving takes the next place out and what it pays', () => {
  const r = rng(5), t = start('club', r);
  playHand(t, r);
  const { left } = t.field;
  quitField(t, r);
  assert.deepEqual(t.outcome, { won: false, place: left, prize: 0 });
  assert.equal(t.field.finals[0].place, 1);
  assert.ok(HANDLES.includes(t.field.finals[0].name));
});

test('closing a table moves only the people who sat there', () => {
  const r = rng(3), groups = [[1, 2], [3, 4, 5], [6, 7, 8]];
  regroupTables(groups, r);
  assert.deepEqual(groups.map(g => g.length).sort(), [4, 4]);
  assert.ok([3, 4, 5].every(x => groups[0].includes(x)) && [6, 7, 8].every(x => groups[1].includes(x)));
});

test('other tables keep their chips and lose people at a sensible rate', () => {
  const r = rng(8), t = start('tour', r), total = t.field.tables.flat().reduce((s, [, x]) => s + x, 0);
  let out = 0;
  for (let i = 0; i < 40; i++) out += playOthers(t.field, 200, r).length;
  assert.equal(t.field.tables.flat().reduce((s, [, x]) => s + x, 0), total);
  assert.ok(out > 60 && out < 160, `${out}`);
});

test('the bubble weighs on opponents, and not on you', () => {
  const r = rng(9), t = start('national', r), p = t.players[1];
  startHand(t, { random: r, deck: shuffledDeck(r) });
  assert.equal(pressure(t, p), 0);
  t.field.left = t.field.paid + 1;
  assert.ok(pressure(t, p) > 0.2);
  assert.equal(pressure(t, t.players[0]), 0);
});

test('big tournaments book money once, not chips', () => {
  const s = newState(), op = (t, d) => applyOp(s, { t, ts: Date.now(), ...d });
  op('entry', { ev: 'owl', cost: 200 });
  op('hand', { m: 'tourney', chips: true, rec: { net: 45000, point: 200, won: true, pot: 90000, hand: [], with: [] } });
  assert.deepEqual([s.career.bank, s.stats.tourney.net, s.stats.tourney.bigPot], [800, -200, 0]);
  op('result', { ev: 'owl', place: 5, field: 18, prize: 740 });
  assert.deepEqual([s.career.bank, s.stats.tourney.net, s.stats.tCash, s.stats.tWon], [1540, 540, 1, 0]);
  assert.deepEqual(sanitizeState(JSON.parse(JSON.stringify(s))), s);
  // Whoever won was in the money.
  assert.equal(sanitizeState({ stats: { tWon: 3 } }).stats.tCash, 3);
});
