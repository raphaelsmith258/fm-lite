// FM-Lite · game/systems/career.js (split from FootballManager.jsx; see ARCHITECTURE.md)
import { compRoundDays } from './comps.js';
import { canManage, hasMgrTrait } from './mgr.js';
import { ensureIntl, hashPoisson, jobBreakMatch, jobSackCheck, jobSquad, recordLeagueMatch } from './intl.js';
import { CONFIG, DIVISION_NAMES, INTL_CODES, NATIONS, NATION_CODES, confedOf, divNation, isTransferWindow, nextWindowStart, sharpOf } from '../config.js';
import { syncScouts } from './staff.js';
import { AI, autoSelectLineup, tidyUserLineup } from '../engine/match.js';
import { DEFAULT_INSTR, initFamMap, recomputeFam } from '../engine/tactics.js';
import { computeBoardExpectation } from '../factories.js';
import { allFixtures, getSquad, getUserClub, loaneesAt, userLoanees } from '../selectors.js';
import { logNews } from './aiSquads.js';
import { MODULES } from './fun.js';
import { addPlayerToClub, pushInbox } from './scouting.js';
import { clamp, formatMoney, gameDate, hashUnit, randInt, weightedPick } from '../utils.js';




/* ---------- dressing room ---------- */

/** Influence in the dressing room: leadership, age, time at the club and the armband. */
export function influenceOf(s, p, club) {
  const lead = p.at ? p.at[AI.leadership] : 10;
  const tenure = s.modules && s.modules.records && s.modules.records.allTime && s.modules.records.allTime[p.id] ? s.modules.records.allTime[p.id].apps : p.stats.apps;
  const t = club.tactics || {};
  return lead * 1.6 + Math.min(p.age, 34) * 0.8 + Math.min(tenure, 150) / 8 + (t.captain === p.id ? 12 : t.vice === p.id ? 6 : 0) + p.ovr * 0.15;
}

/** Leaders, social groups and atmosphere for a club's squad. */
export function dressingRoom(s, clubId) {
  const club = s.clubs[clubId];
  const squad = getSquad(s, clubId);
  const ranked = squad.map((p) => ({ p, inf: influenceOf(s, p, club) })).sort((a, b) => b.inf - a.inf);
  const leaders = ranked.slice(0, 4);
  const byNation = {};
  squad.forEach((p) => { (byNation[p.nation || 'RSA'] = byNation[p.nation || 'RSA'] || []).push(p); });
  const groups = [];
  Object.entries(byNation).forEach(([nat, members]) => { if (members.length >= 2) groups.push({ key: nat, label: `${NATIONS[nat] ? NATIONS[nat].name : nat} group`, nation: nat, members }); });
  const loners = Object.values(byNation).filter((m) => m.length < 2).flat();
  const young = loners.filter((p) => p.age <= 22);
  if (young.length >= 2) groups.push({ key: 'young', label: 'Young players', members: young });
  const others = loners.filter((p) => p.age > 22 || young.length < 2);
  if (others.length) groups.push({ key: 'others', label: 'Others', members: others });
  groups.forEach((g) => { g.avg = Math.round(g.members.reduce((t, p) => t + p.morale, 0) / g.members.length); });
  const avg = squad.length ? squad.reduce((t, p) => t + p.morale, 0) / squad.length : 50;
  const atmosphere = avg >= 75 ? ['Superb', 'text-emerald-300'] : avg >= 62 ? ['Good', 'text-lime-300'] : avg >= 48 ? ['Okay', 'text-slate-200'] : avg >= 35 ? ['Tense', 'text-amber-300'] : ['Toxic', 'text-rose-400'];
  const captain = club.tactics.captain && s.players[club.tactics.captain] && s.players[club.tactics.captain].clubId === clubId ? s.players[club.tactics.captain] : null;
  const vice = club.tactics.vice && s.players[club.tactics.vice] && s.players[club.tactics.vice].clubId === clubId ? s.players[club.tactics.vice] : null;
  return { leaders, groups, avg: Math.round(avg), atmosphere, captain, vice };
}

