// Cards, shuffling and what counts in Hearts. No DOM, no game state.

export const SUITS = ['c', 'd', 's', 'h'];
export const SUIT_SYM = { s: '♠', h: '♥', d: '♦', c: '♣' };
export const RANK_STR = { 2: '2', 3: '3', 4: '4', 5: '5', 6: '6', 7: '7', 8: '8', 9: '9', 10: '10', 11: 'J', 12: 'Q', 13: 'K', 14: 'A' };

export const makeCard = (r, s) => ({ r, s, id: `${r}${s}` });
export const cardText = c => `${RANK_STR[c.r]}${SUIT_SYM[c.s]}`;

/** Points in a whole hand: thirteen hearts and the queen of spades. */
export const ALL_POINTS = 26;
export const isQueen = c => c.r === 12 && c.s === 's';
export const pointsOf = c => (c.s === 'h' ? 1 : isQueen(c) ? 13 : 0);
export const sumPoints = cards => cards.reduce((n, c) => n + pointsOf(c), 0);

/** Uniform random float in [0, 1) from the platform's crypto RNG. */
export function secureRandom() {
  return globalThis.crypto.getRandomValues(new Uint32Array(1))[0] / 4294967296;
}

export function fullDeck() {
  const deck = [];
  for (const s of SUITS) for (let r = 2; r <= 14; r++) deck.push(makeCard(r, s));
  return deck;
}

export function shuffledDeck(random = secureRandom) {
  const d = fullDeck();
  for (let i = d.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [d[i], d[j]] = [d[j], d[i]];
  }
  return d;
}

/** The way people hold them: suit by suit, colours alternating, low to high. */
export const sortHand = cards => cards.slice().sort((a, b) => SUITS.indexOf(a.s) - SUITS.indexOf(b.s) || a.r - b.r);

/* How a hand went, best first. The save file counts them in this order. */
export const RESULTS = ['Shot the moon', 'Clean hand', '1 to 3 points', '4 to 7 points', '8 to 12 points', '13 to 17 points', '18 points or more'];
export function resultOf(points, moon = false) {
  if (moon) return 0;
  return points === 0 ? 1 : points <= 3 ? 2 : points <= 7 ? 3 : points <= 12 ? 4 : points <= 17 ? 5 : 6;
}

/** How much trouble a dealt hand is: high cards, worse when there are few low ones to hide behind. */
export function danger(hand) {
  let sum = 0;
  for (const s of SUITS) {
    const suit = hand.filter(c => c.s === s), low = suit.filter(c => c.r <= 6).length;
    for (const c of suit) {
      const high = Math.max(0, c.r - 8) * (s === 'h' ? 1.4 : 1) + (s === 's' && c.r >= 12 ? (c.r === 12 ? 9 : 6) * (suit.length > 4 ? 0.4 : 1) : 0);
      sum += high / (1 + low * 0.5);
    }
  }
  return Math.round(sum * 10) / 10;
}
