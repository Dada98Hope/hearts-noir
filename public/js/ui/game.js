// Runs the table on screen: asks the engine what's next, waits for you or the
// bots, plays the sounds and animations, and books results into the save.
import { store } from '../app.js';
import { TEMPERS } from '../data/players.js';
import { CASH_TIERS } from '../data/tiers.js';
import { openCoronation } from './career.js';
import { nth, openDayEnd, openFinalTable, openStandings, resultRows } from './field.js';
import { prizeFor, standings } from '../engine/field.js';
import { eventById } from '../career.js';
import { cardText } from '../engine/cards.js';
import { person, portrait } from '../engine/people.js';
import { autoCard, autoPass, choosePass, choosePlay, getAdaptiveRead, thinkTime } from '../engine/bot.js';
import { afterHand as handTalk, answer as reply, comings, greetings, impatient, onBroken, onLevel, onPass, onStage, onTrick, smallTalk } from '../engine/chat.js';
import { onCheer, onIdle, onJoin, onJoke, onPressure, onResult, onThink, onTrick as trickFaces, onWords, throwBack, throwing } from '../engine/reactions.js';
import {
  MAX_TIMEBANK, abandonRecord, createTable, isCash, legalCards, passCards, passFrom, passTo, playCard, quitField, regroup, joinLine, settle, shooter, startHand, switchTable, takeTrick, tierOf, whyNot
} from '../engine/table.js';
import { SPEEDS } from '../save.js';
import { $, ICON, L, cash, chipCard, dec, esc, flag, fmt, pct, setHTML, signed, toast, trendClass } from './dom.js';
import { closeSheet, isSheetOpen, openSheet, refreshSheet } from './sheet.js';
import { sfx } from './sfx.js';
import { applyPrefs, pace } from './prefs.js';
import { openSettings } from './settings.js';
import { combined, openStats } from './stats.js';
import { TAGS, chips, collectTrick, confetti, flyCard, flyChips, handRect, popEmoji, mountSeats, renderHand, renderHeroAvatar, renderSeats, renderTable, shakeCard, tossEmoji, TYPING } from './tableView.js';

const CLOCK = 20, PASSING = 30, BANK = 15;

let t = null;            // the table (engine state)
let run = 0;             // bumped to cancel whatever the loop is doing
let skip = null;         // resolves the current pause early
let answer = null;       // resolves with your cards when it's your move
let clockTimer = null;
let autoTimer = null;
let auto = null;         // { left, held } countdown to the next hand
let arrivals = [], returned = [], departed = []; // big tournaments: who was just moved to your table, or away from it
let unread = 0;           // chat messages since the panel was last open
let exit = () => {};     // back to lobby
let ui;

/* `picked` are the cards you've lifted: three to pass, or one to play, also ahead of your turn. `fresh` are those just passed to you. */
const freshUi = () => ({ says: new Map(), think: null, dealing: false, clock: null, picked: [], fresh: [], mine: false });
const hero = () => t.players[0];
const pick = a => a[Math.floor(Math.random() * a.length)];
/* Laptops: the chat has a place of its own and never closes. Same query as css/wide.css. */
const wide = matchMedia('(min-width: 1000px) and (min-height: 540px)');
const chatDocked = () => wide.matches && store.cfg.chatEnabled;
const paused = () => isSheetOpen() || document.hidden;

/* ------------------------------------------------------------- lifecycle */

export function initGame({ onExit }) {
  exit = onExit;
  $('btn-menu').innerHTML = ICON.menu;
  $('btn-chat').innerHTML = ICON.chat;

  $('btn-field').innerHTML = ICON.trophy;
  $('btn-field').onclick = () => openStandings(t);
  $('btn-menu').onclick = openMenu;
  $('btn-speed').onclick = () => store.setCfg({ speed: SPEEDS[(SPEEDS.indexOf(store.cfg.speed) + 1) % SPEEDS.length] });
  $('btn-sound').onclick = () => store.setCfg({ sound: !store.cfg.sound });
  $('btn-chat').onclick = () => {
    $('chat-tray').hidden = !$('chat-tray').hidden;
    unread = 0;
    drawChat();
  };
  $('btn-timebank').onclick = useTimebank;
  $('hero-seat').onclick = () => store.setCfg({ amounts: store.cfg.amounts === 'points' ? 'cash' : 'points' });
  $('trick').onclick = peek;
  $('hero-cards').onclick = e => { const b = e.target.closest('[data-card]'); if (b) tapCard(b.dataset.card); };
  $('seats').onclick = e => {
    const seat = e.target.closest('button') && e.target.closest('[data-seat]');
    if (seat && !t.players[seat.dataset.seat].gone) openOpponent(Number(seat.dataset.seat));
  };
  $('dock').onclick = e => {
    const b = e.target.closest('[data-do]');
    if (b) DOCK[b.dataset.do]?.();
  };

  $('chat-quick').innerHTML = ['gl', 'nh', 'gg'].map(s => `<button class="btn" data-say="${s}">${s}</button>`).join('')
    + ['👏', '😂', '💀', '😎', '🤔', '😱', '🤬', '🍀', '🎉'].map(s => `<button class="btn emoji" data-say="${s}">${s}</button>`).join('');
  $('chat-form').onsubmit = e => {
    e.preventDefault();
    const text = $('chat-text').value.trim();
    $('chat-text').value = '';
    if (text) say(text);
  };
  $('chat-tray').onclick = e => { const b = e.target.closest('[data-say]'); if (b) say(b.dataset.say); };

  document.addEventListener('keydown', onKey);
  // A button clicked with the mouse shouldn't keep the keyboard to itself.
  $('table').addEventListener('click', e => { if (e.detail) e.target.closest('button')?.blur(); });
  wide.addEventListener('change', () => {
    if (!t) return;
    $('chat-tray').hidden = true;
    placeChat();
  });

  // Settings can change mid-hand.
  store.subscribe(() => { if (t && !$('table').hidden) { drawChrome(); draw(); } });
}

