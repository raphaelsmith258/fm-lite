// FM-Lite · ui/screens/Tactics.jsx (split from FootballManager.jsx; see ARCHITECTURE.md)
import { chemFactor, clubChemistry } from '../../game/chemistry.js';
import { SecondTeamBar } from '../panels/SecondTeam.jsx';
import { showAttr, showVal } from '../attrDisplay.js';
import { FORMATION_HELP, TACTIC_HELP } from '../../game/tacticsHelp.js';
import { AssistantPanel } from '../panels/Assistant.jsx';
import { MatchPlansPanel, StylesPanel, TacticSlotsPanel } from '../panels/TacticsExtras.jsx';
import { FK_ROUTINES, dposLabel } from '../../game/engine/tactics.js';
import { AlertTriangle, Flag, Gauge, Repeat, Shield, Target, Telescope, Users, X } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { CONFIG, FORMATIONS, MENTALITY, PRESSING, sharpOf } from '../../game/config.js';
import { AI, ATTRS, attrTile, attrTone, roleRating } from '../../game/engine/match.js';
import { CORNER_ROUTINES, DPOS, DUTY_NAMES, INSTRUCTIONS, INSTRUCTION_PHASES, PI_DEFS, PI_KEYS, ROLES, ROLE_META, SP_FORWARD, SP_MARKING, SP_TAKER_KEY, WIDE_LABELS, aerialOf, dposFamiliarity, famLabel, instrOf, likelyXI, piCount, piOf, piSuits, positionFactor, roleTag, rolesForDpos, slotDpos, slotDuty, slotRatingFor, slotRole, spOf, spSkill } from '../../game/engine/tactics.js';
import { getNextUserFixture, getSquad, getUserClub, isKnown } from '../../game/selectors.js';
import { sortByPosition, surname } from '../../game/utils.js';
import { OppositionReport } from '../match/Match.jsx';
import { PlayerName } from '../panels/Features.jsx';
import { Btn, MoraleBadge, POS_STYLE, Panel, PlayerStars, PosBadge, SharpnessBadge, SuitabilityRing, starReference, InfoTip } from '../primitives.jsx';
import { TacticalEffectivenessBar } from '../shell/App.jsx';



/* ---------- tactics ---------- */

export function PlayerSelect({ value, squad, onChange, lineupSet, benchSet, role, slot, roleId }) {
  return (
    <select value={value || ''} onChange={(e) => onChange(e.target.value || null)}
      className="w-full rounded-md border border-slate-700 bg-slate-950 px-2 py-1.5 text-sm text-slate-100 focus:border-emerald-500 focus:outline-none">
      <option value="">— Empty —</option>
      {squad.map((p) => {
        const tag = p.injuryDays > 0 ? ' · INJ' : lineupSet.has(p.id) && p.id !== value ? ' · XI' : benchSet.has(p.id) && p.id !== value ? ' · SUB' : '';
        let fit = role && role !== p.position ? ` → ${role} ${roleRating(p, role)} ⚠` : '';
        if (slot) {
          const f = dposFamiliarity(p, slotDpos(slot));
          fit = ` → ${Math.round(slotRatingFor(p, slot, roleId))} here${f < 0.97 ? ' ⚠' : ''}`;
        }
        return <option key={p.id} value={p.id}>{`${p.number}. ${p.name} — ${(p.dpos ? dposLabel(p.dpos) : p.position)}${p.dalt && p.dalt.length ? `/${p.dalt.map(dposLabel).join('/')}` : ''} ${p.ovr} (fit ${Math.round(p.fitness)})${tag}${fit}`}</option>;
      })}
    </select>
  );
}

export function MiniPitch({ formation, lineup, byId }) {
  const slots = FORMATIONS[formation];
  return (
    <div className="relative mx-auto aspect-[68/92] w-full max-w-[300px] overflow-hidden rounded-lg border border-emerald-900 bg-gradient-to-b from-emerald-800 to-emerald-900">
      <div className="absolute inset-x-0 top-1/2 h-px bg-white/30" />
      <div className="absolute left-1/2 top-1/2 h-16 w-16 -translate-x-1/2 -translate-y-1/2 rounded-full border border-white/30" />
      <div className="absolute bottom-0 left-1/2 h-[16%] w-[58%] -translate-x-1/2 border border-b-0 border-white/30" />
      <div className="absolute left-1/2 top-0 h-[16%] w-[58%] -translate-x-1/2 border border-t-0 border-white/30" />
      {slots.map((slot, i) => {
        const p = byId[lineup[i]];
        const bad = !p || p.injuryDays > 0;
        const off = p && positionFactor(p.position, slot.role) < 1;
        return (
          <div key={i} className="absolute flex -translate-x-1/2 -translate-y-1/2 flex-col items-center" style={{ left: `${slot.y * 100}%`, top: `${7 + (1 - slot.x / 0.8) * 85}%` }}>
            <span className={`flex h-7 w-7 items-center justify-center rounded-full text-[11px] font-bold ring-2 ${bad ? 'bg-rose-600 text-white ring-rose-300' : off ? 'bg-amber-400 text-slate-950 ring-amber-200' : 'bg-slate-100 text-slate-900 ring-emerald-300'}`}>
              {p ? p.number : '?'}
            </span>
            <span className="mt-0.5 max-w-[70px] truncate rounded bg-slate-950/70 px-1 text-[10px] text-slate-100">{p ? surname(p.name) : slot.label}</span>
          </div>
        );
      })}
    </div>
  );
}

/* ---------- tactics screen ---------- */

/** Pairs of formation slots that play next to each other (for partnership lines). */
export function neighbourPairs(formation) {
  const slots = FORMATIONS[formation];
  const pairs = [];
  slots.forEach((a, i) => {
    slots.forEach((b, j) => {
      if (j <= i || a.role === 'GK' || b.role === 'GK') return;
      const dx = (a.x - b.x) * 1.5; // depth counts a bit more than width on a real pitch
      const dy = a.y - b.y;
      if (Math.sqrt(dx * dx + dy * dy) < 0.33) pairs.push([i, j]);
    });
  });
  return pairs;
}

