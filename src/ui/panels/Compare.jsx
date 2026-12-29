// FM-Lite · ui/panels/Compare.jsx (2.33): compare up to four players side by side.
// A small tray follows the manager around the game; "Compare" opens the full view.
import { pl } from '../../game/plural.js';
import { useState } from 'react';
import { GitCompare, X } from 'lucide-react';
import { AI, ATTR_GROUPS, attrTile } from '../../game/engine/match.js';
import { showAttr, showVal } from '../attrDisplay.js';
import { NATIONS } from '../../game/config.js';
import { compareRows, playerView, radarOf } from '../../game/systems/search.js';
import { formatMoney } from '../../game/utils.js';
import { Btn, Modal, PosBadge } from '../primitives.jsx';

export const COMPARE_COLOURS = ['#34d399', '#60a5fa', '#f472b6', '#fbbf24'];

export function CompareTray({ state, dispatch, ui }) {
  const ids = (state.scouting && state.scouting.compare) || [];
  const [open, setOpen] = useState(false);
  const players = ids.map((id) => state.players[id]).filter(Boolean);
  if (!players.length) return null;
  return (
    <>
      <div className="fixed bottom-4 left-1/2 z-40 flex max-w-[95vw] -translate-x-1/2 items-center gap-2 rounded-2xl bg-slate-900/95 px-3 py-2 shadow-[0_18px_40px_-12px_rgba(0,0,0,0.8)] ring-1 ring-white/10 backdrop-blur" data-testid="compare-tray">
        <GitCompare className="h-4 w-4 text-sky-300" />
        {players.map((p, i) => (
          <span key={p.id} className="inline-flex items-center gap-1.5 rounded-lg bg-white/[0.05] py-0.5 pl-2 pr-1 text-[12.5px]">
            <span className="h-2 w-2 rounded-full" style={{ background: COMPARE_COLOURS[i] }} />
            <span className="max-w-[120px] truncate text-slate-100">{p.name}</span>
            <button type="button" aria-label={`Remove ${p.name} from comparison`} className="text-slate-500 hover:text-rose-300" onClick={() => dispatch({ type: 'COMPARE_TOGGLE', payload: { playerId: p.id } })}><X className="h-3.5 w-3.5" /></button>
          </span>
        ))}
        <Btn size="sm" variant="primary" disabled={players.length < 2} onClick={() => setOpen(true)}>{players.length < 2 ? 'Add another player' : `Compare ${players.length}`}</Btn>
        <button type="button" className="text-[11.5px] text-slate-500 hover:text-slate-300" onClick={() => dispatch({ type: 'COMPARE_CLEAR' })}>Clear</button>
      </div>
      {open && players.length >= 2 && <CompareModal state={state} players={players} dispatch={dispatch} ui={ui} onClose={() => setOpen(false)} />}
    </>
  );
}

const range = (r) => (!r ? '?' : r[0] === r[1] ? String(showVal(r[0])) : `${showVal(r[0])}–${showVal(r[1])}`);
const mid = (r) => (r ? (r[0] + r[1]) / 2 : -1);