/** Put a table on screen and carry on from wherever it was saved. */
export function openTable(table) {
  t = table;
  Object.assign(hero(), { name: store.playerName, country: store.cfg.heroCountry });
  ui = freshUi();
  unread = 0;
  $('lobby').hidden = true;
  $('table').hidden = false;
  mountSeats(t);
  $('feed')._html = null;
  drawChrome();
  drawChat();
  navigator.storage?.persist?.().catch(() => {});
  loop();
}

/** What regulars remember of you: hands played together, and how you tend to play. */
function reputation() {
  const known = Object.fromEntries(Object.entries(store.state.people).map(([name, p]) => [name, p.hands]));
  const { hands, points, clean, queens, moons, dist } = combined(store.stats);
  return { known, history: { hands, points, clean, queens, moons, tries: dist.at(-1) } };
}

/** Chips going to (−) or coming back from (+) a cash table; `gain` is the final profit, once you leave. */
const moveCash = (d, id, gain = 0) => store.dispatch('bank', { d, gain }, id);

/** @param {{mode: string, tier?: number, event?: string, stack?: number, lineup?: string[], room?: string, tableNo?: number, ticket?: boolean}} o `ticket` means the entry is already won */
export function newTable({ ticket = false, ...o }) {
  const { rivals, champ } = store.career;
  const table = createTable({
    ...o, career: true, rivals: rivals.map(r => r.name), champ, ...reputation(),
    hero: { name: store.playerName, country: store.cfg.heroCountry }
  });
  if (isCash(table)) moveCash(-table.players[0].stack, `buy:${table.id}:0`);
  else store.dispatch('entry', { ev: table.event, cost: ticket ? 0 : tierOf(table).buyin, ticket }, `entry:${table.id}`);
  store.saveTable(table);
  sfx.join();
  openTable(table);
  deliver(greetings(t, store.state.people));
}

function stop() {
  run++;
  skip = answer = null;
  stopClock();
  stopAuto();
  $('chat-tray').hidden = !chatDocked();
}

/** Leave the screen but keep the seat; the saved table resumes from the lobby. */
function toLobby() {
  stop();
  closeSheet();
  sfx.ambience(false);
  $('table').hidden = true;
  $('lobby').hidden = false;
  t = null;
  exit();
}

/** Close out a table for good: take your chips home, or finish a tournament where you stand. */
export function leaveTable(table) {
  const stack = table.players[0].stack;
  const rec = abandonRecord(table);
  if (isCash(table)) {
    if (rec) bookHand(table, rec);
    moveCash(stack, `out:${table.id}`, stack - table.invested);
  } else if (!table.outcome) {
    quitField(table);
    bookOutcome(table);
  }
  store.clearTable();
  if (t) toLobby(); else exit();
  if (isCash(table)) toast(L('{x} back in your bankroll', { x: cash(stack) }));
  else toast(L('You finished {place} of {n}', { place: nth(table.outcome.place), n: table.field.total }));
}

const bookOutcome = table => {
  const { prize, place, ticket } = table.outcome;
  const { finals, total } = table.field;
  const rivals = Object.fromEntries((table.rivals || []).map(name => [name, finals.find(p => p.name === name)?.place || table.field.gone?.[name] || total]));
  store.dispatch('result', { ev: table.event, room: table.room, place, field: total, prize, ticket, champ: finals[0]?.name, ...(!tierOf(table).seats && { rivals }) }, `prize:${table.id}`);
};

const bookHand = (table, rec) => store.dispatch('hand', { m: table.mode, rec, chips: !!table.field }, `hand:${table.id}:${table.handNum}`);

/* ------------------------------------------------------------- main loop */

function wait(ms, id) {
  return new Promise(resolve => {
    const done = () => {
      clearTimeout(timer);
      if (skip === done) skip = null;
      resolve(id === run);
    };
    const timer = setTimeout(done, ms * pace());
    skip = done;
  });
}

async function loop() {
  const id = ++run;
  while (id === run) {
    if (t.phase === 'pass') {
      if (!await passing(id)) return;
    } else if (t.phase === 'play') {
      const p = t.players[t.turn];
      const card = p.isHero ? await heroTurn(id) : await botTurn(p, id);
      if (id !== run || !card) return;
      ui.think = null;
      const from = handRect(p.id, card);
      const ev = playCard(t, card);
      if (p.isHero) ui.picked = [];
      else ui.picked = ui.picked.filter(c => hero().hand.some(x => x.id === c));
      store.saveTable(t);
      if (ev.queen) sfx.allin(); else sfx.deal();
      if (ev.broke) {
        feed(L('Hearts are broken'));
        deliver(onBroken(t));
      } else if (p.isHero || t.trick.length === 1) feed('');
      draw();
      flyCard(p.id, from);
      if (!await wait(t.phase === 'trick' ? 120 : p.isHero ? 220 : 330, id)) return;
    } else if (t.phase === 'trick') {
      draw();
      if (!await wait(780, id)) return;
      const before = shooter(t, 16);
      collectTrick(t);
      const res = takeTrick(t);
      store.saveTable(t);
      if (res.points) {
        sfx.chip();
        flyChips(res.seat, Math.min(6, 1 + Math.floor(res.points / 2)));
        feed(res.seat === 0 ? L('You take {n} {n:point|points}', { n: res.points }) : L('{name} takes {n} {n:point|points}', { name: esc(t.players[res.seat].name), n: res.points }));
      } else sfx.fold();
      draw();
      react(trickFaces(t, res));
      deliver(onTrick(t, res));
      const all = shooter(t, 16);
      if (all && !before && t.phase === 'play') sfx.heartbeat(Math.round(2 * pace()));
      if (!await wait(res.queen ? 900 : res.points ? 620 : 420, id)) return;
    } else if (t.phase === 'done') {
      finishHand();
      return;
    } else if (t.result || t.outcome) {
      drawResult();
      afterHand(id);
      return;
    } else {
      if (!deal()) return;
      if (!await wait(620, id)) return;
    }
  }
}

