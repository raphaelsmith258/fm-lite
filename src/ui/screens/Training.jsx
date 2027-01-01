// FM-Lite · ui/screens/Training.jsx (split from FootballManager.jsx; see ARCHITECTURE.md)
import { PosTrainCell, PosTrainSuggestions } from '../panels/PosTraining.jsx';
import { SortPicker, SortTh, sortPlayers, usePlayerSort } from '../playerSort.jsx';
import { Check, ClipboardList, Dumbbell, Minus, Target, TrendingDown, TrendingUp, Users } from 'lucide-react';
import { useState } from 'react';
import { INDIVIDUAL_FOCI, POSITIONS, TRAINING_SCHEDULES, planSchedule, sharpOf } from '../../game/config.js';
import { getSquad, getUserClub } from '../../game/selectors.js';
import { weeklyDevelopmentGain } from '../../game/systems/aiSquads.js';
import { gameDate, sortByPosition } from '../../game/utils.js';
import { MatchRating, PlayerName, matchRatingTone } from '../panels/Features.jsx';
import { InfoTip, Panel, PosBadge, RatingBadge, Segmented, SharpnessBadge } from '../primitives.jsx';
import { TrainingCalendar } from '../shell/App.jsx';
import { TrainingPlanPanel } from '../panels/TrainingPlan.jsx';



/* ---------- training ---------- */

export function TrendIcon({ gain }) {
  if (gain >= 18) return <span title="Developing quickly" className="inline-flex items-center gap-0.5 text-emerald-300"><TrendingUp className="h-4 w-4" /><TrendingUp className="-ml-2 h-4 w-4" /></span>;
  if (gain > 0.5) return <span title="Developing" className="text-lime-300"><TrendingUp className="h-4 w-4" /></span>;
  if (gain < -10) return <span title="Declining quickly" className="inline-flex items-center text-rose-400"><TrendingDown className="h-4 w-4" /><TrendingDown className="-ml-2 h-4 w-4" /></span>;
  if (gain < -0.5) return <span title="Declining slowly" className="text-amber-300"><TrendingDown className="h-4 w-4" /></span>;
  return <span title="Stable" className="text-slate-500"><Minus className="h-4 w-4" /></span>;
}

