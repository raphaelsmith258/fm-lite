// FM-Lite · ui/primitives.jsx (split from FootballManager.jsx; see ARCHITECTURE.md)
import { Crest } from './graphics.jsx';
import { attrLegend, showAttr, showVal } from './attrDisplay.js';
import { KNOW, attrRange, knowledgeOf } from '../game/systems/knowledge.js';
import { ArrowDown, ArrowRight, ArrowUp, ArrowUpRight, ChevronsDown, FolderOpen, GitCompare, Upload, X } from 'lucide-react';
import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { POSITIONS, moraleTier, sharpTier } from '../game/config.js';
import { ATTRS, ATTR_GROUPS, ROLE_WEIGHTS, attrTile, attrTone, roleRating } from '../game/engine/match.js';
import { DEFAULT_ROLE, DPOS, ROLES, ROLE_META, dposFamiliarity, roleSlotValue, rolesForDpos, dposLabel } from '../game/engine/tactics.js';
import { estimateRange, getSquad, getUserClub, isKnown } from '../game/selectors.js';
import { clamp, surname } from '../game/utils.js';
import { RatingCell } from './panels/Features.jsx';



/* =============================================================================
   10. UI COMPONENTS
   ========================================================================== */

/* ---------- primitives ---------- */

/** True while the media query matches (e.g. phone widths). False during server rendering. */
export function useMediaQuery(query) {
  const get = () => (typeof window !== 'undefined' && window.matchMedia ? window.matchMedia(query).matches : false);
  const [matches, setMatches] = useState(get);
  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return undefined;
    const mq = window.matchMedia(query);
    const onChange = () => setMatches(mq.matches);
    onChange();
    if (mq.addEventListener) mq.addEventListener('change', onChange); else mq.addListener(onChange);
    return () => { if (mq.removeEventListener) mq.removeEventListener('change', onChange); else mq.removeListener(onChange); };
  }, [query]);
  return matches;
}

/**
 * 2.41: a small (i) that explains a setting. Hover (or tap) to open: a title, a short explanation and, if given,
 * what each option does, with the current one highlighted.
 */
export function InfoTip({ title, text, options, labels = null, current = null, wide = false }) {
  const [pos, setPos] = useState(null); // null = closed; otherwise where to draw the box (fixed, above everything)
  const btn = useRef(null);
  const width = wide ? 384 : 288;
  const show = () => {
    const r = btn.current && btn.current.getBoundingClientRect();
    if (!r) return;
    const left = Math.max(8, Math.min(r.left, window.innerWidth - width - 8));
    const below = window.innerHeight - r.bottom;
    setPos(below > 260 || below > r.top ? { left, top: r.bottom + 6 } : { left, bottom: window.innerHeight - r.top + 6 });
  };
  useEffect(() => {
    if (!pos) return undefined;
    const close = () => setPos(null);
    window.addEventListener('scroll', close, true);
    window.addEventListener('resize', close);
    return () => { window.removeEventListener('scroll', close, true); window.removeEventListener('resize', close); };
  }, [pos]);
  const box = pos && (
    <span role="tooltip" data-testid="infotip" style={{ position: 'fixed', left: pos.left, top: pos.top, bottom: pos.bottom, width, maxWidth: 'calc(100vw - 16px)', zIndex: 1000 }}
      className="pointer-events-none block rounded-xl border border-white/10 bg-slate-900/[0.97] p-3 text-left text-[12px] font-normal normal-case leading-snug tracking-normal text-slate-300 shadow-2xl backdrop-blur">
      <span className="mb-1 block text-[12.5px] font-semibold text-white">{title}</span>
      <span className="block">{text}</span>
      {options && (
        <span className="mt-2 block space-y-1.5">
          {Object.entries(options).map(([k, v]) => (
            <span key={k} className={`block rounded-md px-2 py-1 ${k === current ? 'bg-emerald-500/15 ring-1 ring-emerald-500/40' : 'bg-white/[0.03]'}`}>
              <span className={`font-semibold ${k === current ? 'text-emerald-300' : 'text-slate-100'}`}>{(labels && labels[k]) || k}</span>
              <span className="text-slate-400">: {v}</span>
            </span>
          ))}
        </span>
      )}
    </span>
  );
  return (
    <span className="inline-flex align-middle normal-case tracking-normal" onMouseEnter={show} onMouseLeave={() => setPos(null)}>
      <button ref={btn} type="button" aria-label={`What is ${title}?`} onClick={(e) => { e.preventDefault(); e.stopPropagation(); if (pos) setPos(null); else show(); }}
        className={`ml-1 inline-flex h-[15px] w-[15px] items-center justify-center rounded-full border text-[9px] font-bold leading-none transition ${pos ? 'border-emerald-400 text-emerald-300' : 'border-slate-600 text-slate-400 hover:border-emerald-400 hover:text-emerald-300'}`}>i</button>
      {box && createPortal(box, document.body)}
    </span>
  );
}

