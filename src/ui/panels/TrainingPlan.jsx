// FM-Lite · ui/panels/TrainingPlan.jsx (2.21)
// The weekly plan (five sessions + intensity), match preparation and unit coaches.
import { attrScale100, showVal } from '../attrDisplay.js';
import { CalendarDays, Crosshair, Dumbbell, GraduationCap } from 'lucide-react';
import { INTENSITY, POSITIONS, PREP_FOCI, PRESET_PLANS, TRAINING_SESSIONS, matchPrepFor, planSchedule } from '../../game/config.js';
import { getNextUserFixture } from '../../game/selectors.js';
import { roleRating, staffEffectText, staffInRole } from '../../game/systems/staff.js';
import { gameDate } from '../../game/utils.js';
import { Btn, Panel, Segmented } from '../primitives.jsx';

const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'];
const SESSION_TONE = {
  Attacking: 'ring-rose-400/30 bg-rose-400/10 text-rose-200', Defending: 'ring-sky-400/30 bg-sky-400/10 text-sky-200',
  Tactical: 'ring-violet-400/30 bg-violet-400/10 text-violet-200', Physical: 'ring-amber-400/30 bg-amber-400/10 text-amber-200',
  'Match Practice': 'ring-emerald-400/30 bg-emerald-400/10 text-emerald-200', 'Set Pieces': 'ring-cyan-400/30 bg-cyan-400/10 text-cyan-200',
  'Match Prep': 'ring-fuchsia-400/30 bg-fuchsia-400/10 text-fuchsia-200', Recovery: 'ring-slate-400/30 bg-slate-400/10 text-slate-200',
};
const pct = (x) => `${x >= 1 ? '+' : ''}${Math.round((x - 1) * 100)}%`;

