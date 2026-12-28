// FM-Lite · game/engine/tactics.js (split from FootballManager.jsx; see ARCHITECTURE.md)
import { AI_IDENTITY_FACTOR, identityFactor, styleProfile } from '../identity.js';
import { CHEM, chemFactor, chemistryOf, pairKey } from '../chemistry.js';
import { FORMATIONS, NAME_POOLS, PRESSING, divNation } from '../config.js';
import { AI, ATTR_KEYS, ROLE_WEIGHTS, activeSlots, addRating, autoSelectLineup, effRating, pushEvent, resolveChance } from './match.js';
import { getSquad } from '../selectors.js';
import { personaAdjust } from '../systems/fun.js';
import { SIDES, clamp, other, pick, rand, weightedPick } from '../utils.js';



/* =============================================================================
   5. MATCH ENGINE  (pure functions over a self-contained match snapshot)
   ========================================================================== */

export function positionFactor(playerPos, slotRole) {
  if (playerPos === slotRole) return 1;
  if (playerPos === 'GK' || slotRole === 'GK') return 0.45;
  const adjacent = { DEF: ['MID'], MID: ['DEF', 'FWD'], FWD: ['MID'] };
  return adjacent[playerPos].includes(slotRole) ? 0.85 : 0.7;
}



/* ---------- detailed positions, roles, team instructions ---------- */

/** Detailed positions and the group each belongs to. */
export const DPOS = {
  GK: { group: 'GK', name: 'Goalkeeper' }, CB: { group: 'DEF', name: 'Centre-Back' }, LB: { group: 'DEF', name: 'Left-Back' }, RB: { group: 'DEF', name: 'Right-Back' },
  DM: { group: 'MID', name: 'Defensive Midfielder' }, CM: { group: 'MID', name: 'Central Midfielder' }, LM: { group: 'MID', name: 'Left Midfielder' },
  RM: { group: 'MID', name: 'Right Midfielder' }, AM: { group: 'MID', name: 'Attacking Midfielder' },
  LW: { group: 'FWD', name: 'Left Winger' }, RW: { group: 'FWD', name: 'Right Winger' }, ST: { group: 'FWD', name: 'Striker' },
};
export const DPOS_BY_GROUP = { GK: [['GK', 1]], DEF: [['CB', 0.55], ['LB', 0.22], ['RB', 0.23]], MID: [['CM', 0.35], ['DM', 0.2], ['AM', 0.15], ['LM', 0.15], ['RM', 0.15]], FWD: [['ST', 0.6], ['LW', 0.2], ['RW', 0.2]] };
export const DPOS_ADJ = { GK: [], CB: ['DM', 'LB', 'RB'], LB: ['RB', 'LM', 'CB'], RB: ['LB', 'RM', 'CB'], DM: ['CM', 'CB'], CM: ['DM', 'AM'], LM: ['LW', 'RM', 'LB'], RM: ['RW', 'LM', 'RB'], AM: ['CM', 'ST', 'LW', 'RW'], LW: ['LM', 'RW', 'AM'], RW: ['RM', 'LW', 'AM'], ST: ['AM', 'LW', 'RW'] };
/** Attribute flavour of each detailed position (used to build and to recognise player profiles). */
export const DPOS_STYLE = {
  GK: {}, CB: { heading: 2, strength: 1, marking: 1, pace: -1 }, LB: { pace: 2, crossing: 3, stamina: 1, heading: -1 }, RB: { pace: 2, crossing: 3, stamina: 1, heading: -1 },
  DM: { tackling: 2, positioning: 2, dribbling: -1 }, CM: { passing: 1, stamina: 1, workRate: 1 }, LM: { crossing: 3, pace: 2, tackling: -1 }, RM: { crossing: 3, pace: 2, tackling: -1 },
  AM: { vision: 2, dribbling: 2, tackling: -2 }, LW: { pace: 2, dribbling: 3, heading: -2 }, RW: { pace: 2, dribbling: 3, heading: -2 }, ST: { finishing: 1, heading: 1, composure: 1 },
};
export const SLOT_DPOS = { GK: 'GK', LB: 'LB', RB: 'RB', CB: 'CB', LWB: 'LB', RWB: 'RB', DM: 'DM', CM: 'CM', LM: 'LM', RM: 'RM', CAM: 'AM', LAM: 'LM', RAM: 'RM', LW: 'LW', RW: 'RW', ST: 'ST' };
export const slotDpos = (slot) => SLOT_DPOS[slot.label] || slot.role;

/** Player roles. w = extra attribute weights in that role; fx = how the role changes the team's play. */
export const ROLES = {
  gk: { name: 'Goalkeeper', dpos: ['GK'], w: {}, fx: {} },
  sk: { name: 'Sweeper Keeper', dpos: ['GK'], w: { kicking: 2, pace: 1, oneOnOnes: 1 }, fx: { poss: 0.01, cover: 0.1 } },
  cd: { name: 'Central Defender', dpos: ['CB'], w: { heading: 1, marking: 1 }, fx: {} },
  bpd: { name: 'Ball-Playing Defender', dpos: ['CB'], w: { passing: 2, composure: 1, vision: 1 }, fx: { poss: 0.015 } },
  stp: { name: 'Stopper', dpos: ['CB'], w: { tackling: 1, aggression: 2, strength: 1 }, fx: { def: 0.01, fouls: 0.15 } },
  fb: { name: 'Full-Back', dpos: ['LB', 'RB'], w: { marking: 1, tackling: 1 }, fx: {} },
  wb: { name: 'Wing-Back', dpos: ['LB', 'RB'], w: { crossing: 2, stamina: 2, pace: 1 }, fx: { att: 0.015, def: -0.01, cross: 0.05 } },
  ifb: { name: 'Inverted Full-Back', dpos: ['LB', 'RB'], w: { passing: 2, decisions: 1 }, fx: { poss: 0.012 } },
  anc: { name: 'Anchor', dpos: ['DM'], w: { positioning: 2, tackling: 1, marking: 1 }, fx: { def: 0.012, att: -0.008 } },
  dlp: { name: 'Deep-Lying Playmaker', dpos: ['DM', 'CM'], w: { passing: 2, vision: 2, composure: 1 }, fx: { poss: 0.02, assist: 1.25 } },
  bwm: { name: 'Ball-Winning Midfielder', dpos: ['DM', 'CM'], w: { tackling: 2, aggression: 1, workRate: 2 }, fx: { press: 0.06, def: 0.008, fouls: 0.15 } },
  b2b: { name: 'Box-to-Box', dpos: ['CM'], w: { stamina: 2, workRate: 2, longShots: 1 }, fx: { att: 0.008, def: 0.008, shot: 1.2 } },
  pm: { name: 'Playmaker', dpos: ['CM', 'AM'], w: { passing: 2, vision: 2, firstTouch: 1 }, fx: { poss: 0.015, assist: 1.4 } },
  wm: { name: 'Wide Midfielder', dpos: ['LM', 'RM'], w: { workRate: 1, stamina: 1 }, fx: {} },
  w: { name: 'Winger', dpos: ['LM', 'RM', 'LW', 'RW'], w: { crossing: 2, pace: 2, dribbling: 1 }, fx: { cross: 0.05, att: 0.01 } },
  wp: { name: 'Wide Playmaker', dpos: ['LM', 'RM'], w: { passing: 2, vision: 1 }, fx: { poss: 0.01, assist: 1.25 } },
  ap: { name: 'Advanced Playmaker', dpos: ['AM'], w: { vision: 2, passing: 2, firstTouch: 1 }, fx: { assist: 1.5, att: 0.006 } },
  ss: { name: 'Shadow Striker', dpos: ['AM'], w: { finishing: 2, composure: 1, pace: 1 }, fx: { shot: 1.6, att: 0.008 } },
  if: { name: 'Inside Forward', dpos: ['LW', 'RW'], w: { finishing: 2, dribbling: 1, longShots: 1 }, fx: { shot: 1.4, cross: -0.03 } },
  af: { name: 'Advanced Forward', dpos: ['ST'], w: { pace: 2, finishing: 1 }, fx: { counter: 0.05 } },
  tm: { name: 'Target Man', dpos: ['ST'], w: { heading: 3, strength: 2 }, fx: { header: 1, cross: 0.03 } },
  pch: { name: 'Poacher', dpos: ['ST'], w: { finishing: 2, composure: 1 }, fx: { shot: 1.5, poss: -0.005 } },
  f9: { name: 'False Nine', dpos: ['ST'], w: { passing: 2, vision: 2, firstTouch: 1 }, fx: { shot: 0.6, assist: 1.6, poss: 0.015 } },
};
/** Short codes, allowed duties (first = default) and a one-line description for each role. */
export const ROLE_META = {
  gk: { abbr: 'GK', duties: ['De'], desc: 'Stays on his line and makes saves.' },
  sk: { abbr: 'SK', duties: ['Su', 'De', 'At'], desc: 'Sweeps behind a high line and starts attacks with his feet.' },
  cd: { abbr: 'CD', duties: ['De'], desc: 'Wins headers and tackles and keeps it simple.' },
  bpd: { abbr: 'BPD', duties: ['De'], desc: 'Defender who also builds play from the back.' },
  stp: { abbr: 'STP', duties: ['De'], desc: 'Steps out aggressively to win the ball early.' },
  fb: { abbr: 'FB', duties: ['Su', 'De', 'At'], desc: 'Solid full-back who supports the winger when it suits.' },
  wb: { abbr: 'WB', duties: ['Su', 'De', 'At'], desc: 'Gets up and down the flank all game, delivering crosses.' },
  ifb: { abbr: 'IFB', duties: ['De'], desc: 'Tucks inside to help keep the ball in midfield.' },
  anc: { abbr: 'A', duties: ['De'], desc: 'Sits in front of the defence and screens it.' },
  dlp: { abbr: 'DLP', duties: ['Su', 'De'], desc: 'Dictates play from deep with his passing.' },
  bwm: { abbr: 'BWM', duties: ['De', 'Su'], desc: 'Hunts the ball and breaks up attacks.' },
  b2b: { abbr: 'BBM', duties: ['Su'], desc: 'Covers every blade of grass: defends, carries and shoots.' },
  pm: { abbr: 'PM', duties: ['Su', 'At'], desc: 'The creative hub who looks for the killer pass.' },
  wm: { abbr: 'WM', duties: ['Su', 'De', 'At'], desc: 'Hard-working wide man who helps both ends.' },
  w: { abbr: 'W', duties: ['Su', 'At'], desc: 'Beats his man on the outside and crosses.' },
  wp: { abbr: 'WP', duties: ['Su', 'At'], desc: 'Drifts inside from wide to create.' },
  ap: { abbr: 'AP', duties: ['Su', 'At'], desc: 'Plays between the lines to unlock defences.' },
  ss: { abbr: 'SS', duties: ['At'], desc: 'Arrives late in the box to score.' },
  if: { abbr: 'IF', duties: ['At', 'Su'], desc: 'Cuts inside from the wing to shoot.' },
  af: { abbr: 'AF', duties: ['At'], desc: 'Plays on the shoulder of the last defender and runs in behind.' },
  tm: { abbr: 'TM', duties: ['Su', 'At'], desc: 'Big target who wins headers and holds the ball up.' },
  pch: { abbr: 'P', duties: ['At'], desc: 'Lives in the box and finishes chances.' },
  f9: { abbr: 'F9', duties: ['Su'], desc: 'Drops deep to link play and create for others.' },
};
export const DUTY_NAMES = { De: 'Defend', Su: 'Support', At: 'Attack' };
export const DUTY_FX = { De: { def: 0.006, att: -0.004, shot: 0.65 }, Su: {}, At: { att: 0.006, def: -0.004, shot: 1.3 } };
export const slotDuty = (lu, i) => {
  const meta = ROLE_META[slotRole(lu, i)];
  const d = lu.duties && lu.duties[i];
  return d && meta.duties.includes(d) ? d : meta.duties[0];
};
export const roleTag = (lu, i) => `${ROLE_META[slotRole(lu, i)].abbr}-${slotDuty(lu, i)}`;