export function Panel({ title, icon: Icon, right, info, children, className = '', bodyClass = 'p-3 sm:p-4' }) {
  return (
    <section className={`rounded-2xl bg-gradient-to-b from-white/[0.045] to-white/[0.02] shadow-[0_1px_0_0_rgba(255,255,255,0.05)_inset,0_10px_30px_-12px_rgba(0,0,0,0.6)] ring-1 ring-white/[0.06] backdrop-blur-sm ${className}`}>
      {title && (
        <header className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.05] px-3 py-2.5 sm:px-4">
          <h3 className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.12em] text-slate-400">
            {Icon && <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-emerald-400/10 text-emerald-300 ring-1 ring-inset ring-emerald-400/15"><Icon className="h-3.5 w-3.5" /></span>}
            {title}
          {info && <InfoTip {...info} />}</h3>
          {right}
        </header>
      )}
      <div className={bodyClass}>{children}</div>
    </section>
  );
}

export function Btn({ children, onClick, variant = 'default', size = 'md', disabled = false, className = '', title, 'data-testid': testId }) {
  const variants = {
    primary: 'bg-gradient-to-b from-emerald-400 to-emerald-500 text-emerald-950 shadow-[0_6px_18px_-6px_rgba(16,185,129,0.55)] hover:from-emerald-300 hover:to-emerald-400',
    default: 'bg-white/[0.06] text-slate-100 ring-1 ring-inset ring-white/[0.08] hover:bg-white/[0.1] hover:ring-white/[0.14]',
    danger: 'bg-rose-500/90 text-white shadow-[0_6px_18px_-8px_rgba(244,63,94,0.6)] hover:bg-rose-500',
    ghost: 'text-slate-300 hover:bg-white/[0.06] hover:text-white',
    warn: 'bg-gradient-to-b from-amber-300 to-amber-400 text-amber-950 hover:from-amber-200 hover:to-amber-300',
  };
  const sizes = { sm: 'px-2.5 py-1.5 text-xs md:px-2 md:py-1', md: 'px-3 py-2 text-sm md:py-1.5', lg: 'px-4 py-2 text-sm' };
  return (
    <button type="button" title={title} onClick={onClick} disabled={disabled} data-testid={testId}
      className={`inline-flex items-center justify-center gap-1.5 rounded-lg font-medium transition duration-150 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-40 ${variants[variant]} ${sizes[size]} ${className}`}>
      {children}
    </button>
  );
}

export function Segmented({ options, value, onChange, size = 'md' }) {
  return (
    <div className="inline-flex flex-wrap rounded-lg bg-black/30 p-0.5 ring-1 ring-inset ring-white/[0.07]">
      {options.map((o) => (
        <button key={o} type="button" onClick={() => onChange(o)}
          className={`rounded-md ${size === 'sm' ? 'px-2 py-0.5 text-xs' : 'px-3 py-1 text-sm'} font-medium transition duration-150 ${value === o ? 'bg-white/[0.12] text-white shadow-[0_1px_0_0_rgba(255,255,255,0.08)_inset] ring-1 ring-inset ring-white/10' : 'text-slate-400 hover:text-slate-100'}`}>
          {o}
        </button>
      ))}
    </div>
  );
}

export function Modal({ title, onClose, children, wide = false }) {
  // Escape closes the pop-up (pop-ups that must be answered pass a no-op onClose).
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') closeRef.current(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);
  // 2.31: rendered on <body> so a pop-up opened inside a page is never trapped under the sticky header.
  return createPortal(
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 backdrop-blur-md sm:items-center sm:p-4">
      <div className={`flex max-h-[92vh] w-full flex-col ${wide === 'xl' ? 'sm:max-w-6xl' : wide ? 'sm:max-w-3xl' : 'sm:max-w-lg'} rounded-t-2xl bg-slate-900/95 shadow-[0_30px_80px_-20px_rgba(0,0,0,0.8)] ring-1 ring-white/10 sm:rounded-2xl`}>
        <div className="flex shrink-0 items-center justify-between border-b border-white/[0.06] px-4 py-3 sm:px-5">
          <h2 className="text-base font-semibold text-slate-100">{title}</h2>
          <button type="button" onClick={onClose} aria-label="Close" className="rounded p-2 text-slate-400 hover:bg-slate-800 hover:text-slate-100 sm:p-1"><X className="h-5 w-5 sm:h-4 sm:w-4" /></button>
        </div>
        <div className="overflow-y-auto p-4 pb-[max(1rem,env(safe-area-inset-bottom))] sm:p-5">{children}</div>
      </div>
    </div>
  , document.body);
}

