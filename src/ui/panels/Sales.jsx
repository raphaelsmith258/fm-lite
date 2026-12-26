// FM-Lite · ui/panels/Sales.jsx (2.18)
// Selling: the counter-offer window, the Selling view of the Transfer Centre, and the asking-price box.
import { M } from '../../game/moneyScale.js';
import { useState } from 'react';
import { Check, Clock, Megaphone, Send, Tag, X } from 'lucide-react';
import { sellOnPctFor } from '../../game/reducer.js';
import { getSquad, getUserClub } from '../../game/selectors.js';
import { SALE, bidsFor, buyerCost, describeSale, interestLevel, liveBids } from '../../game/systems/sales.js';
import { windowEndFor } from '../../game/systems/negotiations.js';
import { formatMoney, gameDate, round1k } from '../../game/utils.js';
import { Btn, Modal, Panel, PosBadge, RatingBadge } from '../primitives.jsx';

const box = 'rounded-xl bg-white/[0.03] p-3 ring-1 ring-inset ring-white/[0.06]';
const input = 'w-full rounded-lg bg-black/30 px-2.5 py-1.5 text-sm tabular-nums ring-1 ring-inset ring-white/10 focus:outline-none focus:ring-emerald-400/50';
const STATUS = {
  pending: ['Your move', 'bg-amber-400/10 text-amber-300 ring-amber-400/25'],
  awaiting: ['Awaiting reply', 'bg-sky-400/10 text-sky-300 ring-sky-400/20'],
  agreed: ['Completing', 'bg-emerald-400/10 text-emerald-300 ring-emerald-400/20'],
  accepted: ['Sold', 'bg-emerald-400/10 text-emerald-300 ring-emerald-400/20'],
  declined: ['Declined', 'bg-white/[0.05] text-slate-400 ring-white/10'],
  withdrawn: ['Withdrawn', 'bg-rose-400/10 text-rose-300 ring-rose-400/20'],
  collapsed: ['Collapsed', 'bg-rose-400/10 text-rose-300 ring-rose-400/20'],
  expired: ['Expired', 'bg-white/[0.05] text-slate-400 ring-white/10'],
  blocked: ['Blocked', 'bg-rose-400/10 text-rose-300 ring-rose-400/20'],
};
export const SaleStatus = ({ status, final }) => {
  const [label, tone] = STATUS[status] || [status, STATUS.expired[1]];
  return <span className={`rounded-md px-1.5 py-0.5 text-[11px] font-semibold ring-1 ring-inset ${tone}`}>{final && status === 'pending' ? 'Final offer' : label}</span>;
};

/** How a counter will land, as the director of football sees it (their maximum stays hidden). */
function counterRead(cost, bid) {
  const r = cost / Math.max(1, bid);
  if (r <= 1.08) return ['They may well accept', 'text-emerald-300'];
  if (r <= 1.25) return ['Expect them to meet you partway', 'text-lime-300'];
  if (r <= 1.5) return ['A big ask: costs their patience', 'text-amber-300'];
  return ['Likely to drive them away', 'text-rose-300'];
}

