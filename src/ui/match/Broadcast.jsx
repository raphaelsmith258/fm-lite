// FM-Lite · ui/match/Broadcast.jsx — TV-style presentation over the match view (2.48). See ARCHITECTURE.md.
// Pre-match intro (title card, both line-ups, tale of the tape), a scorebug, captions for goals, red cards and
// substitutions, and half-time / full-time cards. Display only: nothing here changes the match.
import { ChevronLeft, ChevronRight, CloudRain, Play, Snowflake, Sun, Cloud, Trophy, Users, X } from 'lucide-react';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { FORMATIONS } from '../../game/config.js';
import { SIDES } from '../../game/utils.js';
import { CompLogo, Crest } from '../graphics.jsx';

const INTRO_KEY = 'fmlite.tvIntro';
export const introEnabled = () => { try { return localStorage.getItem(INTRO_KEY) !== 'off'; } catch { return true; } };
export const setIntroEnabled = (on) => { try { localStorage.setItem(INTRO_KEY, on ? 'on' : 'off'); } catch { /* storage off */ } };

const STYLE = `
@keyframes fmbIn { from { opacity: 0; transform: translateY(10px) } to { opacity: 1; transform: none } }
@keyframes fmbWipe { from { clip-path: inset(0 100% 0 0) } to { clip-path: inset(0 0 0 0) } }
@keyframes fmbBar { from { transform: scaleX(0) } to { transform: scaleX(1) } }
.fmb-in { animation: fmbIn .45s cubic-bezier(.2,.8,.2,1) both }
.fmb-wipe { animation: fmbWipe .5s cubic-bezier(.2,.8,.2,1) both }
.fmb-bar { transform-origin: left; animation: fmbBar 4.5s linear both }
`;

const formColour = { W: 'bg-emerald-500 text-emerald-950', D: 'bg-slate-400 text-slate-950', L: 'bg-rose-500 text-rose-950' };
const FormRow = ({ form }) => (
  <span className="inline-flex gap-1">
    {form.length ? form.map((r, i) => <span key={i} className={`flex h-5 w-5 items-center justify-center rounded text-[10px] font-black ${formColour[r]}`}>{r}</span>) : <span className="text-xs text-slate-500">No games yet</span>}
  </span>
);

const BigCrest = ({ side, size = 'h-16 w-16 sm:h-20 sm:w-20' }) => (
  <Crest club={side.club} className={size}>
    <span className={`flex ${size} items-center justify-center rounded-2xl text-lg font-black shadow-lg ring-2 ring-white/20 sm:text-xl`} style={{ backgroundColor: side.primary, color: side.secondary }}>{side.short}</span>
  </Crest>
);

const WeatherIcon = ({ w }) => {
  const I = !w ? null : w.startsWith('Rain') ? CloudRain : w.startsWith('Snow') ? Snowflake : w.startsWith('Over') || w.startsWith('Mist') ? Cloud : Sun;
  return I ? <I className="h-3.5 w-3.5" /> : null;
};

/* ---------- pre-match intro ---------- */

