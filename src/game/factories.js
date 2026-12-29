// FM-Lite · game/factories.js (split from FootballManager.jsx; see ARCHITECTURE.md)
import { M, REAL_MONEY, moneyScale, setMoneyScale } from './moneyScale.js';
import { seedStadium } from './stadium.js';
import { startComps } from './systems/comps.js';
import { ALL_CLUB_SEEDS, allSeedSlots, CONFIG, DIVISION_NAMES, DIV_IDS, WORLDS, activeDivs, divAbove, divBelow, FIRST_NAMES, FORMATIONS, LAST_NAMES, NATIONS, PROMOTION_PLACES, SHIRT_POOLS, applySeasonCalendar, promotionPlaces, divNation, divTier, nameFor, randomNation } from './config.js';
import { autoSelectLineup, generateAttrs } from './engine/match.js';
import { aiChooseFormations, assignDpos, randomPersonality } from './engine/tactics.js';
import { getSquad, getUserClub, getWageBill } from './selectors.js';
import { startCup } from './systems/competitions.js';
import { mergedSeeds, replaceSquad } from './systems/database.js';
import { ensureModules } from './systems/fun.js';
import { pushInbox, refreshMarket } from './systems/scouting.js';
import { youthIntake } from './systems/youth.js';
import { clamp, formatMoney, pick, rand, randInt, round1k, uid, resetUid } from './utils.js';



/* =============================================================================
   3. DATA FACTORIES
   ========================================================================== */

/**
 * Season stats. apps, motm and cupGoals count every competition; goals, assists and the detailed stats (2.4) are
 * league only, so per-90 numbers line up: lapps/starts/min, sh/sot/xg/xa/kp, pas/pc, tkl/int/drb, fls/yc/rc,
 * sv/ga/cs (keepers and defenders) and km.
 */
export const emptyStats = () => ({
  apps: 0, goals: 0, assists: 0, motm: 0, cupGoals: 0,
  lapps: 0, starts: 0, min: 0, sh: 0, sot: 0, xg: 0, xa: 0, kp: 0, pas: 0, pc: 0, tkl: 0, int: 0, drb: 0, fls: 0, yc: 0, rc: 0, sv: 0, ga: 0, cs: 0, km: 0,
});

/** Per-player fields added by ratings + training. Also used to back-fill players in old saves. */
export const defaultContract = () => ({
  status: 'content', // content | demanding | transferRequest
  unhappyWeeks: 0,
  demandWage: 0,
  rejections: 0,
  lastOfferSeason: 0,
  lastOfferDay: -999,
  cooldownSeason: 0,
  cooldownDay: -999,
});

export const newPlayerFields = () => ({
  career: [], // one row per completed season: club, division, apps, goals, rating, OVR
  transfers: [], // moves between clubs: { season, day, from, to, fee }
  honours: [], // e.g. "Cup winner (S2)"
  lastTransfer: { season: 0, day: -999 },
  squadRole: 'Auto', // Auto = derived from rank in squad; otherwise a promised role from contract talks
  benchStreak: 0, // consecutive club matches not played while fit
  contract: defaultContract(),
  avgRating: 0, // season average match rating (0 = no rated games yet)
  ratingCount: 0,
  lastMatchRating: 0,
  form: [], // last 5 match ratings
  weekMinutes: 0, // minutes played since the last weekly training session
  developmentProgress: 0, // hidden: +100 => +1 OVR, -100 => -1 OVR
  trainingFocus: 'None',
  stats: emptyStats(),
});

export function calcMarketValue(p) {
  const base = M(10000) * Math.pow(1.15, p.ovr - 40);
  // 3.0.1: value keeps falling past 33 (a 35-year-old was worth as much as a 32-year-old).
  const ageF = p.age <= 21 ? 1.35 : p.age <= 25 ? 1.15 : p.age <= 29 ? 1 : p.age <= 31 ? 0.75 : p.age <= 33 ? 0.45 : p.age === 34 ? 0.3 : p.age === 35 ? 0.2 : 0.12;
  const potF = p.age <= 24 ? 1 + Math.max(0, p.potential - p.ovr) * 0.03 : 1;
  const contractF = p.contractYears <= 1 ? 0.75 : 1;
  return Math.max(M(10000), round1k(base * ageF * potF * contractF));
}

