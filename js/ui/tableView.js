// Draws a table. Reads state, never changes it.
import { store } from '../app.js';
import { AVATARS } from '../data/avatars.js';
import { ALL_POINTS, cardText, isQueen } from '../engine/cards.js';
import { portrait } from '../engine/people.js';
import { isCash, legalCards, taken, winning } from '../engine/table.js';
import { cardBack, cardFace } from './cardView.js';
import { nth } from './field.js';
import { $, L, badgeText, cash, esc, fmt, perPoint, setHTML } from './dom.js';
import { swing } from './prefs.js';

/* Seats 1 to 3, clockwise from you. */
const SEATS = ['left', 'top', 'right'];
export const TAGS = { shark: ['Shark', '#22C55E'], fish: ['Fish', '#38BDF8'], nit: ['Careful', '#F59E0B'], maniac: ['Maniac', '#EF4444'], reg: ['Regular', '#A855F7'] };

/** Amount in dollars, tournament chips, or points at the current price, depending on mode and settings. */
export function chips(t, n) {
  if (store.cfg.amounts === 'points') return L('{n} pts', { n: Math.round(n / t.point) });
  return isCash(t) ? cash(n) : fmt(n);
}

/** What someone 'says' while they're still typing. */
export const TYPING = Symbol('typing');

const cls = (...xs) => xs.filter(Boolean).join(' ');

/** Out of the tournament for good, and in which place. */
const outIn = place => (place ? L('Out, {place}', { place: nth(place) }) : L('Out'));

let seatEls = [];

export function mountSeats() {
  $('seats').innerHTML = SEATS.map((p, i) => `<div class="seat seat-${p}" data-seat="${i + 1}">
    <button class="seat-main" aria-label="${L('Opponent details')}"><span class="avatar"></span></button>
    <div class="side"></div><div class="badge-slot"></div><button class="plate" tabindex="-1"></button><div class="say" hidden></div></div>`).join('');
  seatEls = [...$('seats').children];
}

/**
 * @param {object} ui transient view state from the game controller:
 *   says (Map seat->text), think and clock (an opponent's and your turn clock, {sec, total, banked}|null), dealing,
 *   picked (ids of lifted cards), fresh (ids just passed to you), mine (it's your move), peek (showing the last trick)
 */
export function renderTable(t, ui) {
  const hero = t.players[0];
  $('table-info').textContent = isCash(t)
    ? `${t.room || L('Table {n}', { n: String(t.tableNo) })} · ${perPoint(t.point)}`
    : L('{left} of {total} left · {x} a point', { left: t.field.left, total: t.field.total, x: fmt(t.point) });

  renderPot(t);
  renderSeats(t, ui);
  renderTrick(t, ui);
  renderHand(t, ui);

  setHTML($('hero-meta'), heroMeta(t));
  renderPoints(t);
  $('hero-name').textContent = `${t.champ === '' ? '♛ ' : ''}${hero.name}`;
  $('hero-stack').textContent = hero.busted ? L('Out') : chips(t, hero.stack);
  renderHeroAvatar(t, ui);
}

/** Your cards. The buttons stay in place while cards are lifted, so they glide and keep the keyboard focus. */
export function renderHand(t, ui) {
  const el = $('hero-cards'), { hand } = t.players[0], ids = hand.map(c => c.id).join(' ');
  const key = `${ids} ${store.cfg.cardFace}`;
  if (el._key !== key) {
    const focus = document.activeElement?.dataset.card;
    el._key = key;
    // Two rows on a phone; wide screens put them side by side.
    const split = hand.length > 7 ? Math.ceil(hand.length / 2) : hand.length;
    const card = (c, i) => `<button class="hand-card" data-card="${c.id}" aria-label="${cardText(c)}" style="--n:${i}">${cardFace(c, ui.dealing ? 'deal' : '')}</button>`;
    el.innerHTML = [hand.slice(0, split), hand.slice(split)].filter(x => x.length).map((row, k) => `<div class="hand-row">${row.map((c, i) => card(c, i + k * split)).join('')}</div>`).join('');
    if (focus) el.querySelector(`[data-card="${focus}"]`)?.focus();
  }
  const legal = ui.mine && t.phase === 'play' ? legalCards(t, 0).map(c => c.id) : null;
  for (const b of el.querySelectorAll('[data-card]')) {
    const { card } = b.dataset, up = ui.picked.includes(card);
    b.classList.toggle('up', up);
    b.classList.toggle('fresh', ui.fresh.includes(card));
    b.classList.toggle('off', !!legal && !legal.includes(card));
    b.setAttribute('aria-pressed', up);
  }
}