export function SaleCounterModal({ state, messageId, dispatch, ui, onClose }) {
  const msg = state.inbox.find((m) => m.id === messageId);
  const a = msg && msg.action;
  const p = a ? state.players[a.playerId] : null;
  const [fee, setFee] = useState(() => (a ? round1k(Math.max(p && p.askingPrice ? p.askingPrice : 0, a.fee * 1.2)) : 0));
  const [sellOnPct, setSellOnPct] = useState(0);
  const [addOnOn, setAddOnOn] = useState(false);
  const [addOnAmount, setAddOnAmount] = useState(() => (a ? round1k(a.fee * 0.1) : 0));
  const [addOnApps, setAddOnApps] = useState(25);
  if (!a || !p) return null;
  const buyer = state.clubs[a.clubId];
  const others = bidsFor(state, p.id).filter((m) => m.id !== messageId);
  const ask = { fee, sellOnPct, addOn: addOnOn ? { amount: addOnAmount, apps: addOnApps } : null };
  const cost = buyerCost(p, ask);
  const [read, tone] = counterRead(cost, a.fee);
  const pending = a.status === 'pending';
  const own = p.clubId === state.userClubId;
  const send = () => { dispatch({ type: 'SALE_COUNTER', payload: { messageId, ...ask } }); onClose(); ui.notify(`Counter-offer sent to ${buyer.name}. They'll reply ${windowEndFor(state.calendar.day) === state.calendar.day ? 'today' : 'tomorrow'}.`); };
  return (
    <Modal title={`Sale talks: ${p.name}`} onClose={onClose}>
      <div className="space-y-4 text-sm" data-testid="sale-counter">
        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
          <PosBadge pos={p.position} dpos={p.dpos} /><RatingBadge value={p.ovr} /><span>Age {p.age}</span>
          <span>· Value <span className="font-semibold text-slate-100">{formatMoney(p.value)}</span></span>
          {p.askingPrice ? <span>· Asking <span className="font-semibold text-amber-200">{formatMoney(p.askingPrice)}</span></span> : null}
          <span>· Contract {p.contractYears} yr{p.contractYears === 1 ? '' : 's'}</span>
        </div>

        <div className={box}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[11px] font-semibold uppercase tracking-[0.12em] text-slate-400">{buyer ? buyer.name : 'Bidder'}{a.round ? ` · round ${a.round + 1}` : ''}</span>
            <span className="flex items-center gap-2"><SaleStatus status={a.status} final={a.final} />
              {a.patience != null && <span className="text-[11px] text-slate-400">patience <span className="tabular-nums text-slate-200">{a.patience}%</span></span>}
            </span>
          </div>
          <div className="mt-2 text-[15px] font-semibold text-white">Current bid: {describeSale(a)}</div>
          {a.history && a.history.length > 0 && (
            <ol className="mt-2 space-y-1 border-l border-white/10 pl-3">
              {a.history.slice(-6).map((h, i) => <li key={i} className={`text-[12.5px] ${h.who === 'us' ? 'text-slate-300' : 'text-amber-200/90'}`}><span className="mr-1.5 text-[11px] tabular-nums text-slate-500">{gameDate(state.calendar.season, h.day).replace(/ \d{4}$/, '')}</span>{h.text}</li>)}
            </ol>
          )}
          {others.length > 0 && <p className="mt-2 text-[12.5px] text-slate-400">Other bids: {others.map((m) => `${state.clubs[m.action.clubId].short} ${formatMoney(m.action.fee)}`).join(', ')}. Rivals may raise to beat each other.</p>}
        </div>

        {pending && own && (
          <>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block"><span className="mb-1 block text-[11px] font-semibold uppercase tracking-[0.12em] text-slate-400">Your fee</span>
                <input type="number" inputMode="numeric" min={0} step={M(10000)} value={fee} onChange={(e) => setFee(Math.max(0, Number(e.target.value) || 0))} className={input} /></label>
              <label className="block"><span className="mb-1 block text-[11px] font-semibold uppercase tracking-[0.12em] text-slate-400">Sell-on clause</span>
                <select value={sellOnPct} onChange={(e) => setSellOnPct(Number(e.target.value))} className={input}>{[0, 10, 15, 20, 30].map((n) => <option key={n} value={n}>{n ? `${n}% of his next fee` : 'None'}</option>)}</select></label>
            </div>
            <div className={box}>
              <label className="flex items-center gap-2 font-medium"><input type="checkbox" checked={addOnOn} onChange={(e) => setAddOnOn(e.target.checked)} /> Appearance add-on</label>
              <p className="mt-0.5 text-xs text-slate-500">Paid to us once he plays enough games for them.</p>
              {addOnOn && (
                <div className="mt-2 grid grid-cols-2 gap-2">
                  <input type="number" inputMode="numeric" min={0} step={M(10000)} value={addOnAmount} onChange={(e) => setAddOnAmount(Math.max(0, Number(e.target.value) || 0))} className={input} />
                  <select value={addOnApps} onChange={(e) => setAddOnApps(Number(e.target.value))} className={input}>{[10, 25, 50].map((n) => <option key={n} value={n}>after {n} apps</option>)}</select>
                </div>
              )}
            </div>
            <div className={`${box} flex flex-wrap items-baseline justify-between gap-2`}>
              <span className="text-xs text-slate-400">They'd count this as costing <span className="font-semibold tabular-nums text-slate-100">{formatMoney(cost)}</span> against their {formatMoney(a.fee)} bid</span>
              <span className={`font-semibold ${tone}`}>{read}</span>
            </div>
          </>
        )}

        <div className="flex flex-wrap justify-end gap-2">
          {pending && own && <Btn variant="ghost" onClick={() => { dispatch({ type: 'RESPOND_OFFER', payload: { messageId, accept: false } }); onClose(); }}><X className="h-4 w-4" /> Decline</Btn>}
          {pending && own && <Btn onClick={() => { dispatch({ type: 'RESPOND_OFFER', payload: { messageId, accept: true } }); onClose(); ui.notify(`Bid accepted. ${p.name} will talk to ${buyer.name} and have a medical.`, 'success'); }}><Check className="h-4 w-4" /> Accept {formatMoney(a.fee)}</Btn>}
          {pending && own && <Btn variant="primary" onClick={send}><Send className="h-4 w-4" /> Send counter-offer</Btn>}
          {!pending && <Btn variant="primary" onClick={onClose}>Close</Btn>}
        </div>
      </div>
    </Modal>
  );
}