export function TrainingTab({ state, dispatch, ui }) {
  const club = getUserClub(state);
  const plan = planSchedule(state.training); // 2.21
  const schedule = plan.name === 'Custom' || plan.intensity !== 'Normal' ? plan : state.training.trainingSchedule;
  const report = state.training.lastReport;
  const [posFilter, setPosFilter] = useState('ALL');
  // 3.1: sortable
  const [sort, setSort, toggle] = usePlayerSort('position');
  const tExtra = {
    sharp: { label: 'Sharpness', asc: false, get: (p) => sharpOf(p) },
    mins: { label: 'Minutes this week', asc: false, get: (p) => p.weekMinutes || 0 },
    trend: { label: 'Trend', asc: false, get: (p) => weeklyDevelopmentGain(p, schedule, true) },
  };
  const squad = sortPlayers(getSquad(state, club.id).filter((p) => posFilter === 'ALL' || p.position === posFilter).sort(sortByPosition), sort, { extra: tExtra });
  const daysToSession = (7 - (state.calendar.day % 7)) % 7 || 7;

  return (
    <div className="space-y-4">
      <TrainingCalendar state={state} ui={ui} />
      <TrainingPlanPanel state={state} dispatch={dispatch} ui={ui} />
      <p className="-mt-2 text-right text-xs text-slate-400">Next training report in <span className="font-semibold text-slate-100">{daysToSession} day{daysToSession === 1 ? '' : 's'}</span></p>

      {/* 2.42: the anchor used to sit inside the grid, pushing this panel into the narrow 320px column. */}
      <span id="anchor-individual" className="block scroll-mt-40" />
      <div className="space-y-4">
        <Panel title="Individual Development" icon={Users} bodyClass="overflow-x-auto p-4"
          right={<Segmented size="sm" options={['ALL', ...POSITIONS]} value={posFilter} onChange={setPosFilter} />}>
          <PosTrainSuggestions state={state} dispatch={dispatch} />
          <div className="mb-2"><SortPicker sort={sort} setSort={setSort} keys={['position', 'ovr', 'potential', 'age', 'form', 'sharp', 'mins', 'trend', 'name']} extra={tExtra} /></div>
          <div className="space-y-2 md:hidden">
            {squad.map((p) => (
              <div key={p.id} className="rounded-lg border border-slate-800 bg-slate-950/50 p-3">
                <div className="flex items-center gap-2">
                  <span className="min-w-0 flex-1 truncate font-medium text-slate-100"><PlayerName p={p} ui={ui} />{p.injuryDays > 0 && <span className="ml-1.5 rounded bg-rose-500/20 px-1 text-[10px] font-bold text-rose-300">INJ</span>}</span>
                  <PosBadge pos={p.position} dpos={p.dpos} alt={p.dalt} />
                  <RatingBadge value={p.ovr} />
                  <TrendIcon gain={weeklyDevelopmentGain(p, schedule, true)} />
                </div>
                <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-400">
                  <span>Age {p.age}</span><span>POT {p.potential}</span><span>{p.weekMinutes} mins this week</span><MatchRating value={p.avgRating} /><SharpnessBadge value={sharpOf(p)} showLabel />
                </div>
                {p.form.length > 0 && <div className="mt-1.5 flex gap-0.5">{p.form.map((r, k) => <span key={k} className={`rounded px-1 text-[10px] font-bold tabular-nums ${matchRatingTone(r)}`}>{r.toFixed(1)}</span>)}</div>}
                <select value={p.trainingFocus}
                  onChange={(e) => dispatch({ type: 'SET_PLAYER_FOCUS', payload: { playerId: p.id, focus: e.target.value } })}
                  className="mt-2 w-full rounded-md border border-slate-700 bg-slate-950 px-2 py-2 text-sm">
                  {Object.entries(INDIVIDUAL_FOCI).map(([name, f]) => (
                    <option key={name} value={name} disabled={!!f.maxAge && p.age > f.maxAge}>Focus: {name}{f.maxAge ? ` (U${f.maxAge})` : ''}</option>
                  ))}
                </select>
                <PosTrainCell state={state} p={p} dispatch={dispatch} wide />
              </div>
            ))}
          </div>
          <table className="hidden w-full min-w-[1160px] text-sm md:table">
            <thead>
              <tr className="border-b border-slate-800 text-left text-[11px] uppercase tracking-wider text-slate-400">
                {[['name', 'Name'], ['position', 'Pos'], ['age', 'Age'], ['ovr', 'OVR'], ['potential', 'POT'], ['form', 'Avg Rtg']].map(([k, h]) => <SortTh key={k} k={k} sort={sort} onSort={toggle} className="px-3 py-2 font-semibold">{h}</SortTh>)}
                <th className="px-3 py-2 font-semibold">Form</th>
                {[['sharp', 'Sharpness'], ['mins', 'Mins (wk)'], ['trend', 'Trend']].map(([k, h]) => <SortTh key={k} k={k} sort={sort} onSort={toggle} className="px-3 py-2 font-semibold">{h}</SortTh>)}
                <th className="px-3 py-2 font-semibold">Individual focus</th><th className="px-3 py-2 font-semibold">New position</th>
              </tr>
            </thead>
            <tbody>
              {squad.map((p) => {
                const gain = weeklyDevelopmentGain(p, schedule, true);
                return (
                  <tr key={p.id} className="border-b border-slate-800/60 hover:bg-slate-800/40">
                    <td className="px-3 py-1.5 font-medium text-slate-100">
                      <PlayerName p={p} ui={ui} />
                      {p.injuryDays > 0 && <span className="ml-1.5 rounded bg-rose-500/20 px-1 text-[10px] font-bold text-rose-300">INJ</span>}
                    </td>
                    <td className="px-3 py-1.5"><PosBadge pos={p.position} dpos={p.dpos} alt={p.dalt} /></td>
                    <td className="px-3 py-1.5 tabular-nums">{p.age}</td>
                    <td className="px-3 py-1.5"><RatingBadge value={p.ovr} /></td>
                    <td className="px-3 py-1.5"><RatingBadge value={p.potential} /></td>
                    <td className="px-3 py-1.5"><MatchRating value={p.avgRating} /></td>
                    <td className="px-3 py-1.5">
                      <span className="flex gap-0.5">
                        {p.form.length ? p.form.map((r, k) => <span key={k} className={`rounded px-1 text-[10px] font-bold tabular-nums ${matchRatingTone(r)}`}>{r.toFixed(1)}</span>) : <span className="text-xs text-slate-600">—</span>}
                      </span>
                    </td>
                    <td className="px-3 py-1.5"><SharpnessBadge value={sharpOf(p)} showLabel /></td>
                    <td className="px-3 py-1.5 tabular-nums text-slate-300">{p.weekMinutes}</td>
                    <td className="px-3 py-1.5"><TrendIcon gain={gain} /></td>
                    <td className="px-3 py-1.5">
                      <select value={p.trainingFocus} title={INDIVIDUAL_FOCI[p.trainingFocus]?.desc}
                        onChange={(e) => dispatch({ type: 'SET_PLAYER_FOCUS', payload: { playerId: p.id, focus: e.target.value } })}
                        className="w-44 rounded-md border border-slate-700 bg-slate-950 px-2 py-1 text-xs">
                        {Object.entries(INDIVIDUAL_FOCI).map(([name, f]) => (
                          <option key={name} value={name} disabled={!!f.maxAge && p.age > f.maxAge}>{name}{f.maxAge ? ` (U${f.maxAge})` : ''}</option>
                        ))}
                      </select>
                    </td>
                    <td className="px-3 py-1.5"><PosTrainCell state={state} p={p} dispatch={dispatch} /></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <p className="mt-3 text-[11px] text-slate-500">
            Trend shows this week's expected development. Under-24s grow fastest with minutes and 7.0+ ratings. 24–27s hold steady and grow only with 7.5+ averages. 28+ decline gradually; strong ratings and better facilities slow it.
          </p>
        </Panel>

        <div className="grid gap-4 lg:grid-cols-2">
          <Panel title="Individual Focus Guide" icon={Target}>
            <ul className="space-y-2 text-xs">
              {Object.entries(INDIVIDUAL_FOCI).map(([name, f]) => (
                <li key={name}><span className="font-semibold text-slate-200">{name}</span><span className="text-slate-400"> — {f.desc}</span></li>
              ))}
            </ul>
          </Panel>
          <Panel title="Last Training Report" icon={ClipboardList}>
            {report ? (
              <div className="space-y-2 text-sm">
                <p className="text-xs text-slate-500">{gameDate(report.season, report.day)} · {report.schedule}</p>
                {report.improved.length === 0 && report.declined.length === 0 && <p className="text-slate-400">No rating changes this week.</p>}
                {report.improved.map((x) => <p key={`i${x.name}`} className="flex items-center gap-1.5 text-emerald-300"><TrendingUp className="h-3.5 w-3.5" />{x.name} → {x.ovr}</p>)}
                {report.declined.map((x) => <p key={`d${x.name}`} className="flex items-center gap-1.5 text-amber-300"><TrendingDown className="h-3.5 w-3.5" />{x.name} → {x.ovr}</p>)}
                {report.injured.length > 0 && <p className="text-rose-300">Injured: {report.injured.join(', ')}</p>}
              </div>
            ) : <p className="text-sm text-slate-500">The first weekly report arrives at the end of this week.</p>}
          </Panel>
        </div>
      </div>
    </div>
  );
}