/**
 * How well two neighbouring players combine: shared nationality, both playing regularly, both comfortable in their
 * slots, both happy, and being of a similar age. 0–6.
 */
export function partnership(p, q, slotP, slotQ) {
  if (!p || !q) return 0;
  let sc = 0;
  if (p.nation && p.nation === q.nation) sc += 2;
  if (p.stats.apps >= 6 && q.stats.apps >= 6) sc += 1;
  if (dposFamiliarity(p, slotDpos(slotP)) >= 0.97 && dposFamiliarity(q, slotDpos(slotQ)) >= 0.97) sc += 1;
  if (p.morale >= 65 && q.morale >= 65) sc += 1;
  if (Math.abs(p.age - q.age) <= 3) sc += 1;
  return sc;
}

/** 2.57: team chemistry under the pitch, unit by unit, with the newest partnerships. */
function ChemistrySummary({ chem, state }) {
  if (!chem || !chem.pairs.length) return null;
  const tone = (v) => (v >= 75 ? 'text-emerald-300' : v >= 45 ? 'text-amber-300' : 'text-rose-300');
  const fx = (v) => { const f = (chemFactor(v) - 1) * 100; return `${f >= 0 ? '+' : ''}${f.toFixed(1)}%`; };
  const weak = chem.pairs.filter((p) => p.v < 60).sort((a, b) => a.v - b.v).slice(0, 3);
  const nm = (id) => (state.players[id] ? surname(state.players[id].name) : '?');
  return (
    <div className="mt-2 rounded-xl bg-white/[0.03] p-2.5 ring-1 ring-white/[0.06]" data-testid="chemistry">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[12px]">
        <span className="font-semibold text-slate-200">Chemistry <span className={`text-base font-black tabular-nums ${tone(chem.overall)}`}>{Math.round(chem.overall)}</span></span>
        {[['Defence', chem.def], ['Midfield', chem.mid], ['Attack', chem.att]].map(([l, v]) => (
          <span key={l} className="text-slate-400" title={`Effect on ${l.toLowerCase()} in matches`}>{l} <span className={`font-bold tabular-nums ${tone(v)}`}>{Math.round(v)}</span> <span className="text-[10.5px] text-slate-500">{fx(v)}</span></span>
        ))}
      </div>
      {weak.length > 0 && <div className="mt-1 text-[11px] text-slate-400">Newest partnerships: {weak.map((p) => `${nm(p.a)} & ${nm(p.b)} (${Math.round(p.v)})`).join(' · ')}. They grow with every game played side by side.</div>}
    </div>
  );
}

/** Where a formation slot sits on a vertical pitch (attacking upwards), in %. */
export const pitchPos = (slot) => ({ left: slot.y * 100, top: 6 + (1 - slot.x / 0.8) * 84 });

