// FM-Lite · ui/panels/PersonalTerms.jsx (2.16)
// Personal terms with a player's agent: his demands, your proposal, and his reply on the spot.
import { useState } from 'react';
import { CheckCircle2, FileSignature, X } from 'lucide-react';
import { getUserClub, getWageBill } from '../../game/selectors.js';
import { SQUAD_ROLES, evaluateTerms, negotiationFor, termsOutlook } from '../../game/systems/negotiations.js';
import { formatMoney, formatWage, gameDate } from '../../game/utils.js';
import { Btn, Modal, PosBadge, RatingBadge } from '../primitives.jsx';

const REPLY_TONE = {
  accepted: 'bg-emerald-400/10 text-emerald-200 ring-emerald-400/25',
  countered: 'bg-amber-400/[0.08] text-amber-100 ring-amber-400/20',
  final: 'bg-orange-400/10 text-orange-100 ring-orange-400/25',
  rejected: 'bg-rose-400/10 text-rose-200 ring-rose-400/20',
  blocked: 'bg-rose-400/10 text-rose-200 ring-rose-400/20',
  collapsed: 'bg-rose-500/15 text-rose-100 ring-rose-400/30',
};

export function PersonalTermsModal({ state, playerId, dispatch, ui, onClose }) {
  const p = state.players[playerId];
  const live = p ? negotiationFor(state, p.id) : null;
  // Keep showing the finished talks (signed or collapsed) after the last reply.
  const neg = live || (state.negotiations && state.negotiations.deals.find((n) => n.playerId === playerId && n.terms)) || null;
  if (!p || !neg || !neg.terms) return null;
  return <TermsBody key={neg.id} state={state} p={p} neg={neg} dispatch={dispatch} ui={ui} onClose={onClose} />;
}

