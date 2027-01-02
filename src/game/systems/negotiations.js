// FM-Lite · game/systems/negotiations.js (2.15)
// Transfer negotiations, step 1: talks with the selling club.
//
// A bid for a player at another club no longer resolves on the spot. It goes to the club, who reply after 1-3
// days with one of:
//   - agreed: the package reaches their (hidden) valuation, and the deal completes,
//   - a counter-offer: the fee they want, sometimes with a sell-on clause for young players; you can accept it,
//     improve your bid or walk away,
//   - a flat rejection when the bid is well short (an insulting bid also annoys their manager).
// Every round costs the club patience. Low bids cost more. When patience runs out they walk away and won't talk
// about that player for NEG.BLOCK_DAYS. Their counter comes down a little each round, but never below their
// floor. With low patience the counter becomes a final offer.
//
// Save data: `d.negotiations` = { deals: [...], blocks: { playerId: { season, day } } }, created on your first bid,
// so games that never negotiate are unchanged (the determinism fingerprint depends on that).
// Free agents and the old quick paths keep their instant behaviour.
import { pl } from '../plural.js';
import { M } from '../moneyScale.js';
import { book } from './money.js';
import { CONFIG, SQUAD_ROLES, isTransferWindow, nextWindowStart, seasonWindows } from '../config.js';
import { defaultContract, squadStrength } from '../factories.js';
import { askingPriceFor, getUserClub } from '../selectors.js';
import { clamp, formatMoney, formatWage, gameDate, round1k, uid } from '../utils.js';
import { logNews } from './aiSquads.js';
import { wageCheck } from './money.js';
import { changeGrudge } from './fun.js';
import { contractDemand, playerWouldJoin, positionCounts, preferredYears, pushInbox, round50, transferPlayer } from './scouting.js';
import { getSquad } from '../selectors.js';

export const NEG = {
  MAX_ACTIVE: 5, // live talks at once
  BLOCK_DAYS: 14, // after a club walks away
  RESPOND_DAYS: 5, // how long a counter-offer stays open
  FLOOR: 0.88, // the lowest share of their valuation they'll ever accept
  CONCEDE: 0.3, // each round their demand moves this far toward your bid
  TERMS_DAYS: 5, // days to agree personal terms once the fee is agreed
  DECIDE_DAYS: 3, // days to decide after a failed medical
  FEE_CUT: 0.2, // fee reduction you can ask for after a failed medical
};
/** 2.17: the last day of the transfer window that contains `day`, or null outside a window. */
export const windowEndFor = (day) => { const w = seasonWindows().find(([a, b]) => day >= a && day <= b); return w ? w[1] : null; };
/** Pulls a due day in to the window's last day (deadline day: clubs move fast). */
const byDeadline = (neg, day) => (neg.windowEnd != null ? Math.min(day, neg.windowEnd) : day);
const OPEN = ['awaiting', 'open', 'terms', 'medical', 'medicalFail', 'agreed'];
const round5k = (x) => Math.max(0, Math.round(x / M(5000)) * M(5000));

/* ---------- how the seller values a package (moved here from reducer.js in 2.15) ---------- */
export function evaluateDeal(s, p, deal) {
  const ask = askingPriceFor(s, p);
  const seller = p.clubId ? s.clubs[p.clubId] : null;
  const fee = Math.max(0, deal.fee || 0);
  const addOn = deal.addOn && deal.addOn.amount > 0 ? deal.addOn : null;
  const addOnLikely = addOn ? { 10: 0.75, 25: 0.55, 50: 0.35 }[addOn.apps] || 0.5 : 0;
  const addOnValue = addOn ? addOn.amount * addOnLikely : 0;
  const sellOnPct = seller ? deal.sellOnPct || 0 : 0;
  const sellOnValue = sellOnPct / 100 * ask * (p.age <= 21 ? 1.3 : p.age <= 24 ? 0.9 : p.age <= 28 ? 0.45 : 0.15);
  let swapValue = 0;
  let swapNote = '';
  const sp = deal.swapId && seller ? s.players[deal.swapId] : null;
  if (sp) {
    const counts = positionCounts(s, seller);
    const needs = counts[sp.position] < CONFIG.SQUAD_TEMPLATE[sp.position] || sp.position === p.position;
    const fits = sp.ovr >= squadStrength(s, seller) - 6 && sp.age <= 32;
    swapValue = sp.value * (fits ? (needs ? 0.9 : 0.7) : 0.3);
    swapNote = !fits ? `${seller.name} don't rate ${sp.name} highly.` : needs ? `${seller.name} like ${sp.name}: he fills a gap for them.` : `${seller.name} are interested in ${sp.name}.`;
  }
  const value = fee + addOnValue + sellOnValue + swapValue;
  const thinSquad = seller && !sp && seller.playerIds.length <= CONFIG.AI_MIN_SQUAD;
  // A manager who holds a grudge makes you pay over the odds.
  const grudge = seller && seller.manager ? seller.manager.grudge || 0 : 0;
  const premium = grudge >= 60 ? 0.35 : grudge >= 35 ? 0.15 : 0;
  if (premium && !swapNote) swapNote = `${seller.manager.name} doesn't like you, and wants ${Math.round(premium * 100)}% over the asking price.`;
  const ratio = value / Math.max(1, ask * (1 + premium));
  const willing = playerWouldJoin(s, p, s.clubs[s.userClubId]);
  const chance = thinSquad || !willing.ok ? 0 : ratio >= 1 ? 1 : ratio >= 0.9 ? 0.55 : ratio >= 0.8 ? 0.2 : 0;
  return { ask, value: Math.round(value), ratio, chance, thinSquad, unwilling: willing.ok ? null : willing.reason, addOnValue: Math.round(addOnValue), sellOnValue: Math.round(sellOnValue), swapValue: Math.round(swapValue), swapNote, premium };
}

