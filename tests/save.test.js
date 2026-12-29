import test from 'node:test';
import assert from 'node:assert/strict';
import { applyOp, newState, sanitizeState, weekOf } from '../public/js/save.js';
import { createStore } from '../public/js/store.js';
import { cards } from './helpers.js';

function memoryStorage() {
  const m = new Map();
  return { getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k) };
}

const LOW = cards('2c 3c 4c 5c 2d 3d 4d 5d 2s 3s 4s 2h 3h'), HIGH = cards('Ac Kc Qc Jc Ad Kd Qd Jd As Ks Qs Ah Kh');

test('hands update the stats', () => {
  const s = newState();
  applyOp(s, { t: 'hand', ts: 5, m: 'quick', rec: { net: 120, point: 5, won: true, pot: 130, points: 2, dist: 2, label: '1 to 3 points', hand: LOW, got: cards('2h 3h'), gave: true } });
  const q = s.stats.quick;
  assert.deepEqual([q.hands, q.handsWon, q.net, q.perPoint, q.bigPot, q.points, q.gave, q.dist[2]], [1, 1, 120, 24, 130, 2, 1, 1]);
  assert.deepEqual(s.stats.allTrend, [0, 120]);
});

test('moons and the hardest clean hands are kept', () => {
  const s = newState();
  const play = (ts, hand, points, label, more) => applyOp(s, { t: 'hand', ts, m: 'quick', rec: { net: 10, point: 5, points, label, hand, got: [], ...more } });
  play(1, LOW, 0, 'Clean hand', { clean: true });
  play(2, HIGH, 26, 'Shot the moon', { moon: true });
  play(3, HIGH, 9, '8 to 12 points');
  play(4, HIGH, 0, 'Clean hand', { clean: true });
  const top = () => s.stats.quick.top.map(h => h.ts);
  assert.deepEqual(top(), [2, 4, 1]);
  for (let ts = 10; ts < 20; ts++) play(ts, HIGH, 0, 'Clean hand', { clean: true });
  assert.deepEqual(top(), [2, 4, 10, 11, 12, 13, 14, 15, 16, 17]);
  assert.deepEqual(sanitizeState(JSON.parse(JSON.stringify(s))), s);
});

test('real clock timestamps keep their order', () => {
  const s = newState(), now = Date.now();
  const hand = (ts, net) => applyOp(s, { t: 'hand', ts, m: 'quick', rec: { net, point: 5 } });
  hand(now, 1);
  hand(now - 5000, 2);
  assert.deepEqual(s.stats.quick.recent.map(h => h.ts), [now, now - 5000]);
  applyOp(s, { t: 'cfg', ts: now, set: { theme: 'retro' } });
  applyOp(s, { t: 'cfg', ts: now - 1, set: { theme: 'contrast' } });
  assert.equal(s.cfg.theme, 'retro');
  applyOp(s, { t: 'note', ts: now, name: 'river_moon', note: 'new' });
  applyOp(s, { t: 'note', ts: now - 1, name: 'river_moon', note: 'old' });
  assert.equal(sanitizeState(s).notes.river_moon.note, 'new');
});

test('invalid operations and hostile input are refused', () => {
  const s = newState();
  const before = JSON.stringify(s);
  for (const op of [null, {}, { t: 'toString' }, { t: '__proto__' }, { t: 'bank', d: 'lots' }, { t: 'bank', d: NaN }, { t: 'reload' },
    { t: 'hand', m: 'nope', rec: { net: 1 } }, { t: 'note', name: '__proto__', note: 'x' }, { t: 'note', name: 'constructor', note: 'x' }]) {
    assert.equal(applyOp(s, op), false, JSON.stringify(op));
  }
  applyOp(s, { t: 'cfg', ts: 1, set: { theme: 'javascript:alert(1)', heroCountry: '<b', evil: 1 } });
  assert.equal(JSON.stringify(s), before);
  assert.deepEqual(sanitizeState({ bankroll: Infinity, stats: { quick: { hands: -5, recent: 'x', dist: null } }, notes: [] }), newState());
});

test('settings: the latest change wins regardless of arrival order', () => {
  const s = newState();
  applyOp(s, { t: 'cfg', ts: 200, set: { theme: 'retro' } });
  applyOp(s, { t: 'cfg', ts: 100, set: { theme: 'contrast', sound: false } });
  assert.equal(s.cfg.theme, 'retro');
  assert.equal(s.cfg.sound, false);
});