/** Asking price, shown under the transfer status buttons when a player is listed. */
export function AskingPriceBox({ p, dispatch, ui }) {
  const [val, setVal] = useState(() => p.askingPrice || round1k(p.value * 1.1));
  return (
    <div className="flex flex-wrap items-center gap-2 text-xs" data-testid="asking-price">
      <Tag className="h-3.5 w-3.5 text-amber-300" /><span className="text-slate-400">Asking price</span>
      <input type="number" inputMode="numeric" min={0} step={M(10000)} value={val} onChange={(e) => setVal(Math.max(0, Number(e.target.value) || 0))} className="w-28 rounded-md bg-black/30 px-2 py-1 tabular-nums ring-1 ring-inset ring-white/10" />
      <Btn size="sm" onClick={() => { dispatch({ type: 'SET_TRANSFER_STATUS', payload: { playerId: p.id, status: 'listed', askingPrice: val } }); ui.notify(`Asking price for ${p.name}: ${formatMoney(val)}.`); }}>Set</Btn>
      {p.askingPrice ? <span className="text-slate-500">now {formatMoney(p.askingPrice)}</span> : <span className="text-slate-500">none set</span>}
    </div>
  );
}

/** The Selling half of the Transfer Centre. */
export function SellingView({ state, dispatch, ui }) {
  const club = getUserClub(state);
  const season = state.calendar.season;
  const live = liveBids(state).sort((x, y) => y.action.fee - x.action.fee);
  const all = state.inbox.filter((m) => m.action && m.action.kind === 'transferOffer');
  const sold = all.filter((m) => m.action.status === 'accepted' && state.players[m.action.playerId]);
  const income = sold.reduce((t, m) => t + m.action.fee, 0);
  const squad = getSquad(state, club.id);
  const listed = squad.filter((p) => p.transferStatus === 'listed');
  const [addId, setAddId] = useState('');
  const windowOpen = windowEndFor(state.calendar.day) != null;
  const tile = (label, value, sub, tone = 'text-slate-100') => (
    <div className="rounded-xl bg-white/[0.03] px-3 py-2.5 ring-1 ring-inset ring-white/[0.06]">
      <div className="text-[11px] font-medium uppercase tracking-[0.08em] text-slate-500">{label}</div>
      <div className={`text-lg font-semibold tabular-nums ${tone}`}>{value}</div>
      <div className="text-[11px] text-slate-500">{sub}</div>
    </div>
  );
  const invite = (pid) => { dispatch({ type: 'INVITE_OFFERS', payload: { playerId: pid } }); ui.notify('Clubs have been told he is available. Any bids will be in your inbox.'); };
  return (
    <div className="space-y-4" data-testid="selling-view">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {tile('Live bids', live.length, live.filter((m) => m.action.status === 'pending').length ? `${live.filter((m) => m.action.status === 'pending').length} need a reply` : 'Nothing waiting', live.length ? 'text-amber-300' : 'text-slate-100')}
        {tile('Transfer list', listed.length, listed.length ? `${listed.filter((p) => p.askingPrice).length} with an asking price` : 'Nobody listed')}
        {tile('Sold', sold.length, `${formatMoney(income)} in fees`, sold.length ? 'text-emerald-300' : 'text-slate-100')}
        {tile('Squad size', club.playerIds.length, windowOpen ? 'Window open: clubs can bid' : 'Window shut: no bids', windowOpen ? 'text-slate-100' : 'text-slate-400')}
      </div>

      <Panel title="Bids for your players" icon={Megaphone} bodyClass="p-0">
        {live.length === 0 ? <p className="px-4 py-8 text-center text-[13px] text-slate-500">No live bids. List players or invite offers to attract some.</p> : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-sm">
              <thead><tr className="border-b border-white/[0.06] text-left text-[11px] uppercase tracking-wider text-slate-500">
                <th className="px-4 py-2">Player</th><th className="px-2 py-2">Bidder</th><th className="px-2 py-2">Bid</th><th className="px-2 py-2">Status</th><th className="px-2 py-2">vs value</th><th className="px-4 py-2 text-right">Actions</th>
              </tr></thead>
              <tbody>
                {live.map((m) => {
                  const a = m.action;
                  const p = state.players[a.playerId];
                  const b = state.clubs[a.clubId];
                  const pct = p ? Math.round((a.fee / Math.max(1, p.value)) * 100) : 0;
                  return (
                    <tr key={m.id} className="border-b border-white/[0.04] hover:bg-white/[0.02]">
                      <td className="px-4 py-2.5">{p && <span className="flex items-center gap-2"><PosBadge pos={p.position} dpos={p.dpos} /><span className="font-medium text-slate-100">{p.name}</span><RatingBadge value={p.ovr} /></span>}</td>
                      <td className="px-2 py-2.5 text-slate-300">{b ? b.name : '?'}</td>
                      <td className="px-2 py-2.5 text-[13px] text-slate-100">{describeSale(a)}{a.status === 'awaiting' && a.ask ? <div className="text-[11px] text-slate-500">We asked {describeSale(a.ask)}</div> : null}</td>
                      <td className="px-2 py-2.5"><SaleStatus status={a.status} final={a.final} /><div className="mt-0.5 flex items-center gap-1 text-[11px] text-slate-500"><Clock className="h-3 w-3" />{a.status === 'awaiting' ? `Reply ${gameDate(season, a.replyDay)}` : a.status === 'agreed' ? `Completes ${gameDate(season, a.completeDay)}` : `Expires ${gameDate(season, a.expiresDay)}`}</div></td>
                      <td className={`px-2 py-2.5 text-[13px] tabular-nums ${pct >= 110 ? 'text-emerald-300' : pct >= 95 ? 'text-slate-200' : 'text-rose-300'}`}>{pct}%</td>
                      <td className="px-4 py-2.5"><div className="flex justify-end gap-1.5">
                        {a.status === 'pending' && <Btn size="sm" variant="primary" onClick={() => { dispatch({ type: 'RESPOND_OFFER', payload: { messageId: m.id, accept: true } }); ui.notify('Bid accepted. The move completes after his terms and a medical.', 'success'); }}>Accept</Btn>}
                        <Btn size="sm" onClick={() => ui.openSale(m.id)}>{a.status === 'pending' ? 'Counter' : 'View'}</Btn>
                        {a.status === 'pending' && <Btn size="sm" variant="ghost" title="Decline" onClick={() => dispatch({ type: 'RESPOND_OFFER', payload: { messageId: m.id, accept: false } })}><X className="h-3.5 w-3.5" /></Btn>}
                      </div></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Panel>

      <Panel title="Transfer list" icon={Tag} bodyClass="p-0" right={(
        <span className="flex items-center gap-1.5">
          <select value={addId} onChange={(e) => setAddId(e.target.value)} className="rounded-lg bg-black/30 px-2 py-1 text-xs ring-1 ring-inset ring-white/10">
            <option value="">Add a player…</option>
            {squad.filter((p) => p.transferStatus !== 'listed' && !p.loan).sort((x, y) => y.value - x.value).map((p) => <option key={p.id} value={p.id}>{p.name} · {p.position} {p.ovr} · {formatMoney(p.value)}</option>)}
          </select>
          <Btn size="sm" disabled={!addId} onClick={() => { const p = state.players[addId]; dispatch({ type: 'SET_TRANSFER_STATUS', payload: { playerId: addId, status: 'listed', askingPrice: round1k(p.value * 1.1) } }); setAddId(''); }}>List</Btn>
        </span>
      )}>
        {listed.length === 0 ? <p className="px-4 py-8 text-center text-[13px] text-slate-500">Nobody is on the transfer list. Listed players attract more bids, and a club that can afford your asking price will meet it.</p> : (
          <ul className="divide-y divide-white/[0.04]">
            {listed.map((p) => {
              const interest = interestLevel(state, p);
              const bids = bidsFor(state, p.id);
              const recently = p.lastInvite && p.lastInvite.season === season && state.calendar.day - p.lastInvite.day < SALE.INVITE_COOLDOWN;
              return (
                <li key={p.id} className="flex flex-wrap items-center gap-3 px-4 py-2.5">
                  <span className="flex min-w-[220px] flex-1 items-center gap-2"><PosBadge pos={p.position} dpos={p.dpos} /><span className="font-medium text-slate-100">{p.name}</span><RatingBadge value={p.ovr} /><span className="text-[11px] text-slate-500">Age {p.age} · {formatMoney(p.value)}</span></span>
                  <span className={`w-36 text-[12.5px] ${interest.tone}`}>{interest.label}</span>
                  <span className="w-28 text-[12.5px] text-slate-400">{bids.length ? `${bids.length} bid${bids.length > 1 ? 's' : ''}, top ${formatMoney(bids[0].action.fee)}` : 'No bids'}</span>
                  <span className="min-w-[260px]"><AskingPriceBox key={`${p.id}-${p.askingPrice || 0}`} p={p} dispatch={dispatch} ui={ui} /></span>
                  <span className="flex gap-1.5">
                    <Btn size="sm" disabled={recently || !windowOpen} title={!windowOpen ? 'The window is shut' : recently ? 'Invited recently' : 'Tell clubs he is available'} onClick={() => invite(p.id)}><Megaphone className="h-3.5 w-3.5" /> Invite offers</Btn>
                    <Btn size="sm" variant="ghost" onClick={() => dispatch({ type: 'SET_TRANSFER_STATUS', payload: { playerId: p.id, status: 'none' } })}>Unlist</Btn>
                  </span>
                </li>
              );
            })}
          </ul>
        )}
      </Panel>
    </div>
  );
}

export { sellOnPctFor };
