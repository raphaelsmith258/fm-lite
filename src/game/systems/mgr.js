// FM-Lite · game/systems/mgr.js (2.32: manager career)
// - Identity: name, nationality and age for the manager (editable), reputation history.
// - Coaching licences: National C → National B → Continental A → Pro. Courses take weeks and cost the club a fee.
//   Each level makes new tactics sink in a little faster; the biggest clubs only hire A (club rep 72+) or Pro (82+) holders.
// - Traits earned from the manager's record, each with a small perk.
// - Job Centre: vacancies (clubs that have sacked their manager, mid-season or in the summer) the manager can apply for.
// Everything here uses hashUnit (never Math.random) and fixed ids, so it never shifts the club game's random stream.
import { M } from '../moneyScale.js';
import { DIVISION_NAMES, NATIONS, divNation } from '../config.js';
import { clamp, hashUnit } from '../utils.js';

export const LICENCES = [
  { id: 'C', name: 'National C Licence', weeks: 0, cost: 0, fam: 1, rep: 0 },
  { id: 'B', name: 'National B Licence', weeks: 6, get cost() { return M(15000); }, fam: 1.04, rep: 1 },
  { id: 'A', name: 'Continental A Licence', weeks: 10, get cost() { return M(40000); }, fam: 1.08, rep: 2 },
  { id: 'Pro', name: 'Pro Licence', weeks: 16, get cost() { return M(90000); }, fam: 1.12, rep: 3 },
];
export const LICENCE_NEEDED = [{ rep: 82, level: 3 }, { rep: 72, level: 2 }];

export const MANAGER_TRAITS = {
  tactician: { name: 'Tactician', desc: 'Win 60 matches as a manager.', perk: 'Your tactics are learned 10% faster.', target: 60, stat: 'wins' },
  ironWill: { name: 'Iron will', desc: 'Go 12 matches unbeaten.', perk: 'Defeats hurt your players\u2019 morale 10% less.', target: 12, stat: 'bestRun' },
  youth: { name: 'Youth champion', desc: 'Give senior debuts to 6 players aged 19 or under.', perk: 'Your players aged 21 or under develop 5% faster.', target: 6, stat: 'debuts' },
  giantKiller: { name: 'Giant killer', desc: 'Beat a club with a much bigger reputation (8+) five times.', perk: 'Every giant-killing win adds +1 to your reputation.', target: 5, stat: 'giantKills' },
  serialWinner: { name: 'Serial winner', desc: 'Win 3 trophies (titles, promotions or cups).', perk: 'Boards trust you: +10 confidence when you join a club.', target: 3, stat: 'trophies' },
};

export function ensureMgr(d) {
  const m = d.manager;
  if (!m) return null;
  if (typeof m.licence !== 'number') m.licence = m.reputation >= 80 ? 3 : m.reputation >= 70 ? 2 : m.reputation >= 55 ? 1 : 0; // old saves: licences to match the career so far
  if (!m.rec) {
    const won = (m.stints || []).reduce((t, s) => t + (s.w || 0), 0);
    const trophies = (m.stints || []).reduce((t, s) => t + (s.honours || []).length, 0);
    m.rec = { wins: won, run: 0, bestRun: 0, debuts: 0, giantKills: 0, trophies, debutIds: [] };
  }
  if (!m.traits) m.traits = [];
  if (!m.repHistory) m.repHistory = [];
  if (!m.vacancies) m.vacancies = [];
  if (!m.applications) m.applications = [];
  if (!m.profile) m.profile = { name: '', nation: null, age: 38 };
  return m;
}

export const hasMgrTrait = (s, id) => !!(s.manager && s.manager.traits && s.manager.traits.includes(id));
export const licenceOf = (s) => (s.manager && typeof s.manager.licence === 'number' ? s.manager.licence : 0);
export const managerName = (s) => (s.manager && s.manager.profile && s.manager.profile.name) || 'You';

/** Perks used by other systems (all 1 when nothing has been earned). */
export const managerFx = {
  famMult: (s) => (LICENCES[licenceOf(s)].fam) * (hasMgrTrait(s, 'tactician') ? 1.1 : 1),
  defeatMorale: (s) => (hasMgrTrait(s, 'ironWill') ? 0.9 : 1),
  youngGrowth: (s, p) => (p.age <= 21 && hasMgrTrait(s, 'youth') ? 1.05 : 1),
};

/** Licence needed to manage a club of this reputation. */
export const licenceNeeded = (club) => { const r = LICENCE_NEEDED.find((x) => club.reputation >= x.rep); return r ? r.level : 0; };
export const canManage = (s, club) => licenceOf(s) >= licenceNeeded(club);

// ---------- licences ----------

