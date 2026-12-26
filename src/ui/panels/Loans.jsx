// FM-Lite · ui/panels/Loans.jsx (2.19)
// The loan window (borrowing or lending, with terms) and the Loans view of the Transfer Centre.
import { M } from '../../game/moneyScale.js';
import { useState } from 'react';
import { ArrowDownLeft, ArrowUpRight, Repeat, Send } from 'lucide-react';
import { CONFIG, DIVISION_NAMES } from '../../game/config.js';
import { getUserClub, userLoanees } from '../../game/selectors.js';
import { loanDestinations, loanEligibility, loanSummary } from '../../game/systems/career.js';
import { LOANS, PLAY_TIME, canLoanIn, canRecall, describeLoan, evaluateLoanIn, evaluateLoanOut, halfSeasonDay, hostOffer, loanInOutlook, loansIn, parentDemands } from '../../game/systems/loans.js';
import { formatMoney, formatWage, gameDate, round1k } from '../../game/utils.js';
import { Btn, Modal, Panel, PosBadge, RatingBadge } from '../primitives.jsx';

const box = 'rounded-xl bg-white/[0.03] p-3 ring-1 ring-inset ring-white/[0.06]';
const input = 'w-full rounded-lg bg-black/30 px-2.5 py-1.5 text-sm tabular-nums ring-1 ring-inset ring-white/10 focus:outline-none focus:ring-emerald-400/50';
const label = 'mb-1 block text-[11px] font-semibold uppercase tracking-[0.12em] text-slate-400';
const RESULT_TONE = { accepted: 'bg-emerald-400/10 text-emerald-200 ring-emerald-400/25', countered: 'bg-amber-400/[0.08] text-amber-100 ring-amber-400/20', rejected: 'bg-rose-400/10 text-rose-200 ring-rose-400/20', blocked: 'bg-rose-400/10 text-rose-200 ring-rose-400/20' };

