// FM-Lite · game/systems/money.js (2.20)
// The user club's finances: TV money, sponsorship deals, merchandise, matchday costs, a weekly wage budget, bank
// loans, and a monthly report with every euro in its category.
//
// Rules for this file: it only touches the user's club (computer clubs keep their own finance model, so the
// transfer market is unchanged), and it never rolls dice. Every figure comes from a formula or a hash of the
// season and club, so the game's random sequence, and therefore every match result, stays exactly the same
// (tools/fingerprint.js prints a RESULTS hash to check that).
import { M } from '../moneyScale.js';
import { trimInbox } from './scouting.js';
import { CONFIG, DIVISION_NAMES, divTier } from '../config.js';
import { allFixtures, getSquad, getUserClub } from '../selectors.js';
import { clamp, formatMoney, gameDate, round1k } from '../utils.js';
import { CONFIG as _C } from '../config.js';

/** Inbox messages without touching the random generator (uid() uses Math.random, which would shift results). */
function quietInbox(d, msg) {
  d.money.seq = (d.money.seq || 0) + 1;
  d.inbox.unshift({ id: `msg_fin${d.calendar.season}_${d.calendar.day}_${d.money.seq}`, season: d.calendar.season, day: d.calendar.day, read: false, action: null, category: 'finance', ...msg });
  trimInbox(d); // 2.26: keeps live bids and decisions
}
const qid = (d, prefix) => { d.money.seq = (d.money.seq || 0) + 1; return `${prefix}_${d.calendar.season}_${d.calendar.day}_${d.money.seq}`; };

export const MONEY = {
  MONTH: 28, // days in a finance month
  MATCHDAY_COST: 0.18, // share of a home gate spent on staging the match
  LOAN_RATE: 0.08, // a year, before risk
  LOAN_TERMS: [26, 52, 104], // weeks
  MAX_LOANS: 2,
};

export const CATS = {
  tv: 'TV money', sponsor: 'Sponsorship', merch: 'Merchandise', gate: 'Gate receipts', prize: 'Prize money',
  transfersIn: 'Transfer fees received', wages: 'Player wages', staff: 'Staff wages', matchday: 'Matchday costs',
  facilities: 'Facilities & academy', transfersOut: 'Transfer fees paid', owner: 'Owner investment', building: 'Building projects', bank: 'Bank loans', other: 'Other',
};
export const INCOME_CATS = ['tv', 'sponsor', 'merch', 'gate', 'prize', 'transfersIn', 'owner'];

const hash = (str) => { let h = 2166136261; for (let i = 0; i < str.length; i += 1) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0) / 4294967296; };

/* ---------- ledger ---------- */
const newMonth = (d, n) => ({ season: d.calendar.season, n, startDay: d.calendar.day, startBudget: getUserClub(d).budget, cats: {} });
export function moneyDefaults(s) {
  const user = s.clubs[s.userClubId];
  const bill = userWageBill(s);
  return {
    month: { season: s.calendar.season, n: 1, startDay: s.calendar.day, startBudget: user ? user.budget : 0, cats: {} },
    history: [],
    sponsors: { shirt: null, kit: null },
    offers: user ? buildOffers(s, { shirt: null, kit: null }) : [],
    loans: [],
    wageBudget: round1k(Math.max(bill * 1.12, bill + M(5000))),
  };
}
/** Note money that has already moved for the user's club, under a category. */
export function book(d, cat, amount) {
  if (!d.money || !d.money.month || !amount) return;
  const c = d.money.month.cats;
  c[cat] = (c[cat] || 0) + Math.round(amount);
}
export const bookFor = (d, clubId, cat, amount) => { if (clubId === d.userClubId) book(d, cat, amount); };

/* ---------- wage budget ---------- */
/** What our wages really cost each week: borrowed players count only for our share. */
export function userWageBill(s) {
  return getSquad(s, s.userClubId).reduce((t, p) => t + (p.loanIn ? Math.round(p.wage * p.loanIn.terms.wagePct / 100) : p.wage), 0);
}
export const wageRoom = (s) => (s.money ? s.money.wageBudget - userWageBill(s) : Infinity);
export function wageCheck(s, extraWeekly) {
  if (!s.money || extraWeekly <= 0) return { ok: true };
  const room = wageRoom(s);
  if (extraWeekly <= room) return { ok: true, room };
  return { ok: false, room, reason: `That would take us over our wage budget (${formatMoney(Math.max(0, room))}/wk left of ${formatMoney(s.money.wageBudget)}/wk). Ask the board for more in Finances.` };
}
/** Ask the board for a new weekly wage budget. They'll approve if the bank can carry a year of the increase. */
export function setWageBudget(d, weekly) {
  const m = d.money;
  const user = getUserClub(d);
  const target = round1k(weekly);
  const bill = userWageBill(d);
  if (target < bill) return { ok: false, text: `It can't go below our current wage bill (${formatMoney(bill)}/wk).` };
  const extra = target - m.wageBudget;
  if (extra > 0 && extra * 52 > Math.max(0, user.budget) * 0.5) return { ok: false, text: `The board won't approve: a year of an extra ${formatMoney(extra)}/wk is more than half our balance. The most they'd allow is ${formatMoney(m.wageBudget + Math.floor(Math.max(0, user.budget) * 0.5 / 52 / 1000) * 1000)}/wk.` };
  m.wageBudget = target;
  return { ok: true, text: `The board set our wage budget to ${formatMoney(target)}/wk.` };
}

