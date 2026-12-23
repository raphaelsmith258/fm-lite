// FM-Lite · ui/screens/Board.jsx (2.23)
// Club → Board: confidence, the owner, the club's philosophy, season objectives, the long-term vision, requests and
// the history of board reviews.
import { useEffect, useRef, useState } from 'react';
import { AlertTriangle, Building, Compass, Crown, Flag, History, Landmark, MessageSquare, Target } from 'lucide-react';
import { boardMood } from '../../game/systems/competitions.js';
import { OWNERS, PHILOSOPHIES, REQUESTS, STATUS_TEXT, objectiveStatus, requestOutlook, ultimatumAt, upgradeOptions, visionProgress } from '../../game/systems/board.js';
import { formatMoney, ordinal } from '../../game/utils.js';
import { Btn, Panel } from '../primitives.jsx';

const STATUS_TONE = {
  on: 'bg-emerald-400/10 text-emerald-200 ring-emerald-400/25', met: 'bg-emerald-400/15 text-emerald-200 ring-emerald-400/30',
  exceeded: 'bg-amber-400/15 text-amber-200 ring-amber-400/30', risk: 'bg-amber-400/10 text-amber-200 ring-amber-400/25',
  behind: 'bg-rose-500/10 text-rose-200 ring-rose-400/25', missed: 'bg-rose-500/10 text-rose-200 ring-rose-400/25',
  achieved: 'bg-emerald-400/15 text-emerald-200 ring-emerald-400/30', failed: 'bg-rose-500/10 text-rose-200 ring-rose-400/25',
  active: 'bg-sky-400/10 text-sky-200 ring-sky-400/25', dropped: 'bg-white/[0.05] text-slate-400 ring-white/10',
};
const Pill = ({ status, text }) => <span className={`whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1 ring-inset ${STATUS_TONE[status]}`}>{text || STATUS_TEXT[status] || status}</span>;

function Meter({ value, max = 20, tone = 'bg-emerald-400' }) {
  return (
    <div className="flex items-center gap-2">
      <div className="h-1.5 w-24 overflow-hidden rounded-full bg-white/[0.07]"><div className={`h-full rounded-full ${tone}`} style={{ width: `${(value / max) * 100}%` }} /></div>
      <span className="text-[12px] tabular-nums text-slate-300">{value}/{max}</span>
    </div>
  );
}

