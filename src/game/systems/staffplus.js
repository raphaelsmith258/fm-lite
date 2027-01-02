// FM-Lite · game/systems/staffplus.js (2.29: assistant's team advice, staff personalities, poaching approaches)
import { M } from '../moneyScale.js';
import { managerFx } from './mgr.js';
import { FORMATIONS, sharpOf } from '../config.js';
import { dposFamiliarity, slotDpos, slotRatingFor } from '../engine/tactics.js';
import { getSquad, getUserClub } from '../selectors.js';
import { formatMoney, hashUnit } from '../utils.js';
import { STAFF_ROLES } from '../config.js';
import { addToClub, removeFromClub, roleRating, staffCompensation, staffDemand, staffInRole, staffOf } from './staff.js';
import { pushInbox } from './scouting.js';
import { book } from './money.js';

/* ---------- personalities ---------- */

export const STAFF_TRAITS = {
  Tactician: { desc: 'As assistant: the team learns tactics 15% faster.', roles: ['assistant'] },
  Motivator: { desc: 'As assistant or coach: defeats hurt squad morale 15% less.', roles: ['assistant', 'coach'] },
  Disciplinarian: { desc: 'As assistant: 7% fewer fouls (and so fewer cards).', roles: ['assistant'] },
  'Youth developer': { desc: 'As coach: players 21 and under develop 8% faster. As Head of Youth: academy growth +10%.', roles: ['coach', 'youth'] },
  'Old school': { desc: 'As coach: players 30 and over decline 15% more slowly.', roles: ['coach'] },
  Ambitious: { desc: 'Wants to move up: twice as likely to be poached, and asks for 15% more money.', roles: [] },
  Loyal: { desc: 'Rarely tempted away, and asks for 8% less to stay.', roles: [] },
};
const TRAIT_LIST = Object.keys(STAFF_TRAITS);
/** A stable trait per person (from the id), so older saves get one too. */
export const staffTrait = (person) => (person ? person.trait || TRAIT_LIST[Math.floor(hashUnit(`${person.id}:trait`) * TRAIT_LIST.length) % TRAIT_LIST.length] : null);

/** Does one of the club's staff in a relevant role carry this trait? */
export function hasTrait(s, clubId, trait) {
  const roles = STAFF_TRAITS[trait].roles;
  return staffOf(s, clubId).some((p) => roles.includes(p.role) && staffTrait(p) === trait);
}
/** Multipliers used by the game (user club only, so other clubs' results are untouched). */
export const traitFx = {
  famMult: (s) => (hasTrait(s, s.userClubId, 'Tactician') ? 1.15 : 1) * managerFx.famMult(s), // 2.32: licence + manager trait
  defeatMorale: (s) => (hasTrait(s, s.userClubId, 'Motivator') ? 0.85 : 1) * managerFx.defeatMorale(s),
  fouls: (s) => (hasTrait(s, s.userClubId, 'Disciplinarian') ? 0.93 : 1),
  youngGrowth: (s, p) => (p.age <= 21 && staffOf(s, s.userClubId).some((x) => x.role === 'coach' && staffTrait(x) === 'Youth developer') ? 1.08 : 1) * managerFx.youngGrowth(s, p),
  academyGrowth: (s) => (staffOf(s, s.userClubId).some((x) => x.role === 'youth' && staffTrait(x) === 'Youth developer') ? 1.1 : 1),
  veteranDecline: (s, p) => (p.age >= 30 && staffOf(s, s.userClubId).some((x) => x.role === 'coach' && staffTrait(x) === 'Old school') ? 0.85 : 1),
  wage: (person) => ({ Ambitious: 1.15, Loyal: 0.92 }[staffTrait(person)] || 1),
  poach: (person) => ({ Ambitious: 2, Loyal: 0.3 }[staffTrait(person)] || 1),
};

/* ---------- the assistant's team advice ---------- */

export function assistantOf(s) { return staffInRole(s, s.userClubId, 'assistant')[0] || null; }
export const adviceQuality = (r) => (r >= 15 ? ['Excellent', 'text-emerald-300'] : r >= 11 ? ['Good', 'text-lime-300'] : r >= 7 ? ['Basic', 'text-amber-300'] : ['Poor', 'text-rose-300']);

/**
 * Suggested changes to the starting XI: [{ index, outId, inId, gain, reasons }]. What the assistant notices depends
 * on how good he is: all of them see injuries and position; decent ones see fitness and sharpness; good ones also
 * read form and remember your promises. A poor one misjudges players (a fixed error per player per week).
 */