export function CompareModal({ state, players, dispatch, ui, onClose }) {
  const views = players.map((p) => playerView(state, p));
  const kind = players.every((p) => p.position === 'GK') ? 'gk' : 'outfield';
  const radars = players.map((p) => radarOf(state, p, kind));
  const rows = compareRows(state, players);
  const cols = `minmax(140px,1.2fr) repeat(${players.length}, minmax(0,1fr))`;
  const facts = [
    ['Ability', (p, v) => range(v.ovr), (p, v) => mid(v.ovr)],
    ['Potential', (p, v) => range(v.pot), (p, v) => mid(v.pot)],
    ['Age', (p) => p.age, null],
    ['Value', (p) => formatMoney(p.value), null],
    ['Wage', (p) => `${formatMoney(p.wage)}/wk`, null],
    ['Contract', (p) => (p.clubId ? `${p.contractYears} year${p.contractYears === 1 ? '' : 's'}` : 'Free agent'), null],
    ['Apps / goals / assists', (p) => `${p.stats.apps} / ${p.stats.goals} / ${p.stats.assists}`, null],
    ['Avg rating', (p) => (p.ratingCount ? p.avgRating.toFixed(2) : '—'), (p) => (p.ratingCount ? p.avgRating : -1)],
    ['Goals + assists per 90', (p) => (p.stats.min >= 90 ? (((p.stats.goals + p.stats.assists) * 90) / p.stats.min).toFixed(2) : '—'), (p) => (p.stats.min >= 90 ? (p.stats.goals + p.stats.assists) / p.stats.min : -1)],
    ['Caps', (p) => `${p.caps || 0} (${p.intGoals || 0} ${pl(p.intGoals || 0, 'goals')})`, null],
    ['Scouting knowledge', (p, v) => `${v.k}%`, null],
  ];
  return (
    <Modal title={`Comparing ${players.length} players`} onClose={onClose} wide="xl">
      <div data-testid="compare-modal">
        <div className="grid gap-4 lg:grid-cols-[300px_minmax(0,1fr)]">
          <div>
            <Radar radars={radars} />
            <p className="mt-1 text-center text-[11px] text-slate-500">Axes we can't see yet (not scouted enough) are left out of a player's shape.</p>
          </div>
          <div>
            <div className="mb-2 grid items-start gap-2" style={{ gridTemplateColumns: cols }}>
              <div />
              {players.map((p, i) => {
                const club = p.clubId ? state.clubs[p.clubId] : null;
                return (
                  <div key={p.id} className="rounded-xl bg-white/[0.03] p-2.5 ring-1 ring-inset ring-white/[0.06]" style={{ borderTop: `3px solid ${COMPARE_COLOURS[i]}` }}>
                    <div className="flex items-start gap-1.5">
                      <button type="button" className="min-w-0 flex-1 truncate text-left text-[14px] font-semibold text-slate-100 hover:text-emerald-300" onClick={() => { onClose(); ui.openPlayer(p.id); }}>{p.name}</button>
                      <button type="button" aria-label={`Remove ${p.name}`} className="text-slate-500 hover:text-rose-300" onClick={() => dispatch({ type: 'COMPARE_TOGGLE', payload: { playerId: p.id } })}><X className="h-3.5 w-3.5" /></button>
                    </div>
                    <div className="mt-0.5 flex items-center gap-1.5 text-[11.5px] text-slate-400"><PosBadge pos={p.position} dpos={p.dpos} alt={p.dalt} /><span className="truncate">{club ? club.name : 'Free agent'} · {NATIONS[p.nation] ? NATIONS[p.nation].name : p.nation}</span></div>
                  </div>
                );
              })}
            </div>
            {facts.map(([lab, show, score]) => {
              const scores = score ? players.map((p, i) => score(p, views[i])) : null;
              const top = scores ? Math.max(...scores) : null;
              return (
                <div key={lab} className="grid items-center gap-2 border-b border-slate-800/50 py-1 text-[12.5px]" style={{ gridTemplateColumns: cols }}>
                  <span className="text-slate-400">{lab}</span>
                  {players.map((p, i) => <span key={p.id} className={`tabular-nums ${scores && top > 0 && scores[i] === top && scores.filter((x) => x === top).length < players.length ? 'font-semibold text-emerald-300' : 'text-slate-200'}`}>{show(p, views[i])}</span>)}
                </div>
              );
            })}
          </div>
        </div>
        <div className="mt-4 grid gap-4 md:grid-cols-2">
          {rows.map((g) => (
            <div key={g.group}>
              <div className="mb-1 border-b border-slate-800 pb-1 text-[11px] font-semibold uppercase tracking-wider text-slate-400">{ATTR_GROUPS[g.group]}</div>
              {g.rows.map((r) => (
                <div key={r.key} className="grid items-center gap-2 py-[3px] text-[12px]" style={{ gridTemplateColumns: cols }}>
                  <span className="truncate text-slate-400">{r.label}</span>
                  {r.cells.map((c, i) => (
                    <span key={i} className="flex items-center gap-1">
                      {c && c[0] === c[1]
                        ? <span className={`inline-flex w-7 justify-center rounded py-px font-bold tabular-nums ring-1 ${attrTile(c[0])} ${r.best.includes(i) ? 'outline outline-1 outline-offset-1 outline-emerald-300/70' : ''}`}>{showAttr(players[i], AI[r.key]) ?? showVal(c[0])}</span>
                        : <span className={`inline-flex min-w-[2.75rem] justify-center rounded border border-dashed py-px text-[11px] tabular-nums ${c ? 'border-slate-600 text-slate-300' : 'border-slate-700 text-slate-600'} ${r.best.includes(i) ? 'border-emerald-300/70' : ''}`}>{range(c)}</span>}
                    </span>
                  ))}
                </div>
              ))}
            </div>
          ))}
        </div>
        <p className="mt-2 text-[11px] text-slate-500">Outlined = best of the group. Dashed values are scouting ranges; "?" means we don't know him well enough yet.</p>
      </div>
    </Modal>
  );
}

function Radar({ radars }) {
  const N = radars[0].length; const R = 110; const C = 140;
  const pt = (i, v) => { const a = (Math.PI * 2 * i) / N - Math.PI / 2; const r = (Math.max(0, v) / 20) * R; return [C + r * Math.cos(a), C + r * Math.sin(a)]; };
  return (
    <svg viewBox="0 0 280 280" className="mx-auto w-full max-w-[300px]" data-testid="compare-radar">
      {[5, 10, 15, 20].map((v) => <polygon key={v} points={radars[0].map((_, i) => pt(i, v).join(',')).join(' ')} fill="none" stroke="#334155" strokeWidth="1" />)}
      {radars[0].map((ax, i) => { const [x, y] = pt(i, 20); const [lx, ly] = pt(i, 24); return <g key={ax.label}><line x1={C} y1={C} x2={x} y2={y} stroke="#1e293b" /><text x={lx} y={ly} fontSize="10.5" fill="#94a3b8" textAnchor="middle" dominantBaseline="middle">{ax.label}</text></g>; })}
      {radars.map((r, k) => {
        const pts = r.map((ax, i) => (ax.value == null ? null : pt(i, ax.value))).filter(Boolean);
        if (pts.length < 3) return null;
        return <polygon key={k} points={pts.map((p) => p.join(',')).join(' ')} fill={COMPARE_COLOURS[k]} fillOpacity="0.15" stroke={COMPARE_COLOURS[k]} strokeWidth="2" />;
      })}
    </svg>
  );
}
