// FM-Lite · ui/panels/Youth.jsx (2.22: recruitment, approaches, prospect card, U18 league, graduates)
import { pl } from '../../game/plural.js';
import { SortPicker, SortTh, sortPlayers, usePlayerSort } from '../playerSort.jsx';
import { attrScale100, showVal } from '../attrDisplay.js';
import { Award, Binoculars, FileSignature, GraduationCap, Handshake, HeartHandshake, Shield, Trophy, UserMinus, UserPlus } from 'lucide-react';
import { useState } from 'react';
import { CONFIG, POSITION_NAMES } from '../../game/config.js';
import { prospectRange } from '../../game/factories.js';
import { getUserClub } from '../../game/selectors.js';
import { CROPS, NETWORKS, YOUTH, YOUTH_FOCI, academyCapacity, canMentor, focusOf, growthFactors, leagueTable, networkOf, openApproaches, persKnown, proWageFor, prospectPers, prospectPersLabel, youthEye } from '../../game/systems/youth.js';
import { PERSONALITY_TEXT } from '../../game/engine/tactics.js';
import { formatMoney } from '../../game/utils.js';
import { NationTag } from './Editor.jsx';
import { PlayerName } from './Features.jsx';
import { Btn, Modal, Panel, PosBadge, RatingBadge, Segmented, ratingTone } from '../primitives.jsx';

const PERS_TONE = {
  'Model Professional': 'bg-emerald-400/15 text-emerald-200 ring-emerald-400/25', Professional: 'bg-lime-400/10 text-lime-200 ring-lime-400/20',
  Temperamental: 'bg-rose-400/10 text-rose-200 ring-rose-400/20', Casual: 'bg-amber-400/10 text-amber-200 ring-amber-400/20',
  Ambitious: 'bg-sky-400/10 text-sky-200 ring-sky-400/20', Driven: 'bg-sky-400/10 text-sky-200 ring-sky-400/20',
  Loyal: 'bg-violet-400/10 text-violet-200 ring-violet-400/20', Balanced: 'bg-white/[0.05] text-slate-300 ring-white/10',
};

export function PersonalityPill({ state, p }) {
  const known = persKnown(state, p);
  if (known === 'unknown') return <span className="rounded-full px-2 py-0.5 text-[11px] text-slate-500 ring-1 ring-inset ring-white/[0.08]" title="Your Head of Youth can't read him yet. Time in the academy (or a better Head of Youth) will tell.">Unknown</span>;
  const label = prospectPersLabel(p);
  return <span className={`whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-medium ring-1 ring-inset ${PERS_TONE[label]}`} title={PERSONALITY_TEXT[label]}>{label}</span>;
}

const u18Line = (p) => (p.yApps ? `${p.yApps} · ${p.yGoals || 0}g · ${(p.yRatSum / p.yApps).toFixed(2)}` : '-');

/* ---------- recruitment ---------- */