const NEWS = {
  join: name => L('{name} sat down', { name }), leave: name => L('{name} left the table', { name }), rebuy: name => L('{name} bought back in', { name }),
  away: name => L('{name} is away', { name }), back: name => L('{name} is back', { name })
};

function deal() {
  if (t.topUp) {
    t.topUp = false;
    topUp();
  }
  const info = startHand(t);
  store.saveTable(t);
  ui = freshUi();
  $('feed')._html = null;
  if (!info) {
    draw();
    return false;
  }
  ui.dealing = true;
  sfx.deal();
  draw();
  ui.dealing = false;
  feed(t.pass ? '' : L('Nobody passes this time'));
  if (!t.pass) deliver(onPass(t));
  if (info.levelUp) {
    toast(L('Now {x} a point', { x: fmt(t.point) }));
    deliver(onLevel(t));
    react(onPressure(t));
  }
  for (const name of arrivals) {
    const p = t.players.find(x => x.name === name);
    if (p) info.events.push({ kind: 'join', seat: p.id, name });
  }
  const moves = [...departed.map(name => L('{name} was moved to another table', { name })), ...arrivals.map(name => joinLine(t, name, returned.includes(name)))];
  if (moves.length) feed(moves.map(esc).join('<br>'));
  arrivals = returned = departed = [];
  if (info.events.length) {
    if (store.cfg.showTicker && !moves.length) feed(esc(NEWS[info.events.at(-1).kind](info.events.at(-1).name)));
    deliver(comings(t, info.events, store.state.people));
    for (const e of info.events) if (e.kind === 'join') react(onJoin(t, e.seat));
  }
  return true;
}

function finishHand() {
  const res = settle(t);
  bookHand(t, { ...res.record, rival: res.rival });
  if (t.outcome) bookOutcome(t);
  // A finished tournament has nothing to come back to.
  if (t.outcome) store.clearTable(); else store.saveTable(t);
  const mine = res.winners.find(w => w.seat === 0);
  const huge = res.moon === 0;
  if (huge || t.outcome?.won) {
    sfx.bigWin();
    confetti();
    navigator.vibrate?.([30, 60, 30, 60, 80]);
  } else if (mine || t.outcome?.prize) sfx.win(); else sfx.chip();
  drawResult();
  for (const w of res.winners) flyChips(w.seat, 4, true);
  const talk = handTalk(t);
  deliver(talk.length ? talk : smallTalk(t));
  react(onResult(t));
  react(onIdle(t));
  needle(res);
  const thrown = throwing(t);
  if (thrown) {
    later(thrown.delay, () => tossEmoji(thrown.from, thrown.to, thrown.emoji));
    const back = thrown.to && throwBack(thrown.emoji);
    if (back) later(thrown.delay + 1900, () => tossEmoji(thrown.to, thrown.from, back));
  }
  afterHand(run);
}

function drawResult() {
  const r = t.result;
  if (r) {
    const name = seat => (seat === 0 ? L('You') : esc(t.players[seat].name));
    const [w] = r.winners;
    const line = r.moon === 0 ? L('You shot the moon! {x}', { x: chips(t, w.amount) })
      : r.moon > 0 ? L('{name} shot the moon', { name: name(r.moon) })
      : r.winners.length > 1 ? L('Shared: {names}', { names: r.winners.map(x => `${name(x.seat)} ${chips(t, x.amount)}`).join(', ') })
      : w.seat === 0 ? L('You win {x}', { x: chips(t, w.amount) }) : L('{name} wins {x}', { name: name(w.seat), x: chips(t, w.amount) });
    const score = r.points.map((n, i) => [n, i]).sort((a, b) => a[0] - b[0]).map(([n, i]) => `<span>${name(i)} <b>${n}</b></span>`).join('');
    feed(`${line}<span class="score tabular">${score}</span>`, true);
  }
  draw();
}

/** Between hands: tournament over, rebuy, or count down to the next deal. */
async function afterHand(id) {
  if (t.outcome) {
    if (await wait(1300, id)) openFinish();
  } else if (hero().stack <= 0) {
    if (await wait(1100, id)) openRebuy();
  } else if (store.cfg.autoDeal) startAuto();
}

function nextHand() {
  if (!t || t.phase !== 'idle' || t.outcome) return;
  if (hero().stack <= 0) return openRebuy();
  stopAuto();
  t.result = null;
  if (!t.field || changeTables()) loop();
}

/** Big tournaments, before each deal: new neighbours, a new table, or a new stage. Returns false while something is on screen first. */
function changeTables() {
  const news = regroup(t);
  Object.assign(t, { trick: [], lastTrick: null });
  for (const p of t.players) Object.assign(p, { hand: [], got: [], last: null });
  arrivals = news.moved ? [] : news.joined;
  returned = news.back;
  departed = news.left;
  if (news.moved || news.stage) ui = freshUi();
  if (news.moved) {
    sfx.join();
    toast(L("You've been moved to table {n}", { n: String(t.tableNo) }));
    deliver(greetings(t, store.state.people));
  }
  if (news.stage === 'bubble') toast(L('The bubble: the next ones out get nothing'));
  if (news.stage === 'money') {
    sfx.win();
    toast(L("You're in the money: at least {x}", { x: cash(prizeFor(t.field, t.field.left)) }));
  }
  if (news.stage) {
    deliver(onStage(t, news.stage));
    react(news.stage === 'bubble' ? onPressure(t) : onCheer(t));
  }
  const { day } = tierOf(t);
  if (news.stage !== 'final' && day && t.handsHere && t.handsHere % day === 0) {
    store.saveTable(t);
    draw();
    openDayEnd(t, t.handsHere / day, { go: () => { closeSheet(); if (t) loop(); }, lobby: toLobby });
    return false;
  }
  if (news.stage !== 'final') return true;
  store.saveTable(t);
  sfx.bigWin();
  confetti();
  draw();
  introduce();
  return false;
}