/** Weekly: moods spread inside social groups; the captain and unhappy leaders affect everyone. */
export function weeklyDressingRoom(d) {
  const club = getUserClub(d);
  const t = club.tactics;
  const squad = getSquad(d, club.id);
  if (!squad.length) return;
  if (!t.captain || !d.players[t.captain] || d.players[t.captain].clubId !== club.id) {
    const best = squad.slice().sort((a, b) => influenceOf(d, b, club) - influenceOf(d, a, club));
    t.captain = best[0] ? best[0].id : null;
    if (!t.vice || t.vice === t.captain || !d.players[t.vice] || d.players[t.vice].clubId !== club.id) t.vice = best[1] ? best[1].id : null;
  }
  const room = dressingRoom(d, club.id);
  room.groups.forEach((g) => {
    if (g.key === 'others') return;
    g.members.forEach((p) => { p.morale = clamp(Math.round(p.morale + (g.avg - p.morale) * 0.1), 1, 100); });
  });
  const cap = d.players[t.captain];
  if (cap && cap.morale >= 65) squad.forEach((p) => { p.morale = clamp(p.morale + 1, 1, 100); });
  const unhappyLeaders = room.leaders.filter((x) => x.p.morale < 35);
  unhappyLeaders.forEach(({ p }) => {
    const g = room.groups.find((x) => x.members.includes(p));
    (g ? g.members : squad).forEach((q) => { if (q.id !== p.id) q.morale = clamp(q.morale - 2, 1, 100); });
  });
  const dr = d.dressing || (d.dressing = { lastWarn: -99 });
  if (unhappyLeaders.length && d.calendar.day - dr.lastWarn >= 28) {
    dr.lastWarn = d.calendar.day;
    pushInbox(d, { category: 'contract', title: 'Unrest in the dressing room', body: `${unhappyLeaders.map((x) => x.p.name).join(' and ')} ${unhappyLeaders.length === 1 ? 'is' : 'are'} unhappy, and as ${unhappyLeaders.length === 1 ? 'one of' : ''} the team's leaders ${unhappyLeaders.length === 1 ? 'his' : 'their'} mood is spreading to teammates. Talk to them, play them, or sort out their contracts.` });
  }
}

/* ---------- international football ---------- */

export const INTL_ROUNDS_PER_BREAK = 2;
export const nationStrength = (list) => { const top = list.slice(0, 11); return top.length ? top.reduce((t, x) => t + x.ovr, 0) / top.length : 60; };
export const poisson = (lam) => { let k = 0; let p = Math.exp(-lam); let sum = p; const u = Math.random(); while (u > sum && k < 10) { k += 1; p *= lam / k; sum += p; } return k; };

/** Picks a national squad of 23 from real players of that nationality plus unseen players abroad. */
export function nationalSquad(d, code) {
  const real = Object.values(d.players).filter((p) => p.nation === code && p.clubId && p.injuryDays <= 0 && !p.retired)
    .map((p) => ({ id: p.id, name: p.name, ovr: p.ovr, position: p.position, real: true }));
  const phantoms = (d.intl.phantoms[code] || []).map((ovr, i) => ({ id: `ph_${code}_${i}`, name: null, ovr, position: ['GK', 'DEF', 'DEF', 'MID', 'MID', 'FWD'][i % 6], real: false }));
  const all = [...real, ...phantoms].sort((a, b) => b.ovr - a.ovr);
  const squad = [];
  const need = { GK: 3, DEF: 8, MID: 7, FWD: 5 };
  ['GK', 'DEF', 'MID', 'FWD'].forEach((pos) => squad.push(...all.filter((x) => x.position === pos).slice(0, need[pos])));
  return squad.sort((a, b) => b.ovr - a.ovr);
}

/** Days for this season's international breaks: free days (no league or cup games) around 30%, 55% and 80% of the season. */
export function pickBreakDays(d) {
  const busy = new Set([...allFixtures(d).map((f) => f.day), ...compRoundDays(d)]); // 2.35: and every competition round
  const last = Math.max(...d.fixtures.map((f) => f.day));
  return [0.3, 0.55, 0.8].map((frac) => {
    const target = Math.round(last * frac);
    for (let off = 0; off < 10; off += 1) {
      for (const day of [target + off, target - off]) if (day > 2 && !busy.has(day) && !busy.has(day + 1)) return day;
    }
    return target;
  });
}