/** A rough read of how a bid will land, as your chief scout would put it (their exact valuation stays hidden). */
export function bidOutlook(ev, neg = null) {
  if (ev.thinSquad) return { key: 'no', label: 'They won\'t sell: their squad is too thin', tone: 'text-rose-300' };
  if (ev.unwilling) return { key: 'no', label: 'The player doesn\'t want to join', tone: 'text-rose-300' };
  const demandValue = neg && neg.demand ? neg.demand : null;
  const r = demandValue ? ev.value / Math.max(1, demandValue) : ev.ratio;
  if (demandValue ? r >= 0.999 : r >= 1.06) return { key: 'yes', label: demandValue ? 'Meets their demand' : 'Should be enough', tone: 'text-emerald-300' };
  if (r >= 0.95) return { key: 'close', label: 'Close to their valuation', tone: 'text-lime-300' };
  if (r >= 0.72) return { key: 'counter', label: 'Expect a counter-offer', tone: 'text-amber-300' };
  if (r >= 0.48) return { key: 'low', label: 'Likely rejected', tone: 'text-orange-300' };
  return { key: 'insult', label: 'They\'ll find it insulting', tone: 'text-rose-300' };
}

/* ---------- lookups ---------- */
const slice = (d) => {
  if (!d.negotiations) d.negotiations = { deals: [], blocks: {} };
  return d.negotiations;
};
const progress = (season, day) => season * 1000 + day;
export const isOpenDeal = (n) => OPEN.includes(n.status);
export const activeNegotiations = (s) => (s.negotiations ? s.negotiations.deals.filter(isOpenDeal) : []);
export const negotiationFor = (s, playerId) => (s.negotiations ? s.negotiations.deals.find((n) => n.playerId === playerId && isOpenDeal(n)) || null : null);
export function talksBlocked(s, playerId) {
  const b = s.negotiations && s.negotiations.blocks[playerId];
  if (!b || progress(b.season, b.day) <= progress(s.calendar.season, s.calendar.day)) return null;
  return b;
}
/** Can you send a bid for this player right now? { ok, reason } */
export function canBid(s, p) {
  const club = getUserClub(s);
  if (!p || p.clubId === s.userClubId) return { ok: false, reason: 'He is already your player.' };
  if (!p.clubId) {
    const fa = negotiationFor(s, p.id);
    if (fa) return { ok: false, reason: `Contract talks with ${p.name}'s agent are open.` };
    if (activeNegotiations(s).length >= NEG.MAX_ACTIVE) return { ok: false, reason: `You already have ${NEG.MAX_ACTIVE} live negotiations. Finish or withdraw one first.` };
    if (club.playerIds.length >= CONFIG.MAX_SQUAD) return { ok: false, reason: `Squad is full (${CONFIG.MAX_SQUAD}).` };
    return { ok: true, freeAgent: true };
  }
  if (p.loan) return { ok: false, reason: 'He is out on loan.' };
  const neg = negotiationFor(s, p.id);
  if (neg && ['medical', 'medicalFail', 'agreed'].includes(neg.status)) return { ok: false, reason: neg.status === 'agreed' ? `Deal agreed: ${p.name} joins when the window opens.` : `${p.name} is having his medical.` };
  if (neg && neg.status === 'terms') return { ok: false, reason: `Fee agreed. Personal terms with ${p.name}'s agent are next (by ${gameDate(s.calendar.season, neg.respondBy)}).` };
  if (neg && neg.status === 'awaiting') return { ok: false, reason: `Waiting for ${s.clubs[neg.sellerId].name} to reply (due ${gameDate(s.calendar.season, neg.replyDay)}).` };
  const b = talksBlocked(s, p.id);
  if (b) return { ok: false, reason: `${s.clubs[p.clubId].name} walked away. They'll talk again from ${gameDate(b.season, b.day)}.` };
  if (!neg && activeNegotiations(s).length >= NEG.MAX_ACTIVE) return { ok: false, reason: `You already have ${NEG.MAX_ACTIVE} live negotiations. Finish or withdraw one first.` };
  if (club.playerIds.length >= CONFIG.MAX_SQUAD) return { ok: true, needsSwap: true };
  return { ok: true };
}

export function describeDeal(s, deal) {
  const parts = [formatMoney(deal.fee)];
  if (deal.addOn) parts.push(`${formatMoney(deal.addOn.amount)} after ${deal.addOn.apps} apps`);
  if (deal.sellOnPct) parts.push(`${deal.sellOnPct}% sell-on`);
  if (deal.swapId && s.players[deal.swapId]) parts.push(`${s.players[deal.swapId].name} in exchange`);
  return parts.join(' + ');
}
const cleanDeal = (p, { fee, addOn, sellOnPct, swapId }) => ({
  fee: Math.max(0, Math.round(fee || 0)),
  addOn: addOn && addOn.amount > 0 ? { amount: Math.round(addOn.amount), apps: addOn.apps } : null,
  sellOnPct: p.clubId ? sellOnPct || 0 : 0,
  swapId: swapId || null,
});

