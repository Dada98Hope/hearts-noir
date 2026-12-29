// How opponents think.
//
// A bot never sees anyone else's cards. It deals the cards it can't see to the others in
// ways that fit what everyone has shown so far (who is out of a suit, which cards it passed
// itself), plays each of those hands to the end a few times, and picks the card that costs
// least on average. Then its personality leans on the scales: how much risk it likes, who it
// would love to give the queen to, whether it dreams of the moon. Weak players look at far
// fewer possibilities and misjudge them, and make the mistakes people make.

import { SUITS, pointsOf } from './cards.js';
import { legalCards, passTo, shooter, taken } from './table.js';
import { pressure } from './field.js';

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

/* --------------------------------------------------------- reading people */

/** What this bot believes about the human's play: this table, plus what it remembers from earlier (`t.history`). */
function heroStats(t, bot) {
  const now = t.read, old = t.history;
  const known = old?.hands ? Math.min(40, bot.met || 0) / old.hands : 0;
  const sum = k => (now[k] || 0) + (old?.[k] || 0) * known;
  return { hands: sum('hands'), points: sum('points'), queens: sum('queens'), clean: sum('clean'), moons: sum('moons'), tries: sum('tries') };
}

/** What a bot makes of the human, and what it does about it. `aim` is how gladly it gives you points, `alert` how early it suspects the moon. */
export function getAdaptiveRead(t, bot) {
  const { iq } = bot.trait, none = { style: 'neutral', conf: 0, aim: 0, alert: 0 };
  if (iq < 0.25) return { ...none, summary: 'Only looks at their own cards' };
  const s = heroStats(t, bot);
  if (s.hands < 5) return { ...none, summary: 'Still working you out' };
  const conf = Math.min(1, (s.hands - 3) / 14) * iq, avg = s.points / s.hands;
  if (s.moons >= 1 && (s.moons + s.tries) / s.hands > 0.08) return { style: 'shooter', conf, aim: 0, alert: conf, summary: 'Thinks you love the moon. Watches your points and keeps a high heart back' };
  if (avg < 5.2) return { style: 'strong', conf, aim: 0.4 * conf, alert: 0.2 * conf, summary: 'Thinks you are the one to beat. Gives you points whenever there is a choice' };
  if (avg > 7.8) return { style: 'weak', conf, aim: -0.25 * conf, alert: 0, summary: 'Thinks you pick up enough points on your own, and goes after the others' };
  return { ...none, conf, summary: 'Sees you as a solid player' };
}

/* ------------------------------------------------------------- playing out */

// Inside here a card is suit * 13 + (rank - 2), and a hand is four 13-bit masks, one per suit.
const C = 0, S = 2, H = 3, Q = 10;
const code = c => SUITS.indexOf(c.s) * 13 + c.r - 2;
const top = m => 31 - Math.clz32(m), low = m => 31 - Math.clz32(m & -m);
const size = m => { let n = 0; for (; m; m &= m - 1) n++; return n; };

const hands = new Int32Array(16), pts = new Int32Array(4);

