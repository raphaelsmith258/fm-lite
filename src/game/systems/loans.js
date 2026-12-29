// FM-Lite · game/systems/loans.js (2.19)
// Loans in both directions, with terms.
//
// Loans IN (new): borrow a fringe player from a computer club. His club names its demands (the share of his wage
// we pay, a loan fee, how much he must play, whether they keep a recall clause). You can add an option to buy and
// choose a half or full season. They answer at once: accept, restate their demands, or refuse. The player has a
// say too: a young player won't sit on our bench. A borrowed player stays registered to his club (p.clubId) but
// is in our squad list (p.loanIn). If we break the playing-time promise and they kept a recall clause, they take
// him back. With an option to buy, we can sign him for the agreed fee while a window is open.
//
// Loans OUT (deeper): the same terms when lending our players (their wage share, a fee, a promise, our recall
// clause, their option to buy, the length). Without a recall clause we can only bring him back if they break the
// playing-time promise. At the end of the season a club with an option buys him if he did well.
//
// Wage splits are settled weekly. Everything new lives on the player (`p.loanIn`, `p.loan.terms`) and in
// `d.loans.in`, created on first use, so games without these loans are unchanged.
import { pl } from '../plural.js';
import { M } from '../moneyScale.js';
import { book } from './money.js';
import { CONFIG, isTransferWindow, seasonWindows } from '../config.js';
import { getSquad, getUserClub, wouldStartOnLoan } from '../selectors.js';
import { autoSelectLineup } from '../engine/match.js';
import { clamp, formatMoney, gameDate, round1k, uid } from '../utils.js';
import { logNews } from './aiSquads.js';
import { wageCheck } from './money.js';
import { isRegular, pushInbox, transferPlayer } from './scouting.js';

export const LOANS = { MAX_IN: 4, TALKS_PER_PLAYER: 3, WARN_AFTER_GAMES: 4 };
export const PLAY_TIME = ['Starter', 'Rotation', 'Backup'];
const SHARE = { Starter: 0.6, Rotation: 0.3, Backup: 0 }; // share of games he must start
const ptRank = (x) => PLAY_TIME.indexOf(x);
const hash = (str) => { let h = 2166136261; for (let i = 0; i < str.length; i += 1) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0) / 4294967296; };

/** Day the second window opens: a half-season loan made in the summer ends then. */
export const halfSeasonDay = () => { const w = seasonWindows(); return w[1] ? w[1][0] : null; };
export const loansIn = (s) => ((s.loans && s.loans.in) || []).map((id) => s.players[id]).filter((p) => p && p.loanIn);

/* ---------- loans in ---------- */
export function canLoanIn(s, p) {
  if (!p || !p.clubId || p.clubId === s.userClubId) return { ok: false, reason: 'Only players at other clubs can be borrowed.' };
  if (p.loan || p.loanIn) return { ok: false, reason: 'He is already on loan.' };
  if (!isTransferWindow(s.calendar.day)) return { ok: false, reason: 'Loans can only be agreed while a transfer window is open.' };
  if (p.age > 30) return { ok: false, reason: 'Clubs only loan out players aged 30 or under.' };
  if (isRegular(s, p)) return { ok: false, reason: `${s.clubs[p.clubId].name} won't loan out a regular starter.` };
  if (loansIn(s).length >= LOANS.MAX_IN) return { ok: false, reason: `You can only have ${LOANS.MAX_IN} players in on loan.` };
  if (getUserClub(s).playerIds.length >= CONFIG.MAX_SQUAD) return { ok: false, reason: `Squad is full (${CONFIG.MAX_SQUAD}).` };
  const tries = s.loans && s.loans.talks && s.loans.talks[p.id];
  if (tries && tries.season === s.calendar.season && tries.n >= LOANS.TALKS_PER_PLAYER) return { ok: false, reason: `${s.clubs[p.clubId].name} have stopped discussing a loan for ${p.name}.` };
  return { ok: true };
}

