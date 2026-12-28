// FM-Lite · game/persistence.js (split from FootballManager.jsx; see ARCHITECTURE.md)
import { useCallback, useEffect, useRef, useState } from 'react';
import { CONFIG } from './config.js';
import { getUserClub } from './selectors.js';
import { ensureModules } from './systems/fun.js';
import { deepClone } from './utils.js';



/* =============================================================================
   8. PERSISTENCE
   ========================================================================== */

/**
 * Save upgrades keyed by the version they upgrade FROM: { 1: (s) => upgradedState }.
 * v1 -> v2 (academy + scouting), v2 -> v3 (ratings + training), v3 -> v4 (morale, contracts,
 * AI squad building), v4 -> v5 (cup, facilities), the assistant keep-list and v5 -> v6 (second division,
 * player careers, board & press) need no entry: module slices, playerDefaults
 * and clubDefaults back-fill their defaults in ensureModules(), which runs on every load.
 * A save loaded mid-season without a cup simply joins the cup from next season.
 */
export const MIGRATIONS = {};

export function migrateState(state, fromVersion) {
  let s = deepClone(state);
  for (let v = fromVersion; v < CONFIG.STATE_VERSION; v += 1) {
    if (MIGRATIONS[v]) s = MIGRATIONS[v](s);
  }
  s.meta = { ...(s.meta || {}), version: CONFIG.STATE_VERSION };
  s.history = s.history || [];
  s.market = s.market || { listings: [] };
  s.inbox = s.inbox || [];
  return ensureModules(s);
}

/**
 * Host capabilities exist only when the game runs as a published Claude page.
 * In a local Vite build window.claude is absent and every cloud feature stays hidden.
 */
export function hostCapability(name) {
  if (typeof window === 'undefined' || !window.claude || typeof window.claude.use !== 'function') return null;
  try { return window.claude.use(name); } catch (e) { return null; }
}

export async function gzipToBase64(text) {
  if (typeof CompressionStream === 'undefined') return null;
  const stream = new Blob([text]).stream().pipeThrough(new CompressionStream('gzip'));
  const bytes = new Uint8Array(await new Response(stream).arrayBuffer());
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

export async function base64Gunzip(b64) {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) bytes[i] = bin.charCodeAt(i);
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
  return new Response(stream).text();
}

/** Progress through a game, for comparing two saves of it. */
export const saveProgress = (season, day) => (season || 0) * 1000 + (day || 0);

/**
 * One private cloud save slot per signed-in viewer: data/users/<id>/cloudsave (private even from the page owner),
 * plus data/users/<id>/cloudsave-backup, which keeps the previous cloud save whenever a different or older game replaces it.
 */
export const CloudSave = {
  async open() {
    const dbP = hostCapability('db');
    const userP = hostCapability('user');
    if (!dbP || !userP) return null;
    const [db, user] = await Promise.all([dbP, userP]);
    if (!db || !user) return null;
    const id = await user.id();
    if (!id) return null;
    return { main: db.doc(`data/users/${id}/cloudsave`), backup: db.doc(`data/users/${id}/cloudsave-backup`) };
  },
  async peek(ref) {
    const snap = await ref.get();
    if (!snap.exists) return null;
    const d = snap.data();
    return { savedAt: d.savedAt, season: d.season, day: d.day, club: d.club, gameId: d.gameId || null };
  },
  async save(ref, state) {
    const text = Persistence.serialize(state);
    const packed = await gzipToBase64(text);
    const body = packed ? { format: 'gzip-b64', data: packed } : { format: 'json', data: text };
    await ref.set({
      ...body, savedAt: new Date().toISOString(), season: state.calendar.season, day: state.calendar.day, club: getUserClub(state).name, gameId: state.meta.gameId,
    });
  },
  /** Copies the main slot into the backup slot (raw, so nothing is lost even if this version can't read it). */
  async backup(refs) {
    const snap = await refs.main.get();
    if (!snap.exists) return false;
    await refs.backup.set({ ...snap.data(), backedUpAt: new Date().toISOString() });
    return true;
  },
  async load(ref) {
    const snap = await ref.get();
    if (!snap.exists) return null;
    const d = snap.data();
    const text = d.format === 'gzip-b64' ? await base64Gunzip(d.data) : d.data;
    return Persistence.deserialize(text);
  },
};