export const DEFAULT_ROLE = { GK: 'gk', CB: 'cd', LB: 'fb', RB: 'fb', DM: 'anc', CM: 'b2b', LM: 'w', RM: 'w', // 2.44: Winger by default on the flanks of midfield
  AM: 'ap', LW: 'w', RW: 'w', ST: 'af' };
export const rolesForDpos = (dp) => Object.entries(ROLES).filter(([, r]) => r.dpos.includes(dp)).map(([id]) => id);
export const slotRole = (lu, i) => {
  const slot = FORMATIONS[lu.formation][i];
  const dp = slotDpos(slot);
  const id = lu.roles && lu.roles[i];
  return id && ROLES[id] && ROLES[id].dpos.includes(dp) ? id : DEFAULT_ROLE[dp];
};

/** Rating of attributes in a group position with a role's extra weights. */
export function roleSlotValue(at, group, roleId) {
  const base = ROLE_WEIGHTS[group];
  const extra = (ROLES[roleId] && ROLES[roleId].w) || {};
  let sum = 0;
  let tot = 0;
  ATTR_KEYS.forEach((k, i) => { const w = (base[k] || 0) + (extra[k] || 0); if (w) { sum += at[i] * w; tot += w; } });
  return 5 + 4.5 * (sum / tot);
}
/** How familiar a player is with a detailed position. */
export function dposFamiliarity(p, dp) {
  const base = baseFamiliarity(p, dp);
  // 2.45: learning a position in training: from where he was towards "Accomplished" as he goes.
  if (p.posTrain && p.posTrain.dpos === dp) return Math.max(base, base + (0.97 - base) * Math.min(1, (p.posTrain.progress || 0) / 100));
  return base;
}
function baseFamiliarity(p, dp) {
  if (!p.dpos) return p.position === DPOS[dp].group ? 1 : 0.78;
  if (p.dpos === dp) return 1;
  if ((p.dalt || []).includes(dp)) return 0.97;
  if ((DPOS_ADJ[p.dpos] || []).includes(dp)) return 0.92; // 2.39: next door (LB-LM, CB-DM) beats the far side of the unit
  if (DPOS[p.dpos].group === DPOS[dp].group) return 0.89;
  return 0.78; // 2.39: out of his unit (a winger at full-back) is a real drop, so nobody prefers it to a defender
}
/** 2.39: short label for a detailed position (AM shows as CAM). */
export const dposLabel = (dp) => (dp === 'AM' ? 'CAM' : dp);
/** 2.39: position names as databases write them -> detailed position. */
export const DPOS_ALIASES = { GK: 'GK', CB: 'CB', LB: 'LB', RB: 'RB', LWB: 'LB', RWB: 'RB', DM: 'DM', CDM: 'DM', CM: 'CM', AM: 'AM', CAM: 'AM', LM: 'LM', RM: 'RM', LW: 'LW', RW: 'RW', ST: 'ST', CF: 'ST', LF: 'LW', RF: 'RW' };
export const famLabel = (f) => (f >= 1 ? 'Natural' : f >= 0.97 ? 'Accomplished' : f >= 0.89 ? 'Unconvincing' : 'Awkward');
/** A player's rating in a given slot and role (used in the tactics screen and the match engine). */
/** 2.44: the attribute weights a slot uses: wide midfield slots have their own, otherwise the slot's unit. */
export const slotGroup = (slot) => (WIDE_DPOS.includes(slotDpos(slot)) ? 'WIDE' : slot.role);
export const WIDE_DPOS = ['LM', 'RM'];
export function slotRatingFor(p, slot, roleId) {
  const dp = slotDpos(slot);
  const base = p.at ? roleSlotValue(p.at, slotGroup(slot), roleId || DEFAULT_ROLE[dp]) : p.ovr * positionFactor(p.position, slot.role);
  return base * dposFamiliarity(p, dp);
}

/** Team instructions: each option nudges how the team plays. */
export const INSTRUCTIONS = {
  transition: { label: 'When we win the ball', phase: 'transition', options: { Counter: { counter: 0.12, drain: 1.03 }, Balanced: {}, 'Hold Shape': { counter: -0.1, concede: 0.98 } } },
  onLoss: { label: 'When we lose the ball', phase: 'transition', options: { 'Counter-press': { press: 0.06, drain: 1.05 }, Balanced: {}, Regroup: { concede: 0.97, press: -0.04, exposed: -0.1 } } },
  tempo: { label: 'Tempo', phase: 'possession', options: { Slower: { chance: 0.94, drain: 0.9, poss: 1.02 }, Normal: {}, Higher: { chance: 1.08, concede: 1.03, drain: 1.12, poss: 0.98 } } },
  width: { label: 'Width', phase: 'possession', options: { Narrow: { cross: -0.12 }, Normal: {}, Wide: { cross: 0.12, concede: 1.02 } } },
  passing: { label: 'Passing', phase: 'possession', options: { Short: { poss: 1.03, counter: -0.15, accuracy: 0.015 }, Mixed: {}, Direct: { poss: 0.95, counter: 0.15, chance: 1.03 } } },
  line: { label: 'Defensive line', phase: 'defence', options: { Deep: { concede: 0.93, exposed: -0.25, poss: 0.97, attack: 0.97 }, Normal: {}, High: { concede: 0.97, exposed: 0.3, poss: 1.03, press: 0.05 } } },
};
export const DEFAULT_INSTR = { tempo: 'Normal', width: 'Normal', passing: 'Mixed', line: 'Normal', transition: 'Balanced', onLoss: 'Balanced' };
export const INSTRUCTION_PHASES = [['possession', 'In Possession'], ['transition', 'In Transition'], ['defence', 'Out of Possession']];
export const instrOf = (lu) => ({ ...DEFAULT_INSTR, ...(lu.instr || {}) });

/* ---------- tactical familiarity ----------
 * The team remembers each part of a tactic separately (formation, mentality, pressing, each instruction, each role).
 * Overall familiarity is a weighted mix of how well it knows the parts in use right now, so switching back to
 * something it already knows restores familiarity instead of costing it again.
 */
export const FAM_WEIGHTS = { f: 0.45, m: 0.05, p: 0.05, i: 0.25 / 6, r: 0.2 / 11 };
export const FAM_START = { f: 40, m: 20, p: 20, i: 4, r: 0 }; // how well a brand-new part is known
export const FAM_GAIN = 3; // per day for parts in use
export const FAM_FORGET = 0.4; // per day for parts not in use

export function famKeys(t) {
  const ins = { ...DEFAULT_INSTR, ...(t.instr || {}) };
  const keys = [`f:${t.formation}`, `m:${t.mentality}`, `p:${t.pressing}`, ...Object.keys(INSTRUCTIONS).map((k) => `i:${k}:${ins[k]}`)];
  FORMATIONS[t.formation].forEach((_, i) => keys.push(`r:${t.formation}:${i}:${slotRole(t, i)}`));
  return keys;
}
export const famValue = (t, key) => (t.famMap && typeof t.famMap[key] === 'number' ? t.famMap[key] : FAM_START[key[0]]);

