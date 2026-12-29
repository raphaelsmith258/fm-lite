// FM-Lite · game/systems/sales.js (2.18)
// Selling players, the mirror of negotiations.js.
//
// AI clubs still bid for your players exactly as before (aiSquads.maybeBidForUserPlayer, unchanged so normal games
// play out the same). What happens next is new:
//   - Asking price: list a player with an asking price. A bidder who could afford it meets it within a day.
//   - Counter-offers over several rounds: name a fee, a sell-on clause and an add-on. The buyer replies the next
//     day (straight away on deadline day). He accepts if it fits his hidden maximum, otherwise he raises his bid
//     part of the way, sometimes dropping your clauses. Every round costs his patience, and at 0 he walks away.
//   - Bidding wars: "Invite offers" brings up to two more clubs in. While several clubs bid for the same player,
//     the lowest bidder raises to beat the top bid each day, until he hits his limit.
//   - The deal: accepting starts a one-day completion. The player must agree terms with the buyer (a regular who'd
//     be stepping down can refuse), and the buyer can pull out after a medical. Then he moves.
//   - Player reaction: turning down a good bid from a bigger club upsets him.
// Everything is stored on the bid messages (`action.kind = 'transferOffer'`), so there's no new save data.
import { pl } from '../plural.js';
import { M } from '../moneyScale.js';
import { book } from './money.js';
import { CONFIG } from '../config.js';
import { defaultContract } from '../factories.js';
import { getSquad, getUserClub } from '../selectors.js';
import { clamp, formatMoney, gameDate, rand, round1k, uid } from '../utils.js';
import { logNews } from './aiSquads.js';
import { medicalRisk, windowEndFor } from './negotiations.js';
import { playerWouldJoin, pushInbox, transferPlayer } from './scouting.js';

export const SALE = {
  RESPOND_DAYS: 5, // a bid (or the buyer's new bid) stays open this long
  INVITE_COOLDOWN: 14, // days between "invite offers" for the same player
  MAX_INVITES: 2, // extra clubs an invitation can bring in
};
const LIVE = ['pending', 'awaiting', 'agreed'];
const isBid = (m) => m.action && m.action.kind === 'transferOffer';
export const liveBids = (s, playerId = null) => s.inbox.filter((m) => isBid(m) && LIVE.includes(m.action.status) && (!playerId || m.action.playerId === playerId));

/** How much a buyer thinks a package costs him: fee + the sell-on and add-on, as he values them. */
export function buyerCost(p, { fee, sellOnPct = 0, addOn = null }) {
  const future = p.age <= 21 ? 0.9 : p.age <= 24 ? 0.6 : p.age <= 28 ? 0.3 : 0.1;
  const sellOn = (sellOnPct / 100) * p.value * future;
  const add = addOn && addOn.amount > 0 ? addOn.amount * ({ 10: 0.8, 25: 0.6, 50: 0.4 }[addOn.apps] || 0.6) : 0;
  return Math.round(fee + sellOn + add);
}
export function describeSale(t) {
  const parts = [formatMoney(t.fee)];
  if (t.sellOnPct) parts.push(`${t.sellOnPct}% sell-on`);
  if (t.addOn && t.addOn.amount > 0) parts.push(`${formatMoney(t.addOn.amount)} after ${t.addOn.apps} apps`);
  return parts.join(' + ');
}

/** Computer clubs that could realistically bid: a need in his position and the money for it. No dice. */
export function interestedClubs(s, p) {
  return Object.values(s.clubs).filter((c) => c.id !== s.userClubId && c.ai
    && c.playerIds.length < CONFIG.AI_MAX_SQUAD
    && (c.ai.needs || []).some((n) => n.role === p.position)
    && Math.min(c.budget, c.ai.transferBudget) >= p.value * 0.8);
}

/** "Hot", "Some interest", "None": for the sell list. */
export function interestLevel(s, p) {
  const n = interestedClubs(s, p).length;
  return n >= 4 ? { label: 'High interest', tone: 'text-emerald-300', n } : n >= 1 ? { label: `${n} club${n === 1 ? '' : 's'} interested`, tone: 'text-amber-300', n } : { label: 'No interest', tone: 'text-slate-500', n };
}

