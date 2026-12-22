// FM-Lite · ui/screens/Academy.jsx (split from FootballManager.jsx; see ARCHITECTURE.md)
import { BookmarkPlus, ClipboardList, GraduationCap, Handshake, Hourglass, Sprout, Star, Telescope, UserMinus, UserPlus, Users, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ACADEMY_LEVELS, CONFIG, NATIONS, POSITIONS, POSITION_NAMES, SCOUT_FOCI, academyGrowthChance } from '../../game/config.js';
import { DPOS, ROLES, rolesForDpos } from '../../game/engine/tactics.js';
import { prospectRange } from '../../game/factories.js';
import { askingPriceFor, getUserClub, isKnown } from '../../game/selectors.js';
import { BRIEF_DEFAULTS, GRADE_STYLE, SCOUT_DURATIONS, SCOUT_LEVELS, SCOUT_PRESETS, briefLabel, briefPool, presetBrief } from '../../game/systems/scouting.js';
import { clamp, formatMoney, gameDate, surname } from '../../game/utils.js';
import { NationTag } from '../panels/Editor.jsx';
import { PlayerName, RatingCell } from '../panels/Features.jsx';
import { Btn, ClubDot, Modal, Panel, PosBadge, RatingBadge, Segmented, ratingTone } from '../primitives.jsx';



/* ---------- academy & scouting ---------- */