export function assistantAdvice(s) {
  const a = assistantOf(s);
  if (!a) return { assistant: null, items: [] };
  const r = roleRating(a, 'assistant');
  const club = getUserClub(s);
  const t = club.tactics;
  const slots = FORMATIONS[t.formation] || [];
  const squad = getSquad(s, club.id).filter((p) => !p.loanOut);
  const inXI = new Set(t.lineup.filter(Boolean));
  // 2.44: with the second XI out (or being edited), the first-team starters are being rested: never suggest them.
  // 2.46.3: the whole first-team matchday squad (starters and substitutes) is being rested, not only the starters.
  const firstTeam = t.editing === 'second' && t.editStash ? t.editStash : t.firstSaved || null;
  const resting = new Set(firstTeam ? [...(firstTeam.lineup || []), ...(firstTeam.bench || [])].filter(Boolean) : []);
  const week = Math.floor(s.calendar.day / 7);
  const score = (p, i, why) => {
    const slot = slots[i];
    if (!p) return -99;
    if (p.injuryDays > 0) { why && why.push(`${p.name} is injured`); return -99; }
    if ((slot.role === 'GK') !== (p.position === 'GK')) return -90;
    let v = p.at ? slotRatingFor(p, slot, (t.roles || [])[i]) : p.ovr * dposFamiliarity(p, slotDpos(slots[i])); // 2.44: the pitch's own rating for this slot
    if (r >= 7) {
      if (p.fitness < 80) { v -= (80 - p.fitness) * 0.35; if (why && p.fitness < 75) why.push(`${p.name} is tired (${Math.round(p.fitness)}%)`); }
      const sh = sharpOf(p);
      if (sh < 60) { v -= (60 - sh) * 0.12; if (why && sh < 55) why.push(`${p.name} lacks sharpness (${Math.round(sh)}%)`); }
    }
    if (r >= 11) {
      if (p.ratingCount >= 3) { v += (p.avgRating - 6.7) * 4; if (why && p.avgRating >= 7.1) why.push(`${p.name} is in good form (${p.avgRating.toFixed(2)})`); if (why && p.avgRating < 6.4) why.push(`${p.name}'s form has dipped (${p.avgRating.toFixed(2)})`); }
      if (p.promise && p.promise.kind === 'regular') { v += 2.5; if (why) why.push(`you promised ${p.name} regular football`); }
    }
    if (r < 7) v += (hashUnit(`${a.id}:${p.id}:${week}`) - 0.5) * 6; // he misjudges people
    return v;
  };
  const used = new Set();
  const items = [];
  slots.forEach((slot, i) => {
    const cur = s.players[t.lineup[i]] || null;
    const base = score(cur, i);
    let best = null;
    squad.forEach((p) => {
      if (inXI.has(p.id) || used.has(p.id) || resting.has(p.id)) return;
      const v = score(p, i);
      if (v > -50 && (!best || v > best.v)) best = { p, v };
    });
    if (!best) return;
    const gain = best.v - base;
    if (gain < (r >= 11 ? 2.5 : 2)) return;
    const why = [];
    score(cur, i, why); score(best.p, i, why);
    if (cur && dposFamiliarity(best.p, slotDpos(slots[i])) > dposFamiliarity(cur, slotDpos(slots[i]))) why.push(`${best.p.name} is more at home at ${slot.label}`);
    if (!why.length) why.push(cur ? `${best.p.name} is the stronger option at ${slot.label}` : `${slot.label} is empty`);
    used.add(best.p.id);
    items.push({ index: i, slot: slot.label, outId: cur ? cur.id : null, inId: best.p.id, gain: Math.round(gain * 10) / 10, reasons: why.slice(0, 3) });
  });
  return { assistant: a, rating: r, forSecond: !!firstTeam, items: items.sort((x, y) => y.gain - x.gain).slice(0, 4) };
}

/* ---------- poaching approaches ---------- */

