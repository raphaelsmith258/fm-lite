// FM-Lite · ui/panels/Staff.jsx
// FM-style backroom staff (2.3): your staff by post, a staff search with the job market, and staff profiles.
import { scaleLabel, showVal } from '../attrDisplay.js';
import { TraitBadge } from './Assistant.jsx';
import { STAFF_TRAITS, staffTrait } from '../../game/systems/staffplus.js';
import { ClipboardList, Dumbbell, Hand, HeartPulse, Search, Sprout, Stethoscope, Telescope, UserCog, UserMinus, UserPlus } from 'lucide-react';
import { useMemo, useState } from 'react';
import { NATIONS, STAFF_ROLES } from '../../game/config.js';
import { getUserClub } from '../../game/selectors.js';
import {
  STAFF_ATTRS, ratingStars, roleRating, staffCompensation, staffDemand, staffEffectText, staffInRole, staffPayoff,
  staffWouldJoin, userStaffWageBill,
} from '../../game/systems/staff.js';
import { formatMoney } from '../../game/utils.js';
import { Btn, Modal, Panel, Segmented } from '../primitives.jsx';

export const STAFF_ICON = { assistant: ClipboardList, coach: Dumbbell, gkcoach: Hand, fitness: HeartPulse, physio: Stethoscope, youth: Sprout, scout: Telescope };

/** Half-star display, like FM. */
export function StaffStars({ rating, size = 'text-sm' }) {
  const stars = ratingStars(rating);
  return (
    <span className={`whitespace-nowrap tracking-tight ${size}`} title={`${rating.toFixed(1)} / 20`}>
      {Array.from({ length: 5 }, (_, i) => {
        const fill = stars - i;
        return <span key={i} className={fill >= 1 ? 'text-amber-300' : fill >= 0.5 ? 'text-amber-300/60' : 'text-slate-700'}>{fill >= 0.5 && fill < 1 ? '⯪' : '★'}</span>;
      })}
    </span>
  );
}

const attrTone = (v) => (v >= 16 ? 'text-emerald-300' : v >= 12 ? 'text-lime-300' : v >= 8 ? 'text-slate-200' : 'text-rose-300');
const flag = (p) => (NATIONS[p.nation] ? NATIONS[p.nation].flag : '');
/** The attributes that matter for a role, strongest weight first. */
const keyAttrs = (role) => Object.entries(STAFF_ROLES[role].weights).sort((a, b) => b[1] - a[1]).map(([k]) => k);
const attrLabel = Object.fromEntries(STAFF_ATTRS);

