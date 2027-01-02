// FM-Lite · game/reducer.js (split from FootballManager.jsx; see ARCHITECTURE.md)
import { pl } from './plural.js';
import { cleanKit, defaultKits } from './kits.js';
import { posTrainingAfterMatch, startPosTraining, stopPosTraining } from './systems/posTraining.js';
import { TEAM_KINDS, editTeam, finishEditingSecond, prepareUserTeam, restoreFirstTeam, rotationXI, swapTodayTeam } from './systems/rotation.js';
import { facilityLevel } from './stadium.js';
import { setMoneyScale, M } from './moneyScale.js';
import { beginReview, finishReview } from './systems/review.js';
import { MAX_COMPARE } from './systems/search.js';
import { applyForJob, ensureMgr, startCourse } from './systems/mgr.js';
import { answerNatJob, resignNatJob, setNatPicks } from './systems/intl.js';
import { answerRetirement } from './systems/lifecycle.js';
import { answerStaffApproach, traitFx } from './systems/staffplus.js';
import { FORUM_OPTIONS, answerForum, bumpFanMood, mediaAfterAnswer, mediaSkipped } from './systems/fans.js';
import { FK_ROUTINES, OI_DEFS, PLAN_DO, PLAN_WHEN, STYLES, TACTIC_SLOTS } from './engine/tactics.js';
import { talkTo, teamMeeting, trustOf } from './systems/talks.js';
import { scoutableRegions, singleDays } from './systems/scouting.js';
import { book } from './systems/money.js';
import { ACADEMY_LEVELS, CONFIG, NATIONS, DIVISIONS, divNation, DIVISION_NAMES, DIV_IDS, activeDivs, divBelow, nationDivs, LEAGUE_NATIONS, FACILITIES, FORMATIONS, INDIVIDUAL_FOCI, POSITIONS, PROMOTION_PLACES, SCOUT_FOCI, applySeasonCalendar, isTransferWindow, promotionPlaces, SHARP, SQUAD_ROLES, STAFF_ROLES, TICKET_PRICES, TRAINING_SCHEDULES, divTier, pairedDiv, posName, sharpOf, INTENSITY, PREP_FOCI, TRAINING_SESSIONS } from './config.js';
import { ATTRS, autoSelectLineup, minutesPlayed, ovrFromAttrs, simulateFullMatch, tidyUserLineup } from './engine/match.js';
import { fixtureDetail, simulateQuickMatch } from './engine/quickMatch.js';
import { BOX_FIELDS, buildBoxScore } from './engine/boxScore.js';
import { playerWouldJoin } from './systems/scouting.js';
import { acceptBid, counterBid, declineBid, inviteOffers } from './systems/sales.js';
import { repayLoan, setWageBudget, signSponsor, takeLoan, wageCheck } from './systems/money.js';
import { canRecall, endLoanIn, exerciseOption, lendWithTerms, requestLoanIn } from './systems/loans.js';
import { acceptCounter, canBid, completeUserSigning, evaluateDeal, medicalDecision, proposeTerms, sendBid, startFreeAgentTalks, withdrawTalks } from './systems/negotiations.js';
import { addToClub, removeFromClub, roleRating, ratingStars, staffCompensation, staffDemand, staffEffectFor, staffEffectText, staffInRole, staffPayoff, staffWouldJoin, starText, syncScouts } from './systems/staff.js';
import { CORNER_ROUTINES, DEFAULT_INSTR, DPOS, INSTRUCTIONS, PERS, PI_DEFS, ROLES, ROLE_META, SP_FORWARD, SP_MARKING, SP_TAKER_KEY, expectedPoints, initFamMap, matchShots, recomputeFam, slotDpos, slotRole, spOf } from './engine/tactics.js';
import { boardExpectation, calcMarketValue, calcWage, clubBaseRating, createNewGame, createSeasonFixtures, defaultContract, emptyStats, ensureSecondDivision, generatePlayer, newPlayerFields, squadStrength, youthWage } from './factories.js';
import { allFixtures, askingPriceFor, computeTable, getSquad, getRecentResults, getTodayUserFixture, getTopScorers, getUserClub, involves, isSeasonOver, resultLetter, userDivision, cupName } from './selectors.js';
import { logNews, userFacility } from './systems/aiSquads.js';
import { loanDestinations, loanEligibility, returnFromLoan, switchClub } from './systems/career.js';
import { applyPressEffects, buildPressQuestions, changeBoard } from './systems/competitions.js';
import { applyDatabase, cleanColour, cleanText, refreshPlayerDetails } from './systems/database.js';
import { DEADLINE_CLOSE, DEADLINE_OPEN, chooseStory, deadlineAct, runHook } from './systems/fun.js';
import { makeRequest } from './systems/board.js';
import { NETWORKS, YOUTH_FOCI, academyCapacity, acceptApproach, offerPro, recordGraduate, rejectApproach, setMentor, youthIntake } from './systems/youth.js';
import { BRIEF_DEFAULTS, SCOUT_LEVELS, addPlayerToClub, contractDemand, positionCounts, pushInbox, refreshMarket, removePlayerFromClub, round50, runAiYouthIntake, runYouthIntake, topUpAISquads, transferPlayer } from './systems/scouting.js';
import { SIDES, clamp, formatMoney, gameDate, ordinal, other, produce, round1k, uid } from './utils.js';



/* =============================================================================
   7. ACTIONS + REDUCER
   ========================================================================== */

export function pushMatchReport(d, match, ctx) {
  const us = match.userSide;
  const them = other(us);
  const gf = match.score[us];
  const ga = match.score[them];
  const outcome = gf > ga ? 'Win' : gf === ga ? 'Draw' : 'Defeat';
  const scorers = (side) => match.goals.filter((g) => g.side === side).map((g) => `${match.playerInfo[g.pid]?.short || 'Unknown'} ${g.minute}'`).join(', ') || 'none';
  const totalPoss = Math.max(1, match.possMinutes.home + match.possMinutes.away);
  const lines = [
    `${match.names.home} ${match.score.home}-${match.score.away} ${match.names.away}`,
    '',
    `Our scorers: ${scorers(us)}`,
    `Their scorers: ${scorers(them)}`,
    `Possession: ${Math.round((match.possMinutes[us] / totalPoss) * 100)}%`,
    `Shots: ${match.stats.shots[us]} (${match.stats.onTarget[us]} on target) vs ${match.stats.shots[them]} (${match.stats.onTarget[them]} on target)`,
  ];
  const corners = match.stats.corners || { home: 0, away: 0 };
  lines.push(`Corners: ${corners[us]} vs ${corners[them]}`);
  const xgOf = (side) => matchShots(match.events).filter((e) => e.side === side).reduce((t, e) => t + e.shot.xg, 0);
  lines.push(`Expected goals (xG): ${xgOf(us).toFixed(2)} vs ${xgOf(them).toFixed(2)}`);
  const spFor = match.goals.filter((g) => g.side === us && g.setPiece).length;
  const spAgainst = match.goals.filter((g) => g.side === them && g.setPiece).length;
  if (spFor || spAgainst) lines.push(`Set-piece goals: ${spFor} for, ${spAgainst} against`);
  // Season set-piece record (shown in Tactics).
  const uc = getUserClub(d);
  if (uc) {
    if (!uc.spStats || uc.spStats.season !== d.calendar.season) uc.spStats = { season: d.calendar.season, for: 0, against: 0, corners: 0, cornersAgainst: 0 };
    uc.spStats.for += spFor;
    uc.spStats.against += spAgainst;
    uc.spStats.corners += corners[us];
    uc.spStats.cornersAgainst += corners[them];
  }
  if (match.motm) lines.push(`Man of the Match: ${match.playerInfo[match.motm].short} (${match.ratings[match.motm].toFixed(1)})`);
  const ours = match.appeared[us].map((pid) => ({ pid, r: match.ratings[pid] })).sort((a, b) => b.r - a.r);
  if (ours.length) lines.push(`Our best: ${match.playerInfo[ours[0].pid].short} (${ours[0].r.toFixed(1)}) · Our worst: ${match.playerInfo[ours[ours.length - 1].pid].short} (${ours[ours.length - 1].r.toFixed(1)})`);
  if (us === 'home' && ctx.gate) lines.push(`Gate receipts: ${formatMoney(ctx.gate)}`);
  const prefix = match.competition ? `${match.cupName || cupName(d)} ${match.roundName}: ` : '';
  let resultWord = outcome;
  if (match.shootout) resultWord = match.winner === us ? 'Won on penalties' : 'Lost on penalties';
  else if (match.endMinute === 120) resultWord = `${outcome} (a.e.t.)`;
  if (match.shootout) lines.splice(1, 0, `Penalties: ${match.shootout.home}-${match.shootout.away}`);
  if (match.knockout) lines.push((match.tieWinner || match.winner) === us ? (/Final/.test(match.roundName) && !/Semi|Quarter/.test(match.roundName) ? `We have won the ${match.cupName || 'Cup'}!` : 'We are through to the next round!') : `We are out of the ${match.cupName || 'Cup'}.`);
  pushInbox(d, {
    category: 'match', title: `${prefix}${resultWord} ${gf}-${ga} vs ${match.names[them]}`, body: lines.join('\n'),
    ref: { fixtureId: match.fixtureId, homeId: match.homeId, awayId: match.awayId, clubId: us === 'home' ? match.awayId : match.homeId, score: { ...match.score }, pens: match.shootout ? { ...match.shootout } : null, competition: match.competition || 'league', motm: match.motm || null },
  });
  d.inbox[0].read = true; // 3.0.5: you've just seen the result, so the report doesn't add to the unread count
  match.injuries.forEach((inj) => {
    const p = d.players[inj.pid];
    if (p && p.clubId === d.userClubId) {
      pushInbox(d, { category: 'medical', title: `Injury: ${p.name}`, body: `${p.name} was injured against ${match.names[them]} and will be out for about ${inj.days} ${pl(inj.days, 'days')}.`, ref: { playerId: p.id, days: inj.days } });
    }
  });
}

/** Season stats a league match adds to (on top of apps, goals, assists, shots and xG, kept as before). */
export const DETAIL_STATS = ['min', 'sot', 'xa', 'kp', 'pas', 'pc', 'tkl', 'int', 'drb', 'fls', 'yc', 'rc', 'sv', 'ga', 'cs', 'km'];

