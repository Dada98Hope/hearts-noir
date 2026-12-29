// A Hearts table as a plain-JSON state machine.
//
// Everything about a table lives in one serialisable object, so it can be saved
// after every step and resumed mid-hand if the phone kills the app. The UI drives
// it by looking at `t.phase`:
//
//   'pass'  -> everyone picks three cards; call passCards(t, seat, ids) for each seat
//   'play'  -> waiting for t.turn; call playCard(t, id)
//   'trick' -> four cards are down; call takeTrick(t)
//   'done'  -> no points left to play for; call settle(t)
//   'idle'  -> hand over (t.result set) or table fresh; call startHand(t)
//
// Money: every point you take costs you t.point, paid into the pot on the spot. Whoever
// ends the hand with the fewest points wins the pot. Shoot the moon and you get back
// what you paid, everyone else pays for 26 points, and the pot is yours.
//
// Seat 0 is always the human player ("hero"). Play goes 0, 1, 2, 3: seat 1 is on your left.

import { ALL_POINTS, RESULTS, cardText, isQueen, pointsOf, resultOf, shuffledDeck, sortHand, sumPoints } from './cards.js';
import { CASH_TIERS, EVENTS } from '../data/tiers.js';
import { SEATS, createField, eliminate, onBubble, playOthers, playOut, prizeFor, regroupTables, standings } from './field.js';
import { newcomer, person, tablesAt } from './people.js';
import { L, cash as dollars, fmt } from '../i18n.js';

export const MAX_TIMEBANK = 3;
/** Which way three cards go, hand after hand: how many seats further on. 0 means nobody passes. */
export const PASSES = [1, 3, 2, 0];

/* ------------------------------------------------------------------ queries */

export const isCash = t => t.mode === 'quick';
export const tierOf = t => (t.event ? EVENTS.find(e => e.id === t.event) : CASH_TIERS[t.tier]);
export const levelLength = t => tierOf(t).hands;
export const money = (t, n) => (isCash(t) ? dollars(n) : fmt(n));
/** Points taken so far this hand. */
export const taken = p => sumPoints(p.got);
/** Points nobody has taken yet. */
const pointsOut = t => ALL_POINTS - t.players.reduce((n, p) => n + taken(p), 0);

/** Whoever holds every point taken so far, once it starts to look like more than an accident. Null otherwise. */
export function shooter(t, least = 5) {
  const with_ = t.players.filter(p => p.got.length);
  return with_.length === 1 && taken(with_[0]) >= least ? with_[0] : null;
}

/** The card winning the trick so far: {seat, card}, or null. */
export const winning = t => t.trick.reduce((best, x) => (!best || (x.card.s === best.card.s && x.card.r > best.card.r) ? x : best), null);

/** The cards a seat may play right now. */
export function legalCards(t, seat) {
  const { hand } = t.players[seat];
  if (!t.trick.length) {
    if (t.tricks === 0) return hand.filter(c => c.id === '2c');
    const safe = hand.filter(c => c.s !== 'h');
    return t.broken || !safe.length ? hand : safe;
  }
  const suit = hand.filter(c => c.s === t.trick[0].card.s);
  if (suit.length) return suit;
  // Nobody bleeds on the first trick, unless there's nothing else to give.
  const clean = t.tricks === 0 ? hand.filter(c => !pointsOf(c)) : hand;
  return clean.length ? clean : hand;
}

/** Why a card can't be played, for a message. '' if it can. */
export function whyNot(t, seat, id) {
  if (legalCards(t, seat).some(c => c.id === id)) return '';
  if (!t.trick.length) return t.tricks === 0 ? 'The two of clubs leads the first trick' : "Hearts haven't been broken yet";
  return t.players[seat].hand.some(c => c.s === t.trick[0].card.s) ? 'You have to follow suit' : 'No points on the first trick';
}

export function pushLog(t, msg) {
  t.log.push(msg);
  if (t.log.length > 160) t.log.shift();
}

/* ------------------------------------------------------------ table creation */

