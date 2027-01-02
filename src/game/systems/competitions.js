// FM-Lite · game/systems/competitions.js (split from FootballManager.jsx; see ARCHITECTURE.md)
import { pl } from '../plural.js';
import { REAL_GATE, baseDemand, clubGround } from '../stadium.js';
import { M } from '../moneyScale.js';
import { book } from './money.js';
import { CONFIG, DIVISION_NAMES, FACILITIES, TICKET_PRICES, divBelow, divNation, divTier, isTransferWindow, pairedDiv, promotionPlaces, seasonCupDays } from '../config.js';
import { clubsInDivision } from '../factories.js';
import { allFixtures, clubDivision, computeTable, cupActive, getNextUserFixture, getRecentResults, getSquad, getUserClub, involves, playingClubId, resultLetter, userDivision, userLoanees, cupName } from '../selectors.js';
import { changeGrudge } from './fun.js';
import { isFreshDeal, pushInbox } from './scouting.js';
import { addPressTopics, followUpFor, pressPack, reporterFor } from './pressPack.js';
import { clamp, formatMoney, gameDate, ordinal, pick, rand, round1k, uid } from '../utils.js';



/* ---------- cup ---------- */

export function makeCupTie(d, roundIndex, homeId, awayId) {
  const r = d.cup.rounds[roundIndex];
  return {
    id: uid('cup'), competition: 'cup', season: d.calendar.season, roundIndex, roundName: r.name, round: r.short,
    day: r.day, homeId, awayId, neutral: roundIndex === d.cup.rounds.length - 1, result: null, winnerId: null,
  };
}

export const CUP_ROUND_NAMES = { 2: ['Final', 'F'], 4: ['Semi-finals', 'SF'], 8: ['Quarter-finals', 'QF'], 16: ['Round of 16', 'R16'], 32: ['Round of 32', 'R32'] };

/** Bracket for n clubs: the lowest seeds play a preliminary round down to a power of two. */
export function cupStructure(n) {
  let main = 2;
  while (main * 2 <= n) main *= 2;
  const prelimClubs = (n - main) * 2;
  const names = [];
  if (prelimClubs > 0) names.push(['Preliminary Round', 'PR']);
  for (let t = main; t >= 2; t /= 2) names.push(CUP_ROUND_NAMES[t] || [`Round of ${t}`, `R${t}`]);
  const all = seasonCupDays();
  const days = all.slice(-names.length);
  // More rounds than cup dates (a very big nation on the classic calendar): the earliest rounds share the first date.
  while (days.length < names.length) days.unshift(all[0]);
  return { byes: n - prelimClubs, rounds: names.map(([name, short], i) => ({ name, short, day: days[i], ties: [] })) };
}

export function startCup(d) {
  // The cup is played in the nation the user manages in.
  const nat = divNation(userDivision(d));
  d.cup.nation = nat; // 2.34.1: names the cup
  const ids = Object.keys(d.clubs).filter((id) => divNation(d.clubs[id].division || 1) === nat);
  const idSet = new Set(ids);
  const order = d.cup.seedOrder && d.cup.seedOrder.length === ids.length && d.cup.seedOrder.every((id) => idSet.has(id))
    ? d.cup.seedOrder
    : ids.map((id) => d.clubs[id]).sort((a, b) => divTier(a.division || 1) - divTier(b.division || 1) || b.reputation - a.reputation).map((c) => c.id);
  const structure = cupStructure(order.length);
  const byes = order.slice(0, structure.byes);
  const rest = order.slice(structure.byes);
  d.cup.season = d.calendar.season;
  d.cup.winnerId = null;
  d.cup.byes = byes;
  d.cup.rounds = structure.rounds;
  const pairs = [];
  for (let i = 0; i < rest.length / 2; i += 1) pairs.push([rest[i], rest[rest.length - 1 - i]]);
  d.cup.rounds[0].ties = pairs.map(([a, b]) => (Math.random() < 0.5 ? makeCupTie(d, 0, a, b) : makeCupTie(d, 0, b, a)));
  const userTie = d.cup.rounds[0].ties.find((t) => involves(t, d.userClubId));
  const body = userTie
    ? `We've been drawn ${userTie.homeId === d.userClubId ? 'at home to' : 'away at'} ${d.clubs[userTie.homeId === d.userClubId ? userTie.awayId : userTie.homeId].name} in the First Round on ${gameDate(d.calendar.season, userTie.day)}.`
    : `As one of the top ${byes.length} seeds we have a bye straight into the ${d.cup.rounds[1] ? d.cup.rounds[1].name : 'next round'}.`;
  pushInbox(d, { category: 'cup', title: `${cupName(d)} draw: Season ${d.calendar.season}`, body: `${body}\n\n${cupName(d)} ties are played midweek. Watch your players' fitness and rotate where needed.` });
}

/** Draw a round as soon as the previous one is complete. */
export function drawNextCupRound(d) {
  if (!cupActive(d) || d.cup.winnerId) return;
  const rounds = d.cup.rounds;
  for (let i = 1; i < rounds.length; i += 1) {
    if (rounds[i].ties.length) continue;
    const prev = rounds[i - 1];
    if (!prev.ties.length || prev.ties.some((t) => !t.winnerId)) return;
    const entrants = [...(i === 1 ? d.cup.byes : []), ...prev.ties.map((t) => t.winnerId)].sort(() => Math.random() - 0.5);
    for (let k = 0; k < entrants.length; k += 2) rounds[i].ties.push(makeCupTie(d, i, entrants[k], entrants[k + 1]));
    const userTie = rounds[i].ties.find((t) => involves(t, d.userClubId));
    if (userTie) {
      const opp = d.clubs[userTie.homeId === d.userClubId ? userTie.awayId : userTie.homeId];
      const venue = userTie.neutral ? 'at a neutral venue' : userTie.homeId === d.userClubId ? 'at home' : 'away';
      pushInbox(d, { category: 'cup', title: `${cupName(d)} ${rounds[i].name} draw: ${opp.name}`, body: `We face ${opp.name} ${venue} on ${gameDate(d.calendar.season, userTie.day)}.` });
    }
    return;
  }
}

export function cupPrize(d, clubId, amount, reason) {
  d.clubs[clubId].budget += amount;
  if (clubId === d.userClubId) book(d, 'prize', amount);
  if (clubId === d.userClubId) pushInbox(d, { category: 'cup', title: `${cupName(d)} prize money: ${formatMoney(amount)}`, body: reason });
}

/* ---------- facilities ---------- */