export function runInternationalBreak(d) {
  // 2.38: all 59 national teams; matches within each confederation (qualifiers and Nations League games), and
  // every random choice from a hash of the date, so the club game's random stream is untouched.
  ensureIntl(d);
  const codes = INTL_CODES.slice();
  const squads = Object.fromEntries(codes.map((c) => [c, d.intl.job && d.intl.job.nation === c ? jobSquad(d, c) : nationalSquad(d, c)])); // 2.31: the manager's own picks
  const str = Object.fromEntries(codes.map((c) => [c, nationStrength(squads[c])]));
  const ours = new Set(getSquad(d, d.userClubId).map((p) => p.id));
  const key = `brk:${d.calendar.season}:${d.calendar.day}`;
  const report = { day: d.calendar.day, season: d.calendar.season, results: [], called: [], scorers: [], injured: [], debuts: [] };
  codes.forEach((c) => squads[c].forEach((x) => { if (x.real && ours.has(x.id)) report.called.push({ id: x.id, name: x.name, nation: c }); }));
  const groupsOf = (r) => {
    const by = {};
    codes.forEach((c) => { const g = confedOf(c) === 'OFC' ? 'AFC' : confedOf(c); (by[g] = by[g] || []).push(c); });
    const pairs = []; const left = [];
    Object.values(by).forEach((list) => {
      const order = list.slice().sort((a, b) => hashUnit(`${key}:${r}:${a}`) - hashUnit(`${key}:${r}:${b}`));
      if (order.length % 2) left.push(order.pop());
      for (let k = 0; k < order.length; k += 2) pairs.push([order[k], order[k + 1]]);
    });
    for (let k = 0; k + 1 < left.length; k += 2) pairs.push([left[k], left[k + 1]]); // friendlies across confederations
    return pairs;
  };
  for (let r = 0; r < INTL_ROUNDS_PER_BREAK; r += 1) {
    groupsOf(r).forEach(([a, b], k) => {
      const mk = `${key}:${r}:${k}`;
      const lamA = 1.3 * Math.exp((str[a] - str[b]) / 25) + 0.15;
      const lamB = 1.3 * Math.exp((str[b] - str[a]) / 25);
      const ga = hashPoisson(lamA, `${mk}:a`);
      const gb = hashPoisson(lamB, `${mk}:b`);
      const res = { home: a, away: b, hg: ga, ag: gb, scorers: [] };
      [[a, ga], [b, gb]].forEach(([code, goals]) => {
        const xi = squads[code].slice(0, 11);
        for (let g = 0; g < goals; g += 1) {
          const w = xi.map((x) => ({ GK: 0, DEF: 0.5, MID: 2, FWD: 5 }[x.position]) * (x.real && d.players[x.id] && d.players[x.id].at ? d.players[x.id].at[AI.finishing] / 10 : 1));
          let u = hashUnit(`${mk}:g:${code}:${g}`) * w.reduce((t, v) => t + v, 0); let sc = xi[0];
          for (let q = 0; q < xi.length; q += 1) { u -= w[q]; if (u <= 0) { sc = xi[q]; break; } }
          if (sc && sc.real && d.players[sc.id]) { d.players[sc.id].intGoals += 1; res.scorers.push({ id: sc.id, name: sc.name, nation: code }); if (ours.has(sc.id)) report.scorers.push(sc.name); }
        }
        squads[code].forEach((x, idx) => {
          if (!x.real || !d.players[x.id]) return;
          const p = d.players[x.id];
          const plays = idx < 11 || (idx < 16 && hashUnit(`${mk}:pl:${p.id}`) < 0.5);
          if (!plays) return;
          if (p.caps === 0 && ours.has(p.id)) report.debuts.push(p.name);
          p.caps += 1;
          p.sharp = Math.min(100, sharpOf(p) + (idx < 11 ? 10 : 4));
          if (ours.has(p.id)) {
            p.fitness = Math.max(55, p.fitness - (idx < 11 ? 12 : 5));
            if (hashUnit(`${mk}:inj:${p.id}`) < (idx < 11 ? 0.03 : 0.01)) { p.injuryDays = Math.max(p.injuryDays, 7 + Math.floor(hashUnit(`${mk}:injd:${p.id}`) * 15)); report.injured.push(`${p.name} (${p.injuryDays} days)`); }
          }
        });
      });
      recordLeagueMatch(d, res); // Nations League (UEFA teams)
      jobBreakMatch(d, res);
      const ra = d.intl.rankings[a];
      const rb = d.intl.rankings[b];
      const exp = 1 / (1 + Math.pow(10, (rb - ra) / 400));
      const score = ga > gb ? 1 : ga === gb ? 0.5 : 0;
      d.intl.rankings[a] = Math.round(ra + 30 * (score - exp));
      d.intl.rankings[b] = Math.round(rb - 30 * (score - exp));
      report.results.push(res);
    });
  }
  report.called.forEach((x) => { const p = d.players[x.id]; if (p) p.morale = clamp(p.morale + 4, 1, 100); });
  jobSackCheck(d, pushInbox); // 2.31
  d.intl.reports = [report, ...(d.intl.reports || [])].slice(0, 6);
  d.intl.lastSquads = Object.fromEntries(codes.map((c) => [c, squads[c].filter((x) => x.real).map((x) => x.id)]));
  if (report.called.length) {
    const lines = report.called.map((x) => `• ${x.name} (${NATIONS[x.nation].name})`);
    const extra = [
      report.debuts.length ? `Debuts: ${[...new Set(report.debuts)].join(', ')}.` : '',
      report.scorers.length ? `Goals for our players: ${report.scorers.join(', ')}.` : '',
      report.injured.length ? `Injured on international duty: ${report.injured.join(', ')}.` : '',
    ].filter(Boolean).join('\\n');
    pushInbox(d, { category: 'news', title: `International break: ${report.called.length} of our players called up`, body: `${lines.join('\\n')}\\n\\n${extra || 'They return tired but proud.'}` });
  }
  logNews(d, { type: 'league', text: `International break: ${report.results.slice(0, 3).map((r) => `${NATIONS[r.home].name} ${r.hg}-${r.ag} ${NATIONS[r.away].name}`).join(', ')}…` });
}