export function BoardTab({ state, dispatch, ui }) {
  const b = state.board;
  const [facility, setFacility] = useState('');
  const [visionPick, setVisionPick] = useState('');
  // Answers to requests come back in state: show each new one once.
  const seen = useRef(b.lastAnswer ? b.lastAnswer.n : 0);
  useEffect(() => {
    const a = b.lastAnswer;
    if (a && a.n !== seen.current) { seen.current = a.n; ui.notify(a.ok ? a.text : `Refused: ${a.text}`, a.ok ? 'success' : undefined); }
  }, [b.lastAnswer, ui]);
  if (!b.owner || !b.objectives) return <Panel title="Board" icon={Landmark}><p className="text-sm text-slate-400">The board will set out its plans when the next day begins.</p></Panel>;

  const [mood, moodTone] = boardMood(b.confidence);
  const ult = state.manager && state.manager.ultimatum;
  const owner = b.owner;
  const active = b.vision.filter((v) => v.status === 'active');
  const past = b.vision.filter((v) => v.status !== 'active');
  const ups = upgradeOptions(state);
  const ask = (kind, extra = {}) => dispatch({ type: 'BOARD_REQUEST', payload: { kind, ...extra } });
  const barTone = b.confidence >= 65 ? 'from-emerald-400 to-lime-300' : b.confidence >= 45 ? 'from-sky-400 to-emerald-300' : b.confidence >= 25 ? 'from-amber-400 to-amber-300' : 'from-rose-500 to-rose-400';

  return (
    <div className="space-y-4" data-testid="board-page">
      <div className="grid gap-4 lg:grid-cols-3">
        <Panel title="Confidence" icon={Landmark}>
          <div className="flex items-baseline gap-2"><span className="text-[40px] font-semibold leading-none tabular-nums text-white">{b.confidence}</span><span className="text-slate-500">/100</span><span className={`ml-auto text-[15px] font-semibold ${moodTone}`}>{mood}</span></div>
          <div className="relative mt-3 h-2 rounded-full bg-white/[0.07]">
            <div className={`h-full rounded-full bg-gradient-to-r ${barTone}`} style={{ width: `${b.confidence}%` }} />
            <div className="absolute -top-1 h-4 w-0.5 bg-rose-400" style={{ left: `${ultimatumAt(state)}%` }} title="Ultimatum line" />
          </div>
          <p className="mt-2 text-[12px] text-slate-400">Below <span className="font-semibold text-rose-300">{ultimatumAt(state)}</span> the board issues an ultimatum. That line depends on the owner's patience.</p>
          {ult && <div className="mt-2 flex items-start gap-2 rounded-xl bg-rose-500/10 px-3 py-2 text-[12.5px] text-rose-100 ring-1 ring-inset ring-rose-400/25"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />Ultimatum: win {ult.needWins} of {ult.games} ({ult.wins} won, {ult.games - ult.played} to play).</div>}
        </Panel>
        <Panel title="Owner" icon={Crown}>
          <div className="text-[16px] font-semibold text-white">{owner.name}</div>
          <div className="text-[12.5px] text-slate-400">{owner.type} · since season {owner.since}</div>
          <p className="mt-1.5 text-[12.5px] text-slate-300">{OWNERS[owner.type].line}</p>
          <dl className="mt-2 space-y-1 text-[12.5px]">
            <div className="flex items-center justify-between"><dt className="text-slate-400">Wealth</dt><dd><Meter value={owner.wealth} tone="bg-amber-300" /></dd></div>
            <div className="flex items-center justify-between"><dt className="text-slate-400">Patience</dt><dd><Meter value={owner.patience} tone="bg-sky-300" /></dd></div>
          </dl>
        </Panel>
        <Panel title="Club philosophy" icon={Compass}>
          <ul className="space-y-2">
            {(b.philosophy || []).map((p) => (
              <li key={p} className="rounded-xl bg-white/[0.03] px-3 py-2 ring-1 ring-inset ring-white/[0.06]">
                <div className="text-[13.5px] font-semibold text-slate-100">{PHILOSOPHIES[p].label}</div>
                <div className="text-[12px] text-slate-400">{PHILOSOPHIES[p].desc}</div>
              </li>
            ))}
          </ul>
          <p className="mt-2 text-[11.5px] text-slate-500">The philosophy decides which objectives and long-term goals the board sets. A takeover can change it.</p>
        </Panel>
      </div>

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]">
        <Panel title={`Season ${state.calendar.season} objectives`} icon={Target}>
          <ul className="divide-y divide-white/[0.05]" data-testid="objectives">
            {b.objectives.list.map((o) => {
              const st = objectiveStatus(state, o);
              return (
                <li key={o.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2">
                  <span className="min-w-0 flex-1">
                    <span className="block text-[13.5px] font-medium text-slate-100">{o.label}</span>
                    <span className="block text-[12px] text-slate-400">{st.now}</span>
                  </span>
                  <span className="text-[11px] tracking-widest text-amber-300/80" title="Importance">{'●'.repeat(o.weight)}<span className="text-white/15">{'●'.repeat(3 - o.weight)}</span></span>
                  <Pill status={st.status} />
                </li>
              );
            })}
          </ul>
          <p className="mt-2 text-[11.5px] text-slate-500">The league target is judged in the end-of-season review. The others are graded too: missing an important one costs more, and a patient owner forgives more. The board meets every eight weeks to check progress.</p>
        </Panel>

        <Panel title="Long-term vision" icon={Flag}>
          <ul className="space-y-2" data-testid="vision">
            {active.map((v) => {
              const pr = visionProgress(state, v);
              const left = v.deadline - state.calendar.season;
              return (
                <li key={v.id} className="rounded-xl bg-white/[0.03] px-3 py-2 ring-1 ring-inset ring-white/[0.06]">
                  <div className="flex items-start gap-2"><span className="min-w-0 flex-1 text-[13.5px] font-medium text-slate-100">{v.label}</span><Pill status={pr.done ? 'met' : 'active'} text={pr.done ? 'On course' : left <= 0 ? 'This season' : `${left + 1} seasons left`} /></div>
                  <div className="mt-0.5 text-[12px] text-slate-400">{pr.now}</div>
                </li>
              );
            })}
          </ul>
          {past.length > 0 && (
            <div className="mt-3">
              <div className="text-[11px] font-semibold uppercase tracking-[0.12em] text-slate-500">Past goals</div>
              <ul className="mt-1 space-y-1">
                {past.slice(-5).reverse().map((v) => <li key={v.id} className="flex items-center gap-2 text-[12.5px]"><span className="min-w-0 flex-1 truncate text-slate-400">{v.label}</span><Pill status={v.status} text={v.status} /></li>)}
              </ul>
            </div>
          )}
          <p className="mt-2 text-[11.5px] text-slate-500">Achieving a goal raises confidence; failing one at its deadline costs more.</p>
        </Panel>
      </div>

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]">
        <Panel title="Requests" icon={MessageSquare}>
          <ul className="space-y-2" data-testid="requests">
            {Object.entries(REQUESTS).map(([k, r]) => {
              const out = requestOutlook(state, k);
              const extraOk = k === 'facility' ? !!facility : k === 'vision' ? !!visionPick : true;
              return (
                <li key={k} className="rounded-xl bg-white/[0.03] px-3 py-2.5 ring-1 ring-inset ring-white/[0.06]">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="min-w-0 flex-1">
                      <span className="block text-[13.5px] font-medium text-slate-100">{r.label}</span>
                      <span className="block text-[12px] text-slate-400">{r.desc}</span>
                    </span>
                    <Btn size="sm" variant={out.can && out.likely ? 'primary' : 'default'} disabled={!out.can || !extraOk}
                      onClick={() => ask(k, k === 'facility' ? { facility } : k === 'vision' ? { visionId: visionPick } : {})}>Ask</Btn>
                  </div>
                  {k === 'facility' && out.can && (
                    <select value={facility} onChange={(e) => setFacility(e.target.value)} className="mt-2 w-full rounded-md bg-black/30 px-2 py-1.5 text-[13px] text-white ring-1 ring-inset ring-white/10" data-testid="facility-select">
                      <option value="">Choose an upgrade…</option>
                      {ups.map((u) => <option key={u.id} value={u.id}>{u.label} · {formatMoney(u.cost)} (we pay {formatMoney(u.cost / 2)})</option>)}
                    </select>
                  )}
                  {k === 'vision' && out.can && (
                    <select value={visionPick} onChange={(e) => setVisionPick(e.target.value)} className="mt-2 w-full rounded-md bg-black/30 px-2 py-1.5 text-[13px] text-white ring-1 ring-inset ring-white/10">
                      <option value="">Choose a goal to drop…</option>
                      {active.map((v) => <option key={v.id} value={v.id}>{v.label}</option>)}
                    </select>
                  )}
                  <p className={`mt-1 text-[12px] ${!out.can ? 'text-slate-500' : out.likely ? 'text-emerald-300' : 'text-amber-300'}`}>{!out.can ? out.text : out.likely ? `Likely yes. ${out.text}` : `Likely no: ${out.text} Asking anyway costs 2 confidence.`}</p>
                </li>
              );
            })}
          </ul>
        </Panel>

        <Panel title="Board reviews" icon={History}>
          {!(b.reviews || []).length ? <p className="text-[13px] text-slate-400">No end-of-season reviews yet. The first comes at the end of this season.</p> : (
            <>
              <div className="flex h-24 items-end gap-1.5" data-testid="reviews-chart">
                {b.reviews.map((r) => (
                  <div key={r.season} className="flex flex-1 flex-col items-center gap-1">
                    <span className="text-[10.5px] tabular-nums text-slate-400">{r.after}</span>
                    <div className={`w-full max-w-[36px] rounded-t ${r.after >= 65 ? 'bg-emerald-400/70' : r.after >= 45 ? 'bg-sky-400/60' : r.after >= 25 ? 'bg-amber-400/70' : 'bg-rose-500/70'}`} style={{ height: `${Math.max(4, r.after * 0.6)}px` }} />
                    <span className="text-[10.5px] text-slate-500">S{r.season}</span>
                  </div>
                ))}
              </div>
              <ul className="mt-3 divide-y divide-white/[0.05]">
                {b.reviews.slice().reverse().map((r) => {
                  const met = r.graded.filter((g) => g.status === 'met' || g.status === 'exceeded').length;
                  return (
                    <li key={r.season} className="flex flex-wrap items-center gap-2 py-1.5 text-[12.5px]">
                      <span className="w-14 font-semibold text-slate-200">Season {r.season}</span>
                      <span className="min-w-0 flex-1 text-slate-400">Finished {ordinal(r.pos)}{r.target ? ` (target ${ordinal(r.target)})` : ''} · {met}/{r.graded.length} objectives met</span>
                      <span className="tabular-nums text-slate-300">{r.before} → <span className={r.after >= r.before ? 'text-emerald-300' : 'text-rose-300'}>{r.after}</span></span>
                    </li>
                  );
                })}
              </ul>
            </>
          )}
          {(b.trophies || []).length > 0 && <p className="mt-2 flex items-center gap-1.5 text-[12.5px] text-amber-200"><Building className="h-3.5 w-3.5" /> Trophies under this board: {b.trophies.map((t) => `S${t}`).join(', ')}</p>}
        </Panel>
      </div>
    </div>
  );
}
