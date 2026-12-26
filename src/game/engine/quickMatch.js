// FM-Lite · game/engine/quickMatch.js
// A fast result for matches nobody is watching (leagues set to "Quick" detail).
// Instead of playing 90 minutes, it works out each team's strength once (the same strength the full engine uses),
// then draws the score, shots, possession, scorers, substitutions, injuries, fitness and ratings from models fitted to
// thousands of full-engine matches (tools/calibrate_quick.js). The result has the same shape as a full match,
// so league tables, player stats, form, injuries and every module treat it exactly like a normal result.
// It's about 5x faster than the full engine.
import { CONFIG, divNation } from '../config.js';
import { SIDES, clamp, other, randInt, weightedPick } from '../utils.js';
import { activeSlots, addRating, bestBenchFor, createMatch, finishMatch, performSub, pushEvent, runShootout, teamStrength } from './match.js';

/** Fitted to 4,000 full-engine matches (see TESTING.md); refitted in 2.5 after the engine's shot sharing changed. */
export const QUICK = {
  GOALS: { base: 0.36, attVsDef: 2.95, mid: 0.338, home: 0.165 },
  DRAW_RHO: -0.12, // nudges 0-0 and 1-1 up, so the draw rate matches the full engine
  SHOTS: { base: 2.66, attVsDef: 1.285, mid: 0.435, home: 0.21 },
  ON_TARGET_MISS: 0.27, // chance a shot that isn't a goal is on target
  POSS: { home: 0.484, mid: -0.028, sd: 0.079 },
  CORNERS: 5.0,
  SUB_COUNTS: [0.39, 0.19, 0.16, 0.26], // chance of 0, 1, 2, 3 substitutions
  INJURY_RATE: 0.164, // per team per match
  YELLOWS: 1.92,
  REDS: 0.046,
  FITNESS_PER_90: 24.2,
  SCORER_ROLE: { FWD: 0.63, MID: 0.26, DEF: 0.115, GK: 0.003 },
  ASSIST_RATE: 0.74,
  ASSIST_ROLE: { MID: 0.6, FWD: 0.26, DEF: 0.13, GK: 0.01 },
  SET_PIECE: [['corner', 0.14], ['fk', 0.07], ['pen', 0.07]],
  RATING: { noise: 0.42, goal: 0.85, assist: 0.45, perGoalDiff: 0.08, gkConcede: -0.18, defConcede: -0.08, pos: { GK: 0.8, DEF: -0.28, MID: 0, FWD: 0 } },
  FITNESS_SD: 6,
};

const poissonDraw = (l) => { let k = 0; let p = Math.exp(-l); let c = p; const u = Math.random(); while (u > c && k < 15) { k += 1; p *= l / k; c += p; } return k; };
const normal = () => { let u = 0; let v = 0; while (!u) u = Math.random(); while (!v) v = Math.random(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); };

/** Expected goals for each side, from kick-off strengths (same formula the fit used). */
export function quickExpectedGoals(h, a, neutral = false) {
  const G = QUICK.GOALS;
  const lam = (x, y, home) => Math.exp(G.base + G.attVsDef * Math.log(x.attack / y.defense) + G.mid * Math.log(x.mid / y.mid) + (home ? G.home : 0));
  return { home: lam(h, a, !neutral), away: lam(a, h, false) };
}

/** Score drawn from two Poisson distributions with the Dixon–Coles low-score adjustment. */
function drawScore(lh, la) {
  const P = (l, k) => { let p = Math.exp(-l); for (let i = 1; i <= k; i += 1) p *= l / i; return p; };
  const r = QUICK.DRAW_RHO;
  const cells = [];
  let total = 0;
  for (let i = 0; i <= 9; i += 1) {
    for (let j = 0; j <= 9; j += 1) {
      let tau = 1;
      if (i === 0 && j === 0) tau = 1 - lh * la * r;
      else if (i === 0 && j === 1) tau = 1 + lh * r;
      else if (i === 1 && j === 0) tau = 1 + la * r;
      else if (i === 1 && j === 1) tau = 1 - r;
      const p = Math.max(0, P(lh, i) * P(la, j) * tau);
      cells.push([i, j, p]);
      total += p;
    }
  }
  let u = Math.random() * total;
  for (const c of cells) { u -= c[2]; if (u <= 0) return { home: c[0], away: c[1] }; }
  return { home: 0, away: 0 };
}

const roleWeighted = (cands, roleShare, extra = () => 1) => weightedPick(cands, (c) => (roleShare[c.role] || 0.01) * extra(c));
const fwdValue = (m, pid) => { const info = m.playerInfo[pid]; return info && info.roles ? info.roles.FWD : info ? info.ovr : 50; };

