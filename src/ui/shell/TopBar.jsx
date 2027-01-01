// FM-Lite · ui/shell/TopBar.jsx (split from FootballManager.jsx; see ARCHITECTURE.md)
import { Crest, loadGraphics, openGraphicsFolder, useGraphics } from '../graphics.jsx';
import { dposLabel } from '../../game/engine/tactics.js';
import { knowledgeOf } from '../../game/systems/knowledge.js';
import { ArrowLeftRight, Sparkles, Bookmark, BookmarkPlus, Calendar, Gauge, Check, ChevronRight, ClipboardList, Download, Dumbbell, Flame, FolderOpen, Globe, GraduationCap, HandCoins, HeartPulse, Hourglass, Landmark, Mail, Medal, Menu, Pencil, Play, PlusCircle, Repeat, Rows3, Rows4, Save, Search, Shield, Star, Telescope, Timer, Trophy, Upload, UserCog, Users, Wallet } from 'lucide-react';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CONFIG, DIVISION_NAMES, NATIONS, POSITIONS, STAFF_ROLES, divNation } from '../../game/config.js';
import { ClubStaffList } from '../panels/Staff.jsx';
import { ratingStars, roleRating } from '../../game/systems/staff.js';
import { Persistence, desktopApi } from '../../game/persistence.js';
import { computeTable, getSquad, getTodayUserFixture, getUserClub, isKnown, isSeasonOver } from '../../game/selectors.js';
import { DEADLINE_CLOSE } from '../../game/systems/fun.js';
import { formatMoney, gameDate, ordinal } from '../../game/utils.js';
import { NationTag } from '../panels/Editor.jsx';
import { ManagerLine, PlayerName, RatingCell } from '../panels/Features.jsx';
import { Btn, Modal, POS_STYLE, PosBadge } from '../primitives.jsx';



/* ---------- top bar ---------- */

/* ---------- interface preferences (stored on this computer, not in the save) ---------- */

export const UI_PREFS_KEY = 'fm-lite:ui';
/** Places the bookmarks strip can jump to. */
export const BOOKMARK_TARGETS = {
  inbox: { label: 'Inbox', icon: Mail, tab: 'home' },
  tactics: { label: 'Tactics', icon: Shield, tab: 'tactics' },
  squad: { label: 'Squad', icon: Users, tab: 'squad', squadView: 'Players' },
  dressing: { label: 'Dressing Room', icon: HeartPulse, tab: 'squad', squadView: 'Dressing Room' },
  report: { label: 'Assistant Report', icon: ClipboardList, tab: 'squad', squadView: 'Assistant Report' },
  training: { label: 'Training', icon: Dumbbell, tab: 'training' },
  league: { label: 'League Table', icon: Trophy, tab: 'league' },
  cup: { label: 'Cup', icon: Medal, tab: 'cup' },
  buy: { label: 'Transfer Market', icon: ArrowLeftRight, tab: 'transfers', transferView: 'Buy' },
  sell: { label: 'Sell List', icon: HandCoins, tab: 'transfers', transferView: 'Sell' },
  scouting: { label: 'Scouting', icon: Telescope, tab: 'academy', academyView: 'Scouting Network' },
  shortlist: { label: 'Shortlist', icon: BookmarkPlus, tab: 'academy', academyView: 'Scouting Network', anchor: 'shortlist' },
  youth: { label: 'Youth Academy', icon: GraduationCap, tab: 'academy', academyView: 'Youth Academy' },
  finances: { label: 'Finances', icon: Wallet, tab: 'facilities', anchor: 'finances' },
  staff: { label: 'Staff', icon: UserCog, tab: 'facilities' },
  international: { label: 'International', icon: Globe, tab: 'internationals' },
  club: { label: 'Club & Records', icon: Landmark, tab: 'club' },
};
export const DEFAULT_BOOKMARKS = ['tactics', 'scouting', 'shortlist', 'finances', 'league', 'report'];
export const MAX_BOOKMARKS = 6;

