// FM-Lite · game/engine/match.js (split from FootballManager.jsx; see ARCHITECTURE.md)
import { ID, styleProfile } from '../identity.js';
import { linkValue, pairKey } from '../chemistry.js';
import { designedMatchKits } from '../kits.js';
import { traitFx } from '../systems/staffplus.js';
import { CONFIG, cupNameFor, divNation, FORMATIONS, GOAL_LINES, MENTALITY, MISS_LINES, PLAY_LINES, PRESSING, ROLE_ASSIST_WEIGHT, ROLE_SHOT_WEIGHT, SAVE_LINES, moraleTier, sharpFactor, sharpOf, matchPrepFor } from '../config.js';
import { DEFAULT_INSTR, OI_DEFS, userMatchPlans, DPOS_STYLE, DUTY_FX, INSTRUCTIONS, ROLES, SET_PIECE_DEFAULTS, aiInGameTactics, aiPlan, aiPlayerInstructions, aiSetPieces, chanceQuality, dposFamiliarity, instrOf, makeShot, matchProfile, piOf, piShotWeight, positionFactor, resolveCorner, resolveFreeKick, roleSlotValue, sideMods, slotDpos, slotDuty, slotRatingFor, slotRole, spOf, spTaker, transitionFactor, turnoverRate, slotGroup } from './tactics.js';
import { getSquad, isAvailable, loaneesAt } from '../selectors.js';
import { isDerby, personaAdjust } from '../systems/fun.js';
import { SIDES, clamp, colorDistance, deepClone, other, pick, rand, randInt, shortName, uid, weightedPick } from '../utils.js';



/* ---------- player attributes (1–20, Football Manager style) ---------- */

/** Fixed order: players store attributes as a compact array `at` in this order. */
export const ATTRS = [
  ['finishing', 'Finishing', 'technical'], ['longShots', 'Long Shots', 'technical'], ['passing', 'Passing', 'technical'],
  ['crossing', 'Crossing', 'technical'], ['dribbling', 'Dribbling', 'technical'], ['firstTouch', 'First Touch', 'technical'],
  ['tackling', 'Tackling', 'technical'], ['marking', 'Marking', 'technical'], ['heading', 'Heading', 'technical'],
  ['penalties', 'Penalty Taking', 'technical'],
  ['vision', 'Vision', 'mental'], ['decisions', 'Decisions', 'mental'], ['composure', 'Composure', 'mental'],
  ['positioning', 'Positioning', 'mental'], ['workRate', 'Work Rate', 'mental'], ['aggression', 'Aggression', 'mental'],
  ['leadership', 'Leadership', 'mental'],
  ['pace', 'Pace', 'physical'], ['stamina', 'Stamina', 'physical'], ['strength', 'Strength', 'physical'], ['agility', 'Agility', 'physical'],
  ['reflexes', 'Reflexes', 'goalkeeping'], ['handling', 'Handling', 'goalkeeping'], ['oneOnOnes', 'One on Ones', 'goalkeeping'],
  ['aerial', 'Aerial Reach', 'goalkeeping'], ['kicking', 'Kicking', 'goalkeeping'],
];
export const ATTR_KEYS = ATTRS.map((a) => a[0]);
export const AI = Object.fromEntries(ATTR_KEYS.map((k, i) => [k, i])); // attribute index by key
export const ATTR_GROUPS = { technical: 'Technical', mental: 'Mental', physical: 'Physical', goalkeeping: 'Goalkeeping' };
export const PHYSICAL = new Set(['pace', 'stamina', 'strength', 'agility']);
export const GK_ATTRS = new Set(['reflexes', 'handling', 'oneOnOnes', 'aerial', 'kicking']);

/** How much each attribute counts towards a position's rating. */
export const ROLE_WEIGHTS = {
  GK: { reflexes: 4, handling: 3, oneOnOnes: 2, aerial: 2, kicking: 1, positioning: 2, composure: 1, decisions: 1, agility: 2 },
  DEF: { tackling: 3, marking: 3, positioning: 3, heading: 2, strength: 2, pace: 2, decisions: 1, composure: 1, passing: 1, aggression: 1, workRate: 1, stamina: 1 },
  MID: { passing: 3, vision: 2, decisions: 2, firstTouch: 2, workRate: 2, stamina: 2, dribbling: 1, tackling: 1, longShots: 1, composure: 1, positioning: 1, agility: 1, crossing: 1 },
  FWD: { finishing: 3, composure: 2, firstTouch: 2, dribbling: 2, pace: 2, heading: 1, strength: 1, decisions: 1, longShots: 1, agility: 1, vision: 1 },
  // 2.44: wide midfield slots (LM/RM) used the central-midfield weights, so wingers looked poor there.
  WIDE: { crossing: 3, pace: 3, dribbling: 3, passing: 2, firstTouch: 2, stamina: 1, workRate: 1, decisions: 1, agility: 1, vision: 1, finishing: 1 },
};
export const ROLE_W = Object.fromEntries(Object.entries(ROLE_WEIGHTS).map(([r, w]) => [r, { list: Object.entries(w).map(([k, v]) => [AI[k], v]), total: Object.values(w).reduce((a, b) => a + b, 0) }]));

/** Continuous rating (on the OVR scale) of an attribute array in a role. */
export function roleValue(at, role) {
  const w = ROLE_W[role];
  let sum = 0;
  w.list.forEach(([i, v]) => { sum += at[i] * v; });
  return 5 + 4.5 * (sum / w.total);
}
export const roleRating = (p, role) => (p.at ? Math.round(roleValue(p.at, role)) : Math.round(p.ovr * positionFactor(p.position, role)));
export const ovrFromAttrs = (at, position) => Math.round(roleValue(at, position));

/** Builds a believable attribute profile for a player of a given position and OVR. */
export function generateAttrs(position, ovr, age = 25, dpos = null) {
  const target = (ovr - 5) / 4.5;
  const weights = ROLE_WEIGHTS[position];
  // A random "style" pushes a few attributes up and others down, so players of the same OVR differ.
  const styles = [{}, { pace: 3, agility: 2, strength: -2 }, { strength: 3, heading: 2, pace: -2 }, { passing: 2, vision: 3, aggression: -2 }, { dribbling: 3, firstTouch: 2, workRate: -2 }, { workRate: 3, stamina: 2, composure: -1 }, { finishing: 2, composure: 2, workRate: -2 }];
  const style = pick(styles);
  const at = ATTRS.map(([key]) => {
    let v;
    if (GK_ATTRS.has(key)) v = position === 'GK' ? target + (weights[key] ? 0.5 : -1) : rand(1, 5);
    else if (position === 'GK') v = weights[key] ? target : target - 9 + rand(-1, 2);
    else if (key === 'leadership') v = 6 + (age - 18) * 0.35 + rand(-4, 6);
    else if (key === 'penalties') v = target - 2 + (position === 'FWD' ? 2 : 0) + rand(-3, 3);
    else v = target + ({ 4: 1, 3: 0.6, 2: 0, 1: -1.3 }[weights[key]] ?? -3.8);
    if (!GK_ATTRS.has(key) || position === 'GK') v += rand(-1.8, 1.8) + (style[key] || 0) + ((dpos && DPOS_STYLE[dpos] && DPOS_STYLE[dpos][key]) || 0);
    if (PHYSICAL.has(key) && age >= 30) v -= (age - 29) * 0.4; // older players: physical down
    if (PHYSICAL.has(key) && age <= 19) v -= 0.6;
    return clamp(Math.round(v), 1, 20);
  });
  syncAttrs({ at, ovr, position, age }, true);
  return at;
}

