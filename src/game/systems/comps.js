// FM-Lite · game/systems/comps.js (2.35: real domestic competitions beyond the league and the main cup)
// A small knockout engine shared by:
//   - League cups (in the nation the user manages in, like the main cup): EFL Cup, Taça da Liga, Carling Knockout.
//   - Super cups (every active nation): Community Shield, Supercopa de España, DFL-Supercup, Supercoppa Italiana,
//     Trophée des Champions, Johan Cruyff Shield, Supertaça, MTN8, Supercopa do Brasil, Trofeo de Campeones.
// Ties are ordinary fixtures (competition = the comp's id, knockout: true, compName) returned by allFixtures, so the
// match engine, match day, quick sim and results all work unchanged. Rounds use weekdays the calendar leaves free
// (super cups at weekends, day % 7 === 1/2 = Sat/Sun; league cups on Tuesdays, day % 7 === 4; leagues play on 3 and 6,
// the main cup on 6; international breaks avoid every competition day).
import { scaled } from '../moneyScale.js';
import { DIVISION_NAMES, activeDivs, divNation, divTier, nationDivs } from '../config.js';
import { clubsInDivision } from '../factories.js';
import { involves } from '../selectors.js';
import { formatMoney, gameDate, uid } from '../utils.js';
import { book } from './money.js';
import { pushInbox } from './scouting.js';

export const LEAGUE_CUPS = {
  ENG: { name: 'EFL Cup', short: 'EFL Cup', tiers: 'all', fracs: [0.06, 0.16, 0.3, 0.42, 0.52, 0.62, 0.7] },
  POR: { name: 'Taça da Liga', short: 'Taça da Liga', tiers: 'all', fracs: [0.12, 0.26, 0.4, 0.5, 0.58] },
  RSA: { name: 'Carling Knockout', short: 'Carling KO', tiers: 'top', fracs: [0.35, 0.42, 0.5, 0.58] },
  SCO: { name: 'Scottish League Cup', short: 'League Cup', tiers: 'all', fracs: [0.06, 0.16, 0.28, 0.4, 0.5] }, // 2.37
  JPN: { name: 'J.League Cup', short: 'Levain Cup', tiers: 'top', fracs: [0.15, 0.3, 0.45, 0.6, 0.72] },
  EGY: { name: 'Egyptian League Cup', short: 'League Cup', tiers: 'top', fracs: [0.2, 0.35, 0.5, 0.62, 0.72] },
};
export const SUPER_CUPS = {
  ENG: { name: 'Community Shield', format: 'pair', venue: 'Wembley Stadium' },
  ESP: { name: 'Supercopa de España', format: 'four', when: 'mid', venue: 'Riyadh' },
  GER: { name: 'DFL-Supercup', format: 'pair', champHome: true },
  ITA: { name: 'Supercoppa Italiana', format: 'four', when: 'mid', venue: 'Riyadh' },
  FRA: { name: 'Trophée des Champions', format: 'pair' },
  NED: { name: 'Johan Cruyff Shield', format: 'pair' },
  POR: { name: 'Supertaça Cândido de Oliveira', format: 'pair' },
  RSA: { name: 'MTN8', format: 'top8' },
  BRA: { name: 'Supercopa do Brasil', format: 'pair' },
  ARG: { name: 'Trofeo de Campeones', format: 'pair', when: 'end' },
  BEL: { name: 'Belgian Super Cup', format: 'pair' }, // 2.37
  TUR: { name: 'Turkish Super Cup', format: 'pair' },
  MEX: { name: 'Campeón de Campeones', format: 'pair' },
  JPN: { name: 'Japanese Super Cup', format: 'pair' },
  KSA: { name: 'Saudi Super Cup', format: 'four' },
  EGY: { name: 'Egyptian Super Cup', format: 'four', venue: 'Abu Dhabi' },
};
export const COMP_PRIZES = scaled({
  league: { winner: 300000, runnerUp: 120000, exitSF: 60000, exitQF: 30000, exitEarly: 10000 },
  super: { winner: 120000, runnerUp: 50000, exitSF: 20000, exitQF: 10000, exitEarly: 5000 },
});
const ROUND_NAMES = { 2: ['Final', 'F'], 4: ['Semi-finals', 'SF'], 8: ['Quarter-finals', 'QF'], 16: ['Round of 16', 'R16'], 32: ['Round of 32', 'R32'], 64: ['Round of 64', 'R64'] };

export function compsState(d) {
  if (!d.comps) d.comps = { season: 0, list: [], history: {}, last: {} };
  return d.comps;
}
export const compsActive = (s) => !!(s.comps && s.comps.season === s.calendar.season);
export const compTies = (s) => (compsActive(s) ? s.comps.list.flatMap((c) => c.rounds.flatMap((r) => r.ties)) : []);
export const compById = (s, id) => (s.comps && s.comps.list ? s.comps.list.find((c) => c.id === id) : null);
export const isComp = (s, f) => !!(f && f.competition && f.competition !== 'cup' && compById(s, f.competition));

/** A nation's top-flight league(s): usually one, two for the MLS conferences. */
export const topDivs = (nation) => { const divs = nationDivs(nation); const t = Math.min(...divs.map(divTier)); return divs.filter((x) => divTier(x) === t); };
const activeNations = (d) => [...new Set(activeDivs(d).filter((div) => clubsInDivision(d, div).length).map(divNation))];
const seasonLast = (d) => Math.max(30, ...d.fixtures.map((f) => f.day));

/** A free day for a round: the right weekday, not on/just before an international break, not already used. */
function pickDay(d, frac, weekday, busy, min = 1) {
  const last = seasonLast(d);
  const breaks = new Set(d.intl && d.intl.breakSeason === d.calendar.season ? d.intl.breaks || [] : []);
  const bad = (day) => day < min || day >= last || busy.has(day) || breaks.has(day) || breaks.has(day + 1) || breaks.has(day - 1) || day % 7 !== weekday;
  const target = Math.max(min, Math.round(last * frac));
  for (let off = 0; off < 40; off += 1) for (const day of [target + off, target - off]) if (!bad(day)) { busy.add(day); return day; }
  busy.add(target);
  return target;
}

