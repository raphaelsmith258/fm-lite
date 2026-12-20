// Checks the desktop save database (electron/storage.cjs) with Electron's own Node:
//   npm run test:storage
// Imports an old JSON save, round-trips saves, checks the autosave backup, then writes and reads a 40,000-player save.
if (!process.versions.electron) {
  // Run again inside Electron's Node, which is what the desktop app uses (it has node:sqlite).
  const r = require('child_process').spawnSync(require('electron'), [__filename], { stdio: 'inherit', env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' } });
  process.exit(r.status == null ? 1 : r.status);
}
const fs = require('fs'); const os = require('os'); const path = require('path');
const { SaveStore } = require('../electron/storage.cjs');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fmlite-storage-'));
const fileFor = (k) => path.join(dir, k === 'fm-lite:autosave' ? 'autosave.json' : 'manual-save.json');
let fails = 0; const check = (name, ok) => { console.log((ok ? 'PASS ' : 'FAIL ') + name); if (!ok) fails++; };
const player = (i) => ({ id: 'p' + i, name: 'Player ' + i, age: 18 + (i % 17), attrs: { pace: i % 20, passing: (i * 7) % 20, finishing: (i * 3) % 20 }, value: 100000 + i });
const makeSave = (n, savedAt) => JSON.stringify({ app: 'fm-lite', version: 'test', savedAt, state: { players: Object.fromEntries(Array.from({ length: n }, (_, i) => ['p' + i, player(i)])) } });

const old = makeSave(800, '2026-01-01T00:00:00.000Z');
fs.writeFileSync(fileFor('fm-lite:autosave'), old);
let st = new SaveStore(path.join(dir, 'fm-lite-saves.db'), fileFor);
check('old JSON save is imported', st.has('fm-lite:autosave') && st.get('fm-lite:autosave') === old);
check('missing save reports missing', !st.has('fm-lite:manual') && st.get('fm-lite:manual') === null);
const next = makeSave(800, '2026-01-02T00:00:00.000Z');
st.set('fm-lite:autosave', next);
check('save updates', st.get('fm-lite:autosave') === next);
check('autosave backup keeps the previous save', st.get('fm-lite:autosave-backup') === old);
const big = makeSave(40000, '2026-01-03T00:00:00.000Z');
let t = Date.now(); st.set('fm-lite:manual', big); const w = Date.now() - t;
st.close(); st = new SaveStore(path.join(dir, 'fm-lite-saves.db'), fileFor);
t = Date.now(); const back = st.get('fm-lite:manual'); const r = Date.now() - t;
check(`40,000-player save survives reopening (${(big.length / 1e6).toFixed(1)} MB, write ${w} ms, read ${r} ms)`, back === big);
const row = st.list().find((x) => x.key === 'fm-lite:manual');
console.log(`compressed to ${(row.stored / 1e6).toFixed(1)} MB in the database`);
st.close();
fs.rmSync(dir, { recursive: true, force: true });
process.exit(fails ? 1 : 0);
