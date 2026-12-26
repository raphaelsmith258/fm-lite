// FM-Lite · game/systems/staff.js
// Backroom staff as real people at every club (2.3). Each person has eight attributes (1–20); how good they are in a
// role is a weighted mix of them. A club's staff drive its player development (coaches, goalkeeping coach), injuries
// and recovery (physio, fitness coach), academy intakes (head of youth), how fast tactics sink in (assistant) and
// scouting (scouts). Staff have contracts, move between clubs, improve, age and retire.
import { M } from '../moneyScale.js';
import { staffApproach, traitFx } from './staffplus.js';
import { scoutSpec } from './scouting.js';
import { book } from './money.js';
import { STAFF_EFFECTS, STAFF_ROLES, STAFF_WAGES, divNation, nameFor, randomNation } from '../config.js';
import { clamp, formatMoney, pick, rand, randInt, uid } from '../utils.js';

export const STAFF_ATTRS = [
  ['coaching', 'Coaching'], ['goalkeeping', 'Goalkeeping'], ['fitness', 'Fitness'], ['physio', 'Physiotherapy'],
  ['youth', 'Working with Youngsters'], ['judging', 'Judging Ability'], ['tactics', 'Tactical Knowledge'], ['motivating', 'Motivating'],
];
export const STAFF_ATTR_KEYS = STAFF_ATTRS.map((a) => a[0]);
/** Role ids (a function: config.js may still be loading when this file is first read). */
export const roleKeys = () => Object.keys(STAFF_ROLES);

/** How good a person is in a role, 1–20. */
export function roleRating(person, role) {
  const w = STAFF_ROLES[role].weights;
  const total = Object.values(w).reduce((a, b) => a + b, 0);
  return Math.round((Object.entries(w).reduce((t, [k, v]) => t + (person.attrs[k] || 1) * v, 0) / total) * 10) / 10;
}
/** FM-style stars, 0.5 to 5 in half steps. */
export const ratingStars = (r) => clamp(Math.round(r / 2) / 2, 0.5, 5);
export const starText = (stars) => '★'.repeat(Math.floor(stars)) + (stars % 1 ? '½' : '');

/** A rating (1–20) on the old 1–5 effect scale: 10 is average (the old 2 stars), 19+ is the old 5 stars. */
export const effectLevel = (r) => clamp(r <= 10 ? 1 + (r - 5) / 5 : 2 + (r - 10) / 3, 1, 5);
/** Reads one of the STAFF_EFFECTS tables at a fractional level. */
export function interpEffect(table, level) {
  const lo = Math.floor(level);
  const hi = Math.min(5, lo + 1);
  return table[lo] + (table[hi] - table[lo]) * (level - lo);
}
const VACANT = 4; // an empty post counts as a poor member of staff

export const staffOf = (s, clubId) => ((s.clubs[clubId] && s.clubs[clubId].staffIds) || []).map((id) => s.people && s.people[id]).filter(Boolean);
export const staffInRole = (s, clubId, role) => staffOf(s, clubId).filter((p) => p.role === role).sort((a, b) => roleRating(b, role) - roleRating(a, role));

/** The level a club works at in a role: the best person (coaches: both posts, an empty one counts as poor). */
export function roleLevel(s, clubId, role) {
  const people = staffInRole(s, clubId, role);
  const slots = STAFF_ROLES[role].slots;
  if (role === 'coach') {
    const rs = people.slice(0, slots).map((p) => roleRating(p, role));
    while (rs.length < slots) rs.push(VACANT);
    return rs.reduce((a, b) => a + b, 0) / rs.length;
  }
  return people.length ? roleRating(people[0], role) : VACANT;
}

const EFFECT_ROLE = { coach: 'coach', gk: 'gkcoach', fitnessRecovery: 'fitness', fitnessInjury: 'fitness', physio: 'physio', youth: 'youth', assistant: 'assistant' };
const EFFECT_TABLE = { coach: 'coach', gk: 'coach', fitnessRecovery: 'fitnessRecovery', fitnessInjury: 'fitnessInjury', physio: 'physio', youth: 'youth', assistant: 'assistant' };