export function YouthAcademyPanel({ state, dispatch, ui }) {
  const a = state.academy;
  const club = getUserClub(state);
  const lvl = ACADEMY_LEVELS[a.level];
  const [confirmRelease, setConfirmRelease] = useState(null);
  const trialIn = a.trialReadyDay - state.calendar.day;
  const intakeIn = Math.max(0, a.nextIntakeDay - state.calendar.day);
  const full = a.prospects.length >= CONFIG.ACADEMY_MAX_PROSPECTS;
  const squadFull = club.playerIds.length >= CONFIG.MAX_SQUAD;
  const prospects = a.prospects.slice().sort((x, y) => prospectRange(y)[1] - prospectRange(x)[1] || y.ovr - x.ovr);
  const intakeOvr = [Math.max(40, 40 + a.level * 2), Math.min(62, 52 + a.level * 2)];

  const upgrade = () => {
    if (club.budget < lvl.upgradeCost) { ui.notify('Not enough budget for this upgrade.', 'error'); return; }
    dispatch({ type: 'UPGRADE_ACADEMY' });
    ui.notify(`Academy upgraded to level ${a.level + 1}.`, 'success');
  };

  return (
    <div className="grid gap-4 xl:grid-cols-[340px_minmax(0,1fr)]">
      <div className="space-y-4">
        <Panel title="Facilities" icon={GraduationCap}>
          <div className="flex items-center justify-between">
            <div>
              <div className="text-xs uppercase tracking-wider text-slate-400">Academy level</div>
              <div className="text-lg font-semibold">{a.level} · {lvl.label}</div>
            </div>
            <div className="flex">{Array.from({ length: 5 }, (_, k) => <Star key={k} className={`h-4 w-4 ${k < a.level ? 'fill-amber-400 text-amber-400' : 'text-slate-700'}`} />)}</div>
          </div>
          <dl className="mt-4 grid grid-cols-2 gap-y-2 text-sm">
            <dt className="text-slate-400">Intake OVR</dt><dd className="text-right font-semibold">{intakeOvr[0]}–{intakeOvr[1]}</dd>
            <dt className="text-slate-400">Potential boost</dt><dd className="text-right font-semibold">+{a.level * 3}</dd>
            <dt className="text-slate-400">Weekly growth chance</dt><dd className="text-right font-semibold">{Math.round(academyGrowthChance(a.level) * 100)}%</dd>
            <dt className="text-slate-400">Running cost</dt><dd className="text-right font-semibold">{formatMoney(lvl.upkeep)}/wk</dd>
          </dl>
          {lvl.upgradeCost ? (
            <Btn variant="primary" className="mt-4 w-full" disabled={club.budget < lvl.upgradeCost} onClick={upgrade}>
              <Star className="h-4 w-4" /> Upgrade to level {a.level + 1} — {formatMoney(lvl.upgradeCost)}
            </Btn>
          ) : <p className="mt-4 rounded-lg bg-emerald-500/10 p-2 text-center text-sm text-emerald-300">Elite academy — maximum level reached.</p>}
        </Panel>
        <Panel title="Intake" icon={Sprout}>
          <dl className="grid grid-cols-2 gap-y-2 text-sm">
            <dt className="text-slate-400">Next intake</dt>
            <dd className="text-right font-semibold">{intakeIn === 0 ? 'Tomorrow' : `${intakeIn} day${intakeIn === 1 ? '' : 's'}`}</dd>
            <dt className="text-slate-400">Academy places</dt>
            <dd className={`text-right font-semibold ${full ? 'text-amber-300' : ''}`}>{a.prospects.length}/{CONFIG.ACADEMY_MAX_PROSPECTS}</dd>
          </dl>
          <Btn className="mt-4 w-full" disabled={trialIn > 0 || full || club.budget < CONFIG.YOUTH_TRIAL_COST}
            onClick={() => { dispatch({ type: 'RUN_YOUTH_TRIAL' }); ui.notify('Youth trial held — check your inbox.', 'success'); }}>
            {trialIn > 0 ? <><Hourglass className="h-4 w-4" /> Trial available in {trialIn} day{trialIn === 1 ? '' : 's'}</> : <><Sprout className="h-4 w-4" /> Run Youth Trial — {formatMoney(CONFIG.YOUTH_TRIAL_COST)}</>}
          </Btn>
          <p className="mt-2 text-[11px] text-slate-500">
            A trial brings in 2–3 extra prospects. {CONFIG.YOUTH_TRIAL_COOLDOWN}-day cooldown. {full ? 'Release a prospect to free up a place.' : ''}
          </p>
        </Panel>
      </div>

      <Panel title={`Prospects · ${a.prospects.length}/${CONFIG.ACADEMY_MAX_PROSPECTS}`} icon={Users} bodyClass="overflow-x-auto p-4">
        {prospects.length === 0 ? <p className="py-8 text-center text-sm text-slate-500">No prospects in the academy. Run a youth trial or wait for the next intake.</p> : (
          <>
          <div className="space-y-2 md:hidden">
            {prospects.map((p) => {
              const [lo, hi] = prospectRange(p);
              const canPromote = p.age >= CONFIG.YOUTH_MIN_PROMOTE_AGE && !squadFull;
              return (
                <div key={p.id} className="rounded-lg border border-slate-800 bg-slate-950/50 p-3">
                  <div className="flex items-center gap-2">
                    <span className="min-w-0 flex-1 truncate font-medium text-slate-100">{p.name}</span>
                    <PosBadge pos={p.position} dpos={p.dpos} alt={p.dalt} />
                    <RatingBadge value={p.ovr} />
                  </div>
                  <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-400">
                    <span>Age {p.age}</span>
                    <span className="inline-flex items-center gap-1">Potential <span className={`rounded px-1.5 py-0.5 font-bold tabular-nums ring-1 ${ratingTone(Math.round((lo + hi) / 2))}`}>{lo}–{hi}</span></span>
                    <span>{p.daysInAcademy}d in academy</span>
                  </div>
                  <div className="mt-2 flex justify-end gap-1.5">
                    {confirmRelease === p.id ? (
                      <>
                        <Btn size="sm" variant="danger" onClick={() => { dispatch({ type: 'RELEASE_PROSPECT', payload: { prospectId: p.id } }); setConfirmRelease(null); ui.notify(`${p.name} released.`); }}>Confirm release</Btn>
                        <Btn size="sm" variant="ghost" onClick={() => setConfirmRelease(null)}>Cancel</Btn>
                      </>
                    ) : (
                      <>
                        <Btn size="sm" variant="primary" disabled={!canPromote} onClick={() => { dispatch({ type: 'PROMOTE_PROSPECT', payload: { prospectId: p.id } }); ui.notify(`${p.name} promoted to the first team!`, 'success'); }}>
                          <UserPlus className="h-3.5 w-3.5" /> {p.age < CONFIG.YOUTH_MIN_PROMOTE_AGE ? `Promote at ${CONFIG.YOUTH_MIN_PROMOTE_AGE}` : 'Promote'}
                        </Btn>
                        <Btn size="sm" onClick={() => setConfirmRelease(p.id)}><UserMinus className="h-3.5 w-3.5" /> Release</Btn>
                      </>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
          <table className="hidden w-full min-w-[720px] text-sm md:table">
            <thead>
              <tr className="border-b border-slate-800 text-left text-[11px] uppercase tracking-wider text-slate-400">
                {['Name', 'Pos', 'Age', 'OVR', 'Potential', 'Certainty', 'In academy', ''].map((h, i) => <th key={i} className="px-3 py-2 font-semibold">{h}</th>)}
              </tr>
            </thead>
            <tbody>
              {prospects.map((p) => {
                const [lo, hi] = prospectRange(p);
                const width = hi - lo;
                const certainty = width <= 4 ? ['Clear', 'text-emerald-300'] : width <= 9 ? ['Emerging', 'text-lime-300'] : ['Unclear', 'text-slate-400'];
                const canPromote = p.age >= CONFIG.YOUTH_MIN_PROMOTE_AGE && !squadFull;
                return (
                  <tr key={p.id} className="border-b border-slate-800/60 hover:bg-slate-800/40">
                    <td className="px-3 py-1.5 font-medium text-slate-100">{p.name}</td>
                    <td className="px-3 py-1.5"><PosBadge pos={p.position} dpos={p.dpos} alt={p.dalt} /></td>
                    <td className="px-3 py-1.5 tabular-nums">{p.age}</td>
                    <td className="px-3 py-1.5"><RatingBadge value={p.ovr} /></td>
                    <td className="px-3 py-1.5">
                      <span className={`inline-flex rounded px-1.5 py-0.5 text-xs font-bold tabular-nums ring-1 ${ratingTone(Math.round((lo + hi) / 2))}`}>{lo}–{hi}</span>
                    </td>
                    <td className={`px-3 py-1.5 text-xs font-medium ${certainty[1]}`}>{certainty[0]}</td>
                    <td className="px-3 py-1.5 tabular-nums text-slate-400">{p.daysInAcademy}d</td>
                    <td className="px-3 py-1.5 text-right">
                      {confirmRelease === p.id ? (
                        <span className="inline-flex gap-1">
                          <Btn size="sm" variant="danger" onClick={() => { dispatch({ type: 'RELEASE_PROSPECT', payload: { prospectId: p.id } }); setConfirmRelease(null); ui.notify(`${p.name} released.`); }}>Confirm</Btn>
                          <Btn size="sm" variant="ghost" onClick={() => setConfirmRelease(null)}>Cancel</Btn>
                        </span>
                      ) : (
                        <span className="inline-flex gap-1">
                          <Btn size="sm" variant="primary" disabled={!canPromote}
                            title={p.age < CONFIG.YOUTH_MIN_PROMOTE_AGE ? `Must be ${CONFIG.YOUTH_MIN_PROMOTE_AGE}+ to promote` : squadFull ? 'Senior squad is full' : 'Promote to first team'}
                            onClick={() => { dispatch({ type: 'PROMOTE_PROSPECT', payload: { prospectId: p.id } }); ui.notify(`${p.name} promoted to the first team!`, 'success'); }}>
                            <UserPlus className="h-3.5 w-3.5" /> Promote
                          </Btn>
                          <Btn size="sm" onClick={() => setConfirmRelease(p.id)}><UserMinus className="h-3.5 w-3.5" /> Release</Btn>
                        </span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          </>
        )}
        <p className="mt-3 text-[11px] text-slate-500">
          Prospects grow weekly and their potential range narrows the longer they stay. They leave automatically at {CONFIG.YOUTH_MAX_AGE} if not promoted. Promoted players join on a youth wage.
        </p>
      </Panel>
    </div>
  );
}

/** A labelled field in the scouting brief. */
export function BriefField({ label, children }) {
  return <label className="block"><span className="mb-1 block text-[11px] text-slate-400">{label}</span>{children}</label>;
}

/** The brief builder: what kind of player the scout should look for. */
export function ScoutBriefModal({ state, scout, initial, dispatch, ui, onClose }) {
  const [b, setB] = useState({ ...BRIEF_DEFAULTS, ...(initial || {}) });
  const set = (patch) => setB((x) => ({ ...x, ...patch }));
  const pool = useMemo(() => briefPool(state, b), [state, b]);
  const budget = Math.max(0, getUserClub(state).budget);
  const dposOpts = b.pos === 'ANY' ? [] : Object.entries(DPOS).filter(([, v]) => v.group === b.pos).map(([k]) => k);
  const roleOpts = b.dpos ? rolesForDpos(b.dpos) : [];
  const nations = [...new Set(Object.values(state.players).map((p) => p.nation).filter(Boolean))].filter((n) => NATIONS[n]).sort();
  const field = 'w-full rounded-md border border-slate-700 bg-slate-950 px-2 py-1.5 text-sm text-slate-100';
  const fees = [null, 250000, 500000, 1000000, 2000000, 5000000, 10000000];
  const wages = [null, 1000, 2000, 5000, 10000, 20000];
  const send = () => {
    dispatch({ type: 'ASSIGN_SCOUT', payload: { scoutId: scout.id, brief: b } });
    ui.notify(`${scout.name} is on his way: ${briefLabel(b)}.`, 'success');
    onClose();
  };
  return (
    <Modal title={`Scouting assignment · ${scout.name}`} onClose={onClose} wide>
      <div className="space-y-4">
        <div className="flex flex-wrap gap-1.5">
          <span className="self-center text-[11px] text-slate-400">Quick briefs:</span>
          {Object.entries(SCOUT_PRESETS).map(([k, label]) => <Btn key={k} size="sm" onClick={() => setB(presetBrief(state, k))}>{label}</Btn>)}
        </div>
        <div className="grid gap-3 sm:grid-cols-3">
          <BriefField label="Position">
            <select className={field} value={b.pos} onChange={(e) => set({ pos: e.target.value, dpos: null, role: null })}>
              <option value="ANY">Any</option>{POSITIONS.map((p) => <option key={p} value={p}>{POSITION_NAMES[p]}</option>)}
            </select>
          </BriefField>
          <BriefField label="Exact position">
            <select className={field} value={b.dpos || ''} disabled={!dposOpts.length} onChange={(e) => set({ dpos: e.target.value || null, role: null })}>
              <option value="">Any</option>{dposOpts.map((dp) => <option key={dp} value={dp}>{DPOS[dp].name}</option>)}
            </select>
          </BriefField>
          <BriefField label="Role">
            <select className={field} value={b.role || ''} disabled={!roleOpts.length} onChange={(e) => set({ role: e.target.value || null })}>
              <option value="">Best role for him</option>{roleOpts.map((r) => <option key={r} value={r}>{ROLES[r].name}</option>)}
            </select>
          </BriefField>
          <BriefField label={`Age ${b.ageMin}–${b.ageMax}`}>
            <div className="flex items-center gap-2">
              <input type="number" min={15} max={40} value={b.ageMin} onChange={(e) => set({ ageMin: Number(e.target.value) || 16 })} className={`${field} w-16`} />
              <span className="text-slate-500">to</span>
              <input type="number" min={15} max={40} value={b.ageMax} onChange={(e) => set({ ageMax: Number(e.target.value) || 34 })} className={`${field} w-16`} />
            </div>
          </BriefField>
          <BriefField label="Level">
            <select className={field} value={b.level} onChange={(e) => set({ level: e.target.value })}>
              {Object.entries(SCOUT_LEVELS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
            </select>
          </BriefField>
          <BriefField label="Nationality">
            <select className={field} value={b.nation} onChange={(e) => set({ nation: e.target.value })}>
              <option value="ANY">Any</option>{nations.map((n) => <option key={n} value={n}>{NATIONS[n].name}</option>)}
            </select>
          </BriefField>
          <BriefField label="Max fee">
            <select className={field} value={b.freeOnly ? 'free' : b.maxFee || ''} onChange={(e) => (e.target.value === 'free' ? set({ freeOnly: true, maxFee: null }) : set({ freeOnly: false, maxFee: Number(e.target.value) || null }))}>
              <option value="free">Free agents only</option>
              {(b.maxFee && !fees.includes(b.maxFee) ? [...fees, b.maxFee].sort((x, y) => (x || 0) - (y || 0)) : fees).map((f) => <option key={f || 'any'} value={f || ''}>{f ? `${formatMoney(f)}${f === budget ? ' (your budget)' : f > budget ? ' (over budget)' : ''}` : 'No limit'}</option>)}
            </select>
          </BriefField>
          <BriefField label="Max wage">
            <select className={field} value={b.maxWage || ''} onChange={(e) => set({ maxWage: Number(e.target.value) || null })}>
              {wages.map((w) => <option key={w || 'any'} value={w || ''}>{w ? `${formatMoney(w)}/wk` : 'No limit'}</option>)}
            </select>
          </BriefField>
          <BriefField label="Length">
            <select className={field} value={b.days} onChange={(e) => set({ days: Number(e.target.value) })}>
              {Object.entries(SCOUT_DURATIONS).map(([k, v]) => <option key={k} value={k}>{v}{k === '0' ? ' (report every 2 weeks)' : ''}</option>)}
            </select>
          </BriefField>
        </div>
        <div className={`rounded-lg border p-3 text-sm ${pool.length ? 'border-slate-800 bg-slate-950/50 text-slate-300' : 'border-amber-500/40 bg-amber-500/10 text-amber-200'}`}>
          {pool.length
            ? <>About <span className="font-semibold text-slate-100">{pool.length}</span> player{pool.length === 1 ? '' : 's'} in the game match this brief. {scout.name} (judging {scout.judging}/5) will report on the best {b.days === 7 ? '2' : b.days === 28 ? '5' : '3'}{scout.judging >= 5 ? ' (+1)' : ''}{b.days === 0 ? ' every two weeks' : ''}. Longer trips and better scouts give more accurate grades.</>
            : 'No players match this brief. Widen the age range, fee, wage or level.'}
        </div>
        <div className="flex justify-end gap-2">
          <Btn variant="ghost" onClick={onClose}>Cancel</Btn>
          <Btn variant="primary" disabled={!pool.length} onClick={send}><Telescope className="h-4 w-4" /> Send {surname(scout.name)}</Btn>
        </div>
      </div>
    </Modal>
  );
}

export function ScoutCard({ state, scout, assignment, day, dispatch, ui }) {
  const [briefOpen, setBriefOpen] = useState(null);
  const progress = assignment ? clamp((day - assignment.startDay) / Math.max(1, assignment.endDay - assignment.startDay), 0, 1) : 0;
  const daysLeft = assignment ? Math.max(0, assignment.endDay - day) : 0;
  const label = assignment ? (assignment.brief ? briefLabel({ ...BRIEF_DEFAULTS, ...assignment.brief }) : (SCOUT_FOCI[assignment.focus] ? SCOUT_FOCI[assignment.focus].label : assignment.focus)) : '';
  return (
    <div className="rounded-lg border border-slate-800 bg-slate-950/50 p-4">
      <div className="flex items-start justify-between gap-2">
        <div>
          <div className="font-semibold">{scout.name}</div>
          <div className="mt-0.5 flex items-center gap-1 text-[11px] text-slate-400">
            Judging {Array.from({ length: 5 }, (_, k) => <Star key={k} className={`h-3 w-3 ${k < scout.judging ? 'fill-sky-400 text-sky-400' : 'text-slate-700'}`} />)}
          </div>
        </div>
        <span className={`rounded px-2 py-0.5 text-[10px] font-bold uppercase ${assignment ? 'bg-sky-500/20 text-sky-300' : 'bg-slate-700 text-slate-300'}`}>{assignment ? (assignment.ongoing ? 'Ongoing' : 'On assignment') : 'Available'}</span>
      </div>
      {assignment ? (
        <div className="mt-3">
          <div className="text-sm text-slate-300">Looking for: <span className="font-semibold text-slate-100">{label}</span></div>
          <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-slate-800"><div className="h-full bg-sky-400" style={{ width: `${progress * 100}%` }} /></div>
          <div className="mt-1.5 flex items-center justify-between text-[11px] text-slate-400">
            <span>{assignment.ongoing ? 'Next report' : 'Report'} in {daysLeft === 0 ? 'under a day' : `${daysLeft} day${daysLeft === 1 ? '' : 's'}`}{assignment.rounds ? ` · ${assignment.rounds} report${assignment.rounds === 1 ? '' : 's'} so far` : ''}</span>
            <button type="button" className="text-rose-300 hover:underline" onClick={() => dispatch({ type: 'RECALL_SCOUT', payload: { scoutId: scout.id } })}>Recall</button>
          </div>
        </div>
      ) : (
        <div className="mt-3 space-y-2">
          <Btn variant="primary" className="w-full" onClick={() => setBriefOpen({})}><Telescope className="h-4 w-4" /> New assignment</Btn>
          <div className="flex flex-wrap gap-1">
            {Object.entries(SCOUT_PRESETS).map(([k, l]) => <button key={k} type="button" onClick={() => setBriefOpen(presetBrief(state, k))} className="rounded border border-slate-700 px-1.5 py-0.5 text-[11px] text-slate-300 hover:border-sky-500 hover:text-sky-200">{l}</button>)}
          </div>
        </div>
      )}
      {briefOpen && <ScoutBriefModal state={state} scout={scout} initial={briefOpen} dispatch={dispatch} ui={ui} onClose={() => setBriefOpen(null)} />}
    </div>
  );
}

/** One scout report: grade, the scout's view of his level, how he compares with yours, strengths and weaknesses. */
export function ScoutReportCard({ state, r, dispatch, ui }) {
  const p = state.players[r.playerId];
  if (!p) return null;
  const club = p.clubId ? state.clubs[p.clubId] : null;
  const [tone, verdict] = GRADE_STYLE[r.grade];
  const shortlisted = state.scouting.shortlist.includes(p.id);
  const gone = p.clubId === state.userClubId;
  const initials = p.name.split(' ').map((w) => w[0]).slice(0, 2).join('');
  return (
    <div className="rounded-lg border border-slate-800 bg-slate-950/50 p-3">
      <div className="flex items-start gap-3">
        <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-lg font-black ${tone}`} title={verdict}>{r.grade}</span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5 text-sm font-semibold">
            <span className="flex h-6 w-6 items-center justify-center rounded-full text-[9px] font-black" style={club ? { backgroundColor: club.primary, color: club.secondary } : { backgroundColor: '#334155', color: '#e2e8f0' }}>{initials}</span>
            <PlayerName p={p} ui={ui} />
            <PosBadge pos={p.position} dpos={p.dpos} alt={p.dalt} />
            {p.nation && NATIONS[p.nation] && <NationTag code={p.nation} />}
          </div>
          <div className="mt-0.5 text-xs text-slate-400">Age {p.age} · {club ? club.name : 'Free agent'} · <span className="text-slate-300">{verdict}</span></div>
        </div>
        <button type="button" title="Dismiss report" onClick={() => dispatch({ type: 'DISMISS_REPORT', payload: { reportId: r.id } })} className="text-slate-500 hover:text-slate-200"><X className="h-4 w-4" /></button>
      </div>
      <div className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1 text-xs">
        <span className="text-slate-400">As {DPOS[r.dpos] ? DPOS[r.dpos].name.toLowerCase() : r.dpos}</span>
        <span className="text-right"><span className="font-bold text-slate-100">{r.estRating}</span>{r.comp && <span className={`ml-1 font-semibold ${r.diff > 0 ? 'text-emerald-300' : r.diff < 0 ? 'text-rose-300' : 'text-slate-400'}`}>({r.diff > 0 ? '+' : ''}{r.diff} vs {surname(r.comp.name)})</span>}</span>
        <span className="text-slate-400">Potential (scout's view)</span><span className="text-right font-semibold text-slate-200">{r.estPot}</span>
        <span className="text-slate-400">{p.clubId ? 'Asking price' : 'Signing'}</span><span className="text-right font-semibold text-slate-200">{p.clubId ? formatMoney(r.fee) : 'Free'} · {formatMoney(r.wage)}/wk</span>
        <span className="text-slate-400">Interest in joining</span><span className={`text-right font-semibold ${r.interest === 'Keen' ? 'text-emerald-300' : r.interest === 'Hesitant' ? 'text-amber-300' : 'text-rose-300'}`}>{r.interest}</span>
      </div>
      {(r.notes.pros.length > 0 || r.notes.cons.length > 0) && (
        <div className="mt-2 flex flex-wrap gap-1">
          {r.notes.pros.map((x) => <span key={x} className="rounded bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-300">+ {x}</span>)}
          {r.notes.cons.map((x) => <span key={x} className="rounded bg-rose-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-rose-300">− {x}</span>)}
        </div>
      )}
      <div className="mt-2 flex flex-wrap items-center gap-1.5 border-t border-slate-800 pt-2">
        {gone ? <span className="text-xs font-semibold text-emerald-300">Signed ✓</span> : (
          <>
            <Btn size="sm" variant="primary" disabled={!ui.openDeal || (p.loan && true)} onClick={() => ui.openDeal(p.id)}><Handshake className="h-3.5 w-3.5" /> {p.clubId ? 'Make offer' : 'Offer contract'}</Btn>
            <Btn size="sm" disabled={shortlisted} onClick={() => { dispatch({ type: 'SHORTLIST_ADD', payload: { playerId: p.id } }); ui.notify(`${p.name} added to your shortlist.`); }}><BookmarkPlus className="h-3.5 w-3.5" /> {shortlisted ? 'Shortlisted' : 'Shortlist'}</Btn>
          </>
        )}
        <span className="ml-auto text-[10px] text-slate-500">{r.scoutName} · {gameDate(r.season, r.day)}</span>
      </div>
    </div>
  );
}

export function ScoutReportsPanel({ state, dispatch, ui }) {
  const [grade, setGrade] = useState('All');
  const reports = (state.scouting.reports || []).filter((r) => state.players[r.playerId]);
  const shown = reports.filter((r) => grade === 'All' || r.grade === grade);
  return (
    <Panel title={`Scout Reports · ${reports.length}`} icon={ClipboardList}
      right={<Segmented size="sm" options={['All', 'A', 'B', 'C', 'D']} value={grade} onChange={setGrade} />}>
      {shown.length ? (
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {shown.map((r) => <ScoutReportCard key={r.id} state={state} r={r} dispatch={dispatch} ui={ui} />)}
        </div>
      ) : <p className="py-6 text-center text-sm text-slate-500">{reports.length ? 'No reports with this grade.' : 'No reports yet. Give a scout an assignment and his reports will appear here.'}</p>}
      <p className="mt-3 text-[11px] text-slate-500">Grades: A = sign him, B = would improve your team, C = useful squad option, D = not good enough. Ratings are the scout's view in the position you asked for, so weaker scouts can misjudge players.</p>
    </Panel>
  );
}

export function ScoutingPanel({ state, dispatch, ui }) {
  const sc = state.scouting;
  const club = getUserClub(state);
  const [bids, setBids] = useState({});
  const lastOfferId = sc.lastOffer ? sc.lastOffer.id : null;
  const seenOffer = useRef(lastOfferId);
  useEffect(() => {
    if (!sc.lastOffer || seenOffer.current === sc.lastOffer.id) return;
    seenOffer.current = sc.lastOffer.id;
    ui.notify(sc.lastOffer.pending ? `Bid sent to ${sc.lastOffer.clubName} for ${sc.lastOffer.name}. They'll reply within a few days.` : sc.lastOffer.accepted ? `Bid accepted — ${sc.lastOffer.name} has signed!` : `${sc.lastOffer.clubName} rejected your bid for ${sc.lastOffer.name}.`, sc.lastOffer.pending ? 'info' : sc.lastOffer.accepted ? 'success' : 'error');
  }, [lastOfferId, sc.lastOffer, ui]);

  const shortlist = sc.shortlist.map((id) => state.players[id]).filter((p) => p && p.clubId !== state.userClubId);
  const squadFull = club.playerIds.length >= CONFIG.MAX_SQUAD;

  return (
    <div className="space-y-4">
      <Panel title="Scouting Network" icon={Telescope}
        right={<span className="text-xs text-slate-400">Give each scout a brief: position, role, age, budget and level</span>}>
        <div className="grid gap-3 md:grid-cols-2">
          {sc.scouts.map((scout) => (
            <ScoutCard key={scout.id} state={state} ui={ui} scout={scout} day={state.calendar.day} dispatch={dispatch}
              assignment={sc.activeAssignments.find((a) => a.scoutId === scout.id) || null} />
          ))}
        </div>
      </Panel>

      <ScoutReportsPanel state={state} dispatch={dispatch} ui={ui} />

      <span id="anchor-shortlist" className="block scroll-mt-40" />
      <Panel title={`Shortlist · ${shortlist.length}`} icon={BookmarkPlus} bodyClass="overflow-x-auto p-4"
        right={<span className="text-xs text-slate-400">Budget <span className="font-semibold text-slate-100">{formatMoney(club.budget)}</span></span>}>
        {shortlist.length === 0 ? (
          <p className="py-8 text-center text-sm text-slate-500">Your shortlist is empty. Send a scout out, or bookmark players from the Transfer Market.</p>
        ) : (
          <>
          <div className="space-y-2 md:hidden">
            {shortlist.map((p) => {
              const known = isKnown(state, p);
              const ask = askingPriceFor(state, p);
              const bid = bids[p.id] !== undefined ? bids[p.id] : ask;
              const owner = p.clubId ? state.clubs[p.clubId] : null;
              const canBid = bid > 0 && bid <= club.budget && !squadFull;
              return (
                <div key={p.id} className="rounded-lg border border-slate-800 bg-slate-950/50 p-3">
                  <div className="flex items-center gap-2">
                    <span className="min-w-0 flex-1 truncate font-medium text-slate-100"><PlayerName p={p} ui={ui} /></span>
                    <PosBadge pos={p.position} dpos={p.dpos} alt={p.dalt} />
                    <RatingCell player={p} field="ovr" known={known} />
                  </div>
                  <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-400">
                    <span>Age {p.age}</span>
                    <span className="inline-flex items-center gap-1">POT <RatingCell player={p} field="potential" known={known} /></span>
                    <span>{owner ? owner.name : 'Free agent'}</span>
                    <span>Asking <span className="font-semibold text-slate-200">{formatMoney(ask)}</span></span>
                  </div>
                  <div className="mt-2 flex items-center gap-1.5">
                    <input type="number" inputMode="numeric" min={0} step={10000} value={bid}
                      onChange={(e) => setBids((b) => ({ ...b, [p.id]: Math.max(0, Number(e.target.value) || 0) }))}
                      className={`min-w-0 flex-1 rounded-md border bg-slate-950 px-2 py-1.5 text-sm tabular-nums ${bid > club.budget ? 'border-rose-500 text-rose-300' : 'border-slate-700'}`} />
                    <Btn size="sm" variant="primary" disabled={!canBid} onClick={() => dispatch({ type: 'MAKE_OFFER', payload: { playerId: p.id, bid } })}>Offer</Btn>
                    <Btn size="sm" title="Add-ons, sell-on, swap" onClick={() => ui.openDeal(p.id)}><Handshake className="h-4 w-4" /></Btn>
                    <Btn size="sm" variant="ghost" onClick={() => dispatch({ type: 'SHORTLIST_REMOVE', payload: { playerId: p.id } })}><X className="h-4 w-4" /></Btn>
                  </div>
                </div>
              );
            })}
          </div>
          <table className="hidden w-full min-w-[920px] text-sm md:table">
            <thead>
              <tr className="border-b border-slate-800 text-left text-[11px] uppercase tracking-wider text-slate-400">
                {['Name', 'Club', 'Pos', 'Age', 'OVR', 'POT', 'Value', 'Asking', 'Your bid', ''].map((h, i) => <th key={i} className="px-3 py-2 font-semibold">{h}</th>)}
              </tr>
            </thead>
            <tbody>
              {shortlist.map((p) => {
                const known = isKnown(state, p);
                const ask = askingPriceFor(state, p);
                const bid = bids[p.id] !== undefined ? bids[p.id] : ask;
                const owner = p.clubId ? state.clubs[p.clubId] : null;
                const canBid = bid > 0 && bid <= club.budget && !squadFull;
                return (
                  <tr key={p.id} className="border-b border-slate-800/60 hover:bg-slate-800/40">
                    <td className="px-3 py-1.5 font-medium text-slate-100"><PlayerName p={p} ui={ui} /></td>
                    <td className="px-3 py-1.5">{owner ? <span className="flex items-center gap-1.5"><ClubDot color={owner.primary} />{owner.short}</span> : <span className="text-xs font-semibold text-sky-300">Free agent</span>}</td>
                    <td className="px-3 py-1.5"><PosBadge pos={p.position} dpos={p.dpos} alt={p.dalt} /></td>
                    <td className="px-3 py-1.5 tabular-nums">{p.age}</td>
                    <td className="px-3 py-1.5"><RatingCell player={p} field="ovr" known={known} /></td>
                    <td className="px-3 py-1.5"><RatingCell player={p} field="potential" known={known} /></td>
                    <td className="px-3 py-1.5 tabular-nums text-slate-300">{formatMoney(p.value)}</td>
                    <td className="px-3 py-1.5 font-semibold tabular-nums">{formatMoney(ask)}</td>
                    <td className="px-3 py-1.5">
                      <input type="number" min={0} step={10000} value={bid}
                        onChange={(e) => setBids((b) => ({ ...b, [p.id]: Math.max(0, Number(e.target.value) || 0) }))}
                        className={`w-28 rounded-md border bg-slate-950 px-2 py-1 text-sm tabular-nums ${bid > club.budget ? 'border-rose-500 text-rose-300' : 'border-slate-700'}`} />
                    </td>
                    <td className="px-3 py-1.5 text-right">
                      <span className="inline-flex gap-1">
                        <Btn size="sm" variant="primary" disabled={!canBid} title={squadFull ? 'Senior squad is full' : bid > club.budget ? 'Bid exceeds budget' : 'Submit offer'}
                          onClick={() => dispatch({ type: 'MAKE_OFFER', payload: { playerId: p.id, bid } })}>Offer</Btn>
                        <Btn size="sm" title="Build an offer with add-ons, a sell-on clause or a swap" onClick={() => ui.openDeal(p.id)}><Handshake className="h-3.5 w-3.5" /> Deal</Btn>
                        <Btn size="sm" variant="ghost" title="Remove from shortlist" onClick={() => dispatch({ type: 'SHORTLIST_REMOVE', payload: { playerId: p.id } })}><X className="h-3.5 w-3.5" /></Btn>
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          </>
        )}
        <p className="mt-3 text-[11px] text-slate-500">
          Bids at or above the asking price are always accepted. Bids within 10–20% below may be accepted. Clubs with thin squads refuse to sell.
        </p>
      </Panel>
    </div>
  );
}

export function AcademyTab({ state, dispatch, ui }) {
  const [localSection, setLocalSection] = useState('Youth Academy');
  const section = ui.academyView || localSection;
  const setSection = ui.setAcademyView || setLocalSection;
  return (
    <div className="space-y-4">
      <div className="md:hidden"><Segmented options={['Youth Academy', 'Scouting Network']} value={section} onChange={setSection} /></div>
      {section === 'Youth Academy'
        ? <YouthAcademyPanel state={state} dispatch={dispatch} ui={ui} />
        : <ScoutingPanel state={state} dispatch={dispatch} ui={ui} />}
    </div>
  );
}