const introduce = () => openFinalTable(t, () => { closeSheet(); if (t) loop(); });

function startAuto() {
  stopAuto();
  auto = { left: { 2: 5, 0.5: 12, 0.3: 15 }[store.cfg.speed] || 9, held: false };
  drawDock();
  autoTimer = setInterval(() => {
    if (auto.held || paused()) return;
    if (--auto.left <= 0) nextHand(); else drawDock();
  }, 1000);
}

function stopAuto() {
  clearInterval(autoTimer);
  auto = autoTimer = null;
}

/* ------------------------------------------------------------- your turn */

/** Everyone picks three cards at the same time. Resolves once they've changed hands. */
async function passing(id) {
  const send = p => {
    if (id !== run || t.phase !== 'pass' || p.passed.length) return;
    passCards(t, p.id, choosePass(t, p.id));
    p.last = { type: 'fresh', verb: 'Ready' };
    store.saveTable(t);
  };
  const bots = () => t.players.filter(p => !p.isHero && !p.passed.length);
  if (!hero().passed.length) {
    const timers = bots().map(p => setTimeout(() => {
      if (paused()) return;
      send(p);
      if (id === run) renderSeats(t, ui);
    }, (900 + Math.random() * 6500) * p.trait.tempo * pace()));
    ui.mine = true;
    feed(L('Pass three cards to {name}', { name: esc(t.players[passTo(t, 0)].name) }));
    sfx.turn();
    startClock(PASSING);
    draw();
    const ids = await new Promise(resolve => { answer = resolve; });
    timers.forEach(clearTimeout);
    if (id !== run) return false;
    stopClock();
    ui.mine = false;
    ui.picked = [];
    passCards(t, 0, ids);
    store.saveTable(t);
    sfx.fold();
    draw();
  }
  while (t.phase === 'pass') {
    if (!await wait(260, id)) return false;
    send(bots()[0]);
    draw();
  }
  for (const p of t.players) p.last = null;
  store.saveTable(t);
  ui.fresh = hero().received.map(c => c.id);
  sfx.deal();
  feed(L('{name} passed you {cards}', { name: esc(t.players[passFrom(t, 0)].name), cards: hero().received.map(chipCard).join(' ') }));
  draw();
  deliver(onPass(t));
  if (!await wait(1900, id)) return false;
  ui.fresh = [];
  return true;
}

async function heroTurn(id) {
  const legal = legalCards(t, 0), [ahead] = ui.picked;
  if (ahead && legal.some(c => c.id === ahead)) {
    await wait(200, id);
    if (ui.picked[0] === ahead) return ahead;
  }
  if (store.cfg.autoPlay && legal.length === 1) {
    ui.picked = [legal[0].id];
    draw();
    await wait(420, id);
    return legal[0].id;
  }
  ui.picked = [];
  ui.mine = true;
  if (!t.trick.length) feed(t.tricks === 0 ? L('You lead with the two of clubs') : L('Your lead'));
  sfx.turn();
  navigator.vibrate?.(25);
  startClock();
  draw();
  const card = await new Promise(resolve => { answer = resolve; });
  if (id !== run) return null;
  ui.mine = false;
  stopClock();
  return card;
}

/** Lift a card, put it back, or play it. */
function tapCard(id) {
  if (t.phase === 'pass') {
    if (!ui.mine) return;
    if (ui.picked.includes(id)) ui.picked = ui.picked.filter(c => c !== id);
    else if (ui.picked.length < 3) ui.picked = [...ui.picked, id];
    else return toast(L('Three cards are enough. Tap one to put it back.'));
    sfx.tick();
  } else if (t.phase === 'play' || t.phase === 'trick') {
    if (ui.mine) {
      const why = whyNot(t, 0, id);
      if (why) {
        shakeCard(id);
        return toast(L(why));
      }
      if (store.cfg.oneTap || ui.picked[0] === id) return choose(id);
    }
    ui.picked = ui.picked[0] === id ? [] : [id];
    sfx.tick();
  } else return;
  renderHand(t, ui);
  drawDock();
}

/** Tap the middle of the table to see the last trick again. */
let peekTimer;
function peek() {
  if (!t.lastTrick || t.trick.length || ui.peek) return;
  const mine = ui;
  mine.peek = true;
  draw();
  clearTimeout(peekTimer);
  peekTimer = setTimeout(() => { mine.peek = false; if (ui === mine) draw(); }, 1800);
}

function choose(what) {
  const done = answer;
  answer = null;
  done?.(what);
}

function startClock(sec = CLOCK) {
  if (!store.cfg.shotClock) return;
  ui.clock = { sec, total: sec, banked: false };
  clockTimer = setInterval(() => {
    if (!store.cfg.shotClock) { stopClock(); return draw(); }
    if (paused()) return;
    const c = ui.clock;
    if (--c.sec <= 0) {
      if (t.phase === 'pass') {
        toast(L('Out of time: three cards were passed for you'));
        const rest = autoPass(hero().hand).filter(c => !ui.picked.includes(c));
        return choose([...ui.picked, ...rest].slice(0, 3));
      }
      const card = ui.picked[0] && !whyNot(t, 0, ui.picked[0]) ? ui.picked[0] : autoCard(t, 0);
      toast(L('Out of time: played {card}', { card: cardText(hero().hand.find(c => c.id === card)) }));
      return choose(card);
    }
    if (c.sec <= 5) sfx.tick();
    if (c.sec === 9) deliver(impatient(t));
    renderHeroAvatar(t, ui);
    drawTimebank();
  }, 1000);
}