/** A rival club comes for one of your staff: a decision in the inbox, not a done deal. Returns true if one was made. */
export function staffApproach(d, person, club) {
  if (!person || !club || person.clubId !== d.userClubId) return false;
  const fee = staffCompensation(person);
  // 3.2.3: nobody moves for less money: at least 15% more than he earns now
  const wage = Math.round(Math.max(staffDemand(person, person.role, club) * traitFx.wage(person), person.wage * 1.15) / M(50)) * M(50);
  pushInbox(d, {
    id: `msg_staffap_${d.calendar.season}_${d.calendar.day}_${person.id}`,
    category: 'board', title: `${club.name} want ${person.name}`,
    body: `${club.name} want to appoint your ${STAFF_ROLES[person.role].label}, ${person.name}, and offer ${formatMoney(fee)} in compensation. They would pay him ${formatMoney(wage)} a week (he earns ${formatMoney(person.wage)}).${staffTrait(person) === 'Ambitious' ? ' He is ambitious and keen on the move.' : staffTrait(person) === 'Loyal' ? ' He is loyal and would rather stay, if you show you value him.' : ''}`,
    action: { kind: 'staffApproach', status: 'pending', personId: person.id, clubId: club.id, fee, wage, expiresDay: d.calendar.day + 7 },
  });
  return true;
}
/** Answer an approach: 'release' (he goes, you get the fee), 'raise' (+25% to keep him), 'refuse'. */
export function answerStaffApproach(d, messageId, choice) {
  const msg = d.inbox.find((m) => m.id === messageId);
  const a = msg && msg.action;
  if (!a || a.kind !== 'staffApproach' || a.status !== 'pending') return null;
  const person = d.people[a.personId];
  const club = d.clubs[a.clubId];
  if (!person || person.clubId !== d.userClubId || !club) { a.status = 'expired'; return 'He is no longer at the club.'; }
  const user = getUserClub(d);
  let text;
  if (choice === 'release') {
    const old = staffInRole(d, club.id, person.role).slice(-1)[0];
    if (old) removeFromClub(d, old);
    user.budget += a.fee;
    book(d, 'staff', a.fee);
    removeFromClub(d, person);
    person.wage = a.wage;
    addToClub(d, person, club.id, person.role, 3);
    text = `${person.name} joins ${club.name}. We receive ${formatMoney(a.fee)}. Hire a replacement in Staff.`;
  } else if (choice === 'raise') {
    const gap = club.reputation - user.reputation;
    const goes = staffTrait(person) === 'Ambitious' && gap >= 10;
    if (goes) return answerStaffApproach(d, messageId, 'release') && `${person.name} thanks you, but the chance at ${club.name} is too big to turn down. He leaves; we receive ${formatMoney(a.fee)}.`;
    person.wage = Math.round(person.wage * 1.25 / M(50)) * M(50);
    delete person.unsettled;
    text = `${person.name} accepts a raise to ${formatMoney(person.wage)} a week and stays.`;
  } else {
    if (staffTrait(person) !== 'Loyal') person.unsettled = true;
    text = staffTrait(person) === 'Loyal' ? `${person.name} is happy to stay.` : `${person.name} stays for now, but he's unsettled: he won't renew when his contract ends unless you give him a raise.`;
  }
  a.status = 'answered'; a.choice = choice; msg.read = true;
  msg.body += `\n\n${text}`;
  return text;
}

/** Daily: unanswered approaches lapse (as a refusal). */
export function expireStaffApproaches(d) {
  d.inbox.forEach((m) => {
    const a = m.action;
    if (!a || a.kind !== 'staffApproach' || a.status !== 'pending' || d.calendar.day <= a.expiresDay) return;
    a.status = 'expired';
    const person = d.people[a.personId];
    if (person && person.clubId === d.userClubId && staffTrait(person) !== 'Loyal') person.unsettled = true;
  });
}

/** In-season: a small weekly chance that a bigger club approaches one of your best staff (no game dice used). */
export function weeklyStaffApproaches(d) {
  const user = getUserClub(d);
  if (!user) return;
  const pending = d.inbox.some((m) => m.action && m.action.kind === 'staffApproach' && m.action.status === 'pending');
  if (pending) return;
  staffOf(d, user.id).filter((p) => roleRating(p, p.role) >= 13).some((p) => {
    if (hashUnit(`${p.id}:${d.calendar.season}:${d.calendar.day}:ap`) > 0.015 * traitFx.poach(p)) return false;
    // 3.2.3: a realistic step up (not the world's biggest clubs), and only clubs he'd actually improve
    const mine = roleRating(p, p.role);
    const suitors = Object.values(d.clubs).filter((c) => {
      if (c.id === user.id || c.reputation < user.reputation + 6 || c.reputation > user.reputation + 22) return false;
      const theirs = staffInRole(d, c.id, p.role)[0];
      return !theirs || roleRating(theirs, p.role) < mine;
    }).sort((a, b) => a.reputation - b.reputation);
    if (!suitors.length) return false;
    const club = suitors[Math.floor(hashUnit(`${p.id}:${d.calendar.day}:club`) * Math.min(8, suitors.length))];
    return staffApproach(d, p, club);
  });
}