/* ---------- completing a signing (shared by agreed talks and free agents) ---------- */
export function completeUserSigning(d, playerId, deal, terms = null) {
  const target = d.players[playerId];
  const sellerId = target.clubId;
  const sellerName = sellerId ? d.clubs[sellerId].name : 'His agent';
  const swap = deal.swapId ? d.players[deal.swapId] : null;
  const desc = describeDeal(d, deal);
  transferPlayer(d, playerId, d.userClubId, deal.fee);
  target.contractYears = 3;
  if (terms) {
    // 2.16: the personal terms agreed with his agent.
    target.wage = round50(terms.wage);
    target.contractYears = terms.years;
    target.squadRole = terms.role;
    target.contract = { ...defaultContract(), lastOfferSeason: d.calendar.season, lastOfferDay: d.calendar.day, signedSeason: d.calendar.season };
    const club = getUserClub(d);
    club.budget -= (terms.bonus || 0) + (terms.agentFee || 0);
    book(d, 'transfersOut', -((terms.bonus || 0) + (terms.agentFee || 0)));
  }
  d.scouting.knownPlayers[playerId] = true;
  if (deal.addOn && sellerId) target.addOns = [{ clubId: sellerId, apps: deal.addOn.apps, amount: deal.addOn.amount }];
  if (deal.sellOnPct && sellerId) target.sellOn = { clubId: sellerId, pct: deal.sellOnPct };
  if (swap && sellerId) {
    transferPlayer(d, swap.id, sellerId, 0, { swap: true });
    d.players[swap.id].contract = defaultContract();
    d.players[swap.id].squadRole = 'Auto';
  }
  logNews(d, { type: 'signing', clubId: d.userClubId, text: `${getUserClub(d).name} sign ${target.name} from ${sellerName} (${desc}).`, ovr: target.ovr, fee: deal.fee });
  const termsText = terms ? `${target.name} (${target.dpos || target.position}, ${target.ovr} OVR) signs a ${terms.years}-year deal worth ${formatWage(target.wage)}/week as a ${terms.role}.${terms.bonus ? ` Signing bonus ${formatMoney(terms.bonus)}.` : ''}${terms.agentFee ? ` Agent fee ${formatMoney(terms.agentFee)}.` : ''}` : `${target.name} (${target.dpos || target.position}, ${target.ovr} OVR) joins on a 3-year deal worth ${formatMoney(target.wage)}/week.`;
  pushInbox(d, { category: 'transfer', title: `Signed: ${target.name}`, body: `${sellerId ? `${sellerName} accepted our offer: ${desc}. ` : 'Free transfer. '}${termsText}${swap ? `\n\n${swap.name} moves the other way.` : ''}`, ref: { playerId } });
  return desc;
}

/* ---------- talks ---------- */
function syncMessages(d, neg, status) {
  d.inbox.forEach((m) => { if (m.action && m.action.kind === 'negotiation' && m.action.negId === neg.id && m.action.status === 'pending') m.action.status = status; });
}
function closeDeal(d, neg, status, text, { block = false } = {}) {
  neg.status = status;
  neg.closedDay = d.calendar.day;
  if (text) neg.history.push({ day: d.calendar.day, who: status === 'withdrawn' ? 'us' : 'them', text });
  if (block) slice(d).blocks[neg.playerId] = { season: d.calendar.season, day: d.calendar.day + NEG.BLOCK_DAYS };
  syncMessages(d, neg, status === 'completed' ? 'accepted' : status === 'withdrawn' ? 'withdrawn' : 'expired');
}

/** Sends (or improves) a bid. Returns the negotiation, or null if not allowed. */
export function sendBid(d, playerId, rawDeal) {
  const p = d.players[playerId];
  const check = canBid(d, p);
  if (!check.ok || !p.clubId) return null;
  const deal = cleanDeal(p, rawDeal);
  const club = getUserClub(d);
  if (club.budget < deal.fee) return null;
  if (check.needsSwap && !deal.swapId) return null;
  if (deal.swapId) {
    const sw = d.players[deal.swapId];
    if (!sw || sw.clubId !== d.userClubId || sw.loan) return null;
  }
  const seller = d.clubs[p.clubId];
  let neg = negotiationFor(d, playerId);
  if (!neg) {
    neg = {
      id: uid('neg'), playerId, sellerId: seller.id, status: 'awaiting', round: 0,
      patience: 100, mood: 0.93 + Math.random() * 0.17, demand: null, counter: null,
      season: d.calendar.season, startDay: d.calendar.day, history: [], windowEnd: windowEndFor(d.calendar.day),
    };
    slice(d).deals.unshift(neg);
    if (d.negotiations.deals.length > 40) d.negotiations.deals.length = 40;
  }
  neg.round += 1;
  neg.offer = deal;
  neg.status = 'awaiting';
  neg.replyDay = byDeadline(neg, d.calendar.day + 1 + (deal.fee >= M(10000000) ? 1 : 0) + (Math.random() < 0.4 ? 1 : 0));
  neg.history.push({ day: d.calendar.day, who: 'us', text: `${neg.round === 1 ? 'Opening bid' : 'Improved bid'}: ${describeDeal(d, deal)}.` });
  syncMessages(d, neg, 'superseded');
  // 2.17: on deadline day the club answers straight away.
  if (neg.replyDay <= d.calendar.day) clubReply(d, neg);
  return neg;
}

