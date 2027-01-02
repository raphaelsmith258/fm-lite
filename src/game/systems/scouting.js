// FM-Lite · game/systems/scouting.js (split from FootballManager.jsx; see ARCHITECTURE.md)
import { pl } from '../plural.js';
import { showAttr } from '../attrScale.js';
import { M } from '../moneyScale.js';
import { transferReaction } from './fans.js';
import { book } from './money.js';
import { CONFIG, FORMATIONS, NATIONS, POSITIONS, POSITION_NAMES, ROLE_WAGE_FACTOR, SCOUT_FOCI, divNation, isTransferWindow, nameFor } from '../config.js';
import { staffEffectFor } from './staff.js';
import { AI, ATTRS, ROLE_WEIGHTS } from '../engine/match.js';
import { DPOS, ROLES, dposFamiliarity, persVal, roleSlotValue, rolesForDpos, slotDpos, slotRatingFor, slotRole } from '../engine/tactics.js';
import { calcMarketValue, calcWage, clubBaseRating, generatePlayer, generateProspect, nextShirtNumber, prospectRange, squadStrength } from '../factories.js';
import { askingPriceFor, getSquad, getUserClub, teamLevel } from '../selectors.js';
import { aiSurplus } from './aiSquads.js';
import { changeGrudge, isDeadlineDay, unlockAchievement } from './fun.js';
import { clamp, formatMoney, hashUnit, pick, rand, randInt, round1k, surname, uid } from '../utils.js';
import { KNOW, addKnowledge, knowledgeOf, playerRegion } from './knowledge.js';



/* =============================================================================
   6. GAME MODULES — plug-in systems
   -----------------------------------------------------------------------------
   Every module is { id, init?, onDay?, onMatch?, onSeasonEnd? }.
   - init(state) returns the module's slice, stored at state.modules[id]
     (added automatically to old saves on load, so new modules never break saves).
   - hooks receive the mutable draft + a context object.
   New features (youth academy, press, stadium, scouting…) = append a module.
   ========================================================================== */

/** ref (optional): ids the inbox card can link to — { playerId, clubId, fixtureId, homeId, awayId, score, days }. */
export function pushInbox(d, { title, body, category = 'general', action = null, ref = null, id = null }) {
  // 2.26: a given id leaves uid()'s counter (and so every later id) untouched
  d.inbox.unshift({ id: id || uid('msg'), season: d.calendar.season, day: d.calendar.day, title, body, category, action, read: false, ...(ref ? { ref } : {}) });
  trimInbox(d);
}

/** 2.26: over the limit, drop the oldest messages that need nothing from you; never a bid, offer or decision still waiting. */
export function trimInbox(d) {
  if (d.inbox.length <= CONFIG.INBOX_LIMIT) return;
  const live = (m) => m.action && ['pending', 'awaiting', 'agreed', 'countered', 'negotiating', 'open'].includes(m.action.status);
  let over = d.inbox.length - CONFIG.INBOX_LIMIT;
  for (let i = d.inbox.length - 1; i >= 0 && over > 0; i -= 1) if (!live(d.inbox[i])) { d.inbox.splice(i, 1); over -= 1; }
  if (d.inbox.length > CONFIG.INBOX_LIMIT * 1.5) d.inbox.length = Math.round(CONFIG.INBOX_LIMIT * 1.5); // a hard ceiling
}

export function removePlayerFromClub(d, pid) {
  const p = d.players[pid];
  if (!p || !p.clubId) return;
  const c = d.clubs[p.clubId];
  if (c) {
    c.playerIds = c.playerIds.filter((id) => id !== pid);
    c.tactics.lineup = c.tactics.lineup.map((id) => (id === pid ? null : id));
    c.tactics.bench = c.tactics.bench.filter((id) => id !== pid);
  }
  p.clubId = null;
}

export function addPlayerToClub(d, pid, clubId) {
  const p = d.players[pid];
  const c = d.clubs[clubId];
  const taken = new Set(c.playerIds.map((id) => d.players[id]?.number));
  // 3.0.1: two team-mates never share a full name. Only a newcomer with no career to speak of (a generated youngster,
  // trialist or squad filler) gets a new surname from his own country; established players keep theirs.
  const names = new Set(c.playerIds.map((id) => d.players[id]?.name));
  if (names.has(p.name) && !(p.career && p.career.length) && !(p.honours && p.honours.length)) {
    for (let k = 0; k < 8 && names.has(p.name); k += 1) p.name = `${p.name.split(' ')[0]} ${nameFor(p.nation || 'RSA').split(' ').slice(1).join(' ')}`;
  }
  p.clubId = clubId;
  p.number = nextShirtNumber(taken, p.position);
  c.playerIds.push(pid);
  d.market.listings = d.market.listings.filter((l) => l.playerId !== pid);
  if (clubId === d.userClubId && d.scouting) d.scouting.shortlist = d.scouting.shortlist.filter((id) => id !== pid);
}