const newTableId = () => globalThis.crypto.randomUUID();
const tableNumber = random => 1000 + Math.floor(random() * 8999);
const emptyRead = () => ({ hands: 0, points: 0, clean: 0, queens: 0, moons: 0, tries: 0 });

const seatFields = () => ({ hand: [], dealt: [], got: [], passed: [], received: [], paid: 0, voids: {}, busted: false, last: null, plan: null });

/** Seat a regular. `met` is how many hands you've played with them before. */
function createBot(t, id, stack, { name, midSession = false, random }) {
  const who = person(name);
  const { trait } = who;
  const bot = {
    ...seatFields(),
    id, isHero: false, name, country: who.country, avatar: who.avatar, estYear: who.since, trait,
    stack, startStack: stack,
    confidence: 42 + Math.floor(random() * 24), tilt: Math.floor(random() * 22 * trait.tiltSens),
    hands: 0, points: 0, clean: 0, queens: 0, wins: 0, moons: 0,
    met: t.known?.[name] || 0,           // hands played with you before, so how well they know you
    handsLeft: 5 + Math.floor(random() * random() * 45), // when they plan to get up
    awayFor: 0, dry: 0, grudge: -1       // dry: hands since they last won a pot; grudge: who gave them the queen
  };
  if (midSession) {
    // They've been here a while, so the table has already seen how they play.
    const skill = trait.iq, near = (v, range) => Math.max(0, v + (random() - 0.5) * range);
    bot.hands = 6 + Math.floor(random() * 26);
    bot.points = Math.round(bot.hands * near(8.1 - skill * 2.6, 1.6));
    bot.clean = Math.round(bot.hands * near(0.14 + skill * 0.14, 0.1));
    bot.queens = Math.round(bot.hands * near(0.32 - skill * 0.13, 0.12));
    bot.wins = Math.max(bot.clean, Math.round(bot.hands * near(0.2 + skill * 0.14, 0.12)));
    bot.moons = random() < bot.hands * (0.004 + trait.moon * 0.03) ? 1 : 0;
    bot.startStack = Math.max(t.point * 40, Math.round((stack + (random() - 0.5) * t.point * 70) / t.point) * t.point);
  }
  return bot;
}

/** An empty chair. Only ever seen between hands: Hearts needs four. */
const openSeat = id => ({ ...seatFields(), id, isHero: false, gone: true, name: '', stack: 0 });

// Whoever just left doesn't walk straight back in.
const seated = t => new Set([...(t.left || []), ...t.players.filter(p => p && !p.isHero && !p.gone).map(p => p.name)]);

const botCashStack = (t, points) => Math.max(tierOf(t).min, Math.round(points) * t.point);

/**
 * Open a new table.
 * @param {string[]} [o.lineup] who is already sitting there; empty places go to whoever is around
 * @param {string} [o.event] a big tournament with many tables; decides stack and line-up
 * @param {boolean} [o.career] played with career money
 * @param {number} [o.invested] what the player has put in from their bankroll so far
 * @param {Record<string, number>} [o.known] hands played with each regular before
 * @param {string[]} [o.rivals] career rivals, who enter the same tournaments
 * @param {string | null} [o.champ] the reigning world champion, '' for you
 * @param {object} [o.history] the player's long-run tendencies, which regulars remember
 */