export function LoanModal({ state, playerId, dir, clubId: club0, dispatch, ui, onClose }) {
  const p = state.players[playerId];
  const inbound = dir === 'in';
  const dests = !inbound && p && loanEligibility(state, p).ok ? loanDestinations(state, p) : [];
  const [clubId, setClubId] = useState(club0 || (dests[0] && dests[0].clubId) || '');
  const dem = inbound && p ? parentDemands(state, p) : null;
  const off = !inbound && p && clubId ? hostOffer(state, p, clubId) : null;
  const [wagePct, setWagePct] = useState(() => (inbound ? Math.max(50, (dem ? dem.wagePct : 100) - 20) : 100));
  const [fee, setFee] = useState(() => (inbound ? 0 : p ? round1k(p.value * 0.03) : 0));
  const [playTime, setPlayTime] = useState(inbound ? 'Rotation' : 'Starter');
  const [recall, setRecall] = useState(!inbound);
  const [option, setOption] = useState(false);
  const [optionFee, setOptionFee] = useState(() => (p ? round1k(p.value * 1.4) : 0));
  const [length, setLength] = useState('season');
  // The reply shown is the newest result for this player that arrived after the window opened.
  const [baseline] = useState(() => (state.loans && state.loans.lastResult ? state.loans.lastResult.id : null));
  if (!p) return null;
  const terms = { wagePct, fee, playTime, recall, option, optionFee, length };
  const lr = state.loans && state.loans.lastResult && state.loans.lastResult.playerId === p.id && state.loans.lastResult.id !== baseline ? state.loans.lastResult : null;
  const check = inbound ? canLoanIn(state, p) : loanEligibility(state, p);
  const ev = inbound ? (check.ok ? evaluateLoanIn(state, p, terms) : null) : (check.ok && clubId ? evaluateLoanOut(state, p, clubId, terms) : null);
  const outlook = ev ? (inbound ? loanInOutlook(ev) : ev.verdict === 'accept' ? { label: 'They should agree', tone: 'text-emerald-300' } : ev.verdict === 'counter' ? { label: 'Short of what they\'ll accept', tone: 'text-amber-300' } : { label: 'Likely refused', tone: 'text-rose-300' }) : null;
  const halfOk = halfSeasonDay() && state.calendar.day < halfSeasonDay();
  const other = inbound ? state.clubs[p.clubId] : state.clubs[clubId];
  const done = lr && lr.outcome === 'accepted';
  const send = () => {
    if (inbound) dispatch({ type: 'REQUEST_LOAN_IN', payload: { playerId: p.id, terms } });
    else dispatch({ type: 'LEND_PLAYER', payload: { playerId: p.id, clubId, terms } });
  };
  return (
    <Modal title={inbound ? `Loan in: ${p.name}` : `Loan out: ${p.name}`} onClose={onClose}>
      <div className="space-y-4 text-sm" data-testid="loan-modal">
        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
          <PosBadge pos={p.position} dpos={p.dpos} /><RatingBadge value={p.ovr} /><span>Age {p.age}</span>
          <span>· {inbound ? `at ${state.clubs[p.clubId] ? state.clubs[p.clubId].name : '?'}` : 'our player'}</span>
          <span>· Wage {formatWage(p.wage)}/wk · Value {formatMoney(p.value)}</span>
        </div>
        {!check.ok && !done && <p className="rounded-lg bg-rose-500/10 px-3 py-2 text-[13px] text-rose-200 ring-1 ring-inset ring-rose-400/20">{check.reason}</p>}

        {inbound && dem && check.ok && (
          <div className={box}>
            <span className={label}>{state.clubs[p.clubId].name} want</span>
            <p className="text-[13px] text-slate-200">We pay {dem.wagePct}% of his wages, a {formatMoney(dem.fee)} loan fee, he plays as a {dem.playTime.toLowerCase()}{dem.recall ? ', and a recall clause' : ''}. Any option to buy must be at least {formatMoney(dem.optionMin)}.</p>
          </div>
        )}
        {!inbound && check.ok && (
          dests.length === 0 ? <p className="text-[13px] text-slate-400">No club would start him right now, so a loan wouldn't get him games.</p> : (
            <label className="block"><span className={label}>Loan to</span>
              <select value={clubId} onChange={(e) => setClubId(e.target.value)} className={input}>
                {dests.map((x) => <option key={x.clubId} value={x.clubId}>{x.name} · {DIVISION_NAMES[x.division]} · would start</option>)}
              </select>
              {off && <span className="mt-1 block text-xs text-slate-500">Our scouts think they'd pay up to {off.wagePct}% of his wages{off.fee ? ` and a ${formatMoney(off.fee)} fee` : ', no fee'}{off.wantsOption ? ', and they\'d like an option to buy' : ''}.</span>}
            </label>
          )
        )}

        {check.ok && !done && (inbound || dests.length > 0) && (
          <>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block"><span className={label}>{inbound ? 'Share of his wages we pay' : 'Share of his wages they pay'}: {wagePct}%</span>
                <input type="range" min={0} max={100} step={10} value={wagePct} onChange={(e) => setWagePct(Number(e.target.value))} className="w-full accent-emerald-400" />
                <span className="text-[11px] text-slate-500">{formatWage(Math.round(p.wage * wagePct / 100))}/wk {inbound ? 'from us' : 'from them'}</span></label>
              <label className="block"><span className={label}>Loan fee {inbound ? '(we pay)' : '(they pay)'}</span>
                <input type="number" inputMode="numeric" min={0} step={M(5000)} value={fee} onChange={(e) => setFee(Math.max(0, Number(e.target.value) || 0))} className={input} /></label>
              <label className="block"><span className={label}>Playing-time promise</span>
                <select value={playTime} onChange={(e) => setPlayTime(e.target.value)} className={input}>{PLAY_TIME.map((x) => <option key={x} value={x}>{x}{x === 'Starter' ? ' (60% of games)' : x === 'Rotation' ? ' (30%)' : ' (no promise)'}</option>)}</select></label>
              <label className="block"><span className={label}>Length</span>
                <select value={length} onChange={(e) => setLength(e.target.value)} className={input}>
                  <option value="season">Until the end of the season</option>
                  {halfOk && <option value="half">Half season (until {gameDate(state.calendar.season, halfSeasonDay())})</option>}
                </select></label>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className={`${box} flex items-start gap-2`}><input type="checkbox" checked={recall} onChange={(e) => setRecall(e.target.checked)} className="mt-1" />
                <span><span className="block font-medium">Recall clause</span><span className="text-xs text-slate-500">{inbound ? 'His club can take him back if we don\'t play him as promised.' : 'We can bring him back early. Without it, only if they break the promise.'}</span></span></label>
              <div className={box}>
                <label className="flex items-start gap-2"><input type="checkbox" checked={option} onChange={(e) => setOption(e.target.checked)} className="mt-1" />
                  <span><span className="block font-medium">Option to buy</span><span className="text-xs text-slate-500">{inbound ? 'We can sign him for this fee during the loan.' : 'They can sign him at the end of the season if he does well.'}</span></span></label>
                {option && <input type="number" inputMode="numeric" min={0} step={M(10000)} value={optionFee} onChange={(e) => setOptionFee(Math.max(0, Number(e.target.value) || 0))} className={`${input} mt-2`} />}
              </div>
            </div>
            {outlook && (
              <div className={`${box} flex flex-wrap items-baseline justify-between gap-2`}>
                <span className="text-xs text-slate-400">{ev.reasons && ev.reasons.length ? `Sticking points: ${ev.reasons.join('; ')}.` : 'No obvious sticking points.'}</span>
                <span className={`font-semibold ${outlook.tone}`}>{outlook.label}</span>
              </div>
            )}
          </>
        )}

        {lr && <p className={`rounded-lg px-3 py-2 text-[13px] ring-1 ring-inset ${RESULT_TONE[lr.outcome] || RESULT_TONE.countered}`} data-testid="loan-result">{lr.text}</p>}

        <div className="flex flex-wrap justify-end gap-2">
          <Btn variant="ghost" onClick={onClose}>{done ? 'Done' : 'Close'}</Btn>
          {!done && check.ok && (inbound || dests.length > 0) && <Btn variant="primary" disabled={!other} onClick={send}><Send className="h-4 w-4" /> {inbound ? 'Propose loan' : `Offer to ${other ? other.short || other.name : 'club'}`}</Btn>}
        </div>
        {!done && <p className="text-right text-[11px] text-slate-500">{inbound ? `Up to ${LOANS.MAX_IN} players in on loan; ${LOANS.TALKS_PER_PLAYER} attempts per player each season.` : `Loans are for players aged ${CONFIG.LOAN.MAX_AGE} or under.`}</p>}
      </div>
    </Modal>
  );
}