export function computeUserGate(d, club, match) {
  const f = d.facilities;
  const ground = clubGround(d, club); // 2.40: the club's real ground (plus upgrades)
  const capacity = ground.capacity;
  const ticket = TICKET_PRICES[f.ticketPrice] || TICKET_PRICES.Normal;
  const recent = getRecentResults(d, club.id, 5).map((x) => resultLetter(x, club.id));
  const formF = 0.85 + recent.filter((r) => r === 'W').length * 0.06;
  const table = computeTable(d);
  const pos = table.findIndex((r) => r.clubId === club.id);
  const posF = pos < 3 ? 1.15 : pos >= table.length - 3 ? 0.9 : 1;
  const compF = match.neutral ? 1.6 : 1.2; // 2.44: league and cup crowds keep the 1.2 the economy was tuned with (league games used to pass as cups)
  const fanF = 1 + ((d.board && d.board.fanMood) || 0);
  const demand = Math.round((ground.base ? baseDemand(club, ground.base) : 4000 + club.reputation * 180) * formF * posF * compF * ticket.demand * fanF * rand(0.92, 1.08));
  const attendance = Math.min(capacity, demand);
  return { attendance, capacity, demand, income: round1k(M(attendance * ticket.price * CONFIG.ECONOMY.GATE * (ground.base ? REAL_GATE : 1))), ticketPrice: ticket.price };
}

/* ---------- board confidence ---------- */

export const boardMood = (c) => (c >= 80 ? ['Delighted', 'text-emerald-300'] : c >= 65 ? ['Pleased', 'text-lime-300'] : c >= 45 ? ['Content', 'text-slate-200'] : c >= 25 ? ['Uneasy', 'text-amber-300'] : ['Under pressure', 'text-rose-300']);

export function changeBoard(d, delta, reason) {
  const before = d.board.confidence;
  d.board.confidence = clamp(Math.round(before + delta), 0, 100);
  if (before >= 30 && d.board.confidence < 30) {
    pushInbox(d, { category: 'board', title: "The board's patience is wearing thin", body: `Board confidence has dropped to ${d.board.confidence}/100${reason ? ` (${reason})` : ''}. Results need to improve quickly.` });
  }
}

/* ---------- press conferences ---------- */

export const squadPlayers = (d) => getSquad(d, d.userClubId);

/** Builds 2–3 questions from the current situation. Each answer carries its effects; nothing is applied yet. */
export const shuffled = (arr) => arr.map((x) => [Math.random(), x]).sort((a, b) => a[0] - b[0]).map((x) => x[1]);
export const firstName = (p) => p.name.split(' ')[0];

/**
 * Press conference questions. One "headline" question about the match, then 1–2 extra questions picked at random
 * from whatever is topical (form, injuries, players, the table, the window, the fans...). Answer order and the
 * phrasing of most questions vary, so conferences rarely repeat.
 */
/** 2.56.1: the press conference's own random numbers (never the game's). */
export function pressRng(seed) {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i += 1) { h ^= seed.charCodeAt(i); h = Math.imul(h, 16777619); }
  let a = h >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const pressDay = (d) => d.calendar.season * 400 + d.calendar.day;