export function createTable({ mode, tier = 0, event = '', career = false, stack, invested, hero, lineup = [], room = '', tableNo, known = {}, rivals = [], champ = null, history = null, random = Math.random, now = Date.now() }) {
  const cash = mode === 'quick';
  const def = tierOf({ mode, tier, event });
  let field = null;
  if (event) {
    ({ field, lineup } = createField(def, { known, rivals, random, now }));
    stack = def.stack;
  }
  const t = {
    v: 1, id: newTableId(), mode, tier, event, field, career, room, tableNo: tableNo ?? tableNumber(random), point: cash ? def.point : def.levels[0], known, rivals, champ, history, chat: [],
    level: 1, handsHere: 0, handNum: cash ? 5 + Math.floor(random() * 40) : 0, passAt: Math.floor(random() * 4),
    invested: invested ?? stack, buys: 0, timebank: MAX_TIMEBANK,
    phase: 'idle', pass: 0, trick: [], lastTrick: null, tricks: 0, broken: false, pot: 0, turn: -1, queen: null,
    seen: [], read: emptyRead(), startStack: 0, result: null, outcome: null, log: [],
    players: [{ ...seatFields(), id: 0, isHero: true, name: hero.name, country: hero.country, stack, startStack: stack }]
  };
  for (let i = 1; i < SEATS; i++) {
    const name = lineup[i - 1] || newcomer(tier, new Set([...seated(t), ...lineup]), random, now);
    t.players.push(createBot(t, i, cash ? botCashStack(t, 90 + random() * 290) : stack, { name, midSession: cash, random }));
  }
  pushLog(t, cash
    ? L('Joined {room} at {x} a point with {stack}.', { room: room || `#${t.tableNo}`, x: dollars(t.point), stack: money(t, stack) })
    : L('{name} started. {stack} chips each, {x} a point.', { name: def.name, stack, x: t.point }));
  return t;
}

/** Same money, another table at these stakes (cash only, between hands). */
export function switchTable(t, random = Math.random, now = Date.now()) {
  const hero = t.players[0];
  const others = tablesAt(t.tier, now).filter(x => x.name !== t.room && x.players.length > 1);
  const next = others[Math.floor(random() * others.length)];
  return createTable({
    mode: 'quick', tier: t.tier, career: t.career, lineup: next?.players, room: next?.name, tableNo: next?.no,
    stack: hero.stack, invested: t.invested, hero, known: t.known, rivals: t.rivals, champ: t.champ, history: t.history, random, now
  });
}

/* --------------------------------------------------------------- between hands */

/**
 * People come and go between hands. Cash tables only. A chair never stays empty, since it takes four.
 * Returns what happened, as {kind: 'rebuy'|'leave'|'join'|'away'|'back', seat, name, why?, met?}.
 */
function refreshCashSeats(t, random, now) {
  const events = [];
  const sit = i => {
    const name = newcomer(t.tier, seated(t), random, now);
    const b = t.players[i] = createBot(t, i, botCashStack(t, 120 + random() * 180), { name, random });
    events.push({ kind: 'join', seat: i, name, met: b.met });
    pushLog(t, L('{name} sits down with {x}.', { name, x: money(t, b.stack) }));
  };
  t.players.forEach((b, i) => {
    if (b.isHero) return;
    if (b.awayFor > 0) {
      if (--b.awayFor > 0 && b.stack > 0) return;
      b.awayFor = 0;
      events.push({ kind: 'back', seat: i, name: b.name });
    }
    b.handsLeft--;
    let why = '';
    if (b.stack <= 0) {
      const angry = b.tilt > 55 && b.trait.onTilt === 'quit';
      if (!angry && random() < 0.35 + b.trait.risk * 0.4) {
        const amt = botCashStack(t, 120 + random() * 120);
        b.stack = amt;
        b.startStack += amt;
        events.push({ kind: 'rebuy', seat: i, name: b.name });
        pushLog(t, L('{name} buys back in for {x}.', { name: b.name, x: money(t, amt) }));
        return;
      }
      why = angry ? 'angry' : 'broke';
    } else if (b.tilt > 82 && b.trait.onTilt === 'quit' && random() < 0.4) why = 'angry';
    else if (b.stack > b.startStack + t.point * 150 && random() < 0.12) why = 'ahead';
    else if (b.handsLeft <= 0) why = 'done';
    if (why) {
      events.push({ kind: 'leave', seat: i, name: b.name, why });
      pushLog(t, b.stack > 0 ? L('{name} leaves with {x}.', { name: b.name, x: money(t, b.stack) }) : L('{name} leaves.', { name: b.name }));
      t.left = [...(t.left || []), b.name].slice(-8);
      sit(i);
      return;
    }
    // Phone rings, food's ready, someone at the door. The house plays their cards meanwhile.
    if (random() < 0.012) {
      b.awayFor = 1 + Math.floor(random() * 2);
      events.push({ kind: 'away', seat: i, name: b.name });
    }
  });
  return events;
}