export function StaffPanel({ state, dispatch, ui }) {
  const club = getUserClub(state);
  const [search, setSearch] = useState(null); // role to search for, or 'any'
  const [releasing, setReleasing] = useState(null);
  const season = state.calendar.season;
  return (
    <Panel title={`Backroom Staff · ${formatMoney(userStaffWageBill(state))}/wk`} icon={UserCog}
      right={<Btn size="sm" onClick={() => setSearch('any')}><Search className="h-4 w-4" /> Staff search</Btn>}>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[760px] text-sm">
          <thead>
            <tr className="border-b border-slate-800 text-[11px] uppercase tracking-wider text-slate-400">
              {['Post', 'Name', 'Ability', 'Key attributes', 'Effect', 'Wage', 'Contract', ''].map((h) => <th key={h} className="px-2 py-2 text-left font-semibold">{h}</th>)}
            </tr>
          </thead>
          <tbody>
            {Object.entries(STAFF_ROLES).flatMap(([role, def]) => {
              const people = staffInRole(state, club.id, role);
              const Icon = STAFF_ICON[role] || UserCog;
              return Array.from({ length: def.slots }, (_, i) => {
                const p = people[i];
                const post = <span className="flex items-center gap-2 whitespace-nowrap text-slate-300"><Icon className="h-4 w-4 text-emerald-400" />{def.label}</span>;
                if (!p) {
                  return (
                    <tr key={`${role}-${i}`} className="border-b border-slate-800/60">
                      <td className="px-2 py-2">{post}</td>
                      <td className="px-2 py-2 italic text-amber-300" colSpan={6}>Vacant: {def.desc}</td>
                      <td className="px-2 py-2 text-right"><Btn size="sm" variant="primary" onClick={() => setSearch(role)}><UserPlus className="h-4 w-4" /> Find</Btn></td>
                    </tr>
                  );
                }
                const r = roleRating(p, role);
                const lastYear = p.contractEnd <= season;
                return (
                  <tr key={p.id} className="border-b border-slate-800/60 hover:bg-slate-800/30">
                    <td className="px-2 py-2">{post}</td>
                    <td className="px-2 py-2"><button type="button" className="text-left font-semibold text-slate-100 hover:text-emerald-300" onClick={() => ui.openStaff(p.id)}>{flag(p)} {p.name}</button><TraitBadge person={p} />{p.exPlayerOf && <span className="ml-1 rounded bg-amber-400/15 px-1 text-[10px] text-amber-200" title="A former player of your club: he'll join for 30% less">Ex-player</span>}{p.unsettled && <span className="ml-1 rounded bg-amber-400/15 px-1 text-[10px] text-amber-200">Unsettled</span>} <span className="text-xs text-slate-500">{p.age}</span></td>
                    <td className="px-2 py-2"><StaffStars rating={r} /></td>
                    <td className="px-2 py-2 text-xs text-slate-400">{keyAttrs(role).slice(0, 3).map((k) => <span key={k} className="mr-2 whitespace-nowrap">{attrLabel[k].split(' ')[0]} <b className={attrTone(p.attrs[k])}>{showVal(p.attrs[k])}</b></span>)}</td>
                    <td className="px-2 py-2 text-xs text-slate-300">{staffEffectText(role, r)}</td>
                    <td className="whitespace-nowrap px-2 py-2 tabular-nums text-slate-300">{formatMoney(p.wage)}/wk</td>
                    <td className={`whitespace-nowrap px-2 py-2 text-xs ${lastYear ? 'font-semibold text-amber-300' : 'text-slate-400'}`}>{lastYear ? 'Ends this season' : `Until S${p.contractEnd}`}</td>
                    <td className="whitespace-nowrap px-2 py-2 text-right">
                      {lastYear && <Btn size="sm" variant="primary" onClick={() => { dispatch({ type: 'RENEW_STAFF', payload: { personId: p.id, years: 2 } }); ui.notify(`${p.name} signs a new 2-year contract.`, 'success'); }}>Renew</Btn>}
                      {releasing === p.id ? (
                        <span className="ml-1 inline-flex gap-1">
                          <Btn size="sm" variant="danger" onClick={() => { dispatch({ type: 'RELEASE_STAFF', payload: { personId: p.id } }); setReleasing(null); ui.notify(`${p.name} released.`, 'info'); }}>Pay {formatMoney(staffPayoff(state, p))}</Btn>
                          <Btn size="sm" variant="ghost" onClick={() => setReleasing(null)}>×</Btn>
                        </span>
                      ) : <Btn size="sm" variant="ghost" className="ml-1" title="Release" onClick={() => setReleasing(p.id)}><UserMinus className="h-4 w-4" /></Btn>}
                    </td>
                  </tr>
                );
              });
            })}
          </tbody>
        </table>
      </div>
      <p className="mt-2 text-[11px] text-slate-500">Ability is how good each person is in their post (stars, from {scaleLabel()} attributes). Coaches drive player development, the goalkeeping coach develops keepers, the physio and fitness coach handle injuries and recovery, the head of youth lifts academy intakes, the assistant helps new tactics sink in, and scouts judge players. Every club has the same posts, so rivals' staff matter too.</p>
      {search && <StaffSearchModal state={state} dispatch={dispatch} ui={ui} initialRole={search === 'any' ? 'coach' : search} onClose={() => setSearch(null)} />}
    </Panel>
  );
}