function TermsBody({ state, p, neg, dispatch, ui, onClose }) {
  const t = neg.terms;
  const dem = t.demand;
  const [wage, setWage] = useState(() => Math.round(dem.wage * 0.9 / 50) * 50);
  const [years, setYears] = useState(dem.years);
  const [role, setRole] = useState(dem.role);
  const [bonus, setBonus] = useState(() => Math.round(dem.bonus * 0.7 / 1000) * 1000);
  const [agentFee, setAgentFee] = useState(dem.agentFee);
  const club = getUserClub(state);
  const seller = neg.sellerId ? state.clubs[neg.sellerId] : null;
  const fee = neg.offer ? neg.offer.fee : 0;
  const open = neg.status === 'terms';
  const offer = { wage, years, role, bonus, agentFee };
  const ev = evaluateTerms(state, neg, offer);
  const outlook = termsOutlook(ev);
  const upfront = fee + bonus + agentFee;
  const wageBill = getWageBill(state, club.id);
  const pct = Math.min(130, Math.round(ev.ratio * 100));
  const matchDemands = () => { setWage(dem.wage); setYears(dem.years); setRole(dem.role); setBonus(dem.bonus); setAgentFee(dem.agentFee); };
  const input = 'w-full rounded-lg bg-black/30 px-2.5 py-1.5 text-sm tabular-nums ring-1 ring-inset ring-white/10 focus:outline-none focus:ring-emerald-400/50';
  const box = 'rounded-xl bg-white/[0.03] p-3 ring-1 ring-inset ring-white/[0.06]';
  const label = 'mb-1 block text-[11px] font-semibold uppercase tracking-[0.12em] text-slate-400';
  const cell = (k, v, sub) => (
    <div className="rounded-lg bg-black/20 px-2.5 py-2 ring-1 ring-inset ring-white/[0.05]">
      <div className="text-[10.5px] uppercase tracking-wider text-slate-500">{k}</div>
      <div className="text-[14px] font-semibold tabular-nums text-slate-100">{v}</div>
      {sub && <div className="text-[10.5px] text-slate-500">{sub}</div>}
    </div>
  );
  return (
    <Modal title={`Personal terms: ${p.name}`} onClose={onClose} wide>
      <div className="space-y-4 text-sm" data-testid="personal-terms">
        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
          <PosBadge pos={p.position} dpos={p.dpos} /><RatingBadge value={p.ovr} /><span>Age {p.age}</span>
          <span>· {seller ? `from ${seller.name}` : 'Free agent'}</span>
          {seller && <span>· Fee agreed <span className="font-semibold text-slate-100">{formatMoney(fee)}</span></span>}
          <span>· Current wage <span className="font-semibold text-slate-100">{formatWage(p.wage)}/wk</span></span>
          {open && <span>· Agree by <span className="font-semibold text-amber-200">{gameDate(state.calendar.season, neg.respondBy)}</span></span>}
        </div>

        <div className={box}>
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <span className="text-[11px] font-semibold uppercase tracking-[0.12em] text-slate-400">Agent's demands · round {t.round + 1}</span>
            <span className="flex items-center gap-2 text-[11px] text-slate-400">Agent's patience
              <span className="h-1.5 w-20 overflow-hidden rounded-full bg-white/[0.07]"><span className={`block h-full rounded-full ${t.patience >= 60 ? 'bg-emerald-400' : t.patience >= 35 ? 'bg-amber-400' : 'bg-rose-500'}`} style={{ width: `${t.patience}%` }} /></span>
              <span className="tabular-nums text-slate-200">{t.patience}%</span>
            </span>
          </div>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
            {cell('Wage', `${formatWage(dem.wage)}/wk`)}
            {cell('Length', `${dem.years} yrs`)}
            {cell('Squad role', dem.role, `expects ${t.expectedRole}`)}
            {cell('Signing bonus', formatMoney(dem.bonus))}
            {cell('Agent fee', formatMoney(dem.agentFee))}
          </div>
          {t.last && <p className={`mt-3 rounded-lg px-3 py-2 text-[13px] ring-1 ring-inset ${REPLY_TONE[t.last.outcome] || REPLY_TONE.countered}`} data-testid="agent-reply">{t.last.outcome === 'final' ? 'Final demand. ' : ''}{t.last.text}</p>}
        </div>

        {!open ? (
          <div className="flex items-center gap-3 rounded-xl bg-white/[0.03] p-4 ring-1 ring-inset ring-white/[0.06]">
            {['completed', 'medical', 'agreed'].includes(neg.status) ? <CheckCircle2 className="h-6 w-6 text-emerald-300" /> : <X className="h-6 w-6 text-rose-300" />}
            <div className="flex-1 text-[13.5px] text-slate-200">{neg.status === 'completed' ? `${p.name} has signed: ${neg.agreedTerms ? `${neg.agreedTerms.years} years at ${formatWage(neg.agreedTerms.wage)}/week as a ${neg.agreedTerms.role}` : 'deal done'}.`
              : neg.status === 'medical' ? `Terms agreed. ${p.name} has his medical on ${gameDate(state.calendar.season, neg.medicalDay)}; the move completes if he passes.`
                : neg.status === 'agreed' ? `All agreed. ${p.name} joins when the window opens (${neg.completeNote}).`
                  : neg.status === 'medicalFail' ? `${p.name} failed his medical. Decide what to do from your inbox or the Transfer Centre.` : 'These talks are over.'}</div>
            <Btn variant="primary" onClick={onClose}>Done</Btn>
          </div>
        ) : (
          <>
            <div className="grid gap-3 sm:grid-cols-3">
              <label className="block"><span className={label}>Weekly wage</span>
                <input type="number" inputMode="numeric" min={0} step={50} value={wage} onChange={(e) => setWage(Math.max(0, Number(e.target.value) || 0))} className={input} /></label>
              <label className="block"><span className={label}>Contract length</span>
                <select value={years} onChange={(e) => setYears(Number(e.target.value))} className={input}>{[1, 2, 3, 4, 5].map((y) => <option key={y} value={y}>{y} year{y > 1 ? 's' : ''}</option>)}</select></label>
              <label className="block"><span className={label}>Squad role</span>
                <select value={role} onChange={(e) => setRole(e.target.value)} className={input}>{SQUAD_ROLES.map((r) => <option key={r} value={r}>{r}{r === t.expectedRole ? ' (expected)' : ''}</option>)}</select></label>
              <label className="block"><span className={label}>Signing bonus</span>
                <input type="number" inputMode="numeric" min={0} step={1000} value={bonus} onChange={(e) => setBonus(Math.max(0, Number(e.target.value) || 0))} className={input} /></label>
              <label className="block"><span className={label}>Agent fee</span>
                <input type="number" inputMode="numeric" min={0} step={1000} value={agentFee} onChange={(e) => setAgentFee(Math.max(0, Number(e.target.value) || 0))} className={input} /></label>
              <div className="flex items-end"><Btn className="w-full" onClick={matchDemands}>Match his demands</Btn></div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div className={box}>
                <div className="flex items-baseline justify-between gap-2">
                  <span className="text-[11px] font-semibold uppercase tracking-[0.12em] text-slate-400">How the agent will see it</span>
                  <span className={`font-semibold ${outlook.tone}`}>{outlook.label}</span>
                </div>
                <div className="mt-2 h-2 overflow-hidden rounded-full bg-white/[0.07]">
                  <div className={`h-full rounded-full ${pct >= 100 ? 'bg-emerald-400' : pct >= 95 ? 'bg-lime-400' : pct >= 85 ? 'bg-amber-400' : 'bg-rose-500'}`} style={{ width: `${ev.verdict === 'role' || ev.verdict === 'agent' ? 4 : Math.round(pct / 1.3)}%` }} />
                </div>
                <p className="mt-2 text-xs text-slate-500">A bigger role makes him cheaper; two steps below what he expects is a no. His length and role change the wage he needs. Bonus and agent fee count spread over the contract.</p>
              </div>
              <div className={box}>
                <span className="text-[11px] font-semibold uppercase tracking-[0.12em] text-slate-400">Cost to the club</span>
                <div className="mt-2 grid grid-cols-2 gap-x-3 gap-y-0.5 text-xs text-slate-400">
                  {seller && <><span>Transfer fee</span><span className="text-right tabular-nums text-slate-200">{formatMoney(fee)}</span></>}
                  <span>Signing bonus + agent fee</span><span className="text-right tabular-nums text-slate-200">{formatMoney(bonus + agentFee)}</span>
                  <span className="font-semibold text-slate-300">Paid now</span><span className={`text-right font-semibold tabular-nums ${upfront > club.budget ? 'text-rose-300' : 'text-slate-100'}`}>{formatMoney(upfront)} / {formatMoney(club.budget)}</span>
                  <span>Wage bill after signing</span><span className="text-right tabular-nums text-slate-200">{formatMoney(wageBill + wage)}/wk</span>
                  <span>Wages over the contract</span><span className="text-right tabular-nums text-slate-200">{formatMoney(wage * 52 * years)}</span>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap justify-end gap-2">
              <Btn variant="ghost" onClick={() => { dispatch({ type: 'WITHDRAW_TALKS', payload: { negId: neg.id } }); onClose(); ui.notify(`You walked away from the deal for ${p.name}.`); }}>Walk away</Btn>
              <Btn variant="ghost" onClick={onClose}>Close</Btn>
              <Btn variant="primary" disabled={upfront > club.budget} onClick={() => dispatch({ type: 'PROPOSE_TERMS', payload: { negId: neg.id, ...offer } })}><FileSignature className="h-4 w-4" /> Propose terms</Btn>
            </div>
          </>
        )}
      </div>
    </Modal>
  );
}