/** Last season's (or, in season 1, reputation-based) order of a nation's top flight, plus its main-cup finalists. */
function nationStanding(d, nation) {
  const last = compsState(d).last[nation];
  const tierOne = topDivs(nation).flatMap((div) => clubsInDivision(d, div).map((c) => c.id)); // 2.37: both MLS conferences
  const ok = (id) => tierOne.includes(id) || (d.clubs[id] && divNation(d.clubs[id].division || 1) === nation);
  let order = last && last.order ? last.order.filter((id) => d.clubs[id] && ok(id)) : [];
  if (order.length < 4) order = tierOne.map((id) => d.clubs[id]).sort((a, b) => b.reputation - a.reputation).map((c) => c.id);
  const cupW = last && last.cupWinner && d.clubs[last.cupWinner] && ok(last.cupWinner) ? last.cupWinner : null;
  const cupR = last && last.cupRunnerUp && d.clubs[last.cupRunnerUp] && ok(last.cupRunnerUp) ? last.cupRunnerUp : null;
  return { order, cupW, cupR, fromTable: !!(last && last.order) };
}

function newComp(d, id, kind, nation, def) {
  return { id, kind, nation, name: def.name, short: def.short || def.name, season: d.calendar.season, rounds: [], byes: [], winnerId: null, runnerUpId: null, venue: def.venue || null, note: '' };
}

const makeTie = (d, comp, roundIndex, homeId, awayId) => {
  const r = comp.rounds[roundIndex];
  return {
    id: uid('cx'), competition: comp.id, compName: comp.name, knockout: true, season: d.calendar.season, roundIndex, roundName: r.name, round: r.short,
    day: r.day, homeId, awayId, neutral: !!r.neutral, venue: r.neutral ? comp.venue : null, result: null, winnerId: null,
  };
};

/** Bracket for n seeded clubs with byes for the top seeds; days from the comp's fractions. */
function buildBracket(d, comp, order, fracs, weekday, busy) {
  let main = 2;
  while (main * 2 <= order.length) main *= 2;
  const prelim = (order.length - main) * 2;
  const names = [];
  if (prelim > 0) names.push(['First Round', 'R1']);
  for (let t = main; t >= 2; t /= 2) names.push(ROUND_NAMES[t] || [`Round of ${t}`, `R${t}`]);
  const f = fracs.slice(-names.length);
  while (f.length < names.length) f.unshift(Math.max(0.03, f[0] - 0.06));
  comp.rounds = names.map(([name, short], i) => ({ name, short, day: pickDay(d, f[i], weekday, busy), neutral: i === names.length - 1, ties: [] }));
  comp.byes = order.slice(0, order.length - prelim);
  const rest = order.slice(order.length - prelim);
  const pairs = [];
  for (let i = 0; i < rest.length / 2; i += 1) pairs.push([rest[i], rest[rest.length - 1 - i]]);
  comp.rounds[0].ties = pairs.map(([a, b]) => (Math.random() < 0.5 ? makeTie(d, comp, 0, a, b) : makeTie(d, comp, 0, b, a)));
  if (!prelim) { // no preliminary round: draw the first round from everyone
    const all = comp.byes.slice().sort(() => Math.random() - 0.5);
    comp.byes = [];
    for (let k = 0; k < all.length; k += 2) comp.rounds[0].ties.push(makeTie(d, comp, 0, all[k], all[k + 1]));
  }
}

/** Season start: creates this season's competitions and draws their first rounds. */
export function startComps(d, pushInbox) {
  const C = compsState(d);
  const season = d.calendar.season;
  C.season = season;
  C.list = [];
  const userNation = divNation((d.clubs[d.userClubId] && d.clubs[d.userClubId].division) || 1);
  activeNations(d).forEach((nation) => {
    const busy = new Set();
    // super cup
    const sdef = SUPER_CUPS[nation];
    const st = nationStanding(d, nation);
    if (sdef && st.order.length >= (sdef.format === 'top8' ? 8 : 4)) {
      const comp = newComp(d, `super_${nation}`, 'super', nation, sdef);
      const champ = st.order[0];
      const runner = st.order[1];
      if (sdef.format === 'pair') {
        let other = st.cupW && st.cupW !== champ ? st.cupW : runner;
        if (!other) other = st.order[1];
        const frac = sdef.when === 'end' ? 0.85 : 0.0;
        const day = frac ? pickDay(d, frac, 2, busy) : pickDay(d, 0, 2, busy, 1);
        comp.rounds = [{ name: 'Final', short: 'F', day, neutral: !sdef.champHome, ties: [] }];
        comp.rounds[0].ties = [makeTie(d, comp, 0, champ, other)];
        comp.note = `${st.fromTable ? 'Last season\u2019s champions' : 'The top seeds'} against ${st.cupW && st.cupW !== champ ? 'the cup winners' : 'the runners-up'}.`;
      } else if (sdef.format === 'four') {
        const pool = [champ, runner, st.cupW, st.cupR].filter((x, i, a) => x && a.indexOf(x) === i);
        for (let i = 2; pool.length < 4 && i < st.order.length; i += 1) if (!pool.includes(st.order[i])) pool.push(st.order[i]);
        const [a, b, c, e] = pool;
        const fr = sdef.when === 'mid' ? [0.42, 0.5] : [0.0, 0.06];
        comp.rounds = [
          { name: 'Semi-finals', short: 'SF', day: pickDay(d, fr[0], 1, busy, 1), neutral: true, ties: [] },
          { name: 'Final', short: 'F', day: pickDay(d, fr[1], 2, busy, 2), neutral: true, ties: [] },
        ];
        comp.rounds[0].ties = [makeTie(d, comp, 0, a, e), makeTie(d, comp, 0, c === a ? b : c, c === a ? e : b)];
        comp.note = 'Four clubs: the top two in the league and the cup finalists, at a neutral venue.';
      } else if (sdef.format === 'top8') {
        const eight = st.order.slice(0, 8);
        comp.rounds = [
          { name: 'Quarter-finals', short: 'QF', day: pickDay(d, 0.08, 2, busy, 2), neutral: false, ties: [] },
          { name: 'Semi-finals', short: 'SF', day: pickDay(d, 0.2, 2, busy), neutral: false, ties: [] },
          { name: 'Final', short: 'F', day: pickDay(d, 0.32, 2, busy), neutral: true, ties: [] },
        ];
        comp.rounds[0].ties = [[0, 7], [3, 4], [1, 6], [2, 5]].map(([x, y]) => makeTie(d, comp, 0, eight[x], eight[y]));
        comp.note = 'Last season\u2019s top eight; the higher seed is at home until the final.';
      }
      if (comp.rounds.length && comp.rounds[0].ties.every((t) => t.homeId && t.awayId && t.homeId !== t.awayId)) C.list.push(comp);
    }
    // league cup (only in the user's nation, like the main cup)
    const ldef = LEAGUE_CUPS[nation];
    if (ldef && nation === userNation) {
      const divs = nationDivs(nation).sort((a, b) => divTier(a) - divTier(b));
      const use = ldef.tiers === 'top' ? divs.slice(0, 1) : divs;
      const order = use.flatMap((div) => clubsInDivision(d, div).sort((a, b) => b.reputation - a.reputation).map((c) => c.id));
      if (order.length >= 4) {
        const comp = newComp(d, `lcup_${nation}`, 'league', nation, ldef);
        buildBracket(d, comp, order, ldef.fracs, 4, busy); // Tuesdays (day 1 of a season is a Saturday)
        comp.note = ldef.tiers === 'top' ? `The ${DIVISION_NAMES[use[0]]} clubs only.` : `Every club in the ${use.map((x) => DIVISION_NAMES[x]).join(', ')}.`;
        C.list.push(comp);
      }
    }
  });
  // 2.36: continental competitions, on dates clear of every domestic round (and the days either side of league cups)
  const near = new Set();
  C.list.forEach((c) => c.rounds.forEach((r) => { near.add(r.day); if (c.kind === 'league') { near.add(r.day - 1); near.add(r.day + 1); } }));
  startContinental(d, near);
  // tell the user what they're in
  C.list.forEach((comp) => {
    if (isContinental(comp)) {
      const mine = comp.rounds.flatMap((r) => r.ties).filter((t) => involves(t, d.userClubId));
      if (!mine.length) return;
      const opp = mine.map((t) => `${t.homeId === d.userClubId ? '' : '@'}${d.clubs[t.homeId === d.userClubId ? t.awayId : t.homeId].name}`).join(', ');
      pushInbox(d, { id: `msg_comp_${comp.id}_${season}`, category: 'cup', title: `We're in the ${comp.name}!`, body: `${comp.format === 'league' ? 'League phase' : `Group ${mine[0].group}`} opponents: ${opp}.\n\n${comp.note}\n\nEntry money: ${formatMoney((CONT_PRIZES[comp.id] || {}).entry || 0)}, plus a bonus for every win and draw.` });
      return;
    }
    const t = comp.rounds[0].ties.find((x) => involves(x, d.userClubId));
    const bye = comp.byes.includes(d.userClubId);
    if (!t && !bye) return;
    const body = t
      ? `We play ${d.clubs[t.homeId === d.userClubId ? t.awayId : t.homeId].name} ${t.neutral ? `at ${comp.venue || 'a neutral venue'}` : t.homeId === d.userClubId ? 'at home' : 'away'} in the ${comp.rounds[0].name.toLowerCase()} on ${gameDate(season, t.day)}.`
      : `We have a bye to the ${comp.rounds[1] ? comp.rounds[1].name.toLowerCase() : 'next round'}.`;
    pushInbox(d, { id: `msg_comp_${comp.id}_${season}`, category: 'cup', title: `${comp.name} ${season > 0 ? `· Season ${season}` : ''}`, body: `${body}\n\n${comp.note}` });
  });
}