/**
 * Nudges a player's attributes until they add up to his OVR again. Growth favours his position's key attributes
 * (and physical ones when young); decline hits physical attributes first as he ages.
 */
export function syncAttrs(p, quiet = false) {
  if (!p.at) return;
  const w = ROLE_WEIGHTS[p.position];
  const age = p.age || 25;
  const focusPhysical = p.trainingFocus === 'Physical Conditioning';
  for (let guard = 0; guard < 200; guard += 1) {
    const v = roleValue(p.at, p.position);
    let dir = 0;
    if (v < p.ovr - 0.5) dir = 1;
    else if (v >= p.ovr + 0.5) dir = -1;
    if (!dir) break;
    const cands = ATTR_KEYS.map((k, i) => {
      if (!w[k]) return null;
      const val = p.at[i];
      if ((dir > 0 && val >= 20) || (dir < 0 && val <= 1)) return null;
      let weight = w[k];
      if (dir > 0) {
        if (PHYSICAL.has(k)) weight *= age <= 21 ? 1.4 : age >= 29 ? 0.2 : 1;
        else if (age >= 29) weight *= 1.4;
        if (focusPhysical && PHYSICAL.has(k)) weight *= 1.8;
      } else {
        if (PHYSICAL.has(k)) weight *= age >= 29 ? (focusPhysical ? 1.5 : 3) : 0.8;
        else weight *= age >= 29 ? 0.6 : 1;
      }
      return [i, weight];
    }).filter(Boolean);
    if (!cands.length) break;
    const total = cands.reduce((t, c) => t + c[1], 0);
    let r = Math.random() * total;
    const chosen = cands.find((c) => (r -= c[1]) <= 0) || cands[0];
    p.at[chosen[0]] += dir;
  }
  // Non-rated attributes drift with age too (physical decline for veterans).
  if (!quiet && age >= 31 && Math.random() < 0.02) ATTR_KEYS.forEach((k, i) => { if (PHYSICAL.has(k) && !w[k] && p.at[i] > 1) p.at[i] -= 1; });
}

/** Gives any player without attributes (old saves, promoted prospects) a profile that matches his OVR. */
export function ensureAttrs(s) {
  Object.values(s.players || {}).forEach((p) => {
    if (!Array.isArray(p.at) || p.at.length !== ATTRS.length) p.at = generateAttrs(p.position, p.ovr, p.age);
  });
}

/** Attribute colour like Football Manager: weak red → excellent green. */
/** FM colour tiers for 1–20 attributes: 1–5 muted grey, 6–10 off-white, 11–15 amber, 16–17 emerald, 18–20 cyan. */
export const attrTone = (v) => (v >= 18 ? 'text-cyan-300' : v >= 16 ? 'text-emerald-300' : v >= 11 ? 'text-amber-300' : v >= 6 ? 'text-slate-200' : 'text-slate-500');
export const attrTile = (v) => (v >= 18 ? 'bg-cyan-400/15 text-cyan-300 ring-cyan-400/40' : v >= 16 ? 'bg-emerald-400/15 text-emerald-300 ring-emerald-400/40'
  : v >= 11 ? 'bg-amber-400/10 text-amber-300 ring-amber-400/30' : v >= 6 ? 'bg-slate-700/40 text-slate-200 ring-slate-600/40' : 'bg-slate-800/40 text-slate-500 ring-slate-700/40');
export const ROLE_LABEL = { GK: 'Goalkeeper', DEF: 'Defender', MID: 'Midfielder', FWD: 'Forward' };

// selBonus: a temporary selection preference (e.g. a loan club's promise to start a loanee); never stored.
export const selectionScore = (p, role) => ((p.at ? roleValue(p.at, role) : p.ovr * positionFactor(p.position, role)) + (p.selBonus || 0)) * (0.7 + 0.3 * p.fitness / 100);

/** Bench: a back-up keeper, then cover for defence, midfield and attack, then the best of the rest. */
export function fillBench(pool, used) {
  const bench = [];
  const rest = pool.filter((p) => !used.has(p.id)).sort((a, b) => b.ovr - a.ovr);
  ['GK', 'DEF', 'MID', 'FWD'].forEach((pos) => { const x = rest.find((p) => p.position === pos); if (x && bench.length < CONFIG.BENCH_SIZE) bench.push(x.id); });
  rest.forEach((p) => { if (bench.length < CONFIG.BENCH_SIZE && !bench.includes(p.id)) bench.push(p.id); });
  return bench;
}

/** How good a player is in one particular slot today: his rating there (position familiarity and role) and fitness. */
// Sharpness only nudges selection (about 1% for an unsharp player), so players out of the side can still win their place back.
export const slotScore = (p, slot, roleId) => (slotRatingFor(p, slot, roleId) + (p.selBonus || 0)) * (0.7 + 0.3 * p.fitness / 100) * (0.97 + 0.03 * clamp(sharpOf(p), 0, 100) / 100);

/**
 * Picks the XI that is best as a whole for this formation: every player is scored in every slot (his detailed
 * position, the slot's role and his fitness), the strongest player–slot pairs are taken first, then swaps and
 * substitutions are tried until nothing improves. So a natural left-back plays left-back, even if a higher-rated
 * centre-back is available.
 */
export function autoSelectLineup(players, formation, roles = []) {
  const slots = FORMATIONS[formation];
  const avail = players.filter(isAvailable);
  const lu = { formation, roles };
  const roleAt = slots.map((_, i) => slotRole(lu, i));
  // Each player's score in each slot is worked out once (an array per player is much faster than string keys).
  const cache = new Map();
  const score = (p, i) => {
    let row = cache.get(p);
    if (!row) { row = new Array(slots.length); cache.set(p, row); }
    let v = row[i];
    if (v === undefined) { v = slotScore(p, slots[i], roleAt[i]); row[i] = v; }
    return v;
  };
  const pairs = [];
  slots.forEach((_, i) => avail.forEach((p) => pairs.push([score(p, i), i, p])));
  pairs.sort((a, b) => b[0] - a[0]);
  const lineup = slots.map(() => null);
  const byId = Object.fromEntries(avail.map((p) => [p.id, p]));
  const used = new Set();
  pairs.forEach(([, i, p]) => { if (!lineup[i] && !used.has(p.id)) { lineup[i] = p.id; used.add(p.id); } });
  for (let pass = 0; pass < 4; pass += 1) {
    let improved = false;
    for (let i = 0; i < slots.length; i += 1) {
      for (let j = i + 1; j < slots.length; j += 1) {
        const a = byId[lineup[i]];
        const b = byId[lineup[j]];
        if (a && b && score(b, i) + score(a, j) > score(a, i) + score(b, j) + 0.01) { lineup[i] = b.id; lineup[j] = a.id; improved = true; }
      }
      const cur = byId[lineup[i]];
      // Best unused player who beats the current one here (first one wins a tie, as a stable sort would give).
      const bar = (cur ? score(cur, i) : -1) + 0.01;
      let better = null;
      let bestScore = -Infinity;
      for (const p of avail) {
        if (used.has(p.id)) continue;
        const v = score(p, i);
        if (v > bar && v > bestScore) { better = p; bestScore = v; }
      }
      if (better) { if (cur) used.delete(cur.id); lineup[i] = better.id; used.add(better.id); improved = true; }
    }
    if (!improved) break;
  }
  return { lineup, bench: fillBench(avail, used) };
}

