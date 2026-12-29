// FM-Lite · ui/panels/Lifecycle.jsx (2.30): career arc on the profile, retirements archive, ex-player badge.
import { pl } from '../../game/plural.js';
import { Hourglass, Sunset } from 'lucide-react';
import { CURVES, arcText, curveOf, projectCareer } from '../../game/systems/lifecycle.js';
import { Panel } from '../primitives.jsx';

const CURVE_TONE = { early: 'bg-sky-500/15 text-sky-200', standard: 'bg-slate-500/15 text-slate-200', late: 'bg-emerald-500/15 text-emerald-200' };

export function CareerArc({ state, p, revealed }) {
  const c = curveOf(p);
  const proj = projectCareer(p, 4);
  const season = state.calendar.season;
  const r = p.retiring && p.retiring.season === season ? p.retiring : null;
  return (
    <div className="mb-4 rounded-xl bg-white/[0.03] p-3 ring-1 ring-inset ring-white/[0.06]" data-testid="career-arc">
      <div className="mb-1.5 flex flex-wrap items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.12em] text-slate-400">
        <Hourglass className="h-3.5 w-3.5" /> Career arc
        {revealed
          ? <span title={CURVES[c].desc} className={`rounded px-1.5 py-px text-[10.5px] normal-case tracking-normal ${CURVE_TONE[c]}`}>{CURVES[c].label}</span>
          : <span className="rounded bg-slate-700/40 px-1.5 py-px text-[10.5px] normal-case tracking-normal text-slate-400">Curve unknown: scout him</span>}
        {r && <span className="rounded bg-amber-400/15 px-1.5 py-px text-[10.5px] normal-case tracking-normal text-amber-200">{r.status === 'stays' ? 'Playing on for one more season' : r.status === 'thinking' ? 'Thinking about retiring' : 'Retiring this summer'}</span>}
      </div>
      {revealed ? (
        <>
          <p className="text-[13px] text-slate-200">{arcText(p)} <span className="text-slate-400">{CURVES[c].desc}</span></p>
          <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[12px] tabular-nums">
            <span className="text-slate-400">Projection:</span>
            <span className="rounded bg-white/[0.06] px-1.5 py-0.5 font-semibold text-slate-100">{p.ovr} now</span>
            {proj.map((x) => <span key={x.age} className={`rounded px-1.5 py-0.5 ${x.ovr > p.ovr ? 'bg-emerald-500/10 text-emerald-200' : x.ovr < p.ovr ? 'bg-rose-500/10 text-rose-200' : 'bg-white/[0.04] text-slate-300'}`}>{x.ovr} at {x.age}</span>)}
          </div>
          {(p.reassessed || []).length > 0 && <p className="mt-1.5 text-[12px] text-slate-400">Potential reassessed: {p.reassessed.map((x) => `${x.delta > 0 ? '+' : ''}${x.delta} (S${x.season})`).join(', ')}.</p>}
        </>
      ) : <p className="text-[12.5px] text-slate-400">Your scouts need to know him better to judge how his career will go.</p>}
    </div>
  );
}

export function RetirementsPanel({ state }) {
  const list = (state.lifecycle && state.lifecycle.retired) || [];
  const mine = list.filter((e) => e.user);
  const league = list.filter((e) => !e.user).slice(0, 8);
  const Row = ({ e }) => (
    <li className="flex items-baseline gap-2 py-1 text-[13px]">
      <span className="font-semibold text-slate-100">{e.name}</span>
      <span className="text-[11.5px] text-slate-400">{e.position} · {e.club} · retired S{e.season} at {e.age}</span>
      <span className="ml-auto text-[11.5px] tabular-nums text-slate-300">{e.apps ? `${e.apps} ${pl(e.apps, 'apps')} · ${e.goals} ${pl(e.goals, 'goals')}` : ''}{e.honours ? ` · ${e.honours} honours` : ''}{e.farewell ? ' · farewell' : ''}</span>
    </li>
  );
  return (
    <Panel title="Retirements" icon={Sunset}>
      {!list.length ? <p className="text-sm text-slate-400">No one has retired yet. Your veterans tell you at the halfway point of a season if they are thinking about it.</p> : (
        <div className="grid gap-4 md:grid-cols-2">
          <div><div className="mb-1 text-[11px] font-semibold uppercase tracking-wider text-slate-400">Our players</div>{mine.length ? <ul>{mine.map((e, i) => <Row key={i} e={e} />)}</ul> : <p className="text-[12.5px] text-slate-500">None yet.</p>}</div>
          <div><div className="mb-1 text-[11px] font-semibold uppercase tracking-wider text-slate-400">Around the leagues</div>{league.length ? <ul>{league.map((e, i) => <Row key={i} e={e} />)}</ul> : <p className="text-[12.5px] text-slate-500">No notable names yet.</p>}</div>
        </div>
      )}
    </Panel>
  );
}
