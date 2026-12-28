// FM-Lite · ui/screens/Identity.jsx — your club's tactical identity (2.58). See game/identity.js.
import { Compass, History, Landmark, Users } from 'lucide-react';
import React, { useMemo } from 'react';
import { AXES, ID, identityView, strengthLabel, styleFit } from '../../game/identity.js';
import { AI } from '../../game/engine/match.js';
import { PHILOSOPHIES } from '../../game/systems/board.js';
import { Panel } from '../primitives.jsx';

const pct = (v) => `${v >= 0 ? '+' : ''}${(v * 100).toFixed(1)}%`;
const fitTone = (v) => (v >= 70 ? 'text-emerald-300' : v >= 50 ? 'text-slate-200' : 'text-rose-300');

export function IdentityTab({ state, ui }) {
  const v = useMemo(() => identityView(state), [state]);
  const club = state.clubs[state.userClubId];
  const squad = (club.playerIds || []).map((id) => state.players[id]).filter((p) => p && p.position !== 'GK');
  const fits = squad.map((p) => ({ p, f: styleFit(p, v.prof, AI) })).sort((a, b) => b.f - a.f);
  const phil = (state.board && state.board.philosophy) || [];
  const tone = v.strength >= 65 ? 'from-emerald-400 to-teal-300' : v.strength >= 40 ? 'from-amber-300 to-amber-400' : 'from-rose-400 to-rose-300';
  return (
    <div className="space-y-3">
      <div className="overflow-hidden rounded-2xl ring-1 ring-white/10" style={{ background: `linear-gradient(120deg, ${club.primary}55, rgba(2,6,23,0.85) 55%)` }} data-testid="identity">
        <div className="flex flex-wrap items-center gap-5 p-5">
          <div className="min-w-0 flex-1">
            <div className="text-[11px] font-bold uppercase tracking-[0.2em] text-white/60">{club.name} play</div>
            <div className="text-3xl font-black text-white">{v.name}</div>
            <div className="mt-1 text-sm text-white/75">{strengthLabel(v.strength)}</div>
            <div className="mt-3 h-2.5 max-w-md overflow-hidden rounded-full bg-white/10"><div className={`h-full rounded-full bg-gradient-to-r ${tone}`} style={{ width: `${v.strength}%` }} /></div>
            <div className="mt-1 text-[11px] text-white/50">Identity strength {Math.round(v.strength)}/100 · grows by playing your style match after match</div>
          </div>
          <div className="grid grid-cols-2 gap-2 text-center">
            <div className="rounded-xl bg-black/25 px-4 py-2.5"><div className="text-[10.5px] uppercase tracking-wider text-white/50">Your tactic now</div><div className={`text-xl font-black ${v.effectNow >= 0 ? 'text-emerald-300' : 'text-rose-300'}`}>{pct(v.effectNow)}</div></div>
            <div className="rounded-xl bg-black/25 px-4 py-2.5"><div className="text-[10.5px] uppercase tracking-wider text-white/50">Playing your style</div><div className={`text-xl font-black ${v.effectBest >= 0 ? 'text-emerald-300' : 'text-rose-300'}`}>{pct(v.effectBest)}</div></div>
          </div>
        </div>
      </div>
      <div className="grid gap-3 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <Panel title="Style" icon={Compass} info={{ title: 'Tactical identity', text: 'Your style is built from the tactics you start matches with (mentality, pressing and instructions), over roughly your last dozen matches. Playing close to it strengthens it and earns a bonus in attack, midfield and defence; playing far from it costs the bonus and, if it keeps happening, weakens the identity.' }}>
          <div className="space-y-4">
            {AXES.map((x) => (
              <div key={x.key}>
                <div className="mb-1 flex justify-between text-[11.5px] text-slate-400"><span>{x.low}</span><span className="font-semibold text-slate-200">{x.label}</span><span>{x.high}</span></div>
                <div className="relative h-2.5 rounded-full bg-gradient-to-r from-white/[0.06] via-white/[0.12] to-white/[0.06]">
                  <span className="absolute top-1/2 h-4 w-4 -translate-x-1/2 -translate-y-1/2 rounded-full bg-emerald-400 shadow ring-2 ring-slate-950" style={{ left: `${v.prof[x.key]}%` }} title={`Identity ${Math.round(v.prof[x.key])}`} />
                  <span className="absolute top-1/2 h-4 w-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-amber-300 bg-transparent" style={{ left: `${v.current[x.key]}%` }} title={`Current tactic ${Math.round(v.current[x.key])}`} />
                </div>
              </div>
            ))}
            <div className="flex flex-wrap gap-4 text-[11px] text-slate-400">
              <span className="flex items-center gap-1.5"><span className="h-3 w-3 rounded-full bg-emerald-400" /> Your identity</span>
              <span className="flex items-center gap-1.5"><span className="h-3 w-3 rounded-full border-2 border-amber-300" /> Your current tactic ({v.currentName})</span>
            </div>
            <p className="text-[12.5px] text-slate-300">
              {v.dist <= ID.CLOSE ? 'Your current tactic matches your identity. Every match played like this makes it stronger.'
                : v.dist >= ID.FAR ? `Your current tactic is a long way from how this team plays, so you lose the identity bonus. Keep playing it and the identity will slowly move towards it, but it weakens while it changes.`
                  : 'Your current tactic is a little different from your identity: you keep part of the bonus, and the identity drifts towards it.'}
            </p>
          </div>
        </Panel>
        <div className="space-y-3">
          <Panel title="The board and fans" icon={Landmark}>
            <ul className="space-y-1.5 text-[12.5px] text-slate-300">
              {phil.map((k) => PHILOSOPHIES[k] && <li key={k}><span className="font-semibold text-slate-100">{PHILOSOPHIES[k].label}.</span> {k === 'attack' ? (v.prof.att >= 62 ? 'They love how you play.' : v.prof.att <= 38 ? 'They think you\'re far too cautious, and it\'s costing you their confidence.' : 'They\'d like to see more attacking intent.') : k === 'win' ? 'They care about results more than style.' : 'Your style doesn\'t matter much to this.'}</li>)}
              <li className="text-slate-400">Fans judge entertainment by goals scored (Club → Supporters).</li>
            </ul>
          </Panel>
          {v.history && v.history.length > 0 && (
            <Panel title="Seasons" icon={History}>
              <ul className="space-y-1 text-[12.5px]">{v.history.slice().reverse().map((h) => <li key={h.season} className="flex justify-between"><span className="text-slate-400">Season {h.season}</span><span className="text-slate-100">{h.name}</span><span className="tabular-nums text-slate-400">{h.strength}</span></li>)}</ul>
            </Panel>
          )}
        </div>
      </div>
      <Panel title="Who suits your style" icon={Users} info={{ title: 'Style fit', text: 'How well a player\'s attributes suit your identity: passers and composed players for possession, runners and battlers for pressing, creators and finishers for attacking intent, crossers and quick dribblers for width. Use it when you pick the team and when you scout.' }}>
        <div className="grid gap-x-6 gap-y-1 sm:grid-cols-2">
          {fits.map(({ p, f }) => (
            <button key={p.id} type="button" onClick={() => ui.openPlayer(p.id)} className="flex items-center gap-2 rounded-md px-1.5 py-1 text-left text-[12.5px] hover:bg-white/[0.04]">
              <span className="w-8 text-[11px] text-slate-500">{p.dpos || p.position}</span>
              <span className="min-w-0 flex-1 truncate text-slate-100">{p.name}</span>
              <span className="h-1.5 w-20 overflow-hidden rounded-full bg-white/[0.06]"><span className={`block h-full rounded-full ${f >= 70 ? 'bg-emerald-400' : f >= 50 ? 'bg-slate-300' : 'bg-rose-400'}`} style={{ width: `${f}%` }} /></span>
              <span className={`w-7 text-right font-bold tabular-nums ${fitTone(f)}`}>{f}</span>
            </button>
          ))}
        </div>
      </Panel>
    </div>
  );
}