/** The club's reply, on neg.replyDay. */
function clubReply(d, neg) {
  const p = d.players[neg.playerId];
  const seller = d.clubs[neg.sellerId];
  const sellerName = seller ? seller.name : 'The club';
  if (!p || p.clubId !== neg.sellerId) { closeDeal(d, neg, 'collapsed', `${p ? p.name : 'The player'} is no longer at ${sellerName}.`); return; }
  const ev = evaluateDeal(d, p, neg.offer);
  const msg = (title, body, pending) => pushInbox(d, { category: 'transfer', title, body, ref: { playerId: p.id }, action: pending ? { kind: 'negotiation', negId: neg.id, playerId: p.id, status: 'pending', expiresDay: d.calendar.day + NEG.RESPOND_DAYS } : null });

  if (ev.thinSquad) {
    closeDeal(d, neg, 'collapsed', `${sellerName} can't afford to lose another player from a thin squad.`);
    msg(`Talks over: ${p.name}`, `${sellerName} have ended talks for ${p.name}: they can't afford to lose another player from a thin squad.`);
    return;
  }
  if (ev.unwilling) {
    closeDeal(d, neg, 'collapsed', ev.unwilling);
    msg(`${p.name} won't join`, `${sellerName} were willing to talk, but ${ev.unwilling} Bigger clubs, or waiting until he's out of the side or transfer-listed, may change his mind.`);
    return;
  }
  const valuation = ev.ask * (1 + ev.premium) * neg.mood; // what they really want for him (fee-equivalent)
  const floor = valuation * NEG.FLOOR;
  if (neg.demand == null) neg.demand = round5k(valuation);
  const value = ev.value;

  // Agreement: the package meets what they're asking now.
  if (value >= neg.demand - 1) {
    if (getUserClub(d).budget < neg.offer.fee) { closeDeal(d, neg, 'collapsed', 'We no longer have the budget for the agreed fee.'); msg(`Deal collapsed: ${p.name}`, `${sellerName} accepted our offer, but we no longer have ${formatMoney(neg.offer.fee)} to pay it.`); return; }
    if (getUserClub(d).playerIds.length >= CONFIG.MAX_SQUAD && !neg.offer.swapId) { closeDeal(d, neg, 'collapsed', 'Our squad is full.'); msg(`Deal collapsed: ${p.name}`, `${sellerName} accepted our offer, but our squad is full (${CONFIG.MAX_SQUAD}). Sell or release a player first.`); return; }
    neg.history.push({ day: d.calendar.day, who: 'them', text: `${sellerName} accept: ${describeDeal(d, neg.offer)}.` });
    startTerms(d, neg);
    return;
  }

  const r = value / Math.max(1, neg.demand);
  // Patience: every round wears it down, low bids much more.
  const cost = r >= 0.9 ? 8 : r >= 0.75 ? 16 : r >= 0.55 ? 28 : 42;
  neg.patience = clamp(neg.patience - cost - (neg.round - 1) * 3, 0, 100);
  const insult = r < 0.5;
  if (insult) changeGrudge(d, seller.id, 5);

  if (neg.patience <= 0) {
    closeDeal(d, neg, 'collapsed', `${sellerName} have run out of patience and walked away.`, { block: true });
    msg(`Talks broken off: ${p.name}`, `${sellerName} have run out of patience with our bids for ${p.name} and ended talks.${insult ? ' They found our last offer insulting.' : ''} They won't discuss him again for ${NEG.BLOCK_DAYS} days.`);
    return;
  }

  // Their demand comes down a little toward a serious bid, never below their floor.
  if (neg.round > 1 && r >= 0.6) neg.demand = round5k(Math.max(floor, neg.demand - (neg.demand - value) * NEG.CONCEDE));
  const final = neg.patience < 35;
  if (r < 0.6) {
    neg.counter = null;
    neg.status = 'open';
    neg.respondBy = d.calendar.day + NEG.RESPOND_DAYS;
    neg.history.push({ day: d.calendar.day, who: 'them', text: insult ? 'Rejected as insulting.' : 'Rejected: well short of their valuation.' });
    msg(`Bid rejected: ${p.name}`, `${sellerName} rejected our offer (${describeDeal(d, neg.offer)}) for ${p.name}${insult ? ' and found it insulting. Their manager is not impressed' : ': it is well short of what they think he is worth'}.\n\nTalks are still open, but their patience is wearing thin (${neg.patience}%).`, true);
    return;
  }
  // Counter-offer: keep our structure, ask for a higher fee. Young players: they may want a sell-on instead.
  const ours = neg.offer;
  const extras = ev.addOnValue + ev.sellOnValue + ev.swapValue;
  const counter = { addOn: ours.addOn, sellOnPct: ours.sellOnPct, swapId: ours.swapId, final };
  if (!ours.sellOnPct && p.age <= 23 && neg.round === 1) {
    counter.sellOnPct = 15;
    const sellOnValue = evaluateDeal(d, p, { ...ours, sellOnPct: 15 }).sellOnValue;
    counter.fee = round5k(Math.max(ours.fee, neg.demand - extras - sellOnValue));
  } else {
    counter.fee = round5k(Math.max(ours.fee + M(5000), neg.demand - extras));
  }
  neg.counter = counter;
  neg.status = 'open';
  neg.respondBy = d.calendar.day + NEG.RESPOND_DAYS;
  const cDesc = describeDeal(d, counter);
  neg.history.push({ day: d.calendar.day, who: 'them', text: `${final ? 'Final offer' : 'Counter-offer'}: ${cDesc}.` });
  msg(`${final ? 'Final offer' : 'Counter-offer'}: ${p.name}`, `${sellerName} rejected our offer (${describeDeal(d, ours)}) but will sell ${p.name} for ${cDesc}.${final ? '\n\nThis is their final offer: a lower bid will end talks.' : `\n\nYou can accept, improve your bid or walk away. Their patience: ${neg.patience}%.`}`, true);
}

/** Accept the club's counter-offer: they're bound by it, so the deal completes now if we can pay. */
export function acceptCounter(d, negId) {
  const neg = slice(d).deals.find((n) => n.id === negId);
  if (!neg || neg.status !== 'open' || !neg.counter) return false;
  const p = d.players[neg.playerId];
  const club = getUserClub(d);
  const deal = { fee: neg.counter.fee, addOn: neg.counter.addOn, sellOnPct: neg.counter.sellOnPct, swapId: neg.counter.swapId };
  if (!p || p.clubId !== neg.sellerId || club.budget < deal.fee) return false;
  if (club.playerIds.length >= CONFIG.MAX_SQUAD && !deal.swapId) return false;
  if (deal.swapId && (!d.players[deal.swapId] || d.players[deal.swapId].clubId !== d.userClubId)) return false;
  neg.offer = deal;
  neg.history.push({ day: d.calendar.day, who: 'us', text: `We accept their terms: ${describeDeal(d, deal)}.` });
  syncMessages(d, neg, 'accepted');
  startTerms(d, neg);
  return true;
}

export function withdrawTalks(d, negId) {
  const neg = slice(d).deals.find((n) => n.id === negId);
  if (!neg || !isOpenDeal(neg)) return false;
  closeDeal(d, neg, 'withdrawn', 'We withdrew from talks.');
  return true;
}

const SHUT_TEXT = 'The transfer window shut before the deal was done.';
/**
 * 2.46.1: before the fix, completed deals were re-closed as "collapsed" every day after a window shut, with a
 * "Window shut" message each time. A deal like that whose player is with us was completed: restore it and clear the
 * repeated notes and messages. Cheap and idempotent, so it simply runs every day.
 */
function repairShutDeals(d) {
  d.negotiations.deals.forEach((neg) => {
    if (neg.status !== 'collapsed' || !neg.history.length || neg.history[neg.history.length - 1].text !== SHUT_TEXT) return;
    const p = d.players[neg.playerId];
    if (!p || p.clubId !== d.userClubId) return;
    neg.status = 'completed';
    neg.history = neg.history.filter((h) => h.text !== SHUT_TEXT);
    d.inbox = d.inbox.filter((m) => !(m.title === `Window shut: ${p.name}`));
  });
}

