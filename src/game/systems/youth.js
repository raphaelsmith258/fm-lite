// FM-Lite · game/systems/youth.js (2.22: the youth academy in depth)
//
// Everything random in the academy runs on its own stream (state.academy.rng), seeded once at the start. So the
// academy never moves the shared Math.random stream the league, the AI and the match engine use, and future academy
// changes can't shift league results.
//
//  • Personalities: prospects carry the same [professionalism, ambition, loyalty, temperament] as players. Weekly
//    growth depends on them; how much you can see depends on the Head of Youth Development.
//  • Recruitment: a network (Local → International) costs money each week and brings bigger, better intakes; a
//    position focus tilts who arrives. Each intake has a crop grade (Poor → Golden generation) that the Head of
//    Youth previews 10 days ahead, accurately or not depending on his eye.
//  • U18 league: eight sides, fourteen rounds over the season. Prospects play, score and get ratings; playing
//    helps development. The title pays prize money.
//  • Mentoring: a senior player (24+) looks after up to two prospects: faster growth, and his professionalism (or
//    his temper) rubs off.
//  • Pro contracts and approaches: rival clubs bid for promising prospects. Refuse a 17+ prospect who is only on a
//    scholarship and he can walk, with a tribunal setting the compensation, unless you give him a pro deal in time.
//  • Graduates: every promoted or sold prospect is remembered, for the record and for the board (2.23).
import { pl } from '../plural.js';
import { M } from '../moneyScale.js';
import { traitFx } from './staffplus.js';
import { ACADEMY_LEVELS, CLASSIC_LAST_DAY, CONFIG, FIRST_NAMES, LAST_NAMES, NAME_POOLS, NATION_CODES, academyGrowthChance, divNation, seasonWeekScale } from '../config.js';
import { calcMarketValue, newPlayerFields, youthWage } from '../factories.js';
import { getUserClub } from '../selectors.js';
import { clamp, formatMoney, round1k, shiftDay, uid } from '../utils.js';
import { book } from './money.js';
import { addPlayerToClub, pushInbox, round50 } from './scouting.js';
import { roleRating, staffEffectFor, staffInRole } from './staff.js';

export const YOUTH = {
  PRO_AGE: 17, // scholarship → professional contract
  APPROACH_DAYS: 10, // time to answer a rival's bid
  TRIBUNAL_DAYS: 14, // time to tie down a prospect who wants to leave
  TRIBUNAL_SHARE: 0.35, // compensation a tribunal awards, as a share of the bid
  MENTOR_MIN_AGE: 24,
  MENTEES_PER_MENTOR: 2,
  LEAGUE_ROUNDS: 14,
  get LEAGUE_PRIZE() { return M(50000); },
  PREVIEW_DAYS: 10,
};

export const NETWORKS = {
  Local: { cost: 0, pot: 0, extra: 0, abroad: 0, desc: 'Boys from the town. Free.' },
  Regional: { get cost() { return M(2500); }, pot: 2, extra: 0, abroad: 0, desc: 'Scouts across the region: a little more talent.' },
  National: { get cost() { return M(6000); }, pot: 4, extra: 1, abroad: 0.1, desc: 'The best kids in the country: bigger, better intakes.' },
  International: { get cost() { return M(14000); }, pot: 6, extra: 1, abroad: 0.5, desc: 'Scouting abroad: the widest net and the best talent.' },
};
export const YOUTH_FOCI = ['Any', 'GK', 'DEF', 'MID', 'FWD'];

export const CROPS = {
  Poor: { pot: -4, odds: 0.22, tone: 'text-rose-300', line: 'a thin crop, I\'m afraid' },
  Average: { pot: 0, odds: 0.5, tone: 'text-slate-200', line: 'an ordinary crop' },
  Good: { pot: 3, odds: 0.22, tone: 'text-lime-300', line: 'a good crop, with a couple of real talents' },
  Golden: { pot: 6, odds: 0.06, tone: 'text-amber-300', line: 'a golden generation. One boy in particular is special' },
};
const CROP_ORDER = ['Poor', 'Average', 'Good', 'Golden'];

/* ---------- the academy's own random stream ---------- */

