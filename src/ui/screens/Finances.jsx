// FM-Lite · ui/screens/Finances.jsx (2.20)
// Club → Finances: balance and projection, monthly income and spending, sponsorship, wage budget, bank loans.
import { M } from '../../game/moneyScale.js';
import { useState } from 'react';
import { BadgeDollarSign, Banknote, BarChart3, Handshake, Landmark, Wallet } from 'lucide-react';
import { getUserClub } from '../../game/selectors.js';
import { CATS, INCOME_CATS, MONEY, SLOTS, loanLimit, loanRate, merchWeekly, payoffAmount, projectedSeasonEnd, tvMonthly, userWageBill } from '../../game/systems/money.js';
import { formatMoney, gameDate, round1k } from '../../game/utils.js';
import { Btn, Panel } from '../primitives.jsx';

const sign = (v) => `${v >= 0 ? '+' : '-'}${formatMoney(Math.abs(v))}`;
const tone = (v) => (v > 0 ? 'text-emerald-300' : v < 0 ? 'text-rose-300' : 'text-slate-400');
const input = 'w-full rounded-lg bg-black/30 px-2.5 py-1.5 text-sm tabular-nums ring-1 ring-inset ring-white/10 focus:outline-none focus:ring-emerald-400/50';

function Tile({ label, value, sub, valueTone = 'text-slate-100', children }) {
  return (
    <div className="rounded-xl bg-white/[0.03] px-3 py-2.5 ring-1 ring-inset ring-white/[0.06]">
      <div className="text-[11px] font-medium uppercase tracking-[0.08em] text-slate-500">{label}</div>
      <div className={`text-lg font-semibold tabular-nums ${valueTone}`}>{value}</div>
      {sub && <div className="text-[11px] text-slate-500">{sub}</div>}
      {children}
    </div>
  );
}

function MonthChart({ months }) {
  const max = Math.max(1, ...months.flatMap((m) => [m.income, m.spend]));
  return (
    <div className="flex h-44 items-end gap-3 overflow-x-auto pb-1" data-testid="finance-chart">
      {months.map((m, i) => (
        <div key={i} className="flex min-w-[54px] max-w-[96px] flex-1 flex-col items-center gap-1">
          <div className="flex h-32 w-full items-end justify-center gap-1">
            <div className="w-1/3 rounded-t bg-emerald-400/80" style={{ height: `${(m.income / max) * 100}%` }} title={`Income ${formatMoney(m.income)}`} />
            <div className="w-1/3 rounded-t bg-rose-400/80" style={{ height: `${(m.spend / max) * 100}%` }} title={`Spending ${formatMoney(m.spend)}`} />
          </div>
          <div className={`text-[11px] font-semibold tabular-nums ${tone(m.income - m.spend)}`}>{sign(m.income - m.spend)}</div>
          <div className="text-[10px] text-slate-500">{m.label}</div>
        </div>
      ))}
    </div>
  );
}

