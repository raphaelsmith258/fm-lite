// FM-Lite · game/chemistry.js — player partnerships (2.57). See ARCHITECTURE.md.
// Neighbouring players on the pitch (centre-back pairs, full-back + winger, midfield pairs, striker + supplier)
// build a link from 0 to 100: time together at the club, and faster, games played side by side. Each unit's links
// give defence, midfield and attack a small lift (or a small cost when the partnerships are new).
// Every club uses the same formula. Your club counts the games it really plays together (state.chem); for other
// clubs those games are estimated from how long the two have been team-mates.
import { FORMATIONS } from './config.js';

export const CHEM = {
  PER_DAY: 0.12, // link per day as team-mates
  PER_GAME: 5, // link per game started side by side
  AI_GAMES_PER_WEEK: 0.85, // estimated games together per week for other clubs
  PRE_CAREER_DAYS: 300, // players already at a club when the career starts have been team-mates this long
  NEIGHBOUR: 0.45, // slot distance that counts as playing next to each other
  MIN_F: 0.975, MAX_F: 1.02, // unit multiplier from chemistry 0 → 100
  NEW_LINK: 30, // a pair we know nothing about (shouldn't happen in a match)
};

const dayIdx = (season, day) => season * 400 + day;
const nowIdx = (s) => dayIdx(s.calendar.season, s.calendar.day);
/** When a player joined his current club (players there before the career count as long-standing). */
export function joinedIdx(p) {
  if (p && p.lastTransfer && p.lastTransfer.season) return dayIdx(p.lastTransfer.season, p.lastTransfer.day || 1);
  return dayIdx(1, 1) - CHEM.PRE_CAREER_DAYS;
}
export const pairKey = (a, b) => (a < b ? `${a}|${b}` : `${b}|${a}`);

/** Games two players have started together: recorded for your club, estimated for others. */
export function gamesTogether(s, clubId, a, b) {
  const pa = s.players[a]; const pb = s.players[b];
  if (!pa || !pb) return 0;
  const since = Math.max(joinedIdx(pa), joinedIdx(pb));
  const careerStart = dayIdx(1, 1);
  if (clubId === s.userClubId && s.chem && s.chem.clubId === clubId) {
    const pre = Math.max(0, careerStart - since); // shared time before you arrived
    return (s.chem.g[pairKey(a, b)] || 0) + (pre / 7) * CHEM.AI_GAMES_PER_WEEK;
  }
  return (Math.max(0, nowIdx(s) - since) / 7) * CHEM.AI_GAMES_PER_WEEK;
}

/** The link between two players (0–100). */
export function linkValue(s, clubId, a, b) {
  const pa = s.players[a]; const pb = s.players[b];
  if (!pa || !pb) return CHEM.NEW_LINK;
  const days = Math.max(0, nowIdx(s) - Math.max(joinedIdx(pa), joinedIdx(pb)));
  return Math.max(0, Math.min(100, days * CHEM.PER_DAY + gamesTogether(s, clubId, a, b) * CHEM.PER_GAME));
}

/** Which formation slots play next to each other, with the unit each pair belongs to. Cached per formation. */
const NB = {};
export function neighbourPairs(formation) {
  if (NB[formation]) return NB[formation];
  const slots = FORMATIONS[formation] || [];
  const out = [];
  for (let i = 0; i < slots.length; i += 1) {
    for (let j = i + 1; j < slots.length; j += 1) {
      const a = slots[i]; const b = slots[j];
      const dist = Math.hypot((a.x - b.x) * 1.6, a.y - b.y);
      if (dist > CHEM.NEIGHBOUR) continue;
      const roles = [a.role, b.role];
      const unit = roles.includes('FWD') ? 'att' : roles.every((r) => r === 'DEF' || r === 'GK') ? 'def' : roles.includes('DEF') || roles.includes('GK') ? 'defmid' : 'mid';
      out.push({ i, j, unit });
    }
  }
  NB[formation] = out;
  return out;
}