/** Instructions added in later versions: their default setting counts as already known in older saves. */
export function patchFamMap(t) {
  const known = Object.entries(t.famMap).filter(([k]) => k.startsWith('i:')).map(([, v]) => v);
  const level = known.length ? Math.max(...known) : (typeof t.fam === 'number' ? t.fam : 100);
  Object.keys(INSTRUCTIONS).forEach((k) => {
    const key = `i:${k}:${DEFAULT_INSTR[k]}`;
    if (!Object.keys(t.famMap).some((x) => x.startsWith(`i:${k}:`))) t.famMap[key] = level;
  });
}

/** Recomputes the overall familiarity (0–100) from the remembered parts. */
export function recomputeFam(t) {
  if (!t.famMap) initFamMap(t, typeof t.fam === 'number' ? t.fam : 100);
  patchFamMap(t);
  t.fam = Math.round(famKeys(t).reduce((sum, k) => sum + FAM_WEIGHTS[k[0]] * famValue(t, k), 0) * 10) / 10;
  return t.fam;
}

/** Older saves (and new clubs): the current setup is known to the given level. */
export function initFamMap(t, level) {
  t.famMap = {};
  famKeys(t).forEach((k) => { t.famMap[k] = level; });
}

/** Daily: parts in use are learned, unused parts are slowly forgotten. */
export function trainFamiliarity(t, mult = 1) {
  if (!t.famMap) initFamMap(t, typeof t.fam === 'number' ? t.fam : 100);
  patchFamMap(t);
  const inUse = new Set(famKeys(t));
  inUse.forEach((k) => { t.famMap[k] = Math.min(100, famValue(t, k) + FAM_GAIN * mult); });
  Object.keys(t.famMap).forEach((k) => {
    if (inUse.has(k)) return;
    t.famMap[k] = Math.max(0, t.famMap[k] - FAM_FORGET);
    if (t.famMap[k] <= FAM_START[k[0]]) delete t.famMap[k]; // back to "never learned": no need to store it
  });
  recomputeFam(t);
}

/**
 * 2.41: each newer formation's character (chance = your chances, concede = theirs, cross / counter added). The
 * original four stay neutral. A back five concedes less and creates less; 4-2-4 is the opposite.
 */
export const FORMATION_FX = {
  '4-4-2 (Diamond)': { chance: 1.02, cross: -0.08 },
  '4-4-1-1': { concede: 0.98 },
  '4-1-4-1': { chance: 0.97, concede: 0.96 },
  '4-5-1': { chance: 0.94, concede: 0.94 },
  '4-3-3 (Attack)': { chance: 1.05, concede: 1.04 },
  '4-2-2-2': { chance: 1.03, concede: 1.01, cross: -0.06 },
  '4-3-2-1': { chance: 1.02, cross: -0.06 },
  '4-3-1-2': { chance: 1.03, concede: 1.02, cross: -0.06 },
  '4-2-4': { chance: 1.1, concede: 1.09 },
  '3-4-3': { chance: 1.05, concede: 1.04, cross: 0.04 },
  '3-4-1-2': { chance: 1.03, concede: 1.02 },
  '3-4-2-1': { chance: 1.02, concede: 1.01 },
  '5-3-2': { chance: 0.95, concede: 0.93, counter: 0.05 },
  '5-4-1': { chance: 0.88, concede: 0.89 },
  '5-2-3': { chance: 0.98, concede: 0.95, counter: 0.1 },
};

/** Team-wide modifiers for one side right now: roles on the pitch, instructions, familiarity and the captain. */
export function sideMods(m, side) {
  const lu = m.lineups[side];
  const ins = instrOf(lu);
  const io = Object.fromEntries(Object.keys(INSTRUCTIONS).map((k) => [k, INSTRUCTIONS[k].options[ins[k]] || {}]));
  const mods = { att: 1, def: 1, mid: 1, chance: 1, concede: 1, cross: 0.3, counter: 0, exposed: 0, press: 0, drain: 1, accuracy: 0, fouls: 1 };
  activeSlots(m, side).forEach((c) => {
    const fx = ROLES[slotRole(lu, c.i)].fx;
    const du = DUTY_FX[slotDuty(lu, c.i)];
    mods.att += (fx.att || 0) + (du.att || 0);
    mods.def += (fx.def || 0) + (du.def || 0);
    mods.mid += fx.poss || 0;
    mods.cross += fx.cross || 0;
    mods.counter += fx.counter || 0;
    mods.press += fx.press || 0;
    mods.fouls += fx.fouls || 0;
    if (fx.cover) mods.exposed -= fx.cover;
  });
  const ff = FORMATION_FX[lu.formation]; // 2.41
  if (ff) { mods.chance *= ff.chance || 1; mods.concede *= ff.concede || 1; mods.cross += ff.cross || 0; mods.counter += ff.counter || 0; }
  Object.values(io).forEach((o) => {
    if (o.chance) mods.chance *= o.chance;
    if (o.concede) mods.concede *= o.concede;
    if (o.poss) mods.mid *= o.poss;
    if (o.cross) mods.cross += o.cross;
    if (o.counter) mods.counter += o.counter;
    if (o.exposed) mods.exposed += o.exposed;
    if (o.press) mods.press += o.press;
    if (o.drain) mods.drain *= o.drain;
    if (o.accuracy) mods.accuracy += o.accuracy;
    if (o.attack) mods.att *= o.attack;
  });
  // Opponent-dependent effects: duty balance, line vs pace, width vs shape, press vs technique.
  applyMatchups(m, side, mods);
  applyPlayerInstructions(m, side, mods);
  const fam = typeof lu.fam === 'number' ? lu.fam : 95;
  const famF = 0.93 + 0.07 * fam / 100;
  // Captain on the pitch: leadership lifts the side a little.
  const capId = lu.captain && activeSlots(m, side).some((c) => c.pid === lu.captain) ? lu.captain : null;
  const lead = capId && m.playerInfo[capId] && m.playerInfo[capId].a ? m.playerInfo[capId].a[AI.leadership] : 10;
  const capF = 1 + (lead - 10) * 0.002;
  // 2.57: partnerships in each unit (matches from before 2.57 have no links: no change).
  let chF = { def: 1, mid: 1, att: 1 };
  if (lu.linkVals) {
    const arr = [];
    activeSlots(m, side).forEach((c) => { arr[c.i] = c.pid; });
    const ch = chemistryOf(lu.formation, arr, (a, b) => { const v = lu.linkVals[pairKey(a, b)]; return v === undefined ? CHEM.NEW_LINK : v; });
    chF = { def: chemFactor(ch.def), mid: chemFactor(ch.mid), att: chemFactor(ch.att) };
  }
  // 2.58: playing your identity (in-match changes count: drift from it and the bonus fades).
  // Measured against other clubs' established styles, so their strength is unchanged and only yours moves.
  const idF = lu.idProf ? identityFactor(lu.idProf, lu.idStrength, styleProfile(lu)) / AI_IDENTITY_FACTOR : 1;
  mods.att *= famF * capF * chF.att * idF;
  mods.def *= famF * capF * chF.def * idF;
  mods.mid *= famF * capF * chF.mid * idF;
  mods.cross = clamp(mods.cross, 0.05, 0.6);
  return mods;
}

/* ---------- tactical matchups ---------- */

export const WIDE_DEF_LABELS = new Set(['LB', 'RB', 'LWB', 'RWB', 'LM', 'RM']);
export const CENTRAL_LABELS = new Set(['CB', 'DM', 'CM']);
export const LEFT_BACKS = new Set(['LB', 'LWB']);
export const RIGHT_BACKS = new Set(['RB', 'RWB']);
export const LEFT_WIDE = new Set(['LM', 'LW', 'LAM']);
export const RIGHT_WIDE = new Set(['RM', 'RW', 'RAM']);

/**
 * What a side looks like on the pitch: pace at the back and up front, technique, aerial strength, long shots,
 * shape (wide/central cover) and how many players are told to attack. Works from a list of
 * { a: attributes, label, role, duty } so it serves both live matches and pre-match scouting.
 */
export function teamProfile(rows) {
  const avg = (pred, f) => {
    const xs = rows.filter((r) => r.a && pred(r)).map((r) => f(r.a));
    return xs.length ? xs.reduce((x, y) => x + y, 0) / xs.length : 10;
  };
  const A = (k) => (a) => a[AI[k]];
  const out = (r) => r.role !== 'GK';
  const prof = {
    defPace: avg((r) => r.role === 'DEF' || r.label === 'LWB' || r.label === 'RWB', A('pace')),
    fwdPace: avg((r) => r.role === 'FWD' || /W$|AM$/.test(r.label), A('pace')),
    tech: avg(out, (a) => (a[AI.passing] + a[AI.firstTouch] + a[AI.composure]) / 3),
    aerialDef: avg((r) => r.role === 'DEF', (a) => (a[AI.heading] + a[AI.strength]) / 2),
    aerialAtt: avg((r) => r.role === 'FWD', (a) => (a[AI.heading] + a[AI.strength]) / 2),
    longShots: avg((r) => r.role === 'MID' || r.role === 'FWD', A('longShots')),
    crossing: avg((r) => WIDE_DEF_LABELS.has(r.label) || /W$|AM$/.test(r.label), A('crossing')),
    wideCover: rows.filter((r) => WIDE_DEF_LABELS.has(r.label)).length,
    central: rows.filter((r) => CENTRAL_LABELS.has(r.label)).length,
    atDuties: rows.filter((r) => out(r) && r.duty === 'At').length,
    deExtra: rows.filter((r) => out(r) && r.duty === 'De' && r.defOnly === false).length,
    flankOverloads: [[LEFT_BACKS, LEFT_WIDE], [RIGHT_BACKS, RIGHT_WIDE]]
      .filter(([backs, wide]) => rows.some((r) => backs.has(r.label) && r.duty === 'At') && rows.some((r) => wide.has(r.label) && r.duty === 'At')).length,
  };
  return prof;
}

