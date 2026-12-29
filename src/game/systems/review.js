// FM-Lite · game/systems/review.js (2.34: the season review)
// Built at the end of each season in two steps inside START_NEW_SEASON:
//   beginReview (before the season-end hooks, while players still carry this season's stats)
//   finishReview (after them: money closed, reputations and awards updated).
// Stored in d.reviews (newest first, last 12) and shown once as a full-screen review, then in the archive.
// Pure bookkeeping: no randomness, no ids, nothing the simulation reads.
import { pl } from '../plural.js';
import { CONFIG, DIVISION_NAMES } from '../config.js';
import { allFixtures, computeTable, getSquad, getUserClub, userDivision, cupName } from '../selectors.js';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export const monthOf = (season, day) => { const d = new Date(Date.UTC(CONFIG.START_YEAR + season - 1, 7, 1)); d.setUTCDate(d.getUTCDate() + day - 1); return MONTHS[d.getUTCMonth()]; };

/** Snapshot of the things whose change over a season the review reports. Taken at season start (or lazily). */
export function reviewSnapshot(d) {
  const u = getUserClub(d);
  return {
    season: d.calendar.season, clubId: d.userClubId, budget: u ? u.budget : 0,
    rep: d.manager ? d.manager.reputation : 0, clubRep: u ? u.reputation : 0,
    conf: d.board ? d.board.confidence : 50, fanMood: d.board ? d.board.fanMood || 0 : 0,
    ovr: Object.fromEntries(getSquad(d, d.userClubId).map((p) => [p.id, p.ovr])),
  };
}

export function ensureReviewSnapshot(d) {
  if (!d.reviewStart || d.reviewStart.season !== d.calendar.season || d.reviewStart.clubId !== d.userClubId) d.reviewStart = reviewSnapshot(d);
}

const fanScoreOf = (mood) => Math.max(0, Math.min(100, Math.round(50 + (mood || 0) * 200)));

/** League position after each of the user's league games. */
function positionPath(d, div) {
  const fx = d.fixtures.filter((f) => f.result && f.competition !== 'cup' && (f.division || 1) === div).sort((a, b) => a.day - b.day);
  const rows = {};
  const add = (id) => { rows[id] = rows[id] || { id, pts: 0, gf: 0, ga: 0 }; return rows[id]; };
  computeTable(d, div).forEach((r) => add(r.clubId));
  const path = [];
  let i = 0;
  while (i < fx.length) {
    const day = fx[i].day;
    let userPlayed = false;
    while (i < fx.length && fx[i].day === day) {
      const f = fx[i];
      const h = add(f.homeId); const a = add(f.awayId);
      h.gf += f.result.home; h.ga += f.result.away; a.gf += f.result.away; a.ga += f.result.home;
      if (f.result.home > f.result.away) h.pts += 3; else if (f.result.home < f.result.away) a.pts += 3; else { h.pts += 1; a.pts += 1; }
      if (f.homeId === d.userClubId || f.awayId === d.userClubId) userPlayed = true;
      i += 1;
    }
    if (userPlayed) {
      const ranked = Object.values(rows).sort((x, y) => y.pts - x.pts || (y.gf - y.ga) - (x.gf - x.ga) || y.gf - x.gf);
      path.push(ranked.findIndex((r) => r.id === d.userClubId) + 1);
    }
  }
  return path;
}

const pick = (list, score, filter = () => true) => list.filter(filter).sort((a, b) => score(b) - score(a))[0] || null;
const entry = (p, stat) => (p ? { pid: p.id, name: p.name, position: p.position, age: p.age, stat } : null);

