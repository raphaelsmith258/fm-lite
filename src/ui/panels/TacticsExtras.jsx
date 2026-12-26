// FM-Lite · ui/panels/TacticsExtras.jsx (2.27: styles, tactic slots, match plans, opposition instructions)
import { TACTIC_HELP } from '../../game/tacticsHelp.js';
import { useState } from 'react';
import { Crosshair, Layers, ListChecks, Palette, Plus, Trash2 } from 'lucide-react';
import { getUserClub } from '../../game/selectors.js';
import { OI_DEFS, PLAN_DO, PLAN_WHEN, STYLES, TACTIC_SLOTS, styleOf } from '../../game/engine/tactics.js';
import { gameDate } from '../../game/utils.js';
import { PlayerName } from './Features.jsx';
import { Btn, InfoTip, Panel } from '../primitives.jsx';

const sel = 'rounded-md border border-slate-700 bg-slate-950 px-2 py-1 text-[12.5px] text-slate-100';

export function StylesPanel({ state, dispatch, ui }) {
  const t = getUserClub(state).tactics;
  const cur = styleOf(t);
  return (
    <Panel title="Tactical style" icon={Palette} info={TACTIC_HELP.style} right={<span className="text-xs text-slate-400">{cur || 'Custom'}</span>}>
      <div className="grid grid-cols-2 gap-1.5" data-testid="styles">
        {Object.entries(STYLES).map(([k, st]) => (
          <button key={k} type="button" title={st.desc}
            onClick={() => { dispatch({ type: 'APPLY_STYLE', payload: { style: k } }); ui.notify(`${k}: ${st.desc} New settings take time to learn.`); }}
            className={`rounded-lg px-2.5 py-1.5 text-left ring-1 ring-inset transition ${cur === k ? 'bg-emerald-400/15 ring-emerald-400/35' : 'bg-white/[0.03] ring-white/[0.07] hover:bg-white/[0.07]'}`}>
            <span className={`block text-[12.5px] font-semibold ${cur === k ? 'text-emerald-200' : 'text-slate-100'}`}>{k}</span>
            <span className="block text-[11px] leading-snug text-slate-400">{st.desc}</span>
          </button>
        ))}
      </div>
      <p className="mt-2 text-[11px] text-slate-500">Sets mentality, pressing and all six team instructions. Tweak them afterwards as you like.</p>
    </Panel>
  );
}

export function TacticSlotsPanel({ state, dispatch, ui }) {
  const t = getUserClub(state).tactics;
  const slots = t.slots || {};
  const [naming, setNaming] = useState(null);
  const [name, setName] = useState('');
  return (
    <Panel title="Tactics" icon={Layers} info={TACTIC_HELP.slots}>
      <ul className="space-y-1.5" data-testid="tactic-slots">
        {TACTIC_SLOTS.map((k) => {
          const x = slots[k];
          const active = t.activeSlot === k && x && x.formation === t.formation && x.mentality === t.mentality;
          return (
            <li key={k} className={`rounded-lg px-2.5 py-2 ring-1 ring-inset ${active ? 'bg-sky-400/10 ring-sky-400/30' : 'bg-white/[0.03] ring-white/[0.06]'}`}>
              <div className="flex items-center gap-2">
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded bg-slate-800 text-[11px] font-bold text-slate-200">{k}</span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[13px] font-medium text-slate-100">{x ? x.name : 'Empty'}</span>
                  <span className="block text-[11px] text-slate-500">{x ? `${x.formation} · ${x.mentality} · saved ${gameDate(x.season, x.saved)}` : 'Save the current tactic here'}</span>
                </span>
                {x && <Btn size="sm" variant={active ? 'default' : 'primary'} onClick={() => { dispatch({ type: 'LOAD_TACTIC_SLOT', payload: { slot: k } }); ui.notify(`Switched to ${x.name}.`); }}>Use</Btn>}
                <Btn size="sm" variant="ghost" onClick={() => { setNaming(k); setName(x ? x.name : ''); }}>Save</Btn>
              </div>
              {naming === k && (
                <div className="mt-1.5 flex gap-1.5">
                  <input value={name} onChange={(e) => setName(e.target.value)} placeholder={`Tactic ${k}`} maxLength={24} className={`${sel} min-w-0 flex-1`} />
                  <Btn size="sm" variant="primary" onClick={() => { dispatch({ type: 'SAVE_TACTIC_SLOT', payload: { slot: k, name: name || `Tactic ${k}` } }); setNaming(null); ui.notify(`Saved as ${name || `Tactic ${k}`}.`); }}>Save here</Btn>
                </div>
              )}
            </li>
          );
        })}
      </ul>
      <p className="mt-2 text-[11px] text-slate-500">Saves formation, mentality, instructions, roles, player instructions and set pieces. The team remembers each part it has learned, so switching between tactics it knows costs nothing.</p>
    </Panel>
  );
}