export function TacticsPitch({ t, club, byId, selected, onSelect, onDropTo, chem }) {
  const slots = FORMATIONS[t.formation];
  const lineup = slots.map((_, i) => t.lineup[i] || null);
  // 2.57: real partnerships (the same links the match engine uses).
  const links = chem ? chem.pairs : [];
  const [over, setOver] = useState(null);
  const shirt = club.primary;
  const ink = club.secondary;
  return (
    <div className="relative mx-auto w-full overflow-hidden rounded-xl border border-emerald-950 shadow-inner" style={{ aspectRatio: '68 / 100', maxHeight: '78vh',
      background: 'repeating-linear-gradient(180deg, #166534 0 7.14%, #15803d 7.14% 14.28%)' }}>
      {/* markings */}
      <svg viewBox="0 0 68 100" preserveAspectRatio="none" className="pointer-events-none absolute inset-0 h-full w-full">
        <g fill="none" stroke="rgba(255,255,255,0.55)" strokeWidth="0.35">
          <rect x="2" y="2" width="64" height="96" />
          <line x1="2" y1="50" x2="66" y2="50" />
          <circle cx="34" cy="50" r="8" />
          <rect x="14" y="2" width="40" height="15" /><rect x="24.5" y="2" width="19" height="5.5" />
          <rect x="14" y="83" width="40" height="15" /><rect x="24.5" y="92.5" width="19" height="5.5" />
          <path d="M 27.5 17 A 8 8 0 0 0 40.5 17" /><path d="M 27.5 83 A 8 8 0 0 1 40.5 83" />
        </g>
        <g fill="rgba(255,255,255,0.6)"><circle cx="34" cy="50" r="0.5" /><circle cx="34" cy="12" r="0.45" /><circle cx="34" cy="88" r="0.45" /></g>
      </svg>
      {/* partnership lines */}
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="pointer-events-none absolute inset-0 h-full w-full">
        {links.map((l) => {
          const a = pitchPos(slots[l.i]);
          const b = pitchPos(slots[l.j]);
          const tone = l.v >= 75 ? ['#4ade80', 0.85, 0.9, ''] : l.v >= 45 ? ['#fbbf24', 0.8, 0.7, '2 1.2'] : ['#f87171', 0.85, 0.7, '0.8 1'];
          return <line key={`${l.i}-${l.j}`} x1={a.left} y1={a.top} x2={b.left} y2={b.top} stroke={tone[0]} strokeOpacity={tone[1]} strokeWidth={tone[2]} strokeDasharray={tone[3]} />;
        })}
      </svg>
      {/* players */}
      {slots.map((slot, i) => {
        const p = byId[lineup[i]];
        const pos = pitchPos(slot);
        const fam = p ? dposFamiliarity(p, slotDpos(slot)) : 0;
        const ring = !p || p.injuryDays > 0 ? 'ring-rose-500' : fam >= 0.97 ? 'ring-emerald-300' : fam >= 0.89 ? 'ring-amber-400' : 'ring-orange-500';
        const isSel = selected && selected.kind === 'slot' && selected.index === i;
        const fit = p ? Math.round(p.fitness) : 0;
        return (
          <div key={i} className="absolute -translate-x-1/2 -translate-y-1/2" style={{ left: `${pos.left}%`, top: `${pos.top}%`, zIndex: isSel ? 20 : 10 }}>
            <button type="button" draggable={!!p}
              onDragStart={(e) => { e.dataTransfer.setData('text/plain', JSON.stringify({ kind: 'slot', index: i, pid: p ? p.id : null })); e.dataTransfer.effectAllowed = 'move'; }}
              onDragOver={(e) => { e.preventDefault(); setOver(i); }} onDragLeave={() => setOver(null)}
              onDrop={(e) => { e.preventDefault(); setOver(null); try { onDropTo({ kind: 'slot', index: i }, JSON.parse(e.dataTransfer.getData('text/plain'))); } catch (err) { /* not a player drag */ } }}
              onClick={() => onSelect({ kind: 'slot', index: i })}
              className={`group flex w-[86px] flex-col items-center rounded-lg p-0.5 transition ${isSel ? 'bg-white/20' : over === i ? 'bg-emerald-300/30' : 'hover:bg-white/10'}`}>
              <span className={`relative flex h-9 w-9 items-center justify-center rounded-full text-sm font-black shadow-md ring-2 ${ring} ${isSel ? 'ring-offset-2 ring-offset-emerald-700' : ''}`}
                style={{ backgroundColor: p ? shirt : 'rgba(15,23,42,0.6)', color: ink }}>
                {p ? p.number : '+'}
                {p && p.id === t.captain && <span className="absolute -right-1 -top-1 flex h-3.5 w-3.5 items-center justify-center rounded-full bg-amber-400 text-[8px] font-black text-slate-950">C</span>}
                {p && piCount(t, p.id) > 0 && <span title="Has player instructions" className="absolute -bottom-1 -right-1 flex h-3.5 min-w-[14px] items-center justify-center rounded-full bg-violet-500 px-0.5 text-[7px] font-black text-white">PI</span>}
                {p && sharpOf(p) < 55 && <span title={`Rusty: ${Math.round(sharpOf(p))}% match sharpness`} className="absolute -left-1 -top-1 flex h-3.5 w-3.5 items-center justify-center rounded-full bg-rose-500 text-[8px] font-black text-white">R</span>}
              </span>
              <span className="mt-0.5 max-w-full truncate rounded bg-slate-950/75 px-1 text-[11px] font-semibold leading-4 text-white">{p ? surname(p.name) : slot.label}</span>
              <span className="mt-px rounded bg-slate-950/55 px-1 text-[9px] font-bold leading-3 tracking-wide text-emerald-200">{roleTag(t, i)}</span>
              {p && (
                <span className="mt-0.5 h-1 w-10 overflow-hidden rounded-full bg-slate-950/60">
                  <span className={`block h-full ${fit >= 85 ? 'bg-emerald-400' : fit >= 70 ? 'bg-lime-400' : fit >= 55 ? 'bg-amber-400' : 'bg-rose-500'}`} style={{ width: `${fit}%` }} />
                </span>
              )}
            </button>
          </div>
        );
      })}
    </div>
  );
}

/** Drawer for the selected slot or substitute: choose the player, role and duty. */
/** Player instructions for one player (in the tactics drawer). */
export function PlayerInstructionsPanel({ state, t, p, slot, dispatch }) {
  const x = piOf(t, p.id);
  const nextFx = getNextUserFixture(state);
  const oppId = nextFx ? (nextFx.homeId === state.userClubId ? nextFx.awayId : nextFx.homeId) : null;
  const targets = useMemo(() => (oppId ? likelyXI(state, oppId).rows.filter((r) => r.role !== 'GK').sort((a, b) => b.rating - a.rating) : []), [state, oppId]);
  const markTarget = x.mark ? state.players[x.mark] : null;
  const set = (key, value) => dispatch({ type: 'SET_PLAYER_INSTRUCTION', payload: { playerId: p.id, key, value } });
  const keys = PI_KEYS.filter((k) => !PI_DEFS[k].wideOnly || WIDE_LABELS.has(slot.label));
  const n = piCount(t, p.id);
  return (
    <div>
      <div className="mb-1 flex items-center justify-between">
        <span className="flex items-center text-[11px] font-semibold uppercase tracking-wider text-slate-400">Player instructions{n ? ` · ${n}` : ''}<InfoTip {...TACTIC_HELP.playerInstructions} /></span>
        {n > 0 && <button type="button" className="text-[11px] text-slate-400 hover:text-slate-100" onClick={() => set('clear', null)}>Reset</button>}
      </div>
      <div className="space-y-1.5">
        {keys.map((k) => {
          const def = PI_DEFS[k];
          const cur = x[k] || 'Normal';
          const suit = piSuits(p, k, cur);
          return (
            <div key={k}>
              <div className="flex items-center justify-between text-[11px] text-slate-400">
                <span className="flex items-center">{def.label}<InfoTip title={def.label} text={`Leans on his ${ATTRS[AI[def.attr]][1].toLowerCase()}.`} options={{ Normal: 'His role decides.', ...def.hint }} current={cur} /></span>
                <span className="tabular-nums">{ATTRS[AI[def.attr]][1]} <span className={`font-bold ${attrTone(p.at ? p.at[AI[def.attr]] : 10)}`}>{p.at ? showAttr(p, AI[def.attr]) : '?'}</span></span>
              </div>
              <div className="mt-0.5 flex gap-0.5 rounded-md border border-slate-700 bg-slate-950/60 p-0.5">
                {def.options.map((o) => (
                  <button key={o} type="button" onClick={() => set(k, o)}
                    className={`flex-1 rounded px-1 py-0.5 text-[11px] font-medium ${cur === o ? (o === 'Normal' ? 'bg-slate-600 text-white' : 'bg-violet-500 text-white') : 'text-slate-300 hover:bg-slate-800'}`}>{o}</button>
                ))}
              </div>
              {cur !== 'Normal' && <p className={`mt-0.5 text-[10px] leading-snug ${suit === 'poor' ? 'text-amber-300' : 'text-slate-500'}`}>{suit === 'poor' ? `⚠ His ${ATTRS[AI[def.attr]][1].toLowerCase()} is weak, so this may backfire. ` : suit === 'good' ? '✓ Suits him. ' : ''}{def.hint[cur]}</p>}
            </div>
          );
        })}
        <div>
          <div className="flex items-center justify-between text-[11px] text-slate-400">
            <span>Tight-mark{oppId ? ` (vs ${state.clubs[oppId].short})` : ''}</span>
            <span>Marking <span className={`font-bold ${attrTone(p.at ? p.at[AI.marking] : 10)}`}>{p.at ? showAttr(p, AI.marking) : '?'}</span></span>
          </div>
          <select value={x.mark || ''} onChange={(e) => set('mark', e.target.value || null)}
            className="mt-0.5 w-full rounded-md border border-slate-700 bg-slate-950 px-2 py-1 text-xs text-slate-100">
            <option value="">Nobody (zonal duties)</option>
            {markTarget && !targets.some((r) => r.p.id === markTarget.id) && <option value={markTarget.id}>{markTarget.name} (not in their likely XI)</option>}
            {targets.map((r) => <option key={r.p.id} value={r.p.id}>{r.p.name} — {r.label}{isKnown(state, r.p) ? ` · ${r.p.ovr}` : ''}</option>)}
          </select>
          {x.mark && <p className="mt-0.5 text-[10px] leading-snug text-slate-500">Shadows {markTarget ? surname(markTarget.name) : 'him'} all game: he gets fewer and worse shots. Works best with good marking, positioning and pace.</p>}
        </div>
      </div>
    </div>
  );
}

