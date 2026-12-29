// Languages. The English text is the key; data/cs.js holds the Czech.
//
//   L('Buy in for {x}', { x: '$200' })      fills in values
//   L('{n} {n:hand|hands}', { n: 3 })       picks the right form for a number
//                                           (two forms in English, three in Czech)
import { CS } from './data/cs.js';

let current = 'en';
export const lang = () => current;
export const setLang = l => { current = l === 'cs' ? 'cs' : 'en'; };

const form = n => {
  const x = Math.abs(n);
  if (current === 'cs') return x === 1 ? 0 : x >= 2 && x <= 4 ? 1 : 2;
  return x === 1 ? 0 : 1;
};

export function L(text, vars) {
  const s = current === 'cs' ? CS[text] ?? text : text;
  if (!vars) return s;
  return s.replace(/\{(\w+)(?::([^}]*))?\}/g, (all, k, forms) => {
    if (!(k in vars)) return all;
    if (forms) { const f = forms.split('|'); return f[Math.min(form(vars[k]), f.length - 1)]; }
    return typeof vars[k] === 'number' ? fmt(vars[k]) : vars[k];
  });
}

/* Czech groups thousands with a space and puts the dollar sign last. */
export const fmt = n => {
  const s = Math.round(Number(n) || 0).toLocaleString('en-US');
  return current === 'cs' ? s.replaceAll(',', '\u00a0') : s;
};
const dollars = s => (current === 'cs' ? `${s}\u00a0$` : `$${s}`);
export const cash = n => dollars(fmt(n));
export const signed = n => `${n < 0 ? '−' : '+'}${cash(Math.abs(n))}`;
/** What one point costs at a cash table. */
export const perPoint = n => L('{x} a point', { x: cash(n) });
/** A decimal number, already rounded to a string. */
export const dec = s => (current === 'cs' ? String(s).replace('.', ',') : String(s));
export const locale = () => (current === 'cs' ? 'cs-CZ' : 'en-GB');

/** What someone just did, on the badge above their seat. Points taken ("+3") need no translation. */
export const badge = verb => (verb.startsWith('+') ? verb : L(verb));