/* ---------- income ---------- */
export function tvMonthly(d) {
  const u = getUserClub(d);
  const tier = divTier(u.division || 1);
  return round1k(M((tier === 1 ? 40000 + u.reputation * 600 : tier === 2 ? 15000 + u.reputation * 300 : 8000 + u.reputation * 150) * CONFIG.ECONOMY.TV));
}
function lastResults(d, n = 5) {
  return allFixtures(d).filter((f) => f.result && !f.competition && (f.homeId === d.userClubId || f.awayId === d.userClubId))
    .sort((a, b) => b.day - a.day).slice(0, n)
    .map((f) => { const us = f.homeId === d.userClubId ? f.result.home : f.result.away; const them = f.homeId === d.userClubId ? f.result.away : f.result.home; return us > them ? 'W' : us < them ? 'L' : 'D'; });
}
export function merchWeekly(d) {
  const u = getUserClub(d);
  const form = lastResults(d);
  const winShare = form.length ? form.filter((r) => r === 'W').length / form.length : 0.4;
  const star = getSquad(d, u.id).some((p) => p.ovr >= 80) ? 0.2 : 0;
  return round1k(M(u.reputation * 45 * (1 + 0.5 * winShare + star)));
}

/* ---------- sponsors ---------- */
const BRANDS = ['Kestrel Air', 'Baobab Bank', 'Summit Telecom', 'Meridian Motors', 'Highlands Brewery', 'Coastline Insurance', 'Veld Energy', 'Atlas Freight', 'Pioneer Foods', 'Nova Mobile', 'Ridgeway Homes', 'Sable Sports', 'Orbit Fintech', 'Cape Logistics', 'Lumen Solar'];
export const SLOTS = { shirt: 'Shirt sponsor', kit: 'Kit supplier' };
function sponsorBase(s, slot) {
  const u = getUserClub(s);
  const tierF = { 1: 1, 2: 0.6, 3: 0.4 }[divTier(u.division || 1)] || 0.4;
  return round1k(M(u.reputation * (slot === 'shirt' ? 700 : 350) * tierF));
}
/** Three offers per empty slot: big fixed money for a season, performance-based, or three steady seasons. Pure. */
export function buildOffers(s, sponsors) {
  const out = [];
  Object.keys(SLOTS).forEach((slot) => {
    if (sponsors[slot]) return;
    const base = sponsorBase(s, slot);
    const h = hash(`${s.userClubId}:${s.calendar.season}:${slot}`);
    const brand = (k) => BRANDS[Math.floor((h * 1000 + k * 7 + (slot === 'kit' ? 3 : 0)) % BRANDS.length)];
    const id = (k) => `spo_${s.calendar.season}_${slot}_${k}`;
    out.push(
      { id: id(0), slot, brand: brand(0), kind: 'Big money', monthly: round1k(base * 1.15), perWin: 0, titleBonus: 0, seasons: 1 },
      { id: id(1), slot, brand: brand(1), kind: 'Performance', monthly: round1k(base * 0.7), perWin: round1k(base * 0.08), titleBonus: round1k(base * 2.5), seasons: 1 },
      { id: id(2), slot, brand: brand(2), kind: 'Long term', monthly: round1k(base * 0.95), perWin: 0, titleBonus: 0, seasons: 3 },
    );
  });
  return out;
}
export function makeOffers(d) { d.money.offers = buildOffers(d, d.money.sponsors); }
export function signSponsor(d, offerId) {
  const m = d.money;
  const o = m.offers.find((x) => x.id === offerId);
  if (!o || m.sponsors[o.slot]) return false;
  m.sponsors[o.slot] = { ...o, signedSeason: d.calendar.season, seasonsLeft: o.seasons };
  m.offers = m.offers.filter((x) => x.slot !== o.slot);
  quietInbox(d, { category: 'finance', title: `New ${SLOTS[o.slot].toLowerCase()}: ${o.brand}`, body: `We've signed with ${o.brand}: ${formatMoney(o.monthly)} a month${o.perWin ? `, ${formatMoney(o.perWin)} per league win` : ''}${o.titleBonus ? `, ${formatMoney(o.titleBonus)} if we win the league` : ''}, for ${o.seasons} season${o.seasons > 1 ? 's' : ''}.` });
  return true;
}