function stopClock() {
  clearInterval(clockTimer);
  clockTimer = null;
  if (ui) ui.clock = null;
  $('btn-timebank').hidden = true;
}

function useTimebank() {
  const c = ui.clock;
  if (!c || c.banked || t.timebank <= 0) return;
  t.timebank--;
  store.saveTable(t);
  Object.assign(c, { sec: c.sec + BANK, banked: true });
  c.total = Math.max(c.total, c.sec);
  renderHeroAvatar(t, ui);
  drawTimebank();
}

function drawTimebank() {
  const c = ui.clock;
  $('btn-timebank').hidden = !c || c.banked || t.timebank <= 0;
  $('btn-timebank').textContent = `+${BANK}s (${t.timebank})`;
}

/* -------------------------------------------------------------- opponents */

/** Opponents play against the same clock as you: 20 real seconds, then their time bank if they have any left. */
async function botTurn(p, id) {
  const move = choosePlay(t, p.id);
  const reserve = p.timebank ?? MAX_TIMEBANK;
  const limit = (CLOCK + (reserve > 0 ? BANK : 0) - 1) * 1000; // nobody runs out completely
  // Slow speeds stretch the easy decisions. The long ones take what they always did, so nobody burns their time bank over nothing.
  const thought = thinkTime(t, p, move), usual = thought * Math.min(pace(), 1.55);
  const ms = Math.min(Math.max(usual, Math.min(thought * pace(), 13000)), limit) / pace();
  const view = ui;
  let timer = null;
  if (store.cfg.shotClock) {
    const c = view.think = { sec: CLOCK, total: CLOCK, banked: false };
    timer = setInterval(() => {
      if (!store.cfg.shotClock) view.think = null;
      else if (--c.sec <= 0 && !c.banked) {
        p.timebank = reserve - 1;
        Object.assign(c, { sec: BANK, total: BANK, banked: true });
      }
      if (c.sec === 9 && !c.banked && usual > 11000) deliver(impatient(t, p));
      if (id === run) renderSeats(t, view);
    }, 1000);
  }
  draw();
  if (usual > 4000) react(onThink(t, p.id));
  const on = await wait(ms, id);
  clearInterval(timer);
  view.think = null;
  return on ? move.id : null;
}

/* ---------------------------------------------------------------- chat */

function botSay(seat, text) {
  const says = ui.says, table = t;
  says.set(seat, text);
  renderSeats(t, ui);
  setTimeout(() => {
    if (says.get(seat) === text) says.delete(seat);
    if (t === table && ui.says === says) renderSeats(t, ui);
  }, 2800);
}

/** Do something in a moment, unless you've left the table or don't want reactions. */
function later(ms, fn) {
  const table = t;
  setTimeout(() => { if (t === table && store.cfg.reactions) fn(); }, ms);
}
const react = faces => faces.forEach(f => later(f.delay, () => popEmoji(f.seat, f.emoji)));

/** Post messages as their authors finish typing them. */
function deliver(msgs) {
  if (!store.cfg.chatEnabled) return;
  const table = t;
  react(onJoke(t, msgs));
  for (const m of msgs) {
    // You see them typing first.
    setTimeout(() => {
      if (t !== table || m.gone || t.players[m.seat].name !== m.name || ui.says.has(m.seat)) return;
      ui.says.set(m.seat, TYPING);
      renderSeats(t, ui);
    }, Math.max(0, m.delay - 1500));
    setTimeout(() => {
      if (t !== table) return;
      if (ui.says.get(m.seat) === TYPING) ui.says.delete(m.seat);
      if (!m.gone && t.players[m.seat].name !== m.name) return renderSeats(t, ui);
      botSay(m.seat, m.text);
      post(m.name, m.text);
    }, m.delay);
  }
}

function post(name, text, you = false) {
  t.chat.push(you ? { name, text, you } : { name, text });
  t.chat = t.chat.slice(-60);
  if (!you && $('chat-tray').hidden) unread++;
  drawChat();
}

function drawChat() {
  const dot = $('chat-dot');
  dot.hidden = !unread || !store.cfg.chatEnabled;
  dot.textContent = Math.min(9, unread);
  if ($('chat-tray').hidden) return;
  const log = $('chat-log');
  setHTML(log, t.chat.map(m => `<p class="${m.you ? 'you' : ''}"><b>${esc(m.name)}</b> ${esc(m.text)}</p>`).join('') || `<p class="muted">${L('Quiet so far. Say hi.')}</p>`);
  log.scrollTop = log.scrollHeight;
}

/** Say something, to the table or to one seat. How it lands affects their mood and what they think of you. */
function say(text, to = -1) {
  post(hero().name, text, true);
  if (to < 0 && /^\p{Extended_Pictographic}\uFE0F?$/u.test(text)) popEmoji(0, text);
  const r = reply(t, text, Math.random, to);
  if (r.mood) {
    const p = t.players[r.target];
    p.tilt = Math.max(0, Math.min(100, p.tilt + (r.mood < 0 ? 9 * p.trait.tiltSens : -4)));
    store.dispatch('vibe', { name: p.name, d: r.mood });
  }
  store.saveTable(t);
  react(onWords(t, r.target, r.mood));
  deliver(r.replies);
}