// Seeded once, when the academy first needs a number (new game: during setup), from the game's own random stream, so
// a seeded game replays exactly. After that the academy never touches Math.random again.
const freshSeed = () => Math.floor(Math.random() * 4294967296) >>> 0;
/** mulberry32 on state.academy.rng: 0 ≤ x < 1. */
export function yr(d) {
  const a = d.academy;
  if (typeof a.rng !== 'number') a.rng = freshSeed();
  a.rng = (a.rng + 0x6d2b79f5) >>> 0;
  let t = a.rng;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const yInt = (d, lo, hi) => lo + Math.floor(yr(d) * (hi - lo + 1));
const yPick = (d, arr) => arr[Math.floor(yr(d) * arr.length)];
const yPers = (d) => [0, 0, 0, 0].map(() => clamp(Math.round(10 + (yr(d) * 12 - 6) + (yr(d) * 6 - 3)), 1, 20));

/* ---------- settings and staff ---------- */

/** Academy places: 8 at level 1, two more per level (16 at Elite). */
export const academyCapacity = (a) => CONFIG.ACADEMY_MAX_PROSPECTS + 2 * ((a && a.level ? a.level : 1) - 1);
export const networkOf = (a) => NETWORKS[a.network] ? a.network : 'Local';
export const focusOf = (a) => (YOUTH_FOCI.includes(a.focus) ? a.focus : 'Any');
const headOfYouth = (s) => staffInRole(s, s.userClubId, 'youth')[0] || null;
export const youthEye = (s) => { const h = headOfYouth(s); return h ? roleRating(h, 'youth') : 4; };
const lastDay = () => Math.round(CLASSIC_LAST_DAY / seasonWeekScale());

/* ---------- personalities ---------- */

export const prospectPers = (p) => (Array.isArray(p.pers) ? p.pers : [10, 10, 10, 10]);
export function prospectPersLabel(p) {
  const x = prospectPers(p);
  if (x[0] >= 17 && x[3] >= 13) return 'Model Professional';
  if (x[0] >= 15) return 'Professional';
  if (x[3] <= 5) return 'Temperamental';
  if (x[1] >= 16 && x[2] <= 8) return 'Ambitious';
  if (x[2] >= 16) return 'Loyal';
  if (x[0] <= 6) return 'Casual';
  if (x[1] >= 15) return 'Driven';
  return 'Balanced';
}
/** What the club knows: 'exact' (traits and label), 'label', or 'unknown' (only time in the academy reveals it). */
export function persKnown(s, p) {
  const eye = youthEye(s);
  if (eye >= 14) return 'exact';
  if (eye >= 8 || p.daysInAcademy >= 60) return 'label';
  return p.daysInAcademy >= 30 ? 'label' : 'unknown';
}

/** Weekly growth chance for a prospect, with the reasons. */
export function growthFactors(s, p) {
  const a = s.academy;
  const base = academyGrowthChance(a.level);
  const pers = prospectPers(p);
  const out = [['Academy facilities', base]];
  let mult = 0.8 + 0.02 * pers[0]; // professionalism 1 → ×0.82, 10 → ×1.0, 20 → ×1.2
  out.push(['Professionalism', 0.8 + 0.02 * pers[0]]);
  const drive = 0.95 + 0.005 * pers[1];
  mult *= drive;
  const mentor = p.mentorId && s.players[p.mentorId];
  if (mentor && mentor.clubId === s.userClubId) {
    const m = 1.08 + 0.006 * (mentor.pers ? mentor.pers[0] : 10);
    mult *= m; out.push([`Mentor (${mentor.name})`, m]);
  }
  if (a.league && a.league.season === s.calendar.season && !a.league.done) {
    const played = p.yLastDay && s.calendar.day - p.yLastDay <= 14;
    const g = played ? 1.1 : 0.95;
    mult *= g; out.push([played ? 'U18 games' : 'No U18 games', g]);
  }
  if (p.unsettledUntil && s.calendar.day < p.unsettledUntil) { mult *= 0.85; out.push(['Unsettled', 0.85]); }
  const tfx = traitFx.academyGrowth(s); // 2.29: a youth-developer Head of Youth
  if (tfx !== 1) { mult *= tfx; out.push(['Head of Youth (youth developer)', tfx]); }
  return { chance: clamp(base * mult, 0.05, 0.85), factors: out };
}

/* ---------- intakes ---------- */

function rollCrop(d) {
  let x = yr(d);
  for (const g of CROP_ORDER) { if (x < CROPS[g].odds) return g; x -= CROPS[g].odds; }
  return 'Average';
}
/** The coming intake's crop is decided early, so the Head of Youth can preview it. */
export function ensureCrop(d) {
  const a = d.academy;
  if (!a.crop || a.crop.forDay !== a.nextIntakeDay) a.crop = { forDay: a.nextIntakeDay, grade: rollCrop(d), shown: null };
  return a.crop;
}

function makeProspect(d, { potBonus, pos, nation, star }) {
  const a = d.academy;
  const age = yInt(d, 15, 17);
  const ovr = clamp(yInt(d, 42, 50) + a.level * 2 + (age - 16) * 2 + (star ? 3 : 0), 40, 65);
  const pool = NAME_POOLS[nation];
  const name = pool ? `${yPick(d, pool[0])} ${yPick(d, pool[1])}` : `${yPick(d, FIRST_NAMES)} ${yPick(d, LAST_NAMES)}`;
  return {
    id: uid('yth'), name, age, position: pos, nation, ovr,
    potential: clamp(ovr + yInt(d, 14, 24) + a.level * 3 + potBonus + (star ? 10 : 0), ovr + 6, 96),
    potWidth: yInt(d, 14, 20), potBias: yr(d), daysInAcademy: 0,
    pers: star ? yPers(d).map((v, i) => (i === 0 ? Math.max(v, 12) : v)) : yPers(d),
    contract: 'scholar',
    ...(star ? { star: true } : {}),
  };
}

const BASE_POS = ['GK', 'DEF', 'DEF', 'DEF', 'MID', 'MID', 'MID', 'FWD', 'FWD'];

/** Replaces the old runYouthIntake for the user's academy. source: 'intake' | 'trial'. */
export function youthIntake(d, source) {
  const a = d.academy;
  const room = academyCapacity(a) - a.prospects.length;
  if (room <= 0) {
    pushInbox(d, { category: 'academy', title: 'Youth intake missed: academy full', body: `The academy already holds ${academyCapacity(a)} prospects, so this intake's youngsters went elsewhere. Promote or release prospects to make room.` });
    if (source === 'intake') a.crop = null;
    return [];
  }
  const net = NETWORKS[networkOf(a)];
  const focus = focusOf(a);
  const grade = source === 'intake' ? ensureCrop(d).grade : 'Average';
  const potBonus = Math.round(staffEffectFor(d, d.userClubId, 'youth') + net.pot + CROPS[grade].pot);
  const home = divNation(getUserClub(d).division || 1);
  const n = Math.min(room, yInt(d, 2, 3) + net.extra);
  const fresh = [];
  for (let i = 0; i < n; i += 1) {
    const pos = focus !== 'Any' && yr(d) < 0.55 ? focus : yPick(d, BASE_POS);
    const nation = yr(d) < net.abroad ? yPick(d, NATION_CODES) : home;
    fresh.push(makeProspect(d, { potBonus, pos, nation, star: grade === 'Golden' && i === 0 }));
  }
  a.prospects.push(...fresh);
  a.intakesTotal += 1;
  if (source === 'intake') a.crop = null;
  const lines = fresh.map((p) => {
    const [lo, hi] = rangeOf(p);
    return `• ${p.name}: ${p.position}, age ${p.age}${p.nation !== home ? `, ${p.nation}` : ''}, ${p.ovr} OVR, potential ${lo}–${hi}${p.star ? ' ★' : ''}`;
  });
  pushInbox(d, {
    category: 'academy',
    title: source === 'trial' ? `Youth trial: ${fresh.length} prospects signed` : `Youth intake: ${grade === 'Golden' ? 'a golden generation!' : `${fresh.length} new prospects`}`,
    body: `${source === 'trial' ? 'Our open trial day' : `This month's intake (${grade.toLowerCase()} crop)`} has brought in:\n\n${lines.join('\n')}\n\nPotential ranges narrow the longer a prospect stays in the academy.`,
  });
  return fresh;
}
// Same maths as factories.prospectRange (kept here so youth.js doesn't depend on its import order).
function rangeOf(p) {
  const width = Math.max(2, Math.round(p.potWidth * Math.max(0.12, 1 - p.daysInAcademy / 150)));
  const low = clamp(Math.round(p.potential - width * p.potBias), 30, 99);
  return [low, clamp(Math.max(low + width, p.potential), low, 99)];
}

function previewCrop(d) {
  const a = d.academy;
  const crop = ensureCrop(d);
  if (crop.shown) return;
  const eye = youthEye(d);
  let shown = crop.grade;
  if (yr(d) > 0.45 + eye / 36) {
    const i = CROP_ORDER.indexOf(crop.grade);
    shown = CROP_ORDER[clamp(i + (yr(d) < 0.5 ? -1 : 1), 0, 3)];
  }
  crop.shown = shown;
  const h = headOfYouth(d);
  pushInbox(d, {
    category: 'academy', title: `Intake preview: ${shown === 'Golden' ? 'a golden generation?' : `${shown.toLowerCase()} crop expected`}`,
    body: `${h ? h.name : 'Our youth staff'}: "I've watched the lads due in on the next intake day (${a.nextIntakeDay - d.calendar.day} ${pl(a.nextIntakeDay - d.calendar.day, 'days')}). It looks like ${CROPS[shown].line}."${a.prospects.length >= academyCapacity(a) - 1 ? '\n\nThe academy is nearly full: release or promote someone to make room.' : ''}`,
  });
}

/* ---------- U18 league ---------- */

function userU18Strength(d) {
  const a = d.academy;
  const top = a.prospects.map((p) => p.ovr).sort((x, y) => y - x).slice(0, 11);
  while (top.length < 11) top.push(46 + a.level * 2); // the rest of the U18 squad
  return top.reduce((x, y) => x + y, 0) / 11 + a.level * 0.6;
}
function newLeague(d) {
  const user = getUserClub(d);
  const rivals = Object.values(d.clubs).filter((c) => c.id !== user.id && (c.division || 1) === (user.division || 1))
    .sort((x, y) => y.reputation - x.reputation).slice(0, 7);
  // Rival academies: about as good as a level-1 academy, better at bigger clubs.
  const u18 = (rep) => 48 + (rep - user.reputation) * 0.15 + yr(d) * 4;
  const teams = [{ id: user.id, name: `${user.name} U18`, user: true },
    ...rivals.map((c) => ({ id: c.id, name: `${c.name} U18`, str: u18(c.reputation) }))];
  while (teams.length < 8) teams.push({ id: `u18_${teams.length}`, name: `Select XI ${teams.length}`, str: u18(user.reputation - 5) });
  const interval = Math.max(7, Math.floor((lastDay() - 20) / YOUTH.LEAGUE_ROUNDS / 7) * 7);
  const table = {}; teams.forEach((t) => { table[t.id] = { p: 0, w: 0, d: 0, l: 0, gf: 0, ga: 0, pts: 0 }; });
  return { season: d.calendar.season, teams, table, round: 0, nextDay: Math.max(d.calendar.day + 2, 9), interval, results: [], done: false };
}
/** Circle-method pairing for round r (0-based) of a double round robin of 8 teams. */
function pairings(n, r) {
  const ids = Array.from({ length: n }, (_, i) => i);
  const rr = r % (n - 1);
  const rest = ids.slice(1);
  const rot = rest.slice(rr).concat(rest.slice(0, rr));
  const order = [0, ...rot];
  const out = [];
  for (let i = 0; i < n / 2; i += 1) {
    const x = order[i]; const y = order[n - 1 - i];
    out.push(((r >= n - 1) !== (i % 2 === 1)) ? [y, x] : [x, y]);
  }
  return out;
}
function goals(d, lambda) {
  let k = 0; let p = Math.exp(-lambda); let s = p; const u = yr(d);
  while (u > s && k < 9) { k += 1; p *= lambda / k; s += p; }
  return k;
}
function playLeagueRound(d) {
  const a = d.academy;
  const L = a.league;
  const userStr = userU18Strength(d);
  const str = (t) => (t.user ? userStr : t.str);
  pairings(L.teams.length, L.round).forEach(([hi, ai]) => {
    const h = L.teams[hi]; const w = L.teams[ai];
    const diff = (str(h) - str(w) + 1.5) / 10;
    const gh = goals(d, clamp(1.45 * Math.exp(diff), 0.25, 4.5));
    const ga = goals(d, clamp(1.45 * Math.exp(-diff), 0.25, 4.5));
    [[h, gh, ga], [w, ga, gh]].forEach(([t, f, ag]) => {
      const r = L.table[t.id]; r.p += 1; r.gf += f; r.ga += ag;
      if (f > ag) { r.w += 1; r.pts += 3; } else if (f === ag) { r.d += 1; r.pts += 1; } else r.l += 1;
    });
    if (h.user || w.user) {
      const userHome = !!h.user;
      const f = userHome ? gh : ga; const ag = userHome ? ga : gh;
      const scorers = userGame(d, f, ag);
      L.results.unshift({ round: L.round + 1, opp: (userHome ? w : h).name, home: userHome, f, a: ag, scorers });
      L.results = L.results.slice(0, YOUTH.LEAGUE_ROUNDS);
    }
  });
  L.round += 1;
  L.nextDay = d.calendar.day + L.interval;
  if (L.round >= YOUTH.LEAGUE_ROUNDS) finishLeague(d);
}
/** The user's prospects play: goals, ratings, appearances. Returns scorer names. */
function userGame(d, f, ag) {
  const ps = d.academy.prospects;
  const out = [];
  if (!ps.length) return out;
  const w = (p) => ({ GK: 0, DEF: 0.6, MID: 2, FWD: 3.4 }[p.position] * (0.5 + p.ovr / 100));
  const got = {};
  for (let g = 0; g < f; g += 1) {
    if (yr(d) < 0.45) continue; // a goal by one of the other lads
    const total = ps.reduce((x, p) => x + w(p), 0);
    let x = yr(d) * total;
    const sc = ps.find((p) => { x -= w(p); return x <= 0; }) || ps[ps.length - 1];
    got[sc.id] = (got[sc.id] || 0) + 1;
  }
  const res = f > ag ? 0.4 : f === ag ? 0 : -0.4;
  ps.forEach((p) => {
    const n = got[p.id] || 0;
    const cleanSheet = ag === 0 && (p.position === 'GK' || p.position === 'DEF') ? 0.5 : 0;
    const rating = clamp(6.5 + res + n * 0.8 + cleanSheet + (p.ovr - 50) * 0.03 + (yr(d) * 1.4 - 0.7), 4.5, 10);
    p.yApps = (p.yApps || 0) + 1; p.yGoals = (p.yGoals || 0) + n;
    p.yRatSum = Math.round(((p.yRatSum || 0) + rating) * 10) / 10;
    p.yLastDay = d.calendar.day;
    if (n) out.push(n > 1 ? `${p.name} ${n}` : p.name);
  });
  return out;
}
export function leagueTable(L) {
  return L.teams.map((t) => ({ ...t, ...L.table[t.id] }))
    .sort((x, y) => y.pts - x.pts || (y.gf - y.ga) - (x.gf - x.ga) || y.gf - x.gf || x.name.localeCompare(y.name));
}
function finishLeague(d) {
  const a = d.academy;
  const L = a.league;
  L.done = true;
  const rows = leagueTable(L);
  const pos = rows.findIndex((r) => r.user) + 1;
  const best = a.prospects.filter((p) => p.yApps).sort((x, y) => y.yRatSum / y.yApps - x.yRatSum / x.yApps)[0];
  const top = a.prospects.filter((p) => p.yGoals).sort((x, y) => y.yGoals - x.yGoals)[0];
  (a.u18Honours = a.u18Honours || []).push({ season: L.season, pos, pts: rows[pos - 1].pts });
  if (pos === 1) { getUserClub(d).budget += YOUTH.LEAGUE_PRIZE; book(d, 'prize', YOUTH.LEAGUE_PRIZE); }
  pushInbox(d, {
    category: 'academy', title: pos === 1 ? 'U18 league champions!' : `U18 league: finished ${pos}${['st', 'nd', 'rd'][pos - 1] || 'th'}`,
    body: `Our U18s finished ${pos === 1 ? 'top of the table' : `in position ${pos}`} with ${rows[pos - 1].pts} ${pl(rows[pos - 1].pts, 'points')}.${pos === 1 ? ` The title is worth ${formatMoney(YOUTH.LEAGUE_PRIZE)} in prize money.` : ''}${best ? `\n\nPlayer of the season: ${best.name} (${(best.yRatSum / best.yApps).toFixed(2)} average).` : ''}${top ? `\nTop scorer: ${top.name}, ${top.yGoals} goal${top.yGoals === 1 ? '' : 's'}.` : ''}`,
  });
}

/* ---------- approaches, pro contracts, tribunals ---------- */

export const proWageFor = (p) => round50(youthWage(p.ovr) * 0.5 * (1 + Math.max(0, prospectPers(p)[1] - 12) * 0.06));
export function prospectValue(p) {
  const ageF = { 15: 0.7, 16: 0.85, 17: 1, 18: 1.1 }[p.age] || 1;
  return round1k(M(8000) * Math.pow(1.11, Math.max(0, p.potential - 50)) * ageF);
}
export const openApproaches = (s) => (s.academy.approaches || []).filter((x) => x.status === 'open' || x.status === 'tribunal');

function weeklyApproaches(d) {
  const a = d.academy;
  const user = getUserClub(d);
  a.approaches = (a.approaches || []).filter((x) => x.status === 'open' || x.status === 'tribunal' || d.calendar.day - x.day < 120);
  if (openApproaches(d).length >= 2) return;
  const busy = new Set((a.approaches || []).filter((x) => d.calendar.day - x.day < 60).map((x) => x.prospectId));
  const targets = a.prospects.filter((p) => p.age >= 16 && p.potential >= 64 && !busy.has(p.id));
  for (const p of targets) {
    if (yr(d) >= 0.012 * (p.potential - 60) / 5 * (p.contract === 'pro' ? 0.6 : 1)) continue;
    const rivals = Object.values(d.clubs).filter((c) => c.id !== user.id && c.reputation >= user.reputation - 6)
      .sort((x, y) => y.reputation - x.reputation).slice(0, 12);
    if (!rivals.length) return;
    const club = yPick(d, rivals);
    const fee = round1k(prospectValue(p) * (0.8 + yr(d) * 0.5) * (1 + Math.max(0, club.reputation - user.reputation) / 50));
    const ap = { id: uid('yap'), prospectId: p.id, name: p.name, clubId: club.id, fee, day: d.calendar.day, expires: d.calendar.day + YOUTH.APPROACH_DAYS, status: 'open' };
    a.approaches.push(ap);
    const scholar = p.contract !== 'pro' && p.age >= YOUTH.PRO_AGE;
    pushInbox(d, {
      category: 'academy', title: `${club.name} bid ${formatMoney(fee)} for ${p.name}`,
      body: `${club.name} want to sign ${p.name} (${p.position}, ${p.age}) from our academy and have offered ${formatMoney(fee)} in compensation.\n\nWe have ${YOUTH.APPROACH_DAYS} days to answer.${scholar ? ` He is only on a scholarship: if we say no, he may push to leave anyway, and a tribunal would set a much smaller fee. A professional contract would protect us.` : ''}`,
    });
    return; // at most one new approach a week
  }
}

export function acceptApproach(d, apId) {
  const a = d.academy;
  const ap = (a.approaches || []).find((x) => x.id === apId);
  const pr = ap && a.prospects.find((p) => p.id === ap.prospectId);
  if (!ap || !pr || !(ap.status === 'open' || ap.status === 'tribunal')) return false;
  const fee = ap.status === 'tribunal' ? ap.tribunalFee : ap.fee;
  sendProspect(d, pr, ap.clubId, fee, ap.status === 'tribunal' ? 'tribunal' : 'sold');
  ap.status = 'accepted';
  return true;
}

/** Prospect leaves the academy for an AI club as a first-team player. */
function sendProspect(d, pr, clubId, fee, how) {
  const a = d.academy;
  const club = d.clubs[clubId];
  a.prospects = a.prospects.filter((p) => p.id !== pr.id);
  const p = {
    id: pr.id, name: pr.name, age: pr.age, position: pr.position, nation: pr.nation, ovr: pr.ovr, potential: pr.potential,
    fitness: 100, morale: 75, contractYears: 3, clubId: null, number: 0, injuryDays: 0, value: 0,
    wage: youthWage(pr.ovr), ...newPlayerFields(), pers: prospectPers(pr).slice(),
  };
  p.value = calcMarketValue(p);
  d.players[p.id] = p;
  addPlayerToClub(d, p.id, clubId);
  p.transfers.push({ season: d.calendar.season, day: d.calendar.day, from: `${getUserClub(d).name} academy`, to: club.name, fee });
  if (fee) { getUserClub(d).budget += fee; book(d, 'transfersIn', fee); }
  (a.graduates = a.graduates || []).push({ id: p.id, name: p.name, position: p.position, season: d.calendar.season, how, fee, clubId });
  (a.approaches || []).forEach((x) => { if (x.prospectId === pr.id && (x.status === 'open' || x.status === 'tribunal')) x.status = 'closed'; });
  pushInbox(d, {
    category: 'academy', title: how === 'tribunal' ? `${p.name} leaves for ${club.name}` : `${p.name} sold to ${club.name}`,
    body: how === 'tribunal'
      ? `${p.name} has left for ${club.name}. A tribunal set his compensation at ${formatMoney(fee)}.`
      : `${p.name} joins ${club.name} for ${formatMoney(fee)}.`,
  });
}

export function rejectApproach(d, apId) {
  const a = d.academy;
  const ap = (a.approaches || []).find((x) => x.id === apId);
  const pr = ap && a.prospects.find((p) => p.id === ap.prospectId);
  if (!ap || ap.status !== 'open') return false;
  if (!pr) { ap.status = 'closed'; return true; }
  const amb = prospectPers(pr)[1];
  const club = d.clubs[ap.clubId];
  if (pr.contract !== 'pro' && pr.age >= YOUTH.PRO_AGE && amb >= 9) {
    ap.status = 'tribunal';
    ap.due = d.calendar.day + YOUTH.TRIBUNAL_DAYS;
    ap.tribunalFee = round1k(ap.fee * YOUTH.TRIBUNAL_SHARE);
    pushInbox(d, {
      category: 'academy', title: `${pr.name} wants to join ${club.name}`,
      body: `${pr.name} is upset we turned the bid down. He's on a scholarship, so unless we give him a professional contract within ${YOUTH.TRIBUNAL_DAYS} days he will leave, and a tribunal will set compensation at about ${formatMoney(ap.tribunalFee)}.`,
    });
  } else {
    ap.status = 'rejected';
    if (amb >= 14) pr.unsettledUntil = d.calendar.day + 30;
  }
  return true;
}

export function offerPro(d, prospectId) {
  const a = d.academy;
  const pr = a.prospects.find((p) => p.id === prospectId);
  if (!pr || pr.contract === 'pro' || pr.age < YOUTH.PRO_AGE - 1) return false;
  pr.contract = 'pro';
  pr.proWage = proWageFor(pr);
  delete pr.unsettledUntil;
  let saved = false;
  (a.approaches || []).forEach((x) => {
    if (x.prospectId === pr.id && x.status === 'tribunal') {
      x.status = 'rejected'; saved = true;
      pushInbox(d, { category: 'academy', title: `${pr.name} commits his future to us`, body: `${pr.name} has signed his first professional contract (${formatMoney(pr.proWage)} a week) and will stay. ${d.clubs[x.clubId].name} have been told he's not for sale.` });
    }
  });
  return saved ? 'saved' : 'ok';
}

export function setMentor(d, prospectId, playerId) {
  const pr = d.academy.prospects.find((p) => p.id === prospectId);
  if (!pr) return false;
  if (!playerId) { delete pr.mentorId; delete pr.mentorDays; return true; }
  const m = d.players[playerId];
  if (!canMentor(d, m, prospectId)) return false;
  pr.mentorId = playerId; pr.mentorDays = 0;
  return true;
}
export function canMentor(s, m, prospectId) {
  if (!m || m.clubId !== s.userClubId || m.age < YOUTH.MENTOR_MIN_AGE || (m.loan && m.loan.from === s.userClubId)) return false;
  const load = s.academy.prospects.filter((p) => p.mentorId === m.id && p.id !== prospectId).length;
  return load < YOUTH.MENTEES_PER_MENTOR;
}

/* ---------- daily / season hooks (called from the academy module in fun.js) ---------- */

export function youthDay(d, ctx) {
  const a = d.academy;
  const weekly = ctx.day % 7 === 0;
  a.prospects.forEach((p) => {
    if (!Array.isArray(p.pers)) p.pers = yPers(d); // older saves
    if (!p.contract) p.contract = 'scholar';
    p.daysInAcademy += 1;
    if (p.mentorId) {
      const m = d.players[p.mentorId];
      if (!m || m.clubId !== d.userClubId) { delete p.mentorId; delete p.mentorDays; } else {
        p.mentorDays = (p.mentorDays || 0) + 1;
        if (p.mentorDays % 28 === 0 && m.pers) { // personalities rub off, good and bad
          if (m.pers[0] > p.pers[0]) p.pers[0] += 1;
          if (m.pers[3] <= 6 && p.pers[3] > m.pers[3]) p.pers[3] -= 1;
          else if (m.pers[3] > p.pers[3] + 2) p.pers[3] += 1;
        }
      }
    }
    if (weekly && p.ovr < p.potential && yr(d) < growthFactors(d, p).chance) p.ovr += 1;
  });
  if (weekly) {
    const club = getUserClub(d);
    const upkeep = ACADEMY_LEVELS[a.level].upkeep + NETWORKS[networkOf(a)].cost;
    club.budget -= upkeep; book(d, 'facilities', -upkeep);
    const wages = a.prospects.reduce((x, p) => x + (p.contract === 'pro' ? p.proWage || 0 : 0), 0);
    if (wages) { club.budget -= wages; book(d, 'wages', -wages); }
  }
  if (!a.league || a.league.season !== d.calendar.season) a.league = newLeague(d);
  if (!a.league.done && ctx.day >= a.league.nextDay) playLeagueRound(d);
  if (ctx.day >= a.nextIntakeDay - YOUTH.PREVIEW_DAYS && ctx.day < a.nextIntakeDay) previewCrop(d);
  if (ctx.day >= a.nextIntakeDay) {
    youthIntake(d, 'intake');
    a.nextIntakeDay = ctx.day + CONFIG.ACADEMY_INTAKE_DAYS;
  }
  (a.approaches || []).forEach((ap) => {
    if (ap.status === 'open' && ctx.day >= ap.expires) rejectApproach(d, ap.id);
    else if (ap.status === 'tribunal' && ctx.day >= ap.due) {
      const pr = a.prospects.find((p) => p.id === ap.prospectId);
      if (!pr) ap.status = 'closed';
      else if (pr.contract === 'pro') ap.status = 'rejected';
      else { sendProspect(d, pr, ap.clubId, ap.tribunalFee, 'tribunal'); ap.status = 'accepted'; }
    }
  });
  if (ctx.day % 7 === 5) weeklyApproaches(d);
}

export function youthSeasonStart(d, prevDay) {
  const a = d.academy;
  a.prospects.forEach((p) => { delete p.yApps; delete p.yGoals; delete p.yRatSum; delete p.yLastDay; delete p.unsettledUntil; });
  a.approaches = (a.approaches || []).filter((x) => x.status === 'open' || x.status === 'tribunal')
    .map((x) => ({ ...x, day: shiftDay(x.day, prevDay), expires: shiftDay(x.expires, prevDay), ...(x.due ? { due: shiftDay(x.due, prevDay) } : {}) }));
  if (a.crop) a.crop = null;
  delete a.league;
}

/** Called when a prospect is promoted to the first team (reducer). */
export function recordGraduate(d, p) {
  (d.academy.graduates = d.academy.graduates || []).push({ id: p.id, name: p.name, position: p.position, season: d.calendar.season, how: 'promoted', fee: 0, clubId: d.userClubId });
  (d.academy.approaches || []).forEach((x) => { if (x.prospectId === p.id && (x.status === 'open' || x.status === 'tribunal')) x.status = 'closed'; });
}