export function Toast({ toast }) {
  if (!toast) return null;
  const tone = toast.tone === 'error' ? 'border-rose-400/30 bg-rose-950/80 text-rose-100' : toast.tone === 'success' ? 'border-emerald-400/30 bg-emerald-950/80 text-emerald-100' : 'border-white/10 bg-slate-900/90 text-slate-100';
  return <div key={toast.id} className={`fixed inset-x-3 bottom-20 z-[60] rounded-xl border px-4 py-3 text-sm shadow-[0_20px_50px_-15px_rgba(0,0,0,0.8)] backdrop-blur-md sm:inset-x-auto sm:bottom-5 sm:right-5 sm:max-w-sm ${tone}`}>{toast.text}</div>;
}

export const ratingTone = (r) => (r >= 80 ? 'bg-emerald-400/15 text-emerald-300 ring-emerald-400/25'
  : r >= 70 ? 'bg-lime-400/15 text-lime-300 ring-lime-400/25'
    : r >= 60 ? 'bg-yellow-400/15 text-yellow-200 ring-yellow-400/25'
      : r >= 50 ? 'bg-orange-400/15 text-orange-300 ring-orange-400/25'
        : 'bg-rose-400/15 text-rose-300 ring-rose-400/25');

export const RatingBadge = ({ value }) => (
  <span className={`inline-flex min-w-[2.1rem] justify-center rounded-md px-1.5 py-0.5 text-xs font-semibold tabular-nums ring-1 ring-inset ${ratingTone(value)}`}>{value}</span>
);

export const POS_STYLE = { GK: 'bg-amber-400/10 text-amber-300 ring-1 ring-inset ring-amber-400/20', DEF: 'bg-sky-400/10 text-sky-300 ring-1 ring-inset ring-sky-400/20', MID: 'bg-emerald-400/10 text-emerald-300 ring-1 ring-inset ring-emerald-400/20', FWD: 'bg-rose-400/10 text-rose-300 ring-1 ring-inset ring-rose-400/20' };
/** Position badge: shows the detailed position (CB, LW, DM…) when known, coloured by its group. Hover shows second positions. */
export const PosBadge = ({ pos, dpos, alt }) => (
  <span title={dpos && DPOS[dpos] ? `${DPOS[dpos].name}${alt && alt.length ? ` · also ${alt.map(dposLabel).join(', ')}` : ''}` : undefined}
    className={`inline-block w-10 rounded-md px-1 py-0.5 text-center text-[11px] font-semibold ${POS_STYLE[pos]}`}>
    {dpos ? dposLabel(dpos) : pos}{alt && alt.length ? <span className="opacity-60">+</span> : null}
  </span>
);

export function FitnessBar({ value }) {
  const tone = value >= 85 ? 'bg-emerald-400' : value >= 70 ? 'bg-lime-400' : value >= 55 ? 'bg-amber-400' : 'bg-rose-500';
  return (
    <div className="flex items-center gap-1.5">
      <div className="h-1.5 w-14 overflow-hidden rounded-full bg-white/[0.06]"><div className={`h-full rounded-full ${tone}`} style={{ width: `${clamp(value, 0, 100)}%` }} /></div>
      <span className="w-7 text-right text-[11px] tabular-nums text-slate-400">{Math.round(value)}</span>
    </div>
  );
}

/** FM-style morale arrows: bright green up, yellow-green diagonal, grey flat, red down. */
export const MORALE_ARROW = {
  Superb: [ArrowUp, 'text-emerald-400', 'bg-emerald-500/15'],
  Good: [ArrowUpRight, 'text-lime-300', 'bg-lime-400/10'],
  Okay: [ArrowRight, 'text-slate-400', 'bg-slate-700/40'],
  Poor: [ArrowDown, 'text-rose-400', 'bg-rose-500/10'],
  'Very Poor': [ChevronsDown, 'text-rose-500', 'bg-rose-500/20'],
};

export function MoraleBadge({ value, hideLabel = false }) {
  const t = moraleTier(value);
  const [Icon, tone, bg] = MORALE_ARROW[t.label] || MORALE_ARROW.Okay;
  const effect = t.mod === 0 ? 'no effect' : `${t.mod > 0 ? '+' : ''}${Math.round(t.mod * 1000) / 10}% match performance`;
  return (
    <span title={`Morale: ${t.label} (${Math.round(value)}/100) — ${effect}`} className="inline-flex items-center gap-1 whitespace-nowrap">
      <span className={`inline-flex h-4 w-4 items-center justify-center rounded ${bg}`}><Icon className={`h-3.5 w-3.5 ${tone}`} strokeWidth={3} /></span>
      {!hideLabel && <span className={`text-xs font-medium ${t.tone}`}>{t.label}</span>}
    </span>
  );
}

