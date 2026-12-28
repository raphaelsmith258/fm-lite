// FM-Lite · ui/screens/Trophies.jsx — Trophy Cabinet: every trophy you've won as a manager, plus achievements with
// tiers, categories and progress (2.55). See ARCHITECTURE.md.
import { ArrowUp, Award, Lock, Trophy } from 'lucide-react';
import React, { useMemo, useState } from 'react';
import { ACHIEVEMENTS } from '../../game/systems/fun.js';
import { gameDate } from '../../game/utils.js';
import { TrophyArt } from '../moments/MomentScene.jsx';
import { ACH_ICONS } from '../panels/Features.jsx';
import { Panel, Segmented } from '../primitives.jsx';

export const TIERS = {
  bronze: { label: 'Bronze', points: 10, ring: 'ring-orange-400/60', bg: 'from-orange-700/40 to-orange-900/20', icon: 'bg-gradient-to-b from-orange-300 to-orange-600 text-orange-950', text: 'text-orange-200' },
  silver: { label: 'Silver', points: 25, ring: 'ring-slate-300/60', bg: 'from-slate-400/30 to-slate-700/20', icon: 'bg-gradient-to-b from-slate-100 to-slate-400 text-slate-900', text: 'text-slate-100' },
  gold: { label: 'Gold', points: 50, ring: 'ring-amber-300/70', bg: 'from-amber-500/35 to-amber-800/20', icon: 'bg-gradient-to-b from-amber-200 to-amber-500 text-amber-950', text: 'text-amber-100' },
  platinum: { label: 'Platinum', points: 100, ring: 'ring-cyan-200/70', bg: 'from-cyan-300/30 to-indigo-700/25', icon: 'bg-gradient-to-b from-cyan-100 to-indigo-300 text-indigo-950', text: 'text-cyan-100' },
};
const CATS = { All: null, Matches: 'matches', Seasons: 'seasons', Trophies: 'trophies', Transfers: 'transfers', Squad: 'squad', Career: 'career' };
export const tierOf = (a) => TIERS[a.tier] || TIERS.bronze;

/** Progress towards an achievement, where it can be counted: [now, target]. */
function progressFor(state, id) {
  const m = state.manager || {};
  const ach = state.achievements || {};
  const games = ach.games || 0;
  const club = state.clubs[state.userClubId];
  const lg = state.fixtures.filter((f) => f.result && (f.homeId === club.id || f.awayId === club.id)).sort((a, b) => b.day - a.day);
  const us = (f) => (f.homeId === club.id ? f.result.home : f.result.away);
  const them = (f) => (f.homeId === club.id ? f.result.away : f.result.home);
  let wins = 0; for (const f of lg) { if (us(f) > them(f)) wins += 1; else break; }
  let unb = 0; for (const f of lg) { if (us(f) >= them(f)) unb += 1; else break; }
  const cs = lg.filter((f) => them(f) === 0).length;
  const goals = lg.reduce((t, f) => t + us(f), 0);
  const stint = (m.stints || []).find((s) => s.clubId === club.id && s.toSeason === null);
  const map = {
    centurion: [games, 100], veteran: [games, 300], legend: [games, 600],
    winStreak: [wins, 5], unstoppable: [wins, 10], unbeaten: [unb, 10],
    brickWall: [cs, 10], ironCurtain: [cs, 20], goalMachine: [goals, 90],
    dynasty: [(ach.titles || []).length, 5], silverware10: [(m.rec && m.rec.trophies) || 0, 10],
    journeyman: [new Set((m.stints || []).map((s) => s.clubId)).size, 3],
    worldClass: [Math.round(m.reputation || 0), 90],
    loyal: [stint ? state.calendar.season - stint.fromSeason + 1 : 0, 5],
  };
  return map[id] || null;
}

/** Trophies from the manager's stints: "Premier League champions (S1)" and so on. */
function honoursOf(state) {
  const out = [];
  ((state.manager && state.manager.stints) || []).forEach((st) => {
    (st.honours || []).forEach((h) => {
      const season = Number((h.match(/\(S(\d+)\)/) || [])[1] || 0);
      const name = h.replace(/\s*\(S\d+\)\s*$/, '');
      const kind = /^Promoted/.test(name) ? 'promotion' : /champions?$/i.test(name) ? 'league' : 'cup';
      out.push({ name, season, club: st.club, clubId: st.clubId, kind });
    });
  });
  return out.sort((a, b) => b.season - a.season || (a.kind === 'league' ? -1 : 1));
}

function Shelf({ honours, state }) {
  if (!honours.length) {
    return (
      <div className="rounded-xl bg-gradient-to-b from-amber-900/20 to-transparent px-4 py-8 text-center">
        <div className="mx-auto w-16 opacity-30 grayscale"><TrophyArt className="h-20 w-16" /></div>
        <p className="mt-3 text-sm text-slate-400">The cabinet's empty for now. Win something and it'll take pride of place here.</p>
      </div>
    );
  }
  const rows = [];
  for (let i = 0; i < honours.length; i += 6) rows.push(honours.slice(i, i + 6));
  return (
    <div className="space-y-5">
      {rows.map((row, r) => (
        <div key={r}>
          <div className="grid grid-cols-3 gap-3 px-2 sm:grid-cols-6">
            {row.map((h, i) => {
              const c = state.clubs[h.clubId];
              return (
                <div key={`${h.name}${h.season}${i}`} className="flex flex-col items-center text-center" title={`${h.name} · Season ${h.season} · ${h.club}`}>
                  {h.kind === 'promotion' ? (
                    <span className="flex h-20 items-end"><span className="flex h-14 w-14 items-center justify-center rounded-full bg-gradient-to-b from-emerald-300 to-emerald-600 text-emerald-950 shadow-[0_6px_20px_-6px_rgba(16,185,129,0.8)] ring-4 ring-emerald-900/50"><ArrowUp className="h-7 w-7" /></span></span>
                  ) : <TrophyArt big={h.kind === 'league'} className={h.kind === 'league' ? 'h-20 w-16 drop-shadow-[0_8px_16px_rgba(251,191,36,0.35)]' : 'h-[72px] w-14 drop-shadow-[0_8px_16px_rgba(251,191,36,0.3)]'} />}
                  <span className="mt-1.5 line-clamp-2 text-[11.5px] font-semibold leading-tight text-slate-100">{h.name}</span>
                  <span className="text-[10.5px] text-slate-500">S{h.season} · {c ? c.short : h.club}</span>
                </div>
              );
            })}
          </div>
          <div className="mt-1 h-3 rounded-sm bg-gradient-to-b from-amber-800 to-amber-950 shadow-[0_8px_14px_-6px_rgba(0,0,0,0.8)]" />
        </div>
      ))}
    </div>
  );
}