export function MatchPlansPanel({ state, dispatch, ui }) {
  const t = getUserClub(state).tactics;
  const plans = t.plans || [];
  const save = (next) => dispatch({ type: 'SET_MATCH_PLANS', payload: { plans: next } });
  return (
    <Panel title="In-game plans" icon={ListChecks} info={TACTIC_HELP.matchPlans}>
      {plans.length === 0 && <p className="text-[12.5px] text-slate-400">No plans: your team plays the same way all match unless you change it live.</p>}
      <ul className="space-y-1.5" data-testid="plans">
        {plans.map((pl, i) => (
          <li key={i} className="flex flex-wrap items-center gap-1.5 rounded-lg bg-white/[0.03] px-2 py-1.5 ring-1 ring-inset ring-white/[0.06] text-[12.5px]">
            <select value={pl.when} onChange={(e) => save(plans.map((x, j) => (j === i ? { ...x, when: e.target.value } : x)))} className={sel}>{Object.entries(PLAN_WHEN).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
            <span className="text-slate-400">after</span>
            <select value={pl.from} onChange={(e) => save(plans.map((x, j) => (j === i ? { ...x, from: Number(e.target.value) } : x)))} className={sel}>{[45, 55, 60, 65, 70, 75, 80, 85].map((n) => <option key={n} value={n}>{n}'</option>)}</select>
            <select value={pl.do} onChange={(e) => save(plans.map((x, j) => (j === i ? { ...x, do: e.target.value } : x)))} className={sel}>{Object.entries(PLAN_DO).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</select>
            <button type="button" title="Remove" onClick={() => save(plans.filter((_, j) => j !== i))} className="ml-auto text-slate-500 hover:text-rose-300"><Trash2 className="h-3.5 w-3.5" /></button>
          </li>
        ))}
      </ul>
      {plans.length < 3 && (
        <Btn size="sm" className="mt-2" onClick={() => { save([...plans, plans.length === 0 ? { when: 'losing', from: 60, do: 'chase' } : { when: 'winningBy1', from: 75, do: 'hold' }]); ui.notify('Plan added.'); }}>
          <Plus className="h-3.5 w-3.5" /> Add a plan
        </Btn>
      )}
      <p className="mt-2 text-[11px] text-slate-500">Each plan kicks in once, when the score and the clock match, in quick sims too. Chasing a game brings goals at both ends; sitting on a lead invites pressure but closes the space.</p>
    </Panel>
  );
}

/** Opposition instructions against the next opponent's most dangerous players. */
export function OppositionInstructions({ state, rows, dispatch, ui }) {
  const t = getUserClub(state).tactics;
  const oi = t.oi || {};
  const threats = rows.filter((r) => r.role !== 'GK').sort((a, b) => b.rating - a.rating).slice(0, 5);
  return (
    <div data-testid="opp-instructions">
      <div className="mb-1 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400"><Crosshair className="h-3.5 w-3.5" /> Opposition instructions<InfoTip {...TACTIC_HELP.opposition} /></div>
      <ul className="space-y-1">
        {threats.map((r) => (
          <li key={r.p.id} className="flex items-center gap-2 text-[12.5px]">
            <span className="w-9 shrink-0 rounded bg-slate-800 px-1 py-0.5 text-center text-[10px] font-bold text-slate-300">{r.label}</span>
            <span className="min-w-0 flex-1 truncate"><PlayerName p={r.p} ui={ui} /></span>
            <select value={oi[r.p.id] || ''} title={oi[r.p.id] ? OI_DEFS[oi[r.p.id]].desc : 'No special treatment'}
              onChange={(e) => { dispatch({ type: 'SET_OPP_INSTRUCTION', payload: { playerId: r.p.id, kind: e.target.value || null } }); if (e.target.value) ui.notify(`${OI_DEFS[e.target.value].label}: ${OI_DEFS[e.target.value].desc}`); }}
              className={sel}>
              <option value="">Normal</option>
              {Object.entries(OI_DEFS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
            </select>
          </li>
        ))}
      </ul>
      <p className="mt-1 text-[11px] text-slate-500">Close down: fewer chances for him. Tackle hard: more again, but more fouls and cards. Double up: he barely gets a sniff, but space opens elsewhere.</p>
    </div>
  );
}