export function TacticsDrawer({ state, t, squad, selected, dispatch, onClose }) {
  const slots = FORMATIONS[t.formation];
  const lineupSet = new Set(t.lineup.filter(Boolean));
  const benchSet = new Set(t.bench);
  if (selected.kind === 'bench') {
    const pid = t.bench[selected.index] || null;
    return (
      <div className="space-y-2 rounded-lg border border-emerald-500/40 bg-emerald-500/5 p-3">
        <div className="flex items-center justify-between"><span className="text-sm font-semibold">Substitute S{selected.index + 1}</span><button type="button" onClick={onClose} className="text-slate-400 hover:text-slate-100"><X className="h-4 w-4" /></button></div>
        <PlayerSelect value={pid} squad={squad} lineupSet={lineupSet} benchSet={benchSet} onChange={(playerId) => dispatch({ type: 'SET_BENCH_SLOT', payload: { index: Math.min(selected.index, t.bench.length), playerId } })} />
      </div>
    );
  }
  const i = selected.index;
  const slot = slots[i];
  const dp = slotDpos(slot);
  const p = state.players[t.lineup[i]];
  const roleId = slotRole(t, i);
  const duty = slotDuty(t, i);
  return (
    <div className="space-y-3 rounded-lg border border-emerald-500/40 bg-emerald-500/5 p-3">
      <div className="flex items-center justify-between gap-2">
        <span className="text-sm font-semibold">{slot.label} · {DPOS[dp].name}</span>
        <button type="button" onClick={onClose} className="text-slate-400 hover:text-slate-100" aria-label="Close drawer"><X className="h-4 w-4" /></button>
      </div>
      <PlayerSelect value={t.lineup[i] || null} squad={squad} role={slot.role} slot={slot} roleId={roleId} lineupSet={lineupSet} benchSet={benchSet}
        onChange={(playerId) => dispatch({ type: 'SET_LINEUP_SLOT', payload: { index: i, playerId } })} />
      {p && <div className="text-xs text-slate-400">{p.name} is <span className="font-semibold text-slate-200">{famLabel(dposFamiliarity(p, dp)).toLowerCase()}</span> as a {DPOS[dp].name.toLowerCase()} and rates <span className="font-semibold text-emerald-300">{Math.round(slotRatingFor(p, slot, roleId))}</span> in this role.</div>}
      <div>
        <div className="mb-1 flex items-center text-[11px] font-semibold uppercase tracking-wider text-slate-400">Role<InfoTip {...TACTIC_HELP.role} /></div>
        <div className="space-y-1">
          {rolesForDpos(dp).map((r) => {
            const rating = p ? Math.round(slotRatingFor(p, slot, r)) : null;
            const on = r === roleId;
            return (
              <button key={r} type="button" onClick={() => dispatch({ type: 'SET_ROLE', payload: { index: i, role: r } })}
                className={`flex w-full items-start gap-2 rounded-md border px-2 py-1.5 text-left ${on ? 'border-emerald-500 bg-emerald-500/10' : 'border-slate-800 hover:border-slate-600'}`}>
                <span className="mt-0.5 w-9 shrink-0 rounded bg-slate-800 px-1 text-center text-[10px] font-bold text-slate-200">{ROLE_META[r].abbr}</span>
                <span className="min-w-0 flex-1"><span className="block text-sm font-medium">{ROLES[r].name}</span><span className="block text-[11px] text-slate-400">{ROLE_META[r].desc}</span></span>
                {rating !== null && <span className={`shrink-0 text-sm font-bold tabular-nums ${rating >= (p.ovr - 1) ? 'text-emerald-300' : rating >= p.ovr - 4 ? 'text-amber-300' : 'text-rose-300'}`}>{rating}</span>}
              </button>
            );
          })}
        </div>
      </div>
      <div>
        <div className="mb-1 flex items-center text-[11px] font-semibold uppercase tracking-wider text-slate-400">Duty<InfoTip {...TACTIC_HELP.duty} labels={DUTY_NAMES} current={duty} /></div>
        <div className="flex gap-1">
          {['De', 'Su', 'At'].map((du) => {
            const allowed = ROLE_META[roleId].duties.includes(du);
            return (
              <button key={du} type="button" disabled={!allowed} onClick={() => dispatch({ type: 'SET_DUTY', payload: { index: i, duty: du } })}
                className={`flex-1 rounded-md border px-2 py-1 text-xs font-semibold ${duty === du ? 'border-emerald-500 bg-emerald-500 text-slate-950' : allowed ? 'border-slate-700 text-slate-300 hover:bg-slate-800' : 'border-slate-800 text-slate-600'}`}>
                {DUTY_NAMES[du]}
              </button>
            );
          })}
        </div>
        <p className="mt-1 text-[11px] text-slate-500">Defend holds position, Attack gets forward and shoots more, Support does a bit of both.</p>
      </div>
      {p && <PlayerInstructionsPanel state={state} t={t} p={p} slot={slot} dispatch={dispatch} />}
    </div>
  );
}

