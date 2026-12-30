// FM-Lite · game/systems/lifecycle.js (2.30: player lifecycles)
// - Development curves: every player is an early peaker, a standard developer or a late bloomer (stable, from his id).
//   Early peakers grow fast as teenagers, stop growing sooner and decline a year earlier; late bloomers are the reverse.
// - Potential reassessments: each summer a few young players break through (potential up) or stall (potential down),
//   more likely to break through with regular minutes and good ratings.
// - Retirement: a real decision. Each season the user's veterans may say they're thinking of retiring; the manager can
//   try to persuade them to play on, give them a farewell, or offer them a coaching job. AI players retire by age,
//   playing time and curve. Notable retirements make the news and go in an archive.
import { M } from '../moneyScale.js';
import { CONFIG } from '../config.js';
import { clamp, hashUnit } from '../utils.js';

export const CURVES = {
  early: { label: 'Early peaker', desc: 'Grows quickly as a teenager, stops growing around 24 and declines a year early.', youngMult: 1.15, lateAge: -2, vet: -1, lateBase: 1, retire: 1.25 },
  standard: { label: 'Standard', desc: 'Develops at the normal pace: growth until about 26, decline from 31 (keepers 34).', youngMult: 1, lateAge: 0, vet: 0, lateBase: 1, retire: 1 },
  late: { label: 'Late bloomer', desc: 'Slower as a teenager but keeps improving until about 29 and lasts a year longer.', youngMult: 0.85, lateAge: 3, vet: 1, lateBase: 1.5, retire: 0.75 },
};

export function curveOf(p) {
  if (!p) return 'standard';
  if (p.curve) return p.curve;
  const u = hashUnit(`curve:${p.id}`);
  return u < 0.2 ? 'early' : u > 0.8 ? 'late' : 'standard';
}
export const curveFx = (p) => CURVES[curveOf(p)];

/** Age a player starts to decline, with his curve. */
export const curveVetStart = (p) => (p.position === 'GK' ? CONFIG.DEV.GK_VET_START_AGE : CONFIG.DEV.VET_START_AGE) + curveFx(p).vet;
/** Last age at which a player keeps edging toward his potential. */
export const curveLateAge = (p) => CONFIG.DEV.LATE_GROWTH_AGE + curveFx(p).lateAge;

// 3.0.9: a year later, with a longer tail (was outfield 34–38, keepers 36–40)
export const retireAges = (p) => (p.position === 'GK' ? { min: 37, forced: 42 } : { min: 35, forced: 40 });

/** Rough OVR path for the next `n` seasons (for the profile). */
export function projectCareer(p, n = 4) {
  // Calibrated against simulated seasons (2.30 playtest): youngsters gain ~0.3 + 8% of the gap a season,
  // peak-age players ~5% of the gap, veterans lose ~85% of seasonalDecline.
  const out = [];
  let ovr = p.ovr;
  const fx = curveFx(p);
  for (let k = 1; k <= n; k += 1) {
    const age = p.age + k;
    if (age >= retireAges(p).forced) break; // won't be playing by then
    const vet = curveVetStart(p);
    const gap = Math.max(0, p.potential - ovr);
    if (age > vet) ovr -= 0.85 * (CONFIG.DEV.VET_BASE + (age - 1 - vet) * CONFIG.DEV.VET_PER_YEAR) * 17 / 100;
    else if (age <= 23) ovr += Math.min(gap, (0.3 + gap * 0.08) * fx.youngMult);
    else if (age <= curveLateAge(p)) ovr += Math.min(gap, 0.2 + gap * 0.05 * fx.lateBase);
    out.push({ age, ovr: clamp(Math.round(ovr), 30, 99) });
  }
  return out;
}

/** Text for the profile's career arc. */
export function arcText(p) {
  const vet = curveVetStart(p);
  const late = curveLateAge(p);
  if (p.age < late) return p.ovr >= p.potential ? `At his ceiling already; he should hold his level until about ${vet}.` : `Still developing: expect growth until about ${late}, decline from about ${vet}.`;
  if (p.age < vet) return `In his peak years: he should hold his level until about ${vet}.`;
  return `Past his peak: his rating will drop a little each season now.`;
}

// ---------- potential reassessments ----------