/* ---------- manager career ---------- */

export function currentStint(d) {
  const m = d.manager;
  let st = m.stints[m.stints.length - 1];
  if (!st || st.clubId !== d.userClubId || st.toSeason) {
    st = { clubId: d.userClubId, club: getUserClub(d).name, fromSeason: d.calendar.season, toSeason: null, p: 0, w: 0, d: 0, l: 0, honours: [] };
    m.stints.push(st);
  }
  return st;
}

/** Clubs that would hire this manager now. */
export function jobCandidates(d, { sacked = false, n = 3 } = {}) {
  const rep = d.manager.reputation;
  const user = getUserClub(d);
  const exclude = new Set([d.userClubId, ...(sacked ? d.manager.stints.slice(-1).map((x) => x.clubId) : [])]);
  return Object.values(d.clubs).filter((c) => !exclude.has(c.id)
    && (sacked ? c.reputation <= rep + 6 : c.reputation > user.reputation && c.reputation <= rep + 12) && canManage(d, c)) // 2.32: licence
    .sort(() => Math.random() - 0.5).slice(0, n).map((c) => c.id);
}

/** Reset everything that belongs to the club rather than the manager, then move the manager. */
export function switchClub(d, newClubId, reason) {
  const old = getUserClub(d);
  const st = currentStint(d);
  st.toSeason = d.calendar.season;
  st.leftReason = reason;
  // Loanees go back to the old club.
  (d.loans ? d.loans.out : []).forEach((pid) => {
    const p = d.players[pid];
    if (!p) return;
    delete p.loan;
    if (!old.playerIds.includes(pid)) addPlayerToClub(d, pid, old.id);
  });
  const sel = autoSelectLineup(getSquad(d, old.id), old.tactics.formation);
  old.tactics.lineup = sel.lineup;
  old.tactics.bench = sel.bench;
  d.userClubId = newClubId;
  const club = getUserClub(d);
  const rep = club.reputation;
  ['academy', 'board', 'press', 'loans', 'assistant'].forEach((key) => {
    const mod = MODULES.find((x) => x.slice && x.slice.key === key);
    if (mod) d[key] = mod.slice.defaults(d);
  });
  const lvl = (bands) => bands.findIndex((b) => rep < b) + 1 || bands.length + 1;
  d.facilities = { ...d.facilities, stadium: lvl([55, 64, 72, 80]), training: lvl([58, 68, 78, 88]), medical: lvl([58, 68, 78, 88]), projects: [], lastGate: null };
  d.academy.level = clamp(lvl([60, 72, 84]), 1, 4);
  d.modules.records = { biggestWin: null, unbeatenRun: 0, bestUnbeatenRun: 0 };
  d.market.listings = d.market.listings.filter((l) => !club.playerIds.includes(l.playerId));
  if (d.scouting) d.scouting.shortlist = d.scouting.shortlist.filter((id) => !club.playerIds.includes(id));
  club.tactics.captain = null;
  club.tactics.vice = null;
  club.tactics.roles = [];
  club.tactics.instr = { ...DEFAULT_INSTR };
  club.tactics.rolesByFormation = {};
  club.tactics.duties = [];
  club.tactics.dutiesByFormation = {};
  initFamMap(club.tactics, 70); // a new manager's ideas take time to sink in
  recomputeFam(club.tactics);
  d.manager.ultimatum = null;
  d.manager.sacked = null;
  if (d.manager.vacancies) d.manager.vacancies = d.manager.vacancies.filter((v) => v.clubId !== newClubId); // 2.32
  if (d.manager.applications) d.manager.applications = d.manager.applications.filter((a) => a.clubId !== newClubId);
  if (hasMgrTrait(d, 'serialWinner')) d.board.confidence = clamp(d.board.confidence + 10, 0, 100);
  currentStint(d);
  tidyUserLineup(d);
  syncScouts(d); // your scouts are now the new club's scouts
  pushInbox(d, { category: 'board', title: `Welcome to ${club.name}`, body: `You have been appointed manager of ${club.name} (${DIVISION_NAMES[club.division || 1]}, ${NATIONS[divNation(club.division || 1)].name}).\\n\\nBudget: ${formatMoney(club.budget)}. The board expects us to ${computeBoardExpectation(d).text}.\\n\\nNew club, new staff, new academy: check the squad, the tactics and the Facilities tab.` });
  logNews(d, { type: 'board', clubId: club.id, text: `${club.name} appoint a new manager${reason === 'sacked' ? '' : `, who leaves ${old.name}`}.` });
}

