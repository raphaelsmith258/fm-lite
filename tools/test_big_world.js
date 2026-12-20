// Plays the Big world (every league) headless: speed, size and promotion/relegation in every nation.
//   node tools/test_big_world.js [seasons]
const { G, R, playSeason } = require('./run_season');
const { seedRandom } = require('./test_real_engine');
const DIVS = Object.fromEntries(require('./core.cjs').GameCore.DIVISIONS.map((x) => [x.id, x]));
const seasons = +(process.argv[2] || 3);
if (process.env.DETAIL) G.CONFIG.MATCH_DETAIL = process.env.DETAIL;
seedRandom(31);
G.setProduceInPlace(true); // like the background worker: no copy per day (results are identical)
const mean = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0);
const snap = (s) => { const out = {}; Object.values(s.clubs).forEach((c) => { const tier = DIVS[c.division].tier; const xi = c.playerIds.map((id) => s.players[id]).filter(Boolean).map((p) => p.ovr).sort((a, b) => b - a).slice(0, 11); (out[tier] = out[tier] || { xi: [], budget: [], squad: [], debt: 0 }); out[tier].xi.push(mean(xi)); out[tier].budget.push(c.budget); out[tier].squad.push(c.playerIds.length); if (c.budget < 0) out[tier].debt++; }); return Object.fromEntries(Object.entries(out).map(([t, v]) => [t, { xi: mean(v.xi).toFixed(1), budget: (mean(v.budget) / 1e6).toFixed(1) + 'M', squad: mean(v.squad).toFixed(1), debt: v.debt }])); };
let t = Date.now();
let s = G.createNewGame(0, null, { world: 'big' });
console.log(`new Big world: ${Object.keys(s.clubs).length} clubs, ${Object.keys(s.players).length} players, ${(JSON.stringify(s).length / 1e6).toFixed(1)} MB, ${Date.now() - t} ms`);
let fails = 0;
const start = snap(s);
for (let k = 0; k < seasons; k++) {
  const before = Object.fromEntries(Object.values(s.clubs).map((c) => [c.id, c.division]));
  t = Date.now();
  const out = playSeason(s);
  s = out.s;
  const ms = Date.now() - t;
  if (out.stuck) { console.log('STUCK on day', out.day); fails++; }
  const sizes = {};
  t = Date.now();
  s = R(s, 'START_NEW_SEASON');
  const rollMs = Date.now() - t;
  const moved = Object.values(s.clubs).filter((c) => before[c.id] !== undefined && before[c.id] !== c.division);
  Object.values(s.clubs).forEach((c) => { sizes[c.division] = (sizes[c.division] || 0) + 1; });
  const bad = Object.entries(sizes).filter(([, n]) => n !== 10);
  if (bad.length) { console.log('FAIL league sizes', bad); fails++; }
  const byPair = {};
  moved.forEach((c) => { const k = `${G.CONFIG && before[c.id]}→${c.division}`; byPair[k] = (byPair[k] || 0) + 1; });
  const fixtures = G.allFixtures(s).length;
  console.log(`season ${k + 1}: ${(ms / 1000).toFixed(1)} s (+${rollMs} ms new season), ${moved.length} clubs moved [${Object.entries(byPair).map(([p, n]) => `${p}:${n}`).join(' ')}], ` +
    `${Object.keys(s.players).length} players, ${(JSON.stringify(s).length / 1e6).toFixed(1)} MB, next season ${fixtures} fixtures`);
}
console.log('by tier (avg XI OVR, budget, squad, clubs in debt):');
const end = snap(s);
Object.keys(start).forEach((t) => console.log(`  tier ${t}: XI ${start[t].xi} → ${end[t].xi}, budget ${start[t].budget} → ${end[t].budget}, squad ${start[t].squad} → ${end[t].squad}, in debt ${end[t].debt}`));
const ages = Object.values(s.players).filter((p) => p.clubId).map((p) => p.age); console.log(`  players at clubs: ${ages.length}, average age ${mean(ages).toFixed(1)}`);
process.exit(fails ? 1 : 0);