/** FM-style match sharpness: a small pie that fills as the player gets games. */
export function SharpnessBadge({ value, showLabel = false, size = 16 }) {
  const v = clamp(value ?? 75, 0, 100);
  const [label, color, tone] = sharpTier(v);
  const r = size / 2 - 1.5;
  const c = 2 * Math.PI * r;
  return (
    <span className="inline-flex items-center gap-1 whitespace-nowrap" title={`Match sharpness: ${label} (${Math.round(v)}%)`}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="shrink-0">
        <circle cx={size / 2} cy={size / 2} r={r} fill="rgba(15,23,42,0.8)" stroke="#334155" strokeWidth="1.2" />
        <circle cx={size / 2} cy={size / 2} r={r / 2} fill="none" stroke={color} strokeWidth={r} strokeDasharray={`${(c / 2) * (v / 100)} ${c}`} transform={`rotate(-90 ${size / 2} ${size / 2})`} />
      </svg>
      {showLabel && <span className={`text-xs font-medium ${tone}`}>{Math.round(v)}%</span>}
    </span>
  );
}

/* ---------- star ratings & role suitability ---------- */

/** The level stars are measured against: the average of your best eleven. */
export function starReference(state) {
  const top = getSquad(state, state.userClubId).map((p) => p.ovr).sort((a, b) => b - a).slice(0, 11);
  return top.length ? top.reduce((a, b) => a + b, 0) / top.length : 60;
}
/** OVR → stars (0.5–5 in half steps). Your average starter is about 3.5 stars; 5 stars is well above your level. */
export const starsFor = (ovr, ref) => clamp(Math.round(((ovr - (ref - 15)) / 21) * 5 * 2) / 2, 0.5, 5);

/** Five stars: gold up to ability, silver up to potential (half-star steps). Plain text glyphs keep big tables light. */
export function StarRow({ ability, potential, size = 'h-3.5 w-3.5', dim = false }) {
  const font = size.includes('h-5') ? 'text-xl' : size.includes('h-3 ') || size === 'h-3 w-3' ? 'text-[13px]' : 'text-base';
  return (
    <span className={`relative inline-block whitespace-nowrap leading-none tracking-[-0.04em] ${font} ${dim ? 'opacity-60' : ''}`} aria-hidden="true">
      <span className="text-slate-700">★★★★★</span>
      <span className="absolute inset-y-0 left-0 overflow-hidden text-slate-300" style={{ width: `${(potential / 5) * 100}%` }}>★★★★★</span>
      <span className="absolute inset-y-0 left-0 overflow-hidden text-amber-400" style={{ width: `${(ability / 5) * 100}%` }}>★★★★★</span>
    </span>
  );
}

/**
 * Ability (gold) and potential (silver) stars, or the raw OVR/POT numbers when the player prefers them.
 * Unscouted players show stars from the scouting estimate, faded.
 */
export function PlayerStars({ state, p, ui, refLevel, size, showNumbersInline = false }) {
  const known = isKnown(state, p);
  if (ui && ui.prefs && ui.prefs.ratingStyle === 'numbers') {
    return <span className="inline-flex items-center gap-1"><RatingCell player={p} field="ovr" known={known} k={knowledgeOf(state, p)} /><RatingCell player={p} field="potential" known={known} k={knowledgeOf(state, p)} /></span>;
  }
  const ref = refLevel ?? starReference(state);
  const kn = knowledgeOf(state, p);
  const mid = (field) => { const [lo, hi] = estimateRange(p, field, kn); return (lo + hi) / 2; };
  const ovr = known ? p.ovr : mid('ovr');
  const pot = Math.max(ovr, known ? p.potential : mid('potential'));
  const a = starsFor(ovr, ref);
  const b = Math.max(a, starsFor(pot, ref));
  const title = known ? `Ability ${a}★ (OVR ${p.ovr}) · Potential ${b}★ (POT ${p.potential})` : `Scouting estimate · Ability ~${a}★ · Potential ~${b}★`;
  return (
    <span title={title} className="inline-flex items-center gap-1.5">
      <StarRow ability={a} potential={b} size={size} dim={!known} />
      {showNumbersInline && known && <span className="text-[11px] tabular-nums text-slate-500">{p.ovr}/{p.potential}</span>}
    </span>
  );
}

/** A player's best role in his natural position, with its rating. */
export function bestRoleFor(p) {
  const dp = p.dpos && DPOS[p.dpos] ? p.dpos : { GK: 'GK', DEF: 'CB', MID: 'CM', FWD: 'ST' }[p.position];
  const group = DPOS[dp].group;
  let best = { roleId: DEFAULT_ROLE[dp], value: p.ovr };
  if (p.at) {
    best = { roleId: DEFAULT_ROLE[dp], value: -1 };
    rolesForDpos(dp).forEach((r) => { const v = roleSlotValue(p.at, group, r); if (v > best.value) best = { roleId: r, value: v }; });
  }
  return { ...best, dpos: dp, fam: 1 };
}
/** Suitability (0–1+) of a rating compared with the player's overall. */
export const suitTone = (ratio) => (ratio >= 0.98 ? '#34d399' : ratio >= 0.93 ? '#fbbf24' : '#f43f5e');

