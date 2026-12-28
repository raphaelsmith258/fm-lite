// FM-Lite · game/systems/posTraining.js
// 2.45: train a player in a new position, like FC career mode. Pick a position in Training: he learns it week by
// week (faster when young, versatile, well coached and playing there), and becomes steadily more comfortable there
// as he goes. At 100% it becomes one of his other positions. If he then keeps starting there (20 starts, twice as
// many as in his main position), it becomes his main position.
//
// p.posTrain = { dpos, progress (0–100), weeks, startDay }   your players only
// p.posGames = { [dpos]: starts }                            your players' league and cup starts by position
import { DPOS, DPOS_ADJ, dposLabel, slotDpos } from '../engine/tactics.js';
import { FORMATIONS } from '../config.js';
import { staffEffectFor } from './staff.js';
import { pushInbox } from './scouting.js';

const MIRROR = { LB: 'RB', RB: 'LB', LM: 'RM', RM: 'LM', LW: 'RW', RW: 'LW' };
const UNIT_ORDER = { DEF: 0, MID: 1, FWD: 2 };
/** Most other positions a player can hold (the database gives up to 3; training can add one more). */
export const MAX_OTHER_POSITIONS = 4;
/** Starts in another of his positions before it can become his main one. */
export const MAIN_SWITCH_STARTS = 20;
/** Share of a week's progress for each start in the position he's learning. */
const MATCH_BONUS = 0.5;

/** How hard a move is: Easy (mirror or next door), Medium (same unit), Hard (next unit), Very hard (across the pitch). */
function difficulty(from, to) {
  if (MIRROR[from] === to || (DPOS_ADJ[from] || []).includes(to)) return { label: 'Easy', base: 6 };
  const a = DPOS[from].group, b = DPOS[to].group;
  if (a === b) return { label: 'Medium', base: 12 };
  return Math.abs(UNIT_ORDER[a] - UNIT_ORDER[b]) === 1 ? { label: 'Hard', base: 22 } : { label: 'Very hard', base: 32 };
}

/** Can p learn `to`, and how long would it take? { ok, reason, label, weeks } */
export function posTrainPlan(s, p, to) {
  if (!p || !p.dpos || !DPOS[to]) return { ok: false, reason: 'Unknown position' };
  if (to === p.dpos || (p.dalt || []).includes(to)) return { ok: false, reason: 'Already plays there' };
  if (to === 'GK' || p.dpos === 'GK') return { ok: false, reason: 'Goalkeepers are a different job' };
  // Measured from whichever of his positions is closest (a RW learning LW is easy even if his main position is RM).
  // From one of his other positions only a mirror move (RW to LW) stays easy; anything else is at least medium.
  const fromAlt = (x) => { const k = difficulty(x, to); return MIRROR[x] === to || k.base > 6 ? k : { label: 'Medium', base: 12 }; };
  const d = [difficulty(p.dpos, to), ...(p.dalt || []).filter((x) => x !== 'GK' && DPOS[x]).map(fromAlt)].sort((a, b) => a.base - b.base)[0];
  const age = p.age <= 21 ? 0.8 : p.age <= 25 ? 0.9 : p.age >= 33 ? 1.5 : p.age >= 30 ? 1.25 : 1;
  const versatile = 1 - 0.07 * (p.dalt || []).length;
  const coach = Math.max(0.85, staffEffectFor(s, s.userClubId, 'coach') || 1); // better coaches teach faster
  return { ok: true, label: d.label, weeks: Math.max(2, Math.round((d.base * age * versatile) / coach)) };
}

/** Positions p could learn, easiest first. */
export function learnablePositions(s, p) {
  return Object.keys(DPOS).map((dp) => ({ dpos: dp, ...posTrainPlan(s, p, dp) })).filter((x) => x.ok).sort((a, b) => a.weeks - b.weeks);
}

export function startPosTraining(d, p, to) {
  const plan = posTrainPlan(d, p, to);
  if (!plan.ok) return false;
  p.posTrain = { dpos: to, progress: 0, weeks: plan.weeks, startDay: d.calendar.day };
  return true;
}

export const stopPosTraining = (d, p) => { delete p.posTrain; };

