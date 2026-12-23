// FM-Lite · ui/screens/TransferCentre.jsx (2.15)
// Every transfer negotiation in one place: live talks (awaiting a reply or your move), and how past ones ended.
import { useState } from 'react';
import { Check, Clock, Handshake, Search, X } from 'lucide-react';
import { CONFIG } from '../../game/config.js';
import { getUserClub } from '../../game/selectors.js';
import { NEG, STATUS_LABEL, describeDeal, isOpenDeal, windowEndFor } from '../../game/systems/negotiations.js';
import { windowLine } from '../panels/Features.jsx';
import { formatMoney, formatWage, gameDate } from '../../game/utils.js';
import { Btn, Panel, PosBadge, RatingBadge, Segmented } from '../primitives.jsx';
import { SellingView } from '../panels/Sales.jsx';
import { LoansView } from '../panels/Loans.jsx';
import { liveBids } from '../../game/systems/sales.js';

const STATUS_TONE = {
  awaiting: 'bg-sky-400/10 text-sky-300 ring-sky-400/20',
  open: 'bg-amber-400/10 text-amber-300 ring-amber-400/25',
  terms: 'bg-violet-400/10 text-violet-300 ring-violet-400/25',
  medical: 'bg-sky-400/10 text-sky-300 ring-sky-400/20',
  medicalFail: 'bg-rose-400/10 text-rose-300 ring-rose-400/25',
  agreed: 'bg-emerald-400/10 text-emerald-300 ring-emerald-400/20',
  completed: 'bg-emerald-400/10 text-emerald-300 ring-emerald-400/20',
  collapsed: 'bg-rose-400/10 text-rose-300 ring-rose-400/20',
  withdrawn: 'bg-white/[0.05] text-slate-400 ring-white/10',
};

function Patience({ value }) {
  return (
    <span className="flex items-center gap-1.5" title={`Their patience: ${value}%`}>
      <span className="h-1.5 w-14 overflow-hidden rounded-full bg-white/[0.07]"><span className={`block h-full rounded-full ${value >= 60 ? 'bg-emerald-400' : value >= 35 ? 'bg-amber-400' : 'bg-rose-500'}`} style={{ width: `${value}%` }} /></span>
      <span className="w-8 text-[11px] tabular-nums text-slate-400">{value}%</span>
    </span>
  );
}

function PlayerCell({ state, p, ui }) {
  if (!p) return <span className="text-slate-500">Unknown player</span>;
  return (
    <button type="button" onClick={() => ui.openPlayer && ui.openPlayer(p.id)} className="flex min-w-0 items-center gap-2 text-left">
      <PosBadge pos={p.position} dpos={p.dpos} />
      <span className="min-w-0">
        <span className="block truncate font-medium text-slate-100 hover:underline">{p.name}</span>
        <span className="block text-[11px] text-slate-500">Age {p.age} · {formatMoney(p.value)}</span>
      </span>
      <RatingBadge value={p.ovr} />
    </button>
  );
}

export function TransferCentreTab({ state, dispatch, ui }) {
  const [side, setSide] = useState('Buying');
  const pendingBids = liveBids(state).filter((m) => m.action.status === 'pending').length;
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <Segmented options={['Buying', 'Selling', 'Loans']} value={side} onChange={setSide} />
        {pendingBids > 0 && side === 'Buying' && <button type="button" onClick={() => setSide('Selling')} className="text-[12.5px] text-amber-300 hover:text-amber-200">{pendingBids} bid{pendingBids > 1 ? 's' : ''} for your players waiting →</button>}
      </div>
      {side === 'Buying' ? <BuyingView state={state} dispatch={dispatch} ui={ui} /> : side === 'Selling' ? <SellingView state={state} dispatch={dispatch} ui={ui} /> : <LoansView state={state} dispatch={dispatch} ui={ui} />}
    </div>
  );
}