/** A club's staff effect: development multiplier (coach, gk), recovery, injury cuts, prospect bonus, tactics learning. */
export function staffEffectFor(s, clubId, key) {
  if (!s || !s.people || !s.clubs[clubId] || !s.clubs[clubId].staffIds) return interpEffect(STAFF_EFFECTS[EFFECT_TABLE[key]], 2);
  return interpEffect(STAFF_EFFECTS[EFFECT_TABLE[key]], effectLevel(roleLevel(s, clubId, EFFECT_ROLE[key])));
}
export const userStaffEffect = (s, key) => staffEffectFor(s, s.userClubId, key);

/** 2.21: coaches assigned to units (training.coachUnits = { personId: 'DEF' | 'MID' | 'FWD' }). A unit with its own
 * coach develops at that coach's level plus 6%; the other units drop 4% below the usual shared level. Returns null
 * when nothing is assigned (the usual shared effect applies). */
export function coachUnitEffect(s, clubId, group) {
  const units = s.training && s.training.coachUnits;
  if (!units || clubId !== s.userClubId || !Object.keys(units).length) return null;
  const coaches = staffInRole(s, clubId, 'coach').slice(0, STAFF_ROLES.coach.slots);
  if (!coaches.some((c) => units[c.id] && units[c.id] !== 'All')) return null; // a departed coach's old unit counts for nothing
  const mine = coaches.filter((c) => units[c.id] === group);
  if (!mine.length) return staffEffectFor(s, clubId, 'coach') * 0.96;
  const best = Math.max(...mine.map((c) => roleRating(c, 'coach')));
  return interpEffect(STAFF_EFFECTS.coach, effectLevel(best)) * 1.06;
}

/** What a role does at a given rating, in words. */
export function staffEffectText(role, rating) {
  const lv = effectLevel(rating);
  const pct = (x) => { const v = Math.round(x * 100); return v === 0 ? '±0%' : `${v > 0 ? '+' : ''}${v}%`; };
  const num = (x) => { const v = Math.round(x * 10) / 10; return v === 0 ? '±0' : `${v > 0 ? '+' : ''}${v.toFixed(1)}`; };
  if (role === 'coach' || role === 'gkcoach') return `${pct(interpEffect(STAFF_EFFECTS.coach, lv) - 1)} ${role === 'gkcoach' ? 'goalkeeper ' : ''}development`;
  if (role === 'fitness') return `${num(interpEffect(STAFF_EFFECTS.fitnessRecovery, lv))} fitness/day · ${pct(-interpEffect(STAFF_EFFECTS.fitnessInjury, lv))} training injuries`;
  if (role === 'physio') return `${pct(-interpEffect(STAFF_EFFECTS.physio, lv))} injury length`;
  if (role === 'youth') return `${num(interpEffect(STAFF_EFFECTS.youth, lv))} prospect potential`;
  if (role === 'assistant') return `${pct(interpEffect(STAFF_EFFECTS.assistant, lv) - 1)} tactics learning`;
  return `scouting judgement ${ratingStars(rating)}/5`;
}

/** Scouts' judging on the scouting system's 1–5 scale. */
export const scoutJudging = (person) => clamp(Math.round(roleRating(person, 'scout') / 4), 1, 5);

/* ---------- people ---------- */

/** A new member of staff built to be about `quality` (1–20) in `role`. */
export function generateStaffPerson({ role, quality, nation = 'RSA', age = null }) {
  const w = STAFF_ROLES[role].weights;
  const attrs = {};
  STAFF_ATTR_KEYS.forEach((k) => {
    const core = w[k] ? quality + (Math.random() + Math.random() - 1) * 3 : rand(3, 13);
    attrs[k] = clamp(Math.round(core), 1, 20);
  });
  const p = {
    id: uid('stf'), name: nameFor(nation), nation, age: age || randInt(32, 62), role, clubId: null,
    attrs, wage: 0, contractEnd: 0, history: [],
  };
  p.rep = clamp(Math.round(roleRating(p, role) * 4.5 + rand(-6, 6)), 5, 95);
  p.wage = baseWage(roleRating(p, role));
  return p;
}