/** Which card a sensible player in a hurry would play. `g` is the state of the trick; `all` means they want every point. */
function habit(p, g, all, random) {
  const at = p * 4;
  if (g.n === 0) {
    let best = -1, value = 1e9;
    const others = hands[at] | hands[at + 1] | hands[at + 2];
    for (let s = 0; s < 4; s++) {
      const m = hands[at + s];
      if (!m || (s === H && !g.broken && others)) continue;
      const r = all ? top(m) : low(m);
      let v = all ? -r * 2 - size(m) * 0.5 : r + random() * 2.5;
      if (!all && s === S && g.queen) v += m & (1 << Q) ? 7 : r < Q ? -3 : 7;
      if (v < value) { value = v; best = s * 13 + r; }
    }
    return best;
  }
  const s = g.suit, m = hands[at + s], last = g.n === 3;
  if (m) {
    const over = m >> (g.high + 1) << (g.high + 1);
    if (all) return s * 13 + (over ? (last ? low(over) : top(over)) : low(m));
    if (g.tricks === 0) return s * 13 + top(m);
    const queen = s === S ? m & (1 << Q) : 0;
    if (queen && g.high > Q) return S * 13 + Q;
    const safe = m & ~queen;
    // One player has every point so far: somebody has to take a heart.
    if (g.sole >= 0 && g.sole !== p && g.sole === g.by && g.pts && g.pts < 5 && over && safe & over) return s * 13 + top(safe & over);
    if (last && !g.pts && safe) return s * 13 + top(safe);
    const under = safe & ((1 << g.high) - 1);
    if (under) return s * 13 + top(under);
    return s * 13 + (safe ? (last ? top(safe) : low(safe)) : Q);
  }
  const spades = hands[at + S], hearts = hands[at + H];
  let best = -1, value = -1e9;
  for (let x = 0; x < 4; x++) {
    const mask = hands[at + x];
    if (!mask) continue;
    let r = all ? low(mask) : top(mask), v;
    if (all) v = -r - (x === H ? 20 : 0) - (x === S && r === Q ? 40 : 0);
    else {
      v = r + (x === H ? 3 : 0) - size(mask) * 0.7 + random();
      if (x === S && g.queen) {
        if (spades & (1 << Q)) { r = Q; v = 60; } else if (r > Q) v += 8;
      }
    }
    if (g.tricks === 0 && (x === H || (x === S && r === Q))) {
      v -= 200;
      if (x === S && spades & ~(1 << Q)) { r = top(spades & ~(1 << Q)); v += 200; }
    }
    if (v > value) { value = v; best = x * 13 + r; }
  }
  return best;
}

/**
 * Play a dealt hand to the end. `mine` is the card seat `me` plays now, or -1 to start from the lead.
 * Seats in `greedy` (bits) want every point. The points everyone ends up with are left in `pts`.
 */
function playOut(g0, me, mine, greedy, random) {
  const g = { ...g0 };
  let turn = g.turn, first = mine;
  for (;;) {
    let card;
    if (first >= 0 && turn === me) { card = first; first = -1; } else card = habit(turn, g, greedy >> turn & 1, random);
    const s = Math.floor(card / 13), r = card % 13;
    hands[turn * 4 + s] &= ~(1 << r);
    if (g.n === 0) { g.suit = s; g.high = r; g.by = turn; g.pts = 0; } else if (s === g.suit && r > g.high) { g.high = r; g.by = turn; }
    if (s === H) { g.pts++; g.broken = true; } else if (s === S && r === Q) { g.pts += 13; g.queen = false; }
    if (++g.n < 4) { turn = (turn + 1) & 3; continue; }
    if (g.pts) {
      if (g.sole === -1) g.sole = g.by; else if (g.sole !== g.by) g.sole = -2;
      pts[g.by] += g.pts;
      g.left -= g.pts;
    }
    g.n = 0;
    g.tricks++;
    turn = g.by;
    if (!g.left || g.tricks === 13) return;
  }
}

/** What each seat wins or loses at the end, in points. */
function worth(out) {
  let min = 99, n = 0, moon = -1;
  for (let i = 0; i < 4; i++) {
    if (pts[i] === 26) moon = i;
    if (pts[i] < min) { min = pts[i]; n = 1; } else if (pts[i] === min) n++;
  }
  for (let i = 0; i < 4; i++) out[i] = moon >= 0 ? (i === moon ? 78 : -26) : -pts[i] + (pts[i] === min ? 26 / n : 0);
}

/** Everything `seat` can't see, and who might hold it. Weak players forget who was out of what. */
function unseen(t, seat, counting) {
  const me = t.players[seat], gone = new Set([...t.seen, ...me.hand.map(c => c.id)]);
  const cards = [];
  for (let s = 0; s < 4; s++) for (let r = 2; r <= 14; r++) if (!gone.has(`${r}${SUITS[s]}`)) cards.push(s * 13 + r - 2);
  const room = t.players.map(p => (p.id === seat ? 0 : p.hand.length));
  const can = (p, card) => !(counting && t.players[p].voids[SUITS[Math.floor(card / 13)]]);
  const fixed = t.pass && t.phase !== 'pass' ? me.passed.map(code).filter(c => cards.includes(c)).map(c => [c, passTo(t, seat)]) : [];
  return { cards: cards.filter(c => !fixed.some(f => f[0] === c)), room, can, fixed };
}