/** Rows for teamProfile from a live match side. */
export function matchRows(m, side) {
  const lu = m.lineups[side];
  const slots = FORMATIONS[lu.formation];
  return lu.slots.map((pid, i) => {
    if (!pid) return null;
    const info = m.playerInfo[pid];
    const meta = ROLE_META[slotRole(lu, i)];
    return { a: info && info.a, label: slots[i].label, role: slots[i].role, duty: slotDuty(lu, i), defOnly: meta.duties.length === 1 && meta.duties[0] === 'De' };
  }).filter(Boolean);
}

/** Cached per minute (and per line-up change). */
export function matchProfile(m, side) {
  const lu = m.lineups[side];
  const key = `${m.minute}|${lu.formation}|${lu.slots.join(',')}|${(lu.duties || []).join(',')}|${(lu.roles || []).join(',')}`;
  m.pcache = m.pcache || {};
  if (!m.pcache[side] || m.pcache[side].key !== key) m.pcache[side] = { key, prof: teamProfile(matchRows(m, side)) };
  return m.pcache[side].prof;
}

/**
 * Opponent-dependent effects of a side's tactics, added on top of the flat instruction effects.
 * mods: the side's own modifiers (mutated). Neutral (no change) for a default set-up against a default set-up.
 */
export function applyMatchups(m, side, mods) {
  const opp = other(side);
  const P = matchProfile(m, side);
  const Q = matchProfile(m, opp);
  const lu = m.lineups[side];
  const lo = m.lineups[opp];
  const ins = instrOf(lu);
  const io = instrOf(lo);

  // Duties: two attack duties is neutral. More bodies forward create more, but leave gaps behind.
  const at = P.atDuties;
  mods.chance *= 1 + 0.035 * (Math.min(at, 4) - 2);
  mods.exposed += 0.06 * Math.max(0, at - 2) + 0.1 * Math.max(0, at - 4);
  mods.concede *= 1 + 0.04 * Math.max(0, at - 4);
  // Extra defend duties (beyond players who can only defend) make the side harder to break down, and blunter.
  mods.concede *= 1 - 0.025 * P.deExtra;
  mods.chance *= 1 - 0.015 * P.deExtra;
  // Full-back and winger both bombing on: more width going forward, a hole behind.
  mods.exposed += 0.1 * P.flankOverloads;
  mods.cross += 0.04 * P.flankOverloads;

  // Mentality: committing numbers leaves space for counters.
  if (lu.mentality === 'Attacking') mods.exposed += 0.08;
  if (lu.mentality === 'Defensive') mods.exposed -= 0.06;

  // Defensive line against their pace.
  if (ins.line === 'High') {
    mods.exposed += Math.max(0, Q.fwdPace - P.defPace + 1) * 0.08; // quick forwards run in behind
    mods.concede *= 1 - clamp((P.defPace - Q.fwdPace) * 0.02, 0, 0.12); // against slow ones it squeezes the pitch
  }
  if (ins.line === 'Deep') {
    mods.concede *= 1 + Math.max(0, Q.longShots - 10) * 0.02; // a deep block invites shots from distance
    mods.exposed -= Math.max(0, Q.fwdPace - 12) * 0.02; // …but takes away the space in behind
  }

  // Width against their shape.
  if (ins.width === 'Wide') mods.chance *= 1 + clamp((3 - Q.wideCover) * 0.04, -0.04, 0.12);
  if (ins.width === 'Narrow') mods.chance *= 1 + clamp((5 - Q.central) * 0.03, -0.06, 0.06);
  // Crossing works when your wide men can deliver and their defenders are weak in the air.
  mods.crossEdge = (P.crossing - 10) * 0.006 + (P.aerialAtt - Q.aerialDef) * 0.012;

  // Pressing a technically good side gets played through.
  if (lu.pressing === 'High' && Q.tech > 12) mods.exposed += (Q.tech - 12) * 0.07;
  // Winning the ball high up against poor technicians leads straight to chances.
  const pressLevel = (lu.pressing === 'High' ? 1 : lu.pressing === 'Low' ? -0.5 : 0) + (ins.onLoss === 'Counter-press' ? 0.5 : 0);
  mods.pressGain = pressLevel > 0 ? clamp((11.5 - Q.tech) * 0.09, -0.2, 0.4) * pressLevel : 0;

  // Breaking down a low block: width and long shots help, otherwise it's hard going.
  if (lo.mentality === 'Defensive' && io.line === 'Deep') {
    mods.chance *= 0.93 + (ins.width === 'Wide' ? 0.04 : 0) + Math.max(0, P.longShots - 10) * 0.015;
  }

  mods.counterPace = (P.fwdPace - Q.defPace) * 0.02;
  return mods;
}

/**
 * Chance multiplier in the minute a side has just won the ball. Counter-attacking set-ups only pay off against a side
 * that has left gaps (exposed); pace in behind and a press that wins the ball high up add to it. Neutral = 1.
 */
export function transitionFactor(mA, mD) {
  const gaps = Math.max(0, (mD.exposed || 0) + 0.1);
  return clamp(1 + gaps * 1.4 * (1 + 2 * Math.max(0, mA.counter || 0)) - 0.14 + (mA.counterPace || 0) + (mA.pressGain || 0), 0.6, 2.6);
}

/** How often a side's press wins the ball back from the team in possession (multiplier on the base turnover rate). */
export function turnoverRate(m, def) {
  const att = other(def);
  const ld = m.lineups[def];
  const la = m.lineups[att];
  const press = PRESSING[ld.pressing].turnover - 1 + sideMods(m, def).press;
  const Q = matchProfile(m, att);
  // A press works against poor technicians and is wasted on good ones.
  let eff = clamp(1 + (11.5 - Q.tech) * 0.07, 0.7, 1.4);
  const pass = instrOf(la).passing;
  if (pass === 'Direct') eff *= 0.6; // going long bypasses the press
  if (pass === 'Short') eff *= clamp(1 + (11.5 - Q.tech) * 0.05, 0.85, 1.25); // short passing under pressure needs good feet
  return Math.max(0.4, 1 + press * eff);
}


/* ---------- player instructions ---------- */

/**
 * Individual instructions, stored per player (tactics.pi[playerId]). The first option is the default.
 * attr: the attribute that decides whether the instruction suits him (shown in the drawer).
 */
export const PI_DEFS = {
  shoot: { label: 'Shooting', options: ['Less', 'Normal', 'More'], attr: 'longShots', hint: { Less: 'Works the ball into better positions before shooting.', More: 'Shoots from distance when he sees a chance. Needs good long shots.' } },
  dribble: { label: 'Dribbling', options: ['Less', 'Normal', 'More'], attr: 'dribbling', hint: { Less: 'Keeps it simple and passes early.', More: 'Takes defenders on. Creates chances if he is a good dribbler, loses the ball if not.' } },
  cross: { label: 'Wide play', options: ['Cut inside', 'Normal', 'Cross more'], attr: 'crossing', wideOnly: true, hint: { 'Cut inside': 'Comes inside onto his stronger foot to shoot.', 'Cross more': 'Gets to the byline and crosses at every chance.' } },
  move: { label: 'Movement', options: ['Hold position', 'Normal', 'Get forward'], attr: 'stamina', hint: { 'Hold position': 'Stays in shape: a little more solid, a little less threat.', 'Get forward': 'Joins attacks: more threat, leaves space behind.' } },
  press: { label: 'Closing down', options: ['Less', 'Normal', 'More'], attr: 'workRate', hint: { Less: 'Holds his position instead of chasing. Saves energy.', More: 'Hunts the ball. Wins it back more often but tires faster.' } },
  tackle: { label: 'Tackling', options: ['Stay on feet', 'Normal', 'Harder'], attr: 'tackling', hint: { 'Stay on feet': 'Fewer fouls and cards, slightly easier to get past.', Harder: 'Wins more battles, but gives away more fouls and cards.' } },
};
export const PI_KEYS = Object.keys(PI_DEFS);
export const WIDE_LABELS = new Set(['LB', 'RB', 'LWB', 'RWB', 'LM', 'RM', 'LW', 'RW', 'LAM', 'RAM']);
export const piOf = (lu, pid) => (lu && lu.pi && lu.pi[pid]) || {};
export const piCount = (t, pid) => { const x = piOf(t, pid); return PI_KEYS.filter((k) => x[k] && x[k] !== 'Normal').length + (x.mark ? 1 : 0); };