/** Who came over from another table, and with how much. */
export function joinLine(t, name, back) {
  const x = fmt(t.players.find(p => p.name === name).stack);
  return back ? L('{name} is back at your table with {x}', { name, x }) : L('{name} came from another table with {x}', { name, x });
}

/**
 * Big tournaments, between hands: close and balance tables, which may move you.
 * Returns what changed: {moved, joined: [names], back: [names], left: [names], stage: ''|'bubble'|'money'|'final'}.
 * `back` are those of the joined who sat with you before.
 */
export function regroup(t, random = Math.random) {
  const f = t.field, news = { moved: false, joined: [], back: [], left: [], stage: '' };
  if (!f || t.phase !== 'idle' || t.outcome || f.ready) return news;
  f.ready = true;
  const hero = t.players[0];
  const here = [hero, ...t.players.filter(p => !p.isHero && !p.gone && !p.busted).map(p => [p.name, p.stack])];
  const mates = new Set(here.slice(1).map(m => m[0]));
  const groups = regroupTables([here, ...f.tables], random, m => m === hero);
  const mine = groups.find(g => g.includes(hero));
  f.tables = groups.filter(g => g !== mine);
  const stay = new Map(mine.filter(m => m !== hero));
  news.moved = mine !== here;
  if (!news.moved) news.left = [...mates].filter(n => !stay.has(n));
  f.met = [...new Set([...(f.met || []), ...[...mates].filter(n => !stay.has(n))])];
  // Anyone still here keeps their chair; the rest of the seats are cleared and filled again.
  t.players = t.players.map(p => {
    if (p.isHero) return p;
    p.fresh = '';
    return stay.delete(p.name) ? p : openSeat(p.id);
  });
  for (const [name, stack] of stay) {
    const i = t.players.findIndex(p => p.gone);
    t.players[i] = Object.assign(createBot(t, i, stack, { name, midSession: true, random }), { startStack: tierOf(t).stack });
    if (mates.has(name)) continue;
    news.joined.push(name);
    if (f.met.includes(name)) news.back.push(name);
    t.players[i].fresh = f.met.includes(name) ? 'Back again' : 'New here';
  }
  for (const name of news.left) pushLog(t, L('{name} was moved to another table', { name }));
  if (!news.moved) for (const name of news.joined) pushLog(t, joinLine(t, name, news.back.includes(name)));
  if (news.moved) {
    t.tableNo = tableNumber(random);
    pushLog(t, L("You've been moved to table {n}.", { n: String(t.tableNo) }));
  }
  if (!f.tables.length && !f.final) { f.final = f.money = true; news.stage = 'final'; }
  else if (f.left <= f.paid && !f.money) { f.money = true; news.stage = 'money'; }
  else if (onBubble(f) && !f.bubble) { f.bubble = true; news.stage = 'bubble'; }
  return news;
}

/**
 * After a hand in a big tournament: everyone else plays theirs, and those out of chips get their place.
 * The final table ends the way a game of Hearts does: as soon as someone runs out, and chips decide the rest.
 */
function settleField(t, random) {
  const f = t.field, hero = t.players[0];
  const here = t.players.filter(p => !p.busted && !p.gone && p.stack <= 0);
  for (const p of here) p.busted = true;
  const busts = eliminate(f, [...here.map(p => ({ name: p.isHero ? null : p.name, had: p.paid })), ...playOthers(f, t.point, random)]);
  f.ready = false;
  for (const p of here) {
    p.place = busts.find(b => b.name === (p.isHero ? null : p.name)).place;
    pushLog(t, L('{name} is out in place {n}.', { name: p.name, n: p.place }));
  }
  const { seats = 0, win } = tierOf(t); // a satellite stops as soon as everyone left has a seat
  if (!hero.busted && f.left > Math.max(SEATS - 1, seats)) return;
  let place;
  if (hero.busted) {
    ({ place } = busts.find(b => b.name === null));
    playOut(t, tierOf(t), random);
  } else {
    const rest = standings(t);
    place = rest.findIndex(p => p.you) + 1;
    f.finals = [...rest.map((p, i) => ({ place: i + 1, name: p.you ? null : p.name })), ...f.finals];
    for (const p of rest) if (!p.you && f.gone && Object.hasOwn(f.gone, p.name)) f.gone[p.name] = rest.indexOf(p) + 1;
  }
  t.outcome = seats ? { won: false, place, prize: 0, ticket: place <= seats ? win : '' } : { won: place === 1, place, prize: prizeFor(f, place) };
}