/** Daily: draw a round as soon as the previous one is complete. */
export function drawComps(d, pushInbox) {
  if (!compsActive(d)) return;
  d.comps.list.forEach((comp) => {
    if (comp.winnerId || isContinental(comp)) return;
    for (let i = 1; i < comp.rounds.length; i += 1) {
      if (comp.rounds[i].ties.length) continue;
      const prev = comp.rounds[i - 1];
      if (!prev.ties.length || prev.ties.some((t) => !t.winnerId)) return;
      let entrants = [...(i === 1 ? comp.byes : []), ...prev.ties.map((t) => t.winnerId)];
      if (comp.kind === 'super') { // fixed bracket order
        if (comp.rounds[i].neutral || entrants.length === 2) { comp.rounds[i].ties.push(makeTie(d, comp, i, entrants[0], entrants[1])); }
        else for (let k = 0; k < entrants.length; k += 2) comp.rounds[i].ties.push(makeTie(d, comp, i, entrants[k], entrants[k + 1]));
      } else {
        entrants = entrants.sort(() => Math.random() - 0.5);
        for (let k = 0; k < entrants.length; k += 2) comp.rounds[i].ties.push(makeTie(d, comp, i, entrants[k], entrants[k + 1]));
      }
      const t = comp.rounds[i].ties.find((x) => involves(x, d.userClubId));
      if (t) {
        const opp = d.clubs[t.homeId === d.userClubId ? t.awayId : t.homeId];
        pushInbox(d, { id: `msg_compdraw_${comp.id}_${d.calendar.season}_${i}`, category: 'cup', title: `${comp.name} ${comp.rounds[i].name.toLowerCase()}: ${opp.name}`, body: `We face ${opp.name} ${t.neutral ? `at ${comp.venue || 'a neutral venue'}` : t.homeId === d.userClubId ? 'at home' : 'away'} on ${gameDate(d.calendar.season, t.day)}.` });
      }
      return;
    }
  });
  drawContinental(d, pushInbox); // 2.36
}

/** After a comp tie: winner, prize money, news. */
export function compAfterMatch(d, tie, match, { pushInbox, logNews, prize }) {
  const comp = compById(d, tie.competition);
  if (!comp) return;
  if (isContinental(comp)) { contAfterMatch(d, tie, match, { pushInbox, logNews, prize }); return; } // 2.36
  const side = match.winner || (match.score.home >= match.score.away ? 'home' : 'away');
  tie.winnerId = side === 'home' ? tie.homeId : tie.awayId;
  const loserId = tie.winnerId === tie.homeId ? tie.awayId : tie.homeId;
  const P = COMP_PRIZES[comp.kind];
  const last = comp.rounds.length - 1;
  const hw = tie.winnerId === tie.homeId;
  const score = `${hw ? tie.result.home : tie.result.away}-${hw ? tie.result.away : tie.result.home}${tie.result.pens ? ` (${hw ? tie.result.pens.home : tie.result.pens.away}-${hw ? tie.result.pens.away : tie.result.pens.home} pens)` : ''}`;
  if (tie.roundIndex === last) {
    comp.winnerId = tie.winnerId;
    comp.runnerUpId = loserId;
    prize(d, tie.winnerId, P.winner, `${comp.name} winners! ${formatMoney(P.winner)} added to the budget.`, comp.name);
    prize(d, loserId, P.runnerUp, `${comp.name} runners-up: ${formatMoney(P.runnerUp)}.`, comp.name);
    const w = d.clubs[tie.winnerId];
    logNews(d, { type: 'cup', clubId: w.id, text: `${w.name} win the ${comp.name}, beating ${d.clubs[loserId].name} ${score}${comp.venue && tie.neutral ? ` at ${comp.venue}` : ''}.` });
    if (w.id === d.userClubId) pushInbox(d, { id: `msg_compwin_${comp.id}_${d.calendar.season}`, category: 'cup', title: `🏆 We have won the ${comp.name}!`, body: `${w.name} lift the ${comp.name} after beating ${d.clubs[loserId].name} ${score}.` });
  } else {
    const fromFinal = last - tie.roundIndex;
    const exit = fromFinal === 1 ? P.exitSF : fromFinal === 2 ? P.exitQF : P.exitEarly;
    prize(d, loserId, exit, `We went out of the ${comp.name} in the ${tie.roundName.toLowerCase()} (${formatMoney(exit)}).`, comp.name);
  }
}