/** Sends up to n job offers from bigger clubs, if any want this manager. */
export function offerJobs(d, n) {
  const ids = jobCandidates(d, { n });
  if (!ids.length) return;
  d.manager.lastOfferDay = d.calendar.day;
  ids.forEach((id) => {
    const c = d.clubs[id];
    pushInbox(d, {
      category: 'board',
      title: `Job offer: ${c.name}`,
      body: `${c.name} (${DIVISION_NAMES[c.division || 1]}, ${NATIONS[divNation(c.division || 1)].name}, reputation ${c.reputation}) want you as their new manager. Their budget is ${formatMoney(c.budget)}.\n\nAccepting means leaving ${getUserClub(d).name} straight away. The offer expires in 10 days.`,
      action: { kind: 'jobOffer', clubId: id, status: 'pending', expiresDay: d.calendar.day + 10, season: d.calendar.season },
    });
  });
}

export function sackManager(d, why) {
  const st = currentStint(d);
  d.manager.reputation = clamp(d.manager.reputation - 8, 1, 99);
  d.manager.sackings += 1;
  d.manager.ultimatum = null;
  st.sacked = true;
  let offers = jobCandidates(d, { sacked: true, n: 3 });
  // Never leave a sacked manager with no way back: the lowest-reputation clubs will always take a chance.
  if (!offers.length) {
    const last = d.manager.stints.slice(-1).map((x) => x.clubId);
    offers = Object.values(d.clubs).filter((c) => c.id !== d.userClubId && !last.includes(c.id))
      .sort((x, y) => x.reputation - y.reputation).slice(0, 4).sort(() => Math.random() - 0.5).slice(0, 2).map((c) => c.id);
  }
  d.manager.sacked = { season: d.calendar.season, day: d.calendar.day, club: getUserClub(d).name, why, offers };
}

/* ---------- youth loans ---------- */