/** Deal the unseen cards at random in a way that could be true. */
function imagine(u, own, random) {
  for (let attempt = 0; ; attempt++) {
    hands.fill(0);
    const room = u.room.slice();
    const give = (p, c) => { hands[p * 4 + Math.floor(c / 13)] |= 1 << (c % 13); room[p]--; };
    for (const [c, p] of u.fixed) give(p, c);
    const deck = u.cards.map(c => [random() + [0, 1, 2, 3].filter(p => room[p] > 0 && u.can(p, c)).length * 2, c]).sort((a, b) => a[0] - b[0]);
    let ok = true;
    for (const [, c] of deck) {
      let total = 0;
      for (let p = 0; p < 4; p++) if (room[p] > 0 && (attempt > 12 || u.can(p, c))) total += room[p];
      if (!total) { ok = false; break; }
      let x = random() * total;
      for (let p = 0; p < 4; p++) if (room[p] > 0 && (attempt > 12 || u.can(p, c)) && (x -= room[p]) <= 0) { give(p, c); break; }
    }
    if (!ok && attempt <= 12) continue;
    for (const [s, m] of own.entries()) hands[u.seat * 4 + s] = m;
    return;
  }
}

const masks = cards => { const m = [0, 0, 0, 0]; for (const c of cards) m[SUITS.indexOf(c.s)] |= 1 << (c.r - 2); return m; };

function trickState(t) {
  const best = t.trick.reduce((b, x) => (!b || (x.card.s === b.card.s && x.card.r > b.card.r) ? x : b), null);
  const holders = t.players.filter(p => p.got.length);
  return {
    turn: t.turn, n: t.trick.length, tricks: t.tricks, broken: t.broken, queen: !t.seen.includes('12s'),
    suit: best ? SUITS.indexOf(t.trick[0].card.s) : 0, high: best ? best.card.r - 2 : 0, by: best ? best.seat : 0,
    pts: t.trick.reduce((n, x) => n + pointsOf(x.card), 0), left: 26 - t.players.reduce((n, p) => n + taken(p), 0),
    sole: holders.length === 0 ? -1 : holders.length === 1 ? holders[0].id : -2
  };
}

/* ---------------------------------------------------------------- choosing */

/** Is this the kind of hand that could take everything? 0 to 1. */
export function moonPower(hand, hope = 0) {
  let v = 0;
  for (const s of SUITS) {
    const suit = hand.filter(c => c.s === s).map(c => c.r).sort((a, b) => b - a);
    suit.forEach((r, i) => { if (r >= 14 - i) v += s === 'h' ? 1.5 : 1; });
    if (suit.length >= 6 && suit[0] >= 13) v += suit.length - 5;
    if (s === 'h' && suit.length && suit[0] < 13) v -= 1.5; // someone will take a heart
  }
  return clamp((v - 2.5 + hope) / 5, 0, 1);
}

/** Who this bot would most like to hurt: {seat, how much}. */
function target(t, bot, read) {
  const tr = bot.trait, others = t.players.filter(p => p.id !== bot.id);
  if (bot.grudge >= 0 && (tr.quirk === 'grudge' || bot.tilt > 50) && t.players[bot.grudge]) return { seat: bot.grudge, by: 0.2 + tr.spite * 0.5 };
  if (read.aim > 0.12) return { seat: 0, by: read.aim * (0.5 + tr.spite) };
  const leader = others.reduce((a, b) => (b.stack > a.stack ? b : a));
  return { seat: leader.id, by: tr.spite * (leader.id === 0 && read.aim < 0 ? 0.1 : 0.35) };
}

const average = (t, bot, options, eachDeal, samples, random) => {
  const sum = options.map(() => 0);
  for (let i = 0; i < samples; i++) eachDeal((k, v) => { sum[k] += v; }, random);
  return sum.map(v => v / samples);
};

