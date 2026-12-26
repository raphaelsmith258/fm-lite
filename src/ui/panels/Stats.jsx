// FM-Lite · ui/panels/Stats.jsx
// Detailed stats screens (2.4): the player Stats tab (per 90, with percentiles against players in the same
// position), the league Player stats table, and the box score in your match reports.
import { dposLabel } from '../../game/engine/tactics.js';
import { BarChart3 } from 'lucide-react';
import { useMemo, useState } from 'react';
import { DIVISION_NAMES, POSITIONS, activeDivs } from '../../game/config.js';
import { BOX_FIELDS } from '../../game/engine/boxScore.js';
import { Panel, Segmented } from '../primitives.jsx';

const pct = (a, b) => (b > 0 ? (a / b) * 100 : null);
/**
 * Every stat the screens can show. `v(st, p)` is the season total (or a rate); `per90: false` marks rates and
 * totals that don't make sense per 90. `low` means smaller is better (for percentiles).
 */
export const STAT_DEFS = {
  apps: { label: 'Appearances', short: 'Apps', v: (s) => s.lapps || 0, per90: false },
  starts: { label: 'Starts', short: 'GS', v: (s) => s.starts || 0, per90: false },
  min: { label: 'Minutes', short: 'Min', v: (s) => s.min || 0, per90: false },
  rating: { label: 'Average rating', short: 'Rat', v: (s, p) => (p.ratingCount ? p.avgRating : null), per90: false, dp: 2 },
  goals: { label: 'Goals', short: 'Gls', v: (s) => s.goals || 0 },
  assists: { label: 'Assists', short: 'Ast', v: (s) => s.assists || 0 },
  xg: { label: 'Expected goals (xG)', short: 'xG', v: (s) => s.xg || 0, dp: 2 },
  npxgDiff: { label: 'Goals minus xG', short: 'G−xG', v: (s) => (s.goals || 0) - (s.xg || 0), per90: false, dp: 1 },
  sh: { label: 'Shots', short: 'Sh', v: (s) => s.sh || 0 },
  sot: { label: 'Shots on target', short: 'SoT', v: (s) => s.sot || 0 },
  conv: { label: 'Conversion rate', short: 'Conv%', v: (s) => pct(s.goals || 0, s.sh || 0), per90: false, dp: 0, unit: '%' },
  xa: { label: 'Expected assists (xA)', short: 'xA', v: (s) => s.xa || 0, dp: 2 },
  kp: { label: 'Key passes', short: 'KP', v: (s) => s.kp || 0 },
  drb: { label: 'Dribbles completed', short: 'Drb', v: (s) => s.drb || 0 },
  pas: { label: 'Passes', short: 'Pas', v: (s) => s.pas || 0 },
  passPct: { label: 'Pass completion', short: 'Pas%', v: (s) => pct(s.pc || 0, s.pas || 0), per90: false, dp: 0, unit: '%' },
  tkl: { label: 'Tackles won', short: 'Tkl', v: (s) => s.tkl || 0 },
  int: { label: 'Interceptions', short: 'Int', v: (s) => s.int || 0 },
  fls: { label: 'Fouls', short: 'Fls', v: (s) => s.fls || 0, low: true },
  yc: { label: 'Yellow cards', short: 'YC', v: (s) => s.yc || 0, per90: false, low: true },
  rc: { label: 'Red cards', short: 'RC', v: (s) => s.rc || 0, per90: false, low: true },
  sv: { label: 'Saves', short: 'Sv', v: (s) => s.sv || 0 },
  savePct: { label: 'Save percentage', short: 'Sv%', v: (s) => pct(s.sv || 0, (s.sv || 0) + (s.ga || 0)), per90: false, dp: 0, unit: '%' },
  ga: { label: 'Goals conceded', short: 'GA', v: (s) => s.ga || 0, low: true },
  cs: { label: 'Clean sheets', short: 'CS', v: (s) => s.cs || 0, per90: false },
  km: { label: 'Distance covered (km)', short: 'km', v: (s) => s.km || 0, dp: 1 },
  motm: { label: 'Player of the match', short: 'PoM', v: (s) => s.motm || 0, per90: false },
};

