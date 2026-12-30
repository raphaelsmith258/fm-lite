// FM-Lite · game/systems/aiSquads.js (split from FootballManager.jsx; see ARCHITECTURE.md)
import { pl } from '../plural.js';
import { posTrainingWeek } from './posTraining.js';
import { facilityLevel } from '../stadium.js';
import { M } from '../moneyScale.js';
import { curveFx, curveLateAge, curveVetStart } from './lifecycle.js';
import { traitFx } from './staffplus.js';
import { coachUnitEffect } from './staff.js';
import { CONFIG, DIVISION_NAMES, DIV_IDS, activeDivs, seasonWeekScale, FACILITIES, FORMATIONS, INDIVIDUAL_FOCI, NEED_REASONS, POSITIONS, POSITION_NAMES, TRAINING_SCHEDULES, isTransferWindow, posName, planSchedule } from '../config.js';
import { staffEffectFor } from './staff.js';
import { autoSelectLineup } from '../engine/match.js';
import { PERS, positionFactor } from '../engine/tactics.js';
import { calcMarketValue, calcWage, defaultContract } from '../factories.js';
import { computeTable, getSquad, getUserClub, getWageBill } from '../selectors.js';
import { marketFloor, marketWorthy, playerWouldJoin, positionCounts, pushInbox, removePlayerFromClub, round50, transferPlayer } from './scouting.js';
import { clamp, formatMoney, rand, randInt, round1k, uid, weightedPick } from '../utils.js';



/* ---------- AI squad building ---------- */

export function xiOf(d, c, cache) {
  if (!cache[c.id]) {
    const { lineup } = autoSelectLineup(getSquad(d, c.id), c.tactics.formation);
    cache[c.id] = { lineup, set: new Set(lineup.filter(Boolean)) };
  }
  return cache[c.id];
}

/** Weakest starting position + positions with fewer than 2 players. Sorted by priority. */
export function auditSquad(d, c, cache) {
  const slots = FORMATIONS[c.tactics.formation];
  const { lineup } = xiOf(d, c, cache);
  const starters = lineup.filter(Boolean).map((id) => d.players[id]);
  const teamAvg = starters.length ? starters.reduce((t, p) => t + p.ovr, 0) / starters.length : 60;
  const counts = positionCounts(d, c);
  const needs = [];
  POSITIONS.forEach((pos) => {
    if (counts[pos] >= 2) return;
    const own = getSquad(d, c.id).filter((p) => p.position === pos).map((p) => p.ovr);
    needs.push({ role: pos, type: 'depth', label: pos, currentOvr: own.length ? Math.min(...own) : 0, teamAvg, priority: pos === 'GK' ? 120 : 100 });
  });
  let weakest = null;
  lineup.forEach((pid, i) => {
    const p = pid ? d.players[pid] : null;
    const eff = p ? Math.round(p.ovr * positionFactor(p.position, slots[i].role)) : 0;
    if (!weakest || eff < weakest.currentOvr) weakest = { role: slots[i].role, type: 'upgrade', label: slots[i].label, currentOvr: eff, teamAvg };
  });
  if (weakest && teamAvg - weakest.currentOvr >= CONFIG.AI_UPGRADE_GAP) needs.push({ ...weakest, priority: 50 + (teamAvg - weakest.currentOvr) });
  return needs.sort((a, b) => b.priority - a.priority);
}

export const recentlyTransferred = (d, p) => p.lastTransfer && p.lastTransfer.season === d.calendar.season && d.calendar.day - p.lastTransfer.day < CONFIG.RESALE_LOCK_DAYS;

/** What an AI club wants for one of its players, or null if it will not sell at all. */
export function sellerQuote(d, seller, p, cache) {
  if (recentlyTransferred(d, p)) return null;
  const squad = getSquad(d, seller.id);
  if (squad.length <= CONFIG.AI_MIN_SQUAD) return null;
  if (squad.filter((q) => q.position === p.position).length <= 2) return null;
  const best = squad.reduce((a, b) => (b.ovr > a.ovr ? b : a));
  if (best.id === p.id) return round1k(p.value * 1.35); // star player: only above market value
  return round1k(p.value * (xiOf(d, seller, cache).set.has(p.id) ? 1.2 : 0.95));
}