function BuyingView({ state, dispatch, ui }) {
  const deals = (state.negotiations && state.negotiations.deals) || [];
  const live = deals.filter(isOpenDeal);
  const past = deals.filter((n) => !isOpenDeal(n));
  const season = state.calendar.season;
  const signed = past.filter((n) => n.status === 'completed' && n.season === season);
  const spent = signed.reduce((t, n) => t + (n.fee || 0), 0);
  const yourMove = live.filter((n) => ['open', 'terms', 'medicalFail'].includes(n.status)).length;
  const failed = past.filter((n) => n.status !== 'completed' && n.season === season);
  const club = getUserClub(state);
  const tile = (label, value, sub, tone = 'text-slate-100') => (
    <div className="rounded-xl bg-white/[0.03] px-3 py-2.5 ring-1 ring-inset ring-white/[0.06]">
      <div className="text-[11px] font-medium uppercase tracking-[0.08em] text-slate-500">{label}</div>
      <div className={`text-lg font-semibold tabular-nums ${tone}`}>{value}</div>
      <div className="text-[11px] text-slate-500">{sub}</div>
    </div>
  );
  return (
    <div className="space-y-4" data-testid="transfer-centre">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {tile('Live talks', `${live.length} / ${NEG.MAX_ACTIVE}`, windowLine(state), windowEndFor(state.calendar.day) === state.calendar.day ? 'text-rose-300' : 'text-slate-100')}
        {tile('Your move', yourMove, yourMove ? 'Clubs waiting on you' : 'Nothing waiting', yourMove ? 'text-amber-300' : 'text-slate-100')}
        {tile('Signed this season', signed.length, `${formatMoney(spent)} in fees`, signed.length ? 'text-emerald-300' : 'text-slate-100')}
        {tile('Fell through', failed.length, failed.length ? 'Collapsed or withdrawn this season' : 'None this season', failed.length ? 'text-rose-300' : 'text-slate-100')}
      </div>

      <Panel title="Live negotiations" icon={Handshake} right={<Btn size="sm" onClick={() => ui.navigate ? ui.navigate('rec.database') : ui.goTo('transfers')}><Search className="h-3.5 w-3.5" /> Find players</Btn>} bodyClass="p-0">
        {live.length === 0 ? (
          <div className="px-4 py-10 text-center">
            <p className="text-sm text-slate-300">No live negotiations.</p>
            <p className="mt-1 text-[13px] text-slate-500">Make an offer for a player at another club and the talks appear here. Clubs reply within 1-3 days.</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-sm">
              <thead><tr className="border-b border-white/[0.06] text-left text-[11px] uppercase tracking-wider text-slate-500">
                <th className="px-4 py-2">Player</th><th className="px-2 py-2">Club</th><th className="px-2 py-2">Status</th><th className="px-2 py-2">Our offer</th><th className="px-2 py-2">Their terms</th><th className="px-2 py-2">Patience</th><th className="px-4 py-2 text-right">Actions</th>
              </tr></thead>
              <tbody>
                {live.map((n) => {
                  const p = state.players[n.playerId];
                  const seller = state.clubs[n.sellerId];
                  const counter = n.status === 'open' ? n.counter : null;
                  const terms = n.status === 'terms' ? n.terms : null;
                  const late = ['medical', 'medicalFail', 'agreed'].includes(n.status);
                  return (
                    <tr key={n.id} className="border-b border-white/[0.04] hover:bg-white/[0.02]">
                      <td className="px-4 py-2.5"><PlayerCell state={state} p={p} ui={ui} /></td>
                      <td className="px-2 py-2.5 text-slate-300">{seller ? seller.name : 'Free agent'}</td>
                      <td className="px-2 py-2.5">
                        <span className={`rounded-md px-1.5 py-0.5 text-[11px] font-semibold ring-1 ring-inset ${STATUS_TONE[n.status]}`}>{counter && counter.final ? 'Final offer' : STATUS_LABEL[n.status]}</span>
                        <div className="mt-0.5 flex items-center gap-1 text-[11px] text-slate-500"><Clock className="h-3 w-3" />{n.status === 'awaiting' ? `Reply ${gameDate(season, n.replyDay)}` : n.status === 'medical' ? `Medical ${gameDate(season, n.medicalDay)}` : n.status === 'agreed' ? `Joins ${n.completeNote}` : `Respond by ${gameDate(season, n.respondBy)}`}</div>
                      </td>
                      <td className="px-2 py-2.5 text-[13px] text-slate-300">{n.offer ? describeDeal(state, n.offer) : '-'}<div className="text-[11px] text-slate-500">Round {n.round}</div></td>
                      <td className="px-2 py-2.5 text-[13px]">{late ? <span className={n.status === 'medicalFail' ? 'text-rose-200' : 'text-emerald-200'}>{n.status === 'medicalFail' ? (n.medical ? n.medical.text : 'Failed medical') : n.agreedTerms ? `${formatWage(n.agreedTerms.wage)}/wk · ${n.agreedTerms.years} yrs · ${n.agreedTerms.role}` : 'Agreed'}</span> : terms ? <span className="text-violet-200">Agent wants {formatWage(terms.demand.wage)}/wk · {terms.demand.years} yrs · {terms.demand.role}</span> : counter ? <span className="text-amber-200">{describeDeal(state, counter)}</span> : n.status === 'open' ? <span className="text-rose-300">Rejected</span> : <span className="text-slate-500">-</span>}</td>
                      <td className="px-2 py-2.5">{late ? <span className="text-[11px] text-slate-500">-</span> : <Patience value={terms ? terms.patience : n.patience} />}</td>
                      <td className="px-4 py-2.5">
                        <div className="flex justify-end gap-1.5">
                          {counter && <Btn size="sm" variant="primary" disabled={counter.fee > club.budget} onClick={() => { dispatch({ type: 'ACCEPT_COUNTER', payload: { negId: n.id } }); ui.notify('Fee agreed. Now agree personal terms.', 'success'); ui.openTerms(n.playerId); }}><Check className="h-3.5 w-3.5" /> Accept</Btn>}
                          {n.status === 'medicalFail' ? <>
                            <Btn size="sm" variant="primary" onClick={() => dispatch({ type: 'MEDICAL_DECISION', payload: { negId: n.id, choice: 'sign' } })}>Sign anyway</Btn>
                            {n.sellerId && !n.cutAsked && <Btn size="sm" onClick={() => dispatch({ type: 'MEDICAL_DECISION', payload: { negId: n.id, choice: 'cut' } })}>Ask 20% off</Btn>}
                          </> : late ? <Btn size="sm" onClick={() => ui.openDeal(n.playerId)}>View</Btn>
                          : terms ? <Btn size="sm" variant="primary" onClick={() => ui.openTerms(n.playerId)}>Personal terms</Btn>
                            : <Btn size="sm" onClick={() => ui.openDeal(n.playerId)}>{n.status === 'awaiting' ? 'View' : 'Negotiate'}</Btn>}
                          <Btn size="sm" variant="ghost" title="Walk away" onClick={() => dispatch({ type: 'WITHDRAW_TALKS', payload: { negId: n.id } })}><X className="h-3.5 w-3.5" /></Btn>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Panel>

      <Panel title="Recent negotiations" icon={Clock} bodyClass="p-0">
        {past.length === 0 ? <p className="px-4 py-6 text-center text-[13px] text-slate-500">Finished talks will be listed here.</p> : (
          <ul className="divide-y divide-white/[0.04]">
            {past.slice(0, 20).map((n) => {
              const p = state.players[n.playerId];
              const seller = state.clubs[n.sellerId];
              const last = n.history[n.history.length - 1];
              return (
                <li key={n.id} className="flex flex-wrap items-center gap-3 px-4 py-2.5">
                  <span className="min-w-[200px] flex-1"><PlayerCell state={state} p={p} ui={ui} /></span>
                  <span className="w-40 truncate text-[13px] text-slate-400">{seller ? seller.name : 'Free agent'}</span>
                  <span className={`rounded-md px-1.5 py-0.5 text-[11px] font-semibold ring-1 ring-inset ${STATUS_TONE[n.status]}`}>{STATUS_LABEL[n.status]}</span>
                  <span className="min-w-[220px] flex-[2] text-[12.5px] text-slate-400">{n.status === 'completed' ? `Signed: ${n.sellerId && n.offer ? describeDeal(state, n.offer) : 'free transfer'}${n.agreedTerms ? ` · ${formatWage(n.agreedTerms.wage)}/wk for ${n.agreedTerms.years} yrs` : ''}` : last ? last.text : ''}</span>
                  <span className="text-[11px] tabular-nums text-slate-500">{n.round} round{n.round === 1 ? '' : 's'} · S{n.season}</span>
                </li>
              );
            })}
          </ul>
        )}
      </Panel>
    </div>
  );
}