export function applyMatchResult(d, match) {
  const fx = allFixtures(d).find((f) => f.id === match.fixtureId);
  if (!fx || fx.result) return null;
  const isCup = !!match.competition; // 2.35: every cup competition counts as cup stats
  const totalPoss = Math.max(1, match.possMinutes.home + match.possMinutes.away);
  fx.result = {
    home: match.score.home,
    away: match.score.away,
    goals: match.goals.map((g) => ({ ...g, name: match.playerInfo[g.pid]?.short || '' })),
    possession: Math.round((match.possMinutes.home / totalPoss) * 100),
    shots: { ...match.stats.shots },
    aet: match.endMinute === 120,
    pens: match.shootout ? { home: match.shootout.home, away: match.shootout.away } : null,
    winner: match.winner,
  };
  // Expected goals and expected points.
  const shotEvents = matchShots(match.events);
  const xgList = (side) => shotEvents.filter((e) => e.side === side).map((e) => e.shot.xg);
  const sum = (xs) => Math.round(xs.reduce((a, b) => a + b, 0) * 100) / 100;
  const xp = expectedPoints(xgList('home'), xgList('away'));
  fx.result.xg = { home: sum(xgList('home')), away: sum(xgList('away')) };
  fx.result.xp = { home: xp.home, away: xp.away };
  // Your matches keep the full shot map: [side 0/1, minute, metres, angle, xG, outcome g/s/m, player, kind].
  if (match.userSide) fx.result.shotMap = shotEvents.map((e) => [e.side === 'home' ? 0 : 1, e.minute, e.shot.d, e.shot.a, e.shot.xg, e.type[0], e.playerId, e.shot.k]);
  shotEvents.forEach((e) => {
    const p = d.players[e.playerId];
    if (!p || isCup) return; // season shots and xG are league only, like goals
    p.stats.xg = Math.round(((p.stats.xg || 0) + e.shot.xg) * 100) / 100;
    p.stats.sh = (p.stats.sh || 0) + 1;
  });
  posTrainingAfterMatch(d, match); // 2.45: starts by position, learning on the pitch
  SIDES.forEach((side) => {
    match.appeared[side].forEach((pid) => {
      const p = d.players[pid];
      if (!p) return;
      p.stats.apps += 1;
      if (p.clubId === match.lineups[side].clubId) p.clubApps = (p.clubApps || 0) + 1;
      p.fitness = Math.round(clamp(match.fitness[pid] ?? p.fitness, 0, 100));
      const r = Math.round((match.ratings[pid] ?? 6.5) * 10) / 10;
      p.lastMatchRating = r;
      p.avgRating = Math.round(((p.avgRating * p.ratingCount + r) / (p.ratingCount + 1)) * 100) / 100;
      p.ratingCount += 1;
      p.form = [...p.form, r].slice(-5);
      p.weekMinutes += minutesPlayed(match, pid);
      p.sharp = Math.min(100, sharpOf(p) + SHARP.PER_90 * minutesPlayed(match, pid) / 90);
      p.lastPlayedDay = d.calendar.day;
    });
  });
  if (match.userSide && match.talk && match.talk[match.userSide]) {
    const dm = match.talk[match.userSide].morale;
    match.appeared[match.userSide].forEach((pid) => { const p = d.players[pid]; if (p) p.morale = clamp(p.morale + dm, 1, 100); });
  }
  if (match.motm && d.players[match.motm]) d.players[match.motm].stats.motm += 1;
  fx.result.motm = match.motm
    ? { pid: match.motm, name: match.playerInfo[match.motm].short, rating: Math.round(match.ratings[match.motm] * 10) / 10 }
    : null;
  match.goals.forEach((g) => {
    const scorer = d.players[g.pid];
    if (scorer) { if (isCup) scorer.stats.cupGoals += 1; else scorer.stats.goals += 1; }
    if (!isCup && g.assistId && d.players[g.assistId]) d.players[g.assistId].stats.assists += 1;
  });
  // Detailed stats (2.4): league matches add to each player's season line; every fixture keeps team stats, and your
  // matches keep the full box score for the match report. Built from the finished match only, so results can't change.
  const box = buildBoxScore(match);
  fx.result.ts = box.teams;
  if (match.userSide) fx.result.box = Object.fromEntries(Object.entries(box.players).map(([pid, L]) => [pid, [box.sideOf[pid] === 'home' ? 0 : 1, ...BOX_FIELDS.map((f) => L[f])]]));
  if (!isCup) {
    Object.entries(box.players).forEach(([pid, L]) => {
      const p = d.players[pid];
      if (!p || !L.min) return;
      const st = p.stats;
      st.lapps = (st.lapps || 0) + 1;
      if ((match.onMinute[pid] ?? 0) === 0) st.starts = (st.starts || 0) + 1;
      DETAIL_STATS.forEach((f) => { st[f] = Math.round(((st[f] || 0) + L[f]) * 100) / 100; });
    });
  }
  match.injuries.forEach((inj) => {
    const p = d.players[inj.pid];
    if (!p) return;
    const cut = (p.clubId === d.userClubId && d.facilities ? userFacility(d, 'medical').injuryCut : 0) + staffEffectFor(d, p.clubId, 'physio');
    p.injuryDays = Math.max(p.injuryDays, Math.max(1, Math.round(inj.days * (1 - cut))));
  });
  const ctx = runHook(d, 'onMatch', { match, fixture: fx });
  if (match.userSide) pushMatchReport(d, match, ctx);
  return fx.result;
}

/**
 * 3.0.5: the press turn up after the games people talk about (cup ties, derbies, big scores, upsets, a bad run)
 * and after every fourth league game, not after every match.
 */
export function pressWorthy(d, fx) {
  if (fx.competition && fx.competition !== 'league') return true;
  const us = fx.homeId === d.userClubId ? 'home' : 'away';
  const oppId = us === 'home' ? fx.awayId : fx.homeId;
  if (d.clubs[d.userClubId] && d.clubs[d.userClubId].rival === oppId) return true;
  const gf = fx.result[us];
  const ga = fx.result[us === 'home' ? 'away' : 'home'];
  if (Math.abs(gf - ga) >= 3) return true;
  const repGap = ((d.clubs[oppId] || {}).reputation || 0) - ((d.clubs[d.userClubId] || {}).reputation || 0);
  if ((gf > ga && repGap >= 12) || (gf < ga && repGap <= -12)) return true;
  const recent = getRecentResults(d, d.userClubId, 3).map((f) => resultLetter(f, d.userClubId));
  if (recent.length === 3 && recent.every((r) => r === 'L')) return true;
  return (fx.round || 0) % 4 === 0;
}

export function queuePostMatchPress(d, fixtureId) {
  const fx = allFixtures(d).find((f) => f.id === fixtureId);
  if (!fx || !fx.result || !involves(fx, d.userClubId)) return;
  if (!pressWorthy(d, fx)) return;
  d.press.pending = { phase: 'post', fixtureId, questions: buildPressQuestions(d, 'post', fx) };
}

export function simulateFixturesOnDay(d, day) {
  allFixtures(d).filter((f) => f.day === day && !f.result).forEach((f) => applyMatchResult(d, fixtureDetail(d, f) === 'quick' ? simulateQuickMatch(d, f) : simulateFullMatch(d, f)));
}

/**
 * How a selling club values a structured offer. Add-ons count for part of their value (they may never be paid),
 * sell-on clauses matter most for young players, and a swap player counts for more if they need his position.
 */
// 2.15: the seller's valuation lives with the negotiation system.
export { evaluateDeal };

export function canBuy(s, playerId) {
  const listing = s.market.listings.find((l) => l.playerId === playerId);
  const p = s.players[playerId];
  const club = getUserClub(s);
  if (!listing || !p) return { ok: false, reason: 'Player no longer available.' };
  if (club.playerIds.length >= CONFIG.MAX_SQUAD) return { ok: false, reason: `Squad is full (${CONFIG.MAX_SQUAD} max).` };
  if (club.budget < listing.askingPrice) return { ok: false, reason: 'Not enough budget.' };
  const wc = wageCheck(s, p.wage);
  if (!wc.ok) return { ok: false, reason: wc.reason };
  return { ok: true, price: listing.askingPrice };
}

export const instantSaleFee = (p) => round1k(p.value * 0.85);
/** Sell-on % a buying club will agree to (in exchange for 10% off the fee): bigger for young players. */
export const sellOnPctFor = (p) => (p.age <= 21 ? 30 : p.age <= 24 ? 20 : 10);

export function canSell(s, playerId) {
  const p = s.players[playerId];
  if (!p || p.clubId !== s.userClubId) return { ok: false, reason: 'Not your player.' };
  if (getUserClub(s).playerIds.length <= CONFIG.MIN_SQUAD) return { ok: false, reason: `Squad cannot drop below ${CONFIG.MIN_SQUAD}.` };
  return { ok: true, fee: instantSaleFee(p) };
}

/** Days stop at your match, the end of the season, or when you've been sacked. */
export const dayBlocked = (s) => !!(getTodayUserFixture(s) || isSeasonOver(s) || (s.manager && s.manager.sacked));

/** One day of the world: today's matches (except yours, which waits for you), then the daily systems. */
export function advanceOneDay(d) {
  finishEditingSecond(d); // 2.43: never leave the day with the second-XI editor open
  restoreFirstTeam(d, true);
  simulateFixturesOnDay(d, d.calendar.day);
  d.calendar.day += 1;
  runHook(d, 'onDay', { day: d.calendar.day });
  prepareUserTeam(d); // 2.43: matchday morning: second XI out if this competition uses it
}

export const normaliseLineup = (t) => {
  t.lineup = Array.from({ length: 11 }, (_, i) => t.lineup[i] || null);
};