/** Older declining players and players blocked by better starters. */
export function aiSurplus(d, c, cache) {
  const squad = getSquad(d, c.id);
  if (squad.length <= CONFIG.AI_MIN_SQUAD + 1) return [];
  const slots = FORMATIONS[c.tactics.formation];
  const { lineup, set } = xiOf(d, c, cache);
  const counts = positionCounts(d, c);
  const starterMin = {};
  lineup.forEach((pid, i) => {
    const pl = pid ? d.players[pid] : null;
    if (!pl) return;
    const role = slots[i].role;
    starterMin[role] = Math.min(starterMin[role] ?? 99, pl.ovr);
  });
  // 3.0.2: academy prospects (21 or under, 8+ potential to grow) aren't cut or listed just for being behind the starters.
  const prospect = (p) => p.age <= 21 && (p.potential || 0) - p.ovr >= 8;
  return squad.filter((p) => !set.has(p.id) && !prospect(p) && counts[p.position] > 2 && !recentlyTransferred(d, p) && (
    (p.age >= vetStartAge(p) && (p.developmentProgress < 0 || p.age >= vetStartAge(p) + 2))
    || (starterMin[p.position] !== undefined && p.ovr <= starterMin[p.position] - 6 && counts[p.position] > CONFIG.SQUAD_TEMPLATE[p.position])
  )).sort((a, b) => a.ovr - b.ovr);
}

export function updateAiFinance(d, c, rank, n) {
  const standingF = rank < n / 3 ? 1.15 : rank >= (n * 2) / 3 ? 0.85 : 1;
  const share = clamp(0.25 + c.reputation / 400, 0.3, 0.5);
  c.ai.transferBudget = round1k(Math.max(0, c.budget) * share * standingF);
  c.ai.wageCap = round50(getWageBill(d, c.id) + M(c.reputation * 90 * standingF));
}

export const needQualifies = (p, need) => (need.type === 'upgrade'
  ? p.ovr >= need.currentOvr + 2 || (p.age < 21 && p.potential >= need.currentOvr + 4)
  : p.ovr >= need.currentOvr - 2 && p.ovr >= need.teamAvg - 10);

export function needReason(p, need) {
  if (need.type === 'depth') return `to add depth at ${POSITION_NAMES[need.role].toLowerCase()}`;
  if (p.age < 21 && p.ovr < need.currentOvr + 2) return 'as a long-term investment';
  return `to ${NEED_REASONS[need.role]}`;
}

export function logNews(d, item) {
  d.news.items.unshift({ id: item.id || uid('news'), season: d.calendar.season, day: d.calendar.day, ...item }); // 2.32: a given id leaves uid() alone
  if (d.news.items.length > CONFIG.NEWS_LIMIT) d.news.items.length = CONFIG.NEWS_LIMIT;
}

export function executeAiSigning(d, c, p, fee, need, cache) {
  const from = p.clubId ? d.clubs[p.clubId] : null;
  transferPlayer(d, p.id, c.id, fee);
  p.contractYears = randInt(2, 4);
  p.squadRole = 'Auto';
  p.contract = defaultContract();
  c.ai.transferBudget = Math.max(0, c.ai.transferBudget - fee);
  c.ai.signingsThisSeason += 1;
  delete cache[c.id];
  if (from) delete cache[from.id];
  if (cache.top11) { delete cache.top11[c.id]; if (from) delete cache.top11[from.id]; }
  if (cache.str) { delete cache.str[c.id]; if (from) delete cache.str[from.id]; }
  delete cache.marketFloor;
  const feeText = from ? `for ${formatMoney(fee)}` : fee > 0 ? `on a free (${formatMoney(fee)} signing fee)` : 'on a free';
  const text = `${c.name} sign ${p.ovr} OVR ${posName(p)} ${p.name}${from ? ` from ${from.name}` : ''} ${needReason(p, need)}`;
  logNews(d, { type: 'signing', clubId: c.id, text: `${text} (${feeText}).`, ovr: p.ovr, fee, playerId: p.id });
  return true;
}