export function useUiPrefs() {
  const [prefs, setPrefs] = useState(() => {
    try {
      const raw = JSON.parse(window.localStorage.getItem(UI_PREFS_KEY) || '{}');
      const bookmarks = Array.isArray(raw.bookmarks) ? raw.bookmarks.filter((k) => BOOKMARK_TARGETS[k]).slice(0, MAX_BOOKMARKS) : DEFAULT_BOOKMARKS;
      return { bookmarks, density: raw.density === 'compact' ? 'compact' : 'detailed', ratingStyle: raw.ratingStyle === 'numbers' ? 'numbers' : 'stars', attrScale: raw.attrScale === '20' ? '20' : '100' };
    } catch (e) {
      return { bookmarks: DEFAULT_BOOKMARKS, density: 'detailed', ratingStyle: 'stars', attrScale: '100' };
    }
  });
  const update = useCallback((patch) => setPrefs((p) => {
    const next = { ...p, ...patch };
    try { window.localStorage.setItem(UI_PREFS_KEY, JSON.stringify(next)); } catch (e) { /* preferences just won't persist */ }
    return next;
  }), []);
  return [prefs, update];
}

/** Condensed mode: tighter rows in every table and list. */
export const DENSITY_CSS = `
.density-compact table td, .density-compact table th { padding-top: 2px !important; padding-bottom: 2px !important; white-space: nowrap; line-height: 1.25; }
.density-compact table { font-size: 0.8125rem; }
.density-compact ul.divide-y > li, .density-compact ol > li { padding-top: 3px !important; padding-bottom: 3px !important; }
.density-compact .space-y-4 > * + * { margin-top: 0.75rem !important; }
`;

/** Closes a popover when clicking outside it or pressing Escape. */
export function useDismiss(open, onClose) {
  const ref = useRef(null);
  useEffect(() => {
    if (!open) return undefined;
    const onDown = (e) => { if (ref.current && !ref.current.contains(e.target)) onClose(); };
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('mousedown', onDown); document.removeEventListener('keydown', onKey); };
  }, [open, onClose]);
  return ref;
}

/* ---------- global search ---------- */