/** Daily: replies that are due, counter-offers left too long, and a fresh season. */
export function processNegotiations(d) {
  if (!d.negotiations || !d.negotiations.deals.length) return;
  const day = d.calendar.day;
  repairShutDeals(d);
  d.negotiations.deals.forEach((neg) => {
    if (!isOpenDeal(neg)) return; // 2.46.1: finished deals are finished (the window check used to re-close them daily)
    if (neg.season !== d.calendar.season && isOpenDeal(neg) && neg.status !== 'agreed') { closeDeal(d, neg, 'collapsed', 'Talks lapsed at the end of the season.'); return; }
    if (!d.players[neg.playerId] && isOpenDeal(neg)) { closeDeal(d, neg, 'collapsed', 'The player is no longer available.'); return; }
    // 2.17: pre-agreed deals complete as soon as a window is open.
    if (neg.status === 'agreed') { if (isTransferWindow(day)) finishDeal(d, neg); return; }
    // Talks that reach a window keep to its deadline; when it shuts, unfinished deals collapse.
    if (neg.sellerId && neg.windowEnd == null && isTransferWindow(day)) neg.windowEnd = windowEndFor(day);
    if (neg.sellerId && neg.windowEnd != null && day > neg.windowEnd) {
      const p = d.players[neg.playerId];
      closeDeal(d, neg, 'collapsed', 'The transfer window shut before the deal was done.');
      pushInbox(d, { category: 'transfer', title: `Window shut: ${p.name}`, body: `The transfer window closed before the deal for ${p.name} was completed, so it has collapsed. You can start talks again (any deal agreed now will go through when the next window opens).`, ref: { playerId: p.id } });
      return;
    }
    if (neg.status === 'medical' && day >= neg.medicalDay) { runMedical(d, neg); return; }
    if (neg.status === 'medicalFail' && day > neg.respondBy) {
      const p = d.players[neg.playerId];
      closeDeal(d, neg, 'collapsed', 'No decision after the failed medical.');
      pushInbox(d, { category: 'transfer', title: `Deal off: ${p.name}`, body: `We didn't decide in time after ${p.name}'s failed medical, so the deal is off.`, ref: { playerId: p.id } });
      return;
    }
    if (neg.status === 'awaiting' && day >= neg.replyDay) clubReply(d, neg);
    else if (neg.status === 'terms' && (day > neg.respondBy || (d.players[neg.playerId] && d.players[neg.playerId].clubId !== (neg.sellerId || null)))) {
      const p = d.players[neg.playerId];
      const moved = p && p.clubId !== (neg.sellerId || null);
      closeDeal(d, neg, 'collapsed', moved ? `${p.name} has signed elsewhere.` : 'No agreement on personal terms in time.');
      pushInbox(d, { category: 'transfer', title: `Deal off: ${p ? p.name : 'player'}`, body: moved ? `${p.name} has signed elsewhere before we agreed personal terms.` : `We didn't agree personal terms with ${p ? p.name : 'the player'}'s agent within ${NEG.TERMS_DAYS} days, so the deal is off.`, ref: p ? { playerId: p.id } : null });
    } else if (neg.status === 'open' && day > neg.respondBy) {
      const p = d.players[neg.playerId];
      closeDeal(d, neg, 'collapsed', 'We took too long to respond.');
      pushInbox(d, { category: 'transfer', title: `Talks lapsed: ${p ? p.name : 'player'}`, body: `${d.clubs[neg.sellerId] ? d.clubs[neg.sellerId].name : 'The club'} have lost interest after waiting ${NEG.RESPOND_DAYS} days for our response.`, ref: p ? { playerId: p.id } : null });
    }
  });
  // Forget old blocks.
  Object.keys(d.negotiations.blocks).forEach((id) => { const b = d.negotiations.blocks[id]; if (progress(b.season, b.day) <= progress(d.calendar.season, day)) delete d.negotiations.blocks[id]; });
}

/* ---------- personal terms (2.16, step 2) ---------- */
// Once the fee is agreed (or straight away for a free agent) the player's agent names his demands: weekly wage,
// contract length, squad role, signing bonus and his own fee. You propose terms and he answers on the spot.
// Promising a bigger role makes the player cheaper; a role two steps below what he expects is refused outright.
// Short-changing the agent's own fee annoys him whatever the wage. Each round costs the agent patience; when it
// runs out he walks away and the whole deal collapses. Replies are worked out from the numbers (no dice), using
// a hidden greed factor fixed when talks open.
const ROLE_ORDER = ['Key Player', 'First Team', 'Rotation', 'Backup', 'Youth'];
const roleRank = (r) => (r === 'Youth' ? 3 : ROLE_ORDER.indexOf(r)); // a youth deal counts like a backup role
export { SQUAD_ROLES };

/** The role the player expects at our club, from where he'd rank in our squad. */
export function expectedRole(s, p) {
  const ours = getSquad(s, s.userClubId).filter((x) => x.id !== p.id);
  const better = ours.filter((x) => x.ovr > p.ovr).length;
  if (better < 3) return 'Key Player';
  if (better < 11) return 'First Team';
  if (p.age <= 20) return 'Youth';
  return better < 17 ? 'Rotation' : 'Backup';
}

function termsBase(s, p, neg) {
  const from = p.clubId ? s.clubs[p.clubId] : null;
  const to = getUserClub(s);
  // Moving to a bigger club he'll take a little less; dropping down he wants paying for it.
  const repGap = from ? (from.reputation - to.reputation) / 10 : 0;
  const moveF = 1.08 + clamp(repGap * 0.05, -0.08, 0.15) + (from ? 0 : 0.04);
  return { moveF, greed: neg.terms ? neg.terms.greed : 1 };
}