export function RecruitmentPanel({ state, dispatch }) {
  const a = state.academy;
  const net = networkOf(a);
  const crop = a.crop && a.crop.forDay === a.nextIntakeDay && a.crop.shown;
  return (
    <Panel title="Recruitment" icon={Binoculars}>
      <div className="text-[11px] font-semibold uppercase tracking-[0.12em] text-slate-500">Network</div>
      <div className="mt-1.5" data-testid="network"><Segmented size="sm" options={Object.keys(NETWORKS)} value={net} onChange={(v) => dispatch({ type: 'SET_YOUTH_RECRUITMENT', payload: { network: v } })} /></div>
      <p className="mt-1.5 text-[12px] text-slate-400">{NETWORKS[net].desc}</p>
      <dl className="mt-2 grid grid-cols-2 gap-y-1 text-[13px]">
        <dt className="text-slate-400">Cost</dt><dd className="text-right font-semibold tabular-nums">{NETWORKS[net].cost ? `${formatMoney(NETWORKS[net].cost)}/wk` : 'Free'}</dd>
        <dt className="text-slate-400">Potential</dt><dd className="text-right font-semibold tabular-nums">+{NETWORKS[net].pot}</dd>
        <dt className="text-slate-400">Prospects per intake</dt><dd className="text-right font-semibold tabular-nums">{2 + NETWORKS[net].extra}–{3 + NETWORKS[net].extra}</dd>
        {NETWORKS[net].abroad > 0 && <><dt className="text-slate-400">From abroad</dt><dd className="text-right font-semibold tabular-nums">{Math.round(NETWORKS[net].abroad * 100)}%</dd></>}
      </dl>
      <div className="mt-3 text-[11px] font-semibold uppercase tracking-[0.12em] text-slate-500">Position focus</div>
      <div className="mt-1.5" data-testid="focus"><Segmented size="sm" options={YOUTH_FOCI} value={focusOf(a)} onChange={(v) => dispatch({ type: 'SET_YOUTH_RECRUITMENT', payload: { focus: v } })} /></div>
      <p className="mt-1.5 text-[12px] text-slate-400">{focusOf(a) === 'Any' ? 'Take the best youngsters in any position.' : `About half of each intake will be ${POSITION_NAMES[focusOf(a)].toLowerCase()}s.`}</p>
      <div className="mt-3 rounded-xl bg-white/[0.03] px-3 py-2 ring-1 ring-inset ring-white/[0.06]" data-testid="crop">
        <div className="text-[11px] uppercase tracking-wider text-slate-500">Next intake</div>
        {crop
          ? <div className={`text-[14px] font-semibold ${CROPS[crop].tone}`}>{crop === 'Golden' ? 'Golden generation?' : `${crop} crop expected`}</div>
          : <div className="text-[13px] text-slate-400">Preview {YOUTH.PREVIEW_DAYS} days before the intake.</div>}
        <div className="mt-0.5 text-[11px] text-slate-500">Head of Youth's eye: {showVal(youthEye(state))}{attrScale100() ? '' : '/20'} (better eyes mean more reliable previews and personality reads)</div>
      </div>
    </Panel>
  );
}

/* ---------- rival approaches ---------- */

