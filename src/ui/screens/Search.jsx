// FM-Lite · ui/screens/Search.jsx (2.33): search every player in the game, with saved searches.
import { attrScale100, showVal } from '../attrDisplay.js';
import { scaled } from '../../game/moneyScale.js';
import { useDeferredValue, useMemo, useState } from 'react';
import { Bookmark, BookmarkCheck, GitCompare, RotateCcw, Save, SearchIcon, SlidersHorizontal, X } from 'lucide-react';
import { DIVISION_NAMES, NATIONS, POSITIONS, activeDivs } from '../../game/config.js';
import { ATTRS } from '../../game/engine/match.js';
import { MAX_COMPARE, SEARCH_DEFAULTS, SORTS, STATUS_OPTIONS, searchPlayers } from '../../game/systems/search.js';
import { formatMoney } from '../../game/utils.js';
import { PlayerName, RatingCell } from '../panels/Features.jsx';
import { Btn, Panel, PosBadge, Segmented } from '../primitives.jsx';

const VALUE_STEPS = scaled([0, 250000, 500000, 1000000, 2500000, 5000000, 10000000, 25000000]);
const WAGE_STEPS = scaled([0, 2000, 5000, 10000, 20000, 40000, 80000]);
const input = 'w-full rounded-lg bg-slate-950/60 px-2.5 py-1.5 text-[13px] text-slate-100 ring-1 ring-inset ring-white/10 focus:outline-none focus:ring-emerald-400/50';
const label = 'mb-1 block text-[10.5px] font-semibold uppercase tracking-wider text-slate-500';