/** Season end: history, honours for the season's winners, and the standings next season's super cups use. */
export function compsSeasonEnd(d, tables) {
  const C = compsState(d);
  const season = d.calendar.season;
  const honours = [];
  if (compsActive(d)) {
    C.list.forEach((comp) => {
      if (!comp.winnerId) return;
      const key = comp.id;
      C.history[key] = [{ season, winner: d.clubs[comp.winnerId] ? d.clubs[comp.winnerId].name : '—', runnerUp: comp.runnerUpId && d.clubs[comp.runnerUpId] ? d.clubs[comp.runnerUpId].name : '—', name: comp.name }, ...(C.history[key] || [])].slice(0, 20);
      honours.push({ clubId: comp.winnerId, text: `${comp.name} winner (S${season})`, kind: comp.kind, name: comp.name });
    });
  }
  activeNations(d).forEach((nation) => {
    // interleave the top-flight tables (one for most nations; the two MLS conferences)
    const ts = topDivs(nation).map((div) => tables[div] || []).filter((x) => x.length);
    if (!ts.length) return;
    const t = [];
    for (let i = 0; i < Math.max(...ts.map((x) => x.length)); i += 1) ts.forEach((x) => { if (x[i]) t.push(x[i]); });
    const mainCup = d.cup && d.cup.season === season && d.cup.nation === nation && d.cup.winnerId ? d.cup : null;
    let cupRunnerUp = null;
    if (mainCup) { const f = mainCup.rounds[mainCup.rounds.length - 1].ties[0]; cupRunnerUp = f ? (f.winnerId === f.homeId ? f.awayId : f.homeId) : null; }
    C.last[nation] = { season, order: t.map((r) => r.clubId), cupWinner: mainCup ? mainCup.winnerId : null, cupRunnerUp };
  });
  return honours;
}

export const compHistory = (s, id) => (s.comps && s.comps.history && s.comps.history[id]) || [];

/** Winners of this season's competitions (for honours). */
export const compWinners = (s) => (compsActive(s) ? s.comps.list.filter((c) => c.winnerId).map((c) => ({ clubId: c.winnerId, text: `${c.name} winner (S${s.calendar.season})`, kind: c.kind, name: c.name, mgr: CONT_PRIZES[c.id] ? CONT_PRIZES[c.id].mgr : c.kind === 'league' ? 2 : 1 })) : []);

/** Prize money (and an inbox note for the user). */
export function compPrize(d, clubId, amount, reason, name) {
  const club = d.clubs[clubId];
  if (!club || !amount) return;
  club.budget += amount;
  if (clubId === d.userClubId) {
    book(d, 'prize', amount);
    pushInbox(d, { id: `msg_compprize_${clubId}_${d.calendar.season}_${d.calendar.day}_${name.replace(/\W/g, '')}`, category: 'cup', title: `${name} prize money: ${formatMoney(amount)}`, body: reason });
  }
}

/** Every day a competition round is scheduled on (for the international-break picker). */
export const compRoundDays = (s) => (compsActive(s) ? s.comps.list.flatMap((c) => c.rounds.flatMap((r) => r.days || [r.day])) : []);

/* ======================================================================================================
   2.36: continental club competitions
   UEFA (needs 2+ of ENG, ESP, GER, ITA, FRA, NED, POR active): Champions League, Europa League, Conference League —
   16 clubs each: a league phase of 6 matchdays (each club plays 6 different opponents, 3 at home), the top 8 go to
   two-legged quarter- and semi-finals, then a one-off final at a neutral venue.
   CONMEBOL (BRA and ARG active): Libertadores and Sudamericana — 8 clubs: two groups of four (home and away), the top
   two to two-legged semi-finals, then the final. The UCL and Libertadores winners meet in the FIFA Intercontinental Cup.
   Qualification comes from last season's top-flight table (reputation in season 1). Matchdays are Wednesdays (finals
   on Saturdays); two-legged ties carry the first-leg score on the second leg (`agg`), which the engine uses.
   ====================================================================================================== */