/** "Wanderers'" rather than "Wanderers's". */
const poss = (name) => (name.endsWith('s') ? `${name}'` : `${name}'s`);
const hist = (a, day, who, text) => { (a.history || (a.history = [])).push({ day, who, text }); };
const deadlineToday = (d) => windowEndFor(d.calendar.day) === d.calendar.day;

/* ---------- your counter-offer ---------- */
export function counterBid(d, messageId, raw) {
  const msg = d.inbox.find((m) => m.id === messageId);
  const a = msg && msg.action;
  if (!a || !isBid(msg) || a.status !== 'pending') return null;
  const p = d.players[a.playerId];
  if (!p || p.clubId !== d.userClubId) return null;
  const ask = {
    fee: round1k(Math.max(0, raw.fee || 0)),
    sellOnPct: [0, 10, 15, 20, 30].includes(raw.sellOnPct) ? raw.sellOnPct : 0,
    addOn: raw.addOn && raw.addOn.amount > 0 ? { amount: round1k(raw.addOn.amount), apps: [10, 25, 50].includes(raw.addOn.apps) ? raw.addOn.apps : 25 } : null,
  };
  if (a.patience == null) a.patience = 100;
  a.round = (a.round || 0) + 1;
  a.ask = ask;
  a.status = 'awaiting';
  a.replyDay = d.calendar.day + 1;
  hist(a, d.calendar.day, 'us', `We asked for ${describeSale(ask)}.`);
  msg.read = true;
  if (deadlineToday(d)) buyerReply(d, msg);
  return msg;
}

/** The buyer's answer to our counter. */
function buyerReply(d, msg) {
  const a = msg.action;
  const p = d.players[a.playerId];
  const buyer = d.clubs[a.clubId];
  if (!p || p.clubId !== d.userClubId || !buyer) { a.status = 'expired'; return; }
  const max = Math.min(a.maxFee || a.fee, buyer.budget);
  const ask = a.ask;
  const cost = buyerCost(p, ask);
  if (cost <= max) {
    a.fee = ask.fee; a.sellOnPct = ask.sellOnPct; a.addOn = ask.addOn;
    hist(a, d.calendar.day, 'them', `${buyer.name} accept ${describeSale(ask)}.`);
    pushInbox(d, { category: 'transfer', title: `${buyer.short || buyer.name} agree: ${p.name}`, body: `${buyer.name} have accepted our terms for ${p.name}: ${describeSale(ask)}. The move goes through once he agrees personal terms and passes a medical.`, ref: { playerId: p.id } });
    startSale(d, msg);
    return;
  }
  a.patience = clamp(a.patience - (cost > max * 1.25 ? 32 : cost > max * 1.1 ? 20 : 12) - (a.round - 1) * 3, 0, 100);
  if (a.patience <= 0) {
    a.status = 'withdrawn';
    hist(a, d.calendar.day, 'them', `${buyer.name} have walked away.`);
    pushInbox(d, { category: 'transfer', title: `${buyer.short || buyer.name} walk away: ${p.name}`, body: `${buyer.name} have lost patience with our demands for ${p.name} and withdrawn their interest.`, ref: { playerId: p.id } });
    return;
  }
  // They move part of the way: fee first, and keep our clauses only if the whole package still fits.
  const target = Math.min(max, a.fee + (cost - a.fee) * 0.5);
  const clauses = buyerCost(p, { ...ask, fee: 0 });
  let next;
  if (clauses > 0 && target - clauses >= a.fee) next = { fee: round1k(target - clauses), sellOnPct: ask.sellOnPct, addOn: ask.addOn };
  else next = { fee: round1k(Math.max(a.fee + M(1000), target)), sellOnPct: 0, addOn: null };
  next.fee = Math.min(next.fee, round1k(max));
  const final = a.patience < 35 || buyerCost(p, next) >= max - M(1000);
  a.fee = next.fee; a.sellOnPct = next.sellOnPct; a.addOn = next.addOn;
  a.final = final;
  a.status = 'pending';
  a.expiresDay = d.calendar.day + SALE.RESPOND_DAYS;
  const dropped = (ask.sellOnPct && !next.sellOnPct) || (ask.addOn && !next.addOn);
  hist(a, d.calendar.day, 'them', `${final ? 'Final offer' : 'New bid'}: ${describeSale(next)}${dropped ? ' (no clauses)' : ''}.`);
  pushInbox(d, {
    category: 'transfer',
    title: `${final ? 'Final offer' : 'Improved bid'}: ${p.name}`,
    body: `${buyer.name} won't pay ${describeSale(ask)} for ${p.name}, but have improved their bid to ${describeSale(next)}${dropped ? ' and won\'t accept our clauses at that price' : ''}.${final ? ' They say this is as far as they go.' : ` Their patience: ${a.patience}%.`}\n\nThe bid is in the original message.`,
    ref: { playerId: p.id },
  });
}

