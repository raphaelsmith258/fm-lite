// FM-Lite · game/systems/rotation.js
// 2.43: a second XI for rotation. You keep a second team (11 + bench) next to your first team and choose which
// competitions use it (by default the domestic cup and the league cup). On matchday morning the second XI is put
// out automatically (anyone injured is replaced by the best available player), and your first team comes back
// straight after the match. On the Tactics screen you can switch to "Second XI" to edit it with the same pitch.
//
// State (on the user club's tactics):
//   second    { lineup: [11 ids], bench: [ids], formation }   the template
//   teamRules { league, cup, leaguecup, super, continental: 'first' | 'second' }
//   teamFor   fixture id the second XI is out for today;  firstSaved { lineup, bench } your first team meanwhile
//   editing   'second' while you edit the template;        editStash { lineup, bench } your team meanwhile
import { CONFIG, FORMATIONS } from '../config.js';
import { autoSelectLineup, fillBench, tidyUserLineup } from '../engine/match.js';
import { getSquad, getTodayUserFixture, isAvailable } from '../selectors.js';
import { compById } from './comps.js';

/** Kinds of match, in the order the Tactics screen lists them. */
export const TEAM_KINDS = ['league', 'cup', 'leaguecup', 'super', 'continental'];
export const DEFAULT_TEAM_RULES = { league: 'first', cup: 'second', leaguecup: 'second', super: 'first', continental: 'first' };

/** Which kind of match a fixture is (league, domestic cup, league cup, super cup, continental). */
export function fixtureKind(s, f) {
  if (!f || !f.competition) return 'league';
  if (f.competition === 'cup') return 'cup';
  const c = compById(s, f.competition);
  if (!c) return 'cup';
  return c.kind === 'league' ? 'leaguecup' : c.kind === 'super' ? 'super' : 'continental';
}

const tacticsOf = (d) => d.clubs[d.userClubId] && d.clubs[d.userClubId].tactics;
export const teamRules = (t) => ({ ...DEFAULT_TEAM_RULES, ...((t && t.teamRules) || {}) });
/** Will this fixture use the second XI? */
export const usesSecond = (s, f) => {
  const t = s.clubs[s.userClubId] && s.clubs[s.userClubId].tactics;
  return !!(t && t.second && f && teamRules(t)[fixtureKind(s, f)] === 'second');
};

/** Stop editing the second XI: keep what's on the pitch as the template and bring your team back. */
export function finishEditingSecond(d) {
  const t = tacticsOf(d);
  if (!t || t.editing !== 'second') return;
  t.second = { lineup: t.lineup.slice(), bench: (t.bench || []).slice(), formation: t.formation };
  if (t.editStash) { t.lineup = t.editStash.lineup.slice(); t.bench = t.editStash.bench.slice(); }
  delete t.editStash;
  delete t.editing;
  tidyUserLineup(d);
}

/** A rotation XI: the best side from players not in `starters`, with a bench from the rest of the squad. */
export function rotationXI(d, starters) {
  const t = tacticsOf(d);
  const squad = getSquad(d, d.userClubId).filter(isAvailable);
  const out = new Set((starters || []).filter(Boolean));
  let pool = squad.filter((p) => !out.has(p.id));
  if (pool.length < 11 || !pool.some((p) => p.position === 'GK')) { // too few: borrow the weakest first-teamers
    const extra = squad.filter((p) => out.has(p.id)).sort((a, b) => a.ovr - b.ovr);
    const needGk = !pool.some((p) => p.position === 'GK');
    if (needGk) { const gk = extra.find((p) => p.position === 'GK'); if (gk) pool = pool.concat([gk]); }
    extra.filter((p) => !pool.includes(p)).slice(0, Math.max(0, 11 - pool.length)).forEach((p) => pool.push(p));
  }
  const sel = autoSelectLineup(pool, t.formation, t.roles || []);
  const used = new Set(sel.lineup.filter(Boolean));
  const bench = fillBench(squad, used).slice(0, CONFIG.BENCH_SIZE);
  return { lineup: sel.lineup, bench, formation: t.formation };
}

/** Start or stop editing the second XI on the Tactics screen. */
export function editTeam(d, team) {
  const t = tacticsOf(d);
  if (!t) return;
  if (team !== 'second') { finishEditingSecond(d); return; }
  if (t.editing === 'second') return;
  t.editStash = { lineup: t.lineup.slice(), bench: (t.bench || []).slice() };
  const tpl = t.second || rotationXI(d, (t.firstSaved && t.firstSaved.lineup) || t.lineup);
  putOut(d, tpl);
  t.editing = 'second';
}

/** Put a template on the pitch in today's formation, replacing anyone who isn't available. */
function putOut(d, tpl) {
  const t = tacticsOf(d);
  const squad = getSquad(d, d.userClubId);
  const byId = Object.fromEntries(squad.map((p) => [p.id, p]));
  const ok = (id) => id && byId[id] && isAvailable(byId[id]);
  if (tpl.formation === t.formation) {
    t.lineup = FORMATIONS[t.formation].map((_, i) => (ok(tpl.lineup[i]) ? tpl.lineup[i] : null));
  } else { // the formation changed since it was saved: arrange the same players in the new shape
    const pool = tpl.lineup.filter(ok).map((id) => byId[id]);
    const sel = autoSelectLineup(pool, t.formation, t.roles || []);
    t.lineup = sel.lineup.map((id) => (ok(id) ? id : null));
  }
  t.bench = (tpl.bench || []).filter((id) => ok(id) && !t.lineup.includes(id));
  tidyUserLineup(d); // fills gaps with the best available players and tops up the bench
}

/** Matchday morning: put the second XI out if this fixture uses it. */
export function prepareUserTeam(d) {
  const t = tacticsOf(d);
  if (!t) return;
  restoreFirstTeam(d); // a leftover from an earlier match
  const f = getTodayUserFixture(d);
  if (!f || !t.second || teamRules(t)[fixtureKind(d, f)] !== 'second') return;
  finishEditingSecond(d);
  t.firstSaved = { lineup: t.lineup.slice(), bench: (t.bench || []).slice() };
  putOut(d, t.second);
  t.teamFor = f.id;
}

/** After the match (or if that match is gone): your first team comes back. */
export function restoreFirstTeam(d, force = false) {
  const t = tacticsOf(d);
  if (!t || !t.firstSaved) return;
  const f = getTodayUserFixture(d);
  if (!force && f && f.id === t.teamFor) return; // still waiting to be played
  finishEditingSecond(d);
  t.lineup = t.firstSaved.lineup.slice();
  t.bench = t.firstSaved.bench.slice();
  delete t.firstSaved;
  delete t.teamFor;
  tidyUserLineup(d);
}

/** Switch today's match between the first and second XI by hand (keeps the rule for later matches as it is). */
export function swapTodayTeam(d, team) {
  const t = tacticsOf(d);
  const f = getTodayUserFixture(d);
  if (!t || !f) return;
  finishEditingSecond(d);
  if (team === 'first') { restoreFirstTeam(d, true); return; }
  if (t.teamFor === f.id || !t.second) return;
  t.firstSaved = { lineup: t.lineup.slice(), bench: (t.bench || []).slice() };
  putOut(d, t.second);
  t.teamFor = f.id;
}