export function calcWage(p) {
  return Math.round(M(300 + 80 * Math.pow(1.12, p.ovr - 40)) / M(50)) * M(50);
}

export function nextShirtNumber(taken, position) {
  const n = SHIRT_POOLS[position].find((x) => !taken.has(x));
  if (n) return n;
  let k = 32;
  while (taken.has(k)) k += 1;
  return k;
}

export function generatePlayer({ position, base, clubId = null, number = 0, ageRange = [17, 34], nation = null }) {
  const age = randInt(ageRange[0], ageRange[1]);
  // 2.5: a realistic age curve around the club's level (`base`), so a new world already looks like a settled one.
  // Before, every age was generated at the same level and youngsters' potential averaged ~11 above it, so leagues
  // kept getting stronger for about ten seasons.
  const shape = CONFIG.GEN_AGE_CURVE;
  const offset = shape[clamp(age, 16, 36)] ?? 0;
  const star = age >= 24 && age <= 31 && Math.random() < CONFIG.GEN_STAR_CHANCE ? randInt(4, 9) : 0;
  const ovr = clamp(Math.round(base + offset + rand(-6, 6) + star), 35, 92);
  // Young players' potential centres on the prime level (base + PRIME), with a rare wonderkid.
  const wonderkid = age <= 21 && Math.random() < CONFIG.GEN_WONDERKID_CHANCE ? randInt(8, 20) : 0;
  const ceiling = Math.round(base + CONFIG.GEN_PRIME + rand(-6, 6) + wonderkid);
  const headroom = age <= 23 ? Math.max(age <= 20 ? 4 : 2, ceiling - ovr) : age <= 26 ? Math.max(0, Math.min(4, ceiling - ovr)) : 0;
  const nat = nation || randomNation('RSA');
  const p = {
    id: uid('pl'),
    name: nameFor(nat),
    nation: nat,
    age,
    position,
    ovr,
    potential: clamp(ovr + headroom, ovr, 96),
    fitness: randInt(90, 100),
    morale: randInt(55, 80),
    contractYears: randInt(1, 5),
    clubId,
    number,
    injuryDays: 0,
    value: 0,
    wage: 0,
    ...newPlayerFields(),
  };
  assignDpos(p);
  p.at = generateAttrs(position, ovr, age, p.dpos);
  p.pers = randomPersonality();
  p.caps = 0;
  p.intGoals = 0;
  p.value = calcMarketValue(p);
  p.wage = calcWage(p);
  return p;
}

export function generateProspect(level, potBonus = 0) {
  const age = randInt(15, 17);
  const ovr = clamp(randInt(42, 50) + level * 2 + (age - 16) * 2, 40, 62);
  return {
    id: uid('yth'),
    name: `${pick(FIRST_NAMES)} ${pick(LAST_NAMES)}`,
    age,
    position: pick(['GK', 'DEF', 'DEF', 'DEF', 'MID', 'MID', 'MID', 'FWD', 'FWD']),
    ovr,
    potential: clamp(ovr + randInt(14, 24) + level * 3 + potBonus, ovr + 6, 94),
    potWidth: randInt(14, 20),
    potBias: Math.random(),
    daysInAcademy: 0,
  };
}

/** Visible potential range: always contains the true potential and narrows over ~150 days in the academy. */
export function prospectRange(p) {
  const width = Math.max(2, Math.round(p.potWidth * Math.max(0.12, 1 - p.daysInAcademy / 150)));
  const low = clamp(Math.round(p.potential - width * p.potBias), 30, 99);
  return [low, clamp(Math.max(low + width, p.potential), low, 99)];
}

export const youthWage = (ovr) => Math.round(M(350 + Math.max(0, ovr - 40) * 15) / M(50)) * M(50);

export const defaultScouts = () => [
  { id: 'scout_1', name: `${pick(FIRST_NAMES)} ${pick(LAST_NAMES)}`, judging: 4 },
  { id: 'scout_2', name: `${pick(FIRST_NAMES)} ${pick(LAST_NAMES)}`, judging: 3 },
];