/** Value of a stat for a player; per 90 when asked and it makes sense. */
export function statValue(p, key, per90 = false) {
  const def = STAT_DEFS[key];
  const st = p.stats || {};
  const raw = def.v(st, p);
  if (raw === null || raw === undefined) return null;
  if (per90 && def.per90 !== false) return st.min > 0 ? (raw / st.min) * 90 : null;
  return raw;
}
export function fmtStat(key, v, per90 = false) {
  if (v === null || v === undefined || Number.isNaN(v)) return '–';
  const def = STAT_DEFS[key];
  const dp = def.dp !== undefined ? def.dp : per90 && def.per90 !== false ? 2 : 0;
  const t = v.toFixed(dp);
  return `${/^-0(\.0+)?$/.test(t) ? t.slice(1) : t}${def.unit || ''}`;
}

/** Stat groups for each position (what FM's player stats page leads with). */
const PROFILE_GROUPS = {
  GK: [['Goalkeeping', ['sv', 'savePct', 'ga', 'cs']], ['Distribution', ['pas', 'passPct']]],
  DEF: [['Defending', ['tkl', 'int', 'fls']], ['Passing', ['pas', 'passPct', 'kp']], ['Attacking', ['goals', 'xg', 'sh']], ['Clean sheets', ['cs']]],
  MID: [['Creating', ['assists', 'xa', 'kp', 'drb']], ['Passing', ['pas', 'passPct']], ['Attacking', ['goals', 'xg', 'sh']], ['Defending', ['tkl', 'int']]],
  FWD: [['Attacking', ['goals', 'xg', 'sh', 'sot', 'conv']], ['Creating', ['assists', 'xa', 'kp', 'drb']], ['Work', ['km', 'tkl']]],
};
const MIN_MINUTES = 450;

/** Percentile (0–100) of a value among comparable players. */
function percentile(values, v, low) {
  if (v === null || !values.length) return null;
  const below = values.filter((x) => (low ? x > v : x < v)).length;
  const equal = values.filter((x) => x === v).length;
  return Math.round(((below + equal / 2) / values.length) * 100);
}
const pctTone = (x) => (x >= 80 ? 'bg-emerald-400' : x >= 60 ? 'bg-lime-400' : x >= 40 ? 'bg-slate-400' : x >= 20 ? 'bg-amber-400' : 'bg-rose-400');