/** FM-style circular role-suitability ring: arc = how well he suits the role, centre = his rating there. */
export function SuitabilityRing({ rating, ovr, label, title, size = 26 }) {
  const ratio = ovr ? rating / ovr : 0;
  const fill = clamp((ratio - 0.82) / 0.2, 0.05, 1);
  const r = size / 2 - 2.5;
  const c = 2 * Math.PI * r;
  const col = suitTone(ratio);
  return (
    <span className="inline-flex items-center gap-1" title={title}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="shrink-0">
        <circle cx={size / 2} cy={size / 2} r={r} fill="rgba(2,6,23,0.6)" stroke="#334155" strokeWidth="2.5" />
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={col} strokeWidth="2.5" strokeLinecap="round"
          strokeDasharray={`${c * fill} ${c}`} transform={`rotate(-90 ${size / 2} ${size / 2})`} />
        <text x="50%" y="50%" dominantBaseline="central" textAnchor="middle" fontSize={size * 0.38} fontWeight="700" fill="#e2e8f0">{Math.round(rating)}</text>
      </svg>
      {label && <span className="whitespace-nowrap text-[10px] font-bold text-slate-400">{label}</span>}
    </span>
  );
}

export const CONTRACT_STATUS_BADGE = {
  demanding: ['bg-amber-500/20 text-amber-300', 'WANTS DEAL'],
  transferRequest: ['bg-rose-500/20 text-rose-300', 'TRANSFER REQ'],
};

export const FormChip = ({ r }) => (
  <span className={`inline-flex h-5 w-5 items-center justify-center rounded text-[10px] font-bold ${r === 'W' ? 'bg-emerald-500 text-slate-950' : r === 'D' ? 'bg-slate-500 text-slate-950' : 'bg-rose-500 text-white'}`}>{r}</span>
);
/** A club's colour dot, or its badge from your Graphics folder when you've added one (pass `club`). */
export const ClubDot = ({ color, size = 'h-3 w-3', club }) => {
  const dot = <span className={`inline-block shrink-0 rounded-full ring-1 ring-white/20 ${size}`} style={{ backgroundColor: color }} />;
  return club ? <Crest club={club} className="h-4 w-4">{dot}</Crest> : dot;
};

export const loanClubFor = (s, p, club) => (p.loan ? s.clubs[p.loan.toClubId] : club || { short: 'FA', name: 'Free agent', division: 0 });

export function CloudConflictModal({ state, cloud, dispatch, notify }) {
  const m = cloud.conflict;
  const sameGame = m.gameId ? m.gameId === state.meta.gameId : m.club === getUserClub(state).name;
  return (
    <Modal title="Your cloud save is different" onClose={cloud.dismiss}>
      <div className="space-y-4 text-sm">
        <p className="text-slate-300">{sameGame ? 'The cloud has a newer save of this game than this device.' : 'The cloud has a save from a different game than the one on this device.'} Automatic cloud saving is paused so nothing gets overwritten.</p>
        <div className="grid gap-2 sm:grid-cols-2">
          <div className="rounded-lg border border-emerald-500/40 bg-emerald-500/5 p-3">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-emerald-300">Cloud</div>
            <div className="mt-1 font-semibold">{m.club}</div>
            <div className="text-xs text-slate-400">Season {m.season}, day {m.day}</div>
          </div>
          <div className="rounded-lg border border-slate-700 bg-slate-950/50 p-3">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">This device</div>
            <div className="mt-1 font-semibold">{getUserClub(state).name}</div>
            <div className="text-xs text-slate-400">Season {state.calendar.season}, day {state.calendar.day}</div>
          </div>
        </div>
        <div className="flex flex-col gap-2 sm:flex-row sm:justify-end">
          <Btn variant="primary" onClick={() => cloud.loadNow().then((s) => { if (s) { dispatch({ type: 'LOAD_STATE', payload: { state: s } }); notify('Cloud save loaded.', 'success'); } })}><FolderOpen className="h-4 w-4" /> Load the cloud save</Btn>
          <Btn onClick={() => cloud.saveNow(state, { force: true })}><Upload className="h-4 w-4" /> Keep this device's game</Btn>
          <Btn variant="ghost" onClick={cloud.dismiss}>Decide later</Btn>
        </div>
        <p className="text-[11px] text-slate-500">"Keep this device's game" uploads it and keeps the current cloud save as a backup (Menu → Cloud backup), so you can still go back.</p>
      </div>
    </Modal>
  );
}

