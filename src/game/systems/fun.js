// FM-Lite · game/systems/fun.js (split from FootballManager.jsx; see ARCHITECTURE.md)
import { pl } from '../plural.js';
import { ensureIdentity, learnIdentity, styleName } from '../identity.js';
import { pruneChemistry, recordGamesTogether } from '../chemistry.js';
import { facilityLevel } from '../stadium.js';
import { M } from '../moneyScale.js';
import { compAfterMatch, compPrize, compWinners, compsSeasonEnd, compsState, drawComps, startComps } from './comps.js';
import { ensureReviewSnapshot } from './review.js';
import { applicationsDay, courseDay, ensureMgr, mgrAfterMatch, mgrSeasonEnd, summerVacancy, vacancyDay, weeklyAiSackings } from './mgr.js';
import { expireStaffApproaches, traitFx, weeklyStaffApproaches } from './staffplus.js';
import { FORUM_OPTIONS, ensureFans, maybeFanForum, rivalryAfterMatch, rivalrySeasonEnd, weeklyHeadline } from './fans.js';
import { checkPromises, trustOf, wantsAWord } from './talks.js';
import { ensureIntl, natBreakReminder, natJobOffers, runTournament } from './intl.js';
import { decideRetirement, lifeState, reassessPotential, recordRetirement, veteransThinking } from './lifecycle.js';
import { learnFromMatch } from './knowledge.js';
import { watchWeek } from './scouting.js';
import { processNegotiations } from './negotiations.js';
import { processSales } from './sales.js';
import { processLoans, seasonEndLoans } from './loans.js';
import { youthDay, youthSeasonStart } from './youth.js';
import { boardMeeting, boardSeasonEnd, boardSeasonStart, ensureBoard, leaguePlayed, ultimatumAt } from './board.js';
import { book, moneyDay, moneyDefaults, moneyMatch, moneySeasonEnd, moneySeasonStart } from './money.js';
import { ACADEMY_LEVELS, CONFIG, DIVISION_NAMES, DIV_IDS, activeDivs, FACILITIES, NATIONS, NATION_CODES, POSITIONS, SHARP, STAFF_ROLES, TRAINING_SCHEDULES, academyGrowthChance, divNation, divShort, divTier, isTransferWindow, seasonWindows, nameFor, nationDivs, posName, sharpOf, planSchedule } from '../config.js';
import { ensureStaff, seasonStaffChanges, staffEffectFor, userStaffEffect, userStaffWageBill, weeklyStaffMarket } from './staff.js';
import { ensureAttrs, generateAttrs, syncAttrs, tidyUserLineup } from '../engine/match.js';
import { aiChooseFormations, ensurePlayerExtras, matchShots, persVal, trainFamiliarity } from '../engine/tactics.js';
import { boardExpectation, calcMarketValue, calcWage, clubBaseRating, computeBoardExpectation, defaultContract, defaultScouts, generatePlayer, newPlayerFields, clubBudgetFor } from '../factories.js';
import { allFixtures, clubDivision, computeTable, cupActive, fixtureLabel, getRecentResults, getSquad, getTodayUserFixture, getTopScorers, getUserClub, getWageBill, involves, playingClubId, resultLetter, teamLevel, userDivision, userLoanees, cupName } from '../selectors.js';
import { logNews, runAiTransferWeek, runWeeklyTraining, tryAiSigning, userFacility } from './aiSquads.js';
import { currentStint, loanLine, offerJobs, pickBreakDays, returnFromLoan, runInternationalBreak, sackManager, weeklyDressingRoom } from './career.js';
import { backfillClubRecords, boardMood, changeBoard, computeAwards, computeUserGate, cupPrize, drawNextCupRound, firstName, isHallOfFamer, shuffled, squadPlayers, startCup } from './competitions.js';
import { addPlayerToClub, clubRoles, completeAssignment, fairWage, isKeyPlayer, isRegular, positionCounts, pushInbox, refreshMarket, removePlayerFromClub, runYouthIntake, topUpAISquads, transferPlayer, weeklyContractReview } from './scouting.js';
import { SIDES, clamp, formatMoney, gameDate, ordinal, other, pick, rand, randInt, round1k, shiftDay, surname, uid } from '../utils.js';



export const MODULES_ATTR = {
  id: 'attributes',
  onDay(d) {
    Object.values(d.players).forEach((p) => { if (!p.at) p.at = generateAttrs(p.position, p.ovr, p.age); else syncAttrs(p); });
    if (Object.values(d.players).some((p) => !p.pers || !p.dpos || !p.nation)) ensurePlayerExtras(d);
  },
};

/* =============================================================================
   FUN: rivalries & derbies, rival managers, deadline day, player storylines, achievements
   ========================================================================== */

/* ---------- rivalries & derbies ---------- */

export const pairKey = (a, b) => (a < b ? `${a}|${b}` : `${b}|${a}`);
export const rivalOf = (d, clubId) => { const c = d.clubs[clubId]; return c && c.rival && d.clubs[c.rival] ? d.clubs[c.rival] : null; };
export const isDerby = (d, a, b) => !!(d.clubs[a] && d.clubs[a].rival === b);

/** Gives every club a rival: the club closest in stature in the same country, same division where possible. */
export function assignRivals(d) {
  const clubs = Object.values(d.clubs);
  const paired = (c) => c.rival && d.clubs[c.rival] && d.clubs[c.rival].rival === c.id;
  const free = clubs.filter((c) => !paired(c));
  free.forEach((c) => { delete c.rival; });
  const byNation = {};
  free.forEach((c) => { const n = divNation(c.division || 1); (byNation[n] = byNation[n] || []).push(c); });
  Object.values(byNation).forEach((list) => {
    const left = list.slice().sort((a, b) => (a.division || 1) - (b.division || 1) || (b.reputation || 0) - (a.reputation || 0));
    while (left.length >= 2) {
      const a = left.shift();
      let bi = 0;
      let best = Infinity;
      left.forEach((b, i) => {
        const cost = Math.abs((a.reputation || 0) - (b.reputation || 0)) + ((a.division || 1) === (b.division || 1) ? 0 : 12);
        if (cost < best) { best = cost; bi = i; }
      });
      const b = left.splice(bi, 1)[0];
      a.rival = b.id;
      b.rival = a.id;
    }
  });
  // Your club always has a rival, even with an odd number of clubs.
  const user = d.clubs[d.userClubId];
  if (user && !user.rival) {
    const nation = divNation(user.division || 1);
    const c = clubs.filter((x) => x.id !== user.id && divNation(x.division || 1) === nation)
      .sort((x, y) => Math.abs((x.reputation || 0) - (user.reputation || 0)) - Math.abs((y.reputation || 0) - (user.reputation || 0)))[0];
    if (c) {
      if (c.rival && d.clubs[c.rival]) delete d.clubs[c.rival].rival;
      c.rival = user.id;
      user.rival = c.id;
    }
  }
}

/** Head-to-head record between two clubs (wins for each, draws, last meeting). */
export function derbyRecord(d, a, b) {
  const r = (d.rivals && d.rivals.records[pairKey(a, b)]) || null;
  return { aWins: r ? r[a] || 0 : 0, bWins: r ? r[b] || 0 : 0, draws: r ? r.draws || 0 : 0, last: r ? r.last : null, biggest: r ? r.biggest : null };
}

/* ---------- rival managers ---------- */

export const MANAGER_PERSONAS = {
  'Mind games': { desc: 'Loves a war of words before the big games.', taunts: true, tone: 'text-violet-300' },
  Hothead: { desc: 'Fiery on the touchline. His teams press and tackle hard.', taunts: true, tone: 'text-rose-300' },
  Tactician: { desc: 'Studies every opponent and sets up to exploit them.', tone: 'text-sky-300' },
  'Gung-ho': { desc: 'Attack, attack, attack, whatever the score.', tone: 'text-amber-300' },
  Pragmatist: { desc: 'Results over style. Sits deep against better teams.', tone: 'text-slate-300' },
  'Old school': { desc: 'Direct football, wingers and crosses.', tone: 'text-lime-300' },
  Gentleman: { desc: 'Respectful in public. Rarely holds a grudge.', tone: 'text-emerald-300', grudgeMul: 0.5 },
};

export function makeManager(d, club) {
  const nation = divNation(club.division || 1);
  return { id: uid('mgr'), name: nameFor(nation), nation, persona: pick(Object.keys(MANAGER_PERSONAS)), age: randInt(36, 66), grudge: 0, since: d.calendar.season };
}

/** Every computer-managed club has a named manager. Your club has none (that's you). */
export function assignManagers(d) {
  Object.values(d.clubs).forEach((c) => {
    if (c.id === d.userClubId) { delete c.manager; return; }
    if (!c.manager) c.manager = makeManager(d, c);
  });
}

export const grudgeLabel = (g) => (g >= 60 ? ['Bitter enemy', 'text-rose-300'] : g >= 35 ? ['Hostile', 'text-amber-300'] : g >= 15 ? ['Wary', 'text-slate-200'] : ['Neutral', 'text-slate-400']);

export function changeGrudge(d, clubId, delta) {
  const c = d.clubs[clubId];
  if (!c || !c.manager) return;
  const mul = delta > 0 ? (MANAGER_PERSONAS[c.manager.persona] || {}).grudgeMul || 1 : 1;
  c.manager.grudge = clamp(Math.round((c.manager.grudge || 0) + delta * mul), 0, 100);
}

/** How a manager's personality bends the AI game plan. */
export function personaAdjust(plan, persona, diff) {
  const p = { ...plan, instr: { ...plan.instr } };
  if (persona === 'Gung-ho') { p.mentality = diff <= -8 ? 'Balanced' : 'Attacking'; p.instr.tempo = 'Higher'; }
  if (persona === 'Pragmatist') { if (diff <= 0) { p.mentality = 'Defensive'; p.instr.transition = 'Counter'; } if (p.instr.line === 'High') p.instr.line = 'Normal'; }
  if (persona === 'Hothead') { p.pressing = 'High'; p.instr.onLoss = 'Counter-press'; }
  if (persona === 'Old school') { p.instr.passing = 'Direct'; p.instr.width = 'Wide'; }
  return p;
}

/** A quote from a rival manager. kind: taunt (before), gloat (he won), excuse (you won), respect (draw). */
export function managerQuote(d, clubId, kind) {
  const c = d.clubs[clubId];
  const user = getUserClub(d);
  const star = getSquad(d, user.id).slice().sort((a, b) => b.ovr - a.ovr)[0];
  const starName = star ? surname(star.name) : 'their best player';
  const persona = c.manager ? c.manager.persona : 'Tactician';
  const hot = persona === 'Hothead' || persona === 'Mind games';
  const pools = {
    taunt: hot ? [
      `${user.name} are all talk. We'll find out on the pitch who the real team is.`,
      `I've seen ${starName} play. Overrated. My full-backs will eat him alive.`,
      `Their manager hasn't won anything yet. Maybe he should focus on his own job.`,
      `They're scared of us. You can see it in how they set up.`,
      `This is our patch. ${user.name} are coming to the wrong place.`,
    ] : [
      `${user.name} are a good side, but we know exactly how to hurt them.`,
      `We respect them, but we're not afraid of anyone.`,
      `It's a big game. My players are ready.`,
    ],
    gloat: hot ? [
      `I told you all week. ${user.name} were found out today.`,
      `Who's overrated now? We were the better team by a mile.`,
      `Their manager can complain all he likes. The scoreboard doesn't lie.`,
    ] : [
      `A deserved win. We executed the plan perfectly.`,
      `A big result for us against a decent side.`,
    ],
    excuse: hot ? [
      `The referee gave them everything today. Disgraceful.`,
      `They got lucky. Put that game on ten more times and we win nine.`,
      `I'm not going to congratulate them. They parked the bus and got a lucky break.`,
    ] : [
      `Credit to ${user.name}. They were better on the day.`,
      `We'll learn from it. Fair play to them.`,
    ],
    respect: [
      `A fair result. Two good teams cancelling each other out.`,
      hot ? `We should have won that. Next time.` : `Honours even. A good game of football.`,
    ],
  };
  return pick(pools[kind] || pools.respect);
}

/* ---------- player storylines ---------- */

export const STORY_DEFS = {
  bigHead: {
    category: 'press',
    title: (p) => `${p.name} has been reading his own headlines`,
    body: (p) => `After his recent form, ${p.name} (${p.age}) was spotted at a fashion launch on a training night and turned up late on Monday. The coaches think the praise is going to his head.\n\nHow do you handle it?`,
    options: [
      { id: 'ground', label: 'Bring him back down to earth', hint: 'Morale dips now; good chance he matures' },
      { id: 'praise', label: 'Let him enjoy the moment', hint: 'Morale up now; risk of complacency' },
      { id: 'mentor', label: 'Ask the captain to take him under his wing', hint: 'Usually works, unless they clash' },
    ],
  },
  lastDance: {
    category: 'contract',
    title: (p) => `${p.name}: "One last shot at glory"`,
    body: (p) => `${p.name} (${p.age}) knows he's near the end of his career. He has come to your office: he wants one last shot at a trophy and to feel important while he still can.\n\nWhat do you tell him?`,
    options: [
      { id: 'promise', label: 'Promise him a big role this season', hint: 'He must then play regularly over the next 3 weeks' },
      { id: 'honest', label: 'Be honest: his minutes will drop', hint: 'Hurts now; most pros respect honesty' },
      { id: 'legacy', label: 'Ask him to mentor the youngsters', hint: 'Can lift your young players' },
    ],
  },
  yips: {
    category: 'training',
    title: (p) => `${p.name} can't buy a goal`,
    body: (p) => `${p.name} has ${p.stats.goals} goal${p.stats.goals === 1 ? '' : 's'} in ${p.stats.apps} appearances. He's snatching at chances in training and the fans are getting on his back.\n\nHow do you help him?`,
    options: [
      { id: 'faith', label: 'Keep faith and keep starting him', hint: 'Confidence boost; pays off if he scores soon' },
      { id: 'drop', label: 'Drop him to take the pressure off', hint: 'He may come back hungrier, or sulk' },
      { id: 'psych', get label() { return `Bring in a sports psychologist (${formatMoney(M(25000))})`; }, hint: 'Costs money; usually works' },
    ],
  },
  homesick: {
    category: 'contract',
    title: (p) => `${p.name} is homesick`,
    body: (p) => `${p.name} (${p.age}) misses home${NATIONS[p.nation] ? ` (${NATIONS[p.nation].name})` : ''} and is struggling to settle. His agent says he's lonely and his form could suffer.\n\nWhat do you do?`,
    options: [
      { id: 'family', get label() { return `Fly his family over (${formatMoney(M(40000))})`; }, hint: 'Costs money; very likely to settle him' },
      { id: 'listen', label: 'Talk it through with him', hint: 'Might be enough, might not' },
      { id: 'tough', label: 'Tell him to toughen up', hint: 'Risky: he may ask to leave' },
    ],
  },
};