export const REGIONS = {
  UEFA: ['ENG', 'ESP', 'GER', 'ITA', 'FRA', 'NED', 'POR', 'BEL', 'TUR', 'SCO', 'AUT', 'SUI', 'GRE', 'DEN'], CONMEBOL: ['BRA', 'ARG'],
  CAF: ['RSA', 'EGY', 'MAR'], AFC: ['JPN', 'KSA'], CONCACAF: ['USA', 'MEX'], // 2.37: the World's regions
};
/** How strong a nation's league is in its region (0 = strongest): decides who keeps places when there are too many. */
export const NATION_RANK = { ENG: 0, ESP: 0, GER: 0, ITA: 0, FRA: 1, NED: 2, POR: 2, BEL: 3, TUR: 3, SCO: 4, AUT: 4, SUI: 4, GRE: 4, DEN: 4, BRA: 0, ARG: 0, EGY: 0, MAR: 0, RSA: 1, JPN: 0, KSA: 0, MEX: 0, USA: 0 };
export const CONTINENTAL = [
  { id: 'ucl', name: 'UEFA Champions League', short: 'Champions League', region: 'UEFA', tier: 0, size: 16, venue: 'Puskás Aréna, Budapest' },
  { id: 'uel', name: 'UEFA Europa League', short: 'Europa League', region: 'UEFA', tier: 1, size: 16, venue: 'Beşiktaş Stadium, Istanbul' },
  { id: 'uecl', name: 'UEFA Conference League', short: 'Conference League', region: 'UEFA', tier: 2, size: 16, venue: 'Red Bull Arena, Leipzig' },
  { id: 'lib', name: 'CONMEBOL Libertadores', short: 'Libertadores', region: 'CONMEBOL', tier: 0, size: 8, venue: 'Estadio Monumental, Lima' },
  { id: 'sud', name: 'CONMEBOL Sudamericana', short: 'Sudamericana', region: 'CONMEBOL', tier: 1, size: 8, venue: 'Estadio Defensores del Chaco, Asunción' },
  { id: 'caf', name: 'CAF Champions League', short: 'CAF Champions League', region: 'CAF', tier: 0, size: 8, venue: 'Stade Mohammed V, Casablanca' },
  { id: 'cafcc', name: 'CAF Confederation Cup', short: 'Confederation Cup', region: 'CAF', tier: 1, size: 8, venue: 'Cairo International Stadium' },
  { id: 'acl', name: 'AFC Champions League Elite', short: 'AFC Champions League', region: 'AFC', tier: 0, size: 8, venue: 'King Abdullah Sports City, Jeddah' },
  { id: 'ccc', name: 'Concacaf Champions Cup', short: 'Concacaf Champions Cup', region: 'CONCACAF', tier: 0, size: 8, venue: 'Estadio Azteca, Mexico City' },
];
/** Places per nation in each tier of competition (ucl / uel / uecl, or lib / sud). */
export const SLOTS = {
  ENG: [3, 2, 2], ESP: [3, 2, 2], GER: [3, 2, 2], ITA: [3, 2, 2], FRA: [2, 2, 2], NED: [1, 3, 3], POR: [1, 3, 3],
  BRA: [4, 4], ARG: [4, 4],
  BEL: [1, 1, 2], TUR: [1, 2, 2], SCO: [1, 1, 2], AUT: [1, 1, 2], SUI: [1, 1, 2], GRE: [1, 1, 2], DEN: [1, 1, 2], // 2.37
  RSA: [2, 2], EGY: [3, 3], MAR: [3, 3], JPN: [4], KSA: [4], USA: [4], MEX: [4],
};
/** 2.37: with 10+ European nations in the game, UEFA competitions have 32 clubs (round of 16). */
export const SLOTS32 = {
  ENG: [4, 3, 3], ESP: [4, 3, 3], GER: [4, 3, 3], ITA: [4, 3, 3], FRA: [3, 3, 3], NED: [2, 3, 3], POR: [2, 3, 3],
  BEL: [2, 2, 3], TUR: [2, 2, 3], SCO: [1, 2, 2], AUT: [1, 2, 2], SUI: [1, 2, 2], GRE: [1, 2, 2], DEN: [1, 2, 2],
};
export const CONT_PRIZES = scaled({
  ucl: { entry: 400000, win: 50000, draw: 15000, exitQF: 250000, exitSF: 450000, runnerUp: 700000, winner: 1200000, rep: 3, mgr: 6 },
  uel: { entry: 200000, win: 25000, draw: 8000, exitQF: 120000, exitSF: 220000, runnerUp: 350000, winner: 600000, rep: 2, mgr: 4 },
  uecl: { entry: 100000, win: 12000, draw: 4000, exitQF: 60000, exitSF: 110000, runnerUp: 170000, winner: 300000, rep: 1, mgr: 3 },
  lib: { entry: 200000, win: 25000, draw: 8000, exitQF: 120000, exitSF: 220000, runnerUp: 350000, winner: 600000, rep: 2, mgr: 4 },
  sud: { entry: 100000, win: 12000, draw: 4000, exitQF: 60000, exitSF: 110000, runnerUp: 170000, winner: 300000, rep: 1, mgr: 3 },
  caf: { entry: 150000, win: 20000, draw: 6000, exitQF: 90000, exitSF: 160000, runnerUp: 250000, winner: 450000, rep: 2, mgr: 4 },
  cafcc: { entry: 80000, win: 10000, draw: 3000, exitQF: 50000, exitSF: 90000, runnerUp: 140000, winner: 250000, rep: 1, mgr: 3 },
  acl: { entry: 200000, win: 25000, draw: 8000, exitQF: 120000, exitSF: 220000, runnerUp: 350000, winner: 600000, rep: 2, mgr: 4 },
  ccc: { entry: 150000, win: 20000, draw: 6000, exitQF: 90000, exitSF: 160000, runnerUp: 250000, winner: 450000, rep: 2, mgr: 4 },
  icc: { entry: 0, win: 0, draw: 0, exitQF: 0, exitSF: 0, runnerUp: 150000, winner: 400000, rep: 2, mgr: 3 },
}, { skip: ['rep', 'mgr'] });
export const isContinental = (comp) => !!(comp && (comp.kind === 'continental' || comp.kind === 'world'));

const contTie = (d, comp, round, homeId, awayId, extra = {}) => ({
  id: uid('cx'), competition: comp.id, compName: comp.name, knockout: false, season: d.calendar.season, roundIndex: comp.rounds.indexOf(round),
  roundName: round.name, round: round.short, day: round.day, homeId, awayId, neutral: false, venue: null, result: null, winnerId: null, ...extra,
});

/** Six rounds of a 16-club league phase (circle method; tries a few orders to keep same-nation pairings rare). */
function swissRounds(d, ids) {
  let best = null;
  for (let attempt = 0; attempt < 30; attempt += 1) {
    const order = attempt === 0 ? ids.slice() : ids.slice().sort(() => Math.random() - 0.5);
    const n = order.length;
    const rounds = [];
    const arr = order.slice();
    for (let r = 0; r < 6; r += 1) {
      const pairs = [];
      for (let i = 0; i < n / 2; i += 1) {
        const a = arr[i]; const b = arr[n - 1 - i];
        pairs.push((r + i) % 2 === 0 ? [a, b] : [b, a]);
      }
      rounds.push(pairs);
      arr.splice(1, 0, arr.pop()); // rotate all but the first
    }
    const nat = (id) => divNation(d.clubs[id].division || 1);
    const clash = rounds.flat().filter(([a, b]) => nat(a) === nat(b)).length;
    if (!best || clash < best.clash) best = { rounds, clash };
    if (clash === 0) break;
  }
  // 3.0.1: repair the clashes left over — swap partners between two matches of the same round, as long as nobody
  // ends up facing a club they already play (UEFA keeps clubs of one nation apart in the league phase).
  const nat = (id) => divNation(d.clubs[id].division || 1);
  const key = (a, b) => (a < b ? `${a}|${b}` : `${b}|${a}`);
  const met = new Set(best.rounds.flat().map(([a, b]) => key(a, b)));
  for (let pass = 0; pass < 4; pass += 1) {
    let fixed = false;
    best.rounds.forEach((pairs) => pairs.forEach((p, k) => {
      if (nat(p[0]) !== nat(p[1])) return;
      for (let j = 0; j < pairs.length; j += 1) {
        if (j === k) continue;
        const q = pairs[j];
        // try (p0 v q1, q0 v p1)
        if (nat(p[0]) !== nat(q[1]) && nat(q[0]) !== nat(p[1]) && !met.has(key(p[0], q[1])) && !met.has(key(q[0], p[1]))) {
          met.delete(key(p[0], p[1])); met.delete(key(q[0], q[1]));
          const np = [p[0], q[1]]; const nq = [q[0], p[1]];
          pairs[k] = np; pairs[j] = nq; met.add(key(...np)); met.add(key(...nq));
          fixed = true; return;
        }
      }
    }));
    if (!fixed) break;
  }
  // balance home games: 3 each (swap venues of a match between a club with too many and one with too few)
  const homes = Object.fromEntries(ids.map((id) => [id, 0]));
  best.rounds.flat().forEach(([a]) => { homes[a] += 1; });
  for (let pass = 0; pass < 20; pass += 1) {
    let changed = false;
    best.rounds.forEach((pairs) => pairs.forEach((p, k) => {
      const [a, b] = p;
      if (homes[a] - homes[b] >= 2) { pairs[k] = [b, a]; homes[a] -= 1; homes[b] += 1; changed = true; }
    }));
    if (!changed) break;
  }
  return best.rounds;
}