/** The staff job market: free agents, or anyone (staff at other clubs cost compensation). */
export function StaffSearchModal({ state, dispatch, ui, initialRole, onClose }) {
  const club = getUserClub(state);
  const [role, setRole] = useState(initialRole);
  const [scope, setScope] = useState('Free agents');
  const [years, setYears] = useState(2);
  const vacancy = staffInRole(state, club.id, role).length < STAFF_ROLES[role].slots;
  const rows = useMemo(() => Object.values(state.people || {})
    .filter((p) => p.clubId !== club.id && (scope === 'Free agents' ? !p.clubId && p.role === role : p.role === role || !p.clubId))
    .map((p) => ({ p, r: roleRating(p, role) }))
    .sort((a, b) => b.r - a.r)
    .slice(0, 60), [state.people, club.id, scope, role]);
  return (
    <Modal title="Staff search" onClose={onClose} wide>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <select value={role} onChange={(e) => setRole(e.target.value)} className="rounded-lg border border-slate-700 bg-slate-950 px-2 py-1.5 text-sm">
          {Object.entries(STAFF_ROLES).map(([k, d]) => <option key={k} value={k}>{d.label}</option>)}
        </select>
        <Segmented size="sm" options={['Free agents', 'All staff']} value={scope} onChange={setScope} />
        <span className="text-xs text-slate-400">Contract:</span>
        <Segmented size="sm" options={['1', '2', '3', '4']} value={String(years)} onChange={(v) => setYears(Number(v))} />
        <span className="text-xs text-slate-400">years</span>
        <span className={`ml-auto text-xs ${vacancy ? 'text-emerald-300' : 'text-amber-300'}`}>{vacancy ? `You have a free ${STAFF_ROLES[role].label} post.` : `No free ${STAFF_ROLES[role].label} post: release someone first.`}</span>
      </div>
      <div className="max-h-[60vh] overflow-auto rounded-lg border border-slate-800">
        <table className="w-full min-w-[720px] text-sm">
          <thead className="sticky top-0 bg-slate-900">
            <tr className="text-[11px] uppercase tracking-wider text-slate-400">
              {['Name', 'Age', 'Club', `As ${STAFF_ROLES[role].label}`, 'Key attributes', 'Asks', 'Fee', ''].map((h) => <th key={h} className="px-2 py-2 text-left font-semibold">{h}</th>)}
            </tr>
          </thead>
          <tbody>
            {rows.map(({ p, r }) => {
              const from = p.clubId ? state.clubs[p.clubId] : null;
              const fee = from ? staffCompensation(p) : 0;
              const ask = staffDemand(p, role, club);
              const join = staffWouldJoin(state, p, club);
              const blocked = !vacancy ? 'No free post' : !join.ok ? join.reason : club.budget < fee ? 'Not enough budget for the fee' : null;
              return (
                <tr key={p.id} className="border-t border-slate-800/60 hover:bg-slate-800/30">
                  <td className="px-2 py-1.5"><button type="button" className="text-left font-semibold hover:text-emerald-300" onClick={() => ui.openStaff(p.id)}>{flag(p)} {p.name}</button><TraitBadge person={p} />{p.exPlayerOf && <span className="ml-1 rounded bg-amber-400/15 px-1 text-[10px] text-amber-200" title="A former player of your club: he'll join for 30% less">Ex-player</span>}{p.role !== role && <span className="ml-1 text-[11px] text-slate-500">({STAFF_ROLES[p.role].label})</span>}</td>
                  <td className="px-2 py-1.5 text-slate-400">{p.age}</td>
                  <td className="px-2 py-1.5 text-xs text-slate-400">{from ? from.name : 'Free agent'}</td>
                  <td className="px-2 py-1.5"><StaffStars rating={r} /></td>
                  <td className="px-2 py-1.5 text-xs text-slate-400">{keyAttrs(role).slice(0, 3).map((k) => <span key={k} className="mr-2 whitespace-nowrap">{attrLabel[k].split(' ')[0]} <b className={attrTone(p.attrs[k])}>{showVal(p.attrs[k])}</b></span>)}</td>
                  <td className="whitespace-nowrap px-2 py-1.5 tabular-nums">{formatMoney(ask)}/wk</td>
                  <td className="whitespace-nowrap px-2 py-1.5 tabular-nums text-slate-400">{fee ? formatMoney(fee) : '—'}</td>
                  <td className="px-2 py-1.5 text-right">
                    <Btn size="sm" variant="primary" disabled={!!blocked} title={blocked || ''}
                      onClick={() => { dispatch({ type: 'HIRE_STAFF', payload: { personId: p.id, role, years } }); ui.notify(`${p.name} appointed as ${STAFF_ROLES[role].label}.`, 'success'); onClose(); }}>
                      {from ? 'Approach' : 'Hire'}
                    </Btn>
                  </td>
                </tr>
              );
            })}
            {!rows.length && <tr><td colSpan={8} className="px-3 py-6 text-center text-slate-500">Nobody available. Try "All staff".</td></tr>}
          </tbody>
        </table>
      </div>
      <p className="mt-2 text-[11px] text-slate-500">Free agents join if your club is big enough for them and you pay what they ask. Staff at other clubs only move for a step up, and their club wants about half a year's wages in compensation.</p>
    </Modal>
  );
}