export const clubBaseRating = (rep) => 30 + rep * 0.48;

/** 2.40: a club's normal budget for its reputation (the same curve AI clubs reinvest above). */
export const clubBudgetFor = (rep) => {
  const r = rep || 50;
  // Real-world money (new careers) also spreads wealth like real football: the giants have many times a small club's money.
  return round1k(M(r * r * 600) * (moneyScale() > 1 ? Math.max(0.35, (r / 75) ** 4) : 1)); // floor: small clubs keep a cushion
};

export function createClub(seed, index) {
  return {
    id: `club_${index}`,
    name: seed.name,
    short: seed.short,
    primary: seed.primary,
    secondary: seed.secondary,
    reputation: seed.rep,
    division: seed.division || 1,
    stadium: seedStadium(seed), // 2.40: real ground (database) or one sized by reputation
    budget: seed.budget ? round1k(seed.budget) : clubBudgetFor(seed.rep), // 2.40: a database Budget wins
    lastWeeklyWages: 0,
    playerIds: [],
    tactics: {
      formation: pick(Object.keys(FORMATIONS)),
      mentality: seed.rep > 72 ? 'Attacking' : seed.rep < 62 ? 'Defensive' : 'Balanced',
      pressing: pick(['Low', 'Medium', 'High']),
      lineup: [],
      bench: [],
    },
  };
}

/**
 * Double round-robin via the circle method. 2.6: an odd number of clubs gets a bye each round, and `days` (one day per
 * round) places the rounds on a longer calendar. Without `days`, rounds are a week apart as before.
 */
export function createFixtures(clubIds, season, days = null, cycles = 1) {
  const arr = [...clubIds];
  if (arr.length % 2 === 1) arr.push(null);
  const n = arr.length;
  const rounds = [];
  for (let r = 0; r < n - 1; r += 1) {
    const round = [];
    for (let i = 0; i < n / 2; i += 1) {
      const a = arr[i];
      const b = arr[n - 1 - i];
      round.push(r % 2 === 0 ? [a, b] : [b, a]);
    }
    rounds.push(round);
    arr.splice(1, 0, arr.pop());
  }
  const once = [...rounds, ...rounds.map((round) => round.map(([a, b]) => [b, a]))];
  // 2.6: small leagues in a long season play each other more than twice (like Scotland), so they keep pace.
  const all = cycles > 1 ? Array.from({ length: cycles }, (_, c) => (c % 2 === 0 ? once : once.map((round) => round.map(([a, b]) => [b, a])))).flat() : once;
  return all.flatMap((round, ri) => round.filter(([a, b]) => a !== null && b !== null).map(([homeId, awayId]) => ({
    id: uid('fx'),
    season,
    round: ri + 1,
    day: days ? days[ri] : CONFIG.FIRST_MATCH_DAY + ri * CONFIG.MATCH_INTERVAL_DAYS,
    homeId,
    awayId,
    result: null,
  })));
}

/** League rounds for n clubs (a double round-robin; odd numbers add a bye round). */
export const leagueRounds = (n) => (n < 2 ? 0 : n % 2 === 1 ? 2 * n : 2 * (n - 1));

/** Classic dates (CONFIG.CUP_DAYS) as fractions of the classic season, plus three earlier rounds for big nations. */
const LONG_CUP_FRACTIONS = [0.05, 0.09, 0.13, 0.17, 0.3, 0.5, 0.7, 0.9];

/**
 * 2.6: the calendar for a career whose biggest league needs more than 18 rounds (null when every league fits the
 * classic weekly calendar, so those careers are unchanged). League rounds are played at weekends (day % 7 === 3) and
 * midweek (day % 7 === 6), skipping the cup dates (also midweek). Days 4–5 of every week stay free, so international
 * breaks still find room. Transfer windows stretch with the season.
 */