const hand = net => ({ m: 'quick', rec: { net, point: 5 } });

test('there is one slot, written at once, and one-time changes count once', () => {
  const disk = memoryStorage();
  let s = createStore(disk);
  s.dispatch('bank', { d: -900 });
  s.dispatch('bank', { d: 1500 }, 'out:table-1');
  s.dispatch('bank', { d: 1500 }, 'out:table-1');
  s.saveTable({ id: 'x', career: true, players: [] });
  s = createStore(disk);
  assert.equal(s.career.bank, 1600);
  assert.equal(s.loadTable().id, 'x');
  s.dispatch('bank', { d: 1500 }, 'out:table-1');
  assert.equal(s.career.bank, 1600);
  s.clearTable();
  assert.equal(createStore(disk).loadTable(), null);
});

test('a save moves to another device and back, but never backwards', async () => {
  const a = createStore(memoryStorage()), b = createStore(memoryStorage());
  a.dispatch('hand', hand(700));
  a.dispatch('bank', { d: 700 });
  a.dispatch('note', { name: 'kuba_cz', tag: 'fish', note: 'zavolá všechno 🐟' });
  a.saveTable({ id: 'mine', career: true, players: [{ stack: 900 }] });
  const code = await a.exportCode();
  assert.equal((await a.inspect(code)).error, 'same');

  const got = await b.inspect(` ${code.slice(0, 50)}\n${code.slice(50)} `); // mail apps wrap long lines
  assert.equal(b.career.bank, 1000, 'looking changes nothing');
  b.replace(got.save);
  assert.equal(b.career.bank, 1700);
  assert.equal(b.state.notes.kuba_cz.note, 'zavolá všechno 🐟');
  assert.equal(b.loadTable().id, 'mine');

  a.dispatch('bank', { d: -1500 }); // lose here, then try to undo it
  assert.equal((await a.inspect(code)).error, 'older');
  b.dispatch('bank', { d: 50 });
  b.dispatch('bank', { d: 50 });
  a.replace((await a.inspect(await b.exportCode())).save); // carry on from the other device
  assert.equal(a.career.bank, 1800);
  assert.equal((await a.inspect(code)).error, 'older');
});

test('a device remembers saves it has replaced', async () => {
  const a = createStore(memoryStorage()), b = createStore(memoryStorage());
  const old = await a.exportCode();
  a.dispatch('bank', { d: -500 });
  a.replace((await a.inspect(await b.exportCode())).save);
  assert.equal((await a.inspect(old)).error, 'older');
});

test('damaged, edited and foreign codes are refused', async () => {
  const s = createStore(memoryStorage()), other = createStore(memoryStorage());
  const code = await other.exportCode();
  const flip = code.slice(0, 40) + (code[40] === 'A' ? 'B' : 'A') + code.slice(41);
  for (const bad of ['', 'hello', 'HN1:', 'HN1:abcd.efgh', 'PN5:garbage', code.slice(0, -3), flip]) assert.equal((await s.inspect(bad)).error, 'unreadable', bad.slice(0, 20));
});

test('a browser that refuses to store is noticed, and a new game picks the language', () => {
  const full = { getItem: () => null, setItem() { throw new Error('full'); }, removeItem() {} };
  const err = console.error;
  console.error = () => {};
  try { assert.equal(createStore(full).broken, true); } finally { console.error = err; }
  assert.equal(createStore(memoryStorage(), { lang: 'cs' }).cfg.lang, 'cs');
});

test('the weekly result starts again on Monday', () => {
  const s = newState(), mon = Date.UTC(2026, 11, 28);
  applyOp(s, { t: 'hand', ts: mon - 1, ...hand(500) });
  applyOp(s, { t: 'hand', ts: mon, ...hand(-20) });
  assert.deepEqual(s.week, { id: weekOf(mon), net: -20, hands: 1 });
});

test('unknown settings are dropped, and new ones have sensible defaults', () => {
  assert.deepEqual([newState().cfg.amounts, newState().cfg.oneTap, newState().cfg.pointsBar], ['cash', false, true]);
  assert.equal(sanitizeState({ cfg: { amounts: 'bb', handBar: true } }).cfg.amounts, 'cash');
  assert.ok(!('handBar' in sanitizeState({ cfg: { handBar: true } }).cfg));
  assert.equal(sanitizeState({ cfg: { amounts: 'points' } }).cfg.amounts, 'points');
});
