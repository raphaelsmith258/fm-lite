// Balance check (2.5): how goals and shots are shared inside teams, and how players develop with age.
//   node tools/test_balance.js [seasons=2]
// Real-football targets are printed next to each number.
const { G, R, playSeason } = require('./run_season');
const { seedRandom } = require('./test_real_engine');
if (process.env.SHOTW) Object.assign(G.ROLE_SHOT_WEIGHT, JSON.parse(process.env.SHOTW)); // e.g. SHOTW='{"FWD":3.5}'
G.setProduceInPlace(true);
if (process.env.OVERRIDE) Object.assign(G.CONFIG, JSON.parse(process.env.OVERRIDE));
G.CONFIG.MATCH_DETAIL = process.env.DETAIL || 'full';
const seasons = +(process.argv[2] || 2);
const mean = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0);
const pctile = (a, q) => { const s = a.slice().sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(q * s.length))]; };
seedRandom(+(process.env.SEED || 55));
let s = G.createNewGame(3);
const rows = { topShare: [], topShotShare: [], topGoals: [], topG90: [], topSh90: [], fwdShare: [], form: {} };
const startAge = {}; Object.values(s.players).forEach((p) => { (startAge[Math.min(36, p.age)] = startAge[Math.min(36, p.age)] || []).push(p.ovr); });
for (let k = 0; k < seasons; k++) {
  s = playSeason(s).s;
  Object.values(s.clubs).forEach((c) => {
    const squad = c.playerIds.map((id) => s.players[id]).filter(Boolean);
    const goals = squad.reduce((t, p) => t + (p.stats.goals || 0), 0);
    const shots = squad.reduce((t, p) => t + (p.stats.sh || 0), 0);
    if (!goals || !shots) return;
    const top = squad.slice().sort((a, b) => b.stats.goals - a.stats.goals)[0];
    const topSh = squad.slice().sort((a, b) => b.stats.sh - a.stats.sh)[0];
    rows.topShare.push(top.stats.goals / goals);
    rows.topShotShare.push(topSh.stats.sh / shots);
    rows.fwdShare.push(squad.filter((p) => p.position === 'FWD').reduce((t, p) => t + p.stats.goals, 0) / goals);
    const f = c.tactics.formation; (rows.form[f] = rows.form[f] || []).push(topSh.stats.sh / shots);
  });
  G.CONFIG && [1, 2, 3, 4].forEach((div) => {
    const sc = G.getTopScorers(s, 1, div)[0];
    if (sc) { rows.topGoals.push(sc.stats.goals); rows.topG90.push(sc.stats.goals / Math.max(1, sc.stats.min) * 90); rows.topSh90.push(sc.stats.sh / Math.max(1, sc.stats.min) * 90); }
  });
  if (k < seasons - 1) s = R(s, 'START_NEW_SEASON');
}
const games = G.allFixtures(s).filter((f) => f.competition !== 'cup' && (f.homeId === Object.keys(s.clubs)[0] || f.awayId === Object.keys(s.clubs)[0])).length;
console.log(`## Inside teams (${seasons} season${seasons > 1 ? 's' : ''}, ${games}-game leagues, ${G.CONFIG.MATCH_DETAIL} detail)`);
console.log(`| Metric | FM-Lite | Real |\n|---|---|---|`);
console.log(`| Top scorer's share of team league goals | ${(100 * mean(rows.topShare)).toFixed(0)}% (max ${(100 * Math.max(...rows.topShare)).toFixed(0)}%) | 25–30% (rarely 40%) |`);
console.log(`| Top shooter's share of team shots | ${(100 * mean(rows.topShotShare)).toFixed(0)}% (max ${(100 * Math.max(...rows.topShotShare)).toFixed(0)}%) | 20–25% (rarely 35%) |`);
console.log(`| Forwards' share of goals | ${(100 * mean(rows.fwdShare)).toFixed(0)}% | 50–60% |`);
console.log(`| League top scorer: goals per game | ${(mean(rows.topGoals) / games).toFixed(2)} (${mean(rows.topGoals).toFixed(1)} in ${games}) | 0.65–0.85 |`);
console.log(`| League top scorer: shots per 90 | ${mean(rows.topSh90).toFixed(1)} | 3.5–4.5 |`);
console.log(`Top shooter's share by formation: ${Object.entries(rows.form).map(([f, a]) => `${f} ${(100 * mean(a)).toFixed(0)}% (${a.length})`).join(', ')}`);
const endAge = {}; Object.values(s.players).filter((p) => p.clubId).forEach((p) => { (endAge[Math.min(36, p.age)] = endAge[Math.min(36, p.age)] || []).push(p.ovr); });
console.log(`\n## OVR by age: start → after ${seasons} season${seasons > 1 ? 's' : ''}`);
console.log(Object.keys(startAge).filter((a) => a >= 17 && a <= 35).map((a) => `${a}: ${mean(startAge[a]).toFixed(0)}→${mean(endAge[a] || []).toFixed(0)}`).join('  '));
const all = Object.values(s.players).filter((p) => p.clubId).map((p) => p.ovr);
console.log(`All players at clubs: median ${pctile(all, 0.5)}, top 1% ${pctile(all, 0.99)}, best ${Math.max(...all)}`);