export function tryAiSigning(d, c, cache, { freeAgentsOnly = false } = {}) {
  if (!c.ai.needs.length || c.playerIds.length >= CONFIG.AI_MAX_SQUAD || c.ai.signingsThisSeason >= CONFIG.AI_MAX_SIGNINGS_PER_SEASON) return false;
  const maxFee = Math.min(Math.max(0, c.budget), c.ai.transferBudget * (c.ai.needs.length > 1 ? 0.5 : 0.8));
  const wageRoom = c.ai.wageCap - getWageBill(d, c.id);
  const listedPrice = new Map(d.market.listings.map((l) => [l.playerId, l.askingPrice]));
  const needs = freeAgentsOnly ? c.ai.needs.filter((n) => n.type === 'depth') : c.ai.needs.slice(0, 2);
  for (const need of needs) {
    const cands = [];
    if (!cache.byPos) { // 3.0.5: players by position, once per pass (positions don't change within it)
      cache.byPos = {};
      Object.values(d.players).forEach((q) => { (cache.byPos[q.position] = cache.byPos[q.position] || []).push(q); });
    }
    (cache.byPos[need.role] || []).forEach((p) => {
      if (p.position !== need.role || p.clubId === c.id || p.clubId === d.userClubId || p.injuryDays > 10 || p.loanIn) return;
      if (freeAgentsOnly && p.clubId) return;
      const listed = listedPrice.get(p.id);
      if (!p.clubId && listed === undefined) return;
      if (!needQualifies(p, need)) return;
      if (p.clubId && !playerWouldJoin(d, p, c, cache).ok) return;
      let fee = listed;
      if (fee === undefined) {
        fee = sellerQuote(d, d.clubs[p.clubId], p, cache);
        if (fee === null) return;
      }
      if (fee > maxFee || calcWage(p) * 1.1 > wageRoom) return;
      // Clubs watch form too: a player rated well over 6+ league games is worth a little more to them.
      const form = p.ratingCount >= 6 ? clamp((p.avgRating - 6.7) * CONFIG.AI_FORM_WEIGHT, -3, 3) : 0;
      const score = (p.ovr - need.currentOvr) + (p.age < 21 ? (p.potential - need.currentOvr) * 0.3 : 0) - (fee / M(1e6)) * 1.5 - (p.age >= 31 ? 2 + Math.max(0, p.age - 32) * 1.5 : 0) + form; // 3.0.1: older targets fall away faster
      cands.push({ p, fee, score });
    });
    if (cands.length) {
      const best = cands.sort((a, b) => b.score - a.score)[0];
      return executeAiSigning(d, c, best.p, best.fee, need, cache);
    }
  }
  return false;
}

/** marketFloor looks at every club's XI; within one weekly AI pass it only changes when a squad changes. */
const floorOf = (d, cache) => (cache.marketFloor === undefined ? (cache.marketFloor = marketFloor(d, cache.str || (cache.str = {}))) : cache.marketFloor);