export function buildPressQuestions(d, phase, fixture) {
  // 2.56.1: the press has its own random numbers (seeded by fixture and day), so conferences never change results.
  const rnd = pressRng(`${fixture.id}|${phase}|${d.calendar.season}|${d.calendar.day}`);
  const pick = (arr) => arr[Math.floor(rnd() * arr.length)];
  const shuffled = (arr) => arr.map((x) => [rnd(), x]).sort((a, b) => a[0] - b[0]).map((x) => x[1]);
  // What was asked recently (topic + player), so the same questions and the same players don't keep coming back.
  d.press.asked = (d.press.asked || []).filter((x) => pressDay(d) - x.t < 120);
  const askedAgo = (key, pid) => { const hit = d.press.asked.filter((x) => x.k === key && (pid === undefined || x.p === pid)).map((x) => pressDay(d) - x.t); return hit.length ? Math.min(...hit) : Infinity; };
  const recentPids = new Set(d.press.asked.filter((x) => x.p && pressDay(d) - x.t < 35).map((x) => x.p));
  /** One of the top candidates, skipping players asked about recently. */
  const choose = (list, n = 3) => { const fresh = list.filter((p) => !recentPids.has(p.id)); return fresh.length ? fresh[Math.floor(rnd() * Math.min(n, fresh.length))] : null; };
  const club = getUserClub(d);
  const oppId = fixture.homeId === club.id ? fixture.awayId : fixture.homeId;
  const opp = d.clubs[oppId];
  const home = fixture.homeId === club.id;
  const isCup = !!fixture.competition;
  const qs = [];
  const A = (label, tone, hint, effects = {}) => ({ label, tone, hint, effects });
  // 3.1: every question comes from a named reporter whose beat fits the topic.
  const pack = pressPack(club);
  let curKey = 'headline';
  let lastReporter = null;
  const q = (text, answers) => {
    const reporter = reporterFor(pack, curKey, rnd, lastReporter);
    lastReporter = reporter.key;
    qs.push({ id: `q${qs.length}`, text, reporter, answers: shuffled(answers).map((a, i) => ({ id: `a${i}`, ...a })), answered: null });
  };
  const squad = squadPlayers(d);
  const div = club.division || 1;
  const table = computeTable(d, div);
  const ourPos = table.findIndex((r) => r.clubId === club.id) + 1;
  const n = table.length;
  const oppDiv = clubDivision(d, opp.id);
  const oppPos = computeTable(d, oppDiv).findIndex((r) => r.clubId === opp.id) + 1;
  const strength = (c) => (c.reputation || 50) + ((c.division || 1) === 1 ? 10 : 0);
  const gap = strength(opp) - strength(club); // > 0: they are the bigger club
  // Form across all competitions (2.56.1: a cup win now breaks a "games without a win" run).
  const recent = allFixtures(d).filter((f) => f.result && involves(f, club.id) && (!f.season || f.season === d.calendar.season)).sort((a, b) => b.day - a.day).slice(0, 8).map((f) => resultLetter(f, club.id));
  const streak = (letter) => { let k = 0; for (const r of recent) { if (r === letter) k += 1; else break; } return k; };
  const winless = (() => { let k = 0; for (const r of recent) { if (r !== 'W') k += 1; else break; } return k; })();
  const extras = []; // [weight, () => void]
  /** A topical question. `key` names the topic; `pid` the player it's about. Topics asked lately are much rarer. */
  let nk = null; // the topic for the next addExtra, set by T()
  const T = (key, pid) => { nk = [key, pid]; return true; };
  const addExtra = (weight, fn) => {
    const [key, pid] = nk || ['misc', undefined];
    nk = null;
    const ago = askedAgo(key);
    const w = weight * (ago < 10 ? 0.08 : ago < 25 ? 0.3 : ago < 50 ? 0.7 : 1);
    extras.push([w, fn, key, pid]);
  };
  const runExtras = (count) => {
    let pool = extras.slice();
    for (let k = 0; k < count && pool.length; k += 1) {
      const total = pool.reduce((t, [w]) => t + w, 0);
      let r = rnd() * total;
      const idx = pool.findIndex(([w]) => (r -= w) <= 0);
      const chosen = pool[idx >= 0 ? idx : 0];
      curKey = chosen[2];
      chosen[1]();
      d.press.asked.push({ k: chosen[2], p: chosen[3], t: pressDay(d) });
      pool = pool.filter((x) => x !== chosen && x[2] !== chosen[2]);
    }
    if (d.press.asked.length > 60) d.press.asked = d.press.asked.slice(-60);
  };

  // ---------- topical extras shared by both phases ----------
  const unhappy = choose(squad.filter((p) => p.contract.status !== 'content' || p.morale < 40).sort((a, b) => b.ovr - a.ovr));
  if (unhappy && T('unhappy', unhappy.id)) addExtra(3, () => q(pick([`There are reports ${unhappy.name} is unsettled. Will he stay?`, `Is ${unhappy.name} unhappy at the club?`, `Rumours say ${unhappy.name} wants out. Your response?`]), [
    A("He's a big part of our plans and he knows it.", 'Supportive', `${firstName(unhappy)}'s morale up`, { player: { pid: unhappy.id, delta: 7 } }),
    A('No player is bigger than this club.', 'Firm', `Board approves; ${firstName(unhappy)} upset`, { player: { pid: unhappy.id, delta: -6 }, board: 2 }),
    A("I don't discuss individual players.", 'Calm', 'No real effect'),
    A("We'll sit down and talk. My door is always open.", 'Diplomatic', `Small lift for ${firstName(unhappy)}`, { player: { pid: unhappy.id, delta: 3 } }),
  ]));
  const inForm = choose(squad.filter((p) => p.ratingCount >= 3 && p.avgRating >= 7).sort((a, b) => b.avgRating - a.avgRating));
  if (inForm && T('inForm', inForm.id)) addExtra(2, () => q(pick([`${inForm.name} has been excellent lately (${inForm.avgRating.toFixed(2)} average). Can he keep it up?`, `Is ${inForm.name} the best player in the league right now?`, `${inForm.name} is in great form. Are bigger clubs going to come calling?`]), [
    A("He's been outstanding and deserves the praise.", 'Praise', `${firstName(inForm)}'s morale up`, { player: { pid: inForm.id, delta: 6 } }),
    A('He can still do a lot better.', 'Challenge', 'Slight dip for him, squad stays hungry', { player: { pid: inForm.id, delta: -2 }, squad: 1 }),
    A("It's a team game. Everyone plays their part.", 'Calm', 'Small squad boost', { squad: 1 }),
  ]));
  const topScorer = choose(squad.filter((p) => p.stats.goals >= 3).sort((a, b) => b.stats.goals - a.stats.goals), 2);
  if (topScorer && T('scorer', topScorer.id)) addExtra(1.5, () => q(`${topScorer.name} has ${topScorer.stats.goals} league goals already. How many can he get this season?`, [
    A("He'll be top scorer if he keeps this up.", 'Bold', `${firstName(topScorer)} buzzing; fans excited`, { player: { pid: topScorer.id, delta: 5 }, fans: 0.03 }),
    A("Goals come from the whole team's work.", 'Team-first', 'Small squad boost', { squad: 1 }),
    A("I won't put a number on it. No pressure on him.", 'Protective', `Small lift for ${firstName(topScorer)}`, { player: { pid: topScorer.id, delta: 2 } }),
  ]));
  const injured = squad.filter((p) => p.injuryDays > 0);
  if (injured.length >= 3 && T('injuries')) addExtra(2.5, () => q(`You have ${injured.length} players injured. Is the squad stretched too thin?`, [
    A("It's a chance for others to step up.", 'Positive', 'Squad morale up', { squad: 2 }),
    A('We need more bodies. I will be speaking to the board.', 'Demanding', 'Board a little irritated', { board: -1, squad: 1 }),
    A('Injuries are part of football. No excuses.', 'Stoic', 'Board approves', { board: 1 }),
  ]));
  const kids = squad.filter((p) => p.age <= 20 && (club.tactics.lineup.includes(p.id) || p.stats.apps >= 2));
  if (kids.length && kids.some((p) => !recentPids.has(p.id))) {
    const kid = choose(shuffled(kids), kids.length);
    T('kid', kid.id);
    addExtra(2, () => q(pick([`${kid.name} is only ${kid.age}. How good can he become?`, `Young ${kid.name} has broken into the side. What makes him special?`]), [
      A('The sky is the limit for him.', 'Hype', `${firstName(kid)} thrilled, but expectations rise`, { player: { pid: kid.id, delta: 6 }, fans: 0.03 }),
      A("He has to keep working. It's early days.", 'Cautious', 'Board likes the patience', { player: { pid: kid.id, delta: 1 }, board: 1 }),
      A('Our academy is producing real talent.', 'Proud', 'Fans and board both pleased', { fans: 0.04, board: 1 }),
    ]));
  }
  const loanStar = choose(userLoanees(d).filter((p) => p.ratingCount >= 3).sort((a, b) => b.avgRating - a.avgRating));
  if (loanStar && T('loan', loanStar.id)) addExtra(1.5, () => q(`${loanStar.name} is impressing on loan at ${d.clubs[loanStar.loan.toClubId].name}. Will he get a chance here?`, [
    A("Absolutely. He's coming back to play for us.", 'Promising', `${firstName(loanStar)}'s morale up`, { player: { pid: loanStar.id, delta: 6 } }),
    A("He has to prove himself, like everyone else.", 'Demanding', 'Squad stays competitive', { squad: 1 }),
    A("The loan is doing exactly what we hoped.", 'Calm', 'Board pleased', { board: 1 }),
  ]));
  const expiring = choose(squad.filter((p) => p.contractYears <= 1 && p.ovr >= 60 && !isFreshDeal(d, p) && p.age < 33).sort((a, b) => b.ovr - a.ovr)); // 3.2.3
  if (expiring && T('contract', expiring.id)) addExtra(1.5, () => q(`${expiring.name}'s contract is running down. Will he sign a new deal?`, [
    A("We want him to stay. Talks will happen.", 'Committed', `${firstName(expiring)} feels wanted`, { player: { pid: expiring.id, delta: 5 } }),
    A("We'll see. Nobody is guaranteed a contract.", 'Hard-nosed', `Board approves; ${firstName(expiring)} unsettled`, { player: { pid: expiring.id, delta: -4 }, board: 1 }),
    A("That's between me, the player and his agent.", 'Private', 'No real effect'),
  ]));
  if (isTransferWindow(d.calendar.day) && T('window')) addExtra(1.5, () => q(pick(['The transfer window is open. Will you be busy?', 'Are you planning any signings this window?', 'Fans want new faces. Will they get them?']), [
    A("We're working on a couple of targets.", 'Ambitious', 'Fans excited; some players worry about their place', { fans: 0.05, squad: -1 }),
    A("I'm happy with the group I have.", 'Loyal', 'Squad morale up', { squad: 2 }),
    A("Only if the right player at the right price comes along.", 'Prudent', 'Board approves', { board: 2 }),
  ]));
  if (d.board.confidence < 35 && T('pressure')) addExtra(3, () => q(pick(['The board is said to be losing patience. Are you worried about your job?', 'There is talk you are under pressure. How do you respond?']), [
    A("I'm the right man for this job. Results will come.", 'Defiant', 'Squad lifted, board unconvinced', { squad: 2, board: -1 }),
    A("I understand the frustration. We must improve, starting now.", 'Humble', 'Board steadied', { board: 3 }),
    A("I only focus on what I can control.", 'Calm', 'No real effect'),
  ]));
  if (home && T('crowd')) addExtra(1, () => q(pick(['Any message for the supporters?', 'How important is the home crowd to this team?']), [
    A("Get behind us. Make this place a fortress.", 'Rallying', 'Bigger crowds at home games', { fans: 0.07 }),
    A("They pay their money and deserve a team that gives everything.", 'Respectful', 'Fans pleased, squad focused', { fans: 0.04, squad: 1 }),
    A("Ticket prices are the board's business, not mine.", 'Blunt', 'Fans unimpressed; board appreciates it', { fans: -0.04, board: 1 }),
  ]));
  if (!isCup && ourPos === 1 && d.fixtures.some((f) => f.result && involves(f, club.id)) && T('top')) addExtra(2, () => q(divTier(div) === 1 ? 'You are top of the league. Are you title favourites now?' : `You lead ${DIVISION_NAMES[div]}. Is promotion a formality?`, [
    A("We're top on merit. We'll take some stopping.", 'Bold', 'Squad buzzing; board expects a lot', { squad: 3, board: -1 }),
    A("It means nothing until the last day.", 'Grounded', 'Board approves', { board: 2 }),
    A("Ask me again in May.", 'Witty', 'Small squad boost', { squad: 1 }),
  ]));
  if (!isCup && n && divBelow(div) && clubsInDivision(d, divBelow(div)).length && ourPos > n - promotionPlaces(n, clubsInDivision(d, divBelow(div)).length) - 1 && T('relegation')) addExtra(2.5, () => q('You are in a relegation fight. Can you stay up?', [
    A("We have more than enough quality to stay up.", 'Confident', 'Squad lifted', { squad: 3 }),
    A("It'll be a battle. We need everyone together, fans included.", 'Rallying', 'Fans and squad lifted a little', { squad: 1, fans: 0.04 }),
    A("I'm not looking at the table yet.", 'Evasive', 'Board unimpressed', { board: -1 }),
  ]));
  if (streak('W') >= 3 && T('winRun')) addExtra(2.5, () => q(`That's ${streak('W')} wins in a row. What's behind this run?`, [
    A("Hard work on the training ground. The lads deserve it.", 'Praise', 'Squad morale up', { squad: 2 }),
    A("We haven't won anything yet. Keep your feet on the ground.", 'Grounded', 'Board likes it', { board: 2 }),
    A("Momentum. Right now we believe we can beat anyone.", 'Confident', 'Squad buzzing; fans too', { squad: 2, fans: 0.03 }),
  ]));
  if (winless >= 3 && T('winless')) addExtra(3, () => q(`That's ${winless} games without a win. What has gone wrong?`, [
    A("The performances have been better than the results.", 'Defensive', 'Squad backed; board sceptical', { squad: 2, board: -1 }),
    A("We've not been good enough. That has to change now.", 'Honest', 'Board approves; squad stung', { board: 2, squad: -1 }),
    A("A bit of luck and it turns. I've seen it before.", 'Calm', 'No real effect'),
  ]));
  if (rnd() < 0.25 && T('referees')) addExtra(1, () => q(pick(['What do you make of the standard of refereeing this season?', 'Should the league bring in video replays?']), [
    A("Referees have a tough job. I support them.", 'Diplomatic', 'Board approves', { board: 1 }),
    A("Some of the decisions have been a disgrace.", 'Outspoken', `Squad likes it, but a ${formatMoney(M(10000))} fine`, { squad: 1, fine: M(10000) }),
    A("Not my department.", 'Calm', 'No real effect'),
  ]));

  // ---------- 2.56.1: more topics ----------
  const dayIdx = (season, day) => season * 400 + day;
  const nowIdx = dayIdx(d.calendar.season, d.calendar.day);
  const newSigning = choose(squad.filter((p) => p.lastTransfer && dayIdx(p.lastTransfer.season, p.lastTransfer.day) > nowIdx - 70 && p.stats.apps >= 1).sort((a, b) => b.ovr - a.ovr), 2);
  if (newSigning && T('newSigning', newSigning.id)) addExtra(2, () => q(pick([`How is ${newSigning.name} settling in?`, `${newSigning.name} has only just arrived. Happy with what you've seen?`, `Has ${newSigning.name} been worth the money so far?`]), [
    A("He's fitted in brilliantly. Great character.", 'Praise', `${firstName(newSigning)} feels at home`, { player: { pid: newSigning.id, delta: 5 } }),
    A('It takes time in a new country and a new team. Be patient.', 'Patient', 'Small lift for him', { player: { pid: newSigning.id, delta: 2 } }),
    A('He knows he has to show more.', 'Demanding', `${firstName(newSigning)} stung; board likes it`, { player: { pid: newSigning.id, delta: -3 }, board: 1 }),
  ]));
  const best11 = squad.slice().sort((a, b) => b.ovr - a.ovr).slice(0, 11);
  const dropped = choose(best11.filter((p) => (p.benchStreak || 0) >= 3 && p.injuryDays <= 0));
  if (dropped && T('dropped', dropped.id)) addExtra(2.5, () => q(pick([`${dropped.name} has been left out for ${dropped.benchStreak} games. Why?`, `Is there a problem between you and ${dropped.name}?`, `Fans are asking where ${dropped.name} is. What's the story?`]), [
    A("He'll get his chance. Everyone has to fight for a place.", 'Fair', `Small lift for ${firstName(dropped)}`, { player: { pid: dropped.id, delta: 3 } }),
    A('Others are playing better right now. Simple as that.', 'Honest', `${firstName(dropped)} upset; squad stays sharp`, { player: { pid: dropped.id, delta: -4 }, squad: 1 }),
    A("He's an important player and he'll be back in soon.", 'Reassuring', `${firstName(dropped)} reassured`, { player: { pid: dropped.id, delta: 5 } }),
  ]));
  const capt = club.tactics && club.tactics.captain ? d.players[club.tactics.captain] : null;
  if (capt && capt.clubId === club.id && rnd() < 0.35 && T('captain', capt.id)) addExtra(1, () => q(pick([`What does ${capt.name} bring as captain?`, `How important is ${capt.name} in the dressing room?`]), [
    A("He's a leader. The others follow him.", 'Praise', `${firstName(capt)} proud; squad united`, { player: { pid: capt.id, delta: 4 }, squad: 1 }),
    A('Everyone has to lead, not just the man with the armband.', 'Team-first', 'Small squad boost', { squad: 1 }),
  ]));
  const lastFew = allFixtures(d).filter((f) => f.result && involves(f, club.id) && (!f.season || f.season === d.calendar.season) && f.day > d.calendar.day - 8).length;
  if (lastFew >= 3 && rnd() < 0.6 && T('fixtures')) addExtra(1.2, () => q(pick([`That's ${lastFew} games in a week or so. Are the players tired?`, 'The fixtures are piling up. Will you rotate?']), [
    A("We'll rotate. Fresh legs matter now.", 'Rotation', 'Fringe players lifted', { squad: 1 }),
    A('Tired? These are professionals. No excuses.', 'Hard', 'Board approves', { board: 1 }),
    A("The schedule isn't fair, but we'll cope.", 'Moan', 'Squad likes it; the league less so', { squad: 1, board: -1 }),
  ]));
  const cleanRun = (() => { let k = 0; for (const f of allFixtures(d).filter((x) => x.result && involves(x, club.id)).sort((a, b) => b.day - a.day)) { if ((f.homeId === club.id ? f.result.away : f.result.home) === 0) k += 1; else break; } return k; })();
  if (cleanRun >= 3 && T('cleanRun')) addExtra(2, () => q(`${cleanRun} clean sheets in a row. What's the secret at the back?`, [
    A('Hard work from the front. Everybody defends.', 'Team-first', 'Squad morale up', { squad: 2 }),
    A('Our back line and keeper have been superb.', 'Praise', 'Squad morale up', { squad: 2 }),
    A("Clean sheets don't win games. We need goals too.", 'Demanding', 'Board approves', { board: 1 }),
  ]));
  const rival = club.rival ? d.clubs[club.rival] : null;
  const rivalPos = rival ? computeTable(d, clubDivision(d, rival.id)).findIndex((r0) => r0.clubId === rival.id) + 1 : 0;
  if (rival && rivalPos && clubDivision(d, rival.id) === div && ourPos && rnd() < 0.5 && T('rival')) addExtra(1.2, () => q(`${rival.name} are ${ordinal(rivalPos)}, you're ${ordinal(ourPos)}. Who finishes higher?`, [
    A(ourPos < rivalPos ? "Us. And it's staying that way." : "Us. We'll be above them by May.", 'Bold', 'Fans love it; squad fired up', { fans: 0.05, squad: 1 }),
    A("I don't look at them. We worry about ourselves.", 'Calm', 'Board approves', { board: 1 }),
  ]));
  const target = d.board && d.board.target && d.board.target.text;
  if (target && rnd() < 0.25 && T('target')) addExtra(1, () => q(`The board wants you to ${target}. Is that realistic?`, [
    A("Absolutely. That's the minimum.", 'Confident', 'Squad lifted; board expects it', { squad: 2 }),
    A("It's a big ask, but we'll give it everything.", 'Honest', 'Board appreciates the honesty', { board: 1 }),
    A("Targets are for the board. I focus on the next game.", 'Evasive', 'No real effect'),
  ]));
  if (phase === 'pre') {
    const oppStar = getSquad(d, opp.id).filter((p) => p.injuryDays <= 0).sort((a, b) => b.ovr - a.ovr)[0];
    if (oppStar && T('oppStar', oppStar.id)) addExtra(1.8, () => q(pick([`How do you stop ${oppStar.name}?`, `${oppStar.name} is ${opp.name}'s main threat. Any special plans for him?`]), [
      A("We'll have a plan for him. He won't get much space.", 'Focused', 'Squad focused', { squad: 1 }),
      A('We worry about our own game, not one player.', 'Calm', 'No real effect'),
      A(`He's a top player, but so are mine.`, 'Confident', 'Squad lifted', { squad: 2 }),
    ]));
  }

  if (phase === 'pre' && d.rivals && d.rivals.taunt && d.rivals.taunt.fixtureId === fixture.id && d.rivals.taunt.quote && opp.manager) {
    const mgr = opp.manager;
    curKey = 'rival';
    q(`${mgr.name} said this week: “${d.rivals.taunt.quote}” How do you respond?`, [
      A(`He should worry about his own team. We'll do our talking on the pitch.`, 'Fire back', 'Squad fired up; he will hold a grudge. Beat him and it gets better', { squad: 3, grudge: { clubId: opp.id, delta: 15 }, mindGames: true }),
      A("I don't get involved in that. Good luck to him.", 'Rise above it', 'Board likes the class; his grudge eases', { board: 2, grudge: { clubId: opp.id, delta: -6 } }),
      A(`That's the funniest thing I've heard all week.`, 'Laugh it off', 'Fans love it; he is not amused', { fans: 0.04, grudge: { clubId: opp.id, delta: 8 } }),
    ]);
  }
  // 3.1: more topics (old clubs, head-to-heads, form, weather, late drama, red cards, xG, set pieces…)
  addPressTopics({ d, phase, fixture, club, opp, home, isCup, rnd, pick, q, A, T, addExtra, choose, squad });
  if (phase === 'pre') {
    curKey = 'headline';
    // ---------- headline: the opponent ----------
    const cupFinal = isCup && fixture.roundIndex === (d.cup.rounds || []).length - 1;
    const cupSemi = isCup && fixture.roundIndex === (d.cup.rounds || []).length - 2;
    const promiseWin = (label, tone = 'Confident') => A(label, tone, 'Squad lifted; the board will expect a win', { squad: 3, promise: 'win' });
    const promiseUnbeaten = (label) => A(label, 'Assured', 'Small squad boost; the board expects at least a draw', { squad: 1, promise: 'unbeaten' });
    if (cupFinal) {
      q(pick([`The Cup final against ${opp.name}. What would winning it mean?`, `One game from silverware. How are you feeling before the final?`]), [
        promiseWin("Everything. We're going to bring that trophy home.", 'Ambitious'),
        A("Finals are about handling the occasion. We'll stay calm.", 'Composed', 'Small squad boost', { squad: 1 }),
        A("This one is for the fans.", 'Emotional', 'Fans thrilled', { fans: 0.08 }),
      ]);
    } else if (isCup) {
      q(pick([`A ${fixture.roundName} tie against ${opp.name}. How important is the Cup to you?`, `${cupSemi ? 'A semi-final' : `The ${fixture.roundName}`} against ${opp.name}. Will you rotate?`, `${opp.name} in the Cup. ${gap > 6 ? 'Can you cause an upset?' : 'Are you wary of a cup shock?'}`]), [
        promiseWin('We want to go all the way.', 'Ambitious'),
        A('The league is our priority.', 'Pragmatic', 'Board approves; players a little flat', { board: 2, squad: -1 }),
        A('A chance for some fringe players to show what they can do.', 'Rotation', 'Squad morale up', { squad: 2 }),
        A("We'll take it one game at a time.", 'Calm', 'No real effect'),
      ]);
    } else if (gap >= 8 || (oppPos && ourPos && oppPos <= 3 && ourPos > n / 2 && oppDiv === div)) {
      q(pick([`${opp.name} are ${ordinal(oppPos)} in the ${DIVISION_NAMES[oppDiv]}. Nobody expects much from you. Fair?`, `You're the underdogs against ${opp.name}. What's the plan?`, `${opp.name} are the bigger club. Can you hurt them?`]), [
        promiseWin("Underdogs? We're going there to win.", 'Bold'),
        promiseUnbeaten("We'll be hard to beat. They'll know they've been in a game."),
        A("All the pressure is on them.", 'Mind games', 'Small squad boost', { squad: 1 }),
        A("They're a fine side. We'll need to be at our best.", 'Respectful', 'Board likes the realism', { board: 1 }),
      ]);
    } else if (gap <= -8 || (oppPos && ourPos && oppPos > n - 3 && ourPos <= 3 && oppDiv === div)) {
      q(pick([`${opp.name} are ${ordinal(oppPos)}. Anything less than a win would be a disappointment, surely?`, `You're big favourites against ${opp.name}. Any danger of complacency?`]), [
        promiseWin("We expect to win and we will."),
        A("There are no easy games in this league.", 'Respectful', 'Board likes the caution', { board: 1 }),
        A("Complacency won't be tolerated. Anyone who switches off is out.", 'Strict', 'Squad focused; board approves', { squad: -1, board: 2 }),
      ]);
    } else if (oppPos && ourPos && Math.abs(oppPos - ourPos) <= 2 && oppDiv === div) {
      q(pick([`${ordinal(ourPos)} against ${ordinal(oppPos)}. Is this a six-pointer?`, `A big one against a side right next to you in the table. How big?`]), [
        promiseWin("It's huge and we'll be ready. We'll win it."),
        promiseUnbeaten("Losing isn't an option. We won't be beaten."),
        A("Every game is worth three points. I don't make it bigger than it is.", 'Calm', 'No real effect'),
      ]);
    } else {
      q(pick([`${opp.name} are ${ordinal(oppPos)} in the ${DIVISION_NAMES[oppDiv]}. How do you see this one going?`, `What are you expecting from ${opp.name}?`, `${home ? `${opp.name} come to you` : `You travel to ${opp.name}`}. What's the message to the players?`, `Where will this game be won or lost against ${opp.name}?`, `What worries you most about ${opp.name}?`, `${home ? 'At home' : 'Away from home'} against ${opp.name}. What would you take right now?`]), [
        promiseWin("We fear nobody. We'll win this."),
        promiseUnbeaten("We'll be difficult to beat, I can promise that."),
        A("They're a dangerous side, we'll need to be at our best.", 'Respectful', 'Board likes the caution', { board: 1 }),
        A('We focus on ourselves, not the opposition.', 'Calm', 'No real effect'),
      ]);
    }
    runExtras(rnd() < 0.5 ? 1 : 2);
    return withFollowUps(qs, { rnd, oppName: opp.name, oppId: opp.id, fine: M(10000) });
  }

  // ---------- post-match headline: the result ----------
  curKey = 'headline';
  const r = fixture.result;
  const us = home ? 'home' : 'away';
  const them = home ? 'away' : 'home';
  const gf = r[us];
  const ga = r[them];
  const won = r.winner ? r.winner === us : gf > ga;
  const lost = r.winner ? r.winner !== us : gf < ga;
  const score = `${gf}-${ga}${r.pens ? ` (${r.pens[us]}-${r.pens[them]} pens)` : ''}`;
  const cupWord = isCup ? 'cup ' : '';
  if (won) {
    if (gf - ga >= 3) {
      q(pick([`A ${score} thrashing of ${opp.name}. Is this your best performance yet?`, `${gf} goals against ${opp.name}. Were you surprised how easy that was?`]), [
        A('That was as good as we can play. Magnificent.', 'Praise', 'Squad morale up', { squad: 4 }),
        A(isCup ? "Nice result, but we've only won a round." : "Nice result, but it's only three points.", 'Grounded', 'Board impressed', { board: 2, squad: 1 }),
        A(isCup ? "That's a message to everyone left in this competition." : "That's a message to everyone else in the league.", 'Bold', 'Squad buzzing, fans excited', { squad: 2, fans: 0.05 }),
      ]);
    } else if (gap >= 8) {
      q(pick([`A famous ${score} ${cupWord}win over ${opp.name}. Did you believe beforehand?`, `Nobody gave you a chance against ${opp.name}. How does this feel?`]), [
        A("I always believed. These players are better than people think.", 'Proud', 'Squad morale up', { squad: 4 }),
        A("We rode our luck at times, but we earned it.", 'Honest', 'Board impressed', { board: 2, squad: 1 }),
        A("Great night for the fans. Enjoy it.", 'Fans', 'Fans thrilled', { fans: 0.08 }),
      ]);
    } else if (ga === 0) {
      q(pick([`A ${score} win and a clean sheet. Pleased with the defence?`, `Nothing conceded against ${opp.name}. Is that the foundation for the season?`]), [
        A('The back line was immense today.', 'Praise', 'Squad morale up', { squad: 3 }),
        A("Clean sheets win titles. That's what pleases me most.", 'Grounded', 'Board impressed', { board: 2 }),
        A("We should have scored more, though.", 'Demanding', 'Board likes it; squad a bit flat', { board: 1, squad: -1 }),
      ]);
    } else {
      q(pick([`A ${score} ${cupWord}win over ${opp.name}. What pleased you most?`, `Talk us through that ${score} against ${opp.name}.`, `Was that the complete performance, or is there more to come?`, isCup ? `Through to the next round at ${opp.name}'s expense. Job done?` : `Three points against ${opp.name}. Job done?`, `A hard-fought ${score} ${cupWord}win. Were you nervous at the end?`]), [
        A('The players were magnificent today.', 'Praise', 'Squad morale up', { squad: 3 }),
        A('Good win, but we can still improve.', 'Grounded', 'Board impressed', { board: 2, squad: 1 }),
        A('The fans drove us on. That noise was incredible.', 'Fans', 'Bigger crowds at the next home game', { fans: 0.08 }),
        A("Winning when you're not at your best is a sign of a good team.", 'Pragmatic', 'Small squad and board boost', { squad: 1, board: 1 }),
      ]);
    }
  } else if (lost) {
    if (gap <= -8) {
      q(pick([`Losing ${score} to ${opp.name}. Is that an embarrassment?`, `${opp.name} were expected to be easy opponents. What happened?`]), [
        A("It's unacceptable. I apologise to the fans.", 'Apologetic', 'Fans appreciate it; board less so', { fans: 0.03, board: -1 }),
        A("Some players let themselves down today.", 'Critical', 'Board approves; squad stung', { squad: -3, board: 2 }),
        A("Credit to them. They wanted it more.", 'Gracious', 'No real effect'),
      ]);
    } else if (isCup) {
      q(pick([`Out of the Cup after a ${score} defeat to ${opp.name}. How disappointing is that?`, `A cup exit against ${opp.name}. Any regrets?`]), [
        A("Very. We wanted a cup run.", 'Disappointed', 'Small squad dip, board respects it', { squad: -1, board: 1 }),
        A('Now we can focus fully on the league.', 'Positive', 'Squad steadied', { squad: 1 }),
        A("That's on me. I'll take responsibility.", 'Accountable', 'Players appreciate it; board less so', { board: -2, squad: 3 }),
      ]);
    } else {
      q(pick([`A ${score} defeat against ${opp.name}. What went wrong?`, `How do you explain that result against ${opp.name}?`, `What did you say to the players in the dressing room after that?`, `Was that a bad day or a worrying sign?`, `Another setback against ${opp.name}. Where do you go from here?`]), [
        A("That's on me. I'll take responsibility.", 'Accountable', 'Players appreciate it; board less so', { board: -2, squad: 3 }),
        A('Simply not good enough from the players.', 'Critical', 'Board approves; squad stung', { squad: -3, board: 2 }),
        A('Some of those refereeing decisions were baffling.', 'Deflect', `Squad likes it, but a ${formatMoney(M(10000))} fine`, { squad: 1, fine: M(10000) }),
        A("We'll learn from it and move on.", 'Calm', 'Small board boost', { board: 1 }),
      ]);
    }
    if (ga - gf >= 3) {
      curKey = 'pressure';
      q(pick(['That was a heavy defeat. Is your job under threat?', 'Humiliating. Should the fans be worried about your position?', 'Have you lost the dressing room?']), [
        A('I have full confidence in this group.', 'Defiant', 'Squad lifted, board unconvinced', { squad: 2, board: -1 }),
        A("We'll put it right. Judge us at the end of the season.", 'Measured', 'Board steadied', { board: 2 }),
      ]);
    }
  } else if (gf === 0) {
    q(pick([`A goalless draw with ${opp.name}. Were you happy with that?`, `0-0 against ${opp.name}. Did you lack a cutting edge?`]), [
      A('A clean sheet is a good platform.', 'Positive', 'Small squad boost', { squad: 1 }),
      A("We need more goals. I'll be working on that.", 'Demanding', 'Board likes it', { board: 2 }),
      A("Our forwards will come good. I've no worries.", 'Supportive', 'Forwards lifted', { squad: 1 }),
    ]);
  } else if (gf >= 2) {
    q(pick([`A ${score} thriller with ${opp.name}. Entertaining, but are you frustrated?`, `${gf + ga} goals and a point each. What did you make of that?`]), [
      A("Great for the neutrals. Not for my blood pressure.", 'Witty', 'Fans enjoyed it', { fans: 0.04 }),
      A(`Conceding ${ga} is not acceptable.`, 'Demanding', 'Board approves; defence stung', { board: 2, squad: -1 }),
      A("The spirit to keep fighting was superb.", 'Supportive', 'Squad morale up', { squad: 2 }),
    ]);
  } else {
    q(pick([`A ${score} draw with ${opp.name}. A fair result?`, `A point against ${opp.name}. Two dropped or one gained?`, `Honours even with ${opp.name}. Happy with that?`, `Who will be happier with a draw, you or ${opp.name}?`]), [
      A(gap >= 6 ? 'A good point against a strong side.' : 'A fair point against a good side.', 'Calm', 'No real effect'),
      A('We should have won that. Not good enough.', 'Demanding', 'Board likes the ambition; squad a bit flat', { board: 2, squad: -2 }),
      A("I'm proud of the effort we showed.", 'Supportive', 'Squad morale up', { squad: 2 }),
    ]);
  }

  // ---------- post-match extras ----------
  const motm = r.motm && d.players[r.motm.pid] && d.players[r.motm.pid].clubId === club.id ? d.players[r.motm.pid] : null;
  if (motm && T('motm', motm.id)) addExtra(3, () => q(pick([`${motm.name} was named man of the match (${r.motm.rating.toFixed(1)}). Your thoughts?`, `What a game from ${motm.name}. How would you rate him?`]), [
    A('Outstanding. He thoroughly deserved it.', 'Praise', `${firstName(motm)}'s morale up`, { player: { pid: motm.id, delta: 5 } }),
    A("That's the standard we expect from him.", 'Demanding', 'Small boost for him, board approves', { player: { pid: motm.id, delta: 2 }, board: 1 }),
    A("Nice, but there were eleven heroes out there.", 'Team-first', 'Small squad boost', { squad: 1 }),
  ]));
  const theirMotm = r.motm && d.players[r.motm.pid] && d.players[r.motm.pid].clubId === opp.id ? d.players[r.motm.pid] : null;
  if (theirMotm && T('theirMotm')) addExtra(1.5, () => q(`${theirMotm.name} caused you all sorts of problems. Would you like him in your side?`, [
    A("Any manager would. He's a fine player.", 'Gracious', 'Your players feel a bit slighted', { squad: -1 }),
    A("I'm happy with the players I have.", 'Loyal', 'Squad morale up', { squad: 2 }),
    A("We'll keep an eye on him.", 'Coy', 'Fans intrigued', { fans: 0.02 }),
  ]));
  const ourGoals = (r.goals || []).filter((g) => g.side === us);
  const tally = {};
  ourGoals.forEach((g) => { tally[g.pid] = (tally[g.pid] || 0) + 1; });
  const multi = Object.entries(tally).sort((a, b) => b[1] - a[1])[0];
  if (multi && multi[1] >= 2 && d.players[multi[0]]) {
    const sc = d.players[multi[0]];
    T('brace', sc.id);
    addExtra(3, () => q(multi[1] >= 3 ? `A hat-trick for ${sc.name}! Does he keep the match ball?` : `Two goals for ${sc.name}. Is he your most important player?`, [
      A("He's a natural finisher. Brilliant.", 'Praise', `${firstName(sc)}'s morale up`, { player: { pid: sc.id, delta: 6 } }),
      A('The service he got made it easy.', 'Team-first', 'Small squad boost', { squad: 1 }),
      A("He'll want more. That's the kind of striker he is.", 'Demanding', `Small lift for ${firstName(sc)}`, { player: { pid: sc.id, delta: 3 } }),
    ]));
  }
  const kidScorer = ourGoals.map((g) => d.players[g.pid]).find((p) => p && p.age <= 20);
  if (kidScorer && T('kidGoal', kidScorer.id)) addExtra(2.5, () => q(`A goal for ${kidScorer.age}-year-old ${kidScorer.name}. Is he ready to start every week?`, [
    A("He's earned his place. He'll play.", 'Backing', `${firstName(kidScorer)} thrilled`, { player: { pid: kidScorer.id, delta: 7 } }),
    A("We'll manage him carefully.", 'Cautious', 'Board likes the patience', { board: 1, player: { pid: kidScorer.id, delta: 1 } }),
    A('Proof our academy is working.', 'Proud', 'Fans and board pleased', { fans: 0.04, board: 1 }),
  ]));
  if (r.pens && T('pens')) addExtra(3, () => q(won ? 'Through on penalties. Do you practise them?' : 'Out on penalties. Is a shootout just a lottery?', [
    A(won ? "Every day. That was no accident." : "No. We practise them, and we'll practise more.", 'Professional', 'Board approves', { board: 1 }),
    A(won ? 'Nerves of steel from the lads. Proud of them.' : 'Nobody should blame the takers. They were brave.', 'Supportive', 'Squad morale up', { squad: 2 }),
    A(won ? 'We rode our luck tonight.' : 'Pure lottery. Nothing more to say.', 'Shrug', 'No real effect'),
  ]));
  const next = getNextUserFixture(d);
  if (next && next.id !== fixture.id) {
    const nOpp = d.clubs[next.homeId === club.id ? next.awayId : next.homeId];
    T('next');
    addExtra(1, () => q(`Next up is ${nOpp.name}${next.competition ? ` in the ${next.compName || cupName(d)}` : ''}. Thinking about that yet?`, [
      A("We'll enjoy tonight, then switch on tomorrow.", 'Relaxed', 'Small squad boost', { squad: 1 }),
      A("Already. Preparation started the moment the whistle went.", 'Driven', 'Board impressed', { board: 1 }),
      A(`${nOpp.name} will be tough. We respect them.`, 'Respectful', 'No real effect'),
    ]));
  }
  runExtras(rnd() < 0.45 ? 1 : 2);
  return withFollowUps(qs, { rnd, oppName: opp.name, oppId: opp.id, fine: M(10000) });
}