/** The wage he wants for a given length and role (fair wage, raise to move, role, personality, greed). */
export function termsWage(s, p, neg, years, role) {
  const { moveF, greed } = termsBase(s, p, neg);
  const expect = neg.terms ? neg.terms.expectedRole : expectedRole(s, p);
  const gap = roleRank(role) - roleRank(expect); // >0: a smaller role than he expects
  const gapF = gap <= -1 ? 0.95 : gap === 1 ? 1.1 : 1;
  const base = contractDemand(p, years, role); // fair wage, length, role and personality (as for our own players)
  return round50(base * moveF * greed * gapF);
}

function openingDemands(s, p, neg) {
  const years = preferredYears(p);
  const role = neg.terms.expectedRole;
  const wage = termsWage(s, p, neg, years, role);
  const free = !neg.sellerId;
  const fee = neg.offer ? neg.offer.fee : 0;
  return {
    wage, years, role,
    bonus: round1k(wage * (free ? 26 : 8) * neg.terms.greed),
    agentFee: round1k(Math.max(wage * (free ? 12 : 4), fee * 0.05)),
  };
}

export function startTerms(d, neg) {
  const p = d.players[neg.playerId];
  neg.status = 'terms';
  neg.respondBy = byDeadline(neg, d.calendar.day + NEG.TERMS_DAYS);
  neg.terms = { greed: 0.95 + Math.random() * 0.15, expectedRole: expectedRole(d, p), patience: 100, round: 0, last: null };
  neg.terms.demand = openingDemands(d, p, neg);
  const t = neg.terms.demand;
  neg.history.push({ day: d.calendar.day, who: 'agent', text: `Agent's demands: ${formatWage(t.wage)}/wk, ${t.years} yrs, ${t.role}, ${formatMoney(t.bonus)} bonus, ${formatMoney(t.agentFee)} agent fee.` });
  const seller = neg.sellerId ? d.clubs[neg.sellerId] : null;
  pushInbox(d, {
    category: 'transfer',
    title: seller ? `Fee agreed: ${p.name}` : `Contract talks: ${p.name}`,
    body: `${seller ? `${seller.name} have accepted ${describeDeal(d, neg.offer)} for ${p.name}. ` : ''}Now agree personal terms with his agent by ${gameDate(d.calendar.season, neg.respondBy)}.\n\nOpening demands: ${formatWage(t.wage)}/week over ${t.years} years as a ${t.role}, a ${formatMoney(t.bonus)} signing bonus and a ${formatMoney(t.agentFee)} agent fee.`,
    ref: { playerId: p.id },
    action: { kind: 'negotiation', negId: neg.id, playerId: p.id, status: 'pending', stage: 'terms', expiresDay: neg.respondBy },
  });
}

/** Opens contract talks with a free agent (no club involved). */
export function startFreeAgentTalks(d, playerId) {
  const p = d.players[playerId];
  const check = canBid(d, p);
  if (!p || p.clubId || !check.ok) return null;
  const neg = { id: uid('neg'), playerId, sellerId: null, status: 'terms', round: 0, patience: 100, mood: 1, demand: null, counter: null, offer: { fee: 0, addOn: null, sellOnPct: 0, swapId: null }, season: d.calendar.season, startDay: d.calendar.day, history: [], windowEnd: null };
  slice(d).deals.unshift(neg);
  if (d.negotiations.deals.length > 40) d.negotiations.deals.length = 40;
  startTerms(d, neg);
  return neg;
}

/** How the agent sees an offer: { verdict: 'accept'|'counter'|'reject'|'role'|'agent', ratio, required }. Pure. */
export function evaluateTerms(s, neg, offer) {
  const p = s.players[neg.playerId];
  const t = neg.terms;
  const dem = t.demand;
  const years = clamp(Math.round(offer.years || dem.years), 1, 5);
  const gap = roleRank(offer.role) - roleRank(t.expectedRole);
  if (gap >= 2) return { verdict: 'role', ratio: 0, required: dem.wage };
  // The wage he'd need on these years and this role, relative to his current demand.
  const required = Math.max(round50(dem.wage * termsWage(s, p, neg, years, offer.role) / Math.max(1, termsWage(s, p, neg, dem.years, dem.role))), 0);
  if ((offer.agentFee || 0) < dem.agentFee * 0.6) return { verdict: 'agent', ratio: 0, required };
  // Annual value of the package against what he wants: wage + bonus and agent fee spread over the contract.
  const want = required * 52 + (dem.bonus + dem.agentFee) / Math.max(1, dem.years);
  const got = (offer.wage || 0) * 52 + ((offer.bonus || 0) + (offer.agentFee || 0)) / Math.max(1, years);
  const ratio = got / Math.max(1, want);
  const verdict = ratio >= 0.999 ? 'accept' : ratio >= 0.85 ? 'counter' : 'reject';
  return { verdict, ratio, required };
}

export function termsOutlook(ev) {
  if (ev.verdict === 'role') return { label: 'He won\'t accept such a small role', tone: 'text-rose-300' };
  if (ev.verdict === 'agent') return { label: 'The agent wants a proper fee', tone: 'text-rose-300' };
  if (ev.verdict === 'accept') return { label: 'He should sign', tone: 'text-emerald-300' };
  if (ev.ratio >= 0.95) return { label: 'Very close', tone: 'text-lime-300' };
  if (ev.verdict === 'counter') return { label: 'Expect a revised demand', tone: 'text-amber-300' };
  return { label: 'Likely rejected', tone: 'text-orange-300' };
}