/** The player profile's Stats tab. */
export function PlayerStatsTab({ state, p }) {
  const [per90, setPer90] = useState(true);
  const pos = p.position || 'MID';
  const peers = useMemo(() => Object.values(state.players).filter((x) => x.clubId && x.position === pos && (x.stats && x.stats.min >= MIN_MINUTES)), [state.players, pos]);
  const st = p.stats || {};
  const groups = PROFILE_GROUPS[pos] || PROFILE_GROUPS.MID;
  if (!st.min) return <p className="py-4 text-sm text-slate-400">No league minutes yet this season. Detailed stats build up as he plays.</p>;
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-3 text-sm text-slate-300">
        <span>{st.lapps || 0} app{st.lapps === 1 ? '' : 's'} ({st.starts || 0} start{st.starts === 1 ? '' : 's'}) · {st.min} min · {st.goals || 0} goal{st.goals === 1 ? '' : 's'} · {st.assists || 0} assist{st.assists === 1 ? '' : 's'}{p.ratingCount ? ` · ${p.avgRating.toFixed(2)} avg rating` : ''}</span>
        <span className="ml-auto"><Segmented size="sm" options={['Per 90', 'Totals']} value={per90 ? 'Per 90' : 'Totals'} onChange={(v) => setPer90(v === 'Per 90')} /></span>
      </div>
      <div className="grid gap-3 md:grid-cols-2">
        {groups.map(([title, keys]) => (
          <div key={title} className="rounded-lg border border-slate-800 bg-slate-950/40 p-3">
            <div className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">{title}</div>
            {keys.map((k) => {
              const v = statValue(p, k, per90);
              const ref = statValue(p, k, true);
              const pr = st.min >= MIN_MINUTES ? percentile(peers.map((x) => statValue(x, k, true)).filter((x) => x !== null), ref, STAT_DEFS[k].low) : null;
              return (
                <div key={k} className="flex items-center gap-2 py-0.5 text-sm">
                  <span className="w-40 shrink-0 text-slate-300">{STAT_DEFS[k].label}</span>
                  <b className="w-14 shrink-0 text-right tabular-nums text-slate-100">{fmtStat(k, v, per90)}</b>
                  {pr !== null ? (
                    <>
                      <div className="h-1.5 min-w-[40px] flex-1 overflow-hidden rounded bg-slate-800"><div className={`h-full rounded ${pctTone(pr)}`} style={{ width: `${Math.max(3, pr)}%` }} /></div>
                      <span className="w-8 shrink-0 text-right text-[11px] tabular-nums text-slate-400">{pr}</span>
                    </>
                  ) : <span className="flex-1" />}
                </div>
              );
            })}
          </div>
        ))}
      </div>
      <p className="text-[11px] text-slate-500">League matches this season. Bars are percentiles against every {pos === 'GK' ? 'goalkeeper' : pos === 'DEF' ? 'defender' : pos === 'MID' ? 'midfielder' : 'forward'} in the world with {MIN_MINUTES}+ minutes ({peers.length} players): 90 means better than 90% of them.{st.min < MIN_MINUTES ? ` Percentiles appear after ${MIN_MINUTES} minutes.` : ''} Passes, tackles, interceptions, dribbles and distance are estimated from his attributes and his team's possession.</p>
    </div>
  );
}

const TABLE_VIEWS = {
  General: ['apps', 'min', 'goals', 'assists', 'rating', 'motm'],
  Attacking: ['goals', 'xg', 'npxgDiff', 'sh', 'sot', 'conv'],
  Creating: ['assists', 'xa', 'kp', 'drb'],
  Passing: ['pas', 'passPct', 'kp'],
  Defending: ['tkl', 'int', 'fls', 'yc', 'rc'],
  Goalkeeping: ['sv', 'savePct', 'ga', 'cs'],
};

