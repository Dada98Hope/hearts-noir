// What people type at the table. Each regular has a voice: how talkative they are,
// their tone, spelling, laugh and language. Most say little, which is what makes
// a table sound real.

import { isQueen } from './cards.js';
import { isCash, shooter } from './table.js';
import { hash, isLocal, person } from './people.js';
import { lang } from '../i18n.js';
import * as EN from '../data/chat.en.js';
import * as CS from '../data/chat.cs.js';

const HELLO = { CZ: 'ahoj', SK: 'cau', PL: 'siema', DE: 'moin', AT: 'servus', CH: 'hoi', FR: 'salut', BE: 'hallo', ES: 'hola', MX: 'hola', AR: 'buenas', IT: 'ciao', PT: 'ola', BR: 'fala galera', SE: 'hej', NO: 'hei', DK: 'hej', FI: 'moi', NL: 'hoi', HU: 'szia', RO: 'salut', UA: 'pryvit', GR: 'geia' };
const BYE = { CZ: 'cus', SK: 'cau', PL: 'nara', DE: 'tschau', AT: 'baba', FR: 'a+', ES: 'hasta luego', MX: 'nos vemos', IT: 'ciao ciao', PT: 'ate logo', BR: 'falou', SE: 'hejda', FI: 'moikka', NL: 'doei' };