/**
 * Chemistry of a lineup: { overall, def, mid, att (0–100), pairs: [{ i, j, a, b, v, unit }] }.
 * `link(a, b)` gives a pair's value (from the state, or a match's cached values).
 */
export function chemistryOf(formation, slots, link) {
  const pairs = [];
  const sum = { def: 0, mid: 0, att: 0 }; const n = { def: 0, mid: 0, att: 0 };
  neighbourPairs(formation).forEach((p) => {
    const a = slots[p.i]; const b = slots[p.j];
    if (!a || !b) return;
    const v = link(a, b);
    pairs.push({ ...p, a, b, v });
    const units = p.unit === 'defmid' ? ['def', 'mid'] : [p.unit];
    units.forEach((u) => { sum[u] += v; n[u] += 1; });
  });
  const avg = (u) => (n[u] ? sum[u] / n[u] : 70);
  const all = pairs.length ? pairs.reduce((t, p) => t + p.v, 0) / pairs.length : 70;
  return { overall: all, def: avg('def'), mid: avg('mid'), att: avg('att'), pairs };
}

/** A unit's chemistry (0–100) as a strength multiplier. */
export const chemFactor = (c) => CHEM.MIN_F + (CHEM.MAX_F - CHEM.MIN_F) * Math.max(0, Math.min(100, c)) / 100;

/** A club's chemistry for its current tactic. */
export function clubChemistry(s, clubId, formation, slots) {
  return chemistryOf(formation, slots, (a, b) => linkValue(s, clubId, a, b));
}

/** After one of your matches: neighbours who both played most of it count one more game together. */
export function recordGamesTogether(d, match) {
  const side = match.userSide;
  if (!side) return;
  const lu = match.lineups[side];
  if (!d.chem || d.chem.clubId !== lu.clubId) seedChemistry(d, lu.clubId);
  const start = lu.startSlots || lu.slots;
  const end = match.endMinute || 90;
  const played = (pid) => pid && (match.offMinute[pid] === undefined ? end : match.offMinute[pid]) - (match.onMinute[pid] || 0) >= 60;
  neighbourPairs(lu.startFormation || lu.formation).forEach((p) => {
    const a = start[p.i]; const b = start[p.j];
    if (played(a) && played(b)) { const k = pairKey(a, b); d.chem.g[k] = (d.chem.g[k] || 0) + 1; }
  });
}

/**
 * Starts counting for a club (first match after updating, a new career, or a new job): games the squad has
 * already played together are estimated the same way as for other clubs, so nobody starts from zero unfairly.
 */
export function seedChemistry(d, clubId) {
  const club = d.clubs[clubId];
  d.chem = { clubId, g: {} };
  if (!club) return;
  const ids = (club.playerIds || []).filter((id) => d.players[id]);
  const careerStart = dayIdx(1, 1);
  const now = nowIdx(d);
  for (let i = 0; i < ids.length; i += 1) {
    for (let j = i + 1; j < ids.length; j += 1) {
      const since = Math.max(joinedIdx(d.players[ids[i]]), joinedIdx(d.players[ids[j]]), careerStart);
      const est = Math.floor(((now - since) / 7) * CHEM.AI_GAMES_PER_WEEK);
      if (est > 0) d.chem.g[pairKey(ids[i], ids[j])] = est;
    }
  }
}

/** Weekly: forget pairs where a player has left. */
export function pruneChemistry(d) {
  if (!d.chem || !d.chem.g) return;
  const club = d.clubs[d.chem.clubId];
  if (!club || d.chem.clubId !== d.userClubId) { seedChemistry(d, d.userClubId); return; }
  const here = new Set(club.playerIds || []);
  Object.keys(d.chem.g).forEach((k) => { const [a, b] = k.split('|'); if (!here.has(a) || !here.has(b)) delete d.chem.g[k]; });
}
