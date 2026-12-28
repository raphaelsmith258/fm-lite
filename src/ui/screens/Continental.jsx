// FM-Lite · ui/screens/Continental.jsx (2.36): Champions League, Europa League, Conference League, Libertadores,
// Sudamericana and the Intercontinental Cup — league phase / groups, our matches, the two-legged knockouts, roll of honour.
import { CompLogo } from '../graphics.jsx';
import { useState } from 'react';
import { Globe2, ListOrdered, ScrollText, Swords, Trophy } from 'lucide-react';
import { compHistory, contStandings } from '../../game/systems/comps.js';
import { involves } from '../../game/selectors.js';
import { gameDate } from '../../game/utils.js';
import { Panel, Segmented } from '../primitives.jsx';
import { ClubBadge } from './Home.jsx';

const isCont = (c) => c.kind === 'continental' || c.kind === 'world';

export function ContinentalTab({ state, ui }) {
  const list = state.comps && state.comps.season === state.calendar.season ? state.comps.list.filter(isCont) : [];
  const mineFirst = list.slice().sort((a, b) => (inComp(state, b) ? 1 : 0) - (inComp(state, a) ? 1 : 0));
  const [sel, setSel] = useState(null);
  const comp = list.find((c) => c.id === sel) || mineFirst[0];
  if (!comp) {
    return (
      <Panel title="Continental competitions" icon={Globe2}>
        <p className="text-sm text-slate-400">The Champions League, Europa League and Conference League need at least two European leagues in your game, and the Libertadores and Sudamericana need Brazil and Argentina. Start a career in the Big world (or load a database with those leagues) to play them. Qualification comes from the league table.</p>
      </Panel>
    );
  }
  return (
    <div className="space-y-4">
      <Segmented size="sm" options={list.map((c) => c.short)} value={comp.short} onChange={(v) => setSel((list.find((c) => c.short === v) || {}).id)} />
      <CompHeader state={state} comp={comp} ui={ui} />
      {comp.kind !== 'world' && (
        <div className="grid gap-4 xl:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
          <Panel title={comp.format === 'league' ? 'League phase' : 'Group stage'} icon={ListOrdered}>
            {comp.format === 'league' ? <Standings state={state} rows={contStandings(state, comp)} cut={comp.cut || 8} ui={ui} /> : (
              <div className="grid gap-4 md:grid-cols-2">{['A', 'B'].map((g) => <div key={g}><div className="mb-1 text-[11px] font-semibold uppercase tracking-wider text-slate-400">Group {g}</div><Standings state={state} rows={contStandings(state, comp, g)} cut={2} ui={ui} /></div>)}</div>
            )}
          </Panel>
          <OurMatches state={state} comp={comp} />
        </div>
      )}
      <Knockouts state={state} comp={comp} />
      <Panel title="Roll of honour" icon={ScrollText}>
        <div className="text-[12.5px]" data-testid="cont-history">
          {compHistory(state, comp.id).length ? compHistory(state, comp.id).slice(0, 10).map((x) => <div key={x.season} className="flex gap-2 py-0.5 text-slate-400"><span className="w-8 text-slate-500">S{x.season}</span><Trophy className="h-3.5 w-3.5 text-amber-300" /><span className="text-slate-100">{x.winner}</span><span>beat {x.runnerUp}</span></div>) : <p className="text-slate-500">The first winners will be crowned this season.</p>}
        </div>
      </Panel>
    </div>
  );
}

const inComp = (s, c) => (c.clubs || []).includes(s.userClubId) || c.rounds.some((r) => r.ties.some((t) => involves(t, s.userClubId)));

function CompHeader({ state, comp }) {
  const inIt = inComp(state, comp);
  const out = inIt && (() => {
    const ko = comp.rounds.filter((r) => r.phase === 'ko');
    if (ko.some((r) => r.ties.some((t) => (t.leg === 2 || !r.twoLeg) && involves(t, state.userClubId) && t.winnerId && t.winnerId !== state.userClubId))) return true;
    const firstKo = ko.find((r) => r.ties.length);
    return !!firstKo && !ko.some((r) => r.ties.some((t) => involves(t, state.userClubId)));
  })();
  const final = comp.rounds[comp.rounds.length - 1];
  return (
    <div className="flex flex-wrap items-center gap-4 rounded-2xl bg-gradient-to-r from-indigo-950/80 via-slate-900 to-slate-900 p-4 ring-1 ring-inset ring-indigo-400/20" data-testid="cont-header">
      <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-white/[0.06] ring-1 ring-white/10"><CompLogo names={[comp.name, comp.short]} className="h-11 w-11"><Trophy className="h-7 w-7 text-amber-300" /></CompLogo></div>
      <div className="min-w-0 flex-1">
        <div className="text-xl font-black text-slate-100">{comp.name}</div>
        <div className="text-[12.5px] text-slate-400">Season {comp.season} · Final: {gameDate(state.calendar.season, final.day)} at {comp.venue}</div>
        <div className="mt-1 text-[12px] text-slate-500">{comp.note}</div>
      </div>
      {comp.winnerId
        ? <span className="rounded-lg bg-amber-400 px-3 py-1 text-[12px] font-black text-slate-950">CHAMPIONS: {state.clubs[comp.winnerId] ? state.clubs[comp.winnerId].name : '—'}</span>
        : <span className={`rounded-lg px-3 py-1 text-[12px] font-bold ${inIt && !out ? 'bg-emerald-500/20 text-emerald-300' : 'bg-slate-700 text-slate-300'}`}>{!inIt ? 'Not qualified' : out ? 'Knocked out' : 'Still in it'}</span>}
    </div>
  );
}