/** 3.1: bold answers carry a ready-made follow-up; the reducer asks it (once per conference) if you pick that answer. */
function withFollowUps(qs, ctx) {
  qs.forEach((qq) => qq.answers.forEach((a) => {
    const f = followUpFor(a, qq, ctx);
    if (!f) return;
    a.follow = { text: f.text, reporter: qq.reporter, answers: f.answers.map((x, i) => ({ id: `a${i}`, ...x })) };
  }));
  return qs;
}

export function applyPressEffects(d, effects, fixtureId) {
  if (effects.squad) squadPlayers(d).forEach((p) => { p.morale = clamp(p.morale + effects.squad, 1, 100); });
  if (effects.player && d.players[effects.player.pid]) {
    const p = d.players[effects.player.pid];
    p.morale = clamp(p.morale + effects.player.delta, 1, 100);
  }
  if (effects.board) changeBoard(d, effects.board, 'press conference');
  if (effects.fans) d.board.fanMood = clamp(d.board.fanMood + effects.fans, -0.15, 0.25);
  if (effects.fine) getUserClub(d).budget -= effects.fine;
  if (effects.promise) d.press.promise = { fixtureId, type: effects.promise };
  if (effects.grudge) changeGrudge(d, effects.grudge.clubId, effects.grudge.delta);
  if (effects.mindGames && d.rivals) d.rivals.firedBack = fixtureId;
}