/** Step 1: before the season-end hooks. */
export function beginReview(d, { table, userPos, expectation }) {
  ensureReviewSnapshot(d);
  const start = d.reviewStart;
  const season = d.calendar.season;
  const club = getUserClub(d);
  const div = userDivision(d);
  const row = table[userPos - 1] || { p: 0, w: 0, d: 0, l: 0, gf: 0, ga: 0, pts: 0 };
  const mine = allFixtures(d).filter((f) => f.result && (f.homeId === d.userClubId || f.awayId === d.userClubId)).sort((a, b) => a.day - b.day);
  const res = mine.map((f) => {
    const home = f.homeId === d.userClubId;
    const gf = home ? f.result.home : f.result.away; const ga = home ? f.result.away : f.result.home;
    const pensWin = f.result.pens ? (home ? f.result.pens.home > f.result.pens.away : f.result.pens.away > f.result.pens.home) : null;
    const opp = d.clubs[home ? f.awayId : f.homeId];
    return { day: f.day, gf, ga, home, opp: opp ? opp.name : '?', oppId: opp ? opp.id : null, cup: !!f.competition, comp: f.competition || null, round: f.roundName || null, out: gf > ga || pensWin === true ? 'W' : gf < ga || pensWin === false ? 'L' : 'D' };
  });
  const league = res.filter((r) => !r.cup);
  // runs and months
  let run = 0; let best = 0; let wins = 0; let bestW = 0;
  league.forEach((r) => { run = r.out === 'L' ? 0 : run + 1; best = Math.max(best, run); wins = r.out === 'W' ? wins + 1 : 0; bestW = Math.max(bestW, wins); });
  const months = [];
  res.forEach((r) => {
    const m = monthOf(season, r.day);
    let last = months[months.length - 1];
    if (!last || last.month !== m) { last = { month: m, w: 0, d: 0, l: 0, gf: 0, ga: 0 }; months.push(last); }
    last[r.out.toLowerCase()] += 1; last.gf += r.gf; last.ga += r.ga;
  });
  const bestWin = pick(res.filter((r) => r.out === 'W'), (r) => (r.gf - r.ga) * 10 + r.gf);
  const worst = pick(res.filter((r) => r.out === 'L'), (r) => (r.ga - r.gf) * 10 + r.ga);
  // cup
  const cupGames = res.filter((r) => r.comp === 'cup');
  const lastCup = cupGames[cupGames.length - 1];
  const cupWon = !!(d.cup && d.cup.winnerId === d.userClubId);
  const cup = !cupGames.length ? null : cupWon ? 'Winners' : lastCup && lastCup.out !== 'L' ? `Reached the ${lastCup.round || 'later rounds'}` : `Out in the ${lastCup ? lastCup.round || 'cup' : 'cup'}`;
  // players
  const squad = getSquad(d, d.userClubId).filter((p) => !p.loan);
  const rated = (p) => (p.ratingCount >= 8 ? p.avgRating : 0);
  const pots = pick(squad, rated, (p) => p.ratingCount >= 8);
  const young = pick(squad, rated, (p) => p.ratingCount >= 6 && p.age <= 21);
  const scorer = pick(squad, (p) => p.stats.goals * 100 + p.stats.assists, (p) => p.stats.goals > 0);
  const creator = pick(squad, (p) => p.stats.assists * 100 + p.stats.goals, (p) => p.stats.assists > 0);
  const ever = pick(squad, (p) => p.stats.apps * 100 + rated(p));
  const signings = squad.filter((p) => p.lastTransfer && p.lastTransfer.season === season && p.ratingCount >= 5);
  const signing = pick(signings, rated);
  const improver = pick(squad, (p) => p.ovr - (start.ovr[p.id] !== undefined ? start.ovr[p.id] : p.ovr), (p) => start.ovr[p.id] !== undefined && p.ovr > start.ovr[p.id]);
  const gk = pick(squad, (p) => (p.stats.cs || 0), (p) => p.position === 'GK' && (p.stats.cs || 0) > 0);
  // transfers this season
  const name = club.name;
  const moves = (d.seasonMoves || []).filter((m) => m.season === season).map((m) => ({ name: m.name, pid: m.pid, in: m.in, fee: m.fee || 0, other: m.other }));
  const target = expectation ? expectation.targetPos : null;
  const r = {
    season, club: name, clubId: club.id, division: div, divisionName: DIVISION_NAMES[div], pos: userPos, teams: table.length, target,
    record: { p: row.p, w: row.w, d: row.d, l: row.l, gf: row.gf, ga: row.ga, pts: row.pts },
    champion: table[0] ? table[0].name : '', path: positionPath(d, div), months, form: league.slice(-10).map((x) => x.out),
    bestWin, worst, unbeaten: best, winStreak: bestW, cup, cupName: cupName(d),
    players: {
      pots: entry(pots, pots && `${pots.avgRating.toFixed(2)} average rating, ${pots.stats.goals} ${pl(pots.stats.goals, 'goals')}, ${pots.stats.assists} ${pl(pots.stats.assists, 'assists')}`),
      young: entry(young, young && `${young.avgRating.toFixed(2)} average rating in ${young.stats.apps} ${pl(young.stats.apps, 'games')}`),
      scorer: entry(scorer, scorer && `${scorer.stats.goals} league goals`),
      creator: entry(creator, creator && `${creator.stats.assists} ${pl(creator.stats.assists, 'assists')}`),
      ever: entry(ever, ever && `${ever.stats.apps} appearances`),
      signing: entry(signing, signing && `${signing.avgRating.toFixed(2)} average rating since joining`),
      improver: entry(improver, improver && `${start.ovr[improver.id]} → ${improver.ovr} ability`),
      gk: entry(gk, gk && `${gk.stats.cs} clean sheets`),
    },
    transfers: { in: moves.filter((m) => m.in), out: moves.filter((m) => !m.in), spent: moves.filter((m) => m.in).reduce((t, m) => t + m.fee, 0), received: moves.filter((m) => !m.in).reduce((t, m) => t + m.fee, 0) },
    start: { budget: start.budget, rep: start.rep, conf: start.conf, fans: fanScoreOf(start.fanMood), clubRep: start.clubRep },
  };
  d.reviewDraft = r;
}

