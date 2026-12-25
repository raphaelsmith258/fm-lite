// FM-Lite · ui/screens/Review.jsx (2.34): the season review — shown once at the end of a season, then in the archive.
import { useState } from 'react';
import { ArrowDownRight, ArrowUpRight, BarChart3, Medal, ScrollText, Trophy, Wallet } from 'lucide-react';
import { formatMoney, ordinal } from '../../game/utils.js';
import { Btn, Modal, Panel, Segmented } from '../primitives.jsx';

const GRADE_TONE = { great: 'from-emerald-400/30 to-emerald-600/10 text-emerald-200 ring-emerald-400/30', good: 'from-lime-400/25 to-lime-600/10 text-lime-200 ring-lime-400/30', ok: 'from-sky-400/25 to-sky-600/10 text-sky-200 ring-sky-400/30', meh: 'from-amber-400/25 to-amber-600/10 text-amber-200 ring-amber-400/30', bad: 'from-rose-400/30 to-rose-600/10 text-rose-200 ring-rose-400/30' };

export function SeasonReviewModal({ state, dispatch, ui }) {
  const r = (state.reviews || []).find((x) => x.season === state.reviewPending);
  if (!r) return null;
  return (
    <Modal title={`Season ${r.season} review`} onClose={() => dispatch({ type: 'CLOSE_REVIEW' })} wide="xl">
      <ReviewBody r={r} state={state} ui={ui} onPlayer={(id) => { dispatch({ type: 'CLOSE_REVIEW' }); ui.openPlayer(id); }} />
      <div className="mt-4 flex items-center justify-end gap-2">
        <span className="text-[12px] text-slate-500">You can read this again any time in Portal → Season Review.</span>
        <Btn variant="primary" onClick={() => dispatch({ type: 'CLOSE_REVIEW' })}>On to the awards</Btn>
      </div>
    </Modal>
  );
}

export function ReviewTab({ state, ui }) {
  const list = state.reviews || [];
  const [season, setSeason] = useState(list[0] ? list[0].season : null);
  const r = list.find((x) => x.season === season) || list[0];
  if (!r) return <Panel title="Season review" icon={ScrollText}><p className="text-sm text-slate-400">Your first season review appears here when the season ends: final position against the board's target, the league journey, your players of the season, finances and more.</p></Panel>;
  return (
    <div className="space-y-3">
      {list.length > 1 && <Segmented size="sm" options={list.map((x) => `S${x.season}`)} value={`S${r.season}`} onChange={(v) => setSeason(Number(v.slice(1)))} />}
      <Panel title={`Season ${r.season} review · ${r.club}`} icon={ScrollText}><ReviewBody r={r} state={state} ui={ui} onPlayer={(id) => ui.openPlayer(id)} /></Panel>
    </div>
  );
}