function TitleSlide({ info }) {
  return (
    <div className="flex h-full flex-col items-center justify-center gap-3 px-4 text-center sm:gap-5">
      <div className="fmb-in flex items-center gap-2">
        <CompLogo names={info.compNames} className="h-8 w-8 sm:h-10 sm:w-10"><Trophy className="h-6 w-6 text-amber-300" /></CompLogo>
        <div className="text-left">
          <div className="text-[11px] font-bold uppercase tracking-[0.2em] text-amber-300 sm:text-xs">{info.compName}</div>
          <div className="text-xs text-slate-300 sm:text-sm">{info.round}{info.leg ? ` · ${info.leg}` : ''}</div>
        </div>
      </div>
      <div className="flex w-full max-w-2xl items-center justify-center gap-3 sm:gap-8">
        {['home', 'away'].map((sd, i) => (
          <React.Fragment key={sd}>
            {i === 1 && <span className="fmb-in text-xl font-black text-slate-400 sm:text-3xl" style={{ animationDelay: '.25s' }}>VS</span>}
            <div className="fmb-in flex min-w-0 flex-1 flex-col items-center gap-2" style={{ animationDelay: `${0.1 + i * 0.3}s` }}>
              <BigCrest side={info[sd]} />
              <div className="max-w-full truncate text-base font-extrabold text-white sm:text-2xl">{info[sd].name}</div>
            </div>
          </React.Fragment>
        ))}
      </div>
      {info.stakes && (
        <div className={`fmb-wipe rounded-md px-3 py-1 text-xs font-black uppercase tracking-[0.18em] sm:text-sm ${info.stakes.tone === 'gold' ? 'bg-amber-400 text-amber-950' : 'bg-rose-600 text-white'}`} style={{ animationDelay: '.5s' }}>{info.stakes.headline}</div>
      )}
      <div className="fmb-in flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-xs text-slate-300 sm:text-sm" style={{ animationDelay: '.6s' }}>
        <span className="font-semibold text-white">{info.ground}</span>
        <span>{info.date} · {info.kickoff}</span>
        {info.attendance && <span className="inline-flex items-center gap-1"><Users className="h-3.5 w-3.5" />{info.attendance.toLocaleString()}{info.capacity ? ` / ${info.capacity.toLocaleString()}` : ''}</span>}
        {info.weather && <span className="inline-flex items-center gap-1"><WeatherIcon w={info.weather} />{info.weather}</span>}
      </div>
    </div>
  );
}

