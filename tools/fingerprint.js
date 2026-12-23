// Plays seasons with a fixed random seed and prints a hash of the whole game state.
// Two builds that behave identically print identical fingerprints.
const crypto = require('crypto');
// uid() salts ids from crypto.getRandomValues once per session; pin it so the full-state hash is repeatable.
try { globalThis.crypto.getRandomValues = (a) => { a.fill(12345); return a; }; } catch (e) { /* older Node */ }
const { G, R, playSeason } = require('./run_season');
const { seedRandom } = require('./test_real_engine');
const seasons = +(process.argv[2] || 3);
const realNow = Date.now; let clock = 1.7e12; Date.now = () => (clock += 1000); // steady clock too
// The fingerprint proves the full engine is unchanged, so every league plays at full detail here.
G.CONFIG.MATCH_DETAIL = process.env.DETAIL || 'full';
seedRandom(4242);
let s = G.createNewGame(7);
const out = [];
// 2.20: a second hash of everything except the user's own finances (results, AI clubs, players), so changes to
// the user's money can be checked against the match engine and the AI separately.
const results = [];
/** Game state must be plain data with no object stored in two places (deepClone relies on it). */
function checkPlain(state, where) {
  const seen = new Set();
  (function walk(o, path) {
    if (o === null || typeof o !== 'object') return;
    const proto = Object.getPrototypeOf(o);
    if (proto !== Object.prototype && proto !== Array.prototype) throw new Error(`Non-plain value at ${path} (${where})`);
    if (seen.has(o)) throw new Error(`Same object stored twice, at ${path} (${where})`);
    seen.add(o);
    for (const k in o) walk(o[k], path + '.' + k);
  })(state, 'state');
}
for (let k = 0; k < seasons; k++) {
  s = playSeason(s, 400, (st, label) => checkPlain(st, label)).s;
  const t = G.computeTable(s, 1).map((r) => `${r.clubId}:${r.pts}`).join(',');
  out.push(`S${s.calendar.season} top=${t.slice(0, 60)}`);
  results.push({
    fx: G.allFixtures ? G.allFixtures(s).map((f) => [f.id, f.result ? [f.result.home, f.result.away] : null]) : s.fixtures.map((f) => [f.id, f.result ? [f.result.home, f.result.away] : null]),
    ai: Object.values(s.clubs).filter((c) => c.id !== s.userClubId).map((c) => [c.id, c.budget, c.playerIds.length]),
    pl: Object.values(s.players).map((p) => [p.id, p.clubId || null, p.ovr]),
  });
  s = R(s, 'START_NEW_SEASON');
}
const clean = { ...s, meta: { ...s.meta, createdAt: null } };
const h = crypto.createHash('sha256').update(JSON.stringify(clean)).digest('hex').slice(0, 16);
console.log(out.join('\n'));
console.log('players', Object.keys(s.players).length, 'inbox', s.inbox.length, 'state bytes', JSON.stringify(s).length);
console.log('FINGERPRINT', h);
console.log('RESULTS', crypto.createHash('sha256').update(JSON.stringify(results)).digest('hex').slice(0, 16));
if (process.env.DUMP) require('fs').writeFileSync(process.env.DUMP, JSON.stringify(s));
Date.now = realNow;
