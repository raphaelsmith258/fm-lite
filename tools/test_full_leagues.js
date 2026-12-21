// 2.6: plays a world with full-size leagues (from a database file) headless and checks the calendar and the rules.
//   node tools/test_full_leagues.js <database.xlsx|json> [seasons]
// Checks every season: each club plays every other club home and away, nobody plays twice on one day, league
// rounds avoid cup dates and international breaks, every league ends on the same day, promotion/relegation moves
// the right number of clubs and league sizes stay the same. Prints speed, size and balance numbers by tier.
const fs = require('fs');
const path = require('path');
const { G, R, playSeason } = require('./run_season');
const { seedRandom } = require('./test_real_engine');

const file = process.argv[2];
const seasons = +(process.argv[3] || 3);
if (!file) { console.log('usage: node tools/test_full_leagues.js <database.xlsx|json> [seasons]'); process.exit(2); }
if (process.env.DETAIL) G.CONFIG.MATCH_DETAIL = process.env.DETAIL;
seedRandom(+(process.env.SEED || 47));
G.setProduceInPlace(true);

const DIVS = Object.fromEntries(G.DIVISIONS.map((x) => [x.id, x]));
const mean = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0);
const promotionPlaces = (top, low) => { const small = Math.min(top, low); return Math.max(1, Math.min(small >= 16 ? 3 : 2, Math.floor(small / 4))); };
let fails = 0;
const fail = (msg) => { fails += 1; console.log('  FAIL', msg); };

function checkFixtures(s, label) {
  const cal = s.world && s.world.calendar;
  const league = s.fixtures;
  const byDiv = {};
  league.forEach((f) => { (byDiv[f.division] = byDiv[f.division] || []).push(f); });
  const lastDays = new Set();
  Object.entries(byDiv).forEach(([div, fx]) => {
    const ids = Object.values(s.clubs).filter((c) => String(c.division) === div).map((c) => c.id);
    const n = ids.length;
    const rounds = n % 2 ? 2 * n : 2 * (n - 1);
    const cycles = cal ? Math.max(1, Math.min(2, Math.floor(cal.rounds / rounds))) : 1;
    const pairs = {};
    fx.forEach((f) => { const k = `${f.homeId}>${f.awayId}`; pairs[k] = (pairs[k] || 0) + 1; });
    const even = Object.keys(pairs).length === n * (n - 1) && Object.values(pairs).every((v) => v === cycles);
    if (fx.length !== cycles * n * (n - 1) || !even) fail(`${label} league ${div}: ${fx.length} fixtures for ${n} clubs (want ${cycles * n * (n - 1)}, each pairing ${cycles}x home and away)`);
    lastDays.add(Math.max(...fx.map((f) => f.day)));
    if (cal && fx.some((f) => cal.cupDays.includes(f.day))) fail(`${label} league ${div} plays on a cup date`);
  });
  if (lastDays.size > 1) fail(`${label}: leagues end on different days ${[...lastDays].join(',')}`);
  const seen = new Set();
  G.allFixtures(s).forEach((f) => [f.homeId, f.awayId].forEach((id) => {
    const k = `${id}@${f.day}`;
    if (seen.has(k)) fail(`${label}: ${s.clubs[id] ? s.clubs[id].name : id} plays twice on day ${f.day}`);
    seen.add(k);
  }));
  return { last: Math.max(...lastDays), cal };
}

