// The save game. There is exactly one slot, and every change overwrites it at
// once: hands, buy-ins, settings and the table in progress. So there is never an
// older state to go back to after a bad hand.
//
// A save can move to another device as a file or a code. Each save has an id and
// a counter that goes up with every change, and a device refuses a copy that is
// older than what it has already seen. This stops casual cheating; the game runs
// on the player's own device, so nothing can stop someone determined.

import { L } from './i18n.js';
import { newCareer } from './career.js';
import { applyOp, sanitizeState } from './save.js';

const SLOT = 'hn1.save', SEEN = 'hn1.seen';
const PREFIX = 'HN1:';

/** Short fingerprint that catches damaged or hand-edited codes. */
function seal(text) {
  let a = 0x9e3779b9, b = 0x243f6a88;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    a = Math.imul(a ^ c, 0x01000193) ^ (b >>> 11);
    b = Math.imul(b + c, 0x5bd1e995) ^ (a >>> 7);
  }
  return ((a >>> 0).toString(36) + (b >>> 0).toString(36)).padStart(13, '0');
}

/** Every new career gets its own rivals and champions. */
export const newSeed = () => 1 + Math.floor(Math.random() * 1e9);

const toB64 = bytes => btoa(Array.from(bytes, b => String.fromCharCode(b)).join(''));
const fromB64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
const pipe = async (bytes, stream) => new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(stream)).arrayBuffer());

/** @param {Storage} storage */
export function createStore(storage, { lang = 'en' } = {}) {
  const listeners = new Set();
  let slot, broken = false;

  const read = key => { try { return JSON.parse(storage.getItem(key)); } catch { return null; } };
  const put = (key, value) => {
    try {
      storage.setItem(key, JSON.stringify(value));
      return true;
    } catch (e) {
      console.error('Could not save to this device', e);
      return false;
    }
  };
  const notify = () => listeners.forEach(fn => fn());

  function write() {
    slot.rev++;
    slot.savedAt = Date.now();
    broken = !put(SLOT, slot);
    return !broken;
  }

  const makeSlot = raw => ({
    v: 1,
    id: typeof raw?.id === 'string' ? raw.id.slice(0, 40) : crypto.randomUUID(),
    rev: Number.isSafeInteger(raw?.rev) && raw.rev > 0 ? raw.rev : 0,
    savedAt: Number.isFinite(raw?.savedAt) ? raw.savedAt : 0,
    state: { ...sanitizeState(raw?.state), ...(!raw?.state?.career && { career: newCareer(newSeed()) }) },
    table: raw?.table?.players ? raw.table : null,
    once: Array.isArray(raw?.once) ? raw.once.filter(x => typeof x === 'string').slice(-60) : []
  });

  function load() {
    const raw = read(SLOT);
    if (raw) { slot = makeSlot(raw); return; }
    slot = makeSlot(null);
    slot.state.cfg.lang = lang;
    write();
  }

  const seen = () => read(SEEN) || {};
  const remember = (id, rev) => {
    const all = Object.entries({ ...seen(), [id]: Math.max(rev, seen()[id] || 0) });
    put(SEEN, Object.fromEntries(all.slice(-60)));
  };

  load();

  return {
    get state() { return slot.state; },
    get cfg() { return slot.state.cfg; },
    get stats() { return slot.state.stats; },
    get career() { return slot.state.career; },
    get playerName() { return slot.state.cfg.heroName === 'You' ? L('You') : slot.state.cfg.heroName; },
    get savedAt() { return slot.savedAt; },
    get rev() { return slot.rev; },
    /** True when this browser refused to store the save. */
    get broken() { return broken; },

    subscribe(fn) { listeners.add(fn); },

    /**
     * Record a change and save. Pass an id when it must only ever count once
     * (cashing out a table), so a repeat after a crash is ignored.
     */
    dispatch(t, data = {}, id = '') {
      if (id && slot.once.includes(id)) return;
      if (applyOp(slot.state, { t, ts: Date.now(), ...data }) === false) return;
      if (id) slot.once = [...slot.once, id].slice(-60);
      write();
      notify();
    },

    setCfg(patch) { this.dispatch('cfg', { set: patch }); },

    /** Write the slot again on request. Returns false if the browser won't store it. */
    saveNow() {
      const ok = write();
      notify();
      return ok;
    },

    /* the table in progress lives in the same slot */
    loadTable: () => slot.table && structuredClone(slot.table),
    saveTable: t => { slot.table = structuredClone(t); write(); },
    clearTable: () => { slot.table = null; write(); },

    /** Another tab changed the save. */
    reload() {
      load();
      notify();
    },

    /* ---- moving to another device ---- */

    async exportCode() {
      write();
      const body = toB64(await pipe(new TextEncoder().encode(JSON.stringify(slot)), new CompressionStream('deflate-raw')));
      return `${PREFIX}${body}.${seal(body)}`;
    },

    /**
     * Read a code or file without changing anything.
     * @returns {Promise<{error: 'unreadable'|'older'|'same'} | {save: object}>}
     */
    async inspect(text) {
      const code = text.replace(/\s+/g, '');
      try {
        const m = /^HN1:([A-Za-z0-9+/=]+)\.(\w+)$/.exec(code);
        if (!m || seal(m[1]) !== m[2]) return { error: 'unreadable' };
        const raw = JSON.parse(new TextDecoder().decode(await pipe(fromB64(m[1]), new DecompressionStream('deflate-raw'))));
        if (raw?.v !== 1 || !raw.id || !raw.rev) return { error: 'unreadable' };
        const newest = raw.id === slot.id ? slot.rev : seen()[raw.id] || 0;
        if (raw.rev < newest) return { error: 'older' };
        if (raw.rev === newest) return { error: 'same' };
        return { save: makeSlot(raw) };
      } catch { return { error: 'unreadable' }; }
    },

    /** Replace the slot with a save returned by inspect(). */
    replace(save) {
      remember(slot.id, slot.rev);
      slot = makeSlot(save);
      write();
      remember(slot.id, slot.rev);
      notify();
    }
  };
}