/** Whether an instruction suits a player, from the attribute that matters for it (1–20). */
export function piSuits(p, key, value) {
  if (!p || !p.at || !PI_DEFS[key] || value === 'Normal') return null;
  const v = p.at[AI[PI_DEFS[key].attr]];
  const wantsHigh = ['More', 'Cross more', 'Get forward', 'Harder', 'Cut inside'].includes(value);
  if (!wantsHigh) return null;
  return v >= 14 ? 'good' : v <= 10 ? 'poor' : 'ok';
}

/** Team-wide effects of everyone's instructions (added in sideMods). */
export function applyPlayerInstructions(m, side, mods) {
  const lu = m.lineups[side];
  if (!lu.pi) return;
  const opp = other(side);
  activeSlots(m, side).forEach((c) => {
    const x = piOf(lu, c.pid);
    const a = m.playerInfo[c.pid] && m.playerInfo[c.pid].a;
    const at = (k) => (a ? a[AI[k]] : 10);
    if (x.dribble === 'More') mods.chance *= 1 + (at('dribbling') - 11) * 0.005;
    if (x.dribble === 'Less') mods.mid *= 1.004;
    if (x.cross === 'Cross more') mods.cross += 0.03 + (at('crossing') - 11) * 0.004;
    if (x.cross === 'Cut inside') mods.cross -= 0.03;
    if (x.move === 'Get forward') { mods.att += 0.006; mods.exposed += 0.035; }
    if (x.move === 'Hold position') { mods.def += 0.005; mods.att -= 0.003; mods.exposed -= 0.025; }
    if (x.press === 'More') mods.press += 0.012 + (at('workRate') - 11) * 0.002;
    if (x.press === 'Less') mods.press -= 0.01;
    if (x.tackle === 'Harder') mods.def += 0.006 + (at('tackling') - 11) * 0.0008;
    if (x.tackle === 'Stay on feet') mods.def -= 0.003;
  });
  // Tight-marking: their danger man is shadowed (his shots become rarer and worse).
  mods.marked = {};
  activeSlots(m, side).forEach((c) => {
    const target = piOf(lu, c.pid).mark;
    if (!target || !activeSlots(m, opp).some((o) => o.pid === target)) return;
    const a = m.playerInfo[c.pid] && m.playerInfo[c.pid].a;
    const marking = a ? (a[AI.marking] * 2 + a[AI.positioning] + a[AI.pace]) / 4 : 10;
    mods.marked[target] = clamp(0.8 - (marking - 10) * 0.035, 0.45, 0.95);
    mods.concede *= 1 - (1 - mods.marked[target]) * 0.08; // their main outlet is shut down
  });
  // 2.27: opposition instructions on individual opponents.
  Object.entries(lu.oi || {}).forEach(([target, kind]) => {
    const def = OI_DEFS[kind];
    if (!def || !activeSlots(m, opp).some((o) => o.pid === target)) return;
    const was = mods.marked[target] || 1;
    mods.marked[target] = Math.min(was, def.marked);
    mods.concede *= 1 - (was - mods.marked[target]) * 0.08;
    if (def.exposed) mods.exposed += def.exposed;
    if (def.press) mods.press += def.press;
  });
}

/** 2.27: what you can tell your players to do against one opponent. */
export const TACTIC_SLOTS = ['A', 'B', 'C'];
export const OI_DEFS = {
  press: { label: 'Close him down', desc: 'Never give him time on the ball. Fewer and worse chances for him; a little more pressing.', marked: 0.88, press: 0.004 },
  tackle: { label: 'Tackle him hard', desc: 'Let him know you are there. He fades, but you foul and get booked more.', marked: 0.84, fouls: 1.12 },
  double: { label: 'Double up on him', desc: 'Two players on him at all times. He barely gets a sniff, but it leaves space elsewhere.', marked: 0.7, exposed: 0.04 },
};

/** 2.27: one-click tactical styles (mentality, pressing and all six team instructions). */
export const STYLES = {
  Gegenpress: { desc: 'Win it back high and fast, attack at speed.', mentality: 'Attacking', pressing: 'High', instr: { tempo: 'Higher', width: 'Normal', passing: 'Mixed', line: 'High', transition: 'Counter', onLoss: 'Counter-press' } },
  'Tiki-taka': { desc: 'Keep the ball, short passes, patient build-up.', mentality: 'Balanced', pressing: 'High', instr: { tempo: 'Slower', width: 'Narrow', passing: 'Short', line: 'High', transition: 'Hold Shape', onLoss: 'Counter-press' } },
  'Counter-attack': { desc: 'Sit deep and break with pace.', mentality: 'Defensive', pressing: 'Medium', instr: { tempo: 'Higher', width: 'Normal', passing: 'Direct', line: 'Deep', transition: 'Counter', onLoss: 'Regroup' } },
  'Wing play': { desc: 'Stretch them and get crosses in.', mentality: 'Balanced', pressing: 'Medium', instr: { tempo: 'Normal', width: 'Wide', passing: 'Mixed', line: 'Normal', transition: 'Balanced', onLoss: 'Balanced' } },
  'Route one': { desc: 'Long balls to the forwards, no messing about.', mentality: 'Balanced', pressing: 'Medium', instr: { tempo: 'Higher', width: 'Normal', passing: 'Direct', line: 'Normal', transition: 'Counter', onLoss: 'Balanced' } },
  'Park the bus': { desc: 'Two banks of four. Do not concede.', mentality: 'Defensive', pressing: 'Low', instr: { tempo: 'Slower', width: 'Narrow', passing: 'Mixed', line: 'Deep', transition: 'Hold Shape', onLoss: 'Regroup' } },
};
/** The style the current tactic matches exactly, if any. */
export function styleOf(t) {
  const ins = { ...DEFAULT_INSTR, ...(t.instr || {}) };
  return Object.keys(STYLES).find((k) => { const st = STYLES[k]; return st.mentality === t.mentality && st.pressing === t.pressing && Object.entries(st.instr).every(([key, v]) => ins[key] === v); }) || null;
}

/** 2.27: match plans: what the user's side does automatically when the score and the clock say so. */
export const PLAN_WHEN = { losing: 'If we are losing', drawing: 'If it is level', winning: 'If we are winning', winningBy1: 'If we lead by one' };
export const PLAN_DO = {
  chase: { label: 'Push for a goal', patch: { mentality: 'Attacking', instr: { tempo: 'Higher', onLoss: 'Counter-press' } } },
  allout: { label: 'All-out attack', patch: { mentality: 'Attacking', instr: { tempo: 'Higher', onLoss: 'Counter-press', line: 'High' }, forward: 'Aggressive' } },
  hold: { label: 'Protect the lead', patch: { mentality: 'Defensive', instr: { tempo: 'Slower', line: 'Deep', transition: 'Hold Shape', onLoss: 'Regroup' } } },
  keep: { label: 'Keep the ball', patch: { mentality: 'Balanced', instr: { tempo: 'Slower', passing: 'Short' } } },
};
export function userMatchPlans(m) {
  SIDES.forEach((side) => {
    const lu = m.lineups[side];
    if (!lu.isUser || !lu.plans || !lu.plans.length) return;
    const diff = m.score[side] - m.score[other(side)];
    lu.plansFired = lu.plansFired || [];
    lu.plans.forEach((pl, i) => {
      if (lu.plansFired.includes(i) || m.minute < pl.from || !PLAN_DO[pl.do]) return;
      const ok = pl.when === 'losing' ? diff < 0 : pl.when === 'drawing' ? diff === 0 : pl.when === 'winning' ? diff > 0 : pl.when === 'winningBy1' ? diff === 1 : false;
      if (!ok) return;
      lu.plansFired.push(i);
      const pa = PLAN_DO[pl.do].patch;
      lu.mentality = pa.mentality;
      lu.instr = { ...instrOf(lu), ...pa.instr };
      if (pa.forward) lu.setPieces = { ...spOf(lu), forward: pa.forward };
      pushEvent(m, 'tactic', side, `Match plan: ${PLAN_WHEN[pl.when].toLowerCase()} after ${pl.from}', ${m.names[side]} ${PLAN_DO[pl.do].label.toLowerCase()}.`);
    });
  });
}

/** How a player's own instructions change his share of the shots, and how good they are. */
export function piShotWeight(lu, pid, label) {
  const x = piOf(lu, pid);
  let w = 1;
  if (x.shoot === 'More') w *= 1.6;
  if (x.shoot === 'Less') w *= 0.55;
  if (x.cross === 'Cut inside' && WIDE_LABELS.has(label)) w *= 1.35;
  if (x.dribble === 'More') w *= 1.1;
  return w;
}

/** Computer managers: simple instructions that suit their players. */
export function aiPlayerInstructions(m, side) {
  const lu = m.lineups[side];
  const pi = {};
  const slots = FORMATIONS[lu.formation];
  activeSlots(m, side).forEach((c) => {
    const a = m.playerInfo[c.pid] && m.playerInfo[c.pid].a;
    if (!a) return;
    const x = {};
    if (a[AI.longShots] >= 15 && c.role !== 'DEF') x.shoot = 'More';
    if (a[AI.dribbling] >= 15 && c.role !== 'DEF') x.dribble = 'More';
    if (WIDE_LABELS.has(slots[c.i].label) && a[AI.crossing] >= 15) x.cross = 'Cross more';
    if (a[AI.aggression] >= 16 && a[AI.tackling] >= 13) x.tackle = 'Harder';
    if (Object.keys(x).length) pi[c.pid] = x;
  });
  // Shadow the opponent's most dangerous forward with the best marker, when it's a clear mismatch.
  const opp = other(side);
  const danger = activeSlots(m, opp).filter((c) => c.role === 'FWD')
    .map((c) => ({ pid: c.pid, v: effRating(m, c.pid, 'FWD') })).sort((x, y) => y.v - x.v)[0];
  const marker = activeSlots(m, side).filter((c) => c.role === 'DEF' || c.role === 'MID')
    .map((c) => ({ pid: c.pid, mk: (m.playerInfo[c.pid].a || [])[AI.marking] || 10 })).sort((x, y) => y.mk - x.mk)[0];
  const level = activeSlots(m, opp).filter((c) => c.role === 'FWD').map((c) => effRating(m, c.pid, 'FWD'));
  if (danger && marker && marker.mk >= 14 && level.length && danger.v >= level.reduce((x, y) => x + y, 0) / level.length + 4) {
    pi[marker.pid] = { ...(pi[marker.pid] || {}), mark: danger.pid };
  }
  return pi;
}