/** The least harmful card without thinking about it. Also plays for you when your clock runs out. */
export function autoCard(t, seat) {
  const legal = legalCards(t, seat);
  if (legal.length === 1) return legal[0].id;
  hands.fill(0);
  masks(t.players[seat].hand).forEach((m, s) => { hands[seat * 4 + s] = m; });
  const pickCode = habit(seat, trickState(t), 0, () => 0.5);
  return (legal.find(c => code(c) === pickCode) || legal[0]).id;
}

/** Cards that are as good as each other (nothing unseen between them) are only thought about once. */
function distinct(legal, own, seen) {
  return legal.filter(c => {
    const up = own.find(x => x.s === c.s && x.r > c.r && Array.from({ length: x.r - c.r - 1 }, (_, i) => `${c.r + 1 + i}${c.s}`).every(id => seen.includes(id)));
    return !up || pointsOf(up) !== pointsOf(c) || !legal.includes(up);
  });
}

/**
 * Which card a bot plays.
 * @returns {{id: string, hard: number, reason: string}} `hard` is how close the decision was, 0 to 1
 */
export function choosePlay(t, seat, random = Math.random) {
  const bot = t.players[seat], legal = legalCards(t, seat);
  if (legal.length === 1) return { id: legal[0].id, hard: 0, reason: 'forced' };
  if (bot.awayFor > 0) return { id: autoCard(t, seat), hard: 0, reason: 'away' };
  const tr = bot.trait, read = getAdaptiveRead(t, bot), tilted = bot.tilt > 60;
  let iq = tr.iq * (tilted && tr.onTilt !== 'scared' ? 0.6 : 1), risk = clamp(tr.risk + (tilted ? { spew: 0.4, scared: -0.4 }[tr.onTilt] || 0 : 0) - pressure(t, bot) * 0.5, 0, 1.2);
  if (tr.quirk === 'front') risk = clamp(risk + (bot.stack >= bot.startStack ? 0.25 : -0.35), 0, 1);
  const g = trickState(t), own = masks(bot.hand), aim = target(t, bot, read);
  const u = { ...unseen(t, seat, iq > 0.3), seat }, options = distinct(legal, bot.hand, t.seen);
  // Still possible to take them all? The dreamers start earlier.
  const mine = taken(bot), clear = g.sole === -1 || g.sole === seat;
  const dream = clear && (mine >= 9 + (1 - tr.moon) * 7 || (bot.plan === 'moon' && mine + (13 - t.tricks) >= 0) || moonPower(bot.hand, (tr.moon - 0.3) * 3) * (0.35 + tr.moon * 1.6) + mine / 26 > 0.5);
  const alone = shooter(t, read.alert > 0.3 ? 4 : 7), watched = alone && alone.id !== seat ? 1 << alone.id : 0;
  const plans = dream ? [0, 1] : [0];
  const samples = Math.round(4 + iq * iq * 44), out = [0, 0, 0, 0];
  const start = t.players.map(taken);
  const value = average(t, bot, options.flatMap(() => plans), add => {
    imagine(u, own, random);
    const deal = hands.slice();
    options.forEach((c, i) => plans.forEach((plan, k) => {
      hands.set(deal);
      pts.set(start);
      playOut(g, seat, code(c), (plan << seat) | (random() < 0.5 ? watched : 0), random);
      worth(out);
      let v = out[seat] - out[aim.seat] * aim.by * 0.5;
      if (pts[seat] < 26 && pts[seat] > 9) v -= (1 - risk) * (pts[seat] - 9) * 0.35;
      if (plan) v += (tr.moon - 0.4) * 14;
      add(i * plans.length + k, v);
    }));
  }, samples, random);
  const scores = options.map((c, i) => {
    let v = Math.max(...plans.map((_, k) => value[i * plans.length + k]));
    v += (random() + random() - 1) * (1 - iq) * 4.5;
    if (!t.trick.length && c.s === 's' && c.r < 12 && g.queen) v += tr.hunt * 1.6 + (tr.quirk === 'spades' ? 3 : 0);
    if (tr.quirk === 'hearts' && c.s === 'h' && (!t.trick.length || c.s !== t.trick[0].card.s)) v += 1.8;
    if (tr.quirk === 'hoard' && c.r >= 12 && t.tricks < 7) v -= 1.5;
    if (tr.quirk === 'block' && !t.trick.length && c.s === 'h' && g.sole >= 0 && g.sole !== seat) v += 2;
    if (tr.quirk === 'keepqueen' && c.id === '12s' && g.by === aim.seat) v += 3;
    return v;
  });
  const order = scores.map((v, i) => [v, i]).sort((a, b) => b[0] - a[0]), best = order[0][1];
  if (dream && value[best * 2 + 1] > value[best * 2]) bot.plan = 'moon'; else if (bot.plan === 'moon') bot.plan = null;
  return { id: options[best].id, hard: order.length > 1 ? clamp(1 - (order[0][0] - order[1][0]) / 3, 0, 1) : 0, reason: bot.plan === 'moon' ? 'moon' : watched ? 'stop' : 'play' };
}

