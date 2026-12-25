// FM-Lite · ui/panels/Talks.jsx (2.26: talking to players, team meetings, promises)
import { useEffect, useRef } from 'react';
import { HandHeart, Megaphone, MessageCircle, MessagesSquare, Scale } from 'lucide-react';
import { getSquad } from '../../game/selectors.js';
import { TALK, meetingOptions, needsAWord, promiseProgress, talkOptions, trustLabel, trustOf } from '../../game/systems/talks.js';
import { personalityLabel } from '../../game/engine/tactics.js';
import { gameDate } from '../../game/utils.js';
import { PlayerName } from './Features.jsx';
import { Btn, Modal, MoraleBadge, Panel, PosBadge } from '../primitives.jsx';

const trustTone = (t) => (t >= 62 ? 'text-emerald-300' : t >= 40 ? 'text-slate-200' : t >= 22 ? 'text-amber-300' : 'text-rose-300');

/** Shows each new answer (talk or meeting) once as a toast. */
export function useTalkToasts(state, ui) {
  const last = state.talks && state.talks.last;
  const seen = useRef(last ? last.n : 0);
  useEffect(() => {
    if (last && last.n !== seen.current) { seen.current = last.n; ui.notify(last.text, last.ok ? 'success' : undefined); }
  }, [last, ui]);
}

export function TalkModal({ state, playerId, dispatch, ui, onClose }) {
  const p = state.players[playerId];
  useTalkToasts(state, ui);
  if (!p) return null;
  const opts = talkOptions(state, p);
  const t = trustOf(p);
  const pr = promiseProgress(state, p);
  const own = p.clubId === state.userClubId;
  return (
    <Modal title={`Talk to ${p.name}`} onClose={onClose}>
      {!own ? <p className="text-sm text-slate-400">You can only talk to your own players.</p> : (
        <div className="space-y-3" data-testid="talk-modal">
          <div className="grid grid-cols-2 gap-2 text-[13px] sm:grid-cols-4">
            <div className="rounded-lg bg-white/[0.03] p-2 ring-1 ring-inset ring-white/[0.06]"><div className="text-[10.5px] uppercase tracking-wider text-slate-500">Morale</div><MoraleBadge value={p.morale} /></div>
            <div className="rounded-lg bg-white/[0.03] p-2 ring-1 ring-inset ring-white/[0.06]"><div className="text-[10.5px] uppercase tracking-wider text-slate-500">Trust in you</div><div className={`font-semibold ${trustTone(t)}`}>{t} · {trustLabel(t)}</div></div>
            <div className="rounded-lg bg-white/[0.03] p-2 ring-1 ring-inset ring-white/[0.06]"><div className="text-[10.5px] uppercase tracking-wider text-slate-500">Form</div><div className="font-semibold text-slate-100">{p.ratingCount >= 3 ? p.avgRating.toFixed(2) : 'Few games'}</div></div>
            <div className="rounded-lg bg-white/[0.03] p-2 ring-1 ring-inset ring-white/[0.06]"><div className="text-[10.5px] uppercase tracking-wider text-slate-500">Personality</div><div className="font-semibold text-slate-100">{personalityLabel(p)}</div></div>
          </div>
          {pr && <div className="rounded-lg bg-sky-500/10 px-3 py-2 text-[13px] text-sky-100 ring-1 ring-inset ring-sky-400/25">Promise: {pr.text}</div>}
          <ul className="space-y-1.5">
            {opts.map((o) => (
              <li key={o.id}>
                <button type="button" disabled={!o.ok} onClick={() => dispatch({ type: 'TALK_TO_PLAYER', payload: { playerId: p.id, kind: o.id } })}
                  className={`w-full rounded-xl px-3 py-2 text-left ring-1 ring-inset transition ${o.ok ? 'bg-white/[0.03] ring-white/[0.08] hover:bg-white/[0.07]' : 'cursor-not-allowed bg-white/[0.015] opacity-50 ring-white/[0.04]'}`}>
                  <span className="block text-[13.5px] font-medium text-slate-100">{o.label}</span>
                  <span className="block text-[12px] text-slate-400">{o.why || o.hint}</span>
                </button>
              </li>
            ))}
          </ul>
          {(p.talkLog || []).length > 0 && (
            <div>
              <div className="text-[11px] font-semibold uppercase tracking-[0.12em] text-slate-500">Recent conversations</div>
              <ul className="mt-1 space-y-0.5 text-[12px] text-slate-400">
                {p.talkLog.map((x, i) => <li key={i}><span className="text-slate-500">{gameDate(x.season, x.day)}:</span> {x.text}</li>)}
              </ul>
            </div>
          )}
          <p className="text-[11px] text-slate-500">One talk per player every {TALK.COOLDOWN} days. Keep promises: a broken one costs a lot of trust, and ambitious players ask to leave.</p>
        </div>
      )}
    </Modal>
  );
}