export function listAiSurplus(d, c, cache) {
  const listed = new Set(d.market.listings.map((l) => l.playerId));
  const surplus = aiSurplus(d, c, cache);
  if (c.playerIds.length > CONFIG.AI_MAX_SQUAD && surplus.length) {
    const cut = surplus.shift();
    removePlayerFromClub(d, cut.id);
    cut.contract = defaultContract();
    d.market.listings = d.market.listings.filter((l) => l.playerId !== cut.id);
    // Released players only reach the market if they're good enough to interest anyone; the rest retire quietly.
    delete cache.marketFloor; // this squad just changed, so the weakest XI may have too
    if (cache.str) delete cache.str[c.id];
    if (marketWorthy(cut, floorOf(d, cache))) d.market.listings.push({ playerId: cut.id, askingPrice: Math.max(M(5000), round1k(cut.value * 0.3)), listedDay: d.calendar.day });
    logNews(d, { type: 'release', clubId: c.id, text: `${c.name} release ${cut.name} (${cut.age}, ${cut.ovr} OVR) to trim the squad.` });
    delete cache[c.id];
  }
  const alreadyListed = c.playerIds.filter((id) => listed.has(id)).length;
  const floor = floorOf(d, cache);
  surplus.filter((p) => !listed.has(p.id) && marketWorthy(p, floor)).slice(0, Math.max(0, 2 - alreadyListed)).forEach((p) => {
    d.market.listings.push({ playerId: p.id, askingPrice: round1k(p.value * 0.95), listedDay: d.calendar.day });
    logNews(d, { type: 'listing', clubId: c.id, text: `${c.name} transfer-list ${p.name} (${p.age}, ${p.ovr} OVR ${posName(p).toLowerCase()}).` });
  });
}

export function maybeBidForUserPlayer(d, aiClubs) {
  const squad = getSquad(d, d.userClubId);
  // Transfer-listed players draw extra interest; "untouchable" players are never bid for.
  const anyListed = squad.some((p) => p.transferStatus === 'listed');
  if (Math.random() > CONFIG.AI_USER_BID_CHANCE * (anyListed ? 2 : 1)) return;
  if (squad.length <= CONFIG.MIN_SQUAD) return;
  const pending = d.inbox.filter((m) => m.action && m.action.kind === 'transferOffer' && m.action.status === 'pending');
  if (pending.length >= 2) return;
  const pendingIds = new Set(pending.map((m) => m.action.playerId));
  const options = [];
  aiClubs.forEach((c) => {
    if (c.playerIds.length >= CONFIG.AI_MAX_SQUAD) return;
    c.ai.needs.forEach((need) => {
      squad.forEach((p) => {
        if (p.loanIn || p.position !== need.role || pendingIds.has(p.id) || recentlyTransferred(d, p) || !needQualifies(p, need) || p.transferStatus === 'untouchable') return;
        const tr = p.contract.status === 'transferRequest' || p.transferStatus === 'listed';
        const fee = round1k(p.value * (tr ? rand(0.85, 1.0) : rand(1.0, 1.2)));
        if (fee > c.ai.transferBudget || fee > c.budget || calcWage(p) * 1.1 > c.ai.wageCap - getWageBill(d, c.id)) return;
        options.push({ c, p, fee, need, weight: (tr ? 3 : 1) * Math.max(0.5, p.ovr - need.currentOvr + 2) });
      });
    });
  });
  if (!options.length) return;
  const o = weightedPick(options, (x) => x.weight);
  const maxFee = round1k(Math.max(o.fee, Math.min(o.c.ai.transferBudget, o.fee * rand(1.08, 1.3))));
  const why = o.need.type === 'depth' ? `they are short of cover at ${POSITION_NAMES[o.need.role].toLowerCase()}` : `their ${o.need.label} is only rated ${o.need.currentOvr}`;
  pushInbox(d, {
    category: 'transfer',
    title: `Bid for ${o.p.name}`,
    body: `${o.c.name} have bid ${formatMoney(o.fee)} for ${o.p.name} (${o.p.position}, ${o.p.ovr} OVR, valued at ${formatMoney(o.p.value)}) because ${why}.${o.p.contract.status === 'transferRequest' ? ' They know he has asked to leave.' : ''}\n\nAccept, reject, or negotiate for a better fee. The offer expires in ${CONFIG.OFFER_EXPIRY_DAYS} days.`,
    action: { kind: 'transferOffer', playerId: o.p.id, clubId: o.c.id, fee: o.fee, maxFee, countered: false, expiresDay: d.calendar.day + CONFIG.OFFER_EXPIRY_DAYS, status: 'pending' },
  });
}

