// FM-Lite · game/systems/knowledge.js (2.25: scouting knowledge)
//
// How much the club knows about a player, 0–100. 100 means everything is exact (the old "known" state, kept in
// scouting.knownPlayers so older saves and code keep working). Below that, ratings and attributes show as ranges
// that narrow as knowledge grows. Ranges are always honest: they contain the true value.
//
// Knowledge comes from: playing in the same league (+25) or the same country (+10), facing a player in a match,
// scout reports (more from good scouts, less outside their region) and scouts watching a country.
import { divNation } from '../config.js';
import { clamp, hashUnit } from '../utils.js';

export const KNOW = {
  SAME_DIVISION: 25, SAME_NATION: 10, // what you pick up just by being around
  MATCH: 6, MATCH_CAP: 60, // facing a player: a little each time, up to a point
  WATCH: 5, WATCH_CAP: 75, // a scout watching his country, per week (× scout judging / 3)
  ATTRS_AT: 60, // attributes show (as ranges) from here
};

/** The country whose football a player is part of: where he plays, or his nationality if he's a free agent. */
export function playerRegion(s, p) {
  const c = p && p.clubId ? s.clubs[p.clubId] : null;
  return c ? divNation(c.division || 1) : (p && p.nation) || null;
}

/** 0–100. Your own players are fully known. */
export function knowledgeOf(s, p) {
  if (!p) return 0;
  if (p.clubId === s.userClubId) return 100;
  const sc = s.scouting;
  if (!sc) return 0;
  if (sc.knownPlayers && sc.knownPlayers[p.id]) return 100;
  let k = (sc.knowledge && sc.knowledge[p.id]) || 0;
  const user = s.clubs[s.userClubId];
  const club = p.clubId ? s.clubs[p.clubId] : null;
  if (club && user) {
    if ((club.division || 1) === (user.division || 1)) k += KNOW.SAME_DIVISION;
    else if (divNation(club.division || 1) === divNation(user.division || 1)) k += KNOW.SAME_NATION;
  }
  return clamp(Math.round(k), 0, 100);
}

/** Adds knowledge (stored part only; capped). Reaching 100 makes the player fully known. */
export function addKnowledge(d, pid, amount, cap = 100) {
  const sc = d.scouting;
  if (!sc || !d.players[pid] || sc.knownPlayers[pid]) return;
  sc.knowledge = sc.knowledge || {};
  const before = sc.knowledge[pid] || 0;
  const passive = knowledgeOf(d, d.players[pid]) - before; // league/country part
  const next = Math.min(Math.max(before, cap - passive), before + amount);
  if (next + passive >= 100) { sc.knownPlayers[pid] = true; delete sc.knowledge[pid]; return; }
  if (next > before) sc.knowledge[pid] = Math.round(next);
}

/** A range for a rating that narrows with knowledge: [low, high], always containing the true value. */
export function rangeFor(p, key, k = 0) {
  const v = p[key];
  if (k >= 100) return [v, v];
  const base = key === 'ovr' ? 8 : 14;
  const width = Math.max(1, Math.round(base * (1 - k / 100)));
  const low = Math.round(v - width * hashUnit(`${p.id}:${key}`));
  return [clamp(low, 30, 99), clamp(low + width, 30, 99)];
}

/** An attribute range: 1 wide at 95+, 4 wide at the threshold. */
export function attrRange(v, k, seed) {
  if (k >= 100) return [v, v];
  const width = Math.max(1, Math.round(4 * (1 - (k - KNOW.ATTRS_AT) / (100 - KNOW.ATTRS_AT))));
  const lo = clamp(v - (seed % (width + 1)), 1, 20);
  return [lo, clamp(lo + width, 1, 20)];
}

export const knowledgeLabel = (k) => (k >= 100 ? 'Fully scouted' : k >= 75 ? 'Well known' : k >= 50 ? 'Partly known' : k >= 25 ? 'Little known' : 'Unknown');

/** After a user match: everyone in the opposing matchday squad becomes a little better known. */
export function learnFromMatch(d, match) {
  if (!match || !match.playerInfo || !d.scouting) return;
  Object.keys(match.playerInfo).forEach((pid) => {
    const p = d.players[pid];
    if (p && p.clubId && p.clubId !== d.userClubId) addKnowledge(d, pid, KNOW.MATCH, KNOW.MATCH_CAP);
  });
}