export function transferPlayer(d, pid, toClubId, fee, opts = {}) {
  const p = d.players[pid];
  const fromName = p.clubId && d.clubs[p.clubId] ? d.clubs[p.clubId].name : 'Free agent';
  // 2.28: supporters react to your deals (an id of its own keeps uid()'s counter, and so results, unchanged).
  const fanMsg = transferReaction(d, p, toClubId, fee);
  if (fanMsg) pushInbox(d, { id: `msg_fans_${d.calendar.season}_${d.calendar.day}_${p.id}`, category: 'news', title: fanMsg.title, body: fanMsg.body });
  // Sell-on clause: a previous club takes its cut of the fee.
  if (p.sellOn && fee > 0 && p.clubId && p.sellOn.clubId !== toClubId && d.clubs[p.sellOn.clubId]) {
    const cut = round1k(fee * p.sellOn.pct / 100);
    d.clubs[p.clubId].budget -= cut;
    d.clubs[p.sellOn.clubId].budget += cut;
    if (p.sellOn.clubId === d.userClubId) book(d, 'transfersIn', cut);
    if (p.clubId === d.userClubId) book(d, 'transfersOut', -cut);
    if (p.sellOn.clubId === d.userClubId) pushInbox(d, { category: 'finance', title: `Sell-on payment: ${formatMoney(cut)}`, body: `${p.name} has moved to ${d.clubs[toClubId].name} for ${formatMoney(fee)}. Our ${p.sellOn.pct}% sell-on clause earns us ${formatMoney(cut)}.` });
    if (p.clubId === d.userClubId) pushInbox(d, { category: 'finance', title: `Sell-on paid to ${d.clubs[p.sellOn.clubId].name}`, body: `${d.clubs[p.sellOn.clubId].name} receive ${formatMoney(cut)} (${p.sellOn.pct}%) from the ${p.name} sale under their sell-on clause.` });
  }
  delete p.sellOn;
  // Achievements and grudges from your own deals.
  if (d.achievements && (toClubId === d.userClubId || p.clubId === d.userClubId)) {
    if (isDeadlineDay(d) && isTransferWindow(d.calendar.day)) unlockAchievement(d, 'deadlineDeal');
    if (toClubId === d.userClubId) {
      if (fee <= M(100000) && p.ovr >= teamLevel(d)) unlockAchievement(d, 'bargain');
      if (p.age <= 19 && p.potential >= 80) unlockAchievement(d, 'wonderkid');
      if (p.clubId && d.clubs[p.clubId] && d.clubs[p.clubId].manager) changeGrudge(d, p.clubId, p.ovr >= squadStrength(d, d.clubs[p.clubId]) ? 12 : 4);
    } else if (fee >= M(5000000)) unlockAchievement(d, 'bigSale');
  }
  // Unpaid add-ons lapse when the player moves on.
  delete p.addOns;
  delete p.transferStatus;
  p.clubApps = 0;
  const recs = d.modules && d.modules.records;
  if (recs && fee > 0) {
    if (toClubId === d.userClubId && (!recs.recordSigning || fee > recs.recordSigning.fee)) recs.recordSigning = { name: p.name, pid, fee, from: fromName, season: d.calendar.season };
    if (p.clubId === d.userClubId && (!recs.recordSale || fee > recs.recordSale.fee)) recs.recordSale = { name: p.name, pid, fee, to: d.clubs[toClubId].name, season: d.calendar.season };
  }
  if (Array.isArray(p.transfers)) {
    p.transfers.push({ season: d.calendar.season, day: d.calendar.day, from: fromName, to: d.clubs[toClubId].name, fee, ...(opts.swap ? { swap: true } : {}) });
  }
  if (p.clubId === d.userClubId || toClubId === d.userClubId) { // 2.34: the season review's transfer list
    const into = toClubId === d.userClubId;
    d.seasonMoves = [...(d.seasonMoves || []).filter((m) => m.season >= d.calendar.season - 1), { season: d.calendar.season, pid, name: p.name, in: into, fee, other: into ? (p.clubId && d.clubs[p.clubId] ? d.clubs[p.clubId].name : 'Free agent') : d.clubs[toClubId].name }];
  }
  const prevClubId = p.clubId; // 3.1: remembered, so the press can ask about facing an old club
  if (p.clubId) d.clubs[p.clubId].budget += fee;
  d.clubs[toClubId].budget -= fee;
  if (p.clubId === d.userClubId) book(d, 'transfersIn', fee);
  if (toClubId === d.userClubId) book(d, 'transfersOut', -fee);
  removePlayerFromClub(d, pid);
  addPlayerToClub(d, pid, toClubId);
  p.lastTransfer = { season: d.calendar.season, day: d.calendar.day, from: prevClubId || null };
  p.contractYears = Math.max(p.contractYears, 3);
  p.wage = Math.round(calcWage(p) * 1.1 / M(50)) * M(50);
  p.morale = clamp(p.morale + 8, 0, 100);
  p.value = calcMarketValue(p);
}

export const positionCounts = (d, c) => {
  const counts = { GK: 0, DEF: 0, MID: 0, FWD: 0 };
  c.playerIds.forEach((id) => { const p = d.players[id]; if (p) counts[p.position] += 1; });
  return counts;
};

/** AI clubs bring through their own youngsters each season, so the world doesn't run out of young talent. */
export function runAiYouthIntake(d) {
  if (!CONFIG.AI_YOUTH_PER_SEASON) return;
  Object.values(d.clubs).forEach((c) => {
    if (c.id === d.userClubId) return;
    const n = Math.min(CONFIG.AI_YOUTH_PER_SEASON, Math.max(0, CONFIG.AI_MAX_SQUAD + 1 - c.playerIds.length));
    for (let i = 0; i < n; i += 1) {
      const pos = pick(['GK', 'DEF', 'DEF', 'DEF', 'MID', 'MID', 'MID', 'FWD', 'FWD']);
      const p = generatePlayer({ position: pos, base: clubBaseRating(c.reputation) - 4, clubId: null, ageRange: [16, 18], nation: divNation(c.division || 1) });
      const [lo, hi] = CONFIG.AI_YOUTH_HEADROOM;
      p.potential = clamp(p.ovr + randInt(lo, hi) + Math.round((c.reputation - 50) / 10 + staffEffectFor(d, c.id, 'youth')), p.ovr, 96);
      p.value = calcMarketValue(p);
      p.wage = calcWage(p);
      d.players[p.id] = p;
      addPlayerToClub(d, p.id, c.id);
    }
  });
}

