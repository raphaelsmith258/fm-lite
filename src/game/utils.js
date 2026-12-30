// FM-Lite · game/utils.js (split from FootballManager.jsx; see ARCHITECTURE.md)
import { M } from './moneyScale.js';
import { CONFIG, POS_ORDER } from './config.js';



/* =============================================================================
   2. UTILITIES
   ========================================================================== */

export const rand = (a, b) => a + Math.random() * (b - a);
export const randInt = (a, b) => Math.floor(rand(a, b + 1));
export const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
export const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
export const round1k = (v) => Math.round(v / M(1000)) * M(1000); // 2.40: steps follow the money scale
// 2.20: ids no longer use Math.random. They used to draw from the game's dice, so any extra inbox message shifted
// every later random roll (and so match results). Now: a per-session salt from crypto (not the game's dice), a
// counter and the clock.
const UID_SALT = (() => {
  try { const a = new Uint32Array(1); globalThis.crypto.getRandomValues(a); return a[0].toString(36).slice(0, 5); } catch (e) { return (Date.now() % 1e7).toString(36); }
})();
let uidCount = 0;
/** A new game starts the counter again, so the same seed always builds the same ids (tests rely on it). */
export const resetUid = () => { uidCount = 0; };
export const uid = (prefix = 'id') => { uidCount += 1; return `${prefix}_${UID_SALT}${uidCount.toString(36)}${(Date.now() % 1e6).toString(36)}`; };
export const other = (side) => (side === 'home' ? 'away' : 'home');
export const SIDES = ['home', 'away'];

export function weightedPick(items, weight) {
  const ws = items.map(weight);
  const total = ws.reduce((a, b) => a + b, 0);
  if (total <= 0) return items[0];
  let r = Math.random() * total;
  for (let i = 0; i < items.length; i += 1) {
    r -= ws[i];
    if (r <= 0) return items[i];
  }
  return items[items.length - 1];
}

/**
 * Copies plain game data (objects, arrays, numbers, strings). About twice as fast as structuredClone, which matters
 * because every action copies the whole world. Game state must stay plain data (it's saved as JSON anyway) and must
 * not share one object in two places; tools/fingerprint.js checks both.
 */
export function deepClone(o) {
  if (o === null || typeof o !== 'object') return o;
  if (Array.isArray(o)) {
    const n = o.length;
    const a = new Array(n);
    for (let i = 0; i < n; i += 1) a[i] = deepClone(o[i]);
    return a;
  }
  const r = {};
  for (const k in o) r[k] = deepClone(o[k]);
  return r;
}

let produceInPlace = false;
/**
 * The background worker gets its own copy of the state with every message, so it can skip the copy here
 * (copying the world every day was the biggest cost in big worlds). Only the worker turns this on.
 */
export const setProduceInPlace = (on) => { produceInPlace = !!on; };

/** Immutable update helper: clone state, let `recipe` mutate the draft, return the draft. */
export function produce(state, recipe) {
  if (produceInPlace || !state || typeof state !== 'object' || Array.isArray(state)) {
    const draft = produceInPlace ? state : deepClone(state);
    recipe(draft);
    return draft;
  }
  // 3.0.5: copy on first touch instead of copying the whole world (12 MB in a Big world) for every click.
  // A top-level part is copied when the recipe first reads it; inside the two big maps (players, clubs) each
  // entry is copied when first read. Untouched parts are shared with the old state, which nothing mutates.
  const draft = cowDraft(state);
  recipe(draft.proxy);
  return draft.finish();
}

const COW_MAPS = new Set(['players', 'clubs']);
function cowMap(base) {
  const got = new Map(); // key -> copied (or newly set) value
  const gone = new Set();
  const added = []; // new keys, in the order they were added
  const live = (k) => !gone.has(k) && (got.has(k) || Object.prototype.hasOwnProperty.call(base, k));
  const proxy = new Proxy({}, {
    get(_t, k) {
      if (typeof k === 'symbol' || gone.has(k)) return undefined;
      if (got.has(k)) return got.get(k);
      if (!Object.prototype.hasOwnProperty.call(base, k)) return undefined;
      const v = deepClone(base[k]);
      got.set(k, v);
      return v;
    },
    set(_t, k, v) {
      if (!live(k) && !Object.prototype.hasOwnProperty.call(base, k)) added.push(k);
      else if (gone.has(k) && !Object.prototype.hasOwnProperty.call(base, k)) added.push(k);
      gone.delete(k); got.set(k, v); return true;
    },
    deleteProperty(_t, k) { gone.add(k); got.delete(k); return true; },
    has(_t, k) { return live(k); },
    ownKeys() { return keys(); },
    getOwnPropertyDescriptor(_t, k) { return live(k) ? { value: proxy[k], writable: true, enumerable: true, configurable: true } : undefined; },
  });
  function keys() {
    const out = [];
    for (const k in base) if (!gone.has(k)) out.push(k);
    added.forEach((k) => { if (!gone.has(k) && !Object.prototype.hasOwnProperty.call(base, k) && !out.includes(k)) out.push(k); });
    return out;
  }
  return {
    proxy,
    finish() {
      if (!got.size && !gone.size) return base;
      const r = {};
      keys().forEach((k) => { r[k] = got.has(k) ? got.get(k) : base[k]; });
      return r;
    },
  };
}