/** Weekly wage for a rating: the old staff wages (500 / 1,000 / 2,500 / 4,500 / 7,500) on the new scale. */
export const baseWage = (r) => Math.round(interpEffect(STAFF_WAGES, effectLevel(r)) / M(50)) * M(50);

/** What a person asks to join (or stay at) a club: more from a smaller club, less from a bigger one. */
export function staffDemand(person, role, club) {
  const repGap = (person.rep - (club ? club.reputation : 50)) / 100;
  const home = club && person.exPlayerOf === club.id ? 0.7 : 1; // 2.30: a former player joins his old club for less
  return Math.max(M(250), Math.round((baseWage(roleRating(person, role)) * clamp(1 + repGap, 0.8, 1.5) * home) / M(50)) * M(50));
}

/** Would this person join this club? (free agents are keen; staff at clubs want a step up) */
export function staffWouldJoin(s, person, club) {
  if (!club) return { ok: false, reason: 'No club.' };
  if (person.clubId) {
    const cur = s.clubs[person.clubId];
    if (cur && cur.reputation > club.reputation + 4) return { ok: false, reason: `${person.name} is happy at ${cur.name}, a bigger club.` };
  }
  if (person.exPlayerOf === club.id) return { ok: true };
  if (person.rep > club.reputation + 25) return { ok: false, reason: `${person.name} is aiming for a bigger club.` };
  return { ok: true };
}

/** Compensation another club wants for its member of staff (about half a year's wages). */
export const staffCompensation = (person) => Math.round((person.wage * 26) / M(1000)) * M(1000);
/** Paying off a contract: half the wages still owed, up to a year's worth. */
export const staffPayoff = (s, person) => Math.round((person.wage * 0.5 * Math.min(52, Math.max(0, person.contractEnd - s.calendar.season + 1) * 52 - Math.floor((s.calendar.day || 1) / 7))) / 1000) * 1000;

export function userStaffWageBill(s) {
  return staffOf(s, s.userClubId).reduce((t, p) => t + (p.wage || 0), 0);
}

const qualityFor = (club) => clamp(6 + ((club.reputation || 50) - 40) * 0.2 + (Math.random() + Math.random() - 1) * 4, 3, 19);
const clubNation = (club) => divNation(club.division || 1);
const homeNation = (club) => { const n = clubNation(club); return Math.random() < 0.75 ? n : randomNation(n); };

export function addToClub(d, person, clubId, role, years) {
  const club = d.clubs[clubId];
  person.clubId = clubId;
  person.role = role;
  person.contractEnd = d.calendar.season + Math.max(0, years - 1);
  person.history = [...(person.history || []), { season: d.calendar.season, clubId, club: club.name, role }].slice(-12);
  club.staffIds = [...(club.staffIds || []).filter((id) => id !== person.id), person.id];
}

export function removeFromClub(d, person) {
  const club = person.clubId && d.clubs[person.clubId];
  if (club) club.staffIds = (club.staffIds || []).filter((id) => id !== person.id);
  person.clubId = null;
  person.contractEnd = 0;
}

/** Fills a club's empty posts, from the free pool where possible (or newly generated staff). */
export function fillVacancies(d, club, { generate = false } = {}) {
  const hired = [];
  roleKeys().forEach((role) => {
    let have = staffInRole(d, club.id, role).length;
    while (have < STAFF_ROLES[role].slots) {
      let person = null;
      if (!generate) {
        const pool = Object.values(d.people).filter((p) => !p.clubId && p.role === role && p.rep <= (club.reputation || 50) + 20);
        person = pool.sort((a, b) => roleRating(b, role) - roleRating(a, role))[0] || null;
        // Small clubs can't attract the best free agents: take a reasonable one instead of the very top.
        if (person && club.reputation < 60 && pool.length > 3) person = pool[Math.min(pool.length - 1, randInt(1, 3))];
      }
      if (!person) {
        person = generateStaffPerson({ role, quality: qualityFor(club), nation: homeNation(club) });
        d.people[person.id] = person;
      }
      person.wage = staffDemand(person, role, club);
      addToClub(d, person, club.id, role, randInt(1, 3));
      hired.push(person);
      have += 1;
    }
  });
  return hired;
}