export function ApproachesPanel({ state, dispatch, ui }) {
  const aps = openApproaches(state);
  if (!aps.length) return null;
  return (
    <Panel title={`Approaches · ${aps.length}`} icon={Handshake}>
      <ul className="space-y-2" data-testid="approaches">
        {aps.map((ap) => {
          const p = state.academy.prospects.find((x) => x.id === ap.prospectId);
          const club = state.clubs[ap.clubId];
          if (!p) return null;
          const tribunal = ap.status === 'tribunal';
          const left = (tribunal ? ap.due : ap.expires) - state.calendar.day;
          return (
            <li key={ap.id} className={`rounded-xl px-3 py-2.5 ring-1 ring-inset ${tribunal ? 'bg-rose-500/[0.07] ring-rose-400/25' : 'bg-white/[0.03] ring-white/[0.06]'}`}>
              <div className="flex flex-wrap items-center gap-2">
                <span className="min-w-0 flex-1 text-[13.5px]">
                  {tribunal
                    ? <><span className="font-semibold text-white">{p.name}</span> <span className="text-rose-200">wants to join {club.name}.</span> Tribunal fee about <span className="font-semibold tabular-nums">{formatMoney(ap.tribunalFee)}</span>.</>
                    : <><span className="font-semibold text-white">{club.name}</span> bid <span className="font-semibold tabular-nums text-emerald-300">{formatMoney(ap.fee)}</span> for <span className="font-semibold text-white">{p.name}</span>.</>}
                  <span className="ml-1 text-[12px] text-slate-500">{left} day{left === 1 ? '' : 's'} left</span>
                </span>
                <span className="flex gap-1.5">
                  {tribunal
                    ? <><Btn size="sm" variant="primary" onClick={() => { dispatch({ type: 'OFFER_PRO_CONTRACT', payload: { prospectId: p.id } }); ui.notify(`${p.name} signs a professional contract and stays.`, 'success'); }}><FileSignature className="h-3.5 w-3.5" /> Offer pro deal ({formatMoney(proWageFor(p))}/wk)</Btn>
                      <Btn size="sm" onClick={() => { dispatch({ type: 'ACCEPT_YOUTH_APPROACH', payload: { approachId: ap.id } }); ui.notify(`${p.name} leaves for ${formatMoney(ap.tribunalFee)}.`); }}>Let him go</Btn></>
                    : <><Btn size="sm" variant="primary" onClick={() => { dispatch({ type: 'ACCEPT_YOUTH_APPROACH', payload: { approachId: ap.id } }); ui.notify(`${p.name} sold to ${club.name} for ${formatMoney(ap.fee)}.`, 'success'); }}>Accept</Btn>
                      <Btn size="sm" onClick={() => { dispatch({ type: 'REJECT_YOUTH_APPROACH', payload: { approachId: ap.id } }); ui.notify('Bid rejected.'); }}>Reject</Btn></>}
                </span>
              </div>
              {!tribunal && p.contract !== 'pro' && p.age >= YOUTH.PRO_AGE && <p className="mt-1 text-[11.5px] text-amber-300/90">He's only on a scholarship: turn this down and he may push to leave for a tribunal fee. A pro contract first protects you.</p>}
            </li>
          );
        })}
      </ul>
    </Panel>
  );
}

/* ---------- prospect card ---------- */

export function ProspectModal({ state, prospectId, dispatch, ui, onClose }) {
  const p = state.academy.prospects.find((x) => x.id === prospectId);
  const [confirmRelease, setConfirmRelease] = useState(false);
  if (!p) return null;
  const club = getUserClub(state);
  const [lo, hi] = prospectRange(p);
  const known = persKnown(state, p);
  const pers = prospectPers(p);
  const { chance, factors } = growthFactors(state, p);
  const seniors = club.playerIds.map((id) => state.players[id]).filter((m) => m && m.age >= YOUTH.MENTOR_MIN_AGE)
    .sort((x, y) => (y.pers ? y.pers[0] : 10) - (x.pers ? x.pers[0] : 10) || y.ovr - x.ovr);
  const mentor = p.mentorId && state.players[p.mentorId];
  const canPromote = p.age >= CONFIG.YOUTH_MIN_PROMOTE_AGE && club.playerIds.length < CONFIG.MAX_SQUAD;
  const canPro = p.contract !== 'pro' && p.age >= YOUTH.PRO_AGE - 1;
  return (
    <Modal title={p.name} onClose={onClose} wide>
      <div className="space-y-4" data-testid="prospect-modal">
        <div className="flex flex-wrap items-center gap-2 text-[13px] text-slate-300">
          <PosBadge pos={p.position} /> {p.nation && <NationTag code={p.nation} />} <span>Age {p.age}</span>
          <RatingBadge value={p.ovr} />
          <span className="inline-flex items-center gap-1">Potential <span className={`rounded px-1.5 py-0.5 text-xs font-bold tabular-nums ring-1 ${ratingTone(Math.round((lo + hi) / 2))}`}>{lo}–{hi}</span></span>
          {p.star && <span className="rounded-full bg-amber-400/15 px-2 py-0.5 text-[11px] font-semibold text-amber-200 ring-1 ring-inset ring-amber-400/25">★ Golden generation</span>}
          <span className="text-slate-500">{p.daysInAcademy} days in the academy</span>
        </div>

        <div className="grid gap-3 md:grid-cols-2">
          <section className="rounded-xl bg-white/[0.03] p-3 ring-1 ring-inset ring-white/[0.06]">
            <h4 className="text-[11px] font-semibold uppercase tracking-[0.12em] text-slate-500">Personality</h4>
            <div className="mt-1.5"><PersonalityPill state={state} p={p} /></div>
            {known === 'exact' && (
              <dl className="mt-2 grid grid-cols-2 gap-x-4 gap-y-1 text-[12.5px]">
                {['Professionalism', 'Ambition', 'Loyalty', 'Temperament'].map((k, i) => (
                  <div key={k} className="flex items-center justify-between"><dt className="text-slate-400">{k}</dt><dd className="font-semibold tabular-nums">{pers[i]}</dd></div>
                ))}
              </dl>
            )}
            <p className="mt-2 text-[12px] text-slate-400">{known === 'unknown' ? 'Your Head of Youth needs more time with him.' : PERSONALITY_TEXT[prospectPersLabel(p)]}</p>
          </section>
          <section className="rounded-xl bg-white/[0.03] p-3 ring-1 ring-inset ring-white/[0.06]">
            <h4 className="text-[11px] font-semibold uppercase tracking-[0.12em] text-slate-500">Development</h4>
            <div className="mt-1 text-[20px] font-semibold tabular-nums text-white">{Math.round(chance * 100)}%<span className="ml-1 text-[12px] font-normal text-slate-400">chance of +1 OVR a week</span></div>
            <ul className="mt-1 space-y-0.5 text-[12px]">
              {factors.map(([k, v], i) => (
                <li key={k} className="flex justify-between"><span className="text-slate-400">{k}</span><span className={`tabular-nums ${i === 0 ? 'text-slate-200' : v > 1.001 ? 'text-emerald-300' : v < 0.999 ? 'text-amber-300' : 'text-slate-400'}`}>{i === 0 ? `${Math.round(v * 100)}%` : `×${v.toFixed(2)}`}</span></li>
              ))}
            </ul>
            {known !== 'exact' && <p className="mt-1 text-[11px] text-slate-500">Personality effects shown as your staff read them.</p>}
          </section>
        </div>

        <div className="grid gap-3 md:grid-cols-2">
          <section className="rounded-xl bg-white/[0.03] p-3 ring-1 ring-inset ring-white/[0.06]">
            <h4 className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.12em] text-slate-500"><HeartHandshake className="h-3.5 w-3.5" /> Mentor</h4>
            <select value={p.mentorId || ''} data-testid="mentor-select"
              onChange={(e) => { dispatch({ type: 'SET_MENTOR', payload: { prospectId: p.id, playerId: e.target.value || null } }); ui.notify(e.target.value ? `${state.players[e.target.value].name} will mentor ${p.name}.` : 'Mentor removed.'); }}
              className="mt-1.5 w-full rounded-md bg-black/30 px-2 py-1.5 text-[13px] text-white ring-1 ring-inset ring-white/10">
              <option value="">No mentor</option>
              {seniors.map((m) => {
                const ok = canMentor(state, m, p.id) || m.id === p.mentorId;
                return <option key={m.id} value={m.id} disabled={!ok}>{m.name} · {m.age} · {prospectPersLabel(m)}{ok ? '' : ' (busy)'}</option>;
              })}
            </select>
            <p className="mt-1.5 text-[12px] text-slate-400">
              {mentor ? `${mentor.name} (${prospectPersLabel(mentor)}) has looked after him for ${p.mentorDays || 0} ${pl(p.mentorDays || 0, 'days')}. His habits rub off every four weeks: good ones and bad ones.` : `A senior player (${YOUTH.MENTOR_MIN_AGE}+) speeds up development and passes on his professionalism. Each can mentor ${YOUTH.MENTEES_PER_MENTOR} prospects. Pick a professional; a hothead teaches bad habits.`}
            </p>
          </section>
          <section className="rounded-xl bg-white/[0.03] p-3 ring-1 ring-inset ring-white/[0.06]">
            <h4 className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.12em] text-slate-500"><FileSignature className="h-3.5 w-3.5" /> Contract & U18</h4>
            <div className="mt-1.5 text-[13.5px] text-slate-200">{p.contract === 'pro' ? <>Professional · <span className="tabular-nums">{formatMoney(p.proWage)}/wk</span></> : 'Scholarship (unpaid)'}</div>
            {canPro && <Btn size="sm" className="mt-2" onClick={() => { dispatch({ type: 'OFFER_PRO_CONTRACT', payload: { prospectId: p.id } }); ui.notify(`${p.name} signs a professional contract.`, 'success'); }}><FileSignature className="h-3.5 w-3.5" /> Offer pro deal · {formatMoney(proWageFor(p))}/wk</Btn>}
            {p.contract !== 'pro' && !canPro && <p className="mt-1 text-[12px] text-slate-500">Pro contracts from age {YOUTH.PRO_AGE - 1}.</p>}
            <p className="mt-1.5 text-[12px] text-slate-400">Scholars aged {YOUTH.PRO_AGE}+ can force a move if you turn a club down. Pro players can't, and rivals bid for them less often.</p>
            <div className="mt-2 text-[12.5px] text-slate-300">U18 this season: <span className="font-semibold tabular-nums">{p.yApps ? `${p.yApps} ${pl(p.yApps, 'apps')}, ${p.yGoals || 0} ${pl(p.yGoals || 0, 'goals')}, ${(p.yRatSum / p.yApps).toFixed(2)} avg` : 'no games yet'}</span></div>
          </section>
        </div>

        <div className="flex flex-wrap justify-end gap-2 border-t border-white/[0.06] pt-3">
          {confirmRelease
            ? <><span className="mr-auto text-[13px] text-rose-200">Release {p.name}? He'll leave the club for nothing.</span>
              <Btn variant="danger" onClick={() => { dispatch({ type: 'RELEASE_PROSPECT', payload: { prospectId: p.id } }); ui.notify(`${p.name} released.`); onClose(); }}>Release</Btn>
              <Btn variant="ghost" onClick={() => setConfirmRelease(false)}>Cancel</Btn></>
            : <><Btn onClick={() => setConfirmRelease(true)}><UserMinus className="h-4 w-4" /> Release</Btn>
              <Btn variant="primary" disabled={!canPromote} title={p.age < CONFIG.YOUTH_MIN_PROMOTE_AGE ? `Must be ${CONFIG.YOUTH_MIN_PROMOTE_AGE}+` : !canPromote ? 'Senior squad is full' : ''}
                onClick={() => { dispatch({ type: 'PROMOTE_PROSPECT', payload: { prospectId: p.id } }); ui.notify(`${p.name} promoted to the first team!`, 'success'); onClose(); }}><UserPlus className="h-4 w-4" /> Promote to first team</Btn></>}
        </div>
      </div>
    </Modal>
  );
}