/* ---------- accepting and completing ---------- */
export function startSale(d, msg) {
  const a = msg.action;
  a.status = 'agreed';
  a.completeDay = d.calendar.day + 1;
  if (deadlineToday(d)) completeSale(d, msg);
}

/** Accept the buyer's current bid. `sellOn`: the old shortcut, 10% off the fee for a sell-on clause. */
export function acceptBid(d, messageId, { sellOn = false, sellOnPct = 0 } = {}) {
  const msg = d.inbox.find((m) => m.id === messageId);
  const a = msg && msg.action;
  if (!a || !isBid(msg) || a.status !== 'pending') return false;
  const p = d.players[a.playerId];
  const buyer = d.clubs[a.clubId];
  msg.read = true;
  if (!p || p.clubId !== d.userClubId) { a.status = 'expired'; return false; }
  if (getUserClub(d).playerIds.length <= CONFIG.MIN_SQUAD) { a.status = 'blocked'; return false; }
  if (!buyer || buyer.budget < a.fee) { a.status = 'withdrawn'; return false; }
  if (sellOn && !a.sellOnPct) { a.fee = round1k(a.fee * 0.9); a.sellOnPct = sellOnPct; }
  hist(a, d.calendar.day, 'us', `We accept ${describeSale(a)}.`);
  startSale(d, msg);
  return true;
}

function completeSale(d, msg) {
  const a = msg.action;
  const p = d.players[a.playerId];
  const buyer = d.clubs[a.clubId];
  const user = getUserClub(d);
  const fail = (title, text) => {
    a.status = 'collapsed';
    hist(a, d.calendar.day, 'them', text);
    pushInbox(d, { category: 'transfer', title, body: text, ref: p ? { playerId: p.id } : null });
  };
  if (!p || p.clubId !== d.userClubId || !buyer) { a.status = 'expired'; return; }
  if (user.playerIds.length <= CONFIG.MIN_SQUAD) { fail(`Sale blocked: ${p.name}`, `We can't let ${p.name} go: our squad would drop below ${CONFIG.MIN_SQUAD}.`); return; }
  if (buyer.budget < a.fee) { fail(`Sale collapsed: ${p.name}`, `${buyer.name} can no longer afford the ${formatMoney(a.fee)} fee for ${p.name}.`); return; }
  // His side: a regular who'd be dropping to a smaller club can say no (unless he's listed or asked to leave).
  const listedByUs = p.transferStatus === 'listed';
  const willing = listedByUs ? { ok: true } : playerWouldJoin(d, p, buyer);
  if (!willing.ok) { fail(`${p.name} turns down ${buyer.short || buyer.name}`, `${p.name} has refused personal terms with ${buyer.name}: ${willing.reason.replace(`${p.name} is`, 'he is')} The sale is off.`); return; }
  // Their medical.
  if (Math.random() < medicalRisk(p) * 0.6) { fail(`Failed medical: ${p.name}`, `${buyer.name} have pulled out after ${p.name}'s medical raised concerns. The sale is off.`); return; }
  const fee = a.fee;
  transferPlayer(d, p.id, buyer.id, fee);
  const pl = d.players[p.id];
  if (a.sellOnPct) pl.sellOn = { clubId: d.userClubId, pct: a.sellOnPct };
  if (a.addOn) pl.saleAddOn = { buyerId: buyer.id, apps: a.addOn.apps, amount: a.addOn.amount };
  pl.squadRole = 'Auto';
  pl.contract = defaultContract();
  if (buyer.ai) buyer.ai.transferBudget = Math.max(0, buyer.ai.transferBudget - fee);
  a.status = 'accepted';
  hist(a, d.calendar.day, 'them', `Completed: ${describeSale(a)}.`);
  // Other bids for him lapse.
  liveBids(d, p.id).forEach((m) => { if (m !== msg) m.action.status = 'expired'; });
  logNews(d, { type: 'signing', clubId: buyer.id, text: `${buyer.name} sign ${p.name} from ${user.name} (${formatMoney(fee)}).`, ovr: p.ovr, fee });
  pushInbox(d, { category: 'transfer', title: `Sold: ${p.name}`, body: `${p.name} has joined ${buyer.name}: ${describeSale(a)}.${a.sellOnPct ? ` We get ${a.sellOnPct}% of any future sale.` : ''}${a.addOn ? ` We get ${formatMoney(a.addOn.amount)} more if he plays ${a.addOn.apps} ${pl(a.addOn.apps, 'games')} for them.` : ''}`, ref: { playerId: p.id } });
}