/** Starts a storyline if a player in your squad fits one. At most two run at once. */
export function maybeStartStory(d) {
  const st = d.stories;
  if (st.active.length >= 2) return;
  const lv = teamLevel(d);
  const season = d.calendar.season;
  const squad = getSquad(d, d.userClubId).filter((p) => p.injuryDays <= 0 && !st.active.some((x) => x.pid === p.id));
  const nation = divNation(userDivision(d));
  const doneKey = (type, p, perCareer) => (perCareer ? `${type}:${p.id}` : `${type}:${p.id}:${season}`);
  const cands = [];
  squad.forEach((p) => {
    if (p.age <= 21 && p.ratingCount >= 4 && p.avgRating >= 7.0 && p.potential >= lv + 4 && !st.done[doneKey('bigHead', p)]) cands.push(['bigHead', p, false]);
    if (p.age >= 32 && p.ovr >= lv - 6 && p.stats.apps >= 3 && !st.done[doneKey('lastDance', p, true)]) cands.push(['lastDance', p, true]);
    if (p.position === 'FWD' && ((p.stats.apps >= 6 && p.stats.goals === 0) || (p.stats.apps >= 10 && p.stats.goals / p.stats.apps < 0.12)) && !st.done[doneKey('yips', p)]) cands.push(['yips', p, false]);
    if (p.nation && p.nation !== nation && p.age <= 24 && (p.morale < 65 || Math.random() < 0.15) && !st.done[doneKey('homesick', p)]) cands.push(['homesick', p, false]);
  });
  if (!cands.length) return;
  const [type, p, perCareer] = pick(cands);
  const def = STORY_DEFS[type];
  const story = { id: uid('story'), type, pid: p.id, stage: 'choice', created: d.calendar.day, season, start: { goals: p.stats.goals, apps: p.stats.apps } };
  st.active.push(story);
  st.done[doneKey(type, p, perCareer)] = true;
  pushInbox(d, { category: def.category, title: def.title(p), body: def.body(p), action: { kind: 'story', storyId: story.id, status: 'pending', options: def.options.map((o) => ({ ...o })) }, ref: { playerId: p.id } });
}

export const roll = (p) => Math.random() < p;
export const persOf = (p, i) => (p.pers ? p.pers[i] : 10);
export const bump = (p, key, delta, lo, hi) => { p[key] = clamp((p[key] || 0) + delta, lo, hi); };

/** Applies your choice now; the outcome arrives in two or three weeks. */
export function chooseStory(d, story, choice) {
  const p = d.players[story.pid];
  if (!p) return;
  const club = getUserClub(d);
  story.choice = choice;
  story.stage = 'waiting';
  story.resolveDay = d.calendar.day + (story.type === 'lastDance' ? 21 : 14);
  if (story.type === 'bigHead') {
    if (choice === 'ground') bump(p, 'morale', -6, 1, 100);
    if (choice === 'praise') bump(p, 'morale', 8, 1, 100);
  }
  if (story.type === 'lastDance') {
    if (choice === 'promise') bump(p, 'morale', 10, 1, 100);
    if (choice === 'honest') bump(p, 'morale', -6, 1, 100);
    if (choice === 'legacy') bump(p, 'morale', 4, 1, 100);
  }
  if (story.type === 'yips') {
    if (choice === 'faith') bump(p, 'conf', 4, -10, 10);
    if (choice === 'drop') bump(p, 'morale', -5, 1, 100);
    if (choice === 'psych') { club.budget -= M(25000); bump(p, 'conf', 5, -10, 10); }
  }
  if (story.type === 'homesick') {
    if (choice === 'family') { club.budget -= M(40000); bump(p, 'morale', 12, 1, 100); }
    if (choice === 'listen') bump(p, 'morale', 3, 1, 100);
    if (choice === 'tough') bump(p, 'morale', -8, 1, 100);
  }
}

/** The ending of a storyline. Returns true for a happy ending. */
export function resolveStory(d, story) {
  const p = d.players[story.pid];
  const def = STORY_DEFS[story.type];
  if (!p || p.clubId !== d.userClubId) return false;
  const name = p.name;
  const first = firstName(p);
  const prof = persOf(p, 0);
  let happy = false;
  let text = '';
  const c = story.choice;
  if (story.type === 'bigHead') {
    if (c === 'ground') {
      happy = roll(0.5 + (prof - 10) * 0.04);
      if (happy) { p.potential = Math.min(99, p.potential + 2); bump(p, 'morale', 6, 1, 100); bump(p, 'conf', 4, -10, 10); text = `${name} has knuckled down. First in at training, last to leave. The coaches think the reality check made him: his potential has gone up.`; }
      else { bump(p, 'morale', -6, 1, 100); bump(p, 'conf', -4, -10, 10); text = `${name} took the telling-off badly and has been sulking. His confidence has taken a knock.`; }
    } else if (c === 'praise') {
      happy = roll(0.35 + (prof - 10) * 0.05);
      if (happy) { bump(p, 'conf', 6, -10, 10); bump(p, 'morale', 4, 1, 100); text = `${name} is flying. The freedom has made him play with a smile, and he's full of confidence.`; }
      else { p.potential = Math.max(p.ovr, p.potential - 2); bump(p, 'conf', -5, -10, 10); text = `Complacency has crept in. ${name} has been coasting in training and the coaches have lowered their expectations of him.`; }
    } else {
      happy = roll(0.75);
      const cap = d.players[getUserClub(d).tactics.captain];
      if (happy) { p.potential = Math.min(99, p.potential + 1); bump(p, 'morale', 5, 1, 100); if (cap) bump(cap, 'morale', 3, 1, 100); text = `The mentoring is working. ${name} has been glued to ${cap ? cap.name : 'the captain'} and is learning fast.`; }
      else { bump(p, 'morale', -5, 1, 100); if (cap) bump(cap, 'morale', -5, 1, 100); text = `${name} and ${cap ? cap.name : 'the captain'} clashed in training. Neither is happy.`; }
    }
  } else if (story.type === 'lastDance') {
    if (c === 'promise') {
      const games = p.stats.apps - story.start.apps;
      happy = games >= 3;
      if (happy) { bump(p, 'morale', 5, 1, 100); bump(p, 'conf', 5, -10, 10); text = `You kept your word. ${name} has played ${games} games since your talk and feels ten years younger.`; }
      else { bump(p, 'morale', -15, 1, 100); getSquad(d, d.userClubId).forEach((q) => bump(q, 'morale', -2, 1, 100)); text = `${name} has played only ${games} game${games === 1 ? '' : 's'} since you promised him a big role. He feels betrayed, and the dressing room noticed.`; }
    } else if (c === 'honest') {
      happy = roll(0.4 + (prof - 10) * 0.05);
      if (happy) { bump(p, 'conf', 2, -10, 10); bump(p, 'morale', 4, 1, 100); text = `${name} took it like a true professional. He's training as hard as ever and backing the younger players.`; }
      else { bump(p, 'morale', -6, 1, 100); text = `${name} hasn't taken it well. He's been quiet and distant around the training ground.`; }
    } else {
      const kids = getSquad(d, d.userClubId).filter((q) => q.age <= 21);
      happy = kids.length > 0 && roll(0.8);
      if (happy) { kids.forEach((q) => bump(q, 'morale', 3, 1, 100)); const k = pick(kids); k.potential = Math.min(99, k.potential + 1); text = `${name} has become a father figure to the youngsters. ${k.name} in particular has come on leaps and bounds.`; }
      else text = `${name} gave it a go, but the youngsters didn't really connect with him.`;
    }
  } else if (story.type === 'yips') {
    const scored = p.stats.goals - story.start.goals;
    if (c === 'faith') {
      happy = scored > 0;
      if (happy) { bump(p, 'conf', 6, -10, 10); bump(p, 'morale', 6, 1, 100); text = `The floodgates have opened! ${name} has ${scored} goal${scored === 1 ? '' : 's'} since you backed him, and he's playing with a big grin.`; }
      else { bump(p, 'conf', -3, -10, 10); bump(p, 'morale', -4, 1, 100); text = `${name} is still firing blanks. Backing him hasn't worked, yet.`; }
    } else if (c === 'drop') {
      happy = roll(0.6);
      if (happy) { bump(p, 'conf', 5, -10, 10); text = `The break did ${name} good. He's sharp and hungry in training again.`; }
      else { bump(p, 'morale', -5, 1, 100); text = `${name} took being dropped personally. He's sulking.`; }
    } else {
      happy = roll(0.75);
      if (happy) { bump(p, 'conf', 5, -10, 10); text = `The sessions with the psychologist have worked wonders. ${name} looks calm in front of goal again.`; }
      else text = `${name} found the sessions awkward. No real change yet.`;
    }
  } else if (story.type === 'homesick') {
    const settle = c === 'family' ? 0.85 : c === 'listen' ? 0.6 : 0.4;
    happy = roll(settle);
    if (happy) { bump(p, 'morale', 5, 1, 100); bump(p, 'conf', 3, -10, 10); text = c === 'tough' ? `${name} has proved you right. He's toughened up and feels at home now.` : `${name} has settled in. He says he finally feels at home.`; }
    else { if (p.contract) p.contract.status = 'transferRequest'; bump(p, 'morale', -6, 1, 100); text = `${name} still isn't happy and has handed in a transfer request. He wants to go home.`; }
  }
  pushInbox(d, { category: def.category, title: `${happy ? 'Happy ending' : 'Update'}: ${def.title(p).replace(/^.*?: /, '')}`, body: text, ref: { playerId: p.id } });
  return happy;
}

/* ---------- deadline day ---------- */

/** The last day of each transfer window. */
export const deadlineDays = () => seasonWindows().map(([, b]) => b);
export const isDeadlineDay = (d) => deadlineDays().includes(d.calendar.day);
export const DEADLINE_OPEN = 9;
export const DEADLINE_CLOSE = 23;

/**
 * Builds the day's drama: panic sales offered to you, late bids for your players, agents pitching free agents,
 * and a flurry of AI deals for the "breaking news" ticker. Events are revealed hour by hour.
 */
export function startDeadlineDay(d) {
  const user = getUserClub(d);
  const lv = teamLevel(d);
  const events = [];
  const hour = () => randInt(DEADLINE_OPEN, DEADLINE_CLOSE - 1);
  const ai = Object.values(d.clubs).filter((c) => c.id !== d.userClubId);
  // Panic sales: clubs short of money or overloaded dump decent players cheaply.
  const strapped = new Set(ai.filter((c) => c.budget < M(1000000) || c.playerIds.length > CONFIG.AI_MAX_SQUAD - 3).map((c) => c.id));
  const panic = [];
  ai.forEach((c) => getSquad(d, c.id).forEach((p) => { if (!p.loan && p.ovr >= lv - 8 && p.age <= 31 && c.playerIds.length > CONFIG.AI_MIN_SQUAD) panic.push(p); }));
  // Clubs that really need the money come first.
  const ranked = shuffled(panic).sort((a, b) => strapped.has(b.clubId) - strapped.has(a.clubId));
  const seenClubs = new Set();
  ranked.filter((p) => { if (seenClubs.has(p.clubId)) return false; seenClubs.add(p.clubId); return true; }).slice(0, randInt(2, 3)).forEach((p) => {
    events.push({ id: uid('dl'), hour: hour(), type: 'panic', playerId: p.id, clubId: p.clubId, fee: round1k(p.value * rand(0.5, 0.7)), status: 'open' });
  });
  // Agents with free agents who want a club before the window shuts.
  const listed = new Set(d.market.listings.map((l) => l.playerId));
  const frees = Object.values(d.players).filter((p) => !p.clubId && listed.has(p.id) && p.ovr >= lv - 8).sort((a, b) => b.ovr - a.ovr).slice(0, 6);
  shuffled(frees).slice(0, randInt(1, 2)).forEach((p) => {
    events.push({ id: uid('dl'), hour: hour(), type: 'agent', playerId: p.id, wage: Math.round(calcWage(p) * rand(1.0, 1.25) / M(50)) * M(50), status: 'open' });
  });
  // Late bids for your players.
  const mine = getSquad(d, d.userClubId).filter((p) => !p.loan && p.transferStatus !== 'untouchable' && p.ovr >= lv - 8).sort((a, b) => b.ovr - a.ovr).slice(0, 8);
  shuffled(mine).slice(0, randInt(1, 2)).forEach((p) => {
    const buyer = pick(ai.filter((c) => c.budget > p.value * 0.9)) || pick(ai);
    events.push({ id: uid('dl'), hour: hour(), type: 'bid', playerId: p.id, clubId: buyer.id, fee: round1k(p.value * rand(1.05, 1.4)), status: 'open' });
  });
  // The AI flurry: real deals between computer clubs, revealed as breaking news.
  const before = new Set(d.news.items.map((n) => n.id));
  const cache = {};
  // Clubs hosting your loanees sit it out, so the deal you made for his games still stands.
  const hosts = new Set(Object.values(d.players).filter((p) => p.loan && p.clubId === d.userClubId).map((p) => p.loan.toClubId));
  shuffled(ai.filter((c) => !hosts.has(c.id))).slice(0, 8).forEach((c) => { try { tryAiSigning(d, c, cache); } catch (e) { /* a failed AI deal is just no news */ } });
  d.news.items.filter((n) => !before.has(n.id)).forEach((n) => events.push({ id: uid('dl'), hour: hour(), type: 'news', text: n.text, clubId: n.clubId, status: 'info' }));
  events.sort((a, b) => a.hour - b.hour);
  d.deadline = { season: d.calendar.season, day: d.calendar.day, hour: DEADLINE_OPEN, events, done: false, deals: 0 };
  pushInbox(d, { category: 'transfer', title: '⏰ It\'s deadline day!', body: `The transfer window slams shut at ${DEADLINE_CLOSE}:00 tonight. Expect panic sales, late bids and plenty of drama.\n\nOpen the Deadline Day screen from the top bar to follow it hour by hour.` });
}