export function topUpAISquads(d) {
  Object.values(d.clubs).forEach((c) => {
    if (c.id === d.userClubId) return;
    // 3.0.1: every AI club keeps at least two keepers (retirements and free transfers could leave none).
    let gkGuard = 0;
    while (positionCounts(d, c).GK < 2 && gkGuard < 2) {
      gkGuard += 1;
      const level = clubBaseRating(c.reputation);
      const free = d.market.listings.map((l) => d.players[l.playerId])
        .filter((x) => x && !x.clubId && x.position === 'GK' && x.age <= 35 && x.ovr >= level - 12 && x.ovr <= level + CONFIG.FREE_AGENT_TOPUP_MAX)
        .sort((a, b) => b.ovr - a.ovr)[0];
      if (free) {
        d.market.listings = d.market.listings.filter((l) => l.playerId !== free.id);
        addPlayerToClub(d, free.id, c.id);
        free.contractYears = randInt(1, 3); free.wage = calcWage(free); free.squadRole = 'Auto';
        (free.transfers = free.transfers || []).push({ season: d.calendar.season, day: d.calendar.day, from: 'Free agent', to: c.name, fee: 0 });
      } else {
        const p = generatePlayer({ position: 'GK', base: clubBaseRating(c.reputation) - 3, clubId: null, ageRange: [18, 26] });
        d.players[p.id] = p;
        addPlayerToClub(d, p.id, c.id);
      }
    }
    if (c.playerIds.length >= CONFIG.AI_MIN_SQUAD + CONFIG.AI_TOPUP_TRIGGER) return;
    let guard = 0;
    while (c.playerIds.length < CONFIG.AI_MIN_SQUAD + 2 && guard < 12) {
      guard += 1;
      const counts = positionCounts(d, c);
      const pos = POSITIONS.slice().sort((a, b) => (counts[a] - CONFIG.SQUAD_TEMPLATE[a]) - (counts[b] - CONFIG.SQUAD_TEMPLATE[b]))[0];
      // First choice: a free agent of about this club's level (2.4: out-of-contract players find new clubs).
      const level = clubBaseRating(c.reputation);
      const free = d.market.listings.map((l) => d.players[l.playerId])
        .filter((x) => x && !x.clubId && x.position === pos && x.age <= 33 && x.ovr >= level - 10 && x.ovr <= level + CONFIG.FREE_AGENT_TOPUP_MAX)
        .sort((a, b) => b.ovr - a.ovr)[0];
      if (free) {
        d.market.listings = d.market.listings.filter((l) => l.playerId !== free.id);
        addPlayerToClub(d, free.id, c.id);
        free.contractYears = randInt(1, 3);
        free.wage = calcWage(free);
        free.squadRole = 'Auto';
        (free.transfers = free.transfers || []).push({ season: d.calendar.season, day: d.calendar.day, from: 'Free agent', to: c.name, fee: 0 });
        continue;
      }
      const p = generatePlayer({ position: pos, base: clubBaseRating(c.reputation) - 3, clubId: null, ageRange: [17, 23] });
      d.players[p.id] = p;
      addPlayerToClub(d, p.id, c.id);
    }
  });
}

/** Weakest acceptable OVR for the market: a little below the weakest club's first XI. */
export const marketWorthy = (p, floor) => p.ovr >= floor && !(p.age >= 33 && p.ovr < floor + 6);

export function marketFloor(d, strCache = null) {
  // 3.0.5: strCache (one AI pass) keeps each club's strength until its squad changes
  const strengths = Object.values(d.clubs).map((c) => (strCache ? (strCache[c.id] ?? (strCache[c.id] = squadStrength(d, c))) : squadStrength(d, c))).filter((x) => x > 0);
  return strengths.length ? Math.round(Math.min(...strengths) - 7) : 45;
}

export function refreshMarket(d, churn) {
  const floor = marketFloor(d);
  // 2.16: players we're negotiating with are kept, like the shortlist.
  const inTalks = d.negotiations ? d.negotiations.deals.filter((n) => ['awaiting', 'open', 'terms', 'medical', 'medicalFail', 'agreed'].includes(n.status)).map((n) => n.playerId) : [];
  const shortlist = new Set([...(d.scouting ? d.scouting.shortlist : []), ...inTalks]);
  let listings = d.market.listings.filter((l) => {
    const p = d.players[l.playerId];
    if (!p || p.clubId === d.userClubId) return false;
    const junk = !marketWorthy(p, floor) && !shortlist.has(p.id);
    if (junk && !p.clubId) delete d.players[p.id];
    return !junk;
  });
  if (churn) {
    const shortlisted = shortlist;
    const keep = listings.filter((l) => shortlisted.has(l.playerId) || Math.random() < 0.6);
    listings.filter((l) => !keep.includes(l)).forEach((l) => {
      const p = d.players[l.playerId];
      if (p && !p.clubId) delete d.players[p.id];
    });
    listings = keep;
  }
  const listed = new Set(listings.map((l) => l.playerId));
  const surplusCache = {};
  let guard = 0;
  while (listings.length < CONFIG.MARKET_SIZE && guard < 300) {
    guard += 1;
    if (Math.random() < 0.35) {
      const p = generatePlayer({ position: pick(['GK', 'DEF', 'DEF', 'MID', 'MID', 'FWD', 'FWD']), base: randInt(Math.max(CONFIG.FREE_AGENT_BASE[0], floor + 4), Math.max(CONFIG.FREE_AGENT_BASE[1], floor + 10)), clubId: null, ageRange: [20, 31] });
      d.players[p.id] = p;
      listings.push({ playerId: p.id, askingPrice: Math.max(M(5000), round1k(p.value * 0.3)), listedDay: d.calendar.day });
      listed.add(p.id);
    } else {
      const sellers = Object.values(d.clubs).filter((c) => c.id !== d.userClubId && c.playerIds.length > CONFIG.AI_MIN_SQUAD);
      const club = pick(sellers);
      const surplus = club ? aiSurplus(d, club, surplusCache).filter((q) => !listed.has(q.id) && marketWorthy(q, floor)).sort((a, b) => b.ovr - a.ovr) : [];
      if (surplus.length) {
        const p = surplus[0];
        listings.push({ playerId: p.id, askingPrice: round1k(p.value * 0.95), listedDay: d.calendar.day });
        listed.add(p.id);
      } else {
        const p = generatePlayer({ position: pick(POSITIONS), base: randInt(Math.max(CONFIG.FREE_AGENT_BASE[0], floor + 4), Math.max(CONFIG.FREE_AGENT_BASE[1], floor + 10)), clubId: null, ageRange: [20, 31] });
        d.players[p.id] = p;
        listings.push({ playerId: p.id, askingPrice: Math.max(M(5000), round1k(p.value * 0.3)), listedDay: d.calendar.day });
        listed.add(p.id);
      }
    }
  }
  d.market.listings = listings;
}

export function runYouthIntake(d, source) {
  const a = d.academy;
  const free = CONFIG.ACADEMY_MAX_PROSPECTS - a.prospects.length;
  if (free <= 0) {
    pushInbox(d, { category: 'academy', title: 'Youth intake missed — academy full', body: `The academy already holds ${CONFIG.ACADEMY_MAX_PROSPECTS} prospects, so this intake's youngsters went elsewhere. Promote or release prospects to make room.` });
    return [];
  }
  const fresh = Array.from({ length: Math.min(free, randInt(2, 3)) }, () => generateProspect(a.level, staffEffectFor(d, d.userClubId, 'youth')));
  a.prospects.push(...fresh);
  a.intakesTotal += 1;
  const lines = fresh.map((p) => {
    const [lo, hi] = prospectRange(p);
    return `• ${p.name} — ${p.position}, age ${p.age}, ${p.ovr} OVR, potential ${lo}–${hi}`;
  });
  pushInbox(d, {
    category: 'academy',
    title: source === 'trial' ? `Youth trial: ${fresh.length} prospects signed` : `Youth intake: ${fresh.length} new prospects`,
    body: `${source === 'trial' ? 'Our open trial day' : 'This month\'s youth intake'} has brought in:\n\n${lines.join('\n')}\n\nPotential ranges narrow the longer a prospect stays in the academy. Prospects aged ${CONFIG.YOUTH_MIN_PROMOTE_AGE}+ can be promoted.`,
  });
  return fresh;
}

