// Long-term health test of FM-Lite's REAL game: plays N seasons headless and tracks the world.
// Usage: node test_real_world.js [seasons] [worlds]
const fs = require('fs');
const { G, R, playSeason, counts } = require('./run_season');
const { seedRandom } = require('./test_real_engine');
if (process.env.DETAIL) G.CONFIG.MATCH_DETAIL = process.env.DETAIL; // full | quick | auto
if (process.env.OVERRIDE) Object.assign(G.CONFIG, JSON.parse(process.env.OVERRIDE)); // e.g. OVERRIDE='{"STEP_DOWN_TOLERANCE":100}' to try a setting

const mean = a => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0);
const squad = (s, c) => (c.playerIds || []).map(id => s.players[id]).filter(Boolean);
const xiOvr = (s, c) => mean(squad(s, c).sort((a, b) => b.ovr - a.ovr).slice(0, 11).map(p => p.ovr));

function snapshot(s) {
  const divs = {};
  for (const c of Object.values(s.clubs)) (divs[c.division] = divs[c.division] || []).push(c);
  const all = Object.values(s.players).filter(p => p.clubId);
  const byAge = {};
  for (const p of all) { const a = Math.min(36, p.age); (byAge[a] = byAge[a] || []).push(p.ovr); }
  return {
    xi: Object.fromEntries(Object.entries(divs).map(([d, cs]) => [d, mean(cs.map(c => xiOvr(s, c)))])),
    gapTop: Object.fromEntries(Object.entries(divs).map(([d, cs]) => { const v = cs.map(c => xiOvr(s, c)).sort((a, b) => b - a); return [d, v[0] - v[v.length - 1]]; })),
    age: mean(all.map(p => p.age)),
    squadSize: mean(Object.values(s.clubs).map(c => (c.playerIds || []).length)),
    broke: Object.values(s.clubs).filter(c => c.budget < 0).length,
    budgets: Object.fromEntries(Object.entries(divs).map(([d, cs]) => [d, mean(cs.map(c => c.budget))])),
    wonderkids: all.filter(p => p.age <= 19 && (p.potential || 0) >= 80).length,
    byAge: Object.fromEntries(Object.entries(byAge).map(([a, v]) => [a, mean(v)])),
    players: all.length,
  };
}

function runWorld(seed, seasons) {
  seedRandom(seed);
  let s = G.createNewGame(seed % 20);
  const log = { champs: {}, snaps: [snapshot(s)], promoted: [], survived: 0, promotedTotal: 0, sackings: 0, stuck: 0, seasonPts: [] };
  let lastPromoted = [];
  for (let k = 0; k < seasons; k++) {
    const out = playSeason(s);
    s = out.s;
    if (out.stuck) { log.stuck++; break; }
    const tables = {};
    for (const d of [1, 2, 3, 4]) tables[d] = G.computeTable(s, d);
    for (const d of [1, 3]) { const id = tables[d][0].clubId; (log.champs[d] = log.champs[d] || []).push(id); log.seasonPts.push([d, tables[d][0].pts, tables[d][tables[d].length - 1].pts]); }
    // did last season's promoted clubs stay up?
    for (const id of lastPromoted) { log.promotedTotal++; const top = [1, 3].find(d => tables[d].some(r => r.clubId === id)); if (top && tables[top].slice(-2).every(r => r.clubId !== id)) log.survived++; }
    lastPromoted = [...tables[2].slice(0, 2), ...tables[4].slice(0, 2)].map(r => r.clubId);
    s = R(s, 'START_NEW_SEASON');
    log.snaps.push(snapshot(s));
  }
  return log;
}

function streaks(ch) { let best = 1, cur = 1; for (let i = 1; i < ch.length; i++) { cur = ch[i] === ch[i - 1] ? cur + 1 : 1; best = Math.max(best, cur); } return best; }

