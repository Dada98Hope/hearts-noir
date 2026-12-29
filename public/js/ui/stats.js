import { store } from '../app.js';
import { RESULTS } from '../engine/cards.js';
import { topHands } from '../save.js';
import { L, cash, chipCard, dec, esc, fmt, pct, signed, trendClass } from './dom.js';
import { openSheet, refreshSheet } from './sheet.js';

/** Cash and tournament buckets added together. */
export function combined(stats) {
  const { quick: q, tourney: t } = stats;
  const out = {};
  for (const k of Object.keys(q)) if (typeof q[k] === 'number') out[k] = q[k] + t[k];
  return {
    ...out,
    bigPot: Math.max(q.bigPot, t.bigPot),
    dist: q.dist.map((v, i) => v + t.dist[i]),
    trend: stats.allTrend,
    recent: [...q.recent, ...t.recent].sort((a, b) => b.ts - a.ts).slice(0, 25),
    top: topHands([...q.top, ...t.top])
  };
}

export function archetype(d) {
  if (d.hands < 5) return 'Still learning you';
  const avg = d.points / d.hands, clean = d.clean / d.hands, tries = d.dist.at(-1) / d.hands;
  if (d.moons / d.hands >= 0.06) return 'Moon Chaser';
  if (tries >= 0.12) return 'Brave Dreamer';
  if (d.gave / d.hands >= 0.3) return 'Queen Bomber';
  if (clean >= 0.35) return 'The Ghost';
  if (avg < 5.5) return 'Sharp Ducker';
  if (avg > 8.5) return 'Heart Collector';
  return 'Balanced Regular';
}

function trendSvg(points) {
  const pts = points.length > 1 ? points : [0, points[0] || 0];
  const W = 340, H = 110, pad = 8;
  const lo = Math.min(0, ...pts), hi = Math.max(0, ...pts), span = hi - lo || 1;
  const x = i => pad + (i / (pts.length - 1)) * (W - pad * 2);
  const y = v => H - pad - ((v - lo) / span) * (H - pad * 2);
  const line = pts.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join('');
  const last = pts.at(-1);
  return `<svg class="trend" viewBox="0 0 ${W} ${H}" role="img" aria-label="${L('Profit trend')}: ${signed(last)}">
    <line x1="${pad}" x2="${W - pad}" y1="${y(0)}" y2="${y(0)}" stroke="var(--border-strong)" stroke-dasharray="3 4"/>
    <path d="${line}" fill="none" stroke="var(--accent)" stroke-width="2.2" stroke-linejoin="round" stroke-linecap="round"/>
    <circle cx="${x(pts.length - 1)}" cy="${y(last)}" r="4" fill="var(--accent)"/></svg>`;
}

const amount = h => `<b class="tabular ${trendClass(h.net)}">${h.chips ? `${h.net < 0 ? '−' : '+'}${fmt(Math.abs(h.net))}` : h.net ? signed(h.net) : cash(0)}</b>`;

/** What you were dealt, with how the hand went. */
const cardsOf = h => `<span class="played-hand">${h.hand.map(chipCard).join('')}</span>`;
const howItWent = h => `${esc(L(h.label))}${h.points > 3 && h.label !== RESULTS[0] ? ` (${fmt(h.points)})` : ''}`;

const fig = (v, label, cls = '') => `<div><b class="tabular ${cls}">${v}</b><span>${L(label)}</span></div>`;

export function openStats() {
  let filter = 'all';
  openSheet({
    title: L('Your stats'), full: true,
    render() {
      const s = store.stats;
      const d = filter === 'all' ? combined(s) : s[filter];
      const each = d.hands ? d.perPoint / d.hands : 0, avg = n => (d.hands ? dec((n / d.hands).toFixed(1)) : '–');
      const maxDist = Math.max(1, ...d.dist);
      return `
      <div class="seg">${[['all', 'All'], ['quick', 'Cash'], ['tourney', 'Tournaments']].map(([v, n]) =>
        `<button data-do="filter" data-v="${v}" aria-pressed="${filter === v}">${L(n)}</button>`).join('')}</div>
      <div class="figures big" style="--cols:2">
        ${fig(signed(d.net), 'Net profit', trendClass(d.net))}${fig(fmt(d.hands), 'Hands played')}
        ${fig((each >= 0 ? '+' : '−') + dec(Math.abs(each).toFixed(1)), 'Profit per hand, in points')}${fig(pct(d.handsWon, d.hands), 'Hands won')}
        ${fig(cash(d.bigPot), 'Biggest pot won')}${fig(fmt(d.moons), 'Moons shot')}
      </div>
      <div class="panel"><h3>${L('Profit trend')}<span class="tabular">${L('Last {n} {n:result|results}', { n: Math.max(0, d.trend.length - 1) })}</span></h3>${trendSvg(d.trend)}</div>
      ${filter === 'quick' ? '' : `<div class="panel"><h3>${L('Tournaments')}</h3><div class="figures">
        ${fig(fmt(s.tPlayed), 'Entered')}${fig(fmt(s.tCash), 'In the money')}${fig(fmt(s.tWon), 'Won')}</div></div>`}
      <div class="panel"><h3>${L('Playing style')}<span class="pill">${L(archetype(d))}</span></h3><div class="figures">
        ${fig(avg(d.points), 'Points a hand')}${fig(pct(d.clean, d.hands), 'Clean hands')}${fig(pct(d.handsWon, d.hands), 'Hands won')}
        ${fig(pct(d.queens, d.hands), 'Took the queen')}${fig(pct(d.gave, d.hands), 'Gave the queen away')}${fig(fmt(d.mooned), 'Moons shot against you')}</div></div>
      <div class="panel"><h3>${L('How your hands go')}</h3>${RESULTS.map((n, i) =>
        `<div class="bar" style="--pct:${(d.dist[i] / maxDist) * 100}%"><span>${L(n)}</span><i></i><b class="tabular">${fmt(d.dist[i])}</b></div>`).join('')}</div>
      <div class="panel"><h3>${L('Top 10 hands')}</h3><div class="list">${d.top.length ? d.top.map((h, i) =>
        `<div class="split hands"><span><span class="place"><b class="tabular">${i + 1}.</b> ${howItWent(h)}</span>${cardsOf(h)}</span>${amount(h)}</div>`).join('')
        : `<p class="muted">${L('Your moons and your hardest clean hands will be kept here.')}</p>`}</div></div>
      <div class="panel"><h3>${L('Recent hands')}</h3><div class="list">${d.recent.length ? d.recent.map(h =>
        `<div class="split hands"><span><span class="place">${howItWent(h)}</span>${cardsOf(h)}</span>${amount(h)}</div>`).join('')
        : `<p class="muted">${L('Play a hand and it will show up here.')}</p>`}</div></div>`;
    },
    on: { filter: v => { filter = v; refreshSheet(); } }
  });
}