/* ---------- expected goals (xG) ---------- */

/** Typical chance quality of each kind of shot (calibrated to the engine). */
export const XG_BASE = { open: 0.12, counter: 0.13, header: 0.12, setpiece: 0.14, fk: 0.11, pen: 0.68 };
export const XG_KIND_LABEL = { open: 'Open play', counter: 'Counter-attack', header: 'Header from a cross', setpiece: 'Set piece', fk: 'Direct free kick', pen: 'Penalty' };

/**
 * xG for a shot: half the true scoring chance in this situation, half the typical chance for that kind of shot
 * (so it rates the chance, not the finisher). Also places the shot on the pitch: d = metres from goal, a = angle.
 */
export function makeShot(kind, pTrue, quality = 1) {
  const xg = Math.round(clamp(kind === 'pen' ? 0.5 * pTrue + 0.5 * XG_BASE.pen : pTrue * 0.85 + (XG_BASE[kind] || 0.1) * 0.15 * quality, 0.01, 0.95) * 100) / 100;
  let d;
  let a;
  if (kind === 'pen') { d = 11; a = 0; } else if (kind === 'fk') { d = rand(18, 28); a = rand(-28, 28); } else if (kind === 'header') {
    d = clamp(5 + (0.35 - xg) * 30 + rand(-2, 2), 4, 16); a = rand(-35, 35);
  } else {
    d = clamp(6 + (0.32 - xg) * 62 + rand(-3, 3), 5, 32);
    a = rand(-1, 1) * (d < 12 ? 42 : 28);
  }
  return { xg, k: kind, d: Math.round(d * 10) / 10, a: Math.round(a) };
}

/**
 * How good this particular chance is compared with a typical one of its kind (tap-in vs. hopeful effort).
 * Average 1, so it changes the spread of chances, not how many goals are scored.
 */
export function chanceQuality() {
  const u = Math.max(1e-6, Math.random());
  const z = Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * Math.random());
  return Math.exp(0.6 * z - 0.18);
}

/** Chance of each number of goals from a list of shots' xG (Poisson-binomial). */
export function goalDistribution(xgs) {
  let dist = [1];
  xgs.forEach((p) => {
    const next = new Array(dist.length + 1).fill(0);
    dist.forEach((v, k) => { next[k] += v * (1 - p); next[k + 1] += v * p; });
    dist = next;
  });
  return dist;
}

/** Expected points for each side from the chances in a match. */
export function expectedPoints(xgHome, xgAway) {
  const h = goalDistribution(xgHome);
  const a = goalDistribution(xgAway);
  let win = 0;
  let draw = 0;
  h.forEach((ph, i) => a.forEach((pa, j) => { if (i > j) win += ph * pa; else if (i === j) draw += ph * pa; }));
  const loss = Math.max(0, 1 - win - draw);
  return { home: Math.round((3 * win + draw) * 100) / 100, away: Math.round((3 * loss + draw) * 100) / 100, win, draw, loss };
}

/** Every shot in a match (from its events), in order. */
export const matchShots = (events) => events.filter((e) => e.shot && (e.type === 'goal' || e.type === 'save' || e.type === 'miss'));

/* ---------- set pieces ---------- */

export const SET_PIECE_DEFAULTS = { corners: 'Mixed', forward: 'Balanced', marking: 'Mixed', cornerTaker: null, fkTaker: null, penTaker: null, fk: 'Mixed' };
/** 2.27: free kicks in range: shoot, cross or mix it up. Share of direct shots (Mixed keeps the old 45%). */
export const FK_ROUTINES = {
  Shoot: { direct: 0.8, desc: 'Your free-kick taker goes for goal whenever he can. Best with a specialist.' },
  Mixed: { direct: 0.45, desc: 'Sometimes a shot, sometimes a cross: hard to read.' },
  Cross: { direct: 0.1, desc: 'Delivered into the box for your headers. Best with tall players.' },
};
export const CORNER_ROUTINES = {
  'Near post': 'Whipped to the near post for a runner to flick on. Hard for man-markers to track.',
  Mixed: 'A bit of everything, so they can\'t prepare for it.',
  'Far post': 'Floated to the back post for your best header. Zonal marking struggles with it.',
  Short: 'Played short and worked into a shooting chance. Good when you lack height.',
};
export const SP_FORWARD = {
  Cautious: { label: 'Cautious', desc: 'Defenders stay back: fewer headers, safe from counters.', defenders: 0, threat: 0.85, counter: 0.04 },
  Balanced: { label: 'Balanced', desc: 'Your best header from defence goes up.', defenders: 1, threat: 1, counter: 0.07 },
  Aggressive: { label: 'Aggressive', desc: 'Both centre-backs go up: more threat, open to counters.', defenders: 2, threat: 1.18, counter: 0.24 },
};
export const SP_MARKING = {
  Zonal: 'Defenders guard areas. Strong at the near post, weaker at the far post.',
  Mixed: 'A mix of zones and markers.',
  'Man-marking': 'Each marker follows a man. Good when your markers are strong, but near-post runs lose them.',
};
/** How each corner routine fares against each way of defending it (header-win chance). */
export const ROUTINE_VS_MARKING = {
  'Near post': { Zonal: -0.05, Mixed: 0, 'Man-marking': 0.06 },
  'Far post': { Zonal: 0.05, Mixed: 0, 'Man-marking': -0.04 },
  Short: { Zonal: 0.04, Mixed: 0, 'Man-marking': -0.02 },
};
export const spOf = (t) => ({ ...SET_PIECE_DEFAULTS, ...((t && t.setPieces) || {}) });

/** Set-piece skill (1–20) of a player for corners, free kicks or penalties. */
export function spSkill(a, kind) {
  if (!a) return 10;
  if (kind === 'corner') return (a[AI.crossing] * 2 + a[AI.passing] + a[AI.vision]) / 4;
  if (kind === 'fk') return (a[AI.longShots] * 2 + a[AI.finishing] + a[AI.composure]) / 4;
  return (a[AI.penalties] * 2 + a[AI.composure]) / 3;
}
export const SP_TAKER_KEY = { corner: 'cornerTaker', fk: 'fkTaker', pen: 'penTaker' };

/** The chosen taker if he's on the pitch, otherwise the best one available. */
export function spTaker(m, side, kind) {
  const lu = m.lineups[side];
  const on = activeSlots(m, side).filter((c) => c.role !== 'GK');
  if (!on.length) return null;
  const chosen = spOf(lu)[SP_TAKER_KEY[kind]];
  const c = chosen && on.find((x) => x.pid === chosen);
  if (c) return c;
  return on.slice().sort((x, y) => spSkill(m.playerInfo[y.pid] && m.playerInfo[y.pid].a, kind) - spSkill(m.playerInfo[x.pid] && m.playerInfo[x.pid].a, kind))[0];
}

export const aerialOf = (a) => (a ? (a[AI.heading] * 2 + a[AI.strength]) / 3 : 10);