/** The points you've taken, on a bar from none to all 26. */
function renderPoints(t) {
  const el = $('points-bar'), n = taken(t.players[0]);
  el.hidden = !store.cfg.pointsBar || t.handNum === 0;
  if (el.hidden) return;
  el.style.setProperty('--pct', `${(n / ALL_POINTS) * 100}%`);
  el.setAttribute('aria-label', L('You have taken {n} of 26 points', { n }));
}

function heroMeta(t) {
  const hero = t.players[0], n = taken(hero);
  if (!t.handNum || t.phase === 'pass') return '';
  return `<span>${n ? L('{n} {n:point|points}', { n }) : L('No points')}</span>${hero.got.some(isQueen) ? QUEEN : ''}${hero.paid ? `<span class="bet">−${chips(t, hero.paid)}</span>` : ''}`;
}
const QUEEN = '<span class="chip-card s-s">Q♠\uFE0E</span>';

/**
 * An avatar with the turn clock around it. The same for you and for opponents.
 * @param {{sec, total, banked}|null} c the clock, or null when it isn't their turn
 */
function drawAvatar(el, base, c) {
  const mood = c ? (c.sec <= 5 ? 'urgent' : c.banked ? 'bank' : '') : '';
  const left = c && 100 - (c.sec / c.total) * 100;
  const sec = el.querySelector('.seconds');
  if (c && sec) { // update in place so the ring glides
    const svg = el.querySelector('.ring');
    svg.setAttribute('class', `ring ${mood}`);
    svg.firstChild.style.strokeDashoffset = left;
    sec.className = `seconds tabular ${mood}`;
    sec.textContent = c.sec;
    return;
  }
  setHTML(el, base + (c ? `<svg class="ring ${mood}" viewBox="0 0 36 36"><circle cx="18" cy="18" r="15.9" style="stroke-dashoffset:${left};transition:stroke-dashoffset 1s linear"/></svg>
    <span class="seconds tabular ${mood}">${c.sec}</span>` : ''));
}

export function renderHeroAvatar(t, ui) {
  drawAvatar($('hero-avatar'), AVATARS.hero, ui.clock);
}

/** A soft light on the felt under whoever's turn it is. It glides on to the next player. */
function renderSpot(t) {
  const el = $('spot'), on = t.phase === 'play' && t.turn >= 0, lit = el.classList.contains('on');
  $('hero-seat').classList.toggle('turn', on && t.turn === 0);
  if (on) {
    const felt = $('felt').getBoundingClientRect(), r = (t.turn ? seatEls[t.turn - 1].querySelector('.avatar') : $('hero-seat')).getBoundingClientRect();
    if (!lit) el.style.transition = 'none'; // after a pause it appears in place instead of travelling there
    el.style.left = `${((r.left - felt.left + r.width / 2) / felt.width) * 100}%`;
    el.style.top = `${((r.top - felt.top + r.height / 2) / felt.height) * 100}%`;
    if (!lit) { el.getBoundingClientRect(); el.style.transition = ''; }
  }
  el.classList.toggle('on', on);
}