/** Shows a readable error instead of a blank screen if one tab fails to draw. */
export class TabErrorBoundary extends React.Component {
  constructor(props) { super(props); this.state = { error: null }; }
  static getDerivedStateFromError(error) { return { error }; }
  componentDidUpdate(prev) { if (prev.tab !== this.props.tab && this.state.error) this.setState({ error: null }); }
  render() {
    if (!this.state.error) return this.props.children;
    const e = this.state.error;
    return (
      <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 p-4 text-sm">
        <div className="font-semibold text-rose-200">This screen hit an error</div>
        <p className="mt-1 text-rose-100/80">Your game is safe. Please send this message to get it fixed:</p>
        <pre className="mt-2 max-h-48 overflow-auto whitespace-pre-wrap rounded bg-slate-950/70 p-2 text-[11px] text-slate-300">{`${this.props.tab}: ${e && e.message}\n${(e && e.stack ? e.stack.split('\n').slice(0, 4).join('\n') : '')}`}</pre>
        <div className="mt-3 flex gap-2">
          <Btn onClick={() => this.setState({ error: null })}>Try again</Btn>
          <Btn variant="ghost" onClick={() => { this.setState({ error: null }); this.props.onHome(); }}>Back to Home</Btn>
        </div>
      </div>
    );
  }
}



/* ---------- attributes display ---------- */

export const hashStr = (str) => { let h = 0; for (let i = 0; i < str.length; i += 1) h = (h * 31 + str.charCodeAt(i)) | 0; return Math.abs(h); };

/** FM-style attribute columns. Unscouted players show a 3-point range instead of the exact value. */
/** One attribute value as an FM colour-tier tile (or a scouting range when he hasn't been scouted). */
export function AttrTile({ v, show = null, known, seed = 0, k = KNOW.ATTRS_AT }) {
  if (known) return <span className={`inline-flex w-7 shrink-0 justify-center rounded py-px text-xs font-bold tabular-nums ring-1 ${attrTile(v)}`}>{show ?? showVal(v)}</span>;
  // 2.25: hidden until we know him reasonably well, then a range that narrows with knowledge.
  if (k < KNOW.ATTRS_AT) return <span title={`Hidden: we need to know ${KNOW.ATTRS_AT}% about him (now ${k}%)`} className="inline-flex w-11 shrink-0 justify-center rounded border border-dashed border-slate-700 py-px text-[11px] font-semibold text-slate-600">?</span>;
  const [lo, hi] = attrRange(v, k, seed);
  return <span className={`inline-flex w-11 shrink-0 justify-center rounded border border-dashed border-slate-600 py-px text-[11px] font-semibold tabular-nums ${attrTone(Math.round((lo + hi) / 2))}`}>{showVal(lo)}–{showVal(hi)}</span>;
}

/** FM-style 3-column 1–20 attribute grid: Technical (or Goalkeeping), Mental, Physical. */
export function AttributesPanel({ p, known, k = KNOW.ATTRS_AT }) {
  if (!p.at) return null;
  const groups = p.position === 'GK' ? ['goalkeeping', 'mental', 'physical'] : ['technical', 'mental', 'physical'];
  const h = hashStr(p.id);
  return (
    <div>
      <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">Attributes</span>
        <span className="flex flex-wrap items-center gap-1 text-[10px]">
          {attrLegend().map(([lab, v]) => (
            <span key={lab} className={`rounded px-1.5 py-px font-semibold ring-1 ${attrTile(v)}`}>{lab}</span>
          ))}
        </span>
      </div>
      <div className="grid gap-x-6 gap-y-3 rounded-lg border border-slate-800 bg-slate-950/50 p-3 sm:grid-cols-3">
        {groups.map((g) => (
          <div key={g}>
            <div className="mb-1 border-b border-slate-800 pb-1 text-[11px] font-semibold uppercase tracking-wider text-slate-400">{ATTR_GROUPS[g]}</div>
            {ATTRS.map(([key, label, grp], i) => (grp !== g ? null : (
              <div key={key} className="flex items-center justify-between gap-2 py-[3px] text-sm">
                <span className={`truncate ${ROLE_WEIGHTS[p.position][key] ? 'font-medium text-slate-100' : 'text-slate-400'}`}>{label}</span>
                <AttrTile v={p.at[i]} show={showAttr(p, i)} known={known} k={k} seed={h + i * 5} />
              </div>
            )))}
          </div>
        ))}
      </div>
      <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2">
        <p className="text-[11px] text-slate-500">Brighter names are the attributes that count for his position.{known ? '' : k < KNOW.ATTRS_AT ? ` Attributes show once we know ${KNOW.ATTRS_AT}% about him.` : ' Scout him again for exact values.'}</p>
        <span className="flex flex-wrap gap-1 text-[11px]">
          {POSITIONS.map((r) => (
            <span key={r} className={`rounded px-1.5 py-0.5 ${r === p.position ? 'bg-emerald-500/20 text-emerald-200' : 'bg-slate-800 text-slate-300'}`}>{r} {known ? roleRating(p, r) : '?'}</span>
          ))}
        </span>
      </div>
    </div>
  );
}