export function TrainingPlanPanel({ state, dispatch, ui }) {
  const t = state.training;
  const sch = planSchedule(t);
  const plan = sch.plan;
  const setPlan = (next) => dispatch({ type: 'SET_TRAINING_PLAN', payload: { plan: next } });
  const prep = matchPrepFor(t);
  const next = getNextUserFixture(state);
  const opp = next ? state.clubs[next.homeId === state.userClubId ? next.awayId : next.homeId] : null;
  const coaches = staffInRole(state, state.userClubId, 'coach').slice(0, 2);
  const units = t.coachUnits || {};
  const injuryX = sch.injury / 0.006;
  return (
    <div className="space-y-4" data-testid="training-plan">
      <Panel title="Weekly plan" icon={CalendarDays} right={<span className="text-xs text-slate-400">{sch.name === 'Custom' ? 'Your own week' : `${sch.name} week`}</span>}>
        <div className="mb-3 flex flex-wrap items-center gap-1.5">
          <span className="mr-1 text-[11px] font-semibold uppercase tracking-[0.12em] text-slate-500">Presets</span>
          {Object.keys(PRESET_PLANS).map((name) => (
            <button key={name} type="button" onClick={() => { dispatch({ type: 'SET_TRAINING_SCHEDULE', payload: { schedule: name } }); ui.notify(`Training: ${name} week.`); }}
              className={`rounded-full px-2.5 py-1 text-[12px] ring-1 ring-inset transition ${sch.name === name ? 'bg-white/[0.12] text-white ring-white/20' : 'text-slate-400 ring-white/[0.08] hover:bg-white/[0.06] hover:text-white'}`}>{name}</button>
          ))}
        </div>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
          {plan.map((sess, i) => (
            <label key={i} className={`block rounded-xl p-2.5 ring-1 ring-inset ${SESSION_TONE[sess]}`} data-testid={`session-${i}`}>
              <span className="block text-[10.5px] font-semibold uppercase tracking-wider opacity-70">{DAYS[i]}</span>
              <select value={sess} onChange={(e) => { const nx = [...plan]; nx[i] = e.target.value; setPlan(nx); }} className="mt-1 w-full rounded-md bg-black/30 px-1.5 py-1 text-[13px] font-medium text-white ring-1 ring-inset ring-white/10">
                {Object.keys(TRAINING_SESSIONS).map((k) => <option key={k} value={k}>{k}</option>)}
              </select>
              <span className="mt-1 block text-[10.5px] leading-snug opacity-75">{TRAINING_SESSIONS[sess].desc}</span>
            </label>
          ))}
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <span className="text-[11px] font-semibold uppercase tracking-[0.12em] text-slate-500">Intensity</span>
          <Segmented size="sm" options={Object.keys(INTENSITY)} value={sch.intensity} onChange={(v) => dispatch({ type: 'SET_TRAINING_PLAN', payload: { intensity: v } })} />
          <span className="text-[12px] text-slate-400">{INTENSITY[sch.intensity].desc}</span>
        </div>
        <div className="mt-3 grid grid-cols-2 gap-2 rounded-xl bg-white/[0.03] p-3 ring-1 ring-inset ring-white/[0.06] sm:grid-cols-4 lg:grid-cols-7" data-testid="plan-effects">
          {POSITIONS.map((g) => (
            <div key={g}><div className="text-[10.5px] uppercase tracking-wider text-slate-500">{g} growth</div><div className={`text-[15px] font-semibold tabular-nums ${sch.growth[g] > 1.001 ? 'text-emerald-300' : sch.growth[g] < 0.999 ? 'text-amber-300' : 'text-slate-200'}`}>{pct(sch.growth[g])}</div></div>
          ))}
          <div><div className="text-[10.5px] uppercase tracking-wider text-slate-500">Recovery</div><div className={`text-[15px] font-semibold tabular-nums ${sch.recovery > 0 ? 'text-emerald-300' : sch.recovery < 0 ? 'text-amber-300' : 'text-slate-200'}`}>{sch.recovery >= 0 ? '+' : ''}{Math.round(sch.recovery * 10) / 10}/day</div></div>
          <div><div className="text-[10.5px] uppercase tracking-wider text-slate-500">Injury risk</div><div className={`text-[15px] font-semibold tabular-nums ${injuryX > 1.15 ? 'text-rose-300' : injuryX < 0.85 ? 'text-emerald-300' : 'text-slate-200'}`}>{injuryX.toFixed(1)}×</div></div>
          <div><div className="text-[10.5px] uppercase tracking-wider text-slate-500">Tactics learning</div><div className="text-[15px] font-semibold tabular-nums text-slate-200">{pct(sch.famMult)}</div></div>
        </div>
        <p className="mt-2 text-[11.5px] text-slate-500">{sch.practice ? 'Match practice keeps squad players sharp. ' : 'Add two Match Practice sessions to keep squad players sharp. '}{sch.declineMult < 1 ? `Veterans decline ${Math.round((1 - sch.declineMult) * 100)}% slower. ` : ''}{sch.morale ? 'Players grumble about the workload. ' : ''}Changes apply from the next training day.</p>
      </Panel>

      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="Match preparation" icon={Crosshair}>
          <p className="mb-2 text-[13px] text-slate-300">{opp ? <>Next: <span className="font-semibold text-white">{opp.name}</span> on {gameDate(state.calendar.season, next.day)}.</> : 'No match coming up.'} Match Prep sessions in the plan power this ({sch.prep ? `${sch.prep} this week` : 'none this week'}); Set Pieces sessions always help at corners and free kicks.</p>
          <div className="grid gap-2 sm:grid-cols-2">
            {Object.entries(PREP_FOCI).map(([k, v]) => {
              const active = (t.prepFocus || 'None') === k;
              return (
                <button key={k} type="button" onClick={() => dispatch({ type: 'SET_PREP_FOCUS', payload: { focus: k } })}
                  className={`rounded-xl px-3 py-2 text-left ring-1 ring-inset transition ${active ? 'bg-fuchsia-400/10 ring-fuchsia-400/30' : 'bg-white/[0.03] ring-white/[0.06] hover:bg-white/[0.06]'}`}>
                  <span className={`block text-[13px] font-semibold ${active ? 'text-fuchsia-200' : 'text-slate-100'}`}>{k}</span>
                  <span className="block text-[11.5px] text-slate-400">{v.desc}</span>
                </button>
              );
            })}
          </div>
          <p className={`mt-2 text-[12px] ${prep ? 'text-emerald-300' : 'text-slate-500'}`} data-testid="prep-effect">
            {prep ? `Next match: attack ${pct(prep.att)}, defence ${pct(prep.def)}${prep.sp ? `, set-piece shots on target +${Math.round(prep.sp * 100)} points` : ''}.` : (t.prepFocus && t.prepFocus !== 'None' && !sch.prep ? 'Add a Match Prep session to the plan for this to work.' : 'No preparation bonus next match.')}
          </p>
        </Panel>

        <Panel title="Coaches" icon={GraduationCap}>
          {coaches.length === 0 ? <p className="text-[13px] text-slate-400">No coaches on the staff. Hire some in Club → Staff.</p> : (
            <ul className="space-y-2">
              {coaches.map((c) => (
                <li key={c.id} className="flex flex-wrap items-center gap-2 rounded-xl bg-white/[0.03] px-3 py-2 ring-1 ring-inset ring-white/[0.06]">
                  <span className="min-w-0 flex-1"><span className="block text-[13.5px] font-medium text-slate-100">{c.name}</span><span className="block text-[11.5px] text-slate-500">Coaching {showVal(roleRating(c, 'coach').toFixed(0))}{attrScale100() ? '' : '/20'} · {staffEffectText('coach', roleRating(c, 'coach'))}</span></span>
                  <Segmented size="sm" options={['All', 'DEF', 'MID', 'FWD']} value={units[c.id] || 'All'} onChange={(v) => dispatch({ type: 'ASSIGN_COACH', payload: { personId: c.id, unit: v } })} />
                </li>
              ))}
            </ul>
          )}
          <p className="mt-2 text-[11.5px] text-slate-500">"All" shares both coaches across the squad. Give a coach a unit and it develops at his level +6%, while units without their own coach drop 4%. Goalkeepers always work with the goalkeeping coach.</p>
          {Object.keys(units).length > 0 && <Btn size="sm" variant="ghost" className="mt-1" onClick={() => coaches.forEach((c) => dispatch({ type: 'ASSIGN_COACH', payload: { personId: c.id, unit: 'All' } }))}>Back to shared coaching</Btn>}
        </Panel>
      </div>
    </div>
  );
}

export { Dumbbell };