/** Respects the user's selection but replaces injured / missing players with the best alternative. */
/**
 * Keeps the user's saved XI and bench valid: players who have left, been loaned out or sold are removed, and only
 * those empty slots are filled with the best available player for the role. The player's own picks are kept.
 */
export function tidyUserLineup(d) {
  const club = d.clubs[d.userClubId];
  if (!club || !club.tactics) return;
  const t = club.tactics;
  const squad = getSquad(d, club.id);
  const ids = new Set(squad.map((p) => p.id));
  const slots = FORMATIONS[t.formation];
  t.lineup = slots.map((_, i) => (t.lineup && ids.has(t.lineup[i]) ? t.lineup[i] : null));
  const used = new Set(t.lineup.filter(Boolean));
  t.lineup.forEach((pid, i) => {
    if (pid) return;
    const best = squad.filter((p) => !used.has(p.id) && isAvailable(p)).sort((a, b) => slotScore(b, slots[i], slotRole(t, i)) - slotScore(a, slots[i], slotRole(t, i)))[0];
    if (best) { t.lineup[i] = best.id; used.add(best.id); }
  });
  t.bench = (t.bench || []).filter((id, k, arr) => id && ids.has(id) && !used.has(id) && arr.indexOf(id) === k);
  t.bench.forEach((id) => used.add(id));
  if (t.bench.length < CONFIG.BENCH_SIZE) {
    fillBench(squad.filter(isAvailable), used).forEach((id) => { if (t.bench.length < CONFIG.BENCH_SIZE && !t.bench.includes(id)) t.bench.push(id); });
  }
}

export function repairLineup(tactics, squad) {
  const byId = Object.fromEntries(squad.map((p) => [p.id, p]));
  const slots = FORMATIONS[tactics.formation];
  const used = new Set();
  const lineup = slots.map((_, i) => {
    const p = byId[tactics.lineup[i]];
    if (p && isAvailable(p) && !used.has(p.id)) { used.add(p.id); return p.id; }
    return null;
  });
  if (lineup.every((x) => !x)) return autoSelectLineup(squad, tactics.formation, tactics.roles || []);
  const avail = squad.filter(isAvailable);
  lineup.forEach((pid, i) => {
    if (pid) return;
    const best = avail.filter((p) => !used.has(p.id)).sort((a, b) => slotScore(b, slots[i], slotRole(tactics, i)) - slotScore(a, slots[i], slotRole(tactics, i)))[0];
    if (best) { lineup[i] = best.id; used.add(best.id); }
  });
  const bench = [];
  (tactics.bench || []).forEach((id) => {
    const p = byId[id];
    if (p && isAvailable(p) && !used.has(id) && bench.length < CONFIG.BENCH_SIZE) { bench.push(id); used.add(id); }
  });
  fillBench(avail, used).forEach((id) => { if (bench.length < CONFIG.BENCH_SIZE) bench.push(id); });
  return { lineup, bench };
}

export function matchKits(home, away) {
  if (home.kits || away.kits) return designedMatchKits(home, away); // 2.54: a designed kit (display only)
  const h = { primary: home.primary, secondary: home.secondary };
  let a = { primary: away.primary, secondary: away.secondary };
  if (colorDistance(h.primary, a.primary) < 120) {
    a = { primary: away.secondary, secondary: away.primary };
    if (colorDistance(h.primary, a.primary) < 120) a = { primary: '#f8fafc', secondary: '#0f172a' };
    if (colorDistance(h.primary, a.primary) < 120) a = { primary: '#0f172a', secondary: '#f8fafc' };
  }
  return { home: h, away: a };
}