(async () => {
  let t = Date.now();
  const buf = fs.readFileSync(file);
  const db = await G.readDatabaseFile(new File([buf], path.basename(file)));
  const user = +(process.env.CLUB || 20);
  let s = G.gameReducer(null, { type: 'NEW_GAME', payload: { clubIndex: user, db, world: 'big' } });
  const sizes0 = {};
  Object.values(s.clubs).forEach((c) => { sizes0[c.division] = (sizes0[c.division] || 0) + 1; });
  console.log(`new world: ${Object.keys(s.clubs).length} clubs, ${Object.keys(s.players).length} players, ${(JSON.stringify(s).length / 1e6).toFixed(1)} MB, ${Date.now() - t} ms. You: ${s.clubs[s.userClubId].name}`);
  console.log(`league sizes: ${Object.entries(sizes0).map(([d, n]) => `${DIVS[d].short} ${n}`).join(', ')}`);
  const snap = (st) => {
    const out = {};
    Object.values(st.clubs).forEach((c) => {
      const tier = DIVS[c.division].tier;
      const xi = c.playerIds.map((id) => st.players[id]).filter(Boolean).map((p) => p.ovr).sort((a, b) => b - a).slice(0, 11);
      const o = (out[tier] = out[tier] || { xi: [], budget: [], squad: [], debt: 0 });
      o.xi.push(mean(xi)); o.budget.push(c.budget); o.squad.push(c.playerIds.length); if (c.budget < 0) o.debt += 1;
    });
    return out;
  };
  const start = snap(s);
  const startState = JSON.parse(JSON.stringify(s));
  for (let k = 0; k < seasons; k += 1) {
    const label = `S${s.calendar.season}`;
    const { last, cal } = checkFixtures(s, label);
    if (cal) console.log(`${label} calendar: last league day ${cal.last}, cup days ${cal.cupDays.join(',')}, windows ${cal.windows.map((w) => w.join('–')).join(' & ')}`);
    const before = Object.fromEntries(Object.values(s.clubs).map((c) => [c.id, c.division]));
    t = Date.now();
    const out = playSeason(s, 400);
    s = out.s;
    const ms = Date.now() - t;
    if (out.stuck) fail(`${label} stuck on day ${out.day}`);
    if (s.intl && s.intl.breaks) {
      const busy = new Set(G.allFixtures(s).map((f) => f.day));
      s.intl.breaks.forEach((b) => { if (busy.has(b)) fail(`${label}: international break on match day ${b}`); });
    }
    const unplayed = s.fixtures.filter((f) => !f.result).length;
    if (unplayed) fail(`${label}: ${unplayed} league fixtures unplayed`);
    const tables = Object.fromEntries(Object.keys(sizes0).map((d) => [d, G.computeTable(s, +d)]));
    const goals = s.fixtures.reduce((tot, f) => tot + (f.result ? f.result.home + f.result.away : 0), 0) / Math.max(1, s.fixtures.length);
    const userDiv = s.clubs[s.userClubId].division;
    const top = G.getTopScorers(s, 1, userDiv)[0];
    const scorer = top ? { name: top.name, goals: top.stats.goals } : null; // stats reset at the new season
    t = Date.now();
    s = R(s, 'START_NEW_SEASON');
    const rollMs = Date.now() - t;
    const sizes = {};
    Object.values(s.clubs).forEach((c) => { sizes[c.division] = (sizes[c.division] || 0) + 1; });
    Object.keys(sizes0).forEach((d) => { if (sizes[d] !== sizes0[d]) fail(`${label}: ${DIVS[d].short} has ${sizes[d]} clubs, was ${sizes0[d]}`); });
    const moves = [];
    G.DIVISIONS.forEach((top) => {
      const low = G.DIVISIONS.find((x) => x.nation === top.nation && x.tier === top.tier + 1);
      if (!low || !sizes0[top.id] || !sizes0[low.id]) return;
      const want = promotionPlaces(sizes0[top.id], sizes0[low.id]);
      const down = Object.values(s.clubs).filter((c) => before[c.id] === top.id && c.division === low.id).length;
      const up = Object.values(s.clubs).filter((c) => before[c.id] === low.id && c.division === top.id).length;
      if (down !== want || up !== want) fail(`${label}: ${top.short}/${low.short} moved ${down} down, ${up} up (want ${want})`);
      const t1 = tables[low.id].slice(0, want).map((r) => r.clubId);
      if (!t1.every((id) => s.clubs[id].division === top.id)) fail(`${label}: wrong clubs promoted from ${low.short}`);
      moves.push(`${top.short}/${low.short} ${want}`);
    });
    console.log(`${label}: ${(ms / 1000).toFixed(1)} s, last league day ${last}, new season ${rollMs} ms, ${goals.toFixed(2)} goals/game, ` +
      `top scorer in ${DIVS[userDiv].short}: ${scorer ? `${scorer.name} ${scorer.goals}` : '—'}, champions ${DIVS[userDiv].short}: ${tables[userDiv][0].name}, ` +
      `${Object.keys(s.players).length} players, ${(JSON.stringify(s).length / 1e6).toFixed(1)} MB. Up/down: ${moves.join(', ')}`);
  }
  const end = snap(s);
  console.log('by tier (avg XI OVR, budget €M, squad, clubs in debt):');
  Object.keys(start).forEach((tier) => {
    const a = start[tier]; const b = end[tier];
    console.log(`  tier ${tier}: XI ${mean(a.xi).toFixed(1)} → ${mean(b.xi).toFixed(1)}, budget ${(mean(a.budget) / 1e6).toFixed(1)} → ${(mean(b.budget) / 1e6).toFixed(1)}, squad ${mean(a.squad).toFixed(1)} → ${mean(b.squad).toFixed(1)}, in debt ${b.debt}`);
  });
  if (process.env.BY_LEAGUE) {
    console.log('by league (XI OVR, budget €M, clubs in debt):');
    Object.keys(sizes0).forEach((d) => {
      const at = (st) => Object.values(st.clubs).filter((c) => String(c.division) === d);
      const xi = (c, st) => mean(c.playerIds.map((id) => st.players[id]).filter(Boolean).map((p) => p.ovr).sort((x, y) => y - x).slice(0, 11));
      const a0 = at(startState); const a1 = at(s);
      console.log(`  ${DIVS[d].short.padEnd(6)} XI ${mean(a0.map((c) => xi(c, startState))).toFixed(1)} → ${mean(a1.map((c) => xi(c, s))).toFixed(1)}, budget ${(mean(a0.map((c) => c.budget)) / 1e6).toFixed(1)} → ${(mean(a1.map((c) => c.budget)) / 1e6).toFixed(1)}, debt ${a1.filter((c) => c.budget < 0).length}`);
    });
  }
  console.log(fails ? `${fails} FAILED` : 'ALL CHECKS PASSED');
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
