// FM-Lite 3.1.1: "What's new" after each update, once per computer per version.
// Also opens from Game menu › What's new (window event 'fmlite:whatsnew').
import { useEffect, useState } from 'react';
import { ArrowUpDown, ClipboardList, Clock, Gauge, List, Mail, MessageSquare, Mic, Sparkles, Telescope, TrendingDown, Users, X } from 'lucide-react';
import { CHANGELOG, compareVersions, entriesBetween } from '../changelog.js';

const KEY = 'fmlite.lastVersion';
const ICONS = { sparkles: Sparkles, mic: Mic, message: MessageSquare, telescope: Telescope, sort: ArrowUpDown, clock: Clock, trending: TrendingDown, clipboard: ClipboardList, users: Users, mail: Mail, gauge: Gauge, list: List };
const CURRENT = typeof __APP_VERSION__ !== 'undefined' ? __APP_VERSION__ : (CHANGELOG[0] && CHANGELOG[0].version) || '0';
const MAX_SHOWN = 6;

const read = (k) => { try { return localStorage.getItem(k); } catch { return null; } };
const write = (k, v) => { try { localStorage.setItem(k, v); } catch { /* ignore */ } };

/** What to show on start-up: null, or the entries since the last version seen here. */
function startupEntries() {
  const last = read(KEY);
  if (last) return compareVersions(CURRENT, last) > 0 ? entriesBetween(last, CURRENT) : null;
  // First run of a version with this pop-up. Someone who has played before (the tutorial or 3.0 card was seen)
  // gets the latest two versions' notes; a brand-new player gets nothing (the tutorial covers them).
  const played = read('fmlite.tutorial') || read('fmlite.seen3');
  write(KEY, CURRENT);
  return played ? entriesBetween('0', CURRENT).slice(0, 2) : null;
}

export default function WhatsNew({ blocked }) {
  const [entries, setEntries] = useState(() => startupEntries());
  useEffect(() => {
    const open = () => setEntries(CHANGELOG.slice(0, MAX_SHOWN));
    window.addEventListener('fmlite:whatsnew', open);
    return () => window.removeEventListener('fmlite:whatsnew', open);
  }, []);
  if (!entries || !entries.length || blocked) return null;
  const close = () => { write(KEY, CURRENT); setEntries(null); };
  const shown = entries.slice(0, MAX_SHOWN);
  const more = entries.length - shown.length;
  return (
    <div className="fixed inset-0 z-[80] flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-sm fm-page-in" data-testid="whats-new">
      <div className="relative flex max-h-[85vh] w-full max-w-lg flex-col overflow-hidden rounded-2xl bg-slate-900 shadow-2xl ring-1 ring-slate-700">
        <div className="relative shrink-0 bg-gradient-to-br from-emerald-500/25 via-sky-500/10 to-transparent px-6 pb-4 pt-6">
          <button type="button" onClick={close} aria-label="Close" className="absolute right-3 top-3 rounded-md p-1 text-slate-400 hover:bg-slate-800 hover:text-slate-100"><X className="h-4 w-4" /></button>
          <div className="text-xs font-semibold uppercase tracking-[0.25em] text-emerald-300">What's new</div>
          <div className="mt-1 text-3xl font-black tracking-tight text-white">FM-Lite <span className="text-emerald-400">{CURRENT}</span></div>
          {shown.length > 1 && <p className="mt-1 text-sm text-slate-300">Here's everything since you last played.</p>}
        </div>
        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-6 py-4">
          {shown.map((e) => (
            <section key={e.version}>
              <h3 className="mb-2 flex items-baseline gap-2 text-sm font-semibold text-slate-100">
                <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 text-[11px] font-bold tabular-nums text-emerald-300">{e.version}</span>{e.title}
              </h3>
              <ul className="space-y-1.5">
                {e.items.map(([icon, title, text]) => {
                  const Icon = ICONS[icon] || Sparkles;
                  return (
                    <li key={title} className="flex gap-2.5 rounded-lg bg-slate-800/50 p-2.5 ring-1 ring-slate-700/60">
                      <Icon className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
                      <div><div className="text-sm font-semibold text-slate-100">{title}</div><div className="text-xs leading-snug text-slate-400">{text}</div></div>
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
          {more > 0 && <p className="text-xs text-slate-500">…and {more} earlier update{more === 1 ? '' : 's'}.</p>}
        </div>
        <div className="flex shrink-0 items-center justify-between gap-3 border-t border-slate-800 px-6 py-3">
          <span className="text-xs text-slate-400">Open this again from the Game menu.</span>
          <button type="button" onClick={close} className="shrink-0 rounded-lg bg-emerald-500 px-4 py-1.5 text-sm font-semibold text-emerald-950 hover:bg-emerald-400">Got it</button>
        </div>
      </div>
    </div>
  );
}