/** Keeps a pool of free-agent staff in every role, so clubs (and you) always have someone to hire. */
export function topUpStaffPool(d) {
  const clubs = Object.keys(d.clubs).length;
  roleKeys().forEach((role) => {
    const target = Math.max(5, Math.round(clubs * 0.12 * STAFF_ROLES[role].slots));
    let free = Object.values(d.people).filter((p) => !p.clubId && p.role === role).length;
    const nations = [...new Set(Object.values(d.clubs).map(clubNation))];
    while (free < target) {
      const person = generateStaffPerson({ role, quality: clamp(rand(3, 17), 1, 20), nation: randomNation(pick(nations)), age: randInt(30, 55) });
      d.people[person.id] = person;
      free += 1;
    }
  });
}

/** Scouting keeps its own list of the user's scouts ({ id, name, judging }); this keeps it in step with the staff. */
export function syncScouts(d) {
  if (!d.scouting) return;
  const scouts = staffInRole(d, d.userClubId, 'scout');
  d.scouting.scouts = scouts.map((p) => ({ id: p.id, name: p.name, judging: scoutJudging(p), region: p.nation || null, spec: scoutSpec(p.id) }));
  const ids = new Set(scouts.map((p) => p.id));
  d.scouting.activeAssignments = (d.scouting.activeAssignments || []).filter((a) => ids.has(a.scoutId));
}

const LEGACY_STARS_TO_RATING = [null, 5, 10, 13, 16, 19];

/**
 * Creates the staff world: on new games, and once for saves from before 2.3 (their four staff and scouts are kept,
 * converted to the new attributes). Later it only fills posts at clubs that have none (e.g. newly added leagues).
 */
export function ensureStaff(d) {
  if (!d.clubs) return;
  if (!d.people) {
    d.people = {};
    const user = d.clubs[d.userClubId];
    if (user && d.staff && typeof d.staff === 'object') {
      user.staffIds = [];
      const legacy = { coach: 'coach', fitness: 'fitness', physio: 'physio', youth: 'youth' };
      Object.entries(legacy).forEach(([old, role]) => {
        const o = d.staff[old];
        if (!o || !o.name) return;
        const p = generateStaffPerson({ role, quality: LEGACY_STARS_TO_RATING[o.stars || 2], nation: clubNation(user) });
        p.name = o.name;
        if (o.age) p.age = o.age;
        d.people[p.id] = p;
        p.wage = o.wage || p.wage;
        addToClub(d, p, user.id, role, 2);
      });
      ((d.scouting && d.scouting.scouts) || []).forEach((sc) => {
        const p = generateStaffPerson({ role: 'scout', quality: clamp((sc.judging || 3) * 4 - 1, 1, 20), nation: clubNation(user) });
        p.id = sc.id; // assignments point at the scout's id
        p.name = sc.name;
        d.people[p.id] = p;
        addToClub(d, p, user.id, 'scout', 2);
      });
    }
    delete d.staff;
  }
  Object.values(d.clubs).forEach((club) => {
    if (!Array.isArray(club.staffIds)) club.staffIds = [];
    if (staffOf(d, club.id).length < roleKeys().reduce((t, r) => t + STAFF_ROLES[r].slots, 0)) fillVacancies(d, club, { generate: true });
  });
  // Your staff start with at least two seasons on their contracts, so nobody leaves before you've had a reminder.
  if (d.clubs[d.userClubId] && d.calendar && d.calendar.season === 1 && d.calendar.day === 1) {
    staffOf(d, d.userClubId).forEach((p) => { p.contractEnd = Math.max(p.contractEnd, d.calendar.season + 1); });
  }
  topUpStaffPool(d);
  syncScouts(d);
}

/* ---------- the staff year ---------- */

/** Weekly: computer clubs fill any empty posts (yours stay empty until you hire). */
export function weeklyStaffMarket(d) {
  Object.values(d.clubs).forEach((club) => {
    if (club.id === d.userClubId) return;
    fillVacancies(d, club);
  });
}