/** Double round-robin for a group of four (6 rounds). */
function groupRounds(ids) {
  const [a, b, c, e] = ids;
  const first = [[[a, b], [c, e]], [[e, a], [b, c]], [[a, c], [e, b]]];
  return [...first, ...first.map((pairs) => pairs.map(([x, y]) => [y, x]))];
}

/** Clubs that qualify for each continental competition of a region this season. */
function continentalEntrants(d, region) {
  const nations = REGIONS[region].filter((n) => activeNations(d).includes(n));
  if (nations.length < 2) return null;
  const queues = {};
  nations.forEach((n) => {
    const tierOne = new Set(topDivs(n).flatMap((div) => clubsInDivision(d, div).map((c) => c.id)));
    const st = nationStanding(d, n);
    const order = [...st.order.filter((id) => tierOne.has(id)), ...[...tierOne].filter((id) => !st.order.includes(id))];
    queues[n] = order;
  });
  const comps = CONTINENTAL.filter((c) => c.region === region);
  const big = region === 'UEFA' && nations.length >= 10;
  const slotsOf = (n, tier) => ((big ? SLOTS32[n] : SLOTS[n]) || [])[tier] || 0;
  const sizeOf = (def) => (big ? 32 : def.size);
  // in the 32-club format, a nation never sends more than 60% of its top flight to continental football
  const cap = {}; const taken = {};
  nations.forEach((n) => { cap[n] = big ? Math.max(1, Math.ceil(queues[n].length * 0.6)) : queues[n].length; taken[n] = 0; }); // the cap only applies to the 32-club format
  const out = {};
  const rank = (n) => (NATION_RANK[n] ?? 4);
  comps.forEach((def) => {
    // Each nation offers its places; when there are more than the competition holds, the earlier picks of the stronger
    // leagues come first (pick number + league rank), so the big leagues keep their usual places.
    const offers = [];
    nations.forEach((n) => { const k = Math.min(slotsOf(n, def.tier), cap[n] - taken[n]); queues[n].slice(0, Math.max(0, k)).forEach((id, i) => offers.push({ id, n, v: i + rank(n) })); });
    offers.sort((x, y) => x.v - y.v || rank(x.n) - rank(y.n) || nations.indexOf(x.n) - nations.indexOf(y.n));
    const list = offers.slice(0, sizeOf(def)).map((o) => o.id);
    list.forEach((id) => { const o = offers.find((x) => x.id === id); taken[o.n] += 1; });
    list.forEach((id) => { nations.forEach((n) => { const k = queues[n].indexOf(id); if (k >= 0) queues[n].splice(k, 1); }); });
    // fill from the strongest nations' next clubs
    const strength = nations.slice().sort((x, y) => rank(x) - rank(y));
    let guard = 0;
    while (list.length < sizeOf(def) && guard < 400) { const n = strength[guard % strength.length]; if (queues[n].length && taken[n] < cap[n]) { list.push(queues[n].shift()); taken[n] += 1; } guard += 1; if (strength.every((x) => !queues[x].length || taken[x] >= cap[x])) break; }
    out[def.id] = list.slice(0, sizeOf(def));
  });
  return out;
}

/** Season start: builds the region's continental competitions and their league / group phase schedule. */
export function startContinental(d, busyBase) {
  const C = compsState(d);
  const created = [];
  Object.keys(REGIONS).forEach((region) => {
    const entrants = continentalEntrants(d, region);
    if (!entrants) return;
    const defs = CONTINENTAL.filter((c) => c.region === region);
    // One set of dates per region (a club only plays in one competition), each round at least a week after the last.
    // First try to keep clear of the days around league-cup ties; if the season is too short for that, only avoid
    // the ties themselves.
    const big = defs.some((def) => (entrants[def.id] || []).length >= 16);
    const huge = defs.some((def) => (entrants[def.id] || []).length >= 32); // 2.37: 32 clubs, round of 16
    const plan = (base) => {
      const busy = new Set(base);
      let prev = 1;
      const seq = (frac, weekday, gap = 6) => { const day = pickDay(d, frac, weekday, busy, prev + gap); prev = day; return day; };
      const md = (huge ? [0.07, 0.13, 0.19, 0.25, 0.31, 0.37] : [0.1, 0.17, 0.25, 0.33, 0.41, 0.48]).map((f) => seq(f, 5));
      const koDays = (huge ? [[0.44, 0.48], [0.54, 0.58], [0.65, 0.69]] : big ? [[0.56, 0.6], [0.67, 0.71]] : [[0.58, 0.64]]).map(([x, y]) => [seq(x, 5), seq(y, 5)]);
      const finalDay = seq(0.82, 1, 4);
      return { md, koDays, finalDay };
    };
    let dates = plan(busyBase);
    if (dates.finalDay >= seasonLast(d) - 1) dates = plan(compRoundDaysAll(d));
    const { md, koDays, finalDay } = dates;
    defs.forEach((def) => {
      const ids = entrants[def.id] || [];
      const size = ids.length >= 32 ? 32 : ids.length >= 16 ? 16 : ids.length >= 8 ? 8 : 0;
      if (!size) return;
      const clubs = ids.slice(0, size);
      const comp = { id: def.id, kind: 'continental', region, nation: region, name: def.name, short: def.short, season: d.calendar.season, rounds: [], byes: [], winnerId: null, runnerUpId: null, venue: def.venue, format: size >= 16 ? 'league' : 'groups', cut: size === 32 ? 16 : size === 16 ? 8 : 2, clubs, groups: null, note: '' };
      comp.rounds = md.map((day, i) => ({ name: `Matchday ${i + 1}`, short: `MD${i + 1}`, day, phase: 'league', ties: [] }));
      const koNames = size === 32 ? [['Round of 16', 'R16'], ['Quarter-finals', 'QF'], ['Semi-finals', 'SF']] : size === 16 ? [['Quarter-finals', 'QF'], ['Semi-finals', 'SF']] : [['Semi-finals', 'SF']];
      koNames.forEach(([name, short], i) => comp.rounds.push({ name, short, day: koDays[koDays.length - koNames.length + i][0], days: koDays[koDays.length - koNames.length + i], twoLeg: true, phase: 'ko', ties: [] }));
      comp.rounds.push({ name: 'Final', short: 'F', day: finalDay, neutral: true, phase: 'ko', ties: [] });
      let schedule;
      if (size >= 16) { schedule = swissRounds(d, clubs); comp.note = `League phase: six games against six different opponents; the top ${comp.cut} reach the two-legged ${size === 32 ? 'round of 16' : 'quarter-finals'}. One-off final at a neutral venue.`; }
      else {
        const A = [clubs[0], clubs[3], clubs[4], clubs[7]]; const B = [clubs[1], clubs[2], clubs[5], clubs[6]];
        comp.groups = { A, B };
        const ra = groupRounds(A); const rb = groupRounds(B);
        schedule = ra.map((pairs, i) => [...pairs.map((p) => [...p, 'A']), ...rb[i].map((p) => [...p, 'B'])]);
        comp.note = 'Two groups of four, home and away; the top two in each group reach the two-legged semi-finals. One-off final at a neutral venue.';
      }
      schedule.forEach((pairs, i) => { comp.rounds[i].ties = pairs.map(([h, a, g]) => contTie(d, comp, comp.rounds[i], h, a, { phase: 'league', group: g || null })); });
      C.list.push(comp);
      created.push(comp);
      const P = CONT_PRIZES[def.id];
      clubs.forEach((id) => { const c = d.clubs[id]; if (c) c.budget += P.entry; if (id === d.userClubId) book(d, 'prize', P.entry); });
    });
  });
  return created;
}