export function createMatch(state, fixture) {
  const home = state.clubs[fixture.homeId];
  const away = state.clubs[fixture.awayId];
  const zero = () => ({ home: 0, away: 0 });
  const m = {
    id: uid('match'),
    fixtureId: fixture.id,
    homeId: home.id,
    awayId: away.id,
    names: { home: home.name, away: away.name },
    shorts: { home: home.short, away: away.short },
    kits: matchKits(home, away),
    userSide: null,
    competition: fixture.competition || null, // 2.44: league games have none ("'league'" made every check think it was a cup)
    knockout: fixture.competition === 'cup' || fixture.knockout === true, // 2.35: the new competitions' ties
    agg: fixture.agg || null, // 2.36: second leg of a two-legged tie: first-leg goals for this match's home / away side
    neutral: !!fixture.neutral,
    roundName: fixture.competition ? fixture.roundName : `Round ${fixture.round}`,
    cupName: fixture.compName || (fixture.competition === 'cup' ? cupNameFor((state.cup && state.cup.nation) || divNation((state.clubs[state.userClubId] && state.clubs[state.userClubId].division) || 1)) : null), // 2.34.1
    endMinute: 90, // becomes 120 when a knockout tie goes to extra time
    shootout: null,
    winner: null,
    minute: 0,
    phase: 'pre',
    score: zero(),
    possession: Math.random() < 0.5 ? 'home' : 'away',
    possMinutes: zero(),
    stats: { shots: zero(), onTarget: zero(), fouls: zero(), yellows: zero(), reds: zero(), corners: zero() },
    lineups: {},
    fitness: {},
    playerInfo: {},
    bookings: {},
    events: [],
    goals: [],
    injuries: [],
    ratings: {}, // live match rating per player (1.0–10.0)
    ratingBase: {}, // rating each player started from (6.5 starters, 6.0 subs)
    onMinute: {},
    offMinute: {},
    motm: null,
    appeared: { home: [], away: [] },
  };
  // 2.21: the user's match preparation (only when it changes something, so other matches are untouched).
  const prep = matchPrepFor(state.training);
  if (prep) {
    if (fixture.homeId === state.userClubId) m.prep = { home: prep };
    else if (fixture.awayId === state.userClubId) m.prep = { away: prep };
  }
  SIDES.forEach((side) => {
    const club = side === 'home' ? home : away;
    const isUser = club.id === state.userClubId;
    // Loanees play for their loan club, except against their parent club.
    const vsParent = home.id === state.userClubId || away.id === state.userClubId;
    const squad = isUser || vsParent ? getSquad(state, club.id) : [...getSquad(state, club.id), ...loaneesAt(state, club.id)];
    if (isUser) m.userSide = side;
    const t = club.tactics;
    // A loan agreed as "starter" means the loan club gives him the nod when it's close.
    const pickPool = squad.map((p) => (p.loan && p.loan.role === 'Starter' ? { ...p, selBonus: CONFIG.LOAN.STARTER_PREF } : p));
    const sel = isUser ? repairLineup(t, squad) : autoSelectLineup(pickPool, t.formation);
    const autoCaptain = sel.lineup.filter(Boolean).map((id) => state.players[id]).sort((a, b) => ((b.at ? b.at[AI.leadership] : 10) + b.age * 0.2) - ((a.at ? a.at[AI.leadership] : 10) + a.age * 0.2))[0];
    m.lineups[side] = {
      clubId: club.id, formation: t.formation, mentality: t.mentality, pressing: t.pressing,
      slots: sel.lineup, bench: sel.bench, subsUsed: 0, subbedOff: [], isUser,
      roles: isUser && Array.isArray(t.roles) ? t.roles.slice() : [],
      duties: isUser && Array.isArray(t.duties) ? t.duties.slice() : [],
      instr: isUser ? { ...DEFAULT_INSTR, ...(t.instr || {}) } : { ...DEFAULT_INSTR },
      setPieces: isUser ? spOf(t) : { ...SET_PIECE_DEFAULTS },
      pi: isUser ? { ...(t.pi || {}) } : {},
      ...(isUser && Array.isArray(t.plans) && t.plans.length ? { plans: t.plans.map((x) => ({ ...x })) } : {}), // 2.27
      ...(isUser && t.oi && Object.keys(t.oi).length ? { oi: { ...t.oi } } : {}),
      ...(isUser && traitFx.fouls(state) !== 1 ? { fouls: traitFx.fouls(state) } : {}), // 2.29
      fam: isUser ? (typeof t.fam === 'number' ? t.fam : 100) : 95,
      captain: isUser && t.captain && sel.lineup.includes(t.captain) ? t.captain : autoCaptain ? autoCaptain.id : null,
    };
    squad.forEach((p) => {
      m.playerInfo[p.id] = {
        name: p.name, short: shortName(p.name), number: p.number, position: p.position, ovr: p.ovr, morale: p.morale, age: p.age, sharp: sharpOf(p), conf: p.conf || 0,
        roles: p.at ? { GK: roleValue(p.at, 'GK'), DEF: roleValue(p.at, 'DEF'), MID: roleValue(p.at, 'MID'), FWD: roleValue(p.at, 'FWD') } : null,
        a: p.at ? p.at.slice() : null,
        dpos: p.dpos || null,
        dalt: p.dalt || [],
      };
      m.fitness[p.id] = p.fitness;
    });
    m.appeared[side] = sel.lineup.filter(Boolean);
    m.appeared[side].forEach((pid) => {
      m.ratings[pid] = 6.5;
      m.ratingBase[pid] = 6.5;
      m.onMinute[pid] = 0;
    });
  });
  // Computer managers set up for this particular opponent.
  const level = (side) => { const r = m.lineups[side].slots.filter(Boolean).map((pid) => effRating(m, pid, m.playerInfo[pid].position)); return r.length ? r.reduce((a, b) => a + b, 0) / r.length : 50; };
  SIDES.forEach((side) => {
    const lu = m.lineups[side];
    if (lu.isUser) return;
    const diff = level(side) - level(other(side)) + (m.neutral ? 0 : side === 'home' ? 2 : -1);
    const aiClub = state.clubs[side === 'home' ? fixture.homeId : fixture.awayId];
    const plan = personaAdjust(aiPlan(matchProfile(m, side), matchProfile(m, other(side)), diff, lu.pressing), aiClub && aiClub.manager ? aiClub.manager.persona : null, diff);
    lu.mentality = plan.mentality;
    lu.pressing = plan.pressing;
    lu.instr = plan.instr;
    lu.setPieces = { ...SET_PIECE_DEFAULTS, ...aiSetPieces(matchProfile(m, side), matchProfile(m, other(side)), diff) };
    lu.pi = aiPlayerInstructions(m, side);
    if (aiClub && aiClub.manager && aiClub.manager.persona === 'Hothead') {
      activeSlots(m, side).forEach((c) => { if (c.role === 'DEF' || c.role === 'MID') lu.pi[c.pid] = { ...(lu.pi[c.pid] || {}), tackle: 'Harder' }; });
    }
  });
  // 2.57: partnerships. Each side's links between everyone in the squad for this match (starters and bench).
  SIDES.forEach((side) => {
    const lu = m.lineups[side];
    const ids = [...lu.slots.filter(Boolean), ...lu.bench];
    lu.linkVals = {};
    for (let i = 0; i < ids.length; i += 1) for (let j = i + 1; j < ids.length; j += 1) lu.linkVals[pairKey(ids[i], ids[j])] = Math.round(linkValue(state, lu.clubId, ids[i], ids[j]));
    lu.startSlots = lu.slots.slice();
    lu.startFormation = lu.formation;
    // 2.58: tactical identity (yours from the save; other clubs have an established style of their own).
    lu.startStyle = styleProfile(lu);
    if (lu.isUser) {
      const id = state.identity && state.identity.clubId === lu.clubId ? state.identity : null;
      lu.idProf = id ? { ...id.prof } : { ...lu.startStyle };
      lu.idStrength = id ? id.strength : ID.START;
    }
  });
  m.pcache = {};
  m.derby = isDerby(state, fixture.homeId, fixture.awayId);
  if (m.derby) pushEvent(m, 'derby', null, `🔥 DERBY DAY! ${home.name} v ${away.name}. The noise is deafening and both sets of players are wound up. Expect fireworks.`);
  return m;
}

export function pushEvent(m, type, side, text, extra = {}) {
  const ev = { id: m.events.length, minute: m.minute, type, side, text, ...extra };
  m.events.push(ev);
  return ev;
}

/**
 * Every rating change is attached to the event that caused it (ev.ratings = [[pid, delta]…]),
 * so the UI can rebuild exactly the ratings the viewer has seen so far.
 */
export function addRating(m, ev, pid, delta) {
  if (!pid || m.ratings[pid] === undefined || !delta) return;
  const d = Math.round(delta * 100) / 100;
  m.ratings[pid] = clamp(m.ratings[pid] + d, 1, 10);
  ev.ratings = ev.ratings || [];
  ev.ratings.push([pid, d]);
}

export const minutesPlayed = (m, pid) => Math.max(0, (m.offMinute[pid] ?? m.endMinute ?? 90) - (m.onMinute[pid] ?? 0));

export function applyFullTimeRatings(m, ev) {
  SIDES.forEach((side) => {
    const ga = m.score[other(side)];
    const won = m.winner === side;
    const lost = m.winner === other(side);
    m.appeared[side].forEach((pid) => {
      const pos = m.playerInfo[pid]?.position;
      if (won) addRating(m, ev, pid, 0.3);
      else if (lost) addRating(m, ev, pid, -0.3);
      if (ga === 0 && (pos === 'GK' || pos === 'DEF') && minutesPlayed(m, pid) >= 45) addRating(m, ev, pid, 0.5);
    });
  });
  let best = null;
  SIDES.forEach((side) => {
    const won = m.winner === side;
    m.appeared[side].forEach((pid) => {
      const score = m.ratings[pid] + (won ? 0.001 : 0);
      if (!best || score > best.score) best = { pid, side, score };
    });
  });
  if (best) {
    m.motm = best.pid;
    pushEvent(m, 'motm', best.side, `Man of the Match: ${m.playerInfo[best.pid].short} (${m.ratings[best.pid].toFixed(1)}).`, { playerId: best.pid });
  }
}

