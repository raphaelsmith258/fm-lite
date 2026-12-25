// FM-Lite · ui/screens/Supporters.jsx (2.28): Club → Supporters: fan views, favourites, rivalries, the media.
import { Flame, Heart, Megaphone, Newspaper, Star, Users } from 'lucide-react';
import { fanFavourites, fanLabel, fanScore, fanViews, mediaLabel, rivalryLevel } from '../../game/systems/fans.js';
import { gameDate } from '../../game/utils.js';
import { Panel, PosBadge } from '../primitives.jsx';
import { ClubBadge } from './Home.jsx';
import { PlayerName } from '../panels/Features.jsx';

const barTone = (v) => (v >= 65 ? 'bg-emerald-400' : v >= 45 ? 'bg-sky-400' : v >= 30 ? 'bg-amber-400' : 'bg-rose-500');

export function SupportersTab({ state, ui }) {
  const score = fanScore(state);
  const views = fanViews(state);
  const favs = fanFavourites(state);
  const fans = state.fans || { rivalries: {}, reactions: [] };
  const media = state.media || { rel: 0, headlines: [] };
  const rivals = Object.entries(fans.rivalries).filter(([id]) => state.clubs[id]).sort((a, b) => b[1].heat - a[1].heat).slice(0, 6);
  const fixed = state.clubs[state.userClubId].rival;
  return (
    <div className="space-y-4" data-testid="supporters-page">
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]">
        <Panel title="Fan mood" icon={Heart}>
          <div className="flex items-baseline gap-2"><span className="text-[40px] font-semibold leading-none tabular-nums text-white">{score}</span><span className="text-slate-500">/100</span><span className="ml-auto text-[15px] font-semibold text-slate-200">{fanLabel(score)}</span></div>
          <div className="mt-3 h-2 overflow-hidden rounded-full bg-white/[0.07]"><div className={`h-full ${barTone(score)}`} style={{ width: `${score}%` }} /></div>
          <p className="mt-2 text-[12px] text-slate-400">Happy fans buy more tickets. Results, derbies, transfers and press conferences all move the mood; it settles a little each summer.</p>
        </Panel>
        <Panel title="What the fans think" icon={Users}>
          <ul className="space-y-2" data-testid="fan-views">
            {views.map((v) => (
              <li key={v.key}>
                <div className="flex items-center justify-between text-[13px]"><span className="font-medium text-slate-100">{v.label}</span><span className="tabular-nums text-slate-300">{v.value}</span></div>
                <div className="mt-0.5 h-1.5 overflow-hidden rounded-full bg-white/[0.06]"><div className={`h-full ${barTone(v.value)}`} style={{ width: `${v.value}%` }} /></div>
                <div className="mt-0.5 text-[11.5px] text-slate-500">{v.text}</div>
              </li>
            ))}
          </ul>
        </Panel>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="Rivalries" icon={Flame}>
          {!rivals.length ? <p className="text-[13px] text-slate-400">No rivalries yet.</p> : (
            <ul className="space-y-2.5" data-testid="rivalries">
              {rivals.map(([id, r]) => {
                const [, label, tone] = rivalryLevel(r.heat);
                return (
                  <li key={id} className="flex items-start gap-2.5">
                    <ClubBadge club={state.clubs[id]} ui={ui} size="h-8 w-8 text-[10px]" />
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-2 text-[13.5px]"><span className="truncate font-medium text-slate-100">{state.clubs[id].name}</span>{id === fixed && <span className="rounded bg-rose-500/15 px-1.5 text-[10px] font-semibold text-rose-200">Derby</span>}<span className={`ml-auto text-[12px] font-semibold ${tone}`}>{label}</span></span>
                      <span className="mt-1 block h-1.5 overflow-hidden rounded-full bg-white/[0.06]"><span className="block h-full bg-gradient-to-r from-amber-400 to-rose-500" style={{ width: `${Math.min(100, (r.heat / 20) * 100)}%` }} /></span>
                      <span className="mt-0.5 block truncate text-[11.5px] text-slate-500">{r.history.slice(0, 3).map((h) => h.why).join(' · ')}</span>
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
          <p className="mt-2 text-[11.5px] text-slate-500">Rivalries heat up with derbies, red cards, thrashings, late winners, cup knockouts, tight title races and transfers between the clubs, and cool a little each summer. Results against big rivals matter more to the fans.</p>
        </Panel>

        <Panel title="Fan favourites" icon={Star}>
          {!favs.length ? <p className="text-[13px] text-slate-400">No fan favourites yet: they're made by years of service, goals, big performances and coming through the academy.</p> : (
            <ul className="divide-y divide-white/[0.05]" data-testid="favourites">
              {favs.map(({ p, score: sc }) => (
                <li key={p.id} className="flex items-center gap-2 py-1.5 text-[13px]">
                  <PosBadge pos={p.position} dpos={p.dpos} alt={p.dalt} />
                  <span className="min-w-0 flex-1 truncate"><PlayerName p={p} ui={ui} />{p.homegrown && <span className="ml-1.5 text-[11px] text-emerald-300">Academy</span>}</span>
                  <span className="text-[12px] text-slate-400">Cult status {Math.round(sc)}</span>
                </li>
              ))}
            </ul>
          )}
          <p className="mt-2 text-[11.5px] text-slate-500">Selling a favourite upsets supporters, and selling him to a rival infuriates them. A big fee softens the blow. Statement signings excite them.</p>
          {fans.reactions.length > 0 && (
            <div className="mt-3">
              <div className="text-[11px] font-semibold uppercase tracking-[0.12em] text-slate-500">Recent reactions</div>
              <ul className="mt-1 space-y-1">
                {fans.reactions.slice(0, 4).map((r, i) => <li key={i} className="text-[12px]"><span className={r.delta > 0 ? 'text-emerald-300' : 'text-rose-300'}>{r.delta > 0 ? '▲' : '▼'}</span> <span className="text-slate-300">{r.title.replace('Fans react: ', '')}</span> <span className="text-slate-500">{gameDate(r.season, r.day)}</span></li>)}
              </ul>
            </div>
          )}
        </Panel>
      </div>

      <Panel title="The media" icon={Newspaper} right={<span className="text-xs text-slate-400">Relationship: <span className="font-semibold text-slate-200">{mediaLabel(media.rel)}</span> ({media.rel > 0 ? '+' : ''}{media.rel})</span>}>
        <ul className="divide-y divide-white/[0.05]" data-testid="headlines">
          {media.headlines.length === 0 && <li className="py-2 text-[13px] text-slate-400">The papers haven't written about you yet.</li>}
          {media.headlines.map((h, i) => (
            <li key={i} className="flex items-baseline gap-2 py-1.5 text-[13.5px]">
              <Megaphone className={`h-3.5 w-3.5 shrink-0 ${h.tone === 'good' ? 'text-emerald-300' : h.tone === 'bad' ? 'text-rose-300' : 'text-slate-500'}`} />
              <span className="min-w-0 flex-1 font-medium text-slate-100">{h.text}</span>
              <span className="shrink-0 text-[11.5px] text-slate-500">{gameDate(h.season, h.day)}</span>
            </li>
          ))}
        </ul>
        <p className="mt-2 text-[11.5px] text-slate-500">Gracious, honest and witty answers win the press over; evasive answers and skipped press conferences turn them. A friendly press puts a kind spin on bad weeks; a hostile one twists the knife.</p>
      </Panel>
    </div>
  );
}