/** Instant search across every player, club and staff member in the game. Ctrl+K or / focuses it. */
export function GlobalSearch({ state, ui }) {
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const inputRef = useRef(null);
  const close = useCallback(() => setOpen(false), []);
  const boxRef = useDismiss(open, close);
  useEffect(() => {
    const onKey = (e) => {
      const typing = e.target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target.tagName);
      if ((e.key === 'k' && (e.ctrlKey || e.metaKey)) || (e.key === '/' && !typing)) {
        e.preventDefault();
        if (inputRef.current) { inputRef.current.focus(); inputRef.current.select(); }
        setOpen(true);
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);
  const results = useMemo(() => {
    const term = q.trim().toLowerCase();
    if (term.length < 2) return [];
    const words = term.split(/\s+/);
    const hit = (text) => { const t = text.toLowerCase(); return words.every((w) => t.includes(w)); };
    const starts = (text) => text.toLowerCase().split(/\s+/).some((w) => w.startsWith(words[0]));
    const players = Object.values(state.players).filter((p) => p.clubId && hit(p.name))
      .sort((a, b) => (starts(b.name) - starts(a.name)) || (b.clubId === state.userClubId) - (a.clubId === state.userClubId) || b.ovr - a.ovr)
      .slice(0, 8)
      .map((p) => {
        const c = state.clubs[p.clubId];
        return { kind: 'player', id: p.id, title: p.name, sub: `${(p.dpos ? dposLabel(p.dpos) : p.position)} · ${p.age} · ${c ? c.name : 'Free agent'}${p.nation && NATIONS[p.nation] ? ` · ${NATIONS[p.nation].name}` : ''}`, badge: (p.dpos ? dposLabel(p.dpos) : p.position), group: p.position, mine: p.clubId === state.userClubId };
      });
    const clubs = Object.values(state.clubs).filter((c) => hit(`${c.name} ${c.short}`)).slice(0, 5)
      .map((c) => ({ kind: 'club', id: c.id, title: c.name, sub: `${DIVISION_NAMES[c.division || 1]} · reputation ${c.reputation}`, colours: [c.primary, c.secondary], short: c.short, mine: c.id === state.userClubId }));
    const staff = Object.values(state.people || {}).filter((p) => hit(p.name)).slice(0, 4).map((p) => {
      const c = p.clubId ? state.clubs[p.clubId] : null;
      return { kind: 'staff', id: p.id, title: p.name, sub: `${STAFF_ROLES[p.role].label} · ${c ? (c.id === state.userClubId ? 'your staff' : c.name) : 'free agent'} · ${ratingStars(roleRating(p, p.role))}★` };
    });
    return [...players, ...clubs, ...staff];
  }, [q, state.players, state.clubs, state.people, state.userClubId]);
  useEffect(() => { setActive(0); }, [q]);
  const choose = (r) => {
    if (!r) return;
    setOpen(false);
    setQ('');
    if (inputRef.current) inputRef.current.blur();
    if (r.kind === 'player') ui.openPlayer(r.id);
    else if (r.kind === 'club') ui.openClub(r.id);
    else if (r.kind === 'staff' && ui.openStaff) ui.openStaff(r.id);
    else ui.goTo('facilities');
  };
  const onKey = (e) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setActive((a) => Math.min(results.length - 1, a + 1)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setActive((a) => Math.max(0, a - 1)); }
    else if (e.key === 'Enter') { e.preventDefault(); choose(results[active]); }
    else if (e.key === 'Escape') { setOpen(false); e.currentTarget.blur(); }
  };
  const label = { player: 'Players', club: 'Clubs', staff: 'Staff' };
  return (
    <div ref={boxRef} className="relative w-full max-w-md">
      <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
      <input ref={inputRef} value={q} onChange={(e) => { setQ(e.target.value); setOpen(true); }} onFocus={() => setOpen(true)} onKeyDown={onKey}
        placeholder="Search players, clubs, staff…" aria-label="Search"
        className="w-full rounded-lg bg-white/[0.05] py-1.5 pl-8 pr-14 text-[13px] ring-1 ring-inset ring-white/[0.08] transition placeholder:text-slate-500 hover:bg-white/[0.07] focus:bg-white/[0.08] focus:outline-none focus:ring-emerald-400/50" />
      <kbd className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 rounded-md bg-white/[0.06] px-1.5 py-px text-[10px] font-medium text-slate-400">Ctrl K</kbd>
      {open && q.trim().length >= 2 && (
        <div className="absolute left-0 right-0 top-full z-50 mt-1.5 max-h-[70vh] overflow-y-auto rounded-xl bg-slate-900/95 p-1.5 shadow-[0_24px_60px_-12px_rgba(0,0,0,0.85)] ring-1 ring-white/10 backdrop-blur-xl">
          {results.length === 0 && <div className="px-3 py-4 text-center text-sm text-slate-500">Nothing found for "{q.trim()}".</div>}
          {results.map((r, i) => (
            <React.Fragment key={`${r.kind}-${r.id}`}>
              {(i === 0 || results[i - 1].kind !== r.kind) && <div className="px-2 pb-0.5 pt-2 text-[10px] font-semibold uppercase tracking-wider text-slate-500">{label[r.kind]}</div>}
              <button type="button" onMouseEnter={() => setActive(i)} onClick={() => choose(r)}
                className={`flex w-full items-center gap-2.5 rounded-lg px-2 py-1.5 text-left ${i === active ? 'bg-emerald-500/15' : 'hover:bg-slate-800'}`}>
                {r.kind === 'player' && <span className={`inline-block w-9 shrink-0 rounded px-1 py-0.5 text-center text-[10px] font-bold ${POS_STYLE[r.group]}`}>{r.badge}</span>}
                {r.kind === 'club' && <Crest club={state.clubs[r.id]} className="h-6 w-9"><span className="flex h-6 w-9 shrink-0 items-center justify-center rounded text-[9px] font-black" style={{ backgroundColor: r.colours[0], color: r.colours[1] }}>{r.short}</span></Crest>}
                {r.kind === 'staff' && <UserCog className="mx-2.5 h-4 w-4 shrink-0 text-slate-400" />}
                <span className="min-w-0 flex-1">
                  <span className={`block truncate text-sm ${r.mine ? 'font-semibold text-emerald-300' : 'text-slate-100'}`}>{r.title}</span>
                  <span className="block truncate text-[11px] text-slate-400">{r.sub}</span>
                </span>
              </button>
            </React.Fragment>
          ))}
        </div>
      )}
    </div>
  );
}

/** Any club at a glance (opened from search): details and its squad. */
export function ClubQuickView({ state, clubId, ui, onClose }) {
  const c = state.clubs[clubId];
  if (!c) return null;
  const squad = getSquad(state, c.id).slice().sort((a, b) => POSITIONS.indexOf(a.position) - POSITIONS.indexOf(b.position) || b.ovr - a.ovr);
  const div = c.division || 1;
  const pos = computeTable(state, div).findIndex((r) => r.clubId === c.id) + 1;
  return (
    <Modal title={c.name} onClose={onClose} wide>
      <div className="space-y-4 text-sm">
        <div className="flex flex-wrap items-center gap-3">
          <Crest club={c} className="h-12 w-14"><span className="flex h-12 w-14 items-center justify-center rounded-lg text-sm font-black" style={{ backgroundColor: c.primary, color: c.secondary }}>{c.short}</span></Crest>
          <div className="flex-1">
            <div className="text-lg font-semibold">{c.name}{c.id === state.userClubId ? <span className="ml-2 text-xs text-emerald-300">your club</span> : null}</div>
            <div className="text-xs text-slate-400">{NATIONS[divNation(div)].name} · {DIVISION_NAMES[div]} · {ordinal(pos)} · reputation {c.reputation} · budget {formatMoney(c.budget)}</div>
            <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1">
              <ManagerLine state={state} clubId={c.id} />
              {c.rival && state.clubs[c.rival] && <span className="inline-flex items-center gap-1 text-xs text-slate-400"><Flame className="h-3 w-3 text-orange-400" />Rivals: <span className="font-semibold text-slate-200">{state.clubs[c.rival].name}</span></span>}
            </div>
          </div>
        </div>
        {state.people && (
          <div className="rounded-lg border border-slate-800 p-2">
            <div className="mb-1 text-[11px] font-semibold uppercase tracking-wider text-slate-400">Backroom staff</div>
            <ClubStaffList state={state} clubId={c.id} ui={{ ...ui, openStaff: (id) => { onClose(); ui.openStaff(id); } }} />
          </div>
        )}
        <div className="overflow-x-auto rounded-lg border border-slate-800">
          <table className="w-full text-sm">
            <thead><tr className="border-b border-slate-800 text-left text-[11px] uppercase tracking-wider text-slate-400">{['Pos', 'Name', 'Age', 'Nat', 'OVR', 'Value'].map((h) => <th key={h} className="px-2 py-1.5 font-semibold">{h}</th>)}</tr></thead>
            <tbody>
              {squad.map((p) => (
                <tr key={p.id} className="border-b border-slate-800/60">
                  <td className="px-2 py-1.5"><PosBadge pos={p.position} dpos={p.dpos} alt={p.dalt} /></td>
                  <td className="px-2 py-1.5"><PlayerName p={p} ui={{ ...ui, openPlayer: (id) => { onClose(); ui.openPlayer(id); } }} /></td>
                  <td className="px-2 py-1.5 tabular-nums">{p.age}</td>
                  <td className="px-2 py-1.5">{p.nation ? <NationTag code={p.nation} /> : null}</td>
                  <td className="px-2 py-1.5"><RatingCell player={p} field="ovr" known={isKnown(state, p)} k={knowledgeOf(state, p)} /></td>
                  <td className="px-2 py-1.5 tabular-nums text-slate-300">{formatMoney(p.value)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </Modal>
  );
}

/* ---------- bookmarks strip ---------- */

export function BookmarksStrip({ prefs, setPrefs, ui }) {
  const [editing, setEditing] = useState(false);
  const close = useCallback(() => setEditing(false), []);
  const ref = useDismiss(editing, close);
  const toggle = (key) => {
    const has = prefs.bookmarks.includes(key);
    if (!has && prefs.bookmarks.length >= MAX_BOOKMARKS) return;
    setPrefs({ bookmarks: has ? prefs.bookmarks.filter((k) => k !== key) : [...prefs.bookmarks, key] });
  };
  return (
    <div className="flex min-w-0 items-center gap-1.5">
      <Bookmark className="h-3.5 w-3.5 shrink-0 text-slate-500" />
      <div className="flex min-w-0 items-center gap-1.5 overflow-x-auto">
        {prefs.bookmarks.map((key) => {
          const b = BOOKMARK_TARGETS[key];
          const Icon = b.icon;
          return (
            <button key={key} type="button" onClick={() => ui.jump(key)}
              className="flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full bg-white/[0.04] px-2.5 py-0.5 text-xs text-slate-400 ring-1 ring-inset ring-white/[0.06] transition hover:bg-white/[0.08] hover:text-white">
              <Icon className="h-3 w-3" />{b.label}
            </button>
          );
        })}
      </div>
      <div ref={ref} className="relative shrink-0">
        <button type="button" onClick={() => setEditing((e) => !e)} title="Choose bookmarks" className="rounded-full p-1 text-slate-500 hover:bg-slate-800 hover:text-slate-200"><Pencil className="h-3.5 w-3.5" /></button>
        {editing && (
          <div className="absolute left-0 top-full z-50 mt-1.5 w-64 rounded-xl bg-slate-900/95 p-2 shadow-[0_24px_60px_-12px_rgba(0,0,0,0.85)] ring-1 ring-white/10 backdrop-blur-xl">
            <div className="px-1 pb-1.5 text-[11px] text-slate-400">Pick up to {MAX_BOOKMARKS} ({prefs.bookmarks.length} chosen)</div>
            <div className="grid grid-cols-1 gap-0.5">
              {Object.entries(BOOKMARK_TARGETS).map(([key, b]) => {
                const on = prefs.bookmarks.includes(key);
                const Icon = b.icon;
                const full = !on && prefs.bookmarks.length >= MAX_BOOKMARKS;
                return (
                  <button key={key} type="button" disabled={full} onClick={() => toggle(key)}
                    className={`flex items-center gap-2 rounded-md px-2 py-1 text-left text-sm ${on ? 'bg-emerald-500/15 text-emerald-200' : full ? 'text-slate-600' : 'text-slate-300 hover:bg-slate-800'}`}>
                    <span className={`flex h-4 w-4 items-center justify-center rounded border ${on ? 'border-emerald-400 bg-emerald-500 text-slate-950' : 'border-slate-600'}`}>{on && <Check className="h-3 w-3" />}</span>
                    <Icon className="h-3.5 w-3.5" />{b.label}
                  </button>
                );
              })}
            </div>
            <button type="button" onClick={() => setPrefs({ bookmarks: DEFAULT_BOOKMARKS })} className="mt-1.5 w-full rounded-md px-2 py-1 text-xs text-slate-400 hover:bg-slate-800">Reset to defaults</button>
          </div>
        )}
      </div>
    </div>
  );
}

/* ---------- top bar ---------- */

export function DensityToggle({ prefs, setPrefs }) {
  const compact = prefs.density === 'compact';
  return (
    <div className="flex shrink-0 overflow-hidden rounded-lg border border-slate-700" role="group" aria-label="Table density">
      {[['detailed', Rows3, 'Detailed'], ['compact', Rows4, 'Condensed']].map(([val, Icon, label]) => (
        <button key={val} type="button" title={`${label} tables`} onClick={() => setPrefs({ density: val })}
          className={`flex items-center gap-1 px-2 py-1 text-xs ${(val === 'compact') === compact ? 'bg-slate-700 text-slate-100' : 'text-slate-400 hover:bg-slate-800'}`}>
          <Icon className="h-3.5 w-3.5" /><span className="hidden xl:inline">{label}</span>
        </button>
      ))}
    </div>
  );
}

/** The game menu: saving, loading, files, editor and new game, all in one dropdown. */
export function GameMenu({ actions, dispatch, prefs, setPrefs }) {
  const [open, setOpen] = useState(false);
  const [confirmNew, setConfirmNew] = useState(false);
  const close = useCallback(() => { setOpen(false); setConfirmNew(false); }, []);
  const ref = useDismiss(open, close);
  return (
    <div ref={ref} className="relative">
      <button type="button" onClick={() => setOpen((o) => !o)} aria-haspopup="menu" aria-expanded={open} title="Game menu"
        className={`flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[13px] font-semibold tracking-wide ring-1 ring-inset transition ${open ? 'bg-white/10 text-white ring-white/20' : 'text-slate-300 ring-white/[0.08] hover:bg-white/[0.06] hover:bg-slate-800'}`}>
        <Menu className="h-4 w-4" /> Menu
      </button>
      {open && (
        <div role="menu" className="absolute right-0 top-full z-50 mt-1.5 w-56 rounded-xl bg-slate-900/95 p-1.5 shadow-[0_24px_60px_-12px_rgba(0,0,0,0.85)] ring-1 ring-white/10 backdrop-blur-xl">
          {actions.map((a, i) => {
            const Icon = a.icon;
            return (
              <React.Fragment key={a.label}>
                {a.divider && i > 0 && <div className="my-1 border-t border-white/[0.06]" />}
                <button type="button" role="menuitem" disabled={a.disabled} onClick={() => { close(); a.onClick(); }}
                  className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-left text-[13px] text-slate-200 transition hover:bg-white/[0.06] disabled:cursor-not-allowed disabled:opacity-40">
                  <Icon className="h-4 w-4 text-slate-400" /> <span className="flex-1">{a.label}</span>{a.hint && <span className="text-[10px] text-slate-500">{a.hint}</span>}
                </button>
              </React.Fragment>
            );
          })}
          {prefs && setPrefs && (
            <>
              <div className="my-1 border-t border-white/[0.06]" />
              <div className="px-2.5 pb-1 pt-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-500">Settings · Player ratings</div>
              <div className="flex gap-1 px-1.5 pb-1" role="group" aria-label="Player rating display">
                {[['stars', 'Stars'], ['numbers', 'Numbers']].map(([val, label]) => (
                  <button key={val} type="button" role="menuitemradio" aria-checked={prefs.ratingStyle === val} onClick={() => setPrefs({ ratingStyle: val })}
                    className={`flex flex-1 items-center justify-center gap-1 rounded-md px-2 py-1 text-xs font-medium ${prefs.ratingStyle === val ? 'bg-emerald-500 text-slate-950' : 'border border-slate-700 text-slate-300 hover:bg-slate-800'}`}>
                    {val === 'stars' && <Star className="h-3 w-3" fill="currentColor" />}{label}
                  </button>
                ))}
              </div>
              <GraphicsMenuSection />
              <div className="px-2.5 pb-1 pt-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-500">Settings · Attribute scale</div>
              <div className="flex gap-1 px-1.5 pb-1" role="group" aria-label="Attribute scale">
                {[['100', '1–100'], ['20', '1–20']].map(([val, label]) => (
                  <button key={val} type="button" role="menuitemradio" aria-checked={(prefs.attrScale || '100') === val} onClick={() => setPrefs({ attrScale: val })}
                    className={`flex flex-1 items-center justify-center gap-1 rounded-md px-2 py-1 text-xs font-medium ${(prefs.attrScale || '100') === val ? 'bg-emerald-500 text-slate-950' : 'border border-slate-700 text-slate-300 hover:bg-slate-800'}`}>
                    {label}
                  </button>
                ))}
              </div>
            </>
          )}
          <div className="my-1 border-t border-white/[0.06]" />
          {confirmNew ? (
            <div className="flex gap-1 p-1">
              <Btn size="sm" variant="danger" className="flex-1" onClick={() => { close(); dispatch({ type: 'QUIT_TO_MENU' }); }}>Confirm new game</Btn>
              <Btn size="sm" variant="ghost" onClick={() => setConfirmNew(false)}>Cancel</Btn>
            </div>
          ) : (
            <button type="button" role="menuitem" onClick={() => setConfirmNew(true)} className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-left text-sm text-slate-200 hover:bg-slate-800">
              <PlusCircle className="h-4 w-4 text-slate-400" /> New game
            </button>
          )}
        </div>
      )}
    </div>
  );
}

export function importSaveFile(e, dispatch, ui) {
    const file = e.target.files && e.target.files[0];
    if (!file) return;
    Persistence.readFile(file)
      .then((s) => { dispatch({ type: 'LOAD_STATE', payload: { state: s } }); ui.notify('Save imported.', 'success'); })
      .catch((err) => ui.notify(err.message || 'Could not read that file.', 'error'));
    e.target.value = '';
  }

export function makeSaveActions(state, dispatch, ui, openImport) {
  return [
    { label: 'Save', icon: Save, hint: 'manual slot', onClick: () => ui.notify(Persistence.save(CONFIG.SAVE_KEY_MANUAL, state) ? 'Game saved.' : 'Saving is blocked in this browser — use Export.', Persistence.has(CONFIG.SAVE_KEY_MANUAL) ? 'success' : 'error') },
    { label: 'Load', icon: FolderOpen, disabled: !Persistence.has(CONFIG.SAVE_KEY_MANUAL), onClick: () => { const s = Persistence.load(CONFIG.SAVE_KEY_MANUAL); if (s) { dispatch({ type: 'LOAD_STATE', payload: { state: s } }); ui.notify('Save loaded.', 'success'); } } },
    ...(ui.openAutosaves ? [{ label: 'Autosaves', icon: Hourglass, hint: 'weekly · pre-match', onClick: ui.openAutosaves }] : []),
    { label: 'Export', icon: Download, divider: true, onClick: () => Persistence.exportFile(state).then((r) => { if (r === 'failed') ui.notify('Export is not available here.', 'error'); }) },
    { label: 'Import', icon: Upload, onClick: openImport },
    ...(ui.cloud && ui.cloud.available ? [
      { label: 'Cloud save', icon: Upload, divider: true, onClick: () => ui.cloud.saveNow(state, { force: true }) },
      { label: 'Cloud load', icon: FolderOpen, disabled: !ui.cloud.meta, onClick: () => ui.cloud.loadNow().then((s) => { if (s) { dispatch({ type: 'LOAD_STATE', payload: { state: s } }); ui.notify('Cloud save loaded.', 'success'); } }) },
      ...(ui.cloud.backupMeta ? [{ label: `Cloud backup (${ui.cloud.backupMeta.club}, S${ui.cloud.backupMeta.season})`, icon: Hourglass, onClick: () => ui.cloud.loadBackup().then((s) => { if (s) { dispatch({ type: 'LOAD_STATE', payload: { state: s } }); ui.notify('Cloud backup loaded. Cloud save it if you want to keep playing this one.', 'success'); } }) }] : []),
    ] : []),
    ...(ui.openEditor ? [{ label: 'Editor', icon: UserCog, divider: true, onClick: ui.openEditor }] : []),
    ...(ui.openLeagueDetail ? [{ label: 'League detail', icon: Gauge, hint: 'full / quick', onClick: ui.openLeagueDetail }] : []),
    ...(desktopApi() ? [{ label: 'Open saves folder', icon: FolderOpen, onClick: () => desktopApi().openSavesFolder() }] : []),
    { label: "What's new", icon: Sparkles, divider: true, onClick: () => window.dispatchEvent(new Event('fmlite:whatsnew')) }, // 3.1.1
  ];
}

export function TopBar({ state, dispatch, ui }) {
  const club = getUserClub(state);
  const today = getTodayUserFixture(state);
  const seasonOver = isSeasonOver(state);
  const fileRef = useRef(null);
  const [confirmNew, setConfirmNew] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const onImport = (e) => importSaveFile(e, dispatch, ui);
  let primary;
  if (today) primary = <Btn variant="warn" size="lg" onClick={ui.openPreMatch}><Play className="h-4 w-4" /> Play<span className="hidden sm:inline"> Match</span></Btn>;
  else if (seasonOver) primary = <Btn variant="primary" size="lg" onClick={() => dispatch({ type: 'START_NEW_SEASON' })}><Repeat className="h-4 w-4" /> <span className="sm:hidden">New season</span><span className="hidden sm:inline">Start Season {state.calendar.season + 1}</span></Btn>;
  else primary = <Btn variant="primary" size="lg" onClick={() => dispatch({ type: 'ADVANCE_DAY' })}>Continue <ChevronRight className="h-4 w-4" /></Btn>;

  const saveActions = makeSaveActions(state, dispatch, ui, () => fileRef.current && fileRef.current.click());
  const budget = (
    <span className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-slate-800 bg-slate-900 px-2.5 py-1 text-sm">
      <Wallet className="h-4 w-4 text-emerald-400" />
      <span className={club.budget < 0 ? 'font-semibold text-rose-400' : 'font-semibold text-slate-100'}>{formatMoney(club.budget)}</span>
    </span>
  );

  return (
    <header className="sticky top-0 z-30 border-b border-slate-800 bg-slate-950/95 backdrop-blur">
      <input ref={fileRef} type="file" accept="application/json,.json" className="hidden" onChange={onImport} />
      {/* phone */}
      <div className="px-3 py-2 md:hidden">
        <div className="flex items-center gap-2">
          <Crest club={club} className="h-9 w-9"><span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-[11px] font-black" style={{ backgroundColor: club.primary, color: club.secondary }}>{club.short}</span></Crest>
          <div className="min-w-0 flex-1">
            <div className="truncate text-sm font-semibold leading-tight">{club.name}</div>
            <div className="truncate text-[11px] text-slate-400">{gameDate(state.calendar.season, state.calendar.day)} · {DIVISION_NAMES[club.division || 1]}</div>
          </div>
          <div className="shrink-0">{primary}</div>
        </div>
        <div className="mt-2 flex items-center justify-between gap-2">
          {budget}
          <Btn size="sm" variant="ghost" onClick={() => setMenuOpen((o) => !o)}><Menu className="h-4 w-4" /> Game menu</Btn>
        </div>
        {menuOpen && (
          <div className="mt-2 grid grid-cols-2 gap-1.5 rounded-xl border border-slate-800 bg-slate-900 p-2">
            {saveActions.map((a) => {
              const Icon = a.icon;
              return <Btn key={a.label} disabled={a.disabled} onClick={() => { setMenuOpen(false); a.onClick(); }}><Icon className="h-4 w-4" /> {a.label}</Btn>;
            })}
            {confirmNew ? (
              <Btn variant="danger" onClick={() => { setConfirmNew(false); setMenuOpen(false); dispatch({ type: 'QUIT_TO_MENU' }); }}>Confirm new game</Btn>
            ) : (
              <Btn onClick={() => setConfirmNew(true)}><PlusCircle className="h-4 w-4" /> New game</Btn>
            )}
          </div>
        )}
      </div>
      {/* desktop */}
      <div className="mx-auto hidden max-w-7xl px-4 md:block">
        <div className="flex items-center gap-3 py-2.5">
          <div className="flex min-w-0 shrink-0 items-center gap-3">
            <Crest club={club} className="h-10 w-10"><span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-xs font-black" style={{ backgroundColor: club.primary, color: club.secondary }}>{club.short}</span></Crest>
            <div className="min-w-0">
              <div className="truncate font-semibold leading-tight">{club.name}</div>
              <div className="flex items-center gap-1.5 whitespace-nowrap text-xs text-slate-400"><Calendar className="h-3 w-3" /> {gameDate(state.calendar.season, state.calendar.day)} · S{state.calendar.season} · {DIVISION_NAMES[club.division || 1]}</div>
            </div>
          </div>
          {budget}
          <div className="flex min-w-0 flex-1 justify-center px-2"><GlobalSearch state={state} ui={ui} /></div>
          {ui.prefs && <DensityToggle prefs={ui.prefs} setPrefs={ui.setPrefs} />}
          {state.deadline && !state.deadline.done && state.deadline.day === state.calendar.day && ui.openDeadline && (
            <button type="button" onClick={ui.openDeadline} className="flex shrink-0 animate-pulse items-center gap-1.5 rounded-lg bg-amber-500 px-3 py-2 text-xs font-black uppercase text-slate-950">
              <Timer className="h-4 w-4" /> Deadline day · {String(Math.min(state.deadline.hour, DEADLINE_CLOSE)).padStart(2, '0')}:00
            </button>
          )}
          <GameMenu actions={saveActions} dispatch={dispatch} prefs={ui.prefs} setPrefs={ui.setPrefs} />
          <div className="shrink-0">{primary}</div>
        </div>
        {ui.prefs && <div className="pb-2"><BookmarksStrip prefs={ui.prefs} setPrefs={ui.setPrefs} ui={ui} /></div>}
      </div>
    </header>
  );
}

/** 2.47: FM menu → Graphics: how many of your own images were found, open the folder, reload after adding files. */
function GraphicsMenuSection() {
  const g = useGraphics();
  if (!(typeof window !== 'undefined' && window.fmDesktop && window.fmDesktop.graphicsIndex)) return null;
  const c = g.counts || {};
  return (
    <div className="px-1.5 pb-1" data-testid="graphics-menu">
      <div className="px-1 pb-1 pt-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-500">Graphics (your own)</div>
      <div className="px-1 pb-1.5 text-[11.5px] text-slate-400">{g.loaded ? `${c.badges || 0} badges · ${c.faces || 0} faces · ${c.competitions || 0} logos` : 'Loading…'}</div>
      <div className="flex gap-1">
        <button type="button" role="menuitem" onClick={() => openGraphicsFolder()} className="flex-1 rounded-md border border-slate-700 px-2 py-1 text-xs text-slate-300 hover:bg-slate-800">Open folder</button>
        <button type="button" role="menuitem" onClick={() => loadGraphics()} className="flex-1 rounded-md border border-slate-700 px-2 py-1 text-xs text-slate-300 hover:bg-slate-800">Reload</button>
      </div>
    </div>
  );
}