export function effRating(m, pid, role, side = null, i = null) {
  const info = m.playerInfo[pid];
  if (!info) return 30;
  const fit = m.fitness[pid] ?? 100;
  let base;
  if (side && i !== null && info.a) {
    // In a slot: attributes for that position and role, times familiarity with the detailed position.
    const lu = m.lineups[side];
    const slot = FORMATIONS[lu.formation][i];
    const roleId = slotRole(lu, i);
    const key = `${pid}|${roleId}|${slot.role}|${slot.label}`;
    m.rcache = m.rcache || {};
    if (m.rcache[key] === undefined) m.rcache[key] = roleSlotValue(info.a, slotGroup(slot), roleId) * dposFamiliarity({ dpos: info.dpos, dalt: info.dalt, position: info.position }, slotDpos(slot));
    base = m.rcache[key];
  } else {
    // With attributes, the rating in a slot comes from the attributes that matter there (so out-of-position play hurts naturally).
    base = info.roles ? info.roles[role] * (info.position === role ? 1 : 0.97) : info.ovr * positionFactor(info.position, role);
  }
  return base * (0.62 + 0.38 * fit / 100) * (1 + moraleTier(info.morale).mod) * sharpFactor(info.sharp ?? 75) * (1 + (info.conf || 0) * 0.004);
}

/** 2.14: the active touchline shout's multipliers for this side ({ att, def, fouls }), or null. */
export function shoutFx(m, side) {
  const sh = m.shout && m.shout[side];
  return sh && m.minute < sh.until ? sh : null;
}

export function teamStrength(m, side) {
  const lu = m.lineups[side];
  const slots = FORMATIONS[lu.formation];
  const g = { GK: [], DEF: [], MID: [], FWD: [] };
  let n = 0;
  lu.slots.forEach((pid, i) => {
    if (!pid) return;
    n += 1;
    g[slots[i].role].push(effRating(m, pid, slots[i].role, side, i));
  });
  const avg = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : 25);
  const manpower = Math.pow(n / 11, 1.4);
  const tk = m.talk && m.talk[side];
  const mods = sideMods(m, side);
  const sh = shoutFx(m, side);
  const pr = m.prep && m.prep[side]; // 2.21: match preparation from the training plan (absent = no change)
  const ta = (tk ? tk.att : 1) * mods.att * (sh ? sh.att : 1) * (pr ? pr.att : 1);
  const td = (tk ? tk.def : 1) * mods.def * (sh ? sh.def : 1) * (pr ? pr.def : 1);
  const tm = mods.mid;
  return {
    attack: (avg(g.FWD) * 0.6 + avg(g.MID) * 0.4) * manpower * ta,
    mid: (avg(g.MID) * 0.7 + avg(g.DEF) * 0.15 + avg(g.FWD) * 0.15) * manpower * ((ta + td) / 2) * tm,
    mods,
    defense: (avg(g.DEF) * 0.7 + avg(g.MID) * 0.15 + avg(g.GK) * 0.15) * manpower * td,
  };
}

export const activeSlots = (m, side) => {
  const lu = m.lineups[side];
  const slots = FORMATIONS[lu.formation];
  return lu.slots.map((pid, i) => ({ pid, i, role: slots[i].role })).filter((s) => s.pid);
};

export function drainFitness(m) {
  SIDES.forEach((side) => {
    const lu = m.lineups[side];
    const ins = instrOf(lu);
    const drain = PRESSING[lu.pressing].drain * Object.keys(INSTRUCTIONS).reduce((x, k) => x * (INSTRUCTIONS[k].options[ins[k]].drain || 1), 1);
    activeSlots(m, side).forEach(({ pid, role }) => {
      const age = m.playerInfo[pid]?.age || 25;
      const base = role === 'GK' ? 0.07 : 0.22 + (age > 30 ? 0.04 : 0);
      const a = m.playerInfo[pid] && m.playerInfo[pid].a;
      const stamina = (a ? 1.25 - a[AI.stamina] / 40 : 1) // stamina 20 drains 25% slower, stamina 5 about 12% faster
        * (1 + Math.max(0, 70 - (m.playerInfo[pid]?.sharp ?? 75)) / 120) // rusty players tire sooner
        * ({ More: 1.12, Less: 0.92 }[piOf(lu, pid).press] || 1) * (piOf(lu, pid).move === 'Get forward' ? 1.05 : 1);
      m.fitness[pid] = Math.max(0, m.fitness[pid] - base * drain * stamina * rand(0.8, 1.2));
    });
  });
}

/** Low-level substitution on a mutable match. Returns true when performed. */
export function performSub(m, side, outPid, inPid, reason = '') {
  const lu = m.lineups[side];
  const idx = lu.slots.indexOf(outPid);
  if (idx < 0 || !lu.bench.includes(inPid) || lu.subsUsed >= CONFIG.MAX_SUBS) return false;
  lu.slots[idx] = inPid;
  lu.bench = lu.bench.filter((x) => x !== inPid);
  lu.subsUsed += 1;
  lu.subbedOff.push(outPid);
  if (!m.appeared[side].includes(inPid)) m.appeared[side].push(inPid);
  m.offMinute[outPid] = m.minute;
  m.onMinute[inPid] = m.minute;
  m.ratings[inPid] = 6.0;
  m.ratingBase[inPid] = 6.0;
  pushEvent(m, 'sub', side, `${reason}${m.names[side]} change: ${m.playerInfo[inPid].short} replaces ${m.playerInfo[outPid].short}.`, { inPid, outPid });
  return true;
}

export function bestBenchFor(m, side, role) {
  const lu = m.lineups[side];
  return lu.bench
    .map((pid) => ({ pid, score: effRating(m, pid, role) }))
    .sort((a, b) => b.score - a.score)[0]?.pid || null;
}

/**
 * One attacking chance. Shots are tagged with `buildUp` ('attack' | 'counter' | 'penalty')
 * so the match director can choreograph the right highlight; results are unaffected by tags.
 */