/** Acts on a deadline-day event: buy a panic sale, sign a free agent, or accept / reject a late bid. */
export function deadlineAct(d, ev, act) {
  const user = getUserClub(d);
  const p = d.players[ev.playerId];
  if (!p || ev.status !== 'open') return 'gone';
  if (act === 'reject') { ev.status = 'rejected'; return 'ok'; }
  if (ev.type === 'panic' || ev.type === 'agent') {
    const fee = ev.type === 'panic' ? ev.fee : 0;
    if (ev.type === 'panic' && p.clubId !== ev.clubId) { ev.status = 'gone'; return 'gone'; }
    if (ev.type === 'agent' && p.clubId) { ev.status = 'gone'; return 'gone'; }
    if (user.playerIds.length >= CONFIG.MAX_SQUAD) return 'squad';
    if (user.budget < fee) return 'budget';
    transferPlayer(d, p.id, d.userClubId, fee);
    d.market.listings = d.market.listings.filter((l) => l.playerId !== p.id);
    if (ev.type === 'agent') p.wage = ev.wage;
    p.contract = defaultContract();
    p.squadRole = 'Auto';
    ev.status = 'done';
    d.deadline.deals += 1;
    logNews(d, { type: 'signing', clubId: d.userClubId, text: `DEADLINE DAY: ${user.name} sign ${p.name} ${ev.type === 'panic' ? `from ${d.clubs[ev.clubId].name} for ${formatMoney(fee)}` : 'on a free'}.`, ovr: p.ovr, fee });
    pushInbox(d, { category: 'transfer', title: `Deadline day deal: ${p.name} signs!`, body: `${p.name} (${p.age}, ${posName(p)}) joins ${ev.type === 'panic' ? `from ${d.clubs[ev.clubId].name} for ${formatMoney(fee)}` : `as a free agent on ${formatMoney(p.wage)}/wk`}, just before the window shuts.`, ref: { playerId: p.id } });
    return 'ok';
  }
  if (ev.type === 'bid' && act === 'accept') {
    if (p.clubId !== d.userClubId) { ev.status = 'gone'; return 'gone'; }
    if (user.playerIds.length <= CONFIG.MIN_SQUAD) return 'thin';
    const buyer = d.clubs[ev.clubId];
    transferPlayer(d, p.id, buyer.id, ev.fee);
    p.contract = defaultContract();
    p.squadRole = 'Auto';
    ev.status = 'done';
    d.deadline.deals += 1;
    logNews(d, { type: 'signing', clubId: buyer.id, text: `DEADLINE DAY: ${buyer.name} sign ${p.name} from ${user.name} for ${formatMoney(ev.fee)}.`, ovr: p.ovr, fee: ev.fee });
    pushInbox(d, { category: 'transfer', title: `Deadline day: ${p.name} sold for ${formatMoney(ev.fee)}`, body: `${p.name} leaves for ${buyer.name} in a late deal worth ${formatMoney(ev.fee)}.`, ref: { playerId: p.id } });
    return 'ok';
  }
  return 'gone';
}

/* ---------- achievements ---------- */

export const ACHIEVEMENTS = [
  { id: 'firstWin', tier: 'bronze', cat: 'matches', title: 'First of Many', desc: 'Win your first match.', icon: 'Trophy' },
  { id: 'cleanSheet', tier: 'bronze', cat: 'matches', title: 'Shut Out', desc: 'Keep a clean sheet.', icon: 'Shield' },
  { id: 'thrashing', tier: 'silver', cat: 'matches', title: 'Thrashing', desc: 'Win by five goals or more.', icon: 'Flame' },
  { id: 'awayDay', tier: 'silver', cat: 'matches', title: 'Away Day Heroes', desc: 'Win by four or more away from home.', icon: 'Plane' },
  { id: 'comeback', tier: 'silver', cat: 'matches', title: 'Comeback Kings', desc: 'Win after being two goals down.', icon: 'RotateCcw' },
  { id: 'lateWinner', tier: 'bronze', cat: 'matches', title: 'Squeaky Bum Time', desc: 'Score a winner in the 88th minute or later.', icon: 'Timer' },
  { id: 'hatTrick', tier: 'bronze', cat: 'matches', title: 'Hat-trick Hero', desc: 'One of your players scores three in a game.', icon: 'Target' },
  { id: 'robbery', tier: 'bronze', cat: 'matches', title: 'Daylight Robbery', desc: 'Win while creating less than half the xG of your opponent.', icon: 'Zap' },
  { id: 'shootout', tier: 'bronze', cat: 'matches', title: 'Nerves of Steel', desc: 'Win a penalty shootout.', icon: 'Crosshair' },
  { id: 'giantKiller', tier: 'silver', cat: 'trophies', title: 'Giant Killer', desc: 'Beat a much bigger club in the Cup.', icon: 'Swords' },
  { id: 'derbyWin', tier: 'bronze', cat: 'matches', title: 'Derby Day', desc: 'Beat your rivals.', icon: 'Flame' },
  { id: 'derbyDouble', tier: 'silver', cat: 'seasons', title: 'Bragging Rights', desc: 'Beat your rivals home and away in the same season.', icon: 'Crown' },
  { id: 'mindGames', tier: 'silver', cat: 'career', title: 'Mind Games', desc: 'Fire back at a rival manager in the press, then beat him.', icon: 'MessageSquare' },
  { id: 'winStreak', tier: 'silver', cat: 'seasons', title: 'On Fire', desc: 'Win five league games in a row.', icon: 'TrendingUp' },
  { id: 'unbeaten', tier: 'silver', cat: 'seasons', title: 'Unbeatable', desc: 'Go ten league games unbeaten.', icon: 'ShieldCheck' },
  { id: 'brickWall', tier: 'silver', cat: 'seasons', title: 'Brick Wall', desc: 'Keep ten clean sheets in one season.', icon: 'Shield' },
  { id: 'title', tier: 'gold', cat: 'trophies', title: 'Champions!', desc: 'Win a league title.', icon: 'Trophy' },
  { id: 'promotion', tier: 'gold', cat: 'trophies', title: 'Going Up', desc: 'Win promotion.', icon: 'ArrowUp' },
  { id: 'cupWin', tier: 'gold', cat: 'trophies', title: 'Cup Kings', desc: 'Win your domestic cup.', icon: 'Medal' },
  { id: 'double', tier: 'platinum', cat: 'trophies', title: 'The Double', desc: 'Win the league and the domestic cup in the same season.', icon: 'Crown' },
  { id: 'invincibles', tier: 'platinum', cat: 'seasons', title: 'Invincibles', desc: 'Go a whole league season unbeaten.', icon: 'Star' },
  { id: 'bargain', tier: 'bronze', cat: 'transfers', title: 'Bargain Hunter', get desc() { return `Sign a first-team-level player for ${formatMoney(M(100000))} or less.`; }, icon: 'Tag' },
  { id: 'wonderkid', tier: 'bronze', cat: 'transfers', title: 'Wonderkid Spotter', desc: 'Sign a player aged 19 or under with 80+ potential.', icon: 'Sparkles' },
  { id: 'bigSale', tier: 'silver', cat: 'transfers', title: 'Cash Cow', get desc() { return `Sell a player for ${formatMoney(M(5000000))} or more.`; }, icon: 'Wallet' },
  { id: 'deadlineDeal', tier: 'bronze', cat: 'transfers', title: 'Deadline Day Drama', desc: 'Complete a deal on deadline day.', icon: 'Timer' },
  { id: 'youthDebut', tier: 'bronze', cat: 'squad', title: 'Academy Graduate', desc: 'Play a homegrown 18-year-old (or younger).', icon: 'GraduationCap' },
  { id: 'storyHappy', tier: 'silver', cat: 'squad', title: 'Man Manager', desc: 'Get a happy ending in a player storyline.', icon: 'Heart' },
  { id: 'centurion', tier: 'silver', cat: 'career', title: 'Centurion', desc: 'Manage 100 matches.', icon: 'Calendar' },
  { id: 'journeyman', tier: 'silver', cat: 'career', title: 'Journeyman', desc: 'Manage three different clubs.', icon: 'Briefcase' },
  // 2.55: more to chase.
  { id: 'magnificent7', tier: 'silver', cat: 'matches', title: 'Magnificent Seven', desc: 'Score seven or more in a match.', icon: 'Flame' },
  { id: 'goalFest', tier: 'bronze', cat: 'matches', title: 'Goal Fest', desc: 'Play in a match with eight or more goals.', icon: 'PartyPopper' },
  { id: 'superSub', tier: 'bronze', cat: 'matches', title: 'Super Sub', desc: 'A substitute scores for you.', icon: 'Repeat' },
  { id: 'unstoppable', tier: 'gold', cat: 'seasons', title: 'Unstoppable', desc: 'Win ten league games in a row.', icon: 'TrendingUp' },
  { id: 'ironCurtain', tier: 'gold', cat: 'seasons', title: 'Iron Curtain', desc: 'Keep twenty league clean sheets in one season.', icon: 'ShieldCheck' },
  { id: 'goalMachine', tier: 'gold', cat: 'seasons', title: 'Goal Machine', desc: 'Score 90 league goals in one season.', icon: 'Target' },
  { id: 'fortress', tier: 'silver', cat: 'seasons', title: 'Fortress', desc: 'Go a whole league season unbeaten at home.', icon: 'Castle' },
  { id: 'goldenBoot', tier: 'silver', cat: 'squad', title: 'Golden Boot', desc: 'One of your players finishes as the league\'s top scorer.', icon: 'Award' },
  { id: 'academyStar', tier: 'gold', cat: 'squad', title: 'Pride of the Academy', desc: 'A homegrown player in your squad reaches 80 OVR.', icon: 'GraduationCap' },
  { id: 'leagueCup', tier: 'silver', cat: 'trophies', title: 'League Cup Glory', desc: 'Win a league cup.', icon: 'Medal' },
  { id: 'superCup', tier: 'silver', cat: 'trophies', title: 'Super Cup', desc: 'Win a super cup.', icon: 'Medal' },
  { id: 'continental', tier: 'platinum', cat: 'trophies', title: 'Conquer the Continent', desc: 'Win a continental competition.', icon: 'Globe' },
  { id: 'worldChamps', tier: 'platinum', cat: 'trophies', title: 'Champions of the World', desc: 'Win a world club competition.', icon: 'Globe' },
  { id: 'treble', tier: 'platinum', cat: 'trophies', title: 'The Treble', desc: 'Win the league, the domestic cup and a continental trophy in one season.', icon: 'Crown' },
  { id: 'backToBack', tier: 'gold', cat: 'trophies', title: 'Back to Back', desc: 'Win the league in two seasons running.', icon: 'Trophy' },
  { id: 'dynasty', tier: 'platinum', cat: 'trophies', title: 'Dynasty', desc: 'Win five league titles.', icon: 'Crown' },
  { id: 'silverware10', tier: 'gold', cat: 'career', title: 'Silverware Collector', desc: 'Win ten trophies as a manager.', icon: 'Trophy' },
  { id: 'rocketRide', tier: 'gold', cat: 'career', title: 'Rocket Ride', desc: 'Win promotion twice with the same club.', icon: 'Rocket' },
  { id: 'loyal', tier: 'silver', cat: 'career', title: 'In It for the Long Haul', desc: 'Manage the same club for five seasons.', icon: 'Calendar' },
  { id: 'veteran', tier: 'gold', cat: 'career', title: 'Veteran', desc: 'Manage 300 matches.', icon: 'Calendar' },
  { id: 'legend', tier: 'platinum', cat: 'career', title: 'Legend of the Dugout', desc: 'Manage 600 matches.', icon: 'Star' },
  { id: 'worldClass', tier: 'gold', cat: 'career', title: 'World Class', desc: 'Reach a manager reputation of 90.', icon: 'Sparkles' },
];
export const ACH = Object.fromEntries(ACHIEVEMENTS.map((a) => [a.id, a]));

export function unlockAchievement(d, id) {
  const a = ACH[id];
  if (!a || !d.achievements || d.achievements.unlocked[id]) return;
  d.achievements.unlocked[id] = { season: d.calendar.season, day: d.calendar.day, club: getUserClub(d).name };
  const n = Object.keys(d.achievements.unlocked).length;
  // 3.0.5: several unlocked on the same day share one message
  const today = Object.entries(d.achievements.unlocked).filter(([, u]) => u.season === d.calendar.season && u.day === d.calendar.day).map(([k]) => ACH[k]).filter(Boolean);
  const msgId = `msg_ach_${d.calendar.season}_${d.calendar.day}`;
  const foot = `${n} of ${ACHIEVEMENTS.length} achievements unlocked. See them all in Portal › Trophy Cabinet.`;
  const existing = d.inbox.find((m) => m.id === msgId);
  if (existing && today.length > 1) {
    existing.title = `🏆 ${today.length} achievements unlocked`;
    existing.body = `${today.map((x) => `• ${x.title}: ${x.desc}`).join('\n')}\n\n${foot}`;
    existing.read = false;
    return;
  }
  pushInbox(d, { id: msgId, category: 'achievement', title: `🏆 Achievement unlocked: ${a.title}`, body: `${a.desc}\n\n${foot}` });
}

/** Achievement checks after one of your matches. */
export function matchAchievements(d, match, fx) {
  const us = match.userSide;
  const them = other(us);
  const gf = match.score[us];
  const ga = match.score[them];
  const won = match.winner ? match.winner === us : gf > ga;
  const isCup = !!match.competition;
  const A = (id) => unlockAchievement(d, id);
  d.achievements.games = (d.achievements.games || 0) + 1;
  if (d.achievements.games >= 100) A('centurion');
  if (ga === 0) A('cleanSheet');
  if (gf >= 7) A('magnificent7'); // 2.55
  if (gf + ga >= 8) A('goalFest');
  if ((match.goals || []).some((g) => g.side === us && (match.onMinute[g.pid] || 0) > 0)) A('superSub');
  // League streaks and season totals (wins not required).
  const mine = getUserClub(d);
  const recent = d.fixtures.filter((f) => f.result && involves(f, mine.id)).sort((a, b) => b.day - a.day).map((f) => resultLetter(f, mine.id));
  const run = (test) => { let k = 0; for (const r of recent) { if (test(r)) k += 1; else break; } return k; };
  if (run((r) => r === 'W') >= 5) A('winStreak');
  if (run((r) => r === 'W') >= 10) A('unstoppable');
  if (run((r) => r !== 'L') >= 10) A('unbeaten');
  const cleanSheets = d.fixtures.filter((f) => f.result && involves(f, mine.id) && (f.homeId === mine.id ? f.result.away : f.result.home) === 0).length;
  if (cleanSheets >= 10) A('brickWall');
  if (cleanSheets >= 20) A('ironCurtain');
  const leagueGoals = d.fixtures.filter((f) => f.result && involves(f, mine.id)).reduce((t, f) => t + (f.homeId === mine.id ? f.result.home : f.result.away), 0);
  if (leagueGoals >= 90) A('goalMachine');
  // Trophies decided by this match (cup finals in the other competitions).
  if (d.comps && d.comps.list) d.comps.list.filter((c) => c.winnerId === mine.id).forEach((c) => A(c.kind === 'continental' ? 'continental' : c.kind === 'world' ? 'worldChamps' : c.kind === 'super' ? 'superCup' : c.kind === 'league' ? 'leagueCup' : null));
  ((match.appeared && match.appeared[us]) || []).forEach((pid) => { const p = d.players[pid]; if (p && p.homegrown && p.age <= 18) A('youthDebut'); });
  if (!won) return;
  A('firstWin');
  if (gf - ga >= 5) A('thrashing');
  if (us === 'away' && gf - ga >= 4) A('awayDay');
  // Running score for comebacks and late winners.
  let diff = 0;
  let worst = 0;
  match.goals.slice().sort((a, b) => a.minute - b.minute).forEach((g) => { diff += g.side === us ? 1 : -1; worst = Math.min(worst, diff); });
  if (worst <= -2) A('comeback');
  const ours = match.goals.filter((g) => g.side === us).sort((a, b) => a.minute - b.minute);
  const last = ours[ours.length - 1];
  if (last && last.minute >= 88 && gf - ga === 1 && !match.shootout) A('lateWinner');
  const perPlayer = {};
  ours.forEach((g) => { perPlayer[g.pid] = (perPlayer[g.pid] || 0) + 1; });
  if (Object.values(perPlayer).some((n) => n >= 3)) A('hatTrick');
  const xg = (side) => matchShots(match.events).filter((e) => e.side === side).reduce((t, e) => t + e.shot.xg, 0);
  if (xg(us) * 2 < xg(them) && xg(them) > 0.8) A('robbery');
  if (match.shootout) A('shootout');
  const opp = d.clubs[us === 'home' ? match.awayId : match.homeId];
  if (isCup && opp && ((opp.reputation || 0) - (mine.reputation || 0) >= 12 || divTier(opp.division || 1) < divTier(mine.division || 1))) A('giantKiller');
  if (opp && isDerby(d, mine.id, opp.id)) {
    A('derbyWin');
    const key = `${d.calendar.season}`;
    d.achievements.derby = d.achievements.derby || {};
    const rec = d.achievements.derby[key] || { home: false, away: false };
    if (!isCup) rec[us] = true;
    d.achievements.derby = { [key]: rec };
    if (rec.home && rec.away) A('derbyDouble');
  }
}