/** Declining: a player wanted by a bigger club, for a fair fee, takes it badly. */
export function declineBid(d, messageId) {
  const msg = d.inbox.find((m) => m.id === messageId);
  const a = msg && msg.action;
  if (!a || !isBid(msg) || !['pending'].includes(a.status)) return false;
  msg.read = true;
  a.status = 'declined';
  const p = d.players[a.playerId];
  const buyer = d.clubs[a.clubId];
  const user = getUserClub(d);
  if (p && buyer && p.clubId === d.userClubId && buyer.reputation >= user.reputation + 8 && a.fee >= p.value && p.transferStatus !== 'listed') {
    p.morale = clamp((p.morale ?? 60) - 12, 0, 100);
    pushInbox(d, { category: 'squad', title: `${p.name} is unhappy`, body: `${p.name} is disappointed we turned down ${buyer.name}'s ${formatMoney(a.fee)} bid. He saw it as a big step up, and his morale has dropped.`, ref: { playerId: p.id } });
  }
  return true;
}

/* ---------- bringing more clubs in ---------- */
export function inviteOffers(d, playerId) {
  const p = d.players[playerId];
  if (!p || p.clubId !== d.userClubId || p.loan) return { ok: false, text: 'Not available.' };
  if (p.lastInvite && p.lastInvite.season === d.calendar.season && d.calendar.day - p.lastInvite.day < SALE.INVITE_COOLDOWN) return { ok: false, text: `You invited offers for ${p.name} recently.` };
  if (!windowEndFor(d.calendar.day)) return { ok: false, text: 'The transfer window is shut: clubs can\'t bid until it opens.' };
  p.lastInvite = { season: d.calendar.season, day: d.calendar.day };
  if (p.transferStatus !== 'listed') { p.transferStatus = 'listed'; }
  const bidding = new Set(liveBids(d, p.id).map((m) => m.action.clubId));
  const top = Math.max(0, ...liveBids(d, p.id).map((m) => m.action.fee));
  const clubs = interestedClubs(d, p).filter((c) => !bidding.has(c.id)).sort((x, y) => y.reputation - x.reputation).slice(0, 5);
  const picked = clubs.sort(() => Math.random() - 0.5).slice(0, SALE.MAX_INVITES);
  if (!picked.length) {
    pushInbox(d, { category: 'transfer', title: `No takers: ${p.name}`, body: `We let clubs know ${p.name} is available, but nobody needs a ${p.dpos || p.position} with the money to pay for him right now.`, ref: { playerId: p.id } });
    return { ok: true, n: 0 };
  }
  picked.forEach((c) => {
    const budget = Math.min(c.budget, c.ai.transferBudget);
    const base = top ? top * rand(1.03, 1.1) : p.value * (p.askingPrice ? rand(0.85, 1.0) : rand(0.8, 1.0));
    const fee = round1k(Math.min(budget, base));
    const maxFee = round1k(Math.max(fee, Math.min(budget, fee * rand(1.05, 1.25))));
    pushInbox(d, {
      category: 'transfer',
      title: `Bid for ${p.name}`,
      body: `${c.name} have responded to our invitation with a ${formatMoney(fee)} bid for ${p.name} (${p.position}, ${p.ovr} OVR, valued at ${formatMoney(p.value)}).${top ? ' They know other clubs are bidding.' : ''}`,
      ref: { playerId: p.id },
      action: { kind: 'transferOffer', playerId: p.id, clubId: c.id, fee, maxFee, countered: false, invited: true, expiresDay: d.calendar.day + SALE.RESPOND_DAYS, status: 'pending' },
    });
  });
  return { ok: true, n: picked.length };
}