/** After an expensive hand with you, a livelier opponent may throw something at you. */
function needle(res) {
  const p = t.players.find(x => x.name === res.rival?.name);
  if (!p || !store.cfg.reactions || Math.abs(res.rival.d) < t.point * 13 || Math.random() > 0.22) return;
  const table = t;
  const won = res.rival.d < 0; // they took your chips
  setTimeout(() => { if (t === table) tossEmoji(p.id, 0, pick(won ? ['😎', '🍀', '💸'] : ['👏', '🍅', '🤬', '🥚'])); }, 1800 + Math.random() * 1500);
}

const THROWS = ['👏', '🔥', '🍺', '🌹', '🍕', '☕', '🍅', '💀', '🥂', '🍀', '🥚', '🧦'];

function openOpponent(seat) {
  const name = t.players[seat].name;
  const bot = () => t.players[seat];
  const saved = () => store.state.notes[name] || { tag: '', note: '' };
  openSheet({
    title: name,
    render() {
      const b = bot();
      if (b.name !== name) return `<p>${esc(L('{name} left the table', { name }))}</p>`;
      const us = store.state.people[name];
      const mood = b.tilt >= 55 ? L('On tilt 🔥') : b.confidence >= 70 ? L('Confident') : b.confidence <= 30 ? L('Cautious') : L('Composed');
      const pl = b.stack + (t.phase === 'idle' ? 0 : b.paid) - b.startStack;
      const f = (v, l, c = '') => `<div><b class="tabular ${c}">${v}</b><span>${l}</span></div>`;
      return `
      <div class="person"><span class="avatar">${portrait(b.name)}</span><div><b>${mood}, <span class="tabular ${trendClass(pl)}">${isCash(t) ? signed(pl) : `${pl < 0 ? '−' : '+'}${fmt(Math.abs(pl))}`}</span> ${L('this session')}</b><span class="muted">${flag(b.country)} ${L('Playing since {year}', { year: String(b.estYear) })}</span></div></div>
      ${us?.hands ? `<div class="panel together"><span>${L('{n} {n:hand|hands} together', { n: us.hands })}${us.vibe >= 3 ? L(', likes you') : us.vibe <= -3 ? L(", doesn't like you") : ''}</span><b class="tabular ${trendClass(us.net)}">${signed(us.net)}</b></div>` : ''}
      <div class="figures">
        ${f(fmt(b.hands), L('Hands'))}${f(b.hands ? dec((b.points / b.hands).toFixed(1)) : '–', L('Points a hand'))}${f(pct(b.wins, b.hands), L('Hands won'))}
        ${f(pct(b.clean, b.hands), L('Clean hands'))}${f(pct(b.queens, b.hands), L('Took the queen'))}${f(fmt(b.moons), L('Moons'))}
      </div>
      ${store.cfg.revealTraits ? `<div class="panel"><h3>${esc(L(b.trait.name))}, ${esc(L(TEMPERS.find(x => x.id === person(b.name).voice.tone).name).toLowerCase())}<span style="white-space:nowrap">${L('Adapts {n}%', { n: Math.round(b.trait.iq * 100) })}</span></h3><p>${esc(L(b.trait.desc))}</p><p class="muted" style="margin-top:6px">${L('On you:')} ${esc(L(getAdaptiveRead(t, b).summary))}</p></div>` : ''}
      <div class="group"><h3>${L('Throw something')}</h3><div class="toss">${THROWS.map(e => `<button class="btn" data-do="toss" data-v="${e}">${e}</button>`).join('')}</div></div>
      <div class="group"><h3>${L('Your tag')}</h3><div class="tags"><button class="btn" data-do="tag" data-v="" aria-pressed="${!saved().tag}">${L('None')}</button>${Object.entries(TAGS).map(([k, [n, c]]) =>
        `<button class="btn" data-do="tag" data-v="${k}" aria-pressed="${saved().tag === k}"><i class="tag" style="background:${c}"></i>${L(n)}</button>`).join('')}</div></div>
      <label class="labelled">${L('Your note')}<textarea class="field" data-in="note" rows="2" maxlength="300" placeholder="${L('Keeps the queen, shoots the moon…')}">${esc(saved().note)}</textarea></label>`;
    },
    on: {
      tag: v => { store.dispatch('note', { name, note: saved().note, tag: v }); refreshSheet(); },
      toss: async e => {
        closeSheet();
        const table = t;
        sfx.deal();
        await tossEmoji(0, seat, e);
        if (t !== table || t.players[seat].name !== name) return;
        say(e, seat);
        const back = throwBack(e);
        if (back) later(2400, () => tossEmoji(seat, 0, back));
      }
    },
    input: { note: v => store.dispatch('note', { name, tag: saved().tag, note: v }) }
  });
}

/* ------------------------------------------------------------- drawing */

function feed(html, result = false) {
  $('feed').classList.toggle('result', result);
  setHTML($('feed'), html);
}

function draw() {
  $('table').classList.toggle('drama', t.phase !== 'idle' && !!shooter(t, 16));
  renderTable(t, ui);
  drawDock();
}

/** Dock the chat beside the table, or put it away when it can't be used. */
function placeChat() {
  const tray = $('chat-tray');
  $('table').classList.toggle('no-chat', !store.cfg.chatEnabled);
  if (chatDocked()) {
    if (!tray.hidden) return;
    tray.hidden = false;
    unread = 0;
    drawChat();
  } else if (!store.cfg.chatEnabled) tray.hidden = true;
}