function learn(d, p, amount) {
  const t = p.posTrain;
  if (!t) return;
  t.progress = Math.min(100, t.progress + amount);
  if (t.progress < 100) return;
  const alt = (p.dalt || []).filter((x) => x !== t.dpos);
  alt.push(t.dpos);
  p.dalt = alt.slice(-MAX_OTHER_POSITIONS);
  p.learned = [...new Set([...(p.learned || []), t.dpos])]; // positions he learned in training (can become his main one)
  delete p.posTrain;
  pushInbox(d, { category: 'training', title: `${p.name} can now play ${dposLabel(t.dpos)}`,
    body: `${p.name} has finished learning to play as a ${DPOS[t.dpos].name.toLowerCase()}. It's now one of his positions: he plays there almost as well as in his main one.\n\nKeep starting him there and it could even become his main position.`,
    ref: { kind: 'player', playerId: p.id } });
}

/** Weekly: everyone learning a position moves on by a week. */
export function posTrainingWeek(d) {
  Object.values(d.players).forEach((p) => {
    if (p.clubId !== d.userClubId || !p.posTrain) return;
    if (p.injuryDays > 7) return; // can't train
    learn(d, p, 100 / p.posTrain.weeks);
  });
}

/** After your match: starts by position, faster learning when he played where he's learning, and main-position switches. */
export function posTrainingAfterMatch(d, match) {
  ['home', 'away'].forEach((side) => {
    const lu = match.lineups && match.lineups[side];
    if (!lu || lu.clubId !== d.userClubId) return;
    const slots = FORMATIONS[lu.formation] || [];
    (lu.slots || []).forEach((pid, i) => {
      const p = d.players[pid];
      if (!p || !slots[i]) return;
      const dp = slotDpos(slots[i]);
      p.posGames = { ...(p.posGames || {}), [dp]: ((p.posGames && p.posGames[dp]) || 0) + 1 };
      if (p.posTrain && p.posTrain.dpos === dp) learn(d, p, (100 / p.posTrain.weeks) * MATCH_BONUS);
      maybeSwitchMain(d, p, dp);
    });
  });
}

function maybeSwitchMain(d, p, dp) {
  if (!p.dpos || dp === p.dpos || !(p.dalt || []).includes(dp) || !(p.learned || []).includes(dp)) return; // only positions learned in training
  const there = p.posGames[dp] || 0;
  const main = p.posGames[p.dpos] || 0;
  if (there < MAIN_SWITCH_STARTS || there < main * 2) return;
  const old = p.dpos;
  p.dalt = [old, ...p.dalt.filter((x) => x !== dp)].slice(0, MAX_OTHER_POSITIONS);
  p.dpos = dp;
  p.position = DPOS[dp].group;
  pushInbox(d, { category: 'training', title: `${p.name} is now a ${dposLabel(dp)}`,
    body: `After ${there} starts as a ${DPOS[dp].name.toLowerCase()}, ${p.name} now sees it as his main position. ${dposLabel(old)} stays one of his positions.`,
    ref: { kind: 'player', playerId: p.id } });
}

/**
 * Positions in your formation with fewer than two players who can play there (main or other position, or
 * learning it), each with the best candidate to train (easy or medium moves only). Up to three.
 */
export function positionSuggestions(s) {
  const club = s.clubs[s.userClubId];
  const squad = club.playerIds.map((id) => s.players[id]).filter((p) => p && !p.loanOut && p.dpos);
  const need = [...new Set((FORMATIONS[club.tactics.formation] || []).map(slotDpos))].filter((dp) => dp !== 'GK');
  const covers = (p, dp) => p.dpos === dp || (p.dalt || []).includes(dp) || (p.posTrain && p.posTrain.dpos === dp);
  const out = [];
  const picked = new Set();
  need.forEach((dp) => {
    const have = squad.filter((p) => covers(p, dp));
    if (have.length >= 2) return;
    const best = squad.filter((p) => !p.posTrain && !covers(p, dp) && !picked.has(p.id))
      .map((p) => ({ p, plan: posTrainPlan(s, p, dp) }))
      .filter((x) => x.plan.ok && (x.plan.label === 'Easy' || x.plan.label === 'Medium'))
      .sort((a, b) => b.p.ovr - a.p.ovr || a.plan.weeks - b.plan.weeks)[0];
    if (best) picked.add(best.p.id);
    if (best) out.push({ dpos: dp, have: have.map((p) => p.name), playerId: best.p.id, name: best.p.name, label: best.plan.label, weeks: best.plan.weeks });
  });
  return out.slice(0, 3);
}