export function SearchTab({ state, dispatch, ui }) {
  const [f, setF] = useState(SEARCH_DEFAULTS);
  const [shown, setShown] = useState(50);
  const [saveName, setSaveName] = useState(null);
  const deferred = useDeferredValue(f);
  const res = useMemo(() => searchPlayers(state, deferred), [state.players, state.market, state.scouting, state.calendar.day, deferred]); // eslint-disable-line react-hooks/exhaustive-deps
  const set = (patch) => { setF((x) => ({ ...x, ...patch })); setShown(50); };
  const saved = state.scouting.savedSearches || [];
  const compare = state.scouting.compare || [];
  const sortBy = (key) => set({ sort: key, dir: f.sort === key ? (f.dir === 'desc' ? 'asc' : 'desc') : key === 'name' || key === 'age' ? 'asc' : 'desc' });
  const shortlist = new Set(state.scouting.shortlist);
  const Th = ({ k, children, right }) => (
    <th className={`px-2 py-1.5 font-semibold ${right ? 'text-right' : 'text-left'}`}>
      {k ? <button type="button" onClick={() => sortBy(k)} className={`hover:text-slate-200 ${f.sort === k ? 'text-emerald-300' : ''}`}>{children}{f.sort === k ? (f.dir === 'desc' ? ' ↓' : ' ↑') : ''}</button> : children}
    </th>
  );
  return (
    <div className="grid gap-4 xl:grid-cols-[300px_minmax(0,1fr)]">
      <Panel title="Search filters" icon={SlidersHorizontal} right={<Btn size="sm" variant="ghost" onClick={() => { setF(SEARCH_DEFAULTS); setShown(50); }}><RotateCcw className="h-3.5 w-3.5" /> Reset</Btn>}>
        <div className="space-y-3" data-testid="search-filters">
          <div><span className={label}>Name</span><input className={input} value={f.text} placeholder="Any name" onChange={(e) => set({ text: e.target.value })} /></div>
          <div><span className={label}>Position</span><Segmented size="sm" options={['ALL', ...POSITIONS]} value={f.pos} onChange={(v) => set({ pos: v })} /></div>
          <div className="grid grid-cols-2 gap-2">
            <div><span className={label}>Age from</span><input type="number" className={input} value={f.ageMin} min={15} max={45} onChange={(e) => set({ ageMin: Number(e.target.value) || 15 })} /></div>
            <div><span className={label}>to</span><input type="number" className={input} value={f.ageMax} min={15} max={45} onChange={(e) => set({ ageMax: Number(e.target.value) || 45 })} /></div>
            <div><span className={label}>Min ability</span><input type="number" className={input} value={f.ovrMin || ''} placeholder="Any" onChange={(e) => set({ ovrMin: Number(e.target.value) || 0 })} /></div>
            <div><span className={label}>Min potential</span><input type="number" className={input} value={f.potMin || ''} placeholder="Any" onChange={(e) => set({ potMin: Number(e.target.value) || 0 })} /></div>
          </div>
          <div><span className={label}>Availability</span>
            <select className={input} value={f.status} onChange={(e) => set({ status: e.target.value })}>{STATUS_OPTIONS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div><span className={label}>Nationality</span>
              <select className={input} value={f.nation} onChange={(e) => set({ nation: e.target.value })}><option value="">Any</option>{Object.entries(NATIONS).map(([c, n]) => <option key={c} value={c}>{n.name}</option>)}</select>
            </div>
            <div><span className={label}>League</span>
              <select className={input} value={f.div} onChange={(e) => set({ div: e.target.value })}><option value="">Any</option>{activeDivs(state).map((d) => <option key={d} value={d}>{DIVISION_NAMES[d]}</option>)}</select>
            </div>
            <div><span className={label}>Max value</span>
              <select className={input} value={f.maxValue} onChange={(e) => set({ maxValue: Number(e.target.value) })}>{VALUE_STEPS.map((v) => <option key={v} value={v}>{v ? formatMoney(v) : 'Any'}</option>)}</select>
            </div>
            <div><span className={label}>Max wage</span>
              <select className={input} value={f.maxWage} onChange={(e) => set({ maxWage: Number(e.target.value) })}>{WAGE_STEPS.map((v) => <option key={v} value={v}>{v ? `${formatMoney(v)}/wk` : 'Any'}</option>)}</select>
            </div>
          </div>
          <div>
            <span className={label}>Attributes (minimum)</span>
            {(f.attrs || []).map((a, i) => (
              <div key={i} className="mb-1.5 flex gap-1.5">
                <select className={input} value={a.key} onChange={(e) => set({ attrs: f.attrs.map((x, j) => (j === i ? { ...x, key: e.target.value } : x)) })}>{ATTRS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
                <input type="number" min={1} max={attrScale100() ? 99 : 20} className={`${input} w-16`} value={showVal(a.min)} onChange={(e) => set({ attrs: f.attrs.map((x, j) => (j === i ? { ...x, min: attrScale100() ? Math.round((Number(e.target.value) || 0) / 5) : Number(e.target.value) || 0 } : x)) })} />
                <button type="button" aria-label="Remove attribute filter" className="px-1 text-slate-500 hover:text-rose-300" onClick={() => set({ attrs: f.attrs.filter((_, j) => j !== i) })}><X className="h-4 w-4" /></button>
              </div>
            ))}
            {(f.attrs || []).length < 3 && <Btn size="sm" variant="ghost" onClick={() => set({ attrs: [...(f.attrs || []), { key: 'pace', min: 14 }] })}>+ Add attribute</Btn>}
          </div>
          <label className="flex items-center gap-2 text-[12.5px] text-slate-300"><input type="checkbox" checked={f.knownOnly} onChange={(e) => set({ knownOnly: e.target.checked })} /> Fully scouted players only</label>
          <label className="flex items-center gap-2 text-[12.5px] text-slate-300"><input type="checkbox" checked={f.mine} onChange={(e) => set({ mine: e.target.checked })} /> Include my players</label>
          <div className="border-t border-white/[0.06] pt-3">
            <span className={label}>Saved searches</span>
            {saved.length > 0 && <div className="mb-2 flex flex-wrap gap-1.5">{saved.map((x) => (
              <span key={x.name} className="inline-flex items-center gap-1 rounded-lg bg-white/[0.05] px-2 py-0.5 text-[12px] ring-1 ring-inset ring-white/10">
                <button type="button" className="text-slate-200 hover:text-emerald-300" onClick={() => { setF({ ...SEARCH_DEFAULTS, ...x.filters }); setShown(50); }}>{x.name}</button>
                <button type="button" aria-label={`Delete ${x.name}`} className="text-slate-500 hover:text-rose-300" onClick={() => dispatch({ type: 'SEARCH_DELETE', payload: { name: x.name } })}><X className="h-3 w-3" /></button>
              </span>
            ))}</div>}
            {saveName === null ? <Btn size="sm" onClick={() => setSaveName('')}><Save className="h-3.5 w-3.5" /> Save this search</Btn> : (
              <div className="flex gap-1.5">
                <input autoFocus className={input} value={saveName} placeholder="Name, e.g. Young strikers" onChange={(e) => setSaveName(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && saveName.trim()) { dispatch({ type: 'SEARCH_SAVE', payload: { name: saveName.trim(), filters: f } }); setSaveName(null); } }} />
                <Btn size="sm" variant="primary" disabled={!saveName.trim()} onClick={() => { dispatch({ type: 'SEARCH_SAVE', payload: { name: saveName.trim(), filters: f } }); setSaveName(null); }}>Save</Btn>
              </div>
            )}
          </div>
        </div>
      </Panel>
      <Panel title={`Player search · ${res.total.toLocaleString('en-GB')} player${res.total === 1 ? '' : 's'}`} icon={SearchIcon} bodyClass="p-0">
        {res.hidden > 0 && <p className="border-b border-white/[0.06] px-4 py-2 text-[12px] text-amber-200">{res.hidden} more player{res.hidden === 1 ? '' : 's'} might match, but we don't know their attributes well enough yet. Scout them to check.</p>}
        <div className="overflow-x-auto">
          <table className="w-full min-w-[920px] text-[13px]" data-testid="search-results">
            <thead><tr className="border-b border-white/[0.06] text-[10.5px] uppercase tracking-wider text-slate-500">
              <th className="w-8 px-2" title="Compare (up to 4)"><GitCompare className="h-3.5 w-3.5" /></th>
              <Th k="name">{SORTS.name}</Th><Th>Pos</Th><Th k="age">Age</Th><Th>Club</Th><Th k="ovr">OVR</Th><Th k="pot">POT</Th>
              <Th k="value" right>Value</Th><Th k="wage" right>Wage</Th><Th right>Contract</Th><Th k="form" right>Form</Th><Th k="goals" right>Goals</Th><Th k="knowledge" right>Known</Th><th className="w-8" />
            </tr></thead>
            <tbody>
              {res.rows.slice(0, shown).map(({ p, v, listing, form }) => {
                const club = p.clubId ? state.clubs[p.clubId] : null;
                const inCompare = compare.includes(p.id);
                const sl = shortlist.has(p.id);
                return (
                  <tr key={p.id} className={`border-b border-slate-800/50 hover:bg-white/[0.02] ${p.clubId === state.userClubId ? 'bg-emerald-500/[0.04]' : ''}`}>
                    <td className="px-2"><input type="checkbox" aria-label={`Compare ${p.name}`} checked={inCompare} disabled={!inCompare && compare.length >= MAX_COMPARE} onChange={() => dispatch({ type: 'COMPARE_TOGGLE', payload: { playerId: p.id } })} /></td>
                    <td className="max-w-[200px] px-2 py-1.5"><PlayerName p={p} ui={ui} className="font-semibold text-slate-100" /><span className="ml-1 text-[10.5px] text-slate-500">{p.nation}</span></td>
                    <td className="px-2"><PosBadge pos={p.position} dpos={p.dpos} alt={p.dalt} /></td>
                    <td className="px-2 tabular-nums">{p.age}</td>
                    <td className="max-w-[160px] truncate px-2 text-slate-300">{club ? club.name : <span className="text-emerald-300">Free agent</span>}{listing && club ? <span className="ml-1 text-[10.5px] text-amber-300">listed</span> : null}</td>
                    <td className="px-2"><RatingCell player={p} field="ovr" known={v.known} k={v.k} /></td>
                    <td className="px-2"><RatingCell player={p} field="potential" known={v.known} k={v.k} /></td>
                    <td className="px-2 text-right tabular-nums text-slate-300">{formatMoney(p.value)}</td>
                    <td className="px-2 text-right tabular-nums text-slate-400">{formatMoney(p.wage)}</td>
                    <td className={`px-2 text-right tabular-nums ${p.clubId && p.contractYears <= 1 ? 'text-amber-300' : 'text-slate-400'}`}>{p.clubId ? `${p.contractYears}y` : '—'}</td>
                    <td className="px-2 text-right tabular-nums text-slate-300">{form ? form.toFixed(1) : '—'}</td>
                    <td className="px-2 text-right tabular-nums text-slate-300">{p.stats ? p.stats.goals : 0}</td>
                    <td className={`px-2 text-right tabular-nums ${v.known ? 'text-emerald-300' : 'text-slate-500'}`}>{v.k}%</td>
                    <td className="px-2"><button type="button" aria-label={sl ? 'Remove from shortlist' : 'Add to shortlist'} className={sl ? 'text-amber-300' : 'text-slate-600 hover:text-slate-300'} onClick={() => dispatch({ type: sl ? 'SHORTLIST_REMOVE' : 'SHORTLIST_ADD', payload: { playerId: p.id } })}>{sl ? <BookmarkCheck className="h-4 w-4" /> : <Bookmark className="h-4 w-4" />}</button></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {!res.rows.length && <p className="p-4 text-sm text-slate-400">No players match. Try loosening a filter.</p>}
        <div className="flex items-center gap-3 px-4 py-3 text-[12px] text-slate-500">
          {shown < res.rows.length && <Btn size="sm" onClick={() => setShown((n) => n + 50)}>Show 50 more</Btn>}
          <span>Showing {Math.min(shown, res.rows.length)} of {res.total.toLocaleString('en-GB')}{res.total > res.rows.length ? ` (top ${res.rows.length} by your sort)` : ''}. Dashed ratings are estimates; tick up to {MAX_COMPARE} players to compare them.</span>
        </div>
      </Panel>
    </div>
  );
}