/** How glad someone is to be rid of a card. */
function passValue(c, hand, quirk) {
  const suit = hand.filter(x => x.s === c.s), lows = suit.filter(x => x.r <= 7).length;
  let v = c.r - lows * 1.5 - (suit.length > 5 ? 5 : 0);
  if (c.s === 's') {
    const guards = suit.filter(x => x.r < 12).length;
    if (c.r === 12) v = guards >= 4 ? 4 : 20;
    else if (c.r > 12) v = guards >= 4 ? 4 : 17 + (c.r === 14 ? 1 : 0);
    else v = c.r - 14; // small spades are what keeps the queen away
  } else {
    if (c.s === 'h') v += c.r >= 10 ? 3 : -2;
    if (suit.length <= 3) v += 4 - suit.length + (quirk === 'void' ? 4 : 0);
  }
  if (quirk === 'keepqueen' && c.id === '12s') v -= 14;
  if (quirk === 'dodge' && c.s === 's' && c.r >= 12) v += 12;
  if (quirk === 'aces' && c.r === 14) v -= 30;
  if (quirk === 'long') v -= suit.length * 1.5;
  if (quirk === 'low') v += c.r * 0.6;
  return v;
}

const three = (hand, value) => hand.map(c => [value(c), c]).sort((a, b) => b[0] - a[0]).slice(0, 3).map(x => x[1]);

/** The three cards most people would pass from this hand. */
export const autoPass = hand => three(hand, c => passValue(c, hand)).map(c => c.id);