export function startCourse(d) {
  const m = ensureMgr(d);
  const next = m.licence + 1;
  if (next >= LICENCES.length) return { error: 'You already hold the Pro Licence.' };
  if (m.course) return { error: 'You are already on a course.' };
  const L = LICENCES[next];
  m.course = { level: next, daysLeft: L.weeks * 7, total: L.weeks * 7 };
  return { cost: L.cost, text: `You enrol on the ${L.name} course (${L.weeks} weeks).` };
}

export function courseDay(d, pushInbox) {
  const m = d.manager;
  if (!m || !m.course) return;
  m.course.daysLeft -= 1;
  if (m.course.daysLeft > 0) return;
  const L = LICENCES[m.course.level];
  m.licence = m.course.level;
  m.course = null;
  m.reputation = clamp(m.reputation + L.rep, 1, 99);
  pushInbox(d, { id: `msg_licence_${L.id}_${d.calendar.season}`, category: 'board', title: `You have earned the ${L.name}`, body: `Congratulations: you passed the ${L.name}. Reputation +${L.rep}. New ideas will sink in a little faster with your players${m.licence >= 2 ? ', and bigger clubs can now consider you' : ''}.` });
}

// ---------- record and traits ----------

/** After each of the user's matches. */
export function mgrAfterMatch(d, { won, lost, oppId, lineupIds }, pushInbox) {
  const m = ensureMgr(d);
  const r = m.rec;
  if (won) r.wins += 1;
  r.run = lost ? 0 : r.run + 1;
  r.bestRun = Math.max(r.bestRun, r.run);
  const opp = d.clubs[oppId];
  const mine = d.clubs[d.userClubId];
  if (won && opp && mine && opp.reputation >= mine.reputation + 8) {
    r.giantKills += 1;
    if (hasMgrTrait(d, 'giantKiller')) m.reputation = clamp(m.reputation + 1, 1, 99);
  }
  (lineupIds || []).forEach((id) => {
    const p = d.players[id];
    if (!p || p.age > 19 || r.debutIds.includes(id)) return;
    if (p.stats.apps === 1 && !(p.career || []).some((x) => x.apps > 0)) { r.debuts += 1; r.debutIds = [...r.debutIds, id].slice(-40); }
  });
  checkTraits(d, pushInbox);
}

export function checkTraits(d, pushInbox) {
  const m = d.manager;
  Object.entries(MANAGER_TRAITS).forEach(([id, t]) => {
    if (m.traits.includes(id) || (m.rec[t.stat] || 0) < t.target) return;
    m.traits.push(id);
    if (pushInbox) pushInbox(d, { id: `msg_mtrait_${id}`, category: 'achievement', title: `New manager trait: ${t.name}`, body: `${t.desc.replace(/\.$/, '')}: done. ${t.perk}` });
  });
}

export const traitProgress = (s, id) => { const t = MANAGER_TRAITS[id]; const v = (s.manager.rec && s.manager.rec[t.stat]) || 0; return [Math.min(v, t.target), t.target]; };

/** Season end (after the reputation update): history, age, trophies. */
export function mgrSeasonEnd(d, pushInbox) {
  const m = ensureMgr(d);
  const st = (m.stints || [])[m.stints.length - 1];
  const season = d.calendar.season;
  if (st) m.rec.trophies = (m.stints || []).reduce((t, s) => t + (s.honours || []).length, 0);
  m.repHistory = [...m.repHistory.filter((x) => x.season !== season), { season, rep: m.reputation, club: st ? st.club : '' }].slice(-30);
  m.profile.age += 1;
  checkTraits(d, pushInbox);
}

// ---------- Job Centre ----------

/** Mid-season: weekly, an AI club near the bottom may sack its manager (a caretaker takes over for four weeks). */
export function weeklyAiSackings(d, tables, logNews) {
  const m = ensureMgr(d);
  const season = d.calendar.season;
  const week = Math.floor(d.calendar.day / 7);
  Object.values(tables).forEach((table) => {
    if (!table || !table.length || table[0].p < 8) return;
    table.slice(-3).forEach((row) => {
      const c = d.clubs[row.clubId];
      if (!c || c.id === d.userClubId || !c.manager || c.manager.interim || m.vacancies.some((v) => v.clubId === c.id)) return;
      if (hashUnit(`aisack:${c.id}:${season}:${week}`) >= 0.035) return;
      c.manager.interim = true;
      m.vacancies.push({ clubId: c.id, daysLeft: 28, season, why: 'midseason', old: c.manager.name });
      if (logNews) logNews(d, { id: `news_aisack_${c.id}_${season}_${week}`, type: 'manager', clubId: c.id, text: `${c.name} sack ${c.manager.name} after a poor run. A caretaker takes charge while they look for a new manager.` });
    });
  });
}