/** Tactics: set-piece takers, corner routine, players forward and how corners are defended. */
export function SetPiecesPanel({ state, dispatch, ui }) {
  const club = getUserClub(state);
  const t = club.tactics;
  const sp = spOf(t);
  const xi = t.lineup.map((id) => state.players[id]).filter((p) => p && p.position !== 'GK');
  const squad = getSquad(state, club.id).filter((p) => p.position !== 'GK');
  const set = (patch) => dispatch({ type: 'SET_SET_PIECES', payload: patch });
  const skill = (p, kind) => spSkill(p.at, kind);
  const best = (kind) => xi.slice().sort((a, b) => skill(b, kind) - skill(a, kind))[0];
  const headers = xi.slice().sort((a, b) => aerialOf(b.at) - aerialOf(a.at)).slice(0, 3);
  const stats = club.spStats && club.spStats.season === state.calendar.season ? club.spStats : null;
  const pill = (active) => `rounded-md px-2 py-1 text-xs font-medium transition ${active ? 'bg-emerald-500 text-slate-950' : 'text-slate-300 hover:bg-slate-800'}`;
  const Row = ({ label, options, value, onChange, desc }) => (
    <div>
      <div className="mb-1 text-[11px] text-slate-400">{label}</div>
      <div className="flex flex-wrap gap-0.5 rounded-lg border border-slate-700 bg-slate-950/60 p-0.5">
        {options.map((o) => <button key={o} type="button" onClick={() => onChange(o)} className={pill(value === o)}>{o}</button>)}
      </div>
      {desc && <p className="mt-1 text-[11px] leading-snug text-slate-500">{desc}</p>}
    </div>
  );
  const TakerSelect = ({ label, kind }) => {
    const key = SP_TAKER_KEY[kind];
    const auto = best(kind);
    const chosen = sp[key] ? state.players[sp[key]] : null;
    const onPitch = !chosen || xi.some((p) => p.id === chosen.id);
    return (
      <label className="block">
        <span className="mb-1 flex items-center justify-between text-[11px] text-slate-400">{label}{chosen && !onPitch && <span className="text-amber-300">not in XI: auto picks</span>}</span>
        <select value={sp[key] || ''} onChange={(e) => set({ [key]: e.target.value || null })}
          className="w-full rounded-md border border-slate-700 bg-slate-950 px-2 py-1.5 text-sm text-slate-100 focus:border-emerald-500 focus:outline-none">
          <option value="">Auto{auto ? ` (${surname(auto.name)} ${showVal(skill(auto, kind))})` : ''}</option>
          {squad.slice().sort((a, b) => skill(b, kind) - skill(a, kind)).map((p) => (
            <option key={p.id} value={p.id}>{p.name} — {showVal(skill(p, kind))}{xi.some((x) => x.id === p.id) ? '' : ' (not in XI)'}</option>
          ))}
        </select>
      </label>
    );
  };
  return (
    <Panel title="Set Pieces" icon={Flag} info={TACTIC_HELP.setPieces} right={stats ? <span className="text-xs text-slate-400">Season: <span className="font-semibold text-emerald-300">{stats.for}</span> scored · <span className="font-semibold text-rose-300">{stats.against}</span> conceded</span> : null}>
      <div className="grid gap-4 md:grid-cols-2">
        <div className="space-y-3">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-emerald-300">Takers</div>
          <TakerSelect label="Corners & wide free kicks (delivery)" kind="corner" />
          <TakerSelect label="Direct free kicks" kind="fk" />
          <TakerSelect label="Penalties" kind="pen" />
          <div>
            <div className="mb-1 text-[11px] text-slate-400">Best in the air (your XI)</div>
            <ul className="space-y-0.5 text-xs">
              {headers.map((p) => (
                <li key={p.id} className="flex items-center gap-2">
                  <PosBadge pos={p.position} dpos={p.dpos} alt={p.dalt} />
                  <span className="min-w-0 flex-1 truncate"><PlayerName p={p} ui={ui} /></span>
                  <span className={`inline-flex w-7 justify-center rounded py-px font-bold tabular-nums ring-1 ${attrTile(Math.round(aerialOf(p.at)))}`}>{showVal(aerialOf(p.at))}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
        <div className="space-y-3">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-emerald-300">Attacking corners</div>
          <Row label="Routine" options={Object.keys(CORNER_ROUTINES)} value={sp.corners} onChange={(v) => set({ corners: v })} desc={CORNER_ROUTINES[sp.corners]} />
          <Row label="Players forward" options={Object.keys(SP_FORWARD)} value={sp.forward} onChange={(v) => set({ forward: v })} desc={SP_FORWARD[sp.forward].desc} />
          <Row label="Free kicks in range" options={Object.keys(FK_ROUTINES)} value={sp.fk || 'Mixed'} onChange={(v) => set({ fk: v })} desc={FK_ROUTINES[sp.fk || 'Mixed'].desc} />
          <div className="text-[11px] font-semibold uppercase tracking-wider text-rose-300">Defending corners</div>
          <Row label="Marking" options={Object.keys(SP_MARKING)} value={sp.marking} onChange={(v) => set({ marking: v })} desc={SP_MARKING[sp.marking]} />
          {stats && <p className="text-[11px] text-slate-500">Corners this season: {stats.corners} won, {stats.cornersAgainst} conceded.</p>}
        </div>
      </div>
    </Panel>
  );
}

export function TacticsTab({ state, dispatch, ui }) {
  // 2.43: leaving the screen while editing the second XI saves it and brings your team back.
  useEffect(() => () => dispatch({ type: 'EDIT_TEAM', payload: { team: 'first' } }), [dispatch]);
  const club = getUserClub(state);
  const t = club.tactics;
  const squad = useMemo(() => getSquad(state, club.id).sort(sortByPosition), [state, club.id]);
  const chem = useMemo(() => clubChemistry(state, club.id, t.formation, FORMATIONS[t.formation].map((_, i) => t.lineup[i] || null)), [state, club.id, t.formation, t.lineup]);
  const byId = useMemo(() => Object.fromEntries(squad.map((p) => [p.id, p])), [squad]);
  const slots = FORMATIONS[t.formation];
  const lineup = slots.map((_, i) => t.lineup[i] || null);
  const lineupSet = new Set(lineup.filter(Boolean));
  const benchSet = new Set(t.bench);
  const [selected, setSelected] = useState(null);
  const warnings = [];
  lineup.forEach((pid, i) => {
    const p = byId[pid];
    if (!p) warnings.push(`${slots[i].label} slot is empty.`);
    else if (p.injuryDays > 0) warnings.push(`${p.name} is injured (${p.injuryDays}d) — he'll be replaced at kick-off.`);
    else if (dposFamiliarity(p, slotDpos(slots[i])) < 0.97) warnings.push(`${p.name} (${(p.dpos ? dposLabel(p.dpos) : p.position)}) is ${famLabel(dposFamiliarity(p, slotDpos(slots[i]))).toLowerCase()} at ${slots[i].label}.`);
    else if (p.fitness < 70) warnings.push(`${p.name} is tired (${Math.round(p.fitness)}% fitness).`);
    if (p && p.injuryDays <= 0 && sharpOf(p) < 55) warnings.push(`${p.name} is rusty (${Math.round(sharpOf(p))}% match sharpness) — he'll play below his best and tire sooner.`);
  });
  const atDuties = slots.filter((sl, i) => sl.role !== 'GK' && lineup[i] && slotDuty(t, i) === 'At').length;
  if (atDuties > 4) warnings.push(`${atDuties} players on Attack duty: you'll create more but be open to counter-attacks (2–4 is balanced).`);
  if (atDuties === 0) warnings.push('Nobody is on Attack duty: you will struggle to create chances.');
  const nextFx = getNextUserFixture(state);
  const setTactic = (patch) => { dispatch({ type: 'SET_TACTICS', payload: patch }); if (patch.formation) setSelected(null); };
  const benchRows = Array.from({ length: CONFIG.BENCH_SIZE }, (_, i) => t.bench[i] || null);
  const reserves = squad.filter((p) => !lineupSet.has(p.id) && !benchSet.has(p.id));
  const fam = typeof t.fam === 'number' ? t.fam : 100;
  const ins = instrOf(t);
  const ratingHere = (i) => { const p = byId[lineup[i]]; return p ? Math.round(slotRatingFor(p, slots[i], slotRole(t, i))) : null; };
  const avgXI = (() => { const r = lineup.map((_, i) => ratingHere(i)).filter((x) => x !== null); return r.length ? Math.round(r.reduce((a, b) => a + b, 0) / r.length) : 0; })();
  const refLevel = useMemo(() => starReference(state), [state]);
  const numbersMode = ui.prefs && ui.prefs.ratingStyle === 'numbers';
  const miniStars = (p) => (numbersMode ? <span className="w-6 text-right text-xs font-bold tabular-nums text-slate-300">{p.ovr}</span> : <PlayerStars state={state} p={p} ui={ui} refLevel={refLevel} size="h-3 w-3" />);

  /** Drag-and-drop: drop a player (from a shirt, the subs or the reserves) onto a shirt or a substitute row. */
  const onDropTo = (target, src) => {
    if (!src || !src.pid) return;
    if (target.kind === 'slot') dispatch({ type: 'SET_LINEUP_SLOT', payload: { index: target.index, playerId: src.pid } });
    else dispatch({ type: 'SET_BENCH_SLOT', payload: { index: Math.min(target.index, t.bench.length), playerId: src.pid } });
  };
  const dragProps = (pid) => ({ draggable: true, onDragStart: (e) => { e.dataTransfer.setData('text/plain', JSON.stringify({ kind: 'player', pid })); e.dataTransfer.effectAllowed = 'move'; } });
  const dropProps = (target) => ({ onDragOver: (e) => e.preventDefault(), onDrop: (e) => { e.preventDefault(); try { onDropTo(target, JSON.parse(e.dataTransfer.getData('text/plain'))); } catch (err) { /* ignore */ } } });
  const pill = (active) => `rounded-md px-2 py-1 text-xs font-medium transition ${active ? 'bg-emerald-500 text-slate-950' : 'text-slate-300 hover:bg-slate-800'}`;
  const OptionRow = ({ label, options, value, onChange, help }) => (
    <div>
      <div className="mb-1 flex items-center text-[11px] text-slate-400">{label}{help && <InfoTip {...help} current={value} />}</div>
      <div className="flex flex-wrap gap-0.5 rounded-lg border border-slate-700 bg-slate-950/60 p-0.5">
        {options.map((o) => <button key={o} type="button" onClick={() => onChange(o)} className={pill(value === o)}>{o}</button>)}
      </div>
    </div>
  );

  return (
    <div className="space-y-4">
    <TacticalEffectivenessBar state={state} ui={ui} />
    <div className="grid gap-4 xl:grid-cols-[minmax(0,25fr)_minmax(0,45fr)_minmax(0,30fr)]">
      {/* ---- left: match plan ---- */}
      <div className="space-y-4">
        <TacticSlotsPanel state={state} dispatch={dispatch} ui={ui} />
        <StylesPanel state={state} dispatch={dispatch} ui={ui} />
        <Panel title="Match Plan" icon={Shield}>
          <div className="space-y-3">
            <label className="block">
              <span className="mb-1 flex items-center text-[11px] text-slate-400">Formation<InfoTip {...TACTIC_HELP.formation} /></span>
              <select value={t.formation} onChange={(e) => setTactic({ formation: e.target.value })} className="w-full rounded-md border border-slate-700 bg-slate-950 px-2 py-1.5 text-sm font-semibold focus:border-emerald-500 focus:outline-none">
                {Object.keys(FORMATIONS).map((f) => <option key={f} value={f}>{f}</option>)}
              </select>
              {FORMATION_HELP[t.formation] && <span className="mt-1 block text-[11px] leading-snug text-slate-500" data-testid="formation-help">{FORMATION_HELP[t.formation]}</span>}
            </label>
            <OptionRow label="Mentality" help={TACTIC_HELP.mentality} options={Object.keys(MENTALITY)} value={t.mentality} onChange={(mentality) => setTactic({ mentality })} />
            {INSTRUCTION_PHASES.map(([phase, title]) => (
              <div key={phase} className="space-y-2 rounded-lg border border-slate-800 p-2.5">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-emerald-300">{title}</div>
                {Object.entries(INSTRUCTIONS).filter(([, def]) => def.phase === phase).map(([key, def]) => (
                  <OptionRow key={key} label={def.label} help={TACTIC_HELP[key]} options={Object.keys(def.options)} value={ins[key]} onChange={(value) => dispatch({ type: 'SET_INSTRUCTION', payload: { key, value } })} />
                ))}
                {phase === 'defence' && <OptionRow label="Pressing" help={TACTIC_HELP.pressing} options={Object.keys(PRESSING)} value={t.pressing} onChange={(pressing) => setTactic({ pressing })} />}
              </div>
            ))}
            <div>
              <div className="mb-1 flex items-center justify-between text-xs"><span className="flex items-center font-semibold uppercase tracking-wider text-slate-400">Tactical familiarity<InfoTip {...TACTIC_HELP.familiarity} /></span><span className="tabular-nums text-slate-300">{Math.round(fam)}%</span></div>
              <div className="h-2 overflow-hidden rounded-full bg-slate-800"><div className={`h-full ${fam >= 80 ? 'bg-emerald-400' : fam >= 55 ? 'bg-amber-400' : 'bg-rose-500'}`} style={{ width: `${fam}%` }} /></div>
              <p className="mt-1 text-[11px] text-slate-500">New ideas take time to learn. Switching back to something the team knows costs nothing. Low familiarity costs up to 7% performance.</p>
            </div>
          </div>
        </Panel>
        <AssistantPanel state={state} dispatch={dispatch} ui={ui} />
        <MatchPlansPanel state={state} dispatch={dispatch} ui={ui} />
        {nextFx && (
          <Panel title="Next opponent" icon={Telescope}>
            <span id="anchor-opposition" className="block scroll-mt-40" />
            <OppositionReport state={state} fixture={nextFx} dispatch={dispatch} ui={ui} compact />
          </Panel>
        )}
        {warnings.length > 0 && (
          <Panel title={`Warnings · ${warnings.length}`} icon={AlertTriangle}>
            <ul className="space-y-1 text-xs text-amber-200">{warnings.map((w) => <li key={w} className="flex gap-1.5"><AlertTriangle className="mt-0.5 h-3 w-3 shrink-0" />{w}</li>)}</ul>
          </Panel>
        )}
      </div>

      {/* ---- centre: pitch ---- */}
      <div className="space-y-4">
      <SecondTeamBar state={state} dispatch={dispatch} />
      <Panel title={`${t.formation} · ${t.mentality}`} icon={Target} right={<span className="text-xs text-slate-400">XI rating <span className="font-bold text-emerald-300">{avgXI}</span></span>}>
        <TacticsPitch t={t} club={club} byId={byId} selected={selected} onSelect={setSelected} onDropTo={onDropTo} chem={chem} />
        <ChemistrySummary chem={chem} state={state} />
        <div className="mt-2 flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-[11px] text-slate-400">
          <span className="flex items-center gap-3">
            <span className="flex items-center gap-1"><span className="inline-block h-0.5 w-5 bg-green-400" /> Strong link</span>
            <span className="flex items-center gap-1"><span className="inline-block h-0.5 w-5 border-t-2 border-dashed border-amber-400" /> Building</span>
            <span className="flex items-center gap-1"><span className="inline-block h-0.5 w-5 border-t-2 border-dotted border-rose-400" /> New</span>
          </span>
          <span className="flex items-center gap-2"><span className="inline-block h-2.5 w-2.5 rounded-full ring-2 ring-emerald-300" /> Natural <span className="inline-block h-2.5 w-2.5 rounded-full ring-2 ring-amber-400" /> Unconvincing <span className="inline-block h-2.5 w-2.5 rounded-full ring-2 ring-rose-500" /> Injured/empty</span>
        </div>
        <p className="mt-1 text-[11px] text-slate-500">Drag a shirt onto another to swap them, or drag a substitute or reserve onto a shirt. Click a shirt to change the player, role and duty. Lines show partnerships: neighbours who have been team-mates longer, and above all played more games side by side, combine better. New links cost a little; strong ones help.</p>
      </Panel>
      <span id="anchor-setpieces" className="block scroll-mt-40" />
      <SetPiecesPanel state={state} dispatch={dispatch} ui={ui} />
      </div>

      {/* ---- right: selection ---- */}
      <div className="space-y-4">
        {selected && <TacticsDrawer state={state} t={t} squad={squad} selected={selected} dispatch={dispatch} onClose={() => setSelected(null)} />}
        <Panel title="Starting XI" icon={Users} bodyClass="p-1.5" right={<Btn size="sm" onClick={() => { dispatch({ type: 'AUTO_PICK' }); setSelected(null); }}><Gauge className="h-4 w-4" /> Auto pick</Btn>}>
          <ul>
            {slots.map((slot, i) => {
              const p = byId[lineup[i]];
              const isSel = selected && selected.kind === 'slot' && selected.index === i;
              const r = ratingHere(i);
              const fam2 = p ? dposFamiliarity(p, slotDpos(slot)) : 0;
              return (
                <li key={i} {...dropProps({ kind: 'slot', index: i })}>
                  <div role="button" tabIndex={0} {...(p ? dragProps(p.id) : {})} onClick={() => setSelected({ kind: 'slot', index: i })} onKeyDown={(e) => { if (e.key === 'Enter') setSelected({ kind: 'slot', index: i }); }}
                    className={`flex cursor-pointer items-center gap-2 rounded-md px-1.5 py-1 text-sm ${isSel ? 'bg-emerald-500/15 ring-1 ring-emerald-500/60' : 'hover:bg-slate-800/60'}`}>
                    <span className={`w-9 shrink-0 rounded px-1 py-0.5 text-center text-[10px] font-bold ${POS_STYLE[slot.role]}`}>{slot.label}</span>
                    <span className="w-5 text-right text-xs tabular-nums text-slate-500">{p ? p.number : ''}</span>
                    <span className={`min-w-0 flex-1 truncate ${p ? '' : 'italic text-slate-500'}`}>{p ? <PlayerName p={p} ui={ui} /> : 'Empty'}</span>
                    {p && <span className="hidden shrink-0 sm:inline-flex">{miniStars(p)}</span>}
                    {p && <SharpnessBadge value={sharpOf(p)} size={14} />}
                    {p && piCount(t, p.id) > 0 && <span title={`${piCount(t, p.id)} player instruction(s)`} className="shrink-0 rounded bg-violet-500/25 px-1 text-[9px] font-bold text-violet-200">PI</span>}
                    <span className="w-12 shrink-0 text-[10px] font-bold text-emerald-200/90">{roleTag(t, i)}</span>
                    {p ? <SuitabilityRing size={22} rating={r} ovr={p.ovr} title={`${ROLES[slotRole(t, i)].name} (${DUTY_NAMES[slotDuty(t, i)]}) at ${slot.label}: ${r} · ${famLabel(fam2)} in the position`} /> : <span className="w-[22px]" />}
                  </div>
                </li>
              );
            })}
          </ul>
        </Panel>
        <Panel title={`Substitutes · ${t.bench.length}/${CONFIG.BENCH_SIZE}`} icon={Repeat} bodyClass="p-1.5">
          <ul>
            {benchRows.map((pid, i) => {
              const p = byId[pid];
              const isSel = selected && selected.kind === 'bench' && selected.index === i;
              return (
                <li key={i} {...dropProps({ kind: 'bench', index: i })}>
                  <div role="button" tabIndex={0} {...(p ? dragProps(p.id) : {})} onClick={() => setSelected({ kind: 'bench', index: i })} onKeyDown={(e) => { if (e.key === 'Enter') setSelected({ kind: 'bench', index: i }); }}
                    className={`flex cursor-pointer items-center gap-2 rounded-md px-1.5 py-1 text-sm ${isSel ? 'bg-emerald-500/15 ring-1 ring-emerald-500/60' : 'hover:bg-slate-800/60'}`}>
                    <span className="w-9 shrink-0 rounded bg-slate-800 px-1 py-0.5 text-center text-[10px] font-bold text-slate-300">S{i + 1}</span>
                    {p ? <PosBadge pos={p.position} dpos={p.dpos} alt={p.dalt} /> : <span className="w-10" />}
                    <span className={`min-w-0 flex-1 truncate ${p ? '' : 'italic text-slate-500'}`}>{p ? <PlayerName p={p} ui={ui} /> : 'Empty'}</span>
                    {p && <MoraleBadge value={p.morale} hideLabel />}
                    {p && <SharpnessBadge value={sharpOf(p)} size={14} />}
                    {p && miniStars(p)}
                  </div>
                </li>
              );
            })}
          </ul>
        </Panel>
        <Panel title={`Reserves · ${reserves.length}`} icon={Users} bodyClass="p-1.5">
          <ul className="max-h-72 overflow-y-auto">
            {reserves.map((p) => (
              <li key={p.id} {...dragProps(p.id)} className="flex cursor-grab items-center gap-2 rounded-md px-1.5 py-1 text-sm hover:bg-slate-800/60" title="Drag onto a shirt or a substitute row">
                <PosBadge pos={p.position} dpos={p.dpos} alt={p.dalt} />
                <span className="min-w-0 flex-1 truncate"><PlayerName p={p} ui={ui} /></span>
                {p.injuryDays > 0 && <span className="text-[10px] font-bold text-rose-300">INJ</span>}
                <MoraleBadge value={p.morale} hideLabel />
                <SharpnessBadge value={sharpOf(p)} size={14} />
                {miniStars(p)}
              </li>
            ))}
            {!reserves.length && <li className="px-2 py-2 text-xs text-slate-500">Everyone is in the XI or on the bench.</li>}
          </ul>
        </Panel>
      </div>
    </div>
    </div>
  );
}