export function buildSeasonCalendar(s) {
  const sizes = activeDivs(s).map((div) => clubsInDivision(s, div).length);
  const maxRounds = Math.max(0, ...sizes.map(leagueRounds));
  const classicRounds = 2 * (10 - 1);
  if (maxRounds <= classicRounds) return null;
  const isWeekend = (day) => day % 7 === 3;
  const isMidweek = (day) => day % 7 === 6;
  const weeks = Math.ceil((maxRounds + LONG_CUP_FRACTIONS.length) / 2);
  const span = CONFIG.FIRST_MATCH_DAY + weeks * 7;
  const cupDays = [];
  LONG_CUP_FRACTIONS.forEach((frac) => {
    let day = Math.max(6, Math.round(span * frac));
    while (!isMidweek(day) || cupDays.includes(day)) day += 1;
    cupDays.push(day);
  });
  const leagueDays = [];
  for (let day = CONFIG.FIRST_MATCH_DAY; leagueDays.length < maxRounds; day += 1) {
    if ((isWeekend(day) || isMidweek(day)) && !cupDays.includes(day)) leagueDays.push(day);
  }
  const last = leagueDays[leagueDays.length - 1];
  const k = last / (CONFIG.FIRST_MATCH_DAY + (classicRounds - 1) * CONFIG.MATCH_INTERVAL_DAYS);
  const windows = CONFIG.TRANSFER_WINDOWS.map(([a, b], i) => (i === 0 ? [a, Math.round(b * k)] : [Math.round(a * k), Math.round(b * k)]));
  return { last, rounds: maxRounds, leagueDays, cupDays: cupDays.filter((day) => day < last), windows };
}

/** How many times a league plays its double round-robin: 1, or 2 for a small league in a long season. */
export const leagueCycles = (cal, n) => (cal && leagueRounds(n) ? Math.max(1, Math.min(2, Math.floor(cal.rounds / leagueRounds(n)))) : 1);

/** The days a league with `rounds` rounds plays on: spread evenly over the season so every league ends together. */
export function leagueDaysFor(cal, rounds) {
  if (!cal || rounds < 1) return null;
  if (rounds === 1) return [cal.leagueDays[cal.leagueDays.length - 1]];
  const step = (cal.leagueDays.length - 1) / (rounds - 1);
  return Array.from({ length: rounds }, (_, i) => cal.leagueDays[Math.round(i * step)]);
}

/** Creates a club from a seed with a full generated squad and adds it to the state. */
export function addSeededClub(state, seed, index) {
  const club = createClub(seed, index);
  const taken = new Set();
  const names = new Set(); // 3.0.1: no two team-mates with the same name
  Object.entries(CONFIG.SQUAD_TEMPLATE).forEach(([pos, count]) => {
    for (let k = 0; k < count; k += 1) {
      const number = nextShirtNumber(taken, pos);
      taken.add(number);
      const p = generatePlayer({ position: pos, base: clubBaseRating(seed.rep), clubId: club.id, number, nation: randomNation(divNation(club.division)) });
      for (let g = 0; g < 8 && names.has(p.name); g += 1) p.name = nameFor(p.nation);
      names.add(p.name);
      state.players[p.id] = p;
      club.playerIds.push(p.id);
    }
  });
  const sel = autoSelectLineup(club.playerIds.map((id) => state.players[id]), club.tactics.formation);
  club.tactics.lineup = sel.lineup;
  club.tactics.bench = sel.bench;
  state.clubs[club.id] = club;
  return club;
}

export const clubsInDivision = (s, division) => Object.values(s.clubs).filter((c) => (c.division || 1) === division);

/**
 * Double round-robin for each division; every fixture is tagged with its division. 2.6: also (re)builds this career's
 * calendar from the league sizes, stores it on state.world (only when a league is bigger than 10 clubs) and makes it
 * the active calendar.
 */
export function createSeasonFixtures(s, season) {
  const cal = buildSeasonCalendar(s);
  if (cal) {
    if (!s.world) s.world = { key: 'classic', divisions: activeDivs(s).slice() };
    s.world.calendar = { last: cal.last, rounds: cal.rounds, cupDays: cal.cupDays, windows: cal.windows };
  } else if (s.world && s.world.calendar) delete s.world.calendar;
  applySeasonCalendar(s);
  return activeDivs(s).flatMap((div) => {
    const ids = clubsInDivision(s, div).map((c) => c.id);
    const cycles = leagueCycles(cal, ids.length);
    return ids.length >= 2 ? createFixtures(ids, season, leagueDaysFor(cal, leagueRounds(ids.length) * cycles), cycles).map((f) => ({ ...f, division: div })) : [];
  });
}