/** Is it safe to overwrite the cloud copy (meta) with this state? Same game, and not going backwards. */
export function cloudCompatible(meta, s) {
  if (!meta) return true;
  if (!s) return false;
  const sameGame = meta.gameId ? meta.gameId === s.meta.gameId : meta.club === getUserClub(s).name;
  return sameGame && saveProgress(s.calendar.season, s.calendar.day) >= saveProgress(meta.season, meta.day);
}

/**
 * React hook: resolves the cloud slot (or null when not hosted / signed out) and autosaves a few seconds after the
 * state settles, one write at a time. Autosave never overwrites a cloud save from a different game or one that is
 * further ahead: that is reported as a conflict for the player to resolve.
 */
export function useCloudSave(state, notify) {
  const [cloud, setCloud] = useState({ refs: null, meta: null, backupMeta: null, status: 'checking' });
  const [dismissed, setDismissed] = useState(false);
  const pending = useRef(null);
  const busy = useRef(false);
  const lastSaved = useRef(null);
  const trusted = useRef(false); // true once this session has loaded from, or knowingly written to, the cloud slot
  useEffect(() => {
    let alive = true;
    const timer = setTimeout(() => { if (alive) setCloud((c) => (c.status === 'checking' ? { ...c, status: 'off' } : c)); }, 15000);
    CloudSave.open()
      .then(async (refs) => {
        if (!alive) return;
        if (!refs) { setCloud({ refs: null, meta: null, backupMeta: null, status: 'off' }); return; }
        let meta = null;
        let backupMeta = null;
        try { meta = await CloudSave.peek(refs.main); } catch (e) { meta = null; }
        try { backupMeta = await CloudSave.peek(refs.backup); } catch (e) { backupMeta = null; }
        if (alive) setCloud({ refs, meta, backupMeta, status: 'ready' });
      })
      .catch(() => { if (alive) setCloud({ refs: null, meta: null, backupMeta: null, status: 'off' }); })
      .finally(() => clearTimeout(timer));
    return () => { alive = false; clearTimeout(timer); };
  }, []);

  const saveNow = useCallback(async (s, { quiet = false, force = false } = {}) => {
    if (!cloud.refs || !s) return false;
    if (busy.current) { pending.current = s; return false; }
    busy.current = true;
    try {
      let backedUp = null;
      if (!trusted.current && !cloudCompatible(cloud.meta, s)) {
        if (!force) return false; // autosave must never clobber a different or newer cloud save
        if (await CloudSave.backup(cloud.refs)) backedUp = cloud.meta;
      }
      await CloudSave.save(cloud.refs.main, s);
      trusted.current = true;
      lastSaved.current = s;
      setCloud((c) => ({ ...c, meta: { savedAt: new Date().toISOString(), season: s.calendar.season, day: s.calendar.day, club: getUserClub(s).name, gameId: s.meta.gameId }, backupMeta: backedUp || c.backupMeta }));
      if (!quiet) notify(backedUp ? `Saved to the cloud. The previous cloud save (${backedUp.club}, S${backedUp.season}) was kept as a backup.` : 'Saved to the cloud.', 'success');
      return true;
    } catch (e) {
      const msg = e && e.code === 'invalid_argument' ? 'Cloud save failed: the save is too large for one cloud slot. Use Export instead.' : 'Cloud save failed. Your game is still saved on this device.';
      notify(msg, 'error');
      return false;
    } finally {
      busy.current = false;
      const next = pending.current;
      pending.current = null;
      if (next && next !== lastSaved.current) saveNow(next, { quiet: true });
    }
  }, [cloud.refs, cloud.meta, notify]);

  useEffect(() => {
    if (!state || !cloud.refs || state === lastSaved.current) return undefined;
    if (!trusted.current && !cloudCompatible(cloud.meta, state)) return undefined; // conflict: wait for the player
    const t = setTimeout(() => saveNow(state, { quiet: true }), 5000);
    return () => clearTimeout(t);
  }, [state, cloud.refs, cloud.meta, saveNow]);

  const loadFrom = useCallback(async (which) => {
    if (!cloud.refs) return null;
    try {
      const s = await CloudSave.load(which === 'backup' ? cloud.refs.backup : cloud.refs.main);
      if (s && which !== 'backup') { trusted.current = true; lastSaved.current = s; }
      return s;
    } catch (e) {
      notify('Could not read the cloud save.', 'error');
      return null;
    }
  }, [cloud.refs, notify]);
  const loadNow = useCallback(() => loadFrom('main'), [loadFrom]);
  const loadBackup = useCallback(() => loadFrom('backup'), [loadFrom]);

  const conflict = cloud.status === 'ready' && state && cloud.meta && !trusted.current && !cloudCompatible(cloud.meta, state) && !dismissed ? cloud.meta : null;
  const blocked = cloud.status === 'ready' && state && cloud.meta && !trusted.current && !cloudCompatible(cloud.meta, state);
  return {
    available: cloud.status === 'ready', checking: cloud.status === 'checking', meta: cloud.meta, backupMeta: cloud.backupMeta,
    conflict, blocked, dismiss: () => setDismissed(true), saveNow, loadNow, loadBackup,
  };
}