/** A member of staff: attributes, how good they'd be in every post, contract and career. */
export function StaffProfileModal({ state, personId, ui, onClose }) {
  const p = state.people && state.people[personId];
  if (!p) return <Modal title="Staff" onClose={onClose}><p className="text-sm text-slate-400">This person has retired.</p></Modal>;
  const club = p.clubId ? state.clubs[p.clubId] : null;
  const roles = Object.keys(STAFF_ROLES).map((role) => ({ role, r: roleRating(p, role) })).sort((a, b) => b.r - a.r);
  return (
    <Modal title={`${flag(p)} ${p.name}`} onClose={onClose} wide>
      <div className="mb-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-slate-300">
        <span>{STAFF_ROLES[p.role].label}{club ? <> at <button type="button" className="font-semibold hover:text-emerald-300" onClick={() => { onClose(); ui.openClub(club.id); }}>{club.name}</button></> : ' · free agent'}</span>
        <span className="text-slate-400">Age {p.age}</span>
        <span className="text-slate-400">{NATIONS[p.nation] ? NATIONS[p.nation].name : p.nation}</span>
        {club && <span className="text-slate-400">{formatMoney(p.wage)}/wk until S{p.contractEnd}</span>}
        <span className="text-slate-400">Reputation {p.rep}</span>
        <span className="text-slate-300">Personality: <TraitBadge person={p} /> <span className="text-xs text-slate-400">{STAFF_TRAITS[staffTrait(p)].desc}</span></span>
      </div>
      <div className="grid gap-6 md:grid-cols-2">
        <div>
          <div className="mb-1 text-[11px] font-semibold uppercase tracking-wider text-slate-400">Attributes</div>
          {STAFF_ATTRS.map(([k, label]) => (
            <div key={k} className="flex items-center gap-2 py-0.5 text-sm">
              <span className="w-44 shrink-0 text-slate-300">{label}</span>
              <div className="h-1.5 min-w-[48px] flex-1 overflow-hidden rounded bg-slate-800"><div className={`h-full rounded ${p.attrs[k] >= 16 ? 'bg-emerald-400' : p.attrs[k] >= 12 ? 'bg-lime-400' : p.attrs[k] >= 8 ? 'bg-slate-400' : 'bg-rose-400'}`} style={{ width: `${p.attrs[k] * 5}%` }} /></div>
              <b className={`w-6 shrink-0 text-right tabular-nums ${attrTone(p.attrs[k])}`}>{showVal(p.attrs[k])}</b>
            </div>
          ))}
        </div>
        <div>
          <div className="mb-1 text-[11px] font-semibold uppercase tracking-wider text-slate-400">Suited to</div>
          {roles.map(({ role, r }) => (
            <div key={role} className="flex items-center justify-between gap-2 py-0.5 text-sm">
              <span className={role === p.role ? 'font-semibold text-emerald-300' : 'text-slate-300'}>{STAFF_ROLES[role].label}</span>
              <StaffStars rating={r} />
            </div>
          ))}
          {(p.history || []).length > 0 && (
            <>
              <div className="mb-1 mt-3 text-[11px] font-semibold uppercase tracking-wider text-slate-400">Career</div>
              {p.history.slice().reverse().map((h, i) => <div key={i} className="text-xs text-slate-400">S{h.season}: {STAFF_ROLES[h.role] ? STAFF_ROLES[h.role].label : h.role}, {h.club}</div>)}
            </>
          )}
        </div>
      </div>
    </Modal>
  );
}

/** A club's staff in a few lines (club quick view). */
export function ClubStaffList({ state, clubId, ui }) {
  return (
    <div className="grid gap-x-4 gap-y-1 sm:grid-cols-2">
      {Object.keys(STAFF_ROLES).flatMap((role) => staffInRole(state, clubId, role).map((p) => (
        <button key={p.id} type="button" onClick={() => ui.openStaff(p.id)} className="flex items-center justify-between gap-2 rounded px-1 py-0.5 text-left text-xs hover:bg-slate-800/60">
          <span className="min-w-0 truncate"><span className="text-slate-500">{STAFF_ROLES[role].label}:</span> {p.name}</span>
          <StaffStars rating={roleRating(p, role)} size="text-xs" />
        </button>
      )))}
    </div>
  );
}
