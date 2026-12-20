// FM-Lite · ui/panels/LeagueDetail.jsx
// Like FM's league detail levels: each league plays either the full match engine (every minute simulated, richest
// stats) or quick results (fitted to the full engine, about 5x faster). Your own matches and cup ties are always full.
import { Gauge } from 'lucide-react';
import { DIVISIONS, DIVISION_NAMES, LEAGUE_NATIONS, NATIONS, activeDivs, divNation, nationDivs } from '../../game/config.js';
import { clubsInDivision } from '../../game/factories.js';
import { leagueDetailFor } from '../../game/engine/quickMatch.js';
import { Btn, Modal, Segmented } from '../primitives.jsx';

const LEVELS = { Full: 'full', Quick: 'quick' };
const LABEL = { full: 'Full', quick: 'Quick' };

export function LeagueDetailModal({ state, dispatch, onClose }) {
  const user = state.clubs[state.userClubId];
  return (
    <Modal title="League detail" onClose={onClose}>
      <p className="mb-3 text-sm text-slate-400">
        <Gauge className="mr-1 inline h-4 w-4 text-emerald-400" />
        <b className="text-slate-200">Full</b> plays every minute of every match. <b className="text-slate-200">Quick</b> works out results straight away, using a model tuned on thousands of full matches, so tables, scorers, ratings, fitness and injuries still look right. It's much faster in big worlds. Your own matches and all cup ties are always played in full.
      </p>
      <div className="max-h-[55vh] divide-y divide-slate-800 overflow-y-auto rounded-lg border border-slate-800">
        {DIVISIONS.filter((x) => activeDivs(state).includes(x.id)).sort((a, b) => (a.nation === b.nation ? a.tier - b.tier : 0)).map((d) => {
          const mine = user && user.division === d.id;
          const value = leagueDetailFor(state, d.id);
          const isDefault = !(state.detail && state.detail[d.id]);
          const waiting = clubsInDivision(state, d.id).length === 0;
          return (
            <div key={d.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5">
              <div>
                <div className="text-sm font-semibold text-slate-100">{d.name}</div>
                <div className="text-xs text-slate-400">{NATIONS[divNation(d.id)].flag} {NATIONS[divNation(d.id)].name} · tier {d.tier}{mine ? ' · your league' : ''}{isDefault ? ' · default' : ''}{waiting ? ' · starts next season' : ''}</div>
              </div>
              <Segmented size="sm" options={Object.keys(LEVELS)} value={LABEL[value]}
                onChange={(o) => dispatch({ type: 'SET_LEAGUE_DETAIL', payload: { div: d.id, level: LEVELS[o] } })} />
            </div>
          );
        })}
      </div>
      <AddLeagues state={state} dispatch={dispatch} />
      <div className="mt-3 flex justify-between gap-2">
        <Btn variant="ghost" onClick={() => dispatch({ type: 'SET_LEAGUE_DETAIL', payload: { reset: true } })}>Reset to defaults</Btn>
        <Btn variant="primary" onClick={onClose}>Done</Btn>
      </div>
    </Modal>
  );
}

/** Countries this career doesn't have yet. Adding one creates its clubs at the start of next season. */
function AddLeagues({ state, dispatch }) {
  const active = activeDivs(state);
  const missing = LEAGUE_NATIONS.map((n) => ({ n, divs: nationDivs(n).filter((id) => !active.includes(id)) })).filter((x) => x.divs.length);
  if (!missing.length) return null;
  return (
    <div className="mt-4">
      <div className="mb-1.5 text-xs font-semibold uppercase tracking-wider text-slate-400">Add leagues</div>
      <p className="mb-2 text-xs text-slate-500">New countries start at the beginning of next season, with their own clubs and players you can scout, sign and get job offers from.</p>
      <div className="flex flex-wrap gap-1.5">
        {missing.map(({ n, divs }) => (
          <button key={n} type="button" title={divs.map((id) => DIVISION_NAMES[id]).join(', ')}
            onClick={() => dispatch({ type: 'ADD_LEAGUES', payload: { divisions: divs } })}
            className="rounded-full border border-slate-700 px-3 py-1 text-xs text-slate-200 transition hover:border-emerald-500 hover:bg-emerald-500/10">
            + {NATIONS[n].flag} {NATIONS[n].name}{divs.length > 1 ? ` (${divs.length} leagues)` : ''}
          </button>
        ))}
        {missing.length > 1 && (
          <button type="button" onClick={() => dispatch({ type: 'ADD_LEAGUES', payload: { divisions: missing.flatMap((x) => x.divs) } })}
            className="rounded-full border border-emerald-600 bg-emerald-500/10 px-3 py-1 text-xs font-semibold text-emerald-200 hover:bg-emerald-500/20">
            + Add them all
          </button>
        )}
      </div>
    </div>
  );
}
