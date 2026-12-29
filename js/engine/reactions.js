// Faces people pull and things they throw. Unlike chat, even quiet players do
// this. It only ever uses what everyone at the table can see.

import { shooter } from './table.js';
import { person } from './people.js';

const FACES = {
  glad: ['😎', '😁', '😏', '🤑'], relief: ['😅', '😮‍💨', '🙏'], hurt: ['😩', '😤', '🤦', '😬'], robbed: ['😱', '🤬', '💀', '😵'],
  watch: ['👀', '😮', '🍿'], hope: ['🤞', '🙏', '😬'], fear: ['😨', '😰', '🫣'], cheer: ['😍', '🔥', '🥳'],
  think: ['🤔', '😬', '🧐'], bored: ['🥱', '😴', '😑'], steam: ['😤', '🤬', '😡'], laugh: ['😂', '😄', '🤣'], stunned: ['🤯', '😱', '😮'],
  wave: ['👋', '🙋', '🙂'], pleased: ['😊', '👍', '🤝', '😄'], offended: ['😒', '😠', '🙄', '🤨'], idle: ['🎧', '☕', '🥨', '🍿', '📱', '🥤'], split: ['🤝', '😅', '🙃'], onfire: ['🔥', '😎', '🚀'], doubt: ['🤨', '😳', '🫢'], tense: ['😬', '⏳', '😰']
};
/* Some temperaments have their own way of showing it. */
const OWN = {
  chill: { idle: ['🎧', '🍵', '🧘'], wave: ['✌️'], offended: ['🤷'], glad: ['😌', '✌️'], hurt: ['🤷', '😌'], robbed: ['🤷', '😅'], fear: ['😶'] },
  joker: { idle: ['🎵', '🧃', '🦆'], wave: ['🥳', '🤠'], doubt: ['🤣', '🗑️'], split: ['💔', '🤝'], onfire: ['🕺', '🚀'], glad: ['🤡', '😜', '🕺'], hurt: ['🤡', '🫠'], robbed: ['🪦', '🤡'], watch: ['🍿'] },
  grumpy: { wave: ['😐'], pleased: ['😐', '👍'], doubt: ['🙄', '😡'], split: ['😒'], glad: ['😒', '😐'], hurt: ['😒', '🙄'], robbed: ['🤬', '😡'], cheer: ['😐'], watch: ['🙄'], laugh: ['🙄', '😐'] },
  dry: { glad: ['😐', '🧐'], hurt: ['😐', '🫠'], robbed: ['🙃', '😑'], cheer: ['🧐'], fear: ['😐'], stunned: ['🧐'], laugh: ['😐', '😏'] },
  cocky: { wave: ['😎'], pleased: ['😎', '😏'], offended: ['😏', '🥱'], onfire: ['👑', '💪'], tense: ['😎'], glad: ['😎', '💪', '🤑'], hurt: ['🙄', '😤'], relief: ['😎'], fear: ['😏'] },
  nervous: { tense: ['😰', '😵‍💫'], doubt: ['😳'], pleased: ['😳', '☺️'], offended: ['😢', '😟'], glad: ['😅', '😮‍💨'], hope: ['🫣', '😰'], watch: ['😰'], hurt: ['😖', '😭'] },
  superstitious: { idle: ['🧿', '🍀'], onfire: ['🧿', '🍀'], tense: ['🤞', '🧿'], hope: ['🤞', '🍀'], glad: ['🍀', '🧦'], robbed: ['🐈‍⬛', '😱'] },
  polite: { glad: ['🙂', '🙏'], hurt: ['👏', '🙂'], robbed: ['😔', '👏'], watch: ['👏'] },
  dramatic: { offended: ['💔', '😭'], doubt: ['😱', '🫨'], pleased: ['😍', '🥹'], onfire: ['👑', '🎆'], glad: ['🥳', '👑', '🎉'], hurt: ['😭', '💔'], robbed: ['😭', '⚰️', '😱'], fear: ['😱'], cheer: ['🥳', '😭'] },
  friendly: { hurt: ['😅', '👏'], glad: ['😄', '☺️'], watch: ['😮', '👏'] }
};
const pick = (arr, random) => arr[Math.floor(random() * arr.length)];
const around = t => t.players.filter(p => !p.isHero && !p.gone && !p.busted && !(p.awayFor > 0));

function face(p, mood, random, delay = 0) {
  const own = OWN[person(p.name).voice.tone]?.[mood];
  return { seat: p.id, emoji: pick(own && random() < 0.65 ? own : FACES[mood], random), delay: delay + 250 + random() * 1100 };
}

/** A trick was taken. The queen always gets a look; a few hearts sometimes; and a player collecting everything makes people nervous. */
export function onTrick(t, res, random = Math.random) {
  const out = [], here = around(t), taker = here.find(p => p.id === res.seat);
  if (res.queen) {
    const { by, to } = t.queen, giver = by !== to && here.find(p => p.id === by);
    if (taker && random() < 0.8) out.push(face(taker, random() < 0.5 ? 'robbed' : 'hurt', random));
    if (giver && random() < 0.5) out.push(face(giver, random() < 0.6 ? 'glad' : 'relief', random, 300));
    const other = pick(here.filter(p => p.id !== by && p.id !== to), random);
    if (other && random() < 0.35) out.push(face(other, random() < 0.5 ? 'watch' : 'relief', random, 600));
  } else if (taker && res.points >= 3 && random() < 0.4) out.push(face(taker, 'hurt', random));
  const lone = res.points > 0 && shooter(t, 9), all = lone && lone.got.length >= 4;
  if (all) for (const p of here.filter(x => x !== all)) if (random() < 0.3) out.push(face(p, random() < 0.5 ? 'fear' : 'watch', random, 700));
  return out;
}