/** Which three cards a bot passes. Returns their ids. */
export function choosePass(t, seat, random = Math.random) {
  const bot = t.players[seat], tr = bot.trait, { hand } = bot;
  if (bot.awayFor > 0) return autoPass(hand);
  const plain = three(hand, c => passValue(c, hand, tr.quirk) + (random() - 0.5) * (1 - tr.iq) * 9);
  if (tr.iq < 0.4 && tr.moon < 0.6) return plain.map(c => c.id);
  // A few ways to do it, tried out against imagined hands.
  const suits = SUITS.map(s => hand.filter(c => c.s === s)).filter(x => x.length && x.length <= 3 && x[0].s !== 's').sort((a, b) => a.length - b.length);
  const choices = [plain];
  for (const suit of suits.slice(0, 2)) choices.push([...suit, ...three(hand.filter(c => !suit.includes(c)), c => passValue(c, hand, tr.quirk))].slice(0, 3));
  choices.push(three(hand, c => (c.s === 'h' ? c.r - 4 : c.r) - (c.id === '12s' ? 30 : 0)));
  const greedy = moonPower(hand, (tr.moon - 0.3) * 3) * (0.3 + tr.moon * 1.4) > 0.45;
  if (greedy) choices.push(three(hand, c => (c.s === 'h' && c.r < 11 ? 20 : 0) - c.r));
  const to = passTo(t, seat), base = { ...unseen(t, seat, false), seat }, samples = Math.round(6 + tr.iq * 16), out = [0, 0, 0, 0];
  const value = average(t, bot, choices, add => {
    imagine(base, masks(hand), random);
    const deal = hands.slice();
    choices.forEach((gone, i) => {
      hands.set(deal);
      // Three of theirs come back to you, more often high ones.
      const from = (seat + 4 - t.pass) % 4, back = [];
      while (back.length < 3) {
        let hit = -1;
        for (let tries = 0; tries < 3; tries++) {
          const c = Math.floor(random() * 52);
          if (hands[from * 4 + Math.floor(c / 13)] >> (c % 13) & 1 && (hit < 0 || c % 13 > hit % 13)) hit = c;
        }
        if (hit >= 0) { hands[from * 4 + Math.floor(hit / 13)] &= ~(1 << (hit % 13)); back.push(hit); }
      }
      for (const c of gone) { hands[seat * 4 + SUITS.indexOf(c.s)] &= ~(1 << (c.r - 2)); hands[to * 4 + SUITS.indexOf(c.s)] |= 1 << (c.r - 2); }
      for (const c of back) hands[seat * 4 + Math.floor(c / 13)] |= 1 << (c % 13);
      // Everyone has thirteen again: the one across the way makes up the difference.
      for (let p = 0; p < 4; p++) while (count(p) > 13) {
        const need = [0, 1, 2, 3].find(x => count(x) < 13), s = [0, 1, 2, 3].reduce((a, b) => (hands[p * 4 + b] > hands[p * 4 + a] ? b : a)), r = top(hands[p * 4 + s]);
        hands[p * 4 + s] &= ~(1 << r);
        hands[need * 4 + s] |= 1 << r;
      }
      let turn = 0;
      while (!(hands[turn * 4 + C] & 1)) turn++;
      pts.fill(0);
      playOut({ turn, n: 0, tricks: 0, broken: false, queen: true, suit: 0, high: 0, by: 0, pts: 0, left: 26, sole: -1 }, turn, 0, greedy && i === choices.length - 1 ? 1 << seat : 0, random);
      worth(out);
      add(i, out[seat] + (greedy && i === choices.length - 1 ? (tr.moon - 0.4) * 14 : 0));
    });
  }, samples, random);
  const best = value.map((v, i) => [v + (i ? 0 : 0.8) + (random() - 0.5) * (1 - tr.iq) * 3, i]).sort((a, b) => b[0] - a[0])[0][1];
  if (greedy && best === choices.length - 1) bot.plan = 'moon';
  return choices[best].map(c => c.id);
}
const count = p => size(hands[p * 4]) + size(hands[p * 4 + 1]) + size(hands[p * 4 + 2]) + size(hands[p * 4 + 3]);

/* ---------------------------------------------------------------- timing */

/**
 * How long someone takes, in ms at normal speed: quick on obvious ones, long on
 * close ones, and sometimes just busy on another table. The turn clock is 20 s, and the longest go into the time bank.
 */
export function thinkTime(t, bot, move, random = Math.random) {
  const tr = bot.trait, tempo = tr.tempo * (bot.tilt > 60 ? 0.75 : 1);
  const points = t.trick.reduce((n, x) => n + pointsOf(x.card), 0);
  if (random() < 0.006) return 3200 + random() * (random() < 0.15 ? 11000 : 2600); // looking at something else
  if (move.reason === 'forced') return clamp((240 + random() * 300) * tempo, 200, 900) + (tr.id === 'tank' && random() < 0.3 ? 1500 : 0);
  let ms = 330 + random() * 420 + move.hard * (260 + points * 70) * (0.4 + random());
  if (!t.trick.length) ms += 200 + random() * 350; // choosing a suit
  if (tr.iq < 0.4) ms *= 0.8;
  if (move.reason === 'moon' && tr.iq < 0.6) ms += random() * 900; // you can see them plotting
  if (tr.id === 'tank' && random() < 0.25) ms += 1500;
  if (move.hard > 0.5 && points >= 4 && random() < 0.06 + move.hard * 0.08) ms += 2500 + random() * 9000;
  return clamp(ms * tempo, 220, 26000);
}