/** Play from the keyboard: arrows choose a card, space or Enter plays it, passes, or deals the next hand. */
function onKey(e) {
  if (!t || $('table').hidden || isSheetOpen() || e.ctrlKey || e.metaKey || e.altKey) return;
  const at = e.target;
  if (at.matches('input, textarea')) {
    if (e.key === 'Escape') at.blur();
    return;
  }
  if (e.key === 'Escape') { if (!chatDocked()) $('chat-tray').hidden = true; return; }
  if (e.key.toLowerCase() === 't' && chatDocked()) { e.preventDefault(); return $('chat-text').focus(); }
  const by = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
  if (by) {
    e.preventDefault();
    const { hand } = hero(), passingNow = t.phase === 'pass';
    const choices = (ui.mine && !passingNow ? legalCards(t, 0) : hand).map(c => c.id);
    if (!choices.length) return;
    const from = choices.indexOf(passingNow ? at.dataset.card : ui.picked[0]);
    const next = choices[from < 0 ? (by > 0 ? 0 : choices.length - 1) : (from + by + choices.length) % choices.length];
    if (passingNow) return $('hero-cards').querySelector(`[data-card="${next}"]`)?.focus();
    ui.picked = [next];
    renderHand(t, ui);
    return drawDock();
  }
  if (e.key !== ' ' && e.key !== 'Enter') return;
  if (at.closest('button') && !(e.key === 'Enter' && at.dataset.card)) return; // that button's own key
  const button = ['play', 'pass', 'next', 'skip'].map(k => $('dock').querySelector(`[data-do="${k}"]`)).find(Boolean);
  if (!button) return;
  e.preventDefault();
  if (!e.repeat) button.click();
}

function drawChrome() {
  $('btn-field').hidden = !t.field;
  sfx.ambience(true);
  hero().name = store.playerName; // may have changed in settings
  applyPrefs();
  $('btn-speed').textContent = `${dec(store.cfg.speed)}×`;
  setHTML($('btn-sound'), store.cfg.sound ? ICON.sound : ICON.mute);
  $('chat-wrap').hidden = !store.cfg.chatEnabled;
  placeChat();
}

const DOCK = {
  pass: () => { if (ui.picked.length === 3) choose(ui.picked); },
  play: () => { if (ui.picked[0] && !whyNot(t, 0, ui.picked[0])) choose(ui.picked[0]); },
  unpick: () => { ui.picked = []; renderHand(t, ui); drawDock(); },
  skip: () => skip?.(),
  next: nextHand,
  hold: () => { auto.held = !auto.held; drawDock(); }
};

/* Which way the cards go, seen from your chair. */
const ARROW = { 1: '←', 2: '↑', 3: '→' };

function drawDock() {
  const btn = (act, label, extra = '', attrs = '') => `<button class="btn ${extra}" data-do="${act}" ${attrs}>${label}</button>`;
  const [card] = ui.picked.map(id => hero().hand.find(c => c.id === id));
  let html = '';
  if (t.phase === 'pass' && ui.mine) {
    const n = ui.picked.length;
    html = btn('pass', `<span>${n === 3 ? L('Pass to {name}', { name: esc(t.players[passTo(t, 0)].name) }) : L('Choose {n} more {n:card|cards}', { n: 3 - n })} ${ARROW[t.pass]}</span>`, 'primary', n === 3 ? '' : 'disabled');
  } else if (ui.mine) {
    html = card ? btn('play', L('Play {card}', { card: chipCard(card) }), 'primary') : btn('play', store.cfg.oneTap ? L('Tap a card to play it') : L('Choose a card'), '', 'disabled');
  } else if (t.phase !== 'idle') {
    html = (card ? btn('unpick', L('Will play {card} if it can', { card: chipCard(card) }), 'pre', 'aria-pressed="true"') : '')
      + btn('skip', card ? ICON.skip : `${ICON.skip} ${L('Skip ahead')}`, card ? 'fit' : '', `aria-label="${L('Skip ahead')}"`);
  } else if (!t.outcome) {
    html = (auto ? btn('hold', auto.held ? ICON.play : ICON.pause, 'fit', `aria-label="${auto.held ? L('Resume automatic dealing') : L('Hold automatic dealing')}"`) : '')
      + btn('next', `<span class="tabular">${L('Next hand')}${auto && !auto.held ? ` (${auto.left})` : ''}</span>`, 'primary');
  }
  setHTML($('dock'), html);
  drawTimebank();
}

/* -------------------------------------------------------------- sheets */

const canTopUp = () => Math.min(tierOf(t).max - hero().stack, store.career.bank);

function topUp() {
  const add = canTopUp();
  if (add <= 0) return;
  moveCash(-add, `buy:${t.id}:${++t.buys}`);
  hero().stack += add;
  hero().startStack += add;
  t.invested += add;
  store.saveTable(t);
  sfx.chip();
  toast(L('Added {x}', { x: cash(add) }));
}