/** League-wide player stats: sortable, per 90, filters. */
export function PlayerStatsTable({ state, ui, division }) {
  const [view, setView] = useState('Attacking');
  const [per90, setPer90] = useState(false);
  const [pos, setPos] = useState('All');
  const [scope, setScope] = useState('League');
  const [minMin, setMinMin] = useState(0);
  const cols = TABLE_VIEWS[view];
  const [sort, setSort] = useState(null);
  const sortKey = sort && cols.includes(sort.k) ? sort.k : cols[0];
  const asc = sort && sort.k === sortKey ? sort.asc : !!STAT_DEFS[sortKey].low;
  const rows = useMemo(() => {
    const divs = scope === 'League' ? [division] : activeDivs(state);
    const clubIn = new Set(Object.values(state.clubs).filter((c) => divs.includes(c.division || 1)).map((c) => c.id));
    const gkView = view === 'Goalkeeping';
    return Object.values(state.players).filter((p) => {
      const playFor = p.loan ? p.loan.toClubId : p.clubId;
      if (!playFor || !clubIn.has(playFor) || !(p.stats && p.stats.min > 0)) return false;
      if (pos !== 'All' && p.position !== pos) return false;
      if (gkView && p.position !== 'GK') return false;
      const floor = Math.max(minMin, per90 ? 270 : 0);
      return p.stats.min >= floor;
    }).map((p) => ({ p, v: statValue(p, sortKey, per90) }))
      .filter((r) => r.v !== null)
      .sort((a, b) => (asc ? a.v - b.v : b.v - a.v))
      .slice(0, 50);
  }, [state.players, state.clubs, division, scope, pos, view, per90, minMin, sortKey, asc]);
  return (
    <Panel title={`Player stats · ${scope === 'League' ? DIVISION_NAMES[division] : 'All leagues'}`} icon={BarChart3} bodyClass="overflow-x-auto"
      right={(
        <div className="flex flex-wrap items-center gap-2">
          <Segmented size="sm" options={Object.keys(TABLE_VIEWS)} value={view} onChange={(v) => { setView(v); setSort(null); }} />
          <Segmented size="sm" options={['Totals', 'Per 90']} value={per90 ? 'Per 90' : 'Totals'} onChange={(v) => setPer90(v === 'Per 90')} />
        </div>
      )}>
      <div className="mb-2 flex flex-wrap items-center gap-2 px-1 text-xs text-slate-400">
        <Segmented size="sm" options={['League', 'All leagues']} value={scope} onChange={setScope} />
        <Segmented size="sm" options={['All', ...POSITIONS]} value={pos} onChange={setPos} />
        <span>Min. minutes</span>
        <Segmented size="sm" options={['0', '450', '900']} value={String(minMin)} onChange={(v) => setMinMin(Number(v))} />
        {per90 && <span className="text-slate-500">(per 90 needs 270+ minutes)</span>}
      </div>
      <table className="w-full min-w-[640px] text-sm">
        <thead>
          <tr className="border-b border-slate-800 text-[11px] uppercase tracking-wider text-slate-400">
            <th className="px-2 py-2 text-right font-semibold">#</th>
            <th className="px-2 py-2 text-left font-semibold">Player</th>
            <th className="px-2 py-2 text-left font-semibold">Club</th>
            <th className="px-2 py-2 text-right font-semibold">Min</th>
            {cols.map((k) => (
              <th key={k} className="px-2 py-2 text-right font-semibold">
                <button type="button" title={STAT_DEFS[k].label} onClick={() => setSort({ k, asc: k === sortKey ? !asc : !!STAT_DEFS[k].low })}
                  className={k === sortKey ? 'text-emerald-300' : 'hover:text-slate-200'}>{STAT_DEFS[k].short}{k === sortKey ? (asc ? ' ▲' : ' ▼') : ''}</button>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map(({ p }, i) => {
            const club = state.clubs[p.loan ? p.loan.toClubId : p.clubId];
            const mine = p.clubId === state.userClubId;
            return (
              <tr key={p.id} className={`border-b border-slate-800/60 ${mine ? 'bg-emerald-500/10' : 'hover:bg-slate-800/40'}`}>
                <td className="px-2 py-1.5 text-right tabular-nums text-slate-500">{i + 1}</td>
                <td className="px-2 py-1.5"><button type="button" onClick={() => ui.openPlayer(p.id)} className={`text-left hover:text-emerald-300 ${mine ? 'font-semibold text-emerald-200' : 'text-slate-100'}`}>{p.name}</button> <span className="text-[11px] text-slate-500">{(p.dpos ? dposLabel(p.dpos) : p.position)}</span></td>
                <td className="px-2 py-1.5 text-xs text-slate-400">{club ? club.short : ''}</td>
                <td className="px-2 py-1.5 text-right tabular-nums text-slate-400">{p.stats.min}</td>
                {cols.map((k) => <td key={k} className={`px-2 py-1.5 text-right tabular-nums ${k === sortKey ? 'font-semibold text-slate-100' : 'text-slate-300'}`}>{fmtStat(k, statValue(p, k, per90), per90)}</td>)}
              </tr>
            );
          })}
          {!rows.length && <tr><td colSpan={cols.length + 4} className="px-3 py-6 text-center text-slate-500">No players match yet.</td></tr>}
        </tbody>
      </table>
      <p className="px-1 pt-2 text-[11px] text-slate-500">League matches only. Goals, shots, xG, assists, cards, saves and clean sheets come straight from the matches; passes, key passes, tackles, interceptions, dribbles and distance are estimated from players' attributes and their team's possession.</p>
    </Panel>
  );
}

const TEAM_ROWS = [['poss', 'Possession', '%'], ['sh', 'Shots'], ['sot', 'On target'], ['xg', 'xG'], ['pas', 'Passes'], ['passPct', 'Pass completion', '%'], ['tkl', 'Tackles'], ['int', 'Interceptions'], ['drb', 'Dribbles'], ['fls', 'Fouls'], ['cor', 'Corners'], ['yc', 'Yellow cards'], ['km', 'Distance (km)']];

/** Team stats and player lines for one of your matches. */
export function MatchBoxScore({ state, fx, ui }) {
  const [side, setSide] = useState(fx.homeId === state.userClubId ? 0 : 1);
  const ts = fx.result.ts;
  if (!ts) return null;
  const h = state.clubs[fx.homeId];
  const a = state.clubs[fx.awayId];
  const val = (t, k) => (k === 'passPct' ? (t.pas ? Math.round((t.pc / t.pas) * 100) : 0) : t[k] || 0);
  const box = fx.result.box || {};
  const idx = Object.fromEntries(BOX_FIELDS.map((f, i) => [f, i + 1]));
  const lines = Object.entries(box).filter(([, L]) => L[0] === side && L[idx.min] > 0).sort((x, y) => y[1][idx.min] - x[1][idx.min]);
  return (
    <div className="space-y-3 rounded-lg border border-slate-800 bg-slate-900/60 p-3">
      <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">Match stats</div>
      <div className="space-y-1">
        {TEAM_ROWS.map(([k, label, unit]) => {
          const x = val(ts.home, k);
          const y = val(ts.away, k);
          const tot = x + y || 1;
          return (
            <div key={k} className="grid grid-cols-[3rem_1fr_3rem] items-center gap-2 text-xs">
              <span className="text-right font-semibold tabular-nums text-slate-100">{k === 'xg' ? x.toFixed(2) : x}{unit || ''}</span>
              <div>
                <div className="text-center text-[11px] text-slate-400">{label}</div>
                <div className="flex h-1.5 overflow-hidden rounded bg-slate-800">
                  <div style={{ width: `${(x / tot) * 100}%`, backgroundColor: h.primary }} />
                  <div style={{ width: `${(y / tot) * 100}%`, backgroundColor: h.primary === a.primary ? a.secondary : a.primary }} />
                </div>
              </div>
              <span className="font-semibold tabular-nums text-slate-100">{k === 'xg' ? y.toFixed(2) : y}{unit || ''}</span>
            </div>
          );
        })}
      </div>
      {lines.length > 0 && (
        <>
          <div className="flex items-center justify-between pt-1">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">Player stats</div>
            <Segmented size="sm" options={[h.short, a.short]} value={side === 0 ? h.short : a.short} onChange={(v) => setSide(v === h.short ? 0 : 1)} />
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[560px] text-xs">
              <thead>
                <tr className="text-[10px] uppercase tracking-wider text-slate-500">
                  {['Player', 'Min', 'G', 'A', 'Sh', 'xG', 'KP', 'Pas', '%', 'Tkl', 'Int', 'Drb', 'km'].map((c) => <th key={c} className={`px-1.5 py-1 font-semibold ${c === 'Player' ? 'text-left' : 'text-right'}`}>{c}</th>)}
                </tr>
              </thead>
              <tbody>
                {lines.map(([pid, L]) => {
                  const pl = state.players[pid];
                  return (
                    <tr key={pid} className="border-t border-slate-800/60">
                      <td className="px-1.5 py-1">{pl ? <button type="button" className="text-left text-slate-100 hover:text-emerald-300" onClick={() => ui.openPlayer(pid)}>{pl.name}</button> : <span className="text-slate-500">(left the game)</span>}</td>
                      {['min', 'g', 'a', 'sh', 'xg', 'kp', 'pas'].map((f) => <td key={f} className="px-1.5 py-1 text-right tabular-nums text-slate-300">{f === 'xg' ? L[idx[f]].toFixed(2) : L[idx[f]]}</td>)}
                      <td className="px-1.5 py-1 text-right tabular-nums text-slate-400">{L[idx.pas] ? Math.round((L[idx.pc] / L[idx.pas]) * 100) : '–'}</td>
                      {['tkl', 'int', 'drb', 'km'].map((f) => <td key={f} className="px-1.5 py-1 text-right tabular-nums text-slate-300">{L[idx[f]]}</td>)}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}
