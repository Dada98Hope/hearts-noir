import test from 'node:test';
import assert from 'node:assert/strict';
import { abandonRecord, createTable, legalCards, passCards, passFrom, passTo, playCard, settle, shooter, startHand, takeTrick, taken, whyNot, winning } from '../public/js/engine/table.js';
import { fullDeck, shuffledDeck } from '../public/js/engine/cards.js';
import { cards, playHand, rng, step } from './helpers.js';

const hero = { name: 'Hero', country: 'CZ' };
const total = t => t.pot + t.players.reduce((s, p) => s + p.stack, 0);
const ids = list => list.map(c => c.id).join(' ');

/** A table where nobody wanders off. `passAt` 3 is a hand without passing. */
function setup({ stacks = [1000, 1000, 1000, 1000], passAt = 3, tier = 0 } = {}) {
  const t = createTable({ mode: 'quick', tier, stack: 1000, hero, random: rng(1) });
  t.players.forEach((p, i) => { p.stack = p.startStack = stacks[i]; });
  t.passAt = passAt;
  return t;
}
/** Deal the given hands; whatever is missing comes from the rest of the deck. */
function deal(t, ...hands) {
  const want = hands.map(cards), used = new Set(want.flat().map(c => c.id)), rest = fullDeck().filter(c => !used.has(c.id));
  const deck = [0, 1, 2, 3].flatMap(i => { const h = want[i] || []; return [...h, ...rest.splice(0, 13 - h.length)]; });
  return startHand(t, { random: () => 0.5, deck });
}
const run = (t, line) => cards(line).map(c => playCard(t, c.id));

/* One suit each: whoever has the clubs wins every trick. */
const SUITED = ['c', 'd', 's', 'h'].map(s => ['2', '3', '4', '5', '6', '7', '8', '9', 'T', 'J', 'Q', 'K', 'A'].map(r => r + s).join(' '));

test('fuzz: chips are conserved and every hand finishes', () => {
  for (let seed = 1; seed <= 300; seed++) {
    const r = rng(seed), cash = seed % 2;
    let t = createTable(cash ? { mode: 'quick', tier: seed % 4, stack: [200, 400, 1000, 4000][seed % 4], hero, random: r } : { mode: 'tourney', event: 'owl', hero, random: r });
    const any = x => { const l = legalCards(x, 0); return l[Math.floor(r() * l.length)].id; };
    for (let h = 0; h < 10 && !t.outcome; h++) {
      if (cash && !t.players[0].stack) t.players[0].stack = 1000;
      if (!startHand(t, { random: r, deck: shuffledDeck(r) })) break;
      const before = total(t);
      let steps = 0;
      while (t.phase !== 'idle') {
        assert.ok(++steps < 90, `seed ${seed} never ends`);
        if (r() < 0.2) t = JSON.parse(JSON.stringify(t)); // must survive a save and resume at any point
        step(t, { r, me: any, quick: true });
        assert.ok(t.players.every(p => p.stack >= 0 && Number.isInteger(p.stack)));
        if (cash || t.phase !== 'idle') assert.equal(total(t), before, `seed ${seed} chips leaked`);
      }
      const { result } = t;
      assert.equal(result.winners.reduce((s, w) => s + w.amount, 0), result.pot);
      assert.equal(result.points.reduce((a, b) => a + b, 0), 26);
      assert.equal(result.record.net, t.players[0].stack - t.startStack);
      assert.equal(result.record.hand.length, 13);
    }
  }
});

test('three cards go left, right, across, and every fourth hand none', () => {
  const t = setup({ passAt: 0 }), to = [];
  for (let h = 0; h < 5; h++) {
    startHand(t, { random: () => 0.5 });
    to.push(t.pass ? passTo(t, 0) : 0);
    if (t.pass) assert.equal(passFrom(t, passTo(t, 0)), 0);
    while (t.phase !== 'idle') step(t, { quick: true });
  }
  assert.deepEqual(to, [1, 3, 2, 0, 1]);
});

test('passed cards arrive together, once everyone has chosen', () => {
  const t = setup({ passAt: 0 });
  startHand(t);
  const gave = t.players.map(p => p.hand.slice(0, 3));
  assert.throws(() => passCards(t, 0, gave[0].slice(1).map(c => c.id)));
  for (const p of t.players) {
    assert.equal(t.phase, 'pass');
    assert.equal(t.players[0].hand.length, 13);
    passCards(t, p.id, gave[p.id].map(c => c.id));
  }
  assert.equal(t.phase, 'play');
  for (const p of t.players) {
    assert.equal(p.hand.length, 13);
    assert.equal(ids(p.received), ids(gave[passFrom(t, p.id)]));
    assert.ok(p.received.every(c => p.hand.some(x => x.id === c.id)));
  }
  assert.ok(t.players[t.turn].hand.some(c => c.id === '2c'));
});

test('a game reloaded halfway through passing still has 52 different cards', () => {
  let t = setup({ passAt: 0 });
  startHand(t);
  for (let i = 0; i < 4; i++) {
    step(t, { quick: true });
    t = JSON.parse(JSON.stringify(t));
  }
  assert.equal(t.phase, 'play');
  const all = t.players.flatMap(p => p.hand.map(c => c.id));
  assert.deepEqual([all.length, new Set(all).size], [52, 52]);
});

