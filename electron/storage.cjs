// FM-Lite save storage: one SQLite database (Documents\FM-Lite\Saves\fm-lite-saves.db) instead of loose JSON files.
// Saves are gzip-compressed, written in a transaction (a crash can't leave half a save), and have no size limit,
// which matters once the world grows to tens of thousands of players.
// Uses Node's built-in SQLite (node:sqlite, in Electron 38+), so nothing has to be compiled for Windows.
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

// node:sqlite prints an "experimental" warning on first use; it's expected, so keep the console clean.
const origEmit = process.emitWarning;
process.emitWarning = function (warning, ...rest) {
  const text = typeof warning === 'string' ? warning : (warning && warning.message) || '';
  if (/SQLite is an experimental feature/.test(text)) return;
  return origEmit.call(process, warning, ...rest);
};
const { DatabaseSync } = require('node:sqlite');

const BACKUP_KEY = 'fm-lite:autosave-backup';
const BACKUP_EVERY_MS = 10 * 60 * 1000;
const savedAtOf = (text) => { const m = /"savedAt":"([^"]+)"/.exec(text ? text.slice(0, 200) : ''); return m ? m[1] : ''; };

class SaveStore {
  /**
   * @param {string} dbFile  path of the SQLite file
   * @param {(key: string) => string} legacyFileFor  where 1.x kept each save as JSON (imported once, then left alone)
   */
  constructor(dbFile, legacyFileFor) {
    fs.mkdirSync(path.dirname(dbFile), { recursive: true });
    this.file = dbFile;
    this.legacyFileFor = legacyFileFor;
    this.db = new DatabaseSync(dbFile);
    this.db.exec(`
      PRAGMA journal_mode = WAL;
      PRAGMA synchronous = NORMAL;
      CREATE TABLE IF NOT EXISTS saves (
        key       TEXT PRIMARY KEY,
        data      BLOB NOT NULL,      -- gzip of the save's JSON text
        saved_at  TEXT NOT NULL,      -- from the save itself, used to pick the newest copy
        written   INTEGER NOT NULL,   -- when this row was written (ms)
        bytes     INTEGER NOT NULL    -- size of the uncompressed JSON
      );
      CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT);
    `);
    this.q = {
      get: this.db.prepare('SELECT data FROM saves WHERE key = ?'),
      has: this.db.prepare('SELECT 1 AS ok FROM saves WHERE key = ?'),
      info: this.db.prepare('SELECT written FROM saves WHERE key = ?'),
      put: this.db.prepare(`INSERT INTO saves (key, data, saved_at, written, bytes) VALUES (?, ?, ?, ?, ?)
        ON CONFLICT(key) DO UPDATE SET data = excluded.data, saved_at = excluded.saved_at, written = excluded.written, bytes = excluded.bytes`),
      copy: this.db.prepare(`INSERT INTO saves (key, data, saved_at, written, bytes) SELECT ?, data, saved_at, ?, bytes FROM saves WHERE key = ?
        ON CONFLICT(key) DO UPDATE SET data = excluded.data, saved_at = excluded.saved_at, written = excluded.written, bytes = excluded.bytes`),
      del: this.db.prepare('DELETE FROM saves WHERE key = ?'),
      list: this.db.prepare('SELECT key, saved_at AS savedAt, bytes, length(data) AS stored FROM saves ORDER BY key'),
    };
  }

  /** The save's JSON text, or null. Imports a 1.x JSON save file the first time a key is asked for. */
  get(key) {
    const row = this.q.get.get(key);
    if (row) return zlib.gunzipSync(Buffer.from(row.data)).toString('utf8');
    const legacy = this.importLegacy(key);
    return legacy;
  }

  has(key) {
    if (this.q.has.get(key)) return true;
    return this.importLegacy(key) !== null;
  }

  /** Stores a save. The autosave keeps a backup copy at most every 10 minutes, as before. */
  set(key, text) {
    const data = zlib.gzipSync(Buffer.from(text, 'utf8'), { level: 6 });
    const now = Date.now();
    this.db.exec('BEGIN');
    try {
      if (key === 'fm-lite:autosave' && this.q.has.get(key)) {
        const bak = this.q.info.get(BACKUP_KEY);
        if (!bak || now - bak.written > BACKUP_EVERY_MS) this.q.copy.run(BACKUP_KEY, now, key);
      }
      this.q.put.run(key, data, savedAtOf(text) || new Date(now).toISOString(), now, Buffer.byteLength(text));
      this.db.exec('COMMIT');
      return true;
    } catch (e) {
      try { this.db.exec('ROLLBACK'); } catch (e2) { /* already rolled back */ }
      return false;
    }
  }

  remove(key) { this.q.del.run(key); }

  list() { return this.q.list.all(); }

  /** 1.x kept saves as JSON files; bring one in (once) so nobody loses a career when upgrading. */
  importLegacy(key) {
    if (!this.legacyFileFor) return null;
    const file = this.legacyFileFor(key);
    let text;
    try { text = fs.readFileSync(file, 'utf8'); } catch (e) { return null; }
    if (!text || !text.includes('"fm-lite"')) return null;
    this.set(key, text);
    return text;
  }

  close() { try { this.db.close(); } catch (e) { /* already closed */ } }
}

module.exports = { SaveStore, savedAtOf };
