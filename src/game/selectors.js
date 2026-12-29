// FM-Lite · game/selectors.js (split from FootballManager.jsx; see ARCHITECTURE.md)
import { M } from './moneyScale.js';
import { knowledgeOf, rangeFor } from './systems/knowledge.js';
import { clubsInDivision } from './factories.js';
import { sellerQuote } from './systems/aiSquads.js';
import { clamp, hashUnit, round1k } from './utils.js';
import { CONFIG, cupNameFor, divNation } from './config.js';



/* =============================================================================
   4. SELECTORS (pure, read-only)
   ========================================================================== */

export const getUserClub = (s) => s.clubs[s.userClubId];
export const getSquad = (s, clubId) => (s.clubs[clubId]?.playerIds || []).map((id) => s.players[id]).filter(Boolean);
export const isAvailable = (p) => p.injuryDays <= 0;
export const involves = (f, clubId) => f.homeId === clubId || f.awayId === clubId;
export const getWageBill = (s, clubId) => getSquad(s, clubId).reduce((t, p) => t + p.wage, 0);
export const cupActive = (s) => !!(s.cup && s.cup.season === s.calendar.season);
export const cupTies = (s) => (cupActive(s) ? s.cup.rounds.flatMap((r) => r.ties) : []);
/** League fixtures plus this season's drawn cup ties (cup ties carry competition: 'cup'). */
/** 2.35: ties of this season's other competitions (league cups, super cups; systems/comps.js). */
export const compTies = (s) => (s.comps && s.comps.season === s.calendar.season ? s.comps.list.flatMap((c) => c.rounds.flatMap((r) => r.ties)) : []);
export const allFixtures = (s) => [...s.fixtures, ...cupTies(s), ...compTies(s)];
export const getTodayUserFixture = (s) => allFixtures(s).find((f) => f.day === s.calendar.day && !f.result && involves(f, s.userClubId)) || null;
export const getNextUserFixture = (s) => allFixtures(s).filter((f) => !f.result && involves(f, s.userClubId)).sort((a, b) => a.day - b.day)[0] || null;
export const isSeasonOver = (s) => s.fixtures.length > 0 && s.fixtures.every((f) => f.result) && (!cupActive(s) || !!s.cup.winnerId);
export const fixtureLabel = (f, s) => (f.competition ? `${f.compName || (s ? cupName(s) : 'Cup')} ${f.roundName}` : `League · Round ${f.round}`);

export const clubDivision = (s, clubId) => (s.clubs[clubId] && s.clubs[clubId].division) || 1;
export const userDivision = (s) => clubDivision(s, s.userClubId);
/** 2.34.1: the real name of the domestic cup being played (the user's nation). */
export const cupName = (s) => cupNameFor((s.cup && s.cup.nation) || divNation(userDivision(s)));

/** League table for one division (defaults to the user's division). */
export function computeTable(s, division = userDivision(s)) {
  const rows = {};
  clubsInDivision(s, division).forEach((c) => {
    rows[c.id] = { clubId: c.id, name: c.name, short: c.short, color: c.primary, p: 0, w: 0, d: 0, l: 0, gf: 0, ga: 0, pts: 0, form: [] };
  });
  s.fixtures.filter((f) => f.result).sort((a, b) => a.day - b.day).forEach((f) => {
    const h = rows[f.homeId];
    const a = rows[f.awayId];
    if (!h || !a) return;
    const { home: hg, away: ag } = f.result;
    h.p += 1; a.p += 1; h.gf += hg; h.ga += ag; a.gf += ag; a.ga += hg;
    if (hg > ag) { h.w += 1; a.l += 1; h.pts += 3; h.form.push('W'); a.form.push('L'); }
    else if (hg < ag) { a.w += 1; h.l += 1; a.pts += 3; a.form.push('W'); h.form.push('L'); }
    else { h.d += 1; a.d += 1; h.pts += 1; a.pts += 1; h.form.push('D'); a.form.push('D'); }
  });
  return Object.values(rows)
    .map((r) => ({ ...r, gd: r.gf - r.ga, form: r.form.slice(-5) }))
    .sort((x, y) => y.pts - x.pts || y.gd - x.gd || y.gf - x.gf || x.name.localeCompare(y.name));
}

/** The club a player turns out for: his loan club while on loan, otherwise his own club. */
export const playingClubId = (p) => (p && p.loan ? p.loan.toClubId : p && p.clubId);
export const userLoanees = (s) => ((s.loans && s.loans.out) || []).map((id) => s.players[id]).filter((p) => p && p.loan);
export const loaneesAt = (s, clubId) => userLoanees(s).filter((p) => p.loan.toClubId === clubId);
/**
 * 2.44: would player p start for this club on loan (make their best XI at full fitness)? The loan list and the
 * loan talks both use this, so "Would start" and "they'll promise he starts" always agree.
 */
export function wouldStartOnLoan(s, p, clubId, pick) {
  const c = s.clubs[clubId];
  if (!c) return false;
  const fresh = (x) => ({ ...x, fitness: 100, injuryDays: 0 });
  const squad = [...getSquad(s, c.id), ...loaneesAt(s, c.id).filter((x) => x.id !== p.id).map((x) => (x.loan.role === 'Starter' ? { ...fresh(x), selBonus: CONFIG.LOAN.STARTER_PREF } : fresh(x))), { ...fresh(p), selBonus: CONFIG.LOAN.PREDICT_PREF }];
  return pick(squad, c.tactics.formation).lineup.includes(p.id);
}

export const getTopScorers = (s, n = 10, division = null) => Object.values(s.players)
  .filter((p) => p.clubId && p.stats.goals > 0 && (division === null || clubDivision(s, playingClubId(p)) === division))
  .sort((a, b) => b.stats.goals - a.stats.goals || b.stats.assists - a.stats.assists)
  .slice(0, n);

export const getRecentResults = (s, clubId, n = 5) => s.fixtures
  .filter((f) => f.result && involves(f, clubId))
  .sort((a, b) => b.day - a.day)
  .slice(0, n);

/** Fully known (2.25: knowledge 100%). Partly known players show ranges; see systems/knowledge.js. */
export const isKnown = (s, p) => knowledgeOf(s, p) >= 100;

/** Rating window for players not fully known — stable per player, always contains the real value, narrower with knowledge. */
export function estimateRange(p, key, k = 0) { return rangeFor(p, key, k); }

export function teamLevel(s) {
  const top = getSquad(s, s.userClubId).map((p) => p.ovr).sort((a, b) => b - a).slice(0, 11);
  return top.length ? top.reduce((a, b) => a + b, 0) / top.length : 60;
}

/** What the selling club wants: listing price if listed, otherwise a premium that is higher for key players. */
/** cache: pass one object when pricing many players in one go, so each seller's XI is worked out once (3.0.3). */
export function askingPriceFor(s, p, cache = {}) {
  const listing = s.market.listings.find((l) => l.playerId === p.id);
  if (listing) return listing.askingPrice;
  if (!p.clubId) return Math.max(M(5000), round1k(p.value * 0.3));
  const quote = sellerQuote(s, s.clubs[p.clubId], p, cache);
  return quote ?? round1k(p.value * 1.6); // untouchable unless the offer is huge
}

export function resultLetter(f, clubId) {
  const us = f.homeId === clubId ? f.result.home : f.result.away;
  const them = f.homeId === clubId ? f.result.away : f.result.home;
  return us > them ? 'W' : us === them ? 'D' : 'L';
}