/** Older saves are missing leagues: adds Division Two and/or the English leagues (with squads) at a season start. */
export function ensureSecondDivision(d) {
  let added = false;
  const newLeagues = [];
  activeDivs(d).forEach((div) => {
    if (clubsInDivision(d, div).length) return;
    allSeedSlots().forEach(({ seed, slot: idx }) => {
      if (seed.division !== div) return;
      let id = idx;
      while (d.clubs[`club_${id}`]) id += 100;
      addSeededClub(d, seed, id);
    });
    added = true;
    newLeagues.push(div);
  });
  // One message for each old-style addition, or a single summary when several new leagues start together.
  if (newLeagues.length > 2) {
    const nations = [...new Set(newLeagues.map((div) => NATIONS[divNation(div)].name))];
    pushInbox(d, { category: 'news', title: `${newLeagues.length} new leagues have started`, body: `${newLeagues.reduce((t, div) => t + clubsInDivision(d, div).length, 0)} clubs in ${nations.join(', ')} now play in: ${newLeagues.map((div) => DIVISION_NAMES[div]).join(', ')}.\n\nTheir players can be scouted and signed, and their clubs may offer you a job. Change how much detail each league gets in Game menu → League detail.` });
  } else {
    newLeagues.forEach((div) => pushInbox(d, { category: 'news', title: div === 2 ? 'A second division has been formed' : `New league: ${DIVISION_NAMES[div]}`, body: div === 2
      ? `${clubsInDivision(d, 2).length} clubs now play in ${DIVISION_NAMES[2]}. From the end of this season, the bottom ${PROMOTION_PLACES} of the ${DIVISION_NAMES[1]} are relegated and the top ${PROMOTION_PLACES} of ${DIVISION_NAMES[2]} are promoted.`
      : `${clubsInDivision(d, div).length} clubs in ${NATIONS[divNation(div)].name} now play in the ${DIVISION_NAMES[div]}. Their players can be scouted and signed, and their clubs may offer you a job.` }));
  }
  if (added) ensureModules(d);
  return added;
}

/** What the board expects this season, based on reputation rank within the user's division. */
export const squadStrength = (s, c) => {
  const xi = getSquad(s, c.id).map((p) => p.ovr).sort((a, b) => b - a).slice(0, 11);
  return xi.length ? xi.reduce((a, b) => a + b, 0) / xi.length : 0;
};

/** The board's target this season. Fixed at the start of each season (stored on the board slice). */
export function boardExpectation(s) {
  const club = getUserClub(s);
  const t = s.board && s.board.target;
  if (t && t.season === s.calendar.season && t.division === (club.division || 1)) return t;
  return computeBoardExpectation(s);
}