test('the two of clubs leads, then you follow suit', () => {
  const t = setup();
  deal(t, '2c 9c Ks 3h', '5c 5d', '7d 6c');
  assert.equal(t.turn, 0);
  assert.equal(ids(legalCards(t, 0)), '2c');
  assert.equal(whyNot(t, 0, '9c'), 'The two of clubs leads the first trick');
  run(t, '2c');
  assert.equal(whyNot(t, 1, '5d'), 'You have to follow suit');
  assert.equal(whyNot(t, 1, '5c'), '');
  assert.throws(() => playCard(t, '5d'));
});

test('no points on the first trick, unless points are all you have', () => {
  const t = setup();
  deal(t, '2c', 'Qs 5h 3d 4d 5d 6d 7d 8d 9d Td Jd Qd Kd');
  run(t, '2c');
  assert.equal(whyNot(t, 1, '12s'), 'No points on the first trick');
  assert.ok(legalCards(t, 1).every(c => c.s === 'd'));
  const u = setup();
  deal(u, '2c', 'Qs 3h 4h 5h 6h 7h 8h 9h Th Jh Qh Kh Ah');
  run(u, '2c');
  assert.equal(legalCards(u, 1).length, 13);
});

test('hearts can only be led once broken, or when there is nothing else', () => {
  const t = setup();
  deal(t, '2c Ac 4h', '3c Kd', '4c 5c', '6c 7c');
  run(t, '2c 3c 4c 7c');
  assert.equal(takeTrick(t).seat, 3);
  assert.equal(t.turn, 3);
  assert.equal(t.broken, false);
  const h = t.players[3].hand.find(c => c.s === 'h');
  if (h) assert.equal(whyNot(t, 3, h.id), "Hearts haven't been broken yet");
  t.broken = true;
  if (h) assert.equal(whyNot(t, 3, h.id), '');
  const u = setup();
  deal(u, ...SUITED);
  u.turn = 3;
  u.tricks = 1;
  assert.equal(legalCards(u, 3).length, 13, 'only hearts left');
});

test('the highest card of the suit led wins, and points are paid at once', () => {
  const t = setup();
  deal(t, '2c 9d', '3c Td', '4c Qs', '7c 2d Ad');
  run(t, '2c 3c 4c 7c');
  takeTrick(t);
  t.players[2].hand = t.players[2].hand.filter(c => c.s !== 'd'); // out of diamonds
  run(t, '2d 9d Td');
  assert.equal(winning(t).seat, 1);
  assert.equal(playCard(t, '12s').queen, true);
  assert.deepEqual(takeTrick(t), { seat: 1, points: 13, paid: 65, queen: true });
  assert.deepEqual([t.pot, t.players[1].stack, t.queen.by, t.queen.to, t.turn], [65, 935, 2, 1, 1]);
});

test('the fewest points take the pot, and a tie shares it', () => {
  const t = setup();
  startHand(t);
  Object.assign(t, { phase: 'done', pot: 130, queen: { by: 1, to: 3 } });
  t.players[1].got = cards('2h 3h');
  t.players[2].got = cards('4h 5h');
  t.players[3].got = cards('6h 7h 8h 9h Th Jh Qh Kh Ah Qs');
  t.players[0].got = [];
  const one = structuredClone(t);
  assert.deepEqual(settle(one).winners, [{ seat: 0, amount: 130 }]);
  t.players[1].got = [];
  t.pot = 131;
  assert.deepEqual(settle(t).winners, [{ seat: 0, amount: 66 }, { seat: 1, amount: 65 }]);
});

test('all 26 points is the moon: the others pay for them', () => {
  const t = setup();
  deal(t, ...SUITED);
  while (t.phase !== 'idle') step(t, { quick: true, me: x => legalCards(x, 0).at(0).id });
  assert.deepEqual([t.result.moon, t.result.record.label, t.result.record.moon, t.result.record.clean], [0, 'Shot the moon', true, false]);
  assert.deepEqual(t.players.map(p => p.stack), [1390, 870, 870, 870]);
  assert.equal(shooter(t, 9)?.id, 0);
});

test('nobody pays more than they have', () => {
  const t = setup({ stacks: [1000, 40, 1000, 1000] });
  deal(t, ...SUITED);
  while (t.phase !== 'idle') step(t, { quick: true, me: x => legalCards(x, 0).at(0).id });
  assert.deepEqual(t.players.map(p => p.stack), [1300, 0, 870, 870]);
});

test('the hand ends as soon as all the points are out', () => {
  let short = 0;
  const t = setup(), r = rng(4);
  for (let h = 0; h < 120; h++) {
    for (const p of t.players) p.stack = 1000;
    playHand(t, { r, quick: true });
    assert.equal(t.players.reduce((s, p) => s + taken(p), 0), 26);
    if (t.tricks < 13) short++;
  }
  assert.ok(short > 15, `${short}`);
});

test('walking away mid-hand records what you have paid', () => {
  const t = setup();
  assert.equal(abandonRecord(t), null);
  deal(t, ...SUITED);
  while (!t.players[0].paid) step(t, { quick: true, me: x => legalCards(x, 0).at(0).id });
  const rec = abandonRecord(t);
  assert.deepEqual([rec.net, rec.left, rec.won], [-t.players[0].paid, true, false]);
});
