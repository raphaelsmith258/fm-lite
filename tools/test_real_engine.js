// Tests FM-Lite's REAL match engine (via GameCore): realism benchmarks + tactic exploit hunt.
// Usage: node test_real_engine.js [realism|tactics|all] [N]
const { GameCore: G } = require('./core.cjs');
if (process.env.SHOTW) Object.assign(G.ROLE_SHOT_WEIGHT, JSON.parse(process.env.SHOTW)); // e.g. SHOTW='{"FWD":3.5}'

function seedRandom(seed) {
  let a = seed >>> 0;
  Math.random = function () {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const TARGETS = {
  goals: 2.75, homeWin: 0.45, draw: 0.26, shots: 25, onTargetShare: 0.34, conv: 0.11,
  yellows: 3.8, reds: 0.12, pens: 0.28, injuries: 0.25, corners: 10, lateShare: 0.22, nilNil: 0.075, xgPerShot: 0.11,
};

const xiStrength = (s, clubId) => {
  const ps = (s.clubs[clubId].playerIds || []).map(id => s.players[id]).filter(Boolean).sort((a, b) => b.ovr - a.ovr).slice(0, 11);
  return ps.reduce((t, p) => t + p.ovr, 0) / Math.max(1, ps.length);
};

function fixture(s, homeId, awayId) {
  return { id: `t_${Math.random().toString(36).slice(2)}`, season: 1, round: 1, day: s.calendar.day, homeId, awayId, result: null, division: s.clubs[homeId].division };
}

function pairs(s) {
  const byDiv = {};
  for (const c of Object.values(s.clubs)) if (c.id !== s.userClubId) (byDiv[c.division] = byDiv[c.division] || []).push(c.id);
  return Object.values(byDiv);
}

function realism(N, seed = 1) {
  seedRandom(seed);
  const acc = { n: 0, goals: 0, hw: 0, dr: 0, shots: 0, ot: 0, y: 0, r: 0, pens: 0, inj: 0, corners: 0, late: 0, nil: 0, xg: 0, xgShots: 0 };
  const scores = {}; const gapBuckets = {};
  let s = G.createNewGame(0);
  for (let i = 0; i < N; i++) {
    if (i % 500 === 0) s = G.createNewGame(i % 20);
    const groups = pairs(s);
    const g = groups[i % groups.length];
    const h = g[Math.floor(Math.random() * g.length)];
    let a = g[Math.floor(Math.random() * g.length)];
    if (a === h) a = g[(g.indexOf(h) + 1) % g.length];
    const m = G.simulateFullMatch(s, fixture(s, h, a));
    const st = m.stats;
    const gh = m.score.home, ga = m.score.away;
    acc.n++; acc.goals += gh + ga;
    if (gh > ga) acc.hw++; else if (gh === ga) acc.dr++;
    if (gh + ga === 0) acc.nil++;
    acc.shots += st.shots.home + st.shots.away; acc.ot += st.onTarget.home + st.onTarget.away;
    acc.y += st.yellows.home + st.yellows.away; acc.r += st.reds.home + st.reds.away;
    acc.corners += st.corners.home + st.corners.away;
    for (const e of m.events) {
      if (e.shot) { acc.xg += e.shot.xg || 0; acc.xgShots++; if (e.shot.k === 'pen') acc.pens++; }
      if (e.type === 'injury') acc.inj++;
      if (e.type === 'goal' && e.minute > 75) acc.late++;
    }
    const k = `${gh}-${ga}`; scores[k] = (scores[k] || 0) + 1;
    // strength gap vs result (home perspective, neutralised by bucket)
    const gap = Math.round((xiStrength(s, h) - xiStrength(s, a)) / 4) * 4;
    const b = (gapBuckets[gap] = gapBuckets[gap] || { n: 0, w: 0 });
    b.n++; if (gh > ga) b.w++;
  }
  const n = acc.n;
  return {
    goals: acc.goals / n, homeWin: acc.hw / n, draw: acc.dr / n, shots: acc.shots / n, onTargetShare: acc.ot / acc.shots,
    conv: acc.goals / acc.shots, yellows: acc.y / n, reds: acc.r / n, pens: acc.pens / n, injuries: acc.inj / n,
    corners: acc.corners / n, lateShare: acc.late / acc.goals, nilNil: acc.nil / n, xgPerShot: acc.xg / Math.max(1, acc.xgShots),
    xgVsGoals: acc.xg / acc.goals,
    topScores: Object.entries(scores).sort((x, y) => y[1] - x[1]).slice(0, 8).map(([k, c]) => `${k} ${(100 * c / n).toFixed(1)}%`),
    gapBuckets: Object.entries(gapBuckets).map(([g, b]) => [+g, b.n, b.w / b.n]).sort((x, y) => x[0] - y[0]).filter(x => x[1] >= 40),
  };
}

const PRESETS = {
  'Default (Balanced, Medium)': { mentality: 'Balanced', pressing: 'Medium', instr: {} },
  'Gegenpress': { mentality: 'Attacking', pressing: 'High', instr: { onLoss: 'Counter-press', line: 'High', tempo: 'Higher' } },
  'All-out attack': { mentality: 'Attacking', pressing: 'High', instr: { onLoss: 'Counter-press', line: 'High', tempo: 'Higher', width: 'Wide', passing: 'Direct', transition: 'Counter' } },
  'Park the bus': { mentality: 'Defensive', pressing: 'Low', instr: { line: 'Deep', tempo: 'Slower', transition: 'Hold Shape', onLoss: 'Regroup' } },
  'Deep counter-attack': { mentality: 'Defensive', pressing: 'Low', instr: { line: 'Deep', passing: 'Direct', transition: 'Counter', onLoss: 'Regroup' } },
  'Tiki-taka': { mentality: 'Balanced', pressing: 'High', instr: { passing: 'Short', tempo: 'Slower', onLoss: 'Counter-press' } },
  'Long ball': { mentality: 'Balanced', pressing: 'Medium', instr: { passing: 'Direct', tempo: 'Higher', transition: 'Counter' } },
  'Wing play': { mentality: 'Balanced', pressing: 'Medium', instr: { width: 'Wide' } },
  'Attacking, no press': { mentality: 'Attacking', pressing: 'Low', instr: {} },
  'Defensive, high press': { mentality: 'Defensive', pressing: 'High', instr: { onLoss: 'Counter-press' } },
};

function tactics(N, seed = 2) {
  const out = {};
  for (const [name, preset] of Object.entries(PRESETS)) {
    seedRandom(seed); // same random stream for every preset: fairer comparison
    let pts = 0, gf = 0, ga = 0, n = 0;
    let s = G.createNewGame(0);
    for (let i = 0; i < N; i++) {
      if (i % 250 === 0) s = G.createNewGame((i / 250) % 20);
      const groups = pairs(s);
      const g = groups[i % groups.length];
      const me = g[Math.floor(Math.random() * g.length)];
      let opp = g[Math.floor(Math.random() * g.length)];
      if (opp === me) opp = g[(g.indexOf(me) + 1) % g.length];
      // make "me" the user club with the preset tactics and an auto-picked XI
      s.userClubId = me;
      const t = s.clubs[me].tactics;
      t.mentality = preset.mentality; t.pressing = preset.pressing;
      t.instr = { tempo: 'Normal', width: 'Normal', passing: 'Mixed', line: 'Normal', transition: 'Balanced', onLoss: 'Balanced', ...preset.instr };
      t.lineup = []; t.bench = []; t.fam = 95; t.roles = []; t.duties = []; t.pi = {};
      const home = i % 2 === 0;
      const m = G.simulateFullMatch(s, home ? fixture(s, me, opp) : fixture(s, opp, me));
      const f = home ? m.score.home : m.score.away, a = home ? m.score.away : m.score.home;
      gf += f; ga += a; n++;
      pts += f > a ? 3 : f === a ? 1 : 0;
    }
    out[name] = { ppg: pts / n, gf: gf / n, ga: ga / n };
  }
  return out;
}

if (require.main === module) {
  if (process.env.CFG) { const c = JSON.parse(require('fs').readFileSync(process.env.CFG)); for (const [k, v] of Object.entries(c)) { if (k === 'DEV') Object.assign(G.CONFIG.DEV, v); else G.CONFIG[k] = v; } }
  const mode = process.argv[2] || 'all';
  const N = +(process.argv[3] || 3000);
  if (mode === 'realism' || mode === 'all') {
    const t0 = Date.now();
    const r = realism(N);
    const pct = k => ['homeWin', 'draw', 'onTargetShare', 'conv', 'lateShare', 'nilNil'].includes(k);
    const f = (v, k) => pct(k) ? (v * 100).toFixed(1) + '%' : v.toFixed(2);
    console.log(`## FM-Lite engine realism (${N} matches, ${((Date.now() - t0) / 1000).toFixed(0)}s)`);
    console.log('| Metric | FM-Lite | Real (approx.) |\n|---|---|---|');
    for (const k of Object.keys(TARGETS)) console.log(`| ${k} | ${f(r[k], k)} | ${f(TARGETS[k], k)} |`);
    console.log(`| total xG / goals | ${r.xgVsGoals.toFixed(2)} | ~1.0 |`);
    console.log('Most common scores:', r.topScores.join(', '));
    console.log('Home win rate by XI strength gap (home minus away OVR):', r.gapBuckets.map(([g, n, w]) => `${g >= 0 ? '+' : ''}${g}: ${(w * 100).toFixed(0)}% (${n})`).join(' | '));
  }
  if (mode === 'tactics' || mode === 'all') {
    const t0 = Date.now();
    const res = tactics(Math.round(N / 2));
    const base = res['Default (Balanced, Medium)'].ppg;
    console.log(`\n## Tactic exploit hunt (${Math.round(N / 2)} matches per tactic vs the game's AI, ${((Date.now() - t0) / 1000).toFixed(0)}s)`);
    console.log('| Your tactic | Pts/game | vs default | Scored | Conceded |\n|---|---|---|---|---|');
    for (const [k, v] of Object.entries(res)) console.log(`| ${k} | ${v.ppg.toFixed(2)} | ${(v.ppg - base >= 0 ? '+' : '') + (v.ppg - base).toFixed(2)} | ${v.gf.toFixed(2)} | ${v.ga.toFixed(2)} |`);
  }
}
module.exports = { realism, tactics, seedRandom, PRESETS };