/* ---------- 2.58: tactical identity ---------- */

function identityAfterMatch(d, match) {
  const r = learnIdentity(d, match);
  if (!r) return;
  const id = d.identity;
  id.noted = id.noted || {};
  const key = `${r.name}|${d.calendar.season}`;
  if (r.after >= 65 && r.before < 65 && !id.noted[key]) {
    id.noted[key] = true;
    pushInbox(d, { category: 'board', title: `Your style is taking hold: ${r.name}`, body: `The players are starting to know your ideas by heart. Keep playing this way and they'll get even better at it.\n\nTactics → Identity shows your club's style, how established it is and which players suit it.` });
  }
  if (r.after <= 25 && r.before > 25) {
    pushInbox(d, { category: 'board', title: 'The players are confused', body: 'All the changes of style lately mean the squad no longer knows what you want. Settle on a way of playing and stick with it for a while.' });
  }
}

function identityWeekly(d) {
  const id = ensureIdentity(d);
  if (!id || !d.board) return;
  id.week = (id.week || 0) + 1;
  if (id.week % 4) return;
  const phil = d.board.philosophy || [];
  // A board that wants attacking football notices how you play, not only results.
  if (phil.includes('attack') && id.strength >= 40) {
    if (id.prof.att >= 62) changeBoard(d, 1, 'attacking style');
    else if (id.prof.att <= 38) changeBoard(d, -1, 'negative style');
  }
}