/** Plays a league fixture the quick way. Returns a finished match object, like simulateFullMatch. */
export function simulateQuickMatch(state, fixture) {
  const m = createMatch(state, fixture);
  m.quick = true;
  const st = { home: teamStrength(m, 'home'), away: teamStrength(m, 'away') };
  const xg = quickExpectedGoals(st.home, st.away, m.neutral);
  const score = drawScore(xg.home, xg.away);
  const midLog = Math.log(st.home.mid / st.away.mid);

  // Shots: at least as many as goals; xG shared out so each side's total is close to its expected goals.
  const S = QUICK.SHOTS;
  const shots = {};
  SIDES.forEach((side) => {
    const o = other(side);
    const lam = Math.exp(S.base + S.attVsDef * Math.log(st[side].attack / st[o].defense) + S.mid * Math.log(st[side].mid / st[o].mid) + (side === 'home' && !m.neutral ? S.home : 0));
    shots[side] = Math.max(score[side], poissonDraw(lam));
  });
  const homeShare = clamp(QUICK.POSS.home + QUICK.POSS.mid * midLog + normal() * QUICK.POSS.sd, 0.25, 0.75);
  m.possMinutes = { home: Math.round(90 * homeShare), away: 90 - Math.round(90 * homeShare) };
  SIDES.forEach((side) => {
    m.stats.corners[side] = poissonDraw(QUICK.CORNERS);
    m.stats.yellows[side] = poissonDraw(QUICK.YELLOWS);
    m.stats.reds[side] = poissonDraw(QUICK.REDS);
  });

  // Timeline: substitutions, injuries and shots, in minute order.
  const plan = [];
  SIDES.forEach((side) => {
    let u = Math.random();
    let subs = 0;
    while (subs < QUICK.SUB_COUNTS.length - 1 && u > QUICK.SUB_COUNTS[subs]) { u -= QUICK.SUB_COUNTS[subs]; subs += 1; }
    const inj = poissonDraw(QUICK.INJURY_RATE);
    subs = Math.max(0, subs - inj); // injuries use up substitutions
    for (let i = 0; i < Math.min(subs, CONFIG.MAX_SUBS); i += 1) plan.push({ minute: randInt(55, 85), kind: 'sub', side });
    for (let i = 0; i < inj; i += 1) plan.push({ minute: randInt(1, 89), kind: 'injury', side });
    const goalMins = new Set();
    const goalShots = [];
    while (goalShots.length < score[side]) { const mn = randInt(1, 90); goalShots.push(mn); goalMins.add(mn); }
    const xgLeft = Math.max(0.05 * shots[side], xg[side] - score[side] * 0.23);
    const missShots = shots[side] - score[side];
    goalShots.forEach((minute) => plan.push({ minute, kind: 'goal', side, xg: clamp(0.08 + Math.random() * 0.3, 0.03, 0.95) }));
    for (let i = 0; i < missShots; i += 1) plan.push({ minute: randInt(1, 90), kind: 'shot', side, xg: clamp((xgLeft / Math.max(1, missShots)) * (0.4 + Math.random() * 1.2), 0.01, 0.6) });
  });
  plan.sort((a, b) => a.minute - b.minute || (a.kind === 'goal' ? 1 : 0) - (b.kind === 'goal' ? 1 : 0));

  const startFit = { ...m.fitness };
  m.phase = 'second';
  plan.forEach((ev) => {
    m.minute = ev.minute;
    const side = ev.side;
    const on = activeSlots(m, side);
    if (!on.length) return;
    if (ev.kind === 'sub' || ev.kind === 'injury') {
      const outfield = on.filter((c) => c.role !== 'GK');
      const off = ev.kind === 'injury' ? weightedPick(on, (c) => (c.role === 'GK' ? 0.3 : 1)) : weightedPick(outfield.length ? outfield : on, (c) => (c.role === 'FWD' ? 1.4 : c.role === 'MID' ? 1.2 : 0.7));
      if (ev.kind === 'injury') {
        const days = Math.random() < 0.7 ? randInt(2, 8) : randInt(10, 35);
        m.injuries.push({ pid: off.pid, days, side });
        pushEvent(m, 'injury', side, `${m.playerInfo[off.pid].short} is injured.`, { playerId: off.pid });
      }
      const inPid = bestBenchFor(m, side, off.role);
      if (!inPid || !performSub(m, side, off.pid, inPid, ev.kind === 'injury' ? 'Forced change. ' : '')) {
        if (ev.kind === 'injury') { m.lineups[side].slots[off.i] = null; m.offMinute[off.pid] = m.minute; }
      }
      return;
    }
    const shooters = on.filter((c) => c.role !== 'GK' || Math.random() < 0.02);
    const shooter = roleWeighted(shooters.length ? shooters : on, QUICK.SCORER_ROLE, (c) => Math.pow(fwdValue(m, c.pid) / 60, 4 * CONFIG.SHOOTER_QUALITY_EXP));
    let roll = Math.random();
    const setPiece = ev.kind === 'goal' ? (QUICK.SET_PIECE.find(([, p]) => { roll -= p; return roll < 0; }) || [null])[0] : null;
    const shot = { xg: Math.round((setPiece === 'pen' ? 0.76 : ev.xg) * 100) / 100, d: setPiece === 'pen' ? 11 : randInt(6, 28), a: randInt(-40, 40), k: setPiece === 'pen' ? 'pen' : 'foot' };
    if (ev.kind === 'goal') {
      m.score[side] += 1;
      m.stats.shots[side] += 1;
      m.stats.onTarget[side] += 1;
      let assist = null;
      if (setPiece !== 'pen' && Math.random() < QUICK.ASSIST_RATE) {
        const mates = on.filter((c) => c.pid !== shooter.pid);
        if (mates.length) assist = roleWeighted(mates, QUICK.ASSIST_ROLE);
      }
      m.goals.push({ pid: shooter.pid, assistId: assist ? assist.pid : null, side, minute: m.minute, ...(setPiece ? { setPiece } : {}) });
      const e = pushEvent(m, 'goal', side, `GOAL! ${m.playerInfo[shooter.pid].short} scores. ${m.shorts.home} ${m.score.home}-${m.score.away} ${m.shorts.away}`, { playerId: shooter.pid, assistId: assist ? assist.pid : null, shot, penalty: setPiece === 'pen', ...(setPiece && setPiece !== 'pen' ? { setPiece } : {}) });
      addRating(m, e, shooter.pid, QUICK.RATING.goal);
      if (assist) addRating(m, e, assist.pid, QUICK.RATING.assist);
    } else {
      m.stats.shots[side] += 1;
      const onTarget = Math.random() < QUICK.ON_TARGET_MISS;
      if (onTarget) m.stats.onTarget[side] += 1;
      const keeper = activeSlots(m, other(side)).find((c) => c.role === 'GK');
      pushEvent(m, onTarget ? 'save' : 'miss', side, onTarget ? 'Saved.' : 'Off target.', { playerId: shooter.pid, keeperId: onTarget && keeper ? keeper.pid : null, shot });
    }
  });

  // Fitness, then ratings for overall team performance, then full time (result bonus, clean sheets, man of the match).
  m.minute = 90;
  SIDES.forEach((side) => {
    const gd = m.score[side] - m.score[other(side)];
    const conceded = m.score[other(side)];
    m.appeared[side].forEach((pid) => {
      const mins = Math.max(0, (m.offMinute[pid] ?? 90) - (m.onMinute[pid] ?? 0));
      m.fitness[pid] = clamp((startFit[pid] ?? 100) - (QUICK.FITNESS_PER_90 * mins) / 90 + normal() * QUICK.FITNESS_SD, 0, 100);
      const pos = m.playerInfo[pid] ? m.playerInfo[pid].position : 'MID';
      const R = QUICK.RATING;
      const delta = normal() * R.noise * Math.sqrt(Math.max(15, mins) / 90) + clamp(gd, -4, 4) * R.perGoalDiff
        + conceded * (pos === 'GK' ? R.gkConcede : pos === 'DEF' ? R.defConcede : 0) + (R.pos[pos] || 0);
      m.ratings[pid] = clamp(m.ratings[pid] + delta, 3, 10);
    });
  });
  // 2.37: knockout ties played the quick way (other competitions' AI ties) are settled on penalties when level
  // (on aggregate for a second leg); no extra time in the quick sim.
  if (m.knockout && (m.agg ? m.score.home + m.agg.home === m.score.away + m.agg.away : m.score.home === m.score.away)) runShootout(m);
  finishMatch(m);
  return m;
}

/** Which detail a fixture gets: the user's games, cup games and "Full" leagues use the full engine. */
export function fixtureDetail(state, fixture) {
  if (fixture.homeId === state.userClubId || fixture.awayId === state.userClubId) return 'full';
  if (fixture.competition === 'cup') return 'full'; // the main cup stays full (results unchanged)
  if (fixture.competition) return state.comps && state.comps.detail === 'full' ? 'full' : 'quick'; // 2.37: other competitions' AI ties are quick
  const club = state.clubs[fixture.homeId];
  return leagueDetailFor(state, club ? club.division : null);
}

/** A league's detail level: CONFIG.MATCH_DETAIL if forced, else the player's choice, else full in the nation you manage in. */
export function leagueDetailFor(state, div) {
  const setting = CONFIG.MATCH_DETAIL;
  if (setting === 'full' || setting === 'quick') return setting;
  const chosen = state.detail && div != null ? state.detail[div] : null;
  if (chosen === 'full' || chosen === 'quick') return chosen;
  const user = state.clubs[state.userClubId];
  return user && divNation(user.division) === divNation(div) ? 'full' : 'quick';
}
