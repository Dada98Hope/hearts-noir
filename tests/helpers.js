// Shared by the tests: a seeded random, cards written as text, and playing whole hands.
import { autoCard, autoPass, choosePass, choosePlay } from '../public/js/engine/bot.js';
import { makeCard, shuffledDeck } from '../public/js/engine/cards.js';
import { passCards, playCard, settle, startHand, takeTrick } from '../public/js/engine/table.js';

/** Small seeded RNG so failures reproduce. */
export const rng = seed => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let x = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x;
  return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
};

/** 'Qs 10h 2c' as cards. */
export const cards = text => text.split(' ').filter(Boolean).map(c => makeCard({ A: 14, K: 13, Q: 12, J: 11, T: 10 }[c.slice(0, -1)] || Number(c.slice(0, -1)), c.at(-1)));

/** One step of a hand: a pass, a card, a trick taken or the settling. Your seat plays by `me`, everyone else by the real thing unless `quick`. */
export function step(t, { r = Math.random, me = autoCard, quick = false, onEvent = () => {} } = {}) {
  if (t.phase === 'pass') {
    const p = t.players.find(x => !x.passed.length);
    passCards(t, p.id, p.isHero || quick ? autoPass(p.hand) : choosePass(t, p.id));
  } else if (t.phase === 'play') {
    const seat = t.turn;
    if (seat && !quick) {
      const move = choosePlay(t, seat);
      onEvent('move', { seat, move });
      onEvent('card', playCard(t, move.id));
    } else onEvent('card', playCard(t, seat ? autoCard(t, seat) : me(t, 0)));
  } else if (t.phase === 'trick') onEvent('trick', takeTrick(t));
  else onEvent('end', settle(t, { random: r }));
}

export function playHand(t, { r = Math.random, now, ...o } = {}) {
  const info = startHand(t, { random: r, deck: shuffledDeck(r), ...(now ? { now } : {}) });
  if (info) while (t.phase !== 'idle') step(t, { r, ...o });
  return info;
}