export const MODULES = [
  {
    id: 'careers',
    // Runs first at season end, before players age, retire or leave on free transfers.
    onSeasonEnd(d, ctx) {
      const season = d.calendar.season;
      const honour = {};
      const award = (clubId, text) => { if (clubId) (honour[clubId] = honour[clubId] || []).push(text); };
      activeDivs(d).forEach((div) => { const t = ctx.tables[div]; if (t && t[0] && t[0].p > 0) award(t[0].clubId, `${DIVISION_NAMES[div]} champion (S${season})`); });
      (ctx.promoted || []).forEach((id) => award(id, `Promoted (S${season})`));
      if (cupActive(d) && d.cup.winnerId) award(d.cup.winnerId, `${cupName(d)} winner (S${season})`);
      compWinners(d).forEach((w) => award(w.clubId, w.text)); // 2.35
      const boots = activeDivs(d).map((div) => getTopScorers(d, 1, div)[0]).filter(Boolean);
      Object.values(d.players).forEach((p) => {
        if (!p.clubId || !Array.isArray(p.career)) return;
        const club = d.clubs[playingClubId(p)];
        p.career.push({
          season, club: club.name, short: club.short, division: club.division || 1, loan: !!p.loan,
          apps: p.stats.apps, goals: p.stats.goals, assists: p.stats.assists, cupGoals: p.stats.cupGoals || 0, motm: p.stats.motm || 0,
          avgRating: p.ratingCount ? Math.round(p.avgRating * 100) / 100 : 0, ovr: p.ovr, age: p.age,
          // 2.4 detailed league stats (older rows don't have them)
          starts: p.stats.starts || 0, min: p.stats.min || 0, xg: Math.round((p.stats.xg || 0) * 10) / 10, xa: Math.round((p.stats.xa || 0) * 10) / 10,
          kp: p.stats.kp || 0, pas: p.stats.pas || 0, pc: p.stats.pc || 0, tkl: p.stats.tkl || 0, int: p.stats.int || 0, cs: p.stats.cs || 0,
        });
        if (p.stats.apps > 0) (honour[playingClubId(p)] || []).forEach((h) => p.honours.push(h));
        if (boots.some((b) => b.id === p.id)) p.honours.push(`Golden Boot, ${DIVISION_NAMES[club.division || 1]} (S${season}, ${p.stats.goals} ${pl(p.stats.goals, 'goals')})`);
      });
    },
  },
  {
    id: 'awards',
    slice: { key: 'awards', defaults: () => ({ history: [], ceremony: null }) },
    // Runs right after careers, while season stats are intact and loanees still count for their loan club.
    onSeasonEnd(d, ctx) {
      const results = activeDivs(d).map((div) => computeAwards(d, div, ctx.tables && ctx.tables[div])).filter(Boolean);
      if (!results.length) return;
      results.forEach((a) => {
        d.awards.history.push(a);
        const tag = `S${a.season}${a.division !== 1 ? `, ${divShort(a.division)}` : ''}`;
        const give = (e, label) => { if (e && d.players[e.pid]) { d.players[e.pid].honours = d.players[e.pid].honours || []; d.players[e.pid].honours.push(`${label} (${tag})`); } };
        give(a.pots, 'Player of the Season');
        give(a.young, 'Young Player of the Season');
        give(a.glove, 'Golden Glove');
        a.tots.forEach((e) => give(e, 'Team of the Season'));
        logNews(d, { type: 'league', clubId: a.pots.clubId, text: `${DIVISION_NAMES[a.division]} awards: ${a.pots.name} (${a.pots.short}) is Player of the Season${a.young ? `, ${a.young.name} wins Young Player` : ''}.` });
        // Our winners get a morale lift.
        [a.pots, a.young, a.boot, a.glove, ...a.tots].forEach((e) => { const p = e && d.players[e.pid]; if (p && p.clubId === d.userClubId) p.morale = clamp(p.morale + 6, 1, 100); });
      });
      d.awards.ceremony = d.calendar.season;
    },
  },
  {
    id: 'staff',
    // Staff are people at every club (systems/staff.js): computer clubs fill empty posts weekly; the staff year
    // (ageing, retirement, contracts, poaching) runs at the start of each season.
    onDay(d, ctx) { if (ctx.day % 7 === 3) weeklyStaffMarket(d); if (ctx.day % 7 === 6) weeklyStaffApproaches(d); expireStaffApproaches(d); }, // 2.29
    onSeasonStart(d) { seasonStaffChanges(d, { pushInbox, logNews }); },
  },
  {
    id: 'clauses',
    onMatch(d, { match }) {
      if (!match.userSide) return;
      match.appeared[match.userSide].forEach((pid) => {
        const p = d.players[pid];
        if (!p || !p.addOns || !p.addOns.length) return;
        p.addOns = p.addOns.filter((a) => {
          if ((p.clubApps || 0) < a.apps) return true;
          const user = getUserClub(d);
          const to = d.clubs[a.clubId];
          user.budget -= a.amount;
          book(d, 'transfersOut', -a.amount);
          if (to) to.budget += a.amount;
          pushInbox(d, { category: 'finance', title: `Add-on paid: ${p.name}`, body: `${p.name} has made ${a.apps} appearances for us, triggering the ${formatMoney(a.amount)} add-on owed to ${to ? to.name : 'his former club'}.` });
          return false;
        });
      });
    },
  },
  {
    id: 'dressingRoom',
    onDay(d, ctx) { if (ctx.day % 7 === 3) weeklyDressingRoom(d); },
  },
  {
    id: 'tacticFamiliarity',
    onDay(d) { trainFamiliarity(getUserClub(d).tactics, userStaffEffect(d, 'assistant') * planSchedule(d.training).famMult * traitFx.famMult(d)); }, // 2.29: a Tactician assistant
  },
  {
    id: 'internationals',
    slice: {
      key: 'intl',
      defaults: () => ({
        rankings: Object.fromEntries(NATION_CODES.map((c) => [c, NATIONS[c].base * 20])),
        phantoms: Object.fromEntries(NATION_CODES.map((c) => [c, Array.from({ length: 22 }, () => Math.round(NATIONS[c].base + rand(-15, -1))).sort((a, b) => b - a)])),
        breaks: [], breakSeason: 0, reports: [], lastSquads: {},
      }),
    },
    onDay(d, ctx) {
      if (d.intl.breakSeason !== d.calendar.season) { ensureIntl(d); d.intl.breaks = pickBreakDays(d); d.intl.breakSeason = d.calendar.season; } // 2.38: all 59 teams
      if (d.intl.breaks.includes(ctx.day)) runInternationalBreak(d);
      if (ctx.day % 7 === 1) natBreakReminder(d, pushInbox); // 2.31
      d.inbox.forEach((m) => { if (m.action && m.action.kind === 'natJob' && m.action.status === 'pending' && ctx.day > m.action.expiresDay) m.action.status = 'expired'; });
    },
    onSeasonEnd(d) { // 2.31: the summer tournament, then national team vacancies
      runTournament(d, pushInbox, logNews);
      natJobOffers(d, pushInbox);
    },
  },
  {
    id: 'manager',
    slice: { key: 'manager', defaults: () => ({ reputation: 45, stints: [], sackings: 0, ultimatum: null, sacked: null, lastOfferDay: -99 }) },
    onDay(d, ctx) {
      currentStint(d);
      if (d.manager.sacked || ctx.day % 7 !== 5) return;
      const conf = d.board.confidence;
      const played = leaguePlayed(d); // 2.23.1: judged on games, not on pre-season
      if (conf <= 5 && played >= 4) { sackManager(d, 'The board has lost all confidence.'); return; }
      if (!d.manager.ultimatum && conf < ultimatumAt(d) && played >= 3) { // 2.23: patience depends on the owner
        d.manager.ultimatum = { games: 5, needWins: 2, played: 0, wins: 0, day: ctx.day };
        pushInbox(d, { category: 'board', title: '⚠️ Board ultimatum', body: 'The board has lost patience. We must win at least 2 of our next 5 matches, or you will be relieved of your duties.' });
      }
      // Mid-season interest from bigger clubs when the manager's reputation outgrows the club.
      const user = getUserClub(d);
      if (d.manager.reputation >= user.reputation + 4 && ctx.day - d.manager.lastOfferDay > 60 && Math.random() < 0.05) offerJobs(d, 1);
    },
    onMatch(d, { match }) {
      if (!match.userSide || d.manager.sacked) return;
      const st = currentStint(d);
      const gf = match.score[match.userSide];
      const ga = match.score[other(match.userSide)];
      const won = match.winner ? match.winner === match.userSide : gf > ga;
      const lost = match.winner ? match.winner !== match.userSide : gf < ga;
      st.p += 1;
      if (won) st.w += 1; else if (lost) st.l += 1; else st.d += 1;
      const u = d.manager.ultimatum;
      if (u) {
        u.played += 1;
        if (won) u.wins += 1;
        if (u.wins >= u.needWins) {
          d.manager.ultimatum = null;
          changeBoard(d, 12, 'Ultimatum met');
          pushInbox(d, { category: 'board', title: 'Ultimatum met', body: 'The results have come. The board is satisfied for now and the ultimatum is lifted.' });
        } else if (u.played >= u.games) {
          sackManager(d, `We won only ${u.wins} of the ${u.games} ${pl(u.games, 'games')} the board demanded.`);
        }
      }
    },
    onSeasonEnd(d, ctx) {
      const st = currentStint(d);
      const div = userDivision(d);
      const table = (ctx.tables && ctx.tables[div]) || [];
      const pos = table.findIndex((r) => r.clubId === d.userClubId) + 1;
      const target = boardExpectation(d).targetPos;
      let delta = pos ? clamp((target - pos) * 1.5, -8, 10) : 0;
      if (pos === 1) { delta += divTier(div) === 1 ? 8 : 4; st.honours.push(`${DIVISION_NAMES[div]} champions (S${d.calendar.season})`); }
      if ((ctx.promoted || []).includes(d.userClubId)) { delta += 4; if (pos !== 1) st.honours.push(`Promoted (S${d.calendar.season})`); }
      if ((ctx.relegated || []).includes(d.userClubId)) delta -= 6;
      if (cupActive(d) && d.cup.winnerId === d.userClubId) { delta += 4; st.honours.push(`${cupName(d)} winners (S${d.calendar.season})`); }
      compWinners(d).filter((w) => w.clubId === d.userClubId).forEach((w) => { delta += w.mgr; st.honours.push(`${w.name} winners (S${d.calendar.season})`); }); // 2.35
      const club = getUserClub(d);
      delta += (club.reputation - 60) * 0.03; // managing a big club raises your profile
      d.manager.reputation = clamp(Math.round(d.manager.reputation + delta), 1, 99);
    },
    onSeasonStart(d) { if (!d.manager.sacked) offerJobs(d, 2); },
  },
  {
    id: 'seasonReview', // 2.34: what the review compares against (budget, reputation, board, fans, squad ratings)
    onDay(d) { ensureReviewSnapshot(d); },
  },
  {
    id: 'managerCareer', // 2.32: licences, traits, Job Centre (systems/mgr.js)
    onDay(d, ctx) {
      ensureMgr(d);
      courseDay(d, pushInbox);
      vacancyDay(d);
      applicationsDay(d, pushInbox, changeBoard);
      if (ctx.day % 7 === 5 && !d.manager.sacked) weeklyAiSackings(d, Object.fromEntries(activeDivs(d).map((div) => [div, computeTable(d, div)])), logNews);
    },
    onMatch(d, { match }) {
      if (!match.userSide || d.manager.sacked) return;
      const gf = match.score[match.userSide];
      const ga = match.score[other(match.userSide)];
      const won = match.winner ? match.winner === match.userSide : gf > ga;
      const lost = match.winner ? match.winner !== match.userSide : gf < ga;
      const oppId = match.userSide === 'home' ? match.awayId : match.homeId;
      mgrAfterMatch(d, { won, lost, oppId, lineupIds: getUserClub(d).tactics.lineup }, pushInbox);
    },
    onSeasonEnd(d) { mgrSeasonEnd(d, pushInbox); },
  },
  {
    id: 'lineupTidy',
    onDay(d) { tidyUserLineup(d); },
    onSeasonStart(d) { tidyUserLineup(d); aiChooseFormations(d); },
  },
  {
    id: 'loans',
    slice: { key: 'loans', defaults: () => ({ out: [] }) },
    onDay(d, ctx) {
      processLoans(d); // 2.19: wage splits, promises, half-season returns (nothing unless such loans exist)
      if (ctx.day % CONFIG.LOAN.REPORT_EVERY !== 0) return;
      const list = userLoanees(d);
      if (!list.length) return;
      pushInbox(d, { category: 'transfer', title: `Loan report: ${list.length} player${list.length === 1 ? '' : 's'} out on loan`, body: ['How our loanees are getting on:', '', ...list.map((p) => loanLine(d, p))].join('\n') });
    },
    // Runs right after careers (so the season row shows the loan club) and before contracts.
    onSeasonEnd(d) {
      seasonEndLoans(d); // 2.19: options to buy, and borrowed players go back
      [...d.loans.out].forEach((pid) => returnFromLoan(d, pid, 'ended'));
    },
  },
  {
    id: 'board',
    slice: { key: 'board', defaults: () => ({ confidence: 60, fanMood: 0, target: null }) },
    onSeasonStart(d) {
      d.board.target = { ...computeBoardExpectation(d), season: d.calendar.season, division: userDivision(d) };
      boardSeasonStart(d); // 2.23: objectives, vision, rare takeovers
    },
    onDay(d, ctx) {
      const tg = d.board.target;
      if (!tg || tg.season !== d.calendar.season) d.board.target = { ...computeBoardExpectation(d), season: d.calendar.season, division: userDivision(d) };
      ensureBoard(d); // 2.23
      if (ctx.day % 56 === 28) boardMeeting(d);
      if (ctx.day % 7 !== 0) return;
      d.board.fanMood = Math.round(d.board.fanMood * 0.7 * 1000) / 1000;
      const c = d.board.confidence; // patience slowly returns toward neutral between results
      d.board.confidence = c < 55 ? c + 1 : c > 65 ? c - 1 : c;
    },
    onMatch(d, { match, fixture }) {
      if (!match.userSide) return;
      const us = match.userSide;
      const gf = match.score[us];
      const ga = match.score[other(us)];
      const won = match.winner === us;
      const lost = match.winner === other(us);
      const isCup = !!match.competition;
      // Judged against expectations: the opponent's reputation (and division) relative to ours.
      const ours = getUserClub(d);
      const opp = d.clubs[us === 'home' ? match.awayId : match.homeId];
      const strength = (c) => c.reputation + ((c.division || 1) === 1 ? 10 : 0);
      const diff = strength(opp) - strength(ours);
      const tier = diff > 4 ? 1 : diff < -4 ? -1 : 0; // 1 = stronger opponent, -1 = weaker
      let delta = 0;
      if (won) delta = 2 + tier; // 1..3
      else if (lost) delta = -2 + tier - (ga - gf >= 3 ? 1 : 0); // -1..-4
      else delta = tier; // draw: +1 vs stronger, -1 vs weaker
      if (isCup && won) delta += 1;
      if (isCup && won && fixture.roundIndex === d.cup.rounds.length - 1) delta += 6;
      const promise = d.press.promise;
      if (promise && promise.fixtureId === fixture.id) {
        if (promise.type === 'unbeaten') {
          if (lost) { delta -= 3; squadPlayers(d).forEach((p) => { p.morale = clamp(p.morale - 2, 1, 100); }); }
          else { delta += won ? 1 : 2; squadPlayers(d).forEach((p) => { p.morale = clamp(p.morale + 1, 1, 100); }); }
        } else if (won) { delta += 3; squadPlayers(d).forEach((p) => { p.morale = clamp(p.morale + 2, 1, 100); }); }
        else if (lost) { delta -= 4; squadPlayers(d).forEach((p) => { p.morale = clamp(p.morale - 3, 1, 100); }); }
        d.press.promise = null;
      }
      if (delta) changeBoard(d, delta, lost ? `defeat to ${match.names[other(us)]}` : '');
    },
    onSeasonEnd(d, ctx) {
      const div = userDivision(d);
      const table = ctx.tables[div] || [];
      const pos = table.findIndex((r) => r.clubId === d.userClubId) + 1;
      const target = boardExpectation(d).targetPos;
      let delta = clamp((target - pos) * 4, -20, 20);
      const notes = [`We finished ${ordinal(pos)} against a target of ${ordinal(target)} or better.`];
      if (pos === 1) { delta += 15; notes.push('Champions!'); }
      if ((ctx.promoted || []).includes(d.userClubId)) { delta += 15; notes.push('Promotion won.'); }
      if ((ctx.relegated || []).includes(d.userClubId)) { delta -= 25; notes.push('Relegation is a serious blow.'); }
      if (cupActive(d) && d.cup.winnerId === d.userClubId) { delta += 10; notes.push('The Cup is in the trophy cabinet.'); }
      changeBoard(d, delta, 'end-of-season review');
      const [mood] = boardMood(d.board.confidence);
      pushInbox(d, { category: 'board', title: `Board review: ${mood} (${d.board.confidence}/100)`, body: `${notes.join(' ')}\n\nBoard confidence ${delta >= 0 ? 'rose' : 'fell'} by ${Math.abs(delta)} to ${d.board.confidence}/100.` });
      boardSeasonEnd(d, ctx); // 2.23: the other objectives and the long-term vision
    },
  },
  {
    id: 'press',
    slice: { key: 'press', defaults: () => ({ pending: null, promise: null, lastPreFixtureId: null }) },
  },
  {
    id: 'fitness',
    onSeasonStart(d) {
      // Pre-season: nobody is fully match sharp on day one.
      Object.values(d.players).forEach((p) => { p.sharp = Math.min(sharpOf(p), SHARP.PRESEASON); p.lastPlayedDay = d.calendar.day; });
    },
    onDay(d) {
      const rec = {};
      const userSched = planSchedule(d.training); // 2.21: the user's week (old preset numbers if untouched)
      const staffRecovery = (clubId) => (rec[clubId] === undefined ? (rec[clubId] = staffEffectFor(d, clubId, 'fitnessRecovery')) : rec[clubId]);
      Object.values(d.players).forEach((p) => {
        if (!p.clubId) return;
        let recovery = CONFIG.DAILY_FITNESS_RECOVERY;
        if (p.clubId === d.userClubId && d.training) {
          recovery += userSched.recovery;
          if (p.trainingFocus === 'Physical Conditioning') recovery += 2;
          recovery += userFacility(d, 'medical').recovery;
        }
        recovery += staffRecovery(p.clubId);
        p.fitness = Math.min(100, p.fitness + recovery);
        // Match sharpness: lost without games, partly kept up by training.
        const day = d.calendar.day;
        if (typeof p.lastPlayedDay !== 'number' || p.lastPlayedDay > day) p.lastPlayedDay = day;
        const sh = sharpOf(p);
        if (p.injuryDays > 0) p.sharp = Math.max(20, sh - SHARP.INJURED_LOSS);
        else {
          const practice = p.clubId === d.userClubId && d.training && userSched.practice;
          const cap = practice ? SHARP.PRACTICE_CAP : SHARP.TRAIN_CAP;
          if (sh < cap) p.sharp = Math.min(cap, sh + (practice ? SHARP.PRACTICE_GAIN : SHARP.TRAIN_GAIN));
          else if (day - p.lastPlayedDay > SHARP.GRACE_DAYS) p.sharp = Math.max(cap, sh - SHARP.DECAY);
          else p.sharp = sh;
        }
        if (p.injuryDays > 0) {
          p.injuryDays -= 1;
          p.injuredFor = (p.injuredFor || 0) + 1; // 3.2.3: days out, for the "fit again" message
          if (p.injuryDays === 0) {
            if (p.clubId === d.userClubId) {
              const out = p.injuredFor;
              pushInbox(d, { category: 'medical', title: `${p.name} is fit again`, body: `The medical team has cleared ${p.name} to return to full training after ${out} ${out === 1 ? 'day' : 'days'} out. He is available for selection, though he may need a game or two to get his sharpness back.`, ref: { playerId: p.id, back: true, days: out } });
            }
            delete p.injuredFor;
          }
        }
      });
    },
  },
  {
    id: 'finance',
    onDay(d, ctx) {
      if (ctx.day % 7 !== 0) return;
      Object.values(d.clubs).forEach((c) => {
        const bill = getWageBill(d, c.id);
        c.budget -= bill;
        if (c.id === d.userClubId) book(d, 'wages', -bill);
        if (c.id !== d.userClubId && CONFIG.AI_RUNNING_COST) c.budget -= round1k(M(CONFIG.AI_RUNNING_COST * CONFIG.ECONOMY.AI_COST * c.reputation * 1000));
        c.lastWeeklyWages = bill;
      });
      const u = getUserClub(d);
      const staffBill = userStaffWageBill(d);
      u.budget -= staffBill;
      book(d, 'staff', -staffBill);
      u.lastStaffWages = staffBill;
      if (u.budget < 0) {
        pushInbox(d, { category: 'board', title: 'Board concern: club in the red', body: `Our balance is ${formatMoney(u.budget)} after paying ${formatMoney(u.lastWeeklyWages)} in player wages and ${formatMoney(staffBill)} in staff wages. Please sell players or reduce the wage bill.` });
      }
    },
    onMatch(d, ctx) {
      const home = d.clubs[ctx.match.homeId];
      if (home.id === d.userClubId && d.facilities) {
        const g = computeUserGate(d, home, ctx.match);
        ctx.gate = g.income;
        ctx.attendance = g.attendance;
        d.facilities.lastGate = { ...g, season: d.calendar.season, day: d.calendar.day, opponent: ctx.match.names.away, competition: ctx.match.competition };
      } else {
        const cupF = 1.2; // 2.44: as before for league and cup games (league games used to pass as cups)
        ctx.gate = round1k(M((30000 + home.reputation * 1200) * cupF * rand(0.9, 1.1) * CONFIG.ECONOMY.GATE));
      }
      home.budget += ctx.gate;
      if (home.id === d.userClubId) book(d, 'gate', ctx.gate);
    },
    onSeasonEnd(d, ctx) {
      activeDivs(d).forEach((div) => {
        const table = ctx.tables[div] || [];
        table.forEach((row, i) => {
          const [base, step] = CONFIG.ECONOMY.LEAGUE_PRIZE[divTier(div) === 1 ? 1 : 2]; // 2.24
          const prize = round1k(base + (table.length - 1 - i) * step);
          const club = d.clubs[row.clubId];
          club.budget += prize;
          if (club.id === d.userClubId) book(d, 'prize', prize);
          // 2.5: computer clubs sitting on far more than a club of their size usually holds reinvest part of it
          // (ground, wages, scouting), so money doesn't pile up season after season at the top.
          if (club.id !== d.userClubId) {
            const normal = clubBudgetFor(club.reputation) * CONFIG.AI_BUDGET_COMFORT;
            if (club.budget > normal) club.budget = round1k(club.budget - (club.budget - normal) * CONFIG.AI_REINVEST_SHARE);
          }
          if (row.clubId === d.userClubId) {
            pushInbox(d, { category: 'board', title: `Season ${d.calendar.season} prize money`, body: `We finished ${ordinal(i + 1)} in the ${DIVISION_NAMES[div]} and received ${formatMoney(prize)} in league prize money.` });
          }
        });
      });
    },
  },
  {
    id: 'morale',
    onMatch(d, ctx) {
      const { match } = ctx;
      SIDES.forEach((side) => {
        const club = d.clubs[match.lineups[side].clubId];
        const gf = match.score[side];
        const ga = match.score[other(side)];
        const recent = getRecentResults(d, club.id, 3).map((f) => resultLetter(f, club.id));
        const streak = recent.length === 3 && recent.every((r) => r === 'W') ? 2 : recent.length === 3 && recent.every((r) => r === 'L') ? -2 : 0;
        const base = (gf > ga ? 3 : gf < ga ? -3 : 0) + streak;
        const played = new Set(match.appeared[side]);
        const roles = clubRoles(d, club.id);
        const isUser = club.id === d.userClubId;
        const benchedNow = [];
        club.playerIds.forEach((id) => {
          const p = d.players[id];
          if (!p) return;
          let dm = base;
          if (played.has(id)) {
            p.benchStreak = 0;
            const r = match.ratings[id] ?? 6.5;
            if (r >= 8.5) dm += 6;
            else if (r >= 7.5) dm += 4;
            else if (r <= 5.5) dm -= 3;
          } else if (p.injuryDays <= 0) {
            p.benchStreak += 1;
            if (isKeyPlayer(p, roles[id]) && p.benchStreak >= 3) {
              dm -= 6;
              // 3.0.5: once per player a month, and every player left out today in one message
              if (isUser && p.benchStreak === 3 && !(p.ptNotice && p.ptNotice.season === d.calendar.season && d.calendar.day - p.ptNotice.day < 30)) {
                p.ptNotice = { season: d.calendar.season, day: d.calendar.day };
                benchedNow.push(p);
              }
            } else if (roles[id] === 'First Team' && p.benchStreak >= 5) {
              dm -= 3;
            }
          }
          if (dm < 0) dm *= 1.45 - persVal(p, 'temp') * 0.045; // temperament: how hard setbacks hit
          if (dm < 0 && p.clubId === d.userClubId) dm *= traitFx.defeatMorale(d); // 2.29: a Motivator on the staff
          if (dm < 0) dm *= clamp(p.morale / 55, 0.4, 1); // 2.23.1: players already low sink more slowly (no death spirals)
          p.morale = clamp(Math.round(p.morale + dm), 1, 100);
        });
        if (benchedNow.length === 1) {
          const p = benchedNow[0];
          pushInbox(d, { category: 'contract', title: `${p.name} unhappy with playing time`, body: `${p.name} (${p.ovr} OVR, ${roles[p.id]}) has been left out for 3 matches in a row and is frustrated. Start him soon or his morale will keep falling.`, ref: { playerId: p.id } });
        } else if (benchedNow.length > 1) {
          pushInbox(d, { category: 'contract', title: `${benchedNow.length} players unhappy with playing time`, body: `Left out for 3 matches in a row and getting frustrated:\n\n${benchedNow.map((p) => `• ${p.name} (${p.ovr} OVR, ${roles[p.id]})`).join('\n')}\n\nStart them soon or their morale will keep falling.` });
        }
      });
    },
  },
  {
    id: 'records',
    init: () => ({ biggestWin: null, unbeatenRun: 0, bestUnbeatenRun: 0 }),
    onDay(d) { backfillClubRecords(d); },
    onMatch(d, ctx) {
      const { match } = ctx;
      if (!match.userSide) return;
      const r = d.modules.records;
      backfillClubRecords(d);
      const side = match.userSide;
      const opp = match.names[other(side)];
      const gf = match.score[side];
      const ga = match.score[other(side)];
      if (gf > ga) {
        const margin = gf - ga;
        if (!r.biggestWin || margin > r.biggestWin.margin || (margin === r.biggestWin.margin && gf > r.biggestWin.gf)) {
          r.biggestWin = { margin, gf, ga, opponent: opp, season: d.calendar.season };
        }
      }
      if (ga > gf) {
        const margin = ga - gf;
        if (!r.heaviestDefeat || margin > r.heaviestDefeat.margin || (margin === r.heaviestDefeat.margin && ga > r.heaviestDefeat.ga)) {
          r.heaviestDefeat = { margin, gf, ga, opponent: opp, season: d.calendar.season };
        }
      }
      if (gf >= ga) {
        r.unbeatenRun += 1;
        r.bestUnbeatenRun = Math.max(r.bestUnbeatenRun, r.unbeatenRun);
      } else {
        r.unbeatenRun = 0;
      }
      r.winRun = gf > ga ? (r.winRun || 0) + 1 : 0;
      r.bestWinRun = Math.max(r.bestWinRun || 0, r.winRun);
      if (ctx.attendance && (!r.highestAttendance || ctx.attendance > r.highestAttendance.attendance)) {
        r.highestAttendance = { attendance: ctx.attendance, opponent: opp, season: d.calendar.season };
      }
      // All-time appearances / goals for this club.
      r.allTime = r.allTime || {};
      const bump = (pid, key, n = 1) => {
        const p = d.players[pid];
        if (!p) return;
        const e = r.allTime[pid] || (r.allTime[pid] = { name: p.name, position: p.position, apps: 0, goals: 0, assists: 0, motm: 0, first: d.calendar.season, last: d.calendar.season });
        e[key] += n;
        e.last = d.calendar.season;
      };
      match.appeared[side].forEach((pid) => bump(pid, 'apps'));
      match.goals.filter((g) => g.side === side).forEach((g) => { bump(g.pid, 'goals'); if (g.assistId) bump(g.assistId, 'assists'); });
      if (match.motm && match.appeared[side].includes(match.motm)) bump(match.motm, 'motm');
    },
    onSeasonEnd(d, ctx) {
      const r = d.modules.records;
      backfillClubRecords(d);
      const div = userDivision(d);
      const row = (ctx.tables && ctx.tables[div] || []).find((x) => x.clubId === d.userClubId);
      if (row && row.p && (!r.bestSeason || row.pts > r.bestSeason.pts)) r.bestSeason = { pts: row.pts, w: row.w, d: row.d, l: row.l, pos: (ctx.tables[div].indexOf(row) + 1), division: div, season: d.calendar.season };
      const ours = getSquad(d, d.userClubId).map((p) => ({ p, g: p.stats.goals + (p.stats.cupGoals || 0) })).sort((a, b) => b.g - a.g)[0];
      if (ours && ours.g > 0 && (!r.mostGoalsSeason || ours.g > r.mostGoalsSeason.goals)) r.mostGoalsSeason = { name: ours.p.name, goals: ours.g, season: d.calendar.season };
      // Hall of Fame inductions.
      r.inducted = r.inducted || [];
      Object.entries(r.allTime || {}).forEach(([pid, e]) => {
        if (isHallOfFamer(e) && !r.inducted.includes(pid)) {
          r.inducted.push(pid);
          pushInbox(d, { category: 'news', title: `🏛️ ${e.name} enters the Hall of Fame`, body: `${e.name} joins the club's Hall of Fame: ${e.apps} appearances, ${e.goals} ${pl(e.goals, 'goals')} and ${e.assists} ${pl(e.assists, 'assists')} since season ${e.first}.` });
        }
      });
    },
  },
  {
    id: 'aiTransfers',
    slice: { key: 'news', defaults: () => ({ items: [] }) },
    clubDefaults: (club) => ({ ai: { transferBudget: round1k(Math.max(0, club.budget || 0) * 0.4), wageCap: 0, needs: [], signingsThisSeason: 0 } }),
    onDay(d, ctx) {
      d.inbox.forEach((msg) => {
        if (msg.action && msg.action.kind === 'transferOffer' && msg.action.status === 'pending' && ctx.day > msg.action.expiresDay) {
          msg.action.status = 'expired';
        }
      });
      if (ctx.day % 7 === CONFIG.AI_TRANSFER_WEEKDAY) runAiTransferWeek(d);
    },
    onSeasonStart(d) {
      Object.values(d.clubs).forEach((c) => { if (c.ai) c.ai.signingsThisSeason = 0; });
    },
  },
  {
    id: 'jobOfferCleanup',
    onDay(d, ctx) {
      d.inbox.forEach((x) => { if (x.action && x.action.kind === 'jobOffer' && x.action.status === 'pending' && (ctx.day > x.action.expiresDay || x.action.season !== d.calendar.season)) x.action.status = 'expired'; });
    },
  },
  {
    // 2.15: transfer negotiations (no save data until the first bid, so other games are untouched).
    id: 'negotiations',
    onDay(d) { processNegotiations(d); },
  },
  {
    // 2.20: the user club's finances (TV, sponsors, merchandise, matchday costs, wage budget, bank loans,
    // monthly reports). Dice-free, so match results are unchanged. Runs after 'finance' (which sets ctx.gate).
    id: 'money',
    slice: { key: 'money', defaults: (s) => moneyDefaults(s) },
    onDay(d, ctx) { moneyDay(d, ctx.day); },
    onMatch(d, ctx) { moneyMatch(d, ctx.match, ctx.gate); },
    onSeasonEnd(d, ctx) { moneySeasonEnd(d, ctx.tables); },
    onSeasonStart(d) { moneySeasonStart(d); },
  },
  {
    // 2.18: selling (counter-offers, asking prices, bidding wars, completions, add-ons owed to us).
    id: 'sales',
    onDay(d) { processSales(d); },
  },
  {
    id: 'transferOfferCleanup',
    onSeasonStart(d) {
      d.inbox.forEach((msg) => {
        if (msg.action && msg.action.kind === 'transferOffer' && msg.action.status === 'pending') msg.action.status = 'expired';
      });
    },
  },
  {
    id: 'market',
    onDay(d, ctx) {
      if (ctx.day % 7 !== 1) return;
      Object.values(d.players).forEach((p) => { if (p.clubId) p.value = calcMarketValue(p); });
      refreshMarket(d, true);
      topUpAISquads(d);
    },
  },
  {
    id: 'matchPreview',
    onDay(d) {
      const f = getTodayUserFixture(d);
      if (!f) return;
      // 3.0.5: ordinary league games are on the Next Match card and the pre-match screen already; cup ties and finals still get a note
      if (!f.competition || f.competition === 'league') return;
      const home = f.homeId === d.userClubId;
      const opp = d.clubs[home ? f.awayId : f.homeId];
      const oppDiv = clubDivision(d, opp.id);
      const pos = computeTable(d, oppDiv).findIndex((r) => r.clubId === opp.id) + 1;
      pushInbox(d, { category: 'match', title: `Matchday: ${home ? 'vs' : '@'} ${opp.name}`, body: `${fixtureLabel(f, d)} — ${home ? 'home' : 'away'} against ${opp.name} (currently ${ordinal(pos)} in ${DIVISION_NAMES[oppDiv]}).\n\nCheck fitness and set your lineup in Tactics before kick-off.` });
    },
  },
  {
    id: 'development',
    onSeasonEnd(d) {
      // Overall ratings now change weekly through the training module; the season end just ages everyone.
      // 2.30: first, a few young players have their potential reassessed (breakthroughs and stalls).
      reassessPotential(d).forEach(({ p, delta }) => {
        const mine = p.clubId === d.userClubId;
        if (mine) pushInbox(d, { id: `msg_pot_${p.id}_${d.calendar.season}`, category: 'training', title: delta > 0 ? `${p.name} has kicked on` : `${p.name} has stalled`, body: delta > 0 ? `The coaches have revised ${p.name}'s ceiling up (${delta > 0 ? '+' : ''}${delta}). His season${p.stats.apps >= 10 ? ' of regular football' : ''} has brought him on more than expected.` : `The coaches think ${p.name} may not reach the level they hoped (${delta}).${p.stats.apps === 0 ? ' A season without games has not helped.' : ''}` });
        else if (delta > 0 && p.potential >= 82) logNews(d, { type: 'talent', clubId: p.clubId, text: `${d.clubs[p.clubId].name}'s ${p.name} (${p.age}) is being talked about as one of the best young players around.` });
      });
      Object.values(d.players).forEach((p) => {
        if (!p.clubId) return;
        p.age += 1;
        p.value = calcMarketValue(p);
      });
    },
  },
  {
    id: 'contracts',
    onSeasonEnd(d) {
      const freeAgents = [];
      Object.values(d.clubs).forEach((c) => {
        const isUser = c.id === d.userClubId;
        [...c.playerIds].forEach((id) => {
          const p = d.players[id];
          if (!p) return;
          p.contractYears -= 1;
          if (decideRetirement(d, p, isUser, Math.random)) { // 2.30: a decision by age, minutes and curve
            const rec = recordRetirement(d, p, c);
            removePlayerFromClub(d, id);
            delete d.players[id];
            if (isUser) {
              if (rec.farewell) rec.entry.farewell = true;
              pushInbox(d, { id: `msg_retired_${id}`, category: 'board', title: `${p.name} retires`, body: `${p.name} hangs up his boots at ${p.age}${rec.entry.apps ? ` after ${rec.entry.apps} career appearances and ${rec.entry.goals} ${pl(rec.entry.goals, 'goals')}` : ''}.${rec.farewell ? ' The supporters gave him a standing ovation at his farewell.' : ''}${rec.coach ? ` He is now in Staff search as a ${STAFF_ROLES[rec.coach.role].label} and will join you for less.` : ''}` });
            } else if (rec.notable) logNews(d, { type: 'retire', clubId: c.id, text: `${p.name} (${p.age}) retires after ${rec.entry.apps} career appearances${rec.entry.honours ? ` and ${rec.entry.honours} honours` : ''}.` });
            return;
          }
          if (p.contractYears > 0) return;
          if (isUser) {
            removePlayerFromClub(d, id);
            // 3.0.1: he becomes a free agent like anyone else (before, he wasn't listed and was deleted at the rollover).
            p.contract = defaultContract();
            p.contractYears = 0;
            d.market.listings = d.market.listings.filter((l) => l.playerId !== id);
            d.market.listings.push({ playerId: id, askingPrice: Math.max(M(5000), round1k(p.value * 0.1)), listedDay: d.calendar.day, free: true });
            freeAgents.push(p);
            pushInbox(d, { category: 'transfer', title: `${p.name} leaves on a free`, body: `${p.name}'s contract expired and he has left the club. He's a free agent now, so you could still re-sign him from Transfers before someone else does. Renew contracts from the Squad tab to avoid this.` });
          } else if (!CONFIG.AI_FREE_TRANSFERS || aiKeepsPlayer(d, c, p)) {
            p.contractYears = randInt(1, 3);
            p.wage = calcWage(p);
          } else {
            // Out of contract and not wanted: he leaves on a free and joins the market (FM's Bosman moves).
            removePlayerFromClub(d, id);
            p.contract = defaultContract();
            p.contractYears = 0;
            d.market.listings = d.market.listings.filter((l) => l.playerId !== id);
            d.market.listings.push({ playerId: id, askingPrice: Math.max(M(5000), round1k(p.value * 0.1)), listedDay: d.calendar.day, free: true });
            freeAgents.push(p);
          }
        });
      });
      if (freeAgents.length) {
        const best = freeAgents.slice().sort((x, y) => y.ovr - x.ovr).slice(0, 5);
        logNews(d, { type: 'release', clubId: null, text: `${freeAgents.length} players are out of contract and available on a free, led by ${best.map((p) => `${p.name} (${p.age}, ${p.ovr})`).join(', ')}.` });
      }
      const user = getUserClub(d);
      const signed = [];
      while (user.playerIds.length < CONFIG.MIN_SQUAD) {
        const counts = positionCounts(d, user);
        const pos = POSITIONS.slice().sort((a, b) => (counts[a] - CONFIG.SQUAD_TEMPLATE[a]) - (counts[b] - CONFIG.SQUAD_TEMPLATE[b]))[0];
        const p = generatePlayer({ position: pos, base: clubBaseRating(user.reputation) - 6, clubId: null, ageRange: [17, 20] });
        p.contractYears = 2;
        d.players[p.id] = p;
        addPlayerToClub(d, p.id, user.id);
        signed.push(`${p.name} (${p.position}, ${p.ovr})`);
      }
      // 3.0.1: never start a season without a keeper.
      if (positionCounts(d, user).GK === 0) {
        const p = generatePlayer({ position: 'GK', base: clubBaseRating(user.reputation) - 6, clubId: null, ageRange: [18, 22] });
        p.contractYears = 2;
        d.players[p.id] = p;
        addPlayerToClub(d, p.id, user.id);
        signed.push(`${p.name} (GK, ${p.ovr}) — we had no goalkeeper at all`);
      }
      if (signed.length) {
        pushInbox(d, { category: 'board', title: 'Trialists signed to fill the squad', body: `The squad fell below ${CONFIG.MIN_SQUAD} players, so the board signed these young trialists on 2-year deals: ${signed.join(', ')}.` });
      }
      const expiring = getSquad(d, d.userClubId).filter((p) => p.contractYears === 1 && !p.loanIn);
      if (expiring.length) {
        pushInbox(d, { category: 'transfer', title: 'Contracts entering final year', body: `These players have one year left: ${expiring.map((p) => p.name).join(', ')}.` });
      }
    },
  },
  {
    id: 'academy',
    slice: {
      key: 'academy',
      defaults: (s) => ({ level: 1, prospects: [], nextIntakeDay: s.calendar.day + 10, trialReadyDay: s.calendar.day, intakesTotal: 0 }),
    },
    onDay(d, ctx) { youthDay(d, ctx); }, // 2.22: systems/youth.js
    onSeasonEnd(d) {
      const a = d.academy;
      const leaving = [];
      a.prospects.forEach((p) => { p.age += 1; });
      a.prospects = a.prospects.filter((p) => {
        if (p.age < CONFIG.YOUTH_MAX_AGE) return true;
        leaving.push(p.name);
        return false;
      });
      if (leaving.length) {
        pushInbox(d, { category: 'academy', title: 'Academy graduates moved on', body: `These prospects turned ${CONFIG.YOUTH_MAX_AGE} without being promoted and have left the club: ${leaving.join(', ')}.` });
      }
    },
    onSeasonStart(d, ctx) {
      d.academy.nextIntakeDay = shiftDay(d.academy.nextIntakeDay, ctx.prevDay);
      d.academy.trialReadyDay = shiftDay(d.academy.trialReadyDay, ctx.prevDay);
      youthSeasonStart(d, ctx.prevDay);
    },
  },
  {
    id: 'scouting',
    slice: {
      key: 'scouting',
      defaults: () => ({ scouts: defaultScouts(), activeAssignments: [], shortlist: [], knownPlayers: {}, lastOffer: null, reports: [] }),
    },
    onDay(d, ctx) {
      const sc = d.scouting;
      // 2.25: scouts watching a country report progress weekly.
      sc.activeAssignments.forEach((a) => { if (a.region && ctx.day > a.startDay && (ctx.day - a.startDay) % 7 === 0) watchWeek(d, a); });
      const done = sc.activeAssignments.filter((a) => ctx.day >= a.endDay);
      if (!done.length) return;
      sc.activeAssignments = sc.activeAssignments.filter((a) => ctx.day < a.endDay);
      done.forEach((a) => {
        completeAssignment(d, a);
        // Ongoing briefs keep reporting every two weeks until the scout is recalled.
        if (a.ongoing) sc.activeAssignments.push({ ...a, startDay: ctx.day, endDay: ctx.day + 14, rounds: (a.rounds || 0) + 1 });
      });
    },
    // 2.25: facing a team teaches you about its players.
    onMatch(d, ctx) {
      if (ctx.match && (ctx.match.homeId === d.userClubId || ctx.match.awayId === d.userClubId)) learnFromMatch(d, ctx.match);
    },
    onSeasonStart(d, ctx) {
      const sc = d.scouting;
      sc.activeAssignments.forEach((a) => {
        a.startDay = shiftDay(a.startDay, ctx.prevDay);
        a.endDay = shiftDay(a.endDay, ctx.prevDay);
      });
      sc.shortlist = sc.shortlist.filter((id) => d.players[id] && d.players[id].clubId !== d.userClubId);
      Object.keys(sc.knownPlayers).forEach((id) => { if (!d.players[id]) delete sc.knownPlayers[id]; });
      Object.keys(sc.knowledge || {}).forEach((id) => { if (!d.players[id]) delete sc.knowledge[id]; });
      // Reports on players we've since signed go to the archive: they are what scouts' track records are judged on.
      const signed = (sc.reports || []).filter((r) => d.players[r.playerId] && d.players[r.playerId].clubId === d.userClubId);
      sc.archive = [...signed, ...(sc.archive || [])].slice(0, 80);
      sc.reports = (sc.reports || []).filter((r) => d.players[r.playerId] && d.players[r.playerId].clubId !== d.userClubId);
    },
  },
  {
    id: 'training',
    slice: { key: 'training', defaults: () => ({ trainingSchedule: 'Balanced', lastReport: null }) },
    playerDefaults: () => newPlayerFields(),
    onDay(d, ctx) {
      if (ctx.day % 7 === 0) runWeeklyTraining(d);
    },
  },
  {
    id: 'comps', // 2.35: league cups and super cups (systems/comps.js)
    onSeasonStart(d) { startComps(d, pushInbox); },
    onDay(d) { compsState(d); drawComps(d, pushInbox); },
    onMatch(d, ctx) {
      if (!ctx.fixture || !ctx.fixture.competition || ctx.fixture.competition === 'cup') return;
      compAfterMatch(d, ctx.fixture, ctx.match, { pushInbox, logNews, prize: compPrize });
    },
    onSeasonEnd(d, ctx) { compsSeasonEnd(d, ctx.tables || {}); },
  },
  {
    id: 'cup',
    slice: { key: 'cup', defaults: () => ({ season: 0, rounds: [], byes: [], winnerId: null, seedOrder: [], history: [] }) },
    onDay(d) { drawNextCupRound(d); },
    onMatch(d, ctx) {
      const tie = ctx.fixture;
      if (!tie || tie.competition !== 'cup') return;
      const winnerSide = ctx.match.winner || 'home';
      tie.winnerId = winnerSide === 'home' ? tie.homeId : tie.awayId;
      const loserId = tie.winnerId === tie.homeId ? tie.awayId : tie.homeId;
      const P = CONFIG.CUP_PRIZES;
      const lastRound = d.cup.rounds.length - 1;
      // Winner's score first (it used to read home-away, e.g. "beating X 0-1").
      const finalScore = (t) => { const hw = t.winnerId === t.homeId; const a = hw ? t.result.home : t.result.away; const b = hw ? t.result.away : t.result.home; const pens = t.result.pens ? ` (${hw ? t.result.pens.home : t.result.pens.away}-${hw ? t.result.pens.away : t.result.pens.home} pens)` : ''; return `${a}-${b}${pens}`; };
      if (tie.roundIndex === lastRound) {
        d.cup.winnerId = tie.winnerId;
        cupPrize(d, tie.winnerId, P.winner, `${cupName(d)} winners! ${formatMoney(P.winner)} added to the budget.`);
        cupPrize(d, loserId, P.runnerUp, `${cupName(d)} runners-up prize: ${formatMoney(P.runnerUp)}.`);
        const w = d.clubs[tie.winnerId];
        logNews(d, { type: 'cup', clubId: w.id, text: `${w.name} win the ${cupName(d)}, beating ${d.clubs[loserId].name} ${finalScore(tie)} in the final.` });
        if (w.id === d.userClubId) pushInbox(d, { category: 'cup', title: `🏆 We have won the ${cupName(d)}!`, body: `What a day! ${w.name} are ${cupName(d)} winners after beating ${d.clubs[loserId].name} in the final.` });
      } else {
        const fromFinal = lastRound - tie.roundIndex; // 1 = semi-final, 2 = quarter-final
        const exit = fromFinal === 1 ? P.exitSF : fromFinal === 2 ? P.exitQF : P.exitEarly;
        cupPrize(d, loserId, exit, `We went out of the ${cupName(d)} in the ${tie.roundName} and receive ${formatMoney(exit)}.`);
      }
    },
    onSeasonEnd(d, ctx) {
      if (cupActive(d) && d.cup.winnerId) {
        const final = d.cup.rounds[d.cup.rounds.length - 1].ties[0];
        const runnerUp = final ? (final.winnerId === final.homeId ? final.awayId : final.homeId) : null;
        d.cup.history.push({ season: d.calendar.season, winner: d.clubs[d.cup.winnerId]?.name || '—', runnerUp: runnerUp ? d.clubs[runnerUp]?.name : '—' });
      }
      const nat = divNation(userDivision(d));
      d.cup.seedOrder = nationDivs(nat).sort((a, b) => divTier(a) - divTier(b)).flatMap((div) => (ctx.tables[div] || []).map((r) => r.clubId));
    },
    onSeasonStart(d) { startCup(d); },
  },
  {
    id: 'facilities',
    slice: { key: 'facilities', defaults: () => ({ stadium: 1, training: 1, medical: 1, projects: [], ticketPrice: 'Normal', lastGate: null }) },
    onDay(d, ctx) {
      const f = d.facilities;
      const done = f.projects.filter((pr) => ctx.day >= pr.completeDay);
      f.projects = f.projects.filter((pr) => ctx.day < pr.completeDay);
      done.forEach((pr) => {
        f[pr.facility] = pr.toLevel;
        const lvl = facilityLevel(d, pr.facility, pr.toLevel);
        pushInbox(d, { category: 'facilities', title: `${FACILITIES[pr.facility].label} upgrade complete`, body: `Work is finished: our ${FACILITIES[pr.facility].label.toLowerCase()} is now level ${pr.toLevel} (${lvl.name}).` });
      });
      if (ctx.day % 7 === 0) {
        const upkeep = Object.keys(FACILITIES).reduce((t, k) => t + f[k] * FACILITIES[k].upkeep, 0);
        getUserClub(d).budget -= upkeep;
        book(d, 'facilities', -upkeep);
        f.lastUpkeep = upkeep;
      }
    },
    onSeasonStart(d, ctx) {
      d.facilities.projects.forEach((pr) => { pr.completeDay = shiftDay(pr.completeDay, ctx.prevDay); });
    },
  },
  {
    id: 'divisions',
    clubDefaults: () => ({ division: 1 }),
  },
  {
    id: 'assistant',
    slice: { key: 'assistant', defaults: () => ({ keep: [] }) },
    onSeasonStart(d) {
      d.assistant.keep = d.assistant.keep.filter((id) => d.players[id] && d.players[id].clubId === d.userClubId);
    },
  },
  {
    id: 'lifecycle', // 2.30: veterans thinking of retiring (at the halfway point)
    onDay(d, ctx) {
      if (ctx.day % 7 === 5) veteransThinking(d, pushInbox);
    },
    onSeasonEnd(d) {
      lifeState(d);
      d.inbox.forEach((m) => { if (m.action && m.action.kind === 'retirement' && m.action.status === 'pending') m.action.status = 'lapsed'; });
    },
  },
  {
    // 2.28: supporters, rivalries and the media (systems/fans.js).
    id: 'fans',
    onDay(d, ctx) {
      ensureFans(d);
      if (ctx.day % 7 === 2) weeklyHeadline(d);
      if (ctx.day % 7 === 3) {
        const m = maybeFanForum(d);
        if (m) pushInbox(d, { id: `msg_forum_${d.calendar.season}_${d.calendar.day}`, category: 'news', title: m.title, body: m.body, ...(m.forum ? { action: { kind: 'fanForum', status: 'pending', options: FORUM_OPTIONS, expiresDay: d.calendar.day + 10 } } : {}) });
      }
      d.inbox.forEach((x) => { if (x.action && x.action.kind === 'fanForum' && x.action.status === 'pending' && ctx.day > x.action.expiresDay) x.action.status = 'expired'; });
    },
    onMatch(d, ctx) { if (ctx.match) rivalryAfterMatch(d, ctx.match, ctx); },
    onSeasonEnd(d, ctx) { rivalrySeasonEnd(d, ctx); },
  },
  {
    id: 'contractsMorale',
    slice: { key: 'contracts', defaults: () => ({ lastResult: null }) },
    onDay(d, ctx) {
      checkPromises(d); // 2.26: promises coming due (nothing happens without promises)
      if (ctx.day % 7 === 4) wantsAWord(d); // 2.26: a note from the unhappiest player, at most monthly each
      if (ctx.day % 7 !== 0) return;
      Object.values(d.players).forEach((p) => {
        if (!p.clubId) return;
        const diff = 60 - p.morale; // morale drifts back toward neutral over time (faster from rock bottom)
        p.morale = clamp(p.morale + Math.sign(diff) * Math.min(p.morale < 35 ? 3 : 2, Math.abs(diff)), 1, 100);
      });
      weeklyContractReview(d);
    },
    // 2.23.1: pre-season is a fresh start: everyone's morale moves halfway back to neutral.
    onSeasonStart(d) {
      Object.values(d.players).forEach((p) => { if (p.clubId) p.morale = clamp(Math.round(60 + (p.morale - 60) * 0.5), 1, 100); });
    },
    onSeasonEnd(d) {
      getSquad(d, d.userClubId).forEach((p) => {
        p.contract.rejections = 0;
        if (p.contract.status === 'demanding' && p.contractYears > 1 && p.wage >= fairWage(p) * 0.75) p.contract.status = 'content';
      });
    },
  },
  {
    id: 'rivals',
    slice: { key: 'rivals', defaults: () => ({ records: {}, previewed: null, taunt: null, firedBack: null }) },
    init(s) { assignRivals(s); assignManagers(s); return { v: 1 }; },
    onSeasonStart(d) { assignRivals(d); assignManagers(d); },
    onDay(d, ctx) {
      const user = getUserClub(d);
      if (ctx.day % 7 === 0) {
        Object.values(d.clubs).forEach((c) => { if (c.manager && c.manager.grudge > 0) c.manager.grudge -= 1; });
        assignManagers(d);
        if (!rivalOf(d, d.userClubId)) assignRivals(d);
        // A manager with a grudge tries to poach your best player.
        const enemy = Object.values(d.clubs).filter((c) => c.manager && c.manager.grudge >= 50 && c.budget > 0).sort((a, b) => b.manager.grudge - a.manager.grudge)[0];
        if (enemy && isTransferWindow(ctx.day) && Math.random() < 0.25) {
          const star = getSquad(d, d.userClubId).filter((p) => !p.loan && p.transferStatus !== 'untouchable').sort((a, b) => b.ovr - a.ovr)[0];
          const pending = d.inbox.some((m) => m.action && m.action.kind === 'transferOffer' && m.action.status === 'pending' && m.action.playerId === (star && star.id));
          if (star && !pending) {
            const fee = round1k(star.value * rand(1.15, 1.4));
            pushInbox(d, {
              category: 'transfer',
              title: `${enemy.manager.name} tries to poach ${star.name}`,
              body: `${enemy.name} have bid ${formatMoney(fee)} for ${star.name}. Their manager ${enemy.manager.name} still hasn't forgiven you, and he wants to hurt you where it counts.\n\nAccept, reject, or negotiate. The offer expires in ${CONFIG.OFFER_EXPIRY_DAYS} days.`,
              action: { kind: 'transferOffer', playerId: star.id, clubId: enemy.id, fee, maxFee: round1k(fee * 1.15), countered: false, expiresDay: ctx.day + CONFIG.OFFER_EXPIRY_DAYS, status: 'pending' },
              ref: { playerId: star.id, clubId: enemy.id },
            });
          }
        }
      }
      // Build-up to your next game: derby previews and managers' mind games.
      const soon = allFixtures(d).filter((f) => !f.result && involves(f, d.userClubId) && f.day >= ctx.day && f.day <= ctx.day + 2).sort((a, b) => a.day - b.day)[0];
      if (!soon) return;
      const oppId = soon.homeId === d.userClubId ? soon.awayId : soon.homeId;
      const opp = d.clubs[oppId];
      const derby = isDerby(d, d.userClubId, oppId);
      if (derby && d.rivals.previewed !== soon.id) {
        d.rivals.previewed = soon.id;
        const r = derbyRecord(d, d.userClubId, oppId);
        const lastLine = r.last ? `Last meeting: ${d.clubs[r.last.homeId].name} ${r.last.h}-${r.last.a} ${d.clubs[r.last.awayId].name} (S${r.last.season}).` : 'This will be your first derby in charge.';
        pushInbox(d, {
          category: 'match',
          title: `🔥 Derby week: ${user.name} v ${opp.name}`,
          body: `The whole town is talking about it. ${user.name} against ${opp.name} on ${gameDate(d.calendar.season, soon.day)}.\n\nHead to head: ${user.short} ${r.aWins} ${r.aWins === 1 ? 'win' : 'wins'} · ${r.draws} ${r.draws === 1 ? 'draw' : 'draws'} · ${opp.short} ${r.bWins} ${r.bWins === 1 ? 'win' : 'wins'}.\n${lastLine}\n\nDerby wins lift the dressing room and the board for weeks. Defeats sting just as long. Expect a fierce, physical game.`,
          ref: { clubId: oppId },
        });
      }
      const mgr = opp.manager;
      if (mgr && (!d.rivals.taunt || d.rivals.taunt.fixtureId !== soon.id)) {
        const taunts = (MANAGER_PERSONAS[mgr.persona] || {}).taunts || mgr.grudge >= 40 || derby;
        if (taunts && Math.random() < (derby ? 1 : 0.6)) {
          const quote = managerQuote(d, oppId, 'taunt');
          d.rivals.taunt = { fixtureId: soon.id, clubId: oppId, quote };
          pushInbox(d, { category: 'press', title: `${mgr.name} has a dig at ${user.name}`, body: `${opp.name} manager ${mgr.name} (${mgr.persona}):\n\n“${quote}”\n\nYou can answer him at your pre-match press conference.`, ref: { clubId: oppId } });
        } else d.rivals.taunt = { fixtureId: soon.id, clubId: oppId, quote: null };
      }
    },
    onMatch(d, { match }) {
      const h = match.homeId;
      const a = match.awayId;
      const derby = isDerby(d, h, a);
      if (derby) {
        const k = pairKey(h, a);
        const rec = d.rivals.records[k] || (d.rivals.records[k] = { draws: 0 });
        const hg = match.score.home;
        const ag = match.score.away;
        const winner = match.winner ? (match.winner === 'home' ? h : a) : hg > ag ? h : ag > hg ? a : null;
        if (winner) rec[winner] = (rec[winner] || 0) + 1; else rec.draws += 1;
        rec.last = { season: d.calendar.season, homeId: h, awayId: a, h: hg, a: ag };
        const margin = Math.abs(hg - ag);
        if (winner && margin > ((rec.biggest && rec.biggest.margin) || 0)) rec.biggest = { ...rec.last, margin, winnerId: winner };
      }
      if (!match.userSide) return;
      const us = match.userSide;
      const oppId = us === 'home' ? a : h;
      const opp = d.clubs[oppId];
      const gf = match.score[us];
      const ga = match.score[other(us)];
      const won = match.winner ? match.winner === us : gf > ga;
      const lost = match.winner ? match.winner !== us : gf < ga;
      const user = getUserClub(d);
      if (derby) {
        getSquad(d, d.userClubId).forEach((p) => { p.morale = clamp(p.morale + (won ? 6 : lost ? -6 : 0), 1, 100); });
        if (won || lost) changeBoard(d, won ? 3 : -3, won ? 'derby win' : 'derby defeat');
        if (d.board && typeof d.board.fanMood === 'number') d.board.fanMood = clamp(d.board.fanMood + (won ? 0.05 : lost ? -0.04 : 0), -0.15, 0.25);
        pushInbox(d, {
          category: 'news',
          title: won ? `🔥 Derby delight! ${user.name} ${gf}-${ga} ${opp.name}` : lost ? `Derby misery: ${user.name} ${gf}-${ga} ${opp.name}` : `Honours even in the derby: ${gf}-${ga}`,
          body: won ? `The town is ${user.short}-coloured tonight. The fans are delirious, the players are buzzing and the board is delighted. Bragging rights are yours.` : lost ? `A painful afternoon. ${opp.name} fans will be singing about this for weeks, and the dressing room is hurting. The board is not impressed.` : 'Neither side could land the knockout blow. Both sets of fans go home grumbling.',
          ref: { clubId: oppId },
        });
      }
      if (opp && opp.manager) {
        if (won) changeGrudge(d, oppId, derby ? 10 : 5); else if (lost) changeGrudge(d, oppId, -3);
        const taunted = d.rivals.taunt && d.rivals.taunt.fixtureId === match.fixtureId && d.rivals.taunt.quote;
        if (taunted || (derby && Math.random() < 0.5)) { // 3.0.5: only after he had a dig, or now and then in a derby
          const kind = lost ? 'gloat' : won ? 'excuse' : 'respect';
          pushInbox(d, { category: 'press', title: `${opp.manager.name} reacts`, body: `${opp.name} manager ${opp.manager.name} after the ${gf}-${ga}:\n\n“${managerQuote(d, oppId, kind)}”`, ref: { clubId: oppId } });
        }
        if (d.rivals.firedBack === match.fixtureId) {
          if (won) {
            unlockAchievement(d, 'mindGames');
            getSquad(d, d.userClubId).forEach((p) => { p.morale = clamp(p.morale + 3, 1, 100); });
            pushInbox(d, { category: 'press', title: `${opp.manager.name} eats his words`, body: `You fired back at ${opp.manager.name} before the game, and your players delivered. The papers have had a field day with his pre-match comments.` });
          } else if (lost) {
            getSquad(d, d.userClubId).forEach((p) => { p.morale = clamp(p.morale - 2, 1, 100); });
          }
          d.rivals.firedBack = null;
        }
      }
    },
    onSeasonEnd(d, ctx) {
      // Struggling clubs change managers.
      Object.entries(ctx.tables || {}).forEach(([div, table]) => {
        (table || []).forEach((r, i) => {
          const c = d.clubs[r.clubId];
          if (!c || !c.manager || c.id === d.userClubId) return;
          const bottom = i >= table.length - 2;
          const relegated = (ctx.relegated || []).includes(c.id);
          if (!(relegated ? Math.random() < 0.8 : bottom ? Math.random() < 0.5 : Math.random() < 0.06)) return;
          const old = c.manager;
          c.manager = makeManager(d, c);
          summerVacancy(d, c); // 2.32: listed in the Job Centre for his first weeks
          const text = `${c.name} sack ${old.name} after ${d.calendar.season - old.since + 1} season${d.calendar.season - old.since ? 's' : ''}. ${c.manager.name} (${c.manager.persona}) takes over.`;
          logNews(d, { type: 'manager', clubId: c.id, text });
          if (old.grudge >= 35 || c.id === getUserClub(d).rival) pushInbox(d, { category: 'news', title: `${old.name} sacked by ${c.name}`, body: `${text}${old.grudge >= 35 ? `\n\nOne less enemy for you: ${old.name} never forgave you.` : ''}`, ref: { clubId: c.id } });
        });
      });
    },
  },
  {
    id: 'stories',
    slice: { key: 'stories', defaults: () => ({ active: [], done: {} }) },
    onDay(d, ctx) {
      const st = d.stories;
      // Confidence fades back to normal.
      getSquad(d, d.userClubId).forEach((p) => { if (p.conf) p.conf = Math.abs(p.conf) <= 0.25 ? 0 : p.conf - Math.sign(p.conf) * 0.25; });
      st.active.slice().forEach((story) => {
        const wrapped = ctx.day < story.created; // new season
        if (story.stage === 'choice' && (wrapped || ctx.day - story.created >= 7)) {
          // No answer: the worst-case choice happens by default.
          const msg = d.inbox.find((m) => m.action && m.action.kind === 'story' && m.action.storyId === story.id);
          const fallback = { bigHead: 'praise', lastDance: 'honest', yips: 'drop', homesick: 'tough' }[story.type];
          chooseStory(d, story, fallback);
          if (msg) { msg.action.status = 'expired'; msg.action.chosen = fallback; }
        }
        if (story.stage === 'waiting' && (wrapped || ctx.day >= story.resolveDay)) {
          const happy = resolveStory(d, story);
          if (happy) unlockAchievement(d, 'storyHappy');
          st.active = st.active.filter((x) => x.id !== story.id);
        }
      });
      if (ctx.day % 7 === 3 && Math.random() < 0.5) maybeStartStory(d);
    },
  },
  {
    id: 'deadline',
    onDay(d, ctx) {
      if (d.deadline && !d.deadline.done && d.deadline.day !== ctx.day) {
        // The window has shut: open events lapse.
        d.deadline.done = true;
        d.deadline.events.forEach((e) => { if (e.status === 'open') e.status = 'lapsed'; });
      }
      if (deadlineDays().includes(ctx.day) && (!d.deadline || d.deadline.day !== ctx.day || d.deadline.season !== d.calendar.season)) startDeadlineDay(d);
    },
  },
  {
    id: 'achievements',
    slice: { key: 'achievements', defaults: () => ({ unlocked: {}, games: 0 }) },
    onDay(d, ctx) {
      if (ctx.day % 7 !== 6) return;
      pruneChemistry(d); // 2.57
      identityWeekly(d); // 2.58
      const clubs = new Set((d.manager && d.manager.stints ? d.manager.stints : []).map((st) => st.clubId));
      if (clubs.size >= 3) unlockAchievement(d, 'journeyman');
      // 2.55: career milestones.
      const games = d.achievements.games || 0;
      if (games >= 300) unlockAchievement(d, 'veteran');
      if (games >= 600) unlockAchievement(d, 'legend');
      const m = d.manager || {};
      if ((m.reputation || 0) >= 90) unlockAchievement(d, 'worldClass');
      if (m.rec && (m.rec.trophies || 0) >= 10) unlockAchievement(d, 'silverware10');
      const mine = getUserClub(d);
      if ((mine.playerIds || []).some((id) => d.players[id] && d.players[id].homegrown && d.players[id].ovr >= 80)) unlockAchievement(d, 'academyStar');
    },
    onMatch(d, { match }) {
      if (match.userSide) recordGamesTogether(d, match); // 2.57: partnerships
      if (match.userSide) identityAfterMatch(d, match); // 2.58: tactical identity
      if (!match.userSide || !d.achievements) return;
      const fx = allFixtures(d).find((f) => f.id === match.fixtureId);
      matchAchievements(d, match, fx);
    },
    onSeasonEnd(d, ctx) {
      const div = userDivision(d);
      const table = (ctx.tables && ctx.tables[div]) || [];
      const row = table.find((r) => r.clubId === d.userClubId);
      const pos = table.findIndex((r) => r.clubId === d.userClubId) + 1;
      const champs = pos === 1;
      const cup = cupActive(d) && d.cup.winnerId === d.userClubId;
      if (champs) unlockAchievement(d, 'title');
      if ((ctx.promoted || []).includes(d.userClubId)) unlockAchievement(d, 'promotion');
      if (cup) unlockAchievement(d, 'cupWin');
      if (champs && cup) unlockAchievement(d, 'double');
      if (row && row.p >= 10 && row.l === 0) unlockAchievement(d, 'invincibles');
      // 2.55
      const season = d.calendar.season;
      if (d.identity && d.identity.clubId === d.userClubId) { // 2.58: the style each season
        d.identity.history = [...(d.identity.history || []).filter((h) => h.season !== season), { season, name: styleName(d.identity.prof), strength: Math.round(d.identity.strength), prof: { ...d.identity.prof } }].slice(-15);
      }
      const ach = d.achievements;
      ach.titles = ach.titles || [];
      if (champs && !ach.titles.includes(season)) ach.titles.push(season);
      if (champs && ach.titles.includes(season - 1)) unlockAchievement(d, 'backToBack');
      if (ach.titles.length >= 5) unlockAchievement(d, 'dynasty');
      const cont = compWinners(d).some((w) => w.clubId === d.userClubId && (w.kind === 'continental' || w.kind === 'world'));
      if (champs && cup && cont) unlockAchievement(d, 'treble');
      const homeGames = d.fixtures.filter((f) => f.result && f.homeId === d.userClubId);
      if (homeGames.length >= 5 && homeGames.every((f) => f.result.home >= f.result.away)) unlockAchievement(d, 'fortress');
      const boot = getTopScorers(d, 1, div)[0];
      if (boot && playingClubId(boot) === d.userClubId) unlockAchievement(d, 'goldenBoot');
      const st = (d.manager && d.manager.stints || []).find((x) => x.clubId === d.userClubId && x.toSeason === null);
      if (st && season - st.fromSeason >= 4) unlockAchievement(d, 'loyal');
      if (st && (st.honours || []).filter((h) => /^Promoted/.test(h)).length + ((ctx.promoted || []).includes(d.userClubId) && !(st.honours || []).includes(`Promoted (S${season})`) ? 1 : 0) >= 2) unlockAchievement(d, 'rocketRide');
    },
  },
  MODULES_ATTR,
];