/** What his club wants. Young players: games and most of his wage covered. A recall clause if he's a prospect. */
export function parentDemands(s, p) {
  const h = hash(`${p.id}:${s.calendar.season}`);
  const young = p.age <= 21;
  const prospect = p.potential - p.ovr >= 8;
  return {
    wagePct: clamp(Math.round(((young ? 70 : 85) + h * 30) / 10) * 10, 50, 100), // share we pay
    fee: round1k(p.value * (prospect ? 0.02 : 0.06) * (0.8 + h * 0.4)),
    playTime: young || prospect ? 'Starter' : 'Rotation',
    recall: young || prospect,
    optionMin: round1k(p.value * (1.25 + h * 0.2)), // the lowest option-to-buy fee they'd write in
  };
}

/** How his club (and he) would answer. Pure, no dice. { verdict, reasons } */
export function evaluateLoanIn(s, p, t) {
  const dem = parentDemands(s, p);
  const reasons = [];
  let score = 0;
  if (t.wagePct < dem.wagePct) { score -= (dem.wagePct - t.wagePct) / 10; reasons.push(`they want us to pay ${dem.wagePct}% of his wages`); }
  if (t.fee < dem.fee) { score -= Math.min(3, ((dem.fee - t.fee) / Math.max(1, dem.fee)) * 3); reasons.push(`they want a ${formatMoney(dem.fee)} loan fee`); } else if (t.fee >= dem.fee * 1.5 && dem.fee > 0) score += 0.5;
  const gap = ptRank(t.playTime) - ptRank(dem.playTime);
  if (gap > 0) { score -= gap * 2; reasons.push(`they want him to be a ${dem.playTime.toLowerCase()}`); }
  if (dem.recall && !t.recall) { score -= 1.5; reasons.push('they want a recall clause'); }
  if (t.option) {
    if (t.optionFee < dem.optionMin) { score -= 2; reasons.push(`an option to buy would have to be at least ${formatMoney(dem.optionMin)}`); } else score += 0.5;
  }
  if (t.length === 'half') score += 0.5;
  // The player: a young player won't sit on the bench, and few want to drop down to sit out.
  const user = getUserClub(s);
  const parent = s.clubs[p.clubId];
  if (t.playTime === 'Backup' && p.age <= 25) return { verdict: 'player', reasons: [`${p.name} wants games, not a place on our bench`], demands: dem };
  if (parent && user.reputation < parent.reputation - 15 && t.playTime !== 'Starter') return { verdict: 'player', reasons: [`${p.name} would only drop down to a smaller club to start`], demands: dem };
  const verdict = score >= -0.01 ? 'accept' : score >= -4 ? 'counter' : 'refuse';
  return { verdict, reasons, demands: dem, score };
}

export function loanInOutlook(ev) {
  if (ev.verdict === 'accept') return { label: 'They should agree', tone: 'text-emerald-300' };
  if (ev.verdict === 'player') return { label: 'The player would say no', tone: 'text-rose-300' };
  if (ev.verdict === 'counter') return { label: ev.score > -1.5 ? 'Close' : 'Short of their demands', tone: ev.score > -1.5 ? 'text-lime-300' : 'text-amber-300' };
  return { label: 'Well short: likely refused', tone: 'text-rose-300' };
}

const cleanTerms = (t) => ({
  wagePct: clamp(Math.round((t.wagePct ?? 100) / 10) * 10, 0, 100),
  fee: round1k(Math.max(0, t.fee || 0)),
  playTime: PLAY_TIME.includes(t.playTime) ? t.playTime : 'Rotation',
  recall: !!t.recall,
  option: !!t.option,
  optionFee: round1k(Math.max(0, t.optionFee || 0)),
  length: t.length === 'half' ? 'half' : 'season',
});
export const describeLoan = (t, { inbound = true } = {}) => [
  `${inbound ? 'we pay' : 'they pay'} ${t.wagePct}% of wages`,
  t.fee ? `${formatMoney(t.fee)} fee` : 'no fee',
  t.playTime.toLowerCase(),
  t.recall ? 'recall clause' : 'no recall',
  t.option ? `option to buy ${formatMoney(t.optionFee)}` : null,
  t.length === 'half' ? 'half season' : 'full season',
].filter(Boolean).join(', ');

const endDay = (d, t) => (t.length === 'half' && halfSeasonDay() && d.calendar.day < halfSeasonDay() ? halfSeasonDay() : null);