/** Get up and leave a big tournament: you finish as the next one out. */
export function quitField(t, random = Math.random) {
  const f = t.field, place = f.left;
  eliminate(f, [{ name: null, had: 0 }]);
  Object.assign(t.players[0], { busted: true, stack: 0 });
  playOut(t, tierOf(t), random);
  t.outcome = { won: false, place, prize: tierOf(t).seats ? 0 : prizeFor(f, place) };
}

/* ---------------------------------------------------------------- hand flow */

/** Deal a new hand. Returns null if you have no chips to play for. */
export function startHand(t, { random = Math.random, deck, now = Date.now() } = {}) {
  if (t.phase !== 'idle' || t.outcome) throw new Error('hand already running');
  const hero = t.players[0];
  const events = isCash(t) && hero.stack > 0 ? refreshCashSeats(t, random, now) : [];
  regroup(t, random);

  // Clear the previous hand even if a new one can't start.
  Object.assign(t, { trick: [], lastTrick: null, tricks: 0, broken: false, pot: 0, turn: -1, queen: null, seen: [], result: null });
  for (const p of t.players) Object.assign(p, { hand: [], dealt: [], got: [], passed: [], received: [], paid: 0, voids: {}, last: null, plan: null });
  if (hero.stack <= 0) return null;

  t.handNum++;
  t.handsHere++;
  let levelUp = false;
  if (!isCash(t)) {
    const { levels } = tierOf(t);
    const lvl = Math.min(levels.length, 1 + Math.floor((t.handsHere - 1) / levelLength(t)));
    if (lvl !== t.level) {
      t.level = lvl;
      t.point = levels[lvl - 1];
      levelUp = true;
      pushLog(t, L('Now {x} a point (level {n}).', { x: t.point, n: lvl }));
    }
  }
  if (t.handsHere % 4 === 0) {
    t.timebank = Math.min(MAX_TIMEBANK, t.timebank + 1);
    for (const p of t.players) if (p.timebank < MAX_TIMEBANK) p.timebank++;
  }

  pushLog(t, `— ${L('Hand #{n} · {x} a point', { n: String(t.handNum), x: money(t, t.point) })} —`);
  const cards = deck ? deck.slice() : shuffledDeck();
  for (const p of t.players) {
    p.hand = sortHand(cards.splice(0, 13));
    p.dealt = p.hand.slice();
    if (!p.isHero) p.hands++;
  }
  t.startStack = hero.stack;
  t.read.hands++;
  t.pass = PASSES[t.passAt++ % PASSES.length];
  if (t.pass) t.phase = 'pass'; else begin(t);
  return { events, levelUp };
}

/** The two of clubs leads. */
function begin(t) {
  t.turn = t.players.findIndex(p => p.hand.some(c => c.id === '2c'));
  t.phase = 'play';
}

/** Who a seat passes to, and who it gets cards from. */
export const passTo = (t, seat) => (seat + t.pass) % SEATS;
export const passFrom = (t, seat) => (seat + SEATS - t.pass) % SEATS;

