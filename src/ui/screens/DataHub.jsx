// FM-Lite · ui/screens/DataHub.jsx — the Data Hub (2.50): team trends, league comparison, player analytics,
// season shot maps and match-by-match xG. See ARCHITECTURE.md. Read-only.
import { Activity, BarChart3, Crosshair, ListOrdered, Lightbulb, Users } from 'lucide-react';
import React, { useMemo, useState } from 'react';
import { DIVISION_NAMES } from '../../game/config.js';
import { XG_KIND_LABEL } from '../../game/engine/tactics.js';
import { clubDivision } from '../../game/selectors.js';
import { gameDate, ordinal } from '../../game/utils.js';
import { C, LineChart, Legend, ScatterChart } from '../data/charts.jsx';
import { PLAYER_METRICS, clubMatches, leagueStats, playerRows, positionTrack, rankOf, seasonShots } from '../data/hubData.js';
import { Crest } from '../graphics.jsx';
import { ShotMap } from '../match/Match.jsx';
import { Panel, Segmented } from '../primitives.jsx';

const f2 = (v) => (Number.isFinite(v) ? v.toFixed(2) : '—');
const f1 = (v) => (Number.isFinite(v) ? v.toFixed(1) : '—');
const pct = (v) => (Number.isFinite(v) ? `${Math.round(v)}%` : '—');
const surname = (n) => { const p = String(n).split(' '); return p.length > 1 ? p.slice(1).join(' ') : n; };
const rolling = (vals, k = 5) => vals.map((_, i) => { const w = vals.slice(Math.max(0, i - k + 1), i + 1); return w.reduce((t, v) => t + v, 0) / w.length; });

const resChip = { W: 'bg-emerald-500 text-emerald-950', D: 'bg-slate-400 text-slate-950', L: 'bg-rose-500 text-rose-950' };

function Empty({ text }) { return <p className="py-6 text-center text-sm text-slate-400">{text}</p>; }

/* ---------- Team ---------- */

function Kpi({ label, value, rank, of, avg, hint }) {
  const tone = !rank ? 'text-slate-400' : rank <= Math.ceil(of * 0.25) ? 'text-emerald-300' : rank > Math.floor(of * 0.75) ? 'text-rose-300' : 'text-slate-300';
  return (
    <div className="rounded-xl bg-white/[0.03] p-3 ring-1 ring-inset ring-white/[0.06]" title={hint}>
      <div className="text-[10.5px] font-semibold uppercase tracking-wider text-slate-400">{label}</div>
      <div className="mt-0.5 text-xl font-bold tabular-nums text-white">{value}</div>
      <div className="mt-0.5 flex items-center justify-between text-[11px]">
        <span className={tone}>{rank ? `${ordinal(rank)} of ${of}` : '—'}</span>
        {avg !== undefined && <span className="text-slate-500">avg {avg}</span>}
      </div>
    </div>
  );
}

function notesFor(me, rows, matches) {
  const out = [];
  if (!me || !me.p) return out;
  const finish = me.gf - me.xgf;
  if (finish > 3) out.push(`You've scored ${finish.toFixed(1)} more goals than your chances (xG) suggest. Great finishing, but it rarely lasts a whole season.`);
  else if (finish < -3) out.push(`You've scored ${(-finish).toFixed(1)} fewer goals than your chances deserve. Keep creating like this and the goals should come.`);
  const keep = me.xga - me.ga;
  if (keep > 3) out.push(`You've conceded ${keep.toFixed(1)} fewer than expected. Your keeper is having a great season (or you've been lucky).`);
  else if (keep < -3) out.push(`You've conceded ${(-keep).toFixed(1)} more than expected. Opponents are punishing every chance.`);
  const luck = me.pts - me.xpts;
  if (Math.abs(luck) >= 4) out.push(luck > 0 ? `You have ${Math.round(luck)} more points than your performances (xPts) deserve. The table flatters you a little.` : `You have ${Math.round(-luck)} fewer points than your performances deserve. The table is harsh on you.`);
  const xgdRank = rankOf(rows, me.id, 'xgdPg');
  const posRank = rows.findIndex((r) => r.id === me.id) + 1;
  if (xgdRank && posRank - xgdRank >= 4) out.push(`On chance difference you're the ${ordinal(xgdRank)}-best side, but you're ${ordinal(posRank)} in the table. Expect to climb.`);
  else if (xgdRank && xgdRank - posRank >= 4) out.push(`You're ${ordinal(posRank)} in the table but only ${ordinal(xgdRank)} on chance difference. Results may dip if nothing changes.`);
  const last5 = matches.slice(-5);
  if (last5.length === 5) {
    const r = rolling(matches.map((m) => m.xgf - m.xga), 5);
    const now = r[r.length - 1]; const before = r.length > 5 ? r[r.length - 6] : null;
    if (before !== null && now - before > 0.5) out.push('Your last five games are your best spell of chance creation this season. The team is trending up.');
    else if (before !== null && before - now > 0.5) out.push('Your chance difference over the last five games has dropped. Worth a look at tactics or fitness.');
  }
  return out.slice(0, 4);
}