/** Someone sat down: they nod, or someone nods back. */
export function onJoin(t, seat, random = Math.random) {
  const [me, other] = [t.players[seat], pick(around(t).filter(p => p.id !== seat), random)];
  const out = around(t).includes(me) && random() < 0.45 ? [face(me, 'wave', random, 400)] : [];
  if (other && random() < (out.length ? 0.5 : 0.15)) out.push(face(other, 'wave', random, 1700));
  return out;
}

/** Points got more expensive, or the bubble is here: the shortest stack feels it most. */
export function onPressure(t, random = Math.random) {
  const p = around(t).sort((a, b) => a.stack - b.stack)[0];
  return p && random() < 0.5 ? [face(p, 'tense', random, 600)] : [];
}

/** In the money, or at the final table. */
export const onCheer = (t, random = Math.random) => around(t).filter(() => random() < 0.45).slice(0, 3).map((p, i) => face(p, 'cheer', random, i * 500));

/** You wrote to them: how it landed, on their face. */
export function onWords(t, seat, mood, random = Math.random) {
  const p = around(t).find(x => x.id === seat);
  return p && mood && random() < 0.5 ? [face(p, mood > 0 ? 'pleased' : 'offended', random, 500)] : [];
}

/** They've been thinking for a while. */
export const onThink = (t, seat, random = Math.random) => (random() < 0.45 ? [face(t.players[seat], 'think', random, 1500)] : []);

/** Between hands: some are bored, some still angry. */
export function onIdle(t, random = Math.random) {
  const p = pick(around(t), random);
  if (!p) return [];
  if (p.tilt > 65 && random() < 0.3) return [face(p, 'steam', random, 1500)];
  if (p.dry >= 9 && random() < 0.2) return [face(p, 'bored', random, 1500)];
  return random() < 0.05 ? [face(p, 'idle', random, 1500)] : [];
}

/** A joker said something: somebody laughs. */
export function onJoke(t, msgs, random = Math.random) {
  const joke = msgs.find(m => person(m.name).voice.tone === 'joker' && !m.gone);
  const p = joke && random() < 0.4 && pick(around(t).filter(x => x.id !== joke.seat), random);
  return p ? [face(p, 'laugh', random, joke.delay + 900)] : [];
}

/** The pot has been pushed. */
export function onResult(t, random = Math.random) {
  const r = t.result, out = [];
  if (!r) return out;
  const here = around(t), won = new Set(r.winners.map(w => w.seat)), first = t.players[r.winners[0].seat];
  if (r.moon >= 0) {
    for (const p of here) if (random() < 0.8) out.push(face(p, p.id === r.moon ? 'cheer' : random() < 0.5 ? 'stunned' : 'robbed', random, p.id === r.moon ? 200 : 500));
    return out;
  }
  if (t.hot?.n >= 3 && t.hot.name === first.name && here.includes(first) && random() < 0.6) return [face(first, 'onfire', random, 500)];
  if (won.size > 1) return here.filter(p => won.has(p.id) && random() < 0.4).map(p => face(p, 'split', random, 400));
  const top = Math.max(...r.points);
  for (const p of here) {
    const pts = r.points[p.id];
    if (won.has(p.id)) { if (random() < 0.5) out.push(face(p, 'glad', random, 300)); }
    else if (pts === top && pts >= 19) out.push(face(p, 'robbed', random));
    else if (pts >= 10 && random() < 0.45) out.push(face(p, 'hurt', random));
  }
  return out;
}

const RUDE = ['🍅', '🧦', '🥚', '💀'];
/** Hit by something nasty? Some throw one back. Returns what, or ''. */
export const throwBack = (emoji, random = Math.random) => (RUDE.includes(emoji) && random() < 0.45 ? pick(['🍅', '🧦', '🥚'], random) : '');

/** After a moon, or when someone was given the queen, something may fly across the table. */
export function throwing(t, random = Math.random) {
  const r = t.result, moon = r?.moon >= 0, q = r?.queen, given = q && q.by !== q.to && q.to >= 0;
  if (!r || (!moon && !given) || random() > (moon ? 0.4 : 0.14)) return null;
  const to = moon ? r.moon : q.by, here = around(t).filter(p => p.id !== to);
  const from = moon ? pick(here, random) : here.find(p => p.id === q.to);
  if (!from) return null;
  return { from: from.id, to, emoji: pick(moon ? ['👏', '🍅', '🌹', '🔥', '🥚', '🥂', '🧦', '💐'] : ['🍅', '🧦', '🥚', '🧻', '🐟'], random), delay: 1600 + random() * 1600 };
}