export function resolveChance(m, att, def, S, prevPossession, opts = {}) {
  const cands = activeSlots(m, att).filter((c) => c.role !== 'GK');
  if (!cands.length) return;
  const penalty = !opts.setPiece && !opts.fromSetPiece && Math.random() < 0.014;
  const mA = S[att].mods || {};
  const mD = S[def].mods || {};
  const counterChance = clamp((prevPossession !== att ? 0.7 : 0.06) * (1 + (mA.counter || 0) + (mD.exposed || 0)), 0.02, 0.9);
  const buildUp = penalty ? 'penalty' : opts.fromSetPiece ? 'counter' : opts.setPiece ? 'attack' : Math.random() < counterChance ? 'counter' : 'attack';
  const isCross = !penalty && !opts.ground && buildUp !== 'counter' && Math.random() < (mA.cross || 0.3);
  const A = (pid, key) => { const a = m.playerInfo[pid] && m.playerInfo[pid].a; return a ? a[AI[key]] : null; };
  const scale = (x) => 5 + 4.5 * x; // 1–20 attribute → OVR scale
  const roleFx = (c) => {
    const r = ROLES[slotRole(m.lineups[att], c.i)].fx;
    return { ...r, shot: (r.shot || 1) * (DUTY_FX[slotDuty(m.lineups[att], c.i)].shot || 1) };
  };
  const penTaker = penalty ? spTaker(m, att, 'pen') : null;
  // Who shoots: position and role first; quality (rating, finishing or heading) counts with exponent SHOOTER_QUALITY_EXP,
  // so a star takes more shots than an average forward without hogging them (2.5: 1 → 0.5).
  const qx = CONFIG.SHOOTER_QUALITY_EXP;
  const shooter = penTaker || weightedPick(cands, (c) => ROLE_SHOT_WEIGHT[c.role] * (roleFx(c).shot || 1) * Math.pow(effRating(m, c.pid, c.role, att, c.i), qx)
    * piShotWeight(m.lineups[att], c.pid, FORMATIONS[m.lineups[att].formation][c.i].label) * ((mD.marked && mD.marked[c.pid]) || 1)
    * (A(c.pid, 'finishing') ? Math.pow(isCross ? 0.4 + A(c.pid, 'heading') / 15 * (roleFx(c).header ? 1.5 : 1) : 0.6 + A(c.pid, 'finishing') / 25, qx) : 1));
  let sr = effRating(m, shooter.pid, shooter.role, att, shooter.i);
  if (A(shooter.pid, 'finishing')) {
    const skill = penalty ? (A(shooter.pid, 'penalties') * 2 + A(shooter.pid, 'composure')) / 3
      : isCross ? (A(shooter.pid, 'heading') * 2 + A(shooter.pid, 'strength') + A(shooter.pid, 'composure')) / 4
      : buildUp === 'counter' ? (A(shooter.pid, 'finishing') * 2 + A(shooter.pid, 'composure') + A(shooter.pid, 'pace')) / 4
        : (A(shooter.pid, 'finishing') * 2 + A(shooter.pid, 'composure') + A(shooter.pid, 'longShots')) / 4;
    sr = sr * 0.5 + scale(skill) * 0.5 * (sr / Math.max(1, m.playerInfo[shooter.pid].roles[shooter.role]));
    if (mA.accuracy) sr *= 1 + mA.accuracy;
  }
  const keeper = activeSlots(m, def).find((c) => c.role === 'GK');
  let gr = keeper ? effRating(m, keeper.pid, 'GK', def, keeper.i) : 25;
  if (keeper && A(keeper.pid, 'reflexes')) {
    const skill = buildUp === 'counter' ? (A(keeper.pid, 'oneOnOnes') * 2 + A(keeper.pid, 'reflexes')) / 3 : (A(keeper.pid, 'reflexes') * 2 + A(keeper.pid, 'handling')) / 3;
    gr = gr * 0.5 + scale(skill) * 0.5 * (gr / Math.max(1, m.playerInfo[keeper.pid].roles.GK));
  }
  const sName = m.playerInfo[shooter.pid].short;
  const tag = { penalty, buildUp, ...(opts.setPiece ? { setPiece: opts.setPiece } : {}) };
  const lead = buildUp === 'counter' ? 'Counter-attack! ' : '';
  m.stats.shots[att] += 1;

  if (penalty) {
    const defenders = activeSlots(m, def).filter((c) => c.role !== 'GK');
    const foulerSlot = defenders.length ? pick(defenders) : null;
    const fouler = foulerSlot ? m.playerInfo[foulerSlot.pid].short : 'a defender';
    m.stats.fouls[def] += 1;
    const fev = pushEvent(m, 'foul', def, `PENALTY! ${fouler} brings down ${sName} in the box.`, { playerId: foulerSlot ? foulerSlot.pid : null });
    if (foulerSlot) addRating(m, fev, foulerSlot.pid, -0.4);
  }

  let edge = isCross ? (mA.crossEdge || 0) : buildUp === 'counter' ? 0.04 : 0; // crossing vs aerial strength; counters catch defences short
  const shootPi = piOf(m.lineups[att], shooter.pid).shoot;
  if (!penalty && shootPi === 'More') edge += ((A(shooter.pid, 'longShots') || 10) - 13) * 0.012; // speculative efforts
  if (!penalty && shootPi === 'Less') edge += 0.03; // only shoots from good positions
  if (!penalty && mD.marked && mD.marked[shooter.pid]) edge -= (1 - mD.marked[shooter.pid]) * 0.15; // closely marked
  if (opts.setPiece && m.prep && m.prep[att] && m.prep[att].sp) edge += m.prep[att].sp; // 2.21: rehearsed set pieces
  const onTargetP = penalty ? 0.84 : clamp(0.36 + (sr - S[def].defense) / 160 + edge, 0.2, 0.62);
  const quality = penalty ? 1 : chanceQuality();
  const goalP = penalty ? clamp(0.8 * Math.pow(sr / gr, 0.3), 0.6, 0.9) : clamp(0.31 * Math.pow(sr / gr, 1.2) * quality, 0.03, 0.85);
  tag.shot = makeShot(penalty ? 'pen' : opts.setPiece ? 'setpiece' : buildUp === 'counter' ? 'counter' : isCross ? 'header' : 'open', onTargetP * goalP, quality);
  if (Math.random() >= onTargetP) {
    const bigChance = penalty || buildUp === 'counter' || Math.random() < 0.35;
    const text = penalty ? `${sName} blazes the penalty over the bar!` : `${lead}${sName} ${pick(MISS_LINES)}${bigChance ? ' A big chance wasted.' : ''}`;
    const ev = pushEvent(m, 'miss', att, text, { playerId: shooter.pid, bigChance, ...tag });
    if (bigChance) addRating(m, ev, shooter.pid, -0.2);
    m.possession = def;
    if (!penalty && !m.spDepth && Math.random() < 0.15) resolveCorner(m, att, def, S); // deflected behind
    return;
  }
  m.stats.onTarget[att] += 1;
  if (Math.random() < goalP) {
    m.score[att] += 1;
    const assistPool = cands.filter((c) => c.pid !== shooter.pid);
    const assist = !penalty && assistPool.length && Math.random() < 0.75 ? weightedPick(assistPool, (c) => ROLE_ASSIST_WEIGHT[c.role] * (roleFx(c).assist || 1) * (isCross && /W|LM|RM|LB|RB/.test(FORMATIONS[m.lineups[att].formation][c.i].label) ? 2 : 1) * (A(c.pid, 'passing') ? (A(c.pid, 'passing') + A(c.pid, 'vision') + A(c.pid, 'crossing') * 0.5) / 20 : 1)) : null;
    m.goals.push({ pid: shooter.pid, assistId: assist ? assist.pid : null, side: att, minute: m.minute, ...(opts.setPiece ? { setPiece: opts.setPiece } : penalty ? { setPiece: 'pen' } : {}) });
    const assistText = assist ? ` (assist: ${m.playerInfo[assist.pid].short})` : '';
    const how = penalty ? 'sends the keeper the wrong way from the spot' : isCross ? pick(['powers a header in from the cross', 'meets the cross with a glancing header', 'rises highest to head home']) : pick(GOAL_LINES);
    const ev = pushEvent(m, 'goal', att, `${lead}GOAL! ${sName} ${how}${assistText}. ${m.shorts.home} ${m.score.home}-${m.score.away} ${m.shorts.away}`, { playerId: shooter.pid, assistId: assist ? assist.pid : null, ...tag });
    addRating(m, ev, shooter.pid, rand(1.0, 1.4));
    if (assist) addRating(m, ev, assist.pid, 0.6);
    activeSlots(m, def).forEach((c) => {
      const pos = m.playerInfo[c.pid]?.position;
      if (pos === 'GK' || pos === 'DEF') addRating(m, ev, c.pid, -0.3);
    });
    m.possession = def;
  } else {
    const kName = keeper ? m.playerInfo[keeper.pid].short : 'a defender';
    const text = penalty ? `${kName} saves ${sName}'s penalty!` : `${lead}${sName} ${pick(SAVE_LINES)} — ${kName} saves!`;
    const ev = pushEvent(m, 'save', att, text, { playerId: shooter.pid, keeperId: keeper ? keeper.pid : null, ...tag });
    if (keeper) addRating(m, ev, keeper.pid, 0.3);
    if (Math.random() < 0.55) m.possession = def;
    if (!penalty && !m.spDepth && Math.random() < 0.3) resolveCorner(m, att, def, S); // tipped round the post
  }
}