/** A delivered set piece (corner or wide free kick): who wins the header, and what happens next. */
export function resolveDelivery(m, att, def, S, kind, taker) {
  const la = m.lineups[att];
  const ld = m.lineups[def];
  const spA = spOf(la);
  const spD = spOf(ld);
  const fwd = SP_FORWARD[spA.forward] || SP_FORWARD.Balanced;
  let routine = spA.corners;
  if (routine === 'Mixed') routine = Math.random() < 0.5 ? 'Near post' : 'Far post';
  if (kind === 'fk' && routine === 'Short') routine = 'Far post';
  const info = (pid) => m.playerInfo[pid] || {};
  const A = (pid, k) => (info(pid).a ? info(pid).a[AI[k]] : 10);

  if (routine === 'Short') {
    // Worked short: becomes an ordinary chance from the edge of the box, without the aerial lottery.
    if (Math.random() < 0.42) resolveChance(m, att, def, S, att, { setPiece: kind, ground: true });
    return;
  }

  // Who's in the box: forwards and midfielders, plus the defenders sent up.
  const outfield = activeSlots(m, att).filter((c) => c.role !== 'GK' && c.pid !== taker.pid);
  const defs = outfield.filter((c) => c.role === 'DEF').sort((x, y) => aerialOf(info(y.pid).a) - aerialOf(info(x.pid).a)).slice(0, fwd.defenders);
  const box = [...outfield.filter((c) => c.role !== 'DEF'), ...defs];
  if (!box.length) return;
  const targetW = (c) => {
    const a = info(c.pid).a;
    const base = routine === 'Near post' ? (a ? (a[AI.heading] + a[AI.agility] + a[AI.pace]) / 3 : 10) : aerialOf(a);
    return Math.pow(base, 3);
  };
  const target = weightedPick(box, targetW);
  const ta = info(target.pid).a;
  const attAerial = routine === 'Near post' ? (ta ? (ta[AI.heading] + ta[AI.agility] + ta[AI.pace]) / 3 : 10) : aerialOf(ta);

  // The defence: zonal relies on aerial strength (and the keeper), man-marking on the best marker.
  const dOut = activeSlots(m, def).filter((c) => c.role !== 'GK');
  const gk = activeSlots(m, def).find((c) => c.role === 'GK');
  const zonal = dOut.map((c) => aerialOf(info(c.pid).a)).sort((x, y) => y - x).slice(0, 5);
  const zonalScore = (zonal.length ? zonal.reduce((x, y) => x + y, 0) / zonal.length : 10) * 0.85 + (gk ? A(gk.pid, 'aerial') : 10) * 0.15;
  const marker = dOut.slice().sort((x, y) => (A(y.pid, 'marking') + aerialOf(info(y.pid).a)) - (A(x.pid, 'marking') + aerialOf(info(x.pid).a)))[0];
  const manScore = marker ? (A(marker.pid, 'marking') + aerialOf(info(marker.pid).a)) / 2 - (fwd.defenders >= 2 ? 0.8 : 0) : 10;
  const defScore = spD.marking === 'Zonal' ? zonalScore : spD.marking === 'Man-marking' ? manScore : (zonalScore + manScore) / 2;

  const delivery = spSkill(info(taker.pid).a, 'corner');
  const winP = clamp(
    (0.25 + (attAerial - defScore) * 0.035 + (delivery - 11) * 0.015 + ((ROUTINE_VS_MARKING[routine] || {})[spD.marking] || 0)) * fwd.threat * (kind === 'fk' ? 0.85 : 1),
    0.06, 0.55,
  );
  const tName = info(target.pid).short;
  if (Math.random() >= winP) {
    // Cleared. With bodies forward, a quick break can follow.
    const counterP = fwd.counter * (1 + Math.max(0, (S[def].mods && S[def].mods.counter) || 0));
    if (Math.random() < counterP) resolveChance(m, def, att, S, att, { fromSetPiece: true });
    else if (Math.random() < 0.3) {
      const ev = pushEvent(m, 'play', def, `${marker ? info(marker.pid).short : m.names[def]} heads the ${kind === 'fk' ? 'free kick' : 'corner'} clear.`, { playerId: marker ? marker.pid : null });
      if (marker) addRating(m, ev, marker.pid, 0.1);
    }
    m.possession = def;
    return;
  }
  // Won the header.
  m.stats.shots[att] += 1;
  const head = ta ? (ta[AI.heading] * 2 + ta[AI.strength] + ta[AI.composure]) / 4 : 10;
  const spPrep = m.prep && m.prep[att] ? m.prep[att].sp || 0 : 0; // 2.21: rehearsed set pieces (absent = no change)
  const onTarget = clamp(0.38 + (head - 11) * 0.025 + spPrep, 0.22, 0.6 + spPrep);
  const gr = gk ? (A(gk.pid, 'reflexes') * 2 + A(gk.pid, 'aerial')) / 3 : 6;
  const quality = chanceQuality();
  const goalP = clamp(0.3 * Math.pow((5 + 4.5 * head) / (5 + 4.5 * gr), 1.3) * quality, 0.03, 0.85);
  const tag = { setPiece: kind, buildUp: 'attack', shot: makeShot('setpiece', onTarget * goalP, quality) };
  const where = routine === 'Near post' ? 'flicks it goalwards at the near post' : 'rises at the back post';
  if (Math.random() >= onTarget) {
    pushEvent(m, 'miss', att, `${tName} ${where} — just over!`, { playerId: target.pid, bigChance: false, ...tag });
    m.possession = def;
    return;
  }
  m.stats.onTarget[att] += 1;
  if (Math.random() < goalP) {
    m.score[att] += 1;
    m.goals.push({ pid: target.pid, assistId: taker.pid, side: att, minute: m.minute, setPiece: kind });
    const ev = pushEvent(m, 'goal', att, `GOAL! ${tName} ${routine === 'Near post' ? 'flicks a near-post header in' : 'powers a header in at the back post'} from ${info(taker.pid).short}'s ${kind === 'fk' ? 'free kick' : 'corner'}. ${m.shorts.home} ${m.score.home}-${m.score.away} ${m.shorts.away}`, { playerId: target.pid, assistId: taker.pid, ...tag });
    addRating(m, ev, target.pid, rand(1.0, 1.3));
    addRating(m, ev, taker.pid, 0.5);
    activeSlots(m, def).forEach((c) => { const pos = info(c.pid).position; if (pos === 'GK' || pos === 'DEF') addRating(m, ev, c.pid, -0.3); });
    m.possession = def;
  } else {
    const ev = pushEvent(m, 'save', att, `${tName} ${where} — ${gk ? info(gk.pid).short : 'the keeper'} saves!`, { playerId: target.pid, keeperId: gk ? gk.pid : null, ...tag });
    if (gk) addRating(m, ev, gk.pid, 0.3);
    m.possession = def;
  }
}

export function resolveCorner(m, att, def, S) {
  if (m.spDepth) return;
  m.spDepth = true;
  m.stats.corners = m.stats.corners || { home: 0, away: 0 };
  m.stats.corners[att] += 1;
  const taker = spTaker(m, att, 'corner');
  if (taker) {
    pushEvent(m, 'corner', att, `Corner to ${m.names[att]}. ${m.playerInfo[taker.pid].short} to take.`, { playerId: taker.pid });
    resolveDelivery(m, att, def, S, 'corner', taker);
  }
  m.spDepth = false;
}

/** A free kick in a dangerous area: shot direct by the free-kick taker, or delivered into the box. */
export function resolveFreeKick(m, att, def, S) {
  if (m.spDepth) return;
  m.spDepth = true;
  const direct = Math.random() < (FK_ROUTINES[spOf(m.lineups[att]).fk] || FK_ROUTINES.Mixed).direct; // 2.27: same draw, routine sets the odds
  const taker = spTaker(m, att, direct ? 'fk' : 'corner');
  if (taker) {
    const name = m.playerInfo[taker.pid].short;
    pushEvent(m, 'freekick', att, direct ? `Free kick to ${m.names[att]} within shooting range. ${name} stands over it.` : `Free kick to ${m.names[att]} out wide. ${name} will deliver.`, { playerId: taker.pid });
    if (!direct) resolveDelivery(m, att, def, S, 'fk', taker);
    else {
      const a = m.playerInfo[taker.pid].a;
      const skill = spSkill(a, 'fk');
      const gk = activeSlots(m, def).find((c) => c.role === 'GK');
      const ga = gk && m.playerInfo[gk.pid].a;
      const gr = ga ? (ga[AI.reflexes] * 2 + ga[AI.handling]) / 3 : 6;
      m.stats.shots[att] += 1;
      const fkPrep = m.prep && m.prep[att] ? m.prep[att].sp || 0 : 0; // 2.21
      const fkOn = clamp(0.3 + (skill - 11) * 0.03 + fkPrep, 0.12, 0.55 + fkPrep);
      const fkQ = chanceQuality();
      const fkGoal = clamp(0.24 * Math.pow((5 + 4.5 * skill) / (5 + 4.5 * gr), 1.6) * fkQ, 0.02, 0.7);
      const tag = { setPiece: 'fk', buildUp: 'attack', shot: makeShot('fk', fkOn * fkGoal, fkQ) };
      if (Math.random() >= fkOn) {
        pushEvent(m, 'miss', att, `${name}'s free kick ${pick(['clips the top of the wall', 'curls just wide', 'sails over the bar'])}.`, { playerId: taker.pid, ...tag });
        m.possession = def;
      } else {
        m.stats.onTarget[att] += 1;
        if (Math.random() < fkGoal) {
          m.score[att] += 1;
          m.goals.push({ pid: taker.pid, assistId: null, side: att, minute: m.minute, setPiece: 'fk' });
          const ev = pushEvent(m, 'goal', att, `GOAL! ${name} curls the free kick over the wall and in! ${m.shorts.home} ${m.score.home}-${m.score.away} ${m.shorts.away}`, { playerId: taker.pid, ...tag });
          addRating(m, ev, taker.pid, rand(1.1, 1.5));
          if (gk) addRating(m, ev, gk.pid, -0.3);
        } else {
          const ev = pushEvent(m, 'save', att, `${name} bends the free kick towards the corner — ${gk ? m.playerInfo[gk.pid].short : 'the keeper'} tips it away!`, { playerId: taker.pid, keeperId: gk ? gk.pid : null, ...tag });
          if (gk) addRating(m, ev, gk.pid, 0.3);
        }
        m.possession = def;
      }
    }
  }
  m.spDepth = false;
}

/** Set-piece plan for a computer-managed side (P = own profile, Q = opponent's). */
export function aiSetPieces(P, Q, diff) {
  const corners = P.aerialAtt >= Q.aerialDef + 1.5 ? 'Far post' : Q.aerialDef >= P.aerialAtt + 2 ? 'Short' : 'Mixed';
  const forward = Q.fwdPace >= 14 ? 'Cautious' : diff >= 6 ? 'Aggressive' : 'Balanced';
  const marking = P.aerialDef >= Q.aerialAtt + 1.5 ? 'Zonal' : 'Mixed';
  return { corners, forward, marking };
}