/* ---------- scouting assignments (briefs & reports) ---------- */

export const SCOUT_LEVELS = {
  any: { label: 'Any level', test: () => true },
  ready: { label: 'First-team ready', test: (p, lv) => p.ovr >= lv - 2 },
  squad: { label: 'Squad player', test: (p, lv) => p.ovr >= lv - 7 },
  prospect: { label: 'Prospect (21 & under, high potential)', test: (p, lv) => p.age <= 21 && p.potential >= lv + 2 },
};
export const SCOUT_DURATIONS = { 7: '1 week', 14: '2 weeks', 28: '1 month', 0: 'Ongoing' };
export const BRIEF_DEFAULTS = { pos: 'ANY', dpos: null, role: null, ageMin: 16, ageMax: 34, maxFee: null, maxWage: null, level: 'any', nation: 'ANY', freeOnly: false, days: 14 };
export const GRADE_STYLE = {
  A: ['bg-emerald-500 text-slate-950', 'Sign him'],
  B: ['bg-lime-400 text-slate-950', 'Would improve us'],
  C: ['bg-amber-400 text-slate-950', 'Useful squad option'],
  D: ['bg-slate-600 text-slate-100', 'Not good enough'],
};

/** Short description of a brief, e.g. "LB · Wing-Back · 18–24 · ≤ €2M". */
export function briefLabel(b) {
  const parts = [];
  parts.push(b.dpos ? b.dpos : b.pos === 'ANY' ? 'Any position' : POSITION_NAMES[b.pos] + 's');
  if (b.role && ROLES[b.role]) parts.push(ROLES[b.role].name);
  if (b.ageMin > 16 || b.ageMax < 34) parts.push(`age ${b.ageMin}–${b.ageMax}`);
  if (b.level !== 'any') parts.push(SCOUT_LEVELS[b.level].label.toLowerCase());
  if (b.freeOnly) parts.push('free agents');
  else if (b.maxFee) parts.push(`≤ ${formatMoney(b.maxFee)}`);
  if (b.maxWage) parts.push(`≤ ${formatMoney(b.maxWage)}/wk`);
  if (b.nation && b.nation !== 'ANY' && NATIONS[b.nation]) parts.push(NATIONS[b.nation].name);
  return parts.join(' · ');
}

/** The detailed position a brief is about (for rating players in it). */
export const briefDpos = (b, p) => b.dpos || (p && p.dpos) || { GK: 'GK', DEF: 'CB', MID: 'CM', FWD: 'ST' }[p ? p.position : 'MID'];

/** A player's rating in the brief's position and role (or his best role there). */
export function briefRating(p, b) {
  const dp = briefDpos(b, p);
  const group = DPOS[dp].group;
  if (!p.at) return p.ovr * (p.position === group ? 1 : 0.85);
  const roles = b.role && ROLES[b.role] && ROLES[b.role].dpos.includes(dp) ? [b.role] : rolesForDpos(dp);
  const wgroup = ['LM', 'RM'].includes(dp) ? 'WIDE' : group; // 2.44: wide midfield weights
  return Math.max(...roles.map((r) => roleSlotValue(p.at, wgroup, r))) * dposFamiliarity(p, dp);
}

/** Players a brief matches (not yours, signable, not already reported on). */
export function briefPool(s, b) {
  const listed = new Set(s.market.listings.map((l) => l.playerId));
  const lv = teamLevel(s);
  const reported = new Set((s.scouting.reports || []).filter((r) => r.season === s.calendar.season && s.calendar.day - r.day < 60).map((r) => r.playerId)); // 2.25: re-scout after 60 days
  const xi = {}; // 3.0.3: each seller's XI once, not once per player
  return Object.values(s.players).filter((p) => {
    if (p.clubId === s.userClubId || (!p.clubId && !listed.has(p.id)) || p.loan || reported.has(p.id)) return false;
    if (b.freeOnly && p.clubId) return false;
    if (b.pos !== 'ANY' && p.position !== b.pos) return false;
    if (b.dpos && p.dpos !== b.dpos && !(p.dalt || []).includes(b.dpos)) return false;
    if (p.age < b.ageMin || p.age > b.ageMax) return false;
    if (b.nation && b.nation !== 'ANY' && p.nation !== b.nation) return false;
    if (!SCOUT_LEVELS[b.level].test(p, lv)) return false;
    if (b.maxFee && !b.freeOnly && askingPriceFor(s, p, xi) > b.maxFee) return false;
    if (b.maxWage && calcWage(p) * 1.1 > b.maxWage) return false;
    return true;
  });
}

/** Your current best option in the brief's position, to compare against. */
export function briefComparison(s, b, p) {
  const dp = briefDpos(b, p);
  const mine = getSquad(s, s.userClubId).map((q) => ({ q, r: briefRating(q, { ...b, dpos: dp }) })).sort((x, y) => y.r - x.r)[0];
  return mine ? { pid: mine.q.id, name: mine.q.name, rating: Math.round(mine.r), dpos: dp } : null;
}

/** Strengths and weaknesses for a report, from the attributes that matter in the position. */
export function scoutNotes(p, dp) {
  if (!p.at) return { pros: [], cons: [] };
  const w = ROLE_WEIGHTS[DPOS[dp].group];
  const rel = ATTRS.map(([k, label], i) => ({ label, i, v: p.at[i], w: w[k] || 0 })).filter((x) => x.w);
  const pros = rel.filter((x) => x.v >= 14).sort((a, b) => b.v * b.w - a.v * a.w).slice(0, 3).map((x) => `${x.label} ${showAttr(p, x.i)}`);
  const cons = rel.filter((x) => x.v <= 9).sort((a, b) => a.v * b.w - b.v * a.w).slice(0, 2).map((x) => `${x.label} ${showAttr(p, x.i)}`);
  if (p.at[AI.pace] >= 16 && !pros.some((x) => x.startsWith('Pace'))) pros.push(`Pace ${showAttr(p, AI.pace)}`); // 2.42: on the screen's scale
  return { pros: pros.slice(0, 3), cons };
}