/** Three cards from one seat. They change hands once everyone has chosen. Returns true when they did. */
export function passCards(t, seat, ids) {
  if (t.phase !== 'pass') throw new Error('nobody is passing');
  const p = t.players[seat], cards = p.hand.filter(c => ids.includes(c.id));
  if (cards.length !== 3 || p.passed.length) throw new Error('pass exactly three cards, once');
  p.passed = cards;
  if (t.players.some(x => !x.passed.length)) return false;
  for (const x of t.players) x.hand = x.hand.filter(c => !x.passed.some(y => y.id === c.id)); // by id: a resumed game has copies
  for (const x of t.players) {
    const to = t.players[passTo(t, x.id)];
    to.received = x.passed;
    to.hand = sortHand([...to.hand, ...x.passed]);
  }
  const me = t.players[0];
  pushLog(t, L('You pass {cards} to {name}.', { cards: me.passed.map(cardText).join(' '), name: t.players[passTo(t, 0)].name }));
  pushLog(t, L('{name} passes you {cards}.', { cards: me.received.map(cardText).join(' '), name: t.players[passFrom(t, 0)].name }));
  begin(t);
  return true;
}

/**
 * The player whose turn it is plays a card.
 * @returns {{seat, card, broke: boolean, queen: boolean}} `broke` if this was the first heart, `queen` if it's the queen of spades
 */
export function playCard(t, id) {
  if (t.phase !== 'play') throw new Error('no card expected');
  const seat = t.turn, p = t.players[seat], card = legalCards(t, seat).find(c => c.id === id);
  if (!card) throw new Error(`${id} can't be played`);
  const lead = t.trick[0]?.card;
  if (lead && card.s !== lead.s) p.voids[lead.s] = true;
  p.hand = p.hand.filter(c => c !== card);
  const broke = card.s === 'h' && !t.broken;
  if (broke) t.broken = true;
  t.trick.push({ seat, card });
  t.seen.push(card.id);
  if (isQueen(card)) t.queen = { by: seat, to: -1 };
  if (t.trick.length === SEATS) {
    t.phase = 'trick';
    t.turn = -1;
  } else t.turn = (seat + 1) % SEATS;
  return { seat, card, broke, queen: isQueen(card) };
}

/** Pay into the pot; nobody pays more than they have. */
function pay(t, p, points) {
  const x = Math.min(p.stack, points * t.point);
  p.stack -= x;
  p.paid += x;
  t.pot += x;
  return x;
}

/**
 * The highest card of the suit led takes the trick, and its points are paid for.
 * @returns {{seat, points, paid, queen: boolean}}
 */
export function takeTrick(t) {
  if (t.phase !== 'trick') throw new Error('the trick is not finished');
  const { seat } = winning(t), p = t.players[seat], cards = t.trick.map(x => x.card);
  const points = sumPoints(cards), queen = cards.some(isQueen);
  p.got.push(...cards.filter(c => pointsOf(c)));
  if (queen) t.queen.to = seat;
  const paid = points ? pay(t, p, points) : 0;
  for (const x of t.players) x.last = null;
  if (points) p.last = queen ? { type: 'allin', verb: `+${points}` } : { type: 'raise', verb: `+${points}` };
  pushLog(t, L(points ? '{cards}: {name} takes {n} {n:point|points}.' : '{cards}: {name}.', { cards: cards.map(cardText).join(' '), name: p.name, n: points }));
  t.lastTrick = { seat, cards: t.trick };
  t.trick = [];
  t.tricks++;
  // Once every point has been taken the rest of the cards don't matter.
  if (!pointsOut(t) || !p.hand.length) t.phase = 'done';
  else {
    t.phase = 'play';
    t.turn = seat;
  }
  return { seat, points, paid, queen };
}