function openMenu() {
  openSheet({
    title: isCash(t) ? t.room || L('Table {n}', { n: String(t.tableNo) }) : tierOf(t).name,
    render() {
      const h = hero();
      const net = h.stack - t.invested;
      const f = (v, l, c = '') => `<div><b class="tabular ${c}">${v}</b><span>${l}</span></div>`;
      const room = canTopUp() > 0;
      return `<div class="figures">${isCash(t)
        ? f(cash(h.stack), L('Your stack')) + f(signed(net), L('This session'), trendClass(net)) + f(cash(store.career.bank), L('Bankroll'))
        : f(fmt(h.stack), L('Your chips')) + f(`${standings(t).findIndex(p => p.you) + 1}/${t.field.left}`, L('Your place')) + (tierOf(t).seats ? f(tierOf(t).seats, L('Entries to win')) : f(cash(t.field.pays[0]), L('First prize')))}</div>
      ${isCash(t) ? `
        ${room || t.topUp ? `<button class="btn" data-do="topup" aria-pressed="${!!t.topUp}">${t.topUp ? L('Topping up next hand (tap to cancel)') : t.phase === 'idle' ? L('Top up {x}', { x: cash(canTopUp()) }) : L('Top up to the maximum next hand')}</button>` : ''}
        <button class="btn" data-do="switch" ${t.phase === 'idle' && h.stack > 0 ? '' : 'disabled'}>${t.phase === 'idle' ? L('Change table') : L('Change table (between hands)')}</button>` : ''}
      ${t.field ? `<button class="btn" data-do="field">${ICON.trophy} ${L('Standings and prizes')}</button>` : ''}
      <button class="btn" data-do="log">${L('Hand log')}</button>
      <div class="row"><button class="btn" data-do="stats">${L('Stats')}</button><button class="btn" data-do="settings">${L('Settings')}</button></div>
      <button class="btn" data-do="lobby">${L('Lobby, keep my seat')}</button>
      <button class="btn ${isCash(t) ? 'primary' : 'danger'}" data-do="leave">${isCash(t) ? L('Cash out and leave') : L('Forfeit tournament')}</button>`;
    },
    on: {
      topup: () => {
        if (t.topUp) t.topUp = false;
        else if (t.phase === 'idle') { topUp(); draw(); }
        else t.topUp = true;
        store.saveTable(t);
        refreshSheet();
      },
      switch: () => {
        const next = switchTable(t);
        next.topUp = t.topUp;
        // The old table is replaced, not cashed out: the same chips move across.
        stop();
        closeSheet();
        store.saveTable(next);
        sfx.join();
        openTable(next);
        deliver(greetings(t, store.state.people));
      },
      log: openLog,
      field: () => openStandings(t),
      stats: openStats,
      settings: () => openSettings({ atTable: true }),
      lobby: toLobby,
      leave: () => {
        const h = hero();
        const live = t.phase !== 'idle' && h.paid > 0;
        if (isCash(t) && !live) return leaveTable(t);
        openSheet({
          title: isCash(t) ? L('Leave mid-hand?') : L('Forfeit?'),
          render: () => `<p>${isCash(t) ? L("The {x} you've paid into this pot stays behind. You'll take {y} with you.", { x: cash(h.paid), y: cash(h.stack) }) : L('You will finish {place} of {n} and get {x}.', { place: nth(t.field.left), n: t.field.total, x: cash(prizeFor(t.field, t.field.left)) })}</p>
            <button class="btn primary" data-do="stay">${L('Keep playing')}</button><button class="btn danger" data-do="go">${isCash(t) ? L('Leave now') : L('Forfeit')}</button>`,
          on: { stay: closeSheet, go: () => leaveTable(t) }
        });
      }
    }
  });
}

function openLog() {
  openSheet({
    title: L('Hand log'),
    render: () => `<div class="list">${t.log.slice(-80).reverse().map(l => `<div class="${l.startsWith('—') ? 'hand-rule' : ''}">${esc(l)}</div>`).join('')}</div>`
  });
}

function openRebuy() {
  const tier = CASH_TIERS[t.tier];
  const max = Math.min(tier.max, store.career.bank);
  if (max < tier.min) {
    return openSheet({
      title: L('Out of chips'), locked: true,
      render: () => `<p>${L('This table needs at least {x} and you have {y} left.', { x: cash(tier.min), y: cash(store.career.bank) })}</p><button class="btn primary" data-do="go">${L('Back to lobby')}</button>`,
      on: { go: () => leaveTable(t) }
    });
  }
  let amt = Math.max(tier.min, Math.min(max, tier.point * 100));
  openSheet({
    title: L('Out of chips'), locked: true,
    render: () => `<div class="amount"><strong class="tabular" id="rebuy">${cash(amt)}</strong><span class="muted tabular">${L('Bankroll')} ${cash(store.career.bank)}</span></div>
      <input type="range" data-in="amt" aria-label="${L('Rebuy amount')}" min="${tier.min}" max="${max}" step="${tier.point}" value="${amt}">
      <button class="btn primary" data-do="buy">${L('Buy back in')}</button><button class="btn" data-do="go">${L('Leave table')}</button>`,
    on: {
      buy: () => {
        if (hero().stack > 0) return;
        moveCash(-amt, `buy:${t.id}:${++t.buys}`);
        hero().stack = amt;
        t.invested += amt;
        store.saveTable(t);
        closeSheet();
        nextHand();
      },
      go: () => leaveTable(t)
    },
    input: { amt: v => { amt = Number(v) + tier.point > max ? max : Number(v); $('rebuy').textContent = cash(amt); } }
  });
}

function openFinish(crowned = false) {
  if (t.event === 'wson' && t.outcome.won && !crowned) return openCoronation(t, () => openFinish(true));
  const { won, place, prize, ticket } = t.outcome;
  const seat = ticket && eventById(ticket).name;
  openSheet({
    title: ticket ? L('You won your entry') : won ? L('You won') : prize ? L('In the money') : L('Knocked out'), locked: true,
    render: () => `<div class="finish"><div class="place">${nth(place)}</div><p class="muted">${L('of {p} {p:player|players}, after {n} {n:hand|hands}', { p: t.field.total, n: t.handsHere })}</p></div>
      <div class="figures big" style="--cols:2"><div><b class="tabular ${prize || seat ? 'up' : ''}">${seat || `${prize ? '+' : ''}${cash(prize)}`}</b><span>${seat ? L('Free entry') : L('Prize')}</span></div><div><b class="tabular">${cash(store.career.bank)}</b><span>${L('Bankroll')}</span></div></div>
      ${prize && store.career.debt ? `<div class="message">${L('Your backer took their share. You still owe {x}.', { x: cash(store.career.debt) })}</div>` : ''}
      ${t.event === 'wson' && !won ? `<div class="message">♛ ${L('{name} is the new world champion', { name: esc(t.field.finals[0].name) })}</div>` : ''}
      ${resultRows(t)}
      <button class="btn primary" data-do="lobby">${L('Back to your career')}</button>`,
    on: { lobby: toLobby }
  });
}