export function runAiTransferWeek(d) {
  const cache = {};
  const tables = Object.fromEntries(activeDivs(d).map((div) => [div, computeTable(d, div)]));
  const rank = {};
  Object.values(tables).forEach((t) => t.forEach((r, i) => { rank[r.clubId] = i; }));
  const aiClubs = Object.values(d.clubs).filter((c) => c.id !== d.userClubId);
  aiClubs.forEach((c) => {
    const size = tables[c.division || 1].length || 10;
    updateAiFinance(d, c, rank[c.id] ?? Math.floor(size / 2), size);
    c.ai.needs = auditSquad(d, c, cache);
    listAiSurplus(d, c, cache);
  });
  // Window open: full trading (one signing per club per week). Window closed: only emergency
  // free-agent signings to cover positions with fewer than two players.
  const windowOpen = isTransferWindow(d.calendar.day);
  // 3.0.1: the weekly cap grows with the world (4 a week was meant for 40 clubs; with ~600 the market barely moved).
  const maxMoves = windowOpen ? Math.max(CONFIG.AI_MAX_MOVES_PER_WEEK, Math.round(aiClubs.length / 10)) : Math.max(1, Math.round(aiClubs.length / 40));
  let moves = 0;
  aiClubs.slice().sort(() => Math.random() - 0.5).forEach((c) => {
    if (moves >= maxMoves) return;
    if (tryAiSigning(d, c, cache, { freeAgentsOnly: !windowOpen })) {
      moves += 1;
      c.ai.needs = auditSquad(d, c, cache);
    }
  });
  sendTransferRoundup(d);
  if (windowOpen) maybeBidForUserPlayer(d, aiClubs);
}

/**
 * 3.0.4: one inbox message a week for the notable AI deals, instead of one message per deal.
 * Deals in our league come first, then the biggest elsewhere; the full list is in League → Transfer News.
 */
const ROUNDUP_LINES = 6;
export function sendTransferRoundup(d) {
  const week = d.news.items.filter((n) => n.type === 'signing' && n.season === d.calendar.season && d.calendar.day - n.day < 7);
  if (!week.length) return;
  const ourDiv = (getUserClub(d) || {}).division || 1;
  const ours = (n) => d.clubs[n.clubId] && (d.clubs[n.clubId].division || 1) === ourDiv;
  const notable = week.filter((n) => (ours(n) && n.ovr >= 68) || n.ovr >= 78 || n.fee >= M(1500000));
  if (!notable.length) return;
  notable.sort((a, b) => (ours(b) - ours(a)) || (b.fee - a.fee) || (b.ovr - a.ovr));
  const shown = notable.slice(0, ROUNDUP_LINES);
  const nOurs = notable.filter(ours).length;
  const more = week.length - shown.length;
  pushInbox(d, {
    category: 'news',
    title: `Transfer round-up: ${week.length} ${pl(week.length, 'deals')} this week`,
    body: `${nOurs ? `${nOurs} ${pl(nOurs, 'deals')} in ${DIVISION_NAMES[ourDiv]}.` : 'Nothing major in our league.'}\n\n${shown.map((n) => `• ${n.text}`).join('\n')}${more > 0 ? `\n\n+${more} more in League → Transfer News.` : ''}`,
  });
}

export const average = (arr) => (arr.length ? arr.reduce((a, b) => a + b, 0) / arr.length : 0);
/** Age at which a player starts to decline: later for goalkeepers. */
export const vetStartAge = (p) => curveVetStart(p); // 2.30: shifted a year by the player's development curve
/** Rough OVR lost per season at the player's current age (0 before decline starts). */
export const seasonalDecline = (p) => (p.age < vetStartAge(p) ? 0 : Math.round((CONFIG.DEV.VET_BASE + (p.age - vetStartAge(p)) * CONFIG.DEV.VET_PER_YEAR) * 17 / 100));

/**
 * Weekly development progress (in %) for one player. Positive = growth toward potential,
 * negative = age-related decline. Pure, so the Training tab can preview the trend.
 */
