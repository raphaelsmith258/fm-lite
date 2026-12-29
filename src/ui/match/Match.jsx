// FM-Lite · ui/match/Match.jsx (split from FootballManager.jsx; see ARCHITECTURE.md)
import { QUALITIES, loadGfx, saveGfx } from './graphics3d.js';
import { KitArt } from '../kits/KitArt.jsx';
import { Crest } from '../graphics.jsx';
import { showAttr } from '../attrDisplay.js';
import { AssistantAdvice } from '../panels/Assistant.jsx';
import { OppositionInstructions } from '../panels/TacticsExtras.jsx';
import { Volume2, VolumeX, AlertTriangle, Award, Check, CheckCircle2, Info, Wand2, Eye, FastForward, Gauge, Megaphone, Mic, Pause, Play, Repeat, Shield, SkipForward, Target, Telescope } from 'lucide-react';
import React, { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CONFIG, DIVISION_NAMES, FORMATIONS, MENTALITY, PRESSING, SHOUT, TEAM_TALKS, TOUCHLINE_SHOUTS, giveShout, giveTeamTalk, previewShout, shoutWait, sharpOf, suggestedTalk, talkSituation } from '../../game/config.js';
import { matchKits, AI, activeSlots, beginPeriod, makeSubstitution, setMatchTactics, simulateToEnd, stepMatchMinute } from '../../game/engine/match.js';
import { INSTRUCTIONS, XG_KIND_LABEL, instrOf, likelyXI, matchShots, piOf, predictAiPlan, spOf } from '../../game/engine/tactics.js';
import { revealedView } from '../../game/matchDirector.js';
import { clubDivision, computeTable, fixtureLabel, getUserClub, cupName } from '../../game/selectors.js';
import { isDerby } from '../../game/systems/fun.js';
import { SIDES, ordinal, surname } from '../../game/utils.js';
import { PitchCanvas } from './PitchCanvas.jsx';
import { COMMENTATORS, commentaryFor } from './commentary.js';
import { matchStakes } from '../moments/moments.js';
import { MatchAudio, loadSoundSettings, saveSoundSettings } from './sound.js';
import { BroadcastIntro, LowerThirds, PeriodCard, Scorebug, introEnabled, setIntroEnabled } from './Broadcast.jsx';
import { autoPickHelps, prematchChecks } from './prematchChecks.js';

// 2.7: the 3D view (three.js) only downloads the first time it's picked.
const Pitch3D = lazy(() => import('./Pitch3D.jsx'));
const VIEW_KEY = 'fmlite.matchView';
const savedView = () => { try { return localStorage.getItem(VIEW_KEY) === '3D' ? '3D' : '2D'; } catch { return '2D'; } };
import { DerbyTag, ManagerLine, MatchRating, PlayerName } from '../panels/Features.jsx';
import { Btn, ClubDot, FitnessBar, Modal, PlayerStars, Segmented, starReference, useMediaQuery } from '../primitives.jsx';
import { ClubBadge } from '../screens/Home.jsx';
import { TacticalTweaksPanel } from '../shell/App.jsx';



/* ---------- pre-match & live match ---------- */

/* ---------- opposition report ---------- */

/**
 * Tips for one fixture: their strengths and weaknesses set against yours, each with the setting that answers it.
 * ok = your current tactic already does this; fix = what "Apply" changes.
 */
export function oppositionTips(state, report) {
  const t = getUserClub(state).tactics;
  const ins = instrOf(t);
  const P = report.them.prof; // the user's side
  const Q = report.me.prof; // the opponent
  const plan = report;
  const n = (x) => x.toFixed(0);
  const tips = [];
  const add = (tip) => tips.push(tip);
  if (Q.fwdPace >= P.defPace + 2) add({ id: 'fastFwd', kind: 'danger', what: `Their forwards are quicker than your defenders (pace ${n(Q.fwdPace)} vs ${n(P.defPace)})`, advice: 'Avoid a high line: they will run in behind.', ok: ins.line !== 'High', fix: { instr: { line: 'Normal' } } });
  else if (P.defPace >= Q.fwdPace + 2) add({ id: 'slowFwd', kind: 'chance', what: `Your defenders are quicker than their forwards (pace ${n(P.defPace)} vs ${n(Q.fwdPace)})`, advice: 'Push up with a high line and squeeze the pitch.', ok: ins.line === 'High', fix: { instr: { line: 'High' } } });
  if (P.fwdPace >= Q.defPace + 2) add({ id: 'slowDef', kind: 'chance', what: `Your forwards are quicker than their defence (pace ${n(P.fwdPace)} vs ${n(Q.defPace)})`, advice: 'Go direct and counter quickly to get in behind.', ok: ins.passing === 'Direct' || ins.transition === 'Counter', fix: { instr: { passing: 'Direct', transition: 'Counter' } } });
  if (Q.tech <= 10.5) add({ id: 'poorTech', kind: 'chance', what: `Poor on the ball (technique ${Q.tech.toFixed(1)})`, advice: 'Press high: you will win it back in dangerous areas.', ok: t.pressing === 'High', fix: { pressing: 'High' } });
  else if (Q.tech >= 12.5) add({ id: 'goodTech', kind: 'danger', what: `Comfortable on the ball (technique ${Q.tech.toFixed(1)})`, advice: "Don't press high: they will play through you.", ok: t.pressing !== 'High', fix: { pressing: 'Medium' } });
  if (Q.wideCover <= 2) add({ id: 'wide', kind: 'chance', what: `Few wide defenders in their ${report.me.formation || 'shape'}`, advice: 'Play wide and attack the flanks.', ok: ins.width === 'Wide', fix: { instr: { width: 'Wide' } } });
  if (Q.aerialDef <= 9.5) add({ id: 'air', kind: 'chance', what: `Weak in the air (defenders ${Q.aerialDef.toFixed(1)})`, advice: 'Get crosses in: play wide. A Target Man helps.', ok: ins.width === 'Wide', fix: { instr: { width: 'Wide' } } });
  else if (Q.aerialDef >= 13) add({ id: 'strongAir', kind: 'danger', what: `Strong in the air (defenders ${Q.aerialDef.toFixed(1)})`, advice: 'Keep the ball on the ground: avoid playing wide and crossing.', ok: ins.width !== 'Wide', fix: { instr: { width: 'Normal' } } });
  if (Q.longShots >= 12.5) add({ id: 'shots', kind: 'danger', what: `Long-range shooters (${n(Q.longShots)})`, advice: "Don't sit too deep: close them down outside the box.", ok: ins.line !== 'Deep', fix: { instr: { line: 'Normal' } } });
  if (plan.mentality === 'Defensive') add({ id: 'lowBlock', kind: 'info', what: 'Likely to sit deep and defend', advice: 'Be patient. Width and long shots help break down a low block.', ok: ins.width === 'Wide', fix: { instr: { width: 'Wide' } } });
  if (plan.mentality === 'Attacking' || plan.instr.line === 'High') add({ id: 'open', kind: 'chance', what: plan.instr.line === 'High' ? 'Likely to play a high line' : 'Likely to commit players forward', advice: 'Hit them on the counter.', ok: ins.transition === 'Counter', fix: { instr: { transition: 'Counter' } } });
  if (plan.pressing === 'High') add({ id: 'theyPress', kind: 'info', what: 'They press high', advice: P.tech >= 12 ? 'Your players are good on the ball: short passing will play through it.' : 'Go direct to bypass their press.', ok: P.tech >= 12 ? ins.passing !== 'Direct' : ins.passing === 'Direct', fix: { instr: { passing: P.tech >= 12 ? 'Short' : 'Direct' } } });
  const sp = spOf(t);
  if (P.aerialAtt >= Q.aerialDef + 1.5) add({ id: 'spFar', kind: 'chance', what: `Your forwards beat their defenders in the air (${P.aerialAtt.toFixed(0)} vs ${Q.aerialDef.toFixed(0)})`, advice: 'Aim corners at the far post.', ok: sp.corners === 'Far post', fix: { setPieces: { corners: 'Far post' } } });
  else if (Q.aerialDef >= P.aerialAtt + 2) add({ id: 'spShort', kind: 'info', what: 'They dominate in the air at set pieces', advice: 'Play corners short instead of crossing into them.', ok: sp.corners === 'Short', fix: { setPieces: { corners: 'Short' } } });
  if (Q.aerialAtt >= P.aerialDef + 1.5) add({ id: 'spMark', kind: 'danger', what: 'Big aerial threat from their set pieces', advice: 'Use man-marking so your best markers pick up their target men.', ok: sp.marking === 'Man-marking', fix: { setPieces: { marking: 'Man-marking' } } });
  if (Q.fwdPace >= 14 && sp.forward === 'Aggressive') add({ id: 'spFwd', kind: 'danger', what: 'Quick forwards waiting to break', advice: 'Keep your defenders back at corners.', ok: false, fix: { setPieces: { forward: 'Balanced' } } });
  // Their danger man: worth a tight-marker when one forward stands out.
  const fwds = report.me.rows.filter((r) => r.role === 'FWD' || /AM$|W$/.test(r.label)).sort((a, b) => b.rating - a.rating);
  if (fwds.length && (fwds.length === 1 || fwds[0].rating >= fwds[1].rating + 3)) {
    const danger = fwds[0].p;
    const markers = report.them.rows.filter((r) => r.role === 'DEF' || r.label === 'DM').sort((a, b) => (b.a ? b.a[AI.marking] : 0) - (a.a ? a.a[AI.marking] : 0));
    const marker = markers[0] && markers[0].p;
    const already = report.them.rows.some((r) => piOf(t, r.p.id).mark === danger.id);
    if (marker) add({ id: 'mark', kind: 'danger', what: `${danger.name} is their danger man`, advice: `Tight-mark him with ${surname(marker.name)} (marking ${marker.at ? showAttr(marker, AI.marking) : '?'}).`, ok: already, fix: { pi: { playerId: marker.id, key: 'mark', value: danger.id } } });
  }
  if (P.atDuties > 4) add({ id: 'duties', kind: 'danger', what: `${P.atDuties} of your players are on Attack duty`, advice: 'You will be open to counter-attacks. Two to four is the usual balance.', ok: false, fix: null });
  return tips;
}

