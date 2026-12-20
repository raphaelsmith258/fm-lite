// Checks that continuing several days at once (ADVANCE_UNTIL_MATCH, one copy of the world) gives exactly the same
// game as pressing Continue one day at a time, and that the background worker's no-copy mode does too.
//   node tools/test_batch.js
const crypto = require('crypto');
const { G, R } = require('./run_season');
const { seedRandom } = require('./test_real_engine');
G.CONFIG.MATCH_DETAIL = 'auto';
const hash = (s) => crypto.createHash('sha256').update(JSON.stringify({ ...s, meta: { ...s.meta, createdAt: null } })).digest('hex').slice(0, 16);
function play(batch, inPlace = false) {
  G.setProduceInPlace(inPlace);
  let clock = 1.7e12; const realNow = Date.now; Date.now = () => (clock += 1000);
  seedRandom(77);
  let s = G.createNewGame(3, null, { world: process.env.WORLD || 'classic' });
  const t = Date.now();
  for (let step = 0; step < 400 && !G.isSeasonOver(s); step++) {
    if (G.getTodayUserFixture(s)) { s = R(s, 'QUICK_SIM_MATCH'); if (s.press && s.press.pending) s = R(s, 'CLOSE_PRESS', { skipped: true }); }
    if (s.manager && s.manager.sacked) break;
    if (batch) s = R(s, 'ADVANCE_UNTIL_MATCH');
    else { const before = s.calendar.day; for (let i = 0; i < 21; i++) { s = R(s, 'ADVANCE_DAY'); if (s.calendar.day === before + i) break; } }
  }
  Date.now = realNow;
  G.setProduceInPlace(false);
  return { h: hash(s), day: s.calendar.day };
}
let t = Date.now(); const a = play(false); const ta = Date.now() - t;
t = Date.now(); const b = play(true); const tb = Date.now() - t;
t = Date.now(); const c = play(false, true); const tc = Date.now() - t;
console.log(`day by day:        ${a.h} (day ${a.day}, ${ta} ms)\nbatched:           ${b.h} (day ${b.day}, ${tb} ms)\nworker, no copies: ${c.h} (day ${c.day}, ${tc} ms)`);
const ok = a.h === b.h && a.h === c.h;
console.log(ok ? 'PASS identical' : 'FAIL different');
process.exit(ok ? 0 : 1);