/** A scout's report on one player. Poor judges misjudge ability, so their grades can be off. */
export function buildScoutReport(d, scout0, b, p, briefText) {
  const lv = teamLevel(d);
  const scout = scoutMeta(d, scout0);
  const fit = scoutFit(d, scout, p);
  // 2.25: errors grow outside the scout's region; specialists read their speciality better.
  const err = (6 - scout.judging) * 1.6 * fit.errMult;
  const trueRating = briefRating(p, b);
  const estRating = Math.round(trueRating + rand(-err, err) * (scout.spec === 'First team' ? 0.5 : 1));
  const estPot = Math.round(Math.max(p.ovr, p.potential + rand(-err, err) * (scout.spec === 'Youth' ? 0.5 : 1)));
  const gain = reportGain(scout, fit, p);
  const comp = briefComparison(d, b, p);
  const diff = comp ? estRating - comp.rating : estRating - lv;
  // Graded on what he is now; young players can also earn a grade for what he could become.
  let grade = diff >= 5 ? 'A' : diff >= 2 ? 'B' : diff >= -3 ? 'C' : 'D';
  if (p.age <= 21) {
    const potGrade = estPot >= lv + 12 ? 'A' : estPot >= lv + 7 ? 'B' : estPot >= lv + 2 ? 'C' : 'D';
    if (potGrade < grade) grade = potGrade;
  }
  const dp = briefDpos(b, p);
  const club = p.clubId ? d.clubs[p.clubId] : null;
  // Would he come? Big-club players are reluctant to move down.
  let interest = !club ? 'Keen' : (club.reputation || 60) > (getUserClub(d).reputation || 60) + 8 ? 'Unlikely' : (club.reputation || 60) > (getUserClub(d).reputation || 60) ? 'Hesitant' : 'Keen';
  if (scout.spec === 'Bargains' && club) interest = playerWouldJoin(d, p, getUserClub(d)).ok ? (interest === 'Unlikely' ? 'Hesitant' : interest) : 'Unlikely'; // reads the player's mood properly
  return {
    id: uid('rep'), playerId: p.id, scoutId: scout.id, scoutName: scout.name, judging: scout.judging, season: d.calendar.season, day: d.calendar.day,
    spec: scout.spec, home: fit.home, region: fit.region, gain, confidence: gain >= 70 ? 'High' : gain >= 45 ? 'Medium' : 'Low',
    truth: { rating: Math.round(trueRating), pot: p.potential }, // hidden: for the scout's track record
    brief: briefText, dpos: dp, grade, estRating, estPot, comp, diff,
    notes: scoutNotes(p, dp), fee: p.clubId ? askingPriceFor(d, p) : 0, wage: Math.round(calcWage(p) * 1.1 / M(50)) * M(50), interest,
  };
}

/** A finished (or periodic, for ongoing) brief: pick the best matches and file reports. */
export function completeBrief(d, a) {
  const sc = d.scouting;
  const scout = sc.scouts.find((x) => x.id === a.scoutId);
  if (!scout) return;
  const b = { ...BRIEF_DEFAULTS, ...a.brief };
  const days = a.days || 14;
  const text = briefLabel(b);
  const pool = briefPool(d, b);
  const noise = (6 - scout.judging) * 0.03 * (days <= 7 ? 1.3 : 1);
  const count = Math.min(6, (days <= 7 ? 2 : days <= 14 ? 3 : 5) + (scout.judging >= 5 ? 1 : 0));
  const lv = teamLevel(d);
  const meta = scoutMeta(d, scout);
  const priceW = meta.spec === 'Bargains' ? 2.5 : b.maxFee ? 0 : 0.5; // bargain hunters weigh the price
  const xi = {};
  const score = (p) => briefRating(p, b) + (b.level === 'prospect' ? (p.potential - lv) * (meta.spec === 'Youth' ? 1 : 0.8) : (p.potential - p.ovr) * 0.15)
    - Math.log10(Math.max(1, askingPriceFor(d, p, xi))) * priceW;
  const found = pool.map((p) => ({ p, sc: score(p) * rand(1 - noise, 1 + noise) })).sort((x, y) => y.sc - x.sc).slice(0, count).map((x) => x.p);
  if (!found.length) {
    pushInbox(d, { category: 'scouting', title: `Scout report: nobody found`, body: `${scout.name} couldn't find anyone matching your brief:\n${text}\n\nTry widening the age range, fee or level.` });
    return;
  }
  const reports = found.map((p) => buildScoutReport(d, scout, b, p, text)).sort((x, y) => x.grade.localeCompare(y.grade) || y.estRating - x.estRating);
  addReports(sc, reports);
  reports.forEach((r) => {
    addKnowledge(d, r.playerId, r.gain); // 2.25: a report teaches you a lot, not everything
    if ((r.grade === 'A' || r.grade === 'B') && !sc.shortlist.includes(r.playerId)) sc.shortlist.push(r.playerId);
  });
  const best = reports[0];
  const lines = reports.map((r) => {
    const p = d.players[r.playerId];
    return `• [${r.grade}] ${p.name} (${p.clubId ? d.clubs[p.clubId].name : 'Free agent'}) — ${r.dpos}, age ${p.age}, rated ${r.estRating}${r.comp ? ` vs your ${surname(r.comp.name)} ${r.comp.rating}` : ''}, ${p.clubId ? `asking ${formatMoney(r.fee)}` : 'free'}`;
  });
  pushInbox(d, {
    category: 'scouting',
    title: `Scout report: ${reports.length} player${reports.length === 1 ? '' : 's'} (${b.dpos || (b.pos === 'ANY' ? 'any position' : b.pos)})`,
    body: `${scout.name} has reported back on your brief:\n${text}\n\n${lines.join('\n')}\n\nGrade A and B players were added to your shortlist. Full reports are in Academy › Scouting Network.`,
    ref: { playerId: best.playerId },
  });
}