function AchCard({ a, u, prog }) {
  const t = tierOf(a);
  const Icon = ACH_ICONS[a.icon] || Trophy;
  const pct = prog ? Math.min(100, (prog[0] / prog[1]) * 100) : 0;
  return (
    <div className={`flex gap-3 rounded-xl p-3 ring-1 ${u ? `bg-gradient-to-br ${t.bg} ${t.ring}` : 'bg-white/[0.03] ring-white/[0.07]'}`} data-testid="ach-card">
      <span className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full ${u ? `${t.icon} shadow-lg` : 'bg-slate-800 text-slate-500'}`}>{u ? <Icon className="h-5 w-5" /> : <Lock className="h-4 w-4" />}</span>
      <div className="min-w-0 flex-1">
        <div className="flex items-center justify-between gap-2">
          <span className={`truncate text-sm font-bold ${u ? t.text : 'text-slate-300'}`}>{a.title}</span>
          <span className={`shrink-0 text-[10px] font-bold uppercase tracking-wider ${u ? t.text : 'text-slate-500'}`}>{t.label}</span>
        </div>
        <div className="text-[12px] leading-snug text-slate-400">{a.desc}</div>
        {u && <div className="mt-1 text-[10.5px] text-slate-500">{u.club} · {gameDate(u.season, u.day)}</div>}
        {!u && prog && (
          <div className="mt-1.5 flex items-center gap-2">
            <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-white/[0.06]"><div className="h-full rounded-full bg-emerald-400" style={{ width: `${pct}%` }} /></div>
            <span className="text-[10.5px] tabular-nums text-slate-400">{Math.min(prog[0], prog[1])}/{prog[1]}</span>
          </div>
        )}
      </div>
    </div>
  );
}

export function TrophiesTab({ state }) {
  const unlocked = (state.achievements && state.achievements.unlocked) || {};
  const [cat, setCat] = useState('All');
  const [show, setShow] = useState('All');
  const honours = useMemo(() => honoursOf(state), [state]);
  const n = Object.keys(unlocked).length;
  const points = ACHIEVEMENTS.reduce((t, a) => t + (unlocked[a.id] ? tierOf(a).points : 0), 0);
  const maxPoints = ACHIEVEMENTS.reduce((t, a) => t + tierOf(a).points, 0);
  const trophies = honours.filter((h) => h.kind !== 'promotion').length;
  const list = ACHIEVEMENTS.filter((a) => (!CATS[cat] || a.cat === CATS[cat]) && (show === 'All' || (show === 'Unlocked' ? unlocked[a.id] : !unlocked[a.id])))
    .sort((a, b) => (unlocked[b.id] ? 1 : 0) - (unlocked[a.id] ? 1 : 0));
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {[['Trophies', trophies, 'text-amber-200'], ['Promotions', honours.length - trophies, 'text-emerald-200'], ['Achievements', `${n}/${ACHIEVEMENTS.length}`, 'text-white'], ['Points', `${points}/${maxPoints}`, 'text-cyan-100']].map(([l, v, c]) => (
          <div key={l} className="rounded-xl bg-white/[0.04] p-3 ring-1 ring-white/[0.07]"><div className="text-[10.5px] font-semibold uppercase tracking-wider text-slate-400">{l}</div><div className={`mt-0.5 text-2xl font-black tabular-nums ${c}`}>{v}</div></div>
        ))}
      </div>
      <Panel title="Trophy cabinet" icon={Trophy} bodyClass="p-4" className="bg-[radial-gradient(ellipse_at_50%_0%,rgba(251,191,36,0.08),transparent_60%)]">
        <Shelf honours={honours} state={state} />
      </Panel>
      <Panel title={`Achievements · ${Math.round((n / ACHIEVEMENTS.length) * 100)}% complete`} icon={Award}
        right={<div className="flex flex-wrap gap-1.5"><Segmented size="sm" options={Object.keys(CATS)} value={cat} onChange={setCat} /><Segmented size="sm" options={['All', 'Unlocked', 'Locked']} value={show} onChange={setShow} /></div>}>
        <div className="mb-3 h-2 overflow-hidden rounded-full bg-white/[0.06]"><div className="h-full rounded-full bg-gradient-to-r from-amber-400 to-cyan-300" style={{ width: `${(points / maxPoints) * 100}%` }} /></div>
        <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
          {list.map((a) => <AchCard key={a.id} a={a} u={unlocked[a.id]} prog={unlocked[a.id] ? null : progressFor(state, a.id)} />)}
        </div>
        {!list.length && <p className="py-6 text-center text-sm text-slate-400">Nothing here yet.</p>}
      </Panel>
    </div>
  );
}