/** Can this player be sent on loan right now? */
export function loanEligibility(s, p) {
  if (!p || p.clubId !== s.userClubId) return { ok: false, reason: 'Not your player.' };
  if (p.loan) return { ok: false, reason: 'Already out on loan.' };
  if (p.age > CONFIG.LOAN.MAX_AGE) return { ok: false, reason: `Only players aged ${CONFIG.LOAN.MAX_AGE} or younger can go on loan.` };
  if (!isTransferWindow(s.calendar.day)) {
    const next = nextWindowStart(s.calendar.day);
    return { ok: false, reason: next ? `Loans can only be agreed in a transfer window (next opens ${gameDate(s.calendar.season, next)}).` : 'Loans can only be agreed in a transfer window (next opens in the new season).' };
  }
  if (userLoanees(s).length >= CONFIG.LOAN.MAX_OUT) return { ok: false, reason: `You already have ${CONFIG.LOAN.MAX_OUT} players out on loan.` };
  if (getUserClub(s).playerIds.length <= CONFIG.MIN_SQUAD) return { ok: false, reason: `Squad cannot drop below ${CONFIG.MIN_SQUAD}.` };
  if (p.injuryDays > 0) return { ok: false, reason: 'Clubs will not take an injured player on loan.' };
  return { ok: true, reason: '' };
}

/** Clubs willing to take the player as a starter (a bench loan gives almost no minutes). Best first. */
export function loanDestinations(s, p) {
  const out = [];
  Object.values(s.clubs).forEach((c) => {
    if (c.id === s.userClubId || loaneesAt(s, c.id).length >= CONFIG.LOAN.MAX_PER_CLUB) return;
    // Judge at full fitness so a rested player doesn't look like a starter just for today.
    const fresh = (x) => ({ ...x, fitness: 100, injuryDays: 0 });
    const squad = [...getSquad(s, c.id), ...loaneesAt(s, c.id).map((x) => (x.loan.role === 'Starter' ? { ...fresh(x), selBonus: CONFIG.LOAN.STARTER_PREF } : fresh(x))), { ...fresh(p), selBonus: CONFIG.LOAN.PREDICT_PREF }];
    const sel = autoSelectLineup(squad, c.tactics.formation);
    const role = sel.lineup.includes(p.id) ? 'Starter' : null;
    if (role) out.push({ clubId: c.id, name: c.name, short: c.short, primary: c.primary, division: c.division || 1, reputation: c.reputation, role });
  });
  return out.sort((a, b) => a.division - b.division || b.reputation - a.reputation).slice(0, 6);
}

/** Stats since the loan started (same season), for reports. */
export function loanSummary(s, p) {
  const l = p.loan;
  const sameSeason = l.season === s.calendar.season;
  return {
    club: s.clubs[l.toClubId],
    apps: p.stats.apps - (sameSeason ? l.startApps : 0),
    goals: p.stats.goals - (sameSeason ? l.startGoals : 0),
    ovrChange: p.ovr - l.startOvr,
  };
}

export function loanLine(s, p) {
  const x = loanSummary(s, p);
  return `• ${p.name} at ${x.club.name}: ${x.apps} app${x.apps === 1 ? '' : 's'}, ${x.goals} goal${x.goals === 1 ? '' : 's'}${p.ratingCount ? `, avg rating ${p.avgRating.toFixed(2)}` : ''}, OVR ${p.loan.startOvr} → ${p.ovr}${p.contractYears <= 1 ? ' — ⚠️ contract expires this summer, renew from his profile' : ''}`;
}

/** Bring a loanee back into the user's squad. */
export function returnFromLoan(d, pid, reason) {
  const p = d.players[pid];
  d.loans.out = d.loans.out.filter((id) => id !== pid);
  if (!p || !p.loan) return;
  const line = loanLine(d, p);
  const loanClub = d.clubs[p.loan.toClubId];
  delete p.loan;
  if (p.clubId === d.userClubId && !getUserClub(d).playerIds.includes(pid)) addPlayerToClub(d, pid, d.userClubId);
  pushInbox(d, {
    category: 'transfer',
    title: reason === 'recalled' ? `${p.name} recalled from ${loanClub.name}` : `${p.name} returns from loan`,
    body: `${reason === 'recalled' ? `We have recalled ${p.name} from his loan.` : `${p.name}'s loan has ended and he is back with the squad.`}\n\n${line}`,
  });
}
