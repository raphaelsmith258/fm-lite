// FM-Lite · ui/screens/Manager.jsx (2.32): the manager's own career — profile, reputation, licences, traits, Job Centre.
import { useState } from 'react';
import { Award, Briefcase, GraduationCap, Pencil, Search, Sparkles, UserRound } from 'lucide-react';
import { DIVISION_NAMES, NATIONS, NATION_CODES, divNation } from '../../game/config.js';
import { LICENCES, MANAGER_TRAITS, applicationOutlook, ensureMgr, licenceNeeded, licenceOf, traitProgress } from '../../game/systems/mgr.js';
import { formatMoney } from '../../game/utils.js';
import { ManagerPanel } from '../panels/Features.jsx';
import { NationTag } from '../panels/Editor.jsx';
import { Btn, Panel } from '../primitives.jsx';
import { ClubBadge } from './Home.jsx';

const repLabel = (rep) => (rep >= 85 ? 'World class' : rep >= 70 ? 'Highly respected' : rep >= 55 ? 'Established' : rep >= 40 ? 'Promising' : 'Unknown');

export function ManagerTab({ state, dispatch, ui }) {
  const m = state.manager;
  // Older saves get their manager fields lazily in the game loop; read with defaults here.
  const safe = m && m.rec ? m : ensureMgr(JSON.parse(JSON.stringify({ manager: m || {} }))) || {};
  return (
    <div className="space-y-4">
      <ProfileCard state={state} m={safe} dispatch={dispatch} />
      <div className="grid gap-4 xl:grid-cols-2">
        <LicencePanel state={state} m={safe} dispatch={dispatch} />
        <TraitsPanel state={state} m={safe} />
      </div>
      <JobCentre state={state} m={safe} dispatch={dispatch} ui={ui} />
      <ManagerPanel state={state} />
    </div>
  );
}

function ProfileCard({ state, m, dispatch }) {
  const [editing, setEditing] = useState(false);
  const prof = m.profile || { name: '', nation: null, age: 38 };
  const [name, setName] = useState(prof.name || '');
  const [nation, setNation] = useState(prof.nation || divNation(state.clubs[state.userClubId].division || 1));
  const club = state.clubs[state.userClubId];
  const stints = m.stints || [];
  const tot = stints.reduce((t, s) => ({ p: t.p + s.p, w: t.w + s.w, d: t.d + s.d, l: t.l + s.l, h: t.h + (s.honours || []).length }), { p: 0, w: 0, d: 0, l: 0, h: 0 });
  const rep = Math.round(m.reputation || 0);
  const hist = [...(m.repHistory || []).map((x) => x.rep), rep];
  return (
    <Panel title="Manager" icon={UserRound} right={!editing && <Btn size="sm" variant="ghost" onClick={() => setEditing(true)}><Pencil className="h-3.5 w-3.5" /> Edit</Btn>}>
      <div className="flex flex-wrap items-start gap-5" data-testid="manager-profile">
        <div className="flex items-center gap-3">
          <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-fuchsia-500/40 to-sky-500/30 text-xl font-black text-white ring-1 ring-white/10">{prof.name ? prof.name[0].toUpperCase() : '?'}</div>
          {editing ? (
            <div className="flex flex-wrap items-center gap-2">
              <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Your name" maxLength={32} className="w-44 rounded-lg bg-slate-950/60 px-2.5 py-1.5 text-sm ring-1 ring-inset ring-white/10" />
              <select value={nation} onChange={(e) => setNation(e.target.value)} className="rounded-lg bg-slate-950/60 px-2 py-1.5 text-sm ring-1 ring-inset ring-white/10">
                {NATION_CODES.map((c) => <option key={c} value={c}>{NATIONS[c].name}</option>)}
              </select>
              <Btn size="sm" variant="primary" onClick={() => { dispatch({ type: 'SET_MANAGER_PROFILE', payload: { name, nation } }); setEditing(false); }}>Save</Btn>
              <Btn size="sm" variant="ghost" onClick={() => setEditing(false)}>Cancel</Btn>
            </div>
          ) : (
            <div>
              <div className="flex items-center gap-2 text-lg font-semibold text-slate-100">{prof.name || <span className="text-slate-400">No name yet <span className="text-xs font-normal text-slate-500">· press Edit to add yours</span></span>} {prof.nation && <NationTag code={prof.nation} />}</div>
              <div className="text-[12.5px] text-slate-400">Age {prof.age} · {club.name} · {LICENCES[licenceOf(state)].name}</div>
              {(m.traits || []).length > 0 && <div className="mt-1 flex flex-wrap gap-1">{m.traits.map((t) => <span key={t} title={MANAGER_TRAITS[t].perk} className="rounded bg-violet-500/15 px-1.5 py-px text-[10.5px] font-semibold text-violet-200">{MANAGER_TRAITS[t].name}</span>)}</div>}
            </div>
          )}
        </div>
        <div className="ml-auto flex flex-wrap items-center gap-5">
          <div><div className="text-[10.5px] uppercase tracking-wider text-slate-500">Reputation</div><div className="flex items-baseline gap-2"><span className="text-3xl font-black text-emerald-300">{rep}</span><span className="text-[12.5px] text-slate-300">{repLabel(rep)}</span></div></div>
          <RepChart values={hist} />
          <div className="grid grid-cols-3 gap-x-4 gap-y-0.5 text-[12.5px] tabular-nums">
            <span className="text-slate-500">Games</span><span className="text-slate-500">Win %</span><span className="text-slate-500">Trophies</span>
            <span className="font-semibold text-slate-100">{tot.p}</span><span className="font-semibold text-slate-100">{tot.p ? Math.round((tot.w / tot.p) * 100) : 0}%</span><span className="font-semibold text-slate-100">{tot.h}</span>
            <span className="text-slate-500">Clubs</span><span className="text-slate-500">Best run</span><span className="text-slate-500">Sacked</span>
            <span className="font-semibold text-slate-100">{new Set(stints.map((s) => s.clubId)).size}</span><span className="font-semibold text-slate-100">{(m.rec && m.rec.bestRun) || 0} unbeaten</span><span className="font-semibold text-slate-100">{m.sackings || 0}</span>
          </div>
        </div>
      </div>
    </Panel>
  );
}