function Standings({ state, rows, cut, ui }) {
  return (
    <table className="w-full text-[12.5px] tabular-nums" data-testid="cont-table">
      <thead><tr className="text-[10.5px] uppercase tracking-wider text-slate-500">{['', 'Club', 'P', 'W', 'D', 'L', 'GD', 'Pts'].map((h) => <th key={h} className={`px-1.5 py-1 font-semibold ${h === 'Club' ? 'text-left' : 'text-right'}`}>{h}</th>)}</tr></thead>
      <tbody>
        {rows.map((r, i) => {
          const c = state.clubs[r.clubId];
          return (
            <tr key={r.clubId} className={`${i === cut ? 'border-t-2 border-dashed border-slate-600' : 'border-t border-slate-800/60'} ${r.clubId === state.userClubId ? 'bg-emerald-500/10' : ''}`}>
              <td className={`px-1.5 py-1 text-right ${i < cut ? 'text-emerald-300' : 'text-slate-500'}`}>{i + 1}</td>
              <td className="px-1.5 py-1"><button type="button" className="flex items-center gap-1.5 text-left hover:text-emerald-300" onClick={() => ui.openClub && ui.openClub(r.clubId)}>{c && <ClubBadge club={c} size="h-5 w-5 text-[8px]" />}<span className="truncate">{c ? c.name : '—'}</span></button></td>
              <td className="px-1.5 py-1 text-right">{r.p}</td><td className="px-1.5 py-1 text-right">{r.w}</td><td className="px-1.5 py-1 text-right">{r.d}</td><td className="px-1.5 py-1 text-right">{r.l}</td>
              <td className="px-1.5 py-1 text-right">{r.gf - r.ga > 0 ? `+${r.gf - r.ga}` : r.gf - r.ga}</td><td className="px-1.5 py-1 text-right font-semibold">{r.pts}</td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

function OurMatches({ state, comp }) {
  const ties = comp.rounds.flatMap((r) => r.ties).filter((t) => involves(t, state.userClubId)).sort((a, b) => a.day - b.day);
  return (
    <Panel title="Our matches" icon={Swords}>
      {!ties.length ? <p className="text-sm text-slate-400">We didn't qualify this season. Finish high enough in the league to get in next season.</p> : (
        <ul className="space-y-1 text-[12.5px]">
          {ties.map((t) => {
            const home = t.homeId === state.userClubId;
            const opp = state.clubs[home ? t.awayId : t.homeId];
            const gf = t.result ? (home ? t.result.home : t.result.away) : null; const ga = t.result ? (home ? t.result.away : t.result.home) : null;
            const tone = !t.result ? 'text-slate-400' : gf > ga ? 'text-emerald-300' : gf < ga ? 'text-rose-300' : 'text-slate-200';
            return (
              <li key={t.id} className="flex items-center gap-2">
                <span className="w-32 shrink-0 whitespace-nowrap text-[11px] text-slate-500">{gameDate(state.calendar.season, t.day)}</span>
                <span className="w-28 shrink-0 truncate text-[11px] text-slate-400">{t.roundName}</span>
                <span className="min-w-0 flex-1 truncate text-slate-200">{t.neutral ? 'v' : home ? 'v' : '@'} {opp ? opp.name : '—'}</span>
                <span className={`font-semibold tabular-nums ${tone}`}>{t.result ? `${gf}-${ga}${t.result.pens ? ' (p)' : ''}` : '—'}</span>
              </li>
            );
          })}
        </ul>
      )}
    </Panel>
  );
}

function Knockouts({ state, comp }) {
  const ko = comp.rounds.filter((r) => r.phase === 'ko');
  const name = (id) => (state.clubs[id] ? state.clubs[id].name : 'To be decided');
  return (
    <Panel title="Knockout rounds" icon={Trophy} bodyClass="overflow-x-auto p-4">
      <div className="grid gap-4 md:[grid-template-columns:repeat(var(--cols),minmax(0,1fr))]" style={{ '--cols': ko.length, minWidth: ko.length > 2 ? 820 : undefined }} data-testid="cont-ko">
        {ko.map((r) => {
          const pairs = r.twoLeg ? [...new Set(r.ties.map((t) => t.pairId))].map((pid) => ({ l1: r.ties.find((t) => t.pairId === pid && t.leg === 1), l2: r.ties.find((t) => t.pairId === pid && t.leg === 2) })) : r.ties.map((t) => ({ one: t }));
          const expected = r.name === 'Final' ? 1 : r.name === 'Semi-finals' ? 2 : r.name === 'Quarter-finals' ? 4 : 8;
          return (
            <div key={r.name} className="flex flex-col">
              <div className="mb-2"><div className="text-xs font-semibold uppercase tracking-wider text-slate-300">{r.name}</div><div className="text-[11px] text-slate-500">{(r.days || [r.day]).map((x) => gameDate(state.calendar.season, x)).join(' & ')}{r.neutral ? ` · ${comp.venue}` : ''}</div></div>
              <div className="flex flex-1 flex-col justify-around gap-2">
                {(pairs.length ? pairs : Array.from({ length: expected }, () => null)).map((p, k) => {
                  if (!p) return <div key={k} className="rounded-lg border border-dashed border-slate-800 px-3 py-4 text-center text-[11px] text-slate-600">To be decided</div>;
                  if (p.one) {
                    const t = p.one;
                    return (
                      <div key={t.id} className={`rounded-lg border px-3 py-2 text-[12.5px] ${involves(t, state.userClubId) ? 'border-emerald-500/40 bg-emerald-500/[0.06]' : 'border-slate-800 bg-white/[0.02]'}`}>
                        {[t.homeId, t.awayId].map((id, i) => <div key={id} className={`flex justify-between ${t.winnerId && t.winnerId !== id ? 'text-slate-500' : 'text-slate-100'} ${t.winnerId === id ? 'font-semibold' : ''}`}><span className="truncate">{name(id)}</span><span className="tabular-nums">{t.result ? (i === 0 ? t.result.home : t.result.away) : ''}{t.result && t.result.pens ? ` (${i === 0 ? t.result.pens.home : t.result.pens.away})` : ''}</span></div>)}
                      </div>
                    );
                  }
                  const { l1, l2 } = p;
                  const a = l2.homeId; const b = l2.awayId; // a = higher seed (home in the 2nd leg)
                  const ga = (l1.result ? l1.result.away : 0) + (l2.result ? l2.result.home : 0);
                  const gb = (l1.result ? l1.result.home : 0) + (l2.result ? l2.result.away : 0);
                  return (
                    <div key={l2.pairId} className={`rounded-lg border px-3 py-2 text-[12.5px] ${involves(l2, state.userClubId) ? 'border-emerald-500/40 bg-emerald-500/[0.06]' : 'border-slate-800 bg-white/[0.02]'}`}>
                      {[[a, ga, l1.result ? l1.result.away : null, l2.result ? l2.result.home : null], [b, gb, l1.result ? l1.result.home : null, l2.result ? l2.result.away : null]].map(([id, agg, x, y]) => (
                        <div key={id} className={`flex items-center gap-2 ${l2.winnerId && l2.winnerId !== id ? 'text-slate-500' : 'text-slate-100'} ${l2.winnerId === id ? 'font-semibold' : ''}`}>
                          <span className="min-w-0 flex-1 truncate">{name(id)}</span>
                          <span className="w-4 text-right text-[11px] tabular-nums text-slate-500">{x ?? ''}</span><span className="w-4 text-right text-[11px] tabular-nums text-slate-500">{y ?? ''}</span>
                          <span className="w-5 text-right tabular-nums">{l1.result ? agg : ''}</span>
                        </div>
                      ))}
                      <div className="mt-0.5 text-[10.5px] text-slate-500">{l2.result ? (l2.result.pens ? `Penalties ${l2.result.pens.home}-${l2.result.pens.away} · ` : '') + 'aggregate' : l1.result ? '1st leg played' : 'Two legs'}</div>
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
      <p className="mt-2 text-[11px] text-slate-500">Two-legged ties: the higher seed is at home in the second leg. Level on aggregate goes to extra time and penalties in the second leg.</p>
    </Panel>
  );
}