function ReviewBody({ r, state, onPlayer }) {
  const v = r.verdict || { grade: '—', tone: 'ok', text: '' };
  return (
    <div className="space-y-4" data-testid="season-review">
      {/* hero */}
      <div className="flex flex-wrap items-center gap-4 rounded-2xl bg-white/[0.03] p-4 ring-1 ring-inset ring-white/[0.06]">
        <div className={`flex h-20 w-20 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br text-4xl font-black ring-1 ${GRADE_TONE[v.tone] || GRADE_TONE.ok}`}>{v.grade}</div>
        <div className="min-w-0 flex-1">
          <div className="text-[11px] uppercase tracking-[0.14em] text-slate-500">{r.club} · {r.divisionName}</div>
          <div className="text-2xl font-black text-slate-100">{ordinal(r.pos)} of {r.teams}{r.movement === 'promoted' ? ' · Promoted' : r.movement === 'relegated' ? ' · Relegated' : ''}</div>
          <div className="text-[13.5px] text-slate-300">{v.text}</div>
          {(r.headlines || []).length > 0 && <div className="mt-2 flex flex-wrap gap-1.5">{r.headlines.map((h) => <span key={h} className="rounded-full bg-white/[0.06] px-2.5 py-0.5 text-[11.5px] text-slate-200">{h}</span>)}</div>}
        </div>
        <div className="grid grid-cols-4 gap-x-4 gap-y-0.5 text-center tabular-nums">
          {[['W', r.record.w], ['D', r.record.d], ['L', r.record.l], ['Pts', r.record.pts]].map(([k, n]) => <div key={k}><div className="text-[10.5px] uppercase text-slate-500">{k}</div><div className="text-lg font-bold text-slate-100">{n}</div></div>)}
          <div className="col-span-4 text-[11.5px] text-slate-400">Goals {r.record.gf}–{r.record.ga}{r.cup ? ` · Cup: ${r.cup}` : ''}</div>
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Block title="League journey" icon={BarChart3}>
          <Journey path={r.path} target={r.target} teams={r.teams} />
          <div className="mt-2 flex flex-wrap gap-1">{(r.form || []).map((x, i) => <span key={i} className={`flex h-5 w-5 items-center justify-center rounded text-[10.5px] font-bold ${x === 'W' ? 'bg-emerald-500/25 text-emerald-200' : x === 'L' ? 'bg-rose-500/25 text-rose-200' : 'bg-slate-500/25 text-slate-200'}`}>{x}</span>)}<span className="ml-1 self-center text-[11px] text-slate-500">last 10 league games</span></div>
          <div className="mt-2 grid grid-cols-2 gap-2 text-[12.5px]">
            {r.bestWin && <div className="rounded-lg bg-emerald-500/[0.07] px-2.5 py-1.5 ring-1 ring-inset ring-emerald-400/20"><div className="text-[10.5px] uppercase text-emerald-300/80">Best win</div><div className="text-slate-100">{r.bestWin.gf}–{r.bestWin.ga} {r.bestWin.home ? 'vs' : 'at'} {r.bestWin.opp}</div></div>}
            {r.worst && <div className="rounded-lg bg-rose-500/[0.07] px-2.5 py-1.5 ring-1 ring-inset ring-rose-400/20"><div className="text-[10.5px] uppercase text-rose-300/80">Worst defeat</div><div className="text-slate-100">{r.worst.gf}–{r.worst.ga} {r.worst.home ? 'vs' : 'at'} {r.worst.opp}</div></div>}
          </div>
        </Block>
        <Block title="Month by month" icon={BarChart3}>
          <Months months={r.months} />
          <p className="mt-1 text-[11.5px] text-slate-500">Longest unbeaten run: {r.unbeaten} league games · best winning run: {r.winStreak}.</p>
        </Block>
      </div>

      <Block title="Players of the season" icon={Medal}>
        <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
          {[['Player of the Season', 'pots'], ['Top scorer', 'scorer'], ['Top creator', 'creator'], ['Young player', 'young'], ['Signing of the season', 'signing'], ['Most improved', 'improver'], ['Goalkeeper', 'gk'], ['Ever-present', 'ever']].map(([title, k]) => {
            const e = r.players[k];
            return (
              <div key={k} className={`rounded-xl p-2.5 ring-1 ring-inset ${k === 'pots' ? 'bg-amber-500/[0.08] ring-amber-400/25' : 'bg-white/[0.03] ring-white/[0.06]'}`}>
                <div className="text-[10.5px] uppercase tracking-wider text-slate-500">{title}</div>
                {e ? (<>
                  {state.players[e.pid] ? <button type="button" className="text-left text-[14px] font-semibold text-slate-100 hover:text-emerald-300" onClick={() => onPlayer(e.pid)}>{e.name}</button> : <div className="text-[14px] font-semibold text-slate-100">{e.name}</div>}
                  <div className="text-[11.5px] text-slate-400">{e.position} · {e.age} · {e.stat}</div>
                </>) : <div className="text-[12.5px] text-slate-500">Nobody qualified</div>}
              </div>
            );
          })}
        </div>
        {(r.awards || []).length > 0 && <div className="mt-2 flex flex-wrap items-center gap-2 text-[12.5px]"><Trophy className="h-4 w-4 text-amber-300" />{r.awards.map((a, i) => <span key={i} className="rounded bg-amber-500/10 px-2 py-0.5 text-amber-100">{a.title}: {a.name}</span>)}</div>}
      </Block>

      <div className="grid gap-4 lg:grid-cols-2">
        <Block title="Off the pitch" icon={Wallet}>
          {r.finance && (
            <div className="grid grid-cols-3 gap-2 text-[12.5px] tabular-nums">
              <Stat label="Income" value={formatMoney(r.finance.income)} />
              <Stat label="Spending" value={formatMoney(r.finance.spend)} />
              <Stat label="Balance change" value={`${r.finance.change >= 0 ? '+' : '-'}${formatMoney(Math.abs(r.finance.change))}`} tone={r.finance.change >= 0 ? 'text-emerald-300' : 'text-rose-300'} />
            </div>
          )}
          <div className="mt-2 space-y-1 text-[12.5px]">
            {r.end && [['Board confidence', r.start.conf, r.end.conf], ['Fan mood', r.start.fans, r.end.fans], ['Your reputation', Math.round(r.start.rep), Math.round(r.end.rep)], ['Club reputation', r.start.clubRep, r.end.clubRep]].map(([k, a, b]) => (
              <div key={k} className="flex items-center gap-2">
                <span className="w-36 text-slate-400">{k}</span><span className="tabular-nums text-slate-300">{a}</span><span className="text-slate-600">→</span><span className="tabular-nums font-semibold text-slate-100">{b}</span>
                {b !== a && <span className={`flex items-center text-[11.5px] ${b > a ? 'text-emerald-300' : 'text-rose-300'}`}>{b > a ? <ArrowUpRight className="h-3.5 w-3.5" /> : <ArrowDownRight className="h-3.5 w-3.5" />}{Math.abs(b - a)}</span>}
              </div>
            ))}
          </div>
        </Block>
        <Block title="Transfers" icon={Wallet}>
          {!r.transfers.in.length && !r.transfers.out.length ? <p className="text-[12.5px] text-slate-500">No permanent transfers this season.</p> : (
            <div className="grid grid-cols-2 gap-3 text-[12.5px]">
              <div><div className="mb-1 text-[10.5px] uppercase text-slate-500">In · {formatMoney(r.transfers.spent)}</div>{r.transfers.in.map((m, i) => <div key={i} className="truncate text-slate-200">{m.name} <span className="text-slate-500">from {m.other}, {m.fee ? formatMoney(m.fee) : 'free'}</span></div>)}{!r.transfers.in.length && <div className="text-slate-500">None</div>}</div>
              <div><div className="mb-1 text-[10.5px] uppercase text-slate-500">Out · {formatMoney(r.transfers.received)}</div>{r.transfers.out.map((m, i) => <div key={i} className="truncate text-slate-200">{m.name} <span className="text-slate-500">to {m.other}, {m.fee ? formatMoney(m.fee) : 'free'}</span></div>)}{!r.transfers.out.length && <div className="text-slate-500">None</div>}</div>
            </div>
          )}
          {(r.transfers.in.length > 0 || r.transfers.out.length > 0) && <p className="mt-2 text-[12px] text-slate-400">Net: {r.transfers.received - r.transfers.spent >= 0 ? 'profit' : 'spend'} of {formatMoney(Math.abs(r.transfers.received - r.transfers.spent))}.</p>}
        </Block>
      </div>
    </div>
  );
}