export function maybeFoul(m, def, S = null) {
  const oiFouls = Object.values(m.lineups[def].oi || {}).reduce((x, k) => x * ((OI_DEFS[k] && OI_DEFS[k].fouls) || 1), 1) * (m.lineups[def].fouls || 1); // 2.27; 2.29 disciplinarian
  const tackleRate = activeSlots(m, def).reduce((x, c) => x * ({ Harder: 1.07, 'Stay on feet': 0.94 }[piOf(m.lineups[def], c.pid).tackle] || 1), 1) * oiFouls;
  const shF = shoutFx(m, def);
  if (Math.random() >= CONFIG.FOUL_RATE * PRESSING[m.lineups[def].pressing].turnover * tackleRate * (m.derby ? 1.3 : 1) * (shF ? shF.fouls : 1)) return;
  const outfield = activeSlots(m, def).filter((c) => c.role !== 'GK');
  if (!outfield.length) return;
  const tackleW = (pid) => ({ Harder: 1.6, 'Stay on feet': 0.55 }[piOf(m.lineups[def], pid).tackle] || 1);
  const offender = weightedPick(outfield, (c) => { const a = m.playerInfo[c.pid] && m.playerInfo[c.pid].a; return (a ? 0.5 + a[AI.aggression] / 10 : 1) * tackleW(c.pid) * (m.bookings[c.pid] ? CONFIG.BOOKED_CAUTION : 1); });
  const name = m.playerInfo[offender.pid].short;
  m.stats.fouls[def] += 1;
  const dangerous = Math.random() < 0.2;
  const r = Math.random();
  const sendOff = () => {
    m.lineups[def].slots[offender.i] = null;
    m.offMinute[offender.pid] = m.minute;
    m.stats.reds[def] += 1;
  };
  if (r < CONFIG.RED_SHARE) {
    sendOff();
    const ev = pushEvent(m, 'red', def, `RED CARD! ${name} is sent off for a reckless lunge. ${m.names[def]} are down to ${activeSlots(m, def).length}.`, { playerId: offender.pid });
    addRating(m, ev, offender.pid, -1.5);
  } else if (r < CONFIG.RED_SHARE + CONFIG.YELLOW_SHARE) {
    m.bookings[offender.pid] = (m.bookings[offender.pid] || 0) + 1;
    m.stats.yellows[def] += 1;
    if (m.bookings[offender.pid] >= 2) {
      sendOff();
      const ev = pushEvent(m, 'red', def, `Second yellow for ${name} — he's off!`, { playerId: offender.pid });
      addRating(m, ev, offender.pid, -1.5);
    } else {
      const ev = pushEvent(m, 'yellow', def, `Yellow card: ${name} goes into the book.`, { playerId: offender.pid });
      addRating(m, ev, offender.pid, -0.3);
    }
  } else if (!dangerous && Math.random() < 0.35) {
    const ev = pushEvent(m, 'foul', def, `Free kick. ${name} brings his man down.`, { playerId: offender.pid });
    addRating(m, ev, offender.pid, -0.05);
  }
  if (dangerous && S && m.phase !== 'ft') resolveFreeKick(m, other(def), def, S);
}

export function maybeInjury(m) {
  if (Math.random() >= 0.0035) return;
  const side = pick(SIDES);
  const cands = activeSlots(m, side);
  if (!cands.length) return;
  const victim = pick(cands);
  const days = Math.random() < 0.7 ? randInt(2, 8) : randInt(10, 35);
  m.injuries.push({ pid: victim.pid, days, side });
  pushEvent(m, 'injury', side, `${m.playerInfo[victim.pid].short} is down injured and can't continue.`, { playerId: victim.pid });
  const replacement = bestBenchFor(m, side, victim.role);
  if (!replacement || !performSub(m, side, victim.pid, replacement, 'Forced change. ')) {
    m.lineups[side].slots[victim.i] = null;
    m.offMinute[victim.pid] = m.minute;
    pushEvent(m, 'info', side, `${m.names[side]} have no changes left and must play on a man short.`);
  }
}

export function aiSubstitutions(m) {
  SIDES.forEach((side) => {
    const lu = m.lineups[side];
    if (lu.isUser || m.minute < 58 || lu.subsUsed >= 3 || Math.random() > 0.15) return;
    const tired = activeSlots(m, side).filter((c) => c.role !== 'GK' && m.fitness[c.pid] < 66)
      .sort((a, b) => m.fitness[a.pid] - m.fitness[b.pid])[0];
    if (!tired) return;
    const inPid = bestBenchFor(m, side, tired.role);
    if (inPid) performSub(m, side, tired.pid, inPid);
  });
}

export function flavourPlay(m, side) {
  const cands = activeSlots(m, side).filter((c) => c.role !== 'GK');
  const c = cands.length ? pick(cands) : null;
  const ev = pushEvent(m, 'play', side, pick(PLAY_LINES)(c ? m.playerInfo[c.pid].short : m.names[side], m.names[side]), { playerId: c ? c.pid : null });
  if (c) addRating(m, ev, c.pid, 0.08);
}

/** Mutating core: advances the match by one minute. Use `stepMatchMinute` for an immutable step. */
export function advanceMinute(m) {
  if (m.phase === 'ft') return m;
  if (m.phase === 'pre') m.phase = 'first';
  if (m.phase === 'ht') m.phase = 'second';
  m.minute += 1;
  if (m.minute === 1) pushEvent(m, 'kickoff', null, `Kick-off! ${m.names.home} vs ${m.names.away} is underway.`);
  if (m.minute === 46) pushEvent(m, 'kickoff', null, 'The second half is underway.');

  drainFitness(m);
  const S = { home: teamStrength(m, 'home'), away: teamStrength(m, 'away') };
  const L = m.lineups;

  const prevPossession = m.possession;
  const switchChance = 0.3 * turnoverRate(m, other(m.possession));
  if (m.minute === 1 || m.minute === 46 || Math.random() < switchChance) {
    const wh = Math.pow(S.home.mid, 1.6) * MENTALITY[L.home.mentality].poss * PRESSING[L.home.pressing].poss * (m.neutral ? 1 : CONFIG.HOME_ADVANTAGE * (m.derby ? 1.03 : 1));
    const wa = Math.pow(S.away.mid, 1.6) * MENTALITY[L.away.mentality].poss * PRESSING[L.away.pressing].poss;
    m.possession = Math.random() < wh / (wh + wa) ? 'home' : 'away';
  }
  m.possMinutes[m.possession] += 1;

  const att = m.possession;
  const def = other(att);
  const chance = CONFIG.BASE_CHANCE
    * Math.pow(S[att].attack / Math.max(1, S[def].defense), 1.6)
    * MENTALITY[L[att].mentality].attack
    * MENTALITY[L[def].mentality].concede
    * S[att].mods.chance * S[def].mods.concede
    // Just won the ball: counter-attacks thrive on a side that has committed players forward, and on pace in behind.
    * (prevPossession !== att ? transitionFactor(S[att].mods, S[def].mods) : 1)
    * (att === 'home' && !m.neutral ? CONFIG.HOME_CHANCE : 1)
    * (1 + CONFIG.LATE_CHANCE * Math.max(0, Math.min(m.minute, 90) - 60) / 30);
  if (Math.random() < chance) resolveChance(m, att, def, S, prevPossession);
  else if (Math.random() < CONFIG.CORNER_RATE * Math.pow(clamp(S[att].attack / Math.max(1, S[def].defense), 0.6, 1.6), 1.2) * (1 + (S[att].mods.cross || 0.3) * 0.5)) resolveCorner(m, att, def, S);
  else if (Math.random() < 0.28) flavourPlay(m, att);

  maybeFoul(m, def, S);
  maybeInjury(m);
  aiSubstitutions(m);
  aiInGameTactics(m);
  userMatchPlans(m); // 2.27: nothing unless the user set plans

  if (m.minute === 45) {
    m.phase = 'ht';
    pushEvent(m, 'halftime', null, `Half-time: ${m.names.home} ${m.score.home}-${m.score.away} ${m.names.away}.`);
  }
  if (m.minute >= m.endMinute) {
    const level = m.agg ? m.score.home + m.agg.home === m.score.away + m.agg.away : m.score.home === m.score.away; // 2.36: on aggregate
    if (m.knockout && level && m.endMinute === 90) {
      m.endMinute = 120;
      pushEvent(m, 'extratime', null, `Level at 90 minutes — we're going to extra time!`);
    } else {
      if (m.knockout && level) runShootout(m);
      finishMatch(m);
    }
  }
  return m;
}