/** The brief a quick preset stands for. */
export function presetBrief(s, key) {
  const club = getUserClub(s);
  const lv = teamLevel(s);
  const budget = Math.max(0, club.budget);
  if (key === 'weakest') {
    const t = club.tactics;
    const slots = FORMATIONS[t.formation];
    const weakest = t.lineup.map((pid, i) => ({ i, p: s.players[pid] })).filter((x) => x.p && slots[x.i].role !== 'GK')
      .map((x) => ({ ...x, r: slotRatingFor(x.p, slots[x.i], slotRole(t, x.i)) })).sort((a, b) => a.r - b.r)[0];
    const dp = weakest ? slotDpos(slots[weakest.i]) : 'CM';
    return { ...BRIEF_DEFAULTS, pos: DPOS[dp].group, dpos: dp, role: weakest ? slotRole(t, weakest.i) : null, level: 'ready', maxFee: budget > 0 ? budget : null, ageMax: 30, days: 14 };
  }
  if (key === 'wonderkids') return { ...BRIEF_DEFAULTS, ageMax: 20, level: 'prospect', days: 28 };
  if (key === 'bargains') return { ...BRIEF_DEFAULTS, level: 'squad', maxFee: Math.max(M(100000), round1k(Math.min(budget, M(1500000)) * 0.5)), days: 14 };
  if (key === 'free') return { ...BRIEF_DEFAULTS, freeOnly: true, level: 'squad', days: 7 };
  return { ...BRIEF_DEFAULTS, level: lv ? 'ready' : 'any' };
}
export const SCOUT_PRESETS = { weakest: 'Replace my weakest starter', wonderkids: 'Wonderkids', bargains: 'Bargains', free: 'Free agents' };

export function completeAssignment(d, a) {
  if (a.brief) { completeBrief(d, a); return; }
  if (a.playerId) { completeSingle(d, a); return; }
  if (a.region) { finishWatch(d, a); return; }
  const sc = d.scouting;
  const scout = sc.scouts.find((x) => x.id === a.scoutId);
  const focus = SCOUT_FOCI[a.focus];
  if (!scout || !focus) return;
  const listed = new Set(d.market.listings.map((l) => l.playerId));
  const ctx = { teamLevel: teamLevel(d) };
  const pool = Object.values(d.players).filter((p) => p.clubId !== d.userClubId && (p.clubId || listed.has(p.id)) && !sc.knownPlayers[p.id] && focus.match(p, ctx));
  const noise = (6 - scout.judging) * 0.03;
  const count = scout.judging >= 4 ? 4 : randInt(3, 4);
  const found = pool
    .map((p) => ({ p, score: focus.score(p) * rand(1 - noise, 1 + noise) }))
    .sort((x, y) => y.score - x.score)
    .slice(0, count)
    .map((x) => x.p);
  if (!found.length) {
    pushInbox(d, { category: 'scouting', title: `Scout report: ${focus.label}`, body: `${scout.name} couldn't find any new players matching "${focus.label}". Try a different focus.` });
    return;
  }
  found.forEach((p) => {
    addKnowledge(d, p.id, reportGain(scoutMeta(d, scout), scoutFit(d, scoutMeta(d, scout), p), p));
    if (!sc.shortlist.includes(p.id)) sc.shortlist.push(p.id);
  });
  const lines = found.map((p) => `• ${p.name} (${p.clubId ? d.clubs[p.clubId].name : 'Free agent'}) — ${p.position}, age ${p.age}, ${p.ovr} OVR / ${p.potential} POT, asking ${formatMoney(askingPriceFor(d, p))}`);
  pushInbox(d, {
    category: 'scouting',
    title: `Scout report: ${focus.label}`,
    body: `${scout.name} has completed his ${CONFIG.SCOUT_ASSIGNMENT_DAYS}-day assignment and recommends:\n\n${lines.join('\n')}\n\nAll ${found.length} have been added to your shortlist in Academy & Scouting.`,
  });
}

export const round50 = (v) => Math.round(v / M(50)) * M(50);

/** Squad role per player: explicit promise if set, otherwise derived from OVR rank in the squad. */
export function clubRoles(s, clubId) {
  const roles = {};
  getSquad(s, clubId).slice().sort((a, b) => b.ovr - a.ovr).forEach((p, i) => {
    if (p.squadRole && p.squadRole !== 'Auto') { roles[p.id] = p.squadRole; return; }
    roles[p.id] = i < 3 ? 'Key Player' : i < 11 ? 'First Team' : p.age <= 20 ? 'Youth' : i < 17 ? 'Rotation' : 'Backup';
  });
  return roles;
}
// 3.0.5: a 75+ player only counts as key if he's also in the first XI by rank; in a real-player world a whole squad is 75+.
/** 3.2.3: signed or renewed this season (incl. joining): he knew how long the deal was, so no final-year worries yet. */
export const isFreshDeal = (d, p) => !!((p.contract && p.contract.signedSeason === d.calendar.season) || (p.lastTransfer && p.lastTransfer.season === d.calendar.season));
export const isKeyPlayer = (p, role) => role === 'Key Player' || (role === 'First Team' && p.ovr >= 75);
export const preferredYears = (p) => (p.age <= 23 ? 5 : p.age <= 28 ? 4 : p.age <= 31 ? 3 : p.age <= 33 ? 2 : 1); // 3.2.3: 34+ take a year at a time
export const recentlyOffered = (s, p) => p.contract.lastOfferSeason === s.calendar.season && s.calendar.day - p.contract.lastOfferDay <= 28;

/** What a player believes he is worth per week: Overall, age and recent form. */
export function fairWage(p) {
  const ageF = p.age <= 21 ? 0.85 : p.age >= 32 ? 0.85 : 1;
  const rating = p.ratingCount >= 3 ? p.avgRating : p.form && p.form.length ? p.form.reduce((a, b) => a + b, 0) / p.form.length : 6.6;
  const formF = rating >= 7.5 ? 1.18 : rating >= 7.0 ? 1.08 : rating < 6.3 ? 0.92 : 1;
  return round50(calcWage(p) * ageF * formF);
}

/** Minimum weekly wage the player will accept for a given length and promised role. */
export function contractDemand(p, years, role) {
  const yearsF = 1 + 0.04 * Math.abs(years - preferredYears(p));
  const roleF = ROLE_WAGE_FACTOR[role] ?? 1;
  const moodF = p.contract.status === 'transferRequest' ? 1.15 : p.contract.status === 'demanding' ? 1.05 : 1;
  const floor = p.wage * (p.age >= 31 ? 0.9 : 1.03);
  const persF = 1 + (persVal(p, 'amb') - 10) * 0.012 - (persVal(p, 'loy') - 10) * 0.006;
  return round50(Math.max(fairWage(p) * yearsF * roleF * moodF * persF, floor));
}