/* ---------- end-of-season awards ---------- */

export const awardScore = (p) => p.avgRating + p.stats.goals * 0.03 + p.stats.assists * 0.02 + (p.stats.motm || 0) * 0.04;
export const awardEntry = (d, p, stat) => {
  const c = d.clubs[playingClubId(p)];
  return { pid: p.id, name: p.name, position: p.position, age: p.age, clubId: c.id, club: c.name, short: c.short, primary: c.primary, stat };
};

/** Works out one division's awards from this season's stats. Returns null if the division didn't play. */
export function computeAwards(d, div, table) {
  if (!table || !table.length || !table[0].p) return null;
  const minApps = Math.max(4, Math.round(table[0].p * 0.4));
  const pool = Object.values(d.players).filter((p) => p.clubId && d.clubs[playingClubId(p)] && clubDivision(d, playingClubId(p)) === div && p.ratingCount >= minApps);
  if (!pool.length) return null;
  const best = (arr) => arr.slice().sort((a, b) => awardScore(b) - awardScore(a))[0];
  const pots = best(pool);
  const youngPool = pool.filter((p) => p.age <= 21 && p.id !== pots.id);
  const young = youngPool.length ? best(youngPool) : null;
  const boot = Object.values(d.players).filter((p) => p.clubId && d.clubs[playingClubId(p)] && clubDivision(d, playingClubId(p)) === div && p.stats.goals > 0)
    .sort((a, b) => b.stats.goals - a.stats.goals || a.stats.apps - b.stats.apps)[0];
  const rowOf = (clubId) => table.find((r) => r.clubId === clubId);
  const keepers = pool.filter((p) => p.position === 'GK').map((p) => {
    const r = rowOf(playingClubId(p));
    return { p, gapg: r && r.p ? r.ga / r.p : 9 };
  }).sort((a, b) => a.gapg - b.gapg || b.p.avgRating - a.p.avgRating);
  const glove = keepers[0] || null;
  const tots = [];
  [['GK', 1], ['DEF', 4], ['MID', 4], ['FWD', 2]].forEach(([pos, n]) => {
    pool.filter((p) => p.position === pos).sort((a, b) => awardScore(b) - awardScore(a)).slice(0, n)
      .forEach((p) => tots.push(awardEntry(d, p, p.avgRating.toFixed(2))));
  });
  // Manager of the Season: biggest over-achievement against reputation, ties to the higher finish.
  const repRank = table.slice().sort((a, b) => (d.clubs[b.clubId].reputation || 50) - (d.clubs[a.clubId].reputation || 50)).map((r) => r.clubId);
  const mgr = table.map((r, i) => ({ clubId: r.clubId, over: repRank.indexOf(r.clubId) - i, pos: i + 1 })).sort((a, b) => b.over - a.over || a.pos - b.pos)[0];
  const mClub = d.clubs[mgr.clubId];
  return {
    season: d.calendar.season,
    division: div,
    pots: awardEntry(d, pots, `${pots.avgRating.toFixed(2)} avg · ${pots.stats.goals} G · ${pots.stats.assists} A`),
    young: young ? awardEntry(d, young, `${young.avgRating.toFixed(2)} avg · ${young.stats.goals} G`) : null,
    boot: boot ? awardEntry(d, boot, `${boot.stats.goals} ${pl(boot.stats.goals, 'goals')}`) : null,
    glove: glove ? awardEntry(d, glove.p, `${glove.gapg.toFixed(2)} conceded per game`) : null,
    tots,
    manager: { clubId: mClub.id, club: mClub.name, primary: mClub.primary, isUser: mClub.id === d.userClubId, stat: `Finished ${ordinal(mgr.pos)}${mgr.over > 0 ? `, ${mgr.over} place${mgr.over === 1 ? '' : 's'} above expectations` : ''}` },
  };
}