export function finishMatch(m) {
  m.phase = 'ft';
  const night = m.score.home > m.score.away ? 'home' : m.score.away > m.score.home ? 'away' : null;
  if (m.agg) { // 2.36: a second leg — the match result stays the night's; the tie goes on aggregate (or penalties)
    const H = m.score.home + m.agg.home; const A = m.score.away + m.agg.away;
    m.tieWinner = m.shootout ? m.shootout.winner : H > A ? 'home' : 'away';
    m.winner = night || (m.shootout ? m.shootout.winner : null);
  } else if (m.shootout) m.winner = m.shootout.winner;
  else m.winner = night;
  const aet = m.endMinute === 120 ? ' (after extra time)' : '';
  const pens = m.shootout ? ` — ${m.names[m.shootout.winner]} win ${Math.max(m.shootout.home, m.shootout.away)}-${Math.min(m.shootout.home, m.shootout.away)} on penalties` : '';
  const aggText = m.agg ? ` (aggregate ${m.score.home + m.agg.home}-${m.score.away + m.agg.away}${m.shootout ? '' : `, ${m.names[m.tieWinner]} go through`})` : '';
  const ev = pushEvent(m, 'fulltime', null, `Full-time${aet}: ${m.names.home} ${m.score.home}-${m.score.away} ${m.names.away}${aggText}${pens}.`);
  applyFullTimeRatings(m, ev);
}

/** Best-of-five penalties then sudden death. Each kick is its own event so the director can show it. */
export function runShootout(m) {
  const so = { home: 0, away: 0, taken: { home: 0, away: 0 }, winner: null };
  m.shootout = so;
  const takers = {};
  SIDES.forEach((side) => {
    const outfield = activeSlots(m, side).filter((c) => c.role !== 'GK');
    const pool = outfield.length ? outfield : activeSlots(m, side);
    const penFirst = spOf(m.lineups[side]).penTaker;
    takers[side] = pool.sort((a, b) => (b.pid === penFirst) - (a.pid === penFirst) || effRating(m, b.pid, 'FWD') - effRating(m, a.pid, 'FWD')).map((c) => c.pid);
  });
  const keeperOf = (side) => (activeSlots(m, side).find((c) => c.role === 'GK') || {}).pid || null;
  pushEvent(m, 'info', null, 'Still level after 120 minutes. We have a penalty shootout!');
  const first = Math.random() < 0.5 ? 'home' : 'away';
  for (let round = 0; round < 40 && !so.winner; round += 1) {
    for (const side of [first, other(first)]) {
      if (so.winner || !takers[side].length) break;
      const pid = takers[side][round % takers[side].length];
      const gk = keeperOf(other(side));
      const sr = effRating(m, pid, 'FWD');
      const gr = gk ? effRating(m, gk, 'GK') : 30;
      const pScore = clamp(0.76 + (sr - gr) / 200, 0.6, 0.9);
      const r = Math.random();
      const outcome = r < pScore ? 'scored' : r < pScore + (1 - pScore) * 0.6 ? 'saved' : 'missed';
      so.taken[side] += 1;
      if (outcome === 'scored') so[side] += 1;
      const name = m.playerInfo[pid].short;
      const what = outcome === 'scored' ? `${name} scores` : outcome === 'saved' ? `${name}'s penalty is saved` : `${name} misses`;
      const ev = pushEvent(m, 'shootout', side, `${what}! Shootout: ${m.shorts.home} ${so.home}-${so.away} ${m.shorts.away}`, {
        playerId: pid, keeperId: gk, outcome, penalty: true, shootout: true, pens: { home: so.home, away: so.away },
      });
      if (outcome === 'scored') addRating(m, ev, pid, 0.1);
      else addRating(m, ev, pid, -0.4);
      if (outcome === 'saved' && gk) addRating(m, ev, gk, 0.4);
      const { home: th, away: ta } = so.taken;
      if (th <= 5 && ta <= 5) {
        if (so.home + (5 - th) < so.away) so.winner = 'away';
        else if (so.away + (5 - ta) < so.home) so.winner = 'home';
      }
      if (!so.winner && th === ta && th >= 5 && so.home !== so.away) so.winner = so.home > so.away ? 'home' : 'away';
    }
  }
  if (!so.winner) so.winner = Math.random() < 0.5 ? 'home' : 'away';
}

export const stepMatchMinute = (m) => advanceMinute(deepClone(m));

export function beginPeriod(m) {
  const n = deepClone(m);
  if (n.phase === 'pre') n.phase = 'first';
  else if (n.phase === 'ht') n.phase = 'second';
  return n;
}

export function simulateToEnd(m) {
  const n = deepClone(m);
  while (n.phase !== 'ft') advanceMinute(n);
  return n;
}

export function makeSubstitution(m, side, outPid, inPid) {
  const n = deepClone(m);
  return performSub(n, side, outPid, inPid) ? n : m;
}

export function setMatchTactics(m, side, patch) {
  const n = deepClone(m);
  const lu = n.lineups[side];
  const changes = [];
  ['formation', 'mentality', 'pressing'].forEach((k) => {
    if (patch[k] && patch[k] !== lu[k]) { lu[k] = patch[k]; changes.push(`${k} → ${patch[k]}`); }
  });
  if (patch.instr) {
    Object.entries(patch.instr).forEach(([k, v]) => {
      if (INSTRUCTIONS[k] && INSTRUCTIONS[k].options[v] && instrOf(lu)[k] !== v) { lu.instr = { ...instrOf(lu), [k]: v }; changes.push(`${INSTRUCTIONS[k].label.toLowerCase()} → ${v}`); }
    });
  }
  if (patch.formation) { lu.roles = []; lu.duties = []; }
  if (changes.length) pushEvent(n, 'tactic', side, `${n.names[side]} adjust tactics (${changes.join(', ')}).`);
  return n;
}

export function simulateFullMatch(state, fixture) {
  const m = createMatch(state, fixture);
  while (m.phase !== 'ft') advanceMinute(m);
  return m;
}