export function runHook(d, hook, ctx = {}) {
  MODULES.forEach((mod) => { if (typeof mod[hook] === 'function') mod[hook](d, ctx); });
  return ctx;
}

/**
 * Deep-merge saved data over defaults: missing or wrongly-typed fields fall back to the default,
 * extra saved fields are kept. This is what keeps old saves loading safely when new fields appear.
 */
export function withDefaults(defaults, value) {
  if (value === undefined || value === null) return defaults;
  if (defaults === null || defaults === undefined) return value;
  if (Array.isArray(defaults)) return Array.isArray(value) ? value : defaults;
  if (typeof defaults === 'object') {
    if (typeof value !== 'object' || Array.isArray(value)) return defaults;
    const out = { ...value };
    Object.keys(defaults).forEach((k) => { out[k] = withDefaults(defaults[k], value[k]); });
    return out;
  }
  return typeof value === typeof defaults ? value : defaults;
}

/**
 * Modules may declare:
 *  - init(state)          -> private slice at state.modules[id]
 *  - slice { key, defaults(state) } -> top-level slice at state[key], back-filled on every load
 *  - playerDefaults()     -> per-player fields, back-filled on every player on every load
 *  - clubDefaults(club)   -> per-club fields (e.g. AI budgets), back-filled on every load
 */