if (require.main === module) {
  if (process.env.CFG) { const c = JSON.parse(fs.readFileSync(process.env.CFG)); for (const [k, v] of Object.entries(c)) { if (k === 'DEV') Object.assign(G.CONFIG.DEV, v); else G.CONFIG[k] = v; } }
  const seasons = +(process.argv[2] || 20), worlds = +(process.argv[3] || 3);
  const t0 = Date.now();
  const logs = [];
  for (let w = 0; w < worlds; w++) { logs.push(runWorld((+process.env.SEED_BASE || 100) + w, seasons)); console.error(`world ${w + 1} done ${((Date.now() - t0) / 1000).toFixed(0)}s`); }
  fs.writeFileSync(require('path').join(__dirname, 'real_world_logs.json'), JSON.stringify(logs));
  const per = (fn) => mean(logs.map(fn));
  console.log(`## FM-Lite 20-season world test (${worlds} worlds x ${seasons} seasons, ${((Date.now() - t0) / 1000).toFixed(0)}s)`);
  console.log('| Metric | FM-Lite | Healthy range |\n|---|---|---|');
  for (const d of [1, 3]) {
    const nm = d === 1 ? 'SA top flight' : 'England top flight';
    console.log(`| ${nm}: different champions | ${per(l => new Set(l.champs[d]).size).toFixed(1)} | 4-8 in 20 yrs |`);
    console.log(`| ${nm}: most titles by one club | ${per(l => { const c = {}; l.champs[d].forEach(x => c[x] = (c[x] || 0) + 1); return Math.max(...Object.values(c)); }).toFixed(1)} | 5-9 |`);
    console.log(`| ${nm}: longest title streak | ${per(l => streaks(l.champs[d])).toFixed(1)} | 2-4 |`);
  }
  console.log(`| Promoted clubs that stay up | ${(100 * per(l => l.survived / Math.max(1, l.promotedTotal))).toFixed(0)}% | 40-65% (only 2 of 10 go down here) |`);
  const first = l => l.snaps[0], last = l => l.snaps[l.snaps.length - 1];
  for (const d of ['1', '2', '3', '4']) console.log(`| Div ${d} avg XI OVR: start → end | ${per(l => first(l).xi[d]).toFixed(1)} → ${per(l => last(l).xi[d]).toFixed(1)} | stable (±3) |`);
  console.log(`| Div 1 gap best-worst XI: start → end | ${per(l => first(l).gapTop['1']).toFixed(1)} → ${per(l => last(l).gapTop['1']).toFixed(1)} | stable |`);
  console.log(`| Avg player age: start → end | ${per(l => first(l).age).toFixed(1)} → ${per(l => last(l).age).toFixed(1)} | 25-27 |`);
  console.log(`| Avg squad size: start → end | ${per(l => first(l).squadSize).toFixed(1)} → ${per(l => last(l).squadSize).toFixed(1)} | 22-28 |`);
  console.log(`| Clubs in debt at the end | ${per(l => last(l).broke).toFixed(1)} of 40 | 0-3 |`);
  for (const d of ['1', '2', '3', '4']) console.log(`| Div ${d} avg budget: start → end (€m) | ${(per(l => first(l).budgets[d]) / 1e6).toFixed(1)} → ${(per(l => last(l).budgets[d]) / 1e6).toFixed(1)} | no runaway growth |`);
  console.log(`| Wonderkids (≤19, POT 80+): start → end | ${per(l => first(l).wonderkids).toFixed(1)} → ${per(l => last(l).wonderkids).toFixed(1)} | stable |`);
  console.log(`| Players at clubs: start → end | ${per(l => first(l).players).toFixed(0)} → ${per(l => last(l).players).toFixed(0)} | stable |`);
  const ages = Object.keys(last(logs[0]).byAge).map(Number).sort((a, b) => a - b);
  const curve = ages.map(a => [a, per(l => last(l).byAge[a] || 0)]);
  const peak = curve.reduce((b, x) => (x[1] > b[1] ? x : b));
  console.log(`| Age with highest avg OVR (end) | ${peak[0]} | 26-29 |`);
  console.log('\nAvg OVR by age at the end:', curve.filter(([a]) => a >= 17 && a <= 35).map(([a, v]) => `${a}:${v.toFixed(0)}`).join(' '));
  console.log(`Autopilot manager: ${counts().sackings} sackings across all worlds, ${counts().noOffers} with no job offers; stuck runs: ${logs.reduce((t, l) => t + l.stuck, 0)}`);
}
module.exports = { runWorld, snapshot };
