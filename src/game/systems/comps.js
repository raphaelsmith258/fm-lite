// FM-Lite · game/systems/comps.js (2.35: real domestic competitions beyond the league and the main cup)
// A small knockout engine shared by:
//   - League cups (in the nation the user manages in, like the main cup): EFL Cup, Taça da Liga, Carling Knockout.
//   - Super cups (every active nation): Community Shield, Supercopa de España, DFL-Supercup, Supercoppa Italiana,
//     Trophée des Champions, Johan Cruyff Shield, Supertaça, MTN8, Supercopa do Brasil, Trofeo de Campeones.
// Ties are ordinary fixtures (competition = the comp's id, knockout: true, compName) returned by allFixtures, so the
// match engine, match day, quick sim and results all work unchanged. Rounds use weekdays the calendar leaves free
// (super cups at weekends, day % 7 === 1/2 = Sat/Sun; league cups on Tuesdays, day % 7 === 4; leagues play on 3 and 6,
// the main cup on 6; international breaks avoid every competition day).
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
};
export const COMP_PRIZES = {
  league: { winner: 300000, runnerUp: 120000, exitSF: 60000, exitQF: 30000, exitEarly: 10000 },
  super: { winner: 120000, runnerUp: 50000, exitSF: 20000, exitQF: 10000, exitEarly: 5000 },
};
const ROUND_NAMES = { 2: ['Final', 'F'], 4: ['Semi-finals', 'SF'], 8: ['Quarter-finals', 'QF'], 16: ['Round of 16', 'R16'], 32: ['Round of 32', 'R32'], 64: ['Round of 64', 'R64'] };

export function compsState(d) {
  if (!d.comps) d.comps = { season: 0, list: [], history: {}, last: {} };
  return d.comps;
}
export const compsActive = (s) => !!(s.comps && s.comps.season === s.calendar.season);
export const compTies = (s) => (compsActive(s) ? s.comps.list.flatMap((c) => c.rounds.flatMap((r) => r.ties)) : []);
export const compById = (s, id) => (s.comps && s.comps.list ? s.comps.list.find((c) => c.id === id) : null);
export const isComp = (s, f) => !!(f && f.competition && f.competition !== 'cup' && compById(s, f.competition));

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
  const top = nationDivs(nation).sort((a, b) => divTier(a) - divTier(b))[0];
  const tierOne = clubsInDivision(d, top).map((c) => c.id);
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
  // tell the user what they're in
  C.list.forEach((comp) => {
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
    if (comp.winnerId) return;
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
}

/** After a comp tie: winner, prize money, news. */
export function compAfterMatch(d, tie, match, { pushInbox, logNews, prize }) {
  const comp = compById(d, tie.competition);
  if (!comp) return;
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
    const top = nationDivs(nation).sort((a, b) => divTier(a) - divTier(b))[0];
    const t = tables[top];
    if (!t || !t.length) return;
    const mainCup = d.cup && d.cup.season === season && d.cup.nation === nation && d.cup.winnerId ? d.cup : null;
    let cupRunnerUp = null;
    if (mainCup) { const f = mainCup.rounds[mainCup.rounds.length - 1].ties[0]; cupRunnerUp = f ? (f.winnerId === f.homeId ? f.awayId : f.homeId) : null; }
    C.last[nation] = { season, order: t.map((r) => r.clubId), cupWinner: mainCup ? mainCup.winnerId : null, cupRunnerUp };
  });
  return honours;
}

export const compHistory = (s, id) => (s.comps && s.comps.history && s.comps.history[id]) || [];

/** Winners of this season's competitions (for honours). */
export const compWinners = (s) => (compsActive(s) ? s.comps.list.filter((c) => c.winnerId).map((c) => ({ clubId: c.winnerId, text: `${c.name} winner (S${s.calendar.season})`, kind: c.kind, name: c.name })) : []);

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
export const compRoundDays = (s) => (compsActive(s) ? s.comps.list.flatMap((c) => c.rounds.map((r) => r.day)) : []);