function RepChart({ values }) {
  if (values.length < 2) return <div className="w-40 text-[11.5px] text-slate-500">Your reputation chart fills in at the end of each season.</div>;
  const W = 160; const H = 44;
  const lo = Math.min(...values) - 3; const hi = Math.max(...values) + 3;
  const pts = values.map((v, i) => `${(i / (values.length - 1)) * (W - 8) + 4},${H - 4 - ((v - lo) / Math.max(1, hi - lo)) * (H - 8)}`);
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="h-11 w-40" data-testid="rep-chart">
      <polyline points={pts.join(' ')} fill="none" stroke="#34d399" strokeWidth="2" />
      {pts.map((p, i) => { const [x, y] = p.split(',').map(Number); return <circle key={i} cx={x} cy={y} r="2.5" fill="#34d399" />; })}
    </svg>
  );
}

function LicencePanel({ state, m, dispatch }) {
  const lvl = licenceOf(state);
  const next = LICENCES[lvl + 1];
  const c = m.course;
  const budget = state.clubs[state.userClubId].budget;
  return (
    <Panel title="Coaching licences" icon={GraduationCap}>
      <ol className="mb-3 flex flex-wrap items-center gap-1.5" data-testid="licences">
        {LICENCES.map((L, i) => (
          <li key={L.id} className={`rounded-lg px-2.5 py-1 text-[12px] ring-1 ring-inset ${i <= lvl ? 'bg-emerald-500/15 text-emerald-200 ring-emerald-400/25' : c && c.level === i ? 'bg-sky-500/15 text-sky-200 ring-sky-400/25' : 'text-slate-400 ring-white/10'}`}>{L.name}</li>
        ))}
      </ol>
      {c ? (
        <div>
          <div className="mb-1 flex justify-between text-[12.5px]"><span className="text-slate-200">Studying for the {LICENCES[c.level].name}</span><span className="text-slate-400">{Math.ceil(c.daysLeft / 7)} weeks left</span></div>
          <div className="h-1.5 overflow-hidden rounded bg-slate-800"><div className="h-full rounded bg-sky-400" style={{ width: `${Math.round(100 * (1 - c.daysLeft / c.total))}%` }} /></div>
        </div>
      ) : next ? (
        <div className="flex flex-wrap items-center gap-2 text-[12.5px]">
          <span className="text-slate-300">Next: <b className="text-slate-100">{next.name}</b> · {next.weeks} weeks · {formatMoney(next.cost)} from the club budget</span>
          <Btn size="sm" variant="primary" className="ml-auto" disabled={budget < next.cost} onClick={() => dispatch({ type: 'START_COURSE' })}>Enrol</Btn>
        </div>
      ) : <p className="text-[12.5px] text-emerald-300">You hold the highest qualification in the game.</p>}
      {m.courseError && <p className="mt-1 text-[12px] text-rose-300">{m.courseError}</p>}
      <p className="mt-2 text-[11.5px] text-slate-500">Each licence makes new tactics sink in faster (up to 12% with the Pro Licence) and adds to your reputation. Clubs with a reputation of 72+ only hire Continental A holders; 82+ want the Pro Licence.</p>
    </Panel>
  );
}