/** The Loans half of the Transfer Centre. */
export function LoansView({ state, dispatch, ui }) {
  const ins = loansIn(state);
  const outs = userLoanees(state);
  const season = state.calendar.season;
  const squadFull = getUserClub(state).playerIds.length >= CONFIG.MAX_SQUAD;
  return (
    <div className="space-y-4" data-testid="loans-view">
      <Panel title={`Loaned in · ${ins.length}/${LOANS.MAX_IN}`} icon={ArrowDownLeft} bodyClass="p-0">
        {ins.length === 0 ? <p className="px-4 py-8 text-center text-[13px] text-slate-500">Nobody on loan with us. Open a player at another club and choose "Ask about a loan". Clubs only lend players who aren't regulars.</p> : (
          <ul className="divide-y divide-white/[0.04]">
            {ins.map((p) => {
              const L = p.loanIn;
              const parent = state.clubs[L.fromClubId];
              return (
                <li key={p.id} className="flex flex-wrap items-center gap-3 px-4 py-2.5">
                  <span className="flex min-w-[220px] flex-1 items-center gap-2"><PosBadge pos={p.position} dpos={p.dpos} /><button type="button" onClick={() => ui.openPlayer && ui.openPlayer(p.id)} className="font-medium text-slate-100 hover:underline">{p.name}</button><RatingBadge value={p.ovr} /><span className="text-[11px] text-slate-500">from {parent ? parent.name : '?'}</span></span>
                  <span className="min-w-[260px] flex-[2] text-[12.5px] text-slate-400">{describeLoan(L.terms)}</span>
                  <span className="w-40 text-[12px] text-slate-400">{p.stats.apps - L.startApps} apps · until {L.until ? gameDate(season, L.until) : 'season end'}{L.warnings ? <span className="block text-amber-300">{L.warnings} warning{L.warnings > 1 ? 's' : ''} on playing time</span> : null}</span>
                  <span className="flex gap-1.5">
                    {L.terms.option && <Btn size="sm" variant="primary" disabled={getUserClub(state).budget < L.terms.optionFee} onClick={() => { dispatch({ type: 'EXERCISE_OPTION', payload: { playerId: p.id } }); ui.notify(`Option used: ${p.name} signs permanently.`, 'success'); }}>Buy for {formatMoney(L.terms.optionFee)}</Btn>}
                    <Btn size="sm" variant="ghost" onClick={() => dispatch({ type: 'END_LOAN_IN', payload: { playerId: p.id } })}>Send back</Btn>
                  </span>
                </li>
              );
            })}
          </ul>
        )}
      </Panel>
      <Panel title={`Loaned out · ${outs.length}/${CONFIG.LOAN.MAX_OUT}`} icon={ArrowUpRight} bodyClass="p-0">
        {outs.length === 0 ? <p className="px-4 py-8 text-center text-[13px] text-slate-500">None of our players are out on loan. Open a young player (up to {CONFIG.LOAN.MAX_AGE}) and choose "Loan out".</p> : (
          <ul className="divide-y divide-white/[0.04]">
            {outs.map((p) => {
              const x = loanSummary(state, p);
              const t = p.loan.terms;
              const rc = canRecall(state, p);
              return (
                <li key={p.id} className="flex flex-wrap items-center gap-3 px-4 py-2.5">
                  <span className="flex min-w-[220px] flex-1 items-center gap-2"><PosBadge pos={p.position} dpos={p.dpos} /><button type="button" onClick={() => ui.openPlayer && ui.openPlayer(p.id)} className="font-medium text-slate-100 hover:underline">{p.name}</button><RatingBadge value={p.ovr} /><span className="text-[11px] text-slate-500">at {x.club ? x.club.name : '?'}</span></span>
                  <span className="min-w-[260px] flex-[2] text-[12.5px] text-slate-400">{t ? describeLoan(t, { inbound: false }) : 'Season-long, they pay his wages, recall any time'}</span>
                  <span className="w-40 text-[12px] text-slate-400">{x.apps} apps · {x.goals} goals · OVR {x.ovrChange >= 0 ? '+' : ''}{x.ovrChange}{p.loan.brokenPromise ? <span className="block text-amber-300">Promise broken</span> : null}</span>
                  <Btn size="sm" variant="ghost" disabled={!rc.ok || squadFull} title={!rc.ok ? rc.reason : squadFull ? 'Squad is full' : ''} onClick={() => dispatch({ type: 'RECALL_LOAN', payload: { playerId: p.id } })}><Repeat className="h-3.5 w-3.5" /> Recall</Btn>
                </li>
              );
            })}
          </ul>
        )}
      </Panel>
    </div>
  );
}