/* ---------- AI managers: game plans ---------- */

/**
 * How a computer manager sets up against one particular opponent. P = own profile, Q = opponent's,
 * diff = own XI level minus theirs (home advantage included). Deterministic, so scouting can predict it.
 */
export function aiPlan(P, Q, diff, clubPressing = 'Medium') {
  const instr = { ...DEFAULT_INSTR };
  const mentality = diff >= 6 ? 'Attacking' : diff <= -6 ? 'Defensive' : 'Balanced';
  let pressing = Q.tech <= 10.5 ? 'High' : Q.tech >= 13 ? 'Low' : clubPressing;
  if (pressing === 'High') instr.onLoss = 'Counter-press';
  if (Q.fwdPace >= P.defPace + 2) instr.line = 'Deep';
  else if (diff >= 4 && P.defPace >= Q.fwdPace + 1) instr.line = 'High';
  if (P.fwdPace >= Q.defPace + 2) { instr.passing = 'Direct'; instr.transition = 'Counter'; } else if (P.tech >= 12.5) instr.passing = 'Short';
  if (diff <= -4) {
    instr.transition = 'Counter';
    if (instr.line === 'Normal') instr.line = 'Deep';
    if (pressing !== 'High') instr.onLoss = 'Regroup';
  }
  if (diff >= 4) instr.tempo = 'Higher';
  if (Q.wideCover <= 2 || Q.aerialDef <= 9.5) instr.width = 'Wide';
  else if (Q.central <= 4 && P.tech >= 12) instr.width = 'Narrow';
  if (pressing === 'High' && Q.tech > 12) pressing = 'Medium';
  return { mentality, pressing, instr };
}

/** Rows for teamProfile from a club's likely XI (scouting) — the user's own XI is taken as set. */
export function likelyXI(state, clubId) {
  const club = state.clubs[clubId];
  const t = club.tactics;
  const isUser = clubId === state.userClubId;
  const lineup = isUser ? t.lineup.slice(0, 11) : autoSelectLineup(getSquad(state, clubId), t.formation).lineup;
  const lu = { formation: t.formation, roles: isUser ? t.roles || [] : [], duties: isUser ? t.duties || [] : [] };
  const rows = lineup.map((pid, i) => {
    const p = pid && state.players[pid];
    if (!p) return null;
    const slot = FORMATIONS[t.formation][i];
    const meta = ROLE_META[slotRole(lu, i)];
    return { p, a: p.at, label: slot.label, role: slot.role, duty: slotDuty(lu, i), defOnly: meta.duties.length === 1 && meta.duties[0] === 'De', rating: slotRatingFor(p, slot, slotRole(lu, i)) };
  }).filter(Boolean);
  const level = rows.length ? rows.reduce((x, r) => x + r.rating, 0) / rows.length : 50;
  return { rows, level, prof: teamProfile(rows) };
}

/** The plan a computer-managed opponent is likely to use against you (shown in the opposition report). */
export function predictAiPlan(state, oppId, isOppHome) {
  const me = likelyXI(state, oppId);
  const them = likelyXI(state, state.userClubId);
  const diff = me.level - them.level + (isOppHome ? 2 : -1);
  const mgr = state.clubs[oppId].manager;
  return { ...personaAdjust(aiPlan(me.prof, them.prof, diff, state.clubs[oppId].tactics.pressing), mgr ? mgr.persona : null, diff), me, them, diff };
}

/** Live: AI sides react to the score — chase the game when behind, shut up shop when narrowly ahead late on. */
export function aiInGameTactics(m) {
  if (m.minute < 60 || m.minute % 5 !== 0) return;
  SIDES.forEach((side) => {
    const lu = m.lineups[side];
    if (lu.isUser) return;
    const diff = m.score[side] - m.score[other(side)];
    const late = m.minute >= 75;
    let mode = null;
    if (diff < 0 && (late || diff <= -2 || m.minute >= 65)) mode = late ? 'allout' : 'chase';
    else if (diff === 1 && late) mode = 'hold';
    if (!mode || lu.aiMode === mode) return;
    lu.aiMode = mode;
    const ins = instrOf(lu);
    if (mode === 'chase' || mode === 'allout') {
      lu.mentality = 'Attacking';
      lu.instr = { ...ins, tempo: 'Higher', onLoss: 'Counter-press', line: mode === 'allout' ? 'High' : ins.line === 'Deep' ? 'Normal' : ins.line };
      if (mode === 'allout') lu.setPieces = { ...spOf(lu), forward: 'Aggressive' };
      if (mode === 'allout') lu.duties = FORMATIONS[lu.formation].map((s, i) => (ROLE_META[slotRole(lu, i)].duties.includes('At') && s.role !== 'DEF' ? 'At' : slotDuty(lu, i)));
      pushEvent(m, 'tactic', side, mode === 'allout' ? `${m.names[side]} throw everyone forward in search of a goal.` : `${m.names[side]} switch to a more attacking approach.`);
    } else {
      lu.mentality = 'Defensive';
      lu.instr = { ...ins, tempo: 'Slower', line: 'Deep', transition: 'Hold Shape', onLoss: 'Regroup' };
      pushEvent(m, 'tactic', side, `${m.names[side]} drop deep to protect their lead.`);
    }
  });
}

/** Each season: computer managers pick the formation that suits their squad best. */
export function aiChooseFormations(d) {
  Object.values(d.clubs).forEach((c) => {
    if (c.id === d.userClubId) return;
    const squad = getSquad(d, c.id);
    if (squad.length < 11) return;
    let best = null;
    Object.keys(FORMATIONS).forEach((f) => {
      const lu = autoSelectLineup(squad, f).lineup;
      const sum = lu.reduce((t, pid, i) => t + (pid && d.players[pid] ? slotRatingFor(d.players[pid], FORMATIONS[f][i]) : 0), 0) + (f === c.tactics.formation ? 3 : 0);
      if (!best || sum > best.sum) best = { f, sum };
    });
    if (best) c.tactics.formation = best.f;
  });
}

/* ---------- personalities ---------- */

/** Hidden personality: [professionalism, ambition, loyalty, temperament], each 1–20. */
export const PERS = { prof: 0, amb: 1, loy: 2, temp: 3 };
export const randomPersonality = () => [0, 0, 0, 0].map(() => clamp(Math.round(10 + rand(-6, 6) + rand(-3, 3)), 1, 20));
export function personalityLabel(p) {
  const x = p.pers;
  if (!x) return 'Balanced';
  if (x[0] >= 17 && x[3] >= 13) return 'Model Professional';
  if (x[0] >= 15) return 'Professional';
  if (x[3] <= 5) return 'Temperamental';
  if (x[1] >= 16 && x[2] <= 8) return 'Ambitious';
  if (x[2] >= 16) return 'Loyal';
  if (x[0] <= 6) return 'Casual';
  if (x[1] >= 15) return 'Driven';
  return 'Balanced';
}
export const PERSONALITY_TEXT = {
  'Model Professional': 'Trains hard every day and keeps calm. Develops fastest.',
  Professional: 'Dedicated to improving. Develops faster than most.',
  Temperamental: 'Takes setbacks badly: morale drops quickly when things go wrong.',
  Ambitious: 'Wants to play at the highest level. Asks for more money and loses patience quickly.',
  Loyal: 'Committed to the club. Accepts fair contracts and is slow to ask to leave.',
  Casual: 'Not the hardest worker. Develops more slowly.',
  Driven: 'Wants to win and to be paid like a winner.',
  Balanced: 'No strong traits either way.',
};
export const persVal = (p, key) => (p.pers ? p.pers[PERS[key]] : 10);

/** Gives players from older saves (or database imports) nationality, detailed positions and a personality. */
export function ensurePlayerExtras(s) {
  const surnameNation = {};
  Object.entries(NAME_POOLS).forEach(([code, [, lasts]]) => lasts.forEach((l) => { if (!surnameNation[l]) surnameNation[l] = code; }));
  Object.values(s.players || {}).forEach((p) => {
    if (!p.nation) {
      const last = p.name.split(' ').slice(1).join(' ');
      const club = p.clubId && s.clubs[p.clubId];
      p.nation = surnameNation[last] || (club ? divNation(club.division || 1) : 'RSA');
    }
    if (!p.dpos || !DPOS[p.dpos] || DPOS[p.dpos].group !== p.position) assignDpos(p);
    if (!Array.isArray(p.pers) || p.pers.length !== 4) p.pers = randomPersonality();
    if (typeof p.caps !== 'number') { p.caps = 0; p.intGoals = 0; }
  });
}

/** Picks a detailed position that suits the player's attributes (or randomly), plus sometimes a second one. */
export function assignDpos(p) {
  const opts = DPOS_BY_GROUP[p.position] || [['CM', 1]];
  if (p.at && opts.length > 1) {
    const score = (dp) => Object.entries(DPOS_STYLE[dp]).reduce((t, [k, w]) => t + w * p.at[AI[k]], 0) + rand(0, 3);
    p.dpos = opts.map(([dp]) => dp).sort((a, b) => score(b) - score(a))[0];
  } else {
    let r = Math.random();
    p.dpos = (opts.find(([, w]) => (r -= w) <= 0) || opts[0])[0];
  }
  p.dalt = Math.random() < 0.45 && DPOS_ADJ[p.dpos].length ? [pick(DPOS_ADJ[p.dpos])] : [];
}