export function OppositionReport({ state, fixture, dispatch, ui, compact = false }) {
  const uid = state.userClubId;
  const oppId = fixture.homeId === uid ? fixture.awayId : fixture.homeId;
  const opp = state.clubs[oppId];
  const report = useMemo(() => ({ ...predictAiPlan(state, oppId, fixture.homeId === oppId), me: { ...likelyXI(state, oppId), formation: opp.tactics.formation } }), [state, oppId, fixture.homeId, opp.tactics.formation]);
  const tips = oppositionTips(state, report);
  const key = report.me.rows.slice().sort((a, b) => b.rating - a.rating).slice(0, 3);
  const pos = computeTable(state, clubDivision(state, oppId)).findIndex((r) => r.clubId === oppId) + 1;
  const apply = (fix) => {
    if (!fix) return;
    if (fix.pressing) dispatch({ type: 'SET_TACTICS', payload: { pressing: fix.pressing } });
    if (fix.setPieces) dispatch({ type: 'SET_SET_PIECES', payload: fix.setPieces });
    if (fix.pi) dispatch({ type: 'SET_PLAYER_INSTRUCTION', payload: fix.pi });
    Object.entries(fix.instr || {}).forEach(([k, v]) => dispatch({ type: 'SET_INSTRUCTION', payload: { key: k, value: v } }));
  };
  const todo = tips.filter((x) => !x.ok && x.fix);
  const ref = starReference(state);
  const style = { danger: ['text-rose-300', AlertTriangle], chance: ['text-emerald-300', Target], info: ['text-sky-300', Eye] };
  const shown = compact ? tips.slice(0, 5) : tips;
  return (
    <div className="space-y-3">
      <div className="flex items-center gap-3">
        <ClubBadge club={opp} ui={ui} size="h-10 w-10 text-xs" />
        <div className="min-w-0 flex-1">
          <div className="truncate text-sm font-semibold">{opp.name} <span className="text-xs font-normal text-slate-400">· {ordinal(pos)} in {DIVISION_NAMES[clubDivision(state, oppId)]}</span></div>
          <div className="text-xs text-slate-400">Likely: <span className="text-slate-200">{opp.tactics.formation} · {report.mentality} · {report.pressing} press</span>{report.instr.line !== 'Normal' ? ` · ${report.instr.line.toLowerCase()} line` : ''}{report.instr.transition === 'Counter' ? ' · counter-attacks' : ''}</div>
          <ManagerLine state={state} clubId={oppId} compact />
        </div>
      </div>
      {!compact && key.length > 0 && (
        <div>
          <div className="mb-1 text-[11px] font-semibold uppercase tracking-wider text-slate-400">Players to watch</div>
          <ul className="space-y-1">
            {key.map((r) => (
              <li key={r.p.id} className="flex items-center gap-2 text-sm">
                <span className="w-9 shrink-0 rounded bg-slate-800 px-1 py-0.5 text-center text-[10px] font-bold text-slate-300">{r.label}</span>
                <span className="min-w-0 flex-1 truncate"><PlayerName p={r.p} ui={ui} /></span>
                <PlayerStars state={state} p={r.p} ui={ui} refLevel={ref} size="h-3 w-3" />
              </li>
            ))}
          </ul>
        </div>
      )}
      <div>
        <div className="mb-1 flex items-center justify-between gap-2">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">Matchup notes</span>
          {todo.length > 1 && <Btn size="sm" onClick={() => { todo.forEach((x) => apply(x.fix)); ui.notify(`${todo.length} changes made. New settings need time to learn.`); }}><Check className="h-3.5 w-3.5" /> Apply all</Btn>}
        </div>
        {shown.length ? (
          <ul className="space-y-1.5">
            {shown.map((tip) => {
              const [tone, Icon] = style[tip.kind];
              return (
                <li key={tip.id} className="flex items-start gap-2 rounded-lg border border-slate-800 bg-slate-950/50 px-2.5 py-1.5 text-xs">
                  <Icon className={`mt-0.5 h-3.5 w-3.5 shrink-0 ${tone}`} />
                  <span className="min-w-0 flex-1"><span className={`font-semibold ${tone}`}>{tip.what}.</span> <span className="text-slate-300">{tip.advice}</span></span>
                  {tip.ok ? <span className="flex shrink-0 items-center gap-0.5 rounded bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-bold text-emerald-300"><Check className="h-3 w-3" />Set</span>
                    : tip.fix ? <button type="button" onClick={() => { apply(tip.fix); ui.notify('Tactic updated. New settings need time to learn.'); }} className="shrink-0 rounded border border-slate-600 px-1.5 py-0.5 text-[10px] font-bold text-slate-200 hover:border-emerald-500 hover:text-emerald-300">Apply</button> : null}
                </li>
              );
            })}
          </ul>
        ) : <p className="text-xs text-slate-500">No obvious weaknesses. Play your usual game.</p>}
        {!compact && <p className="mt-1.5 text-[11px] text-slate-500">Changes lower tactical familiarity until the team has learned them, so weigh small edges against that.</p>}
      </div>
      <OppositionInstructions state={state} rows={report.me.rows} dispatch={dispatch} ui={ui} />
    </div>
  );
}

/** 2.52: what's at stake (title clincher, decider, final, relegation battle, derby). */
export function StakesBanner({ stakes, className = 'mb-3' }) {
  const gold = stakes.tone === 'gold';
  return (
    <div className={`${className} flex items-center gap-3 rounded-xl px-3 py-2.5 ring-1 ring-inset ${gold ? 'bg-gradient-to-r from-amber-400/20 to-amber-400/5 ring-amber-400/30' : 'bg-gradient-to-r from-rose-500/20 to-rose-500/5 ring-rose-500/30'}`} data-testid="stakes">
      <Award className={`h-6 w-6 shrink-0 ${gold ? 'text-amber-300' : 'text-rose-300'}`} />
      <div className="min-w-0">
        <div className={`text-sm font-black uppercase tracking-wider ${gold ? 'text-amber-200' : 'text-rose-200'}`}>{stakes.headline}</div>
        <div className="text-[12.5px] text-slate-200">{stakes.text}</div>
      </div>
    </div>
  );
}