/** Hall of Fame entry rules (for the user's club). */
export const HOF_RULES = { apps: 100, goals: 40, legendApps: 60, legendGoals: 25, legendMotm: 12 };
export const isHallOfFamer = (e) => e.apps >= HOF_RULES.apps || e.goals >= HOF_RULES.goals || (e.apps >= HOF_RULES.legendApps && (e.goals >= HOF_RULES.legendGoals || e.motm >= HOF_RULES.legendMotm));

/** Fills in the all-time player tally for old saves from career rows at this club plus this season's stats. */
export function backfillClubRecords(d) {
  const r = d.modules.records;
  if (r.backfilled) return;
  r.allTime = r.allTime || {};
  const club = getUserClub(d);
  Object.values(d.players).forEach((p) => {
    const rows = (p.career || []).filter((row) => row.club === club.name && !row.loan);
    const now = p.clubId === club.id && !p.loan ? [{ apps: p.stats.apps, goals: p.stats.goals + (p.stats.cupGoals || 0), assists: p.stats.assists, motm: p.stats.motm || 0, season: d.calendar.season }] : [];
    const all = [...rows.map((row) => ({ apps: row.apps, goals: row.goals + (row.cupGoals || 0), assists: row.assists, motm: row.motm || 0, season: row.season })), ...now];
    if (!all.length || !all.some((x) => x.apps > 0)) return;
    r.allTime[p.id] = all.reduce((e, x) => ({ ...e, apps: e.apps + x.apps, goals: e.goals + x.goals, assists: e.assists + x.assists, motm: e.motm + x.motm, first: Math.min(e.first, x.season), last: Math.max(e.last, x.season) }),
      { name: p.name, position: p.position, apps: 0, goals: 0, assists: 0, motm: 0, first: 99, last: 0 });
  });
  r.backfilled = true;
}