export function weeklyContractReview(d) {
  const roles = clubRoles(d, d.userClubId);
  const asks = []; // 3.0.5: several demands in one week arrive as one message
  getSquad(d, d.userClubId).forEach((p) => {
    if (p.loanIn) return; // 2.19: borrowed players' contracts are their club's business
    const c = p.contract;
    const finalYear = p.contractYears <= 1 && !isFreshDeal(d, p); // 3.2.3
    const underpaid = p.wage < fairWage(p) * 0.75 && !isFreshDeal(d, p); // 3.2.3: he only just agreed this wage
    if (finalYear && c.status !== 'transferRequest' && !recentlyOffered(d, p)) p.morale = Math.min(p.morale, 44); // anxious
    if (c.status === 'content' && (underpaid || finalYear)) {
      c.status = 'demanding';
      c.unhappyWeeks = 0;
      c.demandWage = contractDemand(p, preferredYears(p), roles[p.id]);
      const why = finalYear
        ? `${p.name} is entering the final year of his contract and wants his future sorted.`
        : `${p.name} (${p.ovr} OVR) feels his ${formatMoney(p.wage)}/week wage no longer reflects his status.`;
      asks.push({ p, why, finalYear });
    } else if (c.status === 'demanding') {
      c.unhappyWeeks += 1;
      p.morale = clamp(p.morale - 2, 1, 100);
      if (c.unhappyWeeks >= CONFIG.CONTRACT_UNHAPPY_WEEKS + Math.round((persVal(p, 'loy') - persVal(p, 'amb')) / 5)) {
        c.status = 'transferRequest';
        pushInbox(d, { category: 'contract', title: `${p.name} hands in a transfer request`, body: `Tired of waiting for a new deal, ${p.name} has asked to leave. Rival clubs will be alerted. You can still win him back with an improved contract offer.`, action: { kind: 'contractDemand', playerId: p.id } });
      }
    }
    if (c.status === 'transferRequest') p.morale = Math.min(p.morale, 35);
  });
  if (asks.length === 1) {
    const { p, why } = asks[0];
    pushInbox(d, {
      category: 'contract',
      title: `${p.name} wants a new contract`,
      body: `${why}\n\nHis agent is looking for roughly ${formatMoney(p.contract.demandWage)}/week over ${preferredYears(p)} ${preferredYears(p) === 1 ? 'year' : 'years'}. Leave him waiting too long and he may hand in a transfer request.`,
      action: { kind: 'contractDemand', playerId: p.id },
    });
  } else if (asks.length > 1) {
    pushInbox(d, {
      category: 'contract',
      title: `${asks.length} players want new contracts`,
      body: `${asks.map(({ p, finalYear }) => `• ${p.name} (${p.ovr} OVR): ${finalYear ? 'final year of his deal' : 'feels underpaid'}, asking about ${formatMoney(p.contract.demandWage)}/week`).join('\n')}\n\nOpen a player's profile to start talks. Leave them waiting too long and they may hand in transfer requests.`,
    });
  }
}

/* ---------- player willingness (2.4) ---------- */

/** League games a club has played this season. */
export const clubLeagueGames = (d, clubId) => d.fixtures.filter((f) => f.result && f.competition !== 'cup' && (f.homeId === clubId || f.awayId === clubId)).length;

/** A first-team regular: starts at least half the league games (early on: one of the club's 11 best by OVR). */
// 3.0.5: `cache` (one AI transfer pass) remembers each club's league games and best XI, which the AI asked for
// thousands of times a week. Squad changes in the pass clear that club's entry (executeAiSigning).
export function isRegular(d, p, cache = null) {
  if (!p.clubId) return false;
  let games;
  if (cache) { cache.games = cache.games || {}; games = cache.games[p.clubId] ?? (cache.games[p.clubId] = clubLeagueGames(d, p.clubId)); } else games = clubLeagueGames(d, p.clubId);
  if (games >= 5) return (p.stats.starts || 0) >= games * 0.5;
  const top = () => { const club = d.clubs[p.clubId]; return new Set(club.playerIds.map((id) => d.players[id]).filter(Boolean).sort((a, b) => b.ovr - a.ovr).slice(0, 11).map((x) => x.id)); };
  if (!cache) return top().has(p.id);
  cache.top11 = cache.top11 || {};
  return (cache.top11[p.clubId] || (cache.top11[p.clubId] = top())).has(p.id);
}

/**
 * Would a player move to this club? Free agents and players at smaller (or similar) clubs: yes. A step down: only
 * if his club has listed him, he has asked to leave, he isn't playing, or he's 31+ and wants one more contract.
 */
export function playerWouldJoin(d, p, buyer, cache = null) {
  if (!p.clubId || !buyer) return { ok: true };
  const from = d.clubs[p.clubId];
  if (!from || buyer.reputation >= from.reputation - CONFIG.STEP_DOWN_TOLERANCE) return { ok: true };
  let listed;
  if (cache) {
    const ls = d.market.listings;
    if (cache.lsArr !== ls || cache.lsLen !== ls.length) { cache.lsArr = ls; cache.lsLen = ls.length; cache.lsSet = new Set(ls.map((l) => l.playerId)); }
    listed = cache.lsSet.has(p.id);
  } else listed = d.market.listings.some((l) => l.playerId === p.id);
  if (listed || (p.contract && p.contract.status === 'transferRequest') || p.age >= 31 || !isRegular(d, p, cache)) return { ok: true };
  return { ok: false, reason: `${p.name} is a regular at ${from.name} and doesn't want to drop to a smaller club.` };
}


/* ---------- 2.25: scouts' regions, specialities, single players, region watches, track records ---------- */

export const SCOUT_SPECS = {
  Youth: 'Reads young players\' potential well and finds more of them.',
  'First team': 'Judges current ability precisely.',
  Bargains: 'Finds good value and reads whether a player would really come.',
};
const SPEC_LIST = Object.keys(SCOUT_SPECS);
export const scoutSpec = (id) => SPEC_LIST[Math.floor(hashUnit(`${id}:spec`) * SPEC_LIST.length) % SPEC_LIST.length];

/** The scout with his region (his nationality) and speciality filled in (older saves don't store them). */
export function scoutMeta(s, scout) {
  if (!scout) return scout;
  const person = s.people && s.people[scout.id];
  return { ...scout, region: scout.region || (person && person.nation) || null, spec: scout.spec || scoutSpec(scout.id) };
}
export const familiarity = (s, scoutId, region) => (s.scouting.familiar && s.scouting.familiar[scoutId] && s.scouting.familiar[scoutId][region]) || 0;
/** Home region (his country, or one he has watched for 8+ weeks) or away: away is slower and less accurate. */
export function scoutFit(s, scout, p) {
  const region = playerRegion(s, p);
  const home = !region || region === scout.region || familiarity(s, scout.id, region) >= 8;
  return { home, region, errMult: home ? 1 : 1.5, gainMult: home ? 1 : 0.75 }; // 3.1: abroad 0.75 (was 0.6)
}
export function reportGain(scout, fit, p) {
  const spec = scout.spec === 'Youth' && p.age <= 21 ? 1.2 : scout.spec === 'First team' && p.age > 21 ? 1.1 : 1;
  return Math.round((50 + scout.judging * 10) * fit.gainMult * spec); // 3.1: 60–100% per report at home (was 45–85)
}