/** Propose terms. The agent answers now; on agreement the transfer completes. Returns the reply text. */
export function proposeTerms(d, negId, raw) {
  const neg = slice(d).deals.find((n) => n.id === negId);
  if (!neg || neg.status !== 'terms') return null;
  const p = d.players[neg.playerId];
  if (!p || p.clubId !== (neg.sellerId || null)) return null;
  const club = getUserClub(d);
  const offer = {
    wage: round50(Math.max(0, raw.wage || 0)),
    years: clamp(Math.round(raw.years || 3), 1, 5),
    role: SQUAD_ROLES.includes(raw.role) ? raw.role : neg.terms.expectedRole,
    bonus: round1k(Math.max(0, raw.bonus || 0)),
    agentFee: round1k(Math.max(0, raw.agentFee || 0)),
  };
  const upfront = (neg.offer ? neg.offer.fee : 0) + offer.bonus + offer.agentFee;
  if (upfront > club.budget) return null;
  const t = neg.terms;
  const wc = wageCheck(d, offer.wage); // 2.20: the board's wage budget, checked before the agent sees it
  if (!wc.ok) { t.last = { id: uid('terms'), text: wc.reason, outcome: 'blocked' }; return wc.reason; }
  t.round += 1;
  const ev = evaluateTerms(d, neg, offer);
  const desc = `${formatWage(offer.wage)}/wk, ${offer.years} yrs, ${offer.role}, ${formatMoney(offer.bonus)} bonus, ${formatMoney(offer.agentFee)} agent fee`;
  neg.history.push({ day: d.calendar.day, who: 'us', text: `Terms offered: ${desc}.` });
  const say = (text, outcome) => { t.last = { id: uid('terms'), text, outcome }; neg.history.push({ day: d.calendar.day, who: 'agent', text }); return text; };

  if (ev.verdict === 'accept') {
    if (club.playerIds.length >= CONFIG.MAX_SQUAD && !(neg.offer && neg.offer.swapId)) return say('He would sign, but our squad is full. Make room first.', 'blocked');
    say(`Agreed: ${desc}. He'll have his medical ${neg.windowEnd === d.calendar.day ? 'today' : 'tomorrow'}.`, 'accepted');
    neg.agreedTerms = offer;
    neg.status = 'medical';
    neg.medicalDay = byDeadline(neg, d.calendar.day + 1);
    // On deadline day the medical is fast-tracked and done straight away.
    if (neg.medicalDay <= d.calendar.day) runMedical(d, neg);
    return t.last.text;
  }
  const cost = ev.verdict === 'counter' ? (ev.ratio >= 0.95 ? 8 : 12) : ev.verdict === 'reject' ? 25 : 18;
  t.patience = clamp(t.patience - cost - (t.round - 1) * 2, 0, 100);
  if (t.patience <= 0) {
    closeDeal(d, neg, 'collapsed', `${p.name}'s agent has walked away. The deal is off.`);
    pushInbox(d, { category: 'transfer', title: `Deal off: ${p.name}`, body: `${p.name}'s agent has run out of patience with our offers and ended talks. The deal is off.`, ref: { playerId: p.id } });
    t.last = { id: uid('terms'), text: `${p.name}'s agent has walked away. The deal is off.`, outcome: 'collapsed' };
    return t.last.text;
  }
  if (ev.verdict === 'role') return say(`${p.name} expects to be a ${t.expectedRole}. He won't come here as a ${offer.role}.`, 'rejected');
  if (ev.verdict === 'agent') return say(`The agent says his fee of around ${formatMoney(t.demand.agentFee)} isn't up for discussion.`, 'rejected');
  // Revised demand: a step toward our offer on wage and bonus (only on a serious offer).
  if (ev.verdict === 'counter') {
    // He moves part of the way toward a serious offer, on the length and role we offered.
    const dem = t.demand;
    dem.wage = round50(Math.max(ev.required * 0.9, ev.required - Math.max(0, ev.required - offer.wage) * 0.3));
    dem.bonus = round1k(Math.max(dem.bonus * 0.8, dem.bonus - Math.max(0, dem.bonus - offer.bonus) * 0.3));
    dem.years = offer.years;
    dem.role = offer.role;
    const final = t.patience < 35;
    return say(`${final ? 'Final demand' : 'Revised demand'}: ${formatWage(dem.wage)}/wk over ${dem.years} yrs as a ${dem.role}, ${formatMoney(dem.bonus)} bonus, ${formatMoney(dem.agentFee)} agent fee.`, final ? 'final' : 'countered');
  }
  return say(`Not close. They're looking for something nearer ${formatWage(ev.required)}/wk with a ${formatMoney(t.demand.bonus)} bonus.`, 'rejected');
}

/* ---------- medicals and the window (2.17, step 3) ---------- */
// After personal terms, the player has a medical (next day; straight away on deadline day). Age over 29, an
// injury and poor physical condition raise the risk. Results: clear, minor concerns (passes, with a note), or
// failed: a serious current injury (over four weeks) or a chronic problem. After a failed medical you can sign him
// anyway, ask the club for NEG.FEE_CUT off (they agree only with patience left), or pull out.
// Deals done outside a window are pre-agreed and complete when the next window opens. Free agents sign any time.
const ISSUES = ['a recurring knee problem', 'a persistent hamstring issue', 'an old ankle injury', 'a back complaint', 'a groin problem'];
function physicalScore(p) {
  const at = p.at || {};
  const vals = [at.stamina, at.strength].filter((v) => typeof v === 'number');
  if (!vals.length) return 0.5;
  const avg = vals.reduce((a, b) => a + b, 0) / vals.length;
  return avg > 20 ? avg / 100 : avg / 20; // attributes on a 1-20 or 1-100 scale
}
export function medicalRisk(p) {
  return clamp(0.04 + Math.max(0, p.age - 29) * 0.025 + (physicalScore(p) < 0.45 ? 0.06 : 0), 0, 0.45);
}