/** Step 2: after the season-end hooks (money closed, reputations and awards updated). */
export function finishReview(d, { promoted = [], relegated = [] }) {
  const r = d.reviewDraft;
  if (!r) return;
  delete d.reviewDraft;
  const club = d.clubs[r.clubId];
  const money = (d.money && d.money.history ? d.money.history : []).filter((m) => m.season === r.season);
  const cats = {};
  money.forEach((m) => Object.entries(m.cats || {}).forEach(([k, v]) => { cats[k] = (cats[k] || 0) + v; }));
  r.finance = { income: money.reduce((t, m) => t + m.income, 0), spend: money.reduce((t, m) => t + m.spend, 0), cats, balance: club ? club.budget : 0, change: (club ? club.budget : 0) - r.start.budget };
  r.end = { rep: d.manager ? d.manager.reputation : 0, conf: d.board ? d.board.confidence : 0, fans: fanScoreOf(d.board && d.board.fanMood), clubRep: club ? club.reputation : 0 };
  r.movement = promoted.includes(r.clubId) ? 'promoted' : relegated.includes(r.clubId) ? 'relegated' : null;
  const aw = ((d.awards && d.awards.history) || []).filter((a) => a.season === r.season);
  r.awards = aw.flatMap((a) => [['Player of the Season', a.pots], ['Young Player of the Season', a.young], ['Golden Boot', a.boot], ['Golden Glove', a.glove]]
    .filter(([, e]) => e && e.clubId === r.clubId).map(([title, e]) => ({ title, name: e.name, pid: e.pid, division: a.division })));
  r.verdict = verdictOf(r);
  r.headlines = headlinesOf(r);
  d.reviews = [r, ...(d.reviews || []).filter((x) => x.season !== r.season)].slice(0, 12);
  d.reviewPending = r.season;
}

export function verdictOf(r) {
  if (r.pos === 1) return { grade: 'A+', tone: 'great', text: `Champions of the ${r.divisionName}.` };
  if (r.movement === 'promoted') return { grade: 'A', tone: 'great', text: `Promoted from the ${r.divisionName}.` };
  if (r.movement === 'relegated') return { grade: 'F', tone: 'bad', text: `Relegated from the ${r.divisionName}.` };
  if (!r.target) return { grade: 'B', tone: 'ok', text: `Finished ${r.pos} of ${r.teams}.` };
  const gap = r.target - r.pos;
  if (gap >= 4) return { grade: 'A', tone: 'great', text: `Far better than the board hoped (target: ${r.target}).` };
  if (gap >= 1) return { grade: 'B+', tone: 'good', text: `Beat the board's target (${r.target}).` };
  if (gap === 0) return { grade: 'B', tone: 'ok', text: `Exactly what the board asked for (${r.target}).` };
  if (gap >= -3) return { grade: 'C', tone: 'meh', text: `A little short of the target (${r.target}).` };
  return { grade: 'D', tone: 'bad', text: `Well short of the board's target (${r.target}).` };
}

export function headlinesOf(r) {
  const h = [];
  if (r.cup === 'Winners') h.push(`${r.cupName || 'Cup'} winners`);
  if (r.unbeaten >= 8) h.push(`${r.unbeaten} league games unbeaten`);
  if (r.winStreak >= 5) h.push(`${r.winStreak} league wins in a row`);
  if (r.bestWin && r.bestWin.gf - r.bestWin.ga >= 4) h.push(`Biggest win: ${r.bestWin.gf}-${r.bestWin.ga} vs ${r.bestWin.opp}`);
  if (r.path.length > 4) {
    const low = Math.max(...r.path);
    if (low - r.pos >= 6) h.push(`Climbed from ${low}th to ${r.pos}${r.pos === 1 ? 'st' : r.pos === 2 ? 'nd' : r.pos === 3 ? 'rd' : 'th'}`);
  }
  if (r.awards.length) h.push(`${r.awards.length} league award${r.awards.length > 1 ? 's' : ''}`);
  if (r.end && r.end.rep - r.start.rep >= 5) h.push(`Your reputation rose by ${Math.round(r.end.rep - r.start.rep)}`);
  return h.slice(0, 5);
}