export function PreMatchModal({ state, fixture, onClose, onPlayLive, onQuickSim, onEditTactics, onPress, dispatch, ui }) {
  const club = getUserClub(state);
  const home = state.clubs[fixture.homeId];
  const away = state.clubs[fixture.awayId];
  const checks = prematchChecks(state);
  const stakes = matchStakes(state, fixture); // 2.52
  return (
    <Modal title={`${fixtureLabel(fixture, state)} · Matchday`} onClose={onClose} wide>
      {stakes && <StakesBanner stakes={stakes} />}
      <div className="flex items-center justify-between gap-3">
        {[home, away].map((c, k) => (
          <React.Fragment key={c.id}>
            {k === 1 && <span className="flex flex-col items-center gap-1 text-sm font-bold text-slate-500">VS{isDerby(state, home.id, away.id) && <DerbyTag />}</span>}
            <div className="flex flex-1 flex-col items-center gap-2 text-center">
              <Crest club={c} className="h-14 w-14"><span className="flex h-14 w-14 items-center justify-center rounded-xl text-sm font-black" style={{ backgroundColor: c.primary, color: c.secondary }}>{c.short}</span></Crest>
              <span className={`text-sm font-semibold ${c.id === club.id ? 'text-emerald-300' : ''}`}>{c.name}</span>
              {(() => { const mk = matchKits(home, away)[k === 0 ? 'home' : 'away']; return <KitArt kit={{ pattern: mk.pattern || 'plain', shirt: mk.primary, alt: mk.alt || mk.secondary, sleeves: mk.sleeves || mk.primary, trim: mk.secondary, collar: mk.collar || 'crew', shorts: mk.shorts || mk.secondary, socks: mk.socks || mk.primary }} className="h-10 w-10" title={`${c.name} kit`} />; })()}
            </div>
          </React.Fragment>
        ))}
      </div>
      <div className="mt-4 rounded-lg border border-slate-800 bg-slate-950/50 p-3 text-xs text-slate-400">
        {club.tactics.formation} · {club.tactics.mentality} · {club.tactics.pressing} pressing
      </div>
      {dispatch && <div className="mt-3 rounded-xl bg-white/[0.03] p-3 ring-1 ring-inset ring-white/[0.06]"><div className="mb-1 text-[11px] font-semibold uppercase tracking-[0.12em] text-slate-400">Assistant's advice</div><AssistantAdvice state={state} dispatch={dispatch} ui={{ notify: () => {} }} compact /></div>}
      <div className="mt-3 rounded-xl bg-white/[0.03] p-3 ring-1 ring-inset ring-white/[0.06]" data-testid="prematch-checks">
        <div className="mb-2 flex items-center justify-between gap-2">
          <span className="text-[11px] font-semibold uppercase tracking-[0.12em] text-slate-400">Pre-match checks</span>
          {dispatch && autoPickHelps(checks) && (
            <Btn size="sm" onClick={() => { dispatch({ type: 'AUTO_PICK' }); if (ui) ui.notify('Lineup set to the assistant\'s best XI.', 'success'); }}><Wand2 className="h-3.5 w-3.5" /> Fix with Auto pick</Btn>
          )}
        </div>
        {checks.length === 0 ? (
          <p className="flex items-center gap-2 text-sm text-emerald-300"><CheckCircle2 className="h-4 w-4" /> All clear. Your team is ready.</p>
        ) : (
          <ul className="space-y-1.5">
            {checks.map((c) => {
              const Icon = c.level === 'info' ? Info : AlertTriangle;
              const tone = c.level === 'error' ? 'text-rose-300' : c.level === 'warn' ? 'text-amber-300' : 'text-slate-400';
              return <li key={c.id} className={`flex items-start gap-2 text-[13px] ${tone}`}><Icon className="mt-0.5 h-3.5 w-3.5 shrink-0" />{c.text}</li>;
            })}
          </ul>
        )}
      </div>
      {dispatch && ui && (
        <div className="mt-4 rounded-lg border border-slate-800 bg-slate-900/60 p-3">
          <div className="mb-2 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-400"><Telescope className="h-3.5 w-3.5" /> Opposition report</div>
          <OppositionReport state={state} fixture={fixture} dispatch={dispatch} ui={ui} />
        </div>
      )}
      <div className="mt-5 grid grid-cols-2 gap-2 sm:grid-cols-4">
        <Btn onClick={onPress} disabled={state.press.lastPreFixtureId === fixture.id} title="Face the media before kick-off">
          <Mic className="h-4 w-4" /> {state.press.lastPreFixtureId === fixture.id ? 'Press done' : 'Press'}
        </Btn>
        <Btn onClick={onEditTactics}><Shield className="h-4 w-4" /> Tactics</Btn>
        <Btn onClick={onQuickSim}><FastForward className="h-4 w-4" /> Quick Sim</Btn>
        <Btn variant="primary" onClick={onPlayLive}><Play className="h-4 w-4" /> Play Live</Btn>
      </div>
    </Modal>
  );
}

export const EVENT_STYLE = {
  shootout: 'border-l-amber-400 bg-amber-500/10 text-amber-100',
  extratime: 'border-l-amber-400 text-amber-100 font-semibold',
  goal: 'border-l-emerald-400 bg-emerald-500/10 text-emerald-100 font-semibold',
  save: 'border-l-sky-400 text-slate-200',
  miss: 'border-l-slate-500 text-slate-300',
  yellow: 'border-l-yellow-400 text-yellow-100',
  red: 'border-l-rose-500 bg-rose-500/10 text-rose-100 font-semibold',
  injury: 'border-l-rose-400 text-rose-200',
  sub: 'border-l-violet-400 text-violet-200',
  tactic: 'border-l-violet-400 text-violet-200',
  derby: 'border-l-orange-500 font-semibold text-orange-200',
  corner: 'border-l-sky-500 text-sky-200',
  freekick: 'border-l-sky-500 text-sky-200',
  halftime: 'border-l-amber-400 text-amber-100 font-semibold',
  fulltime: 'border-l-amber-400 text-amber-100 font-semibold',
  kickoff: 'border-l-amber-400 text-amber-100',
  motm: 'border-l-amber-400 bg-amber-500/10 text-amber-100 font-semibold',
};

export function RatingsPanel({ match, view }) {
  return (
    <div className="flex-1 space-y-4 overflow-y-auto p-4">
      {SIDES.map((sd) => {
        const lu = match.lineups[sd];
        const onPitch = new Set(lu.slots.filter(Boolean));
        const rows = match.appeared[sd]
          .map((pid) => ({ pid, r: view.ratings[pid] ?? match.ratingBase[pid] ?? 6.5 }))
          .sort((a, b) => b.r - a.r);
        const avg = rows.length ? rows.reduce((t, x) => t + x.r, 0) / rows.length : 0;
        return (
          <div key={sd}>
            <div className="mb-1.5 flex items-center justify-between">
              <span className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-300"><ClubDot color={match.kits[sd].primary} club={match.kits[sd]} />{match.names[sd]}</span>
              <span className="text-[11px] text-slate-500">Team avg {avg.toFixed(2)}</span>
            </div>
            <ul className="space-y-1">
              {rows.map(({ pid, r }) => {
                const info = match.playerInfo[pid];
                return (
                  <li key={pid} className={`flex items-center gap-2 rounded px-1.5 py-1 text-sm ${view.motm === pid ? 'bg-amber-500/10 ring-1 ring-amber-400/40' : ''}`}>
                    <span className="w-6 text-right text-[11px] tabular-nums text-slate-500">{info.number}</span>
                    <span className={`flex-1 truncate ${onPitch.has(pid) ? 'text-slate-100' : 'text-slate-500'}`}>{info.short}</span>
                    {!onPitch.has(pid) && <span className="text-[10px] uppercase text-slate-500">off</span>}
                    <MatchRating value={r} motm={view.motm === pid} />
                  </li>
                );
              })}
            </ul>
          </div>
        );
      })}
    </div>
  );
}

/* ---------- shot map & xG timeline ---------- */

/** Normalises shots from live events or from a stored shot map into one shape. */
export function normaliseShots({ events, shotMap }) {
  if (shotMap) return shotMap.map(([sd, minute, d, a, xg, o, pid, k]) => ({ side: sd ? 'away' : 'home', minute, d, a, xg, o, pid, k }));
  return matchShots(events || []).map((e) => ({ side: e.side, minute: e.minute, d: e.shot.d, a: e.shot.a, xg: e.shot.xg, o: e.type[0], pid: e.playerId, k: e.shot.k }));
}

/** FM-style shot map: home attacks right, away attacks left. Circle size = xG; filled = goal, ring = on target, faded = off target. */
export function ShotMap({ shots, colors, names, nameOf, dense = false }) {
  const [hover, setHover] = useState(null);
  const pos = (s) => {
    const rad = (s.a * Math.PI) / 180;
    const dx = s.d * Math.cos(rad);
    const dy = s.d * Math.sin(rad);
    return s.side === 'home' ? { x: 105 - dx, y: 34 + dy } : { x: dx, y: 34 - dy };
  };
  const total = (sd) => shots.filter((s) => s.side === sd).reduce((t, s) => t + s.xg, 0);
  return (
    <div>
      <div className="mb-1 flex items-start justify-between gap-3 text-xs">
        <span className="min-w-0"><span className="flex items-center gap-1.5 font-semibold"><ClubDot color={colors.away} /><span className="truncate">{names.away}</span></span><span className="text-slate-400">xG <span className="font-bold text-slate-100">{total('away').toFixed(2)}</span> · attacking ←</span></span>
        <span className="min-w-0 text-right"><span className="flex items-center justify-end gap-1.5 font-semibold"><span className="truncate">{names.home}</span><ClubDot color={colors.home} /></span><span className="text-slate-400">→ attacking · xG <span className="font-bold text-slate-100">{total('home').toFixed(2)}</span></span></span>
      </div>
      <div className="relative">
        <svg viewBox="-2 -2 109 72" className="w-full rounded-lg" style={{ background: 'repeating-linear-gradient(90deg, #14532d 0 7.6%, #166534 7.6% 15.2%)' }}>
          <g fill="none" stroke="rgba(255,255,255,0.45)" strokeWidth="0.35">
            <rect x="0" y="0" width="105" height="68" />
            <line x1="52.5" y1="0" x2="52.5" y2="68" /><circle cx="52.5" cy="34" r="9.15" />
            <rect x="0" y="13.85" width="16.5" height="40.3" /><rect x="88.5" y="13.85" width="16.5" height="40.3" />
            <rect x="0" y="24.85" width="5.5" height="18.3" /><rect x="99.5" y="24.85" width="5.5" height="18.3" />
            <rect x="-1.5" y="30.34" width="1.5" height="7.32" /><rect x="105" y="30.34" width="1.5" height="7.32" />
          </g>
          {(dense ? shots.slice().sort((a, b) => (a.o === 'g') - (b.o === 'g')) : shots).map((s, i) => {
            const p = pos(s);
            const r = dense ? 0.55 + Math.sqrt(s.xg) * 1.7 : 0.9 + Math.sqrt(s.xg) * 3.2;
            const col = colors[s.side];
            return (
              <circle key={i} cx={p.x} cy={p.y} r={r} onMouseEnter={() => setHover({ ...s, ...p })} onMouseLeave={() => setHover(null)}
                fill={s.o === 'g' ? col : s.o === 's' ? 'rgba(15,23,42,0.55)' : 'rgba(15,23,42,0.25)'}
                stroke={s.o === 'g' ? '#fff' : col} strokeWidth={dense ? (s.o === 'g' ? 0.3 : 0.25) : s.o === 'g' ? 0.5 : 0.45} strokeDasharray={s.o === 'm' && !dense ? '0.8 0.6' : ''} opacity={s.o === 'm' ? (dense ? 0.45 : 0.75) : dense && s.o === 's' ? 0.75 : 1} style={{ cursor: 'pointer' }} />
            );
          })}
        </svg>
        {hover && (
          <div className="pointer-events-none absolute z-10 -translate-x-1/2 -translate-y-full rounded-md border border-slate-700 bg-slate-950/95 px-2 py-1 text-[11px] shadow-lg" style={{ left: `${((hover.x + 2) / 109) * 100}%`, top: `${((hover.y + 2) / 72) * 100}%` }}>
            <div className="font-semibold text-slate-100">{hover.minute}' {nameOf ? nameOf(hover.pid) : ''}</div>
            <div className="text-slate-400">{XG_KIND_LABEL[hover.k] || 'Shot'} · xG {hover.xg.toFixed(2)} · {hover.o === 'g' ? 'Goal' : hover.o === 's' ? 'Saved' : 'Off target'}</div>
          </div>
        )}
      </div>
      <div className="mt-1 flex flex-wrap justify-center gap-x-3 gap-y-1 text-[10px] text-slate-400">
        <span className="flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-full bg-slate-200" />Goal</span>
        <span className="flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-full border border-slate-300" />Saved</span>
        <span className="flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-full border border-dashed border-slate-400 opacity-70" />Off target</span>
        <span>Bigger circle = better chance</span>
      </div>
    </div>
  );
}

/** Cumulative xG through the match for both sides, with goals marked. */
export function XgTimeline({ shots, colors, endMinute = 90 }) {
  const W = 300;
  const H = 90;
  const maxT = Math.max(90, endMinute, ...shots.map((s) => s.minute));
  const series = (sd) => {
    let acc = 0;
    const pts = [[0, 0]];
    shots.filter((s) => s.side === sd).sort((a, b) => a.minute - b.minute).forEach((s) => { pts.push([s.minute, acc]); acc += s.xg; pts.push([s.minute, acc]); });
    pts.push([maxT, acc]);
    return { pts, total: acc };
  };
  const h = series('home');
  const a = series('away');
  const maxY = Math.max(1, h.total, a.total) * 1.1;
  const X = (t) => 8 + (t / maxT) * (W - 16);
  const Y = (v) => H - 10 - (v / maxY) * (H - 20);
  const path = (pts) => pts.map(([t, v], i) => `${i ? 'L' : 'M'}${X(t).toFixed(1)},${Y(v).toFixed(1)}`).join(' ');
  const goals = (sd, ser) => shots.filter((s) => s.side === sd && s.o === 'g').map((s) => {
    const before = shots.filter((x) => x.side === sd && x.minute <= s.minute).reduce((t, x) => t + x.xg, 0);
    return <circle key={`${sd}${s.minute}${s.pid}`} cx={X(s.minute)} cy={Y(before)} r="3" fill={colors[sd]} stroke="#fff" strokeWidth="1" />;
  });
  return (
    <div>
      <div className="mb-1 text-[11px] font-semibold uppercase tracking-wider text-slate-400">xG timeline</div>
      <svg viewBox={`0 0 ${W} ${H}`} className="h-24 w-full rounded-lg border border-slate-800 bg-slate-950/50">
        {[45, 90].map((t) => <line key={t} x1={X(t)} x2={X(t)} y1="6" y2={H - 10} stroke="#334155" strokeDasharray="3 3" />)}
        <text x={X(45)} y={H - 1} fontSize="8" fill="#64748b" textAnchor="middle">HT</text>
        <text x={X(90)} y={H - 1} fontSize="8" fill="#64748b" textAnchor="middle">90'</text>
        <path d={path(h.pts)} fill="none" stroke={colors.home} strokeWidth="2" />
        <path d={path(a.pts)} fill="none" stroke={colors.away} strokeWidth="2" strokeDasharray="5 2" />
        {goals('home', h)}{goals('away', a)}
      </svg>
    </div>
  );
}

export function StatRow({ label, home, away, pct = false, decimals = 0 }) {
  const total = home + away || 1;
  const fmt = (v) => (decimals ? v.toFixed(decimals) : v);
  const hp = (home / total) * 100;
  return (
    <div>
      <div className="mb-1 flex justify-between text-xs"><span className="font-semibold tabular-nums">{fmt(home)}{pct ? '%' : ''}</span><span className="text-slate-400">{label}</span><span className="font-semibold tabular-nums">{fmt(away)}{pct ? '%' : ''}</span></div>
      <div className="flex h-1.5 overflow-hidden rounded-full bg-slate-800"><div className="bg-emerald-400" style={{ width: `${hp}%` }} /><div className="flex-1 bg-sky-400" /></div>
    </div>
  );
}

export function TeamTalkPanel({ match, side, onTalk }) {
  const given = match.talk && match.talk[side];
  const sit = talkSituation(match, side);
  const suggest = suggestedTalk(match, side);
  return (
    <div className="rounded-xl border border-amber-500/40 bg-amber-500/5 p-3">
      <div className="mb-2 flex flex-wrap items-center gap-2 text-sm font-semibold text-amber-100">
        <Megaphone className="h-4 w-4 text-amber-300" /> Half-time team talk
        <span className="text-xs font-normal text-slate-400">· {sit === 'lead' ? "We're winning" : sit === 'behind' ? "We're losing" : "It's level"}</span>
      </div>
      {given ? (
        <p className={`text-sm ${given.quality === 'good' ? 'text-emerald-300' : given.quality === 'bad' ? 'text-rose-300' : 'text-slate-300'}`}>
          {TEAM_TALKS[given.id].tone}: "{TEAM_TALKS[given.id].line}". {given.reaction}
        </p>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
            {Object.entries(TEAM_TALKS).map(([id, t]) => (
              <button key={id} type="button" onClick={() => onTalk(id)}
                className={`rounded-lg border px-2 py-2 text-left text-sm transition hover:border-amber-400 hover:bg-slate-800/60 ${id === suggest ? 'border-amber-400/70' : 'border-slate-700'}`}>
                <span className="block font-semibold">{t.label}</span>
                <span className="block text-[11px] text-slate-400">{id === suggest ? 'Assistant suggests' : t.tone}</span>
              </button>
            ))}
          </div>
          <p className="mt-2 text-[11px] text-slate-500">The right talk depends on the score. It changes how your team plays in the second half and their morale after the game.</p>
        </>
      )}
    </div>
  );
}

/* ---------- 2.14: momentum, touchline shouts, full-time summary ---------- */
const MOMENTUM_STEP = 3; // minutes per bar
/** Who's on top, minute by minute, from what the viewer has seen: shots (weighted by xG), corners, set pieces and
 * spells of play. Home bars point up, away bars down. */
export function momentumSeries(events, endMinute) {
  const n = Math.max(1, Math.ceil(endMinute / MOMENTUM_STEP));
  const raw = { home: new Array(n).fill(0), away: new Array(n).fill(0) };
  events.forEach((e) => {
    if (!e.side || e.minute == null || e.type === 'shootout') return;
    const b = Math.min(n - 1, Math.max(0, Math.floor((Math.max(1, e.minute) - 1) / MOMENTUM_STEP)));
    let w = 0;
    if (e.shot) w = 0.5 + e.shot.xg * 4 + (e.type === 'goal' ? 0.8 : e.type === 'save' ? 0.3 : 0);
    else if (e.type === 'corner') w = 0.45;
    else if (e.type === 'freekick') w = 0.3;
    else if (e.type === 'play') w = 0.25;
    else if (e.type === 'foul' || e.type === 'yellow') { raw[e.side === 'home' ? 'away' : 'home'][b] += 0.15; return; }
    raw[e.side][b] += w;
  });
  // Light smoothing so one shot doesn't look like a spell of pressure.
  const out = [];
  let prev = 0;
  for (let i = 0; i < n; i += 1) {
    const v = raw.home[i] - raw.away[i];
    const sm = i === 0 ? v : prev * 0.35 + v * 0.65;
    prev = sm;
    out.push(sm);
  }
  return out;
}

/** Kit colours can be near-black; lift dark ones so bars show on the dark panel. */
export function visibleOnDark(hex) {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex || '');
  if (!m) return hex || '#94a3b8';
  const n = parseInt(m[1], 16);
  let r = (n >> 16) & 255; let g = (n >> 8) & 255; let b = n & 255;
  const lum = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
  if (lum >= 0.28) return hex;
  const t = Math.min(0.75, (0.28 - lum) * 2.6 + 0.2);
  r = Math.round(r + (255 - r) * t); g = Math.round(g + (255 - g) * t); b = Math.round(b + (255 - b) * t);
  return `#${((1 << 24) | (r << 16) | (g << 8) | b).toString(16).slice(1)}`;
}