function cowDraft(state) {
  const parts = new Map(); // key -> { value } or { map }
  const gone = new Set();
  const added = [];
  const has = (k) => !gone.has(k) && (parts.has(k) || Object.prototype.hasOwnProperty.call(state, k));
  const read = (k) => {
    if (gone.has(k)) return undefined;
    if (parts.has(k)) { const e = parts.get(k); return e.map ? e.map.proxy : e.value; }
    if (!Object.prototype.hasOwnProperty.call(state, k)) return undefined;
    const v = state[k];
    if (COW_MAPS.has(k) && v && typeof v === 'object' && !Array.isArray(v)) { const map = cowMap(v); parts.set(k, { map }); return map.proxy; }
    const c = deepClone(v);
    parts.set(k, { value: c });
    return c;
  };
  const keys = () => {
    const out = [];
    for (const k in state) if (!gone.has(k)) out.push(k);
    added.forEach((k) => { if (!gone.has(k) && !Object.prototype.hasOwnProperty.call(state, k) && !out.includes(k)) out.push(k); });
    return out;
  };
  const proxy = new Proxy({}, {
    get(_t, k) { return typeof k === 'symbol' ? undefined : read(k); },
    set(_t, k, v) { if (!Object.prototype.hasOwnProperty.call(state, k)) added.push(k); gone.delete(k); parts.set(k, { value: v }); return true; },
    deleteProperty(_t, k) { gone.add(k); parts.delete(k); return true; },
    has(_t, k) { return has(k); },
    ownKeys() { return keys(); },
    getOwnPropertyDescriptor(_t, k) { return has(k) ? { value: read(k), writable: true, enumerable: true, configurable: true } : undefined; },
  });
  return {
    proxy,
    finish() {
      const r = {};
      keys().forEach((k) => {
        if (!parts.has(k)) { r[k] = state[k]; return; }
        const e = parts.get(k);
        r[k] = e.map ? e.map.finish() : e.value;
      });
      return r;
    },
  };
}

export function formatMoney(v) {
  const a = Math.abs(v);
  const s = v < 0 ? '-' : '';
  if (a >= 1e6) return `${s}${CONFIG.CURRENCY}${(a / 1e6).toFixed(a >= 1e7 ? 1 : 2)}M`;
  if (a >= 1e3) return `${s}${CONFIG.CURRENCY}${Math.round(a / 1e3)}K`;
  return `${s}${CONFIG.CURRENCY}${Math.round(a)}`;
}

/** 2.16: weekly wages keep one decimal under 10K (€2.3K), where formatMoney would round to €2K. */
export function formatWage(v) {
  const a = Math.abs(v);
  if (a >= 1e3 && a < 1e4) return `${v < 0 ? '-' : ''}${CONFIG.CURRENCY}${(a / 1e3).toFixed(1).replace(/\.0$/, '')}K`;
  return formatMoney(v);
}

export function gameDate(season, day) {
  const d = new Date(Date.UTC(CONFIG.START_YEAR + season - 1, 7, 1));
  d.setUTCDate(d.getUTCDate() + day - 1);
  return d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
}

export const ordinal = (n) => {
  const s = ['th', 'st', 'nd', 'rd'];
  const v = n % 100;
  return `${n}${s[(v - 20) % 10] || s[v] || s[0]}`;
};
export const shortName = (n) => {
  const parts = n.split(' ');
  return parts.length > 1 ? `${parts[0][0]}. ${parts.slice(1).join(' ')}` : n;
};
export const surname = (n) => n.split(' ').slice(1).join(' ') || n;

export function hexToRgb(h) {
  const n = parseInt(h.replace('#', ''), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
export function colorDistance(a, b) {
  const [r1, g1, b1] = hexToRgb(a);
  const [r2, g2, b2] = hexToRgb(b);
  return Math.hypot(r1 - r2, g1 - g2, b1 - b2);
}
/** Stable pseudo-random number in [0, 1) from a string (FNV-1a), used for consistent scouting estimates. */
export function hashUnit(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i += 1) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return ((h >>> 0) % 1000) / 1000;
}
export const shiftDay = (day, prevDay) => Math.max(1, day - prevDay + 1);
export const sortByPosition = (a, b) => POS_ORDER[a.position] - POS_ORDER[b.position] || b.ovr - a.ovr;