export function ensureModules(s) {
  s.modules = s.modules || {};
  ensureAttrs(s);
  ensurePlayerExtras(s);
  // Older saves have no game id: derive a stable one, so copies of the same game on two devices still match.
  if (s.meta && !s.meta.gameId) s.meta.gameId = `legacy_${s.meta.createdAt || 'x'}_${s.userClubId}`;
  MODULES.forEach((mod) => {
    if (typeof mod.init === 'function' && s.modules[mod.id] === undefined) s.modules[mod.id] = mod.init(s);
    if (mod.slice) s[mod.slice.key] = withDefaults(mod.slice.defaults(s), s[mod.slice.key]);
    if (mod.clubDefaults && s.clubs) {
      Object.keys(s.clubs).forEach((id) => { s.clubs[id] = withDefaults(mod.clubDefaults(s.clubs[id], s), s.clubs[id]); });
    }
    if (mod.playerDefaults && s.players) {
      Object.keys(s.players).forEach((id) => { s.players[id] = withDefaults(mod.playerDefaults(), s.players[id]); });
    }
  });
  ensureStaff(s); // last: scouting must exist so your scouts can be linked to it
  return s;
}

/**
 * Does a computer club renew a player whose contract is up? It keeps its regulars and promising youngsters, usually
 * keeps squad players under 30, and mostly lets older fringe players go.
 */
export function aiKeepsPlayer(d, c, p) {
  if (isRegular(d, p)) return Math.random() < 0.95;
  if (p.age <= 23 && p.potential >= p.ovr + 4) return Math.random() < 0.9;
  if (c.playerIds.length <= CONFIG.AI_MIN_SQUAD) return true;
  return Math.random() < (p.age >= 30 ? 0.3 : 0.6);
}
