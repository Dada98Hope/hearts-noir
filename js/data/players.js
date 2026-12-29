// Playing styles and temperaments. Who has which is written down in regulars.js.
import { REGULARS } from './regulars.js';

/** Everyone who plays here: nickname → {country, style, temper, female}. */
export const ROSTER = new Map(Object.entries(REGULARS).flatMap(([country, list]) => list.trim().split(/\s+/).map(entry => {
  const [name, style, temper, f] = entry.split(':');
  return [name, { country, style, temper, female: f === 'f' }];
})));
export const HANDLES = [...ROSTER.keys()];

/**
 * 30 playing styles. Numbers run from 0 to 1 or so: moon is how readily they try to take
 * everything, risk how little big hands scare them, spite how much they enjoy giving points
 * to someone in particular, hunt how eagerly they lead spades to flush out the queen, and iq
 * how well they count cards and read people. A quirk is a habit of its own, handled in engine/bot.js.
 */
export const PERSONALITIES = [
  { id: 'nit', name: 'The Nit', desc: 'Hates every single point. Ducks everything and never dreams of the moon.', moon: 0.02, risk: 0.10, spite: 0.10, hunt: 0.30, tempo: 1.15, tiltSens: 0.4, iq: 0.55 },
  { id: 'tag', name: 'Card Shark', desc: 'Counts every suit, passes well and makes you pay for loose leads.', moon: 0.30, risk: 0.55, spite: 0.35, hunt: 0.55, tempo: 1.00, tiltSens: 0.3, iq: 0.98 },
  { id: 'lag', name: 'Pressure Player', desc: 'Leads into your weak suits and keeps the table under pressure.', moon: 0.45, risk: 0.78, spite: 0.55, hunt: 0.70, tempo: 0.90, tiltSens: 0.6, iq: 0.90 },
  { id: 'station', name: 'Point Collector', desc: 'Takes whatever lands in front of them and wonders where it all came from.', moon: 0.10, risk: 0.50, spite: 0.05, hunt: 0.10, tempo: 0.95, tiltSens: 0.5, iq: 0.08 },
  { id: 'maniac', name: 'The Maniac', desc: 'Goes for the moon with half a hand, and sometimes gets there.', moon: 0.95, risk: 0.98, spite: 0.40, hunt: 0.40, tempo: 0.72, tiltSens: 1.2, iq: 0.12 },
  { id: 'trapper', name: 'The Trapper', quirk: 'keepqueen', desc: 'Sits on the queen of spades and waits for the worst possible moment.', moon: 0.30, risk: 0.45, spite: 0.60, hunt: 0.15, tempo: 1.25, tiltSens: 0.4, iq: 0.86 },
  { id: 'tilt', name: 'Tilt Monster', desc: 'Starts solid, but one queen of spades sends them looking for revenge.', moon: 0.45, risk: 0.70, spite: 0.80, hunt: 0.45, tempo: 0.85, tiltSens: 1.8, iq: 0.22 },
  { id: 'rat', name: 'Last Trick Larry', quirk: 'hoard', desc: 'Hangs on to high cards far too long and pays for it at the end.', moon: 0.20, risk: 0.60, spite: 0.15, hunt: 0.25, tempo: 1.05, tiltSens: 0.7, iq: 0.15 },
  { id: 'gto', name: 'Solver Bro', desc: 'Plays it by the numbers and takes a while over the close ones.', moon: 0.32, risk: 0.55, spite: 0.25, hunt: 0.50, tempo: 1.35, tiltSens: 0.2, iq: 1.00 },
  { id: 'short', name: 'Void Hunter', quirk: 'void', desc: 'Empties a suit as fast as possible, then unloads on everybody.', moon: 0.20, risk: 0.60, spite: 0.45, hunt: 0.35, tempo: 0.88, tiltSens: 0.5, iq: 0.68 },
  { id: 'click', name: 'The Needler', desc: 'Hands out one heart here, two hearts there. It adds up.', moon: 0.12, risk: 0.45, spite: 0.65, hunt: 0.30, tempo: 1.00, tiltSens: 0.6, iq: 0.48 },
  { id: 'hero', name: 'Moon Stopper', quirk: 'block', desc: 'Convinced that everyone is shooting. Takes a heart early just to be sure.', moon: 0.10, risk: 0.50, spite: 0.30, hunt: 0.40, tempo: 1.20, tiltSens: 0.8, iq: 0.62 },
  { id: 'control', name: 'Safety First', desc: 'Gets rid of dangerous cards while it is cheap and avoids big mistakes.', moon: 0.10, risk: 0.22, spite: 0.20, hunt: 0.40, tempo: 1.12, tiltSens: 0.3, iq: 0.84 },
  { id: 'catcher', name: 'Card Counter', desc: 'Calm and observant. Knows who is out of diamonds before they do.', moon: 0.25, risk: 0.45, spite: 0.35, hunt: 0.50, tempo: 1.18, tiltSens: 0.4, iq: 0.94 },
  { id: 'overbet', name: 'The Bully', desc: 'Picks out one player and gives them everything.', moon: 0.40, risk: 0.80, spite: 0.95, hunt: 0.60, tempo: 0.92, tiltSens: 0.9, iq: 0.60 },
  { id: 'passive', name: 'Easygoing Player', desc: 'Follows suit, hopes for the best and never holds a grudge.', moon: 0.08, risk: 0.45, spite: 0.02, hunt: 0.10, tempo: 1.05, tiltSens: 0.6, iq: 0.10 },
  { id: 'snap', name: 'Speed Player', desc: 'Knows the next card before it is their turn.', moon: 0.28, risk: 0.55, spite: 0.30, hunt: 0.50, tempo: 0.68, tiltSens: 0.4, iq: 0.88 },
  { id: 'tank', name: 'Hollywood Actor', desc: 'Takes dramatic pauses even with one card to choose from.', moon: 0.40, risk: 0.60, spite: 0.40, hunt: 0.35, tempo: 1.48, tiltSens: 0.5, iq: 0.58 },
  { id: 'limper', name: 'Slow Starter', desc: 'Looks harmless for eight tricks, then you notice who has all the points.', moon: 0.65, risk: 0.62, spite: 0.30, hunt: 0.20, tempo: 1.10, tiltSens: 0.5, iq: 0.55 },
  { id: 'cbet', name: 'Spade Leader', quirk: 'spades', desc: 'Leads spades until the queen falls, whatever they hold.', moon: 0.20, risk: 0.60, spite: 0.40, hunt: 1.00, tempo: 0.82, tiltSens: 0.5, iq: 0.56 },
  { id: 'donk', name: 'Heart Breaker', quirk: 'hearts', desc: 'Cannot wait to break hearts and leads them at the first chance.', moon: 0.30, risk: 0.70, spite: 0.40, hunt: 0.30, tempo: 0.95, tiltSens: 0.7, iq: 0.26 },
  { id: 'thief', name: 'Trick Thief', desc: 'Sneaks in high cards while the tricks are clean, then hides at the bottom.', moon: 0.25, risk: 0.60, spite: 0.40, hunt: 0.45, tempo: 0.86, tiltSens: 0.4, iq: 0.80 },
  { id: 'defender', name: 'Grudge Keeper', quirk: 'grudge', desc: 'Never forgets who gave them the queen.', moon: 0.20, risk: 0.55, spite: 0.75, hunt: 0.40, tempo: 1.02, tiltSens: 0.7, iq: 0.66 },
  { id: 'aces', name: 'Ace Keeper', quirk: 'aces', desc: 'Never passes an ace, however badly it ends.', moon: 0.40, risk: 0.65, spite: 0.15, hunt: 0.15, tempo: 0.94, tiltSens: 0.7, iq: 0.18 },
  { id: 'suited', name: 'Suit Dreamer', quirk: 'long', desc: 'Keeps long suits because they look nice together.', moon: 0.35, risk: 0.60, spite: 0.10, hunt: 0.15, tempo: 1.00, tiltSens: 0.6, iq: 0.20 },
  { id: 'sets', name: 'Low Card Miner', quirk: 'low', desc: 'Collects twos and threes and slips under everything.', moon: 0.05, risk: 0.25, spite: 0.25, hunt: 0.45, tempo: 1.05, tiltSens: 0.3, iq: 0.70 },
  { id: 'scared', name: 'Queen Dodger', quirk: 'dodge', desc: 'Terrified of the queen of spades. Passes anything that could catch her.', moon: 0.03, risk: 0.05, spite: 0.15, hunt: 0.20, tempo: 1.28, tiltSens: 0.8, iq: 0.34 },
  { id: 'checkraise', name: 'Late Striker', desc: 'Quiet at first, then dumps everything in the last five tricks.', moon: 0.35, risk: 0.55, spite: 0.65, hunt: 0.35, tempo: 1.12, tiltSens: 0.4, iq: 0.82 },
  { id: 'bomber', name: 'Queen Bomber', quirk: 'keepqueen', desc: 'Loves dropping the queen on somebody, best of all on the leader.', moon: 0.25, risk: 0.65, spite: 0.85, hunt: 0.10, tempo: 1.15, tiltSens: 0.6, iq: 0.52 },
  { id: 'front', name: 'Front-Runner', quirk: 'front', desc: 'Fearless while winning. Goes quiet and careful as soon as they fall behind.', moon: 0.45, risk: 0.65, spite: 0.30, hunt: 0.45, tempo: 0.92, tiltSens: 0.8, iq: 0.42 }
];

/**
 * 10 temperaments. They decide how someone chats, and a little of how they cope:
 * tilt multiplies how hard losses hit, nerve is courage when it gets expensive, talk is chattiness.
 */
export const TEMPERS = [
  { id: 'friendly', name: 'Friendly' }, { id: 'dry', name: 'Dry' }, { id: 'cocky', name: 'Cocky' }, { id: 'grumpy', name: 'Grumpy' },
  { id: 'chill', name: 'Chill', tilt: 0.5, nerve: 0.08, onTilt: 'sulk' },
  { id: 'joker', name: 'Joker', talk: 0.2 },
  { id: 'nervous', name: 'Nervous', tilt: 1.15, nerve: -0.2, onTilt: 'scared' },
  { id: 'superstitious', name: 'Superstitious', tilt: 1.25 },
  { id: 'polite', name: 'Polite', tilt: 0.7 },
  { id: 'dramatic', name: 'Dramatic', tilt: 1.4, talk: 0.2 }
];