function runMedical(d, neg) {
  const p = d.players[neg.playerId];
  if (!p) { closeDeal(d, neg, 'collapsed', 'The player is no longer available.'); return; }
  const r = Math.random();
  const risk = medicalRisk(p);
  let result;
  if (p.injuryDays > 28) result = { grade: 'failed', kind: 'injury', text: `He is injured and will be out for about ${Math.round(p.injuryDays / 7)} more weeks.` };
  else if (r < risk) result = { grade: 'failed', kind: 'chronic', text: `The doctors found ${ISSUES[Math.floor(r * 1000) % ISSUES.length]} that is likely to flare up.` };
  else if (p.injuryDays > 0) result = { grade: 'concerns', kind: 'injury', text: `He's carrying a knock and will miss about ${p.injuryDays} ${pl(p.injuryDays, 'days')}, but nothing long-term.` };
  else if (r < risk * 2.2) result = { grade: 'concerns', kind: 'minor', text: `Minor concerns about his ${p.age >= 30 ? 'fitness at his age' : 'conditioning'}, but nothing to stop the deal.` };
  else result = { grade: 'clear', kind: null, text: 'He passed with no concerns.' };
  neg.medical = result;
  neg.history.push({ day: d.calendar.day, who: 'medical', text: `Medical: ${result.grade === 'failed' ? 'failed' : result.grade === 'concerns' ? 'passed with concerns' : 'passed'}. ${result.text}` });
  if (result.grade !== 'failed') { finishDeal(d, neg); return; }
  neg.status = 'medicalFail';
  neg.respondBy = byDeadline(neg, d.calendar.day + NEG.DECIDE_DAYS);
  neg.cutAsked = false;
  const seller = neg.sellerId ? d.clubs[neg.sellerId] : null;
  pushInbox(d, {
    category: 'transfer',
    title: `Failed medical: ${p.name}`,
    body: `${p.name} has failed his medical. ${result.text}\n\nYou can still sign him${seller ? `, ask ${seller.name} to cut the fee by ${Math.round(NEG.FEE_CUT * 100)}%,` : ''} or pull out. Decide by ${gameDate(d.calendar.season, neg.respondBy)}.`,
    ref: { playerId: p.id },
    action: { kind: 'negotiation', negId: neg.id, playerId: p.id, status: 'pending', stage: 'medical', expiresDay: neg.respondBy },
  });
}

/** Completes the move now if a window is open (or he's a free agent); otherwise it waits for the next window. */
function finishDeal(d, neg) {
  const p = d.players[neg.playerId];
  const club = getUserClub(d);
  const t = neg.agreedTerms;
  if (!p || p.clubId !== (neg.sellerId || null)) { closeDeal(d, neg, 'collapsed', `${p ? p.name : 'The player'} is no longer available.`); return; }
  if (neg.sellerId && !isTransferWindow(d.calendar.day)) {
    if (neg.status !== 'agreed') {
      neg.status = 'agreed';
      const opens = nextWindowStart(d.calendar.day);
      neg.completeNote = opens ? gameDate(d.calendar.season, opens) : 'the start of next season';
      neg.history.push({ day: d.calendar.day, who: 'us', text: `Deal agreed. He joins when the window opens (${neg.completeNote}).` });
      syncMessages(d, neg, 'accepted');
      pushInbox(d, { category: 'transfer', title: `Pre-agreed: ${p.name}`, body: `Everything is agreed with ${d.clubs[neg.sellerId].name} and ${p.name}. The transfer window is shut, so he'll join us when it opens (${neg.completeNote}).`, ref: { playerId: p.id } });
    }
    return;
  }
  const cost = neg.offer.fee + (t ? (t.bonus || 0) + (t.agentFee || 0) : 0);
  if (club.budget < cost) {
    closeDeal(d, neg, 'collapsed', 'We could not pay the agreed fee.');
    pushInbox(d, { category: 'transfer', title: `Deal collapsed: ${p.name}`, body: `We no longer have the ${formatMoney(cost)} needed to complete the deal for ${p.name}.`, ref: { playerId: p.id } });
    return;
  }
  if (club.playerIds.length >= CONFIG.MAX_SQUAD && !neg.offer.swapId) {
    closeDeal(d, neg, 'collapsed', 'Our squad is full.');
    pushInbox(d, { category: 'transfer', title: `Deal collapsed: ${p.name}`, body: `Our squad is full (${CONFIG.MAX_SQUAD}), so the deal for ${p.name} couldn't be completed.`, ref: { playerId: p.id } });
    return;
  }
  completeUserSigning(d, p.id, neg.offer, t);
  // Signed despite a chronic problem: it flares up on arrival.
  if (neg.medical && neg.medical.grade === 'failed' && neg.medical.kind === 'chronic') d.players[p.id].injuryDays = Math.max(d.players[p.id].injuryDays || 0, 14 + Math.floor(Math.random() * 22));
  neg.fee = neg.offer.fee;
  closeDeal(d, neg, 'completed', null);
}

/** After a failed medical: 'sign' (go ahead), 'cut' (ask for a lower fee), or 'pull' (walk away). */
export function medicalDecision(d, negId, choice) {
  const neg = slice(d).deals.find((n) => n.id === negId);
  if (!neg || neg.status !== 'medicalFail') return null;
  const p = d.players[neg.playerId];
  const seller = neg.sellerId ? d.clubs[neg.sellerId] : null;
  if (choice === 'pull') {
    closeDeal(d, neg, 'withdrawn', 'We pulled out after the failed medical.');
    return 'pulled';
  }
  if (choice === 'cut') {
    if (!seller || neg.cutAsked) return null;
    neg.cutAsked = true;
    if (neg.patience >= 30) {
      const newFee = round5k(neg.offer.fee * (1 - NEG.FEE_CUT));
      neg.history.push({ day: d.calendar.day, who: 'them', text: `${seller.name} agree to lower the fee to ${formatMoney(newFee)} after the medical.` });
      neg.offer = { ...neg.offer, fee: newFee };
      neg.cutAgreed = true;
    } else {
      neg.history.push({ day: d.calendar.day, who: 'them', text: `${seller.name} refuse to reopen the fee: it's ${formatMoney(neg.offer.fee)} or nothing.` });
    }
    return neg.cutAgreed ? 'cut' : 'refused';
  }
  neg.history.push({ day: d.calendar.day, who: 'us', text: `We go ahead despite the medical${neg.cutAgreed ? `, at the reduced fee of ${formatMoney(neg.offer.fee)}` : ''}.` });
  syncMessages(d, neg, 'accepted');
  finishDeal(d, neg);
  return 'signed';
}

export const STATUS_LABEL = { awaiting: 'Awaiting reply', open: 'Your move', terms: 'Personal terms', medical: 'Medical', medicalFail: 'Failed medical', agreed: 'Agreed: next window', completed: 'Signed', collapsed: 'Collapsed', withdrawn: 'Withdrawn' };
export { round1k };