/** Where each detailed position sits on a vertical pitch (attacking upwards), in %. */
export const DPOS_PITCH = {
  GK: [50, 91], CB: [50, 77], LB: [15, 72], RB: [85, 72], DM: [50, 63], CM: [50, 50], LM: [15, 47], RM: [85, 47],
  AM: [50, 35], LW: [17, 24], RW: [83, 24], ST: [50, 14],
};

/** Positional familiarity map: green = natural, yellow = accomplished, orange = competent (same unit). */
export function PositionMap({ p }) {
  const natural = p.dpos && DPOS[p.dpos] ? p.dpos : null;
  return (
    <div>
      <div className="mb-1.5 text-xs font-semibold uppercase tracking-wider text-slate-400">Positions</div>
      <div className="relative mx-auto w-full max-w-[220px] overflow-hidden rounded-lg border border-emerald-950" style={{ aspectRatio: '68 / 100', background: 'repeating-linear-gradient(180deg, #14532d 0 10%, #166534 10% 20%)' }}>
        <svg viewBox="0 0 68 100" preserveAspectRatio="none" className="pointer-events-none absolute inset-0 h-full w-full">
          <g fill="none" stroke="rgba(255,255,255,0.35)" strokeWidth="0.4">
            <rect x="2" y="2" width="64" height="96" /><line x1="2" y1="50" x2="66" y2="50" /><circle cx="34" cy="50" r="8" />
            <rect x="14" y="2" width="40" height="15" /><rect x="14" y="83" width="40" height="15" />
          </g>
        </svg>
        {Object.entries(DPOS_PITCH).map(([dp, [x, y]]) => {
          const f = natural ? dposFamiliarity(p, dp) : (p.position === DPOS[dp].group ? 1 : 0.9);
          const isNat = natural ? dp === natural : f >= 1;
          const learning = p.posTrain && p.posTrain.dpos === dp; // 2.45
          const tier = isNat ? 'nat' : f >= 0.97 && (p.dalt || []).includes(dp) ? 'acc' : learning ? 'learn' : DPOS[dp].group === (natural ? DPOS[natural].group : p.position) ? 'comp' : 'none';
          const cls = tier === 'nat' ? 'h-7 w-7 bg-emerald-400 text-slate-950 ring-2 ring-emerald-200 shadow-[0_0_10px_rgba(52,211,153,0.7)]'
            : tier === 'acc' ? 'h-6 w-6 bg-yellow-300 text-slate-950 ring-2 ring-yellow-100/70'
              : tier === 'learn' ? 'h-6 w-6 bg-sky-400 text-slate-950 ring-2 ring-sky-200/70 ring-offset-0 animate-pulse'
              : tier === 'comp' ? 'h-5 w-5 bg-orange-400/90 text-slate-950'
                : 'h-4 w-4 border border-white/25 bg-slate-950/30 text-transparent';
          return (
            <span key={dp} title={`${DPOS[dp].name}: ${tier === 'nat' ? 'Natural' : tier === 'acc' ? 'Accomplished' : tier === 'learn' ? `Learning in training (${Math.round(p.posTrain.progress)}%)` : tier === 'comp' ? 'Competent' : 'Unfamiliar'}`}
              className={`absolute flex -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full text-[8px] font-black ${cls}`} style={{ left: `${x}%`, top: `${y}%` }}>
              {tier === 'none' ? '' : dposLabel(dp)}
            </span>
          );
        })}
      </div>
      <div className="mt-1.5 flex flex-wrap justify-center gap-x-3 gap-y-1 text-[10px] text-slate-400">
        <span className="flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-full bg-emerald-400" />Natural</span>
        <span className="flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-full bg-yellow-300" />Accomplished</span>
        {p.posTrain && <span className="flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-full bg-sky-400" />Learning {dposLabel(p.posTrain.dpos)} · {Math.round(p.posTrain.progress)}%</span>}
        <span className="flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-full bg-orange-400" />Competent</span>
      </div>
    </div>
  );
}