export function renderSeats(t, ui) {
  const over = t.phase === 'idle';
  renderSpot(t);
  t.players.slice(1).forEach((b, i) => {
    const el = seatEls[i];
    const turn = t.phase === 'play' && t.turn === b.id;
    const say = el.querySelector('.say');
    const text = store.cfg.chatEnabled && ui.says.get(b.id);
    say.hidden = !text;
    if (text === TYPING) setHTML(say, '<i></i><i></i><i></i>');
    else { say._html = null; say.textContent = text || ''; }
    say.classList.toggle('typing', text === TYPING);
    if (b.gone) {
      el.className = cls('seat', `seat-${SEATS[i]}`, 'open');
      for (const c of ['.avatar', '.badge-slot', '.side']) setHTML(el.querySelector(c), '');
      setHTML(el.querySelector('.plate'), b.was ? `<span class="plate-name">${esc(b.was.name)}</span><span class="plate-stack">${b.was.place ? outIn(b.was.place) : L('Moved away')}</span>` : `<span class="plate-name">${L('Open seat')}</span>`);
      return;
    }
    el.className = cls('seat', `seat-${SEATS[i]}`, turn && 'turn', b.busted && 'out');

    drawAvatar(el.querySelector('.avatar'), portrait(b.name), turn ? ui.think : null);

    const won = over && t.result?.winners.some(w => w.seat === b.id);
    const badge = turn && ui.think?.banked ? { type: 'bank', verb: 'Time bank' } : won ? { type: 'raise', verb: t.result.moon === b.id ? 'Moon!' : 'Won' } : (!over && b.last) || (b.fresh && { type: 'fresh', verb: b.fresh });
    setHTML(el.querySelector('.badge-slot'), badge && !b.busted ? `<span class="badge ${badge.type}">${badgeText(badge.verb)}</span>` : '');

    const n = taken(b);
    const left = Math.min(3, Math.ceil(b.hand.length / 4));
    setHTML(el.querySelector('.side'), (left ? `<div class="mini">${cardBack().repeat(left)}</div>` : '')
      + (n || (over && t.result) ? `<span class="taken tabular ${n > 12 ? 'many' : ''}" aria-label="${L('{n} {n:point|points}', { n })}">${b.got.some(isQueen) ? '<i>Q♠\uFE0E</i>' : ''}${n}</span>` : ''));

    const note = store.state.notes[b.name];
    const tag = note?.tag ? `<i class="tag" style="background:${TAGS[note.tag][1]}"></i>` : '';
    setHTML(el.querySelector('.plate'), `<span class="plate-name">${tag}${t.champ === b.name ? '<i class="crown-mark">♛</i>' : t.rivals?.includes(b.name) ? '<i class="rival-mark">⚔\uFE0E</i>' : ''}${esc(b.name)}</span><span class="plate-stack tabular">${b.busted ? outIn(b.place) : chips(t, b.stack)}</span>
      ${store.cfg.revealTraits && !b.busted ? `<span class="plate-trait">${esc(L(b.trait.name))}</span>` : ''}`);
  });
}

/** The trick in the middle: every card lies nearest to whoever played it. */
function renderTrick(t, ui) {
  const last = ui.peek && !t.trick.length && t.lastTrick, cards = last ? last.cards : t.trick;
  const top = cards.length > 1 ? (last ? last.seat : winning(t).seat) : -1;
  setHTML($('trick'), cards.map(({ seat, card }) => `<div class="in-trick p${seat} ${seat === top ? 'top' : ''} ${last ? 'dim' : ''}">${cardFace(card)}</div>`).join(''));
}

let shownPot = 0, potFrame = 0;
function renderPot(t) {
  cancelAnimationFrame(potFrame);
  const el = $('pot'), to = t.pot, from = Math.max(shownPot, Math.min(to, t.point));
  el.parentElement.style.visibility = '';
  if (to <= from) {
    shownPot = to;
    el.textContent = chips(t, to);
    el.parentElement.style.visibility = to ? '' : 'hidden';
    return;
  }
  const t0 = performance.now(), dur = 420 * swing();
  const step = now => {
    const p = Math.max(0, Math.min(1, (now - t0) / dur));
    shownPot = Math.round(from + (to - from) * (1 - (1 - p) ** 3));
    el.textContent = chips(t, shownPot);
    if (p < 1) potFrame = requestAnimationFrame(step);
  };
  step(t0);
}

/* ------------------------------------------------------------- effects */

function centre(el) {
  const a = $('fx').getBoundingClientRect(), r = el.getBoundingClientRect();
  return { x: r.left - a.left + r.width / 2, y: r.top - a.top + r.height / 2 };
}
const seatPoint = seat => centre(seat === 0 ? $('hero-seat') : seatEls[seat - 1].querySelector('.avatar'));
const potPoint = () => centre($('pot').parentElement);

function fly(el, from, to, ms, delay = 0, spin = 0) {
  $('fx').append(el);
  const at = (p, s, r) => `translate(${p.x - el.offsetWidth / 2}px, ${p.y - el.offsetHeight / 2}px) scale(${s}) rotate(${r}deg)`;
  const anim = el.animate([{ transform: at(from, 1, 0), opacity: 1 }, { transform: at(to, 0.9, spin), opacity: 0.6 }],
    { duration: ms, delay, easing: 'cubic-bezier(.25,.85,.35,1)', fill: 'both' });
  return anim.finished.catch(() => {}).finally(() => el.remove());
}

/** Chips slide seat → pot, or pot → seat for winnings. */
export function flyChips(seat, count, toSeat = false) {
  if (document.hidden) return;
  const a = seatPoint(seat), b = potPoint();
  for (let i = 0; i < count; i++) {
    const el = document.createElement('div');
    el.className = 'fly-chip';
    fly(el, toSeat ? b : a, toSeat ? a : b, 520 * swing(), i * 60);
  }
}