/** Season end (before ageing): a few young players break through or stall. Returns the changes. */
export function reassessPotential(d) {
  const season = d.calendar.season;
  const changes = [];
  Object.values(d.players).forEach((p) => {
    if (!p.clubId || p.age > 21) return;
    const u = hashUnit(`pot:${p.id}:${season}`);
    const playing = p.stats.apps >= 10;
    const good = p.ratingCount && p.avgRating >= 7.1 && playing;
    const breakChance = 0.05 + (good ? 0.07 : 0) + (playing ? 0.02 : 0);
    const stallChance = 0.05 + (p.stats.apps === 0 ? 0.04 : 0) - (good ? 0.03 : 0);
    let delta = 0;
    if (u < breakChance) delta = 3 + Math.floor(hashUnit(`potb:${p.id}:${season}`) * 6);
    else if (u > 1 - stallChance) delta = -(3 + Math.floor(hashUnit(`pots:${p.id}:${season}`) * 4));
    if (!delta) return;
    const before = p.potential;
    p.potential = clamp(p.potential + delta, Math.max(p.ovr, 40), 95);
    const real = p.potential - before;
    if (!real) return;
    p.reassessed = [...(p.reassessed || []), { season, delta: real }].slice(-4);
    changes.push({ p, delta: real });
  });
  return changes;
}

// ---------- retirement ----------

const BASE = [0.15, 0.3, 0.45, 0.65, 0.85]; // by years past the minimum age (3.0.9: was 0.2, 0.35, 0.55, 0.85)

/** Chance (0–1) that a player of this (post-birthday) age retires this summer. */
export function retireChance(p, age = p.age) {
  const { min, forced } = retireAges(p);
  if (age >= forced) return 1;
  if (age < min) return 0;
  let c = BASE[Math.min(BASE.length - 1, age - min)];
  c *= curveFx(p).retire;
  if (p.stats.apps < 8) c *= 1.5;
  else if (p.stats.apps >= 25) c *= 0.7;
  if (p.injuryDays > 60) c *= 1.3;
  if (p.ovr >= 75) c *= 0.8; // 3.0.9: still good enough for the top level: more likely to carry on
  return clamp(c, 0, 0.97);
}

/** Has the user's season reached halfway (league games)? */
function halfwayPlayed(d) {
  const mine = d.fixtures.filter((f) => f.competition !== 'cup' && (f.homeId === d.userClubId || f.awayId === d.userClubId));
  return mine.length > 0 && mine.filter((f) => f.result).length * 2 >= mine.length;
}

export const lifeState = (d) => {
  if (!d.lifecycle) d.lifecycle = { announced: 0, retired: [] };
  return d.lifecycle;
};

/** Weekly: at the halfway point, veterans at the user's club say whether they're thinking of retiring. */
export function veteransThinking(d, pushInbox) {
  const L = lifeState(d);
  const season = d.calendar.season;
  if (L.announced === season || !halfwayPlayed(d)) return;
  L.announced = season;
  const club = d.clubs[d.userClubId];
  club.playerIds.map((id) => d.players[id]).filter(Boolean).forEach((p) => {
    const c = retireChance(p, p.age + 1);
    if (c <= 0 || hashUnit(`ret:${p.id}:${season}`) >= c) return;
    p.retiring = { season, status: 'thinking' };
    const forced = c >= 1;
    pushInbox(d, {
      id: `msg_retire_${p.id}_${season}`, category: 'squad', title: `${p.name} is thinking about retiring`,
      body: forced
        ? `${p.name} (${p.age}) has told you this will be his last season. How do you want to mark it?`
        : `${p.name} (${p.age}) says he is thinking about hanging up his boots this summer. You could try to talk him into another year, give him a send-off, or offer him a place on the coaching staff when he stops.`,
      action: { kind: 'retirement', status: 'pending', playerId: p.id, forced },
    });
  });
}