function LineupSlide({ match, info, sd }) {
  const lu = match.lineups[sd];
  const side = info[sd];
  const slots = FORMATIONS[lu.formation] || [];
  const pi = match.playerInfo;
  return (
    <div className="flex h-full flex-col gap-2 p-3 sm:p-5">
      <div className="fmb-wipe flex items-center gap-3 rounded-lg px-3 py-1.5" style={{ background: `linear-gradient(90deg, ${side.primary}, ${side.primary}cc 45%, transparent)` }}>
        <Crest club={side.club} className="h-8 w-8"><span className="flex h-8 w-8 items-center justify-center rounded-lg bg-black/25 text-[11px] font-black" style={{ color: side.secondary }}>{side.short}</span></Crest>
        <div className="min-w-0 flex-1">
          <div className="truncate text-sm font-extrabold sm:text-base" style={{ color: side.secondary }}>{side.name}</div>
          <div className="text-[10px] font-bold uppercase tracking-[0.18em] text-white/80">Starting XI · {lu.formation}</div>
        </div>
      </div>
      <div className="flex min-h-0 flex-1 gap-3">
        <div className="relative min-h-0 flex-1 overflow-hidden rounded-lg bg-gradient-to-b from-emerald-800/70 to-emerald-950/80 ring-1 ring-white/10">
          <div className="absolute inset-x-[8%] top-1/2 h-px bg-white/15" />
          <div className="absolute left-1/2 top-1/2 h-[22%] w-[22%] -translate-x-1/2 -translate-y-1/2 rounded-full border border-white/15" style={{ aspectRatio: '1' }} />
          <div className="absolute bottom-0 left-1/2 h-[14%] w-[44%] -translate-x-1/2 border border-b-0 border-white/15" />
          {lu.slots.map((pid, i) => {
            if (!pid || !slots[i]) return null;
            const s = slots[i];
            const top = 92 - ((s.x - 0.05) / 0.72) * 80;
            return (
              <div key={pid} className="fmb-in absolute flex -translate-x-1/2 -translate-y-1/2 flex-col items-center" style={{ left: `${8 + s.y * 84}%`, top: `${top}%`, animationDelay: `${0.15 + i * 0.05}s` }}>
                <span className="flex h-6 w-6 items-center justify-center rounded-full text-[10px] font-black shadow ring-2 ring-white/70 sm:h-7 sm:w-7 sm:text-[11px]" style={{ backgroundColor: side.primary, color: side.secondary }}>{pi[pid] ? pi[pid].number : ''}</span>
                <span className="mt-0.5 max-w-[86px] truncate rounded bg-slate-950/80 px-1 text-[10px] font-semibold text-white sm:text-[11px]">{pi[pid] ? pi[pid].short : ''}{lu.captain === pid ? ' (C)' : ''}</span>
              </div>
            );
          })}
        </div>
        <div className="hidden w-40 shrink-0 flex-col sm:flex">
          <div className="mb-1 text-[10px] font-bold uppercase tracking-[0.18em] text-slate-400">Substitutes</div>
          <ul className="min-h-0 space-y-0.5 overflow-hidden text-xs">
            {lu.bench.slice(0, 9).map((pid, i) => (
              <li key={pid} className="fmb-in flex items-center gap-1.5 text-slate-200" style={{ animationDelay: `${0.5 + i * 0.04}s` }}>
                <span className="w-5 text-right font-bold tabular-nums text-slate-400">{pi[pid] ? pi[pid].number : ''}</span>
                <span className="truncate">{pi[pid] ? pi[pid].short : ''}</span>
                <span className="ml-auto text-[10px] text-slate-500">{pi[pid] ? (pi[pid].dpos || pi[pid].position) : ''}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
}

function TapeSlide({ info }) {
  const rows = [
    ['League position', (s) => (s.table ? <span><span className="text-lg font-black text-white">{s.table.label}</span> <span className="text-xs text-slate-400">{s.table.pts} pts from {s.table.p}</span></span> : <span className="text-slate-500">—</span>)],
    ['Form (last 5)', (s) => <FormRow form={s.form} />],
    ['Top scorer', (s) => (s.scorer ? <span className="text-sm text-white">{s.scorer.name} <span className="font-bold text-amber-300">{s.scorer.goals}</span></span> : <span className="text-xs text-slate-500">No goals yet</span>)],
  ];
  return (
    <div className="flex h-full flex-col justify-center gap-3 p-4 sm:p-6">
      <div className="fmb-in text-center text-[11px] font-bold uppercase tracking-[0.22em] text-amber-300">Tale of the tape</div>
      <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-x-3 gap-y-3 sm:gap-x-6">
        <div className="fmb-in flex justify-end"><BigCrest side={info.home} size="h-12 w-12" /></div>
        <div />
        <div className="fmb-in flex"><BigCrest side={info.away} size="h-12 w-12" /></div>
        {rows.map(([label, cell], i) => (
          <React.Fragment key={label}>
            <div className="fmb-in flex justify-end text-right" style={{ animationDelay: `${0.15 + i * 0.12}s` }}>{cell(info.home)}</div>
            <div className="fmb-in text-center text-[10px] font-semibold uppercase tracking-wider text-slate-400" style={{ animationDelay: `${0.1 + i * 0.12}s` }}>{label}</div>
            <div className="fmb-in flex" style={{ animationDelay: `${0.15 + i * 0.12}s` }}>{cell(info.away)}</div>
          </React.Fragment>
        ))}
      </div>
      {info.lastMeeting && (
        <div className="fmb-in text-center text-xs text-slate-300" style={{ animationDelay: '.6s' }}>
          Last meeting: <span className="font-semibold text-white">{info.lastMeeting.homeShort} {info.lastMeeting.home}–{info.lastMeeting.away} {info.lastMeeting.awayShort}</span>
        </div>
      )}
    </div>
  );
}

/** Full-pitch pre-match intro. Moves on by itself every few seconds; Kick off starts the match. */
export function BroadcastIntro({ match, info, onKickOff, onSkip }) {
  const slides = ['title', 'home', 'away', 'tape'];
  const [i, setI] = useState(0);
  const [auto, setAuto] = useState(true);
  useEffect(() => {
    if (!auto || i >= slides.length - 1) return undefined;
    const t = setTimeout(() => setI((n) => Math.min(slides.length - 1, n + 1)), 4500);
    return () => clearTimeout(t);
  }, [i, auto, slides.length]);
  const go = (n) => { setAuto(false); setI(Math.max(0, Math.min(slides.length - 1, n))); };
  const s = slides[i];
  return (
    <div className="absolute inset-0 z-20 flex flex-col overflow-hidden rounded-lg bg-slate-950/85 backdrop-blur-sm" data-testid="tv-intro">
      <style>{STYLE}</style>
      <div className="absolute inset-x-0 top-0 h-1 bg-white/10">{auto && i < slides.length - 1 && <div key={i} className="fmb-bar h-full bg-amber-400" />}</div>
      <div key={s} className="min-h-0 flex-1">
        {s === 'title' && <TitleSlide info={info} />}
        {(s === 'home' || s === 'away') && <LineupSlide match={match} info={info} sd={s} />}
        {s === 'tape' && <TapeSlide info={info} />}
      </div>
      <div className="flex items-center gap-2 border-t border-white/10 bg-slate-950/70 px-3 py-2">
        <button type="button" onClick={() => go(i - 1)} disabled={i === 0} className="rounded-md p-1 text-slate-300 hover:bg-white/10 disabled:opacity-30" aria-label="Previous"><ChevronLeft className="h-4 w-4" /></button>
        <div className="flex gap-1.5">{slides.map((x, n) => <button key={x} type="button" onClick={() => go(n)} aria-label={`Slide ${n + 1}`} className={`h-1.5 rounded-full transition-all ${n === i ? 'w-5 bg-amber-400' : 'w-1.5 bg-white/30 hover:bg-white/50'}`} />)}</div>
        <button type="button" onClick={() => go(i + 1)} disabled={i === slides.length - 1} className="rounded-md p-1 text-slate-300 hover:bg-white/10 disabled:opacity-30" aria-label="Next"><ChevronRight className="h-4 w-4" /></button>
        <button type="button" onClick={onSkip} className="ml-auto flex items-center gap-1 rounded-md px-2 py-1 text-xs text-slate-400 hover:bg-white/10 hover:text-slate-200"><X className="h-3.5 w-3.5" /> Skip</button>
        <button type="button" onClick={onKickOff} className="flex items-center gap-1.5 rounded-md bg-emerald-500 px-3 py-1.5 text-xs font-bold text-emerald-950 hover:bg-emerald-400"><Play className="h-3.5 w-3.5" /> Kick off</button>
      </div>
    </div>
  );
}

/* ---------- scorebug ---------- */

/** Small TV score graphic in the top-left corner of the pitch. */
export function Scorebug({ info, view, clock, live }) {
  return (
    <div className="pointer-events-none absolute left-2 top-2 z-10 flex items-stretch overflow-hidden rounded-md text-[11px] font-bold shadow-lg ring-1 ring-black/40 sm:text-xs" data-testid="scorebug">
      <span className="flex items-center bg-slate-950/90 px-1.5"><CompLogo names={info.compNames} className="h-4 w-4"><Trophy className="h-3.5 w-3.5 text-amber-300" /></CompLogo></span>
      {SIDES.map((sd, i) => (
        <React.Fragment key={sd}>
          {i === 1 && <span className="flex items-center bg-white px-1.5 tabular-nums text-slate-950">{view.score.home}<span className="px-0.5 text-slate-400">-</span>{view.score.away}</span>}
          <span className="flex items-center gap-1 bg-slate-900/90 px-1.5 text-white">
            {i === 0 && <span className="h-3 w-1 rounded-sm" style={{ backgroundColor: info[sd].primary }} />}
            {info[sd].short}
            {i === 1 && <span className="h-3 w-1 rounded-sm" style={{ backgroundColor: info[sd].primary }} />}
          </span>
        </React.Fragment>
      ))}
      <span className={`flex items-center px-1.5 tabular-nums ${live ? 'bg-emerald-500 text-emerald-950' : 'bg-slate-700 text-slate-100'}`}>{clock}</span>
      {view.pens && <span className="flex items-center bg-amber-400 px-1.5 text-amber-950">Pens {view.pens.home}-{view.pens.away}</span>}
    </div>
  );
}

/* ---------- captions (lower thirds) ---------- */

const CAPTION_TYPES = { goal: 6500, red: 5000, sub: 4500 };

/** Goal, red card and substitution captions at the bottom-left of the pitch, one at a time as they are shown. */
export function LowerThirds({ match, view, info, hidden = false }) {
  const seen = useRef(view.events.length);
  const [queue, setQueue] = useState([]);
  const [cur, setCur] = useState(null);
  useEffect(() => {
    const fresh = view.events.slice(seen.current).filter((e) => CAPTION_TYPES[e.type] && e.side);
    seen.current = view.events.length;
    if (hidden) return; // e.g. after "Sim to end": no catching up
    if (fresh.length) setQueue((q) => [...q, ...fresh.map((e) => ({ e, score: scoreAt(view.events, e.id) }))]);
  }, [view.events, hidden]);
  useEffect(() => {
    if (cur || !queue.length) return;
    setCur(queue[0]);
    setQueue((q) => q.slice(1));
  }, [queue, cur]);
  useEffect(() => {
    if (!cur) return undefined;
    const t = setTimeout(() => setCur(null), CAPTION_TYPES[cur.e.type]);
    return () => clearTimeout(t);
  }, [cur]);
  useEffect(() => { if (hidden) { setQueue([]); setCur(null); } }, [hidden]);
  if (!cur || hidden) return null;
  const { e, score } = cur;
  const side = info[e.side];
  const pi = match.playerInfo;
  const nm = (pid) => (pi[pid] ? pi[pid].name : '');
  let tag; let main; let sub;
  if (e.type === 'goal') {
    tag = 'GOAL';
    main = nm(e.playerId);
    sub = [e.shot && e.shot.k === 'pen' ? 'Penalty' : null, e.assistId ? `Assist: ${pi[e.assistId] ? pi[e.assistId].short : ''}` : null, `${info.home.short} ${score.home}-${score.away} ${info.away.short}`].filter(Boolean).join(' · ');
  } else if (e.type === 'red') {
    tag = 'RED CARD';
    main = nm(e.playerId);
    sub = `${side.name} down to ten`;
  } else {
    tag = 'SUBSTITUTION';
    main = <span><span className="text-emerald-300">▲</span> {nm(e.inPid)}</span>;
    sub = <span><span className="text-rose-300">▼</span> {nm(e.outPid)}</span>;
  }
  return (
    <div key={e.id} className="pointer-events-none absolute bottom-2 left-2 z-10 flex max-w-[72%] items-stretch overflow-hidden rounded-md shadow-xl ring-1 ring-black/40 sm:bottom-3 sm:left-3" data-testid="lower-third">
      <style>{STYLE}</style>
      <div className="fmb-wipe flex items-center gap-2 px-2 py-1.5 sm:px-3" style={{ backgroundColor: side.primary }}>
        <Crest club={side.club} className="h-7 w-7 sm:h-9 sm:w-9"><span className="flex h-7 w-7 items-center justify-center rounded text-[10px] font-black sm:h-9 sm:w-9" style={{ color: side.secondary }}>{side.short}</span></Crest>
      </div>
      <div className="fmb-wipe min-w-0 bg-slate-950/92 px-2.5 py-1 sm:px-3 sm:py-1.5" style={{ animationDelay: '.12s' }}>
        <div className="flex items-center gap-2 text-[10px] font-black uppercase tracking-[0.2em] sm:text-[11px]">
          <span className={e.type === 'goal' ? 'text-amber-300' : e.type === 'red' ? 'text-rose-400' : 'text-sky-300'}>{tag}</span>
          <span className="text-slate-400">{e.minute}'</span>
        </div>
        <div className="truncate text-sm font-extrabold text-white sm:text-lg">{main}</div>
        <div className="truncate text-[11px] text-slate-300 sm:text-xs">{sub}</div>
      </div>
    </div>
  );
}

function scoreAt(events, id) {
  const sc = { home: 0, away: 0 };
  events.forEach((x) => { if (x.id <= id && x.type === 'goal' && x.side) sc[x.side] += 1; });
  return sc;
}

/* ---------- half-time / full-time card ---------- */

/** Half-time or full-time graphic over the pitch: score, scorers and the main numbers. */
export function PeriodCard({ match, view, info, kind, onHide }) {
  const scorers = useMemo(() => {
    const out = { home: [], away: [] };
    view.events.forEach((e) => {
      if (e.type !== 'goal' || !e.side) return;
      const pi = match.playerInfo[e.playerId];
      out[e.side].push(`${pi ? pi.short : ''} ${e.minute}'${e.shot && e.shot.k === 'pen' ? ' (pen)' : ''}`);
    });
    return out;
  }, [view.events, match.playerInfo]);
  const tp = Math.max(1, match.possMinutes.home + match.possMinutes.away);
  const ph = Math.round((match.possMinutes.home / tp) * 100);
  const stats = [
    ['Possession', ph, 100 - ph, (v) => `${v}%`],
    ['Shots', view.shots.home, view.shots.away],
    ['On target', view.onTarget.home, view.onTarget.away],
    ['xG', view.xg.home, view.xg.away, (v) => v.toFixed(2)],
    ['Corners', view.corners.home, view.corners.away],
  ];
  return (
    <div className="absolute inset-0 z-20 flex items-center justify-center bg-slate-950/55 p-2 backdrop-blur-[2px]" data-testid="period-card">
      <style>{STYLE}</style>
      <div className="fmb-in w-full max-w-lg overflow-hidden rounded-xl bg-slate-950/95 shadow-2xl ring-1 ring-white/10">
        <div className="flex items-center gap-2 bg-gradient-to-r from-amber-500/25 to-transparent px-3 py-1.5">
          <CompLogo names={info.compNames} className="h-5 w-5"><Trophy className="h-4 w-4 text-amber-300" /></CompLogo>
          <span className="text-[11px] font-black uppercase tracking-[0.22em] text-amber-300">{kind === 'ht' ? 'Half-time' : 'Full-time'}</span>
          <span className="truncate text-[11px] text-slate-400">{info.compName} · {info.round}</span>
          <button type="button" onClick={onHide} className="ml-auto rounded p-0.5 text-slate-400 hover:bg-white/10 hover:text-white" aria-label="Hide"><X className="h-4 w-4" /></button>
        </div>
        <div className="grid grid-cols-[1fr_auto_1fr] items-start gap-3 px-3 pt-3">
          {['home', 'away'].map((sd, i) => (
            <React.Fragment key={sd}>
              {i === 1 && (
                <div className="text-center">
                  <div className="text-3xl font-black tabular-nums text-white sm:text-4xl">{view.score.home}<span className="px-1 text-slate-600">–</span>{view.score.away}</div>
                  {view.pens && <div className="text-xs font-semibold text-amber-300">Pens {view.pens.home}–{view.pens.away}</div>}
                </div>
              )}
              <div className={`flex min-w-0 flex-col gap-1 ${i === 0 ? 'items-end text-right' : 'items-start'}`}>
                <BigCrest side={info[sd]} size="h-10 w-10" />
                <div className="max-w-full truncate text-sm font-bold text-white">{info[sd].name}</div>
                {scorers[sd].map((t, k) => <div key={k} className="max-w-full truncate text-[11px] text-slate-300">⚽ {t}</div>)}
              </div>
            </React.Fragment>
          ))}
        </div>
        <div className="space-y-1.5 px-3 py-3">
          {stats.map(([label, h, a, fmt = (v) => v]) => {
            const tot = h + a || 1;
            return (
              <div key={label}>
                <div className="flex justify-between text-[11px]"><span className="font-bold tabular-nums text-white">{fmt(h)}</span><span className="text-slate-400">{label}</span><span className="font-bold tabular-nums text-white">{fmt(a)}</span></div>
                <div className="mt-0.5 flex h-1.5 gap-0.5 overflow-hidden rounded-full bg-white/5">
                  <div className="rounded-l-full" style={{ width: `${(h / tot) * 100}%`, backgroundColor: info.home.primary }} />
                  <div className="ml-auto rounded-r-full" style={{ width: `${(a / tot) * 100}%`, backgroundColor: info.away.primary }} />
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