/** Role suitability rings for every role in his natural position. */
export function RoleSuitabilityList({ p, known }) {
  const dp = p.dpos && DPOS[p.dpos] ? p.dpos : { GK: 'GK', DEF: 'CB', MID: 'CM', FWD: 'ST' }[p.position];
  const group = DPOS[dp].group;
  const rows = rolesForDpos(dp).map((r) => ({ r, v: p.at ? roleSlotValue(p.at, group, r) : p.ovr })).sort((a, b) => b.v - a.v);
  return (
    <div>
      <div className="mb-1.5 text-xs font-semibold uppercase tracking-wider text-slate-400">Role suitability · {DPOS[dp].name}</div>
      <ul className="grid gap-x-4 gap-y-1 sm:grid-cols-2 xl:grid-cols-3">
        {rows.map(({ r, v }) => (
          <li key={r} className="flex items-center gap-2 text-sm">
            {known ? <SuitabilityRing size={24} rating={v} ovr={p.ovr} title={`${ROLES[r].name}: ${Math.round(v)}`} /> : <span className="flex h-6 w-6 items-center justify-center rounded-full border border-dashed border-slate-600 text-[10px] text-slate-500">?</span>}
            <span className="min-w-0 flex-1 truncate" title={ROLE_META[r].desc}>{ROLES[r].name}</span>
            <span className="text-[10px] font-bold text-slate-500">{ROLE_META[r].abbr}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Side-by-side attribute comparison of two players. */
export function ComparePanel({ state, p, others, onClose }) {
  const [otherId, setOtherId] = useState(others[0] ? others[0].id : '');
  const q = state.players[otherId];
  const knownP = isKnown(state, p);
  const knownQ = q ? isKnown(state, q) : false;
  const groups = p.position === 'GK' || (q && q.position === 'GK') ? ['goalkeeping', 'mental', 'physical'] : ['technical', 'mental', 'physical'];
  const val = (pl, known, i) => (known && pl.at ? pl.at[i] : null);
  return (
    <div className="rounded-lg border border-cyan-500/30 bg-slate-950/60 p-3">
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <GitCompare className="h-4 w-4 text-cyan-300" />
        <span className="text-sm font-semibold">Compare {surname(p.name)} with</span>
        <select value={otherId} onChange={(e) => setOtherId(e.target.value)} className="min-w-0 flex-1 rounded-md border border-slate-700 bg-slate-950 px-2 py-1 text-sm text-slate-100">
          {others.map((o) => <option key={o.id} value={o.id}>{o.name} — {(o.dpos ? dposLabel(o.dpos) : o.position)}, {o.age}{o.clubId === state.userClubId ? ' (your squad)' : ' (shortlist)'}</option>)}
        </select>
        <button type="button" className="text-xs text-slate-400 hover:text-slate-200" onClick={onClose}>Close</button>
      </div>
      {!q ? <p className="text-sm text-slate-400">Add players to your shortlist to compare them.</p> : (
        <>
          <div className="mb-2 grid grid-cols-[1fr_auto_1fr] items-center gap-2 text-sm">
            <div className="truncate text-right font-semibold">{p.name}</div>
            <span className="text-xs text-slate-500">vs</span>
            <div className="truncate font-semibold">{q.name}</div>
            <div className="text-right text-xs text-slate-400">{(p.dpos ? dposLabel(p.dpos) : p.position)} · {p.age} · {knownP ? `${p.ovr}/${p.potential}` : 'not scouted'}</div>
            <span />
            <div className="text-xs text-slate-400">{(q.dpos ? dposLabel(q.dpos) : q.position)} · {q.age} · {knownQ ? `${q.ovr}/${q.potential}` : 'not scouted'}</div>
          </div>
          <div className="grid gap-x-6 gap-y-2 sm:grid-cols-3">
            {groups.map((g) => (
              <div key={g}>
                <div className="mb-1 border-b border-slate-800 pb-1 text-[11px] font-semibold uppercase tracking-wider text-slate-400">{ATTR_GROUPS[g]}</div>
                {ATTRS.map(([key, label, grp], i) => {
                  if (grp !== g) return null;
                  const a = val(p, knownP, i);
                  const b = val(q, knownQ, i);
                  const diff = a !== null && b !== null ? showAttr(p, i) - showAttr(q, i) : null;
                  return (
                    <div key={key} className="flex items-center gap-1.5 py-[3px] text-xs">
                      {a !== null ? <span className={`inline-flex w-6 justify-center rounded py-px font-bold tabular-nums ring-1 ${attrTile(a)}`}>{showAttr(p, i)}</span> : <span className="w-6 text-center text-slate-600">?</span>}
                      <span className="min-w-0 flex-1 truncate text-center text-slate-400">{label}</span>
                      {b !== null ? <span className={`inline-flex w-6 justify-center rounded py-px font-bold tabular-nums ring-1 ${attrTile(b)}`}>{showAttr(q, i)}</span> : <span className="w-6 text-center text-slate-600">?</span>}
                      <span className={`w-6 text-right font-semibold tabular-nums ${diff === null || diff === 0 ? 'text-slate-600' : diff > 0 ? 'text-emerald-300' : 'text-rose-300'}`}>{diff === null ? '' : diff > 0 ? `+${diff}` : diff}</span>
                    </div>
                  );
                })}
              </div>
            ))}
          </div>
          <p className="mt-1 text-[11px] text-slate-500">Right-hand number = {surname(p.name)}'s difference. Unscouted players show "?".</p>
        </>
      )}
    </div>
  );
}