/** Present only in the desktop app: real save files in Documents\FM-Lite (see electron/preload.cjs). */
export const desktopApi = () => (typeof window !== 'undefined' && window.fmDesktop) || null;
export const savedAtOf = (text) => { const m = /"savedAt":"([^"]+)"/.exec(text ? text.slice(0, 200) : ''); return m ? m[1] : ''; };

export const Persistence = {
  serialize(state) {
    return JSON.stringify({ app: 'fm-lite', version: CONFIG.STATE_VERSION, savedAt: new Date().toISOString(), state });
  },
  deserialize(text) {
    const parsed = JSON.parse(text);
    if (!parsed || parsed.app !== 'fm-lite' || !parsed.state || !parsed.state.clubs) throw new Error('This file is not an FM-Lite save.');
    // 2.52: a version that isn't a whole number (e.g. a hand-edited "2.52") must not loop forever in migrateState.
    const from = Math.max(1, Math.min(CONFIG.STATE_VERSION, parseInt(parsed.version, 10) || 1));
    return migrateState(parsed.state, from);
  },
  save(key, state) {
    const text = Persistence.serialize(state);
    const api = desktopApi();
    // Desktop: the SQLite save database has no size limit, so skip the browser copy (capped at ~5-10 MB).
    if (api) { api.writeSave(key, text); return true; }
    try { window.localStorage.setItem(key, text); return true; } catch (e) { return false; }
  },
  load(key) {
    let text = null;
    try { text = window.localStorage.getItem(key); } catch (e) { text = null; }
    const api = desktopApi();
    if (api) {
      // Use whichever copy is newer: the save file on disk or the app's own storage.
      const fileText = api.readSaveSync(key);
      if (fileText && (!text || savedAtOf(fileText) > savedAtOf(text))) text = fileText;
    }
    try { return text ? Persistence.deserialize(text) : null; } catch (e) { return null; }
  },
  has(key) {
    let local = false;
    try { local = !!window.localStorage.getItem(key); } catch (e) { local = false; }
    const api = desktopApi();
    return local || (api ? api.hasSaveSync(key) : false);
  },
  /** Resolves 'saved', 'declined' or 'failed'. Uses the host's download prompt when the game runs as a Claude page. */
  async exportFile(state) {
    return Persistence.download(`fm-lite-season${state.calendar.season}-day${state.calendar.day}.json`, Persistence.serialize(state));
  },
  /** Resolves 'saved', 'declined' or 'failed'. */
  /** Saves a binary file (e.g. .xlsx). Resolves 'saved', 'declined' or 'failed'. */
  async downloadBlob(filename, blob) {
    const api = desktopApi();
    if (api && api.saveBinaryDialog) {
      const bytes = new Uint8Array(await blob.arrayBuffer());
      let bin = ''; for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
      return api.saveBinaryDialog(filename, btoa(bin));
    }
    const host = hostCapability('downloads');
    if (host) {
      const downloads = await host;
      if (downloads) {
        try { await downloads.save({ filename, data: blob }); return 'saved'; } catch (e) { return e && e.code === 'declined' ? 'declined' : 'failed'; }
      }
    }
    try {
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url; a.download = filename;
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      return 'saved';
    } catch (e) { return 'failed'; }
  },
  async download(filename, text) {
    const api = desktopApi();
    if (api) return api.saveFileDialog(filename, text);
    const host = hostCapability('downloads');
    if (host) {
      const downloads = await host;
      if (downloads) {
        try {
          await downloads.save({ filename, data: new Blob([text], { type: 'application/json' }) });
          return 'saved';
        } catch (e) {
          return e && e.code === 'declined' ? 'declined' : 'failed';
        }
      }
    }
    try {
      const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      return 'saved';
    } catch (e) {
      return 'failed';
    }
  },
  readFile(file) {
    return file.text().then((t) => Persistence.deserialize(t));
  },
};