/* ---------- daily ---------- */
export function processSales(d) {
  const bids = d.inbox.filter((m) => isBid(m) && LIVE.includes(m.action.status));
  if (bids.length) {
    const day = d.calendar.day;
    bids.forEach((msg) => {
      const a = msg.action;
      const p = d.players[a.playerId];
      if (a.status === 'pending') return; // untouched bids expire on their own date, as before
      if (!p || p.clubId !== d.userClubId) { a.status = 'expired'; return; }
      if (!windowEndFor(day)) { a.status = 'expired'; hist(a, day, 'them', 'The transfer window shut.'); return; }
      if (a.status === 'awaiting' && day >= a.replyDay) buyerReply(d, msg);
      else if (a.status === 'agreed' && day >= a.completeDay) completeSale(d, msg);
    });
    // Asking price: a bidder who can afford it meets it.
    liveBids(d).forEach((msg) => {
      const a = msg.action;
      const p = d.players[a.playerId];
      if (a.status !== 'pending' || !p || !p.askingPrice || a.fee >= p.askingPrice || a.metAsking) return;
      if ((a.maxFee || a.fee) >= p.askingPrice) {
        a.metAsking = true;
        a.fee = p.askingPrice; a.sellOnPct = 0; a.addOn = null;
        a.expiresDay = Math.max(a.expiresDay || 0, day + SALE.RESPOND_DAYS);
        hist(a, day, 'them', `Met our asking price: ${formatMoney(a.fee)}.`);
        pushInbox(d, { category: 'transfer', title: `Asking price met: ${p.name}`, body: `${d.clubs[a.clubId].name} have met our ${formatMoney(a.fee)} asking price for ${p.name}. The bid is in the original message.`, ref: { playerId: p.id } });
      }
    });
    // Bidding wars: the lowest live bidder raises to beat the top bid, if he can.
    const byPlayer = {};
    liveBids(d).forEach((m) => { if (m.action.status === 'pending') (byPlayer[m.action.playerId] || (byPlayer[m.action.playerId] = [])).push(m); });
    Object.values(byPlayer).forEach((ms) => {
      if (ms.length < 2) return;
      ms.sort((x, y) => x.action.fee - y.action.fee);
      const low = ms[0].action;
      const top = ms[ms.length - 1].action;
      const p = d.players[low.playerId];
      const beat = round1k(top.fee * 1.05);
      const can = Math.min(low.maxFee || low.fee, d.clubs[low.clubId] ? d.clubs[low.clubId].budget : 0);
      if (beat <= can) {
        low.fee = beat; low.sellOnPct = 0; low.addOn = null;
        low.expiresDay = Math.max(low.expiresDay || 0, day + SALE.RESPOND_DAYS);
        hist(low, day, 'them', `Raised to ${formatMoney(beat)} to beat ${d.clubs[top.clubId].name}.`);
        pushInbox(d, { category: 'transfer', title: `Bidding war: ${p.name}`, body: `${d.clubs[low.clubId].name} have raised their bid for ${p.name} to ${formatMoney(beat)}, beating ${poss(d.clubs[top.clubId].name)} ${formatMoney(top.fee)}.`, ref: { playerId: p.id } });
      } else if (!low.outbid) {
        low.outbid = true;
        hist(low, day, 'them', `Can't match ${poss(d.clubs[top.clubId].name)} ${formatMoney(top.fee)}.`);
      }
    });
  }
  // Add-ons owed to us by clubs we've sold to.
  if (d.calendar.day % 7 === 0) {
    Object.values(d.players).forEach((p) => {
      const ao = p.saleAddOn;
      if (!ao) return;
      if (p.clubId !== ao.buyerId) { delete p.saleAddOn; return; }
      if ((p.clubApps || 0) < ao.apps) return;
      const buyer = d.clubs[ao.buyerId];
      if (buyer) buyer.budget -= ao.amount;
      getUserClub(d).budget += ao.amount;
      book(d, 'transfersIn', ao.amount);
      pushInbox(d, { category: 'finance', title: `Add-on received: ${p.name}`, body: `${p.name} has played ${ao.apps} ${pl(ao.apps, 'games')} for ${buyer ? buyer.name : 'his new club'}, so we receive the ${formatMoney(ao.amount)} add-on.`, ref: { playerId: p.id } });
      delete p.saleAddOn;
    });
  }
}

/** For the UI: a player's live bids, best first. */
export const bidsFor = (s, playerId) => liveBids(s, playerId).sort((x, y) => y.action.fee - x.action.fee);
export { gameDate, getSquad };