/* ---------- bank loans ---------- */
export function loanLimit(s) {
  const u = getUserClub(s);
  const outstanding = s.money ? s.money.loans.reduce((t, l) => t + l.weekly * l.weeksLeft, 0) : 0;
  return Math.max(0, round1k(M(u.reputation * 40000) - outstanding));
}
export const loanRate = (s) => MONEY.LOAN_RATE + (getUserClub(s).budget < 0 ? 0.04 : 0);
export function takeLoan(d, amount, weeks) {
  const m = d.money;
  const amt = round1k(amount);
  if (!MONEY.LOAN_TERMS.includes(weeks) || amt <= 0) return { ok: false, text: 'Choose an amount and a term.' };
  if (m.loans.length >= MONEY.MAX_LOANS) return { ok: false, text: `The bank won't lend more until a loan is repaid (${MONEY.MAX_LOANS} at most).` };
  if (amt > loanLimit(d)) return { ok: false, text: `The bank's limit for us is ${formatMoney(loanLimit(d))}.` };
  const rate = loanRate(d);
  const total = Math.round(amt * (1 + rate * (weeks / 52)));
  const loan = { id: qid(d, 'bank'), amount: amt, rate, weeks, weeksLeft: weeks, weekly: Math.ceil(total / weeks), season: d.calendar.season, day: d.calendar.day };
  m.loans.push(loan);
  getUserClub(d).budget += amt;
  book(d, 'bank', amt);
  quietInbox(d, { category: 'finance', title: `Bank loan: ${formatMoney(amt)}`, body: `The bank has lent us ${formatMoney(amt)} at ${Math.round(rate * 100)}% a year. We repay ${formatMoney(loan.weekly)} a week for ${weeks} weeks (${formatMoney(loan.weekly * weeks)} in total).` });
  return { ok: true, text: `Borrowed ${formatMoney(amt)}.` };
}
/** Pay a loan off early: what's left, minus the interest we no longer owe on it (half of it). */
export const payoffAmount = (l) => round1k(l.weekly * l.weeksLeft - (l.weekly * l.weeks - l.amount) * (l.weeksLeft / l.weeks) * 0.5);
export function repayLoan(d, loanId) {
  const m = d.money;
  const l = m.loans.find((x) => x.id === loanId);
  const u = getUserClub(d);
  if (!l) return { ok: false, text: 'No such loan.' };
  const due = payoffAmount(l);
  if (u.budget < due) return { ok: false, text: `We need ${formatMoney(due)} to pay it off.` };
  u.budget -= due;
  book(d, 'bank', -due);
  m.loans = m.loans.filter((x) => x.id !== loanId);
  return { ok: true, text: `Loan repaid (${formatMoney(due)}).` };
}

/* ---------- daily / match / season hooks ---------- */
export function moneyDay(d, day) {
  const m = d.money;
  if (!m) return;
  const u = getUserClub(d);
  if (day % 7 === 0) {
    const merch = merchWeekly(d);
    u.budget += merch;
    book(d, 'merch', merch);
    m.loans.forEach((l) => { u.budget -= l.weekly; book(d, 'bank', -l.weekly); l.weeksLeft -= 1; });
    const paid = m.loans.filter((l) => l.weeksLeft <= 0);
    if (paid.length) {
      m.loans = m.loans.filter((l) => l.weeksLeft > 0);
      paid.forEach((l) => quietInbox(d, { category: 'finance', title: 'Bank loan repaid', body: `The last payment on our ${formatMoney(l.amount)} loan has been made.` }));
    }
  }
  if (day - m.month.startDay >= MONEY.MONTH) closeMonth(d);
}