function TeamView({ state, clubId, rows, matches, division }) {
  const me = rows.find((r) => r.id === clubId);
  const n = rows.length;
  const avg = (k) => rows.filter((r) => r.p).reduce((t, r) => t + r[k], 0) / Math.max(1, rows.filter((r) => r.p).length);
  const league = matches.filter((m) => m.league);
  const track = useMemo(() => positionTrack(state, clubId, division), [state, clubId, division]);
  if (!matches.length) return <Empty text="Play a few matches and your team's numbers will appear here." />;
  const cum = (key) => { let t = 0; return league.map((m) => { t += m[key] || 0; return Math.round(t * 10) / 10; }); };
  const notes = notesFor(me, rows, league);
  const matchTip = (list) => (i) => { const m = list[i]; return m ? `${m.home ? 'vs' : 'at'} ${m.opp.name} · ${m.gf}-${m.ga}` : ''; };
  return (
    <div className="space-y-3">
      {me && me.p > 0 && (
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
          <Kpi label="Points per game" value={f2(me.ppg)} rank={rankOf(rows, clubId, 'ppg')} of={n} avg={f2(avg('ppg'))} />
          <Kpi label="xG per game" value={f2(me.xgfPg)} rank={rankOf(rows, clubId, 'xgfPg')} of={n} avg={f2(avg('xgfPg'))} hint="Expected goals: the quality of the chances you create." />
          <Kpi label="xG against per game" value={f2(me.xgaPg)} rank={rankOf(rows, clubId, 'xgaPg', true)} of={n} avg={f2(avg('xgaPg'))} hint="The quality of the chances you allow." />
          <Kpi label="Goals per game" value={f2(me.gfPg)} rank={rankOf(rows, clubId, 'gfPg')} of={n} avg={f2(avg('gfPg'))} />
          <Kpi label="Conceded per game" value={f2(me.gaPg)} rank={rankOf(rows, clubId, 'gaPg', true)} of={n} avg={f2(avg('gaPg'))} />
          <Kpi label="Possession" value={pct(me.possAvg)} rank={rankOf(rows, clubId, 'possAvg')} of={n} />
          <Kpi label="Shots per game" value={f1(me.shPg)} rank={rankOf(rows, clubId, 'shPg')} of={n} avg={f1(avg('shPg'))} />
          <Kpi label="Shots faced per game" value={f1(me.shaPg)} rank={rankOf(rows, clubId, 'shaPg', true)} of={n} avg={f1(avg('shaPg'))} />
          <Kpi label="Shot conversion" value={pct(me.conv)} rank={rankOf(rows, clubId, 'conv')} of={n} avg={pct(avg('conv'))} />
          <Kpi label="Clean sheets" value={`${me.cs}`} rank={rankOf(rows, clubId, 'csPct')} of={n} />
        </div>
      )}
      {notes.length > 0 && (
        <Panel title="Analyst notes" icon={Lightbulb}>
          <ul className="space-y-1.5 text-[13px] text-slate-200">{notes.map((t) => <li key={t} className="flex gap-2"><span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-amber-300" />{t}</li>)}</ul>
        </Panel>
      )}
      <div className="grid gap-3 xl:grid-cols-2">
        <Panel title="Chance creation · 5-game average" icon={Activity} info={{ title: 'Chance creation', text: 'Your xG (chances created) and xG against (chances allowed), averaged over the last five matches in all competitions. The gap between the lines is how much better than your opponents you have been.' }}>
          <LineChart labels={matches.map((m) => m.opp.short)} tipTitle={matchTip(matches)} yFmt={f2}
            series={[{ name: 'xG for', color: C.us, values: rolling(matches.map((m) => m.xgf)) }, { name: 'xG against', color: C.them, values: rolling(matches.map((m) => m.xga)) }]} />
        </Panel>
        {league.length > 0 && (
          <Panel title="Points vs expected points" icon={BarChart3} info={{ title: 'Expected points (xPts)', text: 'How many points your performances would earn on average, based on the chances in each game. Points above the dashed line = results better than performances.' }}>
            <LineChart labels={league.map((m) => m.opp.short)} tipTitle={matchTip(league)} yFmt={(v) => (Number.isInteger(v) ? v : v.toFixed(1))}
              series={[{ name: 'Points', color: C.us, values: cum('pts') }, { name: 'Expected points', color: C.third, dash: true, values: cum('xpts') }]} />
          </Panel>
        )}
        {track.points.length > 0 && (
          <Panel title={`League position · ${DIVISION_NAMES[division]}`} icon={ListOrdered}>
            <LineChart labels={league.map((m) => m.opp.short)} tipTitle={matchTip(league)} invert yMin={1} yMax={track.size} yFmt={(v) => ordinal(Math.round(v))}
              ticks={[1, Math.ceil(track.size / 4), Math.ceil(track.size / 2), Math.ceil((track.size * 3) / 4), track.size]}
              series={[{ name: 'Position', color: C.us, values: track.points }]} />
          </Panel>
        )}
      </div>
    </div>
  );
}

/* ---------- League ---------- */

const LEAGUE_COLS = [
  ['pts', 'Pts', (v) => v], ['xpts', 'xPts', f1], ['luck', '+/−', (v) => `${v > 0 ? '+' : ''}${v.toFixed(1)}`], ['xgfPg', 'xG/g', f2], ['xgaPg', 'xGA/g', f2, true],
  ['xgdPg', 'xGD/g', f2], ['possAvg', 'Poss', pct], ['shPg', 'Sh/g', f1], ['conv', 'Conv', pct],
];

function LeagueView({ rows, clubId, ui }) {
  const played = rows.filter((r) => r.p > 0);
  const [sort, setSort] = useState('pts');
  if (!played.length) return <Empty text="League numbers appear after the first round of games." />;
  const list = played.map((r) => ({ ...r, luck: r.pts - r.xpts }));
  const col = LEAGUE_COLS.find((c) => c[0] === sort);
  list.sort((a, b) => (col && col[3] ? a[sort] - b[sort] : b[sort] - a[sort]));
  return (
    <div className="space-y-3">
      <Panel title="Attack vs defence" icon={Crosshair} info={{ title: 'Attack vs defence', text: 'Each dot is a club. Further right = creates better chances. Higher up = allows fewer chances. The best teams sit top-right. Dashed lines are the league averages.' }}>
        <ScatterChart xLabel="xG per game" yLabel="xG against per game" invertY labelAll onPick={(p) => ui.openClub && ui.openClub(p.id)}
          quadrants={{ tr: 'Strong all round', tl: 'Solid, but blunt', br: 'Dangerous, but leaky', bl: 'Struggling' }}
          points={played.map((r) => ({ id: r.id, x: r.xgfPg, y: r.xgaPg, label: r.short, name: r.name, highlight: r.id === clubId, extra: `${r.pts} pts from ${r.p}` }))} />
        <div className="mt-1"><Legend items={[{ name: 'Your club', color: C.us, dot: true }, { name: 'Other clubs', color: C.context, dot: true }]} /></div>
      </Panel>
      <Panel title="League numbers" icon={ListOrdered} bodyClass="p-0">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[720px] text-sm">
            <thead><tr className="border-b border-slate-800 text-[11px] uppercase tracking-wider text-slate-400">
              <th className="px-3 py-2 text-left">#</th><th className="px-2 py-2 text-left">Club</th><th className="px-2 py-2 text-right">P</th>
              {LEAGUE_COLS.map(([k, l]) => <th key={k} className="px-2 py-2 text-right"><button type="button" onClick={() => setSort(k)} className={sort === k ? 'text-emerald-300' : 'hover:text-slate-200'}>{l}{sort === k ? ' ▾' : ''}</button></th>)}
            </tr></thead>
            <tbody>
              {list.map((r, i) => (
                <tr key={r.id} className={`border-b border-slate-800/60 ${r.id === clubId ? 'bg-sky-500/10' : 'hover:bg-white/[0.03]'}`}>
                  <td className="px-3 py-1.5 tabular-nums text-slate-400">{i + 1}</td>
                  <td className="px-2 py-1.5"><span className="flex items-center gap-2"><Crest club={r.club} className="h-4 w-4"><span className="h-3 w-3 rounded-full ring-1 ring-white/20" style={{ backgroundColor: r.club.primary }} /></Crest><span className={r.id === clubId ? 'font-semibold text-sky-200' : 'text-slate-100'}>{r.name}</span></span></td>
                  <td className="px-2 py-1.5 text-right tabular-nums text-slate-400">{r.p}</td>
                  {LEAGUE_COLS.map(([k, , fmt]) => <td key={k} className={`px-2 py-1.5 text-right tabular-nums ${sort === k ? 'font-semibold text-white' : 'text-slate-300'}`}>{fmt(r[k])}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="px-3 py-2 text-[11px] text-slate-500">+/− is points minus expected points: above zero means a club has more points than its performances deserve.</p>
      </Panel>
    </div>
  );
}

/* ---------- Players ---------- */

function PlayersView({ state, clubId, ui }) {
  const rows = useMemo(() => playerRows(state, clubId), [state, clubId]);
  const [xk, setXk] = useState('xg');
  const [yk, setYk] = useState('xa');
  const [mode, setMode] = useState('Per 90');
  const [sort, setSort] = useState('xg');
  if (!rows.length) return <Empty text="Player numbers appear once your squad has played some minutes." />;
  const enough = rows.filter((r) => r.min >= 270);
  const mx = PLAYER_METRICS.find((m) => m.key === xk); const my = PLAYER_METRICS.find((m) => m.key === yk);
  const fmt = (m) => (v) => (m.dp !== undefined ? v.toFixed(m.dp) : mode === 'Per 90' && m.per90 ? v.toFixed(2) : String(Math.round(v * 100) / 100));
  const val = (r, m) => (mode === 'Per 90' || !m.per90 ? r[m.key] : r[`${m.key}_total`]);
  const sm = PLAYER_METRICS.find((m) => m.key === sort);
  const list = rows.slice().sort((a, b) => val(b, sm) - val(a, sm));
  const pick = (value, onChange) => (
    <select value={value} onChange={(e) => onChange(e.target.value)} className="rounded-md border border-slate-700 bg-slate-950 px-2 py-1 text-xs text-slate-100">
      {PLAYER_METRICS.map((m) => <option key={m.key} value={m.key}>{m.label}{m.per90 ? ' per 90' : ''}</option>)}
    </select>
  );
  return (
    <div className="space-y-3">
      <Panel title="Compare your players" icon={Users} right={<div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">Across {pick(xk, setXk)} Up {pick(yk, setYk)}</div>}>
        {enough.length ? (
          <ScatterChart xLabel={`${mx.label}${mx.per90 ? ' per 90' : ''}`} yLabel={`${my.label}${my.per90 ? ' per 90' : ''}`} xFmt={(v) => v.toFixed(mx.dp ?? 2)} yFmt={(v) => v.toFixed(my.dp ?? 2)} labelAll
            onPick={(p) => ui.openPlayer(p.id)}
            points={enough.map((r) => ({ id: r.id, x: r[xk], y: r[yk], label: surname(r.name), name: `${r.name} (${r.pos})`, color: C.us, extra: `${r.min} minutes` }))} />
        ) : <Empty text="Players need 270+ minutes to appear on the chart." />}
        <p className="mt-1 text-[11px] text-slate-500">Players with 270+ minutes. Per 90 = per full match played, so part-timers compare fairly. Click a dot to open the player.</p>
      </Panel>
      <Panel title="Squad numbers" icon={ListOrdered} bodyClass="p-0" right={<Segmented size="sm" options={['Per 90', 'Totals']} value={mode} onChange={setMode} />}>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[980px] text-sm">
            <thead><tr className="border-b border-slate-800 text-[11px] uppercase tracking-wider text-slate-400">
              <th className="px-3 py-2 text-left">Player</th><th className="px-2 py-2 text-left">Pos</th><th className="px-2 py-2 text-right">Mins</th>
              {PLAYER_METRICS.map((m) => <th key={m.key} className="px-2 py-2 text-right" title={m.desc}><button type="button" onClick={() => setSort(m.key)} className={sort === m.key ? 'text-emerald-300' : 'hover:text-slate-200'}>{m.label}{sort === m.key ? ' ▾' : ''}</button></th>)}
            </tr></thead>
            <tbody>
              {list.map((r) => (
                <tr key={r.id} className="border-b border-slate-800/60 hover:bg-white/[0.03]">
                  <td className="px-3 py-1.5"><button type="button" onClick={() => ui.openPlayer(r.id)} className="text-slate-100 hover:text-emerald-300">{r.name}</button></td>
                  <td className="px-2 py-1.5 text-slate-400">{r.pos}</td>
                  <td className={`px-2 py-1.5 text-right tabular-nums ${r.min < 270 ? 'text-slate-500' : 'text-slate-300'}`}>{r.min}</td>
                  {PLAYER_METRICS.map((m) => <td key={m.key} className={`px-2 py-1.5 text-right tabular-nums ${sort === m.key ? 'font-semibold text-white' : 'text-slate-300'}`}>{fmt(m)(val(r, m))}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>
    </div>
  );
}

/* ---------- Shots ---------- */

function ShotsView({ state, matches, clubId }) {
  const [scope, setScope] = useState('All competitions');
  const [show, setShow] = useState('All shots');
  const allShots = useMemo(() => seasonShots(matches, scope === 'League'), [matches, scope]);
  const shots = show === 'Goals' ? allShots.filter((s) => s.o === 'g') : show === 'Big chances' ? allShots.filter((s) => s.xg >= 0.3) : allShots;
  if (!allShots.length) return <Empty text="Shot maps appear after your first match." />;
  const club = state.clubs[clubId];
  const nameOf = (pid) => (state.players[pid] ? state.players[pid].name : '');
  const kinds = Object.keys(XG_KIND_LABEL);
  const sum = (sd, k) => { const s = allShots.filter((x) => x.side === sd && (!k || x.k === k)); return { n: s.length, g: s.filter((x) => x.o === 'g').length, xg: s.reduce((t, x) => t + x.xg, 0) }; };
  const tot = { home: sum('home'), away: sum('away') };
  return (
    <div className="grid gap-3 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
      <Panel title="Season shot map" icon={Crosshair} right={<div className="flex flex-wrap gap-1.5"><Segmented size="sm" options={['All shots', 'Big chances', 'Goals']} value={show} onChange={setShow} /><Segmented size="sm" options={['All competitions', 'League']} value={scope} onChange={setScope} /></div>}>
        <ShotMap dense shots={shots} colors={{ home: C.us, away: C.them }} names={{ home: `${club.name} shots`, away: 'Shots against' }} nameOf={(pid) => { const s = shots.find((x) => x.pid === pid); return `${nameOf(pid)}${s && s.opp ? ` v ${s.opp}` : ''}`; }} />
      </Panel>
      <Panel title="By type of chance" icon={BarChart3} bodyClass="p-0">
        <table className="w-full text-sm">
          <thead><tr className="border-b border-slate-800 text-[11px] uppercase tracking-wider text-slate-400">
            <th className="px-3 py-2 text-left">Type</th><th className="px-2 py-2 text-right" style={{ color: C.us }}>For</th><th className="px-2 py-2 text-right">xG</th><th className="px-2 py-2 text-right" style={{ color: C.them }}>Ag.</th><th className="px-3 py-2 text-right">xG</th>
          </tr></thead>
          <tbody>
            {kinds.map((k) => { const a = sum('home', k); const b = sum('away', k); if (!a.n && !b.n) return null; return (
              <tr key={k} className="border-b border-slate-800/60">
                <td className="px-3 py-1.5 text-slate-200">{XG_KIND_LABEL[k]}</td>
                <td className="px-2 py-1.5 text-right tabular-nums text-slate-100">{a.g}<span className="text-slate-500">/{a.n}</span></td>
                <td className="px-2 py-1.5 text-right tabular-nums text-slate-300">{a.xg.toFixed(1)}</td>
                <td className="px-2 py-1.5 text-right tabular-nums text-slate-100">{b.g}<span className="text-slate-500">/{b.n}</span></td>
                <td className="px-3 py-1.5 text-right tabular-nums text-slate-300">{b.xg.toFixed(1)}</td>
              </tr>
            ); })}
            <tr className="font-semibold">
              <td className="px-3 py-2 text-slate-100">Total</td>
              <td className="px-2 py-2 text-right tabular-nums text-white">{tot.home.g}<span className="font-normal text-slate-500">/{tot.home.n}</span></td>
              <td className="px-2 py-2 text-right tabular-nums text-white">{tot.home.xg.toFixed(1)}</td>
              <td className="px-2 py-2 text-right tabular-nums text-white">{tot.away.g}<span className="font-normal text-slate-500">/{tot.away.n}</span></td>
              <td className="px-3 py-2 text-right tabular-nums text-white">{tot.away.xg.toFixed(1)}</td>
            </tr>
          </tbody>
        </table>
        <p className="px-3 py-2 text-[11px] text-slate-500">Goals / shots, and the xG those shots were worth.</p>
      </Panel>
    </div>
  );
}

/* ---------- Matches ---------- */

function MatchesView({ state, matches }) {
  if (!matches.length) return <Empty text="Your results will appear here." />;
  const maxXg = Math.max(1, ...matches.map((m) => Math.max(m.xgf, m.xga)));
  const better = matches.filter((m) => m.xgf - m.xga > 0.3);
  const wonBetter = better.filter((m) => m.result === 'W').length;
  return (
    <Panel title="Every match: score and xG" icon={Activity} right={<Legend items={[{ name: 'Your xG', color: C.us, dot: true }, { name: 'Opponent xG', color: C.them, dot: true }]} />}>
      {better.length > 0 && <p className="mb-2 text-[12.5px] text-slate-300">You had the better chances in {better.length} of {matches.length} games and won {wonBetter} of them.</p>}
      <ul className="space-y-1">
        {matches.slice().reverse().map((m) => (
          <li key={m.id} className="grid grid-cols-[72px_minmax(0,1fr)_auto] items-center gap-2 rounded-lg px-1 py-1 text-[12.5px] hover:bg-white/[0.03] sm:grid-cols-[92px_minmax(0,1.2fr)_auto_minmax(0,1fr)]">
            <span className="truncate text-[11px] text-slate-500">{gameDate(state.calendar.season, m.day).split(' ').slice(1, 3).join(' ')}<br className="sm:hidden" /><span className="hidden sm:inline"> · </span>{m.league ? 'League' : m.comp}</span>
            <span className="flex min-w-0 items-center gap-1.5">
              <Crest club={m.opp} className="h-5 w-5"><span className="h-3 w-3 shrink-0 rounded-full ring-1 ring-white/20" style={{ backgroundColor: m.opp.primary }} /></Crest>
              <span className="truncate text-slate-100">{m.home ? '' : '@ '}{m.opp.name}</span>
            </span>
            <span className={`rounded px-1.5 py-0.5 text-center text-[11.5px] font-bold tabular-nums ${resChip[m.result]}`}>{m.gf}–{m.ga}</span>
            <span className="col-span-3 flex items-center gap-1 sm:col-span-1" title={`xG ${m.xgf.toFixed(2)} – ${m.xga.toFixed(2)}`}>
              <span className="flex h-2.5 flex-1 justify-end overflow-hidden rounded-l-full bg-white/[0.04]"><span className="rounded-l-full" style={{ width: `${(m.xgf / maxXg) * 100}%`, backgroundColor: C.us }} /></span>
              <span className="w-[74px] text-center text-[11px] tabular-nums text-slate-300">{m.xgf.toFixed(2)} – {m.xga.toFixed(2)}</span>
              <span className="flex h-2.5 flex-1 overflow-hidden rounded-r-full bg-white/[0.04]"><span className="rounded-r-full" style={{ width: `${(m.xga / maxXg) * 100}%`, backgroundColor: C.them }} /></span>
            </span>
          </li>
        ))}
      </ul>
    </Panel>
  );
}

/* ---------- screen ---------- */

export function DataHubTab({ state, ui }) {
  const clubId = state.userClubId;
  const division = clubDivision(state, clubId);
  const [view, setView] = useState('Team');
  const matches = useMemo(() => clubMatches(state, clubId), [state, clubId]);
  const rows = useMemo(() => leagueStats(state, division), [state, division]);
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-lg font-bold text-white">Data Hub</h2>
          <p className="text-xs text-slate-400">{state.clubs[clubId].name} · Season {state.calendar.season} · {matches.length} match{matches.length === 1 ? '' : 'es'} played</p>
        </div>
        <Segmented options={['Team', 'League', 'Players', 'Shots', 'Matches']} value={view} onChange={setView} />
      </div>
      {view === 'Team' && <TeamView state={state} clubId={clubId} rows={rows} matches={matches} division={division} />}
      {view === 'League' && <LeagueView rows={rows} clubId={clubId} ui={ui} />}
      {view === 'Players' && <PlayersView state={state} clubId={clubId} ui={ui} />}
      {view === 'Shots' && <ShotsView state={state} matches={matches} clubId={clubId} />}
      {view === 'Matches' && <MatchesView state={state} matches={matches} />}
    </div>
  );
}
