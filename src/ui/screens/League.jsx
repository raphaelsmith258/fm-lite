// FM-Lite · ui/screens/League.jsx (split from FootballManager.jsx; see ARCHITECTURE.md)
import { logoIcon } from '../graphics.jsx';
import { Calendar, ChevronLeft, ChevronRight, Flame, Newspaper, Star, Trophy } from 'lucide-react';
import { useMemo, useState } from 'react';
import { DIVISIONS, DIVISION_NAMES, NATIONS, PROMOTION_PLACES, promotionPlaces, divAbove, divBelow, divNation, divTier, isTransferWindow, nationDivs, nextWindowStart, DIV } from '../../game/config.js';
import { clubsInDivision } from '../../game/factories.js';
import { computeTable, getTopScorers, involves, playingClubId, userDivision } from '../../game/selectors.js';
import { isDerby } from '../../game/systems/fun.js';
import { gameDate } from '../../game/utils.js';
import { PlayerName } from '../panels/Features.jsx';
import { Btn, ClubDot, FormChip, Panel, Segmented } from '../primitives.jsx';
import { PlayerStatsTable } from '../panels/Stats.jsx';
import { CompetitionOverview } from '../shell/App.jsx';



/* ---------- league ---------- */

export function LeagueTab({ state, ui }) {
  const [division, setDivision] = useState(userDivision(state));
  const running = (div) => !!div && clubsInDivision(state, div).length > 0;
  const above = running(divAbove(division)) ? divAbove(division) : null;
  const below = running(divBelow(division)) ? divBelow(division) : null;
  const leagueSize = (div) => Object.values(state.clubs).filter((c) => (c.division || 1) === div).length;
  const upPlaces = above ? promotionPlaces(leagueSize(above), leagueSize(division)) : PROMOTION_PLACES;
  const downPlaces = below ? promotionPlaces(leagueSize(division), leagueSize(below)) : PROMOTION_PLACES;
  const hasD2 = !!(above || below);
  const nationsWithLeagues = [...new Set(DIVISIONS.filter((x) => running(x.id)).map((x) => x.nation))];
  const tiers = nationDivs(divNation(division)).filter(running);
  const tierLabel = (div) => (DIV[div] && DIV[div].conference ? DIV[div].name.replace(/^MLS /, '') : divTier(div) === 1 ? 'Top tier' : divTier(div) === 2 ? 'Second tier' : divTier(div) === 3 ? 'Third tier' : `Tier ${divTier(div)}`); // 2.37: MLS conferences
  /** Same tier in the other nation if it has one, else its top tier. */
  const pickNation = (code) => { const ids = nationDivs(code).filter(running); setDivision(ids.find((id) => divTier(id) === divTier(division)) || ids[0]); };
  const table = useMemo(() => computeTable(state, division), [state, division]);
  const scorers = useMemo(() => getTopScorers(state, 10, division), [state, division]);
  const divFixtures = state.fixtures.filter((f) => (f.division || 1) === division);
  const totalRounds = Math.max(1, ...divFixtures.map((f) => f.round));
  const currentRound = (divFixtures.filter((f) => !f.result).sort((a, b) => a.day - b.day)[0] || {}).round || totalRounds;
  const [round, setRound] = useState(currentRound);
  const shownRound = Math.min(round, totalRounds);
  const fixtures = divFixtures.filter((f) => f.round === shownRound);
  const [tableView, setTableView] = useState('Table');
  /** Expected-goals table: what each side "deserved" from the chances in its matches. */
  const xgTable = useMemo(() => {
    const rows = {};
    table.forEach((r) => { rows[r.clubId] = { ...r, p: 0, gf: 0, ga: 0, pts: 0, xg: 0, xga: 0, xpts: 0 }; });
    // Only matches played since xG was added count, so every column covers the same games.
    divFixtures.forEach((f) => {
      if (!f.result || !f.result.xg) return;
      const { home: hg, away: ag } = f.result;
      [[rows[f.homeId], hg, ag, f.result.xg.home, f.result.xg.away, f.result.xp ? f.result.xp.home : 0], [rows[f.awayId], ag, hg, f.result.xg.away, f.result.xg.home, f.result.xp ? f.result.xp.away : 0]].forEach(([r, gf, ga, xg, xga, xp]) => {
        if (!r) return;
        r.p += 1; r.gf += gf; r.ga += ga; r.xg += xg; r.xga += xga; r.xpts += xp;
        r.pts += gf > ga ? 3 : gf === ga ? 1 : 0;
      });
    });
    return Object.values(rows).sort((x, y) => y.xpts - x.xpts || (y.xg - y.xga) - (x.xg - x.xga));
  }, [table, divFixtures]);

  return (
    <div className="space-y-4">
    <CompetitionOverview state={state} ui={ui} division={division} />
    <div className="grid gap-4 xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
      <Panel title={`${DIVISION_NAMES[division]} · Season ${state.calendar.season}`} icon={logoIcon([DIVISION_NAMES[division]], Trophy)} bodyClass="overflow-x-auto"
        right={(
          <div className="flex flex-wrap gap-2">
            {nationsWithLeagues.length > 1 && nationsWithLeagues.length <= 3 && <Segmented size="sm" options={nationsWithLeagues.map((n) => NATIONS[n].name)} value={NATIONS[divNation(division)].name}
              onChange={(v) => pickNation(nationsWithLeagues.find((n) => NATIONS[n].name === v))} />}
            {nationsWithLeagues.length > 3 && (
              <select aria-label="Country" value={divNation(division)} onChange={(e) => pickNation(e.target.value)}
                className="rounded-lg border border-slate-700 bg-slate-950/60 px-2 py-1 text-xs text-slate-200">
                {nationsWithLeagues.map((n) => <option key={n} value={n}>{NATIONS[n].flag} {NATIONS[n].name}</option>)}
              </select>
            )}
            <Segmented size="sm" options={['Table', 'xG table']} value={tableView} onChange={setTableView} />
            {tiers.length > 1 && <Segmented size="sm" options={tiers.map(tierLabel)} value={tierLabel(division)} onChange={(v) => setDivision(tiers.find((id) => tierLabel(id) === v))} />}
          </div>
        )}>
        {tableView === 'xG table' ? (
          <>
            <table className="w-full text-sm md:min-w-[640px]">
              <thead>
                <tr className="border-b border-slate-800 text-[11px] uppercase tracking-wider text-slate-400">
                  {['#', 'Club', 'P', 'GF', 'xG', 'GA', 'xGA', 'xGD', 'Pts', 'xPts', '+/−'].map((h) => <th key={h} className={`px-2 py-2 font-semibold sm:px-3 ${h === 'Club' ? 'text-left' : 'text-right'} ${['GF', 'GA'].includes(h) ? 'hidden sm:table-cell' : ''}`}>{h}</th>)}
                </tr>
              </thead>
              <tbody>
                {xgTable.map((r, i) => {
                  const user = r.clubId === state.userClubId;
                  const luck = r.pts - r.xpts;
                  const xgd = r.xg - r.xga;
                  return (
                    <tr key={r.clubId} className={`border-b border-slate-800/60 ${user ? 'bg-emerald-500/10' : 'hover:bg-slate-800/40'}`}>
                      <td className="px-2 py-2 text-right tabular-nums text-slate-400 sm:px-3">{i + 1}</td>
                      <td className="px-2 py-2 sm:px-3"><span className="flex items-center gap-2"><ClubDot color={r.color} club={state.clubs[r.clubId]} /><span className={user ? 'font-semibold text-emerald-300' : 'text-slate-100'}><span className="sm:hidden">{r.short}</span><span className="hidden sm:inline">{r.name}</span></span></span></td>
                      <td className="px-2 py-2 text-right tabular-nums text-slate-300 sm:px-3">{r.p}</td>
                      <td className="hidden px-2 py-2 text-right tabular-nums text-slate-400 sm:table-cell sm:px-3">{r.gf}</td>
                      <td className="px-2 py-2 text-right font-semibold tabular-nums sm:px-3">{r.xg.toFixed(1)}</td>
                      <td className="hidden px-2 py-2 text-right tabular-nums text-slate-400 sm:table-cell sm:px-3">{r.ga}</td>
                      <td className="px-2 py-2 text-right font-semibold tabular-nums sm:px-3">{r.xga.toFixed(1)}</td>
                      <td className={`px-2 py-2 text-right tabular-nums sm:px-3 ${xgd > 0 ? 'text-emerald-300' : xgd < 0 ? 'text-rose-300' : 'text-slate-300'}`}>{xgd > 0 ? '+' : ''}{xgd.toFixed(1)}</td>
                      <td className="px-2 py-2 text-right tabular-nums text-slate-300 sm:px-3">{r.pts}</td>
                      <td className="px-2 py-2 text-right font-bold tabular-nums sm:px-3">{r.xpts.toFixed(1)}</td>
                      <td className={`px-2 py-2 text-right text-xs font-semibold tabular-nums sm:px-3 ${luck >= 3 ? 'text-amber-300' : luck <= -3 ? 'text-sky-300' : 'text-slate-500'}`} title={luck >= 3 ? 'More points than the chances deserved' : luck <= -3 ? 'Fewer points than the chances deserved' : 'About right'}>{luck > 0 ? '+' : ''}{luck.toFixed(1)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            <p className="px-3 py-2 text-[11px] text-slate-500">{xgTable.some((r) => r.p < (table.find((t) => t.clubId === r.clubId) || {}).p) ? 'Covers matches played since xG tracking began. ' : ''}Sorted by expected points (xPts): the points each side would usually get from the chances it created and allowed. +/− = actual points minus xPts: amber teams are overperforming (expect a dip), blue teams are underperforming (expect better).</p>
          </>
        ) : (
        <table className="w-full text-sm md:min-w-[640px]">
          <thead>
            <tr className="border-b border-slate-800 text-[11px] uppercase tracking-wider text-slate-400">
              {['#', 'Club', 'P', 'W', 'D', 'L', 'GF', 'GA', 'GD', 'Pts', 'Form'].map((h) => (
                <th key={h} className={`px-2 py-2 font-semibold sm:px-3 ${['W', 'D', 'L', 'GF', 'GA', 'Form'].includes(h) ? 'hidden sm:table-cell' : ''} ${h === 'Club' || h === 'Form' ? 'text-left' : 'text-right'}`}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {table.map((r, i) => {
              const user = r.clubId === state.userClubId;
              const promo = !!above && i < upPlaces;
              const releg = !!below && i >= table.length - downPlaces;
              const zone = i === 0 && divTier(division) === 1 ? 'border-l-2 border-l-amber-400' : promo ? 'border-l-2 border-l-emerald-400' : releg ? 'border-l-2 border-l-rose-500' : 'border-l-2 border-l-transparent';
              return (
                <tr key={r.clubId} className={`border-b border-slate-800/60 ${zone} ${user ? 'bg-emerald-500/10' : 'hover:bg-slate-800/40'}`}>
                  <td className="px-2 py-2 text-right tabular-nums text-slate-400 sm:px-3">{i + 1}</td>
                  <td className="px-2 py-2 sm:px-3"><span className="flex items-center gap-2"><ClubDot color={r.color} club={state.clubs[r.clubId]} /><span className={user ? 'font-semibold text-emerald-300' : 'text-slate-100'}><span className="sm:hidden">{r.short}</span><span className="hidden sm:inline">{r.name}</span></span></span></td>
                  {[r.p, r.w, r.d, r.l, r.gf, r.ga].map((v, k) => <td key={k} className={`px-2 py-2 text-right tabular-nums text-slate-300 sm:px-3 ${k > 0 ? 'hidden sm:table-cell' : ''}`}>{v}</td>)}
                  <td className={`px-2 py-2 text-right tabular-nums sm:px-3 ${r.gd > 0 ? 'text-emerald-300' : r.gd < 0 ? 'text-rose-300' : 'text-slate-300'}`}>{r.gd > 0 ? `+${r.gd}` : r.gd}</td>
                  <td className="px-2 py-2 text-right font-bold tabular-nums sm:px-3">{r.pts}</td>
                  <td className="hidden px-3 py-2 sm:table-cell"><span className="flex gap-1">{r.form.map((f, k) => <FormChip key={k} r={f} />)}</span></td>
                </tr>
              );
            })}
          </tbody>
        </table>
        )}
        {hasD2 && tableView === 'Table' && (
          <p className="flex flex-wrap gap-x-4 gap-y-1 px-3 py-2 text-[11px] text-slate-500">
            {divTier(division) === 1 && <span><span className="text-amber-300">▌</span> Champions</span>}
            {above && <span><span className="text-emerald-300">▌</span> Promoted to the {DIVISION_NAMES[above]}</span>}
            {below && <span><span className="text-rose-400">▌</span> Relegated to {DIVISION_NAMES[below]}</span>}
          </p>
        )}
      </Panel>
      <div className="space-y-4">
        <Panel title={`Round ${shownRound} of ${totalRounds}`} icon={Calendar}
          right={(
            <span className="flex gap-1">
              <Btn size="sm" variant="ghost" disabled={shownRound <= 1} onClick={() => setRound(shownRound - 1)}><ChevronLeft className="h-4 w-4" /></Btn>
              <Btn size="sm" variant="ghost" disabled={shownRound >= totalRounds} onClick={() => setRound(shownRound + 1)}><ChevronRight className="h-4 w-4" /></Btn>
            </span>
          )}>
          <p className="mb-2 text-xs text-slate-500">{gameDate(state.calendar.season, fixtures[0] ? fixtures[0].day : 1)}</p>
          <ul className="space-y-1.5">
            {fixtures.map((f) => {
              const h = state.clubs[f.homeId];
              const a = state.clubs[f.awayId];
              const user = involves(f, state.userClubId);
              return (
                <li key={f.id} className={`grid grid-cols-[minmax(0,1fr)_64px_minmax(0,1fr)] items-center gap-2 rounded-md px-2 py-1.5 text-sm ${user ? 'bg-emerald-500/10' : ''}`}>
                  <span className="flex items-center justify-end gap-1.5 truncate text-right">{isDerby(state, h.id, a.id) && <Flame title="Derby" className="h-3 w-3 shrink-0 text-orange-400" />}{h.name}<ClubDot color={h.primary} club={h} /></span>
                  <span className={`rounded px-2 py-0.5 text-center font-bold tabular-nums ${f.result ? 'bg-slate-800 text-slate-100' : 'text-slate-500'}`}>{f.result ? `${f.result.home} - ${f.result.away}` : 'v'}</span>
                  <span className="flex items-center gap-1.5 truncate"><ClubDot color={a.primary} club={a} />{a.name}</span>
                </li>
              );
            })}
          </ul>
        </Panel>
        <Panel title="Transfer News" icon={Newspaper}
          right={isTransferWindow(state.calendar.day)
            ? <span className="rounded bg-emerald-500/20 px-2 py-0.5 text-[10px] font-bold uppercase text-emerald-300">Window open</span>
            : <span className="text-[11px] text-slate-500">{nextWindowStart(state.calendar.day) ? `Window opens ${gameDate(state.calendar.season, nextWindowStart(state.calendar.day))}` : 'Window closed until next season'}</span>}>
          {state.news.items.length ? (
            <ul className="max-h-72 space-y-2 overflow-y-auto pr-1 text-sm">
              {state.news.items.slice(0, 25).map((n) => {
                const c = state.clubs[n.clubId];
                return (
                  <li key={n.id} className="flex gap-2">
                    {c && <ClubDot color={c.primary} size="mt-1.5 h-2.5 w-2.5" club={c} />}
                    <span className="flex-1">
                      <span className={n.type === 'signing' ? 'text-slate-100' : 'text-slate-400'}>{n.text}</span>
                      <span className="block text-[11px] text-slate-500">{gameDate(n.season, n.day)}</span>
                    </span>
                  </li>
                );
              })}
            </ul>
          ) : <p className="text-sm text-slate-500">No transfer activity yet. Clubs review their squads every week.</p>}
        </Panel>
        <Panel title="Top Scorers" icon={Star}>
          {scorers.length ? (
            <ol className="space-y-1.5 text-sm">
              {scorers.map((p, i) => (
                <li key={p.id} className="flex items-center gap-2">
                  <span className="w-5 text-right tabular-nums text-slate-500">{i + 1}</span>
                  <ClubDot color={state.clubs[playingClubId(p)].primary} club={state.clubs[playingClubId(p)]} />
                  <span className={`flex-1 truncate ${p.clubId === state.userClubId ? 'font-semibold text-emerald-300' : ''}`}><PlayerName p={p} ui={ui} /></span>
                  <span className="text-xs text-slate-500">{state.clubs[playingClubId(p)].short}{p.loan ? ' (loan)' : ''}</span>
                  <span className="w-8 text-right font-bold tabular-nums">{p.stats.goals}</span>
                </li>
              ))}
            </ol>
          ) : <p className="text-sm text-slate-500">No goals scored yet.</p>}
        </Panel>
      </div>
    </div>
    <PlayerStatsTable state={state} ui={ui} division={division} />
    </div>
  );
}
