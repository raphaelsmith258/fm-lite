// FM-Lite · ui/screens/Comps.jsx (2.35): league cups and super cups — brackets, results around the world, roll of honour.
import { logoIcon } from '../graphics.jsx';
import { useState } from 'react';
import { Globe2, ScrollText, Trophy } from 'lucide-react';
import { NATIONS, divNation } from '../../game/config.js';
import { compHistory } from '../../game/systems/comps.js';
import { involves } from '../../game/selectors.js';
import { gameDate } from '../../game/utils.js';
import { Panel, Segmented } from '../primitives.jsx';
import { CupTieCard } from './Club.jsx';

const KIND_LABEL = { league: 'League cup', super: 'Super cup' };

export function CompsTab({ state, ui }) {
  const list = ((state.comps && state.comps.season === state.calendar.season ? state.comps.list : []) || []).filter((c) => c.kind === 'league' || c.kind === 'super'); // continental: own page
  const nation = divNation((state.clubs[state.userClubId] && state.clubs[state.userClubId].division) || 1);
  const mine = list.filter((c) => c.nation === nation).sort((a, b) => (a.kind === 'league' ? -1 : 1) - (b.kind === 'league' ? -1 : 1));
  const others = list.filter((c) => c.nation !== nation);
  const [sel, setSel] = useState(null);
  const comp = mine.find((c) => c.id === sel) || mine[0];
  return (
    <div className="space-y-4">
      {mine.length > 1 && <Segmented size="sm" options={mine.map((c) => c.name)} value={comp ? comp.name : ''} onChange={(v) => setSel((mine.find((c) => c.name === v) || {}).id)} />}
      {comp ? <CompPanel state={state} comp={comp} ui={ui} /> : <Panel title="Cups" icon={Trophy}><p className="text-sm text-slate-400">No extra competitions in your country this season. They start with the next season.</p></Panel>}
      <div className="grid gap-4 lg:grid-cols-2">
        {others.length > 0 && (
          <Panel title="Super cups around the world" icon={Globe2}>
            <ul className="space-y-1.5 text-[13px]" data-testid="comps-world">
              {others.map((c) => {
                const fin = c.rounds[c.rounds.length - 1].ties[0];
                return (
                  <li key={c.id} className="flex items-center gap-2">
                    <span className="w-9 text-[11px] font-semibold text-slate-500">{c.nation}</span>
                    <span className="min-w-0 flex-1 truncate text-slate-200">{c.name}</span>
                    <span className="text-[12px] text-slate-400">{c.winnerId ? <><Trophy className="mr-1 inline h-3.5 w-3.5 text-amber-300" />{state.clubs[c.winnerId] ? state.clubs[c.winnerId].name : '—'}{fin && fin.result ? ` (${fin.result.home}-${fin.result.away}${fin.result.pens ? ' p' : ''})` : ''}</> : `Final ${gameDate(state.calendar.season, c.rounds[c.rounds.length - 1].day)}`}</span>
                  </li>
                );
              })}
            </ul>
          </Panel>
        )}
        <Panel title="Roll of honour" icon={ScrollText}>
          <div className="space-y-3 text-[12.5px]" data-testid="comps-history">
            {[...mine, ...others].map((c) => {
              const h = compHistory(state, c.id);
              return (
                <div key={c.id}>
                  <div className="mb-0.5 font-semibold text-slate-200">{c.name} <span className="text-[11px] font-normal text-slate-500">{NATIONS[c.nation] ? NATIONS[c.nation].name : c.nation}</span></div>
                  {h.length ? h.slice(0, 5).map((x) => <div key={x.season} className="flex gap-2 text-slate-400"><span className="w-8 text-slate-500">S{x.season}</span><span className="text-slate-200">{x.winner}</span><span className="text-slate-500">beat {x.runnerUp}</span></div>) : <div className="text-slate-500">First winners crowned this season.</div>}
                </div>
              );
            })}
          </div>
        </Panel>
      </div>
    </div>
  );
}

function CompPanel({ state, comp }) {
  const userIn = comp.rounds.some((r) => r.ties.some((t) => involves(t, state.userClubId))) || comp.byes.includes(state.userClubId);
  const userOut = comp.rounds.some((r) => r.ties.some((t) => involves(t, state.userClubId) && t.winnerId && t.winnerId !== state.userClubId));
  const expected = (() => {
    const first = comp.rounds[0].ties.length;
    let teams = comp.byes.length + first;
    return comp.rounds.map((r, i) => { if (i === 0) return first; teams /= 2; return Math.max(1, Math.round(teams)); });
  })();
  return (
    <Panel title={`${comp.name} · Season ${comp.season}`} icon={logoIcon([comp.name, comp.short], Trophy)} bodyClass="overflow-x-auto p-4"
      right={comp.winnerId
        ? <span className="rounded bg-amber-400 px-2 py-0.5 text-[11px] font-black text-slate-950">WINNERS: {state.clubs[comp.winnerId] ? state.clubs[comp.winnerId].name : '—'}</span>
        : <span className={`rounded px-2 py-0.5 text-[11px] font-bold ${userIn && !userOut ? 'bg-emerald-500/20 text-emerald-300' : 'bg-slate-700 text-slate-300'}`}>{!userIn ? 'Not entered' : userOut ? 'Knocked out' : 'Still in it'}</span>}>
      <div data-testid="comp-bracket" className="grid gap-5 md:gap-4 md:[grid-template-columns:repeat(var(--cols),minmax(0,1fr))]" style={{ '--cols': comp.rounds.length, minWidth: comp.rounds.length > 3 ? 900 : undefined }}>
        {comp.rounds.map((round, i) => (
          <div key={round.name} className="flex flex-col">
            <div className="mb-2">
              <div className="text-xs font-semibold uppercase tracking-wider text-slate-300">{round.name}</div>
              <div className="text-[11px] text-slate-500">{gameDate(state.calendar.season, round.day)}{round.neutral && comp.venue ? ` · ${comp.venue}` : ''}</div>
            </div>
            <div className="flex flex-1 flex-col justify-around gap-2">
              {(round.ties.length ? round.ties : Array.from({ length: expected[i] }, () => null)).map((t, k) => <CupTieCard key={t ? t.id : `p${k}`} tie={t} state={state} placeholder="To be drawn" />)}
              {i === 0 && comp.byes.length > 0 && (
                <div className="rounded-lg border border-slate-800 px-3 py-2 text-[11px] text-slate-400">
                  <div className="mb-1 font-semibold uppercase tracking-wider text-slate-500">Byes to the {comp.rounds[1] ? comp.rounds[1].name.toLowerCase() : 'next round'}</div>
                  <div className="columns-2 gap-3">{comp.byes.map((id) => <div key={id} className={`truncate ${id === state.userClubId ? 'text-emerald-300' : ''}`}>{state.clubs[id] ? state.clubs[id].name : '—'}</div>)}</div>
                </div>
              )}
            </div>
          </div>
        ))}
      </div>
      <p className="mt-3 text-[11px] text-slate-500">{KIND_LABEL[comp.kind]}. {comp.note} One match per tie; level after 90 minutes goes to extra time and penalties.</p>
    </Panel>
  );
}