export function MomentumGraph({ events, colors: rawColors, minute, endMinute = 90, compact = false }) {
  const colors = { home: visibleOnDark(rawColors.home), away: visibleOnDark(rawColors.away) };
  const series = momentumSeries(events, Math.max(endMinute, minute));
  const end = Math.max(endMinute, series.length * MOMENTUM_STEP);
  const W = 600;
  const H = compact ? 64 : 84;
  const mid = H / 2;
  const peak = Math.max(1.2, ...series.map((v) => Math.abs(v)));
  const bw = (W / end) * MOMENTUM_STEP;
  const goals = events.filter((e) => e.type === 'goal' && e.side);
  const shown = Math.ceil(Math.max(0, minute) / MOMENTUM_STEP);
  return (
    <div>
      <div className="mb-1 flex items-center justify-between text-[11px] font-semibold uppercase tracking-[0.12em] text-slate-400">
        <span>Momentum</span>
        <span className="flex items-center gap-3 normal-case tracking-normal text-slate-500"><span className="flex items-center gap-1"><ClubDot color={colors.home} size="h-2 w-2" />up</span><span className="flex items-center gap-1"><ClubDot color={colors.away} size="h-2 w-2" />down</span></span>
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full" preserveAspectRatio="none" style={{ height: H }} data-testid="momentum">
        <line x1="0" x2={W} y1={mid} y2={mid} stroke="rgba(255,255,255,0.12)" />
        <line x1={(45 / end) * W} x2={(45 / end) * W} y1="2" y2={H - 2} stroke="rgba(255,255,255,0.08)" strokeDasharray="3 3" />
        {series.slice(0, shown).map((v, i) => {
          const h = Math.max(1, (Math.abs(v) / peak) * (mid - 4));
          const up = v >= 0;
          return <rect key={i} x={i * bw + 1} width={Math.max(1, bw - 2)} y={up ? mid - h : mid} height={h} rx="1.5" fill={up ? colors.home : colors.away} opacity={0.85} />;
        })}
        {goals.map((g) => {
          const x = (Math.min(g.minute, end) / end) * W;
          const y = g.side === 'home' ? 6 : H - 6;
          return <circle key={g.id} cx={x} cy={y} r="4" fill="#fff" stroke={colors[g.side]} strokeWidth="2" />;
        })}
      </svg>
      <div className="mt-0.5 flex justify-between text-[10px] tabular-nums text-slate-500"><span>0'</span><span>45'</span><span>{end}'</span></div>
    </div>
  );
}