function TraitsPanel({ state, m }) {
  return (
    <Panel title="Manager traits" icon={Sparkles}>
      <ul className="space-y-2" data-testid="manager-traits">
        {Object.entries(MANAGER_TRAITS).map(([id, t]) => {
          const [v, target] = m.rec ? traitProgress({ manager: m }, id) : [0, t.target];
          const have = (m.traits || []).includes(id);
          return (
            <li key={id} className="text-[12.5px]">
              <div className="flex items-center gap-2">
                <Award className={`h-3.5 w-3.5 ${have ? 'text-violet-300' : 'text-slate-600'}`} />
                <span className={`font-semibold ${have ? 'text-violet-200' : 'text-slate-200'}`}>{t.name}</span>
                <span className="text-slate-400">{t.desc}</span>
                <span className="ml-auto tabular-nums text-slate-400">{have ? 'Earned' : `${v}/${target}`}</span>
              </div>
              {!have && <div className="ml-5 mt-1 h-1 overflow-hidden rounded bg-slate-800"><div className="h-full rounded bg-violet-400/70" style={{ width: `${Math.round((v / target) * 100)}%` }} /></div>}
              <div className="ml-5 text-[11.5px] text-slate-500">{t.perk}</div>
            </li>
          );
        })}
      </ul>
    </Panel>
  );
}

function JobCentre({ state, m, dispatch, ui }) {
  const vac = (m.vacancies || []).filter((v) => state.clubs[v.clubId]).map((v) => ({ v, c: state.clubs[v.clubId], o: applicationOutlook(state, state.clubs[v.clubId]) }))
    .sort((a, b) => b.c.reputation - a.c.reputation);
  const apps = m.applications || [];
  const mine = state.clubs[state.userClubId];
  const tone = (label) => ({ 'Strong candidate': 'text-emerald-300', 'Good chance': 'text-lime-300', 'Outside chance': 'text-amber-300', 'Long shot': 'text-orange-300' }[label] || 'text-rose-300');
  return (
    <Panel title={`Job Centre · ${vac.length} vacanc${vac.length === 1 ? 'y' : 'ies'}`} icon={Search}>
      {m.applyNote && <p className="mb-2 text-[12.5px] text-sky-200">{m.applyNote}</p>}
      {!vac.length ? <p className="text-sm text-slate-400">No clubs are looking for a manager right now. Vacancies appear when clubs sack their manager, mid-season or in the summer, and stay open for a few weeks.</p> : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] text-[13px]" data-testid="job-centre">
            <thead><tr className="text-[10.5px] uppercase tracking-wider text-slate-500">{['Club', 'League', 'Rep', 'Budget', 'Open for', 'Your chances', ''].map((h) => <th key={h} className="px-2 py-1 text-left font-semibold">{h}</th>)}</tr></thead>
            <tbody>
              {vac.map(({ v, c, o }) => {
                const applied = apps.some((a) => a.clubId === c.id);
                return (
                  <tr key={c.id} className="border-t border-slate-800/60">
                    <td className="px-2 py-1.5"><button type="button" className="flex items-center gap-2 font-semibold text-slate-100 hover:text-emerald-300" onClick={() => ui.openClub(c.id)}><ClubBadge club={c} size="h-6 w-6 text-[9px]" />{c.name}</button></td>
                    <td className="px-2 py-1.5 text-slate-400">{DIVISION_NAMES[c.division || 1]}</td>
                    <td className="px-2 py-1.5 tabular-nums">{c.reputation}{c.reputation < mine.reputation && <span className="ml-1 text-[10.5px] text-slate-500">step down</span>}</td>
                    <td className="px-2 py-1.5 tabular-nums text-slate-300">{formatMoney(c.budget)}</td>
                    <td className="px-2 py-1.5 text-slate-400">{Math.ceil(v.daysLeft / 7)} wk{v.why === 'midseason' ? ' · caretaker in charge' : ' · interim in charge'}</td>
                    <td className={`px-2 py-1.5 ${tone(o[0])}`} title={o[2] || ''}>{o[0]}{licenceNeeded(c) > licenceOf(state) ? ` (${LICENCES[licenceNeeded(c)].id})` : ''}</td>
                    <td className="px-2 py-1.5 text-right">{applied ? <span className="text-[12px] text-sky-300">Applied</span> : <Btn size="sm" disabled={o[1] <= 0 || apps.length >= 3} onClick={() => dispatch({ type: 'APPLY_JOB', payload: { clubId: c.id } })}><Briefcase className="h-3.5 w-3.5" /> Apply</Btn>}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      <p className="mt-2 text-[11.5px] text-slate-500">Clubs answer within a few days. Up to three applications at a time. Word sometimes gets back to your own board, which costs you some of their confidence.</p>
    </Panel>
  );
}