export const ACTIONS = {
  NEW_GAME: (_s, { clubIndex, db, world }) => createNewGame(clubIndex, db || null, { world }),
  LOAD_STATE: (_s, { state }) => produce(state, (d) => tidyUserLineup(d)),
  // A finished state from the background worker (already a fresh copy).
  REPLACE_STATE: (_s, { state }) => state,
  /** Adds leagues to this career ({ divisions: [...] }). Their clubs are created at the start of next season. */
  ADD_LEAGUES: (s, { divisions }) => produce(s, (d) => {
    const now = activeDivs(d);
    const add = (divisions || []).filter((id) => DIVISIONS.some((x) => x.id === id) && !now.includes(id));
    if (!add.length) return;
    d.world = { key: 'custom', divisions: DIVISIONS.map((x) => x.id).filter((id) => now.includes(id) || add.includes(id)) };
    pushInbox(d, { category: 'news', title: 'New leagues next season', body: `${add.map((id) => DIVISION_NAMES[id]).join(', ')} will start at the beginning of next season. Their clubs and players will appear then.` });
  }),
  /** Full or quick results for one league ({ div, level }), or { reset: true } for the defaults. */
  SET_LEAGUE_DETAIL: (s, { div, level, reset }) => produce(s, (d) => {
    if (reset) { delete d.detail; return; }
    if (level !== 'full' && level !== 'quick') return;
    d.detail = { ...(d.detail || {}), [div]: level };
  }),
  QUIT_TO_MENU: () => null,
  /** 2.54: your club's kits ({ home, away, third }); anything missing or invalid falls back to the defaults. */
  SET_KITS: (s, { kits }) => produce(s, (d) => {
    const c = d.clubs[d.userClubId];
    const def = defaultKits(c);
    c.kits = { home: cleanKit(kits && kits.home, def.home), away: cleanKit(kits && kits.away, def.away), third: cleanKit(kits && kits.third, def.third) };
  }),
  RESET_KITS: (s) => produce(s, (d) => { delete d.clubs[d.userClubId].kits; }),

  ADVANCE_DAY: (s) => {
    if (dayBlocked(s)) return s;
    return produce(s, advanceOneDay);
  },

  // Several days on one copy of the world (copying it once per day was most of the cost). Same result as
  // pressing Continue day by day.
  ADVANCE_UNTIL_MATCH: (s, { maxDays = 21 } = {}) => {
    if (dayBlocked(s)) return s;
    return produce(s, (d) => {
      for (let i = 0; i < maxDays && !dayBlocked(d); i += 1) advanceOneDay(d);
    });
  },

  // 2.13 "Continue until…": day by day exactly like Continue, stopping at the goal, at matchday / season end
  // (dayBlocked), on deadline day, or as soon as a new message needs a reply. Capped at maxDays.
  ADVANCE_UNTIL: (s, { until = 'match', maxDays = 120 } = {}) => {
    if (dayBlocked(s)) return s;
    return produce(s, (d) => {
      const startSeason = d.calendar.season;
      const startDay = d.calendar.day;
      const pendingIds = () => d.inbox.filter((m) => m.action && m.action.status === 'pending').map((m) => m.id);
      const seen = new Set(pendingIds());
      const windowAtStart = isTransferWindow(startDay);
      for (let i = 0; i < maxDays && !dayBlocked(d); i += 1) {
        advanceOneDay(d);
        if (d.calendar.season !== startSeason) break;
        if (pendingIds().some((id) => !seen.has(id))) break;
        if (d.deadline && !d.deadline.done && d.deadline.day === d.calendar.day) break;
        if (until === 'week' && d.calendar.day - startDay >= 7) break;
        if (until === 'window' && isTransferWindow(d.calendar.day) !== windowAtStart) break;
      }
    });
  },

  COMMIT_MATCH: (s, { match }) => produce(s, (d) => {
    applyMatchResult(d, match);
    simulateFixturesOnDay(d, d.calendar.day);
    queuePostMatchPress(d, match.fixtureId);
    restoreFirstTeam(d); // 2.43
  }),

  QUICK_SIM_MATCH: (s) => {
    const f = getTodayUserFixture(s);
    if (!f || (s.manager && s.manager.sacked)) return s;
    return produce(s, (d) => {
      finishEditingSecond(d);
      simulateFixturesOnDay(d, d.calendar.day);
      queuePostMatchPress(d, f.id);
      restoreFirstTeam(d); // 2.43
    });
  },

  START_PRE_MATCH_PRESS: (s) => {
    const f = getTodayUserFixture(s);
    if (!f || s.press.pending || s.press.lastPreFixtureId === f.id) return s;
    return produce(s, (d) => {
      d.press.pending = { phase: 'pre', fixtureId: f.id, questions: buildPressQuestions(d, 'pre', f) };
      d.press.lastPreFixtureId = f.id;
    });
  },

  ANSWER_PRESS: (s, { questionId, answerId }) => {
    const pending = s.press.pending;
    const q = pending && pending.questions.find((x) => x.id === questionId);
    if (!q || q.answered) return s;
    return produce(s, (d) => {
      const dq = d.press.pending.questions.find((x) => x.id === questionId);
      const ans = dq.answers.find((a) => a.id === answerId);
      if (!ans) return;
      dq.answered = answerId;
      applyPressEffects(d, ans.effects, d.press.pending.fixtureId);
      mediaAfterAnswer(d, ans.tone); // 2.28: the press remember how you treat them
      // 3.1: a bold answer gets a follow-up from the same reporter, at most once per conference
      const pend = d.press.pending;
      if (ans.follow && !pend.followed) {
        pend.followed = true;
        const at = pend.questions.indexOf(dq) + 1;
        pend.questions.splice(at, 0, { id: `f${pend.questions.length}`, text: ans.follow.text, reporter: ans.follow.reporter, followUp: true, answers: ans.follow.answers, answered: null });
      }
    });
  },

  CLOSE_PRESS: (s, { skipped = false } = {}) => {
    if (!s.press.pending) return s;
    return produce(s, (d) => {
      const pend = d.press.pending;
      const answered = pend.questions.filter((x) => x.answered);
      if (skipped && pend.phase === 'post' && !answered.length) changeBoard(d, -1, 'skipped press conference');
      if (skipped && !answered.length) mediaSkipped(d, pend.phase); // 2.28
      if (answered.length) {
        const lines = answered.map((x) => `“${x.answers.find((a) => a.id === x.answered).label}”`);
        pushInbox(d, { category: 'press', title: `Press conference: ${pend.phase === 'pre' ? 'pre-match' : 'post-match'}`, body: `Your quotes in today's papers:\n\n${lines.join('\n')}` });
      }
      d.press.pending = null;
    });
  },

  LOAN_OUT: (s, { playerId, clubId }) => {
    const p = s.players[playerId];
    if (!loanEligibility(s, p).ok) return s;
    const dest = loanDestinations(s, p).find((x) => x.clubId === clubId);
    if (!dest) return s;
    return produce(s, (d) => {
      const pl = d.players[playerId];
      const user = getUserClub(d);
      const to = d.clubs[clubId];
      user.playerIds = user.playerIds.filter((id) => id !== playerId);
      user.tactics.lineup = user.tactics.lineup.map((id) => (id === playerId ? null : id));
      user.tactics.bench = user.tactics.bench.filter((id) => id !== playerId);
      pl.loan = { toClubId: clubId, season: d.calendar.season, day: d.calendar.day, startOvr: pl.ovr, startApps: pl.stats.apps, startGoals: pl.stats.goals, role: dest.role };
      pl.morale = clamp(pl.morale + 6, 0, 100);
      pl.benchStreak = 0;
      if (Array.isArray(pl.transfers)) pl.transfers.push({ season: d.calendar.season, day: d.calendar.day, from: user.name, to: to.name, fee: 0, loan: true });
      d.loans.out.push(playerId);
      if (d.assistant && d.assistant.keep) d.assistant.keep = d.assistant.keep.filter((id) => id !== playerId);
      logNews(d, { type: 'loan', clubId, text: `${pl.name} joins ${to.name} on loan from ${user.name} until the end of the season.` });
      pushInbox(d, { category: 'transfer', title: `${pl.name} joins ${to.name} on loan`, body: `${pl.name} will spend the rest of the season at ${to.name} (${DIVISION_NAMES[to.division || 1]}), where he'll be a regular starter.\n\nThey cover his wages, he doesn't count towards our squad size, and regular games will speed up his development. You can recall him from his profile at any time, and he returns automatically at the end of the season.` });
    });
  },

  RECALL_LOAN: (s, { playerId }) => {
    const p = s.players[playerId];
    if (!p || !p.loan || getUserClub(s).playerIds.length >= CONFIG.MAX_SQUAD || !canRecall(s, p).ok) return s;
    return produce(s, (d) => returnFromLoan(d, playerId, 'recalled'));
  },

  /** 2.19: lend a player with terms { wagePct (they pay), fee, playTime, recall, option, optionFee, length }. */
  LEND_PLAYER: (s, { playerId, clubId, terms }) => {
    const p = s.players[playerId];
    if (!loanEligibility(s, p).ok) return s;
    const dest = loanDestinations(s, p).find((x) => x.clubId === clubId);
    if (!dest) return s;
    return produce(s, (d) => { lendWithTerms(d, playerId, clubId, terms, { role: dest.role }); });
  },
  /** 2.19: ask to borrow a player { wagePct (we pay), fee, playTime, recall, option, optionFee, length }. */
  REQUEST_LOAN_IN: (s, { playerId, terms }) => produce(s, (d) => { requestLoanIn(d, playerId, terms); }),
  EXERCISE_OPTION: (s, { playerId }) => produce(s, (d) => { exerciseOption(d, playerId); }),
  END_LOAN_IN: (s, { playerId }) => produce(s, (d) => { endLoanIn(d, playerId, 'cancelled'); }),

  /** 2.20 finances: sponsors, the wage budget, bank loans. Results go to money.lastResult for the UI. */
  SIGN_SPONSOR: (s, { offerId }) => produce(s, (d) => { signSponsor(d, offerId); }),
  SET_WAGE_BUDGET: (s, { weekly }) => produce(s, (d) => { d.money.lastResult = { id: uid('fin'), ...setWageBudget(d, weekly) }; }),
  TAKE_BANK_LOAN: (s, { amount, weeks }) => produce(s, (d) => { d.money.lastResult = { id: uid('fin'), ...takeLoan(d, amount, weeks) }; }),
  REPAY_BANK_LOAN: (s, { loanId }) => produce(s, (d) => { d.money.lastResult = { id: uid('fin'), ...repayLoan(d, loanId) }; }),

  /** 2.21 training: a custom week (5 sessions) and intensity, the match-preparation focus, and unit coaches. */
  SET_TRAINING_PLAN: (s, { plan, intensity }) => produce(s, (d) => {
    if (Array.isArray(plan) && plan.length === 5 && plan.every((x) => TRAINING_SESSIONS[x])) d.training.plan = [...plan];
    if (INTENSITY[intensity]) { if (intensity === 'Normal') delete d.training.intensity; else d.training.intensity = intensity; }
  }),
  SET_PREP_FOCUS: (s, { focus }) => produce(s, (d) => { if (PREP_FOCI[focus]) { if (focus === 'None') delete d.training.prepFocus; else d.training.prepFocus = focus; } }),
  ASSIGN_COACH: (s, { personId, unit }) => produce(s, (d) => {
    const units = { ...(d.training.coachUnits || {}) };
    if (['DEF', 'MID', 'FWD'].includes(unit)) units[personId] = unit; else delete units[personId];
    if (Object.keys(units).length) d.training.coachUnits = units; else delete d.training.coachUnits;
  }),

  EDIT_CLUB: (s, { clubId, patch }) => {
    if (!s.clubs[clubId]) return s;
    return produce(s, (d) => {
      const c = d.clubs[clubId];
      const name = cleanText(patch.name, 40);
      const short = cleanText(patch.short, 4).toUpperCase();
      if (name) c.name = name;
      if (short) c.short = short;
      if (cleanColour(patch.primary)) c.primary = patch.primary;
      if (cleanColour(patch.secondary)) c.secondary = patch.secondary;
      if (Number.isFinite(Number(patch.reputation))) c.reputation = clamp(Math.round(Number(patch.reputation)), 40, 95);
    });
  },

  EDIT_PLAYER: (s, { playerId, patch }) => {
    const p0 = s.players[playerId];
    if (!p0) return s;
    return produce(s, (d) => {
      const p = d.players[playerId];
      const name = cleanText(patch.name, 40);
      if (name) p.name = name;
      if (Number.isFinite(Number(patch.age))) p.age = clamp(Math.round(Number(patch.age)), 15, 42);
      if (POSITIONS.includes(patch.position)) p.position = patch.position;
      if (Array.isArray(patch.at) && patch.at.length === ATTRS.length) p.at = patch.at.map((v) => clamp(Math.round(Number(v) || 1), 1, 20));
      if (Array.isArray(patch.atx) && patch.atx.length === ATTRS.length) p.atx = patch.atx.map((v) => (Number.isFinite(Number(v)) && v !== null ? clamp(Math.round(Number(v)), 1, 99) : null)); // 2.42
      p.ovr = clamp(ovrFromAttrs(p.at, p.position), 25, 99);
      if (Number.isFinite(Number(patch.potential))) p.potential = clamp(Math.round(Number(patch.potential)), 25, 99);
      p.potential = Math.max(p.potential, p.ovr);
      p.value = calcMarketValue(p);
      if (p.clubId !== d.userClubId) p.wage = calcWage(p);
      if (d.scouting) d.scouting.knownPlayers[p.id] = true;
      if (p.clubId === d.userClubId) tidyUserLineup(d);
      else if (p.clubId && d.clubs[p.clubId]) {
        const c = d.clubs[p.clubId];
        const sel = autoSelectLineup(getSquad(d, c.id), c.tactics.formation);
        c.tactics.lineup = sel.lineup;
        c.tactics.bench = sel.bench;
      }
    });
  },

  ADD_PLAYER: (s, { clubId, position }) => {
    const c = s.clubs[clubId];
    if (!c || c.playerIds.length >= CONFIG.MAX_SQUAD || !POSITIONS.includes(position)) return s;
    return produce(s, (d) => {
      const p = generatePlayer({ position, base: clubBaseRating(d.clubs[clubId].reputation), clubId: null, ageRange: [20, 28] });
      p.name = 'New Player';
      d.players[p.id] = p;
      addPlayerToClub(d, p.id, clubId);
      if (d.scouting) d.scouting.knownPlayers[p.id] = true;
      d.editorLastAdded = p.id;
      if (clubId === d.userClubId) tidyUserLineup(d);
    });
  },

  DELETE_PLAYER: (s, { playerId }) => {
    const p = s.players[playerId];
    if (!p || !p.clubId || p.loan) return s;
    const c = s.clubs[p.clubId];
    const min = c.id === s.userClubId ? CONFIG.MIN_SQUAD : CONFIG.AI_MIN_SQUAD;
    if (c.playerIds.length <= min) return s;
    return produce(s, (d) => {
      removePlayerFromClub(d, playerId);
      d.market.listings = d.market.listings.filter((l) => l.playerId !== playerId);
      if (d.scouting) d.scouting.shortlist = d.scouting.shortlist.filter((id) => id !== playerId);
      delete d.players[playerId];
      if (c.id === d.userClubId) tidyUserLineup(d);
      else {
        const club = d.clubs[c.id];
        const sel = autoSelectLineup(getSquad(d, club.id), club.tactics.formation);
        club.tactics.lineup = sel.lineup;
        club.tactics.bench = sel.bench;
      }
    });
  },

  REFRESH_PLAYER_DETAILS: (s, { db }) => produce(s, (d) => { // 2.46.3
    const r = refreshPlayerDetails(d, db);
    pushInbox(d, { category: 'club', title: 'Player details updated', body: `${r.updated} players had their positions, nationality or attributes updated from the database. Ratings, form, contracts and progress are unchanged.` });
  }),
  IMPORT_DATABASE: (s, { db, squads }) => produce(s, (d) => {
    const r = applyDatabase(d, db, { squads: !!squads });
    pushInbox(d, { category: 'news', title: 'Custom database imported', body: `Updated ${r.clubs} club${r.clubs === 1 ? '' : 's'}${squads ? ` and ${r.players} player${r.players === 1 ? '' : 's'}` : ''}.` });
  }),

  SET_ROLE: (s, { index, role }) => produce(s, (d) => {
    const t = getUserClub(d).tactics;
    const slot = FORMATIONS[t.formation][index];
    if (!slot || !ROLES[role] || !ROLES[role].dpos.includes(slotDpos(slot))) return;
    t.roles = Array.from({ length: 11 }, (_, i) => (t.roles && t.roles[i]) || null);
    if (!t.famMap) initFamMap(t, typeof t.fam === 'number' ? t.fam : 100);
    if (t.roles[index] !== role) {
      t.roles[index] = role;
      t.duties = Array.from({ length: 11 }, (_, i) => (t.duties && t.duties[i]) || null);
      if (t.duties[index] && !ROLE_META[role].duties.includes(t.duties[index])) t.duties[index] = null;
      recomputeFam(t);
    }
  }),

  SET_DUTY: (s, { index, duty }) => produce(s, (d) => {
    const t = getUserClub(d).tactics;
    if (!FORMATIONS[t.formation][index] || !ROLE_META[slotRole(t, index)].duties.includes(duty)) return;
    t.duties = Array.from({ length: 11 }, (_, i) => (t.duties && t.duties[i]) || null);
    t.duties[index] = duty;
  }),

  /** One individual instruction for one of your players (value 'Normal' or null clears it; key 'mark' takes a player id). */
  SET_PLAYER_INSTRUCTION: (s, { playerId, key, value }) => produce(s, (d) => {
    const p = d.players[playerId];
    if (!p || p.clubId !== d.userClubId) return;
    if (key !== 'mark' && key !== 'clear' && !(PI_DEFS[key] && PI_DEFS[key].options.includes(value))) return;
    const t = getUserClub(d).tactics;
    t.pi = { ...(t.pi || {}) };
    if (key === 'clear') { delete t.pi[playerId]; return; }
    const x = { ...(t.pi[playerId] || {}) };
    if (!value || value === 'Normal') delete x[key]; else x[key] = value;
    if (Object.keys(x).length) t.pi[playerId] = x; else delete t.pi[playerId];
  }),

  /** Set-piece routines and takers (payload: any of corners, forward, marking, cornerTaker, fkTaker, penTaker). */
  SET_SET_PIECES: (s, patch) => produce(s, (d) => {
    const t = getUserClub(d).tactics;
    const next = { ...spOf(t) };
    Object.entries(patch || {}).forEach(([k, v]) => {
      if (k === 'corners' && CORNER_ROUTINES[v]) next.corners = v;
      if (k === 'forward' && SP_FORWARD[v]) next.forward = v;
      if (k === 'marking' && SP_MARKING[v]) next.marking = v;
      if (k === 'fk' && FK_ROUTINES[v]) next.fk = v; // 2.27
      if (Object.values(SP_TAKER_KEY).includes(k)) next[k] = v && d.players[v] && d.players[v].clubId === d.userClubId ? v : null;
    });
    t.setPieces = next;
  }),

  SET_INSTRUCTION: (s, { key, value }) => produce(s, (d) => {
    const t = getUserClub(d).tactics;
    if (!INSTRUCTIONS[key] || !INSTRUCTIONS[key].options[value]) return;
    const cur = { ...DEFAULT_INSTR, ...(t.instr || {}) };
    if (cur[key] === value) return;
    if (!t.famMap) initFamMap(t, typeof t.fam === 'number' ? t.fam : 100);
    t.instr = { ...cur, [key]: value };
    recomputeFam(t);
  }),

  SET_CAPTAINS: (s, { captain, vice }) => produce(s, (d) => {
    const club = getUserClub(d);
    const ok = (id) => id && d.players[id] && d.players[id].clubId === club.id;
    const prev = club.tactics.captain;
    if (captain !== undefined) club.tactics.captain = ok(captain) ? captain : null;
    if (vice !== undefined) club.tactics.vice = ok(vice) && vice !== club.tactics.captain ? vice : null;
    if (captain && captain !== prev) {
      const p = d.players[captain];
      if (p) p.morale = clamp(p.morale + 8, 1, 100);
      const old = prev && d.players[prev];
      if (old && old.clubId === club.id) old.morale = clamp(old.morale - (old.pers && old.pers[PERS.temp] <= 6 ? 12 : 6), 1, 100);
    }
  }),

  TAKE_JOB: (s, { clubId, messageId }) => {
    if (!s.clubs[clubId] || clubId === s.userClubId) return s;
    const sacked = !!(s.manager && s.manager.sacked);
    if (sacked && !s.manager.sacked.offers.includes(clubId)) return s;
    return produce(s, (d) => {
      if (messageId) { const msg = d.inbox.find((x) => x.id === messageId); if (msg && msg.action) { msg.action.status = 'accepted'; msg.read = true; } }
      d.inbox.forEach((x) => { if (x.action && x.action.kind === 'jobOffer' && x.action.status === 'pending' && x.id !== messageId) x.action.status = 'expired'; });
      switchClub(d, clubId, sacked ? 'sacked' : 'moved');
    });
  },

  DECLINE_JOB: (s, { messageId }) => produce(s, (d) => {
    const msg = d.inbox.find((x) => x.id === messageId);
    if (msg && msg.action && msg.action.status === 'pending') { msg.action.status = 'declined'; msg.read = true; }
    d.board.confidence = clamp(d.board.confidence + 2, 0, 100); // loyalty noticed
  }),

  CLOSE_AWARDS: (s) => produce(s, (d) => { if (d.awards) d.awards.ceremony = null; }),
  CLOSE_REVIEW: (s) => produce(s, (d) => { delete d.reviewPending; }), // 2.34

  /**
   * Hire someone into a post ({ personId, role, years }). Free agents need a free post and a fair wage; staff at
   * another club also need a step up for them and compensation for their club. The answer arrives as a message.
   */
  HIRE_STAFF: (s, { personId, role, years = 2 }) => {
    const person = s.people && s.people[personId];
    const club = getUserClub(s);
    if (!person || !STAFF_ROLES[role] || person.clubId === club.id) return s;
    const full = staffInRole(s, club.id, role).length >= STAFF_ROLES[role].slots;
    const fee = person.clubId ? staffCompensation(person) : 0;
    const wage = Math.round(staffDemand(person, role, club) * traitFx.wage(person) / M(50)) * M(50); // 2.29
    return produce(s, (d) => {
      const p = d.people[personId];
      const user = getUserClub(d);
      const answer = staffWouldJoin(d, p, user);
      let body;
      if (full) body = `There is no free ${STAFF_ROLES[role].label} post. Release someone first.`;
      else if (!answer.ok) body = answer.reason;
      else if (user.budget < fee) body = `${d.clubs[p.clubId].name} want ${formatMoney(fee)} compensation and we can't afford it.`;
      if (body) { pushInbox(d, { category: 'board', title: `${p.name} won't join`, body, ref: { staffId: p.id } }); return; }
      const from = p.clubId ? d.clubs[p.clubId] : null;
      if (from) { user.budget -= fee; book(d, 'staff', -fee); from.budget += fee; removeFromClub(d, p); }
      p.wage = wage;
      addToClub(d, p, user.id, role, clamp(years, 1, 4));
      syncScouts(d);
      pushInbox(d, { category: 'board', title: `${STAFF_ROLES[role].label} appointed: ${p.name}`, body: `${p.name} (${starText(ratingStars(roleRating(p, role)))}) joins as ${STAFF_ROLES[role].label} on ${formatMoney(wage)}/week until the end of season ${p.contractEnd}.${from ? ` We paid ${from.name} ${formatMoney(fee)} in compensation.` : ''}\n\nEffect: ${staffEffectText(role, roleRating(p, role))}.`, ref: { staffId: p.id } });
      if (from) logNews(d, { type: 'staff', clubId: user.id, text: `${user.name} appoint ${p.name} as ${STAFF_ROLES[role].label}, from ${from.name}.` });
    });
  },

  /** Let a member of staff go, paying off half of what's left of their contract. */
  RELEASE_STAFF: (s, { personId }) => {
    const person = s.people && s.people[personId];
    if (!person || person.clubId !== s.userClubId) return s;
    const payoff = staffPayoff(s, person);
    return produce(s, (d) => {
      const p = d.people[personId];
      getUserClub(d).budget -= payoff;
      book(d, 'staff', -payoff);
      removeFromClub(d, p);
      syncScouts(d);
      pushInbox(d, { category: 'board', title: `${p.name} released`, body: `${STAFF_ROLES[p.role].label} ${p.name} has left the club${payoff ? ` with ${formatMoney(payoff)} compensation` : ''}.`, ref: { staffId: p.id } });
    });
  },

  /** New contract for one of your staff ({ personId, years }) at what they ask now. */
  RENEW_STAFF: (s, { personId, years = 2 }) => {
    const person = s.people && s.people[personId];
    if (!person || person.clubId !== s.userClubId) return s;
    return produce(s, (d) => {
      const p = d.people[personId];
      const user = getUserClub(d);
      // 2.29: personalities change the price; an unsettled member of staff wants 20% more to stay.
      p.wage = Math.round(Math.max(p.wage, staffDemand(p, p.role, user) * traitFx.wage(p)) * (p.unsettled ? 1.2 : 1) / M(50)) * M(50);
      delete p.unsettled;
      p.contractEnd = d.calendar.season + clamp(years, 1, 4);
      pushInbox(d, { category: 'board', title: `${p.name} signs a new contract`, body: `${p.name} stays as ${STAFF_ROLES[p.role].label} until the end of season ${p.contractEnd}, on ${formatMoney(p.wage)}/week.`, ref: { staffId: p.id } });
    });
  },

  /** 2.15: a bid for a player at another club opens (or continues) talks; the club replies in 1-3 days.
   * Free agents still sign on the spot if the package is good enough. */
  MAKE_DEAL: (s, { playerId, fee, addOn, sellOnPct, swapId }) => {
    const p = s.players[playerId];
    const club = getUserClub(s);
    if (!p || p.clubId === s.userClubId || p.loan || !(fee >= 0) || club.budget < fee) return s;
    if (p.clubId) {
      if (!canBid(s, p).ok) return s;
      return produce(s, (d) => {
        const neg = sendBid(d, playerId, { fee, addOn, sellOnPct, swapId });
        if (neg) d.scouting.lastOffer = { id: uid('offer'), playerId, name: p.name, clubName: d.clubs[p.clubId].name, pending: true, replyDay: neg.replyDay, bid: fee };
      });
    }
    // 2.16: free agents go straight to personal terms with their agent.
    if (!canBid(s, p).ok) return s;
    return produce(s, (d) => { startFreeAgentTalks(d, playerId); });
  },

  /** 2.17: after a failed medical: choice 'sign' | 'cut' | 'pull'. */
  MEDICAL_DECISION: (s, { negId, choice }) => produce(s, (d) => { medicalDecision(d, negId, choice); }),

  /** 2.16: propose personal terms ({ wage, years, role, bonus, agentFee }); the agent replies at once. */
  PROPOSE_TERMS: (s, { negId, ...terms }) => produce(s, (d) => { proposeTerms(d, negId, terms); }),

  /** 2.15: accept the selling club's counter-offer (the deal completes now). */
  ACCEPT_COUNTER: (s, { negId }) => produce(s, (d) => { acceptCounter(d, negId); }),
  /** 2.15: walk away from talks. */
  WITHDRAW_TALKS: (s, { negId }) => produce(s, (d) => { withdrawTalks(d, negId); }),

  START_NEW_SEASON: (s) => {
    if (!isSeasonOver(s)) return s;
    return produce(s, (d) => {
      const tables = Object.fromEntries(activeDivs(d).map((div) => [div, computeTable(d, div)]));
      const userDiv = userDivision(d);
      const table = tables[userDiv];
      const scorer = getTopScorers(d, 1, userDiv)[0];
      const userPos = table.findIndex((r) => r.clubId === d.userClubId) + 1;
      const relegated = [];
      const promoted = [];
      const moves = [];
      // Every pair of neighbouring tiers in each nation swaps its bottom and top clubs (worked out from the final
      // tables first, then applied, so a middle tier can lose and gain clubs at the same time).
      LEAGUE_NATIONS.forEach((nat) => {
        nationDivs(nat).forEach((topId) => {
          const low = divBelow(topId);
          if (!low) return;
          const played = (tables[low] || []).some((r) => r.p > 0) && (tables[topId] || []).some((r) => r.p > 0);
          if (!played) return;
          const places = promotionPlaces(tables[topId].length, tables[low].length);
          const down = tables[topId].slice(-places).map((r) => r.clubId);
          const up = tables[low].slice(0, places).map((r) => r.clubId);
          relegated.push(...down);
          promoted.push(...up);
          moves.push({ top: topId, low, down, up });
        });
      });
      const hasD2 = moves.length > 0;
      const movement = d.userClubId && promoted.includes(d.userClubId) ? 'promoted' : relegated.includes(d.userClubId) ? 'relegated' : null;
      d.history.push({
        season: d.calendar.season,
        division: userDiv,
        champion: table[0].name,
        userPosition: userPos,
        userPoints: table[userPos - 1].pts,
        topScorer: scorer ? `${scorer.name} (${scorer.stats.goals})` : '—',
        movement,
        club: getUserClub(d).name,
        cupWon: !!(d.cup && d.cup.winnerId && d.cup.winnerId === d.userClubId),
        cupWinner: d.cup && d.cup.winnerId && d.clubs[d.cup.winnerId] ? d.clubs[d.cup.winnerId].name : null,
      });
      beginReview(d, { table, userPos, expectation: boardExpectation(d) }); // 2.34: while this season's stats are still here
      runHook(d, 'onSeasonEnd', { table, tables, promoted, relegated });
      // Reputation follows results, so successful clubs (and their boards) grow more ambitious.
      const repBefore = {};
      Object.values(d.clubs).forEach((c) => { const n = divNation(c.division || 1); repBefore[n] = (repBefore[n] || 0) + (c.reputation || 50); });
      activeDivs(d).forEach((dv) => {
        const t = tables[dv] || [];
        t.forEach((row, i) => {
          const c = d.clubs[row.clubId];
          let delta;
          if (divTier(dv) === 1) delta = i === 0 ? 3 : i < 3 ? 2 : i < t.length / 2 ? 1 : relegated.includes(c.id) ? -4 : 0;
          else delta = promoted.includes(c.id) ? 4 : relegated.includes(c.id) ? -3 : i < t.length / 2 ? 1 : -1;
          c.reputation = clamp((c.reputation || 50) + delta, 40, 92);
        });
      });
      // 2.5: reputation moves with results but doesn't drift up overall. Any net rise in a nation is taken back one
      // point at a time from its most famous clubs (which also stops the top end creeping towards the cap).
      Object.keys(repBefore).forEach((n) => {
        const clubs = Object.values(d.clubs).filter((c) => divNation(c.division || 1) === n).sort((a, b) => b.reputation - a.reputation);
        let excess = clubs.reduce((t, c) => t + c.reputation, 0) - repBefore[n];
        for (let i = 0; excess > 0 && clubs.length; i = (i + 1) % clubs.length) {
          if (clubs[i].reputation > 40) { clubs[i].reputation -= 1; excess -= 1; } else if (clubs.every((c) => c.reputation <= 40)) break;
        }
      });
      moves.forEach((mv) => {
        mv.down.forEach((id) => { d.clubs[id].division = mv.low; });
        mv.up.forEach((id) => { d.clubs[id].division = mv.top; });
        logNews(d, { type: 'league', clubId: tables[mv.top][0].clubId, text: `${tables[mv.top][0].name} are ${DIVISION_NAMES[mv.top]} champions. Promoted: ${mv.up.map((id) => d.clubs[id].name).join(' & ')}. Relegated: ${mv.down.map((id) => d.clubs[id].name).join(' & ')}.` });
      });
      if (hasD2) {
        const newDiv = getUserClub(d).division || 1;
        if (movement === 'promoted') pushInbox(d, { category: 'board', title: `🎉 Promoted to the ${DIVISION_NAMES[newDiv]}!`, body: `We finished ${ordinal(userPos)} in ${DIVISION_NAMES[userDiv]} and will play ${divTier(newDiv) === 1 ? 'top-flight football' : `in the ${DIVISION_NAMES[newDiv]}`} next season. The board is thrilled.` });
        if (movement === 'relegated') pushInbox(d, { category: 'board', title: `Relegated to ${DIVISION_NAMES[newDiv]}`, body: `Finishing ${ordinal(userPos)} means we drop into ${DIVISION_NAMES[newDiv]}. The board expects an immediate push for promotion.` });
      }
      finishReview(d, { promoted, relegated }); // 2.34
      const prevDay = d.calendar.day;
      d.calendar.season += 1;
      d.calendar.day = 1;
      Object.values(d.players).forEach((p) => {
        p.stats = emptyStats();
        p.avgRating = 0;
        p.ratingCount = 0;
      });
      const listed = new Set(d.market.listings.map((l) => l.playerId));
      Object.values(d.players).forEach((p) => { if (!p.clubId && !listed.has(p.id)) delete d.players[p.id]; });
      ensureSecondDivision(d);
      d.fixtures = createSeasonFixtures(d, d.calendar.season);
      runAiYouthIntake(d);
      topUpAISquads(d);
      refreshMarket(d, true);
      runHook(d, 'onSeasonStart', { prevDay });
      const u = getUserClub(d);
      normaliseLineup(u.tactics);
      pushInbox(d, {
        category: 'board',
        title: `Season ${d.calendar.season} begins`,
        body: `${table[0].name} were last season's ${DIVISION_NAMES[userDiv]} champions. We finished ${ordinal(userPos)}.\n\nThis season we play in the ${DIVISION_NAMES[u.division || 1]}. The board expects us to ${boardExpectation(d).text}.\n\nBudget: ${formatMoney(u.budget)}. Players have aged a year — check the squad for development and expiring contracts.`,
      });
    });
  },

  SET_TACTICS: (s, patch) => produce(s, (d) => {
    const t = getUserClub(d).tactics;
    if (!t.famMap) initFamMap(t, typeof t.fam === 'number' ? t.fam : 100);
    if (patch.formation && patch.formation !== t.formation) {
      // Remember the roles used in each formation, so switching back restores them too.
      t.rolesByFormation = { ...(t.rolesByFormation || {}), [t.formation]: (t.roles || []).slice() };
      t.roles = ((t.rolesByFormation || {})[patch.formation] || []).slice();
      t.dutiesByFormation = { ...(t.dutiesByFormation || {}), [t.formation]: (t.duties || []).slice() };
      t.duties = ((t.dutiesByFormation || {})[patch.formation] || []).slice();
    }
    ['formation', 'mentality', 'pressing'].forEach((k) => { if (patch[k]) t[k] = patch[k]; });
    normaliseLineup(t);
    recomputeFam(t);
  }),

  // 2.27: tactical styles, tactic slots, match plans and opposition instructions.
  APPLY_STYLE: (s, { style }) => produce(s, (d) => {
    const st = STYLES[style];
    if (!st) return;
    const t = getUserClub(d).tactics;
    if (!t.famMap) initFamMap(t, typeof t.fam === 'number' ? t.fam : 100);
    t.mentality = st.mentality; t.pressing = st.pressing; t.instr = { ...DEFAULT_INSTR, ...st.instr };
    recomputeFam(t);
  }),
  SAVE_TACTIC_SLOT: (s, { slot, name }) => produce(s, (d) => {
    if (!TACTIC_SLOTS.includes(slot)) return;
    const t = getUserClub(d).tactics;
    const snap = JSON.parse(JSON.stringify({ formation: t.formation, mentality: t.mentality, pressing: t.pressing, instr: t.instr || {}, roles: t.roles || [], duties: t.duties || [], pi: t.pi || {}, setPieces: t.setPieces || {} }));
    t.slots = { ...(t.slots || {}), [slot]: { name: String(name || `Tactic ${slot}`).slice(0, 24), saved: d.calendar.day, season: d.calendar.season, ...snap } };
  }),
  LOAD_TACTIC_SLOT: (s, { slot }) => produce(s, (d) => {
    const t = getUserClub(d).tactics;
    const x = t.slots && t.slots[slot];
    if (!x || !FORMATIONS[x.formation]) return;
    if (!t.famMap) initFamMap(t, typeof t.fam === 'number' ? t.fam : 100);
    if (x.formation !== t.formation) {
      t.rolesByFormation = { ...(t.rolesByFormation || {}), [t.formation]: (t.roles || []).slice() };
      t.dutiesByFormation = { ...(t.dutiesByFormation || {}), [t.formation]: (t.duties || []).slice() };
    }
    t.formation = x.formation; t.mentality = x.mentality; t.pressing = x.pressing;
    t.instr = { ...x.instr }; t.roles = (x.roles || []).slice(); t.duties = (x.duties || []).slice();
    // Player instructions only for players still at the club; set pieces as saved.
    t.pi = Object.fromEntries(Object.entries(x.pi || {}).filter(([pid]) => d.players[pid] && d.players[pid].clubId === d.userClubId));
    t.setPieces = { ...x.setPieces };
    t.activeSlot = slot;
    normaliseLineup(t);
    recomputeFam(t);
  }),
  SET_MATCH_PLANS: (s, { plans }) => produce(s, (d) => {
    const t = getUserClub(d).tactics;
    const ok = (Array.isArray(plans) ? plans : []).filter((x) => PLAN_WHEN[x.when] && PLAN_DO[x.do] && x.from >= 1 && x.from <= 89).slice(0, 3)
      .map((x) => ({ when: x.when, do: x.do, from: Math.round(x.from) }));
    if (ok.length) t.plans = ok; else delete t.plans;
  }),
  SET_OPP_INSTRUCTION: (s, { playerId, kind }) => produce(s, (d) => {
    const t = getUserClub(d).tactics;
    const p = d.players[playerId];
    if (!p || p.clubId === d.userClubId) return;
    const oi = { ...(t.oi || {}) };
    if (kind && OI_DEFS[kind]) oi[playerId] = kind; else delete oi[playerId];
    // Keep it to the players of one opponent at a time: drop instructions on players of other clubs.
    Object.keys(oi).forEach((pid) => { if (!d.players[pid] || d.players[pid].clubId !== p.clubId) delete oi[pid]; });
    if (Object.keys(oi).length) t.oi = oi; else delete t.oi;
  }),

  SET_LINEUP_SLOT: (s, { index, playerId }) => produce(s, (d) => {
    const t = getUserClub(d).tactics;
    normaliseLineup(t);
    const prev = t.lineup[index];
    if (!playerId) { t.lineup[index] = null; return; }
    const otherIdx = t.lineup.indexOf(playerId);
    const benchIdx = t.bench.indexOf(playerId);
    if (otherIdx >= 0) t.lineup[otherIdx] = prev;
    if (benchIdx >= 0) {
      if (prev) t.bench[benchIdx] = prev;
      else t.bench.splice(benchIdx, 1);
    }
    t.lineup[index] = playerId;
  }),

  SET_BENCH_SLOT: (s, { index, playerId }) => produce(s, (d) => {
    const t = getUserClub(d).tactics;
    normaliseLineup(t);
    const prev = t.bench[index] || null;
    if (!playerId) { t.bench.splice(index, 1); return; }
    const li = t.lineup.indexOf(playerId);
    if (li >= 0) t.lineup[li] = prev;
    const bi = t.bench.indexOf(playerId);
    if (bi >= 0) t.bench[bi] = li >= 0 ? null : prev;
    t.bench[index] = playerId;
    t.bench = t.bench.filter(Boolean).slice(0, CONFIG.BENCH_SIZE);
  }),

  // 2.43 second XI: edit it on the Tactics screen, pick one automatically, choose its competitions, or switch
  // today's match between the two teams.
  EDIT_TEAM: (s, { team }) => produce(s, (d) => editTeam(d, team)),
  PICK_ROTATION_XI: (s) => produce(s, (d) => {
    const t = getUserClub(d).tactics;
    if (t.editing !== 'second') editTeam(d, 'second');
    const first = (t.editStash && t.editStash.lineup) || [];
    const firstTeam = (t.firstSaved && t.firstSaved.lineup) || first;
    const sel = rotationXI(d, firstTeam);
    t.lineup = sel.lineup; t.bench = sel.bench;
  }),
  SET_TEAM_RULE: (s, { kind, team }) => produce(s, (d) => {
    if (!TEAM_KINDS.includes(kind) || !['first', 'second'].includes(team)) return;
    const t = getUserClub(d).tactics;
    t.teamRules = { ...(t.teamRules || {}), [kind]: team };
  }),
  SWAP_TODAY_TEAM: (s, { team }) => produce(s, (d) => swapTodayTeam(d, team)),

  AUTO_PICK: (s) => produce(s, (d) => {
    const club = getUserClub(d);
    const sel = autoSelectLineup(getSquad(d, club.id), club.tactics.formation, club.tactics.roles || []);
    club.tactics.lineup = sel.lineup;
    club.tactics.bench = sel.bench;
  }),

  BUY_PLAYER: (s, { playerId }) => {
    const check = canBuy(s, playerId);
    if (!check.ok) return s;
    return produce(s, (d) => {
      const p = d.players[playerId];
      const fromName = p.clubId ? d.clubs[p.clubId].name : 'free agency';
      transferPlayer(d, playerId, d.userClubId, check.price);
      p.contractYears = 3;
      pushInbox(d, { category: 'transfer', title: `Signed: ${p.name}`, body: `${p.name} (${p.dpos || p.position}, ${p.ovr} OVR) joins from ${fromName} for ${formatMoney(check.price)} on a 3-year deal worth ${formatMoney(p.wage)}/week.` });
    });
  },

  SELL_PLAYER: (s, { playerId }) => {
    const check = canSell(s, playerId);
    if (!check.ok) return s;
    return produce(s, (d) => {
      const p = d.players[playerId];
      const buyers = Object.values(d.clubs).filter((c) => c.id !== d.userClubId).sort((a, b) => b.budget - a.budget);
      const buyer = buyers.find((c) => c.budget >= check.fee) || buyers[0];
      transferPlayer(d, playerId, buyer.id, check.fee);
      pushInbox(d, { category: 'transfer', title: `Sold: ${p.name}`, body: `${p.name} has joined ${buyer.name} for ${formatMoney(check.fee)}.` });
    });
  },

  /** 2.18: accepting starts a one-day completion (his terms, their medical); declining can upset him. */
  RESPOND_OFFER: (s, { messageId, accept, sellOn }) => produce(s, (d) => {
    const msg = d.inbox.find((x) => x.id === messageId);
    if (!msg || !msg.action) return;
    const p = d.players[msg.action.playerId];
    if (accept) acceptBid(d, messageId, { sellOn, sellOnPct: p ? sellOnPctFor(p) : 0 });
    else declineBid(d, messageId);
  }),

  /** 2.18: counter a bid with { fee, sellOnPct, addOn }; the buyer replies the next day. */
  SALE_COUNTER: (s, { messageId, fee, sellOnPct, addOn }) => produce(s, (d) => { counterBid(d, messageId, { fee, sellOnPct, addOn }); }),
  /** Old one-click "ask for 20% more", kept for compatibility: now a counter-offer. */
  NEGOTIATE_OFFER: (s, { messageId }) => produce(s, (d) => {
    const msg = d.inbox.find((x) => x.id === messageId);
    if (msg && msg.action) counterBid(d, messageId, { fee: round1k(msg.action.fee * 1.2) });
  }),
  /** 2.18: tell clubs he's available; up to two more may bid. */
  INVITE_OFFERS: (s, { playerId }) => produce(s, (d) => { d.contracts.lastResult = { id: uid('inv'), kind: 'invite', ...inviteOffers(d, playerId) }; }),

  OFFER_CONTRACT: (s, { playerId, wage, years, role }) => {
    const p = s.players[playerId];
    if (!p || p.clubId !== s.userClubId || !(wage > 0) || !(years >= 1 && years <= 5) || !SQUAD_ROLES.includes(role)) return s;
    return produce(s, (d) => {
      const pl = d.players[playerId];
      const c = pl.contract;
      const { season, day } = d.calendar;
      const result = (outcome, text, required) => { d.contracts.lastResult = { id: uid('neg'), kind: 'contract', playerId, outcome, text, required }; };
      const wc = wageCheck(d, wage - pl.wage); // 2.20: the board's wage budget
      if (!wc.ok) { result('refused', wc.reason, 0); return; }
      if (c.cooldownSeason === season && day < c.cooldownDay) {
        result('refused', `${pl.name}'s agent won't take your calls until ${gameDate(season, c.cooldownDay)} after the last offer.`, 0);
        return;
      }
      const required = contractDemand(pl, years, role);
      c.lastOfferSeason = season;
      c.lastOfferDay = day;
      if (wage >= required) {
        pl.wage = round50(wage);
        pl.contractYears = years;
        pl.squadRole = role;
        pl.contract = { ...defaultContract(), lastOfferSeason: season, lastOfferDay: day, signedSeason: season }; // 3.2.3: signedSeason
        pl.morale = clamp(pl.morale + 10, 1, 100);
        pl.value = calcMarketValue(pl);
        pushInbox(d, { category: 'contract', title: `${pl.name} signs a new contract`, body: `${pl.name} has agreed a ${years}-year deal worth ${formatMoney(pl.wage)}/week as a ${role}.` });
        result('accepted', `${pl.name} accepts! ${years}-year deal at ${formatMoney(pl.wage)}/week as a ${role}.`, required);
        return;
      }
      const ratio = wage / required;
      c.rejections += 1;
      c.demandWage = required;
      if (c.status === 'content') c.status = 'demanding';
      if (ratio >= 0.85) {
        pl.morale = clamp(pl.morale - 3, 1, 100);
        c.unhappyWeeks += 1;
        result('rejected', `${pl.name} rejects the offer. His agent says he'd sign for around ${formatMoney(required)}/week on these terms.`, required);
      } else {
        pl.morale = clamp(pl.morale - 8, 1, 100);
        c.unhappyWeeks += 2;
        c.cooldownSeason = season;
        c.cooldownDay = day + 7;
        result('insulted', `${pl.name} is insulted by the lowball offer and refuses to talk for a week.`, required);
      }
      if (c.unhappyWeeks >= CONFIG.CONTRACT_UNHAPPY_WEEKS && c.status !== 'transferRequest') {
        c.status = 'transferRequest';
        pushInbox(d, { category: 'contract', title: `${pl.name} hands in a transfer request`, body: `After failed contract talks, ${pl.name} has asked to leave. You can still win him back with an improved offer.`, action: { kind: 'contractDemand', playerId } });
      }
    });
  },

  UPGRADE_ACADEMY: (s) => {
    const level = s.academy.level;
    const cost = ACADEMY_LEVELS[level].upgradeCost;
    if (!cost || getUserClub(s).budget < cost) return s;
    return produce(s, (d) => {
      getUserClub(d).budget -= cost;
      book(d, 'building', -cost);
      d.academy.level += 1;
      const next = ACADEMY_LEVELS[d.academy.level];
      pushInbox(d, { category: 'academy', title: `Academy upgraded to level ${d.academy.level}`, body: `Our academy is now rated "${next.label}". Expect better prospects and faster development. Weekly running costs are now ${formatMoney(next.upkeep)}.` });
    });
  },

  RUN_YOUTH_TRIAL: (s) => {
    const a = s.academy;
    if (s.calendar.day < a.trialReadyDay || a.prospects.length >= academyCapacity(a) || getUserClub(s).budget < CONFIG.YOUTH_TRIAL_COST) return s;
    return produce(s, (d) => {
      getUserClub(d).budget -= CONFIG.YOUTH_TRIAL_COST;
      book(d, 'facilities', -CONFIG.YOUTH_TRIAL_COST);
      youthIntake(d, 'trial');
      d.academy.trialReadyDay = d.calendar.day + CONFIG.YOUTH_TRIAL_COOLDOWN;
    });
  },

  PROMOTE_PROSPECT: (s, { prospectId }) => {
    const pr = s.academy.prospects.find((p) => p.id === prospectId);
    if (!pr || pr.age < CONFIG.YOUTH_MIN_PROMOTE_AGE || getUserClub(s).playerIds.length >= CONFIG.MAX_SQUAD) return s;
    return produce(s, (d) => {
      const src = d.academy.prospects.find((p) => p.id === prospectId);
      d.academy.prospects = d.academy.prospects.filter((p) => p.id !== prospectId);
      const p = {
        id: src.id, name: src.name, age: src.age, position: src.position, ovr: src.ovr, potential: src.potential,
        fitness: 100, morale: 78, contractYears: 3, clubId: null, number: 0, injuryDays: 0, value: 0,
        wage: youthWage(src.ovr), ...newPlayerFields(), homegrown: true,
        ...(src.nation ? { nation: src.nation } : {}), ...(Array.isArray(src.pers) ? { pers: src.pers.slice() } : {}),
      };
      p.value = calcMarketValue(p);
      d.players[p.id] = p;
      addPlayerToClub(d, p.id, d.userClubId);
      p.transfers.push({ season: d.calendar.season, day: d.calendar.day, from: 'Youth academy', to: getUserClub(d).name, fee: 0 });
      recordGraduate(d, p);
      pushInbox(d, { category: 'academy', title: `${p.name} promoted to the first team`, body: `${p.name} (${p.position}, ${p.ovr} OVR, potential ${p.potential}) joins the senior squad wearing #${p.number} on a 3-year youth contract worth ${formatMoney(p.wage)}/week.` });
    });
  },

  RELEASE_PROSPECT: (s, { prospectId }) => produce(s, (d) => {
    d.academy.prospects = d.academy.prospects.filter((p) => p.id !== prospectId);
    (d.academy.approaches || []).forEach((x) => { if (x.prospectId === prospectId && (x.status === 'open' || x.status === 'tribunal')) x.status = 'closed'; });
  }),

  // 2.22: the youth academy in depth (systems/youth.js)
  SET_YOUTH_RECRUITMENT: (s, { network, focus }) => produce(s, (d) => {
    if (network && NETWORKS[network]) { if (network === 'Local') delete d.academy.network; else d.academy.network = network; }
    if (focus && YOUTH_FOCI.includes(focus)) { if (focus === 'Any') delete d.academy.focus; else d.academy.focus = focus; }
  }),
  ACCEPT_YOUTH_APPROACH: (s, { approachId }) => produce(s, (d) => { acceptApproach(d, approachId); }),
  REJECT_YOUTH_APPROACH: (s, { approachId }) => produce(s, (d) => { rejectApproach(d, approachId); }),
  OFFER_PRO_CONTRACT: (s, { prospectId }) => produce(s, (d) => {
    if (offerPro(d, prospectId) === 'ok') {
      const p = d.academy.prospects.find((x) => x.id === prospectId);
      {
        pushInbox(d, { category: 'academy', title: `${p.name} signs a professional contract`, body: `${p.name} has signed his first professional deal, worth ${formatMoney(p.proWage)} a week. Rival clubs will find him harder to prise away.` });
      }
    }
  }),
  SET_MENTOR: (s, { prospectId, playerId }) => produce(s, (d) => { setMentor(d, prospectId, playerId); }),

  // 2.26: talking to players and team meetings (systems/talks.js). The answer is kept for the UI to show.
  // 2.29: answering a rival club's approach for one of your staff.
  STAFF_APPROACH: (s, { messageId, choice }) => produce(s, (d) => { answerStaffApproach(d, messageId, choice); }),
  // 2.28: answering a fan forum.
  SET_MANAGER_PROFILE: (s, { name, nation, age }) => produce(s, (d) => { // 2.32
    const m = ensureMgr(d);
    if (typeof name === 'string') m.profile.name = name.trim().slice(0, 32);
    if (nation && NATIONS[nation]) m.profile.nation = nation;
    if (Number.isFinite(age)) m.profile.age = clamp(Math.round(age), 28, 75);
  }),
  START_COURSE: (s) => produce(s, (d) => {
    const res = startCourse(d);
    if (res.error) { d.manager.courseError = res.error; return; }
    delete d.manager.courseError;
    const club = getUserClub(d);
    club.budget -= res.cost; book(d, 'staff', -res.cost);
  }),
  APPLY_JOB: (s, { clubId }) => produce(s, (d) => {
    const res = applyForJob(d, clubId);
    d.manager.applyNote = res.error || res.text;
  }),
  NAT_JOB: (s, { messageId, accept }) => produce(s, (d) => { // 2.31
    const text = answerNatJob(d, messageId, accept);
    const msg = d.inbox.find((m) => m.id === messageId);
    if (text && msg) { msg.read = true; msg.body += `\n\n${text}`; }
  }),
  NAT_RESIGN: (s) => produce(s, (d) => { resignNatJob(d, pushInbox); }),
  NAT_PICKS: (s, { ids }) => produce(s, (d) => { const err = setNatPicks(d, ids || []); if (err) d.intl.pickError = err; else delete d.intl.pickError; }),
  RETIREMENT_CHOICE: (s, { messageId, choice }) => produce(s, (d) => { // 2.30
    const text = answerRetirement(d, messageId, choice, { trustOf, fanMoodBump: bumpFanMood });
    const msg = d.inbox.find((m) => m.id === messageId);
    if (text && msg) { msg.read = true; msg.body += `\n\n${text}`; }
  }),
  FAN_FORUM: (s, { messageId, choice }) => produce(s, (d) => {
    const msg = d.inbox.find((m) => m.id === messageId);
    if (!msg || !msg.action || msg.action.kind !== 'fanForum' || msg.action.status !== 'pending') return;
    const text = answerForum(d, choice);
    if (!text) return;
    msg.action.status = 'answered'; msg.action.choice = choice; msg.read = true;
    msg.body += `\n\nYou: ${(FORUM_OPTIONS.find((o) => o.id === choice) || {}).label}. ${text}`;
  }),
  TALK_TO_PLAYER: (s, { playerId, kind }) => produce(s, (d) => {
    const res = talkTo(d, playerId, kind);
    d.talks = d.talks || {};
    d.talks.last = { ...res, playerId, kind, n: ((d.talks.last && d.talks.last.n) || 0) + 1 };
  }),
  TEAM_MEETING: (s, { kind }) => produce(s, (d) => {
    const res = teamMeeting(d, kind);
    d.talks = d.talks || {};
    d.talks.last = { ...res, kind: `meeting:${kind}`, n: ((d.talks.last && d.talks.last.n) || 0) + 1 };
  }),

  // 2.23: requests to the board (systems/board.js). The answer is kept for the UI to show.
  BOARD_REQUEST: (s, { kind, facility, visionId }) => produce(s, (d) => {
    const res = makeRequest(d, kind, { facility, visionId });
    d.board.lastAnswer = { kind, ...res, day: d.calendar.day, n: ((d.board.lastAnswer && d.board.lastAnswer.n) || 0) + 1 };
  }),

  /** Send a scout out: either a quick focus (older saves / presets) or a full brief { pos, dpos, role, ageMin, ageMax, maxFee, maxWage, level, nation, freeOnly, days }. */
  ASSIGN_SCOUT: (s, { scoutId, focus, brief, playerId, region, days: watchDays }) => {
    const sc = s.scouting;
    if (!sc.scouts.some((x) => x.id === scoutId) || sc.activeAssignments.some((a) => a.scoutId === scoutId)) return s;
    // 2.25: scout one player, or watch a country.
    if (playerId) {
      const p = s.players[playerId];
      if (!p || p.clubId === s.userClubId) return s;
      const n = singleDays(s, sc.scouts.find((x) => x.id === scoutId), p);
      return produce(s, (d) => { d.scouting.activeAssignments.push({ id: uid('asg'), scoutId, playerId, startDay: d.calendar.day, endDay: d.calendar.day + n }); });
    }
    if (region) {
      if (!scoutableRegions(s).includes(region)) return s;
      const n = [14, 28, 56].includes(Number(watchDays)) ? Number(watchDays) : 28;
      return produce(s, (d) => { d.scouting.activeAssignments.push({ id: uid('asg'), scoutId, region, days: n, startDay: d.calendar.day, endDay: d.calendar.day + n }); });
    }
    if (!brief) {
      if (!SCOUT_FOCI[focus]) return s;
      return produce(s, (d) => {
        d.scouting.activeAssignments.push({ id: uid('asg'), scoutId, focus, startDay: d.calendar.day, endDay: d.calendar.day + CONFIG.SCOUT_ASSIGNMENT_DAYS });
      });
    }
    const b = { ...BRIEF_DEFAULTS, ...brief };
    if (!(b.pos === 'ANY' || POSITIONS.includes(b.pos))) return s;
    if (b.dpos && !DPOS[b.dpos]) b.dpos = null;
    if (b.role && (!ROLES[b.role] || !b.dpos || !ROLES[b.role].dpos.includes(b.dpos))) b.role = null;
    if (!SCOUT_LEVELS[b.level]) b.level = 'any';
    b.ageMin = clamp(Math.round(b.ageMin) || 16, 15, 40);
    b.ageMax = clamp(Math.round(b.ageMax) || 34, b.ageMin, 40);
    const days = [7, 14, 28, 0].includes(Number(b.days)) ? Number(b.days) : 14;
    const ongoing = days === 0;
    return produce(s, (d) => {
      d.scouting.activeAssignments.push({ id: uid('asg'), scoutId, brief: b, days, ongoing, startDay: d.calendar.day, endDay: d.calendar.day + (ongoing ? 14 : days) });
    });
  },

  STORY_CHOICE: (s, { messageId, choice }) => produce(s, (d) => {
    const msg = d.inbox.find((m) => m.id === messageId);
    if (!msg || !msg.action || msg.action.kind !== 'story' || msg.action.status !== 'pending') return;
    const story = d.stories.active.find((x) => x.id === msg.action.storyId);
    if (!story || !msg.action.options.some((o) => o.id === choice)) return;
    chooseStory(d, story, choice);
    msg.action.status = 'chosen';
    msg.action.chosen = choice;
  }),

  DEADLINE_HOUR: (s, { hour }) => produce(s, (d) => {
    if (d.deadline && !d.deadline.done && d.deadline.day === d.calendar.day) d.deadline.hour = clamp(Math.max(d.deadline.hour, hour), DEADLINE_OPEN, DEADLINE_CLOSE);
  }),

  DEADLINE_ACT: (s, { eventId, act }) => produce(s, (d) => {
    const dl = d.deadline;
    if (!dl || dl.done || dl.day !== d.calendar.day) return;
    const ev = dl.events.find((e) => e.id === eventId);
    if (!ev || ev.hour > dl.hour) return;
    ev.result = deadlineAct(d, ev, act);
  }),

  DISMISS_REPORT: (s, { reportId }) => produce(s, (d) => {
    d.scouting.reports = (d.scouting.reports || []).filter((r) => r.id !== reportId);
  }),

  RECALL_SCOUT: (s, { scoutId }) => produce(s, (d) => {
    d.scouting.activeAssignments = d.scouting.activeAssignments.filter((a) => a.scoutId !== scoutId);
  }),

  SHORTLIST_ADD: (s, { playerId }) => {
    if (!s.players[playerId] || s.scouting.shortlist.includes(playerId)) return s;
    return produce(s, (d) => { d.scouting.shortlist.push(playerId); });
  },

  /** Transfer status of one of your players: 'listed', 'untouchable' or 'none'. */
  SET_TRANSFER_STATUS: (s, { playerId, status, askingPrice }) => produce(s, (d) => {
    const p = d.players[playerId];
    if (!p || p.clubId !== d.userClubId) return;
    if (status === 'listed' || status === 'untouchable') p.transferStatus = status;
    else delete p.transferStatus;
    // 2.18: an asking price for listed players (bidders who can afford it meet it).
    if (status === 'listed' && askingPrice > 0) p.askingPrice = round1k(askingPrice);
    else if (status !== 'listed') delete p.askingPrice;
  }),

  COMPARE_TOGGLE: (s, { playerId }) => produce(s, (d) => { // 2.33
    const list = d.scouting.compare || [];
    if (list.includes(playerId)) d.scouting.compare = list.filter((id) => id !== playerId);
    else if (d.players[playerId]) d.scouting.compare = [...list, playerId].slice(-MAX_COMPARE);
  }),
  COMPARE_CLEAR: (s) => produce(s, (d) => { d.scouting.compare = []; }),
  SEARCH_SAVE: (s, { name, filters }) => produce(s, (d) => {
    const list = (d.scouting.savedSearches || []).filter((x) => x.name !== name);
    d.scouting.savedSearches = [...list, { name: String(name || 'Search').slice(0, 30), filters }].slice(-12);
  }),
  SEARCH_DELETE: (s, { name }) => produce(s, (d) => { d.scouting.savedSearches = (d.scouting.savedSearches || []).filter((x) => x.name !== name); }),
  SHORTLIST_REMOVE: (s, { playerId }) => produce(s, (d) => {
    d.scouting.shortlist = d.scouting.shortlist.filter((id) => id !== playerId);
  }),

  /** Quick bid (fee only). 2.15: for players at a club this opens talks, exactly like MAKE_DEAL. */
  MAKE_OFFER: (s, { playerId, bid }) => ACTIONS.MAKE_DEAL(s, { playerId, fee: bid }),

  START_FACILITY_UPGRADE: (s, { facility }) => {
    const def = FACILITIES[facility];
    if (!def) return s;
    const level = s.facilities[facility];
    const cost = def.cost[level];
    if (!cost || s.facilities.projects.some((pr) => pr.facility === facility) || getUserClub(s).budget < cost) return s;
    return produce(s, (d) => {
      getUserClub(d).budget -= cost;
      book(d, 'building', -cost);
      const completeDay = d.calendar.day + def.buildDays;
      d.facilities.projects.push({ facility, toLevel: level + 1, startDay: d.calendar.day, completeDay });
      pushInbox(d, { category: 'facilities', title: `${def.label} upgrade started`, body: `Building work on "${facilityLevel(d, facility, level + 1).name}" has begun at a cost of ${formatMoney(cost)}. Expected completion: ${gameDate(d.calendar.season, completeDay)} (${def.buildDays} days).` });
    });
  },

  ASSISTANT_KEEP: (s, { playerId, keep = true }) => produce(s, (d) => {
    const set = new Set(d.assistant.keep);
    if (keep) set.add(playerId); else set.delete(playerId);
    d.assistant.keep = [...set];
  }),

  SET_TICKET_PRICE: (s, { price }) => (TICKET_PRICES[price] ? produce(s, (d) => { d.facilities.ticketPrice = price; }) : s),

  SET_TRAINING_SCHEDULE: (s, { schedule }) => {
    if (!TRAINING_SCHEDULES[schedule]) return s;
    return produce(s, (d) => { d.training.trainingSchedule = schedule; delete d.training.plan; });
  },

  /** 2.45: train a player in a new position (dpos), or stop (null). */
  SET_POS_TRAINING: (s, { playerId, dpos }) => produce(s, (d) => {
    const p = d.players[playerId];
    if (!p || p.clubId !== d.userClubId) return;
    if (!dpos) stopPosTraining(d, p);
    else startPosTraining(d, p, dpos);
  }),
  SET_PLAYER_FOCUS: (s, { playerId, focus }) => {
    const p = s.players[playerId];
    const def = INDIVIDUAL_FOCI[focus];
    if (!p || p.clubId !== s.userClubId || !def || (def.maxAge && p.age > def.maxAge)) return s;
    return produce(s, (d) => { d.players[playerId].trainingFocus = focus; });
  },

  MARK_READ: (s, { messageId }) => produce(s, (d) => {
    const m = d.inbox.find((x) => x.id === messageId);
    if (m) m.read = true;
  }),

  MARK_ALL_READ: (s) => produce(s, (d) => { d.inbox.forEach((m) => { m.read = true; }); }),
};

export function gameReducer(state, action) {
  setMoneyScale(state); // 2.40: old saves 1, new careers 10
  const handler = ACTIONS[action.type];
  if (!handler) return state;
  if (state === null && !['NEW_GAME', 'LOAD_STATE'].includes(action.type)) return state;
  // 2.6: transfer windows and cup dates follow this career's calendar (classic dates unless a league is bigger than 10).
  applySeasonCalendar(state);
  const next = handler(state, action.payload || {});
  applySeasonCalendar(next);
  return next;
}