const Block = ({ title, icon: Icon, children }) => (
  <div className="rounded-2xl bg-white/[0.02] p-3 ring-1 ring-inset ring-white/[0.06]">
    <div className="mb-2 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.12em] text-slate-400"><Icon className="h-3.5 w-3.5" />{title}</div>
    {children}
  </div>
);
const Stat = ({ label, value, tone = 'text-slate-100' }) => <div className="rounded-lg bg-white/[0.03] px-2.5 py-1.5 ring-1 ring-inset ring-white/[0.06]"><div className="text-[10.5px] uppercase text-slate-500">{label}</div><div className={`font-semibold ${tone}`}>{value}</div></div>;

function Journey({ path, target, teams }) {
  if (!path || path.length < 2) return <p className="text-[12.5px] text-slate-500">Not enough league games to draw the journey.</p>;
  const W = 460; const H = 130; const pad = 18;
  const x = (i) => pad + (i / (path.length - 1)) * (W - pad * 2);
  const y = (pos) => pad + ((pos - 1) / Math.max(1, teams - 1)) * (H - pad * 2);
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full" data-testid="review-journey">
      {[1, Math.ceil(teams / 2), teams].map((p) => <g key={p}><line x1={pad} x2={W - pad} y1={y(p)} y2={y(p)} stroke="#1e293b" /><text x={4} y={y(p) + 3} fontSize="9" fill="#64748b">{p}</text></g>)}
      {target && <g><line x1={pad} x2={W - pad} y1={y(target)} y2={y(target)} stroke="#fbbf24" strokeDasharray="4 4" strokeOpacity="0.6" /><text x={W - pad} y={y(target) - 4} fontSize="9" fill="#fbbf24" textAnchor="end">board target</text></g>}
      <polyline points={path.map((p, i) => `${x(i)},${y(p)}`).join(' ')} fill="none" stroke="#34d399" strokeWidth="2.5" strokeLinejoin="round" />
      <circle cx={x(path.length - 1)} cy={y(path[path.length - 1])} r="4" fill="#34d399" />
    </svg>
  );
}

function Months({ months }) {
  if (!months || !months.length) return <p className="text-[12.5px] text-slate-500">No games.</p>;
  const max = Math.max(...months.map((m) => m.w + m.d + m.l));
  return (
    <div className="flex items-end gap-2 pt-2" style={{ height: 150 }} data-testid="review-months">
      {months.map((m, i) => {
        const n = m.w + m.d + m.l;
        const h = (k) => `${(k / max) * 96}px`;
        return (
          <div key={i} className="flex flex-1 flex-col items-center gap-1" title={`${m.month}: ${m.w}W ${m.d}D ${m.l}L, goals ${m.gf}-${m.ga}`}>
            <div className="flex w-full max-w-[34px] flex-col-reverse overflow-hidden rounded">
              <div className="bg-emerald-400/80" style={{ height: h(m.w) }} />
              <div className="bg-slate-400/60" style={{ height: h(m.d) }} />
              <div className="bg-rose-400/80" style={{ height: h(m.l) }} />
            </div>
            <span className="text-[10.5px] text-slate-400">{m.month}</span>
            <span className="text-[10px] tabular-nums text-slate-500">{n ? `${Math.round((m.w / n) * 100)}%` : ''}</span>
          </div>
        );
      })}
    </div>
  );
}