/** League-phase / group standings. */
export function contStandings(s, comp, group = null) {
  const rows = {};
  const ids = group && comp.groups ? comp.groups[group] : comp.clubs;
  ids.forEach((id) => { rows[id] = { clubId: id, p: 0, w: 0, d: 0, l: 0, gf: 0, ga: 0, pts: 0 }; });
  comp.rounds.filter((r) => r.phase === 'league').forEach((r) => r.ties.forEach((t) => {
    if (!t.result || (group && t.group !== group)) return;
    const h = rows[t.homeId]; const a = rows[t.awayId];
    if (!h || !a) return;
    h.p += 1; a.p += 1; h.gf += t.result.home; h.ga += t.result.away; a.gf += t.result.away; a.ga += t.result.home;
    if (t.result.home > t.result.away) { h.w += 1; a.l += 1; h.pts += 3; } else if (t.result.home < t.result.away) { a.w += 1; h.l += 1; a.pts += 3; } else { h.d += 1; a.d += 1; h.pts += 1; a.pts += 1; }
  }));
  return Object.values(rows).sort((x, y) => y.pts - x.pts || (y.gf - y.ga) - (x.gf - x.ga) || y.gf - x.gf || ((s.clubs[y.clubId] || {}).reputation || 0) - ((s.clubs[x.clubId] || {}).reputation || 0));
}

/** Creates the two legs of a knockout pairing: the first leg at the lower seed, the second at the higher seed. */
function twoLegs(d, comp, round, higher, lower) {
  const pairId = uid('pair');
  const l1 = contTie(d, comp, round, lower, higher, { leg: 1, pairId, roundName: `${round.name} · 1st leg`, day: round.days[0] });
  const l2 = contTie(d, comp, round, higher, lower, { leg: 2, pairId, roundName: `${round.name} · 2nd leg`, day: round.days[1], knockout: true, agg: null });
  round.ties.push(l1, l2);
}

/** Daily: draws the knockout rounds of continental competitions when the previous stage is done. */
export function drawContinental(d, pushInbox) {
  compsState(d).list.filter(isContinental).forEach((comp) => {
    if (comp.winnerId) return;
    const idx = comp.rounds.findIndex((r) => r.phase === 'ko' && !r.ties.length);
    if (idx < 0) return;
    const prev = comp.rounds.slice(0, idx);
    if (prev.some((r) => r.ties.some((t) => !t.result))) return;
    if (prev.some((r) => r.twoLeg && r.ties.some((t) => t.leg === 2 && !t.winnerId))) return;
    const round = comp.rounds[idx];
    if (comp.kind === 'world') return;
    let seeds;
    if (prev.every((r) => r.phase === 'league')) {
      if (comp.format === 'league') seeds = contStandings(d, comp).slice(0, comp.cut || 8).map((r) => r.clubId);
      else { const a = contStandings(d, comp, 'A'); const b = contStandings(d, comp, 'B'); seeds = [a[0].clubId, b[0].clubId, b[1].clubId, a[1].clubId]; }
    } else {
      const last = prev[prev.length - 1];
      seeds = last.ties.filter((t) => t.leg === 2 || !last.twoLeg).map((t) => t.winnerId);
    }
    if (round.name === 'Final') round.ties = [contTie(d, comp, round, seeds[0], seeds[1], { knockout: true, neutral: true, venue: comp.venue })];
    else if (prev.every((r) => r.phase === 'league')) {
      const n = seeds.length; // 1v8, 4v5, 2v7, 3v6 (so 1 and 2 can only meet in the final)
      const order = n === 16 ? [[0, 15], [7, 8], [3, 12], [4, 11], [1, 14], [6, 9], [2, 13], [5, 10]] : n === 8 ? [[0, 7], [3, 4], [1, 6], [2, 5]] : [[0, 2], [1, 3]];
      order.forEach(([x, y]) => twoLegs(d, comp, round, seeds[x], seeds[y]));
    } else {
      for (let k = 0; k < seeds.length; k += 2) twoLegs(d, comp, round, seeds[k], seeds[k + 1]);
    }
    const mine = round.ties.find((t) => involves(t, d.userClubId));
    if (mine) {
      const opp = d.clubs[mine.homeId === d.userClubId ? mine.awayId : mine.homeId];
      pushInbox(d, { id: `msg_compdraw_${comp.id}_${d.calendar.season}_${idx}`, category: 'cup', title: `${comp.short}: ${round.name.toLowerCase()} against ${opp.name}`, body: round.twoLeg ? `Two legs against ${opp.name}: ${gameDate(d.calendar.season, round.days[0])} and ${gameDate(d.calendar.season, round.days[1])}.` : `The final against ${opp.name} at ${comp.venue} on ${gameDate(d.calendar.season, round.day)}.` });
    }
  });
  drawIcc(d, pushInbox); // 2.37: the Intercontinental Cup (every continent's champions)
}