export function TeamMeetingPanel({ state, dispatch, ui }) {
  useTalkToasts(state, ui);
  const m = meetingOptions(state);
  const last = state.talks && state.talks.lastMeeting;
  return (
    <Panel title="Team meeting" icon={Megaphone} right={m.form ? <span className="font-mono text-xs tracking-widest text-slate-400">{m.form}</span> : null}>
      <div className="grid gap-2 sm:grid-cols-2" data-testid="meeting">
        {m.options.map((o) => (
          <button key={o.id} type="button" disabled={!o.ok} onClick={() => dispatch({ type: 'TEAM_MEETING', payload: { kind: o.id } })}
            className={`rounded-xl px-3 py-2 text-left ring-1 ring-inset transition ${o.ok ? 'bg-white/[0.03] ring-white/[0.08] hover:bg-white/[0.07]' : 'cursor-not-allowed opacity-50 ring-white/[0.04]'}`}>
            <span className="block text-[13.5px] font-medium text-slate-100">{o.label}</span>
            <span className="block text-[12px] text-slate-400">{o.why || o.hint}</span>
          </button>
        ))}
      </div>
      <p className="mt-2 text-[11.5px] text-slate-500">{last && last.season === state.calendar.season ? `Last meeting (${gameDate(last.season, last.day)}): ${last.text}` : 'No meetings yet this season.'} One every {TALK.MEETING_COOLDOWN} days. Players react to recent results and their personality.</p>
    </Panel>
  );
}

export function NeedsAWordPanel({ state, ui }) {
  const list = needsAWord(state).slice(0, 10);
  return (
    <Panel title="Players to talk to" icon={MessagesSquare}>
      {!list.length ? <p className="text-[13px] text-slate-400">Nobody needs a word right now.</p> : (
        <ul className="divide-y divide-white/[0.05]" data-testid="needs-word">
          {list.map((p) => {
            const pr = promiseProgress(state, p);
            const why = pr ? `Promise: ${pr.text}` : (p.contract || {}).status === 'demanding' ? 'Wants a new contract' : p.morale < 30 ? 'Very unhappy' : 'Unhappy';
            return (
              <li key={p.id} className="flex flex-wrap items-center gap-2 py-1.5 text-[13px]">
                <PosBadge pos={p.position} dpos={p.dpos} alt={p.dalt} />
                <span className="min-w-0 flex-1 truncate"><PlayerName p={p} ui={ui} /> <span className="text-[12px] text-slate-500">{why}</span></span>
                <span className={`text-[12px] ${trustTone(trustOf(p))}`} title="Trust in you">{trustLabel(trustOf(p))}</span>
                <MoraleBadge value={p.morale} />
                <Btn size="sm" onClick={() => ui.openTalk(p.id)}><MessageCircle className="h-3.5 w-3.5" /> Talk</Btn>
              </li>
            );
          })}
        </ul>
      )}
      <p className="mt-2 text-[11.5px] text-slate-500">Unhappy players, contract demands and running promises. Trust grows when you keep your word and praise fairly.</p>
    </Panel>
  );
}

export function TrustOverview({ state, ui }) {
  const squad = getSquad(state, state.userClubId);
  const avg = squad.length ? Math.round(squad.reduce((t, p) => t + trustOf(p), 0) / squad.length) : 50;
  const low = squad.filter((p) => trustOf(p) < 30);
  return (
    <span className="inline-flex items-center gap-1.5 text-[12px] text-slate-400" title="Average trust in you across the squad">
      <Scale className="h-3.5 w-3.5" /> Squad trust <span className={`font-semibold ${trustTone(avg)}`}>{avg}</span>{low.length ? <span className="text-rose-300"> · {low.length} lost faith</span> : null}
    </span>
  );
}

export { HandHeart };