/** Summer: clubs that changed managers keep the job open for the new man's first three weeks (he is an interim). */
export function summerVacancy(d, club) {
  const m = ensureMgr(d);
  if (!club || club.id === d.userClubId || m.vacancies.some((v) => v.clubId === club.id)) return;
  club.manager.interim = true;
  m.vacancies.push({ clubId: club.id, daysLeft: 21, season: d.calendar.season + 1, why: 'summer' });
}

export function vacancyDay(d) {
  const m = d.manager;
  if (!m || !m.vacancies) return;
  m.vacancies.forEach((v) => { v.daysLeft -= 1; });
  m.vacancies.filter((v) => v.daysLeft <= 0).forEach((v) => { const c = d.clubs[v.clubId]; if (c && c.manager) c.manager.interim = false; }); // the caretaker gets the job
  m.vacancies = m.vacancies.filter((v) => v.daysLeft > 0 && v.clubId !== d.userClubId);
}

/** How a club would view an application: [label, chance 0–1, reason]. */
export function applicationOutlook(s, club) {
  const rep = s.manager.reputation;
  const need = licenceNeeded(club);
  if (licenceOf(s) < need) return ['Licence required', 0, `${club.name} need a manager with the ${LICENCES[need].name}.`];
  const gap = rep - club.reputation;
  const chance = clamp(0.5 + (gap + 6) * 0.06, 0, 0.95);
  if (gap < -14) return ['Out of reach', 0, `Your reputation (${Math.round(rep)}) is far below what ${club.name} expect.`];
  return [chance >= 0.75 ? 'Strong candidate' : chance >= 0.45 ? 'Good chance' : chance >= 0.2 ? 'Outside chance' : 'Long shot', chance, ''];
}

export function applyForJob(d, clubId) {
  const m = ensureMgr(d);
  const club = d.clubs[clubId];
  if (!club || clubId === d.userClubId) return { error: 'Not a vacancy.' };
  if (!m.vacancies.some((v) => v.clubId === clubId)) return { error: `${club.name} are not looking for a manager.` };
  if (m.applications.some((a) => a.clubId === clubId)) return { error: 'You have already applied.' };
  if (m.applications.length >= 3) return { error: 'You can have at most three applications open.' };
  const [, chance, reason] = applicationOutlook(d, club);
  if (chance <= 0) return { error: reason };
  m.applications.push({ clubId, daysLeft: 3, season: d.calendar.season, day: d.calendar.day });
  return { text: `You apply for the ${club.name} job. They will let you know within a few days.` };
}

export function applicationsDay(d, pushInbox, changeBoard) {
  const m = d.manager;
  if (!m || !m.applications || !m.applications.length) return;
  m.applications.forEach((a) => { a.daysLeft -= 1; });
  m.applications.filter((a) => a.daysLeft <= 0).forEach((a) => {
    const club = d.clubs[a.clubId];
    if (!club) return;
    const [, chance] = applicationOutlook(d, club);
    const still = m.vacancies.some((v) => v.clubId === a.clubId);
    const yes = still && hashUnit(`apply:${a.clubId}:${a.season}:${a.day}`) < chance;
    if (yes) {
      pushInbox(d, {
        id: `msg_applyyes_${a.clubId}_${a.season}_${a.day}`, category: 'board', title: `Job offer: ${club.name}`,
        body: `After your interview, ${club.name} (${DIVISION_NAMES[club.division || 1]}, ${NATIONS[divNation(club.division || 1)].name}, reputation ${club.reputation}) want you as their new manager. Their budget is ${formatK(club.budget)}.`,
        action: { kind: 'jobOffer', clubId: club.id, status: 'pending', expiresDay: d.calendar.day + 7, season: d.calendar.season },
      });
    } else {
      pushInbox(d, { id: `msg_applyno_${a.clubId}_${a.season}_${a.day}`, category: 'board', title: `${club.name} turn you down`, body: still ? `${club.name} thank you for your interest but have chosen another candidate.` : `${club.name} have already appointed someone else.` });
    }
    // Word gets out sometimes, and your own board is not pleased.
    if (!d.manager.sacked && hashUnit(`leak:${a.clubId}:${a.season}:${a.day}`) < 0.3) {
      if (changeBoard) changeBoard(d, -6, 'Manager applied for another job');
      pushInbox(d, { id: `msg_applyleak_${a.clubId}_${a.season}_${a.day}`, category: 'board', title: 'The board heard about your interview', body: `News of your talks with ${club.name} reached the boardroom. The board is disappointed (confidence -6).` });
    }
  });
  m.applications = m.applications.filter((a) => a.daysLeft > 0);
}

const formatK = (v) => (Math.abs(v) >= 1e6 ? `€${(v / 1e6).toFixed(1)}M` : `€${Math.round(v / 1000)}K`);
