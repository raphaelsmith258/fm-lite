// FM-Lite · ui/playerSort.jsx — 3.1: one way to sort any list of players. See ARCHITECTURE.md.
// Click a column header (SortTh) or use the "Sort by" picker (SortPicker, handy on small screens).
// For players you haven't fully scouted, pass ctx.ovr / ctx.pot so sorting uses the estimate you can see,
// never the hidden true rating.
import { useState } from 'react';
import { POS_ORDER } from '../game/config.js';

const num = (v) => (Number.isFinite(v) ? v : -Infinity);
const posRank = (p) => (POS_ORDER[p.position] ?? 9) * 100 + (p.dpos ? p.dpos.charCodeAt(0) : 0);

/** The sort keys every player list understands. `asc` is the natural first direction. */
export const PLAYER_SORTS = {
  name: { label: 'Name', asc: true, get: (p) => String(p.name || '') },
  position: { label: 'Position', asc: true, get: (p) => posRank(p) },
  age: { label: 'Age', asc: true, get: (p) => num(p.age) },
  ovr: { label: 'Rating', asc: false, get: (p, c) => num(c.ovr ? c.ovr(p) : p.ovr) },
  potential: { label: 'Potential', asc: false, get: (p, c) => num(c.pot ? c.pot(p) : p.potential) },
  value: { label: 'Value', asc: false, get: (p) => num(p.value) },
  wage: { label: 'Wage', asc: false, get: (p) => num(p.wage) },
  contract: { label: 'Contract', asc: true, get: (p) => num(p.contractYears) },
  morale: { label: 'Morale', asc: false, get: (p) => num(p.morale) },
  form: { label: 'Form', asc: false, get: (p) => num(p.ratingCount ? p.avgRating : NaN) },
  goals: { label: 'Goals', asc: false, get: (p) => num(p.stats && p.stats.goals) },
  apps: { label: 'Apps', asc: false, get: (p) => num(p.stats && p.stats.apps) },
};

/** [sort, setSort, toggle]: toggle(key) flips direction on the same key, else starts in that key's natural direction. */
export function usePlayerSort(key = 'ovr', dir = null) {
  const [sort, setSort] = useState({ key, dir: dir ?? (PLAYER_SORTS[key] && PLAYER_SORTS[key].asc ? 1 : -1) });
  const toggle = (k) => setSort((s) => (s.key === k ? { key: k, dir: -s.dir } : { key: k, dir: PLAYER_SORTS[k] && PLAYER_SORTS[k].asc ? 1 : -1 }));
  return [sort, setSort, toggle];
}

/**
 * Sorts a copy of `list`. `pick` gets the player from a row (rows can be listings, reports, etc.).
 * `extra` adds list-specific keys: { asking: { label, asc, get: (row) => n } } — those getters get the row.
 */
export function sortPlayers(list, sort, { pick = (x) => x, ctx = {}, extra = {} } = {}) {
  const def = extra[sort.key] || PLAYER_SORTS[sort.key];
  if (!def) return list.slice();
  const val = (row) => (extra[sort.key] ? def.get(row) : def.get(pick(row), ctx));
  return list.slice().sort((a, b) => {
    const va = val(a);
    const vb = val(b);
    const cmp = typeof va === 'string' || typeof vb === 'string' ? String(va).localeCompare(String(vb)) : va - vb;
    return cmp * sort.dir || String(pick(a).name || '').localeCompare(String(pick(b).name || ''));
  });
}

/** A clickable table header. */
export function SortTh({ k, sort, onSort, children, className = 'px-3 py-2', title }) {
  const on = sort.key === k;
  return (
    <th className={className} title={title} aria-sort={on ? (sort.dir > 0 ? 'ascending' : 'descending') : 'none'}>
      <button type="button" onClick={() => onSort(k)} className={`inline-flex items-center gap-0.5 uppercase tracking-wider hover:text-slate-200 ${on ? 'text-emerald-300' : ''}`}>
        {children}{on ? (sort.dir > 0 ? ' ↑' : ' ↓') : ''}
      </button>
    </th>
  );
}

/** "Sort by [▾] [↑↓]" for card lists and small screens. `keys`: which sorts to offer; `extra` for list-specific ones. */
export function SortPicker({ sort, setSort, keys, extra = {}, className = '' }) {
  const label = (k) => (extra[k] || PLAYER_SORTS[k] || { label: k }).label;
  const natural = (k) => ((extra[k] || PLAYER_SORTS[k] || {}).asc ? 1 : -1);
  return (
    <label className={`inline-flex items-center gap-1.5 text-xs text-slate-400 ${className}`} data-testid="sort-picker">
      Sort by
      <select value={sort.key} onChange={(e) => setSort({ key: e.target.value, dir: natural(e.target.value) })}
        className="rounded-md border border-slate-700 bg-slate-950 px-2 py-1 text-xs text-slate-100">
        {keys.map((k) => <option key={k} value={k}>{label(k)}</option>)}
      </select>
      <button type="button" title={sort.dir > 0 ? 'Ascending' : 'Descending'} onClick={() => setSort((s) => ({ ...s, dir: -s.dir }))}
        className="rounded-md border border-slate-700 px-2 py-1 text-slate-200 hover:border-slate-500">{sort.dir > 0 ? '↑' : '↓'}</button>
    </label>
  );
}