export function weeklyDevelopmentGain(p, schedule, isUser, facilityMult = 1) {
  const DEV = CONFIG.DEV;
  // 2.21: `schedule` may be the user's plan object (planSchedule) or a preset name.
  const sched = !isUser ? TRAINING_SCHEDULES.Balanced : typeof schedule === 'object' ? schedule : TRAINING_SCHEDULES[schedule] || TRAINING_SCHEDULES.Balanced;
  const focus = isUser ? p.trainingFocus : 'None';
  const form = p.form && p.form.length ? average(p.form.slice(-3)) : 6.5;
  const seasonRating = p.ratingCount ? p.avgRating : form;

  if (p.age >= vetStartAge(p)) {
    let decline = DEV.VET_BASE + (p.age - vetStartAge(p)) * DEV.VET_PER_YEAR;
    decline *= 1 - (facilityMult - 1) * 0.5; // better facilities soften decline a little
    if (seasonRating >= 7.5) decline *= DEV.VET_FORM_75;
    else if (seasonRating >= 7.0) decline *= DEV.VET_FORM_70;
    if (focus === 'Physical Conditioning') decline *= 0.5;
    if (sched === TRAINING_SCHEDULES['Fitness & Recovery']) decline *= 0.8;
    else if (sched.declineMult && sched.declineMult !== 1 && sched.name !== 'Fitness & Recovery') decline *= sched.declineMult;
    return -decline;
  }
  const gap = p.potential - p.ovr;
  if (gap <= 0) return 0;

  let gain;
  if (p.age <= 23) {
    gain = Math.min(DEV.YOUNG_CAP, DEV.YOUNG_BASE + gap * DEV.YOUNG_GAP_F);
    gain *= form >= 7.5 ? 1.5 : form >= 7.0 ? 1.3 : form < 6.0 ? 0.8 : 1;
    gain *= curveFx(p).youngMult; // 2.30
  } else {
    gain = seasonRating >= 7.5 ? DEV.PEAK_EXCEL : DEV.PEAK_BASE; // peak years: maintain, grow only when excelling
    if (p.age <= curveLateAge(p)) gain = Math.max(gain, DEV.LATE_BASE * curveFx(p).lateBase); // late developers still edge towards potential
  }
  const minutesF = p.weekMinutes >= 60 ? 1.2 : p.weekMinutes > 0 ? 1 : 0.7;
  gain *= focus === 'Match Sharpness' ? Math.max(1, minutesF) : minutesF;
  gain *= sched.growth[p.position];
  if (focus === 'Youth Development' && p.age <= INDIVIDUAL_FOCI['Youth Development'].maxAge) gain *= 1.4;
  if (p.loan && p.weekMinutes > 0) gain *= CONFIG.LOAN.DEV_MULT; // regular senior football on loan
  if (focus === 'Physical Conditioning') gain *= 0.9;
  if (p.injuryDays > 0) gain *= 0.3;
  if (gain > 0 && p.pers) gain *= 0.875 + 0.0125 * p.pers[PERS.prof]; // professionalism: 1 → ×0.89, 10 → ×1.0, 20 → ×1.13
  return gain * facilityMult;
}

export const userFacility = (s, key) => facilityLevel(s, key, (s.facilities && s.facilities[key]) || 1);