const still = () => document.hidden || matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Where a card about to be played is lying: in your hand, or somewhere behind an opponent. Ask before the table is redrawn. */
export function handRect(seat, id) {
  const el = seat === 0 ? $('hero-cards').querySelector(`[data-card="${id}"]`) : seatEls[seat - 1].querySelector('.avatar');
  return el?.getBoundingClientRect();
}

/** The card just played glides from there to its place in the trick. Call it after the table is redrawn. */
export function flyCard(seat, from) {
  const el = $('trick').querySelector(`.p${seat} .card`);
  if (still() || !el || !from) return;
  const to = el.getBoundingClientRect();
  const x = from.left + from.width / 2 - to.left - to.width / 2, y = from.top + from.height / 2 - to.top - to.height / 2;
  el.animate([{ transform: `translate(${x}px, ${y}px) scale(${seat ? 0.45 : 1.2})`, opacity: seat ? 0 : 1 }, { opacity: 1, offset: 0.35 }, { transform: 'none' }],
    { duration: 330 * swing(), easing: 'cubic-bezier(.2,.75,.3,1)' });
}

/** The finished trick slides over to whoever takes it. Call it before the trick is taken. */
export function collectTrick(t) {
  if (still() || t.phase !== 'trick') return;
  const to = seatPoint(winning(t).seat);
  for (const card of $('trick').querySelectorAll('.card')) {
    const from = centre(card), el = card.cloneNode(true);
    el.style.setProperty('--w', `${card.offsetWidth}px`);
    $('fx').append(el);
    const at = (p, s) => `translate(${p.x - el.offsetWidth / 2}px, ${p.y - el.offsetHeight / 2}px) scale(${s})`;
    el.animate([{ transform: at(from, 1), opacity: 1 }, { transform: at(to, 0.35), opacity: 0.2 }], { duration: 420 * swing(), easing: 'cubic-bezier(.5,.1,.4,1)', fill: 'both' })
      .finished.catch(() => {}).finally(() => el.remove());
  }
}

/** This one can't be played now. */
export function shakeCard(id) {
  if (!still()) $('hero-cards').querySelector(`[data-card="${id}"]`)?.animate([0, -4, 4, -3, 0].map(x => ({ translate: `${x}px 0` })), { duration: 240 });
}

export function tossEmoji(from, to, emoji) {
  if (document.hidden) return Promise.resolve();
  const el = document.createElement('div');
  el.className = 'fly-emoji';
  el.textContent = emoji;
  return fly(el, seatPoint(from), seatPoint(to), 700, 0, 360);
}

/** A face someone pulls, floating up from their seat. */
export function popEmoji(seat, emoji) {
  if (document.hidden) return;
  const el = document.createElement('div'), p = seatPoint(seat);
  el.className = 'fly-emoji';
  el.textContent = emoji;
  $('fx').append(el);
  const at = (dy, s) => `translate(${p.x - el.offsetWidth / 2}px, ${p.y - el.offsetHeight / 2 + dy}px) scale(${s})`;
  el.animate([
    { transform: at(6, 0.2), opacity: 0 }, { transform: at(-4, 1.35), opacity: 1, offset: 0.12 }, { transform: at(-6, 1.1), offset: 0.22 },
    { transform: at(-12, 1.1), opacity: 1, offset: 0.75 }, { transform: at(-30, 0.9), opacity: 0 }
  ], { duration: 2000, easing: 'ease-out', fill: 'both' }).finished.catch(() => {}).finally(() => el.remove());
}

/** For the pots you'll remember. */
export function confetti() {
  if (document.hidden || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const box = $('fx').getBoundingClientRect(), root = getComputedStyle(document.documentElement);
  const colours = ['--accent', '--rank-hi', '--rank-mid', '--rank-lo'].map(v => root.getPropertyValue(v));
  for (let i = 0; i < 36; i++) {
    const el = document.createElement('div'), x = Math.random() * box.width, drift = (Math.random() - 0.5) * 90;
    el.className = 'confetti';
    el.style.background = colours[i % colours.length];
    $('fx').append(el);
    el.animate([
      { transform: `translate(${x}px, -20px) rotate(0)`, opacity: 1 }, { opacity: 1, offset: 0.8 },
      { transform: `translate(${x + drift}px, ${box.height * 0.95}px) rotate(${360 + Math.random() * 720}deg)`, opacity: 0 }
    ], { duration: 1700 + Math.random() * 1500, delay: Math.random() * 500, easing: 'cubic-bezier(.3,.2,.7,1)', fill: 'both' }).finished.catch(() => {}).finally(() => el.remove());
  }
}