/** Season start: ageing, improvement, retirement, contracts, poaching, then everyone's posts are filled. */
export function seasonStaffChanges(d, { pushInbox, logNews }) {
  const season = d.calendar.season;
  const user = d.clubs[d.userClubId];
  Object.values(d.people).forEach((p) => {
    p.age += 1;
    const keys = Object.keys(STAFF_ROLES[p.role].weights);
    if (p.age < 46 && Math.random() < 0.45) { const k = pick(keys); p.attrs[k] = clamp(p.attrs[k] + 1, 1, 20); }
    if (p.age > 58 && Math.random() < 0.4) { const k = pick(STAFF_ATTR_KEYS); p.attrs[k] = clamp(p.attrs[k] - 1, 1, 20); }
    p.rep = clamp(Math.round(p.rep * 0.8 + roleRating(p, p.role) * 4.5 * 0.2), 5, 95);
  });
  // Retirement.
  Object.values(d.people).forEach((p) => {
    if (!(p.age >= 68 || (p.age >= 63 && Math.random() < 0.25))) return;
    if (p.clubId === d.userClubId) pushInbox(d, { category: 'board', title: `${p.name} retires`, body: `${STAFF_ROLES[p.role].label} ${p.name} has retired at ${p.age}. Find a replacement in Staff.`, ref: { staffId: p.id } });
    removeFromClub(d, p);
    delete d.people[p.id];
  });
  // Contracts that ran out last season.
  Object.values(d.people).forEach((p) => {
    if (!p.clubId || p.contractEnd >= season) return;
    if (p.clubId === d.userClubId) {
      pushInbox(d, { category: 'board', title: `${p.name} has left`, body: `${STAFF_ROLES[p.role].label} ${p.name}'s contract ran out and was not renewed. The post is now empty: hire someone in Staff.`, ref: { staffId: p.id } });
      removeFromClub(d, p);
    } else if (Math.random() < 0.75) {
      p.contractEnd = season + randInt(0, 2);
    } else {
      removeFromClub(d, p);
    }
  });
  // Bigger clubs try to poach your best staff.
  if (user) {
    staffOf(d, user.id).filter((p) => roleRating(p, p.role) >= 14).forEach((p) => {
      if (Math.random() > 0.12 * traitFx.poach(p)) return;
      const suitors = Object.values(d.clubs).filter((c) => c.id !== user.id && c.reputation >= user.reputation + 6);
      if (!suitors.length) return;
      const club = pick(suitors);
      // 2.29: an approach for you to answer (same random draws as before), not a done deal.
      if (staffApproach(d, p, club)) return;
      const old = staffInRole(d, club.id, p.role).slice(-1)[0];
      if (old) removeFromClub(d, old);
      const fee = staffCompensation(p);
      user.budget += fee;
      book(d, 'staff', fee);
      removeFromClub(d, p);
      p.wage = staffDemand(p, p.role, club);
      addToClub(d, p, club.id, p.role, 3);
      pushInbox(d, { category: 'board', title: `${p.name} poached by ${club.name}`, body: `${club.name} have hired ${STAFF_ROLES[p.role].label} ${p.name}, paying us ${formatMoney(fee)} in compensation. Find a replacement in Staff.`, ref: { staffId: p.id } });
      logNews(d, { type: 'staff', clubId: club.id, text: `${club.name} appoint ${p.name} as ${STAFF_ROLES[p.role].label}, from ${user.name}.` });
    });
    // Contracts in their final season: a reminder.
    const expiring = staffOf(d, user.id).filter((p) => p.contractEnd === season);
    if (expiring.length) pushInbox(d, { category: 'board', title: expiring.length > 1 ? `${expiring.length} staff contracts expire this season` : `${expiring[0].name}'s contract expires this season`, body: `${expiring.map((p) => `• ${p.name} (${STAFF_ROLES[p.role].label})`).join('\n')}\n\nRenew them in Staff before the season ends, or they leave.` });
  }
  topUpStaffPool(d);
  Object.values(d.clubs).forEach((club) => { if (club.id !== d.userClubId) fillVacancies(d, club); });
  syncScouts(d);
}

