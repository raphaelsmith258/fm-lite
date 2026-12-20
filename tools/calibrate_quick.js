// Plays many computer-vs-computer matches with the full engine and records what a quick result needs to copy:
// goals against team strength, shots, possession, fitness, injuries, substitutions and who scores.
//   node tools/calibrate_quick.js 4000 > tools/quick_calibration.json
const { G } = require('./run_season');
const { seedRandom } = require('./test_real_engine');
const N = +(process.argv[2] || 3000);
seedRandom(99);
let s = G.createNewGame(7);
s = { ...s, userClubId: '__none__' }; // nobody is the user, so every side is picked by the AI
const ids = Object.keys(s.clubs);
const rows = [];
for (let i = 0; i < N; i++) {
  const h = ids[Math.floor(Math.random() * ids.length)];
  let a = h; while (a === h) a = ids[Math.floor(Math.random() * ids.length)];
  const fx = { id: 'cal' + i, homeId: h, awayId: a, competition: 'league', round: 1, day: 1 };
  const m0 = G.createMatch(s, fx);
  const st = { home: G.teamStrength(m0, 'home'), away: G.teamStrength(m0, 'away') };
  const start = { ...m0.fitness };
  const m = process.env.QUICK ? G.simulateQuickMatch(s, fx) : G.simulateToEnd(m0);
  const side = (k) => ({
    att: st[k].attack, def: st[k].defense, mid: st[k].mid,
    goals: m.score[k], shots: m.stats.shots[k], onT: m.stats.onTarget[k], corners: m.stats.corners[k],
    poss: m.possMinutes[k] / Math.max(1, m.possMinutes.home + m.possMinutes.away),
    xg: m.events.filter((e) => e.shot && e.side === k && ['goal', 'save', 'miss'].includes(e.type)).reduce((t, e) => t + e.shot.xg, 0),
    subs: m.appeared[k].length - 11, yellows: m.stats.yellows[k], reds: m.stats.reds[k],
    inj: m.injuries.filter((x) => x.side === k).length,
    fitDrop: m.appeared[k].map((pid) => [start[pid] - m.fitness[pid], G.minutesPlayed(m, pid)]),
    ratings: m.appeared[k].map((pid) => [m.ratings[pid], G.minutesPlayed(m, pid), m.playerInfo[pid].position]),
  });
  const slotRole = (k, pid) => { const lu = m0.lineups[k]; const i = lu.slots.indexOf(pid); return i >= 0 ? G.FORMATIONS[lu.formation][i].role : 'SUB'; };
  rows.push({
    home: side('home'), away: side('away'),
    goals: m.goals.map((g) => ({ side: g.side, minute: g.minute, role: slotRole(g.side, g.pid), pos: m.playerInfo[g.pid].position, fwd: m.playerInfo[g.pid].roles ? m.playerInfo[g.pid].roles.FWD : m.playerInfo[g.pid].ovr, assist: !!g.assistId, aRole: g.assistId ? slotRole(g.side, g.assistId) : null, sp: g.setPiece || null })),
    lineupFwd: { home: m0.lineups.home.slots.filter(Boolean).map((pid) => [slotRole('home', pid), m0.playerInfo[pid].roles ? m0.playerInfo[pid].roles.FWD : m0.playerInfo[pid].ovr]) },
    motmSide: m.motm ? (m.appeared.home.includes(m.motm) ? 'home' : 'away') : null,
  });
}
process.stdout.write(JSON.stringify(rows));