/* ---------- prospects list ---------- */

export function ProspectsPanel({ state, onOpen }) {
  const a = state.academy;
  const cap = academyCapacity(a);
  // 3.1: sortable (potential is the range midpoint you can see)
  const [sort, setSort, toggle] = usePlayerSort('potential');
  const yExtra = { potential: { label: 'Potential', asc: false, get: (p) => { const [lo, hi] = prospectRange(p); return (lo + hi) / 2; } } };
  const prospects = sortPlayers(a.prospects.slice().sort((x, y) => prospectRange(y)[1] - prospectRange(x)[1] || y.ovr - x.ovr), sort, { extra: yExtra });
  return (
    <Panel title={`Prospects · ${a.prospects.length}/${cap}`} icon={GraduationCap} bodyClass="overflow-x-auto p-3 sm:p-4">
      {prospects.length === 0 ? <p className="py-8 text-center text-sm text-slate-500">No prospects in the academy. Run a youth trial or wait for the next intake.</p> : (
        <>
          <div className="mb-2"><SortPicker sort={sort} setSort={setSort} keys={['potential', 'ovr', 'age', 'position', 'name']} extra={yExtra} /></div>
          <div className="space-y-2 md:hidden">
            {prospects.map((p) => {
              const [lo, hi] = prospectRange(p);
              return (
                <button key={p.id} type="button" onClick={() => onOpen(p.id)} className="block w-full rounded-xl bg-white/[0.03] p-3 text-left ring-1 ring-inset ring-white/[0.06]">
                  <div className="flex items-center gap-2">
                    <span className="min-w-0 flex-1 truncate font-medium text-slate-100">{p.star && <span className="text-amber-300">★ </span>}{p.name}</span>
                    <PosBadge pos={p.position} /><RatingBadge value={p.ovr} />
                  </div>
                  <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-400">
                    <span>Age {p.age}</span>
                    <span className={`rounded px-1.5 py-0.5 font-bold tabular-nums ring-1 ${ratingTone(Math.round((lo + hi) / 2))}`}>{lo}–{hi}</span>
                    <PersonalityPill state={state} p={p} />
                    <span>U18 {u18Line(p)}</span>
                  </div>
                </button>
              );
            })}
          </div>
          <table className="hidden w-full min-w-[820px] text-sm md:table" data-testid="prospects">
            <thead>
              <tr className="border-b border-white/[0.06] text-left text-[11px] uppercase tracking-wider text-slate-400">
                {[['name', 'Name'], ['position', 'Pos'], ['age', 'Age'], ['ovr', 'OVR'], ['potential', 'Potential']].map(([k, h]) => <SortTh key={k} k={k} sort={sort} onSort={toggle} className="px-2.5 py-2 font-semibold">{h}</SortTh>)}
                {['Personality', 'U18 apps · goals · avg', 'Contract', 'Mentor'].map((h) => <th key={h} className="px-2.5 py-2 font-semibold">{h}</th>)}
              </tr>
            </thead>
            <tbody>
              {prospects.map((p) => {
                const [lo, hi] = prospectRange(p);
                const m = p.mentorId && state.players[p.mentorId];
                return (
                  <tr key={p.id} onClick={() => onOpen(p.id)} className="cursor-pointer border-b border-white/[0.04] hover:bg-white/[0.04]">
                    <td className="px-2.5 py-1.5 font-medium text-slate-100"><span className="inline-flex items-center gap-1.5">{p.star && <span className="text-amber-300" title="Golden generation">★</span>}{p.name}{p.nation && <NationTag code={p.nation} />}{p.unsettledUntil > state.calendar.day && <span className="rounded bg-amber-400/15 px-1 text-[10px] text-amber-200">Unsettled</span>}</span></td>
                    <td className="px-2.5 py-1.5"><PosBadge pos={p.position} /></td>
                    <td className="px-2.5 py-1.5 tabular-nums">{p.age}</td>
                    <td className="px-2.5 py-1.5"><RatingBadge value={p.ovr} /></td>
                    <td className="px-2.5 py-1.5"><span className={`inline-flex rounded px-1.5 py-0.5 text-xs font-bold tabular-nums ring-1 ${ratingTone(Math.round((lo + hi) / 2))}`}>{lo}–{hi}</span></td>
                    <td className="px-2.5 py-1.5"><PersonalityPill state={state} p={p} /></td>
                    <td className="px-2.5 py-1.5 tabular-nums text-slate-300">{u18Line(p)}</td>
                    <td className="px-2.5 py-1.5 text-[12px]">{p.contract === 'pro' ? <span className="text-emerald-300">Pro</span> : <span className="text-slate-400">Scholar</span>}</td>
                    <td className="px-2.5 py-1.5 text-[12px] text-slate-300">{m ? m.name : <span className="text-slate-600">-</span>}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </>
      )}
      <p className="mt-3 text-[11px] text-slate-500">Click a prospect for his personality, development, mentor and contract. Prospects leave at {CONFIG.YOUTH_MAX_AGE} if not promoted. Academy places grow with the facilities level.</p>
    </Panel>
  );
}

/* ---------- U18 league ---------- */

export function U18Panel({ state }) {
  const L = state.academy.league;
  if (!L || L.season !== state.calendar.season) return null;
  const rows = leagueTable(L);
  return (
    <Panel title={`U18 League · round ${L.round}/${YOUTH.LEAGUE_ROUNDS}`} icon={Trophy}
      right={<span className="text-xs text-slate-400">{L.done ? 'Season finished' : `Next game in ${Math.max(0, L.nextDay - state.calendar.day)} ${pl(Math.max(0, L.nextDay - state.calendar.day), 'days')}`} · title worth {formatMoney(YOUTH.LEAGUE_PRIZE)}</span>}>
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <table className="w-full text-[13px]" data-testid="u18-table">
          <thead><tr className="text-left text-[10.5px] uppercase tracking-wider text-slate-500">{['', 'Team', 'P', 'W', 'D', 'L', 'GD', 'Pts'].map((h, i) => <th key={i} className={`px-1.5 py-1 font-semibold ${i > 1 ? 'text-right' : ''}`}>{h}</th>)}</tr></thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={r.id} className={`border-t border-white/[0.04] ${r.user ? 'bg-emerald-400/[0.07] font-semibold text-white' : 'text-slate-300'}`}>
                <td className="px-1.5 py-1 tabular-nums text-slate-500">{i + 1}</td>
                <td className="max-w-[180px] truncate px-1.5 py-1">{r.name}</td>
                {[r.p, r.w, r.d, r.l, (r.gf - r.ga > 0 ? '+' : '') + (r.gf - r.ga), r.pts].map((v, k) => <td key={k} className="px-1.5 py-1 text-right tabular-nums">{v}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
        <div>
          <div className="mb-1 text-[11px] font-semibold uppercase tracking-[0.12em] text-slate-500">Our results</div>
          {L.results.length === 0 ? <p className="text-[13px] text-slate-500">No games yet.</p> : (
            <ul className="space-y-1">
              {L.results.slice(0, 6).map((r) => (
                <li key={r.round} className="flex items-baseline gap-2 text-[13px]">
                  <span className={`w-6 shrink-0 rounded text-center text-[11px] font-bold ${r.f > r.a ? 'bg-emerald-400/20 text-emerald-200' : r.f === r.a ? 'bg-white/10 text-slate-300' : 'bg-rose-400/20 text-rose-200'}`}>{r.f > r.a ? 'W' : r.f === r.a ? 'D' : 'L'}</span>
                  <span className="tabular-nums font-semibold">{r.f}–{r.a}</span>
                  <span className="min-w-0 flex-1 truncate text-slate-300">{r.home ? 'vs' : 'at'} {r.opp}{r.scorers.length ? <span className="text-slate-500"> · {r.scorers.join(', ')}</span> : null}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </Panel>
  );
}

/* ---------- graduates ---------- */

export function GraduatesPanel({ state, ui }) {
  const a = state.academy;
  const grads = (a.graduates || []).slice().reverse();
  const honours = (a.u18Honours || []).filter((h) => h.pos === 1);
  if (!grads.length && !honours.length) return null;
  const [gSort, setGSort] = usePlayerSort('newest', -1); // 3.1
  const gExtra = {
    newest: { label: 'Newest', asc: false, get: (x) => -grads.indexOf(x.g) },
    ovr: { label: 'Rating now', asc: false, get: (x) => (x.p ? x.p.ovr : -1) },
    age: { label: 'Age', asc: true, get: (x) => (x.p ? x.p.age : 99) },
  };
  const now = sortPlayers(grads.map((g) => ({ g, p: state.players[g.id] })), gSort, { pick: (x) => x.p || { name: x.g.name }, extra: gExtra });
  const atClub = now.filter((x) => x.p && x.p.clubId === state.userClubId).length;
  const earned = grads.reduce((x, g) => x + (g.fee || 0), 0);
  return (
    <Panel title={`Graduates · ${grads.length}`} icon={Award}
      right={<span className="text-xs text-slate-400">{atClub} in our squad · {formatMoney(earned)} earned in sales{honours.length ? ` · U18 titles: ${honours.length}` : ''}</span>}>
      {now.length > 1 && <div className="mb-2"><SortPicker sort={gSort} setSort={setGSort} keys={['newest', 'ovr', 'age']} extra={gExtra} /></div>}
      <ul className="divide-y divide-white/[0.04]" data-testid="graduates">
        {now.slice(0, 12).map(({ g, p }) => {
          const club = p && p.clubId ? state.clubs[p.clubId] : null;
          return (
            <li key={g.id} className="flex flex-wrap items-center gap-2 py-1.5 text-[13px]">
              <PosBadge pos={g.position} />
              <span className="min-w-0 flex-1 truncate font-medium text-slate-100">{p ? <PlayerName p={p} ui={ui} /> : g.name}</span>
              <span className="text-[12px] text-slate-400">{g.how === 'promoted' ? `Promoted, season ${g.season}` : g.how === 'tribunal' ? `Left via tribunal (${formatMoney(g.fee)})` : `Sold for ${formatMoney(g.fee)}`}</span>
              <span className="w-40 truncate text-right text-[12px] text-slate-300">{club ? (club.id === state.userClubId ? <span className="text-emerald-300">Our squad</span> : club.name) : 'Retired / free agent'}</span>
              {p && <RatingBadge value={p.ovr} />}
            </li>
          );
        })}
      </ul>
    </Panel>
  );
}

export { Shield };