/** Pay out the pot, update reads and moods, and finish the hand. */
export function settle(t, { random = Math.random } = {}) {
  if (t.phase !== 'done') throw new Error('the hand is not over');
  const hero = t.players[0];
  const points = t.players.map(taken);
  const moon = points.indexOf(ALL_POINTS);
  let winners;
  if (moon >= 0) {
    const p = t.players[moon];
    for (const x of t.players) if (x !== p) pay(t, x, ALL_POINTS);
    winners = [{ seat: moon, amount: t.pot }];
    p.last = { type: 'allin', verb: 'Moon!' };
    pushLog(t, L('{name} shoots the moon!', { name: p.name }));
  } else {
    const low = Math.min(...points), seats = t.players.filter(p => points[p.id] === low).map(p => p.id);
    const share = Math.floor(t.pot / seats.length);
    let odd = t.pot - share * seats.length;
    winners = seats.map(seat => ({ seat, amount: share + (odd-- > 0 ? 1 : 0) }));
  }
  const pot = t.pot, won = new Map(winners.map(w => [w.seat, w.amount]));
  for (const w of winners) t.players[w.seat].stack += w.amount;
  Object.assign(t, { pot: 0, turn: -1, phase: 'idle' });
  for (const w of winners) pushLog(t, L('{name} wins {x} with {n} {n:point|points}.', { name: t.players[w.seat].name, x: money(t, w.amount), n: points[w.seat] }));

  for (const p of t.players) {
    const pts = points[p.id], good = won.has(p.id);
    if (p.isHero) continue;
    p.points += moon < 0 ? pts : p.id === moon ? 0 : ALL_POINTS;
    p.queens += t.queen?.to === p.id && moon < 0;
    p.clean += pts === 0 && moon < 0;
    p.wins += good;
    p.moons += p.id === moon;
    p.dry = good ? 0 : p.dry + 1;
    const hurt = moon >= 0 ? (p.id === moon ? 0 : 20) : pts >= 13 ? 24 : pts >= 7 ? 8 : 0;
    p.confidence = Math.max(10, Math.min(100, p.confidence + (good ? 8 : -hurt * 0.6)));
    p.tilt = Math.max(0, Math.min(100, p.tilt + (good ? -10 : hurt * p.trait.tiltSens) - 1.5)); // it wears off
    if (moon < 0 && t.queen?.to === p.id && t.queen.by !== p.id) p.grudge = t.queen.by; // they remember who did it
  }
  const mine = points[0];
  t.read.points += mine;
  t.read.clean += mine === 0;
  t.read.queens += t.queen?.to === 0;
  t.read.moons += moon === 0;
  t.read.tries += mine >= 20;
  if (hero.paid >= t.point * 13 && !won.has(0)) t.steam = t.handNum; // the table noticed that hurt

  t.result = {
    winners, pot, points, moon, queen: t.queen, rival: rivalOf(t, won, points),
    record: handRecord(t, { won: won.get(0) || 0, points, moon })
  };
  if (t.field) settleField(t, random);
  return t.result;
}

/** Who the player won chips from, or lost them to, this hand. */
function rivalOf(t, won, points) {
  const hero = t.players[0], others = t.players.slice(1);
  if (won.has(0)) {
    const payer = others.filter(p => !won.has(p.id)).sort((a, b) => b.paid - a.paid || points[b.id] - points[a.id])[0];
    return payer?.paid ? { name: payer.name, d: Math.min(payer.paid, Math.max(0, won.get(0) - hero.paid)) } : null;
  }
  const winner = others.find(p => won.has(p.id));
  return winner && hero.paid ? { name: winner.name, d: -hero.paid } : null;
}

/** The hero's stat line for this hand, in the shape the save file stores. */
function handRecord(t, { won, points, moon }) {
  const hero = t.players[0], pts = points[0], result = resultOf(pts, moon === 0);
  return {
    net: hero.stack - t.startStack, point: t.point, won: won > 0, pot: won, points: pts,
    clean: pts === 0 && moon < 0, moon: moon === 0, mooned: moon > 0,
    queen: moon < 0 && t.queen?.to === 0, gave: t.queen?.by === 0 && t.queen.to > 0,
    dist: result, label: RESULTS[result],
    hand: hero.dealt.map(({ r, s }) => ({ r, s })), got: hero.got.map(({ r, s }) => ({ r, s })),
    with: t.players.filter(p => !p.isHero && !p.gone).map(p => p.name)
  };
}

/** Stat line for walking away mid-hand: whatever you've paid is gone. Null between hands. */
export function abandonRecord(t) {
  if (t.phase === 'idle') return null;
  return { ...handRecord(t, { won: 0, points: t.players.map(taken), moon: -1 }), clean: false, left: true };
}