export function FinancesTab({ state, dispatch, ui }) {
  const m = state.money;
  const club = getUserClub(state);
  const [wb, setWb] = useState(() => (m ? m.wageBudget : 0));
  const [loanAmt, setLoanAmt] = useState(() => M(500000));
  const [loanWeeks, setLoanWeeks] = useState(52);
  if (!m) return <Panel title="Finances" icon={Wallet}><p className="text-sm text-slate-400">Finances appear once the season is under way.</p></Panel>;
  const bill = userWageBill(state);
  const room = m.wageBudget - bill;
  const proj = projectedSeasonEnd(state);
  const debt = m.loans.reduce((t, l) => t + l.weekly * l.weeksLeft, 0);
  const cur = m.month.cats;
  const trading = Object.entries(cur).filter(([k]) => k !== 'bank').map(([, v]) => v);
  const curRec = { label: 'Now', income: trading.filter((v) => v > 0).reduce((t, v) => t + v, 0), spend: -trading.filter((v) => v < 0).reduce((t, v) => t + v, 0) };
  const months = [...m.history.slice(-7).map((h) => ({ label: `S${h.season} M${h.n}`, income: h.income, spend: h.spend })), curRec];
  const last = m.history[m.history.length - 1];
  const rows = Object.keys(CATS).filter((k) => (cur[k] || 0) !== 0 || (last && (last.cats[k] || 0) !== 0));
  const lr = m.lastResult;
  return (
    <div className="space-y-4" data-testid="finances">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Tile label="Balance" value={formatMoney(club.budget)} valueTone={club.budget < 0 ? 'text-rose-300' : 'text-slate-100'} sub={proj != null ? `Projected end of season: ${formatMoney(proj)}` : 'Projection after the first week'} />
        <Tile label="Wage bill" value={`${formatMoney(bill)}/wk`} sub={`Budget ${formatMoney(m.wageBudget)}/wk · ${room >= 0 ? `${formatMoney(room)} free` : `${formatMoney(-room)} over`}`} valueTone={room < 0 ? 'text-rose-300' : 'text-slate-100'}>
          <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-white/[0.07]"><div className={`h-full rounded-full ${room < 0 ? 'bg-rose-500' : bill / m.wageBudget > 0.9 ? 'bg-amber-400' : 'bg-emerald-400'}`} style={{ width: `${Math.min(100, (bill / Math.max(1, m.wageBudget)) * 100)}%` }} /></div>
        </Tile>
        <Tile label="This month so far" value={sign(curRec.income - curRec.spend)} valueTone={tone(curRec.income - curRec.spend)} sub={`Since ${gameDate(state.calendar.season, m.month.startDay)} · TV and sponsors pay at month end`} />
        <Tile label="Bank debt" value={formatMoney(debt)} valueTone={debt ? 'text-amber-300' : 'text-slate-100'} sub={m.loans.length ? `${formatMoney(m.loans.reduce((t, l) => t + l.weekly, 0))}/wk repayments` : 'No loans'} />
      </div>

      <div className="grid gap-4 lg:grid-cols-5">
        <Panel title="Income and spending by month" icon={BarChart3} className="lg:col-span-3">
          <MonthChart months={months} />
          <div className="mt-2 flex gap-4 text-[11px] text-slate-500"><span className="flex items-center gap-1"><span className="h-2 w-2 rounded-sm bg-emerald-400/80" />Income</span><span className="flex items-center gap-1"><span className="h-2 w-2 rounded-sm bg-rose-400/80" />Spending</span><span>Bank loans are left out.</span></div>
        </Panel>
        <Panel title="Where the money goes" icon={Banknote} className="lg:col-span-2" bodyClass="p-0">
          <table className="w-full text-sm" data-testid="finance-cats">
            <thead><tr className="border-b border-white/[0.06] text-left text-[11px] uppercase tracking-wider text-slate-500"><th className="px-4 py-2">Category</th><th className="px-2 py-2 text-right">This month</th><th className="px-4 py-2 text-right">Last month</th></tr></thead>
            <tbody>
              {rows.length === 0 ? <tr><td colSpan={3} className="px-4 py-6 text-center text-[13px] text-slate-500">Nothing yet this month.</td></tr> : rows.map((k) => (
                <tr key={k} className="border-b border-white/[0.04]">
                  <td className="px-4 py-1.5 text-slate-300">{CATS[k]}{INCOME_CATS.includes(k) ? '' : ''}</td>
                  <td className={`px-2 py-1.5 text-right tabular-nums ${tone(cur[k] || 0)}`}>{cur[k] ? sign(cur[k]) : '–'}</td>
                  <td className={`px-4 py-1.5 text-right tabular-nums ${tone(last ? last.cats[k] || 0 : 0)}`}>{last && last.cats[k] ? sign(last.cats[k]) : '–'}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="px-4 py-2 text-[11px] text-slate-500">Expected each month: TV {formatMoney(tvMonthly(state))}, merchandise about {formatMoney(merchWeekly(state) * 4)} (it grows with form and a star player). Matchday costs are {Math.round(MONEY.MATCHDAY_COST * 100)}% of each home gate.</p>
        </Panel>
      </div>

      <Panel title="Sponsorship" icon={Handshake}>
        <div className="grid gap-3 md:grid-cols-2">
          {Object.entries(SLOTS).map(([slot, name]) => {
            const sp = m.sponsors[slot];
            const offers = m.offers.filter((o) => o.slot === slot);
            return (
              <div key={slot} className="rounded-xl bg-white/[0.03] p-3 ring-1 ring-inset ring-white/[0.06]" data-testid={`sponsor-${slot}`}>
                <div className="mb-2 text-[11px] font-semibold uppercase tracking-[0.12em] text-slate-400">{name}</div>
                {sp ? (
                  <div>
                    <div className="text-base font-semibold text-white">{sp.brand}</div>
                    <div className="text-[13px] text-slate-300">{formatMoney(sp.monthly)}/month{sp.perWin ? ` + ${formatMoney(sp.perWin)} per league win` : ''}{sp.titleBonus ? ` + ${formatMoney(sp.titleBonus)} for the title` : ''}</div>
                    <div className="text-[11px] text-slate-500">{sp.kind} · {sp.seasonsLeft} season{sp.seasonsLeft === 1 ? '' : 's'} left</div>
                  </div>
                ) : offers.length === 0 ? <p className="text-[13px] text-slate-500">No offers right now. New ones arrive at the start of next season.</p> : (
                  <ul className="space-y-2">
                    {offers.map((o) => (
                      <li key={o.id} className="flex items-center gap-3 rounded-lg bg-black/20 px-3 py-2 ring-1 ring-inset ring-white/[0.05]">
                        <span className="min-w-0 flex-1">
                          <span className="block text-[13.5px] font-medium text-slate-100">{o.brand} <span className="text-[11px] font-normal text-slate-500">· {o.kind}</span></span>
                          <span className="block text-[12px] text-slate-400">{formatMoney(o.monthly)}/month{o.perWin ? ` + ${formatMoney(o.perWin)}/win` : ''}{o.titleBonus ? ` + ${formatMoney(o.titleBonus)} title bonus` : ''} · {o.seasons} season{o.seasons > 1 ? 's' : ''}</span>
                        </span>
                        <Btn size="sm" variant="primary" onClick={() => { dispatch({ type: 'SIGN_SPONSOR', payload: { offerId: o.id } }); ui.notify(`${o.brand} signed as our ${name.toLowerCase()}.`, 'success'); }}>Sign</Btn>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            );
          })}
        </div>
        <p className="mt-2 text-[11px] text-slate-500">Big money pays most for one season. Performance deals pay less up front but reward wins and titles. Long-term deals lock in steady money for three seasons, even if things go wrong.</p>
      </Panel>

      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="Wage budget" icon={BadgeDollarSign}>
          <p className="text-[13px] text-slate-300">The board allows {formatMoney(m.wageBudget)}/wk. Our bill is {formatMoney(bill)}/wk{room < 0 ? `, which is ${formatMoney(-room)} over` : `, leaving ${formatMoney(room)} for new wages`}. Signings, renewals and loans that would break it are blocked.</p>
          <div className="mt-3 flex items-end gap-2">
            <label className="flex-1"><span className="mb-1 block text-[11px] font-semibold uppercase tracking-[0.12em] text-slate-400">Ask for (per week)</span>
              <input type="number" inputMode="numeric" min={0} step={M(1000)} value={wb} onChange={(e) => setWb(Math.max(0, Number(e.target.value) || 0))} className={input} /></label>
            <Btn onClick={() => dispatch({ type: 'SET_WAGE_BUDGET', payload: { weekly: wb } })}>Ask the board</Btn>
          </div>
          <p className="mt-2 text-[11px] text-slate-500">The board approves a rise only if the club could carry a year of it with half its balance. It resets each season: higher if the books are healthy.</p>
          {lr && /wage budget|board|below our current/i.test(lr.text) && <p className={`mt-2 text-[12.5px] ${lr.ok ? 'text-emerald-300' : 'text-amber-300'}`} data-testid="finance-result">{lr.text}</p>}
        </Panel>
        <Panel title="Bank loans" icon={Landmark}>
          {m.loans.length > 0 && (
            <ul className="mb-3 space-y-1.5">
              {m.loans.map((l) => (
                <li key={l.id} className="flex flex-wrap items-center gap-2 rounded-lg bg-black/20 px-3 py-2 text-[13px] ring-1 ring-inset ring-white/[0.05]">
                  <span className="flex-1 text-slate-200">{formatMoney(l.amount)} at {Math.round(l.rate * 100)}% · {formatMoney(l.weekly)}/wk · {l.weeksLeft} weeks left</span>
                  <Btn size="sm" disabled={club.budget < payoffAmount(l)} onClick={() => dispatch({ type: 'REPAY_BANK_LOAN', payload: { loanId: l.id } })}>Pay off {formatMoney(payoffAmount(l))}</Btn>
                </li>
              ))}
            </ul>
          )}
          <div className="grid grid-cols-3 items-end gap-2">
            <label className="col-span-1"><span className="mb-1 block text-[11px] font-semibold uppercase tracking-[0.12em] text-slate-400">Amount</span>
              <input type="number" inputMode="numeric" min={0} step={M(50000)} value={loanAmt} onChange={(e) => setLoanAmt(Math.max(0, Number(e.target.value) || 0))} className={input} /></label>
            <label><span className="mb-1 block text-[11px] font-semibold uppercase tracking-[0.12em] text-slate-400">Repay over</span>
              <select value={loanWeeks} onChange={(e) => setLoanWeeks(Number(e.target.value))} className={input}>{MONEY.LOAN_TERMS.map((w) => <option key={w} value={w}>{w / 4.33 < 13 ? `${Math.round(w / 4.33)} months` : `${w / 52} years`}</option>)}</select></label>
            <Btn variant="primary" disabled={loanAmt <= 0 || loanAmt > loanLimit(state)} onClick={() => dispatch({ type: 'TAKE_BANK_LOAN', payload: { amount: loanAmt, weeks: loanWeeks } })}>Borrow</Btn>
          </div>
          <p className="mt-2 text-[12px] text-slate-400">Limit {formatMoney(loanLimit(state))} · {Math.round(loanRate(state) * 100)}% a year{club.budget < 0 ? ' (higher while we\'re in the red)' : ''} · repayments about {formatMoney(Math.ceil(round1k(loanAmt) * (1 + loanRate(state) * (loanWeeks / 52)) / loanWeeks))}/wk</p>
          {lr && /loan|borrow|bank|repaid/i.test(lr.text) && <p className={`mt-2 text-[12.5px] ${lr.ok ? 'text-emerald-300' : 'text-amber-300'}`}>{lr.text}</p>}
        </Panel>
      </div>
    </div>
  );
}