/** Ask to borrow a player. Returns { outcome, text } and starts the loan if agreed. */
export function requestLoanIn(d, playerId, raw) {
  const p = d.players[playerId];
  const check = canLoanIn(d, p);
  if (!check.ok) return { outcome: 'blocked', text: check.reason };
  const t = cleanTerms(raw);
  const user = getUserClub(d);
  if (t.fee > user.budget) return { outcome: 'blocked', text: 'We can\'t afford that loan fee.' };
  const wc = wageCheck(d, Math.round(p.wage * t.wagePct / 100));
  if (!wc.ok) { d.loans.lastResult = { id: uid('loan'), playerId, outcome: 'blocked', text: wc.reason }; return { outcome: 'blocked', text: wc.reason }; }
  if (!d.loans.talks) d.loans.talks = {};
  const tr = d.loans.talks[p.id];
  d.loans.talks[p.id] = { season: d.calendar.season, n: tr && tr.season === d.calendar.season ? tr.n + 1 : 1 };
  const parent = d.clubs[p.clubId];
  const ev = evaluateLoanIn(d, p, t);
  const left = LOANS.TALKS_PER_PLAYER - d.loans.talks[p.id].n;
  const lr = (outcome, text) => { d.loans.lastResult = { id: uid('loan'), playerId, outcome, text }; return { outcome, text }; };
  if (ev.verdict === 'player') return lr('rejected', `${ev.reasons[0]}.`);
  if (ev.verdict === 'refuse') return lr('rejected', `${parent.name} turned it down: ${ev.reasons.join('; ')}.${left > 0 ? '' : ' They won\'t discuss it again this season.'}`);
  if (ev.verdict === 'counter') {
    const dem = ev.demands;
    return lr('countered', `${parent.name} are interested, but ${ev.reasons.join('; ')}. (Their terms: we pay ${dem.wagePct}% of wages, ${formatMoney(dem.fee)} fee, ${dem.playTime.toLowerCase()}${dem.recall ? ', recall clause' : ''}.)${left > 0 ? ` ${left} more attempt${left === 1 ? '' : 's'}.` : ' They won\'t discuss it again this season.'}`);
  }
  // Agreed: he joins our squad now.
  parent.playerIds = parent.playerIds.filter((id) => id !== p.id);
  parent.tactics.lineup = parent.tactics.lineup.map((id) => (id === p.id ? null : id));
  parent.tactics.bench = parent.tactics.bench.filter((id) => id !== p.id);
  user.playerIds.push(p.id);
  user.budget -= t.fee;
  book(d, 'transfersOut', -t.fee);
  parent.budget += t.fee;
  p.loanIn = { fromClubId: parent.id, terms: t, season: d.calendar.season, day: d.calendar.day, until: endDay(d, t), startStarts: p.stats.starts || 0, startApps: p.stats.apps, startOvr: p.ovr, games0: userGamesPlayed(d), warnings: 0 };
  p.squadRole = 'Auto';
  if (!d.loans.in) d.loans.in = [];
  d.loans.in.push(p.id);
  logNews(d, { type: 'loan', clubId: user.id, text: `${p.name} joins ${user.name} on loan from ${parent.name}.` });
  pushInbox(d, { category: 'transfer', title: `${p.name} joins on loan`, body: `${p.name} (${p.dpos || p.position}, ${p.ovr} OVR) has joined us on loan from ${parent.name} until ${p.loanIn.until ? gameDate(d.calendar.season, p.loanIn.until) : 'the end of the season'}.\n\nTerms: ${describeLoan(t)}.${t.playTime !== 'Backup' ? ` We've promised he'll be a ${t.playTime.toLowerCase()}: if he doesn't play enough${t.recall ? ', they can recall him' : ', they will complain'}.` : ''}`, ref: { playerId: p.id } });
  return lr('accepted', `${parent.name} agree. ${p.name} joins us on loan.`);
}

/** Our league + cup games played since a given count, for promise checks. */
function userGamesPlayed(d) {
  return (d.fixtures || []).filter((f) => f.result && (f.homeId === d.userClubId || f.awayId === d.userClubId)).length;
}

export function endLoanIn(d, playerId, reason) {
  const p = d.players[playerId];
  if (!p || !p.loanIn) return;
  const user = getUserClub(d);
  const parent = d.clubs[p.loanIn.fromClubId];
  user.playerIds = user.playerIds.filter((id) => id !== p.id);
  user.tactics.lineup = user.tactics.lineup.map((id) => (id === p.id ? null : id));
  user.tactics.bench = user.tactics.bench.filter((id) => id !== p.id);
  if (parent && !parent.playerIds.includes(p.id)) parent.playerIds.push(p.id);
  d.loans.in = (d.loans.in || []).filter((id) => id !== p.id);
  const apps = p.stats.apps - p.loanIn.startApps;
  delete p.loanIn;
  if (reason === 'bought') return;
  pushInbox(d, { category: 'transfer', title: reason === 'recalled' ? `${p.name} recalled by ${parent ? parent.name : 'his club'}` : reason === 'ended' ? `${p.name}'s loan has ended` : `${p.name} returns to ${parent ? parent.name : 'his club'}`, body: `${reason === 'recalled' ? `${parent ? parent.name : 'His club'} have used their recall clause because he wasn't getting the games we promised.` : reason === 'cancelled' ? 'We ended the loan early.' : 'His loan spell is over.'} He made ${apps} appearance${apps === 1 ? '' : 's'} for us.`, ref: { playerId: p.id } });
}

/** Use the option to buy (window open). */
export function exerciseOption(d, playerId) {
  const p = d.players[playerId];
  const user = getUserClub(d);
  if (!p || !p.loanIn || !p.loanIn.terms.option || !isTransferWindow(d.calendar.day)) return false;
  const fee = p.loanIn.terms.optionFee;
  if (user.budget < fee) return false;
  const parent = d.clubs[p.loanIn.fromClubId];
  endLoanIn(d, playerId, 'bought');
  transferPlayer(d, playerId, user.id, fee);
  d.players[playerId].contractYears = Math.max(2, d.players[playerId].contractYears || 2);
  pushInbox(d, { category: 'transfer', title: `Signed: ${p.name}`, body: `We've used the option in ${p.name}'s loan and signed him permanently from ${parent ? parent.name : 'his club'} for ${formatMoney(fee)}.`, ref: { playerId } });
  return true;
}

/* ---------- loans out with terms ---------- */
/** What a club will offer to borrow one of our players: { wagePct (they pay), fee, wantsOption }. Pure. */
export function hostOffer(s, p, clubId) {
  const c = s.clubs[clubId];
  const xi = getSquad(s, clubId).sort((a, b) => b.ovr - a.ovr).slice(0, 11);
  const avg = xi.length ? xi.reduce((t, x) => t + x.ovr, 0) / xi.length : p.ovr;
  const keen = clamp((p.ovr - avg + 6) / 12, 0, 1); // how much better than their side he is
  const rich = clamp(c.budget / Math.max(1, p.wage * 52 * 3), 0, 1);
  return {
    wagePct: clamp(Math.round((40 + keen * 40 + rich * 20) / 10) * 10, 30, 100),
    fee: round1k(p.value * 0.04 * keen * rich),
    wantsOption: keen >= 0.6,
    recallOk: keen < 0.8, // a club that badly wants him resists a recall clause
    promiseOk: wouldStartOnLoan(s, p, clubId, autoSelectLineup), // 2.44: the same test as the loan list's "Would start"
  };
}

export function evaluateLoanOut(s, p, clubId, raw) {
  const t = cleanTerms(raw);
  const max = hostOffer(s, p, clubId);
  const reasons = [];
  let score = 0;
  if (t.wagePct > max.wagePct) { score -= (t.wagePct - max.wagePct) / 10; reasons.push(`they'll pay at most ${max.wagePct}% of his wages`); }
  if (t.fee > max.fee) { score -= Math.min(3, ((t.fee - max.fee) / Math.max(M(10000), max.fee || M(10000))) * 2); reasons.push(max.fee ? `their limit on a fee is ${formatMoney(max.fee)}` : 'they won\'t pay a loan fee'); }
  if (t.recall && !max.recallOk) { score -= 1; reasons.push('they don\'t want a recall clause'); }
  if (t.option) score += 1; // an option to buy sweetens it
  else if (max.wantsOption) { score -= 0.5; reasons.push('they\'d like an option to buy'); }
  if (t.playTime === 'Starter' && !max.promiseOk) { score -= 1; reasons.push('they won\'t promise he starts, only rotation'); }
  const verdict = score >= -0.01 ? 'accept' : score >= -3 ? 'counter' : 'refuse';
  return { verdict, reasons, max, score, terms: t };
}

/** Lend a player with terms. Returns { outcome, text }; on agreement does the move (like the old LOAN_OUT). */
export function lendWithTerms(d, playerId, clubId, raw, { role }) {
  const ev = evaluateLoanOut(d, d.players[playerId], clubId, raw);
  const host = d.clubs[clubId];
  const lr = (outcome, text) => { d.loans.lastResult = { id: uid('loan'), playerId, outcome, text }; return { outcome, text }; };
  if (ev.verdict === 'refuse') return lr('rejected', `${host.name} turned it down: ${ev.reasons.join('; ')}.`);
  if (ev.verdict === 'counter') return lr('countered', `${host.name} are close, but ${ev.reasons.join('; ')}.`);
  const p = d.players[playerId];
  const user = getUserClub(d);
  const t = ev.terms;
  user.playerIds = user.playerIds.filter((id) => id !== playerId);
  user.tactics.lineup = user.tactics.lineup.map((id) => (id === playerId ? null : id));
  user.tactics.bench = user.tactics.bench.filter((id) => id !== playerId);
  p.loan = { toClubId: clubId, season: d.calendar.season, day: d.calendar.day, startOvr: p.ovr, startApps: p.stats.apps, startGoals: p.stats.goals, role, terms: t, until: endDay(d, t), startStarts: p.stats.starts || 0, hostGames0: hostGames(d, clubId) };
  p.morale = clamp(p.morale + 6, 0, 100);
  p.benchStreak = 0;
  if (Array.isArray(p.transfers)) p.transfers.push({ season: d.calendar.season, day: d.calendar.day, from: user.name, to: host.name, fee: t.fee, loan: true });
  d.loans.out.push(playerId);
  user.budget += t.fee;
  book(d, 'transfersIn', t.fee);
  host.budget -= t.fee;
  if (d.assistant && d.assistant.keep) d.assistant.keep = d.assistant.keep.filter((id) => id !== playerId);
  logNews(d, { type: 'loan', clubId, text: `${p.name} joins ${host.name} on loan from ${user.name}.` });
  pushInbox(d, { category: 'transfer', title: `${p.name} joins ${host.name} on loan`, body: `${p.name} joins ${host.name} until ${p.loan.until ? gameDate(d.calendar.season, p.loan.until) : 'the end of the season'}.\n\nTerms: ${describeLoan(t, { inbound: false })}.`, ref: { playerId } });
  return lr('accepted', `${host.name} agree. ${p.name} joins them on loan.`);
}

function hostGames(d, clubId) {
  return (d.fixtures || []).filter((f) => f.result && (f.homeId === clubId || f.awayId === clubId)).length;
}

/** Can we bring him back? Old loans: always. With terms: only with a recall clause, or if they broke the promise. */
export function canRecall(s, p) {
  if (!p || !p.loan) return { ok: false, reason: 'Not on loan.' };
  const t = p.loan.terms;
  if (!t || t.recall || p.loan.brokenPromise) return { ok: true };
  return { ok: false, reason: 'No recall clause: he stays until the loan ends (unless they stop playing him).' };
}

/* ---------- weekly / daily / season end ---------- */
export function processLoans(d) {
  const ins = loansIn(d);
  const outs = (d.loans && d.loans.out ? d.loans.out : []).map((id) => d.players[id]).filter((p) => p && p.loan && p.loan.terms);
  if (!ins.length && !outs.length) return;
  const day = d.calendar.day;
  const user = getUserClub(d);
  // Half-season loans end when the second window opens.
  ins.filter((p) => p.loanIn.until && day >= p.loanIn.until).forEach((p) => endLoanIn(d, p.id, 'ended'));
  outs.filter((p) => p.loan.until && day >= p.loan.until).forEach((p) => {
    // returnFromLoan lives in career.js; mirror it here to avoid a cycle.
    d.loans.out = d.loans.out.filter((id) => id !== p.id);
    const host = d.clubs[p.loan.toClubId];
    delete p.loan;
    if (!user.playerIds.includes(p.id)) user.playerIds.push(p.id);
    pushInbox(d, { category: 'transfer', title: `${p.name} returns from loan`, body: `${p.name}'s half-season loan at ${host ? host.name : 'his loan club'} has ended and he's back with us.`, ref: { playerId: p.id } });
  });
  if (day % 7 !== 0) return;
  // Wages: the borrowing club pays its share. Ours are in our wage bill in full, so we get the parent's share back.
  loansIn(d).forEach((p) => {
    const parent = d.clubs[p.loanIn.fromClubId];
    const theirs = Math.round(p.wage * (1 - p.loanIn.terms.wagePct / 100));
    user.budget += theirs;
    book(d, 'wages', theirs);
    if (parent) parent.budget -= theirs;
  });
  outs.filter((p) => p.loan).forEach((p) => {
    const host = d.clubs[p.loan.toClubId];
    const ours = Math.round(p.wage * (1 - p.loan.terms.wagePct / 100));
    user.budget -= ours;
    book(d, 'wages', -ours);
    if (host) host.budget -= p.wage - ours;
  });
  // Promises we made: starts since the loan began against our games.
  loansIn(d).forEach((p) => {
    const L = p.loanIn;
    const need = SHARE[L.terms.playTime];
    const games = userGamesPlayed(d) - L.games0;
    const starts = (p.stats.starts || 0) - L.startStarts;
    if (!need || games < LOANS.WARN_AFTER_GAMES || starts >= games * need) return;
    L.warnings += 1;
    L.games0 = userGamesPlayed(d); L.startStarts = p.stats.starts || 0; // judge the next stretch afresh
    const parent = d.clubs[L.fromClubId];
    if (L.warnings >= 2 && L.terms.recall) { endLoanIn(d, p.id, 'recalled'); return; }
    p.morale = clamp(p.morale - 6, 0, 100);
    pushInbox(d, { category: 'transfer', title: `${parent ? parent.name : 'His club'} unhappy: ${p.name}`, body: `${parent ? parent.name : 'His club'} say ${p.name} has started only ${starts} of our last ${games} ${pl(games, 'games')}, when we promised he'd be a ${L.terms.playTime.toLowerCase()}.${L.terms.recall ? ' If it carries on, they will recall him.' : ''}`, ref: { playerId: p.id } });
  });
  // Promises made to us.
  outs.filter((p) => p.loan).forEach((p) => {
    const L = p.loan;
    const need = SHARE[L.terms.playTime];
    const games = hostGames(d, L.toClubId) - L.hostGames0;
    const starts = (p.stats.starts || 0) - L.startStarts;
    if (!need || L.brokenPromise || games < LOANS.WARN_AFTER_GAMES || starts >= games * need) return;
    L.brokenPromise = true;
    pushInbox(d, { category: 'transfer', title: `Broken promise: ${p.name}`, body: `${p.name} has started only ${starts} of ${d.clubs[L.toClubId].name}'s last ${games} ${pl(games, 'games')}, though they promised he'd be a ${L.terms.playTime.toLowerCase()}. We can recall him now, whatever the terms say.`, ref: { playerId: p.id } });
  });
}

/** Season end, before loans return: clubs with an option buy players who did well; our loanees go back. */
export function seasonEndLoans(d) {
  const user = getUserClub(d);
  (d.loans && d.loans.out ? [...d.loans.out] : []).forEach((id) => {
    const p = d.players[id];
    if (!p || !p.loan || !p.loan.terms || !p.loan.terms.option) return;
    const host = d.clubs[p.loan.toClubId];
    const fee = p.loan.terms.optionFee;
    const didWell = (p.ratingCount && p.avgRating >= 6.8) || p.ovr - p.loan.startOvr >= 2;
    if (!host || !didWell || host.budget < fee) return;
    d.loans.out = d.loans.out.filter((x) => x !== id);
    delete p.loan;
    if (!user.playerIds.includes(id)) user.playerIds.push(id);
    transferPlayer(d, id, host.id, fee);
    pushInbox(d, { category: 'transfer', title: `Option taken: ${p.name}`, body: `${host.name} have used the option in ${p.name}'s loan and signed him for ${formatMoney(fee)}.`, ref: { playerId: id } });
  });
  loansIn(d).forEach((p) => endLoanIn(d, p.id, 'ended'));
}
