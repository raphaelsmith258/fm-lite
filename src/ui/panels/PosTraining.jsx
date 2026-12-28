// FM-Lite · ui/panels/PosTraining.jsx
// 2.45: the "New position" cell in Training → Individual Development: pick a position to learn (with how hard it
// is and how many weeks it takes) or watch his progress.
import React from 'react';
import { X } from 'lucide-react';
import { DPOS, dposLabel } from '../../game/engine/tactics.js';
import { learnablePositions, positionSuggestions } from '../../game/systems/posTraining.js';

const tone = { Easy: 'text-emerald-300', Medium: 'text-amber-300', Hard: 'text-orange-300', 'Very hard': 'text-rose-300' };

export function PosTrainCell({ state, p, dispatch, wide = false }) {
  const set = (dpos) => dispatch({ type: 'SET_POS_TRAINING', payload: { playerId: p.id, dpos } });
  const t = p.posTrain;
  if (t) {
    const left = Math.max(0, Math.ceil(((100 - t.progress) / 100) * t.weeks));
    return (
      <div className={`flex items-center gap-2 ${wide ? 'w-full' : 'w-48'}`} data-testid="pos-train">
        <span className="shrink-0 rounded bg-sky-500/15 px-1.5 py-0.5 text-[11px] font-bold text-sky-200 ring-1 ring-sky-400/30">{dposLabel(t.dpos)}</span>
        <div className="min-w-0 flex-1">
          <div className="h-1.5 overflow-hidden rounded-full bg-slate-800"><div className="h-full rounded-full bg-sky-400" style={{ width: `${Math.round(t.progress)}%` }} /></div>
          <div className="mt-0.5 text-[10.5px] text-slate-400">{Math.round(t.progress)}% · ~{left} wk{left === 1 ? '' : 's'} left</div>
        </div>
        <button type="button" aria-label={`Stop ${p.name} learning ${dposLabel(t.dpos)}`} title="Stop" onClick={() => set(null)} className="rounded p-0.5 text-slate-500 hover:bg-slate-800 hover:text-rose-300"><X className="h-3.5 w-3.5" /></button>
      </div>
    );
  }
  const opts = learnablePositions(state, p);
  if (!opts.length) return <span className="text-xs text-slate-600">—</span>;
  return (
    <select value="" onChange={(e) => e.target.value && set(e.target.value)} aria-label={`New position for ${p.name}`}
      className={`${wide ? 'mt-2 w-full py-2 text-sm' : 'w-48 py-1 text-xs'} rounded-md border border-slate-700 bg-slate-950 px-2`}>
      <option value="">{wide ? 'Learn a new position…' : '— Learn a position —'}</option>
      {opts.map((o) => (
        <option key={o.dpos} value={o.dpos} className={tone[o.label]}>{dposLabel(o.dpos)} ({DPOS[o.dpos].name}) · {o.label} · {o.weeks} wks</option>
      ))}
    </select>
  );
}

/** Above the table: positions you're short of in this formation, and who could learn them. */
export function PosTrainSuggestions({ state, dispatch }) {
  const list = positionSuggestions(state);
  if (!list.length) return null;
  return (
    <div className="mb-3 space-y-1.5 rounded-lg border border-sky-500/20 bg-sky-500/[0.05] p-2.5" data-testid="pos-suggest">
      <div className="text-[11px] font-semibold uppercase tracking-wider text-sky-300/80">Assistant: positions you're short of</div>
      {list.map((x) => (
        <div key={x.dpos} className="flex flex-wrap items-center gap-2 text-[12.5px] text-slate-300">
          <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[11px] font-bold text-slate-100">{dposLabel(x.dpos)}</span>
          <span>{x.have.length ? `Only ${x.have.join(', ')} can play there.` : 'Nobody can play there.'} Train <b className="text-slate-100">{x.name}</b>? <span className={tone[x.label]}>{x.label}</span> · {x.weeks} weeks</span>
          <button type="button" className="ml-auto rounded-md bg-sky-500/20 px-2 py-0.5 text-[12px] font-semibold text-sky-200 ring-1 ring-sky-400/40 hover:bg-sky-500/30"
            onClick={() => dispatch({ type: 'SET_POS_TRAINING', payload: { playerId: x.playerId, dpos: x.dpos } })}>Start</button>
        </div>
      ))}
    </div>
  );
}
