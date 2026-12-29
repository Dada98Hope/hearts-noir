import test from 'node:test';
import assert from 'node:assert/strict';
import { ALL_POINTS, RESULTS, cardText, fullDeck, isQueen, pointsOf, resultOf, shuffledDeck, sortHand, sumPoints } from '../public/js/engine/cards.js';
import { cards } from './helpers.js';

test('a deck has 52 different cards worth 26 points', () => {
  const d = fullDeck();
  assert.equal(new Set(d.map(c => c.id)).size, 52);
  assert.equal(sumPoints(d), ALL_POINTS);
  assert.equal(d.filter(isQueen).length, 1);
  assert.deepEqual(cards('Qs 2h Ah Qh Ks').map(pointsOf), [13, 1, 1, 1, 0]);
});

test('shuffling keeps every card and spreads them evenly', () => {
  const where = Array(4).fill(0), n = 4000;
  for (let i = 0; i < n; i++) {
    const d = shuffledDeck();
    if (!i) assert.equal(new Set(d.map(c => c.id)).size, 52);
    where[Math.floor(d.findIndex(isQueen) / 13)]++;
  }
  for (const x of where) assert.ok(Math.abs(x - n / 4) < 160, `${where}`);
});

test('a hand is sorted by suit, then rank', () => {
  assert.equal(sortHand(cards('2h As 10c Kd 3c Qs')).map(cardText).join(' '), cards('3c 10c Kd Qs As 2h').map(cardText).join(' '));
});

test('every score has one result', () => {
  const got = Array.from({ length: 27 }, (_, p) => resultOf(p));
  assert.ok(got.every((x, i) => RESULTS[x] && (!i || x >= got[i - 1])));
  assert.deepEqual([resultOf(0, true), resultOf(0), resultOf(3), resultOf(13), resultOf(25)], [0, 1, 2, 5, 6]);
});