const SHOUT_TONE = { great: 'text-emerald-300', good: 'text-lime-300', ok: 'text-slate-400', bad: 'text-rose-300' };
export function ShoutsBar({ match, side, onShout }) {
  const wait = shoutWait(match, side);
  const active = match.shout && match.shout[side] && match.minute < match.shout[side].until ? match.shout[side] : null;
  return (
    <div className="rounded-xl bg-white/[0.03] p-2 ring-1 ring-inset ring-white/[0.06] sm:p-3" data-testid="shouts">
      <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
        <span className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.12em] text-slate-400"><Megaphone className="h-3.5 w-3.5" /> Touchline shouts</span>
        <span className="text-[11px] text-slate-500">
          {active ? <>Active: <span className={`font-semibold ${SHOUT_TONE[active.quality]}`}>{TOUCHLINE_SHOUTS[active.id].label}</span> until {active.until}'</> : 'Lasts ' + SHOUT.MINUTES + ' minutes'}
          {wait > 0 && <> · next in {wait}'</>}
        </span>
      </div>
      <div className="flex flex-wrap gap-1.5">
        {Object.entries(TOUCHLINE_SHOUTS).map(([id, t]) => {
          const q = previewShout(match, side, id);
          return (
            <button key={id} type="button" disabled={wait > 0} onClick={() => onShout(id)} title={`${t.hint} Right now: ${q === 'great' ? 'a strong lift' : q === 'good' ? 'a small lift' : q === 'ok' ? 'little effect' : 'likely to backfire'}.`}
              className={`rounded-lg px-2.5 py-1 text-[12.5px] font-medium ring-1 ring-inset transition disabled:cursor-not-allowed disabled:opacity-35 ${active && active.id === id ? 'bg-white/[0.12] text-white ring-white/20' : 'bg-white/[0.04] text-slate-200 ring-white/[0.08] hover:bg-white/[0.09]'}`}>
              {t.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}

/** Full-time card: Man of the Match, the best performers, and whether the result was deserved on xG. */
export function FullTimeCard({ match, view, onRatings }) {
  const motm = view.motm;
  const info = motm ? match.playerInfo[motm] : null;
  const gl = (pid) => view.events.filter((e) => e.type === 'goal' && e.playerId === pid).length;
  const as = (pid) => view.events.filter((e) => e.type === 'goal' && e.assistId === pid).length;
  const best = (sd) => match.appeared[sd].map((pid) => ({ pid, r: view.ratings[pid] ?? match.ratingBase[pid] ?? 6.5 })).sort((a, b) => b.r - a.r).slice(0, 3);
  const avg = (sd) => { const r = match.appeared[sd].map((pid) => view.ratings[pid] ?? 6.5); return r.length ? r.reduce((a, b) => a + b, 0) / r.length : 0; };
  const xh = view.xg.home; const xa = view.xg.away; const gh = view.score.home; const ga = view.score.away;
  const xgWinner = xh - xa > 0.6 ? 'home' : xa - xh > 0.6 ? 'away' : null;
  const resWinner = gh > ga ? 'home' : ga > gh ? 'away' : null;
  const verdict = xgWinner === resWinner ? (resWinner ? `${match.names[resWinner]} deserved it on chances.` : 'A fair draw on chances.')
    : !xgWinner ? `Even on chances; ${resWinner ? `${match.names[resWinner]} took theirs.` : 'nothing to split them.'}`
      : resWinner ? `${match.names[resWinner]} won it against the run of play.` : `${match.names[xgWinner]} will feel they should have won.`;
  return (
    <div className="rounded-2xl bg-gradient-to-b from-amber-400/[0.07] to-white/[0.02] p-3 ring-1 ring-inset ring-amber-400/15 sm:p-4" data-testid="fulltime-card">
      <div className="flex flex-wrap items-center gap-3">
        <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-amber-400/15 ring-1 ring-inset ring-amber-400/30"><Award className="h-5 w-5 text-amber-300" /></span>
        <div className="min-w-0 flex-1">
          <div className="text-[11px] font-semibold uppercase tracking-[0.12em] text-amber-300/80">Man of the Match</div>
          {info ? (
            <div className="flex flex-wrap items-center gap-x-2 text-base font-semibold text-white">
              {info.name}
              <span className="text-[12px] font-normal text-slate-400">{match.names[match.appeared.home.includes(motm) ? 'home' : 'away']}{gl(motm) ? ` · ${gl(motm)} goal${gl(motm) > 1 ? 's' : ''}` : ''}{as(motm) ? ` · ${as(motm)} assist${as(motm) > 1 ? 's' : ''}` : ''}</span>
            </div>
          ) : <div className="text-sm text-slate-400">Revealed after the highlights.</div>}
        </div>
        {info && <MatchRating value={view.ratings[motm]} motm />}
      </div>
      <p className="mt-2 text-[13px] text-slate-300">xG {xh.toFixed(2)} – {xa.toFixed(2)}. {verdict}</p>
      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        {SIDES.map((sd) => (
          <div key={sd}>
            <div className="mb-1 flex items-center justify-between text-[11px] text-slate-500"><span className="flex items-center gap-1.5 font-semibold uppercase tracking-wider text-slate-400"><ClubDot color={match.kits[sd].primary} club={match.kits[sd]} />{match.shorts[sd]}</span><span>avg {avg(sd).toFixed(2)}</span></div>
            <ul className="space-y-0.5">
              {best(sd).map(({ pid, r }) => <li key={pid} className="flex items-center gap-2 text-[13px]"><span className="flex-1 truncate text-slate-200">{match.playerInfo[pid].short}</span><MatchRating value={r} motm={pid === motm} /></li>)}
            </ul>
          </div>
        ))}
      </div>
      <button type="button" onClick={onRatings} className="mt-2 text-[12px] font-medium text-amber-200/80 hover:text-amber-100">All player ratings →</button>
    </div>
  );
}

export function MatchScreen({ initialMatch, onFinish, venue = null, broadcast = null }) {
  const [match, setMatch] = useState(initialMatch);
  const matchRef = useRef(initialMatch);
  const [speed, setSpeed] = useState(1);
  const speedRef = useRef(1);
  const [paused, setPaused] = useState(true);
  const pausedRef = useRef(true);
  const [panel, setPanel] = useState('Commentary');
  const [tweaks, setTweaks] = useState({});
  const narrow = useMediaQuery('(max-width: 1023px)');
  const directorRef = useRef({ highlight: false });
  const visualRef = useRef(null); // director state shared by the 2D and 3D views
  const [pitchView, setPitchView] = useState(savedView);
  const [viewNote, setViewNote] = useState('');
  const choosePitchView = useCallback((v) => {
    setPitchView(v);
    setViewNote('');
    try { localStorage.setItem(VIEW_KEY, v); } catch { /* storage off: the choice lasts this match only */ }
  }, []);
  const on3DFail = useCallback(() => {
    setPitchView('2D');
    setViewNote("3D isn't available on this computer (no WebGL), so the match is shown in 2D.");
  }, []);
  const [revealed, setRevealed] = useState(initialMatch.events.length);
  const [subOut, setSubOut] = useState('');
  const [subIn, setSubIn] = useState('');
  // 2.48: TV presentation. Colours follow the match kits (they change when two clubs' colours clash).
  const tv = useMemo(() => (broadcast ? {
    ...broadcast,
    home: { ...broadcast.home, primary: initialMatch.kits.home.primary, secondary: initialMatch.kits.home.secondary },
    away: { ...broadcast.away, primary: initialMatch.kits.away.primary, secondary: initialMatch.kits.away.secondary },
  } : null), [broadcast, initialMatch]);
  const [introOn, setIntroOn] = useState(introEnabled);
  const [introOpen, setIntroOpen] = useState(() => !!broadcast && introEnabled() && initialMatch.phase === 'pre');
  const [cardHidden, setCardHidden] = useState('');
  const [simmed, setSimmed] = useState(false); // 2.48: no captions after "Sim to end"
  // 2.49: sound and commentary.
  const [sound, setSound] = useState(loadSoundSettings);
  const [soundOpen, setSoundOpen] = useState(false);
  const [gfx, setGfx] = useState(loadGfx); // 2.59: 3D graphics quality and FPS counter
  const changeGfx = (patch) => setGfx((g) => { const n = { ...g, ...patch }; saveGfx(n); return n; });
  const audioRef = useRef(null);
  if (!audioRef.current) audioRef.current = new MatchAudio(sound);
  const [subtitle, setSubtitle] = useState(null);
  const [subQ, setSubQ] = useState([]); // lines waiting their turn: commentator, then co-commentator
  const heard = useRef(initialMatch.events.length);
  const changeSound = (patch) => setSound((s) => { const n = { ...s, ...patch }; saveSoundSettings(n); audioRef.current.set(n); return n; });
  useEffect(() => () => audioRef.current.stop(), []);

  const commit = useCallback((next) => { matchRef.current = next; setMatch(next); }, []);
  useEffect(() => { speedRef.current = speed; }, [speed]);
  useEffect(() => { pausedRef.current = paused; }, [paused]);

  useEffect(() => {
    let raf;
    let last = performance.now();
    let acc = 0;
    const loop = (now) => {
      const dt = Math.min(250, now - last);
      last = now;
      const m = matchRef.current;
      const running = !pausedRef.current && (m.phase === 'first' || m.phase === 'second');
      if (running) {
        const clockFactor = directorRef.current.highlight ? CONFIG.HIGHLIGHT_CLOCK_FACTOR : 1;
        acc += dt * speedRef.current * clockFactor;
        if (acc >= CONFIG.MS_PER_MINUTE) { acc = 0; commit(stepMatchMinute(m)); }
      } else {
        acc = 0;
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [commit]);

  const view = useMemo(() => revealedView(match, revealed), [match, revealed]);
  const pendingHighlights = revealed < match.events.length;
  // 2.49: commentary for every shown event (worked out from the events, so it's the same every time).
  const commentary = useMemo(() => {
    const byEvent = {};
    view.events.forEach((e) => { const lines = commentaryFor(match, view.events, e, tv); if (lines.length) byEvent[e.id] = lines; });
    return byEvent;
  }, [view.events, match, tv]);
  // Sounds, the spoken line and the subtitle for events as they appear (not when "Sim to end" jumps ahead).
  useEffect(() => {
    const fresh = view.events.slice(heard.current);
    heard.current = view.events.length;
    if (!fresh.length) return;
    const a = audioRef.current;
    const burst = simmed || fresh.length > 10;
    const homeEnd = (sd) => sd === 'home' && !match.neutral;
    (burst ? fresh.filter((e) => e.type === 'fulltime') : fresh).forEach((e) => {
      const big = e.shot && e.shot.xg >= 0.3;
      if (e.type === 'kickoff' || e.type === 'extratime') a.whistle([0.4]);
      else if (e.type === 'halftime') a.whistle([0.3, 0.7]);
      else if (e.type === 'fulltime') { a.whistle([0.3, 0.3, 1.0]); setTimeout(() => a.applause(1.4), 2000); }
      else if (e.type === 'goal') a.roar(homeEnd(e.side) || match.neutral);
      else if (e.type === 'save') { if (big) { a.groan(homeEnd(e.side) ? 1 : 0.5); a.applause(0.5); } }
      else if (e.type === 'miss') { if (big || e.bigChance) a.groan(homeEnd(e.side) ? 1.1 : 0.5); }
      else if (e.type === 'red') { a.whistle([0.5]); if (homeEnd(e.side)) a.boo(); else a.applause(0.6); }
      else if (e.type === 'yellow') { a.whistle([0.2]); if (homeEnd(e.side)) a.boo(); }
      else if (e.type === 'foul') a.whistle([0.18]);
      else if (e.type === 'sub') a.applause(0.4);
      else if (e.type === 'shootout') { if (e.outcome === 'scored') a.roar(homeEnd(e.side)); else a.groan(1); }
    });
    if (burst) return;
    const lines = fresh.flatMap((e) => (commentary[e.id] || []).map((l, k) => ({ ...l, key: `${e.id}-${k}` })));
    if (!lines.length) return;
    const last = lines.slice(-2);
    setSubQ((q) => [...q, ...last].slice(-3));
    last.forEach((l) => a.speak(l.text, l.who));
  }, [view.events]); // eslint-disable-line react-hooks/exhaustive-deps
  // Crowd noise follows the play: quiet when paused, louder in big moments and in derbies.
  useEffect(() => {
    const id = setInterval(() => {
      const m = matchRef.current;
      const running = !pausedRef.current && (m.phase === 'first' || m.phase === 'second');
      const derby = m.events.length && m.events.some((e) => e.type === 'derby') ? 0.12 : 0;
      const lvl = m.phase === 'ft' ? 0.15 : m.phase === 'ht' ? 0.2 : !running ? 0.1 : directorRef.current.highlight ? 0.9 : 0.32 + derby;
      audioRef.current.setLevel(lvl);
    }, 300);
    return () => clearInterval(id);
  }, []);
  useEffect(() => {
    if (!subQ.length) return undefined;
    setSubtitle(subQ[0]);
    const t = setTimeout(() => setSubQ((q) => q.slice(1)), subQ.length > 1 ? 3200 : 0);
    return () => clearTimeout(t);
  }, [subQ]);
  useEffect(() => {
    if (!subtitle) return undefined;
    const t = setTimeout(() => setSubtitle(null), 7000);
    return () => clearTimeout(t);
  }, [subtitle]);
  const side = match.userSide;
  const lu = side ? match.lineups[side] : null;
  const totalPoss = Math.max(1, match.possMinutes.home + match.possMinutes.away);
  const possHome = Math.round((match.possMinutes.home / totalPoss) * 100);
  const live = match.phase === 'first' || match.phase === 'second';
  const onPitch = lu ? activeSlots(match, side) : [];

  const startPeriod = () => { audioRef.current.start(); commit(beginPeriod(matchRef.current)); setPaused(false); };
  const doSub = () => {
    if (!subOut || !subIn) return;
    commit(makeSubstitution(matchRef.current, side, subOut, subIn));
    setSubOut(''); setSubIn('');
  };

  const periodKey = `${match.phase}-${match.minute}`;
  const showPeriodCard = tv && !introOpen && cardHidden !== periodKey && ((match.phase === 'ht') || (match.phase === 'ft' && !pendingHighlights));
  const toggleIntro = () => { const on = !introOn; setIntroOn(on); setIntroEnabled(on); };

  const ftLabel = match.shootout && view.pens ? 'FT · PENS' : match.endMinute === 120 ? 'AET' : 'FT';
  const minuteLabel = match.phase === 'pre' ? "0'" : match.phase === 'ht' ? 'HT' : match.phase === 'ft' ? ftLabel : `${match.minute}'${match.minute > 90 ? ' ET' : ''}`;
  const compLabel = match.competition ? `${match.cupName || 'Cup'} · ${match.roundName}${match.neutral ? ' · Neutral venue' : ''}` : `League · ${match.roundName}`;

  return (
    <div className="fixed inset-0 z-40 overflow-y-auto bg-slate-950 pb-[env(safe-area-inset-bottom)] text-slate-100">
      <div className="mx-auto max-w-7xl px-2 py-2 sm:px-4 sm:py-4">
        <div className="mb-2 grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2 rounded-xl border border-slate-800 bg-slate-900/70 px-2 py-2 sm:mb-4 sm:gap-4 sm:px-5 sm:py-3">
          <div className="flex items-center justify-end gap-2 sm:gap-3">
            <span className={`truncate text-right text-sm font-semibold sm:text-lg ${side === 'home' ? 'text-emerald-300' : ''}`}><span className="sm:hidden">{match.shorts.home}</span><span className="hidden sm:inline">{match.names.home}</span></span>
            <span className="h-5 w-5 shrink-0 rounded-md ring-2 ring-white/20 sm:h-8 sm:w-8" style={{ backgroundColor: match.kits.home.primary }} />
          </div>
          <div className="text-center">
            <div className="mb-0.5 text-[10px] font-semibold uppercase tracking-wider text-slate-500">{compLabel}</div>
            <div className="text-3xl font-black tabular-nums tracking-tight sm:text-4xl">{view.score.home} <span className="text-slate-600">–</span> {view.score.away}</div>
            {view.pens && <div className="text-xs font-semibold text-amber-300">Penalties {view.pens.home} – {view.pens.away}</div>}
            <div className={`mt-0.5 inline-block rounded px-2 text-xs font-bold ${live ? 'bg-emerald-500 text-slate-950' : 'bg-slate-700 text-slate-200'}`}>{minuteLabel}</div>
            {view.motm && (
              <div className="mt-1.5 flex items-center justify-center gap-1.5 text-xs text-amber-200">
                <Award className="h-3.5 w-3.5 text-amber-400" /> MOTM: <span className="font-semibold">{match.playerInfo[view.motm].short}</span>
                <MatchRating value={view.ratings[view.motm]} />
              </div>
            )}
          </div>
          <div className="flex items-center gap-2 sm:gap-3">
            <span className="h-5 w-5 shrink-0 rounded-md ring-2 ring-white/20 sm:h-8 sm:w-8" style={{ backgroundColor: match.kits.away.primary }} />
            <span className={`truncate text-sm font-semibold sm:text-lg ${side === 'away' ? 'text-emerald-300' : ''}`}><span className="sm:hidden">{match.shorts.away}</span><span className="hidden sm:inline">{match.names.away}</span></span>
          </div>
        </div>

        <div className="grid gap-2 sm:gap-4 lg:grid-cols-[minmax(0,1fr)_360px]">
          <div className="space-y-2 sm:space-y-3">
            <div className="relative">
            {pitchView === '3D' ? (
              <Suspense fallback={<div style={{ aspectRatio: '840 / 560' }} className="flex w-full items-center justify-center rounded-lg bg-slate-950 text-sm text-slate-400 ring-1 ring-slate-800">Loading 3D view…</div>}>
                <Pitch3D key={`${gfx.quality}|${gfx.fps}`} quality={gfx.quality} matchRef={matchRef} speedRef={speedRef} pausedRef={pausedRef} directorRef={directorRef} onReveal={setRevealed} visualRef={visualRef} onFail={on3DFail} venue={venue} />
              </Suspense>
            ) : (
              <PitchCanvas matchRef={matchRef} speedRef={speedRef} pausedRef={pausedRef} directorRef={directorRef} onReveal={setRevealed} visualRef={visualRef} />
            )}
            {tv && !introOpen && <Scorebug info={tv} view={view} clock={minuteLabel} live={live} />}
            {tv && <LowerThirds match={match} view={view} info={tv} hidden={showPeriodCard || introOpen || simmed} />}
            {showPeriodCard && <PeriodCard match={match} view={view} info={tv} kind={match.phase === 'ht' ? 'ht' : 'ft'} onHide={() => setCardHidden(periodKey)} />}
            {tv && introOpen && <BroadcastIntro match={match} info={tv} onSkip={() => setIntroOpen(false)} onKickOff={() => { setIntroOpen(false); startPeriod(); }} />}
            </div>
            {sound.captions !== false && (
              <div className="flex min-h-[44px] items-center gap-2 rounded-xl border border-slate-800 bg-slate-900/70 px-3 py-1.5" data-testid="commentary-strip">
                <Mic className={`h-4 w-4 shrink-0 ${subtitle ? 'text-amber-300' : 'text-slate-600'}`} />
                {subtitle ? (
                  <p key={subtitle.key} className="fmb-in text-[13px] leading-snug text-slate-100 sm:text-sm"><span className={`mr-1.5 text-[11px] font-bold uppercase tracking-wider ${subtitle.who === 'pbp' ? 'text-amber-300' : 'text-sky-300'}`}>{COMMENTATORS[subtitle.who]}</span>{subtitle.text}</p>
                ) : <p className="text-[12px] text-slate-500">{COMMENTATORS.pbp} and {COMMENTATORS.co} on commentary.</p>}
              </div>
            )}
            {viewNote && <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-1.5 text-xs text-amber-200">{viewNote}</div>}
            {match.phase === 'ft' && !pendingHighlights && <FullTimeCard match={match} view={view} onRatings={() => setPanel('Ratings')} />}
            {match.phase === 'ht' && side && <TeamTalkPanel match={match} side={side} onTalk={(id) => commit(giveTeamTalk(matchRef.current, side, id))} />}
            <div className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-800 bg-slate-900/70 p-2 sm:p-3">
              {match.phase === 'pre' && <Btn variant="primary" onClick={startPeriod}><Play className="h-4 w-4" /> Kick Off</Btn>}
              {match.phase === 'ht' && <Btn variant={side && !(match.talk && match.talk[side]) ? 'default' : 'primary'} onClick={startPeriod}><Play className="h-4 w-4" /> Start 2nd Half</Btn>}
              {live && (
                <Btn variant={paused ? 'primary' : 'default'} onClick={() => { audioRef.current.start(); setPaused((p) => !p); }}>
                  {paused ? <><Play className="h-4 w-4" /> Resume</> : <><Pause className="h-4 w-4" /> Pause</>}
                </Btn>
              )}
              {match.phase === 'ft' && (
                <Btn variant={pendingHighlights ? 'default' : 'primary'} onClick={() => onFinish(matchRef.current)}>
                  <Check className="h-4 w-4" /> {pendingHighlights ? 'Skip highlights & finish' : 'Finish & Continue'}
                </Btn>
              )}
              <Segmented size="sm" options={['2D', '3D']} value={pitchView} onChange={choosePitchView} />
              {tv && <button type="button" onClick={toggleIntro} title="Show the TV-style intro (title card, line-ups, form) before kick-off" className={`rounded-md px-2 py-1 text-xs ring-1 ring-inset ring-slate-700 ${introOn ? 'text-amber-200' : 'text-slate-500'}`}>TV intro {introOn ? 'on' : 'off'}</button>}
              {tv && match.phase === 'pre' && !introOpen && <button type="button" onClick={() => setIntroOpen(true)} className="rounded-md px-2 py-1 text-xs text-slate-300 ring-1 ring-inset ring-slate-700 hover:bg-slate-800">Watch intro</button>}
              {pitchView === '3D' && (
                <label className="flex items-center gap-1 rounded-md px-1.5 py-0.5 text-xs text-slate-300 ring-1 ring-inset ring-slate-700" title="3D graphics quality. Lower it if the match view stutters.">
                  <span className="text-slate-500">Graphics</span>
                  <select value={gfx.quality} onChange={(e) => changeGfx({ quality: e.target.value })} className="bg-transparent text-xs text-slate-100 outline-none" data-testid="gfx-quality">
                    {QUALITIES.map((q) => <option key={q} value={q} className="bg-slate-900">{q}</option>)}
                  </select>
                  <button type="button" onClick={() => changeGfx({ fps: !gfx.fps })} className={`ml-1 rounded px-1 text-[10.5px] font-semibold ${gfx.fps ? 'bg-emerald-500/20 text-emerald-200' : 'text-slate-500 hover:text-slate-300'}`} title="Show frames per second">FPS</button>
                </label>
              )}
              <div className="relative">
                <button type="button" onClick={() => { audioRef.current.start(); setSoundOpen((o) => !o); }} title="Sound and commentary" className={`flex items-center gap-1 rounded-md px-2 py-1 text-xs ring-1 ring-inset ring-slate-700 ${sound.muted ? 'text-slate-500' : 'text-slate-200'} hover:bg-slate-800`} data-testid="sound-button">
                  {sound.muted ? <VolumeX className="h-3.5 w-3.5" /> : <Volume2 className="h-3.5 w-3.5" />} Sound
                </button>
                {soundOpen && (
                  <div className="absolute bottom-full left-0 z-30 mb-2 w-64 space-y-2.5 rounded-xl border border-slate-700 bg-slate-950 p-3 text-xs shadow-2xl" data-testid="sound-panel">
                    <label className="flex items-center justify-between gap-2 font-semibold text-slate-200">Sound on<input type="checkbox" checked={!sound.muted} onChange={(e) => changeSound({ muted: !e.target.checked })} className="h-4 w-4 accent-emerald-500" /></label>
                    {[['master', 'Volume'], ['crowd', 'Crowd'], ['effects', 'Whistles']].map(([k, label]) => (
                      <label key={k} className="block text-slate-400">{label}
                        <input type="range" min="0" max="1" step="0.05" value={sound[k]} onChange={(e) => changeSound({ [k]: parseFloat(e.target.value) })} className="mt-1 w-full accent-emerald-500" />
                      </label>
                    ))}
                    <label className="flex items-center justify-between gap-2 text-slate-200">Spoken commentary<input type="checkbox" checked={!!sound.voice} onChange={(e) => changeSound({ voice: e.target.checked })} className="h-4 w-4 accent-emerald-500" /></label>
                    <p className="-mt-1.5 text-[11px] text-slate-500">Uses your computer's built-in voices.</p>
                    <label className="flex items-center justify-between gap-2 text-slate-200">Commentary captions<input type="checkbox" checked={sound.captions !== false} onChange={(e) => changeSound({ captions: e.target.checked })} className="h-4 w-4 accent-emerald-500" /></label>
                  </div>
                )}
              </div>
              <div className="ml-1 hidden items-center gap-1.5 text-xs text-slate-400 sm:flex"><Gauge className="h-4 w-4" /> Speed</div>
              <Segmented size="sm" options={['1x', '2x', '4x']} value={`${speed}x`} onChange={(v) => setSpeed(parseInt(v, 10))} />
              {match.phase !== 'ft' && (
                <Btn className="ml-auto" size="sm" onClick={() => { setSimmed(true); commit(simulateToEnd(matchRef.current)); setPaused(false); }}><SkipForward className="h-4 w-4" /> Sim to end</Btn>
              )}
            </div>
            {live && side && <ShoutsBar match={match} side={side} onShout={(id) => commit(giveShout(matchRef.current, side, id))} />}
            <div className="hidden gap-3 rounded-xl border border-slate-800 bg-slate-900/70 p-4 sm:grid-cols-2 lg:grid">
              <div className="sm:col-span-2"><MomentumGraph events={view.events} colors={{ home: match.kits.home.primary, away: match.kits.away.primary }} minute={match.phase === 'pre' ? 0 : match.phase === 'ft' ? match.endMinute || 90 : match.minute} endMinute={match.endMinute === 120 || match.minute > 90 ? 120 : 90} /></div>
              <StatRow label="Possession" home={possHome} away={100 - possHome} pct />
              <StatRow label="Expected goals (xG)" home={view.xg.home} away={view.xg.away} decimals={2} />
              <StatRow label="Shots" home={view.shots.home} away={view.shots.away} />
              <StatRow label="Big chances" home={view.big.home} away={view.big.away} />
              <StatRow label="On target" home={view.onTarget.home} away={view.onTarget.away} />
              <StatRow label="Corners" home={view.corners.home} away={view.corners.away} />
              <StatRow label="Fouls" home={match.stats.fouls.home} away={match.stats.fouls.away} />
              <StatRow label="Yellow cards" home={view.yellows.home} away={view.yellows.away} />
              <StatRow label="Red cards" home={view.reds.home} away={view.reds.away} />
            </div>
          </div>

          <div className="flex min-h-[320px] flex-col rounded-xl border border-slate-800 bg-slate-900/70 lg:min-h-[560px]">
            <div className="border-b border-slate-800 p-2"><Segmented size="sm" options={narrow ? ['Commentary', 'Tweaks', 'Stats', 'Shot Map', 'Ratings', 'Tactics', 'Subs'] : ['Commentary', 'Tweaks', 'Shot Map', 'Ratings', 'Tactics', 'Subs']} value={panel} onChange={setPanel} /></div>
            {panel === 'Stats' && (
              <div className="grid gap-3 p-4 sm:grid-cols-2">
                <div className="sm:col-span-2"><MomentumGraph compact events={view.events} colors={{ home: match.kits.home.primary, away: match.kits.away.primary }} minute={match.phase === 'pre' ? 0 : match.phase === 'ft' ? match.endMinute || 90 : match.minute} endMinute={match.endMinute === 120 || match.minute > 90 ? 120 : 90} /></div>
                <StatRow label="Possession" home={possHome} away={100 - possHome} pct />
                <StatRow label="Expected goals (xG)" home={view.xg.home} away={view.xg.away} decimals={2} />
              <StatRow label="Shots" home={view.shots.home} away={view.shots.away} />
              <StatRow label="Big chances" home={view.big.home} away={view.big.away} />
                <StatRow label="On target" home={view.onTarget.home} away={view.onTarget.away} />
                <StatRow label="Corners" home={view.corners.home} away={view.corners.away} />
              <StatRow label="Fouls" home={match.stats.fouls.home} away={match.stats.fouls.away} />
                <StatRow label="Yellow cards" home={view.yellows.home} away={view.yellows.away} />
                <StatRow label="Red cards" home={view.reds.home} away={view.reds.away} />
              </div>
            )}
            {panel === 'Shot Map' && (() => {
              const shots = normaliseShots({ events: view.events });
              const colors = { home: match.kits.home.primary, away: match.kits.away.primary };
              return (
                <div className="space-y-4 overflow-y-auto p-4">
                  <ShotMap shots={shots} colors={colors} names={match.names} nameOf={(pid) => (match.playerInfo[pid] ? match.playerInfo[pid].short : '')} />
                  <XgTimeline shots={shots} colors={colors} endMinute={match.endMinute} />
                  <p className="text-[11px] text-slate-500">xG (expected goals) rates how good each chance was, from 0 to 1. A team that keeps out-creating its opponent will usually win in the long run, even when the score says otherwise.</p>
                </div>
              );
            })()}
            {panel === 'Commentary' && (
              <ul className="max-h-[45vh] flex-1 space-y-1 overflow-y-auto p-3 lg:max-h-[640px]">
                {view.events.length === 0 && <li className="text-sm text-slate-500">Waiting for kick-off…</li>}
                {view.events.slice().reverse().map((e) => (
                  <React.Fragment key={e.id}>
                    {(commentary[e.id] || []).slice().reverse().map((l, k) => (
                      <li key={`c${e.id}-${k}`} className="flex gap-2 rounded px-2 py-1 text-[13px] italic text-slate-300">
                        <span className="w-8 shrink-0" />
                        <Mic className={`mt-0.5 h-3 w-3 shrink-0 ${l.who === 'pbp' ? 'text-amber-300/80' : 'text-sky-300/80'}`} />
                        <span><span className={`mr-1 not-italic text-[10.5px] font-semibold ${l.who === 'pbp' ? 'text-amber-300/80' : 'text-sky-300/80'}`}>{COMMENTATORS[l.who].split(' ')[0]}:</span>{l.text}</span>
                      </li>
                    ))}
                    <li className={`flex gap-2 rounded border-l-2 px-2 py-1.5 text-sm ${EVENT_STYLE[e.type] || 'border-l-slate-700 text-slate-400'}`}>
                      <span className="w-8 shrink-0 text-right text-xs font-bold tabular-nums text-slate-500">{e.minute}'</span>
                      {e.side && <ClubDot color={match.kits[e.side].primary} size="mt-1 h-2.5 w-2.5" />}
                      <span>{e.text}</span>
                    </li>
                  </React.Fragment>
                ))}
              </ul>
            )}
            {panel === 'Tweaks' && lu && <TacticalTweaksPanel match={match} side={side} commit={commit} matchRef={matchRef} active={tweaks} setActive={setTweaks} />}
            {panel === 'Tactics' && lu && (
              <div className="space-y-4 p-4">
                {[['Formation', 'formation', Object.keys(FORMATIONS)], ['Mentality', 'mentality', Object.keys(MENTALITY)], ['Pressing', 'pressing', Object.keys(PRESSING)]].map(([label, key, opts]) => (
                  <div key={key}>
                    <div className="mb-1.5 text-xs font-semibold uppercase tracking-wider text-slate-400">{label}</div>
                    <Segmented size="sm" options={opts} value={lu[key]} onChange={(val) => commit(setMatchTactics(matchRef.current, side, { [key]: val }))} />
                  </div>
                ))}
                {Object.entries(INSTRUCTIONS).map(([key, def]) => (
                  <div key={key}>
                    <div className="mb-1.5 text-xs font-semibold uppercase tracking-wider text-slate-400">{def.label}</div>
                    <Segmented size="sm" options={Object.keys(def.options)} value={instrOf(lu)[key]} onChange={(val) => commit(setMatchTactics(matchRef.current, side, { instr: { [key]: val } }))} />
                  </div>
                ))}
                <p className="text-[11px] text-slate-500">Changes apply from the next minute and only affect this match.</p>
              </div>
            )}
            {panel === 'Ratings' && <RatingsPanel match={match} view={view} />}
            {panel === 'Subs' && lu && (
              <div className="flex-1 space-y-3 overflow-y-auto p-4">
                <div className="text-xs text-slate-400">Substitutions used: <span className="font-semibold text-slate-100">{lu.subsUsed}/{CONFIG.MAX_SUBS}</span></div>
                <select value={subOut} onChange={(e) => setSubOut(e.target.value)} className="w-full rounded-md border border-slate-700 bg-slate-950 px-2 py-1.5 text-sm">
                  <option value="">Player off…</option>
                  {onPitch.map((c) => <option key={c.pid} value={c.pid}>{`${match.playerInfo[c.pid].number}. ${match.playerInfo[c.pid].name} (${FORMATIONS[lu.formation][c.i].label}) — fit ${Math.round(match.fitness[c.pid])}, rtg ${(view.ratings[c.pid] ?? 6.5).toFixed(1)}`}</option>)}
                </select>
                <select value={subIn} onChange={(e) => setSubIn(e.target.value)} className="w-full rounded-md border border-slate-700 bg-slate-950 px-2 py-1.5 text-sm">
                  <option value="">Player on…</option>
                  {lu.bench.map((pid) => <option key={pid} value={pid}>{`${match.playerInfo[pid].number}. ${match.playerInfo[pid].name} — ${match.playerInfo[pid].dpos || match.playerInfo[pid].position} ${match.playerInfo[pid].ovr}`}</option>)}
                </select>
                <Btn variant="primary" className="w-full" disabled={!subOut || !subIn || lu.subsUsed >= CONFIG.MAX_SUBS || match.phase === 'ft'} onClick={doSub}><Repeat className="h-4 w-4" /> Make substitution</Btn>
                <div className="space-y-1.5 border-t border-slate-800 pt-3">
                  {onPitch.map((c) => (
                    <div key={c.pid} className="flex items-center gap-2 text-sm">
                      <span className="w-9 text-[11px] font-bold text-slate-400">{FORMATIONS[lu.formation][c.i].label}</span>
                      <span className="flex-1 truncate">{match.playerInfo[c.pid].short}</span>
                      <MatchRating value={view.ratings[c.pid]} />
                      <FitnessBar value={match.fitness[c.pid]} />
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
