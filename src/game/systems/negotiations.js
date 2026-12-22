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
import { CONFIG } from '../config.js';
import { defaultContract, squadStrength } from '../factories.js';
import { askingPriceFor, getUserClub } from '../selectors.js';
import { clamp, formatMoney, gameDate, round1k, uid } from '../utils.js';
import { logNews } from './aiSquads.js';
import { changeGrudge } from './fun.js';
import { playerWouldJoin, positionCounts, pushInbox, transferPlayer } from './scouting.js';

export const NEG = {
  MAX_ACTIVE: 5, // live talks at once
  BLOCK_DAYS: 14, // after a club walks away
  RESPOND_DAYS: 5, // how long a counter-offer stays open
  FLOOR: 0.88, // the lowest share of their valuation they'll ever accept
  CONCEDE: 0.3, // each round their demand moves this far toward your bid
};
const OPEN = ['awaiting', 'open'];
const round5k = (x) => Math.max(0, Math.round(x / 5000) * 5000);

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
  if (!p.clubId) return { ok: true }; // free agent: instant, as before
  if (p.loan) return { ok: false, reason: 'He is out on loan.' };
  const neg = negotiationFor(s, p.id);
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
export function completeUserSigning(d, playerId, deal) {
  const target = d.players[playerId];
  const sellerId = target.clubId;
  const sellerName = sellerId ? d.clubs[sellerId].name : 'His agent';
  const swap = deal.swapId ? d.players[deal.swapId] : null;
  const desc = describeDeal(d, deal);
  transferPlayer(d, playerId, d.userClubId, deal.fee);
  target.contractYears = 3;
  d.scouting.knownPlayers[playerId] = true;
  if (deal.addOn && sellerId) target.addOns = [{ clubId: sellerId, apps: deal.addOn.apps, amount: deal.addOn.amount }];
  if (deal.sellOnPct && sellerId) target.sellOn = { clubId: sellerId, pct: deal.sellOnPct };
  if (swap && sellerId) {
    transferPlayer(d, swap.id, sellerId, 0, { swap: true });
    d.players[swap.id].contract = defaultContract();
    d.players[swap.id].squadRole = 'Auto';
  }
  logNews(d, { type: 'signing', clubId: d.userClubId, text: `${getUserClub(d).name} sign ${target.name} from ${sellerName} (${desc}).`, ovr: target.ovr, fee: deal.fee });
  pushInbox(d, { category: 'transfer', title: `Signed: ${target.name}`, body: `${sellerName} accepted our offer: ${desc}. ${target.name} (${target.dpos || target.position}, ${target.ovr} OVR) joins on a 3-year deal worth ${formatMoney(target.wage)}/week.${swap ? `\n\n${swap.name} moves the other way.` : ''}`, ref: { playerId } });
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
      season: d.calendar.season, startDay: d.calendar.day, history: [],
    };
    slice(d).deals.unshift(neg);
    if (d.negotiations.deals.length > 40) d.negotiations.deals.length = 40;
  }
  neg.round += 1;
  neg.offer = deal;
  neg.status = 'awaiting';
  neg.replyDay = d.calendar.day + 1 + (deal.fee >= 10000000 ? 1 : 0) + (Math.random() < 0.4 ? 1 : 0);
  neg.history.push({ day: d.calendar.day, who: 'us', text: `${neg.round === 1 ? 'Opening bid' : 'Improved bid'}: ${describeDeal(d, deal)}.` });
  syncMessages(d, neg, 'superseded');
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
    const desc = completeUserSigning(d, p.id, neg.offer);
    closeDeal(d, neg, 'completed', null);
    neg.fee = neg.offer.fee;
    void desc;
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
    counter.fee = round5k(Math.max(ours.fee + 5000, neg.demand - extras));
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
  completeUserSigning(d, p.id, deal);
  neg.fee = deal.fee;
  closeDeal(d, neg, 'completed', null);
  return true;
}

export function withdrawTalks(d, negId) {
  const neg = slice(d).deals.find((n) => n.id === negId);
  if (!neg || !isOpenDeal(neg)) return false;
  closeDeal(d, neg, 'withdrawn', 'We withdrew from talks.');
  return true;
}

/** Daily: replies that are due, counter-offers left too long, and a fresh season. */
export function processNegotiations(d) {
  if (!d.negotiations || !d.negotiations.deals.length) return;
  const day = d.calendar.day;
  d.negotiations.deals.forEach((neg) => {
    if (neg.season !== d.calendar.season && isOpenDeal(neg)) { closeDeal(d, neg, 'collapsed', 'Talks lapsed at the end of the season.'); return; }
    if (neg.status === 'awaiting' && day >= neg.replyDay) clubReply(d, neg);
    else if (neg.status === 'open' && day > neg.respondBy) {
      const p = d.players[neg.playerId];
      closeDeal(d, neg, 'collapsed', 'We took too long to respond.');
      pushInbox(d, { category: 'transfer', title: `Talks lapsed: ${p ? p.name : 'player'}`, body: `${d.clubs[neg.sellerId] ? d.clubs[neg.sellerId].name : 'The club'} have lost interest after waiting ${NEG.RESPOND_DAYS} days for our response.`, ref: p ? { playerId: p.id } : null });
    }
  });
  // Forget old blocks.
  Object.keys(d.negotiations.blocks).forEach((id) => { const b = d.negotiations.blocks[id]; if (progress(b.season, b.day) <= progress(d.calendar.season, day)) delete d.negotiations.blocks[id]; });
}

export const STATUS_LABEL = { awaiting: 'Awaiting reply', open: 'Your move', completed: 'Signed', collapsed: 'Collapsed', withdrawn: 'Withdrawn' };
export { round1k };