/** Countries that have leagues in this game (where a scout can be sent to watch). */
export function scoutableRegions(s) {
  const seen = new Set();
  Object.values(s.clubs).forEach((c) => seen.add(divNation(c.division || 1)));
  return [...seen].filter(Boolean).sort((a, b) => ((NATIONS[a] && NATIONS[a].name) || a).localeCompare((NATIONS[b] && NATIONS[b].name) || b));
}

/** 2.44: new reports replace older ones on the same players (no duplicates with different numbers). */
function addReports(sc, list) {
  const ids = new Set(list.map((r) => r.playerId));
  sc.reports = [...list, ...(sc.reports || []).filter((r) => !ids.has(r.playerId))].slice(0, 60);
}

/** Days a single-player report takes: a week at home, ten days away. */
// 3.1: 3 days at home, 5 abroad (was 7 / 10)
export const singleDays = (s, scout, p) => (scoutFit(s, scoutMeta(s, scout), p).home ? 3 : 5);

function completeSingle(d, a) {
  const sc = d.scouting;
  const scout = sc.scouts.find((x) => x.id === a.scoutId);
  const p = d.players[a.playerId];
  if (!scout || !p || p.clubId === d.userClubId) return;
  const b = { ...BRIEF_DEFAULTS, pos: p.position, dpos: p.dpos || null };
  const r = buildScoutReport(d, scout, b, p, `Report on ${p.name}`);
  addReports(sc, [r]);
  const before = knowledgeOf(d, p);
  addKnowledge(d, p.id, r.gain);
  const after = knowledgeOf(d, p);
  if ((r.grade === 'A' || r.grade === 'B') && !sc.shortlist.includes(p.id)) sc.shortlist.push(p.id);
  pushInbox(d, {
    category: 'scouting', title: `Scout report: ${p.name} [${r.grade}]`,
    body: `${scout.name} has watched ${p.name} (${p.clubId ? d.clubs[p.clubId].name : 'Free agent'}).\n\nVerdict: ${GRADE_STYLE[r.grade][1]}. He rates him ${r.estRating} in his position${r.comp ? ` (your ${surname(r.comp.name)}: ${r.comp.rating})` : ''}, potential around ${r.estPot}. Confidence: ${r.confidence.toLowerCase()}${r.home ? '' : ' (outside his usual region)'}.\n\nWhat we know about him: ${before}% → ${after}%.`,
    ref: { playerId: p.id },
  });
}

/** A week of watching a country: everyone playing there becomes better known; the scout learns the region. */
export function watchWeek(d, a) {
  const sc = d.scouting;
  const scout = scoutMeta(d, sc.scouts.find((x) => x.id === a.scoutId));
  if (!scout) return;
  const home = a.region === scout.region || familiarity(d, scout.id, a.region) >= 8;
  const amount = KNOW.WATCH * (scout.judging / 3) * (home ? 1 : 0.7);
  Object.values(d.players).forEach((p) => {
    if (p.clubId && p.clubId !== d.userClubId && playerRegion(d, p) === a.region) addKnowledge(d, p.id, amount, KNOW.WATCH_CAP);
  });
  sc.familiar = sc.familiar || {};
  sc.familiar[scout.id] = sc.familiar[scout.id] || {};
  sc.familiar[scout.id][a.region] = (sc.familiar[scout.id][a.region] || 0) + 1;
}

function finishWatch(d, a) {
  const sc = d.scouting;
  const scout = sc.scouts.find((x) => x.id === a.scoutId);
  if (!scout) return;
  const lv = teamLevel(d);
  const meta = scoutMeta(d, scout);
  const err = (6 - meta.judging) * 1.6;
  const xi = {};
  // The players who caught his eye: strong now, or (for a youth specialist especially) strong later.
  const pool = Object.values(d.players).filter((p) => p.clubId && p.clubId !== d.userClubId && playerRegion(d, p) === a.region && !p.loan);
  const view = (p) => p.ovr + rand(-err, err) + (p.age <= 21 ? (p.potential - p.ovr) * (meta.spec === 'Youth' ? 0.5 : 0.3) : 0) - (meta.spec === 'Bargains' ? Math.log10(Math.max(1, askingPriceFor(d, p, xi))) * 2 : 0);
  const top = pool.map((p) => ({ p, v: view(p) })).sort((x, y) => y.v - x.v).slice(0, 5).map((x) => x.p);
  top.forEach((p) => { if (p.ovr + err >= lv - 2 && !sc.shortlist.includes(p.id)) sc.shortlist.push(p.id); });
  const name = (NATIONS[a.region] && NATIONS[a.region].name) || a.region;
  pushInbox(d, {
    category: 'scouting', title: `Scouting trip: ${name}`,
    body: `${scout.name} has finished watching football in ${name}. Everyone playing there is better known now, and he knows the region better (${familiarity(d, scout.id, a.region)} ${pl(familiarity(d, scout.id, a.region), 'weeks')} there; 8 makes it one of his home regions).\n\nThe players who caught his eye:\n${top.map((p) => `• ${p.name} (${d.clubs[p.clubId].name}), ${p.position}, age ${p.age}`).join('\n')}\n\nThe best of them are on your shortlist.`,
  });
}

/**
 * A scout's track record: how far his past reports were from the truth, for players you now know fully.
 * Returns { n, ability, potential } (average misses) or null when there is nothing to judge yet.
 */
export function trackRecord(s, scoutId) {
  const reps = [...(s.scouting.reports || []), ...(s.scouting.archive || [])].filter((r) => r.scoutId === scoutId && r.truth && s.players[r.playerId] && knowledgeOf(s, s.players[r.playerId]) >= 100);
  if (!reps.length) return null;
  const avg = (f) => Math.round((reps.reduce((t, r) => t + f(r), 0) / reps.length) * 10) / 10;
  return { n: reps.length, ability: avg((r) => Math.abs(r.estRating - r.truth.rating)), potential: avg((r) => Math.abs(r.estPot - r.truth.pot)) };
}