export function runWeeklyTraining(d) {
  const userPlan = planSchedule(d.training); // 2.21
  const schedule = userPlan.name === 'Custom' ? 'Custom' : d.training.trainingSchedule;
  const report = { season: d.calendar.season, day: d.calendar.day, schedule, improved: [], declined: [], injured: [] };
  const weekScale = seasonWeekScale(); // 2.6: 1 on the classic calendar
  // Each club's staff effects, worked out once per week.
  const fx = {};
  const staffFx = (clubId) => fx[clubId] || (fx[clubId] = {
    coach: staffEffectFor(d, clubId, 'coach'), gk: staffEffectFor(d, clubId, 'gk'),
    fitnessInjury: staffEffectFor(d, clubId, 'fitnessInjury'), physio: staffEffectFor(d, clubId, 'physio'),
  });
  Object.values(d.players).forEach((p) => {
    if (!p.clubId) return;
    const isUser = p.clubId === d.userClubId;
    const sf = staffFx(p.clubId);
    const sched = isUser ? userPlan : TRAINING_SCHEDULES.Balanced;
    const medical = isUser ? userFacility(d, 'medical') : FACILITIES.medical.levels[1];
    const injuryRisk = weekScale * sched.injury * (isUser && p.trainingFocus === 'Physical Conditioning' ? 0.5 : 1) * (1 - medical.injuryCut) * (1 - sf.fitnessInjury);
    if (p.injuryDays <= 0 && Math.random() < injuryRisk) {
      p.injuryDays = Math.max(1, Math.round(randInt(3, 12) * (1 - medical.injuryCut - sf.physio)));
      if (isUser) report.injured.push(`${p.name} (${p.injuryDays} ${pl(p.injuryDays, 'days')})`);
    }
    const unitCoach = isUser && p.position !== 'GK' ? coachUnitEffect(d, p.clubId, p.position) : null; // 2.21: coaches assigned to units
    const facilityMult = (isUser ? userFacility(d, 'training').devMult : 1) * (p.position === 'GK' ? sf.gk : unitCoach || sf.coach);
    const g0 = weeklyDevelopmentGain(p, isUser ? (userPlan.name === 'Custom' || userPlan.intensity !== 'Normal' ? userPlan : schedule) : schedule, isUser, facilityMult);
    const traitM = isUser ? (g0 > 0 ? traitFx.youngGrowth(d, p) : traitFx.veteranDecline(d, p)) : 1; // 2.29: staff personalities (your club only)
    const learning = isUser && p.posTrain && g0 > 0 ? 0.85 : 1; // 2.45: learning a new position costs a little growth
    p.developmentProgress += g0 * traitM * learning * rand(0.85, 1.15) * weekScale;
    while (p.developmentProgress >= 100) {
      if (p.ovr >= p.potential) { p.developmentProgress = 0; break; }
      p.ovr += 1;
      p.developmentProgress -= 100;
      if (isUser) report.improved.push({ name: p.name, ovr: p.ovr });
    }
    while (p.developmentProgress <= -100) {
      p.ovr = Math.max(30, p.ovr - 1);
      p.developmentProgress += 100;
      if (isUser) report.declined.push({ name: p.name, ovr: p.ovr });
    }
    if (p.ovr >= p.potential && p.developmentProgress > 0) p.developmentProgress = 0;
    p.potential = Math.max(p.potential, p.ovr);
    p.value = calcMarketValue(p);
    if (isUser && p.trainingFocus === 'Match Sharpness') p.morale = clamp(p.morale + 3, 0, 100);
    if (isUser && userPlan.morale && p.morale > 45) p.morale = Math.max(45, p.morale + userPlan.morale); // 2.21: hard weeks grate (to a point)
    p.weekMinutes = 0;
  });
  d.training.lastReport = report;

  const improvedLines = report.improved.map((x) => `• ${x.name} → ${x.ovr} OVR`);
  const declinedLines = report.declined.map((x) => `• ${x.name} → ${x.ovr} OVR`);
  if (report.improved.length || report.declined.length) {
    let title;
    if (report.improved.length === 1) title = `Training Report: ${report.improved[0].name} has improved to ${report.improved[0].ovr} OVR!`;
    else if (report.improved.length > 1) title = `Training Report: ${report.improved.length} players have improved!`;
    else title = `Training Report: ${report.declined.length} veteran${report.declined.length === 1 ? ' is' : 's are'} slowing down`;
    const body = [`This week's schedule: ${schedule}.`];
    if (improvedLines.length) body.push('', 'Improved:', ...improvedLines);
    if (declinedLines.length) body.push('', 'Declined with age:', ...declinedLines);
    pushInbox(d, { category: 'training', title, body: body.join('\n') });
  }
  if (report.injured.length) {
    pushInbox(d, { category: 'medical', title: 'Training-ground injury', body: `Picked up in training this week: ${report.injured.join(', ')}.` });
  }
  posTrainingWeek(d); // 2.45
}