/* What you typed, recognised in English or Czech. First match wins. `mood` is how it lands. */
const INTENTS = [
  { id: 'bot', re: /\b(bot|bots|boti|ai|robot|roboti|computer|pocitac|npc|human|clovek|real (person|people|player)|zivy|zivej|skutecny|skutecnej)\b/ },
  { id: 'rose', mood: 1, re: /🌹|💐/ },
  { id: 'gift', mood: 1, re: /^\s*(🍺|🍻|🍕|🍩|🥂|🎂)\s*$/u },
  { id: 'pelt', mood: -1, re: /🍅|🥚|🧦/ },
  { id: 'cool', re: /😎/ },
  { id: 'think', re: /🤔/ },
  { id: 'insult', mood: -2, re: /\b(idiot\w*|donk|donkey|noob|moron|stupid|trash|fish|clown|terrible|suck|sucks|loser|shut up|stfu|fuck|kokot\w*|debil\w*|kret[ei]n\w*|blb[ey]\w*|blbec|osel|drz hubu|curak\w*|pic[aio]\b|hovno|lama|nula)\b|🤡/ },
  { id: 'had', special: true, re: /what.*(have|had)|had what|did (you|u) have|what did (you|u) (get|pass)|\b(cos|co jsi|co si|cos to|co to) (mel|mela|mas|bylo)|\b(mel|mela) jsi|\bmels\b/ },
  { id: 'advice', re: /\b(teach|tips|any tip|advice|how (do|to|should) (you |i |we )?play|porad|poradis|poradte|nauc me|jak (mam |se )?hrat)\b/ },
  { id: 'age', re: /how old|your age|\bkolik (ti|vam) je\b/ },
  { id: 'love', mood: 1, re: /\b(love (you|u|this|it)|marry me|miluj[iu]|vezmes si me)\b|❤|😍|😘/ },
  { id: 'boast', re: /\b(i'?m|i am|jsem|sem) (the |a )?(best|king|pro|god|goat|unstoppable|on fire|nejlepsi|kral|profik|buh|neporazitelny)\b|💪|👑/ },
  { id: 'joke', re: /\b(jokes?|vtip\w*)\b/ },
  { id: 'music', re: /\b(music|songs?|spotify|playlist|hudb\w*|pisnick\w*|poslouchas|listening)\b|🎵|🎶/ },
  { id: 'sport', re: /\b(football|soccer|hockey|nhl|nba|fotbal\w*|hokej\w*|formula|formule)\b|⚽|🏒/ },
  { id: 'food', re: /\b(food|hungry|pizz[aeu]|burger|dinner|lunch|eating|hlad|jidlo|vecere|veceri|obed\w*|gulas\w*|rizek)\b/ },
  { id: 'boring', re: /\b(boring|bored|nuda|nudne|nudi)\b|🥱/ },
  { id: 'sleepy', re: /\b(sleepy|tired|unaven\w*|chce se mi spat)\b|😴/ },
  { id: 'where', re: /where.*(from|live)|what country|\bodkud\b|\bodkial\b|kde (bydlis|jsi)/ },
  { id: 'how', re: /how (are|r|is) (you|u|it)|how.*(going|running)|hows|what'?s up|\bsup\b|\bjak (se|to|je|jde|pada|vam|ti)\b|\bco (delas|je noveho|ty)\b|ako sa/ },
  { id: 'job', re: /what do you do|\bjob\b|\bwork\b|\bprac\w*|co delas za|cim jsi|student|\bskol\w*/ },
  { id: 'drink', re: /\b(beer|drink\w*|cheers|pivo|piva|pijes|pijete|na zdravi|vino|rum)\b|🍺|🍻/ },
  { id: 'weather', re: /weather|raining|\bsnow\w*|pocasi|\bprsi\b|\bsnezi\b/ },
  { id: 'tilt', re: /\b(tilt\w*|steaming|nastvan\w*|mam dost|vztek\w*)\b|🤬/ },
  { id: 'winning', re: /(are|r) (you|u) (winning|up|losing)|how much.*(up|down|won|lost)|\b(vyhravas|prohravas|jsi v plusu|jses v plusu)\b/ },
  { id: 'plead', re: /\b(pls|please|just|dont|do not|not)\b.*\b(queen|her|hearts?|points?)\b|\b(prosim|jen|hlavne)\b.*\b(ne|bez|nedavej|neposilej)\b|\bnedavej\b/ },
  { id: 'moon', re: /\bmoon\b|\bmesic\w*|🌙|🌕|🚀/ },
  { id: 'queen', re: /\bqueen\b|\bdam[aouy]\b|\bpikov\w*/ },
  { id: 'taunt', mood: -1, re: /^\s*(too |tak |moc )?(ez|easy|lehky|lehke|snadny)\b(?! (there|on))|\b(rekt|owned|crybaby|cry more|brec)\b/ },
  { id: 'why', re: /^why\b|\bwhy (did|me|that|the)\b|^proc\b|\bproc (jsi|si|to|me|zrovna)/ },
  { id: 'sorry', mood: 1, re: /\b(sorry|sry|my bad|promin\w*|pardon|omlouvam)\b/ },
  { id: 'thanks', mood: 1, re: /\b(thx|thanks|thank you|dik|diky|dekuj[iu]|dakujem)\b|\bty( sir| all| man)?[ !.]*$/ },
  { id: 'nice', mood: 1, re: /\b(nh|wp|gj|nice|well played|good (hand|play|one|game)|respect|respekt|pekn\w+|hezk\w+|parada|dobre zahran\w+|dobr[ey]j? (hra|hand|tah)|gratul\w*)\b|👏|🔥|🎉/ },
  { id: 'luck', mood: 1, re: /\b(gl|good luck|glhf|hf|hodne stesti|at to pada|drzim palce)\b|🍀/ },
  { id: 'lucky', mood: -1, re: /\b(lucky|luckbox|rigged|klika|kliku|stesti|stastlivec|zmanipulovan\w*|podvod)\b/ },
  { id: 'hi', mood: 1, re: /\b(hi|hey|hello|hola|ahoj\w*|cau\w*|cus|zdar|nazdar|zdravim|dobry vecer|dobry den|servus|yo|sup|evening|morning)\b|^h[ea]+y+/ },
  { id: 'bye', re: /\b(bye|cya|gtg|gn|good night|see you|brb|leaving|dobrou|mejte se|mej se|koncim|jdu spat|musim jit)\b/ },
  { id: 'gg', mood: 1, re: /\bgg\b/ },
  { id: 'bad', re: /\b(ouch|oof|unlucky|omg|wtf|damn|sick|noo+|smula|smulu|ty jo|ty vole|sakra|do haje|ach jo|to snad ne)\b|💀|😱/ },
  { id: 'laugh', mood: 1, re: /\b(lol|lmao|(ha){2,}\w*|hehe|xd|rofl)\b|😂|😄/ },
  { id: 'quick', re: /\b(hurry|faster|slow|time|zzz|wake up|come on|delej|rychlejs?i?|pospes|pohni|spis)\b|☕/ },
  { id: 'q', re: /\?/ }
];
const COMMON = /^(co|ty|mam|jo|ne|to|je|se|za|na|dobr\w+|hraj\w*|si|ses|me|te|mi|ti|uz|v|a|s)$/;
const plain = s => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
/** Is this Czech? Single words like "to" or "ty" are not enough on their own. */
export function isCzech(text) {
  if (/[ěščřžýůťďň]/i.test(text)) return true;
  const words = plain(text).split(/[^a-z]+/).filter(Boolean), sure = /^(ahoj\w*|cau\w*|cus|zdar|nazdar|jak|jsi|jsem|cos|proc|kde|odkud|dik|diky|dekuj\w|mas|vole|kamo|dobr[aeyo]\w*|hraj\w*|hezk\w+|pekn\w+|smula|klika|stesti|neni|karty|sakra|dneska|taky|promin|ukaz|delej|pivo)$/;
  return words.some(w => sure.test(w)) || (words.length > 1 && words.filter(w => COMMON.test(w)).length / words.length > 0.6);
}

/* ------------------------------------------------------------------ voice */

const pickFrom = (arr, random) => arr[Math.floor(random() * arr.length)];

/** Czechs and Slovaks chat in Czech when you do; everyone else sticks to English. */
const speaks = (bot, tongue = lang()) => (tongue === 'cs' && isLocal(bot.name) ? CS : EN);

/** A line for this person, avoiding anything said at the table recently. */
function choose(t, bot, set, random, tag = bot.stack > bot.startStack ? 'up' : 'down') {
  const { tone } = person(bot.name).voice;
  const own = [...(set[tone] || []), ...(set[tag] || [])];
  const recent = new Set(t.said || []);
  const fresh = xs => (xs || []).filter(x => !recent.has(x));
  const all = [...fresh(set.any), ...fresh(own)];
  const pool = own.length && random() < 0.6 ? fresh(own) : fresh(set.any);
  const line = pickFrom(pool.length ? pool : all.length ? all : set.any || own, random);
  t.said = [...(t.said || []), line].slice(-60);
  return line;
}

/** Fill in names and add this person's typing habits. */
function speak(t, bot, line, random, book) {
  const { voice, country, female } = person(bot.name);
  const hero = t.players[0].name;
  const anon = ['You', 'Ty'].includes(hero);
  const known = book.TOWN_OF?.find(([re]) => re.test(bot.name))?.[1];
  const place = known || (book.TOWNS?.[country] && random() < 0.7) ? known || book.TOWNS[country][Math.floor(hash(`town:${bot.name}`) * book.TOWNS[country].length)] : book.PLACES[country] || 'europe';
  let s = line.replaceAll('{hero}', anon ? book.MATE : random() < 0.6 ? hero.toLowerCase() : hero)
    .replaceAll('{a}', female ? 'a' : '')
    .replaceAll('{place}', place).replaceAll('{laugh}', voice.laugh)
    .replaceAll('{stack}', `${Math.round(t.players[0].stack)} ${book === CS ? 'zetonu' : 'chips'}`).replaceAll('{left}', t.field?.left);
  if (voice.caps && s.length > 3) s = s[0].toUpperCase() + s.slice(1);
  if (voice.dots && s.length > 8 && /[a-z]$/i.test(s)) s += '...';
  if (random() < voice.typo && s.length > 7 && !s.includes(hero.toLowerCase())) {
    const i = 1 + Math.floor(random() * (s.length - 3));
    if (/[a-z]{2}/i.test(s.slice(i, i + 2))) s = s.slice(0, i) + s[i + 1] + s[i] + s.slice(i + 2);
  }
  if (random() < voice.emoji * 0.6 && s.length > 3 && !/\p{Extended_Pictographic}/u.test(s)) s += ` ${pickFrom(['😄', '😅', '🙂', '😂', '🙃'], random)}`;
  return s;
}

/** Time to notice and type a message, in ms. */
const typing = (bot, text, random) => 500 + random() * 1100 + Math.min(4500, (text.length / 5 / person(bot.name).voice.wpm) * 60e3 * 0.6);

/** `key` names a set in LINES or REPLY. */
function msg(t, bot, key, random, delay = 0, tongue = undefined) {
  const book = speaks(bot, tongue);
  let set = book.LINES[key] || book.REPLY[key];
  if (book === CS && bot.country === 'SK' && CS.SLOVAK[key] && random() < 0.75) set = { any: CS.SLOVAK[key] };
  return { ...line(t, bot, choose(t, bot, set, random), random, delay, book), key };
}

function line(t, bot, raw, random, delay, book = speaks(bot)) {
  const text = speak(t, bot, raw, random, book);
  return { seat: bot.id, name: bot.name, text, delay: delay + typing(bot, text, random) };
}

const talkers = t => t.players.filter(p => !p.isHero && !p.gone && !p.busted && !(p.awayFor > 0));
/** Would this person say something, for an event that makes an average talker speak with chance `base`? */
const feels = (bot, base, random) => {
  const { talk } = person(bot.name).voice;
  return random() < base * talk * 2.2 * (bot.tilt > 55 ? 1.5 : 1);
};

/* ---------------------------------------------------------------- moments */

/** When you sit down: regulars who know you say so. `people` is your history with them. */
export function greetings(t, people = {}, random = Math.random) {
  const out = [];
  for (const b of talkers(t)) {
    const k = people[b.name];
    const rival = t.rivals?.includes(b.name), awe = t.champ === '' && !rival && random() < 0.4;
    const chance = rival || awe ? 0.85 : !k ? 0.22 : k.hands > 25 ? 0.75 : 0.45;
    if (out.length >= 2 || !feels(b, chance, random)) continue;
    const key = rival ? (t.champ === '' ? 'rivalChamp' : 'rival') : awe ? 'champ' : !k || k.hands < 8 ? 'hello' : k.vibe >= 3 && random() < 0.6 ? 'helloFriend' : k.net > t.point * 100 && random() < 0.6 ? 'helloRich' : k.net < -t.point * 100 && random() < 0.6 ? 'helloPoor' : 'helloYou';
    out.push(key === 'hello' && speaks(b) === EN && HELLO[b.country] && random() < 0.35
      ? { seat: b.id, name: b.name, text: HELLO[b.country], delay: 1200 + random() * 1500 }
      : msg(t, b, key, random, out.length * 1500 + 600));
  }
  return out;
}

/** People arriving, leaving, rebuying or stepping away. */
export function comings(t, events, people = {}, random = Math.random) {
  const out = [];
  for (const e of events) {
    if (e.kind === 'leave') {
      // They're already gone from the seat, but the goodbye still shows in the chat.
      const bot = { name: e.name, id: e.seat, stack: 1, startStack: 0, tilt: e.why === 'angry' ? 90 : 0, country: person(e.name).country };
      if (!feels(bot, 0.6, random)) continue;
      const set = { ahead: 'byeAhead', angry: 'byeAngry', broke: 'byeBroke' }[e.why] || 'bye';
      const m = msg(t, bot, set, random);
      out.push({ ...m, text: set === 'bye' && speaks(bot) === EN && BYE[bot.country] && random() < 0.25 ? BYE[bot.country] : m.text, delay: 200, gone: true });
      const left = pickFrom(talkers(t), random);
      if (left && feels(left, 0.4, random)) out.push(about(t, bot, left, e.why === 'angry' || e.why === 'broke' ? 'farewellSad' : 'farewell', random, 1300));
      continue;
    }
    const bot = t.players[e.seat];
    if (bot.name !== e.name) continue; // came back only to leave again
    if (e.kind === 'join') {
      const k = people[e.name];
      if (feels(bot, k?.hands > 15 ? 0.7 : 0.35, random)) out.push(msg(t, bot, k?.hands > 15 ? 'helloYou' : 'hello', random, 700));
      const said = out.at(-1)?.seat === bot.id;
      const host = pickFrom(talkers(t).filter(p => p !== bot), random);
      if (host && feels(host, said ? 0.45 : 0.25, random)) out.push(about(t, bot, host, said && random() < 0.6 ? 'greetBack' : 'welcome', random, said ? out.at(-1).delay + 600 : 2600));
    } else if (feels(bot, 0.6, random)) out.push(msg(t, bot, e.kind, random));
  }
  return out;
}

/** A line about `who`, when it isn't you: the lines talk to {hero}, so put them in that place. */
function about(t, who, bot, key, random, delay = 0) {
  const view = { ...t, players: [who, ...t.players.slice(1)] };
  const out = msg(view, bot, key, random, delay);
  t.said = view.said;
  return out;
}

/** The cards have been passed, or stay where they are. Nobody says which ones they got. */
export function onPass(t, random = Math.random) {
  const bot = pickFrom(talkers(t), random);
  if (!bot) return [];
  if (!t.pass) return feels(bot, 0.12, random) ? [msg(t, bot, 'noPass', random)] : [];
  const from = t.players[(bot.id + 4 - t.pass) % 4], high = bot.received.filter(c => c.r >= 12).length;
  return high >= 2 && feels(bot, 0.22, random) ? [about(t, from, bot, 'badPass', random)] : [];
}

/** The first heart of the hand. */
export function onBroken(t, random = Math.random) {
  const bot = pickFrom(talkers(t), random);
  return bot && feels(bot, 0.12, random) ? [msg(t, bot, 'brokeHearts', random)] : [];
}

/** A trick has been taken: the queen found someone, or someone is collecting everything, or just got stopped. */
export function onTrick(t, res, random = Math.random) {
  const out = [], here = talkers(t);
  const lone = shooter(t, 9), suspect = lone?.got.length >= 4 ? lone : null, stopped = !suspect && t.watch >= 0 && res.points && res.seat !== t.watch;
  if (stopped) {
    const hero = t.players[res.seat], victim = t.players[t.watch];
    t.watch = -1;
    if (here.includes(hero) && feels(hero, 0.6, random)) return [about(t, victim, hero, 'moonStopped', random)];
  }
  if (res.queen) {
    const { by, to } = t.queen, giver = t.players[by], victim = t.players[to];
    if (by !== to && here.includes(giver) && giver.grudge === to && feels(giver, 0.8, random)) {
      giver.grudge = -1;
      out.push(about(t, victim, giver, 'revenge', random));
    } else if (by !== to && here.includes(giver) && feels(giver, 0.4, random)) out.push(about(t, victim, giver, 'gaveQueen', random));
    if (here.includes(victim) && feels(victim, 0.55, random)) out.push(by !== to && random() < 0.5 ? about(t, giver, victim, 'queenFrom', random, out.length * 1100 + 300) : msg(t, victim, 'gotQueen', random, out.length * 1100 + 300));
    const other = pickFrom(here.filter(p => p !== giver && p !== victim), random);
    if (other && out.length < 2 && feels(other, 0.3, random)) out.push(about(t, victim, other, 'queenWatch', random, out.length * 1100 + 700));
  }
  if (suspect) {
    const fresh = t.watch !== suspect.id;
    t.watch = suspect.id;
    const bot = pickFrom(here.filter(p => p !== suspect), random);
    if (bot && out.length < 2 && feels(bot, fresh ? 0.6 : 0.2, random)) out.push(about(t, suspect, bot, 'moonWatch', random, out.length * 1100 + 600));
  }
  return out;
}

/** Points in a tournament got more expensive. */
export function onLevel(t, random = Math.random) {
  const bot = pickFrom(talkers(t), random);
  return bot && feels(bot, 0.5, random) ? [msg(t, bot, 'levelUp', random, 900)] : [];
}

/** A big tournament reached a new stage: 'bubble', 'money' or 'final'. */
export function onStage(t, stage, random = Math.random) {
  const out = [];
  for (const bot of talkers(t).slice().sort(() => random() - 0.5).slice(0, 2)) if (feels(bot, 0.6, random)) out.push(msg(t, bot, stage, random, 900 + out.length * 1500));
  return out;
}

/** You're taking a while. */
export function impatient(t, who = t.players[0], random = Math.random) {
  const bot = pickFrom(talkers(t).filter(p => p !== who), random);
  if (!bot || !feels(bot, 0.22, random)) return [];
  return [about(t, who, bot, 'slow', random)];
}

/** The hand is over. */
export function afterHand(t, random = Math.random) {
  const r = t.result, out = [];
  if (!r) return out;
  const here = talkers(t), won = new Set(r.winners.map(w => w.seat)), winner = t.players[r.winners[0].seat], alone = won.size === 1;
  const say = (bot, set, chance, delay = 0) => { if (out.length < 3 && feels(bot, chance, random)) out.push(msg(t, bot, set, random, delay + out.length * 900)); };
  t.watch = -1;

  for (const p of t.players) if (!isCash(t) && !p.isHero && p.busted) say(p, 'outTourney', 0.9);
  if (r.moon >= 0) {
    const shot = t.players[r.moon];
    if (here.includes(shot)) say(shot, 'moonShot', 1, 300);
    for (const p of here.filter(x => x !== shot).sort(() => random() - 0.5).slice(0, 2)) if (feels(p, 0.8, random)) out.push(about(t, shot, p, 'moonVictim', random, 500 + out.length * 1000));
  } else {
    const low = Math.min(...r.points), most = here.find(p => r.points[p.id] === Math.max(...r.points));
    if (most && r.points[most.id] >= 19) say(most, 'moonFailed', 0.8);
    else if (most && r.points[most.id] >= 13) say(most, 'loseBig', 0.3);
    if (!alone) {
      const half = here.find(p => won.has(p.id));
      if (half) say(half, 'chop', 0.3);
    } else if (!winner.isHero) {
      if (!isCash(t) && winner.stack < t.point * 60) say(winner, 'doubledUp', 0.5, 300);
      else say(winner, low === 0 ? 'cleanHand' : 'winBig', 0.3, 400);
    } else if (here.length) say(pickFrom(here, random), 'heroWins', 0.3, 700);
    const close = alone && here.find(p => r.points[p.id] === low + 1);
    if (close) say(close, 'oneShort', 0.35, 500);
    if (Math.max(...r.points) >= 18 && here.length) say(pickFrom(here, random), 'watcher', 0.2, 900);
  }

  const hero = t.players[0];
  t.cold = won.has(0) ? 0 : (t.cold || 0) + 1;
  t.hot = !alone ? null : t.hot?.name === winner.name ? { name: winner.name, n: t.hot.n + 1 } : { name: winner.name, n: 1 };
  if (isCash(t) && !t.noted && hero.stack >= t.point * 700) {
    t.noted = true;
    const b = pickFrom(here, random);
    if (b) say(b, 'bigStack', 1, 1200);
  }
  banter(t, out, winner, random);
  if (t.hot?.n === 3 && !winner.isHero) {
    const other = pickFrom(here.filter(p => p !== winner), random);
    if (other && out.length < 3 && feels(other, 0.7, random)) out.push(about(t, winner, other, 'botStreak', random, 800 + out.length * 900));
  }
  t.streak = won.has(0) ? (t.streak || 0) + 1 : 0;
  if (t.streak === 4 && here.length) say(pickFrom(here, random), 'streak', 1, 800);
  return out;
}

/* What a line gets back from someone else, and whether it's about whoever wrote it or whoever won. */
const COMEBACK = {
  loseBig: ['steam', 'writer'], moonFailed: ['steam', 'writer'], oneShort: ['steam', 'writer'], doubledUp: ['heroWins', 'writer'], cleanHand: ['heroWins', 'writer'],
  winBig: ['heroWins', 'writer'], outTourney: ['farewell', 'writer'], watcher: ['heroWins', 'winner']
};

/** Someone answers the last thing said about the hand, so that it reads like a conversation. */
function banter(t, out, winner, random) {
  const last = out.at(-1), [usual, whom] = COMEBACK[last?.key] || [];
  if (!usual || out.length > 2) return;
  const who = whom === 'writer' ? t.players[last.seat] : winner;
  const bot = pickFrom(talkers(t).filter(p => p !== who && p.id !== last.seat), random);
  if (bot && feels(bot, 0.38, random)) out.push(about(t, who, bot, usual, random, last.delay + 500));
}

/** Days and hours worth mentioning. */
function occasion(now) {
  const m = now.getMonth(), d = now.getDate(), day = now.getDay(), h = now.getHours();
  if ((m === 11 && d >= 30) || (m === 0 && d <= 3)) return 'newYear';
  if (m === 11 && d >= 20) return 'xmas';
  if (m === 9 && d >= 30) return 'halloween';
  if (m === 1 && d === 14) return 'valentine';
  if (h >= 5 && h < 10) return 'morning';
  if (day === 5 && h >= 15) return 'friday';
  if (day === 1) return 'monday';
  if (day === 0 && h >= 18) return 'sunday';
  if (day === 0 || day === 6) return 'weekend';
  if (h >= 11 && h < 13) return 'lunch';
  return m === 6 || m === 7 ? 'summer' : '';
}

/** Quiet moments between hands: someone starts a conversation. */
export function smallTalk(t, random = Math.random, now = new Date()) {
  const here = talkers(t);
  if (!here.length || random() > 0.15) return [];
  if (t.steam && t.handNum - t.steam < 3 && random() < 0.25) {
    const b = pickFrom(here, random);
    if (feels(b, 0.8, random)) return [msg(t, b, 'steam', random)];
  }
  const starter = here.slice().sort((a, b) => person(b.name).voice.talk - person(a.name).voice.talk)[random() < 0.7 ? 0 : Math.floor(random() * here.length)];
  if (person(starter.name).voice.talk < 0.2) return [];
  if (starter.dry >= 7 && random() < 0.5) return [msg(t, starter, 'cooked', random)];
  if (starter.hands > 90 && random() < 0.35) return [msg(t, starter, 'tired', random)];
  if (t.handNum === 100 && random() < 0.8) return [msg(t, starter, 'hundred', random)];
  const hero = t.players[0], short = !isCash(t) && here.find(p => p.stack < t.point * 20);
  if (short && random() < 0.4) return [msg(t, short, 'shortStack', random)];
  if (t.cold >= 10 && hero.stack < hero.startStack && random() < 0.5) {
    t.cold = 0;
    return [msg(t, starter, 'heroCold', random)];
  }
  if (t.event === 'wson' && random() < 0.35) return [msg(t, starter, 'series', random)];
  if (t.field?.left > 4 && random() < 0.2) return [msg(t, starter, 'fieldLeft', random)];
  const today = occasion(now);
  if (today && random() < 0.14) return [msg(t, starter, today, random)];
  if (now.getHours() < 5 && random() < 0.12) return [msg(t, starter, 'late', random)];
  const book = speaks(starter);
  const [ask, answers] = pickFrom(book.TALK, random);
  if ((t.said || []).some(x => ask.includes(x))) return [];
  const out = [line(t, starter, choose(t, starter, { any: ask }, random), random, 0)];
  let at = out[0].delay;
  for (const b of here) {
    if (b === starter || speaks(b) !== book || out.length > 3 || !feels(b, 0.55, random)) continue;
    const m = line(t, b, choose(t, b, { any: answers }, random), random, at + 700);
    at = m.delay;
    out.push(m);
  }
  return out;
}

/** What they were dealt last hand, told the way they'd tell it. */
function confession(t, bot, random, tongue) {
  const say = key => pickFrom(speaks(bot, tongue).REPLY[key].any, random);
  if (t.phase !== 'idle') return say('wait');
  if (!bot.dealt.length) return say('wasOut');
  if (random() < 0.35) return say('secret');
  const hearts = bot.dealt.filter(c => c.s === 'h');
  return speaks(bot, tongue).held(bot.dealt.some(isQueen), hearts.length, Math.max(0, ...hearts.map(c => c.r)));
}

/** What a friend writes when they ask you over from the lobby. */
export function inviteText(name, slot) {
  const bot = { name }, book = speaks(bot), { tone } = person(name).voice;
  const pool = [...book.LINES.invite.any, ...(book.LINES.invite[tone] || [])];
  return pool[Math.floor(hash(`words:${name}:${slot}`) * pool.length)];
}

/**
 * Someone answers what you typed. `to` is a seat, when it was aimed at one.
 * @returns {{replies: object[], target: number, mood: number}} mood: how it landed with the target
 */
export function answer(t, text, random = Math.random, to = -1) {
  const here = talkers(t);
  let low = plain(text);
  const tongue = isCzech(text) ? 'cs' : lang();
  if (!here.length) return { replies: [], target: -1, mood: 0 };
  const named = here.find(b => b.id === to) || here.find(b => low.includes(b.name.toLowerCase()) || low.split(/\W+/).some(w => w.length > 3 && b.name.toLowerCase().startsWith(w)));
  if (named) low = low.replace(named.name.toLowerCase(), ' '); // "fish" in a nickname isn't an insult
  const lastTalk = here.find(b => b.name === t.chat?.filter(m => !m.you).at(-1)?.name);
  const rival = here.find(b => t.result?.winners.some(w => w.seat === b.id));
  // Czech gets an answer from someone who understands it, if there is anyone.
  const locals = isCzech(text) ? here.filter(b => isLocal(b.name)) : [];
  const target = named || (locals.length && random() < 0.9 && pickFrom(locals, random)) || (random() < 0.65 && lastTalk) || rival || here.slice().sort((a, b) => person(b.name).voice.talk - person(a.name).voice.talk)[0];
  const intent = INTENTS.find(i => i.re.test(low));
  const direct = named || /\?/.test(low) || ['hi', 'insult', 'bot', 'had', 'queen', 'moon', 'where', 'how', 'job', 'drink', 'why', 'winning', 'plead', 'rose', 'gift', 'pelt', 'advice', 'age', 'love', 'boast', 'joke', 'music', 'sport', 'food', 'boring', 'sleepy'].includes(intent?.id);
  const { talk } = person(target.name).voice;
  if (intent?.id !== 'bot' && random() > (direct ? 0.72 : 0.36) + talk * 0.5) return { replies: [], target: target.id, mood: intent?.mood || 0 };

  const foreign = isCzech(text) && !isLocal(target.name) && !['bot', 'laugh', 'gg'].includes(intent?.id);
  let first;
  if (foreign) {
    if (random() < 0.5) return { replies: [], target: target.id, mood: intent?.mood || 0 };
    first = msg(t, target, 'foreign', random, 400);
  } else if (intent?.special) first = line(t, target, confession(t, target, random, tongue), random, 400, speaks(target, tongue));
  else if (intent?.id === 'hi' && speaks(target, tongue) === EN && HELLO[target.country] && random() < 0.35) first = line(t, target, HELLO[target.country], random, 400);
  else first = msg(t, target, intent?.id || 'other', random, 400, tongue);
  const replies = [first];
  const second = here.find(b => b !== target && !named && (!isCzech(text) || isLocal(b.name)) && feels(b, 0.18, random));
  if (second && intent && !intent.special) replies.push(msg(t, second, intent.id, random, first.delay + 600, tongue));
  return { replies, target: target.id, mood: intent?.mood || 0 };
}
