// FM-Lite · game/autosaves.js (2.13)
// Extra safety saves on top of the normal autosave:
//   - three rolling slots, a new one each in-game week (so the oldest is about three weeks back),
//   - a pre-match save made on matchday before your game is played.
// Where they live: the desktop app's save database (no size limit), otherwise the browser's IndexedDB (much
// bigger than the ~5 MB browser storage, which the main autosave of a big world already nearly fills).
// A small index (date, club, label of each slot) sits in IndexedDB too. Everything here is async and best-effort:
// a failed safety save never interrupts the game.
import { Persistence, desktopApi } from './persistence.js';
import { getUserClub, getTodayUserFixture } from './selectors.js';

export const ROLLING_SLOTS = 3;
export const ROLLING_EVERY_DAYS = 7;
const INDEX_KEY = 'fm-lite:autosave-index';
const rollingKey = (n) => `fm-lite:auto:${n}`;
export const PREMATCH_KEY = 'fm-lite:prematch';

/* ---------- tiny key-value store on IndexedDB ---------- */
let dbP = null;
function idb() {
  if (dbP) return dbP;
  dbP = new Promise((resolve) => {
    try {
      if (typeof indexedDB === 'undefined') { resolve(null); return; }
      const req = indexedDB.open('fm-lite', 1);
      req.onupgradeneeded = () => req.result.createObjectStore('kv');
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch (e) { resolve(null); }
  });
  return dbP;
}
async function kvGet(key) {
  const db = await idb();
  if (!db) return null;
  return new Promise((resolve) => {
    try { const r = db.transaction('kv').objectStore('kv').get(key); r.onsuccess = () => resolve(r.result ?? null); r.onerror = () => resolve(null); } catch (e) { resolve(null); }
  });
}
async function kvSet(key, value) {
  const db = await idb();
  if (!db) return false;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction('kv', 'readwrite');
      tx.objectStore('kv').put(value, key);
      tx.oncomplete = () => resolve(true); tx.onerror = () => resolve(false); tx.onabort = () => resolve(false);
    } catch (e) { resolve(false); }
  });
}

/* ---------- slot storage ---------- */
async function writeSlot(key, state) {
  const text = Persistence.serialize(state);
  const api = desktopApi();
  if (api) { try { await api.writeSave(key, text); return true; } catch (e) { return false; } }
  return kvSet(key, text);
}
async function readSlot(key) {
  const api = desktopApi();
  const text = api ? api.readSaveSync(key) : await kvGet(key);
  try { return text ? Persistence.deserialize(text) : null; } catch (e) { return null; }
}
const readIndex = async () => { const x = await kvGet(INDEX_KEY); return x && typeof x === 'object' ? x : {}; };

const progress = (season, day) => season * 1000 + day;
const entryFor = (state, key, kind, label) => ({
  key, kind, label,
  gameId: state.meta && state.meta.gameId,
  club: getUserClub(state).name,
  season: state.calendar.season,
  day: state.calendar.day,
  savedAt: new Date().toISOString(),
});

let running = false;
let queued = null; // a state that arrived while a save was still being written
/**
 * Called after the state settles. Writes a rolling slot when a week has passed since the newest one of this game
 * (or the game went back in time, e.g. a load), and a pre-match slot once per fixture on matchday.
 * Resolves to the keys it saved (or null).
 */
export async function runAutosaves(state) {
  if (!state || !state.calendar) return null;
  if (running) { queued = state; return null; }
  running = true;
  try {
    const ix = await readIndex();
    const gameId = state.meta && state.meta.gameId;
    const saved = [];
    const now = progress(state.calendar.season, state.calendar.day);

    const rolling = Object.values(ix).filter((e) => e && e.kind === 'rolling' && e.gameId === gameId);
    const newest = rolling.reduce((a, e) => (!a || progress(e.season, e.day) > progress(a.season, a.day) ? e : a), null);
    const due = !newest || now - progress(newest.season, newest.day) >= ROLLING_EVERY_DAYS || now < progress(newest.season, newest.day);
    if (due) {
      // An empty slot if there is one, else the one saved longest ago.
      let slot = 1;
      let oldest = null;
      for (let n = 1; n <= ROLLING_SLOTS; n += 1) {
        const e = ix[rollingKey(n)];
        if (!e) { slot = n; break; }
        if (!oldest || e.savedAt < oldest.savedAt) { oldest = e; slot = n; }
      }
      const key = rollingKey(slot);
      if (await writeSlot(key, state)) { ix[key] = entryFor(state, key, 'rolling', 'Weekly autosave'); saved.push(key); }
    }

    const f = getTodayUserFixture(state);
    if (f && (!ix[PREMATCH_KEY] || ix[PREMATCH_KEY].fixtureId !== f.id)) {
      const home = state.clubs[f.homeId];
      const away = state.clubs[f.awayId];
      if (await writeSlot(PREMATCH_KEY, state)) {
        ix[PREMATCH_KEY] = { ...entryFor(state, PREMATCH_KEY, 'prematch', `Before ${home.short} v ${away.short}`), fixtureId: f.id };
        saved.push(PREMATCH_KEY);
      }
    }
    if (saved.length) await kvSet(INDEX_KEY, ix);
    return saved.length ? saved : null;
  } catch (e) {
    return null;
  } finally {
    running = false;
    if (queued) { const next = queued; queued = null; runAutosaves(next); }
  }
}

/** All autosave slots, newest first: [{ key, kind, label, club, season, day, savedAt }]. */
export async function listAutosaves() {
  const ix = await readIndex();
  return Object.values(ix).filter((e) => e && e.key).sort((a, b) => (a.savedAt < b.savedAt ? 1 : -1));
}

export const loadAutosave = (key) => readSlot(key);