/** FIFA Intercontinental Cup: once every top continental competition has a winner, the non-European champions play
 *  off (Libertadores / Concacaf / CAF / AFC; an odd one out gets a bye), and the survivor meets the UCL winner. */
function drawIcc(d, pushInbox) {
  const C = compsState(d);
  const tops = C.list.filter((c) => c.kind === 'continental' && (CONTINENTAL.find((x) => x.id === c.id) || {}).tier === 0);
  let icc = C.list.find((c) => c.id === 'icc');
  if (!icc) {
    if (tops.length < 2 || tops.some((c) => !c.winnerId)) return;
    const ucl = tops.find((c) => c.id === 'ucl');
    let stage = ['lib', 'ccc', 'caf', 'acl'].map((id) => tops.find((c) => c.id === id)).filter(Boolean).map((c) => c.winnerId);
    if (!ucl) stage = tops.map((c) => c.winnerId);
    const specs = [];
    while (stage.length > 1) {
      const next = [];
      const ties = [];
      let rest = stage;
      if (rest.length % 2 === 1) { next.push(rest[0]); rest = rest.slice(1); }
      for (let k = 0; k < rest.length; k += 2) { ties.push([rest[k], rest[k + 1]]); next.push({ r: specs.length, k: ties.length - 1 }); }
      specs.push(ties);
      stage = next;
    }
    if (ucl) specs.push([[ucl.winnerId, stage[0]]]);
    const busy = new Set(compRoundDaysAll(d));
    let prev = d.calendar.day + 2;
    const names = specs.map((_, i) => (i === specs.length - 1 ? 'Final' : i === specs.length - 2 ? 'Challenger Cup' : 'First round'));
    const rounds = specs.map((_, i) => { const day = pickDay(d, 0.86 + i * 0.04, 1, busy, prev + 5); prev = day; return { name: names[i], short: names[i] === 'Final' ? 'F' : `R${i + 1}`, day, neutral: true, phase: 'ko', ties: [] }; });
    if (rounds[rounds.length - 1].day >= seasonLast(d)) return; // no room left this season
    icc = { id: 'icc', kind: 'world', region: 'FIFA', nation: 'FIFA', name: 'FIFA Intercontinental Cup', short: 'Intercontinental Cup', season: d.calendar.season, rounds, specs, byes: [], winnerId: null, runnerUpId: null, venue: 'Lusail Stadium, Qatar', note: 'The champions of every continent: the rest play off for a final against the champions of Europe.' };
    C.list.push(icc);
    if (tops.some((c) => c.winnerId === d.userClubId)) pushInbox(d, { id: `msg_icc_${d.calendar.season}`, category: 'cup', title: 'FIFA Intercontinental Cup', body: `As continental champions we are in the FIFA Intercontinental Cup at ${icc.venue}. ${rounds.length > 1 ? `It starts on ${gameDate(d.calendar.season, rounds[0].day)}.` : `The final is on ${gameDate(d.calendar.season, rounds[0].day)}.`}` });
  }
  if (icc.winnerId || !icc.specs) return;
  const idx = icc.rounds.findIndex((r) => !r.ties.length);
  if (idx < 0) return;
  if (icc.rounds.slice(0, idx).some((r) => r.ties.some((t) => !t.winnerId))) return;
  const resolve = (x) => (typeof x === 'string' ? x : icc.rounds[x.r].ties[x.k] ? icc.rounds[x.r].ties[x.k].winnerId : null);
  const round = icc.rounds[idx];
  round.ties = icc.specs[idx].map(([a, b]) => contTie(d, icc, round, resolve(a), resolve(b), { knockout: true, neutral: true, venue: icc.venue }));
}

const compRoundDaysAll = (s) => (s.comps && s.comps.list ? s.comps.list.flatMap((c) => c.rounds.flatMap((r) => r.days || [r.day])) : []);

/** After a continental tie. */
export function contAfterMatch(d, tie, match, { pushInbox, logNews, prize }) {
  const comp = compById(d, tie.competition);
  const P = CONT_PRIZES[comp.id] || CONT_PRIZES.uecl;
  const pay = (id, amount) => { const c = d.clubs[id]; if (!c || !amount) return; c.budget += amount; if (id === d.userClubId) book(d, 'prize', amount); };
  if (tie.phase === 'league') {
    const r = tie.result;
    if (r.home > r.away) pay(tie.homeId, P.win); else if (r.away > r.home) pay(tie.awayId, P.win); else { pay(tie.homeId, P.draw); pay(tie.awayId, P.draw); }
    return;
  }
  const round = comp.rounds[tie.roundIndex];
  if (tie.leg === 1) {
    const l2 = round.ties.find((t) => t.pairId === tie.pairId && t.leg === 2);
    if (l2) l2.agg = { home: tie.result.away, away: tie.result.home }; // leg 2's home side was leg 1's away side
    return;
  }
  const side = match.tieWinner || match.winner || (tie.result.home >= tie.result.away ? 'home' : 'away');
  tie.winnerId = side === 'home' ? tie.homeId : tie.awayId;
  const loserId = tie.winnerId === tie.homeId ? tie.awayId : tie.homeId;
  if (round.name === 'Final') {
    comp.winnerId = tie.winnerId;
    comp.runnerUpId = loserId;
    prize(d, tie.winnerId, P.winner, `${comp.name} winners! ${formatMoney(P.winner)}.`, comp.short);
    prize(d, loserId, P.runnerUp, `${comp.name} runners-up: ${formatMoney(P.runnerUp)}.`, comp.short);
    const w = d.clubs[tie.winnerId];
    w.reputation = Math.min(99, w.reputation + P.rep);
    const hw = tie.winnerId === tie.homeId;
    const score = `${hw ? tie.result.home : tie.result.away}-${hw ? tie.result.away : tie.result.home}${tie.result.pens ? ' on penalties' : ''}`;
    logNews(d, { type: 'cup', clubId: w.id, text: `${w.name} win the ${comp.name}, beating ${d.clubs[loserId].name} ${score} at ${comp.venue}.` });
    if (w.id === d.userClubId) {
      pushInbox(d, { id: `msg_compwin_${comp.id}_${d.calendar.season}`, category: 'cup', title: `🏆 Champions: ${comp.name}!`, body: `${w.name} are ${comp.region === 'FIFA' ? 'world' : comp.region === 'UEFA' ? 'European' : 'South American'} champions after beating ${d.clubs[loserId].name} ${score}. Club reputation +${P.rep}.` });
    }
  } else {
    const exit = round.name === 'Semi-finals' ? P.exitSF : P.exitQF;
    prize(d, loserId, exit, `We went out of the ${comp.name} in the ${round.name.toLowerCase()} (${formatMoney(exit)}).`, comp.short);
  }
}