function closeMonth(d, { partial = false } = {}) {
  const m = d.money;
  const u = getUserClub(d);
  // Monthly payments arrive at the end of the month (pro rata for the short month that ends a season).
  const share = partial ? clamp((d.calendar.day - m.month.startDay) / MONEY.MONTH, 0, 1) : 1;
  const tv = round1k(tvMonthly(d) * share);
  if (tv) { u.budget += tv; book(d, 'tv', tv); }
  Object.values(m.sponsors).forEach((sp) => { const amt = sp ? round1k(sp.monthly * share) : 0; if (amt) { u.budget += amt; book(d, 'sponsor', amt); } });
  const cats = { ...m.month.cats };
  const net = u.budget - m.month.startBudget;
  const known = Object.values(cats).reduce((t, v) => t + v, 0);
  if (Math.abs(net - known) >= M(1000)) cats.other = net - known;
  // Borrowing and repaying aren't income or spending: they're shown on their own.
  const trading = Object.entries(cats).filter(([k]) => k !== 'bank').map(([, v]) => v);
  const income = trading.filter((v) => v > 0).reduce((t, v) => t + v, 0);
  const spend = -trading.filter((v) => v < 0).reduce((t, v) => t + v, 0);
  const rec = { season: m.month.season, n: m.month.n, startDay: m.month.startDay, endDay: d.calendar.day, cats, income, spend, net, balance: u.budget };
  m.history.push(rec);
  if (m.history.length > 24) m.history.shift();
  const lines = Object.entries(cats).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${v >= 0 ? '+' : '-'}${formatMoney(Math.abs(v))}  ${CATS[k] || k}`);
  quietInbox(d, { category: 'finance', title: `Monthly finances: ${net >= 0 ? '+' : '-'}${formatMoney(Math.abs(net))}`, body: `${partial ? 'Final weeks' : `Month ${rec.n}`} of the season (${gameDate(rec.season, rec.startDay)} to ${gameDate(d.calendar.season, d.calendar.day)}).\n\n${lines.join('\n')}\n\nIncome ${formatMoney(income)}, spending ${formatMoney(spend)}${cats.bank ? `, bank ${cats.bank >= 0 ? '+' : '-'}${formatMoney(Math.abs(cats.bank))}` : ''}. Balance now ${formatMoney(u.budget)}.` });
  m.month = newMonth(d, m.month.n + 1);
}

/** After each of our matches: matchday costs at home, and per-win sponsor bonuses in the league. */
export function moneyMatch(d, match, gate) {
  const m = d.money;
  if (!m || !match.userSide) return;
  const u = getUserClub(d);
  if (match.userSide === 'home' && gate) {
    const cost = round1k(gate * MONEY.MATCHDAY_COST);
    u.budget -= cost; book(d, 'matchday', -cost);
  }
  const us = match.score[match.userSide];
  const them = match.score[match.userSide === 'home' ? 'away' : 'home'];
  if (!match.competition && us > them) {
    Object.values(m.sponsors).forEach((sp) => { if (sp && sp.perWin) { u.budget += sp.perWin; book(d, 'sponsor', sp.perWin); } });
  }
}

/** Season end: title bonuses, sponsor deals run down. */
export function moneySeasonEnd(d, tables) {
  const m = d.money;
  if (!m) return;
  const u = getUserClub(d);
  if (d.calendar.day > m.month.startDay) closeMonth(d, { partial: true });
  const table = tables && tables[u.division || 1];
  const champions = table && table[0] && table[0].clubId === u.id;
  Object.keys(m.sponsors).forEach((slot) => {
    const sp = m.sponsors[slot];
    if (!sp) return;
    if (champions && sp.titleBonus) { u.budget += sp.titleBonus; book(d, 'sponsor', sp.titleBonus); quietInbox(d, { category: 'finance', title: `Title bonus from ${sp.brand}`, body: `${sp.brand} pay us a ${formatMoney(sp.titleBonus)} bonus for winning the ${DIVISION_NAMES[u.division || 1]}.` }); }
    sp.seasonsLeft -= 1;
    if (sp.seasonsLeft <= 0) m.sponsors[slot] = null;
  });
}

/** Season start: a fresh month, new offers for empty slots, and the board sets this season's wage budget. */
export function moneySeasonStart(d) {
  const m = d.money;
  if (!m) return;
  m.month = newMonth(d, 1);
  const bill = userWageBill(d);
  const u = getUserClub(d);
  const healthy = u.budget > bill * 30;
  m.wageBudget = round1k(Math.max(bill * (healthy ? 1.12 : 1.02), m.wageBudget * (healthy ? 1 : 0.95), bill));
  makeOffers(d);
  if (m.offers.length) quietInbox(d, { category: 'finance', title: 'Sponsorship offers', body: `We have offers for our ${[...new Set(m.offers.map((o) => SLOTS[o.slot].toLowerCase()))].join(' and ')}. Choose between big money now, a performance deal or a long-term deal in Club → Finances.\n\nThe board has set this season's wage budget at ${formatMoney(m.wageBudget)}/wk (current bill ${formatMoney(bill)}/wk).` });
}

/** Projected balance at the end of the season, from this month's pace. */
export function projectedSeasonEnd(s) {
  const m = s.money;
  const u = getUserClub(s);
  const days = s.calendar.day - m.month.startDay;
  const net = u.budget - m.month.startBudget;
  const last = Math.max(s.calendar.day, ...allFixtures(s).map((f) => f.day || 0));
  const left = Math.max(0, last - s.calendar.day);
  return days >= 7 ? Math.round(u.budget + (net / days) * left) : null;
}
export { clamp };