/** Ranks the club within its division by squad strength and reputation, so a growing club gets bigger targets. */
export function computeBoardExpectation(s) {
  const club = getUserClub(s);
  const div = club.division || 1;
  const score = (c) => squadStrength(s, c) + (c.reputation || 50) * 0.25;
  const peers = clubsInDivision(s, div).sort((a, b) => score(b) - score(a));
  const rank = peers.findIndex((c) => c.id === club.id);
  const n = peers.length;
  const last = (s.history || []).slice(-1)[0];
  const justPromoted = last && last.movement === 'promoted' && divTier(div) === 1;
  const below = divBelow(div) && activeDivs(s).includes(divBelow(div)) ? clubsInDivision(s, divBelow(div)).length : 0;
  const above = divAbove(div) && activeDivs(s).includes(divAbove(div)) ? clubsInDivision(s, divAbove(div)).length : 0;
  const downPlaces = below ? promotionPlaces(n, below) : PROMOTION_PLACES;
  const upPlaces = above ? promotionPlaces(above, n) : 2;
  const bottom = downPlaces === 2 ? 'the bottom two' : `the bottom ${downPlaces}`;
  // 10-club leagues keep the classic thresholds; bigger leagues scale them.
  const big = n > 10;
  if (divTier(div) >= 2) {
    const canGoDown = !!below;
    if (rank < upPlaces) return { text: 'win promotion', targetPos: upPlaces };
    if (rank < n / 2) return { text: 'push for promotion (top half)', targetPos: Math.ceil(n / 2) };
    if (canGoDown && rank >= n - downPlaces) return { text: `avoid relegation (stay out of ${bottom})`, targetPos: n - downPlaces };
    return { text: 'a solid mid-table finish', targetPos: big ? n - downPlaces : n - 2 };
  }
  const titleZone = big ? 4 : 3;
  if (rank < titleZone) return { text: 'challenge for the title', targetPos: titleZone };
  if (rank < n / 2) return { text: 'finish in the top half', targetPos: Math.ceil(n / 2) };
  const dangerZone = big ? downPlaces + 2 : 3;
  if (justPromoted && rank >= n - dangerZone) return { text: `stay up in our first season back (avoid ${bottom})`, targetPos: n - downPlaces };
  if (rank >= n - dangerZone) return { text: `avoid relegation (stay out of ${bottom})`, targetPos: n - downPlaces };
  return { text: 'a comfortable mid-table finish', targetPos: Math.ceil(n * 0.7) };
}

/**
 * A new career. opts.world: 'classic' (the original 40 clubs, the default) or 'big' (every league).
 * Classic careers don't store a world (activeDivs() falls back to classic), so they stay identical to 2.1.
 */
export function createNewGame(userIndex, db = null, opts = {}) {
  resetUid(); // 2.20: same seed, same ids
  const worldKey = WORLDS[opts.world] ? opts.world : 'classic';
  const divisions = WORLDS[worldKey].divisions;
  const state = {
    meta: { version: CONFIG.STATE_VERSION, createdAt: new Date().toISOString(), gameId: uid('game'), moneyScale: REAL_MONEY },
    calendar: { season: 1, day: 1 },
    userClubId: `club_${userIndex}`,
    clubs: {},
    players: {},
    fixtures: [],
    inbox: [],
    market: { listings: [] },
    history: [],
    modules: {},
  };
  setMoneyScale(state); // 2.40: real-world money from here on
  if (worldKey !== 'classic') state.world = { key: worldKey, divisions: divisions.slice() };
  // Clubs keep their slot number as their id (club_<slot>), whichever leagues are running.
  mergedSeeds(db).forEach((seed, i) => { if (seed && divisions.includes(seed.division)) addSeededClub(state, seed, i); });
  if (!state.clubs[state.userClubId]) throw new Error('That club is not in this world.');
  if (db) {
    state.market = { listings: [] };
    db.clubs.forEach((c) => { if (c.players && state.clubs[`club_${c.slot}`]) replaceSquad(state, `club_${c.slot}`, c.players); });
  }
  const user = state.clubs[state.userClubId];
  user.tactics = { ...user.tactics, formation: '4-4-2', mentality: 'Balanced', pressing: 'Medium' };
  Object.values(state.clubs).forEach((c) => {
    const sel = autoSelectLineup(c.playerIds.map((id) => state.players[id]), c.tactics.formation);
    c.tactics.lineup = sel.lineup;
    c.tactics.bench = sel.bench;
  });
  state.fixtures = createSeasonFixtures(state, 1);
  ensureModules(state);
  refreshMarket(state, false);
  youthIntake(state, 'intake'); // 2.22: the academy's own random stream
  state.academy.nextIntakeDay = 1 + CONFIG.ACADEMY_INTAKE_DAYS;
  startCup(state);
  startComps(state, pushInbox); // 2.35: league cups and super cups

  const target = boardExpectation(state).text;
  pushInbox(state, {
    category: 'board',
    title: `Welcome to ${user.name}`,
    body: `The board is delighted to appoint you as manager.\n\nTransfer budget: ${formatMoney(user.budget)}\nWeekly wage bill: ${formatMoney(getWageBill(state, user.id))}\n\nExpectation: ${target}.\n\nSet your lineup in the Tactics tab, then press Continue to move through the calendar.`,
  });
  aiChooseFormations(state);
  return state;
}