/** Persuade, farewell or coach. Returns a message for the UI. */
export function answerRetirement(d, messageId, choice, { trustOf, fanMoodBump } = {}) {
  const msg = d.inbox.find((m) => m.id === messageId);
  const a = msg && msg.action;
  if (!a || a.kind !== 'retirement' || a.status !== 'pending') return null;
  const p = d.players[a.playerId];
  if (!p || p.clubId !== d.userClubId) { a.status = 'expired'; return null; }
  const season = d.calendar.season;
  a.status = choice;
  if (choice === 'persuade' && !a.forced) {
    const trust = trustOf ? trustOf(p) : 50;
    const share = clamp(p.stats.apps / 19, 0, 1);
    const chance = clamp(0.3 + share * 0.3 + (trust - 50) / 150 + (p.morale - 60) / 200 - Math.max(0, p.age - 35) * 0.08, 0.05, 0.9);
    if (hashUnit(`persuade:${p.id}:${season}`) < chance) {
      p.retiring = { season, status: 'stays' };
      if (p.contractYears <= 1) { p.contractYears = 2; p.wage = Math.round(p.wage * 0.9 / M(50)) * M(50); }
      a.result = 'stayed';
      return `${p.name} agrees to play one more season${p.contractYears === 2 ? ' and signs a one-year extension at a slightly lower wage' : ''}.`;
    }
    p.retiring = { season, status: 'retiring' };
    p.morale = clamp(p.morale - 4, 1, 100);
    a.result = 'refused';
    return `${p.name} has made up his mind: he will retire this summer.`;
  }
  if (choice === 'persuade') { a.status = 'pending'; return `${p.name} won't change his mind. Choose a farewell or a coaching role.`; }
  p.retiring = { season, status: 'retiring', farewell: choice === 'farewell', coach: choice === 'coach' };
  if (choice === 'farewell') {
    const club = d.clubs[d.userClubId];
    club.playerIds.forEach((id) => { const q = d.players[id]; if (q && q.id !== p.id) q.morale = clamp(q.morale + 2, 1, 100); });
    if (fanMoodBump) fanMoodBump(d, 0.02);
    return `The club will give ${p.name} a send-off at the last home game. The squad and the fans appreciate it.`;
  }
  return `${p.name} will join the coaching staff search list when he retires, at a reduced wage for his old club.`;
}

const STAFF_ROLE_FOR = (p) => (p.position === 'GK' ? 'gkcoach' : p.ovr >= 70 ? 'coach' : 'youth');

/** Turns a retiring player into a free-agent member of staff (ex-player of the user's club). */
function makeCoach(d, p) {
  const role = STAFF_ROLE_FOR(p);
  const q = clamp(Math.round((p.ovr - 40) / 3), 6, 16);
  const attrs = {};
  ['coaching', 'goalkeeping', 'fitness', 'physio', 'youth', 'judging', 'tactics', 'motivating'].forEach((k, i) => {
    const r = hashUnit(`coach:${p.id}:${k}`);
    const core = { coaching: 1, tactics: 1, motivating: 1, youth: role === 'youth' ? 1 : 0.5, goalkeeping: role === 'gkcoach' ? 1 : 0 }[k];
    attrs[k] = clamp(Math.round(core ? q * core + (r - 0.5) * 4 : 3 + r * 9 + i * 0), 1, 20);
  });
  const id = `stf_ex_${p.id}`;
  d.people[id] = { id, name: p.name, nation: p.nation, age: p.age, role, clubId: null, attrs, wage: 0, contractEnd: 0, history: [], rep: clamp(30 + Math.round((p.ovr - 50) * 1.2), 10, 80), exPlayerOf: d.userClubId };
  return d.people[id];
}

/** Season end: should this player retire now? (`roll` = a Math.random() value for AI players.) */
export function decideRetirement(d, p, isUser, roll) {
  const season = d.calendar.season;
  const r = p.retiring && p.retiring.season === season ? p.retiring : null;
  if (r && r.status === 'stays') return p.age >= retireAges(p).forced + 1;
  if (isUser) return !!r || p.age >= retireAges(p).forced + 1; // the user's veterans warned at halfway
  const c = retireChance(p);
  return c >= 1 || (c > 0 && roll() < c);
}

/** Records a retirement; makes the user's player a coach if offered. Returns { coach, notable }. */
export function recordRetirement(d, p, club) {
  const L = lifeState(d);
  const rows = p.career || [];
  const apps = rows.reduce((t, x) => t + (x.apps || 0), 0) + p.stats.apps;
  const goals = rows.reduce((t, x) => t + (x.goals || 0) + (x.cupGoals || 0), 0) + p.stats.goals + (p.stats.cupGoals || 0);
  const peak = Math.max(p.ovr, ...rows.map((x) => x.ovr || 0));
  const entry = { season: d.calendar.season, name: p.name, position: p.position, age: p.age, club: club ? club.name : '—', apps, goals, peak, honours: (p.honours || []).length, user: !!club && club.id === d.userClubId };
  const notable = entry.user || peak >= 75 || entry.honours >= 3;
  if (notable) L.retired = [entry, ...L.retired].slice(0, 60);
  const r = p.retiring && p.retiring.season === d.calendar.season ? p.retiring : null;
  const coach = entry.user && r && r.coach ? makeCoach(d, p) : null;
  return { entry, coach, notable, farewell: !!(r && r.farewell) };
}
